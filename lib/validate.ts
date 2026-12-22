import { SKILLS, type Skill } from "./assign";

export type NewRequest = {
  title: string;
  priority: 1 | 2 | 3;
  skill: Skill;
  effortPoints: number;
};

export type ValidationResult =
  | { ok: true; value: NewRequest }
  | { ok: false; errors: Record<string, string> };

// Used by both the API route and the form, so the rules only live in one place.
export function validateNewRequest(input: unknown): ValidationResult {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, errors: { body: "Request body must be a JSON object" } };
  }
  const body = input as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < 3 || title.length > 120) {
    errors.title = "Title must be 3-120 characters";
  }

  const priority = body.priority;
  if (priority !== 1 && priority !== 2 && priority !== 3) {
    errors.priority = "Priority must be 1, 2 or 3";
  }

  const skill = body.skill;
  if (typeof skill !== "string" || !(SKILLS as readonly string[]).includes(skill)) {
    errors.skill = `Skill must be one of: ${SKILLS.join(", ")}`;
  }

  const effort = body.effortPoints;
  if (!Number.isInteger(effort) || (effort as number) < 1 || (effort as number) > 5) {
    errors.effortPoints = "Effort must be a whole number from 1 to 5";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      title,
      priority: priority as 1 | 2 | 3,
      skill: skill as Skill,
      effortPoints: effort as number,
    },
  };
}
