import type { Brief, MuscleGroup } from "../types";
import { MUSCLE_LABELS, MUSCLE_ORDER } from "../domain/catalog";

export type ReadinessBand = "low" | "medium" | "high";

export interface ReadinessResult {
  score: number;
  band: ReadinessBand;
  /** Множитель объёма подходов: 0.6 / 0.8 / 1.0 */
  volumeMultiplier: number;
  /** Группы, которые сегодня не грузим (болезненность >= 7) */
  blockedGroups: MuscleGroup[];
  flags: string[];
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Терпим к испорченным данным: NaN/строка/undefined → нейтральное значение. */
const num = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

/**
 * Бриф спрашивает болезненность крупными группами (ноги, руки, спина…),
 * а план собирается по конкретным мышцам. Здесь — как крупная группа
 * раскладывается по мелким: «болят ноги» одинаково относится к квадрицепсу,
 * бицепсу бедра, ягодицам и икрам.
 */
export const SORE_GROUP_OF: Record<MuscleGroup, MuscleGroup> = {
  quads: "quads",
  hamstrings: "quads",
  glutes: "quads",
  calves: "quads",
  chest: "chest",
  back: "back",
  lats: "back",
  traps: "back",
  shoulders: "shoulders",
  biceps: "biceps",
  triceps: "triceps",
  adductors: "quads",
  forearms: "biceps",
  core: "core",
};

/** Болезненность конкретной мышцы с оглядкой на крупную группу из брифа */
export function sorenessOf(soreness: Brief["soreness"], muscle: MuscleGroup): number {
  const value = soreness?.[SORE_GROUP_OF[muscle]];
  return typeof value === "number" && Number.isFinite(value) ? clamp(value, 0, 10) : 0;
}

export function averageSoreness(soreness: Brief["soreness"]): number {
  const values = Object.values(soreness).filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v),
  );
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * readiness = 100 - недостаток сна - нехватка энергии - стресс - болезненность
 * Эвристика, не медицинский показатель.
 */
export function computeReadiness(brief: Brief): ReadinessResult {
  const sleep = clamp(num(brief.sleep, 3), 1, 5);
  const energy = clamp(num(brief.energy, 3), 1, 5);
  const stress = clamp(num(brief.stress, 3), 1, 5);
  const avg = clamp(averageSoreness(brief.soreness), 0, 10);
  const raw =
    100 - (5 - sleep) * 8 - (5 - energy) * 8 - (stress - 1) * 5 - avg * 4;

  const score = Math.round(clamp(raw, 0, 100));
  const band: ReadinessBand = score < 40 ? "low" : score <= 70 ? "medium" : "high";
  const volumeMultiplier = band === "low" ? 0.6 : band === "medium" ? 0.8 : 1;

  // Болезненность 7+ исключает группу; 4–6 — нагрузку режем, но не убираем.
  const blockedGroups = MUSCLE_ORDER.filter((muscle) => sorenessOf(brief.soreness, muscle) >= 7);

  const flags: string[] = [];
  if (brief.painNote && brief.painNote.trim().length > 0) {
    flags.push("Есть жалоба на боль: работаем мягко, при острой боли останавливаемся");
  }
  if (sleep <= 2) flags.push("Мало сна — тяжёлые подходы сегодня не в приоритете");
  if (energy <= 2) flags.push("Низкая энергия — объём урезан");
  if (blockedGroups.length > 0) {
    flags.push(
      `Не грузим сегодня: ${blockedGroups.map((m) => MUSCLE_LABELS[m].toLowerCase()).join(", ")}`,
    );
  }

  return { score, band, volumeMultiplier, blockedGroups, flags };
}

export const BAND_LABELS: Record<ReadinessBand, string> = {
  low: "Разгрузка",
  medium: "Средний день",
  high: "Хорошая форма",
};
