import { salesBotOn, weekdaysOnly } from "@/lib/flags";
// Adapter DATA_SOURCE=supabase by docs/07 section C. Same shapes as fixtures.ts; every result goes through a contract schema.
// Places, shortlists, compare and passport facts are computed from open data by @nuqta/places (same as fixtures);
// the database keeps what users create: requests, shortlists, measurements (language-neutral data), passports, chat.
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  MeasurementDetail, MeasurementsListResponse, OrderMeasurementResponse, PassportDetail, PlaceTeaser, PublicPassport,
  Format, ShortlistResponse, StartPassportResponse, type CameraWindow, type Lang,
} from "@nuqta/contracts";
import { DEMO_ORG_ID_DEFAULT, DEMO_SESSION_ID as DEMO_SESSION } from "@nuqta/db";
import * as fx from "@nuqta/fixtures";
import {
  addDays, measureOptions, salesOptions, renderMeasurement, scheduledMeasurement, syntheticMeasurement,
  liveStatus, measurementFromWindows, windowInOrder, windowUsable, type MeasurementData,
} from "@nuqta/measure";
import { buildCompare, buildPlace, buildShortlist, passportFacts, pointPlaceId, resolvePlace } from "@nuqta/places";
import { now } from "../clock";
import { DataError } from "./errors";
import { newShareToken } from "./share-token";
import type { DataSource } from "./types";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- untyped PostgREST rows, validated by contract schemas

export function createSupabaseClient(env: Record<string, string | undefined> = process.env): SupabaseClient {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  // Server-only: RLS has no anon policies for writes or child tables, so the anon key cannot work. Service role is required.
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new DataError("not_configured", "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for DATA_SOURCE=supabase");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const SESSION_RE = /^[A-Za-z0-9_-]{1,128}$/;
function session(id: string): string {
  if (!SESSION_RE.test(id)) throw new DataError("bad_request", "x-session-id must match [A-Za-z0-9_-]{1,128}");
  // Демо-сессия зарезервирована: её данные только на чтение для всех (аудит M2).
  if (id === DEMO_SESSION) throw new DataError("bad_request", "reserved session id");
  return id;
}

const demoOrg = () => process.env.DEMO_ORG_ID || DEMO_ORG_ID_DEFAULT;

function check<T>(res: { data: T | null; error: { message: string } | null }): T | null {
  if (res.error) throw new Error(`supabase: ${res.error.message}`);
  return res.data;
}


const isoWindow = (ts: string) => new Date(ts).toISOString().replace(".000Z", "Z");

export function createSupabaseSource(client: SupabaseClient = createSupabaseClient()): DataSource {
  const db = client;
  const world = fx.world;
  const today = () => now().toISOString().slice(0, 10);

  /** Builder places get an addresses row on first use (FK target for shortlists and measurements). */
  const addressRow = (placeId: string) => {
    if (!resolvePlace(world, placeId)) throw new DataError("not_found", `place ${placeId} not found`);
    const d = buildPlace(world, placeId, "coffee", "ru")!;
    // cell_id stays null: FK to grid_cells, which the cloud demo DB does not hold.
    return { id: placeId, org_id: demoOrg(), title: d.title, address: d.address, district: d.district, lat: d.lat, lon: d.lon, verdict: d.verdict };
  };
  /** Builder places get addresses rows on first use (FK target for shortlists and measurements), one round trip. */
  async function ensureAddresses(placeIds: string[]): Promise<string[]> {
    const rows = placeIds.map(addressRow);
    check(await db.from("addresses").upsert(rows, { onConflict: "id", ignoreDuplicates: true }));
    return rows.map((r) => r.title);
  }

  async function measurementRow(id: string): Promise<Row> {
    const m = check<Row>(await db.from("measurements").select("*, addresses(title)").eq("id", id).maybeSingle());
    if (!m) throw new DataError("not_found", `measurement ${id} not found`);
    return m;
  }

  async function loadMeasurement(id: string, lang: Lang = "ru", sessionId?: string): Promise<MeasurementDetail> {
    const m = await measurementRow(id);
    if (sessionId !== undefined && m.session_id !== sessionId && m.session_id !== DEMO_SESSION) {
      throw new DataError("not_found", `measurement ${id} not found for this session`);
    }
    if (m.data) {
      const data = m.data as MeasurementData;
      return MeasurementDetail.parse(renderMeasurement({ ...data, status: liveStatus(data, now().getTime()), placeId: m.address_id }, lang));
    }
    const report = check<Row>(await db.from("reports").select("snapshot").eq("type", "measurement").eq("ref_id", id).maybeSingle());
    if (report) return MeasurementDetail.parse(report.snapshot);
    // Legacy row without data: same shape as a scheduled order, no invented numbers.
    return MeasurementDetail.parse(renderMeasurement(scheduledMeasurement({
      measurementId: m.id, placeTitle: m.addresses.title, placeId: m.address_id, days: m.days, from: m.starts_on, to: m.ends_on, asOf: m.starts_on,
    }), lang));
  }

  /** PostgREST отдаёт не больше 1000 строк за раз, а у месячного замера их десятки тысяч: читаем страницами по ключу. */
  async function allRows(table: string, columns: string, id: string, order: string[]): Promise<Row[]> {
    const out: Row[] = [];
    for (let from = 0; ; from += 1000) {
      let q = db.from(table).select(columns).eq("measurement_id", id);
      for (const c of order) q = q.order(c);
      const page = check<Row[]>((await q.range(from, from + 999)) as { data: Row[] | null; error: { message: string } | null }) ?? [];
      out.push(...page);
      if (page.length < 1000) return out;
    }
  }

  /** Все принятые окна замера из таблиц docs/07 §B3. Окно без строки качества — недописанное, его нет. */
  async function cameraWindows(id: string): Promise<CameraWindow[]> {
    const [quality, counts, people, cars] = await Promise.all([
      allRows("measurement_quality_15m", "ts_15m, camera_ok, frames_processed_pct, fps", id, ["ts_15m", "camera_id"]),
      allRows("agg_15m", "line_or_zone_id, ts_15m, class, direction, count, dwell_p50, dwell_p90", id, ["ts_15m", "camera_id", "line_or_zone_id", "class", "direction"]),
      allRows("agg_people_15m", "ts_15m, age_band, gender, count", id, ["ts_15m", "age_band", "gender"]),
      allRows("agg_cars_15m", "ts_15m, make_model, parked_or_passing, count", id, ["ts_15m", "make_model", "parked_or_passing"]),
    ]);
    const byTs = new Map<number, CameraWindow>(quality.map((r) => [Date.parse(r.ts_15m), {
      // camera_ok в базе уже учитывает долю покрытия окна (putCameraWindows).
      ts: isoWindow(r.ts_15m), cameraOk: r.camera_ok, coveredPct: 100, framesPct: Number(r.frames_processed_pct ?? 0), fps: Number(r.fps ?? 0), counts: [], people: [], cars: [],
    }]));
    for (const r of counts) byTs.get(Date.parse(r.ts_15m))?.counts.push({ id: r.line_or_zone_id, class: r.class, direction: r.direction, count: r.count, dwellP50: r.dwell_p50 === null ? null : Number(r.dwell_p50), dwellP90: r.dwell_p90 === null ? null : Number(r.dwell_p90) });
    for (const r of people) byTs.get(Date.parse(r.ts_15m))?.people.push({ ageBand: r.age_band, gender: r.gender, count: r.count });
    for (const r of cars) byTs.get(Date.parse(r.ts_15m))?.cars.push({ model: r.make_model, state: r.parked_or_passing, count: r.count });
    return [...byTs.values()];
  }

  async function loadPassport(column: "id" | "token", value: string, lang: Lang, sessionId?: string) {
    const p = check<Row>(await db.from("passports").select("*, tenant_requests(*)").eq(column, value).maybeSingle());
    if (!p || (sessionId !== undefined && (p.session_id !== sessionId || sessionId === DEMO_SESSION))) throw new DataError("not_found", `passport ${value} not found`);
    const record: fx.PassportRecord = fx.PassportRecord.parse({
      passportId: p.id, title: p.title, areaM2: Number(p.area_m2), freeFrom: p.free_from,
      lat: p.lat ?? null, lon: p.lon ?? null, shareToken: p.token, ownerId: p.owner_id ?? "landlord", sessionId: p.session_id, placeId: p.address_id,
      ...(p.measurement_id ? { measurementId: p.measurement_id } : {}),
      landlordSourceAsOf: p.landlord_as_of ?? String(p.created_at ?? today()).slice(0, 10),
      requests: (p.tenant_requests as Row[]).map((r) => ({ id: r.id, format: r.format, date: r.requested_on, status: r.status })),
    });
    const measurement = record.measurementId ? await loadMeasurement(record.measurementId, lang) : undefined;
    return { ...fx.renderPassport(record, lang), ...(measurement ? { measurement } : {}) };
  }

  return {
    kind: "supabase",

    async findShortlist(sessionId, req, lang = "ru") {
      const built = buildShortlist(world, req, lang);
      if (!built) throw new DataError("not_found", "fewer than 3 scored places match this request");
      // Ids made here so independent writes go in parallel (3 round trips to the cloud DB instead of 6+).
      const requestId = randomUUID();
      const shortlistId = randomUUID();
      const [req1] = await Promise.all([
        db.from("requests").insert({
          id: requestId, org_id: demoOrg(), session_id: session(sessionId), format: req.format, districts: req.districts ?? null,
          rent_max_usd: req.rentMaxUsd ?? null, near: req.near ?? null,
        }),
        ensureAddresses(built.places.map((p) => p.placeId)),
      ]);
      check(req1);
      check(await db.from("shortlists").insert({ id: shortlistId, org_id: demoOrg(), request_id: requestId, session_id: sessionId }));
      check(await db.from("shortlist_items").insert(built.places.map((p) => ({ shortlist_id: shortlistId, n: p.n, address_id: p.placeId, score: p.score, reason: p.reason }))));
      return ShortlistResponse.parse({
        requestId, shortlistId, places: built.places, map: built.map, ...(built.relaxed ? { relaxed: built.relaxed } : {}),
      });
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
      if (!resolvePlace(world, placeId)) throw new DataError("not_found", `place ${placeId} not found`);
      return { options: salesBotOn() ? salesOptions(lang) : measureOptions(lang) };
    },

    async orderMeasurement(sessionId, req) {
      const title = (await ensureAddresses([req.placeId]))[0]!;
      const measurementId = randomUUID();
      const to = addDays(req.startDate, req.days - 1);
      const data = scheduledMeasurement({ measurementId, placeTitle: title, days: req.days, from: req.startDate, to, asOf: today() });
      check(await db.from("measurements").insert({
        id: measurementId, org_id: demoOrg(), session_id: session(sessionId), address_id: req.placeId, days: req.days,
        starts_on: req.startDate, ends_on: to, status: "scheduled", data,
      }));
      return OrderMeasurementResponse.parse({ measurementId, status: "scheduled" });
    },

    async simulateMeasurement(sessionId, id, lang = "ru") {
      const m = await measurementRow(id);
      if (m.session_id !== session(sessionId) || m.session_id === DEMO_SESSION) throw new DataError("not_found", `measurement ${id} not found for this session`);
      // Камера уже считает: синтетика не должна затереть настоящие данные.
      if ((m.data as MeasurementData | null)?.camera) throw new DataError("bad_request", `measurement ${id} has camera data`);
      const data = weekdaysOnly(syntheticMeasurement({ measurementId: m.id, placeTitle: m.addresses.title, days: m.days, from: m.starts_on }));
      check(await db.from("measurements").update({ data, status: "done", demo: true, calibration: data.calibration }).eq("id", id));
      return MeasurementDetail.parse(renderMeasurement({ ...data, placeId: m.address_id }, lang));
    },

    async assertOwnMeasurement(sessionId, id) {
      const m = await measurementRow(id);
      if (m.session_id !== session(sessionId)) throw new DataError("not_found", `measurement ${id} not found for this session`);
    },

    async putCameraWindows(id, upload) {
      const m = await measurementRow(id);
      if (m.session_id === DEMO_SESSION) throw new DataError("not_found", `measurement ${id} is read-only`);
      const nowMs = now().getTime();
      const old = m.data as MeasurementData | null;
      const inOrder = [...new Map(upload.windows.filter((w) => windowInOrder(w.ts, { from: m.starts_on, to: m.ends_on }, nowMs)).map((w) => [w.ts, w])).values()];
      const skipped = upload.windows.filter((w) => !windowInOrder(w.ts, { from: m.starts_on, to: m.ends_on }, nowMs)).length;
      if (!inOrder.length) return { accepted: 0, skipped, status: old ? liveStatus(old, nowMs) : m.status };

      const other = check<Row>(await db.from("measurement_quality_15m").select("camera_id").eq("measurement_id", id).neq("camera_id", upload.cameraId).limit(1).maybeSingle());
      if (other) throw new DataError("bad_request", `measurement ${id} already has camera ${other.camera_id}`);
      const base = { ...scheduledMeasurement({ measurementId: id, placeTitle: m.addresses.title, placeId: m.address_id, days: m.days, from: m.starts_on, to: m.ends_on, asOf: m.starts_on }), cameraId: upload.cameraId };
      // Замер закрепляется за первой камерой одним условным update: две, начавшие одновременно, обе прошли бы проверку выше.
      if (old?.cameraId !== upload.cameraId) {
        const claimed = check<Row[]>(await db.from("measurements").update({ data: { ...(old ?? base), cameraId: upload.cameraId } }).eq("id", id).is("data->>cameraId", null).select("id")) ?? [];
        const owner = claimed.length ? upload.cameraId : ((await measurementRow(id)).data as MeasurementData | null)?.cameraId;
        if (owner !== upload.cameraId) throw new DataError("bad_request", `measurement ${id} already has camera ${owner}`);
      }
      const stored = check<Row[]>(await db.from("measurement_quality_15m").select("ts_15m").eq("measurement_id", id).eq("camera_ok", true).in("ts_15m", inOrder.map((w) => w.ts))) ?? [];
      const good = new Set(stored.map((r) => isoWindow(r.ts_15m)));
      // Камера перезапустилась посреди окна: огрызок не затирает уже принятое полное окно.
      const write = inOrder.filter((w) => windowUsable(w) || !good.has(w.ts));
      if (write.length) {
        const key = { measurement_id: id };
        const ts = write.map((w) => w.ts);
        // Строка качества уходит первой и пишется последней: оборвалось на середине — окна нет, камера пришлёт его снова.
        for (const t of ["measurement_quality_15m", "agg_15m", "agg_people_15m", "agg_cars_15m"]) check(await db.from(t).delete().eq("measurement_id", id).in("ts_15m", ts));
        const counts = write.flatMap((w) => w.counts.map((c) => ({ ...key, camera_id: upload.cameraId, line_or_zone_id: c.id, ts_15m: w.ts, class: c.class, direction: c.direction, count: c.count, dwell_p50: c.dwellP50, dwell_p90: c.dwellP90 })));
        const people = write.flatMap((w) => w.people.map((p) => ({ ...key, ts_15m: w.ts, age_band: p.ageBand, gender: p.gender, count: p.count })));
        const cars = write.flatMap((w) => w.cars.map((c) => ({ ...key, ts_15m: w.ts, make_model: c.model, parked_or_passing: c.state, count: c.count })));
        if (counts.length) check(await db.from("agg_15m").upsert(counts));
        if (people.length) check(await db.from("agg_people_15m").upsert(people));
        if (cars.length) check(await db.from("agg_cars_15m").upsert(cars));
        check(await db.from("measurement_quality_15m").upsert(write.map((w) => ({ ...key, camera_id: upload.cameraId, ts_15m: w.ts, fps: w.fps, frames_processed_pct: w.framesPct, camera_ok: windowUsable(w) }))));
      }
      const data = measurementFromWindows(base, await cameraWindows(id), upload.demo || (!!old?.camera && old.demo));
      const status = liveStatus(data, nowMs);
      check(await db.from("measurements").update({ data, status, demo: data.demo, calibration: null }).eq("id", id));
      return { accepted: inOrder.length, skipped, status };
    },

    getMeasurement: (id, lang, sessionId) => loadMeasurement(id, lang, sessionId),

    async listMeasurements(sessionId) {
      const rows = check<Row[]>(await db.from("measurements").select("id, days, starts_on, ends_on, status, camera:data->camera, demo, created_at, session_id, address_id, addresses(title)")
        .or(`session_id.eq.${session(sessionId)},and(demo.eq.true,session_id.eq.${DEMO_SESSION})`).order("created_at", { ascending: true })) ?? [];
      const demo = rows.filter((r) => r.session_id !== sessionId && r.id === fx.measurementDemoEvos.measurementId);
      const own = rows.filter((r) => r.session_id === sessionId);
      return MeasurementsListResponse.parse({
        items: [...demo, ...own].map((r) => ({ measurementId: r.id, placeTitle: r.addresses.title, placeId: r.address_id, day: r.starts_on, days: r.days, status: liveStatus({ status: r.status, to: r.ends_on, ...(r.camera ? { camera: r.camera } : {}) }, now().getTime()) })),
      });
    },

    // Сохранённые места шорт-листов. Оценка, заголовок и район — из текущего построителя (buildPlace под формат запроса),
    // а не из shortlist_items.score: веса и данные с тех пор могли поменяться (QA 20.12, «Мои места» со старыми числами).
    async listPlaces(sessionId, lang = "ru") {
      const lists = check<Row[]>(await db.from("shortlists").select("created_at, requests(format), shortlist_items(n, reason, address_id)")
        .eq("session_id", session(sessionId)).order("created_at", { ascending: false })) ?? [];
      const seen = new Map<string, PlaceTeaser>();
      for (const l of lists) {
        const format = Format.safeParse((l.requests as Row | null)?.format).data ?? "coffee";
        for (const it of l.shortlist_items as Row[]) {
          if (seen.has(it.address_id)) continue;
          const p = buildPlace(world, it.address_id, format, lang);
          if (!p) continue;
          seen.set(it.address_id, PlaceTeaser.parse({
            placeId: it.address_id, n: it.n, title: p.title, score: p.score, reason: it.reason, lat: p.lat, lon: p.lon, areaLine: p.areaLine,
          }));
        }
      }
      return [...seen.values()];
    },

    async startPassport(sessionId, req) {
      const hasPoint = req.lat !== undefined && req.lon !== undefined && passportFacts(world, req.lat, req.lon) !== null;
      const addressId = hasPoint ? pointPlaceId(req.lat!, req.lon!) : randomUUID();
      check(await db.from("addresses").upsert({
        id: addressId, org_id: demoOrg(), title: req.address, address: req.address, ...(hasPoint ? { lat: req.lat, lon: req.lon } : {}),
      }, { onConflict: "id", ignoreDuplicates: true }));
      const freeFromDate = /^\d{4}-\d{2}-\d{2}$/.test(req.freeFrom) ? req.freeFrom : null;
      const premise = check<Row>(await db.from("premises").insert({ address_id: addressId, area_m2: req.areaM2, free_from: freeFromDate }).select("id").single())!;
      const shareToken = newShareToken();
      const p = check<Row>(await db.from("passports").insert({
        org_id: demoOrg(), session_id: session(sessionId), address_id: addressId, premise_id: premise.id, token: shareToken,
        title: req.address, area_m2: req.areaM2, free_from: req.freeFrom, landlord_as_of: today(),
        ...(hasPoint ? { lat: req.lat, lon: req.lon } : {}),
      }).select("id").single())!;
      return StartPassportResponse.parse({ passportId: p.id, placeId: addressId, shareToken });
    },

    async getPassport(id, lang = "ru", sessionId) {
      return PassportDetail.parse(await loadPassport("id", id, lang, sessionId));
    },

    async getPublicPassport(token, lang = "ru") {
      const { requests: _requests, passportId: _id, ...pub } = await loadPassport("token", token, lang);
      return PublicPassport.parse(pub);
    },
  };
}

// ---- map layers (GET /api/map/*), same output as the fixtures loader in app/api/map/_lib ----

export async function fetchGridFromDb(format: Format, client: SupabaseClient = createSupabaseClient()) {
  return check<unknown>(await client.rpc("map_grid", { fmt: format }));
}

export async function fetchDistrictsFromDb(format: Format, client: SupabaseClient = createSupabaseClient()) {
  return check<unknown>(await client.rpc("map_districts", { fmt: format }));
}
