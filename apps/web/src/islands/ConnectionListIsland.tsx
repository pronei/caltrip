import { useState } from "react";
import { ConnectionCard, type ConnectionCardProps } from "@caltrip/ui";

type Props = { cards: Omit<ConnectionCardProps, "open" | "onToggle">[] };

/** Connections at a station: one card open at a time. Without script every panel shows (`ct-nojs-open` in Base). */
export default function ConnectionListIsland({ cards }: Props) {
  const [open, setOpen] = useState(0);
  return (
    <ul className="ct-nojs-open" style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      {cards.map((c, i) => (
        <li key={c.name}><ConnectionCard {...c} open={open === i} onToggle={() => setOpen(open === i ? -1 : i)} /></li>
      ))}
    </ul>
  );
}
