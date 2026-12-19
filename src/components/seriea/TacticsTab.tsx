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
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-heading text-sm font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
            Formazione
          </h3>
          <button
            type="button"
            onClick={() => {
              setSelectedSlotId(null);
              onSave({ lineup: buildAutoLineup(clubId, tactics.formation, playerClubs) });
            }}
            className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 shadow-sm transition-colors hover:border-accent-400 hover:text-accent-600 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-200 dark:hover:text-accent-400"
          >
            XI automatico
          </button>
        </div>

        <div className="relative mx-auto aspect-[3/4] w-full max-w-sm overflow-hidden rounded-2xl border-2 border-green-300/40 bg-gradient-to-b from-green-600 to-green-800 shadow-lg">
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/30" />
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/30" />
          <div className="pointer-events-none absolute inset-x-[22%] top-0 h-[12%] border-x border-b border-white/30" />
          <div className="pointer-events-none absolute inset-x-[22%] bottom-0 h-[12%] border-x border-t border-white/30" />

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
                className={`absolute z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5 rounded-lg bg-navy-900/85 px-1.5 py-1 text-center text-white shadow transition-all hover:bg-navy-900 ${
                  selected ? "z-20 ring-2 ring-accent-400" : ""
                }`}
                style={{
                  left: `${slot.x * 100}%`,
                  top: `${(1 - slot.y) * 100}%`,
                }}
              >
                <span className="text-[9px] font-bold uppercase tracking-wide text-accent-300">
                  {slot.label}
                </span>
                <span className="max-w-[78px] truncate text-[10px] font-semibold leading-tight">
                  {player ? shortName(player.documented.name) : "—"}
                </span>
              </button>
            );
          })}
        </div>

        <p className="text-center text-xs text-gray-500 dark:text-gray-400">
          Tocca un giocatore sul campo per cambiarlo di ruolo.
        </p>

        {selectedSlot && (
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-navy-600 dark:bg-navy-800">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                Slot {selectedSlot.label} — {ROLE_LABELS[selectedSlot.role]}
              </p>
              <button
                type="button"
                onClick={() => setSelectedSlotId(null)}
                className="text-xs text-gray-500 underline hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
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
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-navy-600 dark:bg-navy-700 dark:text-gray-100"
            >
              {squadSorted.map((player) => (
                <option key={player.id} value={player.id}>
                  {player.documented.name} — {ROLE_LABELS[player.estimated.role]} (
                  {player.estimated.currentAbility})
                </option>
              ))}
            </select>
            <p className="mt-2 text-[11px] text-gray-400">
              Se scegli un giocatore già in campo, i due si scambiano di posto.
            </p>
          </div>
        )}
      </section>

      <section className="space-y-4">
        <h3 className="font-heading text-sm font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
          Modulo e tattica
        </h3>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-gray-500 dark:text-gray-400">
              Modulo
            </span>
            <select
              value={tactics.formation}
              onChange={(event) =>
                handleFormationChange(event.target.value as FormationName)
              }
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-900 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-100"
            >
              {FORMATION_NAMES.map((formation) => (
                <option key={formation} value={formation}>
                  {formation}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-gray-500 dark:text-gray-400">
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
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-900 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-100"
            >
              {MENTALITY_ORDER.map((mentality) => (
                <option key={mentality} value={mentality}>
                  {MENTALITY_LABELS[mentality]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-navy-600 dark:bg-navy-800">
          {TACTIC_SLIDERS.map((slider) => {
            const value = tactics[slider.key];
            return (
              <label key={slider.key} className="block">
                <span className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-gray-700 dark:text-gray-200">
                    {slider.label}
                  </span>
                  <span className="font-bold text-primary-600 dark:text-primary-400">
                    {value}
                  </span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={value}
                  onChange={(event) => setSlider(slider.key, Number(event.target.value))}
                  aria-label={slider.label}
                  className="mt-1 w-full accent-primary-500"
                />
                <span className="flex justify-between text-[10px] uppercase tracking-wide text-gray-400">
                  <span>{slider.lowLabel}</span>
                  <span>{slider.highLabel}</span>
                </span>
              </label>
            );
          })}
        </div>
      </section>
    </div>
  );
}
