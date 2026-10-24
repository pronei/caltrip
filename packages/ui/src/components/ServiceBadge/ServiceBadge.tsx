import s from "./ServiceBadge.module.css";

export type Service = "express" | "limited" | "local";
export type ServiceBadgeProps = {
  service: Service;
  /** Greys the badge for a train that has already left. */
  departed?: boolean;
  className?: string;
};
const LABEL: Record<Service, string> = { express: "EXPRESS", limited: "LIMITED", local: "LOCAL" };

/** The service type as a small uppercase word: red Express, teal Limited, outlined Local. */
export function ServiceBadge({ service, departed = false, className }: ServiceBadgeProps) {
  const cls = [s.root, departed ? s.departed : s[service], className].filter(Boolean).join(" ");
  return <span className={cls}>{LABEL[service]}{departed ? <span className="ct-sr">, departed</span> : null}</span>;
}
