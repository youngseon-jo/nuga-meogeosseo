"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { asShared, refresh, type GroupSnapshot } from "@/lib/group";
import { fetchGroup, putGroup, ShareError } from "@/lib/share-client";
import { PeopleChanged, push, type Op } from "@/lib/shared";
import { updateGroups, useGroups } from "@/lib/store";

/** 그룹 하나를 서버에서 읽고 고친다. 화면을 다시 볼 때마다 새로 읽는다. */
export function useGroup(token: string) {
  const groups = useGroups();
  const saved = groups?.find((g) => g.token === token);
  const [snap, setSnap] = useState<GroupSnapshot | null>(null);
  const [problem, setProblem] = useState<"gone" | "offline" | null>(null);
  const latest = useRef<GroupSnapshot | null>(null);

  const accept = useCallback((next: GroupSnapshot) => {
    if (latest.current && next.version < latest.current.version) return;
    latest.current = next;
    setSnap(next);
    updateGroups((all) => all.map((x) => (x.token === token ? refresh(x, next) : x)));
  }, [token]);
  const fail = useCallback((e: unknown) => setProblem(e instanceof ShareError && e.status === 404 ? "gone" : "offline"), []);

  useEffect(() => {
    let stopped = false;
    async function load() {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await fetchGroup(token);
        if (!stopped) { accept(next); setProblem(null); }
      } catch (e) { if (!stopped) fail(e); }
    }
    load();
    document.addEventListener("visibilitychange", load);
    return () => { stopped = true; document.removeEventListener("visibilitychange", load); };
  }, [token, accept, fail]);

  /** 그룹 이름과 멤버만 고친다. 지난 모임은 바뀌지 않는다. */
  async function save(op: Op): Promise<boolean> {
    const from = latest.current;
    if (!from) return false;
    const me = saved?.me;
    try {
      const { version, data } = await push(putGroup(token), { version: from.version, data: asShared(from.data) }, op);
      accept({ ...latest.current!, version, data: { name: data.name, members: data.members } });
      // 답이 늦게 오는 사이 친구가 또 바꿨을 수 있다. 없는 이름을 내 이름으로 저장하면 그룹 목록 전체를 읽지 못한다.
      if (op.type === "rename" && op.from === me) updateGroups((all) => all.map((x) => (x.token === token && x.members.includes(op.to) ? { ...x, me: op.to } : x)));
      return true;
    } catch (e) {
      if (!(e instanceof PeopleChanged)) fail(e);
      return false;
    }
  }
  return { groups, saved, snap, problem, save };
}
