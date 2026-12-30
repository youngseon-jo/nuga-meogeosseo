import { describe, expect, it } from "vitest";
import { settle, split, type Expense } from "../lib/settle";

const M = ["지우", "도윤", "서연", "민재", "하은"];
const without = (...out: string[]) => M.filter((m) => !out.includes(m));

describe("split: 한 항목 나누기", () => {
  it("남는 돈은 결제한 사람이 낸다", () => {
    const s = split({ amount: 10000, payer: "나", eaters: ["가", "나", "다"] }, ["가", "나", "다"]);
    expect(s).toEqual({ each: 3333, left: 1, extra: "나", shares: { 가: 3333, 나: 3334, 다: 3333 } });
  });

  it("결제한 사람이 안 먹었으면 멤버 순서에서 첫 번째로 먹은 사람이 낸다", () => {
    const s = split({ amount: 10001, payer: "가", eaters: ["다", "나"] }, ["가", "나", "다"]);
    expect(s?.extra).toBe("나");
    expect(s?.shares).toEqual({ 가: 0, 나: 5001, 다: 5000 });
  });

  it("먹은 사람 수보다 적은 금액도 합이 맞는다", () => {
    expect(split({ amount: 1, payer: "나", eaters: ["가", "나", "다"] }, ["가", "나", "다"])?.shares)
      .toEqual({ 가: 0, 나: 1, 다: 0 });
  });

  it("먹은 사람이 없으면 null", () => {
    expect(split({ amount: 1000, payer: "가", eaters: [] }, ["가", "나"])).toBeNull();
  });

  it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])("금액 %s은 거부한다", (amount) => {
    expect(() => split({ amount, payer: "가", eaters: ["가"] }, ["가", "나"])).toThrow(RangeError);
  });

  it("모임에 없는 사람과 겹치는 멤버를 거부한다", () => {
    expect(() => split({ amount: 1000, payer: "라", eaters: ["가"] }, ["가", "나"])).toThrow();
    expect(() => split({ amount: 1000, payer: "가", eaters: ["라"] }, ["가", "나"])).toThrow();
    expect(() => split({ amount: 1000, payer: "가", eaters: ["가"] }, ["가", "가"])).toThrow();
  });
});

describe("settle: 모임 정산", () => {
  it("손으로 계산한 예시와 같다", () => {
    const r = settle(M, [
      { amount: 128000, payer: "지우", eaters: M },
      { amount: 64700, payer: "도윤", eaters: without("서연", "하은") },
      { amount: 14300, payer: "민재", eaters: without("도윤") },
      { amount: 10000, payer: "하은", eaters: without("지우", "민재") },
    ]);
    expect(r?.people).toEqual([
      { member: "지우", paid: 128000, ate: 50741, diff: 77259 },
      { member: "도윤", paid: 64700, ate: 50501, diff: 14199 },
      { member: "서연", paid: 0, ate: 32508, diff: -32508 },
      { member: "민재", paid: 14300, ate: 50741, diff: -36441 },
      { member: "하은", paid: 10000, ate: 32509, diff: -22509 },
    ]);
    expect(r?.sends).toEqual([
      { from: "민재", to: "지우", amount: 36441 },
      { from: "서연", to: "지우", amount: 32508 },
      { from: "하은", to: "도윤", amount: 14199 },
      { from: "하은", to: "지우", amount: 8310 },
    ]);
  });

  it("먹은 사람이 없는 항목이 하나라도 있으면 null", () => {
    expect(settle(M, [
      { amount: 1000, payer: "지우", eaters: M },
      { amount: 1000, payer: "지우", eaters: [] },
    ])).toBeNull();
  });

  it("각자 자기 것만 냈거나 항목이 없으면 보낼 돈이 없다", () => {
    expect(settle(M, [{ amount: 5000, payer: "지우", eaters: ["지우"] }])?.sends).toEqual([]);
    expect(settle(M, [])?.sends).toEqual([]);
  });

  it("무작위 모임 2,000개에서 돈이 새지 않는다", () => {
    let seed = 20261225; // 실패하면 같은 모임으로 다시 확인할 수 있게 고정한다
    const rand = (n: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return Math.floor((seed / 2 ** 32) * n);
    };
    for (let i = 0; i < 2000; i++) {
      const members = Array.from({ length: 2 + rand(11) }, (_, k) => `m${k}`);
      const expenses: Expense[] = Array.from({ length: 1 + rand(10) }, () => {
        const keep = members[rand(members.length)];
        return {
          amount: 1 + rand(rand(2) ? 300000 : 20),
          payer: members[rand(members.length)],
          eaters: members.filter((m) => m === keep || rand(3) > 0),
        };
      });
      for (const e of expenses) {
        const shares = split(e, members)!.shares;
        expect(Object.values(shares).reduce((a, b) => a + b, 0)).toBe(e.amount);
        for (const m of members) if (!e.eaters.includes(m)) expect(shares[m]).toBe(0);
      }
      const { people, sends } = settle(members, expenses)!;
      expect(people.reduce((a, p) => a + p.diff, 0)).toBe(0);
      expect(sends.length).toBeLessThanOrEqual(members.length - 1);
      const balance = new Map(people.map((p) => [p.member, p.diff]));
      for (const s of sends) {
        expect(s.amount).toBeGreaterThan(0);
        balance.set(s.from, balance.get(s.from)! + s.amount);
        balance.set(s.to, balance.get(s.to)! - s.amount);
      }
      expect([...balance.values()].every((v) => v === 0)).toBe(true);
    }
  });
});
