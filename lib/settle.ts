// 정산 계산. 금액은 모두 원 단위 정수다. 남는 몇 원은 결제한 사람이, 결제한 사람이 안 먹었으면 첫 번째로 먹은 사람이 낸다.

export type Expense = { amount: number; payer: string; eaters: string[] };
export type Split = { each: number; left: number; extra: string; shares: Record<string, number> };
export type Person = { member: string; paid: number; ate: number; diff: number };
export type Send = { from: string; to: string; amount: number };

/** 한 항목을 먹은 사람끼리 나눈다. 먹은 사람이 없으면 null. members는 모임의 멤버 순서다. */
export function split({ amount, payer, eaters }: Expense, members: string[]): Split | null {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new RangeError(`금액은 1원 이상의 정수여야 합니다: ${amount}`);
  if (new Set(members).size !== members.length) throw new Error("멤버가 겹칩니다.");
  if (![payer, ...eaters].every((m) => members.includes(m))) throw new Error("모임에 없는 사람이 있습니다.");

  const ate = members.filter((m) => eaters.includes(m));
  if (!ate.length) return null;
  const each = Math.floor(amount / ate.length);
  const left = amount - each * ate.length;
  const extra = ate.includes(payer) ? payer : ate[0];
  const shares = Object.fromEntries(members.map((m) => [m, ate.includes(m) ? each + (m === extra ? left : 0) : 0]));
  return { each, left, extra, shares };
}

/** 모임 전체를 정산한다. 먹은 사람이 없는 항목이 하나라도 있으면 null. */
export function settle(members: string[], expenses: Expense[]): { people: Person[]; sends: Send[] } | null {
  const splits = expenses.map((e) => split(e, members));
  if (!splits.every((s) => s !== null)) return null;

  const people = members.map((member) => {
    const paid = expenses.reduce((sum, e) => sum + (e.payer === member ? e.amount : 0), 0);
    const ate = splits.reduce((sum, s) => sum + s.shares[member], 0);
    return { member, paid, ate, diff: paid - ate };
  });
  return { people, sends: pair(people) };
}

// 가장 많이 보낼 사람과 가장 많이 받을 사람을 차례로 짝짓는다. 최소 횟수를 보장하지는 않는다.
function pair(people: Person[]): Send[] {
  const rest = people.map(({ member, diff }) => ({ member, diff }));
  const sends: Send[] = [];
  while (rest.some((p) => p.diff > 0)) {
    const to = rest.reduce((a, b) => (b.diff > a.diff ? b : a));
    const from = rest.reduce((a, b) => (b.diff < a.diff ? b : a));
    const amount = Math.min(to.diff, -from.diff);
    sends.push({ from: from.member, to: to.member, amount });
    to.diff -= amount;
    from.diff += amount;
  }
  return sends;
}
