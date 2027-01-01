/** Letters and digits that are not taken for one another, five wide and seven high, one number for each row. */
const SHAPES: Record<string, readonly number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16], H: [17, 17, 17, 31, 17, 17, 17], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], P: [30, 17, 17, 30, 16, 16, 16],
  R: [30, 17, 17, 30, 20, 18, 17], T: [31, 4, 4, 4, 4, 4, 4], X: [17, 17, 10, 4, 10, 17, 17], Y: [17, 17, 10, 4, 4, 4, 4],
  3: [30, 1, 1, 14, 1, 1, 30], 4: [2, 6, 10, 18, 31, 2, 2], 7: [31, 1, 2, 4, 8, 8, 8], 9: [14, 17, 17, 15, 1, 2, 12],
  O: [14, 17, 17, 17, 17, 17, 14],
}

const LETTERS = Object.keys(SHAPES).filter((sign) => sign !== 'O')
const LENGTH = 4

/** A new code, from numbers that nobody can guess. */
export function newCode(length = LENGTH): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(length)), (number) => LETTERS[number % LETTERS.length]!).join('')
}

/** Pixels for each dot of a sign. */
const DOT = 3
const ADVANCE = 6 * DOT
const WORD = 'CODE '

export const CODE_WIDTH = (WORD.length + LENGTH + 1) * ADVANCE

/** Writes the code in black in a picture that has one byte for each pixel. */
export function writeCode(pixels: Uint8Array, width: number, top: number, code: string): void {
  ;[...WORD, ...code].forEach((sign, place) => SHAPES[sign]?.forEach((row, y) => {
    for (let x = 0; x < 5; x++) {
      if (!((row >> (4 - x)) & 1)) continue
      for (let i = 0; i < DOT; i++) {
        const from = (top + y * DOT + i) * width + ADVANCE / 2 + place * ADVANCE + x * DOT
        pixels.fill(0, from, from + DOT)
      }
    }
  }))
}
