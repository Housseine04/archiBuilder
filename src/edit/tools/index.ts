import type { Bench, MakeTool, Tool } from '../tool'
import type { ToolId } from '../types'
import { itemTool } from './item'
import { limitTool } from './limit'
import { openingTool } from './opening'
import { outlineTool } from './outline'
import { railingTool } from './railing'
import { roofTool } from './roof'
import { roomTool } from './room'
import { sectionTool } from './section'
import { selectTool } from './select'
import { stairTool } from './stair'
import { wallTool } from './wall'

const TOOLS: Record<ToolId, MakeTool> = {
  select: selectTool, wall: wallTool, opening: openingTool, stair: stairTool, railing: railingTool, room: roomTool, limit: limitTool, item: itemTool, section: sectionTool,
  slab: outlineTool('slab'), roof: roofTool, pillar: outlineTool('pillar'), lift: outlineTool('lift'), footing: outlineTool('footing'),
}

export const makeTool = (id: ToolId, bench: Bench): Tool => TOOLS[id](bench)
