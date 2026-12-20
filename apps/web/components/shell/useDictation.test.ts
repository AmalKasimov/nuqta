import { describe, expect, it } from "vitest";
import { dictationError } from "./useDictation";

describe("dictationError", () => {
  it("permission problems → denied (show how to allow the mic)", () => {
    expect(dictationError("not-allowed")).toBe("denied");
    expect(dictationError("service-not-allowed")).toBe("denied");
    expect(dictationError("audio-capture")).toBe("denied");
  });
  it("user stop / silence → no message; other errors → failed", () => {
    expect(dictationError("aborted")).toBeNull();
    expect(dictationError("no-speech")).toBeNull();
    expect(dictationError("network")).toBe("failed");
    expect(dictationError(undefined)).toBe("failed");
  });
});
