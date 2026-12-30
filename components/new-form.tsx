"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { colorIn, everyone, Face } from "@/components/ui";
import { BOOMDDA, importedGroup } from "@/lib/boomdda";
import { reply, returned, visit, WRONG } from "@/lib/boomdda-trip";
import type { Gathering } from "@/lib/gathering";
import type { SavedGroup } from "@/lib/group";
import { createGroup, createShare, shareProblem } from "@/lib/share-client";
import { MAX_MEMBERS } from "@/lib/shared";
import { newId, update, updateGroups } from "@/lib/store";

function today() {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

/** 모임이나 그룹 만들기. group을 주면 그 그룹 멤버가 모두 골라진 채로 모임을 만든다. */
export function NewForm({ list, group, what = "모임" }: { list: Gathering[]; group?: SavedGroup & { me: string }; what?: "모임" | "그룹" }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [first] = useState(group?.me ?? list[0]?.me ?? list[0]?.members[0] ?? "");
  const [me, setMe] = useState(first);
  const [added, setAdded] = useState<string[]>([]);
  const [flipped, setFlipped] = useState<string[]>([]);
  const [typing, setTyping] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const done = useRef(false);

  // 붐따에서 그룹을 골라 돌아왔을 때 한 번만 채운다. 저장은 '그룹 만들기'를 눌러야 한다.
  useEffect(() => {
    if (what !== "그룹" || done.current || !returned()) return;
    done.current = true;
    const answer = reply();
    (async () => {
      await Promise.resolve();
      const from = answer && importedGroup(answer.group);
      if (!from) return setSaid(WRONG);
      setTitle(from.name);
      setMe(from.me);
      setAdded(from.friends);
      setFlipped([]);
      setSaid(`붐따 그룹에서 ${from.friends.length + 1}명을 가져왔어요. 뺄 사람을 누른 뒤 그룹을 만들어 주세요.${from.changed ? " 긴 이름은 줄이고, 같은 이름에는 번호를 붙였어요." : ""}`);
    })();
  }, [what]);

  const my = me.trim();
  const names = [...new Set([...(group?.members ?? everyone(list)), ...added])];
  const others = names.filter((m) => m !== my);
  // 그룹 멤버와 방금 적은 사람은 온 것으로 시작한다. 누른 사람만 기억해서, 그사이 그룹 멤버가 바뀌어도 화면에 보이는 대로 저장한다.
  const picked = (m: string) => (!!group || added.includes(m)) !== flipped.includes(m);
  const friends = others.filter(picked);
  const flip = (m: string) => setFlipped(flipped.includes(m) ? flipped.filter((x) => x !== m) : [...flipped, m]);

  function add() {
    const m = typing.trim();
    if (!m) return setError("추가할 이름을 적어 주세요.");
    if (m === my || friends.includes(m)) return setError("이미 있는 이름이에요. 구분되게 적어 주세요.");
    if (others.includes(m)) flip(m);
    else setAdded([...added, m]);
    setTyping("");
    setError("");
  }

  function visitBoomdda() {
    const wrote = title || typing || me !== first || added.length || flipped.length;
    if (wrote && !confirm("적은 내용은 지워져요. 붐따로 갈까요?")) return;
    setSaid(visit({ type: "group" }));
  }

  async function create(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (busy) return;
    const data = new FormData(ev.currentTarget);
    const name = title.trim(), date = String(data.get("date"));
    const late = typing.trim(); // 추가를 누르지 않고 적어만 둔 이름도 빠뜨리지 않는다
    const members = [...new Set([my, ...friends, ...(late ? [late] : [])])];
    if (!name) return setError(`${what} 이름을 적어 주세요.`);
    if (what === "모임" && !date) return setError("날짜를 골라 주세요.");
    if (!my) return setError("내 이름을 적어 주세요.");
    // 합쳐지면 한 사람이 말없이 빠진다.
    if (late === my || (!group && names.includes(my) && picked(my))) return setError("내 이름과 같은 친구가 있어요. 구분되게 적어 주세요.");
    if (members.length < 2) return setError("나 말고 한 명 이상 골라 주세요.");
    if (members.length > MAX_MEMBERS) return setError(`한 ${what}은 ${MAX_MEMBERS}명까지예요.`);
    setBusy(true);
    setError("");
    const failed = (text: string) => { setBusy(false); setError(text); };

    if (what === "그룹") {
      try {
        const token = await createGroup({ name, members });
        updateGroups((all) => [{ token, name, members, me: my, gatherings: [] }, ...all]);
        router.replace(`/group/${token}`);
      } catch (e) { failed(shareProblem(e)); }
      return;
    }
    const id = newId();
    let shared: string | undefined;
    try {
      shared = await createShare({ name, date, members, expenses: [] }, group?.token);
    } catch (e) {
      // 그룹 모임은 그룹에 보여야 하므로 기기에만 두지 않는다. 그 밖에는 이 기기에 두고 '링크 만들기'로 다시 할 수 있다.
      if (group) return failed(shareProblem(e));
    }
    const kept = update((all) => [{ id, name, date, members, expenses: [], me: my, ...(shared ? { shared } : {}) }, ...all]);
    if (!kept && !shared) return failed("저장하지 못했어요. 연결과 브라우저 저장 공간을 확인해 주세요.");
    if (group) updateGroups((all) => all.map((x) => (x.token === group.token ? { ...x, gatherings: [shared!, ...x.gatherings] } : x)));
    router.replace(shared ? `/s/${shared}` : `/g/${id}`);
  }

  return (
    <form onSubmit={create} noValidate style={{ display: "contents" }}>
      <main className="stack">
        {what === "그룹" && BOOMDDA && (
          <section className="stack" aria-label="붐따 그룹">
            <button type="button" className="btn" onClick={visitBoomdda} disabled={busy}>붐따 그룹에서 이름 가져오기</button>
            <p className="muted" role="status">{said}</p>
          </section>
        )}
        <label className="f">{what} 이름<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={20} placeholder={what === "그룹" ? "동네 친구" : "금요일 저녁"} autoComplete="off" /></label>
        {what === "모임" && <label className="f">날짜<input name="date" type="date" defaultValue={today()} /></label>}
        {!group && <label className="f">내 이름<input value={me} onChange={(e) => setMe(e.target.value)} maxLength={10} autoComplete="off" /></label>}
        <h2 className="sec">{what === "그룹" ? "누구랑 만나요?" : "누가 왔어요?"} {friends.length + (my ? 1 : 0)}명</h2>
        {group && <p className="muted">안 온 사람을 눌러서 빼 주세요. {my} 님은 나라서 뺄 수 없어요.</p>}
        {others.length > 0 && (
          <div className="chips">
            {others.map((m) => (
              <button key={m} type="button" aria-pressed={friends.includes(m)}
                onClick={() => flip(m)}>
                <Face color={colorIn(names, m)} />{m}
              </button>
            ))}
          </div>
        )}
        <div className="inline">
          <label className="f">{group ? "이번만 온 사람" : what === "그룹" ? "새로운 사람" : "처음 온 사람"}
            <input value={typing} onChange={(e) => { setTyping(e.target.value); setError(""); }} maxLength={10} placeholder="이름" autoComplete="off"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!e.nativeEvent.isComposing) add(); } }} />
          </label>
          <button type="button" className="btn" onClick={add}>추가</button>
        </div>
        <p className="muted">
          {what === "그룹" ? "그룹 링크를 가진 사람은 누구나 그룹 안의 모든 모임을 보고 고칠 수 있어요. 붐따 그룹이 바뀌어도 여기는 그대로예요."
            : "모임은 서버에 저장되고 링크가 생겨요. 링크를 가진 사람은 누구나 보고 고칠 수 있어요."}
        </p>
        <p className="err" role="alert">{error}</p>
      </main>
      <div className="foot"><button className="btn main" disabled={busy}>{busy ? "만드는 중" : `${what} 만들기`}</button></div>
    </form>
  );
}
