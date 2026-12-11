// The 32 teams, their flags, and the draw.
//
// After the draw, fill in DRAW (group slot → team code) and the app turns
// every "A2"-style placeholder in the sheet's Matchup column into the real
// team, with its flag: grid, lists, match pages, My trip, Crew.
// When a play-off is decided, set its `winner`.

export const TEAMS = [
  // code, short name, flag (ISO code for flagcdn), other spellings the sheet might use
  ['BRA', 'Brazil', 'br', ['Brasil']],
  ['AUS', 'Australia', 'au', ['Matildas']],
  ['CHN', 'China', 'cn', ['China PR']],
  ['KOR', 'South Korea', 'kr', ['Korea Republic', 'Korea']],
  ['GER', 'Germany', 'de', []],
  ['ARG', 'Argentina', 'ar', []],
  ['COL', 'Colombia', 'co', []],
  ['DEN', 'Denmark', 'dk', []],
  ['CMR', 'Cameroon', 'cm', []],
  ['MWI', 'Malawi', 'mw', []],
  ['JAM', 'Jamaica', 'jm', []],
  ['USA', 'USA', 'us', ['United States', 'USWNT', 'US']],
  ['NOR', 'Norway', 'no', []],
  ['NED', 'Netherlands', 'nl', ['Holland']],
  ['IRL', 'Ireland', 'ie', ['Republic of Ireland']],
  ['ENG', 'England', 'gb-eng', []],
  ['JPN', 'Japan', 'jp', []],
  ['PHI', 'Philippines', 'ph', []],
  ['PRK', 'North Korea', 'kp', ['Korea DPR', 'DPR Korea']],
  ['NZL', 'New Zealand', 'nz', []],
  ['FRA', 'France', 'fr', []],
  ['ESP', 'Spain', 'es', []],
  ['ALG', 'Algeria', 'dz', []],
  ['MAR', 'Morocco', 'ma', []],
  ['CAN', 'Canada', 'ca', []],
  ['MEX', 'Mexico', 'mx', []],
  ['ISL', 'Iceland', 'is', []],
  ['SWE', 'Sweden', 'se', []],
  ['ITA', 'Italy', 'it', []],
  // Play-off teams (three of these six qualify)
  ['AUT', 'Austria', 'at', []],
  ['SLV', 'El Salvador', 'sv', []],
  ['VEN', 'Venezuela', 've', []],
  ['RSA', 'South Africa', 'za', []],
  ['HAI', 'Haiti', 'ht', []],
  ['GHA', 'Ghana', 'gh', []],
].map(([code, name, iso, aka]) => ({ code, name, iso, aka }));

// Intercontinental play-offs for the last three spots. Set `winner` to a code when decided.
export const PLAYOFFS = {
  P1: { label: 'Path 1', teams: ['AUT', 'SLV'], winner: '' },
  P2: { label: 'Path 2', teams: ['VEN', 'RSA'], winner: '' },
  P3: { label: 'Path 3', teams: ['HAI', 'GHA'], winner: '' },
};

// Group slot → team code (or play-off path, e.g. 'P1'). Brazil opens as A1.
export const DRAW = {
  A1: 'BRA',
};
