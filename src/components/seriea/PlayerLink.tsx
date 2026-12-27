import { createContext, useContext, type ReactNode } from "react";

/** Open the trade window for a player from any screen. */
export interface PlayerActionContextValue {
  openPlayer: (playerId: string) => void;
}

export const PlayerActionContext =
  createContext<PlayerActionContextValue | null>(null);

/**
 * Clickable player name: opens the buy/renew window of that player.
 * Without the provider it renders plain text.
 */
export function PlayerLink({
  playerId,
  children,
  className = "",
}: {
  playerId?: string | null;
  children: ReactNode;
  className?: string;
}) {
  const context = useContext(PlayerActionContext);
  if (!context || !playerId) return <>{children}</>;
  return (
    <button
      type="button"
      className={`cm-player-link ${className}`.trim()}
      onClick={(event) => {
        event.stopPropagation();
        context.openPlayer(playerId);
      }}
    >
      {children}
    </button>
  );
}
