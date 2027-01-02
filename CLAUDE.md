# For whoever changes archiBuilder

[README.md](README.md) has the commands, how to run the app, its tests and its check, and the map of the folders. [docs/spec.md](docs/spec.md) says what the app must do. This file holds the rules.

## The rules

- **No default building value.** What the architect did not give is `{ status: 'unknown' }`, and the app asks for it. A field is never prefilled with a usual figure.
- **Every change of a project is a command**, applied by `apply()` of `src/core`. The screens, the Pencil, a reading and the connector of Claude all use the same commands.
- **The server accepts a project only through `src/core/check.ts`.** Everything new in the project format needs its check there, with limits, and a project that was made before must still open.
- **French with accents on the screen**, in plain words for an architect: « Étage », not `storey`. Refusals are in French, in the words of the core.
- **English in the code, the comments and the documents.** A comment says what the code cannot say. No dead code. In documents write "the architect", never "she" or "he".
- **The repository is public.** Invented buildings and places only: nothing about a real project, client, address or person. No secret, no address of a deployed copy. A weakness of security is described in general words only: write what was decided, not how to misuse it. The passkey file of `--account` stays outside the repository. `draft.txt` belongs to the owner: leave it.
- **What is begun is finished or taken out.** Nothing half built stays visible on a screen.

## The code

- TypeScript strict, ESM, erasable syntax only: no `enum`, no `namespace`, no parameter properties. Types are imported with `import type`.
- Imports are relative and without extension, except in `hosting/` and `checks/`, which Node runs as they are and which write `.ts`.
- No new dependency and no large table without need. The build stops when the first page or the page of a client link loads more than `FIRST` of `vite.config.ts` allows: load later what the first screen does not show, with `later()` of `src/app/parts/later.ts`. `npm run site` stops when the program of the server nears the 3000 KiB, gzip, that the free plan takes; the files of the app are served beside it and do not count in it.
- The server has 10 ms of processing for a request on the free plan: the Worker only leads a request to the object that answers it.
- A project and its entries are never changed in place: `apply()` gives new ones and leaves the others as they were. What is remembered between two gestures relies on it (`memo` of `src/core/memo.ts`, the walls of `src/plan`), and the list that `elementsOf` gives is shared: copy it before sorting or adding.

## Before saying that it works

1. `npm run typecheck`.
2. The tests of the part that changed, such as `npx vitest run tests/draw-` or `npx vitest run tests/server-account.test.ts`, then `npm test` once. `tests/gesture-speed.test.ts` runs last, in a Vitest project of its own. It and a time limit in `tests/connector.test.ts` can still fail on a very busy machine: run them alone.
3. A screen that changed is looked at, in a browser of the size of the iPad first (1366 × 1024, with touch), then a laptop and a phone.
4. A new feature gets a step in `checks/steps/` when a step can show it, and `npm run check:online -- <address> --only <words of its name>` passes. No test is added to `e2e/`.

Never deploy and never push unless the owner asks. Never ask a map service for a real private address: the checks use an invented town (`checks/town.ts`).

## Where a change goes

| Change | Files |
|---|---|
| A field of the project | `src/core/types.ts`, its check in `src/core/check.ts`, then what reads it: `src/plan`, `src/shapes`, `src/draw`. `VERSION` of `src/app/version.ts` goes up by one: the server then refuses the projects online to a page that knows less, and leads it to the newer version |
| A question or a warning | `src/core/questions.ts`, `src/core/warnings.ts` |
| A screen or a panel | `src/app`, with its words in French |
| An address of the server | `server/route.ts`, its entry in `Api` of `src/online/types.ts`, a test through real requests with `tests/server-kit.ts` |
| A limit of use | `server/limits.ts` |
| What a client link receives | `server/project/reduce.ts`, and `docs/step-4.md` |
| A tool of Claude | `server/connector/tools.ts`, `server/connector/words.ts` |

## Access

These decisions hold for everything that is added:

- Whatever gives access to the account asks for the passkey again after ten minutes: a device, recovery codes, the handover, a Claude account. Whatever takes access away never asks for it.
- « Votre compte » lists everything that still has access. A new way in gets its line there, and its way out.
- A new address of the server is closed to a stranger, to a client with a link and to Claude, unless `tests/server-visitors.test.ts` says otherwise: that test reads every address of `server/route.ts`.
- The copy for a client link starts empty and takes only what the link shows. A new field is not sent until it is added there on purpose, and a link downloads no file but the maps of the surroundings.
- Claude changes a project only with the tools of the connector, in a project for which the architect gave a line. Its figures arrive as proposals. It changes no sheet, no written figure, no setting and no name of a project, and nothing of the account.
- A secret that is short has a count of wrong attempts that is written down. A pause that is only kept in memory slows guessing down and protects nothing alone.
