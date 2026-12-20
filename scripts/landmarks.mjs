// Ориентиры Ташкента для карты: метро, телебашня, вокзалы, аэропорт, крупные ТЦ, базары, парки и площади.
// Источник — OpenStreetMap (Overpass, ODbL). Снапшот: data/landmarks_tashkent.json; карта читает public/data/landmarks.json.
//   node scripts/landmarks.mjs            # скачать заново
//   node scripts/landmarks.mjs --from f   # пересобрать из сохранённого ответа Overpass
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BOX = "41.18,69.1,41.42,69.45";
const MIRRORS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

const QUERY = `[out:json][timeout:90];(
node["station"="subway"](${BOX});
nwr["shop"="mall"]["name"](${BOX});
nwr["man_made"="tower"]["tower:type"="communication"]["name"](${BOX});
nwr["railway"="station"]["station"!="subway"]["name"](${BOX});
nwr["amenity"="marketplace"]["name"](${BOX});
nwr["aeroway"="aerodrome"]["name"](${BOX});
nwr["leisure"~"^(park|stadium)$"]["name"](${BOX});
nwr["place"="square"]["name"](${BOX});
nwr["tourism"~"^(attraction|theme_park|museum)$"]["name"](${BOX});
nwr["amenity"="place_of_worship"]["building"~"mosque|cathedral|yes"]["name"](${BOX});
);out center tags;`;

/** Крупные места вне метро и ТЦ — по названию (OSM знает тысячи «базарчиков» и скверов; на карте нужны известные всем). */
const PICK = [
  { kind: "tower", re: /телебашн/i },
  { kind: "airport", re: /Международный Аэропорт «Ташкент»|xalqaro aeroporti/i },
  { kind: "rail", re: /^(Ташкент-Пассажирский|Ташкент-Южный|Toshkent-Yo'lovchi|Toshkent-Janubiy)$/i },
  { kind: "bazaar", re: /^(Chorsu bozor|Oloy Bozori|Mirobod bozori|Yunusobod dehqon bozori|Qo'yliq oziq-ovqat bozori|Farhod bozori|Chilonzor buyum savdo kompleksi|Beshyogʻoch|Abu-Saxiy chinni bozor|Parkent Bozori)$/i },
  { kind: "park", re: /^(Amir Temur xiyoboni|Сквер Амира Темура|Magic City|Ташкент Сити Парк|Tashkent City Park|Navro‘z bog‘i|Yapon bog‘i|Ботанический сад|Botanika bog‘i|Tashkentland|Toshkentlend|Ankhor|Anhor|Alisher Navoiy nomidagi Milliy bog‘|Национальный парк|Yangi O‘zbekiston bog‘i|Парк Новый Узбекистан|Gafur Gulom)/i },
  { kind: "square", re: /^(Mustaqillik maydoni|Площадь Независимости|Amir Temur maydoni|Hazrati Imom)/i },
  { kind: "sight", re: /(Hazrati Imom|Хазрати Имам|Minor|Минор|Kukeldash|Кукельдаш|Teleminora|Humo Arena|Хумо Арена|Bunyodkor|Бунёдкор|Pakhtakor|Пахтакор|Milliy stadion)/i },
];

const kindOf = (t) => {
  if (t.station === "subway") return "metro";
  if (t.shop === "mall") return "mall";
  const name = `${t.name ?? ""} ${t["name:ru"] ?? ""}`;
  return PICK.find((p) => p.re.test(t.name ?? "") || p.re.test(t["name:ru"] ?? "") || p.re.test(name))?.kind;
};

const dist = (a, b) => Math.hypot((a.lon - b.lon) * 111_320 * Math.cos((a.lat * Math.PI) / 180), (a.lat - b.lat) * 111_320);
/** Кавычки в OSM часто непарные («ТЦ "Чиланзар») — убираем все; латинские двойники в кириллице («Юнyc») — меняем. */
const LOOKALIKE = { a: "а", c: "с", e: "е", o: "о", p: "р", x: "х", y: "у", A: "А", C: "С", E: "Е", O: "О", P: "Р", X: "Х", B: "В", H: "Н", K: "К", M: "М", T: "Т" };
const clean = (s) => {
  if (!s) return s;
  let v = s.replace(/["«»“”]/g, "").replace(/\s+/g, " ").trim();
  const cyr = (v.match(/[а-яё]/gi) ?? []).length, lat = (v.match(/[a-z]/gi) ?? []).length;
  if (cyr > lat * 3) v = v.replace(/[a-zA-Z]/g, (ch) => LOOKALIKE[ch] ?? ch);
  return v.charAt(0).toUpperCase() + v.slice(1);
};

async function fetchOverpass() {
  for (const url of MIRRORS) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(url, { method: "POST", body: new URLSearchParams({ data: QUERY }), headers: { "user-agent": "nuqta-hackathon/0.1" } }).catch(() => null);
      const text = res?.ok ? await res.text() : "";
      if (text.startsWith("{")) return JSON.parse(text);
      await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
    }
  }
  throw new Error("Overpass недоступен");
}

const from = process.argv.indexOf("--from");
const raw = from > 0 ? JSON.parse(readFileSync(process.argv[from + 1], "utf8")) : await fetchOverpass();

const out = [];
for (const e of raw.elements) {
  const t = e.tags ?? {};
  const kind = kindOf(t);
  if (!kind) continue;
  const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
  if (lat == null || lon == null) continue;
  // ru: name:ru, иначе name; uz: name:uz, иначе латинское name, иначе ru.
  const ru = clean(t["name:ru"] ?? t.name);
  const latin = /[a-z]/i.test(t.name ?? "") ? t.name : undefined;
  const uz = clean(t["name:uz"] ?? latin ?? ru);
  if (!ru) continue;
  const p = { id: `${e.type}/${e.id}`, kind, ru: ru.replace(/^метро\s+/i, ""), uz: uz.replace(/\s+metro(si)?$/i, ""), lat: +lat.toFixed(6), lon: +lon.toFixed(6) };
  // Один объект OSM часто нарисован дважды (вход и здание, две платформы пересадки): одно имя в 400 м — одна точка.
  if (out.some((q) => q.kind === p.kind && q.ru.toLowerCase() === p.ru.toLowerCase() && dist(q, p) < 400)) continue;
  // Ансамбль и мечеть в нём, два названия одного стадиона: достопримечательность в 300 м от другой — та же.
  if ((p.kind === "sight" || p.kind === "square") && out.some((q) => (q.kind === "sight" || q.kind === "square") && dist(q, p) < 300)) continue;
  out.push(p);
}
out.sort((a, b) => a.kind.localeCompare(b.kind) || a.ru.localeCompare(b.ru, "ru"));

const date = new Date().toISOString().slice(0, 10);
const snapshot = { source: "OpenStreetMap (Overpass API), ODbL", fetchedAt: date, bbox: BOX, count: out.length, landmarks: out };
writeFileSync(join(ROOT, "data/landmarks_tashkent.json"), JSON.stringify(snapshot, null, 1) + "\n");
const pub = join(ROOT, "apps/web/public/data/landmarks.json");
mkdirSync(dirname(pub), { recursive: true });
writeFileSync(pub, JSON.stringify({ source: snapshot.source, fetchedAt: date, landmarks: out }));
const by = out.reduce((m, p) => ((m[p.kind] = (m[p.kind] ?? 0) + 1), m), {});
console.log(out.length, by);
