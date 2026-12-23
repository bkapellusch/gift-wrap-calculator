/** Black Friday: the day after US Thanksgiving, which is the fourth Thursday of November. */
export function blackFriday(year: number): Date {
  const nov1 = new Date(year, 10, 1).getDay() // 0 = Sunday
  const firstThursday = 1 + ((4 - nov1 + 7) % 7)
  return new Date(year, 10, firstThursday + 21 + 1)
}

/** Whole local days only, so the time of day never matters. */
const dayNumber = (d: Date) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()

/** From Black Friday through Christmas Day, inclusive, in local time. */
export function isChristmasSeason(now: Date = new Date()): boolean {
  const today = dayNumber(now)
  return today >= dayNumber(blackFriday(now.getFullYear())) && today <= dayNumber(new Date(now.getFullYear(), 11, 25))
}

/**
 * Whether to show the Christmas theme. A `?theme=christmas` or `?theme=plain`
 * in the address overrides the date, for a look at either outside the season.
 */
export function useChristmasTheme(search: string, now: Date = new Date()): boolean {
  const asked = new URLSearchParams(search).get('theme')
  if (asked === 'christmas') return true
  if (asked === 'plain') return false
  return isChristmasSeason(now)
}
