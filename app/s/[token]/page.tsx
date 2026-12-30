"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { GatheringView } from "@/components/gathering-view";
import { SendLink } from "@/components/share-button";
import { Bar, Broken, colorIn, everyone, Face } from "@/components/ui";
import type { Gathering } from "@/lib/gathering";
import { fetchShare, putShare, ShareError } from "@/lib/share-client";
import { applyData, PeopleChanged, push, type Op, type Snapshot } from "@/lib/shared";
import { update, useGatherings } from "@/lib/store";

const EVERY = 5000;

export default function SharedPage() {
  const { token } = useParams<{ token: string }>();
  return <Shared key={token} token={token} />;
}

function Shared({ token }: { token: string }) {
  const list = useGatherings();
  const saved = list?.find((g) => g.shared === token);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [pending, setPending] = useState<Op[]>([]);
  const [problem, setProblem] = useState<"gone" | "offline" | null>(null);
  const [picked, setPicked] = useState<string[]>([]); // 저장 공간을 못 쓰는 기기에서도 이름은 고를 수 있다. 내 이름을 바꾸는 동안은 둘 다 둔다.
  const latest = useRef<Snapshot | null>(null);
  const queue = useRef(Promise.resolve());

  const accept = useCallback((next: Snapshot) => {
    if (latest.current && next.version < latest.current.version) return;
    latest.current = next;
    setSnap(next);
    // 모임 목록에도 보이게 사본을 고쳐 둔다. 이름을 고른 뒤부터다.
    update((all) => all.map((x) => (x.shared !== token ? x
      : { ...x, ...next.data, me: x.me && next.data.members.includes(x.me) ? x.me : undefined })));
  }, [token]);
  const fail = useCallback((e: unknown) => setProblem(e instanceof ShareError && e.status === 404 ? "gone" : "offline"), []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, stopped = false;
    async function load() {
      clearTimeout(timer);
      if (document.visibilityState === "visible") {
        try { accept(await fetchShare(token)); setProblem(null); } catch (e) { fail(e); }
      }
      if (!stopped) { clearTimeout(timer); timer = setTimeout(load, EVERY); }
    }
    load();
    document.addEventListener("visibilitychange", load);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", load); };
  }, [token, accept, fail]);

  /** 누른 순서대로 하나씩 저장한다. 저장 전에도 화면에는 바로 보인다. */
  function save(op: Op): Promise<boolean> {
    const mine = op.type === "rename" && op.from === me ? op : null;
    if (mine) setPicked([mine.from, mine.to]);
    setPending((p) => [...p, op]);
    const done = queue.current.then(async () => {
      try {
        accept(await push(putShare(token), latest.current!, op));
        if (mine && latest.current!.data.members.includes(mine.to)) update((all) => all.map((x) => (x.shared === token ? { ...x, me: mine.to } : x)));
        setProblem(null);
        return true;
      } catch (e) {
        if (!(e instanceof PeopleChanged)) fail(e);
        return false;
      } finally {
        setPending((p) => p.filter((x) => x !== op));
      }
    });
    queue.current = done.then(() => {});
    return done;
  }

  const data = snap?.data ?? saved;
  if (list === undefined || !data) {
    return (
      <div className="app">
        <Bar title="같이 정산" />
        {problem === "gone" && <p className="empty">없는 링크예요. 주소가 잘리지 않았는지 확인해 주세요.</p>}
        {problem === "offline" && <p className="empty">불러오지 못했어요. 연결되면 다시 시도해요.</p>}
        {!problem && <p className="empty">불러오는 중이에요.</p>}
      </div>
    );
  }

  const me = [saved?.me, ...picked].find((m) => m && data.members.includes(m));
  if (!me) {
    const choose = (m: string) => {
      setPicked([m]);
      const entry = { id: `s-${token}`, ...data, shared: token, me: m };
      update((all) => all.some((x) => x.shared === token) ? all.map((x) => (x.shared === token ? { ...x, me: m } : x)) : [entry, ...all]);
    };
    return (
      <div className="app">
        <Bar title={data.name} />
        {list === null && <Broken />}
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

  const g: Gathering = { id: saved?.id ?? `s-${token}`, ...data, shared: token, me, boomdda: saved?.boomdda };
  const shown = pending.reduce<Gathering>(applyData, g);
  const url = `${location.origin}/s/${token}`;
  return (
    <GatheringView g={shown} ready={!!snap} names={everyone(list?.length ? list : [shown])} save={save} link={url}
      notice={problem && (
        <p className="warn" role="alert">{problem === "gone" ? "서버에서 지워진 모임이에요. 고쳐도 저장되지 않아요." : "연결이 끊겨 최신 내용이 아닐 수 있어요."}</p>
      )}>
      <SendLink url={url} title={shown.name} />
    </GatheringView>
  );
}
