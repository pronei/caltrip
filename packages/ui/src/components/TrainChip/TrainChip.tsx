import { cx } from "../../lib/format";
import type { Service } from "../ServiceBadge/ServiceBadge";
import s from "./TrainChip.module.css";

export type TrainChipProps = {
  /** Train number as printed in the timetable: 526, 153. */
  number: string | number;
  service: Service;
  /** Greys the chip for a train that has already left. */
  departed?: boolean;
  /** 24px (default) for tables and sheets, 20px on the live map. */
  size?: "md" | "sm";
  /** A Signal ring round the chip in the last two minutes and while boarding; always beside the row's words (the countdown, "Now" or "Boarding"), never on its own. */
  signal?: boolean;
  className?: string;
};
const NAME: Record<Service, string> = { express: "Express", limited: "Limited", local: "Local" };

/** A train number in a colour-coded box: red Express, teal Limited, outlined Local, grey once departed. */
export function TrainChip({ number, service, departed = false, size = "md", signal = false, className }: TrainChipProps) {
  const cls = [s.root, s[size], departed ? s.departed : s[service], className].filter(Boolean).join(" ");
  return (
    <span className={cls}>
      {signal && !departed ? <span className={cx(s.ring, "ct-signal")} aria-hidden="true" /> : null}
      <span className="ct-sr">{NAME[service]}{departed ? ", departed," : ""} train </span>
      {number}
    </span>
  );
}
