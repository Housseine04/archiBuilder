const timeOf = (date: Date) => date.toLocaleTimeString('fr', { hour: '2-digit', minute: '2-digit' })
const dayOf = (date: Date, now: Date) =>
  date.toLocaleDateString('fr', { day: 'numeric', month: 'long', ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }) }).replace(/^1 /, '1er ')
const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

/** "aujourd'hui à 14:05", "le 12 mars". */
export function onDay(time: number, now = new Date()): string {
  const date = new Date(time)
  return isSameDay(date, now) ? `aujourd'hui à ${timeOf(date)}` : `le ${dayOf(date, now)}`
}

/** "jusqu'à 14:05", "jusqu'au 12 mars". */
export function until(time: number, now = new Date()): string {
  const date = new Date(time)
  return isSameDay(date, now) ? `jusqu'à ${timeOf(date)}` : `jusqu'au ${dayOf(date, now)}`
}
