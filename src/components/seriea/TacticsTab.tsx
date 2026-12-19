import { useState } from "react";
import {
  FORMATION_NAMES,
  getFormationSlots,
  type FormationName,
  type Mentality,
  type Tactics,
} from "../../engine";
import {
  assignLineupPlayer,
  buildAutoLineup,
  getSquadForClub,
  type PlayerClubOverrides,
} from "../../local/dataset";
import {
  MENTALITY_LABELS,
  MENTALITY_ORDER,
  ROLE_LABELS,
  TACTIC_SLIDERS,
  type TacticSliderKey,
} from "./helpers";

interface TacticsTabProps {
  clubId: string;
  playerClubs?: PlayerClubOverrides;
  tactics: Tactics;
  lineup: Record<string, string>;
  onSave: (patch: { tactics?: Tactics; lineup?: Record<string, string> }) => void;
}

function shortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1] : fullName;
}

export default function TacticsTab({
  clubId,
  playerClubs,
  tactics,
  lineup,
  onSave,
}: TacticsTabProps) {
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const slots = getFormationSlots(tactics.formation);
  const squad = getSquadForClub(clubId, playerClubs);
  const playersById = new Map(squad.map((player) => [player.id, player]));
  const selectedSlot = slots.find((slot) => slot.id === selectedSlotId) ?? null;
  const squadSorted = [...squad].sort(
    (a, b) => b.estimated.currentAbility - a.estimated.currentAbility,
  );

  const setSlider = (key: TacticSliderKey, value: number) => {
    onSave({ tactics: { ...tactics, [key]: value } as Tactics });
  };

  const handleFormationChange = (formation: FormationName) => {
    setSelectedSlotId(null);
    onSave({
      tactics: { ...tactics, formation },
      lineup: buildAutoLineup(clubId, formation, playerClubs),
    });
  };

  return (
    <div className="grid gap-2.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="cm-panel">
        <div className="cm-panel-head">
          Formazione
          <button
            type="button"
            onClick={() => {
              setSelectedSlotId(null);
              onSave({
                lineup: buildAutoLineup(clubId, tactics.formation, playerClubs),
              });
            }}
            className="cm-btn cm-btn-sm"
          >
            XI automatico
          </button>
        </div>
        <div className="cm-panel-body space-y-3">
          <div className="cm-pitch">
            <div className="cm-pitch-line pointer-events-none absolute inset-x-0 top-1/2 h-px border-t border-white/50" />
            <div className="cm-pitch-line pointer-events-none absolute left-1/2 top-1/2 h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/50" />
            <div className="cm-pitch-line pointer-events-none absolute inset-x-[22%] top-0 h-[12%] border-x border-b border-white/50" />
            <div className="cm-pitch-line pointer-events-none absolute inset-x-[22%] bottom-0 h-[12%] border-x border-t border-white/50" />

            {slots.map((slot) => {
              const playerId = lineup[slot.id];
              const player = playerId ? playersById.get(playerId) : undefined;
              const selected = selectedSlotId === slot.id;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => setSelectedSlotId(selected ? null : slot.id)}
                  title={`${slot.label} — ${player?.documented.name ?? "vuoto"}`}
                  className={`cm-pitch-slot${selected ? " is-selected" : ""}`}
                  style={{
                    left: `${slot.x * 100}%`,
                    top: `${(1 - slot.y) * 100}%`,
                  }}
                >
                  <span className="slot-role">{slot.label}</span>
                  <span className="slot-name">
                    {player ? shortName(player.documented.name) : "—"}
                  </span>
                </button>
              );
            })}
          </div>

          <p className="cm-note" style={{ textAlign: "center", margin: 0 }}>
            Tocca un giocatore sul campo per cambiarlo di ruolo.
          </p>

          {selectedSlot && (
            <div className="cm-subpanel">
              <div
                className="flex items-center justify-between gap-2"
                style={{ marginBottom: 6 }}
              >
                <span style={{ fontWeight: 700, fontSize: 12 }}>
                  Slot {selectedSlot.label} — {ROLE_LABELS[selectedSlot.role]}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedSlotId(null)}
                  className="cm-btn cm-btn-sm"
                >
                  Chiudi
                </button>
              </div>
              <select
                aria-label={`Giocatore per lo slot ${selectedSlot.label}`}
                value={lineup[selectedSlot.id] ?? ""}
                onChange={(event) => {
                  const playerId = event.target.value;
                  if (!playerId) return;
                  onSave({
                    lineup: assignLineupPlayer(lineup, selectedSlot.id, playerId),
                  });
                }}
                className="w-full"
              >
                {squadSorted.map((player) => (
                  <option key={player.id} value={player.id}>
                    {player.documented.name} — {ROLE_LABELS[player.estimated.role]} (
                    {player.estimated.currentAbility})
                  </option>
                ))}
              </select>
              <p className="cm-note" style={{ margin: "6px 0 0" }}>
                Se scegli un giocatore già in campo, i due si scambiano di posto.
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="cm-panel">
        <div className="cm-panel-head">Modulo e tattica</div>
        <div className="cm-panel-body space-y-3">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="block">
              <span
                className="block"
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: "#d6e4bd",
                  marginBottom: 3,
                  textTransform: "uppercase",
                }}
              >
                Modulo
              </span>
              <select
                value={tactics.formation}
                onChange={(event) =>
                  handleFormationChange(event.target.value as FormationName)
                }
                className="w-full"
              >
                {FORMATION_NAMES.map((formation) => (
                  <option key={formation} value={formation}>
                    {formation}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span
                className="block"
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: "#d6e4bd",
                  marginBottom: 3,
                  textTransform: "uppercase",
                }}
              >
                Mentalità
              </span>
              <select
                value={tactics.mentality}
                onChange={(event) =>
                  onSave({
                    tactics: {
                      ...tactics,
                      mentality: event.target.value as Mentality,
                    },
                  })
                }
                className="w-full"
              >
                {MENTALITY_ORDER.map((mentality) => (
                  <option key={mentality} value={mentality}>
                    {MENTALITY_LABELS[mentality]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="cm-subpanel space-y-2.5">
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
        </div>
      </section>
    </div>
  );
}
