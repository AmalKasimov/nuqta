// Единственное место для «сейчас»: DEMO_NOW (ISO) фиксирует время демо.
export function now(env: Record<string, string | undefined> = process.env): Date {
  return env.DEMO_NOW ? new Date(env.DEMO_NOW) : new Date();
}

/** Настоящие часы для таймеров и лимитов (DEMO_NOW их не двигает: иначе окно лимита никогда не истечёт). */
export function wallClockMs(): number {
  return Date.now();
}
