/**
 * Блины на штанге: сколько блинов повесить на каждую сторону.
 *
 * Считаем от пустого грифа (20 кг по умолчанию) и набора блинов в зале.
 * Если вес меньше грифа или не делится нацело — возвращаем null: подсказка
 * не нужна, человек разберётся сам.
 */
export const PLATE_SET = [25, 20, 15, 10, 5, 2.5, 1.25];

export interface PlateCount {
  plate: number;
  count: number;
}

export function platesPerSide(weightKg: number, barKg = 20): PlateCount[] | null {
  if (!Number.isFinite(weightKg) || !Number.isFinite(barKg)) return null;
  if (weightKg <= barKg) return null;
  let rest = Math.round(((weightKg - barKg) / 2) * 100) / 100;
  if (rest <= 0) return null;

  const out: PlateCount[] = [];
  for (const plate of PLATE_SET) {
    const count = Math.floor(rest / plate + 1e-9);
    if (count > 0) {
      out.push({ plate, count });
      rest = Math.round((rest - plate * count) * 100) / 100;
    }
  }
  return out.length > 0 ? out : null;
}

const fmt = (value: number) => (Number.isInteger(value) ? String(value) : String(value).replace(".", ","));

/** Подпись для интерфейса: «1×25 + 1×15 на сторону» */
export function platesText(weightKg: number, barKg = 20): string {
  const plates = platesPerSide(weightKg, barKg);
  if (!plates) return "";
  return `${plates.map((p) => `${p.count}×${fmt(p.plate)}`).join(" + ")} на сторону`;
}
