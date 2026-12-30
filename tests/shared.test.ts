import { describe, expect, it } from "vitest";
import { message, mine, parseGatherings, type Gathering, type Item } from "../lib/gathering";
import { memoryStore } from "../lib/share-server";
import { apply, applyData, inverse, parseShared, PeopleChanged, push, stuck, type Op, type Put, type SharedData } from "../lib/shared";

const item: Item = { id: "a", name: "저녁", amount: 9000, payer: "지우", eaters: ["지우", "도윤", "서연"] };
const data: SharedData = { name: "송년회", date: "2026-12-19", members: ["지우", "도윤", "서연"], expenses: [item] };
const out: Op = { type: "eat", id: "a", member: "도윤", ate: false };

describe("apply와 inverse", () => {
  const ops: Op[] = [
    out,
    { type: "add", item: { ...item, id: "b" } },
    { type: "edit", id: "a", patch: { name: "점심", amount: 100, payer: "도윤" } },
    { type: "remove", id: "a" },
  ];
  it.each(ops)("두 번 적용해도 같고 되돌릴 수 있다: $type", (op) => {
    const once = apply([item], op);
    expect(apply(once, op)).toEqual(once);
    const back = apply(once, inverse([item], op)!);
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ id: "a", name: "저녁", amount: 9000, payer: "지우" });
    expect([...back[0].eaters].sort()).toEqual([...item.eaters].sort());
  });
  it("되돌려도 그사이 친구가 고친 것은 남는다", () => {
    const back = inverse([item], out)!;
    const friend = apply(apply([item], out), { type: "eat", id: "a", member: "서연", ate: false });
    expect(apply(friend, back)[0].eaters).toEqual(["지우", "도윤"]);
  });
  it("지워진 지출을 고치면 아무 일도 없다", () => {
    expect(apply([], out)).toEqual([]);
    expect(inverse([], out)).toBeNull();
  });
});

it("동시에 고치면 최신 내용에 다시 적용해 둘 다 남긴다", async () => {
  const store = memoryStore();
  await store.create("t", data);
  const put: Put = async (version, next) => {
    const saved = await store.save("t", version, next);
    return saved ? { ok: true, version: saved } : { ok: false, latest: (await store.get("t"))! };
  };
  const old = (await store.get("t"))!;
  await push(put, old, out);
  const result = await push(put, old, { type: "add", item: { ...item, id: "b" } });
  expect(result.version).toBe(3);
  expect((await store.get("t"))!.data.expenses.map((e) => [e.id, e.eaters.length])).toEqual([["a", 2], ["b", 3]]);
});

it("계속 겹치면 포기한다", async () => {
  const put: Put = async () => ({ ok: false, latest: { version: 1, data } });
  await expect(push(put, { version: 1, data }, out)).rejects.toThrow();
});

describe("parseShared", () => {
  it("아는 값만 남긴다", () => {
    expect(parseShared({ ...data, id: "x", me: "지우", extra: 1 })).toEqual(data);
  });
  it.each([
    null, {}, { ...data, name: "" }, { ...data, name: "가".repeat(21) }, { ...data, members: ["지우", "지우"] },
    { ...data, expenses: [item, item] }, { ...data, expenses: [{ ...item, amount: 100_000_001 }] },
    { ...data, expenses: [{ ...item, eaters: ["없는 사람"] }] },
    { ...data, members: Array.from({ length: 31 }, (_, i) => `${i}`), expenses: [] },
    { ...data, expenses: [{ ...item, eaters: [...item.eaters, "지우"] }] },
    { ...data, expenses: Array.from({ length: 201 }, (_, i) => ({ ...item, id: `${i}` })) },
  ])("이상하면 null (%#)", (value) => expect(parseShared(value)).toBeNull());
});

it("내 차액은 고른 이름 기준이고, 문구에 링크를 붙인다", () => {
  const g: Gathering = { id: "1", ...data };
  expect([mine(g), mine({ ...g, me: "도윤" })]).toEqual([6000, -3000]);
  expect(message(g, [], "https://example.com/s/t")).toMatch(/\n\nhttps:\/\/example\.com\/s\/t$/);
});

it("저장된 토큰이나 내 이름이 이상하면 읽지 않는다", () => {
  const g = { id: "1", ...data };
  expect(parseGatherings(JSON.stringify([{ ...g, shared: "a".repeat(22), me: "도윤" }]))).not.toBeNull();
  expect(parseGatherings(JSON.stringify([{ ...g, shared: "../x" }]))).toBeNull();
  expect(parseGatherings(JSON.stringify([{ ...g, me: "없는 사람" }]))).toBeNull();
});

describe("모임 고치기", () => {
  it("나중에 온 사람은 지난 지출에 들어가지 않고, 두 번 넣어도 한 명이다", () => {
    const op: Op = { type: "member", name: "하준" };
    const next = applyData(applyData(data, op), op);
    expect(next.members).toEqual([...data.members, "하준"]);
    expect(next.expenses).toEqual(data.expenses);
    expect(parseShared(next)).toEqual(next);
    expect(inverse(data.expenses, op)).toBeNull();
  });
  it("30명을 넘기지 않는다", () => {
    const full = { ...data, members: Array.from({ length: 30 }, (_, i) => `${i}`), expenses: [] };
    expect(applyData(full, { type: "member", name: "하준" })).toBe(full);
  });
  it("그사이 30명이 차면 넣지 못했다고 알린다", async () => {
    const full = { ...data, members: Array.from({ length: 30 }, (_, i) => `${i}`), expenses: [] };
    const put: Put = async () => ({ ok: false, latest: { version: 2, data: full } });
    await expect(push(put, { version: 1, data }, { type: "member", name: "하준" })).rejects.toThrow(PeopleChanged);
  });
  it("이름과 날짜를 고쳐도 지출은 그대로다", () => {
    expect(applyData(data, { type: "info", name: "신년회", date: "2027-01-02" })).toEqual({ ...data, name: "신년회", date: "2027-01-02" });
  });
});

describe("참가자 이름 바꾸기와 빼기", () => {
  const rename: Op = { type: "rename", from: "지우", to: "지후" };
  it("이름을 바꾸면 결제와 먹은 사람도 함께 바뀌고, 순서와 금액은 그대로다", () => {
    const next = applyData(data, rename);
    expect(next).toEqual({ ...data, members: ["지후", "도윤", "서연"], expenses: [{ ...item, payer: "지후", eaters: ["지후", "도윤", "서연"] }] });
    expect(applyData(next, rename)).toBe(next);
  });
  it("이 기기에서 고른 내 이름도 따라간다", () => {
    const g: Gathering = { id: "1", ...data, me: "지우" };
    expect(applyData(g, rename).me).toBe("지후");
    expect(applyData({ ...g, me: "도윤" }, rename).me).toBe("도윤");
    expect("me" in applyData({ id: "1", ...data } as Gathering, rename)).toBe(false);
  });
  it("이미 있는 이름으로는 바꾸지 않는다", () => {
    expect(applyData(data, { type: "rename", from: "지우", to: "도윤" })).toBe(data);
  });
  it("빼면 남은 사람끼리 나눈다", () => {
    const next = applyData(data, { type: "leave", name: "서연" });
    expect(next.members).toEqual(["지우", "도윤"]);
    expect(next.expenses[0].eaters).toEqual(["지우", "도윤"]);
    expect(mine({ id: "1", ...next })).toBe(4500);
    expect(applyData(next, { type: "leave", name: "서연" })).toBe(next);
  });
  it("결제했거나 혼자 먹은 지출이 있거나 두 명뿐이면 빼지 않고 이유를 알려 준다", () => {
    const alone = { ...data, expenses: [item, { ...item, id: "b", name: "커피", eaters: ["서연"] }] };
    expect(stuck(data, "지우")).toBe("‘저녁’ 지출을 결제한 사람이라 뺄 수 없어요. 결제한 사람을 먼저 바꿔 주세요.");
    expect(stuck(alone, "서연")).toBe("‘커피’ 지출을 혼자 먹어서 뺄 수 없어요. 표에서 먹은 사람을 먼저 바꿔 주세요.");
    expect(stuck({ ...data, members: ["지우", "도윤"], expenses: [] }, "도윤")).toBe("두 명은 있어야 정산할 수 있어요.");
    expect(stuck(data, "서연")).toBeNull();
    expect(applyData(data, { type: "leave", name: "지우" })).toBe(data);
    expect(applyData(alone, { type: "leave", name: "서연" })).toBe(alone);
  });
});

describe("그사이 친구가 사람을 바꿨을 때", () => {
  const server = (latest: SharedData): Put => {
    let now = { version: 2, data: latest };
    return async (version, next) => version !== now.version ? { ok: false, latest: now } : (now = { version: version + 1, data: next }, { ok: true, version: now.version });
  };
  const gone = applyData(data, { type: "leave", name: "서연" });
  it("없어진 사람은 새 지출의 먹은 사람에서 뺀다", async () => {
    const saved = await push(server(gone), { version: 1, data }, { type: "add", item: { ...item, id: "b" } });
    expect(saved.data.expenses[1].eaters).toEqual(["지우", "도윤"]);
    expect(parseShared(saved.data)).not.toBeNull();
  });
  it.each<Op>([
    { type: "add", item: { ...item, id: "b", payer: "서연" } },
    { type: "edit", id: "a", patch: { name: "저녁", amount: 9000, payer: "서연" } },
    { type: "eat", id: "a", member: "서연", ate: false },
    { type: "rename", from: "서연", to: "서현" },
  ])("없어진 사람이 필요한 저장은 실패로 알린다: $type", async (op) => {
    expect(applyData(gone, op)).toBe(gone);
    await expect(push(server(gone), { version: 1, data }, op)).rejects.toThrow();
  });
  it("그사이 그 사람이 결제했으면 빼지 않고 실패로 알린다", async () => {
    const paid = applyData(data, { type: "edit", id: "a", patch: { name: "저녁", amount: 9000, payer: "서연" } });
    await expect(push(server(paid), { version: 1, data }, { type: "leave", name: "서연" })).rejects.toThrow();
  });
});
