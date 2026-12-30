"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { Bar, Broken } from "@/components/ui";
import { feedToken, MAX_GATHERINGS, MAX_GROUPS, type FeedSnapshot } from "@/lib/feed";
import { changeLink, fetchFeed, joinFeed, leaveFeed, startFeed, syncFeed, useSyncResult, type SyncResult } from "@/lib/feed-sync";
import { shareProblem, ShareError } from "@/lib/share-client";
import { feedStore, useGatherings, useGroups } from "@/lib/store";

const WHY: Record<Exclude<SyncResult, "ok">, string> = {
  off: "아직 켜지 않았어요.",
  gone: "더 이상 쓸 수 없는 링크예요. 새로 만든 링크를 열어 주세요.",
  busy: "이 브라우저는 이미 다른 피드를 기억하고 있어요. 먼저 내보내기를 해 주세요.",
  full: `모임 ${MAX_GATHERINGS}개, 그룹 ${MAX_GROUPS}개까지 기억할 수 있어요. 안 쓰는 모임을 목록에서 지운 뒤 다시 해 주세요.`,
  broken: "이 브라우저에 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.",
  offline: "서버에 연결하지 못했어요. 인터넷을 확인하고 다시 해 주세요.",
};

// 다른 브라우저로 넘겨 열 수 있게, 답을 고를 때까지 주소에 링크를 남겨 둔다.
const onHash = (fn: () => void) => { addEventListener("hashchange", fn); return () => removeEventListener("hashchange", fn); };
const useHash = () => useSyncExternalStore<string | null>(onHash, () => location.hash, () => null);
function clearHash() {
  history.replaceState(history.state, "", "/feed");
  dispatchEvent(new Event("hashchange"));
}

export default function FeedPage() {
  const hash = useHash();
  const [pasted, setPasted] = useState("");
  const feeds = feedStore.useList();
  const list = useGatherings(), groups = useGroups();
  const [said, setSaid] = useState("");
  if (hash === null || feeds === undefined || list === undefined || groups === undefined) return <div className="app"><Bar title="내 피드 기억하기" /></div>;

  const feed = feeds?.[0];
  const invite = pasted || feedToken(hash);
  const done = (text: string) => { setPasted(""); clearHash(); setSaid(text); };
  const joining = invite && (invite !== feed?.token || feed.gone);
  return (
    <div className="app">
      <Bar title={joining ? "내 피드 불러오기" : "내 피드 기억하기"} />
      {(!feeds || !list || !groups) && <Broken />}
      <main className="stack guide">
        {hash.length > 1 && !invite && <p className="warn" role="alert">링크가 잘렸어요. 처음부터 끝까지 복사해서 아래에 붙여 넣어 주세요.</p>}
        {feeds && list && groups && (joining
          ? <Join key={invite} token={invite} busyElsewhere={!!feed && !feed.gone} here={list.filter((g) => g.shared).length + groups.length} done={done} />
          : feed && !feed.gone
            ? <On token={feed.token} meetings={list.filter((g) => g.shared).length} groups={groups.length} only={list.filter((g) => !g.shared).length} say={setSaid} />
            : <Off gone={!!feed} only={list.filter((g) => !g.shared).length} paste={setPasted} say={setSaid} />)}
        <p role="status" className="said">{said}</p>
      </main>
    </div>
  );
}

const OnlyHere = ({ n }: { n: number }) => n > 0 && (
  <p className="muted">링크가 없는 모임 {n}개는 이 브라우저에만 남아요. 함께 보려면 그 모임을 열어 ‘링크 만들기’를 먼저 눌러 주세요.</p>
);

function Off({ gone, only, paste, say }: { gone: boolean; only: number; paste: (token: string) => void; say: (text: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState("");
  async function start() {
    setBusy(true);
    try {
      const result = await startFeed();
      say(result === "ok" ? "내 전용 링크를 만들었어요. 아래에서 나에게 보내 두세요." : WHY[result]);
    } catch (e) { say(shareProblem(e)); }
    setBusy(false);
  }
  function open(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const token = feedToken(String(new FormData(ev.currentTarget).get("link")));
    if (!token) return setWrong("내 피드 링크가 아니에요. 주소에 /feed# 이 들어 있는 링크를 붙여 넣어 주세요.");
    say("");
    paste(token);
  }
  return (
    <>
      {gone && <p className="warn" role="alert">다른 곳에서 링크를 바꿔서 연결이 끊겼어요. 이 브라우저의 목록은 그대로 있어요. 새로 만든 링크를 아래에 붙여 넣으면 다시 이어져요.</p>}
      <p>누가먹었어는 회원가입이 없어서, 내 목록을 <b>모임을 열어 본 브라우저</b>가 기억해요. 그래서 카톡에서 열 때와 PC에서 열 때 목록이 서로 달라요.</p>
      <p><b>내 전용 링크</b>를 하나 만들면, 그 링크를 연 곳마다 같은 모임과 그룹이 나와요.</p>
      <h2 className="sec">쓰는 방법</h2>
      <ol className="steps">
        <li>아래 버튼을 눌러 내 전용 링크를 만들어요.</li>
        <li>카톡 ‘나와의 채팅’처럼 나만 보는 곳에 보내 둬요.</li>
        <li>PC나 다른 앱에서 그 링크를 열어요. 내 목록이 그대로 나와요.</li>
      </ol>
      <button type="button" className={gone ? "btn" : "btn main"} onClick={start} disabled={busy}>{busy ? "만드는 중" : gone ? "새 피드로 다시 시작하기" : "내 전용 링크 만들기"}</button>
      <OnlyHere n={only} />
      <h2 className="sec">이미 만든 링크가 있어요</h2>
      <form className="inline" onSubmit={open} noValidate>
        <label className="f">나에게 보내 둔 링크<input name="link" inputMode="url" autoComplete="off" placeholder="복사한 링크 붙여넣기" aria-invalid={!!wrong} onChange={() => setWrong("")} /></label>
        <button className="btn">불러오기</button>
      </form>
      <p className="err" role="alert">{wrong}</p>
    </>
  );
}

function Join({ token, busyElsewhere, here, done }: { token: string; busyElsewhere: boolean; here: number; done: (text: string) => void }) {
  const [snap, setSnap] = useState<FeedSnapshot | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let stopped = false;
    fetchFeed(token).then((s) => { if (!stopped) { setSnap(s); setProblem(""); } })
      .catch((e) => { if (!stopped) setProblem(WHY[e instanceof ShareError && e.status === 404 ? "gone" : "offline"]); });
    return () => { stopped = true; };
  }, [token, again]);

  async function join() {
    setBusy(true);
    const result = await joinFeed(token);
    if (result === "ok") return done("다 됐어요. 이제 이 브라우저에서도 내 모임과 그룹이 나와요.");
    setProblem(WHY[result]);
    setBusy(false);
  }
  const names = snap && [...snap.groups, ...snap.gatherings].slice(0, 3).map((x) => `‘${x.data.name}’`).join(", ");
  return (
    <>
      {!snap && !problem && <p className="empty">불러오는 중이에요.</p>}
      {snap && (
        <>
          <p>이 링크에는 <b>모임 {snap.data.gatherings.length}개, 그룹 {snap.data.groups.length}개</b>가 있어요.{names && ` ${names}${snap.gatherings.length + snap.groups.length > 3 ? " 등" : ""}`}</p>
          {busyElsewhere ? (
            <p className="warn">이 브라우저는 이미 다른 피드를 기억하고 있어요. 바꾸려면 ‘취소’를 누르고 맨 아래 ‘이 브라우저에서 내보내기’를 먼저 해 주세요.</p>
          ) : (
            <>
              <p>내 것이 맞으면 이 브라우저에서도 같은 목록을 써요.{here > 0 && " 이 브라우저에 있던 모임과 그룹도 여기에 합쳐져요."}</p>
              <p className="warn">친구가 보낸 링크라면 ‘취소’를 눌러 주세요. 이어 쓰면 두 사람의 목록이 하나로 합쳐져서 서로에게 보여요.</p>
              <button type="button" className="btn main" onClick={join} disabled={busy}>{busy ? "불러오는 중" : "내 피드예요, 이 브라우저에서도 쓰기"}</button>
            </>
          )}
        </>
      )}
      {problem && <p className="warn" role="alert">{problem}</p>}
      {problem && !snap && <button type="button" className="btn" onClick={() => { setProblem(""); setAgain(again + 1); }}>다시 불러오기</button>}
      <button type="button" className="btn" onClick={() => done("")} disabled={busy}>취소</button>
    </>
  );
}

function On({ token, meetings, groups, only, say }: { token: string; meetings: number; groups: number; only: number; say: (text: string) => void }) {
  const url = `${location.origin}/feed#${token}`;
  const last = useSyncResult();
  const [sure, setSure] = useState<"change" | "leave" | null>(null);
  const [busy, setBusy] = useState(false);

  async function copy() {
    try { await navigator.clipboard.writeText(url); say("링크를 복사했어요. 나만 보는 곳에 붙여 넣어 주세요."); }
    catch { say("자동으로 복사하지 못했어요. 아래 주소를 길게 눌러 복사해 주세요."); }
  }
  async function send() {
    if (!navigator.share) return copy();
    try { await navigator.share({ title: "누가먹었어 내 피드 (나만 보기)", url }); }
    catch (e) { if ((e as Error).name !== "AbortError") await copy(); }
  }
  async function act(what: "change" | "leave") {
    if (sure !== what) return setSure(what);
    setBusy(true);
    say("");
    try {
      const result = await (what === "change" ? changeLink : leaveFeed)();
      say(result !== "ok" ? WHY[result] : what === "change" ? "링크를 바꿨어요. 새 링크를 나에게 다시 보내 두세요." : "이 브라우저에서 내보냈어요. 보내 둔 링크를 열면 다시 나와요.");
    } catch (e) { say(WHY[e instanceof ShareError && e.status === 404 ? "gone" : "offline"]); }
    setSure(null);
    setBusy(false);
  }
  return (
    <>
      <p><b>기억하고 있어요.</b> 모임 {meetings}개, 그룹 {groups}개가 링크를 연 모든 곳에서 똑같이 나와요.</p>
      {last && last !== "ok" && last !== "off" && (
        <div className="warn" role="alert"><p>아직 다른 곳과 맞추지 못했어요. {WHY[last]}</p><button type="button" className="text" onClick={() => syncFeed()}>다시 맞추기</button></div>
      )}
      <h2 className="sec">다른 곳에서도 보려면</h2>
      <ol className="steps">
        <li>이 링크를 카톡 ‘나와의 채팅’처럼 나만 보는 곳에 보내 둬요.</li>
        <li>PC나 다른 앱에서 그 링크를 열어요.</li>
      </ol>
      <button type="button" className="btn main" onClick={send}>나에게 링크 보내기</button>
      <button type="button" className="btn" onClick={copy}>링크 복사하기</button>
      <p className="muted" style={{ userSelect: "all" }}>{url}</p>
      <p className="warn">친구에게 보내지 마세요. 이 링크를 가진 사람은 내 모임과 그룹을 모두 보고 고칠 수 있어요.</p>
      <p className="muted">카톡에서 링크를 누르면 카톡 안에서 열려요. 삼성 인터넷이나 홈 화면에 추가한 앱에서 보려면, 링크를 복사한 뒤 그곳에서 누가먹었어를 열고 ‘내 피드 기억하기’에 붙여 넣어 주세요.</p>
      <OnlyHere n={only} />
      <h2 className="sec">알아 두세요</h2>
      <ul className="steps dots">
        <li>목록에서 모임을 지우면 링크를 연 다른 곳에서도 사라져요.</li>
        <li>브라우저 기록을 지우면 연결도 지워져요. 보내 둔 링크를 다시 열면 돌아와요.</li>
        <li>내 이름과, 가계부 앱 ‘붐따’에서 가져온 지출의 원래 이름과 금액도 서버에 저장돼요.</li>
      </ul>
      <h2 className="sec">관리</h2>
      <button type="button" className="btn" onClick={() => act("change")} disabled={busy}>{sure === "change" ? "한 번 더 누르면 바꿔요" : "링크를 잘못 보냈어요, 링크 바꾸기"}</button>
      {sure === "change" && <p className="muted">예전 링크는 열리지 않고, 이어 둔 다른 곳은 연결이 끊겨요. 새 링크를 한 번씩 다시 열어야 해요. 예전 링크를 받은 사람이 이미 본 모임까지 막지는 못해요.</p>}
      <button type="button" className="btn" onClick={() => act("leave")} disabled={busy}>{sure === "leave" ? "한 번 더 누르면 내보내요" : "이 브라우저에서 내보내기"}</button>
      {sure === "leave" && <p className="muted">함께 쓰는 PC라면 다 쓰고 눌러 주세요. 이 브라우저에서만 목록이 사라져요. 다시 보려면 링크가 필요하니, 나에게 보내 뒀는지 먼저 확인해 주세요.</p>}
      <Link className="btn" href="/">모임 목록으로 가기</Link>
    </>
  );
}
