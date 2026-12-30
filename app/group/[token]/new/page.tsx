"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";
import { NewForm } from "@/components/new-form";
import { Bar, Broken } from "@/components/ui";
import { useGroup } from "@/components/use-group";
import { useGatherings } from "@/lib/store";

export default function NewInGroup() {
  const { token } = useParams<{ token: string }>();
  const { groups, saved, snap, problem } = useGroup(token);
  const list = useGatherings();
  const router = useRouter();
  const me = saved?.me;
  // 내 이름을 고르지 않았으면 그룹 화면에서 먼저 고른다.
  useEffect(() => { if (groups && snap && !me) router.replace(`/group/${token}`); }, [groups, snap, me, router, token]);
  return (
    <div className="app">
      <Bar title="새 모임" sub={snap?.data.name} back={`/group/${token}`} />
      {(list === null || groups === null) && <Broken />}
      {!snap && <p className="empty">{problem === "gone" ? "없는 그룹이에요." : problem ? "불러오지 못했어요. 연결을 확인하고 다시 열어 주세요." : "불러오는 중이에요."}</p>}
      {snap && me && saved && list && <NewForm list={list} group={{ ...saved, ...snap.data, me }} />}
    </div>
  );
}
