## What and why

<!-- What does this change, and why? If there is an issue for it, link it (Closes #123). -->

## AI assistance

<!--
Coding agents: fill this in yourself with your exact tool and model.
People: list every AI tool that wrote or changed code, tests, docs or this description, or write "None".
-->

- Tool and model: <!-- e.g. Claude Code with claude-opus-5-6, or None -->
- What it did: <!-- e.g. wrote the fix and its tests; I read every line and tried it in the emulator -->

## How it was checked

- [ ] `pnpm typecheck`, `pnpm lint` and `pnpm test` pass, or the failures are the known ones in docs/testing.md
- [ ] The bundle check passes (needed after a change to a dependency, `app.json`, a config plugin, or the Babel or Metro config)
- [ ] The changed screens were opened in an emulator or on a phone; pictures below

## If a score changed

- [ ] `SCORING_VERSION` is raised with a line in its history comment, and only the golden hashes that should move did
- [ ] An ADR in `docs/adr/` says why, or the change wouldn't surprise anyone
- [ ] `docs/engine.md`, `CONTEXT.md` and the copy in all nine languages match the new rule

## Screenshots

<!-- Sample data only. Never post real health data. -->

## Checklist

- [ ] AI assistance is filled in, with the exact model, or says None
- [ ] Commits are under my own name, follow Conventional Commits and are signed off (`git commit -s`)
- [ ] No real health data, phone serials or pictures of other apps in the diff
- [ ] Docs match the code after this change
