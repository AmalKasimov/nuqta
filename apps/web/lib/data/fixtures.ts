import { salesBotOn, weekdaysOnly } from "@/lib/flags";
// Адаптер DATA_SOURCE=fixtures: места и шорт-листы считает @nuqta/places из data/ (любой формат, район, адрес),
// замеры — @nuqta/measure; состояние сессий (сохранённые места, заказы, паспорта) — в памяти процесса.
import { randomUUID } from "node:crypto";
import type { CameraWindow, Format, Lang, MeasurementsListResponse, PlaceTeaser } from "@nuqta/contracts";
import * as fx from "@nuqta/fixtures";
import {
  DEMO_MEASUREMENTS, addDays, measureOptions, salesOptions, renderMeasurement, scheduledMeasurement, syntheticMeasurement, liveStatus, measurementFromWindows, windowInOrder, windowUsable,
  type MeasurementData,
} from "@nuqta/measure";
import { buildCompare, buildPlace, buildShortlist, passportFacts, pointPlaceId, resolvePlace } from "@nuqta/places";
import { now } from "../clock";
import { DataError } from "./errors";
import { newShareToken } from "./share-token";
import { DEMO_SESSION_ID } from "@nuqta/db";
import type { DataSource } from "./types";

type Ordered = { sessionId: string; data: MeasurementData; camera?: { id: string; windows: Map<string, CameraWindow> } };

export function shortlistIds(req: { format: string; districts?: string[]; rentMaxUsd?: number; near?: { lat: number; lon: number; radiusM: number } }) {
  const key = [req.format, (req.districts ?? []).join("+") || "all", req.rentMaxUsd ?? "any", req.near ? `${req.near.lat.toFixed(4)},${req.near.lon.toFixed(4)},${req.near.radiusM}` : ""].join("|");
  let h = 0;
  for (const ch of key) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  const id = (h >>> 0).toString(36);
  return { requestId: `req-${id}`, shortlistId: `sl-${id}` };
}

export function createFixturesSource(): DataSource {
  const world = fx.world;
  /** Места шорт-листов сессии и формат запроса: оценку при выдаче считаем заново (buildPlace), а не берём сохранённую. */
  const savedPlaces = new Map<string, Map<string, { teaser: PlaceTeaser; format: Format }>>();
  const ordered = new Map<string, Ordered>(); // measurementId → заказ сессии
  const demoById = new Map(DEMO_MEASUREMENTS.map((m) => [m.measurementId, m]));
  const measurementData = (id: string, sessionId?: string): MeasurementData => {
    const o = ordered.get(id);
    const m = demoById.get(id) ?? (o && (sessionId === undefined || o.sessionId === sessionId) ? o.data : undefined);
    if (!m) throw new DataError("not_found", `measurement ${id} not found`);
    return { ...m, status: liveStatus(m, now().getTime()) };
  };
  const passports = new Map<string, fx.PassportRecord>([[fx.passportKatortolRecord.passportId, fx.passportKatortolRecord]]);
  const renderPassport = (r: fx.PassportRecord, lang: Lang) => ({
    ...fx.renderPassport(r, lang),
    ...(r.measurementId ? { measurement: renderMeasurement(measurementData(r.measurementId), lang) } : {}),
  });
  const placeOrThrow = (id: string) => {
    const ref = resolvePlace(world, id);
    if (!ref) throw new DataError("not_found", `place ${id} not found`);
    return ref;
  };

  return {
    kind: "fixtures",

    async findShortlist(sessionId, req, lang = "ru") {
      const built = buildShortlist(world, req, lang);
      if (!built) throw new DataError("not_found", "fewer than 3 scored places match this request");
      const saved = savedPlaces.get(sessionId) ?? new Map<string, { teaser: PlaceTeaser; format: Format }>();
      for (const t of built.places) saved.set(t.placeId, { teaser: t, format: req.format });
      savedPlaces.set(sessionId, saved);
      return { ...shortlistIds(req), places: built.places, map: built.map, ...(built.relaxed ? { relaxed: built.relaxed } : {}) };
    },

    async getPlace(id, format = "coffee", lang = "ru") {
      const p = buildPlace(world, id, format, lang, { rentBadge: salesBotOn() });
      if (!p) throw new DataError("not_found", `place ${id} not found`);
      return p;
    },

    async compare(ids, format = "coffee", lang = "ru") {
      if (ids.length < 2) throw new DataError("bad_request", "compare needs at least 2 ids");
      const c = buildCompare(world, ids, format, lang);
      if (!c) throw new DataError("not_found", `one of places ${ids.join(",")} not found`);
      return c;
    },

    async getMeasureOptions(placeId, lang = "ru") {
      placeOrThrow(placeId);
      return { options: salesBotOn() ? salesOptions(lang) : measureOptions(lang) };
    },

    async simulateMeasurement(sessionId, id, lang = "ru") {
      const o = ordered.get(id);
      if (!o || o.sessionId !== sessionId || sessionId === DEMO_SESSION_ID || demoById.has(id)) throw new DataError("not_found", `measurement ${id} not found for this session`);
      // Камера уже считает: синтетика не должна затереть настоящие данные.
      if (o.camera) throw new DataError("bad_request", `measurement ${id} has camera data`);
      const { measurementId, placeTitle, placeId, days, from } = o.data;
      o.data = { ...weekdaysOnly(syntheticMeasurement({ measurementId, placeTitle, days, from })), ...(placeId ? { placeId } : {}) };
      return renderMeasurement(o.data, lang);
    },

    async assertOwnMeasurement(sessionId, id) {
      if (ordered.get(id)?.sessionId !== sessionId) throw new DataError("not_found", `measurement ${id} not found for this session`);
    },

    async putCameraWindows(id, upload) {
      const o = ordered.get(id);
      if (!o) throw new DataError("not_found", `measurement ${id} not found`);
      const cam = o.camera ?? { id: upload.cameraId, windows: new Map<string, CameraWindow>() };
      if (cam.id !== upload.cameraId) throw new DataError("bad_request", `measurement ${id} already has camera ${cam.id}`);
      const nowMs = now().getTime();
      const inOrder = upload.windows.filter((w) => windowInOrder(w.ts, o.data, nowMs));
      for (const w of inOrder) {
        const old = cam.windows.get(w.ts);
        // Камера перезапустилась посреди окна: огрызок не затирает уже принятое полное окно.
        if (!(old && windowUsable(old) && !windowUsable(w))) cam.windows.set(w.ts, w);
      }
      if (inOrder.length) {
        const d = o.data;
        const base = scheduledMeasurement({ measurementId: d.measurementId, placeTitle: d.placeTitle, placeId: d.placeId, days: d.days, from: d.from, to: d.to, asOf: d.asOf });
        o.data = measurementFromWindows(base, [...cam.windows.values()], upload.demo || (!!o.camera && d.demo));
        o.camera = cam;
      }
      return { accepted: inOrder.length, skipped: upload.windows.length - inOrder.length, status: liveStatus(o.data, nowMs) };
    },

    async orderMeasurement(sessionId, req) {
      placeOrThrow(req.placeId);
      const title = buildPlace(world, req.placeId, "coffee", "ru")!.title;
      const measurementId = randomUUID();
      ordered.set(measurementId, {
        sessionId,
        data: scheduledMeasurement({
          measurementId, placeTitle: title, placeId: req.placeId, days: req.days, from: req.startDate,
          to: addDays(req.startDate, req.days - 1), asOf: now().toISOString().slice(0, 10),
        }),
      });
      return { measurementId, status: "scheduled" };
    },

    async getMeasurement(id, lang = "ru", sessionId) {
      return renderMeasurement(measurementData(id, sessionId), lang);
    },

    async listMeasurements(sessionId): Promise<MeasurementsListResponse> {
      const demo = demoById.get(fx.measurementDemoEvos.measurementId)!;
      const own = [...ordered.values()].filter((o) => o.sessionId === sessionId).map(({ data: m }) => m);
      return {
        items: [demo, ...own].map((m) => ({ measurementId: m.measurementId, placeTitle: m.placeTitle, ...(m.placeId ? { placeId: m.placeId } : {}), day: m.from, days: m.days, status: liveStatus(m, now().getTime()) })),
      };
    },

    async listPlaces(sessionId, lang = "ru") {
      return [...(savedPlaces.get(sessionId)?.values() ?? [])].flatMap(({ teaser, format }) => {
        const p = buildPlace(world, teaser.placeId, format, lang);
        return p ? [{ ...teaser, title: p.title, score: p.score, areaLine: p.areaLine, lat: p.lat, lon: p.lon }] : [];
      });
    },

    async startPassport(sessionId, req) {
      const passportId = randomUUID();
      const shareToken = newShareToken();
      const hasPoint = req.lat !== undefined && req.lon !== undefined;
      const placeId = hasPoint && passportFacts(world, req.lat!, req.lon!) ? pointPlaceId(req.lat!, req.lon!) : `pp-${randomUUID()}`; // не из passportId: placeId публичный
      passports.set(passportId, {
        passportId, title: req.address, areaM2: req.areaM2, freeFrom: req.freeFrom,
        lat: hasPoint ? req.lat! : null, lon: hasPoint ? req.lon! : null, shareToken, ownerId: "landlord", sessionId, placeId,
        landlordSourceAsOf: now().toISOString().slice(0, 10), requests: [],
      });
      return { passportId, placeId, shareToken };
    },

    async getPassport(id, lang = "ru", sessionId) {
      const p = passports.get(id);
      if (!p || (sessionId !== undefined && ((p.sessionId ?? DEMO_SESSION_ID) !== sessionId || sessionId === DEMO_SESSION_ID))) throw new DataError("not_found", `passport ${id} not found`);
      return renderPassport(p, lang);
    },

    async getPublicPassport(token, lang = "ru") {
      const p = [...passports.values()].find((x) => x.shareToken === token);
      if (!p) throw new DataError("not_found", `passport token ${token} not found`);
      const { requests: _requests, passportId: _id, ...pub } = renderPassport(p, lang);
      return pub;
    },
  };
}
