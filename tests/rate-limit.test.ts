import { expect, it } from "vitest";
import { allow } from "../lib/rate-limit";

it("한 시간에 10번까지만 된다", () => {
  for (let i = 0; i < 10; i++) expect(allow("a", i)).toBe(true);
  expect(allow("a", 10)).toBe(false);
  expect(allow("b", 10)).toBe(true);
  expect(allow("a", 3_600_000)).toBe(true);
});
