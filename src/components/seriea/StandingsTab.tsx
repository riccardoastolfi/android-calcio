import { getClub, SERIE_A_CLUB_IDS } from "../../local/dataset";
import {
  computeStandings,
  type LocalFixture,
  type StoredMatchResult,
} from "../../local/fixtures";
import ClubBadge from "./ClubBadge";

interface StandingsTabProps {
  fixtures: readonly LocalFixture[];
  results: Readonly<Record<string, StoredMatchResult>>;
  userClubId: string;
}

export default function StandingsTab({
  fixtures,
  results,
  userClubId,
}: StandingsTabProps) {
  const standings = computeStandings(SERIE_A_CLUB_IDS, fixtures, results);

  return (
    <section className="cm-panel">
      <div className="cm-panel-head">
        Classifica Serie A 2026/27{" "}
        <small>{standings.filter((row) => row.played > 0).length > 0 ? "Stagione in corso" : "Inizio stagione"}</small>
      </div>
      <div className="cm-table-wrap">
        <table className="cm-table" style={{ minWidth: 640 }}>
          <thead>
            <tr>
              <th className="cm-center">Pos</th>
              <th>Squadra</th>
              <th className="cm-center">G</th>
              <th className="cm-center">V</th>
              <th className="cm-center">N</th>
              <th className="cm-center">P</th>
              <th className="cm-center">GF</th>
              <th className="cm-center">GS</th>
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
                  <td className="cm-center">{row.won}</td>
                  <td className="cm-center">{row.drawn}</td>
                  <td className="cm-center">{row.lost}</td>
                  <td className="cm-center">{row.goalsFor}</td>
                  <td className="cm-center">{row.goalsAgainst}</td>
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
  );
}
