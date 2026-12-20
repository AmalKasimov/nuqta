export type ClassValue = string | false | null | undefined;

/** Собирает className из частей, пропуская пустые. */
export function cx(...parts: ClassValue[]): string {
  let out = "";
  for (const p of parts) if (p) out = out ? `${out} ${p}` : p;
  return out;
}
