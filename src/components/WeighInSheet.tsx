import { useState } from "react";

const PRESETS = [-1, -0.5, 0.5, 1];

/**
 * Быстрое взвешивание: крупное число, ±0,1 и пресеты, ползунок.
 * Работает и в день отдыха — взвешиваться можно когда угодно.
 */
export default function WeighInSheet({
  initialKg,
  onSave,
  onClose,
}: {
  initialKg: number | null;
  onSave: (kg: number) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(Math.round((initialKg ?? 80) * 10) / 10);

  const step = (delta: number) =>
    setValue((v) => Math.round(Math.max(30, Math.min(200, v + delta)) * 10) / 10);

  return (
    <div className="bottomsheet-backdrop" onClick={onClose}>
      <div className="bottomsheet" onClick={(event) => event.stopPropagation()}>
        <h2 className="bottomsheet__title">Быстрое взвешивание</h2>
        <p className="hint">Точка встанет на график с сегодняшней датой и временем.</p>

        <div className="weigh__row">
          <button type="button" className="weigh__round" onClick={() => step(-0.1)} aria-label="Минус 100 грамм">
            −
          </button>
          <div className="weigh__value">
            {value.toFixed(1)} <span className="hint">кг</span>
          </div>
          <button type="button" className="weigh__round" onClick={() => step(0.1)} aria-label="Плюс 100 грамм">
            +
          </button>
        </div>

        <div className="chips">
          {PRESETS.map((delta) => (
            <button key={delta} type="button" className="chip" onClick={() => step(delta)}>
              {delta > 0 ? `+${delta}` : delta}
            </button>
          ))}
        </div>

        <input
          className="range"
          type="range"
          min={30}
          max={150}
          step={0.1}
          value={value}
          onChange={(event) => setValue(Number(event.target.value))}
          aria-label="Вес тела"
        />

        <button
          type="button"
          className="button button--primary"
          onClick={() => onSave(Math.round(value * 10) / 10)}
        >
          Сохранить
        </button>
        <button type="button" className="button button--ghost" onClick={onClose}>
          Отмена
        </button>
      </div>
    </div>
  );
}
