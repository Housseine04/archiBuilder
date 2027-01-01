const UNITS = ['o', 'ko', 'Mo', 'Go', 'To'] as const
const STEP = 1024

/** "340 ko", "1,2 Go". */
export function sizeText(bytes: number): string {
  let [size, unit] = [bytes, 0]
  // What would be written 1024 is one of the next unit.
  for (; Math.round(size) >= STEP && unit < UNITS.length - 1; unit++) size /= STEP
  return `${size.toLocaleString('fr', { maximumFractionDigits: size < 10 && unit > 1 ? 1 : 0 })} ${UNITS[unit]}`
}
