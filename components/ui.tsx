import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import type { Gathering } from "@/lib/gathering";

const COLORS = ["#c5ed9e", "#a9ddff", "#d9bbff", "#ffc1de", "#ffeb98", "#f8ca91", "#96ded3", "#c9c9c9"];

/** 지금까지 나온 이름. 오래된 모임부터 세어 새 모임을 만들어도 색이 바뀌지 않는다. */
export const everyone = (list: Gathering[]) => [...new Set(list.toReversed().flatMap((g) => g.members))];
export const colorIn = (names: string[], name: string) => COLORS[Math.max(0, names.indexOf(name)) % COLORS.length];
export const cssVars = (vars: Record<`--${string}`, string | number>) => vars as CSSProperties;

export function Face({ color, size = 30 }: { color: string; size?: number }) {
  return <span className="face" aria-hidden="true" style={cssVars({ "--c": color, "--s": `${size}px` })}>😋</span>;
}

export function Bar({ title, sub, back = "/", children, what }: { title: string; sub?: string; back?: string; children?: ReactNode; /** 모임과 그룹 화면을 구분하는 이름표 */ what?: "모임" | "그룹" }) {
  return (
    <header className="bar">
      <Link className="back" href={back} aria-label="뒤로">‹</Link>
      <div className="ttl"><h1>{title}</h1>{sub && <p className="muted">{what && <span className={what === "그룹" ? "tag deep" : "tag"}>{what}</span>}{what && " "}{sub}</p>}</div>
      {children}
    </header>
  );
}

export const Broken = () => (
  <p className="warn" role="alert">저장된 모임을 읽지 못했어요. 내용이 지워지지 않도록 저장도 멈춰 뒀어요.</p>
);
