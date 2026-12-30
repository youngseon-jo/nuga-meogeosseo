"use client";

import { useEffect } from "react";
import { needsSync, syncFeed } from "@/lib/feed-sync";
import { feedStore, gatheringStore, groupStore } from "@/lib/store";

/** 내 피드를 켠 브라우저에서 앱을 열 때, 화면으로 돌아올 때, 목록이 바뀔 때 맞춘다. */
export function FeedSync() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const open = () => { if (document.visibilityState === "visible") syncFeed(); };
    // 모임 화면은 5초마다 사본을 고친다. 이어지는 내용이 바뀌었을 때만 서버를 부른다.
    const changed = () => { clearTimeout(timer); timer = setTimeout(() => { if (needsSync()) syncFeed(); }, 300); };
    const stop = [gatheringStore, groupStore, feedStore].map((s) => s.subscribe(changed));
    open();
    document.addEventListener("visibilitychange", open);
    addEventListener("focus", open); // PC에서는 창이 계속 보이는 채로 다른 창에 다녀온다
    return () => { clearTimeout(timer); stop.forEach((f) => f()); document.removeEventListener("visibilitychange", open); removeEventListener("focus", open); };
  }, []);
  return null;
}
