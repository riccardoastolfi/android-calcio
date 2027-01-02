/**
 * Derby and rivalries: special matches with a full stadium and a crowd that
 * reacts much more to the result.
 */
export const DERBY_PAIRS: readonly (readonly [string, string])[] = [
  ["inter", "milan"],
  ["juventus", "torino"],
  ["roma", "lazio"],
  ["genoa", "serie-b-sampdoria"],
  [
    "premier-league-arsenal-f-c",
    "premier-league-tottenham-hotspur-f-c",
  ],
  [
    "premier-league-manchester-city-f-c",
    "premier-league-manchester-united-f-c",
  ],
  ["premier-league-liverpool-f-c", "premier-league-everton-f-c"],
  ["la-liga-real-madrid-cf", "la-liga-atletico-madrid"],
  ["la-liga-fc-barcelona", "la-liga-rcd-espanyol"],
  ["bundesliga-borussia-dortmund", "bundesliga-fc-schalke-04"],
  [
    "ligue-1-paris-saint-germain-fc",
    "ligue-1-olympique-de-marseille",
  ],
  ["eredivisie-afc-ajax", "eredivisie-feyenoord"],
  ["primeira-liga-fc-porto", "primeira-liga-s-l-benfica"],
];

/** True when the two clubs are rivals. */
export function isDerby(homeId: string, awayId: string): boolean {
  return DERBY_PAIRS.some(
    ([a, b]) =>
      (a === homeId && b === awayId) || (a === awayId && b === homeId),
  );
}

/** True when the match of the user's club is a derby. */
export function isUserDerby(userClubId: string, opponentClubId: string): boolean {
  return isDerby(userClubId, opponentClubId);
}
