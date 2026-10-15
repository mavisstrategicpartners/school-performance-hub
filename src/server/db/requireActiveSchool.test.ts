import { describe, expect, it } from "vitest";

import { ACTIVE_SCHOOL_REQUIRED, requireActiveSchool } from "./requireActiveSchool";

describe("requireActiveSchool", () => {
  it("throws when activeSchoolId is null", () => {
    expect(() => requireActiveSchool({ activeSchoolId: null })).toThrow(ACTIVE_SCHOOL_REQUIRED);
  });

  it("throws when activeSchoolId is undefined", () => {
    expect(() => requireActiveSchool({})).toThrow(ACTIVE_SCHOOL_REQUIRED);
  });

  it("throws when there is no session at all", () => {
    expect(() => requireActiveSchool(null)).toThrow(ACTIVE_SCHOOL_REQUIRED);
    expect(() => requireActiveSchool(undefined)).toThrow(ACTIVE_SCHOOL_REQUIRED);
  });

  it("returns the school id when present", () => {
    expect(requireActiveSchool({ activeSchoolId: "school_a" })).toBe("school_a");
  });
});
