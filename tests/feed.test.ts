import { describe, expect, it } from "vitest";
import { entries, feedToken, held, merge, NOTHING, parseFeed, parseSavedFeed, pending, placeGatherings, placeGroups, same, type FeedData, type FeedEntry } from "../lib/feed";
import { parseGatherings, type Gathering } from "../lib/gathering";
import { parseGroups } from "../lib/group";

const [A, B, C, D] = ["a", "b", "c", "d"].map((c) => c.repeat(22));
const feed = (...gatherings: FeedEntry[]): FeedData => ({ gatherings, groups: [] });
const tokens = (d: FeedData) => d.gatherings.map((e) => e.token).sort();
const link = (entry: number) => ({ entry, amount: 1000, name: "밥" });
const content = { name: "회식", date: "2026-12-20", members: ["지우", "도윤"], expenses: [] };
const meeting = (token: string, more: Partial<Gathering> = {}): Gathering => ({ id: token[0], ...content, shared: token, me: "지우", ...more });

describe("합치기", () => {
  it("처음 이을 때는 양쪽을 모두 남긴다", () => {
    expect(tokens(merge(NOTHING, feed({ token: A }, { token: B }), feed({ token: B }, { token: C })))).toEqual([A, B, C]);
  });
  it("양쪽에서 새로 만든 것은 남고, 한쪽에서 지운 것은 지워진다", () => {
    const base = feed({ token: A }, { token: B });
    expect(tokens(merge(base, feed({ token: A }, { token: C }), feed({ token: B }, { token: D })))).toEqual([C, D]);
  });
  it("지웠다가 다시 연 모임은 남는다", () => expect(tokens(merge(NOTHING, feed({ token: A }), feed()))).toEqual([A]));
  it("그룹도 같은 규칙이다", () => {
    const g = (...t: string[]): FeedData => ({ gatherings: [], groups: t.map((token) => ({ token })) });
    expect(merge(g(A, B), g(A), g(A, B, C)).groups.map((e) => e.token)).toEqual([A, C]);
  });

  const me = (b?: string, l?: string, r?: string) => {
    const e = (name?: string) => feed({ token: A, ...(name ? { me: name } : {}) });
    return merge(b === undefined ? NOTHING : e(b), e(l), e(r)).gatherings[0].me;
  };
  it("내 이름은 여기서 바꿨을 때만 여기 것을 쓴다", () => {
    expect(me("지우", "지우2", "지우")).toBe("지우2");
    expect(me("지우", "지우", "지우2")).toBe("지우2");
    expect(me(undefined, "지우", "도윤")).toBe("도윤");
    expect(me(undefined, "지우", undefined)).toBe("지우");
  });
  it("다른 브라우저에서 이름을 고쳐 여기 이름이 비어도 그쪽 이름을 지우지 않는다", () => {
    expect(me("지우", undefined, "지우2")).toBe("지우2");
    expect(pending(feed({ token: A, me: "지우" }), feed({ token: A }))).toBe(false);
  });
  it("붐따에서 가져온 기록은 모두 합치고 key는 서버 것으로 맞춘다", () => {
    const [entry] = merge(NOTHING, feed({ token: A, boomdda: { key: "mine", links: { x: link(1) } } }), feed({ token: A, boomdda: { key: "server", links: { y: link(2) } } })).gatherings;
    expect(entry.boomdda).toEqual({ key: "server", links: { x: link(1), y: link(2) } });
    expect(merge(NOTHING, feed({ token: A, boomdda: { key: "mine", links: {} } }), feed({ token: A })).gatherings[0].boomdda!.key).toBe("mine");
  });
  it("순서만 다르면 맞추지 않고, 지출만 바뀌어도 맞추지 않는다", () => {
    expect(same(feed({ token: A }, { token: B }), feed({ token: B }, { token: A }))).toBe(true);
    const list = [meeting(A)];
    const base = entries(list, []);
    expect(pending(base, entries([meeting(A, { name: "새 이름" })], []))).toBe(false);
    expect(pending(base, entries([meeting(A, { me: "도윤" })], []))).toBe(true);
    expect(pending(base, entries([], []))).toBe(true);
  });
});

describe("이 브라우저에 놓기", () => {
  const readable = (list: Gathering[]) => parseGatherings(JSON.stringify(list));
  it("링크 없는 모임은 뽑지도 지우지도 않는다", () => {
    const only = meeting(A, { id: "only", shared: undefined });
    expect(entries([only], [])).toEqual(NOTHING);
    expect(placeGatherings([only, meeting(B)], [], [])).toEqual([only]);
  });
  it("없던 모임은 서버 내용으로 채우고 앱이 읽을 수 있다", () => {
    const list = placeGatherings([], [{ token: A, me: "지우" }], [{ token: A, data: content }]);
    expect(list).toEqual([{ id: `s-${A}`, ...content, shared: A, me: "지우" }]);
    expect(readable(list)).toEqual(list);
  });
  it("내 이름이 있는 쪽 내용을 쓰고, 둘 다 없으면 다시 고르게 한다", () => {
    const old = { token: A, data: content }, renamed = { ...content, members: ["지우2", "도윤"] };
    expect(placeGatherings([meeting(A, { ...renamed, me: "지우2" })], [{ token: A, me: "지우2" }], [old])[0]).toMatchObject({ members: ["지우2", "도윤"], me: "지우2" });
    expect(placeGatherings([meeting(A)], [{ token: A, me: "지우2" }], [{ token: A, data: renamed }])[0].me).toBe("지우2");
    const [lost] = placeGatherings([meeting(A)], [{ token: A, me: "없음" }], [old]);
    expect(lost.me).toBeUndefined();
    expect(readable([lost])).toEqual([lost]);
  });
  it("서버에서 사라져 받지 못한 모임은 지운 것으로 적지 않는다", () => {
    const merged = feed({ token: A }, { token: B });
    expect(tokens(held(merged, feed({ token: A }), { version: 1, data: merged, gatherings: [], groups: [] }))).toEqual([A]);
  });
  it("그룹도 앱이 읽을 수 있게 놓는다", () => {
    const list = placeGroups([], [{ token: A, me: "없음" }, { token: B, me: "지우" }], [A, B].map((token) => ({ token, data: { name: "동네", members: ["지우", "도윤"] }, gatherings: [C] })));
    expect(list.map((g) => g.me)).toEqual([undefined, "지우"]);
    expect(parseGroups(JSON.stringify(list))).toEqual(list);
  });
});

describe("검사", () => {
  const good: FeedData = { gatherings: [{ token: A, me: "지우", boomdda: { key: "k", links: { x: link(1) } } }], groups: [{ token: B }] };
  it("아는 값만 남긴다", () => {
    expect(parseFeed({ ...good, extra: 1, groups: [{ token: B, name: "x" }] })).toEqual(good);
    expect(parseSavedFeed(JSON.stringify([{ token: C, base: good }]))).toEqual([{ token: C, base: good }]);
    expect(parseSavedFeed(null)).toEqual([]);
    expect(parseSavedFeed("깨진값")).toBeNull();
  });
  it.each([null, {}, feed({ token: "../x" }), feed({ token: A }, { token: A }), feed({ token: A, me: "가".repeat(11) }),
    feed({ token: A, boomdda: { key: "k", links: { x: { entry: 1.5, amount: 1 } } } }),
    feed(...Array.from({ length: 301 }, (_, i) => ({ token: String(i).padStart(22, "0") })))])("이상하거나 너무 많으면 null (%#)", (v) => expect(parseFeed(v)).toBeNull());
  it("붙여 넣은 글에서 내 피드 링크만 찾는다", () => {
    expect(feedToken(`나만 쓰는 링크예요. https://x.app/feed#${A} 친구에게 보내지 마세요`)).toBe(A);
    expect(feedToken(` ${A} `)).toBe(A);
    for (const bad of ["", `https://x.app/s/${A}`, `https://x.app/feed#${A}x`, `https://x.app/group/${A}`]) expect(feedToken(bad)).toBeNull();
  });
});
