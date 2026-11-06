import { useEffect, useMemo, useState } from "react";
import type { PlanItem, PlanOption } from "../core/plan";
import { REST_CHOICES } from "../core/plan";
import { nowIso } from "../core/dates";
import { checkSetInput, formatKg } from "../core/validation";
import type { PerformedSet } from "../core/progression";
import { lastPerformance as lastPerformanceOf } from "../core/progression";
import type { Exercise, SetLog } from "../types";
import ExerciseSheet from "../components/ExerciseSheet";
import WarmupHint from "../components/WarmupHint";
import ExtraExerciseSheet from "../components/ExtraExerciseSheet";
import { loadHistory } from "../storage/history";
import { loadRestPrefs, saveRestPref } from "../storage/rest";
import { platesText } from "../core/plates";

/** RIR: сколько повторов осталось в запасе. Сразу записывает подход и запускает таймер */
const RIR_CHOICES = [0, 1, 2, 3, 4];

const toNumber = (value: string): number => {
  const trimmed = value.trim().replace(",", ".");
  if (trimmed === "") return 0;
  return Number(trimmed);
};

export default function WorkoutRunner({
  plan,
  exercises,
  workoutId,
  startedAt,
  initialIndex = 0,
  initialLogs = [],
  onProgress,
  onFinish,
  onCancel,
}: {
  plan: PlanOption;
  exercises: Exercise[];
  workoutId: string;
  startedAt: number;
  initialIndex?: number;
  initialLogs?: SetLog[];
  onProgress?: (index: number, logs: SetLog[], items: PlanItem[]) => void;
  onFinish: (logs: SetLog[], durationMin: number) => void;
  onCancel: () => void;
}) {
  const [index, setIndex] = useState(initialIndex);
  const [items, setItems] = useState<PlanItem[]>(plan.items);
  const [logs, setLogs] = useState<SetLog[]>(initialLogs);
  const [weight, setWeight] = useState("");
  const [extraWeight, setExtraWeight] = useState("");
  const [reps, setReps] = useState("");
  const [rpe, setRpe] = useState(8);
  const [restLeft, setRestLeft] = useState<number | null>(null);
  /** Отдых, выбранный для конкретного упражнения и запомненный на будущее */
  const [restPrefs, setRestPrefs] = useState<Record<string, number>>({});
  const [sheetOpen, setSheetOpen] = useState(false);
  const [extraOpen, setExtraOpen] = useState(false);
  const [history, setHistory] = useState<PerformedSet[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  /** Предупреждение уже показано — следующее нажатие записывает */
  const [confirmPending, setConfirmPending] = useState(false);

  /** Запомненный отдых по упражнениям: подгружаем один раз при входе */
  useEffect(() => {
    loadRestPrefs()
      .then(setRestPrefs)
      .catch(() => setRestPrefs({}));
  }, []);

  const item = items[index];
  const exercise = useMemo(
    () => exercises.find((e) => e.id === item?.exerciseId),
    [exercises, item?.exerciseId],
  );

  const isTime = item?.measure === "time";
  const isBodyweight = Boolean(item?.usesBodyweight);
  const bodyWeight = plan.bodyWeightKg;

  const ownLogs = useMemo(
    () => (item ? logs.filter((l) => l.exerciseId === item.exerciseId) : []),
    [logs, item],
  );
  const editingLog = editingId ? (logs.find((l) => l.id === editingId) ?? null) : null;

  /** Как делал это упражнение в прошлый раз — для подписи и для подстановки веса */
  const lastPerformance = useMemo(
    () => (item && history ? lastPerformanceOf(history, item.exerciseId) : null),
    [history, item],
  );

  function resetToPlan() {
    if (!item) return;
    setWeight(item.weight === null ? "" : String(item.weight));
    setExtraWeight("");
    setReps(String(item.repTarget));
    setRpe(item.targetRpe);
    setEditingId(null);
    setError(null);
    setWarning(null);
    setConfirmPending(false);
  }

  function resetToLastSet() {
    if (!item || ownLogs.length === 0) {
      resetToPlan();
      return;
    }
    const last = ownLogs[ownLogs.length - 1];
    setEditingId(null);
    if (isBodyweight) {
      if (isTime) {
        setExtraWeight(last.weight > 0 ? formatKg(last.weight) : "");
        setWeight("");
      } else {
        const extra = bodyWeight ? Math.max(0, last.weight - bodyWeight) : last.weight;
        setExtraWeight(extra > 0 ? formatKg(extra) : "");
        setWeight("");
      }
    } else {
      setWeight(formatKg(last.weight));
    }
    setReps(String(last.reps));
    setRpe(last.rpe);
    setError(null);
    setWarning(null);
    setConfirmPending(false);
  }

  useEffect(() => {
    if (editingId) return;
    if (ownLogs.length === 0) {
      resetToPlan();
      return;
    }
    resetToLastSet();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, ownLogs.length]);

  useEffect(() => {
    onProgress?.(index, logs, items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, logs, items]);

  /**
   * История подгружается после первого рендера. Если план не знает вес
   * (упражнение делается впервые в этом плане), подставляем тот, с которым
   * работал в прошлый раз, — чтобы не вводить заново, а только поправить.
   */
  useEffect(() => {
    if (!history || editingId || ownLogs.length > 0 || !lastPerformance) return;
    if (isBodyweight) {
      if (extraWeight !== "") return;
      const extra = bodyWeight
        ? Math.max(0, lastPerformance.weight - bodyWeight)
        : lastPerformance.weight;
      if (extra > 0) setExtraWeight(formatKg(extra));
      return;
    }
    if (item.weight !== null) return;
    setWeight((current) => (current === "" ? formatKg(lastPerformance.weight) : current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history]);

  // История нужна и для подсказки «в прошлый раз», и для рекомендаций в «Добавить упражнение»
  useEffect(() => {
    if (history !== null) return;
    let cancelled = false;
    loadHistory()
      .then((value) => {
        if (!cancelled) setHistory(value);
      })
      .catch(() => {
        if (!cancelled) setHistory([]);
      });
    return () => {
      cancelled = true;
    };
  }, [history]);

  useEffect(() => {
    if (restLeft === null) return;
    if (restLeft <= 0) {
      setRestLeft(null);
      return;
    }
    const timer = window.setTimeout(() => setRestLeft((v) => (v === null ? null : v - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [restLeft]);

  if (!item || !exercise) {
    return (
      <div className="screen">
        <p className="card__text">План пуст — нечего показывать.</p>
        <button type="button" className="button button--ghost" onClick={onCancel}>
          Назад
        </button>
      </div>
    );
  }

  const isLast = index === items.length - 1;
  const nextSetNumber = ownLogs.length + 1;
  /** Упражнение добавлено по ходу тренировки, а не из плана */
  const isExtra = !plan.items.some((entry) => entry.exerciseId === item.exerciseId);

  function clearNotices() {
    setError(null);
    setWarning(null);
    setConfirmPending(false);
  }

  function draft() {
    const extra = toNumber(extraWeight);
    const entered = toNumber(weight);
    if (isBodyweight && isTime) {
      return { total: extra > 0 ? extra : 0, numericReps: toNumber(reps) };
    }
    const totalFinal = isBodyweight ? (bodyWeight ?? 0) + extra : entered;
    return { total: totalFinal, numericReps: toNumber(reps) };
  }

  function startEdit(log: SetLog) {
    setEditingId(log.id);
    if (isBodyweight) {
      const extra = bodyWeight ? Math.max(0, log.weight - bodyWeight) : log.weight;
      setExtraWeight(extra > 0 ? formatKg(extra) : "");
      setWeight("");
    } else {
      setWeight(formatKg(log.weight));
    }
    setReps(String(log.reps));
    setRpe(log.rpe);
    clearNotices();
  }

  function removeSet(id: string) {
    setLogs((prev) => {
      const remaining = prev.filter((l) => l.id !== id);
      let n = 0;
      return remaining.map((l) =>
        l.exerciseId === item.exerciseId ? { ...l, setIndex: (n += 1) } : l,
      );
    });
    if (editingId === id) resetToPlan();
  }

  function submit(overrideRpe?: number) {
    const rpeValue = overrideRpe ?? rpe;
    const { total, numericReps } = draft();
    const others = ownLogs.filter((l) => l.id !== editingId);
    const reference = others.length > 0 ? others[others.length - 1].weight : item.weight;

    const check = checkSetInput({
      weight: total,
      reps: numericReps,
      rpe: rpeValue,
      measure: item.measure,
      usesBodyweight: isBodyweight,
      referenceWeightKg: reference,
    });

    if (!check.ok) {
      setError(check.error);
      setWarning(null);
      setConfirmPending(false);
      return;
    }

    if (check.warning && !confirmPending) {
      setWarning(check.warning);
      setError(null);
      setConfirmPending(true);
      return;
    }

    if (editingId) {
      setLogs((prev) =>
        prev.map((l) => (l.id === editingId ? { ...l, weight: total, reps: numericReps, rpe: rpeValue } : l)),
      );
      resetToPlan();
      return;
    }

    const log: SetLog = {
      id: crypto.randomUUID(),
      workoutId,
      exerciseId: item.exerciseId,
      setIndex: nextSetNumber,
      weight: total,
      reps: numericReps,
      rpe: rpeValue,
      isWarmup: false,
      createdAt: nowIso(),
      pendingSync: true,
    };
    setLogs((prev) => [...prev, log]);
    setRestLeft(restPrefs[item.exerciseId] ?? item.restSec);

    if (isBodyweight) {
      if (isTime) {
        setExtraWeight(total > 0 ? formatKg(total) : "");
        setWeight("");
      } else {
        const extra = bodyWeight ? Math.max(0, total - bodyWeight) : total;
        setExtraWeight(extra > 0 ? formatKg(extra) : "");
        setWeight("");
      }
    } else {
      setWeight(formatKg(total));
    }
    setReps(String(numericReps));
    setRpe(rpeValue);
    setError(null);
    setWarning(null);
    setConfirmPending(false);
  }

  function addExtra(extra: PlanItem) {
    const nextIndex = items.length;
    setItems((prev) => [...prev, extra]);
    setExtraOpen(false);
    setRestLeft(null);
    setEditingId(null);
    setError(null);
    setWarning(null);
    setConfirmPending(false);
    setIndex(nextIndex);
  }

  function next() {
    if (isLast) {
      const durationMin = Math.max(1, Math.round((Date.now() - startedAt) / 60000));
      onFinish(logs, durationMin);
      return;
    }
    setRestLeft(null);
    setEditingId(null);
    setError(null);
    setWarning(null);
    setConfirmPending(false);
    setIndex((i) => i + 1);
  }

  const weightLabel = isBodyweight
    ? bodyWeight
      ? `свой ${formatKg(bodyWeight)} кг`
      : "свой вес"
    : item.weight === null
      ? "подбери"
      : `${formatKg(item.weight)} кг`;

  return (
    <div className="screen runner">
      <div className="runner__top">
        <span className="hint">
          Упражнение {index + 1} из {items.length} · {plan.title}
          {isExtra && " · добавлено"}
        </span>
        <span className="runner__nav">
          {index > 0 && (
            <button
              type="button"
              className="linkbtn"
              onClick={() => {
                setRestLeft(null);
                setIndex((i) => Math.max(0, i - 1));
              }}
            >
              ← пред.
            </button>
          )}
          <button type="button" className="linkbtn" onClick={onCancel}>
            прервать
          </button>
        </span>
      </div>

      <div className="runner__progress" aria-hidden="true">
        {items.map((it, i) => (
          <span
            key={`${it.exerciseId}-${i}`}
            className={i < index ? "seg seg--done" : i === index ? "seg seg--live" : "seg"}
          />
        ))}
      </div>

      <h1 className="screen__title">{item.name}</h1>

      <section className="card">
        <div className="runner__target">
          <div>
            <span className="hint">Цель</span>
            <div className="runner__goal">
              {item.sets} × {item.repLow}–{item.repHigh}
              {isTime ? " с" : ""}
            </div>
          </div>
          <div>
            <span className="hint">Вес</span>
            <div className="runner__goal">{weightLabel}</div>
          </div>
          <div>
            <span className="hint">RPE</span>
            <div className="runner__goal">{item.targetRpe}</div>
          </div>
        </div>
        <p className="hint">{item.reason}</p>
        <button type="button" className="button button--ghost" onClick={() => setSheetOpen(true)}>
          Как делать и что работает
        </button>
      </section>

      <WarmupHint item={item} />

      {restLeft !== null && (
        <section className="card card--rest">
          <div className="rest__row">
            <span className="rest__time">{restLeft} c</span>
            <span className="hint">отдых</span>
          </div>
          <div className="chips">
            {REST_CHOICES.map((choice) => (
              <button
                key={choice}
                type="button"
                className={
                  (restPrefs[item.exerciseId] ?? item.restSec) === choice
                    ? "chip chip--sm chip--active"
                    : "chip chip--sm"
                }
                onClick={() => {
                  setRestLeft(choice);
                  setRestPrefs((prev) => ({ ...prev, [item.exerciseId]: choice }));
                  void saveRestPref(item.exerciseId, choice);
                }}
              >
                {choice}
              </button>
            ))}
          </div>
          <p className="hint">Отдых запомним для этого упражнения</p>
          <div className="chips">
            <button
              type="button"
              className="chip"
              onClick={() => setRestLeft((v) => Math.max(0, (v ?? 15) - 15))}
            >
              −15 c
            </button>
            <button type="button" className="chip" onClick={() => setRestLeft(null)}>
              пропустить
            </button>
          </div>
        </section>
      )}

      <section className="card">
        <h2 className="card__title">
          {editingLog
            ? `Правка подхода ${editingLog.setIndex}`
            : ownLogs.length >= item.sets
              ? `Подход ${nextSetNumber} — норма выполнена`
              : `Подход ${nextSetNumber} из ${item.sets}`}
        </h2>

        {isBodyweight ? (
          isTime ? (
            <label className="field">
              <span className="field__label">Вес, кг (0 — только свой вес)</span>
              <input
                className="input"
                inputMode="decimal"
                value={extraWeight}
                placeholder="0"
                onChange={(e) => {
                  setExtraWeight(e.target.value);
                  clearNotices();
                }}
              />
            </label>
          ) : (
            <div className="row">
              <label className="field field--half">
                <span className="field__label">Свой вес</span>
                <input className="input" value={bodyWeight ? `${formatKg(bodyWeight)} кг` : "не указан"} readOnly />
              </label>
              <label className="field field--half">
                <span className="field__label">Доп. вес, кг</span>
                <input
                  className="input"
                  inputMode="decimal"
                  placeholder="0"
                  value={extraWeight}
                  onChange={(e) => {
                    setExtraWeight(e.target.value);
                    clearNotices();
                  }}
                />
              </label>
            </div>
          )
        ) : (
          <label className="field">
            <span className="field__label">Вес снаряда, кг</span>
            <input
              className="input"
              inputMode="decimal"
              value={weight}
              placeholder="0"
              onChange={(e) => {
                setWeight(e.target.value);
                clearNotices();
              }}
            />
            {lastPerformance && (
              <span className="hint">
                В прошлый раз:{" "}
                {isTime
                  ? `${lastPerformance.reps} с${lastPerformance.weight > 0 ? ` · ${formatKg(lastPerformance.weight)} кг` : ""}`
                  : `${formatKg(lastPerformance.weight)} кг × ${lastPerformance.reps}`}
              </span>
            )}
            {exercise?.equipment === "barbell" && !isTime && toNumber(weight) > 20 && (
              <span className="hint">Блины: {platesText(toNumber(weight))}</span>
            )}
          </label>
        )}

        <label className="field">
          <span className="field__label">{isTime ? "Секунды" : "Повторы"}</span>
          <input
            className="input"
            inputMode="numeric"
            value={reps}
            onChange={(e) => {
              setReps(e.target.value);
              clearNotices();
            }}
          />
        </label>

        <div className="field">
          <span className="field__label">RIR — повторов в запасе</span>
          <div className="chips chips--wrap">
            {RIR_CHOICES.map((rir) => (
              <button
                key={rir}
                type="button"
                className={rpe === 10 - rir ? "chip chip--rir chip--active" : "chip chip--rir"}
                onClick={() => submit(10 - rir)}
                aria-label={`RIR ${rir} — записать подход`}
              >
                {rir}
              </button>
            ))}
          </div>
          <span className="hint">
            Нажал RIR — подход записан и сразу пошёл таймер отдыха. 0 — на пределе, 4 — запас большой
          </span>
        </div>

        {error && <p className="notice notice--error">{error}</p>}
        {warning && <p className="notice notice--warn">{warning}</p>}

        <button type="button" className="button" onClick={() => submit()}>
          {editingId
            ? "Сохранить изменения"
            : warning
              ? "Всё верно, записать"
              : "Записать подход"}
        </button>

        {!editingId && ownLogs.length > 0 && (
          <button type="button" className="button button--ghost" onClick={resetToPlan}>
            Сбросить к плану
          </button>
        )}

        {editingId && (
          <div className="row">
            <button
              type="button"
              className="button button--ghost button--danger"
              onClick={() => removeSet(editingId)}
            >
              Удалить подход
            </button>
            <button type="button" className="button button--ghost" onClick={resetToPlan}>
              Отмена
            </button>
          </div>
        )}

        {ownLogs.length > 0 && (
          <ul className="setlist">
            {ownLogs.map((l) => {
              const missed = l.reps < item.repLow;
              return (
                <li
                  key={l.id}
                  className={[
                    "setlist__row",
                    l.id === editingId ? "setlist__row--editing" : "",
                    missed ? "setlist__row--missed" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span className="setlist__num">{l.setIndex}</span>
                  <span className="setlist__val">
                    {l.weight > 0 ? `${formatKg(l.weight)} кг` : "свой вес"}
                  </span>
                  <span className="setlist__val">
                    × {l.reps}
                    {isTime ? " с" : ""}
                  </span>
                  <span className="setlist__rir">RIR {10 - l.rpe}</span>
                  <button type="button" className="mini" onClick={() => startEdit(l)}>
                    правка
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <button type="button" className="button button--ghost" onClick={() => setExtraOpen(true)}>
        + Добавить упражнение
      </button>
      {isLast && (
        <p className="hint">
          Есть время и силы? Добавь упражнение — подходы, повторы и вес подберутся по твоей истории.
        </p>
      )}

      <button type="button" className={isLast ? "button" : "button button--ghost"} onClick={next}>
        {isLast ? "Завершить тренировку" : "Следующее упражнение →"}
      </button>

      {sheetOpen && <ExerciseSheet exercise={exercise} onClose={() => setSheetOpen(false)} />}

      {extraOpen && (
        <ExtraExerciseSheet
          exercises={exercises}
          usedIds={items.map((entry) => entry.exerciseId)}
          history={history ?? []}
          volumeMultiplier={plan.volumeMultiplier}
          onPick={addExtra}
          onClose={() => setExtraOpen(false)}
        />
      )}
    </div>
  );
}
