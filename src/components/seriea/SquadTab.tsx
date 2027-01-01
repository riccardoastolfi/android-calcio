import { Fragment, useState, type ReactNode } from "react";
import {
  getFormationSlots,
  roleFamiliarity,
  type FormationName,
} from "../../engine";
import type { PlayerRecord, PositionGroup } from "../../data/schema";
import {
  getPlayerAge,
  getSortedSquad,
  type PlayerClubOverrides,
  type PlayerDevelopment,
} from "../../local/dataset";
import {
  getPlayerDiscipline,
  YELLOW_SUSPENSION_THRESHOLD,
  type DisciplineState,
  type PlayerDiscipline,
} from "../../local/discipline";
import {
  TRAINING_FOCUS_DESCRIPTIONS,
  TRAINING_FOCUS_LABELS,
  TRAINING_FOCUS_ORDER,
  type SeasonPlayerStats,
  type SeasonStatsState,
  type TrainingFocus,
} from "../../local/development";
import {
  TRAINING_INTENSITY_DESCRIPTIONS,
  TRAINING_INTENSITY_LABELS,
  TRAINING_INTENSITY_ORDER,
} from "../../local/careerExtras";
import type { TrainingIntensity, TrainingReport } from "../../local/storage";
import { moraleFace } from "../../local/managerLife";
import { formatSeasonLabel } from "../../local/fixtures";
import {
  getPlayerInjury,
  type InjuryState,
  type PlayerInjury,
} from "../../local/injuries";
import { youthAgeAt, type YouthProspect } from "../../local/youth";
import {
  INDIVIDUAL_FOCUS_DESCRIPTIONS,
  INDIVIDUAL_FOCUS_LABELS,
  INDIVIDUAL_FOCUS_ORDER,
  MAX_INDIVIDUAL_PLAYERS,
  type IndividualFocus,
} from "../../local/clubLife";
import {
  adjustMarketValueForPerformance,
  estimateMarketValue,
  estimateWage,
  formatContractEnd,
  formatEuro,
  performanceValueFactor,
  type PlayerContractState,
} from "../../local/transfers";
import { PlayerLink } from "./PlayerLink";
import {
  ATTRIBUTE_GROUPS,
  ATTRIBUTE_LABELS,
  POSITION_GROUP_LABELS,
  POSITION_GROUP_ORDER,
  ROLE_LABELS,
  formatBirthDate,
  formatFoot,
} from "./helpers";

interface SquadTabProps {
  clubId: string;
  playerClubs?: PlayerClubOverrides;
  playerDevelopment?: PlayerDevelopment;
  season?: number;
  discipline?: DisciplineState;
  injuries?: InjuryState;
  contracts?: Record<string, PlayerContractState>;
  trainingFocus?: TrainingFocus;
  onTrainingFocusChange?: (focus: TrainingFocus) => void;
  trainingIntensity?: TrainingIntensity;
  onTrainingIntensityChange?: (intensity: TrainingIntensity) => void;
  trainingReport?: TrainingReport;
  playerMorale?: Record<string, number>;
  seasonStats?: SeasonStatsState;
  abilityHistory?: Record<string, { season: number; ability: number }[]>;
  lineup?: Record<string, string>;
  formation?: FormationName;
  onAutoLineup?: () => void;
  youth?: readonly YouthProspect[];
  onPromoteYouth?: (prospectId: string) => string | null;
  individualTraining?: Record<string, IndividualFocus>;
  onSetIndividualTraining?: (
    playerId: string,
    focus: IndividualFocus | null,
  ) => string | null;
}

type SquadFilter = "ALL" | PositionGroup;

export default function SquadTab({
  clubId,
  playerClubs,
  playerDevelopment,
  season = 1,
  discipline,
  injuries,
  contracts,
  trainingFocus = "balanced",
  onTrainingFocusChange,
  trainingIntensity = "medium",
  onTrainingIntensityChange,
  trainingReport,
  playerMorale,
  seasonStats,
  abilityHistory,
  lineup,
  formation,
  onAutoLineup,
  youth = [],
  onPromoteYouth,
  individualTraining = {},
  onSetIndividualTraining,
}: SquadTabProps) {
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [individualPlayerId, setIndividualPlayerId] = useState<string>("");
  const [individualFocus, setIndividualFocus] = useState<IndividualFocus>("attack");
  const [individualMessage, setIndividualMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState<SquadFilter>("ALL");
  const [confirmYouthId, setConfirmYouthId] = useState<string | null>(null);
  const [youthMessage, setYouthMessage] = useState<string | null>(null);
  const [lineupMessage, setLineupMessage] = useState<string | null>(null);
  const squad = getSortedSquad(clubId, playerClubs, playerDevelopment);
  const visible =
    filter === "ALL"
      ? squad
      : squad.filter((player) => player.documented.positionGroup === filter);

  const ages = squad
    .map((player) => getPlayerAge(player, season))
    .filter((age): age is number => age !== undefined);
  const averageAge =
    ages.length > 0 ? ages.reduce((sum, age) => sum + age, 0) / ages.length : null;
  const averageAbility =
    squad.length > 0
      ? squad.reduce((sum, player) => sum + player.estimated.currentAbility, 0) /
        squad.length
      : 0;
  const bestPlayer = squad.reduce<PlayerRecord | null>((best, player) => {
    if (!best) return player;
    return player.estimated.currentAbility > best.estimated.currentAbility
      ? player
      : best;
  }, null);
  const valueOf = (player: PlayerRecord): number =>
    adjustMarketValueForPerformance(estimateMarketValue(player, { season }), seasonStats?.[player.id]);
  const totalValue = squad.reduce((sum, player) => sum + valueOf(player), 0);
  const totalWage = squad.reduce(
    (sum, player) =>
      sum +
      (contracts?.[player.id]?.wage ??
        estimateWage(estimateMarketValue(player, { season }))),
    0,
  );
  const foreignCount = squad.filter(
    (player) => player.documented.nationalityCode !== "ITA",
  ).length;
  const nationalityCount = new Set(
    squad.map((player) => player.documented.nationalityCode),
  ).size;
  const suspendedCount = squad.filter(
    (player) => getPlayerDiscipline(discipline, player.id).suspendedMatches > 0,
  ).length;
  const injuredCount = squad.filter(
    (player) => getPlayerInjury(injuries, player.id) !== null,
  ).length;
  const warnedCount = squad.filter((player) => {
    const entry = getPlayerDiscipline(discipline, player.id);
    return (
      entry.suspendedMatches === 0 &&
      entry.yellowCards === YELLOW_SUSPENSION_THRESHOLD - 1
    );
  }).length;
  const groupRows = POSITION_GROUP_ORDER.map((group) => {
    const players = squad.filter(
      (player) => player.documented.positionGroup === group,
    );
    const groupAges = players
      .map((player) => getPlayerAge(player, season))
      .filter((age): age is number => age !== undefined);
    return {
      group,
      count: players.length,
      avgAge:
        groupAges.length > 0
          ? groupAges.reduce((sum, age) => sum + age, 0) / groupAges.length
          : null,
      avgAbility:
        players.length > 0
          ? players.reduce(
              (sum, player) => sum + player.estimated.currentAbility,
              0,
            ) / players.length
          : 0,
      value: players.reduce((sum, player) => sum + valueOf(player), 0),
    };
  });

  const formationSlots = formation ? getFormationSlots(formation) : [];
  const squadById = new Map(squad.map((player) => [player.id, player]));
  const lineupEntries = formationSlots.map((slot) => ({
    slot,
    player: lineup?.[slot.id] ? squadById.get(lineup[slot.id]) : undefined,
  }));
  const missingSlots = lineupEntries.filter((entry) => !entry.player);
  const unavailableStarters = lineupEntries.flatMap((entry) => {
    if (!entry.player) return [];
    const suspension = getPlayerDiscipline(discipline, entry.player.id).suspendedMatches;
    const injury = getPlayerInjury(injuries, entry.player.id);
    const reasons: string[] = [];
    if (suspension > 0) {
      reasons.push(`squalificato ${suspension} ${suspension === 1 ? "giornata" : "giornate"}`);
    }
    if (injury) {
      reasons.push(
        `${injury.label} (${injury.matchesOut} ${injury.matchesOut === 1 ? "giornata" : "giornate"})`,
      );
    }
    return reasons.length > 0
      ? [{ player: entry.player, reason: reasons.join(" · ") }]
      : [];
  });
  const outOfRoleStarters = lineupEntries.flatMap((entry) => {
    if (!entry.player) return [];
    const familiarity = roleFamiliarity(
      entry.slot.role,
      entry.player.estimated.role,
      entry.player.estimated.alternateRoles,
    );
    return familiarity.level === 0 && familiarity.multiplier < 0.7
      ? [{ player: entry.player, role: entry.slot.role }]
      : [];
  });
  const weekDelta = new Map<string, number>();
  for (const gain of trainingReport?.gains ?? []) {
    weekDelta.set(gain.playerId, gain.to - gain.from);
  }
  for (const loss of trainingReport?.declines ?? []) {
    weekDelta.set(loss.playerId, loss.to - loss.from);
  }

  return (
    <>
    <section className="cm-panel">
      <div className="cm-panel-head">
        Statistiche squadra <small>{squad.length} in rosa · stime del progetto</small>
      </div>
      <div className="cm-panel-body space-y-2.5">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <SquadStatCard
            label="Età media"
            value={averageAge !== null ? `${averageAge.toFixed(1)} anni` : "–"}
            detail={`${ages.length}/${squad.length} con età nota`}
          />
          <SquadStatCard
            label="Abilità media"
            value={`${averageAbility.toFixed(1)}/20`}
            detail={
              bestPlayer ? (
                <>
                  Migliore:{" "}
                  <PlayerLink playerId={bestPlayer.id}>
                    {bestPlayer.documented.name}
                  </PlayerLink>{" "}
                  ({bestPlayer.estimated.currentAbility})
                </>
              ) : (
                "–"
              )
            }
          />
          <SquadStatCard
            label="Valore rosa"
            value={formatEuro(totalValue)}
            detail={`Media ${formatEuro(squad.length > 0 ? totalValue / squad.length : 0)}`}
          />
          <SquadStatCard
            label="Monte ingaggi"
            value={`${formatEuro(totalWage)}/sett`}
            detail={`Media ${formatEuro(squad.length > 0 ? totalWage / squad.length : 0)}/sett`}
          />
          <SquadStatCard
            label="Stranieri"
            value={`${foreignCount}`}
            detail={`${nationalityCount} nazionalità in rosa`}
          />
          <SquadStatCard
            label="Disponibili"
            value={`${Math.max(0, squad.length - suspendedCount - injuredCount)}`}
            detail={`${suspendedCount} squalificati · ${injuredCount} infortunati · ${warnedCount} in diffida`}
          />
        </div>
        <div className="cm-table-wrap">
          <table className="cm-table cm-squad-stats-table">
            <thead>
              <tr>
                <th>Reparto</th>
                <th className="cm-center">Giocatori</th>
                <th className="cm-center">Età media</th>
                <th className="cm-center">Abilità media</th>
                <th className="cm-num">Valore</th>
              </tr>
            </thead>
            <tbody>
              {groupRows.map((row) => (
                <tr key={row.group}>
                  <td>{POSITION_GROUP_LABELS[row.group]}</td>
                  <td className="cm-center">{row.count}</td>
                  <td className="cm-center">
                    {row.avgAge !== null ? row.avgAge.toFixed(1) : "–"}
                  </td>
                  <td className="cm-center">
                    {row.count > 0 ? `${row.avgAbility.toFixed(1)}/20` : "–"}
                  </td>
                  <td className="cm-num">{formatEuro(row.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    {onAutoLineup && formation && (
      <section className="cm-panel">
        <div className="cm-panel-head">
          Formazione titolare{" "}
          <small>
            {formation} · {formationSlots.length - missingSlots.length}/{formationSlots.length} in campo
          </small>
        </div>
        <div className="cm-panel-body space-y-2">
          {lineupMessage && (
            <div className="cm-banner cm-banner-success" role="status">
              {lineupMessage}
            </div>
          )}
          {missingSlots.length === 0 &&
          unavailableStarters.length === 0 &&
          outOfRoleStarters.length === 0 ? (
            <p className="cm-note" style={{ margin: 0 }}>
              Undici completo, nessun titolare fuori ruolo o indisponibile.
            </p>
          ) : (
            <ul
              className="space-y-1 text-xs"
              style={{ margin: 0, paddingLeft: 18, color: "#ffd9a0" }}
            >
              {missingSlots.map((entry) => (
                <li key={`missing-${entry.slot.id}`}>
                  <strong>{ROLE_LABELS[entry.slot.role]}</strong>: posto scoperto.
                </li>
              ))}
              {unavailableStarters.map((entry) => (
                <li key={`unavailable-${entry.player.id}`}>
                  <strong>{entry.player.documented.name}</strong>: {entry.reason}.
                </li>
              ))}
              {outOfRoleStarters.map((entry) => (
                <li key={`role-${entry.player.id}-${entry.role}`}>
                  <strong>{entry.player.documented.name}</strong>: fuori ruolo per{" "}
                  {ROLE_LABELS[entry.role]}.
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="cm-btn cm-btn-gold cm-btn-sm"
            onClick={() => {
              onAutoLineup();
              setLineupMessage("Formazione sistemata: il mister ha scelto l'undici migliore.");
            }}
          >
            Sistema formazione
          </button>
        </div>
      </section>
    )}

    {onTrainingFocusChange && (
      <section className="cm-panel">
        <div className="cm-panel-head">
          Allenamento settimanale <small>Focus di crescita</small>
        </div>
        <div className="cm-panel-body space-y-2">
          <div
            className="cm-subtabs"
            style={{ flexWrap: "wrap", overflowX: "visible" }}
          >
            {TRAINING_FOCUS_ORDER.map((focus) => {
              const active = trainingFocus === focus;
              return (
                <button
                  key={focus}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onTrainingFocusChange(focus)}
                  className={`cm-subtab${active ? " is-active" : ""}`}
                >
                  {TRAINING_FOCUS_LABELS[focus]}
                </button>
              );
            })}
          </div>
          <p style={{ margin: 0, fontSize: 12 }}>
            {TRAINING_FOCUS_DESCRIPTIONS[trainingFocus]}
          </p>
          <p className="cm-note" style={{ margin: 0 }}>
            Il focus scelto modifica la crescita settimanale e quella di fine
            stagione. Lo puoi cambiare quando vuoi.
          </p>
          {onTrainingIntensityChange && (
            <>
              <div
                className="cm-subtabs"
                role="group"
                aria-label="Intensità allenamento"
                style={{ flexWrap: "wrap", overflowX: "visible" }}
              >
                {TRAINING_INTENSITY_ORDER.map((intensity) => {
                  const active = trainingIntensity === intensity;
                  return (
                    <button
                      key={intensity}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onTrainingIntensityChange(intensity)}
                      className={`cm-subtab${active ? " is-active" : ""}`}
                    >
                      {TRAINING_INTENSITY_LABELS[intensity]}
                    </button>
                  );
                })}
              </div>
              <p style={{ margin: 0, fontSize: 12 }}>
                {TRAINING_INTENSITY_DESCRIPTIONS[trainingIntensity]}
              </p>
            </>
          )}
        </div>
      </section>
    )}

    {onSetIndividualTraining && (
      <section className="cm-panel">
        <div className="cm-panel-head">
          Allenamento individuale{" "}
          <small>
            {Object.keys(individualTraining).length}/{MAX_INDIVIDUAL_PLAYERS} giocatori seguiti
          </small>
        </div>
        <div className="cm-panel-body space-y-2">
          <p style={{ margin: 0, fontSize: 12 }}>
            Scegli fino a {MAX_INDIVIDUAL_PLAYERS} giocatori da seguire con un
            programma personale: crescono più in fretta nell'allenamento
            settimanale.
          </p>
          {Object.keys(individualTraining).length > 0 && (
            <div className="flex flex-col gap-2">
              {Object.entries(individualTraining).map(([playerId, focus]) => {
                const player = squadById.get(playerId);
                return (
                  <div
                    key={playerId}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <span style={{ fontSize: 13, fontWeight: 700 }}>
                      {player?.documented.name ?? playerId}
                    </span>
                    <span className="cm-note" style={{ margin: 0 }}>
                      {INDIVIDUAL_FOCUS_LABELS[focus]}
                    </span>
                    <button
                      type="button"
                      className="cm-btn cm-btn-sm"
                      onClick={() => {
                        const message = onSetIndividualTraining(playerId, null);
                        setIndividualMessage(message);
                      }}
                    >
                      Togli
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <label style={{ flex: "1 1 200px", maxWidth: 280 }}>
              <span className="cm-stat-label" style={{ display: "block", marginBottom: 3 }}>
                Giocatore
              </span>
              <select
                className="w-full"
                value={individualPlayerId}
                onChange={(event) => setIndividualPlayerId(event.target.value)}
                aria-label="Giocatore da seguire"
              >
                <option value="">Scegli un giocatore</option>
                {squad
                  .filter((player) => !(player.id in individualTraining))
                  .map((player) => (
                    <option key={player.id} value={player.id}>
                      {player.documented.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              <span className="cm-stat-label" style={{ display: "block", marginBottom: 3 }}>
                Programma
              </span>
              <select
                value={individualFocus}
                onChange={(event) =>
                  setIndividualFocus(event.target.value as IndividualFocus)
                }
                aria-label="Programma di allenamento"
              >
                {INDIVIDUAL_FOCUS_ORDER.map((focus) => (
                  <option key={focus} value={focus}>
                    {INDIVIDUAL_FOCUS_LABELS[focus]}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="cm-btn cm-btn-sm cm-btn-gold"
              disabled={!individualPlayerId}
              onClick={() => {
                if (!individualPlayerId) return;
                const message = onSetIndividualTraining(individualPlayerId, individualFocus);
                setIndividualMessage(message);
                if (message && !message.startsWith("Puoi")) setIndividualPlayerId("");
              }}
            >
              Assegna
            </button>
          </div>
          <p className="cm-note" style={{ margin: 0 }}>
            {INDIVIDUAL_FOCUS_DESCRIPTIONS[individualFocus]}
          </p>
          {individualMessage && (
            <div className="cm-banner cm-banner-info" role="status">
              {individualMessage}
            </div>
          )}
        </div>
      </section>
    )}

    {trainingReport && (() => {
      const gains = trainingReport.gains ?? [];
      const declines = trainingReport.declines ?? [];
      const changes = [
        ...gains.map((change) => ({ ...change, delta: change.to - change.from })),
        ...declines.map((change) => ({ ...change, delta: change.to - change.from })),
      ];
      return (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Report allenamento{" "}
            <small>
              Giornata {trainingReport.matchday} · {TRAINING_FOCUS_LABELS[trainingReport.focus]} ·{" "}
              {TRAINING_INTENSITY_LABELS[trainingReport.intensity]} · {gains.length}{" "}
              in crescita · {declines.length} in calo
            </small>
          </div>
          <div className="cm-panel-body">
            {trainingReport.injury && (
              <div
                className="cm-banner cm-banner-danger"
                role="status"
                style={{ marginBottom: 8 }}
              >
                <strong>Affaticamento:</strong> {trainingReport.injury.name} salta{" "}
                {trainingReport.injury.matchesOut === 1 ? "la prossima giornata" : `le prossime ${trainingReport.injury.matchesOut} giornate`}.
              </div>
            )}
            {changes.length === 0 ? (
              <p className="cm-note" style={{ margin: 0 }}>
                Nessuna variazione di abilità questa settimana.
              </p>
            ) : (
              <div className="cm-table-wrap">
                <table className="cm-table cm-mini-table">
                  <thead>
                    <tr>
                      <th>Giocatore</th>
                      <th className="cm-center">Prima</th>
                      <th className="cm-center">Dopo</th>
                      <th className="cm-center">Variazione</th>
                    </tr>
                  </thead>
                  <tbody>
                    {changes.map((change) => (
                      <tr key={change.playerId}>
                        <td>
                          <PlayerLink playerId={change.playerId}>
                            <strong>{change.name}</strong>
                          </PlayerLink>
                        </td>
                        <td className="cm-center">{change.from.toFixed(1)}</td>
                        <td className="cm-center">{change.to.toFixed(1)}</td>
                        <td
                          className="cm-center"
                          style={{
                            color: change.delta >= 0 ? "#a8e063" : "#ffb5a5",
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {change.delta >= 0 ? "▲" : "▼"}{" "}
                          {change.delta >= 0 ? "+" : "−"}
                          {Math.abs(change.delta).toFixed(1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      );
    })()}

    <section className="cm-panel">
      <div className="cm-panel-head">
        Squadra — Giocatori{" "}
        <small>{squad.length} in rosa · valori stimati</small>
      </div>
      <div className="cm-panel-body" style={{ paddingBottom: 8 }}>
        <p className="cm-note" style={{ marginBottom: 6 }}>
          Dati anagrafici e ruoli di base sono documentati. Ruolo di gioco,
          abilità, valore e attributi sono stime del motore locale. Clicca una
          riga per aprire la scheda del giocatore. La faccina accanto al nome
          mostra il morale del giocatore: più è felice, meglio rende in campo.
        </p>
        <div className="cm-subtabs" style={{ display: "inline-flex" }}>
          <button
            type="button"
            className={`cm-subtab${filter === "ALL" ? " is-active" : ""}`}
            onClick={() => setFilter("ALL")}
          >
            Tutti ({squad.length})
          </button>
          {POSITION_GROUP_ORDER.map((group) => {
            const count = squad.filter(
              (player) => player.documented.positionGroup === group,
            ).length;
            return (
              <button
                key={group}
                type="button"
                className={`cm-subtab${filter === group ? " is-active" : ""}`}
                onClick={() => setFilter(group)}
              >
                {POSITION_GROUP_LABELS[group]} ({count})
              </button>
            );
          })}
        </div>
        <p className="cm-note cm-mobile-only" style={{ margin: "6px 0 0" }}>
          Tocca una riga per aprire la scheda del giocatore.
        </p>
      </div>

      <div className="cm-table-wrap">
        <table className="cm-table cm-squad-table">
          <thead>
            <tr>
              <th className="cm-center cm-sm-hide">#</th>
              <th>Nome</th>
              <th className="cm-sm-hide">Ruolo</th>
              <th className="cm-center">Età</th>
              <th className="cm-center cm-sm-hide">Naz.</th>
              <th className="cm-num">Valore</th>
              <th className="cm-center">Cartellini</th>
              <th className="cm-center">CA</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((player) => {
              const expanded = selectedPlayerId === player.id;
              const age = getPlayerAge(player, season);
              const playerDiscipline = getPlayerDiscipline(discipline, player.id);
              const injury = getPlayerInjury(injuries, player.id);
              const suspended = playerDiscipline.suspendedMatches > 0;
              const onWarning =
                playerDiscipline.yellowCards === YELLOW_SUSPENSION_THRESHOLD - 1;
              return (
                <Fragment key={player.id}>
                  <tr
                    className={`cm-row-click${expanded ? " is-selected" : ""}`}
                    onClick={() =>
                      setSelectedPlayerId((current) =>
                        current === player.id ? null : player.id,
                      )
                    }
                    tabIndex={0}
                    aria-expanded={expanded}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedPlayerId((current) =>
                          current === player.id ? null : player.id,
                        );
                      }
                    }}
                  >
                    <td className="cm-center cm-sm-hide" style={{ width: 34 }}>
                      {player.documented.shirtNumber ?? "–"}
                    </td>
                    <td style={{ fontWeight: 700 }}>
                      {player.documented.name}
                      {playerMorale &&
                        (() => {
                          const value = playerMorale[player.id] ?? 70;
                          const face = moraleFace(value);
                          return (
                            <span
                              title={`Morale: ${value}/100 (${face.label})`}
                              aria-label={`Morale ${face.label}`}
                              style={{ marginLeft: 6, fontSize: 14 }}
                            >
                              {face.icon}
                            </span>
                          );
                        })()}
                    </td>
                    <td className="cm-sm-hide">
                      {ROLE_LABELS[player.estimated.role]}
                    </td>
                    <td className="cm-center">
                      {age !== undefined ? age : "–"}
                    </td>
                    <td className="cm-center cm-sm-hide">
                      {player.documented.nationalityCode}
                    </td>
                    <td className="cm-num">
                      {formatEuro(valueOf(player))}
                      {(() => {
                        const factor = performanceValueFactor(seasonStats?.[player.id]);
                        const pct = Math.round((factor - 1) * 100);
                        if (pct === 0) return null;
                        return (
                          <span
                            title="Variazione per rendimento stagionale"
                            style={{
                              display: "block",
                              fontSize: 10,
                              fontWeight: 700,
                              color: pct > 0 ? "#a8e063" : "#ffb5a5",
                            }}
                          >
                            {pct > 0 ? "▲" : "▼"} {pct > 0 ? "+" : "−"}
                            {Math.abs(pct)}%
                          </span>
                        );
                      })()}
                    </td>
                    <td
                      className="cm-center"
                      style={{ whiteSpace: "nowrap" }}
                    >
                      {injury && (
                        <span
                          className="cm-chip cm-chip-red"
                          title={`${injury.label}: fuori ${injury.matchesOut} ${injury.matchesOut === 1 ? "giornata" : "giornate"}`}
                          style={{
                            display: "inline-block",
                            marginBottom:
                              suspended || playerDiscipline.yellowCards > 0 ? 3 : 0,
                          }}
                        >
                          Infortunato ({injury.matchesOut})
                        </span>
                      )}
                      {suspended ? (
                        <span
                          className="cm-chip cm-chip-red"
                          title={`${playerDiscipline.yellowCards} gialli · squalificato per ${playerDiscipline.suspendedMatches} ${playerDiscipline.suspendedMatches === 1 ? "giornata" : "giornate"}`}
                        >
                          Squalificato ({playerDiscipline.suspendedMatches})
                        </span>
                      ) : playerDiscipline.yellowCards > 0 ? (
                        <span
                          style={{
                            color: onWarning ? "#ffe36a" : undefined,
                            fontWeight: onWarning ? 700 : 400,
                          }}
                        >
                          <span
                            className="cm-yellow-card-icon"
                            aria-hidden="true"
                          />{" "}
                          {playerDiscipline.yellowCards}
                          {onWarning ? " · diffida" : ""}
                        </span>
                      ) : !injury ? (
                        <span style={{ color: "var(--cm-muted)" }}>–</span>
                      ) : null}
                    </td>
                    <td className="cm-center" style={{ fontWeight: 700 }}>
                      {player.estimated.currentAbility}
                      <span style={{ fontWeight: 400, opacity: 0.75 }}>/20</span>
                      {(() => {
                        const delta = weekDelta.get(player.id);
                        if (delta === undefined || Math.abs(delta) < 0.05) return null;
                        return (
                          <span
                            title="Variazione nell'ultima settimana di allenamento"
                            style={{
                              display: "block",
                              fontSize: 10,
                              fontWeight: 700,
                              color: delta > 0 ? "#a8e063" : "#ffb5a5",
                            }}
                          >
                            {delta > 0 ? "▲ +" : "▼ −"}
                            {Math.abs(delta).toFixed(1)}
                          </span>
                        );
                      })()}
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="cm-detail-row">
                      <td colSpan={8} className="cm-detail-cell">
                        <PlayerDetail
                          player={player}
                          season={season}
                          discipline={playerDiscipline}
                          injury={injury}
                          seasonStats={seasonStats?.[player.id]}
                          abilityHistory={abilityHistory?.[player.id]} 
                          contract={contracts?.[player.id]}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>

    {onPromoteYouth && (
      <section className="cm-panel">
        <div className="cm-panel-head">
          Primavera — Settore giovanile{" "}
          <small>{youth.length} ragazzi · stime del progetto</small>
        </div>
        <div className="cm-panel-body" style={{ paddingBottom: 8 }}>
          <p className="cm-note" style={{ marginBottom: 6 }}>
            Giovani generati dal progetto: crescono a fine stagione fino al
            potenziale stimato. Chi supera i 20 anni lascia la Primavera.
            Promuovere un ragazzo lo aggiunge alla prima squadra con un
            contratto di 3 anni.
          </p>
          {youthMessage && (
            <div
              className="cm-banner cm-banner-success"
              role="status"
              style={{ marginBottom: 8 }}
            >
              {youthMessage}
            </div>
          )}
        </div>
        <div className="cm-table-wrap">
          <table className="cm-table cm-youth-table">
            <thead>
              <tr>
                <th>Giocatore</th>
                <th className="cm-center">Età</th>
                <th className="cm-center">CA</th>
                <th className="cm-center">Potenziale</th>
                <th className="cm-num">Azione</th>
              </tr>
            </thead>
            <tbody>
              {youth.map((prospect) => {
                const age = youthAgeAt(prospect, season);
                const confirming = confirmYouthId === prospect.id;
                return (
                  <tr key={prospect.id}>
                    <td>
                      <strong>{prospect.name}</strong>
                      <span
                        style={{
                          display: "block",
                          fontSize: 10,
                          color: "var(--cm-muted)",
                        }}
                      >
                        {ROLE_LABELS[prospect.role]} · {prospect.nationalityCode}
                      </span>
                    </td>
                    <td className="cm-center">{age}</td>
                    <td className="cm-center">{prospect.ability.toFixed(1)}</td>
                    <td
                      className="cm-center"
                      title="Potenziale stimato dal progetto"
                    >
                      {prospect.potential.toFixed(1)}
                    </td>
                    <td className="cm-num">
                      {confirming ? (
                        <span
                          style={{
                            display: "inline-flex",
                            flexWrap: "wrap",
                            gap: 4,
                            justifyContent: "flex-end",
                          }}
                        >
                          <button
                            type="button"
                            className="cm-btn cm-btn-gold cm-btn-sm"
                            onClick={() => {
                              const message = onPromoteYouth(prospect.id);
                              setYouthMessage(message);
                              setConfirmYouthId(null);
                            }}
                          >
                            Conferma
                          </button>
                          <button
                            type="button"
                            className="cm-btn cm-btn-sm"
                            onClick={() => setConfirmYouthId(null)}
                          >
                            Annulla
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="cm-btn cm-btn-sm"
                          aria-label={`Promuovi ${prospect.name} in prima squadra`}
                          onClick={() => setConfirmYouthId(prospect.id)}
                        >
                          Promuovi
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {youth.length === 0 && (
                <tr>
                  <td colSpan={5}>
                    <span className="cm-note" style={{ margin: 0 }}>
                      Nessun ragazzo in Primavera in questa stagione.
                    </span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="cm-panel-body" style={{ paddingTop: 8 }}>
          <p className="cm-note" style={{ margin: 0 }}>
            CA = abilità attuale stimata. Potenziale = tetto di crescita
            stimato, non un dato ufficiale. I ragazzi arrivano in Primavera a
            16-19 anni.
          </p>
        </div>
      </section>
    )}
    </>
  );
}

function SquadStatCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: ReactNode;
}) {
  return (
    <div className="cm-statcard">
      <p className="cm-stat-label">{label}</p>
      <p className="cm-stat-value">{value}</p>
      <p className="cm-stat-detail">{detail}</p>
    </div>
  );
}

function PlayerDetail({
  player,
  season,
  discipline,
  injury,
  seasonStats,
  abilityHistory,
  contract,
}: {
  player: PlayerRecord;
  season: number;
  discipline?: PlayerDiscipline;
  injury?: PlayerInjury | null;
  seasonStats?: SeasonPlayerStats;
  abilityHistory?: { season: number; ability: number }[];
  contract?: PlayerContractState;
}) {
  const { documented, estimated } = player;
  const yellowCards = discipline?.yellowCards ?? 0;
  const suspendedMatches = discipline?.suspendedMatches ?? 0;
  const age = getPlayerAge(player, season);
  const showGoalkeeperAttributes =
    documented.positionGroup === "GK" || estimated.role === "GK";

  return (
    <div className="cm-detail-grid">
      <div>
        <h4 className="cm-detail-title">Dati documentati</h4>
        <dl className="cm-dl">
          <dt>Nome</dt>
          <dd>{documented.name}</dd>
          <dt>Nascita</dt>
          <dd>{formatBirthDate(documented.birthDate)}</dd>
          <dt>Età</dt>
          <dd>{age !== undefined ? `${age} anni` : "Non disponibile"}</dd>
          <dt>Nazionalità</dt>
          <dd>{documented.nationalityCode}</dd>
          <dt>Posizioni</dt>
          <dd>{documented.positions.join(", ")}</dd>
          <dt>Ruolo di base</dt>
          <dd>{POSITION_GROUP_LABELS[documented.positionGroup]}</dd>
          <dt>Maglia</dt>
          <dd>
            {documented.shirtNumber !== null
              ? `#${documented.shirtNumber}`
              : "Non disponibile"}
          </dd>
          <dt>Piede</dt>
          <dd>{formatFoot(documented.foot)}</dd>
        </dl>
        <p className="cm-note" style={{ marginTop: 8, marginBottom: 0 }}>
          Valori stimati dal progetto (heuristic-v2), non dati ufficiali.
        </p>
      </div>

      <div>
        <h4 className="cm-detail-title">
          Stime del motore{" "}
          <span className="cm-chip cm-chip-gold">stima</span>
        </h4>
        <p style={{ margin: "0 0 6px", fontSize: 11 }}>
          Ruolo: <strong>{ROLE_LABELS[estimated.role]}</strong>
          {estimated.alternateRoles.length > 0
            ? ` (alternativi: ${estimated.alternateRoles.map((role) => ROLE_LABELS[role]).join(", ")})`
            : ""}
          {" · "}
          Abilità attuale: <strong>{estimated.currentAbility}/20</strong>
          {" · "}
          Valore:{" "}
          <strong>
            {formatEuro(
              adjustMarketValueForPerformance(
                estimateMarketValue(player, { season }),
                seasonStats,
              ),
            )}
          </strong>
          {(() => {
            const pct = Math.round((performanceValueFactor(seasonStats) - 1) * 100);
            if (pct === 0) return null;
            return (
              <span
                style={{
                  fontWeight: 700,
                  color: pct > 0 ? "#a8e063" : "#ffb5a5",
                }}
              >
                {" "}
                {pct > 0 ? "▲ +" : "▼ −"}
                {Math.abs(pct)}% per rendimento
              </span>
            );
          })()}
        </p>
        <div className="cm-attr-group">
          <p className="cm-attr-group-title">Statistiche stagione {formatSeasonLabel(season)}</p>
          <p style={{ margin: "0 0 6px", fontSize: 11 }}>
            Presenze: <strong>{seasonStats?.apps ?? 0}</strong> · Minuti:{" "}
            <strong>{seasonStats?.minutes ?? 0}</strong> · Gol:{" "}
            <strong>{seasonStats?.goals ?? 0}</strong> · Assist:{" "}
            <strong>{seasonStats?.assists ?? 0}</strong> · Voto medio:{" "}
            <strong>
              {seasonStats && seasonStats.apps > 0
                ? (seasonStats.ratingSum / seasonStats.apps).toFixed(2)
                : "—"}
            </strong>
          </p>
        </div>
        <div className="cm-attr-group">
          <p className="cm-attr-group-title">Crescita abilità</p>
          {abilityHistory && abilityHistory.length > 0 ? (
            <p style={{ margin: "0 0 6px", fontSize: 11 }}>
              {[...abilityHistory]
                .sort((a, b) => a.season - b.season)
                .map(
                  (entry) =>
                    `${formatSeasonLabel(entry.season)}: ${entry.ability.toFixed(1)}/20`,
                )
                .join(" → ")}
            </p>
          ) : (
            <p style={{ margin: "0 0 6px", fontSize: 11 }}>
              Nessuno storico: viene registrato alla fine di ogni stagione.
            </p>
          )}
        </div>
        <p style={{ margin: "0 0 6px", fontSize: 11 }}>
          Contratto:{" "}
          {contract
            ? `${formatEuro(contract.wage)}/sett · scadenza ${formatContractEnd(contract.contractEnd)}`
            : "nessun dato disponibile"}
        </p>
        <p style={{ margin: "0 0 6px", fontSize: 11 }}>
          Cartellini:{" "}
          {suspendedMatches > 0 ? (
            <strong style={{ color: "#ffb5a5" }}>
              squalificato per {suspendedMatches}{" "}
              {suspendedMatches === 1 ? "giornata" : "giornate"}
            </strong>
          ) : yellowCards > 0 ? (
            <strong>
              {yellowCards} {yellowCards === 1 ? "giallo" : "gialli"}
              {yellowCards === YELLOW_SUSPENSION_THRESHOLD - 1
                ? " · in diffida"
                : ""}
            </strong>
          ) : (
            "nessuno"
          )}
          {" · "}Regola: 5 gialli o un'espulsione = 1 giornata di squalifica.
        </p>
        {injury && (
          <p style={{ margin: "0 0 6px", fontSize: 11 }}>
            Infortunio:{" "}
            <strong style={{ color: "#ffb5a5" }}>
              {injury.label} · fuori {injury.matchesOut}{" "}
              {injury.matchesOut === 1 ? "giornata" : "giornate"}
            </strong>
          </p>
        )}

        {ATTRIBUTE_GROUPS.filter(
          (attributeGroup) =>
            showGoalkeeperAttributes || attributeGroup.label !== "Portiere",
        ).map((attributeGroup) => (
          <div key={attributeGroup.label} className="cm-attr-group">
            <p className="cm-attr-group-title">{attributeGroup.label}</p>
            <div className="cm-attr-grid">
              {attributeGroup.keys.map((key) => {
                const value = estimated.attributes[key];
                return (
                  <div key={key} className="cm-attr-row">
                    <span className="cm-attr-label">
                      {ATTRIBUTE_LABELS[key]}
                    </span>
                    <span className="cm-bar" style={{ flex: 1 }}>
                      <span
                        className="cm-bar-fill"
                        style={{ width: `${Math.round((value / 20) * 100)}%` }}
                      />
                    </span>
                    <span className="cm-attr-value">{value}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
