import { useState, type ReactNode } from "react";
import { Icon, SystemPicker, SystemTile, type SystemKey, type SystemPickerItem } from "@caltrip/ui";
import s from "./SystemSheetIsland.module.css";

type OpenSheet = typeof import("./SystemSheetOpen").SystemSheetOpen;
let chunk: Promise<OpenSheet> | null = null;
/** The sheet's code, asked for as soon as a finger or the focus is on the button. A failed load is tried again. */
const load = () => (chunk ??= import("./SystemSheetOpen").then((m) => m.SystemSheetOpen, (e) => { chunk = null; throw e; }));
const warm = () => void load().catch(() => {});

/**
 * The phone's choice: one button saying whose page this is, and the region's systems in the kit's Sheet. With `switches`
 * the sheet also holds the regions, as `children` (components/RegionLinks.astro: the page's HTML, in no script), and a
 * region of one system shows those alone.
 */
export default function SystemSheetIsland({ items, current, region, switches, children }: { items: SystemPickerItem[]; current: SystemKey; region: string; switches?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  // The sheet, once it is here; "none" when its code can't be had (offline, a deploy): the links open in the page.
  const [sheet, setSheet] = useState<{ Open: OpenSheet } | "none" | null>(null);
  const name = items.find((x) => x.system === current)?.name ?? "";
  const several = items.length > 1;
  const note = several ? `${region} · 1 of ${items.length} systems` : region;
  const press = () => {
    if (open) return setOpen(false);
    load().then((Open) => setSheet({ Open }), () => setSheet("none")).then(() => setOpen(true));
  };
  const list = (
    <>
      {several ? <SystemPicker items={items} current={current} variant="rows" className={s.rows} /> : null}
      <div className={several ? s.next : undefined}>
        <p className={`ct-text-label ${s.label}`}>{switches ? "Region" : "Coming next"}</p>
        {switches ? <div className={s.rows}>{children}</div> : <p className="ct-text-body">Los Angeles and San Diego. Caltrip covers the Bay Area for now.</p>}
      </div>
    </>
  );
  return (
    <>
      <button
        type="button" className={s.button} aria-haspopup={sheet === "none" ? undefined : "dialog"} aria-expanded={open}
        aria-label={`${name} ${note}, choose a ${switches ? "region or a " : ""}transit system`} onPointerDown={warm} onFocus={warm} onClick={press}
      >
        <SystemTile system={current} />
        <span className={s.words}>
          <span className="ct-text-body-strong">{name}</span>{" "}
          <span className={`ct-text-small ${s.note}`}>{note}</span>
        </span>
        <span className={s.chevron}><Icon name="chevron-down" size={20} /></span>
      </button>
      {sheet === "none" ? (open ? <div className={s.inline}>{list}</div> : null)
        : sheet ? <sheet.Open open={open} onClose={() => setOpen(false)} region={region} title={switches ? "Region and transit system" : undefined}>{list}</sheet.Open> : null}
    </>
  );
}
