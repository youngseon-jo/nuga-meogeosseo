"use client";

import { useState } from "react";
import type { Gathering } from "@/lib/gathering";
import { moveToGroup, ShareError } from "@/lib/share-client";
import { updateGroups, useGroups } from "@/lib/store";

/** 이미 만든 모임을 내 그룹에 넣거나 뺀다. */
export function GroupPicker({ g }: { g: Gathering }) {
  const groups = useGroups();
  const [pick, setPick] = useState("");
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  if (!groups?.length) return null;
  const token = g.shared;
  if (!token) return <p className="muted">그룹에 넣으려면 모임 화면에서 ‘링크 만들기’를 먼저 눌러 주세요.</p>;
  const now = groups.find((x) => x.gatherings.includes(token));
  const to = now?.token ?? (pick || groups[0].token);

  async function move() {
    setBusy(true);
    try {
      await moveToGroup(now ? "DELETE" : "PUT", to, token!);
      updateGroups((all) => all.map((x) => (x.token !== to ? x
        : { ...x, gatherings: now ? x.gatherings.filter((t) => t !== token) : [token!, ...x.gatherings] })));
      setSaid(now ? "그룹에서 뺐어요. 모임은 그대로 있어요." : "그룹에 넣었어요. 그룹 링크를 가진 사람도 볼 수 있어요.");
    } catch (e) {
      setSaid(e instanceof ShareError && e.status === 409
        ? now ? "이미 이 그룹에 없어요. 그룹 화면을 다시 열어 주세요." : "넣지 못했어요. 이미 다른 그룹에 있거나, 그룹이 가득 찼어요."
        : "저장하지 못했어요. 연결을 확인해 주세요.");
    }
    setBusy(false);
  }
  return (
    <div className="stack">
      <div className="inline">
        {now ? <p style={{ flex: 1 }}>‘{now.name}’ 그룹에 있어요.</p> : (
          <label className="f">그룹
            <select value={to} onChange={(e) => setPick(e.target.value)}>{groups.map((x) => <option key={x.token} value={x.token}>{x.name}</option>)}</select>
          </label>
        )}
        <button type="button" className="btn" onClick={move} disabled={busy}>{now ? "그룹에서 빼기" : "그룹에 넣기"}</button>
      </div>
      <p className="muted" role="status">{said}</p>
    </div>
  );
}
