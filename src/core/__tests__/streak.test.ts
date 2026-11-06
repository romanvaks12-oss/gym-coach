import { describe, expect, it } from "vitest";
import { mondayOf, streakWeeks } from "../streak";

const MONDAY = "2026-11-02";
const SUNDAY = "2026-11-08";

describe("streakWeeks", () => {
  it("пустая история — нули", () => {
    expect(streakWeeks([], MONDAY)).toEqual({ current: 0, best: 0 });
  });

  it("тренировка в понедельник попадает в свою неделю", () => {
    expect(mondayOf(MONDAY)).toBe(mondayOf(SUNDAY));
  });

  it("считает недели подряд и лучшую серию", () => {
    const dates = [
      "2026-10-12",
      "2026-10-19",
      "2026-10-26",
      "2026-11-02",
      "2026-09-21",
      "2026-09-28",
      "2026-10-05",
    ];
    expect(streakWeeks(dates, MONDAY)).toEqual({ current: 7, best: 7 });
  });

  it("пропущенная неделя рвёт серию, но лучшая остаётся", () => {
    const dates = [
      "2026-09-21",
      "2026-09-28",
      "2026-10-05",
      "2026-10-19",
      "2026-10-26",
      "2026-11-02",
    ];
    expect(streakWeeks(dates, MONDAY)).toEqual({ current: 3, best: 3 });
  });

  it("текущая неделя без тренировки серию не рвёт", () => {
    const dates = ["2026-10-19", "2026-10-26"];
    expect(streakWeeks(dates, MONDAY).current).toBe(2);
  });

  it("битая дата не ломает расчёт", () => {
    expect(streakWeeks(["не дата", "2026-11-02"], MONDAY)).toEqual({ current: 1, best: 1 });
  });
});
