# Beads of archiBuilder

Each bead is one step that is left. It has the number of its GitHub issue: `archi-12` is issue #12.
The repository keeps them in `issues.jsonl`. Beads makes its own database from it.

Install: `npm install -g @beads/bd`, then once in a fresh copy of the repository: `bd bootstrap`.

- `bd ready` — what can be started now, most urgent first
- `bd show archi-12` — one step, with what it waits for
- `bd update archi-12 --claim` — start it
- `bd close archi-12` — finished. Then `bd export -o .beads/issues.jsonl`, commit that file, and write `Closes #12` in the commit message: GitHub closes the issue once it is on the main branch.
