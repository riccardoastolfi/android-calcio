import type { StoredPlayerRating } from "../../local/fixtures";
import { getClub, getPlayer, getPlayerName } from "../../local/dataset";
import { PlayerLink } from "./PlayerLink";
import { ROLE_LABELS } from "./helpers";

interface PlayerRatingsProps {
  ratings: readonly StoredPlayerRating[];
  homeId: string;
  awayId: string;
  userClubId?: string;
}

function voteTone(rating: number): string {
  if (rating >= 7) return " is-top";
  if (rating < 6) return " is-low";
  return "";
}

function sortRatings(entries: readonly StoredPlayerRating[]): StoredPlayerRating[] {
  return [...entries].sort((a, b) => {
    if (a.started !== b.started) return a.started ? -1 : 1;
    if (b.rating !== a.rating) return b.rating - a.rating;
    return (getPlayerName(a.playerId) ?? "").localeCompare(
      getPlayerName(b.playerId) ?? "",
      "it",
    );
  });
}

function TeamVotes({
  teamId,
  entries,
  bestRating,
}: {
  teamId: string;
  entries: StoredPlayerRating[];
  bestRating: number;
}) {
  if (entries.length === 0) return null;
  const club = getClub(teamId);
  return (
    <div className="cm-votes-team">
      <p className="cm-votes-team-name">
        {club?.documented.name ?? teamId}
      </p>
      <div className="cm-table-wrap">
        <table className="cm-table cm-ratings-table">
          <thead>
            <tr>
              <th>Giocatore</th>
              <th className="cm-center">Min</th>
              <th className="cm-center">Note</th>
              <th className="cm-center">Voto</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => {
              const role = getPlayer(entry.playerId)?.estimated.role;
              const isBest =
                entry.rating === bestRating && bestRating > 0;
              return (
                <tr key={entry.playerId}>
                  <td>
                    <span style={{ fontWeight: 700 }}>
                      <PlayerLink playerId={entry.playerId}>
                        {getPlayerName(entry.playerId) ?? "Sconosciuto"}
                      </PlayerLink>
                    </span>
                    {role && (
                      <span
                        style={{
                          display: "block",
                          fontSize: 10,
                          color: "var(--cm-muted)",
                        }}
                      >
                        {ROLE_LABELS[role]}
                        {entry.started ? "" : " · subentrato"}
                      </span>
                    )}
                  </td>
                  <td className="cm-center" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {entry.minutes}'
                  </td>
                  <td className="cm-center" style={{ whiteSpace: "nowrap" }}>
                    {entry.goals > 0 && (
                      <span title={`${entry.goals} gol`} style={{ marginRight: 4 }}>
                        ⚽{entry.goals > 1 ? ` ${entry.goals}` : ""}
                      </span>
                    )}
                    {entry.assists > 0 && (
                      <span
                        title={`${entry.assists} assist`}
                        style={{ marginRight: 4, color: "#cfe6a8" }}
                      >
                        A{entry.assists > 1 ? ` ${entry.assists}` : ""}
                      </span>
                    )}
                    {entry.yellowCards > 0 && (
                      <span
                        title={`${entry.yellowCards} ammonizioni`}
                        style={{ marginRight: 4 }}
                      >
                        <span className="cm-yellow-card-icon" aria-hidden="true" />
                        {entry.yellowCards > 1 ? ` ${entry.yellowCards}` : ""}
                      </span>
                    )}
                    {entry.redCards > 0 && (
                      <span title="Espulso">
                        <span className="cm-red-card-icon" aria-hidden="true" />
                      </span>
                    )}
                    {entry.goals === 0 &&
                      entry.assists === 0 &&
                      entry.yellowCards === 0 &&
                      entry.redCards === 0 && (
                        <span style={{ color: "var(--cm-muted)" }}>–</span>
                      )}
                  </td>
                  <td className="cm-center">
                    <span className={`cm-vote${voteTone(entry.rating)}`}>
                      {entry.rating.toFixed(1)}
                    </span>
                    {isBest && (
                      <span
                        className="cm-vote-mvp"
                        title="Migliore in campo"
                      >
                        ★
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** End-of-match player ratings for both teams, sorted starters first. */
export default function PlayerRatings({
  ratings,
  homeId,
  awayId,
}: PlayerRatingsProps) {
  const played = ratings.filter((entry) => entry.minutes > 0);
  if (played.length === 0) return null;
  const home = sortRatings(played.filter((entry) => entry.teamId === homeId));
  const away = sortRatings(played.filter((entry) => entry.teamId === awayId));
  const bestRating = played.reduce(
    (best, entry) => Math.max(best, entry.rating),
    0,
  );
  return (
    <div className="cm-votes-grid">
      <TeamVotes teamId={homeId} entries={home} bestRating={bestRating} />
      <TeamVotes teamId={awayId} entries={away} bestRating={bestRating} />
      <p className="cm-note" style={{ margin: 0, fontSize: 10 }}>
        Voti stimati dal motore locale in base a gol, assist, parate e azioni
        della partita. ★ migliore in campo.
      </p>
    </div>
  );
}
