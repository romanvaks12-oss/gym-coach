import { describe, expect, it } from "vitest";
import { platesPerSide, platesText } from "../plates";

describe("platesPerSide", () => {
  it("100 кг — по 40 на сторону", () => {
    expect(platesPerSide(100)).toEqual([
      { plate: 25, count: 1 },
      { plate: 15, count: 1 },
    ]);
  });

  it("гриф без блинов и меньше — без подсказки", () => {
    expect(platesPerSide(20)).toBeNull();
    expect(platesPerSide(15)).toBeNull();
  });

  it("дробные блины: 102,5 кг", () => {
    expect(platesText(102.5)).toBe("1×25 + 1×15 + 1×1,25 на сторону");
  });

  it("битый вес не ломает расчёт", () => {
    expect(platesPerSide(Number.NaN)).toBeNull();
    expect(platesPerSide(60)).toEqual([{ plate: 20, count: 1 }]);
  });
});
