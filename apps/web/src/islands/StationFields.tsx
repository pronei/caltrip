import { useState } from "react";
import { Icon, StationPicker } from "@caltrip/ui";
import type { BarStation } from "../components/StationBar";
import type { Pair } from "../lib/no-direct";
import s from "./StationFields.module.css";

const OFFLINE = "Finding stations near you needs a connection. Type a station instead.";
const placeHref = (q: string) => `/stations?q=${encodeURIComponent(q)}`;

type Props = {
  stations: BarStation[];
  pair: Pair;
  onChange: (pair: Pair) => void;
  /** After hydration the pickers are the kit's closed fields; before it (and without script) the native selects. */
  hydrated: boolean;
};

/**
 * From, a swap button and To, for the forms on Now (the saved-trip form and the Plan a trip card). The same pickers and
 * rule as Plan's station bar (`components/StationBar.tsx`: choosing the other end's station swaps the two), without its
 * card or its form, because these sit inside forms of their own. Once hydrated, hidden inputs carry the pair so a
 * GET form submits it as the native selects did.
 */
export function StationFields({ stations, pair, onChange: emit, hydrated }: Props) {
  const [said, setSaid] = useState("");
  const at = (id: string) => stations.findIndex((x) => x.id === id);
  const name = (id: string) => stations[at(id)]?.name ?? id;
  const change = (next: Pair) => {
    const p = next.from === next.to ? { from: pair.to, to: pair.from } : next;
    setSaid([p.from !== pair.from && `From is ${name(p.from)}.`, p.to !== pair.to && `To is ${name(p.to)}.`].filter(Boolean).join(" "));
    emit(p);
  };
  // Where a trip changes trains: a station both ends reach directly, an Express stop first (as in StationBar).
  const changeAt = (a: string, b: string): string | null => {
    const from = stations[at(a)], ib = at(b);
    if (!from || ib < 0 || from.reach & (1 << ib)) return null;
    let via: BarStation | undefined;
    stations.forEach((x, i) => { if (from.reach & (1 << i) && x.reach & (1 << ib) && (!via || (x.express && !via.express))) via = x; });
    return via?.name ?? null;
  };
  const findNear = () => import("../lib/near-you").then((m) => m.nearYou(stations), () => Promise.reject(OFFLINE));
  const common = { stations, native: !hydrated, findNear, changeAt, placeHref };
  return (
    <div className={s.od}>
      <StationPicker {...common} label="From" name="from" value={pair.from} other={{ id: pair.to, label: "To" }} onChange={(id) => change({ ...pair, from: id })} className={s.from} />
      <button type="button" className={`${s.swap} ct-js-only`} aria-label="Swap origin and destination" onClick={() => change({ from: pair.to, to: pair.from })}>
        <Icon name="arrow-swap" size={20} />
      </button>
      <StationPicker {...common} label="To" name="to" value={pair.to} other={{ id: pair.from, label: "From" }} onChange={(id) => change({ ...pair, to: id })} align="end" className={s.to} />
      {hydrated ? <><input type="hidden" name="from" value={pair.from} /><input type="hidden" name="to" value={pair.to} /></> : null}
      <p className="ct-sr" role="status">{said}</p>
    </div>
  );
}
