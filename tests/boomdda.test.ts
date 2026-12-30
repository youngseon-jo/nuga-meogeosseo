import { describe, expect, it } from "vitest";
import { applyRequest, decode, encode, imported, importedGroup } from "../lib/boomdda";
import type { Gathering } from "../lib/gathering";

const members = ["지우", "도윤", "서연", "하준", "수아"];
const empty: Gathering = { id: "1", name: "송년회", date: "2026-12-19", members, expenses: [] };
let n = 0;
const id = () => `i${n++}`;

it("10만 원을 가져와 5명이 나누면 내 몫 2만 원을 원래 기록에 돌려보낸다", () => {
  const { items, links } = imported(empty, [{ id: 7, name: "저녁", amount: 100000, date: "2026-12-19" }], id);
  expect(items[0]).toMatchObject({ name: "저녁", amount: 100000, payer: "지우", eaters: members });
  const g = { ...empty, expenses: items, boomdda: { key: "k", links } };
  expect(applyRequest(g)).toEqual({
    items: [{ item: items[0].id, entry: 7, original: 100000, share: 20000, name: "저녁", date: "2026-12-19" }],
    keep: [items[0].id], skipped: 0,
  });
  expect(imported(g, [{ id: 7, name: "저녁", amount: 100000 }], id).items).toEqual([]);
  expect(applyRequest({ ...g, expenses: [{ ...items[0], amount: 90000 }] })).toHaveProperty("error");
});

it("친구가 낸 것은 새로 적고, 가져오지 않은 내 결제는 뺀다", () => {
  const g: Gathering = { ...empty, expenses: [
    { id: "a", name: "택시", amount: 10000, payer: "도윤", eaters: members },
    { id: "b", name: "커피", amount: 5000, payer: "지우", eaters: members },
  ] };
  expect(applyRequest(g)).toMatchObject({ items: [{ item: "a", entry: null, original: null, share: 2000 }], keep: ["a", "b"], skipped: 1 });
});

describe("이름 바꾸기", () => {
  const long = `${"가".repeat(19)} 나다`;
  const bring = (entry: object) => {
    const { items, links } = imported(empty, [{ id: 7, name: "네이버", amount: 1000, ...entry }], id);
    return { ...empty, expenses: items, boomdda: { key: "k", links } };
  };
  const sent = (g: Gathering) => (applyRequest(g) as { items: { rename?: string }[] }).items[0];
  it("바꿔서 가져오면 바꾼 이름을 돌려보낸다", () => {
    const g = bring({ rename: " 고깃집 " });
    expect(g.expenses[0].name).toBe("고깃집");
    expect(sent(g).rename).toBe("고깃집");
  });
  it("가져온 뒤 바꿔도 돌려보내고, 처음 이름으로 돌리면 보내지 않는다", () => {
    const g = bring({});
    const named = (name: string) => sent({ ...g, expenses: [{ ...g.expenses[0], name }] });
    expect(named("고깃집").rename).toBe("고깃집");
    expect(named("네이버")).not.toHaveProperty("rename");
  });
  it("잘린 긴 이름을 바꾼 것으로 보지 않는다", () => expect(sent(bring({ name: long }))).not.toHaveProperty("rename"));
  it("이모지를 반으로 자르지 않는다", () => expect(bring({ name: "a".repeat(19) + "😀" }).expenses[0].name).toBe("a".repeat(19)));
  it("빈 이름으로 바꾸면 원래 이름을 쓴다", () => expect(bring({ rename: "  " }).expenses[0].name).toBe("네이버"));
  it("전에 가져온 지출과 친구가 낸 지출은 rename을 보내지 않는다", () => {
    const g = bring({}), item = { ...g.expenses[0], name: "고깃집" };
    expect(sent({ ...g, expenses: [item], boomdda: { key: "k", links: { [item.id]: { entry: 7, amount: 1000 } } } })).not.toHaveProperty("rename");
    expect(sent({ ...empty, expenses: [{ ...item, payer: "도윤" }] })).not.toHaveProperty("rename");
  });
});

describe("가져오기", () => {
  it("이상한 것은 버리고 긴 이름은 자른다", () => {
    const bad = [null, { id: 1, name: "", amount: 1 }, { id: 2, name: "a", amount: -5 }, { id: 3, name: "a", amount: 100_000_001 }, { id: "4", name: "a", amount: 1 }];
    expect(imported(empty, bad, id).items).toEqual([]);
    expect(imported(empty, [{ id: 5, name: "가".repeat(30), amount: 1 }], id).items[0].name).toHaveLength(20);
    expect(imported(empty, "x", id).items).toEqual([]);
  });
});

it("한글도 그대로 주고받는다", () => {
  expect(decode(encode({ name: "마라탕 😋" }))).toEqual({ name: "마라탕 😋" });
  expect(decode("%%%")).toBeNull();
});

describe("붐따 그룹 가져오기", () => {
  const get = (me: string, members: unknown, name = "동네 친구") => importedGroup({ name, me, members });
  it("그대로 쓸 수 있는 이름은 바꾸지 않는다", () =>
    expect(get("지우", ["도윤", "서연"])).toEqual({ name: "동네 친구", me: "지우", friends: ["도윤", "서연"], changed: false }));
  it("같은 이름은 나까지 비교해 번호를 붙이고, 원래 있던 이름은 비켜 간다", () =>
    expect(get("민수", ["민수", "민수2", "민수"])).toMatchObject({ me: "민수", friends: ["민수3", "민수2", "민수4"], changed: true }));
  it("10자로 줄인 뒤 같아져도 10자 안에서 구분한다", () => {
    const long = "가나다라마바사아자차";
    expect(get("지우", [long + "하나", long + "둘"])).toMatchObject({ friends: [long, "가나다라마바사아자2"], changed: true });
    const many = get("지우", Array(12).fill(long))!.friends;
    expect(new Set(many).size).toBe(12);
    expect(many.every((n) => n.length <= 10)).toBe(true);
  });
  it("이모지 반쪽을 남기지 않고, 그룹 이름은 20자로 줄인다", () =>
    expect(get("지우", ["가나다라마바사아자😋"], "가".repeat(30))).toMatchObject({ name: "가".repeat(20), friends: ["가나다라마바사아자"], changed: true }));
  it("빈 이름도 사람은 빼지 않고, 30명이 넘어도 모두 채운다", () => {
    expect(get("지우", [" "])!.friends).toEqual(["이름"]);
    expect(get("지우", Array.from({ length: 35 }, (_, i) => `친구${i}`))!.friends).toHaveLength(35);
  });
  it.each([null, {}, { name: "a", me: "b" }, { name: "a", me: "b", members: [] }, { name: "a", me: "b", members: [1] }, { name: 1, me: "b", members: ["c"] }])("이상하면 null (%#)", (v) => expect(importedGroup(v)).toBeNull());
});
