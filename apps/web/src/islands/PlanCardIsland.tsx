import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@caltrip/ui";
import type { BarStation } from "../components/StationBar";
import type { Pair } from "../lib/no-direct";
import s from "./PlanCardIsland.module.css";

type Fields = typeof import("./StationFields").StationFields;
type Props = {
  stations: BarStation[];
  pair: Pair;
  /** The page's own drawing of the fields (`StationFields`, not hydrated): the kit's closed fields, and native selects for readers without script. */
  children?: ReactNode;
};

/**
 * The Plan a trip card on Now's desktop layout: From, swap, To and Show trains, a GET form to /plan?from=…&to=… (a
 * launcher, not a live bar). The page draws the fields; the live ones are a chunk of their own, fetched as the card
 * hydrates, so Now's first script doesn't carry the pickers (#250). They take the drawn fields' place box for box, and
 * the focus with them. If the chunk can't load, the native selects come back so the card still works.
 */
export default function PlanCardIsland({ stations, pair: start, children }: Props) {
  const [pair, setPair] = useState<Pair>(start);
  const [Fields, setFields] = useState<Fields | "failed" | null>(null);
  const form = useRef<HTMLFormElement>(null);
  // Until the live fields arrive the drawn ones are buttons that do nothing: the one with focus, and the one pressed
  // (From, swap or To), are handed to their live twins, so an early press isn't lost.
  const focused = useRef(-1), pressed = useRef(-1);
  const index = (b: Element | null) => [...(form.current?.querySelectorAll("button") ?? [])].indexOf(b as HTMLButtonElement);
  useEffect(() => {
    import("./StationFields").then(
      (m) => {
        focused.current = index(document.activeElement);
        setFields(() => m.StationFields);
      },
      () => setFields("failed"),
    );
  }, []);
  useEffect(() => {
    if (typeof Fields !== "function") return;
    const live = form.current?.querySelectorAll("button");
    const i = pressed.current >= 0 ? pressed.current : focused.current;
    if (i >= 0) live?.[i]?.focus();
    if (pressed.current >= 0) live?.[pressed.current]?.click();
  }, [Fields]);
  const early = (e: React.MouseEvent<HTMLFormElement>) => {
    const b = (e.target as Element).closest("button");
    if (b?.type !== "button") return; // Show trains submits the drawn fields' pair as it is
    e.preventDefault();
    pressed.current = index(b);
  };
  return (
    <form ref={form} className={Fields === "failed" ? `${s.form} ${s.native}` : s.form} action="/plan" method="get" onClickCapture={Fields === null ? early : undefined}>
      {typeof Fields === "function" ? <Fields stations={stations} pair={pair} onChange={setPair} hydrated /> : children}
      <Button type="submit" variant="secondary">Show trains</Button>
    </form>
  );
}
