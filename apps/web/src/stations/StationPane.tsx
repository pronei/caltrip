import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { SYSTEM_NAME } from "@caltrip/data/network";
import { Sheet, Skeleton, SystemTile } from "@caltrip/ui";
import type { PaneFile } from "../lib/stationPane";
import type { StationsList } from "../lib/stationsList";
import { carryName, rowName } from "./carryName";
import { FindIt } from "./FindIt";
import { PaneConnections } from "./PaneConnections";
import { PaneDepartures } from "./PaneDepartures";
import { PaneLines } from "./PaneLines";
import { PaneSchedule } from "./PaneSchedule";
import { PanePhoto } from "./PanePhoto";
import { paneUrl } from "./paneUrl";
import s from "./StationPane.module.css";

/** How long the pane waits for its station's file before it shows the name alone, over a skeleton. */
const PATIENCE_MS = 300;
/** How long before a file that hasn't come is taken for one that can't; it still shows if it comes after all. */
const GIVE_UP_MS = 6000;

const files = new Map<string, PaneFile>();
/** A station's file, kept for the visit; one that can't be had is asked for again the next time. */
async function loadFile(url: string): Promise<PaneFile> {
  const kept = files.get(url);
  if (kept) return kept;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const file = (await r.json()) as PaneFile;
  files.set(url, file);
  return file;
}

type Loaded = { id: string; file: PaneFile | "waiting" | "failed" };
type Props = {
  list: StationsList;
  /** An index into the list's stations; null closes the pane, which Departs with what it was showing. */
  station: number | null;
  onClose(): void;
  onStation(index: number): void;
};

/**
 * One station beside the list, over a scrim: a panel on the right from 900px, a full-height sheet below. It says what the
 * list knows at once (the name and the system) and the rest from the station's own file. Its own chunk, with everything
 * it shows, fetched the first time a row is about to be pressed.
 */
export default function StationPane({ list, station, onClose, onStation }: Props) {
  const held = useRef(station);
  if (station !== null) held.current = station;
  const open = station !== null, at = held.current === null ? null : list.stations[held.current]!;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const id = open ? at!.id : null;

  useEffect(() => {
    if (!id || !at) return;
    let gone = false;
    const put = (file: Loaded["file"]) => { if (!gone) setLoaded({ id, file }); };
    const slow = setTimeout(put, PATIENCE_MS, "waiting");
    const never = setTimeout(put, GIVE_UP_MS, "failed");
    const settle = () => { clearTimeout(slow); clearTimeout(never); };
    loadFile(list.prefix + paneUrl(at)).then(put, () => put("failed")).then(settle);
    return () => { gone = true; settle(); };
  }, [id]);

  // Opened by a row: its name Carries to the title, once there is one. Read before the Sheet takes the focus.
  const row = useRef<ReturnType<typeof rowName>>(null), title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { row.current = open ? rowName() : null; }, [open]);
  const named = open && loaded?.id === id;
  useLayoutEffect(() => {
    const from = row.current;
    if (!named || !from || !title.current) return;
    row.current = null;
    return carryName(from, title.current);
  }, [named, id]);

  // Another station from inside the pane: what was pressed has gone, so focus goes to the dialog, which has the new name.
  const before = useRef<string | null>(null);
  useEffect(() => {
    if (id && before.current) {
      const dialog = body.current?.closest<HTMLElement>("[role=dialog]");
      dialog?.focus({ preventScroll: true });
      body.current?.parentElement?.scrollTo(0, 0);
    }
    before.current = id;
  }, [id]);

  if (!at) return null;
  /** It has a page of its own, which its link opens: not a stop on the Lines view. */
  const page = !at.href.includes("?");
  const now = loaded?.id === at.id ? loaded.file : null;
  const file = typeof now === "object" ? now : null;
  return (
    <Sheet
      open={open} onClose={onClose} scrim side="auto" size="wide" height="full" label={at.name} className={s.pane}
      subtitle={<span className={s.system}><SystemTile system={at.system} size={24} />{SYSTEM_NAME[at.system]}</span>}
    >
      {/* The name of a station with a page glides into that page's heading when a link here is followed (Base.astro › vt). */}
      <div ref={body} className={s.body} data-vt-scope={page ? "" : undefined}>
        {file?.photo ? <PanePhoto key={file.id} photo={file.photo} /> : null}
        {now ? (
          <header className={s.head}>
            <h2 ref={title} className={`ct-text-display ${s.name}`} data-vt={page ? "station" : undefined}>{at.name}</h2>
            {file?.tags.length ? <ul className={s.tags} aria-label="About this station">{file.tags.map((t) => <li key={t}>{t}</li>)}</ul> : null}
          </header>
        ) : null}
        {now === "waiting" ? <Skeleton variant="text" lines={2} /> : null}
        {now === "failed" ? (
          <div className={s.section} role="status">
            <p>Station details need a connection the first time.</p>
            <p><a className="ct-more" href={at.href}>{page ? `${at.name}’s own page` : "On the Lines map"}</a></p>
          </div>
        ) : null}
        {file ? (
          <>
            {file.empty ? <PaneDepartures key={file.id} file={file} name={(x) => list.stations.find((y) => y.id === x)?.name ?? x} /> : file.schedule ? <PaneSchedule key={file.id} file={file} /> : <PaneLines file={file} />}
            <PaneConnections file={file} onStation={(x) => { const i = list.stations.findIndex((y) => y.id === x); if (i >= 0) onStation(i); }} />
            <FindIt file={file} />
          </>
        ) : null}
      </div>
    </Sheet>
  );
}
