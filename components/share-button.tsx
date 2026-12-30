"use client";

import { useState } from "react";

/** 휴대폰 공유 창을 열고, 없으면 복사한다. */
export function SendLink({ url, title, group }: { url: string; title: string; group?: boolean }) {
  const [said, setSaid] = useState("");
  async function send() {
    try {
      if (navigator.share) return await navigator.share({ title, url });
      await navigator.clipboard.writeText(url);
      setSaid("링크를 복사했어요.");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setSaid("자동으로 복사하지 못했어요. 아래 주소를 직접 복사해 주세요.");
    }
  }
  return (
    <section className="share">
      <button type="button" className="btn" onClick={send}>{group ? "그룹 링크 보내기" : "링크 보내기"}</button>
      <p className="muted">인터넷 기록을 지우거나 휴대폰을 바꿔도 이 링크로 열면 그대로 나와요. 단톡방에 꼭 남겨 두세요. 링크를 가진 사람은 누구나 {group ? "그룹 안의 모든 모임을 " : ""}보고 고칠 수 있어요.</p>
      {group && <p className="muted">한 번만 온 손님에게는 그 모임의 링크만 보내 주세요.</p>}
      <p className="muted" role="status">{said}</p>
      <p className="muted" style={{ userSelect: "all" }}>{url}</p>
    </section>
  );
}
