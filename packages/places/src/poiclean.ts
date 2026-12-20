// Чистка точек Overture перед оценкой и карточкой (QA 20.12, п. 7). Один очищенный набор на всё: оценку, факты, ориентиры.
// Без импортов мира: чистая функция над [lat, lon, cat, name, conf].

/** Ниже этой уверенности Overture (0–1) точку не берём: по выборке это закрытые, дубли и мусорные названия. */
export const POI_MIN_CONF = 0.5;
/** Одно название в пределах этого расстояния — одна точка (дубли Overture из разных источников). */
export const POI_MERGE_M = 100;
/** «Куча» из разнородных точек: на одной координате ≥ 5 точек ≥ 3 разных категорий — адрес неизвестен (piles.ts — от 10 любых). */
export const MIXED_PILE_MIN = 5;
export const MIXED_PILE_CATS = 3;

export type RawPoi = { lat: number; lon: number; cat: string; name: string; conf: number };

/** Японская/китайская запись (タシュケント駅) — дубль точки на другом языке. */
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/u;

/** Переразметка категории по названию: Overture путает. Порядок важен — первое совпадение. */
const RECAT: { cats: readonly string[] | null; re: RegExp; to: string }[] = [
  // Аптечные сети с категорией «продукты» — аптеки.
  { cats: ["food_and_beverage_store", "convenience_store", "grocery_store"], re: /аптек|apteka|dorixona|pharm/iu, to: "pharmacy_and_drug_store" },
  // Торты, мороженое, шоколад, пекарни — не конкуренты лавашной/фастфуду.
  { cats: ["fast_food_restaurant", "casual_eatery"], re: /cake|торт|tort|мороже|ice ?cream|gelato|plombir|пломбир|chocolat|шокол|кондитер|dessert|десерт|bakery|пекар|donut|пончик|выпечк/iu, to: "dessert_shop" },
  // Компьютерные и игровые клубы, кальянные, цветы — не кофейни.
  { cats: ["cafe", "coffee_shop"], re: /game|игр|cyber|кибер|компьютерн|computer club|playstation|\bps ?\d|chill ?& ?play|\bmy club\b/iu, to: "arcade" },
  { cats: ["cafe", "coffee_shop"], re: /hookah|кальян|shisha|nargile|lounge/iu, to: "lounge" },
  { cats: ["cafe", "coffee_shop"], re: /цвет|flower|gulmarket|\bgul\b/iu, to: "flowers_and_gifts_store" },
  // Заводы и фабрики с категорией «офис» — не якоря спроса.
  { cats: ["corporate_or_business_office", "b2b_office_and_professional_service", "government_office", "professional_service", ""], re: /zavod|завод|factory|фабрик|industr(?:y|ies|ial)|\bplast|plast(?:ik|ics)?\b|полимер|boiler|бойлер|metal\b|steel/iu, to: "manufacturer" },
];
/** Не путать «Institute of Textile and Light Industry», «Chamber of Commerce and Industry»: учреждения, не заводы. */
const COFFEE = /coffee|кофе|qahva|espresso/iu;
const NOT_INDUSTRIAL = /institut|институт|chamber|палата|university|университет|клуб|club/iu;

export function recategorize(p: RawPoi): string {
  for (const r of RECAT) {
    if (r.cats && !r.cats.includes(p.cat)) continue;
    if (!r.re.test(p.name)) continue;
    if (r.to === "manufacturer" && NOT_INDUSTRIAL.test(p.name)) continue;
    // «Coffee & Lounge», «Coffee Club» — всё же кофейни.
    if ((p.cat === "cafe" || p.cat === "coffee_shop") && COFFEE.test(p.name)) continue;
    return r.to;
  }
  return p.cat;
}

const normName = (s: string) => s.toLowerCase().replace(/["'«»“”„`’ʻ]/g, "").replace(/[\s\-–—_.,]+/g, " ").trim();
const coordKey = (lat: number, lon: number) => `${lat.toFixed(5)},${lon.toFixed(5)}`;
const M_PER_DEG_LAT = 111_320;
function dist(a: RawPoi, b: RawPoi): number {
  const kx = M_PER_DEG_LAT * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot((b.lon - a.lon) * kx, (b.lat - a.lat) * M_PER_DEG_LAT);
}

export type CleanStats = { input: number; lowConf: number; cjk: number; mixedPiles: number; mixedPilePois: number; merged: number; recategorized: number; output: number };

/** Очистка: уверенность ≥ POI_MIN_CONF, без CJK-дублей, без разнородных куч, одноимённые в 100 м — одна точка (самая уверенная), категории по названию. */
export function cleanPois(input: readonly RawPoi[]): { pois: RawPoi[]; stats: CleanStats } {
  const stats: CleanStats = { input: input.length, lowConf: 0, cjk: 0, mixedPiles: 0, mixedPilePois: 0, merged: 0, recategorized: 0, output: 0 };
  // 1. Разнородные кучи считаем до остальных фильтров: это свойство координаты, а не точки.
  const atCoord = new Map<string, RawPoi[]>();
  for (const p of input) {
    const k = coordKey(p.lat, p.lon);
    const a = atCoord.get(k);
    if (a) a.push(p);
    else atCoord.set(k, [p]);
  }
  const mixed = new Set<string>();
  for (const [k, ps] of atCoord) {
    if (ps.length >= MIXED_PILE_MIN && new Set(ps.map((p) => p.cat)).size >= MIXED_PILE_CATS) {
      mixed.add(k);
      stats.mixedPiles += 1;
      stats.mixedPilePois += ps.length;
    }
  }
  const kept: RawPoi[] = [];
  for (const p of input) {
    if (mixed.has(coordKey(p.lat, p.lon))) continue;
    if (p.conf < POI_MIN_CONF) { stats.lowConf += 1; continue; }
    if (CJK.test(p.name)) { stats.cjk += 1; continue; }
    const cat = recategorize(p);
    if (cat !== p.cat) stats.recategorized += 1;
    kept.push(cat === p.cat ? p : { ...p, cat });
  }
  // 2. Одноимённые в 100 м: остаётся самая уверенная (при равенстве — первая по входу, детерминированно).
  const byName = new Map<string, number[]>();
  kept.forEach((p, i) => {
    const n = normName(p.name);
    if (!n) return;
    const a = byName.get(n);
    if (a) a.push(i);
    else byName.set(n, [i]);
  });
  const drop = new Set<number>();
  for (const idx of byName.values()) {
    if (idx.length < 2) continue;
    const order = [...idx].sort((a, b) => kept[b]!.conf - kept[a]!.conf || a - b);
    const winners: number[] = [];
    for (const i of order) {
      if (winners.some((w) => dist(kept[w]!, kept[i]!) <= POI_MERGE_M)) drop.add(i);
      else winners.push(i);
    }
  }
  stats.merged = drop.size;
  const pois = kept.filter((_, i) => !drop.has(i));
  stats.output = pois.length;
  return { pois, stats };
}
