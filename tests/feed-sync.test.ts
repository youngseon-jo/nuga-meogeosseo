import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../app/api/feed/route";
import type { Gathering } from "../lib/gathering";
import { changeLink, joinFeed, leaveFeed, needsSync, startFeed, syncFeed } from "../lib/feed-sync";
import { shareStore } from "../lib/share-server";
import { feedStore, gatheringStore, groupStore, update, updateGroups } from "../lib/store";

// 저장소가 다른 브라우저 두 개를 흉내 내고, 진짜 API와 메모리 저장소로 맞춘다.
const [A, B, C, G] = ["a", "b", "c", "g"].map((c) => c.repeat(22));
const content = (name: string) => ({ name, date: "2026-12-20", members: ["지우", "도윤"], expenses: [] });
const meeting = (token: string, more: Partial<Gathering> = {}): Gathering => ({ id: token, ...content(token[0]), shared: token, me: "지우", ...more });
let stores: Record<string, Map<string, string>>, full = false, hook: ((method: string) => unknown) | undefined;
const open = (name: string) => {
  const map = (stores[name] ??= new Map());
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { if (full) throw new Error("가득 참"); map.set(k, v); },
  });
};
const seen = () => gatheringStore.read()!.map((g) => g.shared ?? g.id).sort();
const token = () => feedStore.read()![0].token;
const drop = (t: string) => update((list) => list.filter((g) => g.shared !== t));
let ip = 0;

beforeEach(async () => {
  stores = {}; full = false; hook = undefined;
  const memory = globalThis as Record<string, unknown>;
  delete memory.nugaRows; delete memory.nugaGroups; delete memory.nugaFeeds;
  const store = shareStore()!;
  await store.createGroup(G, { name: "동네", members: ["지우", "도윤"] });
  for (const t of [A, B, C]) await store.create(t, content(t[0]));
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    await hook?.(init.method!);
    return api[init.method as "GET"](new Request(`http://x${url}`, { ...init, headers: { ...init.headers, "x-forwarded-for": `t${ip++}` } }));
  });
  open("카톡");
  update(() => [meeting(A), meeting("x".repeat(22), { id: "기기", shared: undefined })]);
  updateGroups(() => [{ token: G, name: "동네", members: ["지우", "도윤"], me: "지우", gatherings: [] }]);
  expect(await startFeed()).toBe("ok");
});
async function pc() {
  const t = token();
  open("PC");
  expect(await joinFeed(t)).toBe("ok");
}

describe("두 브라우저 맞추기", () => {
  it("켜지 않은 브라우저는 서버를 부르지 않는다", async () => {
    open("친구");
    hook = () => { throw new Error("부르면 안 됨"); };
    update(() => [meeting(A)]);
    expect(needsSync()).toBe(false);
    expect(await syncFeed()).toBe("off");
  });
  it("이으면 양쪽 목록, 내 이름, 그룹이 모두 나온다", async () => {
    const t = token();
    open("PC");
    update(() => [meeting(B)]);
    expect(await joinFeed(t)).toBe("ok");
    expect(seen()).toEqual([A, B]);
    expect(gatheringStore.read()!.every((g) => g.me === "지우")).toBe(true);
    expect(groupStore.read()).toMatchObject([{ token: G, name: "동네", me: "지우" }]);
    open("카톡");
    expect(await syncFeed()).toBe("ok");
    expect(seen()).toEqual([A, B, "기기"]);
  });
  it("한쪽에서 지우고 다른 쪽에서 만들어도 섞이지 않는다", async () => {
    await pc();
    update((list) => [meeting(B), ...list]);
    expect(needsSync()).toBe(true);
    open("카톡");
    drop(A);
    await syncFeed();
    open("PC");
    await syncFeed();
    expect(seen()).toEqual([B]);
    open("카톡");
    await syncFeed();
    expect(seen()).toEqual([B, "기기"]);
    expect(needsSync()).toBe(false);
  });
  it("서로 동시에 저장해도 둘 다 남는다", async () => {
    await pc();
    update((list) => [meeting(B), ...list]);
    // PC가 읽은 뒤 저장하기 전에 카톡이 먼저 저장한다.
    hook = async (method) => {
      if (method !== "PUT") return;
      hook = undefined;
      const store = shareStore()!, feed = (await store.getFeed(token()))!;
      await store.saveFeed(token(), feed.version, { ...feed.data, gatherings: [{ token: C }, ...feed.data.gatherings] });
    };
    expect(await syncFeed()).toBe("ok");
    expect(seen()).toEqual([A, B, C]);
  });
  it("답을 기다리는 동안 만든 모임과 지운 모임을 되돌리지 않는다", async () => {
    await pc();
    hook = () => { hook = undefined; update((list) => [meeting(B), ...list]); };
    await syncFeed();
    expect(seen()).toEqual([A, B]);
    update((list) => [meeting(C), ...list]);
    hook = (method) => { if (method === "PUT") { hook = undefined; drop(A); } };
    await syncFeed();
    expect(seen()).toEqual([B, C]);
    expect(needsSync()).toBe(true);
    await syncFeed();
    open("카톡");
    await syncFeed();
    expect(seen()).toEqual([B, C, "기기"]);
  });
  it("목록 저장 공간이 사라지면 지우지 않고 되살린다", async () => {
    await pc();
    stores.PC.delete("nuga-meogeosseo");
    expect(await syncFeed()).toBe("ok");
    expect(seen()).toEqual([A]);
    stores.PC.delete("nuga-meogeosseo");
    update((list) => list.map((g) => g)); // 열려 있던 모임 화면이 사본을 고친다
    expect(await syncFeed()).toBe("ok");
    expect(seen()).toEqual([A]);
    stores.PC.set("nuga-meogeosseo", "깨진값");
    expect(await syncFeed()).toBe("broken");
    open("카톡");
    await syncFeed();
    expect(seen()).toEqual([A, "기기"]);
  });
  it("한쪽에서 내 이름을 고치면 다른 쪽도 그 이름이 된다", async () => {
    await pc();
    const members = ["지우2", "도윤"];
    await shareStore()!.save(A, 1, { ...content("a"), members });
    update((list) => list.map((g) => ({ ...g, members, me: "지우2" })));
    await syncFeed();
    open("카톡");
    update((list) => list.map((g) => (g.shared === A ? { ...g, members, me: undefined } : g)));
    await syncFeed();
    expect(gatheringStore.read()!.find((g) => g.shared === A)!.me).toBe("지우2");
  });
  it("붐따에서 가져온 기록이 다른 브라우저로 이어진다", async () => {
    await pc();
    const boomdda = { key: "k", links: { e: { entry: 7, amount: 9000, name: "밥" } } };
    update((list) => list.map((g) => ({ ...g, boomdda })));
    expect(needsSync()).toBe(true);
    await syncFeed();
    open("카톡");
    await syncFeed();
    expect(gatheringStore.read()!.find((g) => g.shared === A)!.boomdda).toEqual(boomdda);
  });
  it("저장 공간이 가득 차면 다른 브라우저의 목록을 지우지 않는다", async () => {
    await pc();
    open("카톡");
    update((list) => [meeting(B), ...list]);
    await syncFeed();
    open("PC");
    full = true;
    expect(await syncFeed()).toBe("broken");
    full = false;
    expect(await syncFeed()).toBe("ok");
    expect(seen()).toEqual([A, B]);
  });
});

describe("링크 바꾸기와 내보내기", () => {
  it("링크를 바꾸면 다른 브라우저는 목록을 지닌 채 끊기고, 새 링크로 다시 이어진다", async () => {
    await pc();
    open("카톡");
    const old = token();
    expect(await changeLink()).toBe("ok");
    const next = token();
    expect(next).not.toBe(old);
    open("PC");
    expect(await syncFeed()).toBe("gone");
    expect(seen()).toEqual([A]);
    expect(await syncFeed()).toBe("gone");
    expect(await joinFeed(next)).toBe("ok");
    expect(feedStore.read()![0].gone).toBeUndefined();
  });
  it("다른 피드에 이어져 있으면 합치지 않는다", async () => {
    const t = token();
    open("친구");
    update(() => [meeting(B)]);
    await startFeed();
    expect(await joinFeed(t)).toBe("busy");
    expect(seen()).toEqual([B]);
    open("카톡");
    await syncFeed();
    expect(seen()).toEqual([A, "기기"]);
  });
  it("맞추는 사이 다른 탭에서 내보내면 다시 잇거나 지우지 않는다", async () => {
    await pc();
    const mine = feedStore.read()!;
    for (const when of ["GET", "PUT"]) {
      feedStore.update(() => mine);
      update(() => [meeting(A), meeting(B)]);
      hook = (method) => { if (method === when) { hook = undefined; feedStore.update(() => []); update(() => []); } };
      expect(await syncFeed()).toBe("offline");
      expect(feedStore.read()).toEqual([]);
    }
    open("카톡");
    await syncFeed();
    expect(seen()).toEqual([A, B, "기기"]);
  });
  it("없는 링크를 열어도 목록은 그대로고 이어지지 않는다", async () => {
    open("친구");
    update(() => [meeting(B)]);
    expect(await joinFeed("z".repeat(22))).toBe("gone");
    expect([seen(), feedStore.read()]).toEqual([[B], []]);
  });
  it("내보내면 이 브라우저에서만 지우고, 다음 사람의 피드에 섞이지 않는다", async () => {
    await pc();
    update((list) => [meeting(B), ...list]);
    expect(await leaveFeed()).toBe("ok");
    expect([seen(), groupStore.read(), feedStore.read()]).toEqual([[], [], []]);
    open("카톡");
    await syncFeed();
    expect(seen()).toEqual([A, B, "기기"]);
    expect(await leaveFeed()).toBe("ok");
    expect(seen()).toEqual(["기기"]);
  });
  it("연결이 끊겨 맞추지 못하면 내보내지 않는다", async () => {
    hook = () => { throw new Error("끊김"); };
    expect(await leaveFeed()).toBe("offline");
    expect(seen()).toEqual([A, "기기"]);
    expect(token()).toBeTruthy();
  });
});
