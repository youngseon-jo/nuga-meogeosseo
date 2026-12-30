// 붐따에 다녀오기. 주고받는 내용은 주소의 # 뒤에 담고, 내가 보낸 요청의 답인지 state로 확인한다.
import { BOOMDDA, decode, encode } from "./boomdda";
import { newId } from "./store";

const STATE = "nuga-boomdda-state";
export const WRONG = "붐따에서 온 내용을 확인하지 못했어요. 다시 눌러 주세요.";

/** 붐따로 간다. 못 가면 이유를 돌려준다. */
export function visit(request: object): string {
  const state = newId();
  const hash = encode({ ...request, state, back: location.origin + location.pathname });
  if (hash.length >= 60_000) return "한 번에 보내기에는 지출이 너무 많아요."; // 붐따가 받는 길이
  try { sessionStorage.setItem(STATE, state); } catch { return "브라우저 저장 공간을 쓸 수 없어요."; }
  window.location.href = `${BOOMDDA}/link/nuga#${hash}`;
  return "";
}

export const returned = () => location.hash.startsWith("#boomdda=");

/** 붐따에서 온 답을 읽고 주소에서 지운다. 내가 보낸 요청의 답이 아니면 null. */
export function reply(): { entries?: unknown; done?: string; group?: unknown } | null {
  const value = decode(location.hash.slice("#boomdda=".length)) as { state?: string; entries?: unknown; done?: string; group?: unknown } | null;
  history.replaceState(null, "", location.pathname);
  let state: string | null = null;
  try { state = sessionStorage.getItem(STATE); sessionStorage.removeItem(STATE); } catch {}
  return state && value?.state === state ? value : null;
}
