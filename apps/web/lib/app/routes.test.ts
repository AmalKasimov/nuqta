import { describe, expect, it } from "vitest";
import { routes } from "./routes";

describe("routes.thread", () => {
  it("puts format into query when known", () => {
    expect(routes.thread("t1", { placeId: "cell-C01400", format: "coffee" })).toBe("/t/t1?placeId=cell-C01400&format=coffee");
  });
  it("omits format when unknown", () => {
    expect(routes.thread("t1", { placeId: "p", measurementId: "m" })).toBe("/t/t1?placeId=p&measurementId=m");
  });
});
