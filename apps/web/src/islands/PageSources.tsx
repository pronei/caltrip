import { useEffect, useState } from "react";
import { SourcesLabel } from "@caltrip/ui";
import type SourcesLive from "./SourcesLive";
import type { SourcesLiveProps } from "./SourcesLive";

/**
 * Where a screen's data comes from: the live label and, on a press or a hover, its card. The page's HTML has the label as
 * plain text ("Timetable", with the empty track); after hydration the button, its words and the card's rows replace it in
 * the same box, from a chunk of their own, so no page's first script carries them. If that chunk can't load, the label
 * stays only while it is still true.
 */
export function PageSources(p: SourcesLiveProps) {
  const [Live, setLive] = useState<typeof SourcesLive | null>(null);
  useEffect(() => { import("./SourcesLive").then((m) => setLive(() => m.default), () => {}); }, []);
  if (Live) return <Live {...p} />;
  return p.live?.view ? null : <SourcesLabel />;
}
