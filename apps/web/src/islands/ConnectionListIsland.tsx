import { useState } from "react";
import { ConnectionCardStub, type ConnectionCardStubProps } from "../stubs/ConnectionCardStub";

type Props = { cards: Omit<ConnectionCardStubProps, "open" | "onToggle">[] };

/** Connections at a station: one card open at a time. */
export default function ConnectionListIsland({ cards }: Props) {
  const [open, setOpen] = useState(0);
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      {cards.map((c, i) => (
        <li key={c.name}><ConnectionCardStub {...c} open={open === i} onToggle={() => setOpen(open === i ? -1 : i)} /></li>
      ))}
    </ul>
  );
}
