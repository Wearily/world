// Game time. The sim advances in fixed ticks; everything else is derived from the tick count.

export const TICKS_PER_SECOND = 10; // at 1x speed
export const TICKS_PER_DAY = 120; // 12 real seconds per day at 1x
export const DAYS_PER_SEASON = 10;
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
export type Season = (typeof SEASONS)[number];

export interface GameTime {
  tick: number;
  day: number; // day of the season, 1-based
  season: Season;
  year: number; // 1-based
  /** 0..1 through the current day (for day/night later) */
  dayProgress: number;
}

export function timeFromTick(tick: number): GameTime {
  const totalDays = Math.floor(tick / TICKS_PER_DAY);
  const seasonIdx = Math.floor(totalDays / DAYS_PER_SEASON);
  return {
    tick,
    day: (totalDays % DAYS_PER_SEASON) + 1,
    season: SEASONS[seasonIdx % 4],
    year: Math.floor(seasonIdx / 4) + 1,
    dayProgress: (tick % TICKS_PER_DAY) / TICKS_PER_DAY,
  };
}
