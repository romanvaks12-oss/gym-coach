import type { Equipment, Exercise, MuscleGroup } from "../types";
import catalog from "../data/exercises.json";

export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  chest: "Грудь",
  back: "Спина",
  lats: "Широчайшие",
  quads: "Квадрицепс",
  hamstrings: "Бицепс бедра",
  glutes: "Ягодицы",
  shoulders: "Плечи",
  biceps: "Бицепс",
  triceps: "Трицепс",
  calves: "Икры",
  core: "Пресс",
  traps: "Трапеции",
  adductors: "Приводящие",
  forearms: "Предплечья",
};

export const EQUIPMENT_LABELS: Record<Equipment, string> = {
  barbell: "Штанга",
  dumbbell: "Гантели",
  machine: "Тренажёр",
  cable: "Блок",
  smith: "Смит",
  bodyweight: "Своё тело",
};

export const EXERCISES = (catalog as { exercises: Exercise[] }).exercises;

export const MUSCLE_ORDER: MuscleGroup[] = [
  "chest",
  "back",
  "lats",
  "shoulders",
  "biceps",
  "triceps",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "core",
  "traps",
  "adductors",
  "forearms",
];

export function byId(id: string): Exercise | undefined {
  return EXERCISES.find((e) => e.id === id);
}

export interface CatalogFilter {
  query: string;
  muscle: MuscleGroup | "all";
}

function normalize(text: string) {
  return text.toLowerCase().replace(/ё/g, "е").trim();
}

export function matchesExercise(ex: Exercise, query: string) {
  const searchable = normalize([ex.name, ex.aliases, MUSCLE_LABELS[ex.primaryMuscle],
    EQUIPMENT_LABELS[ex.equipment]].join(" "));
  return normalize(query).split(/\s+/).every(word => searchable.includes(word));
}

export function filterExercises({ query, muscle }: CatalogFilter): Exercise[] {
  return EXERCISES.filter(ex =>
    (muscle === "all" || ex.primaryMuscle === muscle) && matchesExercise(ex, query));
}
