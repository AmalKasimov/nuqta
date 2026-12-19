// Адаптер DATA_SOURCE=fixtures: отдаёт сид из @nuqta/fixtures, состояние сессий — в памяти процесса.
import { randomUUID } from "node:crypto";
import type {
  CompareResponse, Fact, Format, MeasurementsListResponse, PassportDetail, PlaceDetail, PlaceTeaser,
} from "@nuqta/contracts";
import * as fx from "@nuqta/fixtures";
import { DataError } from "./errors";
import type { DataSource } from "./types";

type Ordered = { measurementId: string; placeId: string; day: string; days: number };

export function createFixturesSource(): DataSource {
  const savedPlaces = new Map<string, Map<string, PlaceTeaser>>();
  const ordered = new Map<string, Ordered[]>();
  const passports = new Map<string, { detail: PassportDetail; placeId: string; shareToken: string }>([
    [fx.passportKatortol.passport.passportId, { detail: fx.passportKatortol.passport, placeId: fx.passportKatortol.placeId, shareToken: fx.passportKatortol.shareToken }],
  ]);

  const place = (id: string): PlaceDetail => {
    const p = fx.places.find((x) => x.placeId === id);
    if (!p) throw new DataError("not_found", `place ${id} not found`);
    return p;
  };
  const scoreFor = (p: PlaceDetail, format: Format) => p.formats.find((f) => f.format === format)?.score;

  return {
    kind: "fixtures",

    async findShortlist(sessionId, req) {
      const { request, response } = fx.shortlistCoffeeChilonzor;
      const districtOk = !req.districts?.length || req.districts.every((d) => request.districts?.includes(d));
      if (req.format !== request.format || !districtOk || req.near) {
        throw new DataError("not_found", "fixtures contain only the coffee / Chilonzor shortlist");
      }
      const saved = savedPlaces.get(sessionId) ?? new Map<string, PlaceTeaser>();
      for (const t of response.places) saved.set(t.placeId, t);
      savedPlaces.set(sessionId, saved);
      return response;
    },

    async getPlace(id, format) {
      const p = place(id);
      if (format && scoreFor(p, format) === undefined) throw new DataError("not_found", `no ${format} score for ${id}`);
      return p;
    },

    async compare(ids, format = "coffee"): Promise<CompareResponse> {
      if (ids.length < 2) throw new DataError("bad_request", "compare needs at least 2 ids");
      const ps = ids.map(place);
      const keys = ps[0]!.components.map((c) => c.key);
      const rows: CompareResponse["rows"] = [
        {
          key: "score",
          label: "Скор",
          values: ps.map((p): Fact | null => {
            const s = scoreFor(p, format);
            return s === undefined ? null : { label: "Скор", value: s, source: fx.SCORE_SOURCE };
          }),
        },
        ...keys.map((key) => ({
          key,
          label: ps[0]!.components.find((c) => c.key === key)!.label,
          values: ps.map((p): Fact | null => {
            const c = p.components.find((x) => x.key === key);
            return c ? { label: c.label, value: c.value, source: c.source } : null;
          }),
        })),
      ];
      const scores = ps.map((p) => scoreFor(p, format) ?? -1);
      return { rows, bestIndex: scores.indexOf(Math.max(...scores)) };
    },

    async getMeasureOptions(placeId) {
      place(placeId);
      return { options: fx.measureOptions };
    },

    async simulateMeasurement() {
      // wave 2: заполнить заказ синтетикой из packages/measure
      throw new DataError("not_configured", "simulateMeasurement is not implemented in fixtures mode yet");
    },

    async orderMeasurement(sessionId, req) {
      place(req.placeId);
      const measurementId = randomUUID();
      const list = ordered.get(sessionId) ?? [];
      list.push({ measurementId, placeId: req.placeId, day: req.startDate, days: req.days });
      ordered.set(sessionId, list);
      return { measurementId, status: "scheduled" };
    },

    async getMeasurement(id) {
      if (id === fx.measurementDemoEvos.measurementId) return fx.measurementDemoEvos;
      throw new DataError("not_found", `measurement ${id} not found`);
    },

    async listMeasurements(sessionId): Promise<MeasurementsListResponse> {
      const demo = fx.measurementDemoEvos;
      const own = (ordered.get(sessionId) ?? []).map((o) => ({
        measurementId: o.measurementId, placeTitle: place(o.placeId).title, day: o.day, days: o.days, status: "scheduled" as const,
      }));
      return { items: [{ measurementId: demo.measurementId, placeTitle: demo.placeTitle, day: demo.from, days: demo.days, status: "done" }, ...own] };
    },

    async listPlaces(sessionId) {
      return [...(savedPlaces.get(sessionId)?.values() ?? [])];
    },

    async startPassport(_sessionId, req) {
      const passportId = randomUUID();
      const shareToken = randomUUID().slice(0, 8);
      const placeId = randomUUID();
      const detail: PassportDetail = {
        passportId, title: req.address, areaM2: req.areaM2, freeFrom: req.freeFrom, facts: [],
        shareUrl: `/p/${shareToken}`, formats: [], requests: [],
      };
      passports.set(passportId, { detail, placeId, shareToken });
      return { passportId, placeId, shareToken };
    },

    async getPassport(id) {
      const p = passports.get(id);
      if (!p) throw new DataError("not_found", `passport ${id} not found`);
      return p.detail;
    },

    async getPublicPassport(token) {
      const p = [...passports.values()].find((x) => x.shareToken === token);
      if (!p) throw new DataError("not_found", `passport token ${token} not found`);
      const { requests: _requests, ...pub } = p.detail;
      return pub;
    },
  };
}
