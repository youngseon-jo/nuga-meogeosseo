"use client";

// 이 브라우저의 목록과 서버의 내 피드를 맞춘다. 규칙은 lib/feed.ts에 있다.
import { useSyncExternalStore } from "react";
import { entries, held, merge, NOTHING, parseFeed, pending, placeGatherings, placeGroups, same, type FeedData, type FeedSnapshot, type SavedFeed } from "./feed";
import { parseGroup } from "./group";
import { ShareError } from "./share-client";
import { parseShared } from "./shared";
import { feedStore, gatheringStore, groupStore, update, updateGroups } from "./store";

/** ok 말고는 이 브라우저의 목록을 바꾸지 않았다. off: 켜지 않음, gone: 링크가 바뀜, busy: 이미 다른 피드에 이어짐, full: 너무 많음, broken: 이 브라우저의 저장 내용을 읽거나 쓸 수 없음 */
export type SyncResult = "ok" | "off" | "gone" | "busy" | "full" | "broken" | "offline";

async function call(method: string, token?: string, body?: unknown): Promise<Response> {
  const res = await fetch("/api/feed", {
    method, cache: "no-store", signal: AbortSignal.timeout(10_000),
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new ShareError(res.status);
  return res;
}

export async function fetchFeed(token: string): Promise<FeedSnapshot> {
  const v = (await (await call("GET", token)).json()) as FeedSnapshot;
  const data = parseFeed(v.data);
  if (!data) throw new ShareError(500);
  return {
    version: v.version, data,
    gatherings: v.gatherings.flatMap(({ token: t, data: d }) => { const data = parseShared(d); return data ? [{ token: t, data }] : []; }),
    groups: v.groups.flatMap(({ token: t, data: d, gatherings }) => { const data = parseGroup(d); return data ? [{ token: t, data, gatherings }] : []; }),
  };
}

function readLocal(): FeedData | null {
  const list = gatheringStore.read(), groups = groupStore.read();
  return list && groups && entries(list, groups);
}
const saveFeed = (feed: SavedFeed | null) => feedStore.update(() => (feed ? [feed] : []));

// 한 번에 하나씩 한다. 다른 탭과도 겹치지 않게 하고, 잠금이 없는 브라우저에서는 서버의 버전 비교가 막는다.
let queue: Promise<unknown> = Promise.resolve();
function alone<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(() => (globalThis.navigator?.locks ? navigator.locks.request("nuga-feed", run) as Promise<T> : run()));
  queue = next.catch(() => {});
  return next;
}

/** feed와 이 브라우저를 맞추고, 성공했을 때만 연결을 저장한다. */
async function run(feed: SavedFeed): Promise<SyncResult> {
  const linked = () => { const now = feedStore.read()?.[0]; return now && !now.gone ? now.token : null; };
  const start = linked();
  for (let i = 0; i < 5; i++) {
    let snap: FeedSnapshot;
    try {
      snap = await fetchFeed(feed.token);
    } catch (e) {
      if (!(e instanceof ShareError && e.status === 404)) return "offline";
      // 이어 둔 피드일 때만 끊겼다고 적는다. 목록은 그대로 둔다.
      if (feedStore.read()?.[0]?.token === feed.token) saveFeed({ ...feed, gone: true });
      return "gone";
    }
    // 잠금이 없는 브라우저의 다른 탭이 그사이 내보냈으면 멈춘다. 비운 목록을 '지웠다'로 오해한다.
    if (linked() !== start) return "offline";
    const local = readLocal();
    if (!local) return "broken";
    // 저장 공간이 통째로 사라진 것은 지운 것이 아니다. 서버 목록으로 되살린다.
    const base = {
      gatherings: gatheringStore.missing() ? [] : feed.base.gatherings,
      groups: groupStore.missing() ? [] : feed.base.groups,
    };
    const merged = merge(base, local, snap.data);
    if (!parseFeed(merged)) return "full";
    if (!same(merged, snap.data)) {
      try {
        await call("PUT", feed.token, { version: snap.version, data: merged });
      } catch (e) {
        if (e instanceof ShareError && e.status === 409) continue;
        return "offline";
      }
    }
    if (linked() !== start) return "offline";
    // 답을 기다리는 동안 이 브라우저에서 바뀐 것을 덮지 않는다.
    const now = (list = gatheringStore.read()!, groups = groupStore.read()!) => merge(local, entries(list, groups), merged);
    // 연결을 마지막에 저장한다. 먼저 저장하고 꺼지면 아직 못 받은 모임을 '지웠다'로 오해한다.
    const saved = readLocal()
      && update((list) => placeGatherings(list, now(list).gatherings, snap.gatherings))
      && updateGroups((groups) => placeGroups(groups, now(undefined, groups).groups, snap.groups))
      && saveFeed({ token: feed.token, base: held(merged, local, snap) });
    return saved ? "ok" : "broken";
  }
  return "offline";
}

/** 마지막으로 맞춘 결과. 화면에 '아직 못 맞췄어요'를 보여 줄 때 쓴다. */
let last: SyncResult | null = null;
const listeners = new Set<() => void>();
export const useSyncResult = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => last, () => null);

export const syncFeed = () => alone(async (): Promise<SyncResult> => {
  const feed = feedStore.read()?.[0];
  last = !feed ? "off" : feed.gone ? "gone" : await run(feed);
  listeners.forEach((l) => l());
  return last;
});

/** 바뀐 것이 있을 때만 맞춘다. */
export function needsSync(): boolean {
  const feed = feedStore.read()?.[0], local = feed && readLocal();
  return !!local && !feed.gone && pending(feed.base, local);
}

/** 다른 브라우저에서 만든 피드에 이 브라우저를 잇는다. 두 목록을 합친다. */
export const joinFeed = (token: string) => alone(async (): Promise<SyncResult> => {
  // 다른 탭에서 먼저 다른 피드에 이었으면 그 목록이 이쪽으로 넘어가지 않게 멈춘다.
  const now = feedStore.read()?.[0];
  return now && !now.gone && now.token !== token ? "busy" : run({ token, base: NOTHING });
});

export const startFeed = () => alone(async (): Promise<SyncResult> => {
  const data = readLocal();
  if (!data) return "broken";
  if (!parseFeed(data)) return "full";
  const { token } = await (await call("POST", undefined, data)).json();
  return saveFeed({ token, base: data }) ? "ok" : "broken";
});

/** 예전 링크를 막고 새 링크로 바꾼다. */
export const changeLink = () => alone(async (): Promise<SyncResult> => {
  const feed = feedStore.read()?.[0];
  if (!feed) return "off";
  const { token } = await (await call("PATCH", feed.token)).json();
  return saveFeed({ ...feed, token }) ? "ok" : "broken";
});

/** 마지막으로 맞춘 뒤 이 브라우저에서만 목록을 지운다. 맞추지 못했으면 아무것도 지우지 않는다. */
export const leaveFeed = () => alone(async (): Promise<SyncResult> => {
  const feed = feedStore.read()?.[0];
  if (!feed) return "off";
  const result = await run(feed);
  if (result !== "ok") return result;
  const { base } = feedStore.read()![0];
  if (needsSync()) return "offline";
  // 연결을 먼저 끊는다. 목록을 먼저 지우고 꺼지면 다른 브라우저의 목록까지 지워진다.
  if (!saveFeed(null)) return "broken";
  const inFeed = (kind: keyof FeedData) => { const all = new Set(base[kind].map((e) => e.token)); return (t?: string) => !!t && all.has(t); };
  const [meeting, group] = [inFeed("gatherings"), inFeed("groups")];
  return update((list) => list.filter((g) => !meeting(g.shared))) && updateGroups((list) => list.filter((g) => !group(g.token))) ? "ok" : "broken";
});
