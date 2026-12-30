import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asShared, parseGroup, parseGroups, refresh, type GroupData } from "../lib/group";
import { memoryStore, postgresStore, type ShareStore } from "../lib/share-server";
import type { SharedData } from "../lib/shared";

const A = "a".repeat(22), B = "b".repeat(22), G1 = "g".repeat(22), G2 = "h".repeat(22);
const group: GroupData = { name: "동네친구", members: ["지우", "도윤", "서연"] };
const data: SharedData = { name: "송년회", date: "2026-12-19", members: ["지우", "도윤"], expenses: [] };

// 메모리에서 도는 진짜 Postgres와 개발용 메모리 저장소가 똑같이 움직이는지 본다.
const db = new PGlite();
const query = async (text: string, params: unknown[]) => (await db.query<Record<string, unknown>>(text, params)).rows;
beforeAll(async () => { await db.exec(readFileSync("db/schema.sql", "utf8")); });
afterAll(() => db.close());

describe.each<[string, () => ShareStore]>([["Postgres", () => postgresStore(query)], ["메모리", () => memoryStore()]])("그룹 저장: %s", (_, make) => {
  let store: ShareStore;
  beforeEach(async () => {
    await db.exec("delete from gatherings; delete from groups");
    store = make();
    await store.createGroup(G1, group);
    await store.createGroup(G2, { ...group, name: "회사" });
  });
  it("그룹에서 만든 모임이 날짜순으로 나온다", async () => {
    await store.create(A, data, G1);
    await store.create(B, { ...data, date: "2027-01-02" }, G1);
    const got = (await store.getGroup(G1))!;
    expect(got).toMatchObject({ version: 1, data: group });
    expect(got.gatherings.map((g) => g.token)).toEqual([B, A]);
    expect((await store.getGroup(G2))!.gatherings).toEqual([]);
    expect(await store.getGroup(A)).toBeNull();
  });
  it("모임을 읽을 때 그룹 토큰이 나오지 않는다", async () => {
    await store.create(A, data, G1);
    expect(await store.get(A)).toEqual({ version: 1, data });
    expect(JSON.stringify(await store.get(A))).not.toContain(G1);
  });
  it("모임을 고쳐도 그룹에 남는다", async () => {
    await store.create(A, data, G1);
    expect(await store.save(A, 1, { ...data, name: "바뀜" })).toBe(2);
    expect((await store.getGroup(G1))!.gatherings).toEqual([{ token: A, data: { ...data, name: "바뀜" } }]);
  });
  it("다른 그룹의 모임은 가져가거나 뺄 수 없다", async () => {
    await store.create(A, data);
    expect(await store.attach(A, G1)).toBe(true);
    expect(await store.attach(A, G1)).toBe(true);
    expect(await store.attach(A, G2)).toBe(false);
    expect(await store.detach(A, G2)).toBe(false);
    expect((await store.getGroup(G1))!.gatherings).toHaveLength(1);
    expect(await store.detach(A, G1)).toBe(true);
    expect(await store.get(A)).toEqual({ version: 1, data });
    expect(await store.attach(A, G2)).toBe(true);
  });
  it("동시에 다른 그룹에 넣으면 한쪽만 된다", async () => {
    await store.create(A, data);
    expect((await Promise.all([store.attach(A, G1), store.attach(A, G2)])).filter(Boolean)).toHaveLength(1);
  });
  it("없는 그룹에는 만들거나 넣을 수 없다", async () => {
    await expect(store.create(A, data, B)).rejects.toThrow();
    expect(await store.get(A)).toBeNull();
    await store.create(A, data);
    expect(await store.attach(A, B)).toBe(false);
    expect(await store.attach(B, G1)).toBe(false);
  });
  it("그룹 하나에 100개까지다", async () => {
    for (let i = 0; i < 100; i++) await store.create(String(i).padStart(22, "0"), data, G1);
    await expect(store.create(A, data, G1)).rejects.toThrow();
    await store.create(A, data);
    expect(await store.attach(A, G1)).toBe(false);
  });
  it("그룹 고치기는 버전이 같을 때만 된다", async () => {
    expect(await store.saveGroup(G1, 1, { ...group, name: "먼저" })).toBe(2);
    expect(await store.saveGroup(G1, 1, { ...group, name: "나중" })).toBeNull();
    expect((await store.getGroup(G1))!.data.name).toBe("먼저");
  });
});

describe("그룹 검사", () => {
  it("아는 값만 남긴다", () => expect(parseGroup({ ...group, me: "지우", date: "x" })).toEqual(group));
  it.each([null, {}, { ...group, name: "" }, { ...group, members: ["지우"] }, { ...group, members: ["지우", "지우"] }, { ...group, members: ["가".repeat(11), "나"] }])("이상하면 null (%#)", (v) => expect(parseGroup(v)).toBeNull());
  it("저장된 그룹이 이상하면 읽지 않는다", () => {
    const saved = { token: G1, ...group, me: "지우", gatherings: [A] };
    expect(parseGroups(null)).toEqual([]);
    expect(parseGroups(JSON.stringify([saved]))).toEqual([saved]);
    for (const bad of [{ token: "../x" }, { me: "없음" }, { gatherings: ["x"] }, { members: [] }]) expect(parseGroups(JSON.stringify([{ ...saved, ...bad }]))).toBeNull();
  });
  it("그룹에서 빠진 이름은 다시 고르게 한다", () => {
    const saved = { token: G1, ...group, me: "지우", gatherings: [] };
    const snap = { version: 2, data: { name: "새 이름", members: ["도윤", "서연"] }, gatherings: [{ token: A, data }] };
    expect(refresh(saved, snap)).toEqual({ token: G1, ...snap.data, gatherings: [A] });
    expect(refresh({ ...saved, me: "도윤" }, snap).me).toBe("도윤");
  });
  it("지출 없는 모임으로 다룬다", () => expect(asShared(group)).toMatchObject({ ...group, expenses: [] }));
});
