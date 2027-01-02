/** Fare policies read from GTFS fares v1. Every inline feed here is synthetic: its ids and prices are invented. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fareBetween } from "../src/core/fares.ts";
import { readFarePolicy } from "../src/core/read-fares.ts";
import { caltrainFares } from "../src/gtfs/caltrain-fares.ts";
import { caltrainFeed } from "./fixtures/caltrain-feed.ts";

describe("readFarePolicy", () => {
  it("reads zone rules as a zones policy keyed by the feed's zone ids", () => {
    expect(readFarePolicy(caltrainFeed)).toEqual({ kind: "zones", adult: { "10-10": 4, "20-20": 4, "10-20": 6.25, "20-10": 6.25 } });
  });

  it("lets a later fare overwrite an earlier one, in fare_attributes order", () => {
    expect(readFarePolicy({
      "fare_attributes.txt": "fare_id,price,currency_type\nfirst,2.00,USD\nsecond,3.00,USD\n",
      "fare_rules.txt": "fare_id,origin_id,destination_id\nsecond,1,2\nfirst,1,2\n",
    })).toEqual({ kind: "zones", adult: { "1-2": 3 } });
  });

  it("reads one fare and no rules as flat", () => {
    expect(readFarePolicy({ "fare_attributes.txt": "fare_id,price,currency_type\nf,2.50,USD\n" })).toEqual({ kind: "flat", adult: 2.5 });
  });

  it("prices nothing when there is no fare table", () => {
    expect(readFarePolicy({})).toEqual({ kind: "none" });
  });

  it("prices nothing when several fares have no rules to choose between them", () => {
    expect(readFarePolicy({ "fare_attributes.txt": "fare_id,price,currency_type\na,2.50,USD\nb,5.00,USD\n" })).toEqual({ kind: "none" });
  });

  it("prices nothing when rules are by route only", () => {
    expect(readFarePolicy({
      "fare_attributes.txt": "fare_id,price,currency_type\na,2.50,USD\nb,5.00,USD\n",
      "fare_rules.txt": "fare_id,route_id,origin_id,destination_id\na,red,,\nb,blue,,\n",
    })).toEqual({ kind: "none" });
  });

  it("prices nothing in another currency", () => {
    expect(readFarePolicy({ "fare_attributes.txt": "fare_id,price,currency_type\nf,15.00,MXN\n" })).toEqual({ kind: "none" });
    expect(readFarePolicy({
      "fare_attributes.txt": "fare_id,price,currency_type\na,2.50,USD\nb,15.00,MXN\n",
      "fare_rules.txt": "fare_id,origin_id,destination_id\na,1,2\n",
    })).toEqual({ kind: "none" });
  });

  it("prices nothing when a price is blank or isn't a number", () => {
    expect(readFarePolicy({ "fare_attributes.txt": "fare_id,price,currency_type\nf,,USD\n" })).toEqual({ kind: "none" });
    expect(readFarePolicy({ "fare_attributes.txt": "fare_id,price,currency_type\nf,ask,USD\n" })).toEqual({ kind: "none" });
  });

  it("prices nothing from Fares v2 files alone", () => {
    expect(readFarePolicy({
      "fare_products.txt": "fare_product_id,fare_product_name,amount,currency\nsingle,Single ride,2.50,USD\n",
      "fare_leg_rules.txt": "leg_group_id,network_id,from_area_id,to_area_id,fare_product_id\nride,,,,single\n",
    })).toEqual({ kind: "none" });
  });

  it("ignores route-only rows beside zoned ones", () => {
    expect(readFarePolicy({
      "fare_attributes.txt": "fare_id,price,currency_type\na,2.50,USD\nb,5.00,USD\n",
      "fare_rules.txt": "fare_id,route_id,origin_id,destination_id\na,,1,2\na,,1,\nb,blue,,\n",
    })).toEqual({ kind: "zones", adult: { "1-2": 2.5 } });
  });

  it("prices nothing when two zone pairs can't be told apart by their key", () => {
    // "A-B" to "C" and "A" to "B-C" are both "A-B-C".
    expect(readFarePolicy({
      "fare_attributes.txt": "fare_id,price,currency_type\nshort,2.00,USD\nlong,9.00,USD\n",
      "fare_rules.txt": "fare_id,origin_id,destination_id\nshort,A-B,C\nlong,A,B-C\n",
    })).toEqual({ kind: "none" });
  });

  it("prices zones with hyphens in their ids when no two pairs share a key", () => {
    const policy = readFarePolicy({
      "fare_attributes.txt": "fare_id,price,currency_type\nshort,2.00,USD\nlong,9.00,USD\n",
      "fare_rules.txt": "fare_id,origin_id,destination_id\nshort,A-B,C\nshort,C,A-B\nlong,A-B,D-E\nlong,A-B,D-E\n",
    });
    expect(policy).toEqual({ kind: "zones", adult: { "A-B-C": 2, "C-A-B": 2, "A-B-D-E": 9 } });
    expect(fareBetween(policy, { id: "a", fareZone: "A-B" }, { id: "b", fareZone: "D-E" })?.amount).toBe(9);
  });

  it("prices nothing when no zoned rule names a fare the feed has", () => {
    expect(readFarePolicy({
      "fare_attributes.txt": "fare_id,price,currency_type\na,2.50,USD\n",
      "fare_rules.txt": "fare_id,origin_id,destination_id\nold,1,2\nold,2,1\n",
    })).toEqual({ kind: "none" });
  });
});

describe("fareBetween", () => {
  it("prices flat, zones and pairs, and refuses the rest", () => {
    expect(fareBetween({ kind: "flat", adult: 2.5 }, { id: "a" }, { id: "b" })).toEqual({ amount: 2.5, currency: "USD", provenance: "schedule" });
    expect(fareBetween({ kind: "zones", adult: { "1-2": 6.25 } }, { id: "a", fareZone: "1" }, { id: "b", fareZone: "2" })?.amount).toBe(6.25);
    expect(fareBetween({ kind: "zones", adult: { "1-2": 6.25 } }, { id: "a" }, { id: "b", fareZone: "2" })).toBeUndefined();
    expect(fareBetween({ kind: "pairs", adult: { "a-b": 3 } }, { id: "a" }, { id: "b" })?.amount).toBe(3);
    expect(fareBetween({ kind: "none" }, { id: "a" }, { id: "b" })).toBeUndefined();
    expect(fareBetween({ kind: "flat", adult: 2.5, reduced: { Youth: 1 } }, { id: "a" }, { id: "b" }, "Youth")?.amount).toBe(1);
    expect(fareBetween({ kind: "flat", adult: 2.5 }, { id: "a" }, { id: "b" }, "Youth")).toBeUndefined();
  });

  it("reads a rider's own table, and never falls back to the adult price", () => {
    const policy = caltrainFares({ fares: { "1-1": 4, "1-2": 6.25 }, reducedFares: { Youth: { "1-2": 3.1 } } });
    const [a, b] = [{ id: "a", fareZone: "1" }, { id: "b", fareZone: "2" }];
    expect(fareBetween(policy, a, b)?.amount).toBe(6.25);
    expect(fareBetween(policy, a, b, "Youth")?.amount).toBe(3.1);
    expect(fareBetween(policy, a, a, "Youth")).toBeUndefined();
    expect(fareBetween(policy, a, b, "Senior")).toBeUndefined();
  });
});

it("keeps the feed reader out of what an island can load", () => {
  const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  expect(source("core/fares.ts")).not.toMatch(/^\s*import\b(?!\s+type\b)|^\s*export\b[^;]*?\bfrom\s*"|\bimport\s*\(/m);
  for (const path of ["gtfs/query.ts", "gtfs/origin.ts"]) expect(source(path), path).not.toContain("read-fares");
});
