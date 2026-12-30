// 서버에서만 쓴다. 한 곳에서 링크를 마구 만들지 못하게 막는다. 접속 주소는 해시로만 잠깐 기억한다.
// shortcut: 서버 메모리에만 센다. 서버가 여러 개 뜨거나 다시 켜지면 느슨해진다. 남용이 보이면 DB에 센다.
import { createHash } from "node:crypto";

const LIMIT = 10;
const HOUR = 3_600_000;
const seen = new Map<string, number[]>();

export function allow(address: string, now = Date.now()): boolean {
  const key = createHash("sha256").update(address).digest("base64url");
  const recent = (seen.get(key) ?? []).filter((t) => now - t < HOUR);
  if (recent.length >= LIMIT) return false;
  if (seen.size > 1000) seen.clear();
  seen.set(key, [...recent, now]);
  return true;
}
