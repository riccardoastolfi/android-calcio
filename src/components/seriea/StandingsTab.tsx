import { CUP_SHORT_LABELS } from "../../local/cups";
import { getClub, getPlayerName } from "../../local/dataset";
import type { DisciplineState } from "../../local/discipline";
import type { SeasonHistoryEntry, SeasonStatsState } from "../../local/development";
import {
  computeCareerRecords,
  computePalmares,
  currentSeasonTopScorers,
} from "../../local/history";
import {
  computeStandings,
  formatSeasonLabel,
  type LocalFixture,
  type StoredMatchResult,
} from "../../local/fixtures";
import ClubBadge from "./ClubBadge";
import { PlayerLink } from "./PlayerLink";

interface StandingsTabProps {
  fixtures: readonly LocalFixture[];
  results: Readonly<Record<string, StoredMatchResult>>;
  clubIds: readonly string[];
  leagueName: string;
  userClubId: string;
  season?: number;
  history?: readonly SeasonHistoryEntry[];
  seasonStats?: SeasonStatsState;
  discipline?: DisciplineState;
}

export default function StandingsTab({
  fixtures,
  results,
  clubIds,
  leagueName,
  userClubId,
  season = 1,
  history = [],
  seasonStats,
  discipline,
}: StandingsTabProps) {
  const standings = computeStandings(clubIds, fixtures, results);
  const seasonLabel = formatSeasonLabel(season);
  const topScorers = currentSeasonTopScorers(seasonStats, 10);
  const topAssists = Object.entries(seasonStats ?? {})
    .flatMap(([playerId, stats]) => {
      if (stats.assists <= 0) return [];
      const name = getPlayerName(playerId);
      if (!name) return [];
      return [{ playerId, name, assists: stats.assists, goals: stats.goals }];
    })
    .sort(
      (a, b) => b.assists - a.assists || a.name.localeCompare(b.name, "it"),
    )
    .slice(0, 10);
  const playedRows = standings.filter((row) => row.played > 0);
  const bestDefense = [...playedRows]
    .sort(
      (a, b) =>
        a.goalsAgainst - b.goalsAgainst || a.played - b.played || a.points - b.points,
    )
    .slice(0, 5);
  const cardRows = Object.entries(discipline ?? {})
    .flatMap(([playerId, entry]) => {
      const name = getPlayerName(playerId);
      if (!name) return [];
      if (entry.yellowCards <= 0 && entry.suspendedMatches <= 0) return [];
      return [
        {
          playerId,
          name,
          yellowCards: entry.yellowCards,
          suspendedMatches: entry.suspendedMatches,
        },
      ];
    })
    .sort(
      (a, b) =>
        b.yellowCards - a.yellowCards || a.name.localeCompare(b.name, "it"),
    )
    .slice(0, 10);
  const palmares = computePalmares(history);
  const records = computeCareerRecords(history);

  return (
    <div className="space-y-2.5">
      <section className="cm-panel">
      <div className="cm-panel-head">
        Classifica {leagueName} {seasonLabel}{" "}
        <small>{standings.filter((row) => row.played > 0).length > 0 ? "Stagione in corso" : "Inizio stagione"}</small>
      </div>
      <div className="cm-table-wrap">
        <table className="cm-table cm-standings-table">
          <thead>
            <tr>
              <th className="cm-center">Pos</th>
              <th>Squadra</th>
              <th className="cm-center">G</th>
              <th className="cm-center cm-sm-hide">V</th>
              <th className="cm-center cm-sm-hide">N</th>
              <th className="cm-center cm-sm-hide">P</th>
              <th className="cm-center cm-sm-hide">GF</th>
              <th className="cm-center cm-sm-hide">GS</th>
              <th className="cm-center">DR</th>
              <th className="cm-center">Pti</th>
            </tr>
          </thead>
          <tbody>
            {standings.map((row, index) => {
              const club = getClub(row.clubId);
              const goalDifference = row.goalsFor - row.goalsAgainst;
              const isUser = row.clubId === userClubId;
              return (
                <tr key={row.clubId} className={isUser ? "cm-row-user" : undefined}>
                  <td className="cm-center">{index + 1}</td>
                  <td>
                    <span className="flex items-center gap-2">
                      {club && <ClubBadge club={club} size="sm" />}
                      <span className="truncate">
                        {club?.documented.name ?? row.clubId}
                      </span>
                    </span>
                  </td>
                  <td className="cm-center">{row.played}</td>
                  <td className="cm-center cm-sm-hide">{row.won}</td>
                  <td className="cm-center cm-sm-hide">{row.drawn}</td>
                  <td className="cm-center cm-sm-hide">{row.lost}</td>
                  <td className="cm-center cm-sm-hide">{row.goalsFor}</td>
                  <td className="cm-center cm-sm-hide">{row.goalsAgainst}</td>
                  <td className="cm-center">
                    {goalDifference > 0 ? `+${goalDifference}` : goalDifference}
                  </td>
                  <td className="cm-center" style={{ fontWeight: 700 }}>
                    {row.points}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="cm-panel-body">
        <p className="cm-note" style={{ margin: 0 }}>
          G = giocate, V = vinte, N = pareggi, P = perse, GF = gol fatti, GS =
          gol subiti, DR = differenza reti.
        </p>
      </div>
      </section>

      {topScorers.length > 0 && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Classifica marcatori {seasonLabel}{" "}
            <small>Prime 10 posizioni</small>
          </div>
          <div className="cm-table-wrap">
            <table className="cm-table cm-mini-table">
              <thead>
                <tr>
                  <th className="cm-center">Pos</th>
                  <th>Giocatore</th>
                  <th className="cm-center">Pres.</th>
                  <th className="cm-center">Assist</th>
                  <th className="cm-center">Gol</th>
                </tr>
              </thead>
              <tbody>
                {topScorers.map((row, index) => (
                  <tr key={row.playerId}>
                    <td className="cm-center">{index + 1}</td>
                    <td>
                      <strong>
                        <PlayerLink playerId={row.playerId}>{row.name}</PlayerLink>
                      </strong>
                    </td>
                    <td className="cm-center">{row.apps}</td>
                    <td className="cm-center">{row.assists}</td>
                    <td className="cm-center" style={{ fontWeight: 700 }}>
                      {row.goals}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {topAssists.length > 0 && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Classifica assist {seasonLabel}{" "}
            <small>Prime 10 posizioni</small>
          </div>
          <div className="cm-table-wrap">
            <table className="cm-table cm-mini-table">
              <thead>
                <tr>
                  <th className="cm-center">Pos</th>
                  <th>Giocatore</th>
                  <th className="cm-center">Gol</th>
                  <th className="cm-center">Assist</th>
                </tr>
              </thead>
              <tbody>
                {topAssists.map((row, index) => (
                  <tr key={row.playerId}>
                    <td className="cm-center">{index + 1}</td>
                    <td>
                      <strong>
                        <PlayerLink playerId={row.playerId}>{row.name}</PlayerLink>
                      </strong>
                    </td>
                    <td className="cm-center">{row.goals}</td>
                    <td className="cm-center" style={{ fontWeight: 700 }}>
                      {row.assists}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {bestDefense.length > 0 && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Miglior difesa {seasonLabel}{" "}
            <small>Meno gol subiti</small>
          </div>
          <div className="cm-table-wrap">
            <table className="cm-table cm-mini-table">
              <thead>
                <tr>
                  <th className="cm-center">Pos</th>
                  <th>Squadra</th>
                  <th className="cm-center">Giocate</th>
                  <th className="cm-center">Gol subiti</th>
                  <th className="cm-center">Media</th>
                </tr>
              </thead>
              <tbody>
                {bestDefense.map((row, index) => {
                  const club = getClub(row.clubId);
                  return (
                    <tr key={row.clubId}>
                      <td className="cm-center">{index + 1}</td>
                      <td>
                        <span className="flex min-w-0 items-center gap-1.5">
                          {club && <ClubBadge club={club} size="sm" />}
                          <span className="truncate">
                            {club?.documented.name ?? row.clubId}
                          </span>
                        </span>
                      </td>
                      <td className="cm-center">{row.played}</td>
                      <td className="cm-center" style={{ fontWeight: 700 }}>
                        {row.goalsAgainst}
                      </td>
                      <td className="cm-center">
                        {(row.goalsAgainst / Math.max(1, row.played)).toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {cardRows.length > 0 && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Cartellini {seasonLabel}{" "}
            <small>Gialli nel ciclo attuale</small>
          </div>
          <div className="cm-table-wrap">
            <table className="cm-table cm-mini-table">
              <thead>
                <tr>
                  <th>Giocatore</th>
                  <th className="cm-center">Gialli</th>
                  <th className="cm-center">Squalifiche in corso</th>
                </tr>
              </thead>
              <tbody>
                {cardRows.map((row) => (
                  <tr key={row.playerId}>
                    <td>
                      <strong>
                        <PlayerLink playerId={row.playerId}>{row.name}</PlayerLink>
                      </strong>
                    </td>
                    <td className="cm-center">{row.yellowCards}</td>
                    <td className="cm-center">{row.suspendedMatches}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="cm-panel-body">
            <p className="cm-note" style={{ margin: 0 }}>
              Al raggiungimento di 5 gialli scatta una giornata di squalifica e
              il conteggio riparte da zero.
            </p>
          </div>
        </section>
      )}

      {history.length > 0 && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Storico stagioni <small>{history.length}</small>
          </div>
          <div className="cm-table-wrap">
            <table className="cm-table cm-history-table">
              <thead>
                <tr>
                  <th>Stagione</th>
                  <th>Campione</th>
                  <th className="cm-center">La tua posizione</th>
                  <th className="cm-center cm-sm-hide">Punti</th>
                  <th className="cm-center cm-sm-hide">GF</th>
                  <th className="cm-center cm-sm-hide">GS</th>
                  <th>Capocannoniere</th>
                  <th>Coppe</th>
                </tr>
              </thead>
              <tbody>
                {[...history].reverse().map((entry) => {
                  const champion = getClub(entry.championClubId);
                  return (
                    <tr key={entry.season}>
                      <td>
                        <strong>{entry.label}</strong>
                      </td>
                      <td>
                        <span className="flex min-w-0 items-center gap-1.5">
                          {champion && <ClubBadge club={champion} size="sm" />}
                          <span className="truncate">
                            {champion?.documented.name ?? entry.championClubId}
                          </span>
                        </span>
                      </td>
                      <td className="cm-center">{entry.userPosition}°</td>
                      <td className="cm-center cm-sm-hide">{entry.userPoints}</td>
                      <td className="cm-center cm-sm-hide">{entry.userGoalsFor}</td>
                      <td className="cm-center cm-sm-hide">{entry.userGoalsAgainst}</td>
                      <td>
                        {entry.topScorerName ? (
                          entry.topScorerPlayerId ? (
                            <>
                              <PlayerLink playerId={entry.topScorerPlayerId}>
                                {entry.topScorerName}
                              </PlayerLink>{" "}
                              ({entry.topScorerGoals})
                            </>
                          ) : (
                            `${entry.topScorerName} (${entry.topScorerGoals})`
                          )
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        {entry.cupWinners && entry.cupWinners.length > 0
                          ? entry.cupWinners
                              .map(
                                (winner) =>
                                  `${CUP_SHORT_LABELS[winner.competition] ?? winner.competition}: ${
                                    getClub(winner.clubId)?.documented.name ?? winner.clubId
                                  }`,
                              )
                              .join(" · ")
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {palmares.length > 0 && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Albo d'oro <small>Dalle stagioni archiviate</small>
          </div>
          <div className="cm-table-wrap">
            <table className="cm-table cm-mini-table">
              <thead>
                <tr>
                  <th>Squadra</th>
                  <th className="cm-center">Scudetti</th>
                  <th className="cm-center">Coppe Italia</th>
                  <th className="cm-center">Coppe europee</th>
                </tr>
              </thead>
              <tbody>
                {palmares.map((row) => {
                  const club = getClub(row.clubId);
                  const european =
                    row.cups.champions + row.cups.europa + row.cups.conference;
                  return (
                    <tr key={row.clubId}>
                      <td>
                        <span className="flex min-w-0 items-center gap-1.5">
                          {club && <ClubBadge club={club} size="sm" />}
                          <span className="truncate">{row.name}</span>
                        </span>
                      </td>
                      <td className="cm-center" style={{ fontWeight: 700 }}>
                        {row.championships}
                      </td>
                      <td className="cm-center">{row.cups["coppa-italia"]}</td>
                      <td className="cm-center">{european}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="cm-panel-body">
            <p className="cm-note" style={{ margin: 0 }}>
              Scudetti, Coppe Italia e coppe europee (Champions League, Europa
              League, Conference League) vinte nelle stagioni concluse.
            </p>
          </div>
        </section>
      )}

      {records.length > 0 && (
        <section className="cm-panel">
          <div className="cm-panel-head">I tuoi record</div>
          <div className="cm-panel-body">
            <div className="cm-scout-grid">
              {records.map((record) => (
                <div key={record.label} className="cm-statcard">
                  <p className="cm-stat-label">{record.label}</p>
                  <p className="cm-stat-value" style={{ fontSize: 15 }}>
                    {record.value}
                  </p>
                  <p className="cm-stat-detail">{record.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
