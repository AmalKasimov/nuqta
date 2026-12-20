// Снапшот ставок аренды $/м² (docs/12 §2) для бейджа «дороже / дешевле района» — без нового скрапинга OLX.
// Вход: data/raw/derived/points.json, ключ rent (OLX, категория 11, Ташкент, выгрузка из data/raw/olx_rent/<дата>.json.gz;
// цены уже в $ — суммы переведены при ingest по курсу из того же сырого снапшота, scripts/ingest/derive.ts).
// Район объявления = район ячейки грида 500 м, в которую оно попадает. Фильтры и статистика — @nuqta/places (rent.ts).
// Запуск: pnpm tsx scripts/rent-snapshot.ts. Повторяемо: те же входы дают тот же файл.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RENT_SNAPSHOT_FILE, buildRentSnapshot } from "../packages/places/src/rent";
import { findDataDir, loadWorld } from "../packages/places/src/node";
import { latestSnapshot } from "./ingest/lib";
import type { DerivedPoints } from "./ingest/derive";

const dataDir = findDataDir();
const points = JSON.parse(readFileSync(join(dataDir, "raw/derived/points.json"), "utf8")) as DerivedPoints;
const raw = latestSnapshot("olx_rent");
const rawMeta = raw ? (JSON.parse(raw.text) as { fetchedAt?: string; uzsPerUsd?: number | null }) : {};
const snapshotDate = points.asOf.rent;
if (RENT_SNAPSHOT_FILE !== `rent_snapshot_${snapshotDate}.json`) {
  throw new Error(`points.json rent asOf ${snapshotDate} ≠ ${RENT_SNAPSHOT_FILE}: update RENT_SNAPSHOT_FILE in packages/places/src/rent.ts`);
}

const snap = buildRentSnapshot(loadWorld(dataDir), points.rent, {
  fetchedAt: rawMeta.fetchedAt ?? `${snapshotDate}T00:00:00.000Z`,
  usdRate: rawMeta.uzsPerUsd ?? null,
  snapshotDate,
});
const out = join(dataDir, RENT_SNAPSHOT_FILE);
writeFileSync(out, JSON.stringify(snap, null, 1) + "\n");
console.log(`wrote ${out}: ${snap.listings.length} of ${points.rent.length} listings, city median $${snap.city.medianUsdM2}/m2`);
for (const [d, s] of Object.entries(snap.districts)) console.log(`  ${d.padEnd(14)} n=${String(s.n).padStart(4)} median=${s.medianUsdM2} p25=${s.p25} p75=${s.p75}`);
