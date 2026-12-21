// Рисование кадра: картинка → скрытые лица и номера → рамки. Линию счёта рисует Stage поверх. Скрытие идёт до рамок и не отключается (docs/13 §1).
import { groupOf, type Detection, type Frame, type Track } from "./types";

export type Palette = { person: string; vehicle: string; onColor: string };
export type DrawOptions = { together: readonly [number, number][]; boxes: boolean; hot: ReadonlySet<number>; label: (t: Track) => string; palette: Palette };

let tiny: HTMLCanvasElement | null = null;
/** Мозаика: участок ужимается до нескольких пикселей и растягивается обратно. */
function mosaic(ctx: CanvasRenderingContext2D, f: Frame, x: number, y: number, w: number, h: number) {
  if (w < 3 || h < 3) return;
  tiny ??= document.createElement("canvas");
  tiny.width = 5;
  tiny.height = 5;
  tiny.getContext("2d")!.drawImage(f.image, x, y, w, h, 0, 0, 5, 5);
  ctx.drawImage(tiny, 0, 0, 5, 5, x, y, w, h);
}

/** Области, где бывает лицо (верх рамки человека) и номер (низ рамки машины), в долях кадра. */
export function hiddenArea(t: Detection) {
  if (t.kind === "person") {
    // Человек обрезан снизу кадром (близко к камере): голова занимает больше рамки.
    const share = t.y + t.h > 0.97 ? 0.5 : 0.24;
    return { x: t.x, y: Math.max(0, t.y - t.h * 0.02), w: t.w, h: t.h * share };
  }
  if (t.kind === "bike") return null;
  return { x: t.x + t.w * 0.05, y: t.y + t.h * 0.5, w: t.w * 0.9, h: t.h * 0.45 };
}

export function drawFrame(ctx: CanvasRenderingContext2D, f: Frame, o: DrawOptions) {
  const { width: W, height: H } = f;
  ctx.drawImage(f.image, 0, 0, W, H);
  for (const t of [...f.found, ...f.tracks]) {
    const a = hiddenArea(t);
    if (a) mosaic(ctx, f, a.x * W, a.y * H, a.w * W, a.h * H);
  }
  const u = Math.max(W, H) / 960; // толщина и шрифт не зависят от размера кадра
  if (!o.boxes) return;
  ctx.font = `600 ${13 * u}px system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  // Кто идёт вместе — соединены чертой у ног.
  const byId = new Map(f.tracks.map((t) => [t.id, t]));
  ctx.strokeStyle = o.palette.person;
  ctx.lineWidth = 4 * u;
  for (const [i, j] of o.together) {
    const a = byId.get(i), b = byId.get(j);
    if (!a || !b) continue;
    ctx.beginPath();
    ctx.moveTo((a.x + a.w / 2) * W, (a.y + a.h) * H);
    ctx.lineTo((b.x + b.w / 2) * W, (b.y + b.h) * H);
    ctx.stroke();
  }
  for (const t of f.tracks) {
    const color = groupOf(t.kind) === "person" ? o.palette.person : o.palette.vehicle;
    const x = t.x * W, y = t.y * H, w = t.w * W, h = t.h * H;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2 * u;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 5 * u);
    if (o.hot.has(t.id)) {
      ctx.globalAlpha = 0.35;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.stroke();
    const text = o.label(t);
    if (w < 26 * u) continue; // мелкие рамки вдали — без подписи
    const tw = ctx.measureText(text).width + 10 * u, th = 18 * u;
    const ty = y > th ? y - th : y;
    ctx.beginPath();
    ctx.roundRect(x, ty, tw, th, 4 * u);
    ctx.fill();
    ctx.fillStyle = o.palette.onColor;
    ctx.fillText(text, x + 5 * u, ty + th / 2);
  }
}
