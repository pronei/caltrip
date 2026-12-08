import { describe, expect, it } from "vitest";
import { deskRows, type BoardRow } from "./board";

const row = (train: number, departsAt: number, over: Partial<BoardRow> = {}): BoardRow => ({
  train, service: "local", direction: "sb", serviceDate: "2026-12-08", departs: "06:00", departsAt, destination: "san-jose-diridon", status: "scheduled", provenance: "schedule", ...over,
});
const min = (n: number) => n * 60_000;
const rows = [row(522, min(0)), row(526, min(20)), row(528, min(40)), row(530, min(60)), row(532, min(80)), row(534, min(100)), row(521, min(30), { direction: "nb" }), row(520, min(-5), { status: "departed" })];

describe("deskRows", () => {
  it("leaves out the hero's train and takes the next four after it", () => {
    const out = deskRows(rows, "sb", { train: 526, departsAt: min(20) });
    expect(out.map((r) => r.train)).toEqual([522, 528, 530, 532]);
    expect(out.some((r) => r.train === 526)).toBe(false);
  });
  it("is the first four when the hero has no train", () => {
    expect(deskRows(rows, "sb", null).map((r) => r.train)).toEqual([522, 526, 528, 530]);
    expect(deskRows(rows, "sb", undefined).map((r) => r.train)).toEqual([522, 526, 528, 530]);
  });
  it("matches the hero by number and time, so the same number on another day stays", () => {
    expect(deskRows(rows, "sb", { train: 526, departsAt: min(999) }).map((r) => r.train)).toEqual([522, 526, 528, 530]);
  });
});
