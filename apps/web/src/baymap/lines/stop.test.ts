// The station picked on Lines in the address (WP31): `?stop=<system>:<id>`, one pick at a time with `?train=`.
import { describe, expect, it } from "vitest";
import { withPick } from "../selection";
import { readStop, withStop } from "./stop";

describe("a station picked on Lines (?stop=)", () => {
  it("reads <system>:<id>, giving the network file's id: a Caltrain station's without its prefix", () => {
    expect(readStop("?stop=caltrain:millbrae")).toBe("millbrae");
    expect(readStop("?stop=bart:901109")).toBe("bart:901109");
    expect(readStop("?stop=bart:millbrae-bart&train=522")).toBe("bart:millbrae-bart");
  });
  it("ignores anything else", () => {
    for (const q of ["", "?stop=", "?stop=millbrae", "?stop=<b>:1", "?stop=BART:1", "?stop=bart:", `?stop=bart:${"x".repeat(81)}`]) expect(readStop(q), q).toBeNull();
  });
  it("one pick at a time: a station drops ?train, a train drops ?stop", () => {
    expect(withStop(new URL("https://x/map/lines/?train=522"), "millbrae")).toBe("/map/lines/?stop=caltrain%3Amillbrae");
    expect(withStop(new URL("https://x/map/lines/?a=1"), "bart:901109")).toBe("/map/lines/?a=1&stop=bart%3A901109");
    expect(withStop(new URL("https://x/map/lines/?stop=bart:1&a=1"), null)).toBe("/map/lines/?a=1");
    expect(withPick(new URL("https://x/map/lines/?stop=caltrain:millbrae"), "bart:1973133")).toBe("/map/lines/?train=bart%3A1973133");
    expect(readStop(new URL(`https://x${withStop(new URL("https://x/map/lines/"), "millbrae")}`).search)).toBe("millbrae");
  });
});
