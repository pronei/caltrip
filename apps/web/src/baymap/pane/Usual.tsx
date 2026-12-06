// "Show the usual systems": the one step back to Caltrain, BART, VTA and Muni on and the rest off. A plain button after
// the system switches, there (and in the tab order) only while the set isn't the usual one: under the Bay pane's cards
// (./OnTheMap.tsx) and after the Area pane's chips (the core builds those). One small part both panes share.
import p from "./pane.module.css";

export function ShowUsual({ onClick }: { onClick(): void }) {
  return <button type="button" className={p.usual} onClick={onClick}>Show the usual systems</button>;
}
