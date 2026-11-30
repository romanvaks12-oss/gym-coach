import { describe, expect, it } from "vitest";
import {
  cardioTotals,
  cardioWeekly,
  formatDuration,
  formatPace,
  kindOf,
  paceSecPerKm,
  parseDuration,
  runTotals,
  swimDistanceKm,
} from "../run";

describe("kindOf", () => {
  it("старая запись без активности — это бег", () => {
    expect(kindOf({})).toBe("run");
    expect(kindOf({ activity: null })).toBe("run");
    expect(kindOf({ activity: "плавание" })).toBe("run");
  });

  it("известные виды сохраняются", () => {
    expect(kindOf({ activity: "swim" })).toBe("swim");
    expect(kindOf({ activity: "bike" })).toBe("bike");
  });
});

describe("cardioTotals", () => {
  const runs = [
    { distanceKm: 5, durationSec: 1500, activity: "run" as const },
    { distanceKm: 0.44, durationSec: 0, activity: "swim" as const },
    { distanceKm: 20, durationSec: 3600, activity: "bike" as const },
  ];

  it(" считает только свой вид", () => {
    expect(cardioTotals("swim", runs).count).toBe(1);
    expect(cardioTotals("run", runs).count).toBe(1);
  });

  it("плавание отдаёт метры и дорожки", () => {
    const swim = cardioTotals("swim", runs);
    expect(swim.meters).toBe(440);
    expect(swim.laps).toBe(11);
    expect(swim.paceSecPerKm).toBeNull();
  });

  it("бег: км, темп и суммарное время", () => {
    const run = cardioTotals("run", runs);
    expect(run.totalKm).toBe(5);
    expect(run.paceSecPerKm).toBe(300);
    expect(run.totalSec).toBe(1500);
  });

  it("пустой вид — нули, без NaN", () => {
    expect(cardioTotals("bike", [])).toMatchObject({ totalKm: 0, meters: 0, laps: 0, count: 0 });
  });
});

describe("cardioWeekly", () => {
  const weekOf = (date: string) => date.slice(0, 7);

  it("складывает км по неделям и сортирует от старых к новым", () => {
    const points = cardioWeekly(
      "run",
      [
        { date: "2026-11-03", distanceKm: 6, durationSec: 1800, activity: "run" },
        { date: "2026-11-05", distanceKm: 4, durationSec: 1200, activity: "run" },
        { date: "2026-10-20", distanceKm: 5, durationSec: 1500, activity: "run" },
        { date: "2026-11-04", distanceKm: 0.4, durationSec: 0, activity: "swim" },
      ],
      weekOf,
    );
    expect(points).toEqual([
      { week: "2026-10", value: 5, sessions: 1 },
      { week: "2026-11", value: 10, sessions: 2 },
    ]);
  });

  it("плавание возвращается в метрах", () => {
    const points = cardioWeekly(
      "swim",
      [{ date: "2026-11-04", distanceKm: 0.44, durationSec: 0, activity: "swim" }],
      weekOf,
    );
    expect(points[0].value).toBe(440);
  });
});

describe("swimDistanceKm", () => {
  it("11 дорожек по 40 м — это 440 м", () => {
    expect(swimDistanceKm("11")).toBeCloseTo(0.44, 4);
  });

  it("25 дорожек — ровно 1 км", () => {
    expect(swimDistanceKm(25)).toBe(1);
  });

  it("пусто, мусор и ноль дают 0", () => {
    expect(swimDistanceKm("")).toBe(0);
    expect(swimDistanceKm("abc")).toBe(0);
    expect(swimDistanceKm(0)).toBe(0);
    expect(swimDistanceKm(-8)).toBe(0);
  });
});

describe("paceSecPerKm", () => {
  it("5 км за 27:30 → 5:30 на километр", () => {
    expect(paceSecPerKm(5, 1650)).toBe(330);
    expect(formatPace(330)).toBe("5:30 /км");
  });

  it("мусор и нули — null", () => {
    expect(paceSecPerKm(0, 1000)).toBeNull();
    expect(paceSecPerKm(Number.NaN, 1000)).toBeNull();
    expect(formatPace(null)).toBe("—");
  });
});

describe("parseDuration", () => {
  it("понимает «32:15», «32,5» и «32»", () => {
    expect(parseDuration("32:15")).toBe(1935);
    expect(parseDuration("32,5")).toBe(1950);
    expect(parseDuration("32")).toBe(1920);
  });

  it("не принимает мусор и нули", () => {
    expect(parseDuration("")).toBeNull();
    expect(parseDuration("0")).toBeNull();
    expect(parseDuration("5:75")).toBeNull();
    expect(parseDuration("abc")).toBeNull();
  });
});

describe("formatDuration", () => {
  it("минуты и часы", () => {
    expect(formatDuration(1935)).toBe("32:15");
    expect(formatDuration(3940)).toBe("1:05:40");
  });
});

describe("runTotals", () => {
  it("складывает километры и считает общий темп", () => {
    const totals = runTotals([
      { distanceKm: 5, durationSec: 1650 },
      { distanceKm: 10, durationSec: 3600 },
      { distanceKm: Number.NaN, durationSec: 100 },
    ]);
    expect(totals.totalKm).toBe(15);
    expect(totals.totalSec).toBe(5250);
    expect(totals.count).toBe(2);
    expect(totals.paceSecPerKm).toBe(350);
  });

  it("пустой список — нули без темпа", () => {
    expect(runTotals([])).toEqual({ totalKm: 0, totalSec: 0, paceSecPerKm: null, count: 0 });
  });
});
