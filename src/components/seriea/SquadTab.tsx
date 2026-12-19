import { Fragment, useState } from "react";
import type { PlayerRecord, PositionGroup } from "../../data/schema";
import {
  getPlayerAge,
  getSortedSquad,
  type PlayerClubOverrides,
} from "../../local/dataset";
import {
  getPlayerDiscipline,
  YELLOW_SUSPENSION_THRESHOLD,
  type DisciplineState,
  type PlayerDiscipline,
} from "../../local/discipline";
import { estimateMarketValue, formatEuro } from "../../local/transfers";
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
  discipline?: DisciplineState;
}

type SquadFilter = "ALL" | PositionGroup;

export default function SquadTab({
  clubId,
  playerClubs,
  discipline,
}: SquadTabProps) {
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [filter, setFilter] = useState<SquadFilter>("ALL");
  const squad = getSortedSquad(clubId, playerClubs);
  const visible =
    filter === "ALL"
      ? squad
      : squad.filter((player) => player.documented.positionGroup === filter);

  return (
    <section className="cm-panel">
      <div className="cm-panel-head">
        Squadra — Giocatori{" "}
        <small>{squad.length} in rosa · valori stimati</small>
      </div>
      <div className="cm-panel-body" style={{ paddingBottom: 8 }}>
        <p className="cm-note" style={{ marginBottom: 6 }}>
          Dati anagrafici e ruoli di base sono documentati. Ruolo di gioco,
          abilità, valore e attributi sono stime del motore locale. Clicca una
          riga per aprire la scheda del giocatore.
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
      </div>

      <div className="cm-table-wrap">
        <table className="cm-table" style={{ minWidth: 720 }}>
          <thead>
            <tr>
              <th className="cm-center">#</th>
              <th>Nome</th>
              <th>Ruolo</th>
              <th className="cm-center">Età</th>
              <th className="cm-center">Naz.</th>
              <th className="cm-num">Valore</th>
              <th className="cm-center">Cartellini</th>
              <th className="cm-center">CA</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((player) => {
              const expanded = selectedPlayerId === player.id;
              const age = getPlayerAge(player);
              const playerDiscipline = getPlayerDiscipline(discipline, player.id);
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
                    <td className="cm-center" style={{ width: 34 }}>
                      {player.documented.shirtNumber ?? "–"}
                    </td>
                    <td style={{ fontWeight: 700 }}>
                      {player.documented.name}
                    </td>
                    <td>{ROLE_LABELS[player.estimated.role]}</td>
                    <td className="cm-center">
                      {age !== undefined ? age : "–"}
                    </td>
                    <td className="cm-center">
                      {player.documented.nationalityCode}
                    </td>
                    <td className="cm-num">
                      {formatEuro(estimateMarketValue(player))}
                    </td>
                    <td
                      className="cm-center"
                      style={{ whiteSpace: "nowrap" }}
                    >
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
                      ) : (
                        <span style={{ color: "var(--cm-muted)" }}>–</span>
                      )}
                    </td>
                    <td className="cm-center" style={{ fontWeight: 700 }}>
                      {player.estimated.currentAbility}
                      <span style={{ fontWeight: 400, opacity: 0.75 }}>/20</span>
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="cm-detail-row">
                      <td colSpan={8} className="cm-detail-cell">
                        <PlayerDetail
                          player={player}
                          discipline={playerDiscipline}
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
  );
}

function PlayerDetail({
  player,
  discipline,
}: {
  player: PlayerRecord;
  discipline?: PlayerDiscipline;
}) {
  const { documented, estimated } = player;
  const yellowCards = discipline?.yellowCards ?? 0;
  const suspendedMatches = discipline?.suspendedMatches ?? 0;
  const age = getPlayerAge(player);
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
          Valori stimati dal progetto (heuristic-v1), non dati ufficiali.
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
          Valore: <strong>{formatEuro(estimateMarketValue(player))}</strong>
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
