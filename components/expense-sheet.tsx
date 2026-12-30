import { useEffect, useRef, useState, type FormEvent } from "react";
import { parseAmount, type Item } from "@/lib/gathering";

export type Draft = Pick<Item, "name" | "amount" | "payer">;
type Props = { members: string[]; me?: string; item?: Item; onSave: (d: Draft) => void; onRemove?: () => void; onClose: () => void };

const comma = (text: string) => {
  const n = text.replace(/[,\s원]/g, "");
  return /^\d+$/.test(n) ? Number(n).toLocaleString("ko-KR") : text;
};

/** 지출 넣기와 고치기. 닫힐 때 dialog가 원래 누른 곳으로 초점을 돌려준다. */
export function ExpenseSheet({ members, me, item, onSave, onRemove, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<{ field: "name" | "amount"; text: string } | null>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);

  function save(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const form = ev.currentTarget, data = new FormData(form);
    const fail = (field: "name" | "amount", text: string) => {
      setError({ field, text });
      form.querySelector<HTMLInputElement>(`[name=${field}]`)?.focus();
    };
    const name = String(data.get("name")).trim(), amount = parseAmount(String(data.get("amount")));
    if (!name) return fail("name", "뭐에 썼는지 적어 주세요.");
    if (!amount) return fail("amount", "금액은 1원부터 1억 원까지 숫자로 적어 주세요.");
    onSave({ name, amount, payer: String(data.get("payer")) });
    ref.current?.close();
  }

  return (
    <dialog ref={ref} aria-labelledby="sheet-title" onClose={onClose}>
      <form className="stack" onSubmit={save} noValidate>
        <h2 id="sheet-title">{item ? "내역 고치기" : "지출 넣기"}</h2>
        <label className="f">뭐에 썼어요?
          <input name="name" maxLength={20} defaultValue={item?.name} placeholder="저녁" autoComplete="off" aria-invalid={error?.field === "name"} />
        </label>
        <label className="f">금액
          <input name="amount" inputMode="numeric" autoComplete="off" placeholder="0" defaultValue={item && comma(String(item.amount))}
            onInput={(e) => { e.currentTarget.value = comma(e.currentTarget.value); }} aria-invalid={error?.field === "amount"} />
        </label>
        <label className="f">결제한 사람
          <select name="payer" defaultValue={item?.payer ?? me ?? members[0]}>{members.map((m) => <option key={m}>{m}</option>)}</select>
        </label>
        <p className="err" role="alert">{error?.text}</p>
        <div className="two">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>취소</button>
          <button className="btn main">{item ? "저장" : "넣기"}</button>
        </div>
        {onRemove && <button type="button" className="text" onClick={() => { onRemove(); ref.current?.close(); }}>이 내역 지우기</button>}
      </form>
    </dialog>
  );
}
