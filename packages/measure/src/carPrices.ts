// Во сколько раз машина дороже Cobalt и индекс дохода по составу машин. Цены собраны 25.12.2026 из открытых источников:
// это цены объявлений и прайсов, а не сделок. Новую делили на новый Cobalt, подержанную — на подержанный из того же источника,
// а где его там нет (Kursiv) — на медиану Zamin. «Malibu» без поколения — так зовёт services/cv — считаем как Malibu 2.
const CAR_PRICES: Record<string, number> = {
  // подержанная, медиана; 20.12.2026: https://zamin.uz/en/auto/230561-from-matiz-to-malibu-new-used-car-prices-in-uzbekistan.html
  Matiz: 0.35, "Nexia 2": 0.49, Damas: 0.62, Spark: 0.64, "Nexia 3": 0.83, Cobalt: 1, Gentra: 1.05, "Malibu 1": 1.14, Onix: 1.18, Tracker: 1.43, "Malibu 2": 2.03, Malibu: 2.03,
  // подержанная, рынок Сергели; 07.08.2026; примерная: https://uz.kursiv.media/2026-08-07/byd-kia-i-chevrolet-s-probegom-chto-mozhno-kupit-na-sergeli-ot-110-mln-sumov/
  "Captiva 1": 0.86, "Kia Sonet": 1.17, "BYD Seagull": 1.25, "Kia K3": 1.41, Monza: 1.45, "Captiva 5": 1.52, "BYD Chazor": 1.95, "Kia Sportage": 2.97,
  // подержанная, средний пробег; 06.2025; старая: https://www.gazeta.uz/ru/2025/07/11/auto/
  "BYD E2": 1.32, "Kia Seltos": 1.96, "BYD Song Plus EV": 2.1, "BYD Song Plus DM-i": 2.13, Equinox: 2.51,
  // новая, от; 25.12.2026: https://chevrolet.uz
  Labo: 0.64, "Damas Move": 0.92, Traverse: 5.44, Tahoe: 10.02,
  // новая, от; 25.12.2026: https://gwm.com.uz/
  "Haval M6": 1.71, "Haval Jolion": 1.92, "Haval H6": 2.26, "Haval H9": 3.66,
  // новая, от; 25.12.2026: https://hyundai.uz/
  "Hyundai Sonata": 3.07, "Hyundai Staria": 4.78, "Hyundai Santa Fe": 5.06, "Hyundai Palisade": 6.5,
  // новая, от; 25.12.2026: https://cheryauto.uz/
  "Chery Arrizo 6 Pro": 1.37, "Chery Tiggo 7 Pro": 2.12, "Chery Tiggo 8 Pro Max": 2.68,
  // новая, от; 14.10.2025; старая: https://rg.ru/2025/10/14/namnogo-deshevle-chem-v-rossii-v-uzbekistane-nachalis-prodazhi-li-auto.html
  "Li Auto L6": 3.89, "Li Auto L7": 5.13, "Li Auto L9": 6.15,
  // подержанная, средний пробег; 01.2025; старая: https://nova24.uz/auto/v-uzbekistane-podesheveli-otechestvennye-ljuksovye-avtomobili-i-inomarki-ceny/
  "Hyundai Elantra": 1.75, "Hyundai Tucson": 2.62,
  // новая, от; 20.09.2026: https://uz.kursiv.media/2026-09-20/cobalt-v-kazahstane-i-uzbekistane/
  "Jetour X70": 1.96, "Changan CS55 Plus": 2.05,
  // подержанная, средняя; 07.12.2026: https://uza.uz/en/posts/how-uzbekistans-car-market-is-changing-chinese-brands-prices-and-demand_954169
  "BYD Yuan Up": 2.21, "BYD Han": 3.56,
  // подержанная, средний пробег; 02.2025; старая: https://kun.uz/en/news/2025/03/18/uzbekistans-secondary-car-market-sees-price-drops
  "Kia K5": 2.27, "Kia Sorento": 3.29,
};

/** Дороже трёх Cobalt считаем как три: иначе один Tahoe весит как десять машин. */
const MAX_PRICE = 3;
/** Цена должна быть известна хотя бы у стольких узнанных машин. */
const MIN_PRICED = 0.9;

/** null — цен не хватает: считать остальные машины «как Cobalt» нельзя. */
export function incomeIndexOf(cars: readonly { model: string; share: number }[]): number | null {
  let sum = 0, priced = 0, all = 0;
  for (const c of cars) {
    all += c.share;
    const price = CAR_PRICES[c.model];
    if (price === undefined) continue;
    priced += c.share;
    sum += c.share * Math.min(price, MAX_PRICE);
  }
  return priced && priced >= all * MIN_PRICED ? Math.round((sum / priced) * 100) / 100 : null;
}
