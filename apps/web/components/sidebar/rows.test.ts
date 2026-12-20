import { describe, expect, it } from "vitest";
import type { PlaceDetail } from "@nuqta/contracts";
import { buildRows, formatForScore } from "./rows";

const detail = (o: Partial<PlaceDetail>) => ({ placeId: "p", title: "T", address: "", district: "D", score: 70, verdict: "", formats: [], components: [], sections: [], lat: 0, lon: 0, cellId: "c", ...o }) as PlaceDetail;

describe("sidebar rows", () => {
  it("format only when score is unambiguous", () => {
    expect(formatForScore(70, [{ format: "coffee", score: 70 }, { format: "lavash", score: 66 }])).toBe("coffee");
    expect(formatForScore(70, [{ format: "coffee", score: 70 }, { format: "lavash", score: 70 }])).toBeUndefined();
  });
  it("joins threads, places and measurements by placeId; orphan measurement stays a row", () => {
    const rows = buildRows({
      threads: [{ threadId: "t1", placeId: "b", measurementId: "m1", title: "B", createdAt: "", updatedAt: "" }],
      places: [{ placeId: "a", n: 1, title: "A", score: 70, reason: "r", lat: 0, lon: 0 }, { placeId: "b", n: 2, title: "B", score: 60, reason: "r", lat: 0, lon: 0 }],
      measurements: [
        { measurementId: "m1", placeTitle: "B", day: "2026-12-19", days: 7, status: "running" },
        { measurementId: "m2", placeTitle: "EVOS", day: "2026-12-08", days: 7, status: "done" },
      ],
      details: new Map([["a", detail({ placeId: "a", title: "A", formats: [{ format: "coffee", score: 70 }] })], ["b", null]]),
    });
    expect(rows.map((r) => r.key)).toEqual(["b", "a", "m-m2"]);
    expect(rows[0]).toMatchObject({ threadId: "t1", score: 60, measurement: { id: "m1", status: "running", days: 7 } });
    expect(rows[1]).toMatchObject({ format: "coffee", score: 70, threadId: undefined });
    expect(rows[2]).toMatchObject({ title: "EVOS", measurement: { id: "m2", status: "done" } });
  });
});
