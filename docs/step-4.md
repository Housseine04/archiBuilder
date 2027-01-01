# Step 4: what the app does today, and what has to change

Stories 139, 142, 143 and 144 of [spec.md](spec.md). Each case was built through `src/project.ts` and run through the shapes, the plans, the sections, the façades and the visit. Every repair marked **tried** was run in memory on those buildings. With it, the 24 room areas and every mark of the three plans of the sample villa stay the same. Repairs marked **not tried** come from reading the code.

Line numbers are those of 1 January 2027, in the middle of the editing round. Function names are given because they will last longer.

## The test buildings

All have walls of 0,34 m around an inside space of 12 m × 6 m, x from 0 to 12 and y from 0 to 6.

| Name | Building |
|---|---|
| `split-one` | One storey at 0,00. Floor at 0,00 for x < 6 and at +1,40 for x > 6. Stair of 8 risers from `rdc` to `rdc + 1,40`. Rooms Séjour (left) and Bureau (right). |
| `split-two` | The same, but the right half, its floor, walls and room belong to a second storey `demi` at +1,40. |
| `gallery-shared` | Storeys at 0,00 and +2,90. Floor of the upper one only for x > 7. The outer walls belong to the lower storey and go from 0,00 to +5,90. Room Mezzanine upstairs. |
| `gallery-own` | The same, with walls of its own for each storey, and a room Vide sur séjour upstairs beside the mezzanine. |
| `landing` | U-shaped stair with `corners: 'landing'`, storeys at 0,00 and +2,90. |
| `cellar` | Storey at −2,70 under the ground floor, two rooms, a stair up, a window below level 0,00. |
| `bow` | One storey whose south wall is an arc (`bulges: { 0: 0.3 }`, inward, or `-0.3`, `-0.6`, `-1`, outward) with a window, a door, a glazed front and a void. |

## One choice first: a floor at another height is another storey

Both ways of entering a split level were tried. `split-two` is the one to build on. After repairs 1 and 2, its rooms, plans, furniture, linings and storey names are right.

In `split-one` these stay wrong, because each place reads one height for the whole storey:

| What one sees | Where |
|---|---|
| The table in Bureau stands at 0,00 under the floor at +1,40 | `makeItem`, src/shapes/items.ts:23; `floorUnder`, src/core/outputs.ts:210; `voidsOf`, src/edit/furnish/space.ts |
| The plan is cut at 1,20 above 0,00, below the upper floor. The window of Bureau is drawn as a high window | `openingsOf`, src/draw/plan-openings.ts:32; `compare`, src/draw/plan-storey.ts |
| The names of both rooms are written at 0,00 + 1,50 in the section, side by side or on top of each other | `roomNames`, src/draw/section.ts:177 |
| With +1,60 instead of +1,40, the floor finish of Bureau disappears and its wall finish goes down to −0,30 | `OVERHEAD` = 1,5 in `aroundRoom`, src/shapes/around.ts:35 and 62 |

For a part of a room that is a little lower or higher, only the first line matters. Repair, **tried**: an item stands on the highest slab of its storey under its middle, outside the holes, and on the level of the storey when there is none. In `split-one` the table then stands at 1,400. In the villa two items of the loggia go from 3,200 to 3,180, which is the height of its floor. The same rule must be used in the three files named above.

## What works

- **Split level:** 3D, sections, stair, walking up from 0,00 to +1,40. Two storeys may have the same `order`; then neither plan shows the other floor dashed as if it were overhead.
- **Half-landing at a corner (`landing`):** 3D, both plans, section, walking up over the landing at +1,45.
- **Mezzanine:** 3D, section, railing at the free edge, walking under it and on it, ceiling finish only under the mezzanine.
- **Basement:** plans, sections, areas (47,40 and 23,40 m²), stairs, buried part hidden in the façades.
- **Curved walls with openings:** 3D, joints, linings, sections, façades with narrower panes at the sides, curved glazing, door leaf and void in the plan, areas (57,34 m² with 0.3, 128,55 m² with −1), walking through the door.

## What is wrong, and the smallest repair

### 1. A floor edge does not end a room

- `split-one`: Séjour and Bureau are each 72,00 m² instead of 36,00, with the warning « sont dans le même espace ». Their finishes cover each other on all 72 m². During the visit, the place (9 ; 3 ; +1,40) is called Séjour.
- `split-two`: both areas are missing, « son contour n'est pas fermé ».
- `gallery-own`: Mezzanine 72,00 instead of 30,00 and Vide sur séjour 72,00 instead of 42,00.

Cause: in `roomShapes`, src/plan/rooms.ts:40, `interior` holds the walls and the pillars only.

Repair, **tried**: add the outer edges of the slabs of the storey to `interior`, as `terraceEdges` does for terraces. Slabs are first grouped by height, and each group is joined with `union`. Holes are left out, so a stairwell does not cut a room. All the areas above become right, and with them the finishes, the names in the sections and the names of the places during the visit.

The grouping needs a limit. With a separate group for each height, a shower recess of 1 m² that is 2 cm lower takes 1 m² from its room (71,00 instead of 72,00). With groups of floors less than 0,50 m apart, it stays 72,00 and the split levels stay right, but a living room sunk by 0,40 m stays one room. See question 1.

### 2. A wall that goes through two storeys counts in one

`gallery-shared`: the plan of the upper storey shows no wall at all, and Mezzanine has no area.

Cause: `storeyWalls`, src/plan/walls.ts:88, takes the walls by their `storey`.

Repair, **tried**: also take the walls of other storeys with base ≤ level + `planCut` < top. With repair 1, the plan is complete, with its windows and its dimensions, and Mezzanine has 30,00 m². Sections do not draw the wall twice. Two more places need the same list:

- `standingWalls`, src/shapes/storeys.ts:83: without it, the walls of Mezzanine keep no finish. **Not tried.**
- The signature of `plan:` in src/core/outputs.ts:51: today, changing the top of such a wall marks `plan:rdc`, the sections and the façades as out of date, but not `plan:et`. **Not tried.**

To check after it: src/croquis/subject.ts:113, src/croquis/envelope.ts:31 and src/croquis/floor.ts:31 read `placedWalls` for each storey and would find such a wall twice. src/edit/scene.ts:109 reads `storeyWalls`: a hand on the upper plan could take hold of a wall of the lower storey.

### 3. The ground closes the basement

`cellar`:

- A visit can start in the basement but cannot move. Nobody can walk down the stair: the visitor stays at 0,00.
- The ground is drawn as a surface through the stairwell, seen from the ground floor.
- With only the basement shown, the picture is empty: the ground covers it. With a vertical cut, the ground is a strip in front of it.
- Sections draw the ground at 0,00 and do not fill the earth. A light well or a slope cannot be described.

Causes: `GROUND` = −0,03 in src/view/constants.ts is a floor everywhere. `floorAt`, src/view/walk.ts:27, refuses any floor below it. `createScenery` lays a plane at that height, src/view/scenery.ts:23. `measured` and `corners`, src/view/building.ts:248 to 267, src/view/orbit.ts:51, src/view/index.ts:90 and src/app/stage.ts:103 leave out what is below. `groundIn` and `earthOf`, src/draw/section.ts:151 and 157, `GROUND_NAME`, src/draw/heights.ts:17, and src/draw/elevation.ts:74 take 0,00 for the ground.

Repair of the visit, **tried**: inside the outline of a slab that lies below the ground, the ground is no longer a floor and the slab is. Walking down to −2,70 and up again works. With `src/ground`, `groundAt` replaces this rule: see [below](#joining-srcground).

### 4. Half levels in the maquette

`split-two` with both storeys at the same `order`: showing one storey hides the other half, and the building stands open.

Cause: `arrange`, src/view/building.ts:113, ranks the storeys one by one.

Repair, **tried**: rank by distinct `order`. Both halves then stay. In the same function, `level === sorted.length - 1` (line 123) must become the last rank, or the roof no longer rises when the storeys are separated.

### 5. Stairs

- **Arriving on a half level:** a stair from 0,00 to `et + 1,40` is missing on the plan of the upper storey. Cause: `above(stair.to) === 0` in `waysOf`, src/draw/plan-ways.ts:21. Repair, **tried**: also accept the height of the top of a slab of that storey. The same rule stands in `outputs.ts:48` and in `isArriving`, src/edit/furnish/space.ts:231. Not needed when the half level is a storey.
- **Landing in a straight stair:** it cannot be described. `corners: 'landing'` makes landings at corners of more than 5° only (`cornersOf`, src/core/stairs.ts), and a point in a straight line is ignored without a word. When such a point was let through, 3D, section and walking were right, and the plan drew the landing as two crossed lines: `turnAt`, src/draw/plan-stairs.ts:86, takes the side of the edges from the sign of the turn, so at 0 both edges meet on the centre line. The length of a straight landing belongs to the building, so it needs a field: `Stair.landings?: Array<{ at: Param; length: Param }>`, `at` being measured along the centre line. Then `flightsOf` must share the risers around it. **The field was not tried.**

### 6. Double heights

`gallery-own`: a room Vide sur séjour counts as « Intérieur » in the tables and in the totals. Its plan has no cross, because `voidMarks`, src/draw/plan-floors.ts:54, crosses only the holes of a slab. Its area is printed in the plan as well. After repair 1, its name is at its place in the plan and in the section.

Repair, **not tried**: `Room.use: 'void'`. It has a name and a boundary, no area in the plan or in the totals, a cross in the plan, and no floor finish. Places that know the two uses today: src/core/types.ts:254, src/core/shape.ts:61, src/tables.ts:29, src/app/panels/room.tsx:12, src/app/panels/table-text.ts:41, src/app/draft/room-choices.tsx:4, src/edit/tools/room.ts:24, src/edit/furnish/names.ts:42, src/reading/lines.ts:95, src/croquis (`use !== 'terrace'` in subject, plans, ways, section).

Finishes: in `gallery-own` the walls above 2,60 get a finish only from a room upstairs, so a void must keep `finishes.walls` and `finishes.ceiling`.

### 7. Curved walls

| What one sees | Example | Where, and repair |
|---|---|---|
| A dark or dashed line along the inner face in every opening | `bow` 0.3 and −1 | The slab edge and the wall face follow the same arc with other steps and are up to 0,30 mm apart. `partsOf` accepts 0,01 mm: `NEAR`, src/draw/region.ts:6. With 1 mm the line is gone in both, **tried**. Using `radius` instead of `radius + widest` in src/plan/strip.ts:49 repairs 0.3 only |
| A chain 12,153 \| 0,527 below a wall that has no corner there | `bow` 0.3 | The outer face goes on straight past the end of the arc. `curvesOf`, src/draw/plan-sizes.ts:144: let `along` go further by `reach` at both ends, **tried** |
| 12,678 instead of 12,68 | `bow` −1 | Two stops 2 mm apart become one and the outer one is dropped: `stopsOf`, src/draw/chain.ts:111. Keep the last stop, **tried** |
| Openings in a curved wall have no dimension | all | `baysOf`, src/draw/plan-sizes.ts:216, on purpose. See question 4 |
| No gesture draws an arc | | Nothing in src/edit makes `bulges`. `createTrace`, src/edit/trace.ts, holds points only; `rectangleOf` and `reversedPath` already accept arcs. **Not tried** |

## Joining `src/ground`

`src/ground/types.ts` is the contract. `readGround(project, ground, sea)` gives a terrain, questions and problems. The section, the façade, the volume and `groundAt` all come from that terrain and agree: on a turned L-shaped house with a cellar under the garden, a curved ramp, a well and a relief of 196 points, the earth in 16 sections equals the slice of the volume to 0,001 m².

1. **Project.** Move `LandHeight`, `LandMark`, `Side`, `Dig` and `Ground` to src/core/types.ts, add `settings.ground?: Ground` beside `settings.around`, and check it in src/core/shape.ts. Marks and digs then change through `set`, and each gesture is one undo.
2. **Level 0,00.** There is one answer: `settings.around.zero`. It is passed as `sea.zero`, and the question with `in: 'zero'` writes it. While it is unknown, heights given above the sea and the relief do not count, and the question stays open.
3. **Relief.** `Relief.points` are in project axes. The relief of src/around has its own axes: convert with src/around/frame.ts.
4. **Sections.** `groundSection(terrain, line)` then `groundDrawn(section, mm)`: draw `under` before the building and `over` after it. They replace `earthOf`, `groundIn` and the ground of `groundMarks`. Without `settings.ground`, today's drawing and its note « Sol tracé au niveau 0,00 » stay.
5. **Façades.** `groundFacade(terrain, towards).earth` replaces the screen of src/draw/elevation.ts:75. A cellar window in front of a yard is then seen. Null means that nothing stands in the ground: keep today's screen.
6. **3D.** `createDigger()` gives `{ earth, walls }`, closed volumes. It loads Manifold by itself; src/shapes/kit.ts has already loaded it and could offer the subtraction. Time here: 0,1 s for a cellar with a yard, 0,9 to 1,8 s with the curved ramp (274 cuts). It belongs in the worker.
7. **Visit.** `groundAt(terrain, [x, y])` replaces `GROUND` in `floorAt` and `lastPlace`: null means that there is no ground, only floors. About 0,1 ms on the heaviest case.
8. **One ground only.** src/around/stand has its own `groundAt`. Inside `Ground.outline` the ground of the project counts, outside it the one of the surroundings.
9. **Signature.** The ground must be in the signature of sections, façades and 3D in src/core/outputs.ts.

Limits today:

- No filling above the land. To raise it, give it a higher mark.
- Retaining walls end level with the ground, without an upstand.
- Outdoor stairs are not cut out of the earth.
- A buried room without a slab is filled with earth.
- Wells and ramps have no drawing in the plan.

## Order of the work

Package 0 goes first, alone. The others can then run side by side: no file is in two packages.

| Package | Does | Files |
|---|---|---|
| 0. Contract | `settings.ground`, `Stair.landings`, `Room.use: 'void'`, with their checks. In outputs.ts: the signatures of the ground and of the walls that go through a storey, the stairs that arrive, the floor under an item | src/core/types.ts, shape.ts, outputs.ts |
| A. Rooms and walls | Repairs 1 and 2 | src/plan/rooms.ts, src/plan/walls.ts, src/shapes/storeys.ts |
| B. Ground in the drawings | Steps 4 and 5 | src/draw/section.ts, elevation.ts, heights.ts, sight.ts |
| C. Ground in 3D and the visit | Repairs 3 and 4, steps 3 and 6 to 8 | src/view, src/app/stage.ts, src/shapes/index.ts, src/shapes/kit.ts, src/around/stand, src/ground |
| D. Stairs | Repair 5 | src/core/stairs.ts, src/shapes/stairs.ts, src/draw/plan-stairs.ts, src/draw/plan-ways.ts |
| E. Curves | Repair 7 | src/draw/region.ts, chain.ts, plan-sizes.ts, src/edit/trace.ts, src/edit/tools/wall.ts, src/edit/tools/outline.ts |
| F. Voids and floors under items | Repair 6, items on the floor under them | src/draw/plan-floors.ts, src/draw/plan-rooms.ts, src/tables.ts, src/app/panels, src/app/draft, src/shapes/items.ts, src/edit/furnish, src/edit/tools/room.ts, src/reading/lines.ts, src/croquis |
| G. Screens | Entering levels, flats, lines, wells and ramps, and the questions of the ground | a new folder of src/edit and src/app |

- G needs 0 only. F also does `isArriving` of repair 5, because it is in src/edit/furnish. F checks src/croquis and src/edit/scene.ts once repair 2 is in.
- `NEAR` in region.ts is used by every drawing: E looks at the sections and façades again after changing it. Only the plans of the villa were compared.
- The plans of `split-two` are drawn one storey at a time. If question 2 asks for one sheet, it is a change in src/draw/plan.ts after A and F.

## Questions for the architect

1. From which difference in height do two floors side by side count as two rooms?
2. Should a split level be drawn on one plan with both halves, or on one plan for each level?
3. Does the area of a room include the hole of its stair? Today it does: 72,00 m² with the stairwell.
4. How should openings in a curved wall be dimensioned: along the arc, along its chord, or by angle?
5. Is a window in a curved wall itself curved? Today the glass follows the arc.
6. Should a section show the land as it was before the works? `groundDrawn` draws it dashed wherever something is dug or built.
