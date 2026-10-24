import { useState } from "react";
import { DepartureRowStub, type DepartureRowStubProps } from "../stubs/DepartureRowStub";
import { EmptyStateStub } from "../stubs/EmptyStateStub";
import { SegmentedControlStub } from "../stubs/SegmentedControlStub";
import s from "./StationBoardIsland.module.css";

type Panel = { id: "nb" | "sb"; label: string; rows: DepartureRowStubProps[]; empty: { title: string; body: string } };
type Props = { panels: Panel[]; initial: "nb" | "sb" };

/** Departures for one station, one direction at a time. Without script both directions render, each under its heading. */
export default function StationBoardIsland({ panels, initial }: Props) {
  const [dir, setDir] = useState(initial);
  return (
    <div className={s.root}>
      <SegmentedControlStub
        className={`${s.control} ct-js-only`}
        label="Direction"
        items={panels.map((p) => ({ id: p.id, label: p.label, controls: `board-${p.id}` }))}
        value={dir}
        onChange={(id) => setDir(id as "nb" | "sb")}
      />
      {panels.map((p) => (
        <div key={p.id} id={`board-${p.id}`} role="tabpanel" aria-label={p.label} className={`${s.panel} ct-nojs-show`} hidden={p.id !== dir} tabIndex={0}>
          <h3 className={`ct-text-label ${s.nojsHeading}`}>{p.label}</h3>
          {p.rows.length ? (
            <ul className={s.rows}>{p.rows.map((r) => <li key={r.train}><DepartureRowStub {...r} /></li>)}</ul>
          ) : (
            <EmptyStateStub title={p.empty.title} body={p.empty.body} headingLevel={3} />
          )}
        </div>
      ))}
    </div>
  );
}
