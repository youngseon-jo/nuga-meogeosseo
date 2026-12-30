"use client";

import { useEffect, useRef, useState } from "react";
import { applyRequest, BOOMDDA, imported } from "@/lib/boomdda";
import { reply, returned, visit, WRONG } from "@/lib/boomdda-trip";
import type { Gathering } from "@/lib/gathering";
import type { Op } from "@/lib/shared";
import { newId, update } from "@/lib/store";

type Props = { g: Gathering; ready: boolean; save: (op: Op) => Promise<boolean> };

export function BoomddaPanel({ g, ready, save }: Props) {
  const [said, setSaid] = useState("");
  const done = useRef(false);

  const remember = (boomdda: NonNullable<Gathering["boomdda"]>) =>
    update((list) => list.map((x) => (x.id === g.id ? { ...x, boomdda } : x)));
  const key = () => g.boomdda?.key ?? newId();

  // 붐따에서 돌아왔을 때 한 번만 처리한다.
  useEffect(() => {
    if (!ready || done.current || !returned()) return;
    done.current = true;
    const answer = reply();
    (async () => {
      await Promise.resolve();
      if (!answer) return setSaid(WRONG);
      if (answer.done) return setSaid(answer.done === "apply" ? "붐따에 반영했어요." : "붐따를 원래대로 돌렸어요.");
      const { items, links } = imported(g, answer.entries, newId);
      // 연결을 먼저 적어 두어야 저장 중에 화면을 닫아도 원본을 알 수 있다.
      if (!remember({ key: key(), links })) return setSaid("저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.");
      for (const item of items) if (!(await save({ type: "add", item }))) return setSaid("일부를 저장하지 못했어요. 연결을 확인하고 다시 가져와 주세요.");
      setSaid(items.length ? `붐따에서 ${items.length}건을 가져왔어요.` : "새로 가져올 지출이 없어요.");
    })();
  });

  if (!BOOMDDA) return null;

  const go = (request: object) => setSaid(visit(request));
  function apply() {
    const result = applyRequest(g);
    if ("error" in result) return setSaid(result.error!);
    if (!result.items.length && !g.boomdda) return setSaid("반영할 것이 없어요. 내가 결제한 지출은 붐따에서 가져온 것만 고쳐요.");
    const k = key();
    if (!remember({ key: k, links: g.boomdda?.links ?? {} })) return setSaid("저장하지 못했어요.");
    go({ type: "apply", key: k, items: result.items, keep: result.keep });
  }
  const result = applyRequest(g);
  const skipped = "skipped" in result ? result.skipped! : 0;

  return (
    <section className="share" aria-label="붐따 연동">
      <button type="button" className="btn" onClick={() => go({ type: "import", date: g.date })}>붐따에서 가져오기</button>
      {g.expenses.length > 0 && <button type="button" className="btn" onClick={apply}>붐따에 내 몫 반영</button>}
      {g.boomdda && <button type="button" className="btn" onClick={() => go({ type: "revert", key: g.boomdda!.key, keep: g.expenses.map((e) => e.id) })}>붐따 원래대로</button>}
      <p className="muted" role="status">{said}</p>
      {skipped > 0 && <p className="muted">내가 결제했지만 붐따에서 가져오지 않은 {skipped}건은 반영하지 않아요.</p>}
      {g.shared && <p className="muted">붐따에서 가져온 이름과 금액은 함께 쓰는 친구에게도 보여요.</p>}
    </section>
  );
}
