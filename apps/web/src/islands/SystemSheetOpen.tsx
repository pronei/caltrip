import type { ReactNode } from "react";
import { Sheet } from "@caltrip/ui";

/** The kit's Sheet for SystemSheetIsland, a chunk of its own: a page's first script needs only the button. */
export function SystemSheetOpen({ open, onClose, region, children }: { open: boolean; onClose: () => void; region: string; children: ReactNode }) {
  return <Sheet open={open} onClose={onClose} height="full" title="Transit system" subtitle={region}>{children}</Sheet>;
}
