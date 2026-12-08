<!-- codex review 2026-12-08 22:12:03 args: --base main -->
# Codex Review

Target: branch diff against main

The main-push workflow can pass without checking the pushed changes against the spec lock. The package metadata also leaves local installs inconsistent with CI and advertises Node versions excluded by the test runner.

Full review comments:

- [P2] Compare main pushes against the pre-push commit — .github/workflows/check.yml:30-30
  On a push to `main`, checkout normally sets both `HEAD` and `origin/main` to the pushed commit. The spec-lock guard therefore sees an empty diff and can report success even if the push changed files outside `docs/` while the spec was unlocked. Pass `github.event.before` as the guard base for push events and keep the PR comparison unchanged so the main job actually checks the changes covered by [AGENTS.md:34](./AGENTS.md#L34).

- [P2] Sync the root engine requirement into the lockfile — package.json:6-8
  The new `engines` field is missing from `package-lock.json`’s root package entry. The startup `npm install` required by [AGENTS.md:64](./AGENTS.md#L64) will add it, leaving a tracked change outside `docs/` even on a docs-only branch. If that branch is revising the spec before refreezing it, the local guard will reject the unrelated lockfile change while CI’s `npm ci` leaves it untouched. Regenerate and commit the root lockfile metadata.

- [P3] Align the declared Node range with the test runner — package.json:7-7
  `>=22.22.0` declares Node 23 and 25 supported, but the newly locked Vitest 5.1.2 excludes both majors. With npm’s `engine-strict` enabled, installation fails on those versions even though they satisfy the project’s own requirement. Use the documented [Node 24 baseline](./AGENTS.md#L62), or declare only the ranges supported by the full check toolchain.
