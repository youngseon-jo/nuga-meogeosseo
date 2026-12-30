import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { postgresStore } from "../lib/share-server";
import { push, type Put, type SharedData } from "../lib/shared";

// 메모리에서 도는 진짜 Postgres로 db/schema.sql과 저장 코드를 함께 확인한다.
const db = new PGlite();
const store = postgresStore(async (text, params) => (await db.query<Record<string, unknown>>(text, params)).rows);
const token = "a".repeat(22);
const data: SharedData = {
  name: "송년회", date: "2026-12-19", members: ["지우", "도윤", "서연"],
  expenses: [{ id: "a", name: "'저녁'; drop table gatherings; --", amount: 9000, payer: "지우", eaters: ["지우", "도윤", "서연"] }],
};

beforeAll(async () => { await db.exec(readFileSync("db/schema.sql", "utf8")); });
beforeEach(async () => { await db.exec("delete from gatherings"); });
afterAll(() => db.close());

describe("postgresStore", () => {
  it("넣은 그대로 읽는다", async () => {
    await store.create(token, data);
    expect(await store.get(token)).toEqual({ version: 1, data });
    expect(await store.get("b".repeat(22))).toBeNull();
  });
  it("버전이 다르면 저장하지 않는다", async () => {
    await store.create(token, data);
    expect(await store.save(token, 1, { ...data, name: "먼저" })).toBe(2);
    expect(await store.save(token, 1, { ...data, name: "나중" })).toBeNull();
    expect((await store.get(token))!.data.name).toBe("먼저");
  });
  it("동시에 여러 명이 고쳐도 모두 남는다", async () => {
    await store.create(token, data);
    const put: Put = async (version, next) => {
      const saved = await store.save(token, version, next);
      return saved ? { ok: true, version: saved } : { ok: false, latest: (await store.get(token))! };
    };
    const old = (await store.get(token))!;
    await Promise.all(["b", "c", "d", "e"].map((id) => push(put, old, { type: "add", item: { ...data.expenses[0], id } })));
    const now = (await store.get(token))!;
    expect(now.version).toBe(5);
    expect(now.data.expenses.map((e) => e.id).sort()).toEqual(["a", "b", "c", "d", "e"]);
  });
  it("몇 년 동안 열지 않아도 지우지 않는다", async () => {
    await store.create(token, data);
    await db.query("update gatherings set updated_at = now() - interval '5 years'");
    await store.create("b".repeat(22), data);
    expect(await store.get(token)).toEqual({ version: 1, data });
    expect(await store.save(token, 1, data)).toBe(2);
  });
  it("2,000개가 차면 새로 만들지 않는다", async () => {
    await db.exec("insert into gatherings (token, data) select lpad(i::text, 22, '0'), '{}' from generate_series(1, 2000) i");
    await expect(store.create(token, data)).rejects.toThrow();
    expect(await store.get(token)).toBeNull();
  });
});

describe("내 피드", () => {
  const [feed, group] = ["f", "g"].map((c) => c.repeat(22));
  const mine = { gatherings: [{ token, me: "지우" }, { token: "z".repeat(22) }], groups: [{ token: group }] };
  beforeEach(async () => {
    await db.exec("delete from feeds; delete from gatherings; delete from groups");
    await store.createGroup(group, { name: "동네", members: data.members });
    await store.create(token, data, group);
    await store.createFeed(feed, mine);
  });
  it("목록과 지금 내용을 주고, 모임이 든 그룹은 알리지 않는다", async () => {
    expect(await store.getFeed(feed)).toEqual({
      version: 1, data: mine, gatherings: [{ token, data }], groups: [{ token: group, data: { name: "동네", members: data.members }, gatherings: [token] }],
    });
    await store.createFeed("e".repeat(22), { gatherings: [], groups: [] });
    expect(await store.getFeed("e".repeat(22))).toMatchObject({ gatherings: [], groups: [] });
  });
  it("버전이 같을 때만 저장한다", async () => {
    expect(await store.saveFeed(feed, 1, { gatherings: [], groups: [] })).toBe(2);
    expect(await store.saveFeed(feed, 1, mine)).toBeNull();
  });
  it("링크를 바꾸면 예전 링크로는 열 수 없다", async () => {
    expect(await store.moveFeed(feed, "n".repeat(22))).toBe(true);
    expect(await store.getFeed(feed)).toBeNull();
    expect(await store.saveFeed(feed, 1, mine)).toBeNull();
    expect((await store.getFeed("n".repeat(22)))!.data).toEqual(mine);
    expect(await store.moveFeed(feed, "m".repeat(22))).toBe(false);
  });
  it("500개가 차면 새로 만들지 않는다", async () => {
    await db.exec("insert into feeds (token, data) select lpad(i::text, 22, '0'), '{}' from generate_series(1, 499) i");
    await expect(store.createFeed("n".repeat(22), mine)).rejects.toThrow();
  });
});
