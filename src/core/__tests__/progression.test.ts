import { describe, expect, it } from "vitest";
import type { PerformedSet } from "../progression";
import { lastPerformance, nextTarget, roundToStep } from "../progression";

const set = (weight: number, reps: number, rpe: number): PerformedSet => ({
  exerciseId: "bb-bench-press",
  weight,
  reps,
  rpe,
  date: "2026-10-20",
});

describe("roundToStep", () => {
  it("округляет до шага 2,5", () => {
    expect(roundToStep(102.5, 2.5)).toBe(102.5);
    expect(roundToStep(103, 2.5)).toBe(102.5);
    expect(roundToStep(103.8, 2.5)).toBe(105);
  });

  it("нулевой шаг — обычное округление", () => {
    expect(roundToStep(41.6, 0)).toBe(42);
  });
});

describe("nextTarget", () => {
  const base = { equipment: "barbell" as const, repLow: 6, repHigh: 10 };

  it("первый раз — вес подбирает пользователь", () => {
    const target = nextTarget({ ...base, lastSets: [] });
    expect(target.weight).toBeNull();
    expect(target.repTarget).toBe(10);
  });

  it("верх диапазона при RPE 8 → +2,5 %", () => {
    const target = nextTarget({ ...base, lastSets: [set(100, 10, 8), set(100, 10, 8)] });
    expect(target.weight).toBe(102.5);
    expect(target.repTarget).toBe(6);
  });

  it("отказной подход (RPE 10) → вес не растёт", () => {
    const target = nextTarget({ ...base, lastSets: [set(100, 10, 10)] });
    expect(target.weight).toBe(100);
  });

  it("недобор повторов → вес тот же, цель +1 повтор", () => {
    const target = nextTarget({ ...base, lastSets: [set(100, 7, 8)] });
    expect(target.weight).toBe(100);
    expect(target.repTarget).toBe(8);
  });

  it("два промаха подряд → шаг назад 5 %", () => {
    const target = nextTarget({ ...base, lastSets: [set(100, 5, 9)], missedSessions: 2 });
    expect(target.weight).toBe(95);
  });

  it("для гантелей шаг 1 кг", () => {
    const target = nextTarget({
      equipment: "dumbbell",
      repLow: 10,
      repHigh: 15,
      lastSets: [set(20, 15, 7)],
    });
    expect(target.weight).toBe(21);
  });
});

describe("lastPerformance", () => {
  const on = (date: string, weight: number, reps: number): PerformedSet => ({
    ...set(weight, reps, 8),
    date,
  });

  it("пустая история — null", () => {
    expect(lastPerformance([], "bb-bench-press")).toBeNull();
  });

  it("берёт самый свежий день и лучший подход в нём", () => {
    const result = lastPerformance(
      [
        on("2026-10-13", 100, 10),
        on("2026-10-20", 82.5, 5),
        on("2026-10-20", 85, 5),
        on("2026-10-20", 80, 5),
      ],
      "bb-bench-press",
    );
    expect(result).toEqual({ date: "2026-10-20", weight: 85, reps: 5, sets: 3 });
  });

  it("лучший подход — по тоннажу, а не по весу", () => {
    const result = lastPerformance(
      [on("2026-10-20", 100, 3), on("2026-10-20", 60, 12)],
      "bb-bench-press",
    );
    expect(result?.weight).toBe(60);
    expect(result?.reps).toBe(12);
  });

  it("чужие упражнения и мусорные записи не мешают", () => {
    const result = lastPerformance(
      [
        { ...on("2026-10-27", 90, 5), exerciseId: "bb-squat" },
        on("2026-10-20", Number.NaN, 8),
        on("2026-10-20", 80, 0),
        on("2026-10-20", -5, 8),
        on("2026-10-20", 75, 8),
      ],
      "bb-bench-press",
    );
    expect(result).toEqual({ date: "2026-10-20", weight: 75, reps: 8, sets: 1 });
  });

  it("свой вес (0 кг) — законная запись", () => {
    const result = lastPerformance(
      [{ ...on("2026-10-20", 0, 12), exerciseId: "pull-up" }],
      "pull-up",
    );
    expect(result?.weight).toBe(0);
    expect(result?.reps).toBe(12);
  });
});
