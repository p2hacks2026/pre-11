<!-- codex review 2026-12-11 15:33:17 args: --base origin/main -->
# Codex Review

Target: branch diff against origin/main

The new import path can share private source without an adequate warning, offer folders it cannot import, and reject small projects based on unrelated repository contents. Rate-limit handling also misses two cases covered by the documented API contract.

Full review comments:

- [P1] Warn before sharing Kotlin source from a private repository — src/pages/NewPage.tsx:107-109
  When someone imports a private Kotlin project, the picker warns only that people with the review link can see the screen. The version is actually a downloadable HTML bundle containing the Kotlin source and bundled assets, including code and text never displayed on screen. Reviewers do not need repository access to read them. Keep the client-built bundle described in [AGENTS.md:113](./AGENTS.md#L113), but make that disclosure explicit before the user imports a private `.kt` file or folder.

- [P2] Check the selected subtree before rejecting a large repository — worker/github-files.ts:126-128
  `tree.truncated` describes the entire branch, not the selected folder. A small Kotlin project can appear in the picker but always fail to import with `too_large` because unrelated directories caused GitHub to truncate the root tree. Resolve the selected directory to its tree SHA and read that subtree before applying the folder limits in [AGENTS.md:111](./AGENTS.md#L111).

- [P2] Use the same path base for Kotlin discovery and import — shared/kotlin.ts:48-49
  With `kotlin/sample/build.gradle` and `kotlin/sample/build/Generated.kt` as the only files, `kotlinChoices` offers `kotlin/sample/` because the leading `kotlin/` makes it treat `build` as a package name. Import then checks `build/Generated.kt` relative to the selected folder, skips it, and reports that no Kotlin source exists. Apply the skip rule relative to each candidate project when deciding whether it contains a source, matching the folder-relative contract in [AGENTS.md:111](./AGENTS.md#L111).

- [P2] Return 429 when GitHub rate-limits repository listing — worker/github-api.ts:38-38
  `call` now throws `GithubBusy` for rate-limited requests, but `listRepos` catches only `GithubUnauthorized`. If GitHub limits either the installation lookup or its repository lookup, `/api/github/repos` therefore returns `500 failed` instead of the `429 github_busy` promised for GitHub reads in [AGENTS.md:111](./AGENTS.md#L111). Handle `GithubBusy` in the repository-list path as well.

- [P2] Recognize secondary rate limits without Retry-After — worker/github-api.ts:15-16
  GitHub can report a secondary rate limit as a 403 with primary quota remaining and no `Retry-After` header. This predicate treats that response as an ordinary failure, so a folder import that hits the limit receives `500 failed` rather than the retryable response required by [AGENTS.md:111](./AGENTS.md#L111). Check the GitHub error message on ambiguous 403s while keeping permission failures distinct.
