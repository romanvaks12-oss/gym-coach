import { describe, expect, it } from "vitest";
import { formatDuration, formatPace, paceSecPerKm, parseDuration, runTotals } from "../run";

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
