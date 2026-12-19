// Адаптер DATA_SOURCE=fixtures: отдаёт сид из @nuqta/fixtures, состояние сессий — в памяти процесса.
import { randomUUID } from "node:crypto";
import type {
  CompareResponse, Fact, Format, Lang, MeasurementsListResponse, PassportDetail, PlaceDetail, PlaceTeaser,
} from "@nuqta/contracts";
import * as fx from "@nuqta/fixtures";
import {
  DEMO_MEASUREMENTS, addDays, measureOptions, renderMeasurement, scheduledMeasurement, syntheticMeasurement,
  type MeasurementData,
} from "@nuqta/measure";
import { now } from "../clock";
import { DataError } from "./errors";
import type { DataSource } from "./types";

type Ordered = { sessionId: string; data: MeasurementData };

export function createFixturesSource(): DataSource {
  const savedPlaces = new Map<string, Map<string, PlaceTeaser>>();
  const ordered = new Map<string, Ordered>(); // measurementId → заказ сессии
  const demoById = new Map(DEMO_MEASUREMENTS.map((m) => [m.measurementId, m]));
  const measurementData = (id: string): MeasurementData => {
    const m = demoById.get(id) ?? ordered.get(id)?.data;
    if (!m) throw new DataError("not_found", `measurement ${id} not found`);
    return m;
  };
  const passports = new Map<string, { detail: PassportDetail; placeId: string; shareToken: string }>([
    [fx.passportKatortol.passport.passportId, { detail: fx.passportKatortol.passport, placeId: fx.passportKatortol.placeId, shareToken: fx.passportKatortol.shareToken }],
  ]);

  const withMeasurement = (d: PassportDetail, lang: Lang): PassportDetail =>
    d.measurement ? { ...d, measurement: renderMeasurement(measurementData(d.measurement.measurementId), lang) } : d;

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

    async getMeasureOptions(placeId, lang = "ru") {
      place(placeId);
      return { options: measureOptions(lang) };
    },

    async simulateMeasurement(sessionId, id, lang = "ru") {
      const o = ordered.get(id);
      if (!o || o.sessionId !== sessionId) throw new DataError("not_found", `measurement ${id} not found for this session`);
      const { measurementId, placeTitle, days, from } = o.data;
      o.data = syntheticMeasurement({ measurementId, placeTitle, days, from });
      return renderMeasurement(o.data, lang);
    },

    async orderMeasurement(sessionId, req) {
      const p = place(req.placeId);
      const measurementId = randomUUID();
      ordered.set(measurementId, {
        sessionId,
        data: scheduledMeasurement({
          measurementId, placeTitle: p.title, days: req.days, from: req.startDate,
          to: addDays(req.startDate, req.days - 1), asOf: now().toISOString().slice(0, 10),
        }),
      });
      return { measurementId, status: "scheduled" };
    },

    async getMeasurement(id, lang = "ru") {
      return renderMeasurement(measurementData(id), lang);
    },

    async listMeasurements(sessionId): Promise<MeasurementsListResponse> {
      const demo = demoById.get(fx.measurementDemoEvos.measurementId)!;
      const own = [...ordered.values()].filter((o) => o.sessionId === sessionId).map(({ data: m }) => m);
      return {
        items: [demo, ...own].map((m) => ({ measurementId: m.measurementId, placeTitle: m.placeTitle, day: m.from, days: m.days, status: m.status })),
      };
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

    async getPassport(id, lang = "ru") {
      const p = passports.get(id);
      if (!p) throw new DataError("not_found", `passport ${id} not found`);
      return withMeasurement(p.detail, lang);
    },

    async getPublicPassport(token, lang = "ru") {
      const p = [...passports.values()].find((x) => x.shareToken === token);
      if (!p) throw new DataError("not_found", `passport token ${token} not found`);
      const { requests: _requests, ...pub } = withMeasurement(p.detail, lang);
      return pub;
    },
  };
}
