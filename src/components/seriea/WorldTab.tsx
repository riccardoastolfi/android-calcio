import { useState } from "react";
import {
  CUP_LABELS,
  NATIONAL_CUP_BY_LEAGUE,
  cupScheduleFor,
  cupsWorldViewForSave,
  type CupState,
} from "../../local/cups";
import { getClub } from "../../local/dataset";
import { formatSeasonLabel } from "../../local/fixtures";
import { PLAYABLE_LEAGUE_IDS, leagueInfo } from "../../local/leagues";
import type { LocalCareerSave } from "../../local/storage";
import { leagueIdOfClubInSave, leagueInfoForSave } from "../../local/world";
import {
  worldLeagueViewForSave,
  worldMatchdayResults,
} from "../../local/worldView";
import ClubBadge from "./ClubBadge";

interface WorldTabProps {
  save: LocalCareerSave;
}

const EUROPEAN_CUPS = ["champions", "europa", "conference"] as const;

export default function WorldTab({ save }: WorldTabProps) {
  const userLeagueId = leagueIdOfClubInSave(save, save.clubId);
  const userTotalMatchdays = leagueInfoForSave(save).totalMatchdays;
  const defaultLeagueId =
    PLAYABLE_LEAGUE_IDS.find((id) => id !== userLeagueId) ?? "serie-a";
  const [selectedLeagueId, setSelectedLeagueId] = useState(defaultLeagueId);
  const [selectedMatchday, setSelectedMatchday] = useState<number | null>(null);
  const view = worldLeagueViewForSave(save, selectedLeagueId);
  const seasonLabel = formatSeasonLabel(view.season);
  const cups = cupsWorldViewForSave(save);
  const matchday =
    selectedMatchday !== null &&
    selectedMatchday >= 1 &&
    selectedMatchday <= view.totalMatchdays
      ? selectedMatchday
      : view.latestPlayedMatchday > 0
        ? view.latestPlayedMatchday
        : 1;
  const matchdayRows = worldMatchdayResults(view, matchday);
  const nationalCup = cups.find(
    (cup) => cup.competition === NATIONAL_CUP_BY_LEAGUE[selectedLeagueId],
  );
  const europeanCups = EUROPEAN_CUPS.flatMap((competition) => {
    const cup = cups.find((item) => item.competition === competition);
    return cup ? [cup] : [];
  });
  const lastChampion =
    save.worldLeagues?.[selectedLeagueId]?.season === view.season - 1
      ? getClub(save.worldLeagues?.[selectedLeagueId]?.championClubId ?? "")
      : undefined;
  const seasonStatus =
    view.latestPlayedMatchday >= view.totalMatchdays
      ? "Stagione conclusa"
      : view.latestPlayedMatchday > 0
        ? `Giornata ${view.latestPlayedMatchday} di ${view.totalMatchdays}`
        : "Inizio stagione";

  return (
    <div className="space-y-2.5">
      <section className="cm-panel">
        <div className="cm-panel-head">
          Altri campionati <small>Classifiche, risultati e coppe del mondo</small>
        </div>
        <div className="cm-panel-body space-y-2">
          <label className="flex flex-wrap items-center gap-2">
            <span className="cm-note" style={{ margin: 0 }}>
              Campionato
            </span>
            <select
              aria-label="Scegli il campionato"
              value={selectedLeagueId}
              onChange={(event) => {
                setSelectedLeagueId(event.target.value);
                setSelectedMatchday(null);
              }}
            >
              {PLAYABLE_LEAGUE_IDS.map((leagueId) => {
                const info = leagueInfo(leagueId);
                return (
                  <option key={leagueId} value={leagueId}>
                    {info.name} ({info.countryName})
                    {leagueId === userLeagueId ? " · la tua" : ""}
                  </option>
                );
              })}
            </select>
          </label>
          <p className="cm-note" style={{ margin: 0 }}>
            I campionati che non giochi sono simulati giornata per giornata. A
            fine stagione la classifica diventa ufficiale e le ultime tre di
            Serie A scambiano posto con le prime tre di Serie B.
          </p>
        </div>
      </section>

      <section className="cm-panel">
        <div className="cm-panel-head">
          Classifica {view.name} {seasonLabel} <small>{seasonStatus}</small>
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
              {view.standings.map((row, index) => {
                const club = getClub(row.clubId);
                const goalDifference = row.goalsFor - row.goalsAgainst;
                const isUser = row.clubId === save.clubId;
                return (
                  <tr
                    key={row.clubId}
                    className={isUser ? "cm-row-user" : undefined}
                  >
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
                      {goalDifference > 0
                        ? `+${goalDifference}`
                        : goalDifference}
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
        <div className="cm-panel-body space-y-1">
          {lastChampion && (
            <p className="cm-note" style={{ margin: 0 }}>
              Campione in carica: {lastChampion.documented.name} (
              {formatSeasonLabel(view.season - 1)}).
            </p>
          )}
          <p className="cm-note" style={{ margin: 0 }}>
            {view.isUserLeague
              ? "La tua classifica usa i risultati reali delle tue partite."
              : "Classifica simulata in modo fisso: cambia solo quando avanzi di giornata."}
          </p>
        </div>
      </section>

      <section className="cm-panel">
        <div className="cm-panel-head">
          Risultati {view.name}{" "}
          <small>
            Giornata {matchday} di {view.totalMatchdays}
          </small>
        </div>
        <div className="cm-panel-body space-y-2">
          <label className="flex flex-wrap items-center gap-2">
            <span className="cm-note" style={{ margin: 0 }}>
              Giornata
            </span>
            <select
              aria-label="Scegli la giornata"
              value={matchday}
              onChange={(event) =>
                setSelectedMatchday(Number(event.target.value))
              }
            >
              {Array.from({ length: view.totalMatchdays }, (_, index) => {
                const number = index + 1;
                return (
                  <option key={number} value={number}>
                    Giornata {number}
                    {number > view.latestPlayedMatchday ? " · da giocare" : ""}
                  </option>
                );
              })}
            </select>
          </label>
          <div className="cm-table-wrap">
            <table className="cm-table cm-cup-table">
              <tbody>
                {matchdayRows.map(({ fixture, result }) => {
                  const home = getClub(fixture.homeId);
                  const away = getClub(fixture.awayId);
                  const isUser =
                    fixture.homeId === save.clubId ||
                    fixture.awayId === save.clubId;
                  return (
                    <tr
                      key={fixture.id}
                      className={isUser ? "cm-row-user" : undefined}
                    >
                      <td>
                        <span className="flex min-w-0 items-center gap-1.5">
                          {home && <ClubBadge club={home} size="sm" />}
                          <span className="truncate">
                            {home?.documented.name ?? fixture.homeId}
                          </span>
                        </span>
                      </td>
                      <td
                        className="cm-center"
                        style={{
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                          width: 92,
                        }}
                      >
                        {result ? (
                          `${result.homeGoals} - ${result.awayGoals}`
                        ) : (
                          <span
                            style={{
                              color: "var(--cm-muted)",
                              fontWeight: 400,
                            }}
                          >
                            da giocare
                          </span>
                        )}
                      </td>
                      <td>
                        <span className="flex min-w-0 items-center gap-1.5">
                          {away && <ClubBadge club={away} size="sm" />}
                          <span className="truncate">
                            {away?.documented.name ?? fixture.awayId}
                          </span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {nationalCup && (
        <WorldCupPanel
          cup={nationalCup}
          userClubId={save.clubId}
          totalMatchdays={view.totalMatchdays}
        />
      )}

      {europeanCups.map((cup) => (
        <WorldCupPanel
          key={cup.competition}
          cup={cup}
          userClubId={save.clubId}
          totalMatchdays={userTotalMatchdays}
        />
      ))}

      {!nationalCup && europeanCups.length === 0 && (
        <section className="cm-panel">
          <div className="cm-panel-body">
            <p className="cm-note" style={{ margin: 0 }}>
              Nessuna coppa disponibile per questo campionato.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}

function WorldCupPanel({
  cup,
  userClubId,
  totalMatchdays,
}: {
  cup: CupState;
  userClubId: string;
  totalMatchdays: number;
}) {
  const winner = cup.winnerId ? getClub(cup.winnerId) : undefined;
  const runnerUp = cup.runnerUpId ? getClub(cup.runnerUpId) : undefined;
  const currentRound =
    cup.nextRound < cup.rounds.length
      ? cup.rounds[cup.nextRound].label
      : null;
  const schedule = cupScheduleFor(cup.competition, totalMatchdays);

  return (
    <section className="cm-panel">
      <div className="cm-panel-head">
        {CUP_LABELS[cup.competition]}{" "}
        <small>
          {winner
            ? `Vincitore: ${winner.documented.name}`
            : currentRound
              ? `Prossimo turno: ${currentRound}`
              : "Conclusa"}
        </small>
      </div>
      <div className="cm-panel-body space-y-2.5">
        {cup.rounds.map((round, roundIndex) => (
          <div key={`${round.label}-${roundIndex}`} className="cm-subpanel">
            <p className="cm-detail-title" style={{ marginBottom: 4 }}>
              {round.label}{" "}
              <span style={{ fontWeight: 400, color: "var(--cm-muted)" }}>
                · dopo la giornata {schedule[roundIndex] ?? "—"}
              </span>
            </p>
            <div className="cm-table-wrap">
              <table className="cm-table cm-cup-table">
                <tbody>
                  {round.fixtures.map((fixture) => {
                    const home = getClub(fixture.homeId);
                    const away = getClub(fixture.awayId);
                    const result = cup.results[fixture.id];
                    const isUser =
                      fixture.homeId === userClubId ||
                      fixture.awayId === userClubId;
                    const homeWon = result?.winnerId === fixture.homeId;
                    const awayWon = result?.winnerId === fixture.awayId;
                    return (
                      <tr
                        key={fixture.id}
                        className={isUser ? "cm-row-user" : undefined}
                      >
                        <td>
                          <span className="flex min-w-0 items-center gap-1.5">
                            {home && <ClubBadge club={home} size="sm" />}
                            <span
                              className="truncate"
                              style={{ fontWeight: homeWon ? 700 : 400 }}
                            >
                              {home?.documented.name ?? fixture.homeId}
                            </span>
                          </span>
                        </td>
                        <td
                          className="cm-center"
                          style={{
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                            width: 92,
                          }}
                        >
                          {result ? (
                            <>
                              {result.homeGoals} - {result.awayGoals}
                              {result.penalties && (
                                <span
                                  style={{
                                    display: "block",
                                    fontSize: 10,
                                    fontWeight: 400,
                                    color: "var(--cm-muted)",
                                  }}
                                >
                                  rigori {result.penalties.home}-
                                  {result.penalties.away}
                                </span>
                              )}
                            </>
                          ) : (
                            <span
                              style={{
                                color: "var(--cm-muted)",
                                fontWeight: 400,
                              }}
                            >
                              da giocare
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="flex min-w-0 items-center gap-1.5">
                            {away && <ClubBadge club={away} size="sm" />}
                            <span
                              className="truncate"
                              style={{ fontWeight: awayWon ? 700 : 400 }}
                            >
                              {away?.documented.name ?? fixture.awayId}
                            </span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        {winner && (
          <p style={{ margin: 0, fontSize: 12 }}>
            <strong style={{ color: "var(--cm-yellow)" }}>
              {CUP_LABELS[cup.competition]} {cup.season}:{" "}
              {winner.documented.name}
            </strong>
            {runnerUp ? (
              <span style={{ color: "var(--cm-muted)" }}>
                {" "}
                · finalista: {runnerUp.documented.name}
              </span>
            ) : null}
          </p>
        )}
      </div>
    </section>
  );
}
