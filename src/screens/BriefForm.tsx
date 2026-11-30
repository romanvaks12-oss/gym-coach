import { useState } from "react";
import type { ActivityType, Brief, MuscleGroup } from "../types";
import { MUSCLE_LABELS, MUSCLE_ORDER } from "../domain/catalog";
import { SORE_GROUP_OF } from "../core/readiness";
import { formatPace, paceSecPerKm, parseDuration, swimDistanceKm } from "../core/run";

const GROUPS: { muscle: MuscleGroup; label: string }[] = [
  { muscle: "chest", label: "Грудь" },
  { muscle: "back", label: "Спина" },
  { muscle: "shoulders", label: "Плечи" },
  { muscle: "biceps", label: "Бицепс" },
  { muscle: "triceps", label: "Трицепс" },
  { muscle: "quads", label: "Ноги" },
];

function Scale({
  label,
  value,
  onChange,
  names,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  names: [string, string];
}) {
  return (
    <div className="scale">
      <div className="scale__head">
        <span>{label}</span>
        <span className="scale__value">{value}</span>
      </div>
      <div className="segmented">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            className={value === n ? "seg segmented__item--active" : "seg"}
            onClick={() => onChange(n)}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="scale__hint">
        <span>{names[0]}</span>
        <span>{names[1]}</span>
      </div>
    </div>
  );
}

export default function BriefForm({
  onDone,
  defaultWeightKg = null,
}: {
  onDone: (brief: Brief) => void;
  /** Последний известный вес тела — подставляем, чтобы не вводить заново */
  defaultWeightKg?: number | null;
}) {
  const [sleep, setSleep] = useState(3);
  const [energy, setEnergy] = useState(3);
  const [stress, setStress] = useState(3);
  const [minutes, setMinutes] = useState<Brief["minutes"]>(60);
  const [painNote, setPainNote] = useState("");
  const [bodyWeight, setBodyWeight] = useState(
    defaultWeightKg ? String(defaultWeightKg) : "",
  );
  const [soreness, setSoreness] = useState<Record<string, number>>({});
  const [focus, setFocus] = useState<MuscleGroup[]>([]);
  const [cardioType, setCardioType] = useState<ActivityType | null>(null);
  const [cardioDistance, setCardioDistance] = useState("");
  const [cardioTime, setCardioTime] = useState("");
  const [laps, setLaps] = useState("");

  const cardioDistanceKm =
    cardioType === "swim"
      ? swimDistanceKm(laps)
      : Number(cardioDistance.replace(",", ".")) || 0;
  const cardioDurationSec = cardioType === "swim" ? 0 : parseDuration(cardioTime) ?? 0;
  const cardioPace = cardioType === "run" || cardioType === "bike"
    ? paceSecPerKm(cardioDistanceKm, cardioDurationSec)
    : null;

  const setSore = (muscle: string, value: number) =>
    setSoreness((prev) => ({ ...prev, [muscle]: value }));

  const toggleFocus = (muscle: MuscleGroup) =>
    setFocus((prev) =>
      prev.includes(muscle) ? prev.filter((m) => m !== muscle) : [...prev, muscle],
    );

  /** Выбранные мышцы, которые сегодня грузить нельзя — болезненность 7+ */
  const blockedFocus = focus.filter((muscle) => (soreness[SORE_GROUP_OF[muscle]] ?? 0) >= 7);

  return (
    <div className="screen">
      <h1 className="screen__title">Как самочувствие?</h1>

      <section className="card">
        <Scale label="Сон" value={sleep} onChange={setSleep} names={["разбитый", "выспался"]} />
        <Scale label="Энергия" value={energy} onChange={setEnergy} names={["нет сил", "хоть сейчас"]} />
        <Scale label="Стресс" value={stress} onChange={setStress} names={["спокойно", "на пределе"]} />
      </section>

      <section className="card">
        <h2 className="card__title">Болят ли мышцы</h2>
        {GROUPS.map(({ muscle, label }) => {
          const value = soreness[muscle] ?? 0;
          return (
            <div key={muscle} className="scale">
              <div className="scale__head">
                <span>{label}</span>
                <span className={value >= 7 ? "scale__value scale__value--warn" : "scale__value"}>
                  {value}
                </span>
              </div>
              <input
                className="range"
                type="range"
                min={0}
                max={10}
                step={1}
                value={value}
                onChange={(e) => setSore(muscle, Number(e.target.value))}
                aria-label={`Болезненность: ${label}`}
              />
            </div>
          );
        })}
        <p className="hint">0 — не болит, 10 — больно даже ходить. 7 и выше — группу не трогаем.</p>
      </section>

      <section className="card">
        <h2 className="card__title">Что тренируем сегодня</h2>
        <p className="hint">
          Выбери мышцы — план соберётся под них. Оставь пусто, если хочешь, чтобы движок
          решил сам по восстановлению.
        </p>
        <div className="chips">
          {MUSCLE_ORDER.map((muscle) => (
            <button
              key={muscle}
              type="button"
              className={focus.includes(muscle) ? "chip chip--active" : "chip"}
              onClick={() => toggleFocus(muscle)}
              aria-pressed={focus.includes(muscle)}
            >
              {MUSCLE_LABELS[muscle]}
            </button>
          ))}
        </div>
        {focus.length > 0 && (
          <button type="button" className="button button--ghost" onClick={() => setFocus([])}>
            Сбросить выбор — пусть решит движок
          </button>
        )}
        {blockedFocus.length > 0 && (
          <p className="notice notice--warn">
            {blockedFocus.map((m) => MUSCLE_LABELS[m]).join(", ")}: болезненность 7+ — сегодня
            не грузим. Выбери другие группы или отдохни.
          </p>
        )}
      </section>

      <section className="card">
        <h2 className="card__title">Кардио сегодня</h2>
        <div className="chips">
          {(["run", "swim", "bike"] as const).map((type) => (
            <button
              key={type}
              type="button"
              className={cardioType === type ? "chip chip--active" : "chip"}
              onClick={() => setCardioType(cardioType === type ? null : type)}
              aria-pressed={cardioType === type}
            >
              {type === "run" ? "🏃 Бег" : type === "swim" ? "🏊 Плавание" : "🚴 Велосипед"}
            </button>
          ))}
        </div>
        {cardioType && cardioType !== "swim" && (
          <>
            <div className="row">
              <label className="field field--half">
                <span className="field__label">Дистанция, км</span>
                <input
                  className="input"
                  inputMode="decimal"
                  placeholder="5"
                  value={cardioDistance}
                  onChange={(e) => setCardioDistance(e.target.value)}
                />
              </label>
              <label className="field field--half">
                <span className="field__label">Время: 32:15 или минуты</span>
                <input
                  className="input"
                  inputMode="decimal"
                  placeholder="32:15"
                  value={cardioTime}
                  onChange={(e) => setCardioTime(e.target.value)}
                />
              </label>
            </div>
            <p className="hint">
              {cardioType === "run" ? "Темп: " : "Скорость: "}
              {cardioType === "run"
                ? formatPace(cardioPace)
                : cardioDistanceKm > 0 && cardioDurationSec > 0
                  ? `${(cardioDistanceKm / (cardioDurationSec / 3600)).toFixed(1)} км/ч`
                  : "—"}
            </p>
          </>
        )}
        {cardioType === "swim" && (
          <div className="row">
            <label className="field field--half">
              <span className="field__label">Дорожек (по 40 м)</span>
              <input
                className="input"
                inputMode="numeric"
                placeholder="11"
                value={laps}
                onChange={(e) => setLaps(e.target.value)}
              />
            </label>
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="card__title">Сколько времени</h2>
        <div className="chips">
          {([30, 45, 60, 90] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={minutes === m ? "chip chip--active" : "chip"}
              onClick={() => setMinutes(m)}
            >
              {m} мин
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <label className="field">
          <span className="field__label">Вес тела сегодня, кг (для подтягиваний и отжиманий)</span>
          <input
            className="input"
            inputMode="decimal"
            placeholder="например 78,4"
            value={bodyWeight}
            onChange={(e) => setBodyWeight(e.target.value)}
          />
        </label>
        <label className="field">
          <span className="field__label">Есть боль или ограничение? (не обязательно)</span>
          <input
            className="input"
            type="text"
            placeholder="например: тянет правое плечо"
            value={painNote}
            onChange={(e) => setPainNote(e.target.value)}
          />
        </label>
      </section>

      <button
        type="button"
        className="button"
        onClick={() =>
          onDone({
            sleep,
            energy,
            stress,
            minutes,
            painNote: painNote.trim() || undefined,
            bodyWeightKg: Number(bodyWeight.replace(",", ".")) || undefined,
            soreness: soreness as Brief["soreness"],
            focus: focus.length > 0 ? focus : undefined,
            cardio:
              cardioType && cardioDistanceKm > 0
                ? { activity: cardioType, distanceKm: cardioDistanceKm, durationSec: cardioDurationSec }
                : undefined,
          })
        }
      >
        Собрать план
      </button>

      <p className="disclaimer">
        Острая или стреляющая боль, боль в суставе, головокружение — не тренировочная боль.
        Остановись и обратись к врачу.
      </p>
    </div>
  );
}
