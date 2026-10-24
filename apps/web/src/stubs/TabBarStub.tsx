import { IconStub, type IconName } from "./IconStub";
import s from "./TabBarStub.module.css";

// Stub for @caltrip/ui TabBar (docs/kit.md › Navigation and controls).
export type TabId = "now" | "plan" | "timetable" | "stations" | "alerts";
export type TabBarStubProps = {
  active?: TabId;
  alertsCount?: number;
  /** "responsive" is not in the kit spec: bottom bar on phones, top nav from 960px, decided in CSS so static pages need no script. */
  orientation?: "bottom" | "top" | "responsive";
};
const TABS: { id: TabId; label: string; href: string; icon: IconName }[] = [
  { id: "now", label: "Now", href: "/", icon: "clock" },
  { id: "plan", label: "Plan", href: "/plan", icon: "route" },
  { id: "timetable", label: "Timetable", href: "/timetable", icon: "list" },
  { id: "stations", label: "Stations", href: "/stations", icon: "pin" },
  { id: "alerts", label: "Alerts", href: "/alerts", icon: "alert" },
];

export function TabBarStub({ active, alertsCount = 0, orientation = "responsive" }: TabBarStubProps) {
  return (
    <nav className={`${s.root} ${s[orientation]}`} aria-label="Main">
      <ul className={s.list}>
        {TABS.map((t) => (
          <li key={t.id}>
            <a href={t.href} className={s.tab} aria-current={t.id === active ? "page" : undefined}>
              <span className={s.icon}>
                <IconStub name={t.icon} size={24} />
                {t.id === "alerts" && alertsCount > 0 ? <span className={s.badge} aria-hidden="true">{alertsCount}</span> : null}
              </span>
              <span className={s.label}>{t.label}</span>
              {t.id === "alerts" && alertsCount > 0 ? <span className="ct-sr">, {alertsCount} affecting your trips</span> : null}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
