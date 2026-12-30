import { describe, expect, it } from "vitest";
import { botLine, leftovers, message, parseAmount, parseGatherings, result, short, signed, titles, type Gathering } from "../lib/gathering";

const g = (over: Partial<Gathering> = {}): Gathering => ({
  id: "1", name: "송년회", date: "2026-12-19", members: ["지우", "도윤", "서연"],
  expenses: [{ id: "a", name: "저녁", amount: 10000, payer: "지우", eaters: ["지우", "도윤", "서연"] }], ...over,
});
const item = g().expenses[0];

describe("parseAmount", () => {
  it.each([["12,000원", 12000], ["1", 1], [" 100000000 ", 100000000]])("%s", (text, n) => expect(parseAmount(text)).toBe(n));
  it.each(["", "0", "-5", "1.5", "1e5", "100000001", "만원"])("거부: %s", (text) => expect(parseAmount(text)).toBeNull());
});

it("좁은 칸 금액", () => {
  expect([short(999999), short(9876543), signed(-1200), signed(0)]).toEqual(["999,999", "987만", "−1,200", "0"]);
});

it("칭호는 같은 금액이면 함께 받고, 모두 같으면 없다", () => {
  const people = result(g({ expenses: [{ ...item, eaters: ["지우", "도윤"] }] }))!.people;
  expect(titles(people)).toEqual({ paidMost: "지우", ateMost: "지우, 도윤", ateLeast: "서연" });
  expect(titles(result(g({ expenses: [{ ...item, amount: 9000 }] }))!.people)).toBeNull();
});

it("단톡방 문구", () => {
  expect(message(g(), result(g())!.sends)).toBe(
    "[송년회] 정산이에요\n모두 10,000원 썼어요.\n\n도윤 님이 지우 님에게 3,333원\n서연 님이 지우 님에게 3,333원\n\n안 보내는 사람 붐따.");
  expect(message(g(), [])).toContain("서로 보낼 돈이 없어요.");
});

it("남은 돈", () => expect(leftovers(g())).toEqual(["저녁 1원은 지우 님"]));

it("총무봇은 상황에 맞게 말한다", () => {
  const say = (...eaters: string[][]) => botLine(g({ expenses: eaters.map((e, i) => ({ ...item, id: `${i}`, eaters: e })) }));
  expect(say([])).toContain("먹은 사람이 없대요");
  expect(say(["지우", "도윤"], ["지우"])).toContain("서연 님은 하나도");
  expect(say(["지우", "도윤", "서연"])).toContain("전원이");
  expect(say(["도윤", "서연"])).toContain("사 놓고 안 먹었네요");
  expect(say(["지우", "도윤"])).toContain("2명이 먹은 거");
});

describe("parseGatherings", () => {
  it("저장한 그대로 되돌리고, 처음이면 빈 목록", () => {
    expect(parseGatherings(JSON.stringify([g()]))).toEqual([g()]);
    expect(parseGatherings(null)).toEqual([]);
  });
  it.each([
    "깨진 글자", "{}", "[null]",
    JSON.stringify([g({ members: ["지우"] })]),
    JSON.stringify([g({ date: "어제" })]),
    JSON.stringify([g({ expenses: [{ ...item, amount: 0.5 }] })]),
    JSON.stringify([g({ expenses: [{ ...item, payer: "없는 사람" }] })]),
  ])("이상하면 null: %s", (raw) => expect(parseGatherings(raw)).toBeNull());
});
