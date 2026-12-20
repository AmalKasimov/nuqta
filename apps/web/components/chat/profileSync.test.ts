import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadProfile, saveProfile } from "@/lib/app/profile";
import { rememberFormat, seedSlotsFromProfile } from "./profileSync";

// node-окружение: минимальный window с localStorage и событиями.
const store = new Map<string, string>();
vi.stubGlobal("window", Object.assign(new EventTarget(), {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  },
}));

describe("profileSync", () => {
  beforeEach(() => store.clear());
  it("seeds format from profile into a fresh pick chat", () => {
    saveProfile({ format: "pharmacy" });
    expect(seedSlotsFromProfile({ mode: "pick" })).toEqual({ mode: "pick", format: "pharmacy" });
  });
  it("does not seed landlord mode or override a known format", () => {
    saveProfile({ format: "pharmacy" });
    expect(seedSlotsFromProfile({ mode: "landlord" })).toEqual({ mode: "landlord" });
    expect(seedSlotsFromProfile({ mode: "pick", format: "coffee" }).format).toBe("coffee");
  });
  it("remembers interview format only when profile has none", () => {
    rememberFormat({ format: "lavash" });
    expect(loadProfile().format).toBe("lavash");
    rememberFormat({ format: "coffee" });
    expect(loadProfile().format).toBe("lavash");
  });
  it("drops empty fields and ignores broken storage", () => {
    saveProfile({ name: "Дилноза", occupation: "" });
    expect(loadProfile()).toEqual({ name: "Дилноза" });
    window.localStorage.setItem("nq_profile", "{bad");
    expect(loadProfile()).toEqual({});
  });
});
