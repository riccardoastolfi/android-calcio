import { useState } from "react";
import { getClub, getPlayerName } from "../../local/dataset";
import {
  canChooseRitiro,
  chooseRitiro,
  clubLifeOf,
  financeSummary,
  friendlyOpponents,
  friendliesOfSeason,
  hireOrUpgradeStaff,
  isPreSeason,
  MAX_FRIENDLIES,
  MAX_STAFF_LEVEL,
  playFriendly,
  RITIRO_OPTIONS,
  ritiroForSeason,
  STAFF_ROLES,
  staffUpgradeCost,
  staffWeeklyWage,
  type RitiroOptionId,
  type StaffRole,
} from "../../local/clubLife";
import { formatEuro } from "../../local/transfers";
import type { StoredPlayerRating } from "../../local/fixtures";
import type { LocalCareerSave } from "../../local/storage";
import type { MatchRecapData } from "./MatchRecap";

interface ClubTabProps {
  save: LocalCareerSave;
  onReplaceSave: (save: LocalCareerSave) => void;
  /** Show the recap screen after an end-of-match action (friendly). */
  onShowRecap?: (recap: MatchRecapData) => void;
}

/** Club management: summer camp, friendlies, staff and money balance. */
export default function ClubTab({
  save,
  onReplaceSave,
  onShowRecap,
}: ClubTabProps) {
  const [ritiroMessage, setRitiroMessage] = useState<string | null>(null);
  const [staffMessage, setStaffMessage] = useState<string | null>(null);
  const [friendliesMessage, setFriendliesMessage] = useState<string | null>(null);
  const [opponentId, setOpponentId] = useState<string>("");
  const life = clubLifeOf(save);
  const summary = financeSummary(save);
  const ritiro = ritiroForSeason(save);
  const results = friendliesOfSeason(save);
  const opponents = friendlyOpponents(save);
  const preSeason = isPreSeason(save);
  const preasonRitiro = canChooseRitiro(save);
  const canFriendly = preSeason && results.length < MAX_FRIENDLIES;
  const seasonNumber = save.season ?? 1;
  const ledger = [...life.ledger]
    .filter((entry) => entry.season === seasonNumber)
    .reverse()
    .slice(0, 16);

  const handleRitiro = (option: RitiroOptionId) => {
    const result = chooseRitiro(save, option);
    setRitiroMessage(result.message);
    if (result.ok) onReplaceSave(result.save);
  };

  const handleStaff = (role: StaffRole) => {
    const result = hireOrUpgradeStaff(save, role);
    setStaffMessage(result.message);
    if (result.ok) onReplaceSave(result.save);
  };

  const handleFriendly = () => {
    if (!opponentId) {
      setFriendliesMessage("Scegli un avversario per l'amichevole.");
      return;
    }
    const result = playFriendly(save, opponentId);
    setFriendliesMessage(result.message);
    if (!result.ok) return;
    onReplaceSave(result.save);
    if (!onShowRecap || !result.result) return;
    const friendly = result.result;
    const detail = result.detail ?? null;
    const homeId = friendly.home ? save.clubId : friendly.opponentId;
    const awayId = friendly.home ? friendly.opponentId : save.clubId;
    const homeGoals = friendly.home ? friendly.goalsFor : friendly.goalsAgainst;
    const awayGoals = friendly.home ? friendly.goalsAgainst : friendly.goalsFor;
    const scorers = detail
      ? detail.events
          .filter((event) => event.type === "goal")
          .map((event) => ({
            minute: event.minute,
            extraMinute: event.extraMinute,
            playerId: event.playerId,
            playerName: getPlayerName(event.playerId) ?? "Sconosciuto",
            teamId: event.teamId,
          }))
      : [];
    const ratings: StoredPlayerRating[] = detail?.players
      ? Object.values(detail.players)
          .filter((entry) => entry.minutes > 0)
          .map((entry) => ({
            playerId: entry.playerId,
            teamId: entry.teamId,
            started: entry.started,
            minutes: entry.minutes,
            rating: entry.rating,
            goals: entry.goals,
            assists: entry.assists,
            yellowCards: entry.yellowCards,
            redCards: entry.redCards,
          }))
      : [];
    onShowRecap({
      kind: "friendly",
      label: "Amichevole · Pre-stagione",
      homeId,
      awayId,
      homeGoals,
      awayGoals,
      scorers,
      detail,
      ratings,
      userClubId: save.clubId,
      note: "Amichevole di preparazione: il morale della squadra cambia in base al risultato.",
    });
  };

  return (
    <div className="space-y-2.5">
      <section className="cm-panel">
        <div className="cm-panel-head">
          Ritiro estivo e amichevoli <small>Preparazione alla stagione</small>
        </div>
        <div className="cm-panel-body space-y-2">
          <p className="cm-stat-label" style={{ margin: 0 }}>
            Ritiro
          </p>
          {ritiro ? (
            <p style={{ margin: 0, fontSize: 13 }}>
              <span aria-hidden="true">{ritiro.icon}</span>{" "}
              <strong>{ritiro.label}</strong> scelto per questa stagione.
            </p>
          ) : preasonRitiro ? (
            <>
              <p style={{ margin: 0, fontSize: 12 }}>
                Scegli il ritiro prima della prima giornata: costa denaro ma dà
                morale a tutti i giocatori.
              </p>
              <div className="flex flex-wrap gap-2">
                {RITIRO_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className="cm-btn cm-btn-sm cm-btn-gold"
                    title={option.description}
                    disabled={life.cash < option.cost}
                    onClick={() => handleRitiro(option.id)}
                  >
                    <span aria-hidden="true">{option.icon}</span>{" "}
                    {option.label} ({formatEuro(option.cost)})
                  </button>
                ))}
              </div>
              <p className="cm-note" style={{ margin: 0 }}>
                {RITIRO_OPTIONS.map(
                  (option) => `${option.label}: +${option.moraleDelta} morale`,
                ).join(" · ")}
              </p>
            </>
          ) : (
            <p className="cm-note" style={{ margin: 0 }}>
              Il ritiro si sceglie prima della prima giornata di campionato.
            </p>
          )}
          {ritiroMessage && (
            <div className="cm-banner cm-banner-info" role="status">
              {ritiroMessage}
            </div>
          )}

          <p className="cm-stat-label" style={{ margin: "10px 0 0" }}>
            Amichevoli ({results.length}/{MAX_FRIENDLIES})
          </p>
          {results.length > 0 && (
            <div className="cm-table-wrap">
              <table className="cm-table cm-mini-table">
                <thead>
                  <tr>
                    <th>Amichevole</th>
                    <th className="cm-center">Risultato</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((result, index) => {
                    const opponent = getClub(result.opponentId);
                    const ownName =
                      getClub(save.clubId)?.documented.name ?? save.clubId;
                    const opponentName =
                      opponent?.documented.name ?? result.opponentId;
                    const score = result.home
                      ? `${ownName} ${result.goalsFor} - ${result.goalsAgainst} ${opponentName}`
                      : `${opponentName} ${result.goalsAgainst} - ${result.goalsFor} ${ownName}`;
                    return (
                      <tr key={`${result.opponentId}-${index}`}>
                        <td>{result.home ? "In casa" : "In trasferta"}</td>
                        <td className="cm-center">{score}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {canFriendly ? (
            <div className="flex flex-wrap items-end gap-2">
              <label style={{ flex: "1 1 220px", maxWidth: 320 }}>
                <span
                  className="cm-stat-label"
                  style={{ display: "block", marginBottom: 3 }}
                >
                  Avversario
                </span>
                <select
                  className="w-full"
                  value={opponentId}
                  onChange={(event) => setOpponentId(event.target.value)}
                  aria-label="Avversario dell'amichevole"
                >
                  <option value="">Scegli l'avversario</option>
                  {opponents.map((club) => (
                    <option key={club.id} value={club.id}>
                      {club.documented.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="cm-btn cm-btn-sm cm-btn-gold"
                onClick={handleFriendly}
              >
                Gioca amichevole
              </button>
            </div>
          ) : (
            <p className="cm-note" style={{ margin: 0 }}>
              {results.length >= MAX_FRIENDLIES
                ? "Hai già giocato tutte le amichevoli della stagione."
                : "Le amichevoli si giocano prima della prima giornata di campionato."}
            </p>
          )}
          {friendliesMessage && (
            <div className="cm-banner cm-banner-info" role="status">
              {friendliesMessage}
            </div>
          )}
        </div>
      </section>

      <section className="cm-panel">
        <div className="cm-panel-head">
          Staff del club <small>Cassa: {formatEuro(life.cash)}</small>
        </div>
        <div className="cm-panel-body space-y-2">
          <p className="cm-note" style={{ margin: 0 }}>
            Ogni membro dello staff si migliora fino al livello {MAX_STAFF_LEVEL}.
            Paghi un costo una volta e uno stipendio a ogni giornata.
          </p>
          {STAFF_ROLES.map((role) => {
            const level = life.staff[role.id] ?? 0;
            const nextLevel = level + 1;
            const maxed = level >= MAX_STAFF_LEVEL;
            const cost = staffUpgradeCost(nextLevel);
            const wage = staffWeeklyWage(nextLevel);
            return (
              <div
                key={role.id}
                className="cm-statcard"
                style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}
              >
                <span aria-hidden="true" style={{ fontSize: 26 }}>
                  {role.icon}
                </span>
                <span style={{ flex: "1 1 220px", minWidth: 180 }}>
                  <strong style={{ display: "block", fontSize: 14 }}>
                    {role.label}{" "}
                    <span aria-hidden="true" style={{ color: "#ffe36a" }}>
                      {"★".repeat(level)}
                      {"☆".repeat(MAX_STAFF_LEVEL - level)}
                    </span>
                  </strong>
                  <span className="cm-note" style={{ display: "block" }}>
                    {role.description} {role.effect}
                  </span>
                </span>
                {maxed ? (
                  <span className="cm-note" style={{ margin: 0 }}>
                    Livello massimo
                  </span>
                ) : (
                  <button
                    type="button"
                    className="cm-btn cm-btn-sm cm-btn-gold"
                    disabled={life.cash < cost}
                    onClick={() => handleStaff(role.id)}
                  >
                    Livello {nextLevel}: {formatEuro(cost)} +{" "}
                    {formatEuro(wage)}/sett
                  </button>
                )}
              </div>
            );
          })}
          {staffMessage && (
            <div className="cm-banner cm-banner-info" role="status">
              {staffMessage}
            </div>
          )}
        </div>
      </section>

      <section className="cm-panel">
        <div className="cm-panel-head">
          Bilancio del club <small>Stagione {seasonNumber}</small>
        </div>
        <div className="cm-panel-body space-y-2">
          <div className="cm-scout-grid">
            <div className="cm-statcard">
              <p className="cm-stat-label">Cassa</p>
              <p className="cm-stat-value" style={{ fontSize: 15 }}>
                {formatEuro(summary.cash)}
              </p>
              <p className="cm-stat-detail">Denaro del club</p>
            </div>
            <div className="cm-statcard">
              <p className="cm-stat-label">Entrate stagione</p>
              <p className="cm-stat-value" style={{ fontSize: 15 }}>
                {formatEuro(summary.income)}
              </p>
              <p className="cm-stat-detail">
                Abbonamenti, biglietti, ristorazione, merchandising
              </p>
            </div>
            <div className="cm-statcard">
              <p className="cm-stat-label">Uscite stagione</p>
              <p className="cm-stat-value" style={{ fontSize: 15 }}>
                {formatEuro(summary.expense)}
              </p>
              <p className="cm-stat-detail">Ingaggi, staff, trasferte</p>
            </div>
            <div className="cm-statcard">
              <p className="cm-stat-label">Saldo stagione</p>
              <p className="cm-stat-value" style={{ fontSize: 15 }}>
                {summary.balance >= 0 ? "+" : ""}
                {formatEuro(summary.balance)}
              </p>
              <p className="cm-stat-detail">
                {summary.balance >= 0 ? "Bilancio in attivo" : "Bilancio in perdita"}
              </p>
            </div>
          </div>
          <p className="cm-note" style={{ margin: 0 }}>
            I soldi arrivano da abbonamenti, biglietti, ristorazione e
            merchandising. Escono per gli ingaggi dei giocatori, lo staff e le
            trasferte.
          </p>
          {ledger.length === 0 ? (
            <p className="cm-note" style={{ margin: 0 }}>
              Nessun movimento per questa stagione.
            </p>
          ) : (
            <div className="cm-table-wrap">
              <table className="cm-table cm-mini-table">
                <thead>
                  <tr>
                    <th className="cm-center">Giornata</th>
                    <th>Voce</th>
                    <th className="cm-num">Importo</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((entry) => (
                    <tr key={entry.id}>
                      <td className="cm-center">
                        {entry.matchday === 0 ? "Pre" : entry.matchday}
                      </td>
                      <td>{entry.label}</td>
                      <td
                        className="cm-num"
                        style={{
                          color: entry.amount >= 0 ? "#a8e063" : "#ff8a7a",
                          fontWeight: 700,
                        }}
                      >
                        {entry.amount >= 0 ? "+" : ""}
                        {formatEuro(entry.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
