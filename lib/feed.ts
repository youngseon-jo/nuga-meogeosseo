// 내 피드: 여러 브라우저가 함께 쓰는 '내 모임과 그룹 목록'. 여기에는 토큰과 내 이름, 붐따 연결만 담고 모임 내용은 담지 않는다.
import type { Boomdda, Gathering } from "./gathering";
import type { GroupData, SavedGroup } from "./group";
import { TOKEN, type SharedData } from "./shared";

export type FeedEntry = { token: string; me?: string; boomdda?: Boomdda };
export type FeedData = { gatherings: FeedEntry[]; groups: FeedEntry[] };
/** 서버의 답. 목록과 함께 각 모임과 그룹의 지금 내용을 준다. 서버에 없는 것은 빠진다. */
export type FeedSnapshot = {
  version: number; data: FeedData;
  gatherings: { token: string; data: SharedData }[];
  groups: { token: string; data: GroupData; gatherings: string[] }[];
};
/** 이 브라우저에 두는 연결. base는 마지막으로 서버와 맞춘 목록, gone은 링크가 바뀌어 끊긴 상태 */
export type SavedFeed = { token: string; base: FeedData; gone?: boolean };

export const NOTHING: FeedData = { gatherings: [], groups: [] };
const KINDS = ["gatherings", "groups"] as const;
export const MAX_GATHERINGS = 300, MAX_GROUPS = 50;
const MAX_BYTES = 200_000;

/** 밖에서 받은 목록을 검사해 아는 값만 남긴다. 이상하거나 너무 크면 null. */
export function parseFeed(value: unknown): FeedData | null {
  try {
    const v = value as FeedData;
    if (v.gatherings.length > MAX_GATHERINGS || v.groups.length > MAX_GROUPS) return null;
    const text = (s: unknown, max: number) => {
      if (typeof s !== "string" || !s || s.length > max) throw new Error("이상한 값");
      return s;
    };
    const whole = (n: number) => {
      if (!Number.isSafeInteger(n) || n < 1) throw new Error("이상한 값");
      return n;
    };
    const entry = ({ token, me, boomdda }: FeedEntry): FeedEntry => {
      if (!TOKEN.test(text(token, 22))) throw new Error("이상한 값");
      return {
        token, ...(me === undefined ? {} : { me: text(me, 10) }),
        ...(boomdda === undefined ? {} : {
          boomdda: {
            key: text(boomdda.key, 30),
            links: Object.fromEntries(Object.entries(boomdda.links).map(([id, l]) => [text(id, 30),
              { entry: whole(l.entry), amount: whole(l.amount), ...(l.name === undefined ? {} : { name: text(l.name, 20) }) }])),
          },
        }),
      };
    };
    const data = { gatherings: v.gatherings.map(entry), groups: v.groups.map(entry) };
    if (KINDS.some((k) => new Set(data[k].map((e) => e.token)).size < data[k].length)) return null;
    return new TextEncoder().encode(JSON.stringify(data)).length > MAX_BYTES ? null : data;
  } catch {
    return null;
  }
}

/** 이 브라우저의 목록에서 이어지는 것만 뽑는다. 링크 없는 모임은 이 기기에만 있어서 뺀다. */
export function entries(list: Gathering[], groups: SavedGroup[]): FeedData {
  const pick = (token: string, me?: string, boomdda?: Boomdda): FeedEntry => ({ token, ...(me ? { me } : {}), ...(boomdda ? { boomdda } : {}) });
  const once = (all: FeedEntry[]) => all.filter((e, i) => all.findIndex((x) => x.token === e.token) === i);
  return {
    gatherings: once(list.flatMap((g) => (g.shared ? [pick(g.shared, g.me, g.boomdda)] : []))),
    groups: once(groups.map((g) => pick(g.token, g.me))),
  };
}

/** base 뒤로 이 브라우저(local)와 서버(remote)에서 바뀐 것을 합친다. 처음 이을 때 base는 NOTHING이라 아무것도 지우지 않는다. */
export function merge(base: FeedData, local: FeedData, remote: FeedData): FeedData {
  const one = (kind: (typeof KINDS)[number]) => {
    const [was, mine, theirs] = [base, local, remote].map((d) => new Map(d[kind].map((e) => [e.token, e])));
    const added = local[kind].filter((e) => !theirs.has(e.token) && !was.has(e.token));
    const kept = remote[kind].filter((e) => mine.has(e.token) || !was.has(e.token)).map((r): FeedEntry => {
      const l = mine.get(r.token), b = was.get(r.token);
      if (!l) return r;
      // 내 이름이 빈 것은 바꾼 것이 아니다. 다른 브라우저에서 이름을 고치면 여기 이름이 잠깐 빈다.
      const me = b && l.me && l.me !== b.me ? l.me : r.me ?? l.me;
      // 가져온 기록을 모두 합쳐야 같은 지출을 또 가져오지 않는다. key는 하나로 맞춰야 붐따가 지운 지출을 찾는다.
      const boomdda = l.boomdda || r.boomdda
        ? { key: (r.boomdda ?? l.boomdda)!.key, links: { ...r.boomdda?.links, ...l.boomdda?.links } } : undefined;
      return { token: r.token, ...(me ? { me } : {}), ...(boomdda ? { boomdda } : {}) };
    });
    return [...added, ...kept];
  };
  return { gatherings: one("gatherings"), groups: one("groups") };
}

/** 순서만 다르면 같은 것으로 본다. */
export function same(a: FeedData, b: FeedData): boolean {
  const plain = (d: FeedData) => JSON.stringify(KINDS.map((k) => d[k].map((e) => JSON.stringify([
    e.token, e.me ?? "", e.boomdda?.key ?? "",
    Object.entries(e.boomdda?.links ?? {}).map(([id, l]) => JSON.stringify([id, l.entry, l.amount, l.name ?? ""])).sort(),
  ])).sort()));
  return plain(a) === plain(b);
}

/** 이 브라우저에서 바꾼 것 가운데 아직 서버에 없는 것이 있는지 */
export const pending = (base: FeedData, local: FeedData) => !same(merge(base, local, base), base);

/** 사본과 서버 내용 가운데 내 이름이 있는 쪽을 고른다. 한쪽이 이름을 바꾸기 전 내용일 수 있다. 둘 다 없으면 이름을 다시 고르게 한다. */
function choose<T extends { members: string[] }>(me: string | undefined, fresh: T | undefined, copy: T | undefined) {
  const has = (d?: T) => !!me && !!d?.members.includes(me);
  const data = has(fresh) ? fresh : has(copy) ? copy : fresh ?? copy;
  return data && { data, me: has(data) ? me : undefined };
}

/** 합친 목록대로 이 브라우저의 모임을 고친다. 링크 없는 모임은 그대로 둔다. */
export function placeGatherings(list: Gathering[], want: FeedEntry[], fresh: FeedSnapshot["gatherings"]): Gathering[] {
  const left = new Map(want.map((e) => [e.token, e]));
  const server = new Map(fresh.map((g) => [g.token, g.data]));
  const make = (e: FeedEntry, copy?: Gathering): Gathering[] => {
    const found = choose<SharedData>(e.me, server.get(e.token), copy);
    if (!found) return [];
    const { name, date, members, expenses } = found.data;
    return [{
      id: copy?.id ?? `s-${e.token}`, name, date, members, expenses, shared: e.token,
      ...(found.me ? { me: found.me } : {}), ...(e.boomdda ? { boomdda: e.boomdda } : {}),
    }];
  };
  const kept = list.flatMap((g) => {
    if (!g.shared) return [g];
    const e = left.get(g.shared);
    left.delete(g.shared);
    return e ? make(e, g) : [];
  });
  return [...[...left.values()].flatMap((e) => make(e)), ...kept];
}

export function placeGroups(list: SavedGroup[], want: FeedEntry[], fresh: FeedSnapshot["groups"]): SavedGroup[] {
  const server = new Map(fresh.map((g) => [g.token, g]));
  const copies = new Map(list.map((g) => [g.token, g]));
  return want.flatMap((e) => {
    const copy = copies.get(e.token), now = server.get(e.token);
    const found = choose<GroupData>(e.me, now?.data, copy);
    if (!found) return [];
    return [{
      token: e.token, name: found.data.name, members: found.data.members,
      gatherings: now?.gatherings ?? copy?.gatherings ?? [], ...(found.me ? { me: found.me } : {}),
    }];
  });
}

/** 이 브라우저에 내용을 둘 수 있는 것만 남긴다. 서버에서 사라져 받지 못한 모임을 '여기서 지웠다'로 오해하지 않게 한다. */
export function held(data: FeedData, local: FeedData, snap: FeedSnapshot): FeedData {
  const one = (kind: (typeof KINDS)[number]) => {
    const known = new Set([...local[kind], ...snap[kind]].map((e) => e.token));
    return data[kind].filter((e) => known.has(e.token));
  };
  return { gatherings: one("gatherings"), groups: one("groups") };
}

/** 저장된 글자를 연결로 되돌린다. 목록 저장소를 함께 쓰려고 0개나 1개짜리 목록으로 둔다. */
export function parseSavedFeed(raw: string | null): SavedFeed[] | null {
  if (raw === null) return [];
  try {
    const list = JSON.parse(raw) as SavedFeed[];
    return Array.isArray(list) && list.every((f) => TOKEN.test(f.token) && parseFeed(f.base)) ? list : null;
  } catch {
    return null;
  }
}

/** 붙여 넣은 글에서 내 피드 링크를 찾는다. 앞뒤에 다른 말이 있어도 된다. */
export const feedToken = (text: string) => /(?:\/feed#|^\s*#?)([A-Za-z0-9_-]{22})(?![A-Za-z0-9_-])/.exec(text)?.[1] ?? null;
