# archiBuilder

A private web app, in French, for one architect. Plans and drawings become a building that can be changed, seen in 3D, visited on foot, printed as scaled sheets, placed in its surroundings, kept online behind a passkey, and changed by the architect's own Claude through a connector. It is made for a 13-inch iPad with a Pencil, and also works on a laptop.

- [docs/spec.md](docs/spec.md): what the app must do, and why it is built this way.
- [docs/step-4.md](docs/step-4.md): roofs, curves, split levels, cellars, and what a client link contains.
- [docs/claude-connection.md](docs/claude-connection.md): what is certain about connecting Claude.
- [CLAUDE.md](CLAUDE.md): the rules for whoever changes the code.
- [.beads/README.md](.beads/README.md): the list of what is left to do.

## Commands

Node 22.18 or later is needed: `hosting/` and `checks/` are TypeScript that Node runs as it is. Install with `npm ci`.

| Command | What it does |
|---|---|
| `npm run dev` | The screens alone, at `http://localhost:5173`, with the invented villa. There is no server: projects stay in the browser |
| `npm run typecheck` | TypeScript, for the app, the tests and the checks, then for the server |
| `npm test` | Every test of `tests/`, in Node, with Vitest. It takes several minutes. One file: `npx vitest run tests/server-account.test.ts` |
| `npm run build` | `typecheck`, then the app in `dist/`. It says what the first page and the page of a client link load, and stops above the limits of `vite.config.ts` |
| `npm run site` | `build`, then `.site/`: the program of the server, and beside it in `files/` the files of the app, which the program serves. It says their sizes |
| `npm run check:online -- <address>` | Uses a running app as an architect does, in a browser. See below |

`npm run e2e` is an older, small browser suite in `e2e/`. Nothing is added to it: a new feature gets a step in `checks/`.

### The whole app on your computer

The server runs in the local copy of Cloudflare's runtime. `wrangler` is not a dependency: `npx` fetches it.

```sh
npm run site
printf %s 'an invitation that you invent' | sha256sum    # the server only knows this print
npx wrangler dev --persist-to /tmp/archibuilder --var EXAMPLES:yes --var INVITATION:<the 64 signs>
```

Open `http://localhost:8787`, touch « Se connecter », then « J'ai un code d'invitation », and type the invitation. The first device that registers owns the copy and receives ten recovery codes. What the server keeps is in the folder of `--persist-to`: delete it to start again.

`EXAMPLES:yes` marks a copy for tests: it opens with the invented examples, and it is the only kind of copy where the check signs in.

### Tests

The tests give the app what an architect would give it and look at what the architect would see. Most go through the core (`tests/core-*.test.ts`, `tests/whole-house.test.ts`). The tests of the server (`tests/server-*.test.ts`, `tests/connector*.test.ts`) run the real code of `server/` in Node: `tests/server-kit.ts` gives a server with a clock that can be moved and a browser with a software passkey, and `tests/connector-kit.ts` a real MCP client.

- `tests/server-real.test.ts` and `tests/connector-real.test.ts` are skipped unless a server runs and `SERVER`, `INVITATION` and, for the second, `CLIENT` are set. Their first lines say how. They are only for a copy that nobody uses: they register as its owner.
- `tests/gesture-speed.test.ts` measures what the page waits for once a wall is let go. It is a Vitest project of its own (`alone` in `vite.config.ts`) that runs after every other file, and it counts the time of its own thread. On a very busy machine it can still fail, and so can a time limit in `tests/connector.test.ts`. Run them alone before believing them.

### The check of a running app

`checks/online.ts` opens the app in Chromium at the sizes of the iPad, a laptop and a phone, and does what an architect does: draws a house, visits it, prints it, works without a connection. The browser comes with Playwright: `npx playwright install chromium`, once.

```sh
npm run check:online -- http://localhost:8787
npm run check:online -- http://localhost:8787 --only "the villa appears whole"
npm run check:online -- http://localhost:8787 --account /tmp/archibuilder-account.json --invitation <code>
```

- `--only <words>` keeps the steps whose name contains these words, `--shots <folder>` says where the last picture of each step goes, `--json` is for a machine. Without a right name, it lists the steps.
- `--maps` adds two steps that ask the real map services for the surroundings of two public squares. It is for a run by hand, a few times at most: every other step uses an invented town and asks no service.
- With `--account`, on a copy for tests only, the steps named « online: … » also sign in, put a project online, share it with a client and add a device. The file holds a passkey, so it must be outside the repository. The first time it does not exist: `--invitation` makes it, with the first invitation of a new copy, or with a code of « Ajouter un appareil ». What these steps make begins with « Test automatique » and is deleted at the end.
- Against `npm run dev`, the browser steps work, with `--only`. The steps that question the server (headers, files, unknown addresses) are wrong there: they are for the packed app.

It is slow without a graphics card: the whole check takes many minutes.

## Putting it online

The app and its server are one Cloudflare Worker, on the free plan: four Durable Objects keep the account, the projects, the files and the connections of Claude, and one KV namespace keeps the tokens of Claude. The files of the app are the static files of the Worker: its program answers first at every address and sends them itself, with its headers. `wrangler.jsonc` describes all of it.

Each copy online is a Worker of its own: one test address, and the main one that the architect uses. For each, once:

1. `npx wrangler kv namespace create OAUTH_KV`. `wrangler.jsonc` holds a placeholder where the id of the copy that is being deployed goes.
2. `npx wrangler secret put INVITATION`: the SHA-256 of the first invitation, as above. Until it is set, nobody can register. The invitation is long, random, and used at once.

Then, for each version:

```sh
npm run site                     # stops when the program nears the 3000 KiB, gzip, that the free plan takes
npx wrangler deploy --dry-run    # prints the size of the program; the files of the app, beside it, do not count in it
npx wrangler deploy              # with the account and a token of Cloudflare in the environment
npm run check:online -- https://<the address>
```

The test address is another Worker: its own name (`--name`), its own KV namespace, and `--var EXAMPLES:yes`. Deploy there first, run the whole check with `--account`, and only then deploy the main one, which never has `EXAMPLES`. The check signs in nowhere else, so the projects of the architect are never touched.

No address, token, invitation or passkey file is written in this repository.

## Where things are

| Folder | What it holds |
|---|---|
| `src/core` | The project: its format, the commands, `apply()`, the questions and the warnings. No screen and no network. Every change of a project is a command, and `check.ts` says what a project may contain |
| `src/plan` | Walls joined to each other, rooms and their areas, kept from one change to the next where nothing moved |
| `src/shapes` | The volumes of the building, kept up to date after each change |
| `src/ground` | The land: heights, slopes, digs, the plot |
| `src/roofs` | Roofs of every form, with their windows and dormers |
| `src/draw` | Scaled drawings: plans, sections, façades, dimensions, as SVG and PDF |
| `src/view` | The maquette in 3D: moving around it, the visit on foot, images, the GLB file |
| `src/edit` | The drawing board: what a hand or a Pencil does becomes commands |
| `src/croquis` | Conception croquis |
| `src/around` | The surroundings from an address: maps, neighbours, trees, relief |
| `src/reading` | Reading sheets with Claude: what Claude writes, how it is compared and proposed |
| `src/sheets` | Sheets: PDFs, scans and photos, straightened and kept |
| `src/library` | Furniture, finishes and people, the same for every project. What the architect keeps for every project, « Ma bibliothèque », is in `src/app/mine.ts`, and follows the account through `src/online/library.ts` |
| `src/online` | What the screens need of the server: requests, account, live line, copies without a connection |
| `src/app` | The screens, in React and in French. `projects/` also makes and opens the copies of a project: a file with the pictures of its sheets and the maps of its surroundings, and the complete copy of an online project, a ZIP that `server/files/zip.ts` makes and that « Ouvrir un fichier » takes as it was downloaded |
| `src/samples` | The invented villa |
| `server` | The Worker: `account/` (passkeys, sessions, codes, invitations, links, the library of the architect), `project/` (changes, history, the copy for a link), `files/`, `connector/` (the tools of Claude and its way in), `route.ts` (every address), `limits.ts` |
| `hosting` | Puts the built app beside the program of the Worker, and the headers sent with every file |
| `checks` | The check of a running app, one file of steps for each subject |
| `tests` | The tests, and the invented buildings that they use |

`src/project.ts` is the way into the project for the screens, the connector and the tests.

## Rules

- No default building value. What the architect did not give is unknown, and the app asks.
- French with accents on the screen, in plain words for an architect. English in the code and the documents.
- The repository is public. It holds only invented buildings and places: nothing about a real project, client, address or person, and no secret. Real drawings used for trials stay outside it.
