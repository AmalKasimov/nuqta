import { describe, expect, it } from "vitest";
import type { PlaceDetail } from "@nuqta/contracts";
import { buildRows } from "./rows";

const detail = (o: Partial<PlaceDetail>) =>
  ({ placeId: "p", title: "T", address: "", district: "D", areaLine: "р-н D, Ташкент", score: 70, verdict: "v", formats: [], components: [], sections: [], lat: 0, lon: 0, cellId: "c", ...o }) as PlaceDetail;

describe("sidebar rows", () => {
  it("joins threads, places and measurements by placeId", () => {
    const rows = buildRows({
      threads: [{ threadId: "t1", placeId: "b", format: "coffee", title: "B", createdAt: "", updatedAt: "" }],
      places: [
        { placeId: "a", n: 1, title: "A", score: 70, reason: "r", lat: 0, lon: 0, areaLine: "р-н A, Ташкент" },
        { placeId: "b", n: 2, title: "B", score: 60, reason: "r", lat: 0, lon: 0 },
      ],
      measurements: [
        { measurementId: "m1", placeTitle: "B", placeId: "b", day: "2026-12-19", days: 7, status: "running" },
        { measurementId: "m2", placeTitle: "EVOS", placeId: "evos", day: "2026-12-08", days: 7, status: "done" },
        { measurementId: "m3", placeTitle: "X", day: "2026-12-08", days: 1, status: "scheduled" },
      ],
      details: new Map([["a", null], ["b", null], ["evos", detail({ placeId: "evos", title: "EVOS Chilanzar", score: 68 })]]),
    });
    expect(rows.map((r) => r.key)).toEqual(["b", "a", "evos", "m-m3"]);
    expect(rows[0]).toMatchObject({ threadId: "t1", format: "coffee", score: 60, measurement: { id: "m1", status: "running", days: 7 } });
    expect(rows[1]).toMatchObject({ areaLine: "р-н A, Ташкент", score: 70 });
    expect(rows[1]!.measurement).toBeUndefined();
    expect(rows[1]!.format).toBeUndefined();
    expect(rows[2]).toMatchObject({ title: "EVOS Chilanzar", areaLine: "р-н D, Ташкент", score: 68, measurement: { id: "m2", status: "done" } });
    expect(rows[3]).toMatchObject({ title: "X", measurement: { id: "m3" } });
    expect(rows[3]!.placeId).toBeUndefined();
  });
});
