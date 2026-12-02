// Game time. The sim advances in fixed ticks; everything else is derived from the tick count.

export const TICKS_PER_SECOND = 10; // at 1x speed
export const TICKS_PER_DAY = 240; // 24 real seconds per day at 1x
/** how much longer a day is than the original 120-tick day: per-tick work and chances scale by 1/DAY_SCALE */
export const DAY_SCALE = TICKS_PER_DAY / 120;
/** The game opens at first light (tick 0 is midnight), so the band walks in by day. */
export const START_TICK = Math.round(TICKS_PER_DAY * 0.22);
export const DAYS_PER_SEASON = 10;
export const DAYS_PER_YEAR = DAYS_PER_SEASON * 4;
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
export type Season = (typeof SEASONS)[number];

export interface GameTime {
  tick: number;
  day: number; // day of the season, 1-based
  season: Season;
  year: number; // 1-based
  /** 0..1 through the current day (for day/night) */
  dayProgress: number;
  /** 0..1 through the year; 0 = first day of spring */
  yearPhase: number;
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
    yearPhase: (tick / TICKS_PER_DAY / DAYS_PER_YEAR) % 1,
  };
}

/**
 * Seasonal temperature offset added to every tile's base temperature: a sine with its
 * peak in mid-summer (phase 0.375) and its low in mid-winter (phase 0.875).
 */
export const SEASON_AMPLITUDE = 0.2;
export function seasonTemp(yearPhase: number): number {
  return Math.sin(2 * Math.PI * (yearPhase - 0.125)) * SEASON_AMPLITUDE;
}

/** Daily temperature swing: coolest just before dawn, warmest mid-afternoon. */
export function dailyTemp(dayProgress: number): number {
  return Math.sin(2 * Math.PI * (dayProgress - 0.35)) * 0.04;
}
