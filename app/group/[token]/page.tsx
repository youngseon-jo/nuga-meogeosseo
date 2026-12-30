"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Feed } from "@/components/feed";
import { Settings } from "@/components/gathering-settings";
import { SendLink } from "@/components/share-button";
import { Bar, Broken, colorIn, Face } from "@/components/ui";
import { useGroup } from "@/components/use-group";
import type { Gathering } from "@/lib/gathering";
import type { SavedGroup } from "@/lib/group";
import { updateGroups, useGatherings } from "@/lib/store";

export default function GroupPage() {
  const { token } = useParams<{ token: string }>();
  return <Group key={token} token={token} />;
}

function Group({ token }: { token: string }) {
  const { groups, saved, snap, problem, save } = useGroup(token);
  const list = useGatherings();
  const router = useRouter();
  const [picked, setPicked] = useState("");
  const data = snap?.data ?? saved;
  if (groups === undefined || list === undefined || !data) {
    return (
      <div className="app">
        <Bar title="그룹" />
        {problem === "gone" && <p className="empty">없는 링크예요. 주소가 잘리지 않았는지 확인해 주세요.</p>}
        {problem === "offline" && <p className="empty">불러오지 못했어요. 연결을 확인하고 다시 열어 주세요.</p>}
        {!problem && <p className="empty">불러오는 중이에요.</p>}
      </div>
    );
  }

  const me = [saved?.me, picked].find((m) => m && data.members.includes(m));
  if (!me) {
    const choose = (m: string) => {
      setPicked(m);
      const entry: SavedGroup = { token, name: data.name, members: data.members, me: m, gatherings: snap?.gatherings.map((g) => g.token) ?? [] };
      updateGroups((all) => (all.some((x) => x.token === token) ? all.map((x) => (x.token === token ? { ...x, me: m } : x)) : [entry, ...all]));
    };
    return (
      <div className="app">
        <Bar title={data.name} />
        {groups === null && <Broken />}
        <main>
          <h2 className="sec">누구세요?</h2>
          <div className="chips">
            {data.members.map((m) => (
              <button key={m} type="button" onClick={() => choose(m)}><Face color={colorIn(data.members, m)} />{m}</button>
            ))}
          </div>
        </main>
      </div>
    );
  }

  // 이 기기에서 그 모임의 내 이름을 골랐고 그 뒤로 사람이 바뀌지 않았을 때만 내 금액을 보여 준다.
  // 이름이 다른 사람에게 다시 쓰였을 수 있어서, 바뀌었으면 모임을 열어 확인할 때까지 숨긴다.
  const copy = (t: string) => list?.find((g) => g.shared === t);
  const gatherings: Gathering[] = snap
    ? snap.gatherings.map(({ token: t, data: d }) => {
      const mine = copy(t);
      return { id: t, ...d, shared: t, me: mine?.members.join("\n") === d.members.join("\n") ? mine.me : undefined };
    })
    : saved!.gatherings.flatMap((t) => copy(t) ?? []);
  function remove() {
    if (!updateGroups((all) => all.filter((x) => x.token !== token))) return false;
    router.replace("/");
    return true;
  }

  return (
    <div className="app">
      <Bar what="그룹" title={data.name} sub={`${data.members.length}명, 모임 ${snap ? gatherings.length : saved!.gatherings.length}번`}>
        {snap && <Settings what="그룹" g={{ ...data, me }} names={data.members} save={save} remove={remove} />}
      </Bar>
      {groups === null && <Broken />}
      {problem && <p className="warn" role="alert">{problem === "gone" ? "서버에서 지워진 그룹이에요." : "연결이 끊겨 최신 내용이 아닐 수 있어요."}</p>}
      <main>
        <span className="faces" style={{ marginTop: 8 }}>{data.members.map((m) => <Face key={m} color={colorIn(data.members, m)} size={24} />)}</span>
        <p className="muted" style={{ marginTop: 6 }}>{data.members.join(", ")}</p>
        <h2 className="sec">우리 모임</h2>
        {!snap && !problem && <p className="muted">불러오는 중이에요.</p>}
        {!snap && problem === "offline" && gatherings.length < saved!.gatherings.length && <p className="muted">이 기기에서 열어 본 모임만 보여요. 연결되면 모두 나와요.</p>}
        {snap && gatherings.length === 0 && <p className="empty">아직 모임이 없어요. 새 모임을 만들거나, 지난 모임의 ‘고치기’에서 이 그룹에 넣어 주세요.</p>}
        {gatherings.map((g) => (
          <Feed key={g.shared} g={g} names={[...new Set([...data.members, ...g.members])]} href={`/s/${g.shared}`} known={!!g.me} />
        ))}
        {gatherings.some((g) => !g.me) && <p className="muted">내 금액은 모임을 열어 내 이름을 확인하면 보여요.</p>}
        <SendLink url={`${location.origin}/group/${token}`} title={data.name} group />
      </main>
      <div className="foot"><Link className="btn main" href={`/group/${token}/new`}>새 모임</Link></div>
    </div>
  );
}
