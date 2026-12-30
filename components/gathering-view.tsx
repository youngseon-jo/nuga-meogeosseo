"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { BoomddaPanel } from "@/components/boomdda-panel";
import { ExpenseSheet } from "@/components/expense-sheet";
import { GatheringSettings } from "@/components/gathering-settings";
import { SettleTable } from "@/components/settle-table";
import { Bar, colorIn, Face } from "@/components/ui";
import { botLine, day, leftovers, message, mine, owe, result, titles, total, won, type Gathering, type Item } from "@/lib/gathering";
import { apply, inverse, type Op } from "@/lib/shared";
import { newId, useGroups } from "@/lib/store";

const sendTitle = (n: number) => (n ? `${n}번 보내면 끝` : "서로 보낼 돈이 없어요");

type Props = {
  g: Gathering; names: string[];
  /** 저장한다. 실패하면 false. */
  save: (op: Op) => Promise<boolean>;
  /** 단톡방 문구에 붙일 링크 */
  link?: string;
  /** 화면 위 안내와 아래 링크 영역 */
  notice?: ReactNode; children?: ReactNode;
  /** 서버 내용을 받아 저장할 수 있는 상태 */
  ready?: boolean;
};

export function GatheringView({ g, names, save, link, notice, children, ready = true }: Props) {
  const [sheet, setSheet] = useState<Item | "new" | null>(null);
  const [fresh, setFresh] = useState("");
  const [toast, setToast] = useState<{ text: string; undo?: Op } | null>(null);
  const answer = useRef<HTMLHeadingElement>(null);
  const copyBox = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 8000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const group = useGroups()?.find((x) => g.shared && x.gatherings.includes(g.shared));
  const r = result(g);
  const me = mine(g) ?? 0;
  const badges = r && titles(r.people);
  const rest = leftovers(g);
  const text = r && message(g, r.sends, link);

  /** 내역을 바꾸고, 말을 적으면 되돌리기를 붙인다 */
  async function change(op: Op, say?: string, undo = true) {
    const back = inverse(g.expenses, op);
    if (!back || apply(g.expenses, op) === g.expenses) return;
    setToast(say ? { text: say, undo: undo ? back : undefined } : null); // 앞선 되돌리기 알림도 닫힌다
    if (!(await save(op))) setToast({ text: "저장하지 못했어요. 연결과 저장 공간을 확인하고, 친구가 그사이 바꾼 것이 없는지 봐 주세요." });
  }
  function flip(e: Item, member: string) {
    setFresh(`${e.id}:${member}`);
    change({ type: "eat", id: e.id, member, ate: !e.eaters.includes(member) });
  }
  function showAnswer() {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    answer.current?.focus({ preventScroll: true });
    answer.current?.scrollIntoView({ behavior: still ? "auto" : "smooth" });
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text!);
      setToast({ text: "문구를 복사했어요." });
    } catch {
      copyBox.current?.select();
      setToast({ text: "자동으로 복사하지 못했어요. 선택된 문구를 직접 복사해 주세요." });
    }
  }

  return (
    <div className="app">
      <Bar what="모임" title={g.name} sub={`${day(g.date)}, ${g.members.length}명`} back={group && `/group/${group.token}`}>
        {g.expenses.length > 0 && <button className="mini" onClick={() => setSheet("new")}>＋ 지출</button>}
        <GatheringSettings g={g} names={names} save={save} />
      </Bar>
      {notice}
      {g.expenses.length === 0 ? (
        <main>
          <h2 className="sec">뭐 먹었어요?</h2>
          <p className="muted" style={{ fontSize: "calc(14*var(--u))", marginBottom: 12 }}>결제한 금액 그대로 넣으세요. 메뉴별로 안 나눠도 돼요.</p>
          <button className="btn main" onClick={() => setSheet("new")}>지출 넣기</button>
          {children}
        </main>
      ) : (
        <main>
          <section className="hero" aria-label="지금 정산">
            <div className="pair">
              <div><small>내가 {owe(me)}</small><strong className="big lit num">{r ? won(Math.abs(me)) : "?"}</strong></div>
              <div><small>다 같이 쓴 돈</small><strong className="big num">{won(total(g))}</strong></div>
            </div>
          </section>
          <h2 className="sec">안 먹은 칸을 누르세요</h2>
          <SettleTable g={g} names={names} people={r?.people} fresh={fresh} onFlip={flip} onEdit={setSheet} />
          <section className="bot" aria-label="총무봇">
            <div className="say"><span className="bf emo" aria-hidden="true">🧐</span><div><strong>총무봇</strong><p>{botLine(g)}</p></div></div>
          </section>
          <h2 className="sec" ref={answer} tabIndex={-1}>누가 얼마 보내요?</h2>
          {!r && <p className="warn">먹은 사람을 한 명 이상 남겨야 계산할 수 있어요.</p>}
          {r && (
            <>
              <section className="hero">
                <h2>{sendTitle(r.sends.length)}</h2>
                <ul className="sends">
                  {r.sends.map((s) => (
                    <li key={`${s.from}>${s.to}`}><Face color={colorIn(names, s.from)} size={26} /><span className="who">{s.from} 님이 {s.to} 님에게</span><span className="amt num">{won(s.amount)}</span></li>
                  ))}
                </ul>
              </section>
              {badges && (
                <ul className="titles">
                  <li><span className="emo">💸</span><span className="muted">오늘의 물주</span>{badges.paidMost}</li>
                  <li><span className="emo">😋</span><span className="muted">제일 많이 먹음</span>{badges.ateMost}</li>
                  <li><span className="emo">🥺</span><span className="muted">제일 못 먹음</span>{badges.ateLeast}</li>
                </ul>
              )}
              <h2 className="sec">단톡방에 던지기</h2>
              <textarea ref={copyBox} readOnly rows={text!.split("\n").length} aria-label="단톡방에 보낼 문구" value={text!} />
              <button className="btn main" onClick={copy}>문구 복사</button>
              {rest.length > 0 && <p className="muted" style={{ marginTop: 10 }}>나누고 남은 돈: {rest.join(", ")}</p>}
            </>
          )}
          {children}
        </main>
      )}
      <BoomddaPanel g={g} ready={ready} save={save} />
      {g.expenses.length > 0 && (
        <div className="foot">
          <button className="btn main live" onClick={showAnswer}>
            {r ? <><span>내가 {owe(me)} <b className="num">{won(Math.abs(me))}</b></span><span>{sendTitle(r.sends.length)}</span></> : "먹은 사람이 없는 지출이 있어요"}
          </button>
        </div>
      )}
      <div id="toast" role="status">
        {toast && <span>{toast.text}</span>}
        {toast?.undo && <button onClick={() => change(toast.undo!, "되돌렸어요.", false)}>되돌리기</button>}
      </div>
      {sheet && (
        <ExpenseSheet members={g.members} me={g.me} item={sheet === "new" ? undefined : sheet} onClose={() => setSheet(null)}
          onSave={(d) => sheet === "new"
            ? change({ type: "add", item: { id: newId(), ...d, eaters: g.members } }, "내역을 넣었어요.")
            : change({ type: "edit", id: sheet.id, patch: d }, "내역을 고쳤어요.")}
          onRemove={sheet === "new" ? undefined : () => change({ type: "remove", id: sheet.id }, "내역을 지웠어요.")} />
      )}
    </div>
  );
}
