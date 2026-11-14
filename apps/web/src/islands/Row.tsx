import type { ReactNode } from "react";
import { useCarry } from "@caltrip/ui";

/** A list row that glides to its new place when the list around it changes. `carryKey` is unique on the page. */
export function Row({ carryKey, children }: { carryKey: string; children: ReactNode }) {
  return <li ref={useCarry<HTMLLIElement>(carryKey)} data-carry={carryKey}>{children}</li>;
}
