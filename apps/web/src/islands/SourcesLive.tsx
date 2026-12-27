import { useEffect, useReducer, useState } from "react";
import { Sources, SourcesCard, type SourcesProps } from "@caltrip/ui";
import { nowOffsetMs } from "../lib/live";
import { LIVE_URL, SCENARIO } from "../lib/mode";
import { sourcesFor, type SourcesOf } from "../lib/sources";

export type SourcesLiveProps = SourcesOf & Pick<SourcesProps, "align" | "bare" | "shield" | "className"> & {
  /** Short words below 600px, on a row with no room for the whole of them. */
  tight?: boolean;
};

const NARROW = "(max-width: 599.98px)";

/** The label and its card, on the service's clock, a second at a time. */
export default function SourcesLive({ align, bare, shield, className, tight, ...s }: SourcesLiveProps) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW).matches);
  useEffect(() => {
    const id = SCENARIO || !LIVE_URL ? undefined : setInterval(tick, 1000);
    const m = matchMedia(NARROW), on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => { clearInterval(id); m.removeEventListener("change", on); };
  }, []);
  const said = sourcesFor(s as SourcesOf, Date.now() + nowOffsetMs(s.live), { service: Boolean(LIVE_URL), scenario: SCENARIO, online: navigator.onLine });
  return (
    <Sources state={said.state} ageSeconds={said.ageSeconds} late={said.late} word={said.word} compact={tight && narrow} align={align} bare={bare} shield={shield} className={className}>
      <SourcesCard rows={said.rows} illustrative={said.state === "illustrative"}>{said.top}</SourcesCard>
    </Sources>
  );
}
