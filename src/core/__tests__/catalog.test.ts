import { expect, it } from "vitest";
import { EXERCISES, filterExercises, byId } from "../../domain/catalog";
import { buildPlanItem } from "../plan";

it("keeps unique IDs and finds machine variants under common names", () => {
  expect(new Set(EXERCISES.map(ex => ex.id)).size).toBe(EXERCISES.length);
  for (const query of ["жим плеч", "плечевой жим", "жим на плечи в тренажере"]) {
    expect(filterExercises({ query, muscle: "shoulders" }).map(ex => ex.id)).toContain("machine-shoulder-press");
  }
  expect(filterExercises({ query: "задняя дельта", muscle: "shoulders" }).map(ex => ex.id)).toContain("machine-reverse-fly");
  expect(filterExercises({ query: "обратная бабочка", muscle: "chest" })).toHaveLength(0);
});

it("uses the previous machine load independently of other presses", () => {
  const exercise = byId("machine-shoulder-press")!;
  const history = [{ date: "2026-12-30", exerciseId: exercise.id, weight: 25, reps: 8, rpe: 8 }];
  const item = buildPlanItem({ exercise, history, volumeMultiplier: 1 });
  expect(item.weight).toBe(25);
  expect(item.sets).toBe(4);
});
