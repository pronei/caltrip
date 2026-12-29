import { useState } from "react";
import { Icon, Sheet, SystemPicker, SystemTile, type SystemKey, type SystemPickerItem } from "@caltrip/ui";
import s from "./SystemSheetIsland.module.css";

/** The phone's system choice: one button saying whose page this is, and the six systems in the kit's Sheet. */
export default function SystemSheetIsland({ items, current, region }: { items: SystemPickerItem[]; current: SystemKey; region: string }) {
  const [open, setOpen] = useState(false);
  const name = items.find((x) => x.system === current)?.name ?? "";
  const note = `${region} · 1 of ${items.length} systems`;
  return (
    <>
      <button type="button" className={s.button} aria-haspopup="dialog" aria-expanded={open} aria-label={`${name}, ${note}, choose a transit system`} onClick={() => setOpen(true)}>
        <SystemTile system={current} />
        <span className={s.words}>
          <span className="ct-text-body-strong">{name}</span>
          <span className={`ct-text-small ${s.note}`}>{note}</span>
        </span>
        <span className={s.chevron}><Icon name="chevron-down" size={20} /></span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} height="full" title="Transit system" subtitle={region}>
        <SystemPicker items={items} current={current} variant="rows" className={s.rows} />
        <div className={s.next}>
          <p className={`ct-text-label ${s.label}`}>Coming next</p>
          <p className="ct-text-body">Los Angeles and San Diego. Caltrip covers the Bay Area for now.</p>
        </div>
      </Sheet>
    </>
  );
}
