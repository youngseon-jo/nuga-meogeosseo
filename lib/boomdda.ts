// 붐따(가계부) 연동. 키 없이 화면을 오가며, 주고받는 내용은 주소의 # 뒤에 담는다.
import { MAX_AMOUNT, type Gathering } from "./gathering";
import { split } from "./settle";
import type { Item } from "./gathering";

export const BOOMDDA = process.env.NEXT_PUBLIC_BOOMDDA_URL ?? "";
export type BoomddaEntry = { id: number; name: string; amount: number; date: string; rename?: string };
/** 붐따의 nugaName과 같아야 한다. 바꾸지 않은 이름을 바꾼 것으로 보지 않으려고 가져올 때와 비교할 때 함께 쓴다. */
const tidy = (name: unknown, max = 20) => String(name ?? "").trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, "").trim();

export function encode(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decode(text: string): unknown {
  try {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
}

/**
 * 붐따에 반영할 내용. 내가 낸 것은 붐따에서 가져온 지출만 고치고(원본이 있어야 한다. 이름은 바꿨을 때만 rename으로 보낸다),
 * 친구가 낸 것은 내 몫을 새로 적는다. 계산할 수 없거나 가져온 금액을 바꿨으면 이유를 돌려준다.
 */
export function applyRequest(g: Gathering, me = g.me ?? g.members[0]) {
  const links = g.boomdda?.links ?? {};
  const items = [];
  let skipped = 0;
  for (const e of g.expenses) {
    const s = split(e, g.members);
    if (!s) return { error: "먹은 사람이 없는 지출이 있어요." };
    const link = links[e.id];
    if (link && link.amount !== e.amount) return { error: `‘${e.name}’ 금액이 붐따에서 가져온 것과 달라요. 금액을 ${link.amount.toLocaleString("ko-KR")}원으로 되돌려 주세요.` };
    const rename = e.payer === me && link?.name && tidy(e.name) !== link.name ? tidy(e.name) : "";
    if (e.payer === me && !link) skipped++;
    else items.push({
      item: e.id, entry: e.payer === me ? link.entry : null, original: e.payer === me ? link.amount : null,
      share: s.shares[me], name: e.name, date: g.date, ...(rename ? { rename } : {}),
    });
  }
  return { items, keep: g.expenses.map((e) => e.id), skipped };
}

/** 붐따에서 고른 지출을 모임의 지출로 바꾼다. 이미 가져온 것과 이상한 것은 뺀다. */
export function imported(g: Gathering, entries: unknown, newId: () => string, me = g.me ?? g.members[0]) {
  const links = { ...g.boomdda?.links };
  const used = new Set(g.expenses.flatMap((e) => links[e.id]?.entry ?? []));
  const items: Item[] = [];
  for (const entry of Array.isArray(entries) ? (entries as BoomddaEntry[]).slice(0, 200) : []) {
    const name = tidy(entry?.name);
    if (!name || !Number.isSafeInteger(entry.id) || !Number.isSafeInteger(entry.amount) || entry.amount < 1 || entry.amount > MAX_AMOUNT || used.has(entry.id)) continue;
    used.add(entry.id);
    const id = newId();
    links[id] = { entry: entry.id, amount: entry.amount, name };
    items.push({ id, name: tidy(entry.rename) || name, amount: entry.amount, payer: me, eaters: g.members });
  }
  return { items, links };
}

/**
 * 붐따 그룹을 그룹 만들기 화면에 채울 이름으로 바꾼다. 이상하면 null.
 * 이름은 10자까지라 줄이고, 같아진 이름은 '민수', '민수2'로 구분한다. 한 사람도 빼지 않는다. changed는 바뀐 이름이 있는지.
 */
export function importedGroup(value: unknown) {
  const v = value as { name?: unknown; me?: unknown; members?: unknown } | null;
  if (typeof v?.name !== "string" || typeof v.me !== "string" || !Array.isArray(v.members) || !v.members.length || v.members.length > 200) return null;
  const given = [v.me, ...v.members];
  if (!given.every((n): n is string => typeof n === "string")) return null;
  const short = given.map((n) => tidy(n, 10) || "이름");
  const used = new Set<string>();
  const [me, ...friends] = short.map((n) => {
    let name = n;
    // 뒤에 원래 '민수2'인 사람이 있으면 그 이름은 비켜 간다.
    for (let i = 2; used.has(name) || (name !== n && short.includes(name)); i++) name = tidy(n, 10 - String(i).length) + i;
    used.add(name);
    return name;
  });
  const name = tidy(v.name);
  return { name, me, friends, changed: name !== v.name.trim() || [me, ...friends].some((n, i) => n !== given[i].trim()) };
}
