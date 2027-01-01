import { buildPlanItem, type PlanItem } from "../core/plan";
import { loadHistory } from "../storage/history";
import type { ActiveSession } from "../types";
import { useEffect, useMemo, useState } from "react";
import type { Exercise, MuscleGroup } from "../types";
import {
  EQUIPMENT_LABELS,
  MUSCLE_LABELS,
  MUSCLE_ORDER,
  filterExercises,
} from "../domain/catalog";
import { mediaFor } from "../domain/media";
import ExerciseSheet from "../components/ExerciseSheet";

export default function CatalogScreen({ active, append, onReturn }: {
  active?: ActiveSession | null;
  append: (item: PlanItem) => void;
  onReturn: () => void;
}) {
  const [history, setHistory] = useState<Awaited<ReturnType<typeof loadHistory>>>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (active) loadHistory().then(setHistory).catch(() => setFailed(true));
  }, [active?.workoutId]);

  function action(ex: Exercise, full = false) {
    if (!active) return null;
    const added = active.plan.items.some(item => item.exerciseId === ex.id);
    return <button type="button" className={full ? "button button--primary" : "chip catalog-add"}
      aria-label={added ? "В тренировке" : full ? "Добавить в тренировку" : "Добавить " + ex.name}
      disabled={added || !history}
      onClick={() => history && append(buildPlanItem({ exercise: ex, history,
        volumeMultiplier: active.plan.volumeMultiplier }))}>
      {added ? "В тренировке" : full ? "Добавить в тренировку" : "+"}
    </button>;
  }
  const back = active && <button className="button button--ghost" onClick={onReturn}>
    Вернуться в тренировку
  </button>;
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup | "all">("all");
  const [open, setOpen] = useState<Exercise | null>(null);

  const list = useMemo(() => filterExercises({ query, muscle }), [query, muscle]);

  return (
    <div className="screen">
      <h1 className="screen__title">Упражнения</h1>

      {back}
      {failed && <p role="alert">Не удалось загрузить историю</p>}
      <input
        className="input"
        type="search"
        inputMode="search"
        placeholder="Поиск: жим, ноги, блок…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <div className="chips">
        <button
          type="button"
          className={muscle === "all" ? "chip chip--active" : "chip"}
          onClick={() => setMuscle("all")}
        >
          Все
        </button>
        {MUSCLE_ORDER.map((m) => (
          <button
            key={m}
            type="button"
            className={muscle === m ? "chip chip--active" : "chip"}
            onClick={() => setMuscle(m)}
          >
            {MUSCLE_LABELS[m]}
          </button>
        ))}
      </div>

      <p className="hint">Найдено: {list.length}</p>

      <ul className="exercises">
        {list.map((ex) => {
          const media = mediaFor(ex.id);
          return (
            <li key={ex.id} className={active ? "exercise exercise--active" : "exercise"}>
              <button type="button" className="exercise__head" onClick={() => setOpen(ex)}>
                {media && media.images[0] && (
                  <img
                    className="exercise__thumb"
                    src={media.images[0]}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                )}
                <span className="exercise__text">
                  <span className="exercise__name">{ex.name}</span>
                  <span className="exercise__meta">
                    {MUSCLE_LABELS[ex.primaryMuscle]} · {EQUIPMENT_LABELS[ex.equipment]}
                    {ex.isCompound ? " · база" : ""}
                  </span>
                </span>
                <span className="exercise__chev" aria-hidden="true">
                  ›
                </span>
              </button>
              {action(ex)}
            </li>
          );
        })}
      </ul>

      {open && <ExerciseSheet exercise={open} onClose={() => setOpen(null)}>{action(open, true)}{back}</ExerciseSheet>}
    </div>
  );
}
