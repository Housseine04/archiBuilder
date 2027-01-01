import type { LandToolId, MakeLandTool } from '../types'
import { lineTool } from './line'
import { outlineTool } from './outline'
import { pointTool } from './point'
import { selectTool } from './select'

export const LAND_TOOLS: Record<LandToolId, MakeLandTool> = {
  select: selectTool, plot: outlineTool('plot'), point: pointTool, line: lineTool('line'), flat: outlineTool('flat'), well: outlineTool('well'), ramp: lineTool('ramp'),
}
