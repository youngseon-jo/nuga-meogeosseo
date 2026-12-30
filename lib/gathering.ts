import { settle, split, type Expense, type Person, type Send } from "./settle";

export type Item = Expense & { id: string; name: string };
/**
 * members의 첫 번째는 모임을 만든 사람이다. 이름이 곧 구분값이라 겹치지 않는다.
 * shared는 함께 쓰는 링크의 토큰, me는 이 기기에서 고른 내 이름(없으면 첫 번째)이다.
 */
export type Gathering = { id: string; name: string; date: string; members: string[]; expenses: Item[]; shared?: string; me?: string; boomdda?: Boomdda };
/** 이 기기에만 두는 붐따 연결. links는 지출 id → 가져온 붐따 기록과 그때 금액, 이름. 이름이 없으면 이름 바꾸기 전에 가져온 것 */
export type Boomdda = { key: string; links: Record<string, { entry: number; amount: number; name?: string }> };

export const MAX_AMOUNT = 100_000_000;

/** "12,000원" 같은 입력을 정수로 바꾼다. 1원~1억 원이 아니면 null. */
export function parseAmount(text: string): number | null {
  const digits = text.replace(/[,\s원]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits);
  return n >= 1 && n <= MAX_AMOUNT ? n : null;
}

export const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
/** 표의 좁은 칸에 쓰는 금액. 백만 원부터는 만 단위 아래를 버리고 보여 준다. */
export const short = (n: number) => (n >= 1_000_000 ? `${Math.floor(n / 10_000).toLocaleString("ko-KR")}만` : n.toLocaleString("ko-KR"));
export const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + short(Math.abs(n));
export const owe = (n: number) => (n > 0 ? "받을 돈" : n < 0 ? "보낼 돈" : "정산할 돈");
export const day = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;

export const total = (g: Gathering) => g.expenses.reduce((sum, e) => sum + e.amount, 0);
export const result = (g: Gathering) => settle(g.members, g.expenses);

/** 내 차액. 먹은 사람이 없는 지출이 있으면 null. */
export const mine = (g: Gathering) => result(g)?.people.find((p) => p.member === (g.me ?? g.members[0]))?.diff ?? null;

/** 칭호 3개. 모두 똑같이 먹었으면 null. */
export function titles(people: Person[]) {
  if (new Set(people.map((p) => p.ate)).size < 2) return null;
  const who = (key: "paid" | "ate", pick: (...n: number[]) => number) => {
    const v = pick(...people.map((p) => p[key]));
    return people.filter((p) => p[key] === v).map((p) => p.member).join(", ");
  };
  return { paidMost: who("paid", Math.max), ateMost: who("ate", Math.max), ateLeast: who("ate", Math.min) };
}

/** 단톡방에 보낼 문구 */
export function message(g: Gathering, sends: Send[], link?: string): string {
  const lines = sends.length
    ? [...sends.map((s) => `${s.from} 님이 ${s.to} 님에게 ${won(s.amount)}`), "", "안 보내는 사람 붐따."]
    : ["서로 보낼 돈이 없어요."];
  return [`[${g.name}] 정산이에요`, `모두 ${won(total(g))} 썼어요.`, "", ...lines, ...(link ? ["", link] : [])].join("\n");
}

/** 총무봇 한마디. 지출이 한 건 이상 있을 때만 부른다. */
export function botLine({ members, expenses }: Gathering): string {
  const empty = expenses.find((e) => !e.eaters.length);
  if (empty) return `‘${empty.name}’ 먹은 사람이 없대요. 그럼 누가 먹었어요?`;
  const ghost = expenses.length > 1 && members.find((m) => expenses.every((e) => !e.eaters.includes(m)));
  if (ghost) return `${ghost} 님은 하나도 안 먹었네요. 자리만 빛내 주셨군요.`;
  if (expenses.every((e) => e.eaters.length === members.length)) return "전원이 전부 다 먹은 걸로 돼 있어요. 진짜요?";
  const gift = expenses.find((e) => !e.eaters.includes(e.payer));
  if (gift) return `‘${gift.name}’, ${gift.payer} 님이 사 놓고 안 먹었네요. 통이 크시네요.`;
  const top = expenses.reduce((a, b) => (b.amount > a.amount ? b : a));
  return `‘${top.name}’ ${won(top.amount)}. ${top.eaters.length}명이 먹은 거 확실해요?`;
}

/** 나누고 남은 돈을 누가 냈는지 */
export const leftovers = (g: Gathering) => g.expenses.flatMap((e) => {
  const s = split(e, g.members);
  return s?.left ? [`${e.name} ${won(s.left)}은 ${s.extra} 님`] : [];
});

/** 저장된 글자를 모임 목록으로 되돌린다. 하나라도 이상하면 null. */
export function parseGatherings(raw: string | null): Gathering[] | null {
  if (raw === null) return [];
  try {
    const list = JSON.parse(raw);
    const text = (v: unknown) => typeof v === "string";
    const ok = Array.isArray(list) && list.every((g) =>
      text(g.id) && text(g.name) && /^\d{4}-\d{2}-\d{2}$/.test(g.date) && g.members.length > 1 && g.members.every(text)
      && g.expenses.every((e: Item) => text(e.id) && text(e.name) && Array.isArray(e.eaters))
      && (g.shared === undefined || /^[A-Za-z0-9_-]{22}$/.test(g.shared))
      && (g.me === undefined || g.members.includes(g.me)));
    if (!ok) return null;
    list.forEach(result); // 금액이나 이름이 잘못됐으면 오류가 난다
    return list;
  } catch {
    return null;
  }
}
