import { describe, expect, it } from "vitest";
import type { PlaceDetail } from "@nuqta/contracts";
import { addCheck } from "@/lib/app/checks";
import { buildRows, detailKey, rowTargets } from "./rows";

const detail = (o: Partial<PlaceDetail>) =>
  ({ placeId: "p", title: "T", address: "", district: "D", areaLine: "р-н D, Ташкент", score: 70, verdict: "v", formats: [], components: [], sections: [], lat: 0, lon: 0, cellId: "c", ...o }) as PlaceDetail;

const threads = [{ threadId: "t1", placeId: "b", format: "coffee" as const, title: "B (старое)", createdAt: "", updatedAt: "" }];
const checks = [{ placeId: "pt-1", format: "pharmacy" as const, title: "ул. Катартал, 12", at: "2026-12-20T10:00:00Z" }];
const measurements = [
  { measurementId: "m1", placeTitle: "B", placeId: "b", day: "2026-12-19", days: 7, status: "running" as const },
  { measurementId: "m2", placeTitle: "EVOS", placeId: "evos", day: "2026-12-08", days: 7, status: "done" as const },
  { measurementId: "m3", placeTitle: "X", day: "2026-12-08", days: 1, status: "scheduled" as const },
];

describe("sidebar rows («Мои места»)", () => {
  it("only places the person worked with: thread, own address check, measurement — not shortlist results", () => {
    expect(rowTargets({ threads, checks, measurements })).toEqual([
      { placeId: "b", format: "coffee" },
      { placeId: "pt-1", format: "pharmacy" },
      { placeId: "evos", format: undefined },
    ]);
  });

  it("score, title and format come from the fresh place detail under the row's format", () => {
    const details = new Map([
      [detailKey("b", "coffee"), detail({ placeId: "b", title: "Юнусабад, у Atlas", score: 81 })],
      [detailKey("pt-1", "pharmacy"), detail({ placeId: "pt-1", title: "Катартал, 12", score: 64 })],
      // замер без формата: формат и оценка — лучший формат места
      [detailKey("evos", undefined), detail({ placeId: "evos", title: "EVOS Chilanzar", score: 72, formats: [{ format: "coffee", score: 72 }, { format: "lavash", score: 77 }] })],
    ]);
    const rows = buildRows({ threads, checks, measurements, details });
    expect(rows.map((r) => r.key)).toEqual(["b", "pt-1", "evos", "m-m3"]);
    expect(rows[0]).toMatchObject({ title: "Юнусабад, у Atlas", threadId: "t1", format: "coffee", score: 81, measurement: { id: "m1", status: "running", days: 7 } });
    expect(rows[1]).toMatchObject({ title: "ул. Катартал, 12", areaLine: "р-н D, Ташкент", format: "pharmacy", score: 64 });
    expect(rows[1]!.threadId).toBeUndefined();
    expect(rows[2]).toMatchObject({ title: "EVOS Chilanzar", format: "lavash", score: 77, measurement: { id: "m2", status: "done" } });
    expect(rows[3]).toMatchObject({ title: "X", measurement: { id: "m3" } });
    expect(rows[3]!.placeId).toBeUndefined();
  });

  it("detail failed to load — row still shows with a stored title, no made-up score", () => {
    const rows = buildRows({ threads: [], checks, measurements: [], details: new Map([[detailKey("pt-1", "pharmacy"), null]]) });
    expect(rows[0]).toMatchObject({ title: "ул. Катартал, 12", format: "pharmacy" });
    expect(rows[0]!.score).toBeUndefined();
  });

  it("address check list: newest first, no duplicates per place+format", () => {
    const a = { placeId: "pt-1", format: "coffee" as const, title: "A", at: "1" };
    const list = addCheck(addCheck([], a), { ...a, title: "A2", at: "2" });
    expect(list).toEqual([{ ...a, title: "A2", at: "2" }]);
  });
});
