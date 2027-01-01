# Browser UI

For a change a user sees in the dashboard or the mockup viewer. A UI change needs visual proof (the rules' Proof section): before and after screenshots, and a video when the change moves.

1. Boot the playground, or pick the e2e journey that reaches the page, as the launch recipe in `SKILL.md` says. Note that `pnpm run proof:serve` serves a built dashboard and does not register dev-only Studio routes (such as `/studio/new`): for those pages, boot `pnpm --dir packages/dms dev` and `pnpm --dir packages/dms frontend:dev` instead.
2. Open the page in your own agent-browser session with `AGENT_BROWSER_ARGS=--force-device-scale-factor=2` (avoid emulated 2x viewport scaling alone, which clips sketch frames in Chromium). Capture the **before** state on `origin/main` first when the change alters something that exists (a second checkout or a stash-free worktree; never `git stash`).
3. Apply the change, rebuild what it needs (`ajs dms dev` hot-reloads the Vue layer; a backend change needs the backend restarted), and capture the **after** state of the same view: every layout the change reaches (both themes, a narrow and a wide viewport, a canvas at several zooms) and its empty, loading and error states.
4. Follow the pull request rules' Proof section: upload the screenshots to the proof repository with `/work`'s `scripts/proof.mjs` (or save under `~/.t3/proof/<repo>/<pr>/` and embed in your reply when working outside `/work`).
5. For a regression a journey can hold, add or extend a journey under `e2e/journeys/` and run it with `pnpm e2e e2e/<spec>.spec.ts --workers=1`.

Design values (colour, font, radius, spacing, shadow) change through `design/`, never through classes or a stylesheet; `AGENTS.md` holds the rule and the lint that enforces it.
