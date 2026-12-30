"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { GroupPicker } from "@/components/group-picker";
import { colorIn, Face } from "@/components/ui";
import type { Gathering } from "@/lib/gathering";
import { MAX_MEMBERS, stuck, type Op } from "@/lib/shared";
import { feedStore, update } from "@/lib/store";

type Props = {
  what: "모임" | "그룹";
  /** 그룹에는 날짜와 지출이 없다. */
  g: Pick<Gathering, "name" | "members" | "me" | "shared"> & Partial<Gathering>;
  /** 얼굴 색을 정하는 이름 순서. 뒤 화면과 같은 것을 준다. */
  names: string[];
  save: (op: Op) => Promise<boolean>;
  /** 이 기기 목록에서 지우고 첫 화면으로 간다. 지우지 못하면 false. */
  remove: () => boolean;
  children?: ReactNode;
};

export function GatheringSettings({ g, names, save }: { g: Gathering; names: string[]; save: Props["save"] }) {
  const router = useRouter();
  function remove() {
    if (!update((list) => list.filter((x) => x.id !== g.id))) return false;
    router.replace("/");
    return true;
  }
  return <Settings what="모임" g={g} names={names} save={save} remove={remove}><GroupPicker g={g} /></Settings>;
}

/** 이름과 날짜, 사람 고치기, 목록에서 지우기. 모임과 그룹이 함께 쓴다. */
export function Settings(props: Props) {
  const { what } = props;
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={what === "그룹" ? "mini deep" : "mini lime"} onClick={() => setOpen(true)}>{what} 고치기</button>
      {open && <Sheet {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function Sheet({ what, g, names, save, remove, children, onClose }: Props & { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const plus = useRef<HTMLButtonElement>(null);
  const group = what === "그룹";
  const feed = feedStore.useList()?.[0], everywhere = !!feed && !feed.gone;
  // 누른 사람. ""이면 새로 넣는 중, null이면 아무도 안 눌렀다.
  const [who, setWho] = useState<string | null>(null);
  const [typing, setTyping] = useState("");
  const [said, setSaid] = useState("");
  const [sure, setSure] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  // 창을 연 뒤 친구가 바꾼 이름과 날짜를 옛 값으로 덮어쓰지 않도록, 내가 고친 칸만 저장한다.
  const [opened] = useState({ name: g.name, date: g.date });
  const me = g.me ?? g.members[0];
  // 그사이 친구가 이 사람을 빼거나 이름을 바꿨으면 고치던 칸을 닫는다.
  const picked = who === "" || (who && g.members.includes(who)) ? who : null;
  const failed = "저장하지 못했어요. 연결을 확인하고, 친구가 그사이 바꾼 것이 없는지 봐 주세요.";

  function pick(name: string | null) {
    // 저장 중에 다른 사람을 누르면, 저장이 끝날 때 그 칸이 닫히며 적던 이름이 사라진다.
    if (busy) return;
    setWho(name);
    setTyping(name ?? "");
    setLeaving(false);
    setSaid("");
  }

  /** 하나씩 저장한다. 저장했으면 고치던 칸을 닫는다. */
  async function send(op: Op, done: string) {
    setBusy(true);
    const ok = await save(op);
    setBusy(false);
    if (ok) {
      setWho(null);
      setTyping("");
      setLeaving(false);
      // 쓰던 칸이 사라져도 키보드로 이어서 고칠 수 있게 한다.
      plus.current?.focus({ preventScroll: true });
    }
    setSaid(ok ? done : failed);
    return ok;
  }

  /** 적은 이름으로 넣거나 바꾼다. */
  async function put() {
    const name = typing.trim();
    if (!name) { setSaid("이름을 적어 주세요."); return false; }
    if (name === picked) { pick(null); return true; }
    if (g.members.includes(name)) { setSaid("이미 있는 이름이에요. 구분되게 적어 주세요."); return false; }
    if (picked) return send({ type: "rename", from: picked, to: name }, `${picked} 님을 ${name} 님으로 바꿨어요.`);
    if (g.members.length >= MAX_MEMBERS) { setSaid(`한 ${what}은 ${MAX_MEMBERS}명까지예요.`); return false; }
    return send({ type: "member", name }, `${name} 님을 넣었어요. ${group ? "새 모임부터 나와요." : "지난 지출은 ‘안 먹음’이에요."}`);
  }

  async function leave(name: string) {
    const why = group ? (g.members.length > 2 ? null : "그룹에는 두 명 이상 있어야 해요.") : stuck({ expenses: [], date: "", ...g }, name);
    if (why) return setSaid(why);
    if (!leaving) {
      setLeaving(true);
      return setSaid(`‘빼기’를 한 번 더 누르면 ${name} 님을 빼요. ${group ? "지난 모임은 그대로예요." : "지출은 남은 사람끼리 다시 나눠요."}`);
    }
    await send({ type: "leave", name }, `${name} 님을 뺐어요.`);
  }

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (busy) return;
    const data = new FormData(ev.currentTarget);
    const name = String(data.get("name")).trim(), date = group ? "2000-01-01" : String(data.get("date"));
    if (!name) return setSaid(`${what} 이름을 적어 주세요.`);
    if (!date) return setSaid("날짜를 골라 주세요.");
    // ‘바꾸기’나 ‘추가’를 누르지 않고 적어만 둔 이름도 빠뜨리지 않는다.
    if (picked !== null && typing.trim() !== picked && !(await put())) return;
    const info = { name: name === opened.name ? g.name : name, date: group || date !== opened.date ? date : g.date! };
    if ((info.name !== g.name || (!group && info.date !== g.date)) && !(await send({ type: "info", ...info }, ""))) return;
    ref.current?.close();
  }

  function forget() {
    if (!sure) return setSure(true);
    if (!remove()) setSaid("지우지 못했어요. 브라우저 저장 공간을 확인해 주세요.");
  }

  return (
    <dialog ref={ref} aria-labelledby="settings-title" onClose={onClose}>
      <form className="stack" onSubmit={submit} noValidate>
        <header className={group ? "top deep" : "top"}>
          <div>
            <span>{what}</span>
            <h2 id="settings-title">{g.name} 고치기</h2>
            <p>{group ? "앞으로 만들 모임에 쓸 명단이에요. 지난 모임은 그대로예요." : "이 모임 한 번만 바뀌어요."}</p>
          </div>
          <button type="button" aria-label="닫기" onClick={() => ref.current?.close()}>×</button>
        </header>
        <div className={group ? undefined : "two"}>
          <label className="f">{what} 이름<input name="name" maxLength={20} defaultValue={g.name} autoComplete="off" /></label>
          {!group && <label className="f">날짜<input name="date" type="date" defaultValue={g.date} /></label>}
        </div>
        <p className="muted"><b>{group ? "멤버" : "온 사람"} {g.members.length}명</b> 이름을 누르면 고칠 수 있어요</p>
        <div className="chips">
          {g.members.map((m) => (
            <button key={m} type="button" aria-expanded={picked === m} onClick={() => pick(picked === m ? null : m)}>
              <Face color={colorIn(names, m)} />{m}{m === me && <small>나</small>}
            </button>
          ))}
          <button ref={plus} type="button" className="plus" aria-expanded={picked === ""} onClick={() => pick(picked === "" ? null : "")}>+ 추가</button>
        </div>
        {picked !== null && (
          <div className="inline edit">
            <label className="f">{picked ? `${picked} 님 이름` : group ? "새 멤버" : "늦게 온 사람"}
              <input key={picked} autoFocus readOnly={busy} value={typing} onChange={(e) => { setTyping(e.target.value); setSaid(""); }} maxLength={10} placeholder="이름" autoComplete="off"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!e.nativeEvent.isComposing && !busy) put(); } }} />
            </label>
            <button type="button" className="btn main" onClick={put} disabled={busy}>{picked ? "바꾸기" : "넣기"}</button>
            {picked && picked !== me && <button type="button" className="btn bad" onClick={() => leave(picked)} disabled={busy}>빼기</button>}
          </div>
        )}
        <p className="muted" role="status">{said}</p>
        <button className="btn main" disabled={busy}>완료</button>
        {children}
        <button type="button" className="text" onClick={forget}>{sure ? "한 번 더 누르면 지워요" : group || g.shared ? everywhere ? "내 피드에서 지우기" : "이 기기 목록에서 지우기" : "이 모임 지우기"}</button>
        {sure && (group || g.shared) && <p className="muted">{everywhere && "내 피드를 이어 둔 다른 곳에서도 사라져요. "}서버에 저장된 내용은 남아요. 링크를 다시 열면 또 볼 수 있지만, 링크가 없으면 찾을 수 없어요.</p>}
      </form>
    </dialog>
  );
}
