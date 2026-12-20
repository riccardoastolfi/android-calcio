import { FORMATION_NAMES, type Tactics } from "../../engine";
import {
  MENTALITY_LABELS,
  MENTALITY_ORDER,
  TACTIC_SLIDERS,
  type TacticSliderKey,
} from "./helpers";

interface InMatchTacticsProps {
  tactics: Tactics;
  onChange: (tactics: Tactics) => void;
}

const FIELD_LABEL_STYLE = {
  display: "block",
  fontSize: 11,
  fontWeight: 700,
  color: "#d6e4bd",
  marginBottom: 3,
  textTransform: "uppercase",
} as const;

export default function InMatchTactics({
  tactics,
  onChange,
}: InMatchTacticsProps) {
  const setSlider = (key: TacticSliderKey, value: number) => {
    onChange({ ...tactics, [key]: value } as Tactics);
  };

  return (
    <div className="space-y-3">
      <div>
        <span style={FIELD_LABEL_STYLE}>Modulo</span>
        <div
          className="cm-subtabs"
          style={{ flexWrap: "wrap", overflowX: "visible" }}
        >
          {FORMATION_NAMES.map((formation) => (
            <button
              key={formation}
              type="button"
              aria-pressed={tactics.formation === formation}
              onClick={() => onChange({ ...tactics, formation })}
              className={`cm-subtab${tactics.formation === formation ? " is-active" : ""}`}
            >
              {formation}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span style={FIELD_LABEL_STYLE}>Mentalità</span>
        <div
          className="cm-subtabs"
          style={{ flexWrap: "wrap", overflowX: "visible" }}
        >
          {MENTALITY_ORDER.map((mentality) => (
            <button
              key={mentality}
              type="button"
              aria-pressed={tactics.mentality === mentality}
              onClick={() => onChange({ ...tactics, mentality })}
              className={`cm-subtab${tactics.mentality === mentality ? " is-active" : ""}`}
            >
              {MENTALITY_LABELS[mentality]}
            </button>
          ))}
        </div>
      </div>

      <div className="cm-subpanel grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
        {TACTIC_SLIDERS.map((slider) => {
          const value = tactics[slider.key];
          return (
            <label key={slider.key} className="block">
              <span className="flex items-center justify-between text-[11px]">
                <span style={{ fontWeight: 700 }}>{slider.label}</span>
                <span style={{ fontWeight: 700, color: "var(--cm-yellow)" }}>
                  {value}
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={value}
                onChange={(event) =>
                  setSlider(slider.key, Number(event.target.value))
                }
                aria-label={slider.label}
                className="mt-0.5 w-full"
              />
              <span
                className="flex justify-between uppercase"
                style={{ fontSize: 10, color: "#bdcea6" }}
              >
                <span>{slider.lowLabel}</span>
                <span>{slider.highLabel}</span>
              </span>
            </label>
          );
        })}
      </div>

      <p className="cm-note" style={{ margin: 0 }}>
        Le modifiche valgono subito per il resto della partita e restano anche
        per le prossime giornate. Se cambi modulo, i giocatori in campo vengono
        riassegnati ai nuovi ruoli.
      </p>
    </div>
  );
}
