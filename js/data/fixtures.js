// FIFA's official match schedule (published 11 December 2026), by match number.
// [kick-off in Brazil local time, team, team] — P1/P2/P3 are the play-off paths in teams.js.
// This wins over the Matchup column in the sheet, whose "H1 vs H3"-style
// placeholders don't follow FIFA's order. Dates and cities come from the sheet.
// From match 49 on, the sheet's matchup is right, so only the time is listed.

export const FIXTURES = {
  1: ['16:00', 'BRA', 'NZL'],
  2: ['20:00', 'PRK', 'P1'],
  3: ['13:00', 'COL', 'DEN'],
  4: ['16:00', 'ENG', 'MAR'],
  5: ['15:00', 'ESP', 'AUS'],
  6: ['18:00', 'MWI', 'ARG'],
  7: ['12:30', 'ITA', 'P2'],
  8: ['21:00', 'CAN', 'CHN'],
  9: ['12:30', 'GER', 'P3'],
  10: ['21:00', 'KOR', 'NOR'],
  11: ['15:30', 'FRA', 'ISL'],
  12: ['18:00', 'CMR', 'JAM'],
  13: ['15:00', 'NED', 'ALG'],
  14: ['18:00', 'JPN', 'MEX'],
  15: ['21:00', 'USA', 'PHI'],
  16: ['16:00', 'IRL', 'SWE'],
  17: ['13:00', 'P1', 'NZL'],
  18: ['20:00', 'BRA', 'PRK'],
  19: ['18:00', 'ENG', 'COL'],
  20: ['15:00', 'DEN', 'MAR'],
  21: ['21:00', 'ARG', 'AUS'],
  22: ['14:00', 'ESP', 'MWI'],
  23: ['20:00', 'P2', 'CHN'],
  24: ['17:00', 'CAN', 'ITA'],
  25: ['16:00', 'GER', 'KOR'],
  26: ['19:00', 'NOR', 'P3'],
  27: ['13:00', 'JAM', 'ISL'],
  28: ['16:00', 'FRA', 'CMR'],
  29: ['13:00', 'ALG', 'MEX'],
  30: ['20:00', 'JPN', 'NED'],
  31: ['13:00', 'SWE', 'PHI'],
  32: ['16:00', 'USA', 'IRL'],
  33: ['19:00', 'NZL', 'PRK'],
  34: ['19:00', 'P1', 'BRA'],
  35: ['16:00', 'MAR', 'COL'],
  36: ['16:00', 'DEN', 'ENG'],
  37: ['19:00', 'ARG', 'ESP'],
  38: ['19:00', 'AUS', 'MWI'],
  39: ['20:00', 'P2', 'CAN'],
  40: ['20:00', 'CHN', 'ITA'],
  41: ['14:00', 'P3', 'KOR'],
  42: ['14:00', 'NOR', 'GER'],
  43: ['17:00', 'ISL', 'CMR'],
  44: ['17:00', 'JAM', 'FRA'],
  45: ['16:00', 'MEX', 'NED'],
  46: ['16:00', 'ALG', 'JPN'],
  47: ['21:00', 'SWE', 'USA'],
  48: ['21:00', 'PHI', 'IRL'],
  49: ['20:00'], 50: ['16:00'], 51: ['13:00'], 52: ['17:00'],
  53: ['16:00'], 54: ['20:00'], 55: ['14:00'], 56: ['18:00'],
  57: ['20:00'], 58: ['16:00'], 59: ['17:00'], 60: ['13:00'],
  61: ['16:00'], 62: ['16:00'], 63: ['16:00'], 64: ['16:00'],
};

/** Put the official teams and kick-off times on the sheet's matches. */
export const withFixtures = (data) => ({
  ...data,
  matches: data.matches.map((m) => {
    const [time = '', a, b] = FIXTURES[m.id] || [];
    return { ...m, time, matchup: a ? `${a} vs ${b}` : m.matchup };
  }),
});
