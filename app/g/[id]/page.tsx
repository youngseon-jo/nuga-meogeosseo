"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { GatheringView } from "@/components/gathering-view";
import { Bar, Broken, everyone } from "@/components/ui";
import type { Gathering } from "@/lib/gathering";
import { createShare, shareProblem } from "@/lib/share-client";
import { applyData, type Op } from "@/lib/shared";
import { update, useGatherings } from "@/lib/store";

export default function GatheringPage() {
  const { id } = useParams<{ id: string }>();
  const list = useGatherings();
  const g = list?.find((g) => g.id === id);
  const router = useRouter();
  const token = g?.shared;
  useEffect(() => { if (token) router.replace(`/s/${token}`); }, [token, router]);
  if (g && !token) return <Local g={g} names={everyone(list!)} />;
  return (
    <div className="app">
      <Bar title={list && !g ? "모임을 찾지 못했어요" : "정산"} />
      {list === null && <Broken />}
      {list && !g && <p className="empty">이 브라우저에 저장된 모임이 아니에요. 만든 기기에서 열거나 받은 링크를 눌러 주세요.</p>}
    </div>
  );
}

function Local({ g, names }: { g: Gathering; names: string[] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(op: Op) {
    return update((list) => list.map((x) => (x.id === g.id ? applyData(x, op) : x)));
  }
  async function share() {
    setBusy(true);
    setError("");
    try {
      const { name, date, members, expenses } = g;
      const token = await createShare({ name, date, members, expenses });
      if (!update((list) => list.map((x) => (x.id === g.id ? { ...x, shared: token, me: x.me ?? x.members[0] } : x)))) throw new Error("save");
    } catch (e) {
      setError(shareProblem(e));
      setBusy(false);
    }
  }

  return (
    <GatheringView g={g} names={names} save={save}>
      <section className="share">
        <button type="button" className="btn" onClick={share} disabled={busy}>{busy ? "링크 만드는 중" : "링크 만들기"}</button>
        <p className="muted">지금은 이 기기에만 저장돼 있어서 인터넷 기록을 지우면 사라져요. 링크를 만들면 서버에 저장되고, 링크를 가진 사람은 누구나 보고 고칠 수 있어요.</p>
        <p className="err" role="alert">{error}</p>
      </section>
    </GatheringView>
  );
}
