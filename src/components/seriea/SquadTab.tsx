import { useState } from "react";
import type { PlayerRecord } from "../../data/schema";
import {
  getPlayerAge,
  getSortedSquad,
  type PlayerClubOverrides,
} from "../../local/dataset";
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
}

export default function SquadTab({ clubId, playerClubs }: SquadTabProps) {
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const squad = getSortedSquad(clubId, playerClubs);

  return (
    <div className="space-y-6">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        Dati anagrafici e ruoli di base sono documentati. Ruolo di gioco, abilità e
        attributi sono stime del motore locale.
      </p>

      {POSITION_GROUP_ORDER.map((group) => {
        const players = squad.filter(
          (player) => player.documented.positionGroup === group,
        );
        if (players.length === 0) return null;
        return (
          <section key={group}>
            <h3 className="mb-2 font-heading text-sm font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
              {POSITION_GROUP_LABELS[group]}{" "}
              <span className="font-normal text-gray-400">({players.length})</span>
            </h3>
            <div className="space-y-2">
              {players.map((player) => (
                <PlayerRow
                  key={player.id}
                  player={player}
                  expanded={selectedPlayerId === player.id}
                  onToggle={() =>
                    setSelectedPlayerId((current) =>
                      current === player.id ? null : player.id,
                    )
                  }
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

interface PlayerRowProps {
  player: PlayerRecord;
  expanded: boolean;
  onToggle: () => void;
}

function PlayerRow({ player, expanded, onToggle }: PlayerRowProps) {
  const { documented, estimated } = player;
  const age = getPlayerAge(player);
  const showGoalkeeperAttributes =
    documented.positionGroup === "GK" || estimated.role === "GK";

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-navy-600 dark:bg-navy-800">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-gray-50 dark:hover:bg-navy-700/60"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-sm font-bold text-gray-700 dark:bg-navy-700 dark:text-gray-200">
          {documented.shirtNumber ?? "–"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-gray-900 dark:text-gray-100">
            {documented.name}
          </span>
          <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
            {ROLE_LABELS[estimated.role]} · {documented.nationalityCode}
            {age !== undefined ? ` · ${age} anni` : ""}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-sm font-bold text-gray-900 dark:text-gray-100">
            {estimated.currentAbility}
            <span className="text-xs font-normal text-gray-400">/20</span>
          </span>
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-gray-400">
            Stima
          </span>
        </span>
      </button>

      {expanded && (
        <div className="grid gap-5 border-t border-gray-200 p-4 dark:border-navy-600 md:grid-cols-2">
          <div>
            <h4 className="mb-2 font-heading text-xs font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Dati documentati
            </h4>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-gray-500 dark:text-gray-400">Nome</dt>
              <dd className="text-gray-900 dark:text-gray-100">{documented.name}</dd>
              <dt className="text-gray-500 dark:text-gray-400">Nascita</dt>
              <dd className="text-gray-900 dark:text-gray-100">
                {formatBirthDate(documented.birthDate)}
              </dd>
              <dt className="text-gray-500 dark:text-gray-400">Età</dt>
              <dd className="text-gray-900 dark:text-gray-100">
                {age !== undefined ? `${age} anni` : "Non disponibile"}
              </dd>
              <dt className="text-gray-500 dark:text-gray-400">Nazionalità</dt>
              <dd className="text-gray-900 dark:text-gray-100">
                {documented.nationalityCode}
              </dd>
              <dt className="text-gray-500 dark:text-gray-400">Posizioni</dt>
              <dd className="text-gray-900 dark:text-gray-100">
                {documented.positions.join(", ")}
              </dd>
              <dt className="text-gray-500 dark:text-gray-400">Ruolo di base</dt>
              <dd className="text-gray-900 dark:text-gray-100">
                {POSITION_GROUP_LABELS[documented.positionGroup]}
              </dd>
              <dt className="text-gray-500 dark:text-gray-400">Maglia</dt>
              <dd className="text-gray-900 dark:text-gray-100">
                {documented.shirtNumber !== null
                  ? `#${documented.shirtNumber}`
                  : "Non disponibile"}
              </dd>
              <dt className="text-gray-500 dark:text-gray-400">Piede</dt>
              <dd className="text-gray-900 dark:text-gray-100">
                {formatFoot(documented.foot)}
              </dd>
            </dl>
          </div>

          <div>
            <h4 className="mb-2 flex items-center gap-2 font-heading text-xs font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Stime del motore
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                stima
              </span>
            </h4>
            <p className="mb-3 text-sm text-gray-700 dark:text-gray-300">
              Ruolo: {ROLE_LABELS[estimated.role]}
              {estimated.alternateRoles.length > 0
                ? ` (alternativi: ${estimated.alternateRoles.map((role) => ROLE_LABELS[role]).join(", ")})`
                : ""}
              {" · "}
              Abilità attuale: {estimated.currentAbility}/20
            </p>

            <div className="space-y-3">
              {ATTRIBUTE_GROUPS.filter(
                (attributeGroup) =>
                  showGoalkeeperAttributes || attributeGroup.label !== "Portiere",
              ).map((attributeGroup) => (
                <div key={attributeGroup.label}>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                    {attributeGroup.label}
                  </p>
                  <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                    {attributeGroup.keys.map((key) => {
                      const value = estimated.attributes[key];
                      return (
                        <div key={key} className="flex items-center gap-2">
                          <span className="w-28 shrink-0 truncate text-xs text-gray-500 dark:text-gray-400">
                            {ATTRIBUTE_LABELS[key]}
                          </span>
                          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200 dark:bg-navy-600">
                            <span
                              className="block h-full rounded-full bg-primary-500"
                              style={{ width: `${Math.round((value / 20) * 100)}%` }}
                            />
                          </span>
                          <span className="w-5 shrink-0 text-right text-xs font-semibold text-gray-700 dark:text-gray-200">
                            {value}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-gray-400">
              Valori stimati dal progetto (heuristic-v1), non dati ufficiali.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
