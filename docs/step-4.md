# Step 4: pitched roofs, curves, split levels, cellars and double heights

Stories 139 to 144 of [spec.md](spec.md). State of 1 January 2027: the core, the plans, the sections, the façades, the 3D, the visit and the croquis know every shape below. The screens do not offer them all yet: see [what has to be offered](#for-the-screens).

## The test buildings

Each one is a file of `tests/`. Use them to look at a change.

| File | Building |
|---|---|
| `whole-house.ts` | One house with everything: cellar and yard in a sloping plot, storey half a level up with a curved façade and a parapet, double height, duct, mezzanine, attic with a dormer, a roof window and a chimney. `whole-house.test.ts` takes it through areas, tables, 3D, drawings, questions and a visit from the street to the attic and the yard |
| `levels-house.ts` | Split levels in one storey or in two, mezzanine whose walls belong to the storey below, stairs with landings |
| `land-house.ts` | Land with marks, wells and ramps |
| `roofed-house.ts`, `roofs-sample.ts` | Roofs of every form, with openings |
| `disputed-building.ts` | Sheets that contradict each other |

## What is done

| Subject | What the app does |
|---|---|
| Rooms | A room ends at walls, pillars, limits, and where its floor ends over a void or meets a floor that is higher by `roomStep`. A joint, a shower floor or a stairwell does not cut it. Under a slope, the area counts from `headroom` |
| Split levels | Either way is right: one storey with floors at two heights, or one storey for each half. Two storeys less than 2 m apart are the parts of a split level. Each has its own plan, and both halves stay visible in the maquette |
| Walls through storeys | A wall that the plan of another storey cuts is drawn there, with the openings above the floor of that storey, and it closes the rooms there. It is counted and edited in its own storey only |
| High windows | Dashed on the plan, except when the floor of another storey lies between the cut and the sill: they are on its plan |
| Double heights and ducts | `Room.use: 'void'`: a name, a cross in the plan, walls and ceiling with their finishes, no area, no floor and no furniture |
| Stairs | Straight landings, arrival on a half level, railing that follows the steps, arrival in a doorway |
| Cellars and land | The land is the same in sections, façades, 3D and the visit. One walks down to a cellar and out into its yard. Without `settings.ground`, the land is level at `groundLevel`, and at 0,00 with a note while that is unknown |
| Roofs | One to all sides sloped, hips and half hips, mansards, flat top, overhangs, plumb or square eaves, roof windows, dormers, holes. Walls end under the slopes. A roof plan, and the heights of the ridge and the eaves |
| Curves | Walls, slabs, railings and limits. Openings are dimensioned along the arc, with its radius |
| Openings | Uneven panes, crossbars, splayed jambs, ledges, sill or head that follows a level |
| Walls | Coping, and another composition above a height. Edge finish of slabs and roofs |
| Questions | Values that differ between sheets, written lengths compared with the model, each answer with what it moves, « Je ne sais pas ». Rules that the building needs and that nobody chose are asked: `headroom`, `roomStep`, `stairsInRooms`, `groundLevel` |
| Changes | `outputs()` lists everything that a change touches. On the whole house, each of the 145 values was made unknown and then larger, and each element moved and removed: no drawing and no volume was left out of date |

## What is left in the model and the drawings

- Outdoor stairs are not cut out of the earth. A buried room without a slab is filled with earth. Nothing can be filled above the land: give it a higher mark.
- Retaining walls end level with the ground. Wells and ramps are not drawn on the plans.
- A stair that passes a storey without stopping shows no steps on the plan of that storey.
- The underside of a landing in a curved stair can be up to 8 cm off.
- Square eaves do not take the edge finish.
- Written lengths are not compared with the height of a ridge.
- A low parapet does not bound a terrace above it, and a terrace without a slab of its own, over a buried slab, takes the height of that slab.
- The level signs of a plan stay black while the height of the floor is only proposed.
- A door far above the land outside gives no warning. Sections and façades write « Seuil à … du sol ».
- `scene.shell()` of src/edit leaves out the walls that only pass through a storey.
- Standard views of the maquette can crop a large yard.

## For the screens

`src/app/answers`, `src/app/details`, `src/app/land` and `src/app/roofs` already hold panels for most of this. What counts for whoever joins them is that **every line below can be reached in the app**. No field is prefilled: a figure that the architect did not give stays empty.

### Tools

| Tool | What it needs |
|---|---|
| « Limite » | `limitTool`, src/edit/tools/limit.ts, is not in `ToolId` nor in the list of src/edit/tools/index.ts |
| « Toit » | In the choices: `form` (« Plat », « Un versant », « Deux versants », « Tous »), `slope`. With a roof selected: `draws` (« Trou », « Fenêtre de toit », « Lucarne ») |
| « Pièce » | « Vide » beside « Intérieur » and « Terrasse »: `ROOM_USES` in src/app/options.ts, and the sentence of src/app/panels/room.tsx that says what was chosen |
| Arcs | Drawing walls and outlines already takes them from the Pencil. Missing: bending a wall, a railing or a limit that exists |
| Land | `createLandBoard` of src/edit/land: heights, contour lines, flat areas, wells, ramps, limits of the plot |

### Fields

| Element | Fields |
|---|---|
| Wall | `cap` (thickness, left, right, finish), `upper` (from, composition, flush side). Both can be removed |
| Opening | `mullions`, `transoms`, `jambs`, `ledge`, `sillAt`, `headAt`. With `sillAt` or `headAt`, the sill or the height is not a field any more |
| Slab | `edge` |
| Roof | `slopes`, `sides` (`overhang`, `gable`, `upper`), `flatAbove`, `eaves`, `edge`, and the list of `openings` with every figure and « Supprimer ». Sides are numbered as by `sidesOf(roof)`, holes included |
| Dormer | `height`, `walls`, `slopes`, `overhang`, `window` |
| Stair | `corners`, `landings` |
| Railing | `stair` |
| Footing | `holes`, `extent` |
| Room | `use: 'void'`, without area and floor finish |
| Limit | Name, rooms on each side, removal |
| Composition | The layer role « À préciser » (`'unknown'`) |
| Settings | `roomStep`, `stairsInRooms`, `headroom`, `groundLevel`, `ground`, and the switch « Version de présentation » (`style.presentation`) |

An area that waits for a rule is null: write « surface à compléter » and lead to the question.

### Questions

1. Make the buttons from `answersTo(project, question.id)`, and from `answersTo(project, question.id, value)` for a typed figure. Each answer carries its `command`: run that one, because two candidates can have the same value and move different sides.
2. Before the answer, show `changes` (what moves) and `raises` (the questions that it opens). When there is a `problem`, show it in place of the button.
3. « Je ne sais pas » answers `'later'`. Questions with `isLater` come last, apart.
4. No number field for the kinds `choice` and `drawing`. `setting:stairsInRooms` is a `choice`. `drawing` leads to the place where something has to be drawn.
5. Write the unit from `question.unit`.
6. A question with `setting` has no element to select when `concerns` is empty: lead to the settings.
7. Questions of the land (`readGround`) and of the project can have the same identifier: ask them once.

Sections, façades and the roof plan print only the questions that touch them. 3D pages and croquis still print all of them.

### Worker, stage and lists

- `'roof-plan'` is an output with one drawing, `roofPlan(project)`. Offer it in the lists of plans and sheets only while `outputs(project)` has it. `createDrawings` in src/app/worker/drawings.ts takes every identifier without `:` for a façade today.
- One `createLandscaper()` beside the shaper, in the worker. Give it the project and `changed`. Post what it returns unless that is undefined, then `viewer.setLand(land)`. Keep the last one for a viewer that opens later, and show `land.notes`.
- The frame of the maquette starts at `land?.foot.low`, and a visit at the height of `heightOfLand(land, point)`, in place of `GROUND` and 0,00: src/app/stage.ts, src/app/visit.
- `drawing.notes` is for the screen, `drawing.printed` for the sheet.
- A line of a drawing can have a `colour`.
- src/app/draft/picture.ts calls `openingsOf` without its last argument. The board then still shows, dashed, the windows that belong to the floor above. Pass the storey with its interior and void boundaries, as src/draw/plan.ts does.
- src/app/panels/table-text.ts counts interior and terrace only. src/app/croquis/look-choices.tsx is right as it is.

### Server

`reduced`, in server/project/reduce.ts, copies the settings one by one and leaves out `headroom`, `roomStep`, `stairsInRooms`, `groundLevel` and `ground`. **A shared link then shows other areas than the app**: in the whole house 48,00 m² in place of 41,12, and none in the attic. The first four say nothing about the client and can be copied. `ground` shows the shape of the plot, as the surroundings do: without it, the cellar has no yard. It is a choice for the owner.

The server accepts the new fields: it checks a project with the core.

### Around the building

`orderOf(project, land)` of src/around takes the land as its second argument: pass what the landscaper of the worker gave. Inside the limits of the plot, the land of the project then replaces the relief.

## How a dig is shaped

- Two sides that turn by less than 30° go on in one line. Where they are held in different ways, each one ends square at the bend: a retaining wall is as long as its side, and a slope starts at its own side. The earth beside that slope then stands upright. Two different slopes share the line halfway between them.
- From 30° on, two slopes meet where their planes cross, and a retaining wall goes on beside a slope up to the level of the land.
- The building is taken out of the land by itself. A part of it that waits for a height leaves earth in its place, and the drawing says so.

## Questions for the architect

The app works with the answer in the last column until she says otherwise.

| Question | Today |
|---|---|
| Should a split level be drawn on one plan with both halves? | One plan for each storey. Halves that are one storey share theirs, cut at one height above the storey |
| How should openings in a curved wall be dimensioned? | Along the arc |
| Is a window in a curved wall itself curved? | Yes |
| Where is a splayed opening measured on the plan? | On the outside face |
| Should a section show the land as it was before the works? | Dashed, where something is dug or built |
| What does a wall do that is given higher than the roof over it? | It passes through the roof, as a fire wall or a chimney does |

From which difference in height two floors are two rooms, and whether the place of a stair counts in an area, are asked in the app for each project that needs them.
