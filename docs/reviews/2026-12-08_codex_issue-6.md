<!-- codex review 2026-12-08 20:43:28 args: --base main -->
# Codex Review

Target: branch diff against main

The scaffold lacks the required pre-merge check, and its asset routing returns the application shell for browser navigations under `/api/`.

Full review comments:

- [P1] Add the required pre-merge check — package.json:9-12
  The new scripts define a build but no `check`, so `npm run check` fails with a missing-script error. Running the build instead skips the spec-lock guard required by [AGENTS.md:33–34](./AGENTS.md#L33-L34). Add a `check` script that runs `node scripts/spec-lock.mjs guard` alongside the project tests and build, and use it as the PR check.

- [P2] Route API navigations to the Worker before the SPA fallback — wrangler.jsonc:6-7
  Opening `/api/missing` in a browser sends `Sec-Fetch-Mode: navigate`. With this compatibility date, Cloudflare's SPA fallback serves `index.html` with status 200 instead of invoking the Worker's 404 handler. This breaks the `/api/` routing contract in [AGENTS.md:55](./AGENTS.md#L55), even though an ordinary `fetch()` can reach the handler. Set `assets.run_worker_first` to `["/api/*"]` so API navigations reach the Worker while page deep links still load the SPA.
