"use client";

import Link from "next/link";
import { Feed, money } from "@/components/feed";
import { Broken, everyone } from "@/components/ui";
import { mine, owe, type Gathering } from "@/lib/gathering";
import { feedStore, setTab, useGatherings, useGroups, useTab, type Tab } from "@/lib/store";

const href = (g: Gathering) => (g.shared ? `/s/${g.shared}` : `/g/${g.id}`);

const TABS: Tab[] = ["모임", "그룹"];

const Logo = () => <h1 className="logo">누가먹었어<b>?</b></h1>;

export default function Home() {
  const list = useGatherings();
  const names = everyone(list ?? []);
  const groups = useGroups();
  const tab = useTab();
  const feed = feedStore.useList()?.[0];
  const none = list?.length === 0 && groups?.length === 0;
  const groupOf = new Map(groups?.flatMap((g) => g.gatherings.map((t) => [t, g.name] as const)));
  const byDate = list?.toSorted((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)) ?? [];
  const last = byDate.at(0);
  return (
    <div className="app">
      {list !== undefined && !none && <header className="bar"><Logo /><Link className="mini" href="/feed">{feed && !feed.gone ? "내 피드 기억 중" : "내 피드 기억하기"}</Link></header>}
      <main className={none ? "start" : undefined}>
        {(list === null || groups === null) && <Broken />}
        {feed?.gone && <Link className="warn" href="/feed" style={{ display: "block", marginBottom: 10 }}>내 피드 연결이 끊겼어요. 눌러서 다시 이어 주세요.</Link>}
        {none && (
          <>
            <Logo />
            {/* eslint-disable-next-line @next/next/no-img-element -- 작은 SVG라 최적화할 것이 없다 */}
            <img src="/bowl.svg" width={160} height={160} alt="" />
            <p>아직 모임이 없어요.<br />모임을 만들고 쓴 돈을 넣어 보세요.</p>
            <Link className="btn main" href="/new">모임 만들기</Link>
            <Link className="btn" href="/group/new">그룹 만들기</Link>
            <Link className="textlink" href="/feed">다른 곳에서 쓰던 목록 불러오기</Link>
          </>
        )}
        {last && (
          <Link className="hero" href={href(last)} style={{ display: "block" }}>
            <div className="pair">
              <div><small>내가 {owe(mine(last) ?? 0)}</small><strong className="big lit num">{money(mine(last))}</strong></div>
              <div><small>최근 모임</small><strong className="big" style={{ fontSize: "calc(18*var(--u))" }}>{last.name}</strong></div>
            </div>
          </Link>
        )}
        {list !== undefined && !none && (
          <div className="tabs" role="group" aria-label="보기">
            {TABS.map((t) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}
          </div>
        )}
        {!none && tab === "모임" && (
          <>
            {!!groups?.length && <p className="muted">{feed && !feed.gone ? "내가" : "이 기기에서"} 열어 본 모임만 보여요. 친구가 새로 만든 모임은 그룹에서 볼 수 있어요.</p>}
            {byDate.map((g) => <Feed key={g.id} g={g} names={names} href={href(g)} group={g.shared && groupOf.get(g.shared)} />)}
            {list?.length === 0 && <p className="empty">아직 모임이 없어요. 모임을 만들고 쓴 돈을 넣어 보세요.</p>}
          </>
        )}
        {!none && tab === "그룹" && (
          <>
            {groups && <p className="muted">자주 만나는 사람들을 묶어 두면 새 모임을 만들 때 다시 고르지 않아도 돼요.</p>}
            {groups?.map((g) => (
              <Link key={g.token} className="feed" href={`/group/${g.token}`}>
                <header><div className="ttl"><h3>{g.name}</h3><p className="muted">{g.members.length}명, 모임 {g.gatherings.length}번</p></div></header>
                <p className="in">{g.members.join(", ")}</p>
              </Link>
            ))}
            {groups?.length === 0 && <p className="empty">아직 그룹이 없어요.</p>}
          </>
        )}
      </main>
      {list && groups && !none && <div className="foot"><Link className="btn main" href={tab === "그룹" ? "/group/new" : "/new"}>{tab} 만들기</Link></div>}
    </div>
  );
}
