import type { NearStop, Place, PlaceGroup, Reach, Stop } from "@caltrip/data";
import { KIND, miles, milesRange, type PlaceSearch } from "../lib/places";
import s from "./Places.module.css";

export type Where = Reach<Stop>;
/** What the cards take from their page: what a far place is far from, whether Plan starts here, and each station's address. */
export type PlacePage = Pick<PlaceSearch, "far" | "planner"> & { hrefs: ReadonlyMap<string, string> };

/**
 * What is near, as the card shows it: the three nearest stations of the region's own as links ("Palo Alto · 0.9 mi", "also BART"
 * where a BART or VTA station shares the site; a range when the places in a group differ), with Plan links from and to
 * the nearest where there is a planner; in the Bay, where its own are Caltrain's, then BART and VTA light rail where they are closer or Caltrain is far, as plain text: Caltrip has no pages for them.
 * `label` is given once for a whole result list, not for each card.
 */
function Nearby({ reach, page, metres, label }: { reach: Where; page: PlacePage; metres?: Record<string, [number, number]>; label?: string }) {
  const first = reach.near[0]?.stop;
  const away = (n: NearStop<Stop>) => (metres?.[n.stop.id] ? milesRange(metres[n.stop.id]!) : miles(n.metres));
  const several = reach.others.length > 0;
  return (
    <>
      {several ? <p className={s.nearLabel}>Caltrain, straight-line</p> : label ? <p className={s.nearLabel}>{label}</p> : null}
      <ul className={s.near}>
        {reach.near.map((n) => (
          <li key={n.stop.id}>
            <a href={page.hrefs.get(n.stop.id)}>
              <span>{n.stop.name}</span>
              {n.also ? <><span aria-hidden="true">·</span> <span className={s.also}>also {n.also.map((a) => a.label).join(" and ")}</span></> : null}
              <span aria-hidden="true">·</span> <span className={s.mi}>{away(n)}</span>
            </a>
          </li>
        ))}
      </ul>
      {first && page.planner ? (
        <p className={s.plan}>
          <a href={`/plan?from=${first.id}`}>Plan from here<span className="ct-sr"> (from {first.name})</span></a>
          <a href={`/plan?to=${first.id}`}>Plan to here<span className="ct-sr"> (to {first.name})</span></a>
        </p>
      ) : null}
      {reach.others.map((line) => (
        <div key={line.agency}>
          <p className={s.nearLabel}>{line.label}, straight-line</p>
          <ul className={s.near}>
            {line.near.map((n) => (
              <li key={n.stop.id}>
                <span className={s.stop}>
                  <span>{n.stop.name}</span> <span aria-hidden="true">·</span> <span className={s.mi}>{away(n)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

/** What the status line says once the position is known: the nearest station, then the other agencies' where they are listed. */
export function foundStatus(reach: Where): string {
  const c = reach.near[0];
  if (!c) return "No station found.";
  if (!reach.others.length) return `Nearest station to you: ${c.stop.name}, ${miles(c.metres)}.`;
  return [`Nearest Caltrain station to you: ${c.stop.name}, ${miles(c.metres)}.`, ...reach.others.map((l) => `Nearest ${l.label} station: ${l.near[0]!.stop.name}, ${miles(l.near[0]!.metres)}.`)].join(" ");
}

/** "Near you", once "Near me" has found where that is. The position itself never gets here. */
export function NearYou({ reach, page }: { reach: Where; page: PlacePage }) {
  return (
    <section aria-labelledby="near-you" className={s.card}>
      <h2 id="near-you" className={s.placeName}>Near you</h2>
      {reach.far ? <p className={s.meta}>You’re a long way from {page.far}.</p> : null}
      <Nearby reach={reach} page={page} label="Nearest stations, straight-line" />
      <p className={s.fine}>Your location stays on this device and isn’t saved.</p>
      {reach.others.length ? <p className={s.fine}>Stations from BART’s and VTA’s published schedules via 511.</p> : null}
    </section>
  );
}

/** The places that match what was typed, those with the same nearest stations sharing a card. `others`: BART's and VTA's stations loaded too. */
export function PlacesFound({ groups, others, page }: { groups: PlaceGroup<Place>[]; others: boolean; page: PlacePage }) {
  return (
    <section aria-labelledby="places" className={s.zone}>
      <h2 id="places" className="ct-text-label">Places</h2>
      <p className={s.nearLabel}>Nearest stations, straight-line</p>
      <ul className={s.places}>
        {groups.map((g) => (
          <li key={g.places.map((p) => `${p.kind}:${p.name}:${p.lat}:${p.lon}`).join("|")} className={s.card}>
            <ul className={s.names}>
              {g.places.map((p) => (
                <li key={`${p.kind}:${p.name}:${p.lat}:${p.lon}`}>
                  <h3 className={s.placeName}>{p.name}</h3>
                  <p className={s.meta}>{KIND[p.kind]}{p.city ? ` · near ${p.city}` : ""}</p>
                </li>
              ))}
            </ul>
            {g.reach.far ? <p className={s.meta}>A long way from {page.far}.</p> : null}
            <Nearby reach={g.reach} page={page} metres={g.metres} />
          </li>
        ))}
      </ul>
      <p className={s.fine}>
        Places from OpenStreetMap and US Census ZIP areas. Distances are straight-line.
        {others ? " Stations from BART’s and VTA’s published schedules via 511." : ""}
      </p>
    </section>
  );
}
