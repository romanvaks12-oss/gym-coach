import { useState } from "react";
import type { ActivityType } from "../types";
import { SWIM_LAP_METERS, formatPace, paceSecPerKm, parseDuration, swimDistanceKm } from "../core/run";

const CHOICES: { type: ActivityType; label: string; time: boolean }[] = [
  { type: "run", label: "🏃 Бег", time: true },
  { type: "swim", label: "🏊 Плавание", time: false },
  { type: "bike", label: "🚴 Велосипед", time: true },
];

export type CardioDraft = {
  activity: ActivityType;
  distanceKm: number;
  durationSec: number;
};

/**
 * Быстрая кардио-активность: записать бег, заплыв или велосипед отдельно от тренировки.
 * Плавание считается дорожками по 40 м, время не нужно.
 */
export default function CardioSheet({
  initialType,
  onSave,
  onClose,
}: {
  initialType: ActivityType;
  onSave: (draft: CardioDraft) => Promise<boolean>;
  onClose: () => void;
}) {
  const [type, setType] = useState<ActivityType>(initialType);
  const [distance, setDistance] = useState("");
  const [time, setTime] = useState("");
  const [laps, setLaps] = useState("");

  const withTime = CHOICES.find((c) => c.type === type)?.time ?? true;
  const distanceKm =
    type === "swim" ? swimDistanceKm(laps) : Number(distance.replace(",", ".")) || 0;
  const durationSec = withTime ? parseDuration(time) ?? 0 : 0;
  const pace = paceSecPerKm(distanceKm, durationSec);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const canSave = distanceKm > 0 && distanceKm <= 500 && (!withTime || !time.trim() || durationSec > 0);
  async function submit() {
    if (saving || !canSave) return;
    setSaving(true);
    try {
      setFailed(!(await onSave({ activity: type, distanceKm, durationSec })));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bottomsheet-backdrop" onClick={onClose}>
      <div className="bottomsheet" onClick={(e) => e.stopPropagation()}>
        <h2 className="bottomsheet__title">Кардио за сегодня</h2>
        <div className="chips chips--wrap">
          {CHOICES.map((choice) => (
            <button
              key={choice.type}
              type="button"
              className={type === choice.type ? "chip chip--active" : "chip"}
              onClick={() => setType(choice.type)}
            >
              {choice.label}
            </button>
          ))}
        </div>

        {type === "swim" ? (
          <label className="field">
            <span className="field__label">Дорожек по {SWIM_LAP_METERS} м</span>
            <input
              className="input"
              inputMode="numeric"
              placeholder="11"
              value={laps}
              onChange={(e) => setLaps(e.target.value)}
            />
            {distanceKm > 0 && <span className="hint">Это {distanceKm.toFixed(2)} км</span>}
          </label>
        ) : (
          <div className="row">
            <label className="field field--half">
              <span className="field__label">Дистанция, км</span>
              <input
                className="input"
                inputMode="decimal"
                placeholder="5"
                value={distance}
                onChange={(e) => setDistance(e.target.value)}
              />
            </label>
            <label className="field field--half">
              <span className="field__label">Время: 32:15 или минуты</span>
              <input
                className="input"
                inputMode="decimal"
                placeholder="32:15"
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </label>
          </div>
        )}

        {withTime && distanceKm > 0 && durationSec > 0 && (
          <p className="hint">Темп: {formatPace(pace)}</p>
        )}

        <button
          type="button"
          className="button button--primary"
          disabled={!canSave || saving}
          onClick={submit}
        >
          {saving ? "Сохраняю…" : "Сохранить занятие"}
        </button>
        {failed && <p role="alert">Не удалось сохранить. Попробуй ещё раз.</p>}
        <button type="button" className="button button--ghost" onClick={onClose}>
          Отмена
        </button>
      </div>
    </div>
  );
}
