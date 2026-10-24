import { Icon, type IconName } from "../Icon/Icon";
import { cx } from "../../lib/format";
import s from "./TabBar.module.css";

export type TabId = "now" | "plan" | "timetable" | "stations" | "alerts";
export type TabBarProps = {
  /** The current page's tab; gets aria-current="page". */
  active?: TabId;
  /** Override any of the default routes (/, /plan, /timetable, /stations, /alerts). */
  hrefs?: Partial<Record<TabId, string>>;
  /** Count on the Alerts badge. 0 or absent hides it. */
  alertsCount?: number;
  /** How many of those touch the rider's trips, for the hidden text ", 1 affecting your trips". Defaults to alertsCount. */
  alertsAffectingYou?: number;
  /** `bottom` on phones (72px bar), `top` as the desktop nav. */
  orientation?: "bottom" | "top";
  /** Pin a bottom bar to the viewport. Default true; turn off inside previews and frames. */
  fixed?: boolean;
  className?: string;
};

const TABS: { id: TabId; label: string; icon: IconName; href: string }[] = [
  { id: "now", label: "Now", icon: "clock", href: "/" },
  { id: "plan", label: "Plan", icon: "route", href: "/plan" },
  { id: "timetable", label: "Timetable", icon: "list", href: "/timetable" },
  { id: "stations", label: "Stations", icon: "pin", href: "/stations" },
  { id: "alerts", label: "Alerts", icon: "alert", href: "/alerts" },
];

/** The five-tab navigation: Now, Plan, Timetable, Stations, Alerts. A bottom bar on phones, the top nav on desktop. */
export function TabBar({ active, hrefs = {}, alertsCount = 0, alertsAffectingYou, orientation = "bottom", fixed = true, className }: TabBarProps) {
  const affecting = alertsAffectingYou ?? alertsCount;
  return (
    <nav className={cx(s.root, s[orientation], orientation === "bottom" && fixed && s.fixed, className)} aria-label="Main">
      <ul className={s.list}>
        {TABS.map((t) => (
          <li key={t.id} className={s.item}>
            <a href={hrefs[t.id] ?? t.href} className={s.tab} aria-current={active === t.id ? "page" : undefined}>
              <span className={s.icon}>
                <Icon name={t.icon} size={24} />
                {t.id === "alerts" && alertsCount > 0 ? <span className={s.badge} aria-hidden="true">{alertsCount}</span> : null}
              </span>
              <span className={s.label}>{t.label}</span>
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
