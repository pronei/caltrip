// The strip's rows (WP31, board 26): a train between two stops, standing at one, with no previous stop, and running
// against the line's order; folds of quiet street stops that never fold round a train; a row's words; the line that
// follows a pick.
import { describe, expect, it } from "vitest";
import { defaults } from "../systems";
import { diagramModel } from "./server";
import { drawnFor, lineAfterPick, lineInWords, placeTrain, quiet, rowWords, shownLineId, stripRows, type StripRow } from "./strip";

const STOPS = ["a", "b", "c", "d", "e", "f", "g"];
const kinds = (rows: StripRow[]) => rows.map((r) => (r.kind === "stop" ? r.station : r.kind === "train" ? `[${r.id}${r.standing ? "@" : ""}${r.down ? "↓" : "↑"}]` : `(${r.stations.join("")})`));

describe("a train's place in the strip", () => {
  it("between two stops: after the first, before the second, either way", () => {
    expect(placeTrain(STOPS, { id: "1", prev: "b", next: "c" })).toEqual({ gap: 1, down: true });
    expect(placeTrain(STOPS, { id: "1", prev: "c", next: "b" })).toEqual({ gap: 1, down: false });
  });
  it("standing at a stop: on it", () => {
    expect(placeTrain(STOPS, { id: "1", standing: "d", prev: "c", next: "d" })).toEqual({ at: 3, down: true });
  });
  it("with no previous stop: just before its next, on the side it comes from", () => {
    expect(placeTrain(STOPS, { id: "1", next: "c" })).toEqual({ gap: 1, down: true });
    expect(placeTrain(STOPS, { id: "1", next: "c", reverse: true })).toEqual({ gap: 2, down: false });
    // At the line's end there is nowhere before it: it is on its next stop.
    expect(placeTrain(STOPS, { id: "1", next: "a" })).toEqual({ at: 0, down: true });
  });
  it("passing stops by (an express): just before the next one it stops at", () => {
    expect(placeTrain(STOPS, { id: "1", prev: "a", next: "e" })).toEqual({ gap: 3, down: true });
    expect(placeTrain(STOPS, { id: "1", prev: "g", next: "c" })).toEqual({ gap: 2, down: false });
  });
  it("on no stop of the line: no place, so no row", () => {
    expect(placeTrain(STOPS, { id: "1", prev: "x", next: "y" })).toBeNull();
    expect(placeTrain(STOPS, { id: "1" })).toBeNull();
  });
});

describe("the rows", () => {
  it("stop, then what stands at it, then what is on its way to the next", () => {
    const rows = stripRows(STOPS, [{ id: "2", prev: "b", next: "c" }, { id: "1", standing: "b", prev: "a", next: "b" }, { id: "3", prev: "c", next: "b" }]);
    expect(kinds(rows)).toEqual(["a", "b", "[1@↓]", "[2↓]", "[3↑]", "c", "d", "e", "f", "g"]);
  });
  it("a line with no trains: its stops alone; nothing is invented", () => {
    expect(kinds(stripRows(STOPS, []))).toEqual(STOPS);
  });
  it("three or more quiet stops fold; never the line's ends, a kept stop, or round a train", () => {
    const all = () => true;
    expect(kinds(stripRows(STOPS, [], { canFold: all }))).toEqual(["a", "(bcdef)", "g"]);
    // A kept (picked) stop at d leaves b c and e f, each too short to fold.
    expect(kinds(stripRows(STOPS, [], { canFold: all, keep: new Set(["d"]) }))).toEqual(STOPS);
    // A train between c and d splits the run: b c | d e f.
    expect(kinds(stripRows(STOPS, [{ id: "1", prev: "c", next: "d" }], { canFold: all }))).toEqual(["a", "b", "c", "[1↓]", "(def)", "g"]);
    // One standing at e: d and f are too short a run on either side.
    expect(kinds(stripRows(STOPS, [{ id: "1", standing: "e" }], { canFold: all }))).toEqual(["a", "(bcd)", "e", "[1@↓]", "f", "g"]);
    // Two quiet stops don't fold.
    expect(kinds(stripRows(STOPS, [], { canFold: (s) => s === "b" || s === "c" }))).toEqual(STOPS);
  });
  it("the trains after a fold's last stop follow it", () => {
    expect(kinds(stripRows(STOPS, [{ id: "1", prev: "e", next: "f" }], { canFold: (s) => "bcde".includes(s) }))).toEqual(["a", "(bcde)", "[1↓]", "f", "g"]);
  });
  it("only Muni's and VTA's street stops that change for nothing are quiet", () => {
    expect(quiet({ system: "muni", rank: 2, change: [] })).toBe(true);
    expect(quiet({ system: "vta", rank: 2, change: [] })).toBe(true);
    expect(quiet({ system: "muni", rank: 2, change: ["bart"] })).toBe(false);
    expect(quiet({ system: "muni", rank: 1, change: [] })).toBe(false);
    expect(quiet({ system: "caltrain", rank: 2, change: [] })).toBe(false);
    expect(quiet({ system: "bart", rank: 2, change: [] })).toBe(false);
  });
});

describe("a row's words", () => {
  const est = { where: "between Union City and South Hayward", how: "estimated from BART’s stop times, 20 seconds ago" };
  it("estimated, said in full", () => {
    expect(rowWords("Green line", { destination: "Daly City" }, est)).toEqual({
      to: "To Daly City",
      standing: false,
      how: "Estimated from BART’s stop times, 20 seconds ago",
      said: "Green line to Daly City, between Union City and South Hayward, estimated from BART’s stop times, 20 seconds ago",
    });
  });
  it("reported, standing at a stop", () => {
    const w = rowWords("N line", { destination: "King St & 4th St", standing: "muni:x" }, { where: "at Church St & Duboce Ave", how: "reported 12 seconds ago" });
    expect(w.standing).toBe(true);
    expect(w.said).toBe("N line to King St & 4th St, at Church St & Duboce Ave, reported 12 seconds ago");
  });
  it("from the timetable", () => {
    expect(rowWords("Caltrain", { destination: "San Jose Diridon" }, { where: "between Hillsdale and Belmont", how: "from the timetable" }).said).toBe("Caltrain to San Jose Diridon, between Hillsdale and Belmont, from the timetable");
  });
  it("with the destination or a stop missing, that part is left out", () => {
    const w = rowWords("Green line", {}, { where: null, how: "reported by 511" });
    expect(w).toEqual({ to: "Green line", standing: false, how: "Reported by 511", said: "Green line, reported by 511" });
    expect(rowWords("Green line", {}, est).said).toBe("Green line, between Union City and South Hayward, estimated from BART’s stop times, 20 seconds ago");
  });
  it("names a line as riders say it", () => {
    expect(lineInWords("bart", "Green")).toBe("Green line");
    expect(lineInWords("vta", "Blue")).toBe("Blue line");
    expect(lineInWords("muni", "N")).toBe("N line");
    expect(lineInWords("ferry", "Larkspur")).toBe("Larkspur route");
    expect(lineInWords("rail", "Capitol Corridor")).toBe("Capitol Corridor line");
    expect(lineInWords("caltrain", "Caltrain")).toBe("Caltrain");
  });
});

describe("the chosen line follows a pick", () => {
  const m = diagramModel();
  it("a train: its own line", () => {
    expect(lineAfterPick(m, "caltrain", { line: "bart:green" })).toBe("bart:green");
    expect(lineAfterPick(m, "bart:green", { line: "bart:unknown" })).toBe("bart:green");
  });
  it("a station: the line shown if it stops there, else its own first line (a join's members' too)", () => {
    expect(lineAfterPick(m, "caltrain", { station: "millbrae" })).toBe("caltrain");
    const bart = m.stations.find((s) => s.id.startsWith("bart:") && s.lines.includes("bart:red") && s.lines.includes("bart:yellow"))!;
    expect(lineAfterPick(m, "bart:yellow", { station: bart.id })).toBe("bart:yellow");
    expect(lineAfterPick(m, "caltrain", { station: bart.id })).toBe(bart.lines[0]);
    // Millbrae picked by its BART member while Caltrain is shown: Caltrain stops at the join.
    const join = m.joins.find((j) => j.some((i) => m.stations[i]!.id === "millbrae"))!;
    const member = join.map((i) => m.stations[i]!).find((s) => s.system === "bart")!;
    expect(lineAfterPick(m, "caltrain", { station: member.id })).toBe("caltrain");
  });
  it("nothing known: the line shown, or Caltrain", () => {
    expect(lineAfterPick(m, "muni:n", {})).toBe("muni:n");
    expect(lineAfterPick(m, null, {})).toBe("caltrain");
    expect(lineAfterPick(m, "nope", { station: "nowhere" })).toBe("caltrain");
  });
  it("only a line the drawing shows", () => {
    const drawn = drawnFor(m, defaults(), new Set(["bart:green"]));
    expect(lineAfterPick(m, "caltrain", { line: "bart:green" }, drawn)).toBe("caltrain");
    const bart = m.stations.find((s) => s.id.startsWith("bart:") && s.lines[0] === "bart:green" && s.lines.length > 1)!;
    expect(lineAfterPick(m, "caltrain", { station: bart.id }, drawn)).toBe(bart.lines.find((l) => l !== "bart:green"));
  });
});

describe("the line the strip shows", () => {
  const m = diagramModel();
  it("the one chosen while it is drawn; else Caltrain, else the first drawn line in the chooser's order", () => {
    expect(shownLineId(m, "bart:green", drawnFor(m, defaults()))).toBe("bart:green");
    expect(shownLineId(m, null, drawnFor(m, defaults()))).toBe("caltrain");
    expect(shownLineId(m, "bart:green", drawnFor(m, { ...defaults(), bart: false }))).toBe("caltrain");
    expect(shownLineId(m, "bart:green", drawnFor(m, defaults(), new Set(["bart:green"])))).toBe("caltrain");
    const noCaltrain = drawnFor(m, { ...defaults(), caltrain: false });
    expect(shownLineId(m, "caltrain", noCaltrain)).toBe(m.lines.find((l) => l.system === "bart")!.id);
    expect(shownLineId(m, "bart:green", new Set())).toBe("caltrain");
  });
});
