import Link from "next/link";
import { colorIn, Face } from "@/components/ui";
import { day, mine, owe, total, won, type Gathering } from "@/lib/gathering";

export const money = (d: number | null) => (d === null ? "확인 필요" : won(Math.abs(d)));

/** 모임 하나를 보여 주는 카드. known이 false면 누가 나인지 몰라서 내 금액을 뺀다. group은 들어 있는 그룹 이름. */
export function Feed({ g, names, href, known = true, group }: { g: Gathering; names: string[]; href: string; known?: boolean; group?: string }) {
  return (
    <Link className="feed" href={href}>
      <header>
        <div className="ttl"><h3>{g.name}</h3><p className="muted">{day(g.date)}, {g.expenses.length}건{group && ` · ‘${group}’ 그룹`}</p></div>
        <span className="sum" style={{ paddingRight: 7 }}>{won(total(g))}</span>
      </header>
      <div className="in">
        <span className="faces">{g.members.map((m) => <Face key={m} color={colorIn(names, m)} size={24} />)}</span>
        {known && <span className="muted">{owe(mine(g) ?? 0)} <b className="num" style={{ color: "var(--ink)" }}>{money(mine(g))}</b></span>}
      </div>
    </Link>
  );
}
