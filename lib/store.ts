"use client";

import { useSyncExternalStore } from "react";
import { parseSavedFeed } from "./feed";
import { parseGatherings } from "./gathering";
import { parseGroups } from "./group";

// 이 브라우저에 저장한다. 링크로 여는 모임과 그룹의 원본은 서버에 있고 여기에는 사본을 둔다.
function local<T>(key: string, parse: (raw: string | null) => T[] | null) {
  const listeners = new Set<() => void>();
  let cache: { raw: string | null; list: T[] | null } | undefined;

  function read(): T[] | null {
    let raw: string | null;
    try { raw = localStorage.getItem(key); } catch { return null; }
    if (!cache || cache.raw !== raw) cache = { raw, list: parse(raw) };
    return cache.list;
  }
  function subscribe(fn: () => void) {
    listeners.add(fn);
    addEventListener("storage", fn);
    return () => { listeners.delete(fn); removeEventListener("storage", fn); };
  }
  return {
    /** undefined: 아직 읽는 중, null: 저장된 내용을 읽지 못함 */
    useList: () => useSyncExternalStore<T[] | null | undefined>(subscribe, read, () => undefined),
    read,
    subscribe,
    /** 저장한 적이 없거나 통째로 사라졌는지. 하나씩 모두 지운 것은 "[]"라서 다르다. */
    missing: () => { try { return localStorage.getItem(key) === null; } catch { return false; } },
    /** 최신 목록을 고쳐 저장한다. 읽지 못한 내용은 덮어쓰지 않는다. 저장했으면 true. */
    update(fn: (list: T[]) => T[]): boolean {
      const list = read();
      if (!list) return false;
      const next = fn(list);
      // 저장 공간이 사라진 뒤 빈 목록을 적으면 내 피드가 '모두 지웠다'로 오해한다.
      if (!next.length && cache?.raw === null) return true;
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { return false; }
      listeners.forEach((l) => l());
      return true;
    },
  };
}

export const gatheringStore = local("nuga-meogeosseo", parseGatherings);
export const groupStore = local("nuga-groups", parseGroups);
/** 내 피드 연결. 없으면 빈 목록, 있으면 하나다. */
export const feedStore = local("nuga-feed", parseSavedFeed);
export const { useList: useGatherings, update } = gatheringStore;
export const { useList: useGroups, update: updateGroups } = groupStore;

/** 첫 화면에서 마지막으로 본 탭. 저장할 수 없으면 이번에만 바뀐다. */
export type Tab = "모임" | "그룹";
let tab: Tab | undefined;
const tabListeners = new Set<() => void>();
function readTab(): Tab {
  if (!tab) try { tab = localStorage.getItem("nuga-tab") === "그룹" ? "그룹" : "모임"; } catch { tab = "모임"; }
  return tab;
}
export const useTab = () => useSyncExternalStore((fn) => { tabListeners.add(fn); return () => { tabListeners.delete(fn); }; }, readTab, () => "모임" as Tab);
export function setTab(next: Tab) {
  tab = next;
  try { localStorage.setItem("nuga-tab", next); } catch {}
  tabListeners.forEach((l) => l());
}

// crypto.randomUUID는 http로 연 휴대폰에서 쓸 수 없다
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
