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
  // Until the live fields arrive the drawn ones are buttons that do nothing. What the rider did meanwhile is handed to
  // the live ones: the focus, swaps (applied to the drawn selects at once, since they are what Show trains sends until
  // then), and a press on From or To, unless focus has since moved on (Tab to Show trains, say).
  const focused = useRef(-1), pressed = useRef(-1), swaps = useRef(0);
  const index = (b: Element | null) => [...(form.current?.querySelectorAll("button") ?? [])].indexOf(b as HTMLButtonElement);
  useEffect(() => {
    // Presses made before this island hydrated: the page's inline script kept them on the form (index.astro).
    const kept = form.current?.dataset;
    if (kept) {
      if (kept.pressed) pressed.current = Number(kept.pressed);
      swaps.current += Number(kept.swaps ?? 0);
      kept.live = "1"; // from here on the island's own handler takes the presses
    }
    import("./StationFields").then(
      (m) => {
        const active = document.activeElement;
        focused.current = index(active);
        if (active && active !== document.body && focused.current !== pressed.current) pressed.current = -1;
        setFields(() => m.StationFields);
      },
      () => setFields("failed"),
    );
  }, []);
  useEffect(() => {
    if (typeof Fields !== "function") return;
    const f = form.current;
    if (swaps.current % 2) f?.querySelector<HTMLButtonElement>("[data-swap]")?.click();
    if (pressed.current >= 0) f?.querySelectorAll("button")[pressed.current]?.click();
    if (focused.current >= 0) f?.querySelectorAll("button")[focused.current]?.focus();
  }, [Fields]);
  const early = (e: React.MouseEvent<HTMLFormElement>) => {
    const b = (e.target as Element).closest("button");
    if (b?.type !== "button") return; // Show trains submits the drawn selects as they are
    e.preventDefault();
    if (!b.hasAttribute("data-swap")) return void (pressed.current = index(b));
    swaps.current++;
    const [from, to] = (["from", "to"] as const).map((n) => form.current?.querySelector<HTMLSelectElement>(`select[name="${n}"]`));
    if (from && to) [from.value, to.value] = [to.value, from.value];
  };
  return (
    <form ref={form} data-plan-card className={Fields === "failed" ? `${s.form} ${s.native}` : s.form} action="/plan" method="get" onClickCapture={Fields === null ? early : undefined}>
      {typeof Fields === "function" ? <Fields stations={stations} pair={pair} onChange={setPair} hydrated /> : children}
      <Button type="submit" variant="secondary">Show trains</Button>
    </form>
  );
}
