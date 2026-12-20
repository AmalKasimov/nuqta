/** Полный адрес места: первая строка — адрес или ориентир из API, вторая — areaLine из API («р-н Чиланзар, Ташкент»). */
export function placeAddress(p: { title: string; address?: string; areaLine?: string }) {
  return {
    line1: p.address && p.address.trim() ? p.address : p.title,
    line2: p.areaLine ?? null,
  };
}
