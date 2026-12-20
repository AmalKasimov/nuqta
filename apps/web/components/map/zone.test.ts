import { describe, expect, it } from "vitest";
import { FACT_RADIUS_M as BACKEND } from "@nuqta/places";
import { FACT_RADIUS_M, placeZone } from "./zone";

describe("map zone", () => {
  it("circle radius = radius of the place facts («в 500 м»)", () => {
    expect(FACT_RADIUS_M).toBe(BACKEND);
    expect(placeZone({ lat: 41.3, lon: 69.2, searchZoneM: 250 })).toEqual({ lng: 69.2, lat: 41.3, radiusM: 500 });
  });
  it("no zone for an exact address", () => {
    expect(placeZone({ lat: 41.3, lon: 69.2 })).toBeNull();
  });
});
