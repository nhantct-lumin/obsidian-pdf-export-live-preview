# Plan

Where the project stands and what comes next. Update this file as work lands. Record decisions in [DECISIONS.md](DECISIONS.md) and user-visible changes in [CHANGELOG.md](../CHANGELOG.md).

_Last updated: 2026-12-07 · branch `main`_

## Status at a glance

| Area | State |
|------|-------|
| MVP code (Phases 0–5) | ✅ Done |
| Unit tests | ✅ 383 passing (`npm test`) |
| Signing (send, status, cancel, signed copy) | ⏸ **Switched off** behind `FEATURES.signing` until there is a clearer plan; the API is on a paid quota ([D-28](DECISIONS.md#d-28)) |
| UX review of the panel | ✅ Five steps built ([UX_PLAN.md](UX_PLAN.md), [D-29](DECISIONS.md#d-29)); manual pass T-9.x passed 2026-12-07 |
| Lint (`eslint-plugin-obsidianmd`) | ✅ 0 errors, 0 warnings |
| CI | ✅ Green on GitHub Actions |
| Integration test on the real API | ✅ Closed 2026-12-04 (step 1) |
| Manual checklist ([TESTING.md](TESTING.md)) | ✅ Closed 2026-12-04 (step 2) |
| Open product/API questions | ✅ No longer gate the release (step 3 closed 2026-12-04). Unanswered ones stay listed in [PRD §10](PRD.md#10-open-questions) for the backlog |
| Repository | ✅ Published from [nhantct-lumin/obsidian-pdf-export-live-preview](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview) (public, renamed from `nhantct-lumin/lumin-for-obsidian`). The copy in `luminpdf/lumin-for-Obsidian` is kept as `upstream` ([D-30](DECISIONS.md#d-30)) |
| Release | ✅ [0.8.0](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.8.0) published 2026-12-07 (accessibility, languages and large exports: step 13). Earlier: [0.7.0](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.7.0) published 2026-12-07 (panel and upload: step 12). Earlier: [0.6.0](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.6.0) published 2026-12-07 (document features: step 11). Earlier: [0.5.0](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.5.0) published 2026-12-07 (preview and everyday speed: step 10). Earlier: [0.4.1](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.4.1) published 2026-12-07 (manual checks passed, watermark on turned pages: step 9). Earlier: [0.4.0](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.4.0) published 2026-12-06 (longer documents: step 7). Earlier: [0.3.0](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.3.0) published 2026-12-05 (export control: step 6). Earlier: [0.2.0](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.2.0) published 2026-12-04 (export fidelity, watermark, option tabs; release notes from the changelog). Earlier: [0.1.3](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.1.3) published 2026-12-03 with the new name and ID ([D-31](DECISIONS.md#d-31)). 0.1.0 and 0.1.1 were released from the org repo |
| Directory submission | ✅ Submitted on community.obsidian.md (2026-12-04) |
| Next | 📝 0.9.0: release candidate (step 14 in [Roadmap to 1.0.0](#roadmap-to-100)). Still open from step 13: the compatibility table for macOS, Linux and Obsidian 1.11.4 |

## Phases (done)

| Phase | Scope | Commit |
|-------|-------|--------|
| 0 Research | Lumin API and Obsidian research, decisions D-01–D-13 | `docs: Phase 0 research and decisions` |
| 1 Scaffold and Local zone | Scaffold, sidebar view, tracking notes, rename/delete, boundary lint and tests | `feat: Phase 1 scaffold and Local zone` |
| 2 Connection and Shared | `LuminClient`, SecretStorage, `UploadGate` + tickets, Share to workspace, settings | `feat: Phase 2 connection and Shared workspace` |
| 3 Send for signature | Form modal, Local → Shared → sign with one confirmation, Cancel | `feat: Phase 3 send for signature` |
| 4 Status and signed copy | Refresh, polling, Download signed copy, `.base` file | `feat: Phase 4 status polling and signed copies` |
| 5 Directory compliance | MIT, README disclosures, declarative settings, lint clean, CI | `chore: Phase 5 directory compliance` |
| — Integration test | Real-API test, gated by `LUMIN_API_KEY` | `test: integration test against the real Lumin API` |

## Next steps (in order)

### 0. Panel UX fixes — owner: dev

Full detail, files and tests for each step are in [UX_PLAN.md](UX_PLAN.md). Its decisions are settled in [D-29](DECISIONS.md#d-29).

- [x] Commit A: **Local** / **Last uploaded on …** labels, a View button that says what it opens, honest wording for notes without change tracking (steps 1, 2, 4)
- [x] Commit B: warn before a duplicate upload, always asking first (step 3)
- [x] Commit C: one verb, **Upload** (step 5)

### 0b. Decide what happens with signing — owner: product

- [ ] Which plan or quota the signature API needs, and whether the plugin should check it before offering the action
- [ ] Sandbox key for end-to-end tests (Q4)
- Looked at on 2026-12-07 and dropped: handing the PDF over to Lumin's web app to send for signature there, without the signature API. There is no public link that opens the signing steps for an uploaded document, and embedding the web app in Obsidian is blocked, so it doesn't work for free accounts.
- [ ] When decided: flip `FEATURES.signing`, update D-28, and do [UX_PLAN.md → When signing comes back](UX_PLAN.md#6-when-signing-comes-back)

### 1. Verify against the real API — owner: dev · ✅ closed 2026-12-04

- [x] Run `npm run test:integration` with the production test account key. See [TESTING.md → Integration test](TESTING.md#integration-test-real-api).
- [x] If the signer groups aren't `[1, 2]`, or `POST /documents` rejects the body, fix `src/cloud/multipart.ts` ([D-09](DECISIONS.md#d-09)) and re-run.
- [x] Check response shapes against the assumptions in `luminClient.ts`: `DocumentSummary` at the top level or under `document`, `workspace` at the top level or wrapped, and whether `details_url` exists. Tighten the code and update [RESEARCH.md](RESEARCH.md) with what was observed.
- [x] Delete the test documents from the workspace afterwards.

### 2. Manual pass in Obsidian — owner: dev · ✅ closed 2026-12-04

- [x] Build (`npm run build`) and copy `main.js`, `manifest.json` and `styles.css` to `<vault>/.obsidian/plugins/pdf-export-live-preview/`.
- [x] Run TESTING.md T-1.x, T-2.x, T-5.x, T-7.x, T-8.x and T-9.x on desktop. T-3.x and T-4.x (signing) are skipped while signing is off.
- [x] Mobile pass (T-5.7). Decide on `isDesktopOnly` ([D-11](DECISIONS.md#d-11)).
- [x] Take screenshots for the README and the directory listing.

### 3. Close open questions — owner: product / Lumin API team · ✅ closed 2026-12-04

Closed as a step when the plugin was submitted. Questions without a recorded answer stay in [PRD §10](PRD.md#10-open-questions) and still block their backlog rows below.

- [x] Q1 OAuth for third-party desktop apps (unblocks non-owner users)
- [x] Q2 `document_id` on signature send (avoids uploading twice)
- [x] Q3 Fix the auth header in the docs
- [x] Q4 Sandbox access
- [x] Q5 Author for `LICENSE` and the manifest: keep "Lumin" ([D-17](DECISIONS.md#d-17))
- [x] Q6 Mobile in v0.1 or not
- [x] Document endpoints the panel needs (read, replace, delete, list, events): see [UX_PLAN.md §5](UX_PLAN.md#5-ask-the-lumin-api-team)

### 4. Release and submit — owner: dev, with an org owner · ✅ closed 2026-12-04

- [x] Merge `feat/lumin-plugin-mvp` into `main` (PR #1).
- [x] Release `0.1.0` (tag without `v`, matching `manifest.json`) with `main.js`, `manifest.json` and `styles.css`.
- [x] Move the repo to the `luminpdf` organisation.
- [x] Q5: keep "Lumin" as `LICENSE` holder and manifest `author` ([D-17](DECISIONS.md#d-17)). No new release needed.
- [x] An org owner makes the repo public, or gives the maintainer admin access. Update the repo description: it still says "PDF + eSign".
- [x] Submit on [community.obsidian.md](https://community.obsidian.md): sign in with an Obsidian account, link GitHub, **Add your plugin**. The automated review reads `manifest.json` on the default branch; fix anything it reports with a new release.

## Roadmap after 0.1.4

_Drafted 2026-12-04. Step 5 shipped as 0.2.0 the same day; the order and scope of steps 6 and 7 are a proposal until product confirms._

The plugin is listed as an export plugin first ([D-31](DECISIONS.md#d-31)), and everything on the Lumin side beyond upload is blocked on the API or on the signing decision (0b). So the next three releases are about **Export to PDF**, which needs no one outside the team. Each release keeps the export rules of [D-24](DECISIONS.md#d-24): no network, no JavaScript in the print window, never overwrite a file.

Sizes: S is under half a day, M is about a day, L is two to three days. Each item is one commit with code, tests, `CHANGELOG.md`, `README.md` and `TESTING.md`.

### 5. Release 0.2.0 · Export fidelity — owner: dev · ✅ released 2026-12-04

> ✅ Released as [0.2.0](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.2.0) on 2026-12-04, with all items below plus 6.8 (watermark) and 6.9 (option tabs) from step 6. T-6.10 (**Don't show this again**) has not been run by hand.

Goal: a note that looks right in Obsidian's reading view looks right in the PDF. Today the export page has only its own CSS (`buildCss`), so anything Obsidian styles through app CSS or renders late is at risk.

- [x] **5.1 Fidelity check (S).** Fixture in `test/fixtures/fidelity/`, checklist T-10.1–T-10.11 in [TESTING.md](TESTING.md#export-fidelity-desktop-roadmap-step-51), kept in step by `test/fidelityFixture.test.ts`. First run 2026-12-04: 3 pass, 4 partly, 3 fail, network check not run. The steps below are ordered and sized from that run.
- [x] **5.2 Bookmarks are missing (S).** Fixed 2026-12-04: Chromium builds the outline from the tagged-PDF structure, so `printOptions` now sets `generateTaggedPDF` with `generateDocumentOutline`. Reproduced and confirmed in Electron 45 (Chromium 156) with the plugin's window settings: outline only gives no `/Outlines`; with tagging the bookmarks are there, headings nested. Confirmed in Obsidian with `Fidelity 2.pdf`. Follow-up in 5.2b.
- [x] **5.2b Clean up the bookmarks (S).** Fixed 2026-12-04, both reproduced first in Electron 45 (Chromium 156) with the plugin's CSS. Headings inside embeds are printed as styled `div`s (`flattenEmbedHeadings` in `renderNote.ts`), so they aren't bookmarked. The doubled text came from `break-after: avoid`: Chromium tags a heading that is pushed to the next page twice. `contain: paint` on headings stops it and keeps the layout; dropping `break-after: avoid` also stops it but leaves headings alone at the bottom of a page. Confirmed in Obsidian with `Fidelity 3.pdf`. Side effect: every heading's text now comes after its section in the PDF's text stream, so plain text extraction (and copy across a heading in some viewers) reads it out of order; the tags, which screen readers use, keep the right order. If that matters, revisit after 5.8.
- [x] **5.3 Table alignment (S).** Done 2026-12-04: cells with `align=center` or `align=right` keep it; others stay left. Confirmed with `Fidelity 4.pdf`.
- [x] **5.4 Code highlighting (S).** Done 2026-12-04: a light palette for Prism's `.token.*` classes (`TOKEN_CSS`). Checked in Electron with mock markup. Confirmed with `Fidelity 4.pdf`: the renderer emits Prism tokens and they print in colour.
- [x] **5.5 Callouts (S).** Done 2026-12-04: colours for every built-in type and alias (`CALLOUT_COLORS`, Obsidian's default theme; custom types use the note colour), the icon shown, and folded content printed (`.callout-content` forced visible). Confirmed with `Fidelity 4.pdf` and `Fidelity 5.pdf` (colours, folded content, nested background), except **icons, still blank**: space is kept but nothing is drawn, also after adding `stroke: currentColor`. Cause: the PDF keeps the icon's space but draws no strokes, so when the note is rendered for export `.callout-icon` holds an <svg> with nothing in it yet (the reading-view markup is a full Lucide SVG, and that markup survives `XMLSerializer` and prints, checked in Electron). A first fix that only filled slots with no <svg> at all changed nothing (`Fidelity 7.pdf`). Fix: `fillCalloutIcons` in `renderNote.ts` replaces icons that have no shapes. **Confirmed with `Fidelity 8.pdf`**: every built-in type, the folded and the nested callouts show their own icon in their colour. Was: with Obsidian's `getIcon`, using the default icon per type (`calloutIconIds`). To confirm with the next export.
- [x] **5.6 Mermaid (M).** Done 2026-12-04, **confirmed with `Fidelity 9.pdf`**: both diagrams print as drawn diagrams in Obsidian's own Mermaid style, and callout icons, code colours and bookmarks are unchanged. Diagrams printed as source code. The note is now rendered inside the document in an off-screen, hidden host (`.lumin-export-render-host`), because Mermaid measures text while it draws, and the export waits up to 5 s until no Mermaid block is still code or lacks its SVG. A diagram that doesn't draw keeps its source with "[Diagram not rendered]" under it. Checked in Electron: real Mermaid 11 output (flowchart and sequence, with `foreignObject` labels), serialized like the plugin, prints in full under the export CSP with JavaScript off. 
- [x] **5.7 Math (M, spike first).** The symbols print, but fractions, roots and limits lose their layout because MathJax's stylesheet and fonts aren't in the export page (the CSP allows only inline styles and `data:` fonts). Copy MathJax's style element from the app document into the page, or render math as SVG.
  - Done: the export copies the rules of MathJax's `MJX` style elements (after `finishRenderMath()`) into a second `<style>` in the page, without `@font-face`, and adds a serif fallback that restores italic and bold (`mathCss`, `MATH_FONT_FALLBACK`). A test print showed stacked fractions, placed limits and italic variables. Fidelity 10 (Obsidian runs MathJax 4) had the layout right but the bottoms of characters cut off: MathJax 4 clips each character to its TeX-font box. The fallback now turns that clip off. Confirmed in Obsidian with `Fidelity 11.pdf` (T-10.2 pass). Known gap: without the TeX fonts, large operators (∑, ∫) are small and the root bar sits loose. Next options if that matters: inline the MathJax fonts as `data:` URLs, or print the MathML form.
- [x] **5.8 Small styles (S).** Tags as tags rather than plain links, `kbd` as keys, H4–H6 at decreasing sizes, and no duplicate note name above a whole-note embed. Embeds otherwise print in full, so the "are embeds rendered in time" check is no longer needed.
  - Done, confirmed in Obsidian with `Fidelity 12.pdf`: tags print as pills (`a.tag`), `kbd` as keys, H4–H6 at 1.1, 1.0 and 0.95 em (H6 muted). In embeds, `.inline-title` is removed (Obsidian hides it there) and the embed title is removed when it is empty or repeats the note's first heading (`isRedundantEmbedTitle`). Styles checked in a test print.
- [x] **5.9 Preview speed on long notes (M).** Every option change rebuilds the PDF and redraws every page. Render only the pages in view and keep the scroll position.
  - Done, confirmed in Obsidian with `Long note.md` (40 pages, T-6.11 pass): each page gets a blank canvas of the right size at once; only the pages in view and one either side are drawn, the rest as they scroll into view, one at a time. The page the reader is on is drawn before the old pages are swapped out, and the view returns to the same place in it (`src/shared/previewScroll.ts`). The PDF itself is still rebuilt on every option change.
- [x] **5.10 No web requests while rendering (S).** Found by T-10.11 on 2026-12-04: a web image in the note was requested during export. Web images, iframes, media, stylesheets and CSS `url()` are now replaced in the Markdown before rendering (`src/shared/webResources.ts`), and an embedded note that loads from the web is left out with a note ([D-35](DECISIONS.md#d-35)). Confirmed by a DevTools re-run on 2026-12-04 (T-10.11 pass).

**Done when** the fidelity note exports with no item in T-10.x marked as broken, and `npm test && npm run lint && npm run build` pass.

### 6. Release 0.3.0 · Export control — owner: dev · ✅ released 2026-12-05

Goal: fewer reasons to fall back to another export plugin.

> ✅ Released as [0.3.0](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.3.0) on 2026-12-05. 6.1–6.7 shipped with unit tests and a print-harness check, but before the manual pass. T-6.14 to T-6.20 and T-6.10 passed in Obsidian on 2026-12-07.

- [x] **6.1 Custom margins (S).** `ExportOptions.margins` and its validation already take any value; the modal only offers three presets. Add a **Custom** choice with four fields in mm.
  - Done in code, waiting for an Obsidian check (T-6.14): **Custom** is always offered under **Margins** and shows four fields (top, right, bottom, left, in mm, 0–50, one decimal). Picking it keeps the current margins; a preset fills the fields in again.
- [x] **6.2 Where and how it is saved (M).** Today: always next to the note, named after it. Add a setting for an output folder (next to the note, or one fixed folder), a file name field in the modal, and **Open after export**. Still through `availablePath`.
  - Done in code, waiting for an Obsidian check (T-6.15): settings **Export folder** (empty = next to the note) and **Open after export**; a **File name** field below the tabs in the export window. The name is for one export and is not remembered. Names and folders are cleaned in `src/shared/paths.ts` (`exportFileName`, `cleanFolder`).
- [x] **6.3 Presets (M).** Save the current options under a name ("Contract", "Handout"), pick one in the modal, manage them in settings. Stored in `data.json` through `sanitizeExportOptions`.
  - Done in code, waiting for an Obsidian check (T-6.16): a **Preset** row above the tabs (pick one, or save the current options with the save button), and a **Presets** row in settings to rename or delete. Up to 20, names up to 40 characters, compared without case. Logic in `src/shared/exportPresets.ts`; see D-36.
- [x] **6.4 Per-note options in properties (M).** A note can set `pdf_preset`, `pdf_page_size`, `pdf_landscape` and similar; they override the remembered options when the modal opens. Parsing lives in `src/shared/` with tests. Needs a decision entry for the property names.
  - Done in code, waiting for an Obsidian check (T-6.17): 14 `pdf_` properties, parsed in `src/shared/noteExportOptions.ts` (D-37). The export window says which properties it started from and doesn't remember changes for such a note.
- [x] **6.5 Header and footer (S).** Add `{{date}}` and `{{file}}` placeholders and a left / centre / right choice. Today the layout is fixed: text on the left, page number on the right.
  - Done in code, waiting for an Obsidian check (T-6.18): `{{file}}` and `{{date}}` (as `2026-12-04`) in the header, footer and page number text; options `headerAlign`, `footerAlign`, `pageNumberAlign`. Checked in the print harness: centre and right land where they should.
- [x] **6.6 Custom CSS (S).** A text area in settings appended after `buildCss`. The CSP already blocks anything it tries to load.
  - Done in code, waiting for an Obsidian check (T-6.19): setting `exportCss` (up to 20,000 characters), added as the last `<style>` of the print page only.
- [x] **6.7 Export without the modal (S).** A command **Export note to PDF with last options**, so it can get a hotkey.
  - Done in code, waiting for an Obsidian check (T-6.20): command `export-to-pdf-last-options`, no default hotkey. Uses the note's `pdf_` properties too, and the same steps after saving as the window (activity, open after export, upload offer).
- [x] **6.8 Watermark (S).** Asked for on 2026-12-04, done ahead of the rest of step 6. Text watermark across every page ([D-34](DECISIONS.md#d-34)).
  - Done, confirmed in Obsidian with `Fidelity 14.pdf` (T-6.12 pass): `watermarkText` option, a **Watermark** field in the export window, one fixed element in the page. Checked in a test print on A4 portrait and Letter landscape. Not done: image watermarks, and a choice of colour, angle or opacity.
- [x] **6.9 Option tabs in the export window (S).** Asked for on 2026-12-04. The options are split into **Page**, **Text** and **Header and footer** tabs; all panels are built once and shown or hidden, so switching tabs keeps typed text and doesn't rebuild the preview.
  - Done, confirmed in Obsidian (T-6.13 pass). The watermark field moved to the **Page** tab on request.

**Done when** each option round-trips through `sanitizeExportOptions` with a test, and the README option table lists it.

### 7. Release 0.4.0 · Longer documents — owner: dev · ✅ released 2026-12-06

> ✅ Released as [0.4.0](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.4.0) on 2026-12-06. 7.1–7.5 shipped with unit tests and a print-harness check, but before the manual pass. T-7.1 to T-7.6 passed in Obsidian on 2026-12-07.

- [x] **7.1 Table of contents (M).** A generated contents page from the headings, with a depth setting. Page numbers in it need a second print pass; ship links without numbers first if that proves fragile.
  - Done in code, waiting for an Obsidian check (T-7.1): option `toc` and `tocDepth` on a new **Document** tab; links without page numbers (Chromium has no `target-counter`, D-38). Checked in the print harness: links land on the right pages.
- [x] **7.2 Title page (S–M).** Title, optional subtitle, author and date from properties, on its own page without header or footer.
  - Done in code, waiting for an Obsidian check (T-7.2): option `titlePage`; a named page `lumin-cover` with no margins and every margin box set to `none`. Needed the header and footer to move from Chromium templates to CSS margin boxes (D-38).
- [x] **7.3 Landscape for single pages (M, spike first).** `/// landscape` and `/// portrait`, from FR-E7. Needs CSS named pages and `preferCSSPageSize`, which changes how margins and the header band are set, so check it against 6.1 and 6.5.
  - Spike done 2026-12-05: Chromium honours CSS named pages with their own `size`, keeps `@page` margins over printToPDF's, and draws margin boxes on turned pages. Done in code, waiting for an Obsidian check (T-7.3). Known gap: the watermark is placed for the first page's size, so on a turned page it sits off centre.
- [x] **7.4 Export several notes (L).** Select notes or a folder in the file explorer → one PDF per note, or one combined PDF in file order with a page break between notes. Needs a progress notice and a cancel.
  - Done in code, waiting for an Obsidian check (T-7.4): folder menu **Export folder to PDF**, multi-select **Export N notes to PDF**; one PDF per note or one combined; progress, stop between notes, up to 200 notes. No upload offer after a batch.
- [x] **7.5 More styles (S each).** For example a report style and a large-print style. Driven by requests after listing.
  - Done in code (T-7.5): **Report** and **Large print** (font size × 1.35).

### 8. After listing: keep the directory entry healthy — owner: dev, ongoing

- [ ] Fix whatever the directory review reports, each with a new attested release ([D-32](DECISIONS.md#d-32)). Tracked as 14.4.
- [ ] Screenshots or a short GIF of the live preview at the top of the README. Now 9.3.
- [ ] Issue templates for bug reports (Obsidian version, OS, a sample note) and feature requests. Now 9.5.
- [x] The Release row in the status table is updated with every release.

### Decisions needed before or during this work

| Question | Needed for | Owner |
|----------|-----------|-------|
| Own print CSS (today, D-24) or an option to follow the user's theme? Following the theme means copying app CSS into the page, which is larger and less predictable | 5.4–5.8 | Product |
| Property names for per-note options, and whether they carry a `pdf_` prefix | 6.4 | Dev |
| Web images stay left out (no network in export), or an explicit, off-by-default "fetch web images" switch? Changing it touches rule 1 in [AGENTS.md](../AGENTS.md) | Any release | Product |
| Mobile: export is desktop only, the panel and upload aren't. Keep `isDesktopOnly: false` (Q6, [D-11](DECISIONS.md#d-11))? | 8 | Product, after a mobile pass |

### Parked: not startable by the team alone

| Item | Waits for |
|------|-----------|
| Signing and everything in [UX_PLAN.md §6](UX_PLAN.md#6-when-signing-comes-back) | Step 0b |
| OAuth sign-in for non-owners | Q1 |
| Upload to a folder | A list-folders endpoint |
| "Changed in Lumin", real new versions, no duplicate uploads | Document endpoints in [UX_PLAN.md §5](UX_PLAN.md#5-ask-the-lumin-api-team) |
| Chunked upload for large files | API support |
| Localization | Obsidian's i18n API for plugins; the groundwork is 13.3 |

## Roadmap to 1.0.0

_Drafted 2026-12-06, after 0.4.0. A proposal until product confirms what 1.0.0 covers (see [Decisions needed for 1.0.0](#decisions-needed-for-100))._

Releases 0.2.0 to 0.4.0 added features fast, and the last two shipped before their manual checks. From here the work is to check what shipped, finish what was left half done, and then stop changing things. Nothing below needs anyone outside the team except the directory review.

**What 1.0.0 means**

- The plugin is accepted in the community directory.
- Every box in [TESTING.md](TESTING.md) passes on Windows, macOS and Linux, on Obsidian 1.11.4 and the current version. Signing checks stay skipped while signing is off.
- Settings, presets, the `pdf_` properties, command IDs and tracking note properties are frozen. After 1.0.0 they change only with a migration.
- No known bug that loses a file, sends something without a confirmation, or makes an export fail.
- 1.0.0 adds nothing new: it is the last 0.9.x with its fixes.

Patch releases (0.4.2, 0.5.1 and so on) go out whenever a bug needs one. Steps 10 to 13 can change order when issues from users say so.

### 9. Release 0.4.1 · Check and fix — owner: dev · ✅ released 2026-12-07

> ✅ Released as [0.4.1](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.4.1) on 2026-12-07. The maintainer ran the open checks in Obsidian that day and reported them all passing. Still open: the screenshot or GIF for the README (9.3), now part of 14.3.

Goal: everything that shipped in 0.3.0 and 0.4.0 has been seen working in Obsidian.

- [x] **9.1 Run the open manual checks (M).** T-7.1 to T-7.6, T-6.14 to T-6.20, T-6.10 and T-9.1 to T-9.6. Tick the boxes in steps 6 and 7 as they pass. Each failure gets its own fix commit with a test.
- [x] **9.2 Watermark on turned pages (S–M, spike first).** It is placed for the first page's size, so it sits off centre on a `/// landscape` page ([D-38](DECISIONS.md#d-38)).
  - Done in code 2026-12-07, waiting for an Obsidian check (T-7.3, and T-6.12 again): the watermark is now an SVG image in a page margin box, one per page shape ([D-39](DECISIONS.md#d-39)). Checked in the print harness: centred on portrait, turned and title pages, and unchanged on ordinary pages.
- [ ] **9.3 README (S).** The feature list at the top still describes 0.1: three margins, three styles, three placeholders. Bring it in line with the option table. Add a screenshot or a short GIF of the live preview (from step 8).
  - Feature list done 2026-12-07. The screenshot or GIF is still open: it has to be taken in Obsidian.
- [x] **9.4 Workflows (S).** GitHub warns that the actions in `ci.yml` and `release.yml` run on Node 20. Move to the current major versions and check that the attested release still works ([D-32](DECISIONS.md#d-32)).
  - Done 2026-12-07: `checkout` v7, `setup-node` v7, `attest-build-provenance` v4. CI proves the first two on the next push; the attestation step runs only when 0.4.1 is tagged, so check the release then.
- [x] **9.5 Issue templates (S).** Bug report (Obsidian version, OS, a sample note) and feature request (from step 8). Done 2026-12-07 in `.github/ISSUE_TEMPLATE/`.

**Done when** steps 6 and 7 have no unticked box, or each unticked one links to an open bug.

### 10. Release 0.5.0 · Preview and everyday speed — owner: dev · ✅ released 2026-12-07

> ✅ Released as [0.5.0](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.5.0) on 2026-12-07, after T-11.1 to T-11.5 were reported passing in Obsidian that day.

Goal: the live preview, which the plugin is named after, stays quick on long notes and is easier to look around in.

- [x] **10.1 Render once, print many (M).** Every option change renders the note again and prints it again. Keep the rendered note while the window is open and render again only when an option changes the Markdown (title, properties, page breaks). Paper, margins, style, header and footer then only reprint.
  - Done in code 2026-12-07, waiting for an Obsidian check (T-11.1): `RENDER_OPTIONS` and `RenderCache` ([D-40](DECISIONS.md#d-40)); the preview and Export share one build. Unit-tested with a stubbed renderer.
- [x] **10.2 Preview controls (S–M).** Fit width, fit page and zoom; "page 3 of 12"; jump to a page.
  - Done in code, waiting for an Obsidian check (T-11.2): a toolbar above the pages with the status, the page box ("3 of 12", arrows, type to jump) and zoom (out, menu, in). Fit width is the default and follows the window size. Maths in `src/shared/previewZoom.ts`.
- [x] **10.3 Output of other plugins (M, spike first).** Blocks that fill in late (Dataview, Tasks and similar) may print empty or half done. Find out what happens today, then wait for them the way the export waits for Mermaid, with the same time limit and a line in the PDF when a block didn't finish. Public APIs only.
  - Done in code, waiting for an Obsidian check (T-11.3): a render waits until the note stops changing, up to 5 s ([D-40](DECISIONS.md#d-40)). Not tried against Dataview or Tasks themselves: the spike needs Obsidian with those plugins, so T-11.3 is the spike. The warning is in the export window's status, not in the PDF.
- [x] **10.4 Export a selection (M).** A command and an editor menu item that export only the selected text, with the same window.
  - Done in code, waiting for an Obsidian check (T-11.4): command `export-selection-to-pdf` and the editor menu item, shown only while text is selected.
- [x] **10.5 Stop a long export (S).** A single long note has no progress and no way to stop. Show that it is working and let **Cancel** end it.
  - Done in code, waiting for an Obsidian check (T-11.5): stages in the status line, **Cancel** stops and saves nothing, **Stop** in the notice of the export without the window. A render or print already running can't be interrupted; its result is dropped. Found on the way: before this, **Cancel** during an export closed the window but still saved the PDF.

**Done when** changing the paper size on the 40-page test note updates the preview without rendering the note again, and T-6.11 still passes.

### 11. Release 0.6.0 · Finish the document features — owner: dev · ✅ released 2026-12-07

Goal: close the gaps that 0.2.0 to 0.4.0 wrote down as "known gap" or "not done".

> ✅ Released as [0.6.0](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.6.0) on 2026-12-07, after T-12.1 to T-12.8 in [TESTING.md](TESTING.md) were reported passing in Obsidian that day. How each part works and what the spikes found: [D-41](DECISIONS.md#d-41).

- [x] **11.1 Page numbers in the contents (M–L, spike first).** Chromium can't print them in one pass ([D-38](DECISIONS.md#d-38)). Print once, read each heading's page from the PDF, then print again with the numbers. Ship only if the second pass is reliable; the links stay either way.
- [x] **11.2 Page numbers that start after the title page (S–M, spike first).** Today the title page counts as page 1. Also "Page 1" starting after the contents.
- [x] **11.3 Math fonts (M).** Large operators are small and the root bar sits loose because the TeX fonts aren't in the page (step 5.7). Put MathJax's fonts in the page as `data:` URLs, which the CSP already allows.
- [x] **11.4 Watermark options (S–M).** Colour, opacity and angle; an image from the vault as a watermark ([D-34](DECISIONS.md#d-34) left both out).
- [x] **11.5 Combined PDFs (M).** A contents page that lists the notes, and the upload offer after exporting several notes.
- [x] **11.6 PDF details (S).** Author, subject and keywords from the note's properties, and the document language.
- [x] **11.7 Code blocks (S).** A choice between wrapping long lines and shrinking them, and line numbers.
- [x] **11.8 Heading order in the PDF's text (S–M).** A heading's text comes after its section when text is copied or extracted (side effect of step 5.2b). Revisit now that the header band no longer uses Chromium's templates.

**Done when** the fidelity note and a title page + contents document export with nothing in [TESTING.md](TESTING.md) marked as a known gap, or the gap has a decision entry saying it stays.

### 12. Release 0.7.0 · Panel and upload — owner: dev · ✅ released 2026-12-07

Goal: the other half of the plugin gets the same care as the export. Scope to confirm from user issues; anything the Lumin API unlocks by then (see [Parked](#parked-not-startable-by-the-team-alone)) goes in here first.

> ✅ Released as [0.7.0](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.7.0) on 2026-12-07, after T-13.1 to T-13.6 in [TESTING.md](TESTING.md) were reported passing in Obsidian that day. The repository had no issues, and no API change unlocked a parked item, so the scope is the four items below. Decisions: [D-42](DECISIONS.md#d-42) (where the link to the note is kept) and [D-43](DECISIONS.md#d-43) (several uploads).

- [x] **12.1 Export again (M).** A PDF made by the plugin remembers its note and options, and the panel offers **Export again**, which makes a new copy and never overwrites. Needs a decision entry on where that link is kept.
  - Done in code, waiting for T-13.1 and T-13.2: the link is kept in `data.json` ([D-42](DECISIONS.md#d-42)), `src/shared/exportLinks.ts`. Every way of exporting records it; renames and moves follow it.
- [x] **12.2 Exported PDFs in the panel (S).** A filter for PDFs the plugin exported, and a link from a row to its note.
  - Done in code, waiting for T-13.3: an **Exported** chip, "Exported from <note>" on the row's line, **⋯ → Open note**.
- [x] **12.3 Upload several PDFs (M).** Select rows and upload them with one confirmation that lists every file, size and destination. Each still needs its own `UploadGate` ticket.
  - Done in code, waiting for T-13.4 and T-13.5: `UploadGate.approveMany`, `CloudService.shareMany`, `UploadManyConfirmModal` ([D-43](DECISIONS.md#d-43)). Up to 50 files; the confirmation can't be turned off.
- [x] **12.4 Error messages people hit (S–M).** Go through upload failures reported in issues and in the integration test, and make each notice say what to do next.
  - Done in code, waiting for T-13.6. There were no issues to go through, so this went through every message `describeError` gives instead: rate limits say when to try again (from `Retry-After`), a refused file says to check that the PDF opens, a missing document says to upload again, an unreadable reply says to report it, a moved file is named.

**Done when** T-9.x and the Phase 2 checks pass again, and rule 5 in [AGENTS.md](../AGENTS.md) still holds for every upload path.

### 13. Release 0.8.0 · Accessibility, languages and compatibility — owner: dev · ✅ released 2026-12-07

> ✅ Released as [0.8.0](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.8.0) on 2026-12-07, after T-14.1 to T-14.7 in [TESTING.md](TESTING.md) were reported passing in Obsidian that day, on Windows 11 with the latest Obsidian. The compatibility table still needs macOS, Linux and Obsidian 1.11.4, so the **Done when** below is not met yet; those runs carry over to step 14. How each part works and what the spikes found: [D-44](DECISIONS.md#d-44).

- [x] **13.1 Accessible PDFs (M).** Image alt text, table header cells and the document language reach the tagged PDF. Check with a PDF accessibility checker and record what it reports.
  - Done in code, waiting for T-14.1 and T-14.2. Every PDF is tagged now. The structure tree, read back with pdf.js, has the language, headings, lists, tables with header scope, links, images with alt text and Mermaid diagrams as one figure. No PDF/UA checker ran here (veraPDF needs Java); T-14.2 runs PAC or Acrobat's checker and records what it reports. Known gap: math.
- [x] **13.2 Keyboard and screen reader pass (M).** The export window, the window for several notes and the panel: every control reachable and named, focus in a sensible place when a window opens.
  - Done in code, waiting for T-14.3: arrow keys in tabs and filter chips, Enter and Space on rows, live status lines, named preview pages, focus on open (`src/ui/keys.ts`).
- [x] **13.3 Text in one place (M).** Move UI text into one table so it can be translated. Whether to ship a translation or wait for Obsidian's own i18n API is a decision below.
  - Started: `src/shared/text.ts` holds the commands, menus, panel, the window for several notes, the export window's tabs and status line, settings and the export and upload notices, with a sentence-case test. The export window's option rows, the upload and signing windows and `describeError` move in 0.9.0 (14.x).
- [x] **13.4 Other scripts (S–M).** Right-to-left text, CJK and emoji in the body, the header and the contents page.
  - Done in code, waiting for T-14.4. CJK and emoji printed correctly in the spike. Right-to-left paragraphs were aligned left and lost their list markers; fixed in the page CSS.
- [x] **13.5 Large exports (M).** 200 notes in one PDF, image-heavy notes, a 500-page note: measure time and memory, set limits and say so in the window instead of failing.
  - Done in code, waiting for T-14.5 and T-14.6. Measured with the plugin's page code in Electron: 485 pages printed in 3 s (749 MB peak), 200 notes in 1.2 s (574 MB), 60 photos of 2 MB in about 8 s (1.35 GB). Limits on images only: 50 MB per image, 250 MB per export.

**Done when** [TESTING.md](TESTING.md) has a compatibility table, filled in for three operating systems and two Obsidian versions.

### 14. Release 0.9.0 · Release candidate — owner: dev, with product

No new features. Everything here makes 1.0.0 safe to promise.

- [ ] **14.1 Freeze the formats (M).** A version number in `data.json` with tested migrations from 0.1.x onward; the `pdf_` properties, command IDs and tracking note properties listed in one place as stable.
- [ ] **14.2 Full manual pass (L).** All of [TESTING.md](TESTING.md) on Windows, macOS and Linux, and the mobile pass for the panel and upload.
- [ ] **14.3 Docs (M).** A screenshot or short GIF of the live preview at the top of the README (left over from 9.3), a user guide beyond the README table, a troubleshooting page, `CONTRIBUTING.md` and `SECURITY.md`.
- [ ] **14.4 Directory (S, waits for the review).** The plugin is accepted, and everything the review reported is fixed.
- [ ] **14.5 Two quiet weeks (—).** 0.9.x is out for two weeks with no open bug of the kinds listed under "What 1.0.0 means".

### 15. Release 1.0.0 · Stable

- [ ] The last 0.9.x, with the version changed and a changelog section that says what is now stable.
- [ ] After it: signing (if product decides so, step 0b), theme following, and whatever the Lumin API allows by then, as 1.1.0 and later.

### Decisions needed for 1.0.0

Each has a recommendation; record the outcome in [DECISIONS.md](DECISIONS.md).

| Question | Needed for | Recommendation | Owner |
|----------|-----------|----------------|-------|
| Is signing part of 1.0.0? | 14 | No. It stays off behind `FEATURES.signing` ([D-28](DECISIONS.md#d-28)) and comes back in 1.1.0 or later, when the quota question in step 0b is answered | Product |
| Does 1.0.0 wait for the directory to accept the plugin? | 14.4 | Yes. If the review takes longer than the work, hold at 0.9.x | Product |
| Own print CSS only, or an option to follow the user's theme? | 11 | Own CSS for 1.0.0; custom CSS covers the rest. Theme following after 1.0.0 | Product |
| Web images stay left out, or an off-by-default switch to fetch them? Touches rule 1 in [AGENTS.md](../AGENTS.md) | Any | Stay left out for 1.0.0 | Product |
| Ship a translation with our own text table, or wait for Obsidian's i18n API? | 13.3 | Move the text into one table now; translate only if the API isn't there by 0.9.0 | Product, dev |
| Is 0.5.0 before 0.6.0 the right order? | 10, 11 | Yes: speed and other plugins' output touch every export; contents page numbers touch few | Product |

## Backlog

Signing rows wait for [D-28](DECISIONS.md#d-28) to be lifted.

| Item | Why | Priority | Depends on |
|------|-----|----------|------------|
| OAuth (PKCE) sign-in via `obsidian://lumin-auth` | Non-owner users | P1 | Q1 |
| Send by `document_id` | Upload once | P1 | Q2 |
| Signing status per signer in the panel | See who still needs to sign | P1 | — |
| Request history in the tracking note (previous request IDs) | Resending currently replaces the ID | P1 | — |
| Retry button when the send fails after upload | Clearer recovery than "send again" | P1 | — |
| Send reminder (`POST /signature_request/remind/{id}`) | Common signing need | P2 | — |
| Extend due date (`PATCH /signature_request/{id}`) | Avoid expiry | P2 | — |
| Viewers (CC) in the send form | API supports it | P2 | — |
| Upload to a folder (`folder_id`). Spaces are done ([D-23](DECISIONS.md#d-23)) | Organisation | P2 | List folders endpoint |
| Download Certificate of Completion or merged PDF | Audit trail | P2 | — |
| Export to PDF: fidelity, options, longer documents | Now planned as releases 0.2.0–0.4.0 in [Roadmap after 0.1.4](#roadmap-after-014). Printing straight to a printer stays here | P1 | — |
| Streaming or chunked upload for large files | Mobile memory | P3 | API support |
| Localization | Non-English users | P3 | Obsidian i18n API |

## Working agreements

- Work on feature branches and open a PR to `main`. Run `npm test && npm run lint && npm run build` before committing.
- Commits are authored as `nhantct-lumin` (repo-local git config).
- Never commit API keys or real customer data. Use `@example.com` in tests.
- Section 2 (two zones) and section 3 (invariants) of the brief can't be changed without a product decision. See [AGENTS.md](../AGENTS.md).
