import { describe, expect, it } from "vitest";
import { trainAt, type CaltrainSpot } from "./pickAt";

/** The 654 at (100, 100), its chip 12px right of its dot. */
const T: CaltrainSpot = { id: "654", x: 100, y: 100, chip: { left: 112, top: 90, right: 146, bottom: 110 } };
const muni = (d: number) => ({ id: "muni:t", d });

describe("a press where targets overlap", () => {
  it("just beside the 654's number is the 654's, though a Muni train is nearer than 22px", () => {
    expect(trainAt({ x: 152, y: 100 }, [T], muni(14), null)).toBe("654");
    expect(trainAt({ x: 130, y: 120 }, [T], muni(18), null)).toBe("654");
  });
  it("on the Muni train's own dot is the Muni train's", () => {
    expect(trainAt({ x: 152, y: 100 }, [T], muni(4), null)).toBe("muni:t");
  });
  it("out of Caltrain's reach is the other system's", () => {
    expect(trainAt({ x: 160, y: 100 }, [T], muni(20), null)).toBe("muni:t");
    expect(trainAt({ x: 160, y: 100 }, [T], null, null)).toBeNull();
  });
  it("answers 22px round a dot with no chip (a phone, zoomed out), and the nearer of two trains", () => {
    const dots = [{ id: "654", x: 100, y: 100 }, { id: "151", x: 130, y: 100 }];
    expect(trainAt({ x: 79, y: 100 }, dots, null, null)).toBe("654");
    expect(trainAt({ x: 77, y: 100 }, dots, null, null)).toBeNull();
    expect(trainAt({ x: 118, y: 100 }, dots, null, null)).toBe("151");
  });
  it("on a station's mark or name is the station's, over any train's reach; a train standing there keeps its own", () => {
    expect(trainAt({ x: 100, y: 118 }, [T], muni(14), 2)).toBeNull();
    expect(trainAt({ x: 100, y: 104 }, [T], null, 4)).toBe("654");
  });
});
