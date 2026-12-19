// Единственное место для «сейчас»: DEMO_NOW (ISO) фиксирует время демо.
export function now(env: Record<string, string | undefined> = process.env): Date {
  return env.DEMO_NOW ? new Date(env.DEMO_NOW) : new Date();
}
