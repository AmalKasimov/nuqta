// Adapter DATA_SOURCE=supabase by docs/07 section C. Same shapes as fixtures.ts; every result goes through a contract schema.
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  CompareResponse, MeasureOptionsResponse, MeasurementDetail, MeasurementsListResponse, OrderMeasurementResponse,
  PassportDetail, PlaceDetail, PlaceTeaser, PublicPassport, ShortlistResponse, StartPassportResponse,
  type Fact, type Format,
} from "@nuqta/contracts";
import { DEMO_ORG_ID_DEFAULT } from "@nuqta/db";
import { SCORE_SOURCE, measureOptions as fxMeasureOptions } from "@nuqta/fixtures";
import { DataError } from "./errors";
import type { DataSource } from "./types";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- untyped PostgREST rows, validated by contract schemas

const PIN_PAD_DEG = 0.005;
const PRICE_LABEL = fxMeasureOptions[0]!.price.label;
const CAMERA_HOURS = 17; // 07:00..23:00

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
  return id;
}

const demoOrg = () => process.env.DEMO_ORG_ID || DEMO_ORG_ID_DEFAULT;

function check<T>(res: { data: T | null; error: { message: string } | null }): T | null {
  if (res.error) throw new Error(`supabase: ${res.error.message}`);
  return res.data;
}

const addDays = (isoDay: string, days: number): string => {
  const [y, m, d] = isoDay.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
};

export function createSupabaseSource(client: SupabaseClient = createSupabaseClient()): DataSource {
  const db = client;

  async function loadPlace(id: string, format?: Format): Promise<PlaceDetail> {
    const a = check<Row>(await db.from("addresses").select("*, address_scores(*), address_sections(*)").eq("id", id).maybeSingle());
    const scores: Row[] = a?.address_scores ?? [];
    if (!a || scores.length === 0) throw new DataError("not_found", `place ${id} not found`);
    const chosen = format ? scores.find((s) => s.format === format) : (scores.find((s) => s.format === "coffee") ?? scores[0]);
    if (!chosen) throw new DataError("not_found", `no ${format} score for ${id}`);
    const sections = [...(a.address_sections as Row[])].sort((x, y) => x.sort - y.sort);
    // Only the static demo measurement is linked (as in fixtures); a session's own orders are not exposed to other sessions.
    const ms = check<Row[]>(await db.from("measurements").select("id, status").eq("address_id", id).eq("demo", true).order("created_at", { ascending: false }).limit(1));
    return PlaceDetail.parse({
      placeId: a.id, title: a.title, address: a.address, district: a.district, lat: a.lat, lon: a.lon, cellId: a.cell_id,
      score: Number(chosen.score), verdict: a.verdict, components: chosen.components,
      sections: sections.map((s) => ({ key: s.key, title: s.title, facts: s.facts, ...(s.list ? { list: s.list } : {}) })),
      formats: scores.map((s) => ({ format: s.format, score: Number(s.score) })),
      ...(ms?.[0] ? { measurement: { measurementId: ms[0].id, status: ms[0].status } } : {}),
    });
  }

  async function loadMeasurement(id: string): Promise<MeasurementDetail> {
    const m = check<Row>(await db.from("measurements").select("*, addresses(title), lines_zones(id, label, kind)").eq("id", id).maybeSingle());
    if (!m) throw new DataError("not_found", `measurement ${id} not found`);
    const report = check<Row>(await db.from("reports").select("snapshot").eq("type", "measurement").eq("ref_id", id).maybeSingle());
    if (report) return MeasurementDetail.parse(report.snapshot);
    // No snapshot yet (scheduled / running): same shape, no numbers, hours marked as no data.
    const noHours = Array.from({ length: CAMERA_HOURS }, () => null);
    return MeasurementDetail.parse({
      measurementId: m.id, placeTitle: m.addresses.title, days: m.days, from: m.starts_on, to: m.ends_on, status: m.status, demo: m.demo,
      calibration: m.calibration ?? null,
      hourly: { weekday: noHours, weekend: noHours },
      kpis: [], cars: [], audience: [], womenShare: null,
      incomeIndex: { label: "income_index", value: "n/a", source: { id: "nuqta-measurement-pending", name: "Measurement not completed", asOf: m.starts_on } },
      zones: (m.lines_zones as Row[]).map((z) => ({ id: z.id, label: z.label, kind: z.kind })),
      quality: { hoursNoData: noHours.length * 2, cameraOkPct: 0 }, // every hour is "no data", not zero
    });
  }

  async function loadPassport(column: "id" | "token", value: string) {
    const p = check<Row>(await db.from("passports").select("*, tenant_requests(*)").eq(column, value).maybeSingle());
    if (!p) throw new DataError("not_found", `passport ${value} not found`);
    const done = check<Row[]>(await db.from("measurements").select("id").eq("address_id", p.address_id).eq("status", "done").order("created_at", { ascending: false }).limit(1));
    const measurement = done?.[0] ? await loadMeasurement(done[0].id) : undefined;
    return {
      passportId: p.id, title: p.title, areaM2: Number(p.area_m2), freeFrom: p.free_from, facts: p.facts, shareUrl: `/p/${p.token}`, formats: p.formats,
      requests: (p.tenant_requests as Row[]).map((r) => ({ id: r.id, format: r.format, date: r.requested_on, status: r.status })),
      ...(measurement ? { measurement } : {}),
    };
  }

  return {
    kind: "supabase",

    async findShortlist(sessionId, req) {
      const call = (rentMax: number | null) =>
        db.rpc("find_shortlist", {
          p_format: req.format, p_districts: req.districts ?? null,
          p_lat: req.near?.lat ?? null, p_lon: req.near?.lon ?? null, p_radius_m: req.near?.radiusM ?? null,
          p_rent_max: rentMax, p_limit: 4,
        });
      let rows = check<Row[]>(await call(req.rentMaxUsd ?? null)) ?? [];
      let relaxed: { rentMaxUsd: number; extraPlaces: number } | undefined;
      if (req.rentMaxUsd !== undefined && rows.length < 3) {
        const wider = check<Row[]>(await call(null)) ?? [];
        const rents = wider.map((r) => Number(r.rent_usd)).filter((n) => Number.isFinite(n) && n > 0);
        relaxed = { rentMaxUsd: rents.length ? Math.max(...rents) : req.rentMaxUsd, extraPlaces: wider.length - rows.length };
        rows = wider;
      }
      if (rows.length < 3) throw new DataError("not_found", "fewer than 3 places match the request");

      const request = check<Row>(await db.from("requests").insert({
        org_id: demoOrg(), session_id: session(sessionId), format: req.format, districts: req.districts ?? null,
        rent_max_usd: req.rentMaxUsd ?? null, near: req.near ?? null,
      }).select("id").single())!;
      const shortlist = check<Row>(await db.from("shortlists").insert({ org_id: demoOrg(), request_id: request.id, session_id: sessionId }).select("id").single())!;

      const places = rows.map((r, i) => ({
        placeId: r.address_id, n: i + 1, title: r.title, score: Number(r.score), reason: r.reason ?? r.top_label ?? r.title, lat: r.lat, lon: r.lon,
      }));
      check(await db.from("shortlist_items").insert(places.map((p) => ({ shortlist_id: shortlist.id, n: p.n, address_id: p.placeId, score: p.score, reason: p.reason }))));

      const lats = places.map((p) => p.lat), lons = places.map((p) => p.lon);
      return ShortlistResponse.parse({
        requestId: request.id, shortlistId: shortlist.id, places,
        map: {
          bbox: [Math.min(...lons) - PIN_PAD_DEG, Math.min(...lats) - PIN_PAD_DEG, Math.max(...lons) + PIN_PAD_DEG, Math.max(...lats) + PIN_PAD_DEG],
          pins: places.map((p) => ({ placeId: p.placeId, n: p.n, lat: p.lat, lon: p.lon })),
          cells: rows.filter((r) => r.cell_id).map((r) => ({ id: r.cell_id, score: Number(r.score) })),
        },
        ...(relaxed ? { relaxed } : {}),
      });
    },

    getPlace: loadPlace,

    async compare(ids, format = "coffee") {
      if (ids.length < 2) throw new DataError("bad_request", "compare needs at least 2 ids");
      const ps = await Promise.all(ids.map((id) => loadPlace(id)));
      const scoreFor = (p: PlaceDetail) => p.formats.find((f) => f.format === format)?.score;
      const keys = ps[0]!.components.map((c) => c.key);
      const rows = [
        {
          key: "score", label: "Скор",
          values: ps.map((p): Fact | null => {
            const s = scoreFor(p);
            return s === undefined ? null : { label: "Скор", value: s, source: SCORE_SOURCE };
          }),
        },
        ...keys.map((key) => ({
          key, label: ps[0]!.components.find((c) => c.key === key)!.label,
          values: ps.map((p): Fact | null => {
            const c = p.components.find((x) => x.key === key);
            return c ? { label: c.label, value: c.value, source: c.source } : null;
          }),
        })),
      ];
      const scores = ps.map((p) => scoreFor(p) ?? -1);
      return CompareResponse.parse({ rows, bestIndex: scores.indexOf(Math.max(...scores)) });
    },

    async getMeasureOptions(placeId) {
      const a = check<Row>(await db.from("addresses").select("id").eq("id", placeId).maybeSingle());
      if (!a) throw new DataError("not_found", `place ${placeId} not found`);
      const opts = check<Row[]>(await db.from("measure_options").select("days, label, gives, price_usd, price_source").order("days")) ?? [];
      return MeasureOptionsResponse.parse({
        options: opts.map((o) => ({
          days: o.days, label: o.label, gives: o.gives,
          price: { label: PRICE_LABEL, value: Number(o.price_usd), unit: "$", source: o.price_source },
        })),
      });
    },

    async simulateMeasurement() {
      // wave 2: заполнить заказ синтетикой из packages/measure (be-db)
      throw new DataError("not_configured", "simulateMeasurement is not implemented in supabase mode yet");
    },

    async orderMeasurement(sessionId, req) {
      const a = check<Row>(await db.from("addresses").select("id").eq("id", req.placeId).maybeSingle());
      if (!a) throw new DataError("not_found", `place ${req.placeId} not found`);
      const m = check<Row>(await db.from("measurements").insert({
        org_id: demoOrg(), session_id: session(sessionId), address_id: req.placeId, days: req.days,
        starts_on: req.startDate, ends_on: addDays(req.startDate, req.days - 1), status: "scheduled",
      }).select("id").single())!;
      return OrderMeasurementResponse.parse({ measurementId: m.id, status: "scheduled" });
    },

    getMeasurement: loadMeasurement,

    async listMeasurements(sessionId) {
      const rows = check<Row[]>(await db.from("measurements").select("id, days, starts_on, status, demo, created_at, addresses(title)")
        .or(`session_id.eq.${session(sessionId)},demo.eq.true`).order("created_at", { ascending: true })) ?? [];
      const sorted = [...rows.filter((r) => r.demo), ...rows.filter((r) => !r.demo)];
      return MeasurementsListResponse.parse({
        items: sorted.map((r) => ({ measurementId: r.id, placeTitle: r.addresses.title, day: r.starts_on, days: r.days, status: r.status })),
      });
    },

    async listPlaces(sessionId) {
      const lists = check<Row[]>(await db.from("shortlists").select("created_at, shortlist_items(n, score, reason, address_id, addresses(title, lat, lon))")
        .eq("session_id", session(sessionId)).order("created_at", { ascending: false })) ?? [];
      const seen = new Map<string, PlaceTeaser>();
      for (const l of lists) {
        for (const it of l.shortlist_items as Row[]) {
          if (seen.has(it.address_id)) continue;
          seen.set(it.address_id, PlaceTeaser.parse({
            placeId: it.address_id, n: it.n, title: it.addresses.title, score: Number(it.score), reason: it.reason, lat: it.addresses.lat, lon: it.addresses.lon,
          }));
        }
      }
      return [...seen.values()];
    },

    async startPassport(sessionId, req) {
      const address = check<Row>(await db.from("addresses").insert({ org_id: demoOrg(), title: req.address, address: req.address }).select("id").single())!;
      const freeFromDate = /^\d{4}-\d{2}-\d{2}$/.test(req.freeFrom) ? req.freeFrom : null;
      const premise = check<Row>(await db.from("premises").insert({ address_id: address.id, area_m2: req.areaM2, free_from: freeFromDate }).select("id").single())!;
      const shareToken = randomUUID().slice(0, 8);
      const p = check<Row>(await db.from("passports").insert({
        org_id: demoOrg(), session_id: session(sessionId), address_id: address.id, premise_id: premise.id, token: shareToken,
        title: req.address, area_m2: req.areaM2, free_from: req.freeFrom,
      }).select("id").single())!;
      return StartPassportResponse.parse({ passportId: p.id, placeId: address.id, shareToken });
    },

    async getPassport(id) {
      return PassportDetail.parse(await loadPassport("id", id));
    },

    async getPublicPassport(token) {
      return PublicPassport.parse(await loadPassport("token", token));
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
