import { useState } from "react";
import type { MatchSnapshot, MatchTeamPlayers } from "../../engine";
import { getClub, getPlayerName } from "../../local/dataset";
import type { LocalFixture } from "../../local/fixtures";
import ClubBadge from "./ClubBadge";
import { describeMatchEvent, MATCH_STAT_ROWS } from "./matchCommentary";
import { formatMinute, ROLE_LABELS } from "./helpers";

interface LiveMatchViewProps {
  fixture: LocalFixture;
  matchday: number;
  totalMatchdays: number;
  phase: "half-time" | "full-time";
  snapshot: MatchSnapshot;
  userClubId: string;
  userPlayers: MatchTeamPlayers;
  message: string | null;
  onSubstitute: (playerOutId: string, playerInId: string) => void;
  onPlaySecondHalf: () => void;
  onClose: () => void;
}

export default function LiveMatchView({
  fixture,
  matchday,
  totalMatchdays,
  phase,
  snapshot,
  userClubId,
  userPlayers,
  message,
  onSubstitute,
  onPlaySecondHalf,
  onClose,
}: LiveMatchViewProps) {
  const homeClub = getClub(fixture.homeId);
  const awayClub = getClub(fixture.awayId);
  const [outId, setOutId] = useState("");
  const [inId, setInId] = useState("");

  const keyEvents = snapshot.events.filter(
    (event) => describeMatchEvent(event) !== null,
  );
  const userSubs = snapshot.events.filter(
    (event) => event.type === "substitution" && event.teamId === userClubId,
  );
  const userIsHome = fixture.homeId === userClubId;
  const userGoals = userIsHome ? snapshot.homeGoals : snapshot.awayGoals;
  const opponentGoals = userIsHome ? snapshot.awayGoals : snapshot.homeGoals;
  const resultText =
    userGoals > opponentGoals
      ? "Vittoria!"
      : userGoals < opponentGoals
        ? "Sconfitta."
        : "Pareggio.";
  const canSub =
    phase === "half-time" &&
    userPlayers.substitutionsLeft > 0 &&
    userPlayers.onPitch.length > 0 &&
    userPlayers.bench.length > 0;

  const handleSubstitute = () => {
    if (!outId || !inId) return;
    onSubstitute(outId, inId);
    setOutId("");
    setInId("");
  };

  return (
    <div className="space-y-2.5">
      <section className="cm-panel">
        <div className="cm-panel-head">
          {phase === "half-time" ? "Intervallo" : "Fischio finale"}
          <small>
            Giornata {matchday} di {totalMatchdays}
          </small>
        </div>
        <div className="cm-panel-body">
          <div className="flex items-center justify-center gap-2 sm:gap-5">
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
              <span className="truncate" style={{ fontWeight: 700, fontSize: 13 }}>
                {homeClub?.documented.name ?? fixture.homeId}
              </span>
              {homeClub && <ClubBadge club={homeClub} size="md" />}
            </div>
            <span
              className="shrink-0"
              style={{
                padding: "2px 12px",
                borderRadius: 6,
                border: "1px solid #9ab27c",
                background: "rgba(14, 36, 12, 0.8)",
                boxShadow: "inset 0 1px 3px rgba(0,0,0,.6)",
                color: "var(--cm-yellow)",
                fontSize: 22,
                fontWeight: 800,
                fontVariantNumeric: "tabular-nums",
                textShadow: "0 1px 2px #000",
              }}
            >
              {snapshot.homeGoals} - {snapshot.awayGoals}
            </span>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {awayClub && <ClubBadge club={awayClub} size="md" />}
              <span className="truncate" style={{ fontWeight: 700, fontSize: 13 }}>
                {awayClub?.documented.name ?? fixture.awayId}
              </span>
            </div>
          </div>
          <p
            style={{
              textAlign: "center",
              margin: "8px 0 0",
              fontSize: 12,
              fontWeight: 700,
              color: phase === "full-time" ? "var(--cm-yellow)" : "#e3eed2",
            }}
          >
            {phase === "half-time"
              ? "Primo tempo finito. Scegli le sostituzioni e poi gioca il secondo tempo."
              : `${resultText} ${userGoals} - ${opponentGoals}`}
          </p>
        </div>
      </section>

      {phase === "half-time" && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Sostituzioni{" "}
            <small>{userPlayers.substitutionsLeft} rimaste su 5</small>
          </div>
          <div className="cm-panel-body space-y-2">
            {message && <div className="cm-banner cm-banner-info">{message}</div>}

            {userSubs.length > 0 && (
              <ul style={{ margin: 0, padding: 0, listStyle: "none" }} className="space-y-1">
                {userSubs.map((event, index) => (
                  <li key={index} style={{ fontSize: 11 }}>
                    <span className="cm-chip cm-chip-gold" style={{ marginRight: 5 }}>
                      {getPlayerName(event.secondaryPlayerId) ?? "—"}
                    </span>
                    <span style={{ color: "var(--cm-muted)" }}>
                      entra per {getPlayerName(event.playerId) ?? "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="cm-subpanel" style={{ padding: 6 }}>
                <p className="cm-detail-title" style={{ marginBottom: 4 }}>
                  Esce dal campo ({userPlayers.onPitch.length})
                </p>
                <div style={{ maxHeight: 190, overflowY: "auto" }}>
                  <table className="cm-table">
                    <thead>
                      <tr>
                        <th>Giocatore</th>
                        <th className="cm-center">Cond.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {userPlayers.onPitch.map((player) => {
                        const selected = outId === player.playerId;
                        return (
                          <tr
                            key={player.playerId}
                            className={`cm-row-click${selected ? " is-selected" : ""}`}
                            onClick={() => {
                              if (!canSub) return;
                              setOutId(selected ? "" : player.playerId);
                            }}
                            onKeyDown={(event) => {
                              if (!canSub) return;
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                setOutId(selected ? "" : player.playerId);
                              }
                            }}
                            tabIndex={0}
                            aria-pressed={selected}
                          >
                            <td>
                              <span style={{ fontWeight: 700 }}>{player.name}</span>
                              <span
                                style={{
                                  display: "block",
                                  fontSize: 10,
                                  color: selected ? "#1e2b0e" : "var(--cm-muted)",
                                }}
                              >
                                {ROLE_LABELS[player.role]}
                              </span>
                            </td>
                            <td className="cm-center">{player.stamina}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="cm-subpanel" style={{ padding: 6 }}>
                <p className="cm-detail-title" style={{ marginBottom: 4 }}>
                  Entra dalla panchina ({userPlayers.bench.length})
                </p>
                {userPlayers.bench.length === 0 ? (
                  <p className="cm-note" style={{ margin: 0 }}>
                    Nessun giocatore disponibile in panchina.
                  </p>
                ) : (
                  <div style={{ maxHeight: 190, overflowY: "auto" }}>
                    <table className="cm-table">
                      <thead>
                        <tr>
                          <th>Giocatore</th>
                          <th className="cm-center">Cond.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {userPlayers.bench.map((player) => {
                          const selected = inId === player.playerId;
                          return (
                            <tr
                              key={player.playerId}
                              className={`cm-row-click${selected ? " is-selected" : ""}`}
                              onClick={() => {
                                if (!canSub) return;
                                setInId(selected ? "" : player.playerId);
                              }}
                              onKeyDown={(event) => {
                                if (!canSub) return;
                                if (event.key === "Enter" || event.key === " ") {
                                  event.preventDefault();
                                  setInId(selected ? "" : player.playerId);
                                }
                              }}
                              tabIndex={0}
                              aria-pressed={selected}
                            >
                              <td>
                                <span style={{ fontWeight: 700 }}>{player.name}</span>
                                <span
                                  style={{
                                    display: "block",
                                    fontSize: 10,
                                    color: selected ? "#1e2b0e" : "var(--cm-muted)",
                                  }}
                                >
                                  {ROLE_LABELS[player.role]}
                                </span>
                              </td>
                              <td className="cm-center">{player.stamina}%</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {canSub && outId && inId && (
              <p className="cm-banner cm-banner-info" style={{ margin: 0 }}>
                Esce {getPlayerName(outId) ?? "—"} · Entra{" "}
                {getPlayerName(inId) ?? "—"}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="cm-btn"
                onClick={handleSubstitute}
                disabled={!canSub || !outId || !inId}
              >
                Effettua sostituzione
              </button>
              <button
                type="button"
                className="cm-btn cm-btn-gold"
                onClick={onPlaySecondHalf}
              >
                Inizia secondo tempo
              </button>
            </div>

            {!canSub && (
              <p className="cm-note" style={{ margin: 0 }}>
                {userPlayers.substitutionsLeft <= 0
                  ? "Hai già usato tutte le sostituzioni."
                  : userPlayers.bench.length === 0
                    ? "Panchina vuota: nessuna sostituzione disponibile."
                    : "Le sostituzioni si fanno solo all'intervallo."}
              </p>
            )}
            {canSub && !(outId && inId) && (
              <p className="cm-note" style={{ margin: 0 }}>
                Fino a 5 sostituzioni. Tocca un giocatore in campo e uno in
                panchina, poi premi Effettua sostituzione. Oppure inizia subito
                il secondo tempo.
              </p>
            )}
          </div>
        </section>
      )}

      <section className="cm-panel">
        <div className="cm-panel-head">
          Azioni principali{" "}
          <small>
            {phase === "half-time" ? "Primo tempo" : "Primo e secondo tempo"}
          </small>
        </div>
        <div className="cm-panel-body" style={{ maxHeight: 330, overflowY: "auto" }}>
          {keyEvents.length === 0 ? (
            <p className="cm-note" style={{ margin: 0 }}>
              Nessuna azione rilevante finora.
            </p>
          ) : (
            <ul
              style={{ margin: 0, padding: 0, listStyle: "none" }}
              className="space-y-1"
            >
              {keyEvents.map((event, index) => {
                const text = describeMatchEvent(event);
                if (!text) return null;
                const club = getClub(event.teamId);
                const isUserEvent = event.teamId === userClubId;
                return (
                  <li
                    key={`${event.minute}-${event.extraMinute}-${event.type}-${index}`}
                    className="flex items-start gap-2"
                    style={{ fontSize: 12 }}
                  >
                    <span
                      className="w-9 shrink-0 text-right"
                      style={{
                        color: "var(--cm-muted)",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {formatMinute(event.minute, event.extraMinute)}
                    </span>
                    <span
                      className={`shrink-0 cm-chip${isUserEvent ? " cm-chip-gold" : ""}`}
                    >
                      {club?.documented.abbreviation ?? event.teamId}
                    </span>
                    <span>{text}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {phase === "full-time" && (
        <>
          <section className="cm-panel">
            <div className="cm-panel-head">Statistiche</div>
            <div className="cm-table-wrap">
              <table className="cm-table" style={{ maxWidth: 520, margin: "0 auto" }}>
                <thead>
                  <tr>
                    <th className="cm-num">
                      {homeClub?.documented.abbreviation ?? fixture.homeId}
                    </th>
                    <th className="cm-center">Statistica</th>
                    <th>
                      {awayClub?.documented.abbreviation ?? fixture.awayId}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {MATCH_STAT_ROWS.map((row) => (
                    <tr key={row.label}>
                      <td className="cm-num" style={{ fontWeight: 700 }}>
                        {row.value(snapshot.stats.home)}
                      </td>
                      <td className="cm-center" style={{ color: "#dce8c8" }}>
                        {row.label}
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        {row.value(snapshot.stats.away)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="flex justify-center">
            <button type="button" className="cm-btn cm-btn-gold" onClick={onClose}>
              Continua
            </button>
          </div>
        </>
      )}
    </div>
  );
}
