# Step 4: pitched roofs, curves, split levels, cellars and double heights

Stories 139 to 144 of [spec.md](spec.md). State of 1 January 2027: the core, the plans, the sections, the façades, the 3D, the visit and the croquis know every shape below. The screens offer them too, except what is [still missing](#for-the-screens). `checks/steps/levels.ts` draws a house with a cellar, a half storey, a curved wall and a sloped roof in a browser, answers its questions, visits it from the street to the attic and the cellar, and exports it, with the areas calculated by hand.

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
| Stairs | Straight landings, arrival on a half level, railing that follows the steps, arrival in a doorway. A stair that passes a storey without stopping is on the plan of that storey with its railing: cut and dashed like one that leaves it, with its arrow, and under the floor only what a hole of the floor shows |
| Cellars and land | The land is the same in sections, façades, croquis, 3D and the visit. One walks down to a cellar and out into its yard. Without `settings.ground`, the land is level at `groundLevel`, and at 0,00 with a note while that is unknown. A plot drawn without any height takes the relief of the maps of the surroundings in all of them, see [Around the building](#around-the-building) |
| Roofs | One to all sides sloped, hips and half hips, mansards, flat top, overhangs, plumb or square eaves, roof windows, dormers, holes. Walls end under the slopes. A roof plan, and the heights of the ridge and the eaves |
| Curves | Walls, slabs, railings and limits. Openings are dimensioned along the arc, with its radius |
| Openings | Uneven panes, crossbars, splayed jambs, ledges, sill or head that follows a level |
| Walls | Coping, and another composition above a height. Edge finish of slabs and roofs |
| Questions | Values that differ between sheets, written lengths compared with the model, each answer with what it moves, « Je ne sais pas ». Rules that the building needs and that nobody chose are asked: `headroom`, `roomStep`, `stairsInRooms`, `groundLevel` |
| Changes | `outputs()` lists everything that a change touches. On the whole house, each of the 145 values was made unknown and then larger, and each element moved and removed: no drawing and no volume was left out of date |

## What is left in the model and the drawings

- Nothing can be filled above the land. A well or a ramp whose bottom is more than 0,10 m over the land says so in the panel « Terrain », over the maquette and in the notes of sections and façades, and names the flat area (« Zone plate ») that gives a higher ground. A light well and a ramp need the limit of the plot first: their tools say « Tracez d'abord la limite du terrain. »
- The steps of a stair are cut out of the earth along the line of their inside corners, not step by step. A stair whose steps cannot be placed yet leaves earth in its place and counts among the incomplete parts.
- A cellar whose floor is not drawn is empty from the level of its storey only where a room is named between closed walls. Without a room, the earth stays between its walls.
- Retaining walls end level with the ground. Wells and ramps are not drawn on the plans.
- The underside of a landing in a curved stair can be up to 8 cm off.
- Square eaves do not take the edge finish.
- Written lengths are not compared with the height of a ridge.
- A low parapet drawn as the top of the walls of the storey below does not bound the terrace above it. « À vérifier » names these walls, with the area that is counted under them, and says what ends the terrace there: a room limit along them, or a slab that stops against them (`lowWalls` of src/plan/warnings.ts).
- A terrace without a slab of its own takes the height of the slab of its storey that lies under its mark. When that slab is more than a step (0,32 m) under the level of the storey and under the land, « À vérifier » says so and gives the two ways out (`terracesOnBuried` of src/ground/buried.ts). Without a height of the land, nothing is said.
- The level signs of a plan stay black while the height of the floor is only proposed.
- A door of a façade that opens more than a step (0,32 m) over the ground outside, with no floor and no end of a stair in front of it, is named in « À vérifier » with that height (`doorsInTheAir` of src/ground/buried.ts). Windows and free openings are not. Sections and façades still write « Seuil à … du sol ».
- A hole of a footing that leaves its outline is refused by the core as well, in the words « un vide sort du contour de la fondation ». A project that already has one still opens, and « À vérifier » says it.
- `scene.shell()` of src/edit leaves out the walls that only pass through a storey.

## For the screens

`src/app/answers`, `src/app/details`, `src/app/land` and `src/app/roofs` already hold panels for most of this. No field is prefilled: a figure that the architect did not give stays empty.

Joined so far: the questions (src/app/panels/side.tsx), the tool « Limite », the use « Vide », and everything of `src/app/details`: in src/app/panels/element.tsx, room.tsx and assembly.tsx, the two rules of the areas in « Tableaux », « Surfaces », and « Version de présentation » in the style of the drawings. The land: panel « Terrain », its plan (src/app/land/plan.tsx) and its signs on the drawing board (src/app/land/on-plan.ts). The roofs: src/app/roofs in src/app/panels/element.tsx, the tool « Toit », and « Plan de toiture » among the plans.

What one meets while drawing:

- A floor or a roof that is touched into place follows the walls marked « Extérieur », of this storey or of the one below, with their curves. A flat roof lies between the façades, a sloped one over them.
- A gable ends at the height of its walls: « Monter jusqu'au toit », in the panel of the walls, takes them up to the ridge. Nothing moves them when the slope changes later. As long as an outside wall leaves an opening under the sloped roof of its storey, from one face to the other, « À vérifier » names it with the height that stays open and offers the same button (`openWalls` of src/shapes/open-walls.ts). A gable that stands out of a roof made lower passes through it, as a fire wall does: nothing is said of it.
- A railing stands on the floor that is under it, also at a half level. Where a stair arrives, its edge counts as free.
- A large hole in a floor counts in the room around it, as a stairwell does. When it is much larger than its stairs, the app asks for a name: with the use « Vide » it is a double height and leaves the area.
- Façades are named by the side of the plan. Once the north is given in the settings, those that still have that name become « Façade sud » and so on.

### Tools

| Tool | What it needs |
|---|---|
| « Toit » | In the choices: `form` (« Plat », « Un versant », « Deux versants », « Tous »), `slope`. With a roof selected: `draws` (« Trou », « Fenêtre de toit », « Lucarne ») |
| Arcs | Walls and outlines are bent while they are drawn: pull the round handle in the middle of the last part, or type « Rayon ». Once drawn, a wall, a railing or a limit is bent with « Sélection » (src/edit/moving/bend.ts): each side has a round handle with a bow, 60 cm beside a wall on the face away from its length, and on the middle of a side of a railing or a limit. Its two ends stay. A bent side has « Rayon » among its figures, and the straight distance between its ends is then called « Corde ». The openings of the wall stay as far from its start, and a curve that leaves one of them outside the wall is refused with the reason. The walls that stop against the side follow it along their own line. **Still missing**: a railing or a limit cannot be bent while it is drawn, and the outline of a floor or a roof cannot be bent once it is drawn |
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

- `'roof-plan'` is an output with one drawing, `roofPlan(project)`. The list of plans has it while a roof slopes. The sheets offer « Plan de toiture » under the same condition. Claude does not read a roof plan into the project yet: it says to draw the roof in « Dessin ».
- The worker makes the land after the shapes and posts it only when it changed. `desk.state.land` keeps the last one, and src/app/stage.ts gives it to the viewer. `null` is a flat ground.
- The frame of the maquette starts at `land?.foot.low`, and a visit outside at the height of `heightOfLand(land, point)`.
- `drawing.notes` is for the screen, `drawing.printed` for the sheet.
- A line of a drawing can have a `colour`.
- src/app/panels/table-text.ts counts interior and terrace only. src/app/croquis/look-choices.tsx is right as it is.

### Server

`reduced`, in server/project/reduce.ts, makes the copy of a project that a client link receives. The copy starts empty and takes only what the link shows and what that needs, so a field that nobody thought of is left out. The architect chooses for each link: which storeys, furniture, people, finishes, names of the rooms, sections, façades, kept views, and the surroundings.

| What | In the copy |
|---|---|
| Storeys and elements | Those of the chosen storeys, with the levels, compositions and finishes that they use. A storey comes with the place where its visit begins, when the architect chose one. An opening goes with its wall, a railing with its stair. Furniture and people only when chosen |
| Finishes | Only when chosen. Without them the building has one neutral tone |
| Names | Those of the storeys, of the sections, façades and finishes that are shown, of the rooms when chosen, and of the levels with sections or façades. An element, a composition and its layers have no name, and identifiers are replaced by numbers, because they are words that somebody chose |
| Values | The figure, and whether it is confirmed, proposed or unknown. Never where it comes from. A global value is written in its place |
| Sections, façades, views | Only when chosen |
| Settings | What the areas and the drawings need: north, `areaRule`, `headroom`, `roomStep`, `stairsInRooms`, `groundLevel`, the sheet format, the scales, the plan cut, the tolerance, and the style of the drawings without the title block |
| Land | `ground`, which shows the shape of the plot, only where the link shows sections, façades or the surroundings. Without the surroundings, its heights are counted from level 0,00 and not from the sea |
| Surroundings | `around` only when chosen, with what the architect changed. Of a neighbour or a tree that is hidden, only that it is hidden. The maps are a file that the link downloads apart, written again without what is hidden. A link downloads no other file |
| Never | Sheets, written dimensions, questions and their answers, history, the address, the title block, printed areas, the name of the project: the visitor sees the title of the link |

The server accepts the new fields: it checks a project with the core.

### Around the building

- `orderOf(project, land)` of src/around takes the land that the worker gave. Inside the limits of the plot, the land of the project replaces the relief of the map. The surroundings are made again when it changes.
- The relief of the map only shapes a plot without any height and without `groundLevel`: `isLeftToMaps` of src/core/ground.ts is that condition, for the 3D picture, the sections, the façades and the croquis alike. A height that the architect gave is never mixed with it.
- One ground for all of them. The worker keeps the maps that are read beside the open project (`keepMaps` of src/around/relief.ts, on the message `heights`, which carries the relief and the credit of its source). `createLandscaper` makes the land of the 3D picture from it and `landOf` of src/draw/land.ts the land of the sections, the façades and the croquis. The 3D says « Sol montré d'après la carte », the drawings print « Sol tracé d'après la carte (Mapterhorn et ses sources) : ses hauteurs ne sont pas données. » among what is left to complete. `tests/around-drawn.test.ts` compares the two grounds on a slope.
- While the maps cannot count (their file is not read yet or is that of another place, the north or the altitude of level 0,00 is missing), the drawings draw the ground at level 0,00 and say that it is not known, and the 3D shows it level and says so too.
- The drawings follow the surroundings. The place, the north and level 0,00 are in the signature of every section and façade (`outputs()`). When the maps arrive after the project, the worker forgets the sections and façades that it made, the croquis are drawn again, and the page asks again as soon as `desk.state.land` changes. « Plans » reads the maps by itself (`useMaps` of src/app/plans/sheets.ts), also when the 3D picture was never opened.
- A client link that shows the surroundings reads the same maps for its drawings. One that shows sections or façades without the surroundings does not receive the place of the building: its drawings say that the ground is not known.
- `checks/steps/maps.ts`: the one ground in the invented town, a map service that does not answer, and, only with `--maps`, the real services for two public squares.
- The neighbours and the trees are those of `changed(extract, around)`: the maps with what the architect hid, moved, redrew or added (story 108 of [spec.md](spec.md)). Read them there, never in `extract.neighbours`. Each gesture of src/around/gestures.ts gives what to show while it goes on and the commands of one step to undo, or a refusal in French. « Plan du site » offers them with a finger, the Pencil or the mouse (src/app/around/site-hand.ts, site-shaping.ts): the selected neighbour shows handles on its corners and sides, a stroke inside moves it whole, and « Ajouter un bâtiment » and « Ajouter un arbre » add what the maps do not have. The handles, the magnet and the typed lengths are those of « Dessin » (`snap`, `shiftOf` and `createTrace` of src/edit, which take anything that gives its corners and its lines). On this plan the magnet holds no further than 1 m, because a finger covers several metres there. A gesture only changes the project when the hand lets go: the 3D is built again once, never while the hand moves. `checks/steps/site.ts` does all of it in a browser, in an invented town (`checks/town.ts`) that it puts beside the villa without asking any map service.

## How a dig is shaped

- Two sides that turn by less than 30° go on in one line. Where they are held in different ways, each one ends square at the bend: a retaining wall is as long as its side, and a slope starts at its own side. The earth beside that slope then stands upright. Two different slopes share the line halfway between them.
- From 30° on, two slopes meet where their planes cross, and a retaining wall goes on beside a slope up to the level of the land.
- The building is taken out of the land by itself. A part of it that waits for a height leaves earth in its place, and the drawing says so.

## Questions for the architect

The app works with the answer in the last column until the architect says otherwise.

| Question | Today |
|---|---|
| Should a split level be drawn on one plan with both halves? | One plan for each storey. Halves that are one storey share theirs, cut at one height above the storey |
| How should openings in a curved wall be dimensioned? | Along the arc |
| Is a window in a curved wall itself curved? | Yes |
| Where is a splayed opening measured on the plan? | On the outside face |
| Should a section show the land as it was before the works? | Dashed, where something is dug or built |
| What does a wall do that is given higher than the roof over it? | It passes through the roof, as a fire wall or a chimney does |

From which difference in height two floors are two rooms, and whether the place of a stair counts in an area, are asked in the app for each project that needs them.
