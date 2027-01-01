/**
 * What a reading takes from the architect's allowance.
 * Claude counts a picture in blocks of 28 × 28 pixels, and shrinks the ones above 1,568 blocks or 1,568 pixels on some of its models.
 * https://platform.claude.com/docs/en/build-with-claude/vision, read on 1 January 2027.
 */
export const BLOCK = 28
export const MOST_BLOCKS = 1568
export const LONGEST_SIDE = 1568
export const MOST_PARTS = 6

export const blocksOf = (width: number, height: number) => Math.ceil(width / BLOCK) * Math.ceil(height / BLOCK)

/** Claude limits one answer of a connector to about 150,000 signs, and a picture is written with four signs for three bytes. */
export const MOST_BYTES = 100_000
