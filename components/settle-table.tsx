import { colorIn, cssVars, Face } from "@/components/ui";
import { short, signed, type Gathering, type Item } from "@/lib/gathering";
import { split, type Person } from "@/lib/settle";

type Props = {
  g: Gathering; names: string[]; people?: Person[];
  /** 방금 누른 칸. 이 칸의 도장만 움직인다. */
  fresh: string;
  onFlip: (e: Item, member: string) => void; onEdit: (e: Item) => void;
};

export function SettleTable({ g, names, people, fresh, onFlip, onEdit }: Props) {
  const foot = (label: string, value: (p: Person) => string) => (
    <tr><th className="k" scope="row">{label}</th>{g.members.map((m, i) => <td key={m}>{people ? value(people[i]) : "?"}</td>)}</tr>
  );
  return (
    <>
      <div className="sheet" tabIndex={0} role="region" aria-label="정산표">
        <table style={cssVars({ "--n": g.members.length })}>
          <thead>
            <tr><th className="k" scope="col">쓴 돈</th>{g.members.map((m) => <th key={m} scope="col"><Face color={colorIn(names, m)} size={26} /><span className="nm">{m}</span></th>)}</tr>
          </thead>
          <tbody>
            {g.expenses.map((e) => {
              const s = split(e, g.members);
              return (
                <tr key={e.id} style={cssVars({ "--c": colorIn(names, e.payer) })}>
                  <th className="k" scope="row">
                    <button aria-label={`${e.name} 고치기, ${e.payer} 님이 결제`} onClick={() => onEdit(e)}>
                      <b>{e.name}</b><span className={s ? "muted" : "muted bad"}>{s ? short(e.amount) : "먹은 사람 없음"}</span>
                    </button>
                  </th>
                  {g.members.map((m) => {
                    const out = !e.eaters.includes(m);
                    return (
                      <td key={m}>
                        <button className={`cell${m === e.payer ? " paid" : ""}${fresh === `${e.id}:${m}` ? " fresh" : ""}`}
                          aria-pressed={out} aria-label={`${e.name}, ${m} 안 먹음`} onClick={() => onFlip(e, m)}>
                          {m === e.payer && <span className="pay">결제</span>}
                          {out ? <span className="stamp">안 먹음</span> : short(s!.shares[m])}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
          <tfoot>{foot("먹은 돈", (p) => short(p.ate))}{foot("낸 돈", (p) => short(p.paid))}{foot("정산", (p) => signed(p.diff))}</tfoot>
        </table>
      </div>
      <p className="muted" style={{ marginTop: 8 }}>‘결제’가 적힌 칸이 돈을 낸 사람이에요. 지출 이름을 누르면 고칠 수 있어요.</p>
    </>
  );
}
