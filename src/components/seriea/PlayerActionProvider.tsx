import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  applyPlayerDevelopment,
  getClub,
  getPlayer,
  getPlayerClubId,
} from "../../local/dataset";
import type { LocalCareerSave } from "../../local/storage";
import { ROLE_LABELS } from "./helpers";
import { BuyNegotiationPanel, ContractForm } from "./MarketTab";
import { PlayerActionContext } from "./PlayerLink";

type OpenKind = "free" | "own" | "other";

interface OpenPlayer {
  id: string;
  kind: OpenKind;
}

/**
 * Provides the "open player" action to every screen of the career and shows
 * one shared trade window (buy, loan, swap, scout, free agent, renewal).
 */
export default function PlayerActionProvider({
  save,
  onReplaceSave,
  children,
}: {
  save: LocalCareerSave;
  onReplaceSave: (next: LocalCareerSave) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState<OpenPlayer | null>(null);

  const openPlayer = (playerId: string) => {
    const base = getPlayer(playerId);
    if (!base) return;
    const clubId = getPlayerClubId(base, save.playerClubs);
    const kind: OpenKind =
      clubId === null ? "free" : clubId === save.clubId ? "own" : "other";
    setOpen({ id: playerId, kind });
  };

  const contextValue = useMemo(() => ({ openPlayer }), [save.playerClubs]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(null);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open]);

  const base = open ? getPlayer(open.id) : undefined;
  const player = base
    ? applyPlayerDevelopment(base, save.playerDevelopment)
    : undefined;
  const clubId = player ? getPlayerClubId(player, save.playerClubs) : null;
  const club = clubId ? getClub(clubId) : undefined;

  return (
    <PlayerActionContext.Provider value={contextValue}>
      {children}
      {open && player && (
        <div
          className="cm-modal-backdrop cm-player-modal-backdrop"
          role="presentation"
          onClick={() => setOpen(null)}
        >
          <div
            className="cm-modal cm-player-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Giocatore ${player.documented.name}`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="cm-player-modal-head">
              <div className="min-w-0">
                <h2>{player.documented.name}</h2>
                <p className="cm-player-modal-meta">
                  {clubId === null ? "Svincolato" : club?.documented.name ?? "—"}
                  {" · "}
                  {ROLE_LABELS[player.estimated.role]} · CA{" "}
                  {player.estimated.currentAbility.toFixed(1)}/20
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(null)}
                className="cm-btn cm-btn-sm"
              >
                Chiudi
              </button>
            </div>
            <div className="cm-player-modal-body">
              {open.kind === "free" ? (
                <>
                  {clubId === null && (
                    <p className="cm-note" style={{ margin: "0 0 8px" }}>
                      Giocatore svincolato: nessun costo di cartellino. Proponi
                      ingaggio e durata.
                    </p>
                  )}
                  <ContractForm
                    key={`free-${player.id}`}
                    save={save}
                    player={player}
                    mode="free-agent"
                    onReplaceSave={onReplaceSave}
                    onClose={() => setOpen(null)}
                  />
                </>
              ) : open.kind === "own" ? (
                <>
                  <p className="cm-note" style={{ margin: "0 0 8px" }}>
                    {player.documented.name} è già un giocatore della tua rosa.
                    Puoi rinnovargli il contratto qui.
                  </p>
                  <ContractForm
                    key={`renew-${player.id}`}
                    save={save}
                    player={player}
                    mode="renewal"
                    onReplaceSave={onReplaceSave}
                    onClose={() => setOpen(null)}
                  />
                </>
              ) : (
                <BuyNegotiationPanel
                  key={`buy-${player.id}`}
                  save={save}
                  player={player}
                  onReplaceSave={onReplaceSave}
                  onClose={() => setOpen(null)}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </PlayerActionContext.Provider>
  );
}
