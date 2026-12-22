import { describe, expect, it } from "vitest";
import { validateNewRequest } from "../lib/validate";

const valid = { title: "Fix login page", priority: 2, skill: "ui", effortPoints: 3 };

const errorsFor = (input: unknown) => {
  const result = validateNewRequest(input);
  return result.ok ? {} : result.errors;
};

describe("validateNewRequest", () => {
  it("accepts a valid request and trims the title", () => {
    expect(validateNewRequest({ ...valid, title: "  Fix login page  " })).toEqual({ ok: true, value: valid });
  });

  it("ignores client-supplied id / createdAt", () => {
    const result = validateNewRequest({ ...valid, id: "R1", createdAt: "2000-01-01" });
    expect(result).toEqual({ ok: true, value: valid });
  });

  it("rejects bodies that aren't objects", () => {
    for (const body of [null, "text", 42, [valid]]) {
      expect(errorsFor(body)).toHaveProperty("body");
    }
  });

  it("enforces the 3-120 character title rule", () => {
    expect(errorsFor({ ...valid, title: "ab" })).toHaveProperty("title");
    expect(errorsFor({ ...valid, title: "   abc   " })).not.toHaveProperty("title");
    expect(errorsFor({ ...valid, title: "x".repeat(120) })).not.toHaveProperty("title");
    expect(errorsFor({ ...valid, title: "x".repeat(121) })).toHaveProperty("title");
    expect(errorsFor({ ...valid, title: "      " })).toHaveProperty("title");
    expect(errorsFor({ ...valid, title: 123 })).toHaveProperty("title");
  });

  it("only allows priority 1, 2 or 3", () => {
    for (const priority of [0, 4, 1.5, "1", null]) {
      expect(errorsFor({ ...valid, priority })).toHaveProperty("priority");
    }
  });

  it("only allows the known skills", () => {
    for (const skill of ["frontend", "API", "", undefined]) {
      expect(errorsFor({ ...valid, skill })).toHaveProperty("skill");
    }
  });

  it("only allows whole-number effort from 1 to 5", () => {
    for (const effortPoints of [0, 6, 2.5, "3", -1]) {
      expect(errorsFor({ ...valid, effortPoints })).toHaveProperty("effortPoints");
    }
    expect(errorsFor({ ...valid, effortPoints: 5 })).toEqual({});
  });

  it("reports every bad field at once", () => {
    expect(Object.keys(errorsFor({}))).toEqual(["title", "priority", "skill", "effortPoints"]);
  });
});
