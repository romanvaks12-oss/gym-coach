import { describe, expect, it } from "vitest";
import type { Brief } from "../../types";
import { EXERCISES } from "../../domain/catalog";
import type { PerformedSet } from "../progression";
import {
  buildFocusedPlan,
  buildPlans,
  daysBetween,
  daysSinceExercise,
  daysSinceMuscle,
  restSecondsFor,
  weeklySets,
} from "../plan";
import { computeReadiness } from "../readiness";

const TODAY = "2026-10-25";

const brief = (overrides: Partial<Brief> = {}): Brief => ({
  sleep: 5,
  energy: 5,
  stress: 1,
  minutes: 60,
  soreness: {},
  ...overrides,
});

const set = (exerciseId: string, date: string): PerformedSet => ({
  exerciseId,
  weight: 60,
  reps: 8,
  rpe: 8,
  date,
});

describe("daysBetween", () => {
  it("считает разницу в днях", () => {
    expect(daysBetween("2026-10-20", TODAY)).toBe(5);
    expect(daysBetween(TODAY, TODAY)).toBe(0);
  });
});

describe("daysSinceMuscle / weeklySets", () => {
  const history = [set("bb-back-squat", "2026-10-23"), set("bb-back-squat", "2026-10-23")];

  it("возвращает дни с последней нагрузки группы", () => {
    expect(daysSinceMuscle(history, EXERCISES, "quads", TODAY)).toBe(2);
  });

  it("null, если группу не грузили", () => {
    expect(daysSinceMuscle(history, EXERCISES, "chest", TODAY)).toBeNull();
  });

  it("считает подходы за неделю", () => {
    expect(weeklySets(history, EXERCISES, "quads", TODAY)).toBe(2);
    expect(weeklySets(history, EXERCISES, "quads", "2026-11-25")).toBe(0);
  });
});

describe("buildPlans", () => {
  it("без истории собирает план по шаблону дня", () => {
    const readiness = computeReadiness(brief());
    const plans = buildPlans({
      brief: brief(),
      readiness,
      history: [],
      exercises: EXERCISES,
      todayIso: TODAY,
    });
    expect(plans.length).toBeGreaterThan(0);
    expect(["chest", "back", "legs"]).toContain(plans[0].dayType);
    expect(plans[0].items.length).toBeGreaterThanOrEqual(4);
    expect(plans[0].items.length).toBeLessThanOrEqual(6);
  });

  it("не ставит упражнения на заблокированную группу", () => {
    const sore = brief({ soreness: { chest: 9, shoulders: 9 } });
    const readiness = computeReadiness(sore);
    const plans = buildPlans({
      brief: sore,
      readiness,
      history: [],
      exercises: EXERCISES,
      todayIso: TODAY,
    });
    const chestIds = new Set(
      EXERCISES.filter((e) => e.primaryMuscle === "chest" || e.primaryMuscle === "shoulders").map(
        (e) => e.id,
      ),
    );
    for (const plan of plans) {
      for (const item of plan.items) {
        expect(chestIds.has(item.exerciseId)).toBe(false);
      }
    }
  });

  it("низкая готовность → один вариант и меньше подходов", () => {
    const tired = brief({ sleep: 1, energy: 1, stress: 5, soreness: { quads: 8 } });
    const readiness = computeReadiness(tired);
    const plans = buildPlans({
      brief: tired,
      readiness,
      history: [],
      exercises: EXERCISES,
      todayIso: TODAY,
    });
    expect(plans).toHaveLength(1);
    const totalSets = plans[0].items.reduce((sum, item) => sum + item.sets, 0);
    expect(totalSets).toBeLessThanOrEqual(plans[0].items.length * 3);
  });

  it("30 минут → максимум 4 упражнения", () => {
    const short = brief({ minutes: 30 });
    const plans = buildPlans({
      brief: short,
      readiness: computeReadiness(short),
      history: [],
      exercises: EXERCISES,
      todayIso: TODAY,
    });
    expect(plans[0].items.length).toBeLessThanOrEqual(4);
  });

  it("день из планировщика идёт первым, если восстановление позволяет", () => {
    const readiness = computeReadiness(brief());
    const plans = buildPlans({
      brief: brief(),
      readiness,
      history: [],
      exercises: EXERCISES,
      todayIso: TODAY,
      preferredDayType: "legs",
    });
    expect(plans[0].dayType).toBe("legs");
  });

  it("запланированный день не перебивает запрет по болезненности", () => {
    const sore = brief({ soreness: { quads: 9, hamstrings: 9, glutes: 9, calves: 9 } });
    const plans = buildPlans({
      brief: sore,
      readiness: computeReadiness(sore),
      history: [],
      exercises: EXERCISES,
      todayIso: TODAY,
      preferredDayType: "legs",
    });
    for (const plan of plans) expect(plan.dayType).not.toBe("legs");
  });

  it("вес берётся из истории по двойной прогрессии", () => {
    const history = [
      set("bb-bench-press", "2026-10-22"),
      set("bb-bench-press", "2026-10-22"),
    ];
    const plans = buildPlans({
      brief: brief(),
      readiness: computeReadiness(brief()),
      history,
      exercises: EXERCISES,
      todayIso: TODAY,
    });
    const bench = plans[0].items.find((i) => i.exerciseId === "bb-bench-press");
    if (bench) {
      expect(bench.weight).toBe(60);
      expect(bench.reason.length).toBeGreaterThan(0);
    }
  });

  it("спина вчера — упражнений на спину и широчайшие сегодня нет", () => {
    const yesterday = "2026-10-24";
    const history = [
      set("bb-row", yesterday),
      set("bodyweight-pull-up", yesterday),
      set("machine-lat-pulldown", yesterday),
    ];
    const plans = buildPlans({
      brief: brief(),
      readiness: computeReadiness(brief()),
      history,
      exercises: EXERCISES,
      todayIso: TODAY,
    });
    expect(plans.length).toBeGreaterThan(0);
    for (const plan of plans) {
      for (const item of plan.items) {
        const ex = EXERCISES.find((e) => e.id === item.exerciseId)!;
        expect(["back", "lats"]).not.toContain(ex.primaryMuscle);
      }
    }
  });

  it("после дня груди предлагает спину первой", () => {
    const history = [set("bb-bench-press", "2026-10-23"), set("bb-row", "2026-10-23")];
    const plans = buildPlans({
      brief: brief(),
      readiness: computeReadiness(brief()),
      history,
      exercises: EXERCISES,
      todayIso: TODAY,
      lastDayType: "chest",
    });
    expect(plans[0].dayType).toBe("back");
  });

  it("подтягивания: 2–3 повтора и не больше 3 подходов", () => {
    const custom = EXERCISES.filter((e) =>
      [
        "bodyweight-pull-up",
        "bb-bench-press",
        "bb-overhead-press",
        "bb-curl",
        "cable-triceps-pushdown",
        "bodyweight-plank",
      ].includes(e.id),
    );
    const history = [
      { ...set("bodyweight-pull-up", "2026-10-22"), reps: 2, weight: 0 },
      set("bb-bench-press", "2026-10-22"),
    ];
    const plans = buildPlans({
      brief: brief(),
      readiness: computeReadiness(brief()),
      history,
      exercises: custom,
      todayIso: TODAY,
      preferredDayType: "back",
    });
    const pullUp = plans[0].items.find((i) => i.exerciseId === "bodyweight-pull-up");
    expect(pullUp).toBeDefined();
    expect(pullUp!.sets).toBeLessThanOrEqual(3);
    expect(pullUp!.repLow).toBeGreaterThanOrEqual(2);
    expect(pullUp!.repHigh).toBeLessThanOrEqual(4);
    expect(pullUp!.usesBodyweight).toBe(true);
  });
});

describe("buildFocusedPlan", () => {
  const musclesOf = (plan: { items: { exerciseId: string }[] }) =>
    new Set(
      plan.items.map((item) => EXERCISES.find((e) => e.id === item.exerciseId)!.primaryMuscle),
    );

  const build = (b: Brief) =>
    buildFocusedPlan({
      focus: b.focus ?? [],
      brief: b,
      readiness: computeReadiness(b),
      history: [],
      exercises: EXERCISES,
      todayIso: TODAY,
    });

  it("собирает ровно выбранные группы, а не готовый шаблон", () => {
    const b = brief({ focus: ["shoulders", "biceps"], soreness: { chest: 5, quads: 5 } });
    const plans = build(b);
    expect(plans).toHaveLength(1);
    expect(plans[0].dayType).toBe("custom");
    const muscles = musclesOf(plans[0]);
    expect(muscles.size).toBeGreaterThan(0);
    for (const muscle of muscles) {
      expect(["shoulders", "biceps"]).toContain(muscle);
    }
  });

  it("больная группа не попадает в план, даже если её выбрали", () => {
    const b = brief({ focus: ["shoulders", "biceps"], soreness: { shoulders: 8 } });
    const muscles = musclesOf(build(b)[0]);
    expect(muscles.has("shoulders")).toBe(false);
    expect(muscles.has("biceps")).toBe(true);
  });

  it("если болят все выбранные — плана нет", () => {
    const b = brief({ focus: ["shoulders", "biceps"], soreness: { shoulders: 9, biceps: 9 } });
    expect(build(b)).toEqual([]);
  });

  it("болезненность 4–6 режет подходы именно этой группы", () => {
    const healthy = brief({ focus: ["shoulders", "biceps"] });
    const sore = brief({ focus: ["shoulders", "biceps"], soreness: { biceps: 5 } });
    const setsOf = (b: Brief, muscle: string) => {
      const plan = build(b)[0];
      return plan.items
        .filter((item) => EXERCISES.find((e) => e.id === item.exerciseId)!.primaryMuscle === muscle)
        .reduce((sum, item) => sum + item.sets, 0);
    };
    expect(setsOf(sore, "biceps")).toBeLessThan(setsOf(healthy, "biceps"));
    expect(setsOf(sore, "shoulders")).toBe(setsOf(healthy, "shoulders"));
  });

  it("30 минут — не больше четырёх упражнений", () => {
    const b = brief({
      minutes: 30,
      focus: ["chest", "back", "shoulders", "biceps", "triceps"],
    });
    expect(build(b)[0].items.length).toBeLessThanOrEqual(4);
  });

  it("каждой выбранной группе достаётся хотя бы одно упражнение", () => {
    const b = brief({ minutes: 90, focus: ["shoulders", "biceps", "core"] });
    const muscles = musclesOf(build(b)[0]);
    expect(muscles.has("shoulders")).toBe(true);
    expect(muscles.has("biceps")).toBe(true);
    expect(muscles.has("core")).toBe(true);
  });
});

describe("ротация упражнений и отдых", () => {
  const focused = (focus: Brief["focus"], history: PerformedSet[]) => {
    const b = brief({ focus, minutes: 60 });
    return buildFocusedPlan({
      focus: focus ?? [],
      brief: b,
      readiness: computeReadiness(b),
      history,
      exercises: EXERCISES,
      todayIso: TODAY,
    })[0];
  };

  it("daysSinceExercise: 999 — не делали ни разу", () => {
    expect(daysSinceExercise([], "bb-bench-press", TODAY)).toBe(999);
    expect(daysSinceExercise([set("bb-bench-press", "2026-10-23")], "bb-bench-press", TODAY)).toBe(2);
  });

  it("недавнее упражнение уступает тому, чего давно не было", () => {
    const plan = focused(["chest"], [set("bb-bench-press", "2026-10-22")]);
    expect(plan.items[0].exerciseId).not.toBe("bb-bench-press");
  });

  it("порядок групп чередуется по давности", () => {
    const plan = focused(
      ["shoulders", "biceps"],
      [set("bb-overhead-press", "2026-10-24"), set("bb-curl", "2026-10-19")],
    );
    const firstMuscle = EXERCISES.find((e) => e.id === plan.items[0].exerciseId)!.primaryMuscle;
    expect(firstMuscle).toBe("biceps");
  });

  it("отдых по умолчанию зависит от движения", () => {
    const squat = EXERCISES.find((e) => e.pattern === "squat")!;
    const isolation = EXERCISES.find((e) => e.pattern === "isolation")!;
    const timed = EXERCISES.find((e) => e.measure === "time")!;
    expect(restSecondsFor(squat)).toBe(150);
    expect(restSecondsFor(isolation)).toBe(60);
    expect(restSecondsFor(timed)).toBe(60);
  });
});
