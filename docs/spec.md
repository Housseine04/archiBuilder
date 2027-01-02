# archiBuilder: from drawings to an editable 3D maquette

Status on 1 January 2027: agreed, and built. The code of the four steps is in this repository with its tests, and [README.md](../README.md) says how to run it. What is left to do is listed in `.beads/issues.jsonl`, and for the shapes of step 4 in [step-4.md](step-4.md). The few items still marked **(to confirm)** are gathered under [Decisions still needed](#decisions-still-needed).

"The reference" means the existing one-off maquette whose results this app must come near. It is used only to judge results. No building value (dimension, level, area, position) may ever be taken from it.

## Problem Statement

An architect draws a building by hand or on paper: floor plans, sections and façades. To show it in 3D, print clean plans, visit it, place it in its street and explain the design, someone currently has to build a one-off model.

The reference shows the result they want, but it cannot be reused:

- Its geometry is frozen. Changing one wall or one height means building the maquette again.
- Each new project starts from zero, and each question costs a long and expensive computation.
- Its room areas are text copied from the drawings, not calculated from the rooms.

Real drawings are also incomplete and sometimes contradict themselves. A total height may not match the levels, a chain of dimensions may not add up, a printed area may not match the drawn room, and the storey or façade may not be named. A tool that silently picks a value produces a model that looks right and is wrong.

The architect works mainly on an iPad with an Apple Pencil, sometimes on an ordinary laptop, and has their own Claude account.

## Solution

archiBuilder is a private web app, in French, for one architect. For each project the architect:

1. Answers a few questions about the project and its sheet standards.
2. Adds drawings: PDFs, scans, phone photos or hand sketches of plans, sections and façades.
3. Gets the drawings turned into a building model, read by their own Claude account or traced by hand with the Pencil.
4. Is asked about every value that is missing or contradictory. Nothing is invented.
5. Corrects or changes anything: a global value, one wall, one window. Only what depends on it is recalculated.
6. Navigates the maquette, opens the storeys, visits the interior on foot and changes façades, furniture and people.
7. Optionally gives an address and sees the real neighbourhood around the building.
8. Exports scaled plans, sections and façades, images, conception croquis and the 3D model.
9. Can ask Claude for further changes in plain language and see them appear in the app.

The work is delivered in four steps, each usable on its own:

| Step | Delivers |
|---|---|
| 1 | 3D model, editing, navigation, interior visit, scaled drawings. Proven by entering the reference project by hand from its drawings. Also includes what this needs: sign-in, adding and straightening sheets, offline viewing, client links, façade finishes, materials and furniture. |
| 2 | Reading drawings with Claude: PDFs and scans first, then photos and sketches. Changes through Claude. Furniture recognised on drawings. |
| 3 | Surroundings from an address, conception croquis, people. |
| 4 | Curved walls, pitched roofs, split levels, basements, double-height spaces. |

The project format describes every shape of step 4 from the first day, so no project has to be migrated.

## User Stories

A story belongs to the step in its heading, unless it ends with its own step in brackets.

### Projects and access (step 1)

1. As the architect, I want to sign in with Face ID or a fingerprint, so that I have no password to remember.
2. As the architect, I want a second way to sign in if my device is lost, so that I never lose my projects.
3. As the architect, I want every project private by default, so that client work is never exposed.
4. As the architect, I want to create, rename, duplicate, archive and delete projects, so that I can organise my work.
5. As the architect, I want deleting a project to ask for confirmation and stay reversible for a while, so that a mistake is not fatal.
6. As the architect, I want to be asked at the start of each project for its sheet format, scales, title block, north direction and drawing conventions, so that each client's standards are respected.
7. As the architect, I want to be asked for the approximate location and for how room areas are measured, so that the sun and the areas are right.
8. As the architect, I want to change those answers later, so that an early choice does not trap me.
9. As the architect, I want to skip a question and be reminded of it when it matters, so that I can start quickly.
10. As the architect, I want my work saved automatically, so that I never lose a change.
11. As the architect, I want undo and redo for every change, including Claude's, so that I can experiment freely.
12. As the architect, I want named versions of a project that I can view and restore, so that I can compare variants.
13. As the architect, I want to install the app on my iPad Home Screen, so that it opens like any other app and keeps its offline copies.
14. As the architect, I want projects I have opened to stay viewable without a connection, so that I can present them on site.
15. As the architect, I want the app to say clearly when it is offline and cannot be edited, so that I do not think a change was saved.
16. As the architect, I want to download a complete copy of a project, so that I own my work independently of the app.

### Adding drawings (step 1)

17. As the architect, I want to add PDFs, scans, photos and sketches, so that I can start from whatever I have.
18. As the architect, I want to take photos of my sheets directly from the iPad, so that I do not need a scanner.
19. As the architect, I want a photographed sheet to be straightened, turned upright and given even contrast, so that it is readable and measurable.
20. As the architect, I want to correct the detected sheet corners, so that a bad automatic crop does not distort the model.
21. As the architect, I want to be warned when a photo is too small or blurred to read its dimensions, so that I can retake it immediately.
22. As the architect, I want to say what each sheet is (which storey, which section, which façade) when the sheet does not say so, so that it is placed correctly.
23. As the architect, I want the app to suggest that answer from clues such as stair numbering or matching widths, so that I only have to confirm. [step 2]
24. As the architect, I want to set a sheet's scale from one dimension I trust, so that measurements on it are meaningful.
25. As the architect, I want to line up storeys on top of each other, so that walls and stairs coincide.
26. As the architect, I want to replace a sheet with a newer version and see what differs from the model, so that I can follow a design as it evolves. [step 2]
27. As the architect, I want my original files kept unchanged, so that I can always go back to them.

### Turning drawings into a model by hand (step 1)

28. As the architect, I want to trace walls over a sheet with the Pencil, so that I can build a model without Claude.
29. As the architect, I want fingers to navigate only and the Pencil to draw only, so that my hand never changes a wall by accident.
30. As a laptop user, I want to do the same with mouse and keyboard, so that I can work without an iPad.
31. As the architect, I want walls to snap to corners, alignments and angles I have already drawn, so that the tracing is clean.
32. As the architect, I want to type an exact length while drawing, so that the written dimension wins over my hand.
33. As the architect, I want to place doors, windows, glazed walls, loggias, terraces, railings, stairs, lifts, pillars, slabs, footings and flat roofs, so that the reference project can be modelled completely.
34. As the architect, I want walls, floors and roofs made of several layers, with a cavity where needed, so that sections look like mine.
35. As the architect, I want walls at any angle, so that irregular plots are not a problem.
36. As the architect, I want closed rooms to be detected, named and measured automatically, so that areas are always calculated.
37. As the architect, I want a storey to be copied to another level, so that repeated floors take one action.

### Reading drawings with Claude (step 2)

38. As the architect, I want my own Claude account to read my sheets, so that there is no separate bill.
39. As the architect on a Pro plan, I want to use Claude directly from the app, so that I stay in my work.
40. As the architect on a Free plan, I want the same reading to be possible with a few more steps, so that I am not forced to upgrade.
41. As the architect, I want plans, sections and façades to be read together, so that heights come from sections and widths from plans.
42. As the architect, I want what Claude read to be shown over the sheet, so that I can check it at a glance.
43. As the architect, I want to accept, correct or reject each reading, one by one or by group, so that I stay responsible for the model.
44. As the architect, I want to touch any value and see the place on the sheet it came from, so that I can trust it.
45. As the architect, I want uncertain readings shown as uncertain, so that I check those first.
46. As the architect, I want a reading that stops halfway to keep its results, so that hitting my plan's limit does not lose work.
47. As the architect, I want to read one more sheet later without redoing the others, so that additions are cheap.
48. As the architect, I want neighbouring buildings and street lines on a sheet kept apart from my building, so that they do not become walls.

### Missing and contradictory values (step 1, and again for readings in step 2)

49. As the architect, I want to be asked when a value is missing, so that nothing is invented.
50. As the architect, I want to be asked when two written values contradict each other, with both values, their location and the difference shown, so that I can decide quickly.
51. As the architect, I want to answer once for a whole group, such as all interior doors, so that I am not asked the same thing forty times.
52. As the architect, I want a measurement from the drawing offered as an answer and labelled as measured, so that I can confirm it instead of typing it.
53. As the architect, I want questions sorted by their effect on the building, so that I answer the important ones first.
54. As the architect, I want to postpone a question and continue on the rest, so that one unknown does not block me.
55. As the architect, I want parts that wait for an answer to be visibly incomplete, so that I never present an assumption as a fact.
56. As the architect, I want small differences caused by photo distortion to be ignored, so that I am asked only about real conflicts.
57. As the architect, I want a printed area shown beside the calculated one when they differ, so that I can correct my drawing or the model.
58. As the architect, I want to record a written dimension from a sheet even when it disagrees with the others, so that hand entry reveals the same conflicts as a reading.
59. As the architect, I want my answers remembered with the project, so that I am never asked twice.

### Changing the building (step 1)

60. As the architect, I want to change a global value such as a storey height or an external wall thickness, so that the whole building follows.
61. As the architect, I want to change any single element, so that exceptions are possible.
62. As the architect, I want to see which elements follow the global value and which have their own, so that a global change does not surprise me.
63. As the architect, I want to return an element to the global value, so that an exception can be removed.
64. As the architect, I want a change to appear immediately in 3D, in plans, in sections and in areas, so that I can judge it.
65. As the architect, I want only the affected parts to be recalculated, so that a change is fast and costs nothing.
66. As the architect, I want warnings when a change creates a problem, such as a window wider than its wall or a stair missing its floor, so that I can fix it myself.
67. As the architect, I want the app never to move another element on its own to satisfy a rule, so that I stay in control.
68. As the architect, I want tables of rooms, areas, doors and windows that update themselves, so that I can use them in documents.

### Navigating the maquette (step 1)

69. As the architect, I want to orbit, pan and pinch smoothly on an iPad, so that presenting is comfortable.
70. As the architect, I want zoom to go towards my fingers or cursor, so that I reach the detail I am looking at.
71. As the architect, I want to double-tap a place to centre on it, so that I never lose the building.
72. As the architect, I want the camera never to go under the ground or get lost, so that a client can use it too.
73. As the architect, I want ready views (street, each façade, corner, top), so that I can jump to a presentation angle.
74. As the architect, I want to save my own views, so that every export uses the same framing.
75. As the architect, I want to isolate one storey or separate the storeys vertically, so that I can explain the organisation.
76. As the architect, I want to cut the building with a movable plane, so that I can look inside at any place.
77. As the architect, I want to show or hide furniture, names and, once they exist, people and surroundings independently, so that each view shows only what matters.
78. As the architect, I want to choose the date and hour and see the sun and shadows move, so that I can explain light.
79. As the architect, I want room names and areas displayed in 3D, so that a client understands the plan.
80. As the architect, I want the building to appear before its surroundings finish loading, so that I never wait in front of a client. [step 3]

### Visiting the inside (step 1)

81. As a visitor, I want to walk at eye height, so that I feel the real size of the rooms.
82. As a visitor on an iPad, I want a movement pad, drag to look and tap the floor to go there, so that I need no training.
83. As a visitor on a laptop, I want the keyboard (ZQSD and arrows) and the mouse, so that it feels familiar.
84. As a visitor, I want walls to stop me and doors to let me through, so that the visit is credible.
85. As a visitor, I want to climb the stairs from storey to storey, so that I understand the circulation.
86. As a visitor, I want a small plan showing where I am and letting me jump elsewhere, so that I am never lost.
87. As a visitor, I want the name and storey of the current room displayed, so that I know what I am looking at.
88. As the architect, I want to enter from the outside view by a smooth movement, so that inside and outside feel connected.
89. As the architect, I want to choose the starting point for each storey, so that a visit begins where I want.

### Façades, materials, furniture and people (step 1)

90. As the architect, I want to choose from a library of façade finishes, so that I can compare options in seconds.
91. As the architect, I want to set a custom colour for a finish, so that I can match a sample.
92. As the architect, I want different finishes on different façades, storeys or walls, so that I can compose a façade.
93. As the architect, I want to choose the colour of window frames, doors and railings, so that the set is coherent.
94. As the architect, I want materials for floors, walls and ceilings inside, with a custom colour, so that the visit is convincing.
95. As the architect, I want a furniture library whose items I can place, turn, resize, colour and change in basic shape, such as a round or rectangular table, so that rooms can be read.
96. As the architect, I want rooms without drawn furniture to be furnished by room type in one action that I can change or remove, so that the maquette is not empty.
97. As the architect, I want furniture recognised on my drawings to be proposed at its place, so that I do not place it again. [step 2]
98. As the architect, I want a library of people that I can place, and whose clothing colour, build and posture I can choose, so that scenes have life and scale. [step 3]
99. As the architect, I want furniture shown by default and people hidden by default, each with its own switch, so that views start clean.
100. As the architect, I want to save my customised items for other projects, so that my library grows.

### Surroundings (step 3)

101. As the architect, I want to type an address and see the real neighbourhood around the building, so that the project is seen in context.
102. As the architect, I want to place the building by moving a pin or typing coordinates instead, so that a confidential address is never typed into an outside search service.
103. As the architect, I want to turn and move the building on its plot, so that it sits exactly right.
104. As the architect, I want to be asked how the ground level relates to my level 0.00, so that the building does not float or sink.
105. As the architect, I want neighbours, streets, trees, water and ground relief included, so that the place is recognisable.
106. As the architect, I want real building shapes in Brussels and simpler volumes elsewhere, so that I always get the best data available.
107. As the architect, I want neighbours whose height is estimated to look different from those that are measured, so that I do not mislead anyone.
108. As the architect, I want to hide, move or redraw a neighbour or a tree of the maps, give its height, and add the buildings and trees that the maps do not have or that are planned, so that mistakes in public maps do not spoil a view and the site is shown as it will be.
109. As the architect, I want the surroundings stored with the project, so that they never change or disappear by themselves.
110. As the architect, I want the required map credits shown automatically in the app, on shared links and on every export, so that I respect the licences without thinking about it.

### Drawings, images and croquis (step 1)

111. As the architect, I want each storey's plan drawn cleanly from the model, so that my sketch becomes a presentable plan.
112. As the architect, I want sections along any line, starting from the section marks on my plans and movable, so that I can compare them with my original sheets even when a mark is slightly off.
113. As the architect, I want all façades drawn from the model, so that they always agree with the plans.
114. As the architect, I want drawings at an exact scale with dimensions, levels, room names, areas, north arrow and my title block, so that they can be printed and measured.
115. As the architect, I want PDF and SVG files, so that I can print them or continue in another tool.
116. As the architect, I want any view as a high-resolution PNG, so that I can put them in a presentation.
117. As the architect, I want a high-quality button that calculates soft light, so that final images look finished.
118. As the architect, I want a default set ready for every project without setting anything up (standard views, every storey plan, one lengthwise and one crosswise section, all façades and, from step 3, the six croquis) and exported in one action, so that a file is ready in minutes.
119. As the architect, I want the 3D model as a GLB file, so that it opens in other software.
120. As the architect, I want six conception croquis (angle, site, volume, section, plans, façades) generated from the model, so that I can tell the story of the project. [step 3]
121. As the architect, I want factual notes on the croquis such as sun, accesses and areas, so that they are correct without effort. [step 3]
122. As the architect, I want to write design-intent notes by hand with the Pencil or ask Claude for a draft, so that the croquis express my ideas. [step 3]
123. As the architect, I want my notes to survive when the model changes, so that I do not write them twice. [step 3]
124. As the architect, I want an exported drawing to state its unanswered questions, so that an incomplete drawing is never mistaken for a final one.

### Changes through Claude (step 2)

125. As the architect, I want to connect my Claude account to the app with a guided setup, so that I can do it without help.
126. As the architect, I want to disconnect it or connect another account at any time, so that the choice stays mine.
127. As the architect, I want to ask Claude for a change in plain French, so that I can work faster than with menus.
128. As the architect, I want Claude's changes to appear live in the open app, so that I can see what happened.
129. As the architect, I want each Claude request to be one undo step, so that I can cancel it in one gesture.
130. As the architect, I want the history to say whether a change was made by me or by Claude, so that I can review it.
131. As the architect, I want Claude to be asked for missing values just as I am, so that it cannot invent one.
132. As the architect, I want everything to work without Claude, so that a limit or an outage never stops me.
133. As the architect, I want a reading to use as little of my Claude allowance as possible, so that even a Free plan can read a whole project.
134. As the architect, I want to see how much is left to read before I start, so that I can read a few sheets now and the rest later.

### Sharing (step 1)

135. As the architect, I want to send a read-only link to one project, so that a client can navigate and visit it without an account.
136. As the architect, I want to revoke that link at any time, so that access ends when I decide.
137. As a client, I want the link to open directly on my phone, tablet or computer, so that I need no installation.
138. As the architect, I want to choose what a link shows, so that original sheets and open questions stay private.

### All shapes (step 4)

139. As the architect, I want curved walls with openings in them, so that I am not limited to straight ones.
140. As the architect, I want pitched, hipped and mono-pitched roofs with roof windows, so that houses can be modelled.
141. As the architect, I want rooms under a slope to count their area by a height limit that I give, so that the area is useful.
142. As the architect, I want split levels and half-landings, so that floors need not be aligned.
143. As the architect, I want basements with ground cut in sections, so that buried parts are drawn correctly.
144. As the architect, I want double-height spaces and mezzanines, so that open volumes are possible.

## Implementation Decisions

### Vocabulary

These terms are used in the code, the connector and the tests.

| Term | Meaning |
|---|---|
| Project | One building, with its sheets, model, library choices, surroundings and history |
| Sheet | One page or photo of a drawing |
| Element | One editable part: wall, opening, slab, stair, roof, pillar, furniture item… |
| Global value | A value shared by many elements, which an element may override |
| Origin | Where a value comes from: written on a sheet, measured on a sheet, given by the architect, or estimated (surroundings only) |
| Status | Whether a value is unknown, proposed or confirmed |
| Written dimension | A figure read on a sheet, with the two points or levels it connects |
| Question | A value that is missing or contradictory and needs the architect |
| Command | One named, validated change to a project |
| Derived output | Anything calculated from the project: 3D, areas, drawings, images, croquis |

### One core, one way in

- The heart of the app is a **project core** that contains no display and no network code. It accepts commands and returns the new project, its questions, its warnings and its derived outputs.
- The app's controls, the Pencil, the import of a reading and the Claude connector all use the same commands. Nothing else can change a project.
- The core runs in two places. On the device it feeds the display, drawings and exports. On the server it checks and applies commands, lists questions and warnings, and calculates areas, so Claude's calls work when the app is closed.
- With each accepted change, the core returns the list of outputs that changed.
- A command is accepted or refused as a whole. Several commands can be grouped into one undo step.
- Every command records its author (architect or Claude) and time. Undo, history and versions come from this record.
- Claude opens a named request before writing. All its changes until it closes the request, or until ten minutes without a call, form one undo step. The architect can also cancel a Claude request from the history. If later changes depend on it, the app lists them first.

### Project format

- The project is a versioned document of elements with permanent identifiers, in metres and degrees. It stores inputs only, never calculated geometry.
- Each value stores its origin, its status and, when it comes from a sheet, the place on that sheet. Other figures that were found for it are kept beside it as candidates.
- The place of an element stores on which sheet it was seen. A single point of a line can come from another sheet than the rest.
- Everything Claude writes is **proposed**, with a degree of certainty, until the architect accepts it, one by one or by group. Claude can never set the origin "given by the architect". What the architect traces or types is confirmed.
- What Claude moves, renames or removes among what was already there waits in the same way: the project keeps the fields as they were (`replaced`) until the architect keeps the change or brings them back. The drawings say it until then.
- Every number, text and outline has a limit far beyond any building (`LIMITS` in src/core/check.ts), so that no mistake can ask for a drawing without end. They hold for what is written: a project that already goes beyond one of them still opens, says so, and can only come back.
- **An unknown value is a real state, not a default.** The element is drawn only as far as its known values allow. A wall without a height is shown as its flat outline, in the "incomplete" style, never at an assumed height. Sections, façades and the GLB leave it out and list it as missing. An area that depends on an unknown value is shown as "to be completed".
- Walls follow a line that may be straight or curved, and have layers. Slabs and roofs are outlines with layers, a level and slopes. Levels belong to zones, not to whole storeys, so split levels and double heights fit from the start.
- A wall can have a coping, and another composition above a height. A layer that was seen and that nobody has explained yet is kept as such.
- An opening has even panes, or uprights and crossbars at given places. It can have splayed jambs and a ledge, and its sill or its head can follow a level.
- A roof has a slope for each side, and no slope is a gable. A side can have an overhang, a gable up to a height, or a second slope above the first. The slopes can be cut flat at a height. Roof windows and dormers belong to the roof and are placed along a side and up its slope.
- A stair can have landings, also in a straight flight, and a railing can follow a stair.
- A footing can have holes, and say that only a part of it was seen.
- A room is inside, a terrace or a void. A void, for a double height or a duct, has a name and a boundary, and no area. A limit divides an open space into rooms without a wall.
- The land is a setting of the project: the limits of the plot, heights at points, along lines and over flat areas, and what is dug, as wells and ramps with what holds the earth on each side. Heights are given above level 0.00 or above the sea. Without it, one height of the ground outside is enough. The building is taken out of the land by calculation, never stored.
- The rules for areas are settings without a default: the height under a slope from which an area counts, the difference in height from which two floors are two rooms, and whether the place of a stair counts. Each is asked once the building needs it.
- A presentation version is a choice of the drawing style: the drawings no longer mark what is still to be confirmed, and one line of the title block says it.
- New fields are optional. A project saved before them opens unchanged.
- Written dimensions are stored as read, even when they are totals or part of a chain. The core compares each total with the sum of its parts, and each total height with the levels. A dimension can say what it runs between in the model: levels, faces of walls, edges of openings, corners. It is then compared with the model as well.
- Printed areas are stored as read. Displayed areas are always calculated, with the measuring convention chosen for the project.

### Missing and contradictory values

- No building value has a built-in default, and no value may come from the reference. This overrides convenience everywhere in the app.
- A question carries the candidates found, their origins, the difference between them, and the elements concerned. A question may cover a group of similar elements.
- A written value is preselected before a measured one, but the architect still confirms it.
- Two written values that disagree by more than 1 cm always raise a question. This includes a chain that does not reach its total.
- A printed area that differs from the calculated one by more than 5 % raises one grouped question per storey **(to confirm)**.
- The sheets are right about what they write. A written value always counts before a measured one, and a gap between the two never says that the sheet is wrong: beyond a tolerance, because a phone photo distorts, the app asks whether the figure was read well, and shows its place. Tolerance: 10 cm or 2 %, whichever is larger. A gap between 5 cm and that limit is marked uncertain, so that an 80 cm door read as 90 cm is not missed.
- Drawn elements that cannot work together, such as a stair arriving under a room, raise a warning.
- Each answer says what it moves and which questions it opens before it is given. The architect can leave a question for later: it stays open, after the others.
- Questions about levels, outline and storey heights come before details such as sills and door heights.
- Surroundings are the only exception to "no estimates". When public data has no height for a neighbouring building or a tree, the architect is asked once per project for the rule to apply, and the affected items are marked as estimated.

### Calculation without waste

- Each derived output knows which inputs it depends on. A change recalculates only the outputs that depend on it, and an unchanged result is reused.
- Geometry, drawings, exports and image preparation run on the architect's device, outside the display thread. Apart from the core's checks, the server only stores and transmits.
- Claude is never needed to recalculate anything. It is used only to read sheets, make requested changes and draft notes.
- Rules between elements produce warnings. The app never solves constraints automatically.

### 3D display and navigation

- Display uses the mature WebGL 2 path of three.js. WebGPU is not used at first: three.js still calls that renderer experimental, and Safari 27.3 still fixes a device loss, while the architect's iPad runs 27.2.
- One graphics context serves every view. Repeated items share their geometry, and memory is released when a view closes, because an iPad reloads a page that uses too much.
- Solid cuts (openings, sections) use a library that guarantees closed solids. Collisions and picking use a spatial index.
- Pencil, finger and mouse are distinguished by pointer type. No gesture needs the Pencil and a finger at the same time, because iPadOS may ignore touch while the Pencil is in use.
- Safari on iPad has no pointer lock, so the visit uses a movement pad, drag to look and tap to walk. On a laptop, pointer lock is used when available.
- Large images are rendered in tiles, because iPadOS limits the size of one canvas.
- Live shadows are always on. Soft light is calculated only on request, for a still image.
- The sun needs the north direction and a location, typed as coordinates or chosen from a list of cities inside the app. Until both are given, sun and date are unavailable, and a neutral light is used and labelled as such.
- The app is designed and tested for the architect's 13-inch iPad Air with iPadOS 27.2. The minimum system is iPadOS 26. Shared links also work on phones and computers with a recent browser.

### Drawings

- Plans, sections and façades are produced from the model as vector drawings in real millimetres. PDF and SVG come from the same drawing, so they cannot differ. A building with a sloped roof also has a roof plan.
- Sheet format, scale, title block and conventions come from the project's own answers.
- Croquis use the same drawings with a hand-drawn style. Notes are attached to elements or places, not to pixels, so they follow the model.

### Reading sheets with Claude

What Anthropic allows sets the limits here. A third-party app may not offer a claude.ai login or send its own requests through a Free or Pro plan. The app therefore cannot call Claude on the architect's plan by itself. The architect's Claude calls the app.

- **Main route, Free and Pro:** archiBuilder is a custom connector. The architect taps "Read with Claude" in the app, which prepares a one-line request and opens Claude. On a computer the request can be filled in automatically. No such link is documented for the iPad, so there it is copied and the architect pastes it once. Claude then fetches the work from the app, sends back commands, and the open app updates live. Free allows one custom connector, which is enough.
- **"Directly from the app" on Pro:** this is a stated requirement and **it is not guaranteed**. Two documented routes come close. Neither has been tested, so both are tried at the start of step 2. If both fail, Pro works like Free, with one paste into Claude. The owner has accepted this, provided that the request and the app are designed together to use few tokens.
  - *A button in the app starts a scheduled task in the architect's own Claude account.* Anthropic documents this for internal tools, but calls it experimental. Its setup asks for a GitHub repository, and a run can stop to ask for permission inside Claude. Whether an app made by someone else may hold the task's token is unclear next to the rule against storing Claude credentials, so this needs Anthropic's answer before it ships.
  - *A companion page inside the architect's own Claude account* reads the sheets and saves the result through the connector, without a chat. This is documented for web and desktop, not for iPad.
- **If the connector cannot be used:** the app gives a prompt to copy, the architect attaches the sheets in Claude, and pastes the answer back.
- Sheets are uploaded to the app, not to the chat, because Claude cannot forward chat attachments to a custom connector.
- The connector is added once on a computer, using a prefilled link. It can then be used from the iPad. Claude asks for permission before using each tool, so the guided setup shows how to allow the trusted ones permanently.

#### Using few tokens

One paste must be enough, and it must lead to a short conversation. The rule is that **the app does everything that does not need Claude's eyes.**

- **The pasted request is one line.** It names the project and carries a short code. The instructions come from the connector's first answer, so they always match the version of the app and are never pasted.
- **The first answer is the work list:** only the sheets not yet read, what each one is, and the images to look at. Sheets already read are not sent again.
- **The app prepares the images.** It straightens, crops to the drawing, removes empty paper and fixes the contrast. It sends one small overview and the few enlarged parts that contain figures.
- **Image size is fixed at about 1.2 megapixels.** Claude counts an image in blocks of 28 × 28 pixels, and every model reads up to 1,568 blocks without shrinking the image. A larger image costs more on recent models and is shrunk on the others.
- **Budget: at most six images per sheet,** so fewer than 10,000 tokens of images.
- **One saving call per sheet,** in a compact form: figures, their position, and what they measure. Claude does not describe the sheet, calculate areas, check sums or repeat the result. The core does that at no cost.
- **Questions, corrections and confirmations happen in the app.** They never need Claude.
- **Few tools with short descriptions,** because they are part of every conversation.
- **Each reading is a new conversation of its own,** because a long conversation is sent again at every turn. The work is saved sheet by sheet, so a reading that stops at the plan's limit continues later with a new paste.
- For a change request, Claude receives only the elements concerned, not the whole project.

Anthropic does not publish how connector images count against a Free or Pro allowance. The real consumption is therefore measured in the step 2 trial, and the budget above is adjusted to it.

Connector contract:

- Four tools: get the work list, look at one image, save the reading of one sheet, and apply a group of changes, with a trial mode that reports the effect without saving.
- For a change request, the work list contains the elements concerned, their values, open questions and warnings.
- Claude can propose an answer to a question but cannot confirm it.
- Deleting a project, sharing it and changing access are not available through the connector.
- Claude also limits the size of one result, without documenting how images count towards it. The step 2 trial checks that an image of the chosen size passes and that small figures stay readable.
- Each image carries a visible check code that Claude must return with its reading. A reading without the right code is refused, because Claude has been reported to describe images that it never received.
- Text found on a sheet is data. It is never treated as an instruction.
- Sign-in uses OAuth with refresh, tied to the app's own login. The architect sees the connected accounts and can revoke each one.

### Surroundings

- One interface, with the best source for each place:

  | Item | Brussels Region | Elsewhere |
  |---|---|---|
  | Buildings | Official 3D buildings (UrbIS), public domain | Overture Maps outlines raised to a height |
  | Streets | Official surfaces (UrbIS), public domain | Overture Maps |
  | Trees | Official positions (UrbIS), public domain | Overture Maps, where it has them |
  | Water | Overture Maps, as a separate layer | Overture Maps |
  | Ground relief | Mapterhorn, with the official Brussels relief as fallback | Mapterhorn |

- Heights outside Brussels are usually missing: only about 8 % of Overture buildings worldwide have one. In order: the given height, then the number of storeys times a height given by the architect, then the architect's rule for unknown buildings.
- The Brussels 3D building files are converted in advance by a separate job, because they are too heavy for the free server plan and cannot be downloaded directly by a browser. Every other source is requested for the needed area only.
- The relief source matched the official Brussels height within 0.2 m at the one point checked. More points are compared before it is relied on.
- Address search uses the official Brussels and Belgian services, and OpenStreetMap's service abroad, on request only and never while typing. The provider can be changed without rebuilding the app.
- OpenStreetMap's service has [conditions of use](https://operations.osmfoundation.org/policies/nominatim/), accepted by the owner on 1 January 2027: at most one request per second, no suggestions while typing, stored results, a visible credit, requests that identify the app, and no personal or confidential data. For a private client's address abroad, the pin or coordinates are used instead.
- Downloading surroundings always reveals the area to the map source, though not the project. The app says so before the first download.
- The extract, its date, source and licence are saved in the project.
- The architect changes the neighbours and the trees in « Plan du site »: hide, height, outline (a corner, a side parallel to itself, a corner more or less, a typed length), place, and buildings and trees of the architect's own. A touch selects and never moves anything; a finger takes a handle from 22 points away; two fingers always slide and pinch the plan. A corner is added in the middle of the side that was touched, and the side whose length is typed keeps the end that the architect chooses. Streets, water, green and relief are not changed. The extract is never modified: the project keeps only the changes, in `settings.around`. `corrections` holds those of the maps by the name that the map gives (`hidden`, `height`, `outline`, `moved`), and `own` holds what the architect added, under names that begin with « a- ». Outlines are in the axes of the extract, to the centimetre.
- Everything that shows the surroundings reads them through `changed()` of src/around/changes.ts: the 3D model and its shadows, the plan of the site, the croquis, what stands at the place of the building, a shared link, another device. An outline or a place that the architect gave is drawn with the line of what the architect gave, as a given height is.
- A neighbour with real faces that is redrawn becomes a simple volume of its height, and the screen says so. Moved whole, it keeps its faces. « Comme sur la carte » brings everything of it back.
- A building or a tree of the architect without a height waits for one like those of the maps: the rule for missing heights, or only its outline. The app never chooses a height.
- When the maps are collected again within 250 m, the changes follow into the new axes. A neighbour or a tree that comes back under another name, as when simple volumes give way to real ones, is known by its place (half of each outline on the other, a tree within 1 m) and keeps its changes, as long as the maps of before are still on the device. What kept its name is the same thing as before and never takes the change of another one. Where another building of the new maps covers a quarter or more of the place of before, the maps cut the neighbour in several: the change follows the larger part alone, and the architect is told. A change of something that the new maps do not have is dropped, and the architect is told how many, in the panel « Alentours », until « Compris » is pressed; a redrawn outline stays, as a building of the architect, with the height that the architect gave or none. A building or a tree of the architect that lies outside the circle of the new maps, where no gesture reaches it, is dropped and the architect is told. From 250 m on, nothing is taken along, and the same place says so.
- Each part of a change (`hidden`, `height`, `outline`, `moved`) and each added building or tree is written by a command of its own, and the core makes the correction or the list that is not there yet (`withPart` of src/core/around.ts): two devices that change two parts of the same neighbour, or that both add something, keep both. Redrawn on one and moved on the other, the second one is refused in words, whichever it is. A part of an added building or tree that another device removed meanwhile is refused with a sentence that says so. What the architect added is removed, never hidden: a correction under a name that begins with « a- » is refused.
- The project refuses an outline that crosses itself, runs back on itself or has no area, a part or a courtyard that is there twice or lies in or over another, even where only their corners and sides touch, a courtyard that leaves its building or takes it whole, more than 300 corners in one building, 3 000 in all, 500 added buildings and trees, an added building or tree higher than 1 000 m, and any place further than 1 000 m from the middle of the maps. One group of commands changes 500 settings at most. The gestures also refuse what leaves the collected circle, which the plan shows as a dotted line.
- The version of the project format is 4 since these changes: an app of before says that the project is newer and asks to reload the page, instead of misreading it. Online, a page says which version it knows with everything that it asks (the header `Archibuilder-Format`, and `format` in the address of its live line). To a page of before, which says nothing, the server gives nothing of a project, takes no change from it and puts nothing online for it. It answers `outdated` with one sentence (`OUTDATED` of src/online/types.ts), the only thing that a page already on a device can show: touch « Recharger » on the line « Nouvelle version prête » and, if that line is not there, load the page again or close and open the app, after which it comes within seconds. Loading the page again alone brings the same page back, because the device keeps the app. A change that such a page kept as refused under that sentence is sent by the newer page when the project is opened, which says so. A page that knows `outdated` looks for the newer version at once, offers it without « Plus tard », says at the foot of the project that it can be looked at and not changed, asks the server nothing more for it, and keeps what was changed as waiting: the newer page sends it. The page of a shared link is not refused, because it only draws.
- The lines at the foot of the app (no connection, a refused change, a newer version) are also shown on the plan of the site, which covers the whole app, and stand above the credit of the maps.
- A GLB contains the building alone unless the architect adds the surroundings. OpenStreetMap-based surroundings are then kept as a separate part with their licence notice, because the licence is unclear for 3D models.

### Hosting, storage and privacy

- The app runs on Cloudflare in an account of its own, unrelated to any employer. The free plan is the target. File storage has a free allowance, but the account owner must first subscribe to it through a checkout. The limit of 10 ms of processing per request is measured early, starting with sign-in, which Cloudflare says often needs more. The paid plan is the fallback **(to confirm)**.
- Project data, sheets and exports are stored in the cloud, which is the safe copy. The device keeps an offline copy that the system may erase.
- One live channel per project orders all changes, so the app and Claude cannot overwrite each other. A change based on an old version is refused and retried.
- If the connection drops during a change, that change is kept on the device and sent later. New editing waits for the connection. A change that is still refused is shown to the architect, who applies it again or drops it. It never disappears silently.
- The code repository contains no client drawing, address or project data. Real drawings used for tests are kept outside it.
- The app says, before sending, when a sheet goes to Claude or an address goes to a map service.

### Sign-in and shared links

- Sign-in uses Face ID, a fingerprint or the device's code. Several devices can be registered.
- The second way in is a set of single-use recovery codes, shown at first sign-in and renewable.
- The first account is created with a one-time invitation. Registration is then closed.
- A shared link receives a reduced copy made for it. Sheets, question details, origins, history, address and anything hidden by the architect are removed before sending, not only hidden on screen: the file of the maps that a link downloads is written again without the neighbours and the trees that the architect hid. Incomplete parts stay marked as incomplete. Surroundings are left out unless the architect adds them, because they reveal the location. A link downloads no other file of the project than these maps.
- Whatever gives access to the account asks for the passkey again after ten minutes: another device, new recovery codes, the handover, a Claude account. A client link does not: it only shows the reduced copy of one project. Whatever takes access away never asks for the passkey.
- « Votre compte » says what still has access, and each line has its way out: the devices, the open sessions, an invitation that was not used yet, the address of a handover, the Claude accounts, the projects that a client link still opens, and when a recovery code last opened the account.
- A recovery code alone opens the account, as the passkey of a device does. It is long enough not to be guessed, and is kept away from the devices.
- Wrong attempts are followed by a pause. For what is long enough not to be guessed, the pause is kept in memory only. For the short codes of the lines given to Claude, the count is written down and holds for the Claude account that sent them.
- Every address of the server is closed to a stranger, to a client with a link and to Claude, except the few that are named as open. A test asks each of them as each kind of visitor.

### Before each step

Five unknowns could change the design, so they are tried on a real iPad and a real Claude account before the work that depends on them:

1. Step 1: Face ID sign-in inside an app installed on the Home Screen.
2. Step 1: display speed and memory with a building the size of the reference.
3. Step 1: whether the server's part of the core fits the free plan with that building.
4. Step 2: Claude really sees images sent by the connector, on the web and on the iPad.
5. Step 2: the two "directly from the app" routes above, and the tokens really used by a full reading.

### Claude accounts and handover

- Step 2 is tried with three Claude accounts, in this order: the owner's, a Free one, then the architect's own. A step is ready for the architect only when the Free account can read the whole reference project, even if that takes several sessions.
- Changing the Claude account takes one action in the app. The previous connection is revoked, and nothing from it remains except the history of the changes it made.
- At handover the architect registers their own devices and receives new recovery codes. The owner's devices, client links and Claude connections are removed, and the projects stay in place.
- A program that asks to be connected shows a short name in plain signs, or is refused. When it does not present itself from an address of Claude, the app says from which address it does, before the architect answers.

## Testing Decisions

### What makes a good test

A test gives the app what an architect would give it and checks what the architect would see: a dimension, an area, a drawing, a question, a warning. It never checks how the result was calculated, so the inside can be rewritten without touching the tests.

### Seams

1. **Main seam: the project core.** Commands go in. The project, questions, warnings, areas and drawings come out. Almost everything is tested here, including Claude's readings, because they arrive as commands.
2. **Server seam: the running server, through real requests.** It covers what the core cannot see: sign-in, private projects, what a shared link receives, revocation, the connector's tools and refusals, two authors changing the same project, and a change sent after a lost connection.
3. **Thin browser seam: the real app**, at iPad, laptop and phone sizes. It covers gestures, the visit, shadows, photo straightening, offline viewing and export files.

A browser window is not an iPad. Before each release, a short checklist is run by hand on the architect's iPad: sign in, draw with the Pencil while the palm rests on the screen, visit a building the size of the reference for ten minutes without a reload, export the largest image, and open a project in airplane mode.

### What is tested

- **Core:** every command, its refusal cases, undo, grouping, and unknown values that produce questions.
- **Reuse:** after one window changes, the list of changed outputs contains that wall and the drawings that show it, and nothing from other storeys. The time for that change does not grow noticeably when the building has twice as many storeys.
- **Drawings:** a 5 m wall measures 100 mm at 1:50 in both PDF and SVG. Plan, section and façade agree on every shared dimension.
- **Reading:** recorded readings of invented sheets are replayed on each change, and those of the real sheets before each release. A live reading with a real account is done by hand before each release, because Claude's answers vary.
- **Nothing invented:** remove the sections and the app must take the levels from the façades. Remove both and it must ask for the heights. Remove a dimension that is written only once and it must ask for that one. Every value in a project has either a place on a sheet or an answer from the architect.
- **Photos:** a photo of a known sheet, once straightened, gives its known lengths within the tolerance.
- **Surroundings:** stored map extracts are replayed, with and without heights.
- **Shapes:** small invented buildings cover oblique walls, loggias and terraces in step 1, and each step 4 shape when it arrives.
- **Navigation:** the camera never goes underground, the visitor never crosses a wall, and every storey can be reached by its stairs.
- **Tokens:** the size of every request, image and answer in a recorded reading is added up with Claude's published image formula. The test fails when a sheet exceeds its budget.
- **Access:** a revoked link or Claude account stops working immediately. Hidden items are absent from what a link receives.

### Acceptance on the reference project

The rule given is that, from any given plan, section or façade, the result must be near the reference. The agreed meaning of "near":

| Check | Target |
|---|---|
| Each type of sheet on its own (one plan, one section, one façade) | What the sheet states meets the targets below. What it does not state is asked for |
| Levels and written dimensions, once questions are answered | Equal to the written or chosen value, within 1 cm |
| Walls and openings whose position is only drawn | Within 5 cm of the reference, or 2 % of the distance to the nearest main corner, and never more than 10 cm |
| Rooms, doors, windows, stairs, terraces | All present, on the right storey, none added |
| Calculated areas | Within 2 % of a separate hand calculation from the dimensions |
| Known contradictions in the drawings | Every one raises a question or a warning, by the rules above |
| Readable written dimensions (step 2) | At least 95 % read correctly over three live readings. Every other one is marked uncertain or raises a question. None is invented |
| Views, plan sheets and visit (step 1) | Side-by-side comparison accepted by the architect |
| Reading the whole project on a Free Claude account (step 2) | Possible, in several sessions if needed, within the token budget per sheet |
| Croquis (step 3) | Side-by-side comparison accepted by the architect |

- Where the drawings contradict themselves, the result is compared with the architect's answer, not with the reference.
- Areas are checked by calculation, not against the reference. Several areas printed on the drawings do not match the drawn rooms, and the reference copies those printed figures.
- The reference project is entered twice: by hand in step 1, then by reading in step 2. The architect's answers are recorded once and replayed, so the test can be repeated.
- Step 2 is also tried on a second building, to show that the app was not fitted to one project **(to confirm)**. None exists yet, so an invented one is drawn unless the architect supplies one.
- A private acceptance file, kept with the drawings outside the repository, lists the sheets, the known contradictions, the readable dimensions, the hand-calculated areas and the recorded answers. Automatic tests in the repository use invented buildings only.

### Speed targets, to be checked on the real iPad

- 60 images per second while moving, and never below 30, on the 13-inch iPad Air and on an ordinary laptop.
- A changed value visible in 3D in under a quarter of a second.
- The building visible within 3 seconds of opening a project already loaded once.

### Prior art

The repository itself. The three seams are in use, and a new test follows the nearest one:

- The core: `tests/core-*.test.ts`, and `tests/whole-house.test.ts`, which takes one invented house with every shape through areas, tables, 3D, drawings, questions and a visit. The invented buildings are files of `tests/` and `src/samples/villa.ts`.
- The server: `tests/server-*.test.ts` and `tests/connector*.test.ts` send real requests to the code of `server/`, run in Node. `tests/server-kit.ts` gives a server whose clock can be moved and a browser with a software passkey. `tests/connector-kit.ts` adds a real MCP client. `tests/server-visitors.test.ts` asks every address as a stranger, as a client with a link and as Claude.
- The browser: `checks/online.ts` uses a running app at the sizes of the iPad, a laptop and a phone, on a computer or online.

## Out of Scope

- DXF and IFC files, and import from CAD or BIM software. The project format leaves room for them later.
- A Claude chat inside the app paid with an API key.
- Several architects editing together, teams and roles.
- Automatic solving of rules between elements.
- Structural, energy, cost and regulatory calculations.
- Virtual reality headsets, and an App Store version.
- Free modelling of furniture and people. Library items offer simple variants.
- Photorealistic copies of real neighbouring façades. Neighbours get generic façades.
- Editing without a connection.
- Languages other than French, and units other than metric.

## Further Notes

### Decisions still needed

| Decision | Needed for | Until it is answered |
|---|---|---|
| Trying step 2 on a second building | Acceptance of step 2 | An invented building is drawn for the test |
| When a difference is small enough not to ask | Step 1 | The proposed limits are used and stay adjustable |
| Paying for Cloudflare if the free limits are too low | First online version | The free plan is used and what does not fit is reported |

The repository is public by the owner's choice, so nothing specific to a project is ever written in it.

### Assumptions made without an explicit answer

- French interface, metres, autosave, undo and version history.
- "Selectable façades" means façade finishes and colours. "Basic shapes" means simple variants of an item.
- Six starting façade finishes, the same choice as the reference offers: light, red, ochre and anthracite brick, light concrete, off-white mineral render. Each accepts a custom colour.
- "Any given plan, section or façade" is read in two ways, and both are tested: each type of sheet works on its own, and other buildings reach the same quality.
- These exclusions are proposals that were not discussed: structural, energy, cost and regulatory calculations, virtual reality headsets, an App Store version, and several architects working together.

### What the reference drawings taught

- Many useful values are never written: wall thicknesses, door widths, window positions, railings, angles. Group answers and measured suggestions are therefore essential, not a comfort.
- Sheets often do not say which storey, section or façade they show.
- A 1500 × 2000 photo gives about 1.5 cm per pixel. This is enough for lengths, but weak for wall layers and small figures. The photos were sharp, but the drawing filled too few pixels. The app should ask for a flat scan, or a photo of at least 3000 pixels with only the drawing in frame.
