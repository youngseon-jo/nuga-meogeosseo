// 서버에서만 쓴다. 링크를 마구 만들어 전체 자리를 채우지 못하게 막는다. 세는 일은 저장소(share-server.ts)가 한다.
import { createHmac } from "node:crypto";
import { isIPv6 } from "node:net";

export type Kind = "gathering" | "group" | "feed";
/** 접속한 곳마다 셋을 합쳐 센다. */
export const HOURLY = 10, DAILY = 20;
/** 모든 사람이 하루(지난 24시간)에 만드는 수 */
export const TOTAL: Record<Kind, number> = { gathering: 200, group: 50, feed: 50 };

/** IPv6는 한 사람이 주소를 얼마든지 바꿔 쓰므로 앞쪽 /64로 묶는다. */
export function network(address: string): string {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  if (v4 || !isIPv6(address)) return v4 ?? address;
  const [head, tail] = new URL(`http://[${address.split("%")[0]}]`).hostname.slice(1, -1).split("::").map((s) => (s ? s.split(":") : []));
  return (tail ? [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail] : head).slice(0, 4).join(":");
}

/** 접속 주소는 그대로 남기지 않는다. IPv4는 해시만으로는 모두 대입해 되찾을 수 있어 서버 비밀값을 섞는다. */
export const visitor = (address: string) =>
  createHmac("sha256", process.env.DATABASE_URL ?? "local").update(network(address)).digest("base64url");

/** 80%가 차면 서버 기록에 남긴다. */
export function warnNearFull(what: string, count: number, max: number) {
  if (count >= max * 0.8) console.warn(`[한도] ${what} ${count}/${max}`);
}
