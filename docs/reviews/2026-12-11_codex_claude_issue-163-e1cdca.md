<!-- codex review 2026-12-11 15:34:04 args: --base main -->
# Codex Review

Target: branch diff against main

The workflow can publish a successful snapshot that is missing required assets or cannot load its entry module, without the promised warning. The frame’s cookie and network behavior also differs from the guide in ways that affect ordinary review sessions.

Full review comments:

- [P2] Inline asset references in SVG elements and style attributes — templates/screens/single-html.mjs:271-271
  A static `<use href="/icons.svg#search">` never reaches `inlineRef`: the tag matcher skips `use`, even though `inlineRef` already knows how to embed a sprite. Likewise, a public image referenced by `style="background-image:url(/hero.png)"` never reaches `inlineCss`. Both assets can exist in the build, yet the workflow publishes a snapshot with missing visuals because the review frame has no corresponding files. Cover these references in the HTML pass and add a fixture for each under the [single-HTML template contract](./AGENTS.md#L67).

- [P2] Preserve cookie writes within the lifetime of the review frame — templates/screens/single-html.mjs:68-68
  When the sandbox denies cookie access, the replacement silently discards every write and always reads back an empty string. An app that saves an onboarding dismissal or language preference in a cookie therefore loses it on the very next read, not just when the frame reopens as `docs/screens-template.md` promises. Implement an in-memory cookie fallback or explicitly document cookies as unsupported; test a write followed by a read as part of the [blob-frame compatibility check](./AGENTS.md#L67).

- [P2] Report chunks referenced only by removed preload links — templates/screens/single-html.mjs:298-303
  In a `BUILD_DIR` build, a shared JS chunk can appear both in a `modulepreload` link and in an import from the entry bundle. The link handler marks the chunk as `used` and then deletes the link without embedding the chunk. The final `left` check consequently suppresses the warning even though the entry module cannot load in the snapshot. Track embedded scripts separately from files mentioned by resource hints.

- [P2] Resolve local CSS imports before embedding stylesheets — templates/screens/single-html.mjs:234-239
  A stylesheet copied unchanged from `public/` can contain `@import "theme.css"`. Once the parent sheet becomes an inline `<style>`, that import no longer resolves relative to the original sheet, and `theme.css` is not published. The `@import url(...)` form also goes through the generic asset encoder, which assigns `.css` the `application/octet-stream` fallback rather than a stylesheet MIME type. Resolve local imports relative to the importing sheet and include their contents, or report them as unsupported instead of publishing silently incomplete styling.

- [P2] Locate the shim insertion point in actual HTML markup — templates/screens/single-html.mjs:273-274
  The charset search scans the entire source before tokenization. If a page has no charset declaration but has a commented-out `<meta charset="utf-8">`, the shim is inserted inside that comment and never runs. The same text in an inline script can instead put the injected script inside a JavaScript string and break the page. Choose an actual head or meta element rather than a match in comment or script text, and exercise that case in the [template compatibility tests](./AGENTS.md#L67).

- [P2] Set the snapshot flag for the configured build command — templates/screens/screens.yml:46-48
  With `BUILD_DIR` set, `BUILD_COMMAND` produces the artifact that gets published, but `VITE_SCREENS` is only set inside `viteBuild`, which this path skips. An app following the documented advice to select fixture data or a hash router based on that flag therefore ships its normal API or routing code in the snapshot. Pass the flag to the build step as well so the configured build can consume it.

- [P2] Do not describe the review frame as blocking network requests — docs/screens-template.md:53-53
  The guide says communication does not work, but `VersionHtml` uses `sandbox="allow-scripts"`, not a network-denial policy, and the converter deliberately retains external resource URLs. Opening a snapshot can still contact a CDN or an absolute API endpoint; CORS may prevent reading a response without preventing the request. Distinguish unavailable relative application routes from outbound network access so users do not preview production-connected code under an offline assumption.
