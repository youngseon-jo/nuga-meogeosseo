// 함께 쓰는 모임: 서버에 담는 내용, 내역 바꾸기, 동시에 고쳤을 때 다시 적용하기
import { parseGatherings, type Gathering, type Item } from "./gathering";

export type SharedData = Pick<Gathering, "name" | "date" | "members" | "expenses">;
export type Snapshot = { version: number; data: SharedData };

/** 내역 바꾸기 한 번. 여러 번 적용해도 결과가 같아서, 다른 사람이 먼저 고쳤으면 최신 내용에 다시 적용한다. */
export type Op =
  | ItemOp
  | { type: "member"; name: string }
  | { type: "rename"; from: string; to: string }
  | { type: "leave"; name: string }
  | { type: "info"; name: string; date: string };
export type ItemOp =
  | { type: "eat"; id: string; member: string; ate: boolean }
  | { type: "add"; item: Item; at?: number }
  | { type: "edit"; id: string; patch: Pick<Item, "name" | "amount" | "payer"> }
  | { type: "remove"; id: string };

export function apply(items: Item[], op: Op): Item[] {
  switch (op.type) {
    case "member":
    case "info":
      return items;
    case "rename":
      return items.map((e) => ({ ...e, payer: e.payer === op.from ? op.to : e.payer, eaters: e.eaters.map((m) => (m === op.from ? op.to : m)) }));
    case "leave":
      return items.map((e) => ({ ...e, eaters: e.eaters.filter((m) => m !== op.name) }));
    case "eat":
      return items.map((e) => e.id !== op.id || e.eaters.includes(op.member) === op.ate ? e
        : { ...e, eaters: op.ate ? [...e.eaters, op.member] : e.eaters.filter((m) => m !== op.member) });
    case "add":
      return items.some((e) => e.id === op.item.id) ? items : items.toSpliced(op.at ?? items.length, 0, op.item);
    case "edit":
      return items.map((e) => (e.id === op.id ? { ...e, ...op.patch } : e));
    case "remove":
      return items.filter((e) => e.id !== op.id);
  }
}

export const MAX_MEMBERS = 30;

/** 이 사람을 뺄 수 없는 이유. 뺄 수 있으면 null. */
export function stuck({ members, expenses }: SharedData, name: string): string | null {
  if (members.length <= 2) return "두 명은 있어야 정산할 수 있어요.";
  const paid = expenses.find((e) => e.payer === name);
  if (paid) return `‘${paid.name}’ 지출을 결제한 사람이라 뺄 수 없어요. 결제한 사람을 먼저 바꿔 주세요.`;
  const alone = expenses.find((e) => e.eaters.length === 1 && e.eaters[0] === name);
  return alone ? `‘${alone.name}’ 지출을 혼자 먹어서 뺄 수 없어요. 표에서 먹은 사람을 먼저 바꿔 주세요.` : null;
}

/** 지금 내용에 적용할 수 있는지. 그사이 친구가 사람을 빼거나 이름을 바꾸면 할 수 없는 일이 생긴다. */
function possible(data: SharedData, op: Op): boolean {
  const has = (name: string) => data.members.includes(name);
  switch (op.type) {
    case "eat": return has(op.member);
    case "add": return has(op.item.payer);
    case "edit": return has(op.patch.payer);
    case "rename": return has(op.from) !== has(op.to);
    case "member": return has(op.name) || data.members.length < MAX_MEMBERS;
    case "leave": return !has(op.name) || !stuck(data, op.name);
    default: return true;
  }
}

/** 모임 전체에 바꾼 것을 적용한다. 나중에 온 사람은 지난 지출에서 '안 먹음'이 되고 새 지출부터 들어간다. */
export function applyData<T extends SharedData & { me?: string }>(data: T, op: Op): T {
  if (!possible(data, op)) return data;
  switch (op.type) {
    case "info":
      return { ...data, name: op.name, date: op.date };
    case "member":
      return data.members.includes(op.name) ? data
        : { ...data, members: [...data.members, op.name] };
    case "rename":
      if (!data.members.includes(op.from)) return data;
      return {
        ...data, members: data.members.map((m) => (m === op.from ? op.to : m)), expenses: apply(data.expenses, op),
        ...(data.me === op.from ? { me: op.to } : {}),
      };
    case "leave":
      if (!data.members.includes(op.name)) return data;
      return { ...data, members: data.members.filter((m) => m !== op.name), expenses: apply(data.expenses, op) };
    case "add": {
      const item = { ...op.item, eaters: op.item.eaters.filter((m) => data.members.includes(m)) };
      return { ...data, expenses: apply(data.expenses, { ...op, item }) };
    }
    default:
      return { ...data, expenses: apply(data.expenses, op) };
  }
}

/** 되돌리기. 내가 바꾼 것만 되돌려서 그사이 친구가 고친 내용은 남는다. 바뀐 것이 없으면 null. */
export function inverse(items: Item[], op: Op): Op | null {
  if (op.type === "member" || op.type === "info" || op.type === "rename" || op.type === "leave") return null;
  if (op.type === "add") return { type: "remove", id: op.item.id };
  const at = items.findIndex((e) => e.id === op.id), item = items[at];
  if (!item) return null;
  if (op.type === "remove") return { type: "add", item, at };
  if (op.type === "edit") return { type: "edit", id: op.id, patch: { name: item.name, amount: item.amount, payer: item.payer } };
  return { type: "eat", id: op.id, member: op.member, ate: item.eaters.includes(op.member) };
}

export const TOKEN = /^[A-Za-z0-9_-]{22}$/;
const MAX_BYTES = 60_000;

/** 밖에서 받은 내용을 검사해 아는 값만 남긴다. 이상하면 null. */
export function parseShared(value: unknown): SharedData | null {
  try {
    const v = value as SharedData;
    // 정산 계산은 사람과 지출 수에 따라 느려지므로 개수를 먼저 막는다.
    if (!(v.members.length <= MAX_MEMBERS && v.expenses.length <= 200 && v.expenses.every((e) => e.eaters.length <= v.members.length))) return null;
    const data: SharedData = {
      name: v.name, date: v.date, members: [...v.members],
      expenses: v.expenses.map(({ id, name, amount, payer, eaters }) => ({ id, name, amount, payer, eaters: [...eaters] })),
    };
    const raw = JSON.stringify([{ id: "x", ...data }]);
    const short = (s: string, max: number) => s.length > 0 && s.length <= max;
    const unique = (list: string[]) => new Set(list).size === list.length;
    if (new TextEncoder().encode(raw).length > MAX_BYTES || !parseGatherings(raw)) return null;
    const ok = short(data.name, 20) && unique(data.members) && data.members.every((m) => short(m, 10))
      && unique(data.expenses.map((e) => e.id))
      && data.expenses.every((e) => short(e.id, 30) && short(e.name, 20) && e.amount <= 100_000_000 && unique(e.eaters));
    return ok ? data : null;
  } catch {
    return null;
  }
}

export type Put = (version: number, data: SharedData) => Promise<{ ok: true; version: number } | { ok: false; latest: Snapshot }>;

/** 그사이 친구가 사람을 바꿔서 적용할 수 없다. 연결 문제가 아니다. */
export class PeopleChanged extends Error {}

/** 바꾼 것을 저장한다. 그사이 누가 고쳤으면 최신 내용에 다시 적용해 저장한다. */
export async function push(put: Put, from: Snapshot, op: Op): Promise<Snapshot> {
  let base = from;
  for (let i = 0; i < 5; i++) {
    if (!possible(base.data, op)) throw new PeopleChanged();
    const data = applyData(base.data, op);
    const res = await put(base.version, data);
    if (res.ok) return { version: res.version, data };
    base = res.latest;
  }
  throw new Error("저장이 계속 겹칩니다.");
}
