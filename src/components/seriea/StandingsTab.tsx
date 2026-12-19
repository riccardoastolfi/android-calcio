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
    <div>
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm dark:border-navy-600 dark:bg-navy-800">
        <table className="w-full min-w-[620px] text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-[11px] uppercase tracking-wide text-gray-500 dark:border-navy-600 dark:text-gray-400">
              <th className="px-3 py-2 font-semibold">Pos</th>
              <th className="px-3 py-2 font-semibold">Squadra</th>
              <th className="px-2 py-2 text-center font-semibold">G</th>
              <th className="px-2 py-2 text-center font-semibold">V</th>
              <th className="px-2 py-2 text-center font-semibold">N</th>
              <th className="px-2 py-2 text-center font-semibold">P</th>
              <th className="px-2 py-2 text-center font-semibold">GF</th>
              <th className="px-2 py-2 text-center font-semibold">GS</th>
              <th className="px-2 py-2 text-center font-semibold">DR</th>
              <th className="px-3 py-2 text-center font-semibold">Pti</th>
            </tr>
          </thead>
          <tbody>
            {standings.map((row, index) => {
              const club = getClub(row.clubId);
              const goalDifference = row.goalsFor - row.goalsAgainst;
              const isUser = row.clubId === userClubId;
              return (
                <tr
                  key={row.clubId}
                  className={`border-b border-gray-100 last:border-b-0 dark:border-navy-700 ${
                    isUser
                      ? "bg-primary-50 font-semibold text-primary-900 dark:bg-primary-500/10 dark:text-primary-200"
                      : "text-gray-800 dark:text-gray-200"
                  }`}
                >
                  <td className="px-3 py-2 tabular-nums">{index + 1}</td>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-2">
                      {club && <ClubBadge club={club} size="sm" />}
                      <span className="truncate">
                        {club?.documented.name ?? row.clubId}
                      </span>
                    </span>
                  </td>
                  <td className="px-2 py-2 text-center tabular-nums">{row.played}</td>
                  <td className="px-2 py-2 text-center tabular-nums">{row.won}</td>
                  <td className="px-2 py-2 text-center tabular-nums">{row.drawn}</td>
                  <td className="px-2 py-2 text-center tabular-nums">{row.lost}</td>
                  <td className="px-2 py-2 text-center tabular-nums">{row.goalsFor}</td>
                  <td className="px-2 py-2 text-center tabular-nums">{row.goalsAgainst}</td>
                  <td className="px-2 py-2 text-center tabular-nums">
                    {goalDifference > 0 ? `+${goalDifference}` : goalDifference}
                  </td>
                  <td className="px-3 py-2 text-center font-bold tabular-nums">
                    {row.points}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-gray-400">
        G = giocate, V = vinte, N = pareggi, P = perse, GF = gol fatti, GS = gol
        subiti, DR = differenza reti.
      </p>
    </div>
  );
}
