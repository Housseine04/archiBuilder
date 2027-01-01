import { expect, test } from 'vitest'
import { wholeIn } from '../src/app/plans/whole'

/** An A2 sheet, lying: 594 × 420 mm. */
const A2 = { width: 594, height: 420 }

test('a whole sheet that would reach the buttons stands above them', () => {
  // The room of an iPad beside the list, with three buttons of 44 pixels, 16 pixels from its corner.
  const { view } = wholeIn(A2, { width: 1066, height: 912 }, { left: 1006, top: 762 })
  // In the middle, with (1066 − 40) / 594 = 1.727 pixels for a millimetre, it would end at (912 + 725) / 2 = 819, under them.
  // Above them: (762 − 40) / 420 = 1.719. Beside them only (1006 − 40) / 594 = 1.626.
  expect(view.scale).toBeCloseTo(722 / 420, 6)
  expect(view.y + A2.height * view.scale).toBeCloseTo(742, 6)
})

test('in a low window it stands beside them', () => {
  const { view } = wholeIn(A2, { width: 760, height: 560 }, { left: 700, top: 410 })
  // Beside them: (700 − 40) / 594 = 1.111. Above them: (410 − 40) / 420 = 0.881.
  expect(view.scale).toBeCloseTo(660 / 594, 6)
  expect(view.x + A2.width * view.scale).toBeCloseTo(680, 6)
})

test('a sheet that leaves them free stays in the middle', () => {
  // On a phone: (390 − 40) / 594 × 420 = 247 pixels high, from 226 to 474. The buttons start at 550.
  const { view } = wholeIn(A2, { width: 390, height: 700 }, { left: 330, top: 550 })
  expect(view.y).toBeCloseTo((700 - (350 / 594) * 420) / 2, 6)
  expect(wholeIn(A2, { width: 1066, height: 912 }, null).view.y).toBeCloseTo((912 - (1026 / 594) * 420) / 2, 6)
})
