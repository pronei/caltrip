import { StatusStrip, type StatusStripProps } from "@caltrip/ui";
/** Route status on Now. An island so the live service can push alert changes into it later. */
export default function StatusStripIsland(props: StatusStripProps) {
  return <StatusStrip {...props} />;
}
