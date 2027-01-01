/**
 * Domain types. Source of truth for storage and UI.
 * Naming: latin. Values: kg, local dates YYYY-MM-DD.
 */

export type MuscleGroup =
  | "chest"
  | "back"
  | "lats"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "calves"
  | "core"
  | "traps"
  | "adductors"
  | "forearms";

export type Equipment =
  | "barbell"
  | "dumbbell"
  | "machine"
  | "cable"
  | "smith"
  | "bodyweight";

export type Pattern =
  | "squat"
  | "hinge"
  | "push"
  | "pull"
  | "lunge"
  | "isolation"
  | "core";

export type Measure = "reps" | "time";

export interface Exercise {
  aliases?: string;
  manualOnly?: boolean;
  id: string;
  name: string;
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  equipment: Equipment;
  pattern: Pattern;
  isCompound: boolean;
  isUnilateral: boolean;
  /** reps — повторы, time — секунды (планка, прогулка фермера) */
  measure?: Measure;
  /** Вес снаряда не прибавляется: считаем вес тела (подтягивания, брусья, отжимания) */
  usesBodyweight?: boolean;
  /** Short technique cues shown during the workout. */
  cues: string[];
}

export interface Brief {
  sleep: number; // 1..5
  energy: number; // 1..5
  stress: number; // 1..5
  soreness: Partial<Record<MuscleGroup, number>>; // 0..10
  minutes: 30 | 45 | 60 | 90;
  painNote?: string;
  /** Вес тела на сегодня, кг — нужен для подтягиваний и отжиманий */
  bodyWeightKg?: number;
  /** Что тренируем сегодня: если пусто — движок выбирает сам по восстановлению */
  focus?: MuscleGroup[];
  /** Пробежка, заплыв или велосипед за сегодня */
  cardio?: { activity: ActivityType; distanceKm: number; durationSec: number };
}

export interface Workout {
  id: string;
  date: string; // local date YYYY-MM-DD
  readiness: number; // 0..100
  durationMin: number;
  planId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  pendingSync?: boolean;
}

export interface SetLog {
  id: string;
  workoutId: string;
  exerciseId: string;
  setIndex: number;
  weight: number; // kg, 0 for bodyweight
  reps: number;
  rpe: number; // 1..10
  isWarmup: boolean;
  createdAt: string;
  pendingSync?: boolean;
}

export interface BodyMetric {
  id: string;
  date: string;
  weightKg: number;
  waistCm?: number;
  createdAt: string;
  pendingSync?: boolean;
}

/** Кардио вне зала: бег, плавание, велосипед */
export type ActivityType = "run" | "swim" | "bike";

/** Пробежка/заплыв/велосипед: дистанция и время (у плавания время не считаем) */
export interface RunLog {
  id: string;
  date: string;
  activity?: ActivityType;
  distanceKm: number;
  durationSec: number;
  createdAt: string;
  pendingSync?: boolean;
}

export interface ActiveSession {
  workoutId: string;
  planId: string;
  plan: import("./core/plan").PlanOption;
  startedAt: number;
  date: string;
  readiness: number;
  index: number;
  logs: SetLog[];
}

export interface AppSettings {
  syncUrl: string;
  syncToken: string;
  lastSync?: string;
  schemaVersion: number;
  /** Целевой вес тела, кг: линия-ориентир на графике веса (для набора) */
  targetWeightKg?: number | null;
}

export const DEFAULT_SETTINGS: AppSettings = {
  syncUrl: "",
  syncToken: "",
  schemaVersion: 1,
  targetWeightKg: undefined,
};
