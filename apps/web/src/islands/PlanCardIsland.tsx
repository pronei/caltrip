import { useEffect, useState } from "react";
import { Button } from "@caltrip/ui";
import type { BarStation } from "../components/StationBar";
import type { Pair } from "../lib/no-direct";
import { StationFields } from "./StationFields";
import s from "./PlanCardIsland.module.css";

/**
 * The Plan a trip card on Now's desktop layout: From, swap, To and Show trains. The server renders the native selects
 * (a GET form that works without script); after hydration they become the kit's StationPickers. The form still GETs
 * /plan?from=…&to=…: a launcher, not a live bar.
 */
export default function PlanCardIsland({ stations, pair: start }: { stations: BarStation[]; pair: Pair }) {
  const [pair, setPair] = useState<Pair>(start);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return (
    <form className={s.form} action="/plan" method="get">
      <StationFields stations={stations} pair={pair} onChange={setPair} hydrated={hydrated} />
      <Button type="submit" variant="secondary">Show trains</Button>
    </form>
  );
}
