// The station picked on Lines (WP31) in the address: `?stop=<system>:<id>` (WP25's grammar), so `caltrain:palo-alto`
// or `bart:901109`. It is the Lines mode's own, read, written and let go (a train picked, the view gone) in its lazy
// chunk (./lines.tsx), so the address's station costs no page's first script but the Lines page's.

/** A station's id in the network file: a Caltrain station's is its own ("palo-alto"), another system's "<system>:<id>". */
const STOP = /^[a-z]{3,8}:[\w.:\-]{1,80}$/;

/** The network file's id of the station in `?stop=` ("palo-alto", "bart:901109"); anything else is null. */
export function readStop(search: string): string | null {
  const v = new URLSearchParams(search).get("stop");
  if (!v || !STOP.test(v)) return null;
  return v.startsWith("caltrain:") ? v.slice(9) : v;
}

/** The same address with ?stop set (a Caltrain station's id prefixed "caltrain:"), or removed. A station picked lets a train go. */
export function withStop(url: URL, id: string | null): string {
  const u = new URL(url.href);
  if (id) {
    u.searchParams.set("stop", id.includes(":") ? id : `caltrain:${id}`);
    u.searchParams.delete("train");
  } else u.searchParams.delete("stop");
  return `${u.pathname}${u.search}${u.hash}`;
}
