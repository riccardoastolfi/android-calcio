import { useState } from "react";
import {
  FORMATION_NAMES,
  getFormationSlots,
  playerSlotRating,
  roleFamiliarity,
  type FormationName,
  type FormationSlotSpec,
  type Tactics,
} from "../../engine";
import { toSimPlayer } from "../../data/simAdapter";
import {
  YELLOW_SUSPENSION_THRESHOLD,
  type DisciplineState,
} from "../../local/discipline";
import {
  assignLineupPlayer,
  buildAutoLineup,
  getSquadForClub,
  SNAPSHOT_DATE,
  type PlayerClubOverrides,
  type PlayerDevelopment,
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
  playerDevelopment?: PlayerDevelopment;
  tactics: Tactics;
  lineup: Record<string, string>;
  discipline?: DisciplineState;
  onSave: (patch: { tactics?: Tactics; lineup?: Record<string, string> }) => void;
}

function shortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1] : fullName;
}

const FIELD_LABEL_STYLE = {
  display: "block",
  fontSize: 11,
  fontWeight: 700,
  color: "#d6e4bd",
  marginBottom: 3,
  textTransform: "uppercase",
} as const;

export default function TacticsTab({
  clubId,
  playerClubs,
  playerDevelopment,
  tactics,
  lineup,
  discipline,
  onSave,
}: TacticsTabProps) {
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const slots = getFormationSlots(tactics.formation);
  const squad = getSquadForClub(clubId, playerClubs, playerDevelopment);
  const playersById = new Map(squad.map((player) => [player.id, player]));
  const selectedSlot = slots.find((slot) => slot.id === selectedSlotId) ?? null;

  const slotByPlayerId = new Map<string, FormationSlotSpec>();
  for (const slot of slots) {
    const playerId = lineup[slot.id];
    if (playerId) slotByPlayerId.set(playerId, slot);
  }

  const suspensionOf = (playerId: string | undefined): number =>
    playerId ? (discipline?.[playerId]?.suspendedMatches ?? 0) : 0;

  const suspendedOnPitch = slots.flatMap((slot) => {
    const playerId = lineup[slot.id];
    const player = playerId ? playersById.get(playerId) : undefined;
    const suspendedMatches = suspensionOf(playerId);
    return player && suspendedMatches > 0 ? [{ slot, player, suspendedMatches }] : [];
  });

  const isOutOfRole = (slot: FormationSlotSpec, playerId: string | undefined) => {
    const player = playerId ? playersById.get(playerId) : undefined;
    if (!player) return false;
    const familiarity = roleFamiliarity(
      slot.role,
      player.estimated.role,
      player.estimated.alternateRoles,
    );
    return familiarity.level === 0 && familiarity.multiplier < 0.7;
  };

  const outOfRolePlayers = slots.flatMap((slot) => {
    const playerId = lineup[slot.id];
    const player = playerId ? playersById.get(playerId) : undefined;
    if (!player || !isOutOfRole(slot, playerId)) return [];
    return [{ slot, player }];
  });

  const slotCandidates = selectedSlot
    ? squad
        .map((player) => {
          const familiarity = roleFamiliarity(
            selectedSlot.role,
            player.estimated.role,
            player.estimated.alternateRoles,
          );
          const entryDiscipline = discipline?.[player.id];
          return {
            player,
            fit: playerSlotRating(
              toSimPlayer(player, SNAPSHOT_DATE),
              selectedSlot.role,
            ),
            outOfRole:
              familiarity.level === 0 && familiarity.multiplier < 0.7,
            alternateRole: familiarity.level === 2,
            adaptedRole:
              familiarity.level === 0 && familiarity.multiplier >= 0.7,
            yellowCards: entryDiscipline?.yellowCards ?? 0,
            suspendedMatches: entryDiscipline?.suspendedMatches ?? 0,
          };
        })
        .sort(
          (a, b) =>
            Number(a.suspendedMatches > 0) - Number(b.suspendedMatches > 0) ||
            b.fit - a.fit ||
            b.player.estimated.currentAbility - a.player.estimated.currentAbility ||
            a.player.documented.name.localeCompare(b.player.documented.name, "it"),
        )
    : [];

  const setSlider = (key: TacticSliderKey, value: number) => {
    onSave({ tactics: { ...tactics, [key]: value } as Tactics });
  };

  const handleFormationChange = (formation: FormationName) => {
    setSelectedSlotId(null);
    onSave({
      tactics: { ...tactics, formation },
      lineup: buildAutoLineup(
        clubId,
        formation,
        playerClubs,
        discipline,
        playerDevelopment,
      ),
    });
  };

  const handleSlotClick = (slotId: string) => {
    if (!selectedSlotId) {
      setSelectedSlotId(slotId);
      return;
    }
    if (selectedSlotId === slotId) {
      setSelectedSlotId(null);
      return;
    }
    // Two slots touched in a row: swap the players.
    const next: Record<string, string> = { ...lineup };
    const firstPlayer = next[selectedSlotId];
    const secondPlayer = next[slotId];
    if (firstPlayer) next[slotId] = firstPlayer;
    else delete next[slotId];
    if (secondPlayer) next[selectedSlotId] = secondPlayer;
    else delete next[selectedSlotId];
    onSave({ lineup: next });
    setSelectedSlotId(null);
  };

  const handlePickPlayer = (playerId: string) => {
    if (!selectedSlot || suspensionOf(playerId) > 0) return;
    onSave({
      lineup: assignLineupPlayer(lineup, selectedSlot.id, playerId),
    });
    setSelectedSlotId(null);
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
                lineup: buildAutoLineup(
                  clubId,
                  tactics.formation,
                  playerClubs,
                  discipline,
                  playerDevelopment,
                ),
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
              const outOfRole = isOutOfRole(slot, playerId);
              const suspendedMatches = suspensionOf(playerId);
              const suspended = suspendedMatches > 0;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => handleSlotClick(slot.id)}
                  title={`${slot.label} — ${player?.documented.name ?? "vuoto"}${suspended ? " · SQUALIFICATO" : outOfRole ? " · FUORI RUOLO" : ""}`}
                  aria-pressed={selected}
                  className={`cm-pitch-slot${selected ? " is-selected" : ""}${outOfRole ? " is-out-of-role" : ""}${suspended ? " is-suspended" : ""}`}
                  style={{
                    left: `${slot.x * 100}%`,
                    top: `${(1 - slot.y) * 100}%`,
                  }}
                >
                  <span className="slot-role">{slot.label}</span>
                  <span className="slot-name">
                    {player ? shortName(player.documented.name) : "—"}
                  </span>
                  {suspended ? (
                    <span className="slot-warn">Squalificato</span>
                  ) : (
                    outOfRole && <span className="slot-warn">⚠ Fuori ruolo</span>
                  )}
                </button>
              );
            })}
          </div>

          {suspendedOnPitch.length > 0 && (
            <div className="cm-banner cm-banner-danger" role="status">
              <strong>Squalificati in campo:</strong>{" "}
              {suspendedOnPitch.map(({ slot, player, suspendedMatches }, index) => (
                <span key={player.id}>
                  {index > 0 ? " · " : ""}
                  {player.documented.name} in {slot.label} (
                  {suspendedMatches}{" "}
                  {suspendedMatches === 1 ? "giornata" : "giornate"}). Sostituiscilo
                  prima di giocare.
                </span>
              ))}
            </div>
          )}

          {outOfRolePlayers.length > 0 && (
            <div className="cm-banner cm-banner-danger" role="status">
              <strong>Fuori ruolo:</strong>{" "}
              {outOfRolePlayers.map(({ slot, player }, index) => (
                <span key={player.id}>
                  {index > 0 ? " · " : ""}
                  {player.documented.name} in {slot.label} (ruolo naturale:{" "}
                  {ROLE_LABELS[player.estimated.role]})
                </span>
              ))}
            </div>
          )}

          <p className="cm-note" style={{ textAlign: "center", margin: 0 }}>
            Tocca uno slot per scegliere il giocatore, oppure tocca due slot
            per scambiarli. In rosso gli slot con giocatori fuori ruolo.
          </p>

          {selectedSlot && (
            <div className="cm-subpanel">
              <div
                className="flex items-center justify-between gap-2"
                style={{ marginBottom: 6 }}
              >
                <span style={{ fontWeight: 700, fontSize: 12 }}>
                  Scegli per {selectedSlot.label} —{" "}
                  {ROLE_LABELS[selectedSlot.role]}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedSlotId(null)}
                  className="cm-btn cm-btn-sm"
                >
                  Chiudi
                </button>
              </div>

              <div
                className="cm-table-wrap"
                style={{ maxHeight: 300, overflowY: "auto" }}
              >
                <table className="cm-table">
                  <thead>
                    <tr>
                      <th>Giocatore</th>
                      <th className="cm-center">CA</th>
                      <th className="cm-center">Idoneità</th>
                      <th>Stato</th>
                    </tr>
                  </thead>
                  <tbody>
                    {slotCandidates.map(
                      ({
                        player,
                        fit,
                        outOfRole,
                        alternateRole,
                        adaptedRole,
                        yellowCards,
                        suspendedMatches,
                      }) => {
                      const assignedSlot = slotByPlayerId.get(player.id);
                      const isCurrent = assignedSlot?.id === selectedSlot.id;
                      const suspended = suspendedMatches > 0;
                      const onWarning = yellowCards === YELLOW_SUSPENSION_THRESHOLD - 1;
                      const fitColor = suspended
                        ? "var(--cm-muted)"
                        : fit >= 15
                          ? "#ffe36a"
                          : fit >= 10
                            ? "#eef4df"
                            : "#ff9a86";
                      return (
                        <tr
                          key={player.id}
                          className={`cm-row-click${isCurrent ? " is-selected" : ""}${suspended ? " cm-row-disabled" : ""}`}
                          onClick={() => handlePickPlayer(player.id)}
                          onKeyDown={(event) => {
                            if (suspended) return;
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              handlePickPlayer(player.id);
                            }
                          }}
                          tabIndex={suspended ? -1 : 0}
                          aria-disabled={suspended || undefined}
                          aria-label={`Metti ${player.documented.name} in ${selectedSlot.label}`}
                        >
                          <td>
                            <span style={{ fontWeight: 700 }}>
                              {outOfRole ? "⚠ " : ""}
                              {player.documented.shirtNumber ?? "–"}{" "}
                              {player.documented.name}
                            </span>
                            <span
                              style={{
                                display: "block",
                                fontSize: 10,
                                color: isCurrent
                                  ? "#1e2b0e"
                                  : outOfRole
                                    ? "#ffb5a5"
                                    : "var(--cm-muted)",
                                fontWeight: outOfRole ? 700 : 400,
                              }}
                            >
                              {ROLE_LABELS[player.estimated.role]}
                              {outOfRole
                                ? " · fuori ruolo"
                                : alternateRole
                                  ? " · ruolo alternativo"
                                  : adaptedRole
                                    ? " · ruolo adattato"
                                    : ""}
                            </span>
                            {(yellowCards > 0 || suspended) && (
                              <span
                                style={{
                                  display: "block",
                                  fontSize: 10,
                                  color: suspended
                                    ? "#ffb5a5"
                                    : onWarning
                                      ? "#ffe36a"
                                      : isCurrent
                                        ? "#3a2f0a"
                                        : "var(--cm-muted)",
                                  fontWeight: onWarning || suspended ? 700 : 400,
                                }}
                              >
                                {yellowCards > 0
                                  ? `${yellowCards} ${yellowCards === 1 ? "giallo" : "gialli"}`
                                  : ""}
                                {yellowCards > 0 && suspended ? " · " : ""}
                                {suspended
                                  ? `squalificato ${suspendedMatches} ${suspendedMatches === 1 ? "giornata" : "giornate"}`
                                  : onWarning
                                    ? " · in diffida"
                                    : ""}
                              </span>
                            )}
                          </td>
                          <td className="cm-center">
                            {player.estimated.currentAbility}
                          </td>
                          <td
                            className="cm-center"
                            style={{
                              fontWeight: 700,
                              color: isCurrent ? "#1e2b0e" : fitColor,
                            }}
                          >
                            {fit.toFixed(1)}
                          </td>
                          <td>
                            {suspended ? (
                              <span
                                className="cm-chip cm-chip-red"
                                title={`Squalificato per ${suspendedMatches} ${suspendedMatches === 1 ? "giornata" : "giornate"}`}
                              >
                                Squalificato
                              </span>
                            ) : isCurrent ? (
                              <span
                                className="cm-chip cm-chip-gold"
                                title="Già in questo slot"
                              >
                                Qui
                              </span>
                            ) : assignedSlot ? (
                              <span
                                className="cm-chip"
                                title={`In campo come ${assignedSlot.label}`}
                              >
                                In campo
                              </span>
                            ) : (
                              <span className="cm-chip">Panchina</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <p className="cm-note" style={{ margin: "6px 0 0" }}>
                Clicca un giocatore per metterlo in questo slot. Se è già in
                campo, i due si scambiano di posto. Idoneità: quanto è adatto
                al ruolo, da 1 a 20. ⚠ = fuori ruolo. I giocatori squalificati
                non si possono schierare; con 5 gialli scatta una giornata di
                squalifica.
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="cm-panel">
        <div className="cm-panel-head">Modulo e tattica</div>
        <div className="cm-panel-body space-y-3">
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
                  onClick={() => handleFormationChange(formation)}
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
                  onClick={() =>
                    onSave({ tactics: { ...tactics, mentality } })
                  }
                  className={`cm-subtab${tactics.mentality === mentality ? " is-active" : ""}`}
                >
                  {MENTALITY_LABELS[mentality]}
                </button>
              ))}
            </div>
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
