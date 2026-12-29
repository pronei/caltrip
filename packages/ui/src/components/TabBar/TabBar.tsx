import { Icon, type IconName } from "../Icon/Icon";
import { cx } from "../../lib/format";
import s from "./TabBar.module.css";

export type TabId = "now" | "plan" | "timetable" | "stations" | "map" | "alerts";
export type TabBarProps = {
  /** The current page's tab; gets aria-current="page". */
  active?: TabId;
  /** Override any of the default routes (/, /plan, /timetable, /stations, /map, /alerts). */
  hrefs?: Partial<Record<TabId, string>>;
  /** Count on the Alerts badge. 0 or absent hides it. */
  alertsCount?: number;
  /** How many of those touch the rider's trips, for the hidden text ", 1 affecting your trips". Defaults to alertsCount. */
  alertsAffectingYou?: number;
  /** `bottom` on phones (72px bar), `top` as the desktop nav, `responsive` = bottom below 960px and top from 960px, in CSS (no script). */
  orientation?: "bottom" | "top" | "responsive";
  /** Leave tabs out, e.g. `["map"]` where there is no live map. */
  hide?: TabId[];
  /** Pin a bottom bar to the viewport. Default true; turn off inside previews and frames. */
  fixed?: boolean;
  className?: string;
};

const TABS: { id: TabId; label: string; icon: IconName; href: string }[] = [
  { id: "now", label: "Now", icon: "clock", href: "/" },
  { id: "plan", label: "Plan", icon: "route", href: "/plan" },
  { id: "timetable", label: "Timetable", icon: "list", href: "/timetable" },
  { id: "stations", label: "Stations", icon: "pin", href: "/stations" },
  { id: "map", label: "Map", icon: "map", href: "/map" },
  { id: "alerts", label: "Alerts", icon: "alert", href: "/alerts" },
];

/** The main navigation: Now, Plan, Timetable, Stations, Map, Alerts. A bottom bar on phones, the top nav on desktop. */
export function TabBar({ active, hrefs = {}, alertsCount = 0, alertsAffectingYou, orientation = "bottom", hide = [], fixed = true, className }: TabBarProps) {
  const affecting = alertsAffectingYou ?? alertsCount;
  return (
    <nav className={cx(s.root, s[orientation], orientation !== "top" && fixed && s.fixed, className)} aria-label="Main">
      <ul className={s.list}>
        {TABS.filter((t) => !hide.includes(t.id)).map((t) => (
          <li key={t.id} className={s.item}>
            <a href={hrefs[t.id] ?? t.href} className={s.tab} aria-current={active === t.id ? "page" : undefined}>
              <span className={s.icon} data-tab-icon=""><Icon name={t.icon} size={24} /></span>
              <span className={s.label}>{t.label}</span>
              {/* The tab's own child, not the icon's: the top nav has no icons and keeps the count. */}
              {t.id === "alerts" && alertsCount > 0 ? <span className={s.badge} data-alerts-count="" aria-hidden="true">{alertsCount}</span> : null}
              {t.id === "alerts" && alertsCount > 0 ? (
                <span className="ct-sr">, {alertsCount} {alertsCount === 1 ? "alert" : "alerts"}{affecting > 0 ? `, ${affecting} affecting your trips` : ""}</span>
              ) : null}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
