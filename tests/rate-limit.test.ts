import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createFeed } from "../app/api/feed/route";
import { POST as createGroup } from "../app/api/group/route";
import { POST as createInGroup } from "../app/api/group/[token]/gatherings/route";
import { POST as createShare } from "../app/api/share/route";
import { network, visitor, type Kind } from "../lib/rate-limit";
import { memoryStore, postgresStore } from "../lib/share-server";

const db = new PGlite();
const made: { who: string; kind: Kind; at: number }[] = [];
beforeAll(async () => { await db.exec(readFileSync("db/schema.sql", "utf8")); });
afterAll(() => db.close());

describe.each([
  ["DB", postgresStore(async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows),
    async (minutes: number) => { await db.query("update creations set made_at = made_at - make_interval(mins => $1)", [minutes]); }],
  ["메모리", memoryStore(undefined, undefined, undefined, made),
    async (minutes: number) => { made.forEach((m) => { m.at -= minutes * 60_000; }); }],
] as const)("만들기 한도 (%s)", (_, store, pass) => {
  beforeEach(async () => { made.length = 0; await db.exec("delete from creations"); });
  const times = async (n: number, who: string, kind: Kind) => { for (let i = 0; i < n; i++) expect(await store.allow(who, kind)).not.toBeNull(); };

  it("한 곳에서 종류를 합쳐 1시간에 10번까지 되고, 1시간 뒤 풀린다", async () => {
    await times(4, "a", "gathering"); await times(3, "a", "group"); await times(3, "a", "feed");
    expect(await store.allow("a", "gathering")).toBeNull();
    expect(await store.allow("b", "gathering")).toBe(5);
    await pass(59);
    expect(await store.allow("a", "gathering")).toBeNull();
    await pass(1);
    expect(await store.allow("a", "gathering")).toBe(6);
  });
  it("한 곳에서 하루에 20번까지 되고, 하루 뒤 풀린다", async () => {
    await times(10, "a", "gathering"); await pass(61);
    await times(10, "a", "gathering"); await pass(61);
    expect(await store.allow("a", "gathering")).toBeNull();
    await pass(24 * 60);
    expect(await store.allow("a", "gathering")).toBe(1);
  });
  it.each([["gathering", 200], ["group", 50], ["feed", 50]] as const)("모두 합쳐 하루에 %s %i개까지다", async (kind, max) => {
    for (let i = 0; i < max; i++) expect(await store.allow(`v${i}`, kind)).toBe(i + 1);
    expect(await store.allow("새 사람", kind)).toBeNull();
    expect(await store.allow("새 사람", kind === "feed" ? "group" : "feed")).toBe(1);
  });
  it("한꺼번에 눌러도 10번만 되고, 막힌 것은 세지 않는다", async () => {
    const results = await Promise.all(Array.from({ length: 30 }, () => store.allow("a", "gathering")));
    expect(results.filter((r) => r !== null)).toHaveLength(10);
    expect(await store.allow("b", "gathering")).toBe(11);
  });
});

it("하루가 지난 기록은 지운다", async () => {
  await db.exec("delete from creations; insert into creations values ('old', 'feed', now() - interval '25 hours')");
  await db.query("select allow_creation('a', 'feed', 10, 20, 50)");
  expect((await db.query("select who from creations")).rows).toEqual([{ who: "a" }]);
});

describe("접속한 곳", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"], ["::ffff:203.0.113.7", "203.0.113.7"], ["local", "local"],
    ["2001:db8:1:2:aaaa::1", "2001:db8:1:2"], ["2001:0DB8:1:2::", "2001:db8:1:2"], ["2001:db8::1", "2001:db8:0:0"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2"], ["::1", "0:0:0:0"], ["fe80::1%eth0", "fe80:0:0:0"],
  ])("%s → %s", (address, expected) => expect(network(address)).toBe(expected));
  it("주소를 그대로 담지 않고, 서버 비밀값이 다르면 값도 다르다", () => {
    const before = visitor("203.0.113.7");
    expect(before).not.toContain("203");
    vi.stubEnv("DATABASE_URL", "다른 값");
    expect(visitor("203.0.113.7")).not.toBe(before);
    vi.unstubAllEnvs();
  });
});

describe("API", () => {
  beforeEach(() => { vi.stubEnv("DATABASE_URL", undefined); (globalThis as { nugaMade?: unknown[] }).nugaMade = []; });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  const group = { name: "동네", members: ["지우", "도윤"] }, gathering = { ...group, date: "2026-12-30", expenses: [] };
  const request = (body: unknown, from: string) => new Request("http://test", { method: "POST", headers: { "x-forwarded-for": from }, body: JSON.stringify(body) });

  it("모임, 그룹, 그룹 안 모임, 피드를 함께 세고 넘으면 429", async () => {
    const from = "2001:db8:1:2::1";
    const res = await createGroup(request(group, from));
    expect(res.status).toBe(201);
    const params = Promise.resolve({ token: (await res.json()).token });
    expect((await createInGroup(request(gathering, from), { params })).status).toBe(201);
    expect((await createFeed(request({ gatherings: [], groups: [] }, from))).status).toBe(201);
    for (let i = 0; i < 7; i++) expect((await createShare(request(gathering, `2001:db8:1:2::${i + 2}`))).status).toBe(201);
    for (const res of [createShare(request(gathering, from)), createGroup(request(group, from)), createInGroup(request(gathering, from), { params }),
      createFeed(request({ gatherings: [], groups: [] }, from))]) expect((await res).status).toBe(429);
    expect((await createShare(request(gathering, "203.0.113.7"))).status).toBe(201);
  });
  it("잘못된 내용은 세지 않고, 하루 한도의 80%부터 서버 기록에 남긴다", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await createGroup(request({}, "203.0.113.1"))).status).toBe(400);
    for (let i = 0; i < 39; i++) await createGroup(request(group, `203.0.113.${i}`));
    expect(warn).not.toHaveBeenCalled();
    await createGroup(request(group, "203.0.113.99"));
    expect(warn).toHaveBeenCalledWith("[한도] 하루 group 40/50");
  });
});
