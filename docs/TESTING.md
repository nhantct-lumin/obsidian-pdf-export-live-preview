# Testing

## Automated

```bash
npm test          # unit tests (HTTP mocked), zone-boundary and upload-gate checks
npm run lint      # eslint-plugin-obsidianmd + boundary rules
npm run build     # type check + bundle
```

### Integration test (real API)

`test/integration/lumin.integration.test.ts` runs the cloud flow against the real API. It is skipped unless `LUMIN_API_KEY` is set.

```bash
git clone https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview.git
cd obsidian-pdf-export-live-preview
npm ci
printf 'LUMIN_API_KEY=%s\n' '<key>' > .env.local   # gitignored; or export LUMIN_API_KEY
npm run test:integration                             # LUMIN_ENV=sandbox to use the sandbox
```

The signature cases (send, download, cancel) are skipped unless `LUMIN_TEST_SIGNING=1` is also set. Lumin's signature API is on a paid quota and signing is switched off in the plugin ([D-28](DECISIONS.md#d-28)), so by default the test only connects, uploads one PDF and disconnects.

In the key's workspace it:
- uploads two small generated PDFs named "Lumin Obsidian integration test ..."
- creates signature requests to `@example.com` addresses only
- cancels every request it created

The uploaded documents stay in the workspace; delete them by hand if needed. The console output shows statuses, IDs and hosts, never the key or signer emails. It covers T-2.1, T-2.4, T-3.5, T-3.6 (signer groups), T-3.7, T-3.9, and the download path of T-4.6 (an agreement file can be fetched before signing).

## Manual checklist

Install by copying `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/pdf-export-live-preview/`. Use a throwaway vault. Watch network traffic in the developer tools (View → Toggle developer tools → Network, "Preserve log" on).

### Phase 1: Local zone

- [ ] T-1.1 Enable the plugin with no key configured. Open the Lumin panel and switch between the All, Local and Uploaded filters. **The Network tab shows no request** to any `luminpdf.com` host.
- [ ] T-1.2 The panel lists every PDF in the vault as **Local · <folder>**. Search narrows the list.
- [ ] T-1.3 Add, rename and delete a PDF. The list updates.
- [ ] T-1.4 Create a tracking note by hand in `Lumin/Tracking/` with `lumin_source: "[[some.pdf]]"` and `lumin_status: shared`. The PDF shows as **Uploaded** (no date is known) with a **View** button.
- [ ] T-1.5 Rename that PDF. `lumin_source` follows the new path.
- [ ] T-1.6 Delete the PDF. `lumin_source_missing` becomes `true` and the row says "Local file deleted".
- [ ] T-1.7 Delete the tracking note. The PDF goes back to Local.

### Phase 2: Connection and Shared workspace (sandbox)

Set **Server → Sandbox** in settings and use a sandbox API key from a workspace owner account.

- [ ] T-2.1 "Connect account" with a wrong key shows "Lumin rejected your API key" and stores nothing. In the developer console, `app.secretStorage.getSecret('lumin-api-key')` is empty or null.
- [ ] T-2.2 Connect with a valid key. The settings show "Connected to <workspace>". `data.json` in the plugin folder contains no key.
- [ ] T-2.3 Right-click a PDF → "Upload to Lumin". The confirmation shows file name, size and workspace. Click **Cancel**: the Network tab shows **no** request.
- [ ] T-2.4 Repeat and click **Upload**. One `POST /v1/documents` goes out. The document appears in the Lumin web app. `Lumin/Tracking/<name> (Lumin).md` is created with `lumin_status: shared`, `lumin_document_id`, `lumin_url` and `lumin_uploaded_at`. No `.base` file is created. The row reads **Last uploaded on <today>**, and hovering the label shows where it was saved (`lumin_location`). **This verifies the multipart encoding (D-09).**
- [ ] T-2.5 "Open document on the web" (command or panel button) opens `lumin_url`.
- [ ] T-2.6 Turn off "Confirm before uploading" and upload another PDF. It uploads without a dialog.
- [ ] T-2.7 Upload a PDF over 20 MB on a free plan. A readable "too large" notice appears and no tracking note is created.
- [ ] T-2.8 "Disconnect account". `getSecret('lumin-api-key')` returns `''`, the settings show "Not connected", and tracking notes remain.

### Signing switched off (D-28)

- [ ] T-8.1 Command palette, typing "Lumin": no **Send for signature**, **Refresh status**, **Download signed copy** or **Cancel signature request**.
- [ ] T-8.2 Right-click a PDF: **Upload to Lumin** only, no **Send for signature with Lumin**.
- [ ] T-8.3 Panel: the ⋯ menu of a Local and of an uploaded PDF has no signing item, and the toolbar has no **Refresh status** icon.
- [ ] T-8.4 Settings → Lumin: no **Status check interval** and no **Signed copies folder**.
- [ ] T-8.5 Leave the panel open for longer than the old check interval with the Network tab open: no `/signature_request` request goes out.
- [ ] T-8.6 Upload, View and Upload new version work as before (T-2.x, T-7.x).

### Phase 3: Send for signature (sandbox)

> Skip Phases 3 and 4 while signing is switched off ([D-28](DECISIONS.md#d-28)). They apply again when `FEATURES.signing` is `true`.

Use only `example.com` addresses you control, or a test inbox on the sandbox.

- [ ] T-3.1 On a **Local** PDF, run "Send for signature". The form opens (title, signing order, signers, due date, email heading) and the Network tab is still empty.
- [ ] T-3.2 Submit an invalid form (no signer, bad email, past date). Inline errors appear and nothing is sent.
- [ ] T-3.3 Submit a valid form. **Exactly one** confirmation appears. It says the file will be uploaded to the workspace, gives the workspace name, and lists every recipient (with order if signing order is on).
- [ ] T-3.4 Click **Cancel** in that confirmation. The Network tab shows **no** request, and no tracking note is created.
- [ ] T-3.5 Repeat and confirm. `POST /v1/documents` goes out, then `POST /v1/signature_request/send`. The tracking note shows `lumin_status: signing` and a `lumin_signature_request_id`. Signers receive the email.
- [ ] T-3.6 With signing order on, only group 1 is emailed first. **This verifies `signers[i][group]` in multipart (D-09).**
- [ ] T-3.7 On a **Shared** PDF, send for signature. The confirmation does not mention a workspace upload, and only `POST /signature_request/send` goes out.
- [ ] T-3.8 Turn off "Confirm before uploading". Sending for signature still asks.
- [ ] T-3.9 "Cancel signature request" asks to confirm. After confirming, the status becomes `canceled`, and the request shows as canceled on the Lumin web app.

### Phase 4: Status and signed copies (sandbox)

- [ ] T-4.1 With the panel open and one request out for signature, a `GET /v1/signature_request/{id}` goes out every *N* minutes (the setting). Close the panel and the requests stop.
- [ ] T-4.2 With no request out for signature, the open panel makes **no** periodic requests.
- [ ] T-4.3 Sign as each signer. "Refresh status" moves the note to `signed`, and `lumin_api_status: APPROVED` matches the request on the Lumin web app.
- [ ] T-4.4 Reject as a signer, then refresh. The note shows `rejected`.
- [ ] T-4.5 Create a request due tomorrow and let it pass its due date (or use the API to shorten it). After refresh it shows `expired`, and `lumin_api_status` keeps the raw API value.
- [ ] T-4.6 "Download signed copy" saves `Lumin/Signed/<name> (signed).pdf` (or the configured folder) and opens it. The original PDF is unchanged (same size and modified time). `lumin_signed_copy` links the new file.
- [ ] T-4.7 Download again. A second file `<name> (signed) 2.pdf` is created. Nothing is overwritten.
- [ ] T-4.8 The ⋯ menu shows only the actions that apply to each row's state.
- [ ] T-4.9 Revoke the API key in Lumin while the panel is open. One "rejected your API key" notice appears and polling stops. Reconnecting resumes it.

### Export to PDF (desktop, no account needed)

- [ ] T-6.1 Right-click a note → **Export to PDF (Advanced)**. The window opens with a preview of the real pages.
- [ ] T-6.2 Change paper size, orientation, margins, style and font size. The preview updates within a second.
- [ ] T-6.3 Put `///` on its own line and inside a code block. Only the first starts a new page. Turn on **New page before each H1** and check the breaks.
- [ ] T-6.4 Set a header, a footer and `Page {{current}} of {{total}}`. Every page shows them; the numbers are right.
- [ ] T-6.5 A note with an embedded vault image (`![[pic.png]]` and `![](pic.png)`) and a web image. The vault images appear; the web image shows "[Image not included]". With DevTools → Network open, no request is made during export.
- [ ] T-6.6 **Export**. `<note>.pdf` appears next to the note; exporting again creates `<note> 2.pdf`. The PDF opens in Obsidian and has bookmarks.
- [ ] T-6.7 After **Export**, an **Upload to Lumin?** window appears even with "Confirm before uploading" off. **Not now** uploads nothing; **Upload** uploads to the chosen **Save to**. When not connected it offers **Connect and upload**.
- [x] T-6.10 After an export, choose **Don't show this again** (once not connected, once connected). Nothing is uploaded, a notice names the setting, and the next export only shows "PDF saved". Turn **Ask to upload after export** back on in settings: the window comes back.
- [ ] T-6.8 Close and reopen the window. The last options are preselected.
- [ ] T-6.9 On mobile the command and menu item are not shown.
- [x] T-6.11 **Long note (30+ pages).** Open the preview, scroll to page 20, then change the font size. The preview stays on the same part of page 20 and doesn't flash blank; pages further down are drawn as you scroll to them. Scrolling stays smooth. Passed 2026-12-04 with `Long note.md` (40 pages).
- [x] T-6.12 **Watermark.** (Passed on 2026-12-04, and again on 2026-12-07 with the watermark drawn as in D-39.) On the **Page** tab, type `Draft` in **Watermark**. The preview shows it large, faint and diagonal in the middle of every page, over code blocks and callouts too, and the text under it stays readable. Try a long text (it shrinks to fit) and landscape. Clear the field: the watermark is gone. The exported PDF matches the preview. Passed 2026-12-04 with `Fidelity 14.pdf` ("Type Watermarks" on all 6 pages).
- [x] T-6.13 **Option tabs.** The export window shows **Page**, **Text** and **Header and footer** tabs; **Page** is open first. Each tab shows only its own options (watermark is under **Page**). Type a header, switch tabs and come back: the text is still there and the preview didn't reload. Left and right arrow keys move between tabs. A long tab scrolls under the tab bar. Passed 2026-12-04.
- [x] T-6.14 **Custom margins.** On the **Page** tab choose **Margins → Custom**: four fields appear with the current margins. Set left to 40: the preview moves the text right. Clear a field: nothing changes until a number is typed, and leaving it empty puts the old value back. Type 999: it becomes 50. Choose **Narrow**: the fields hide. Reopen the window after a custom export: **Custom** and the four values are still there.
- [x] T-6.15 **File name, export folder, open after export.** (a) In the export window, **File name** below the tabs shows the note's name and "Saved in <the note's folder>". Type `Contract v2.pdf`, leave the field: it shows `Contract v2`. Export: `Contract v2.pdf` is next to the note. Export again with the same name: `Contract v2 2.pdf`, the first file is untouched. Clear the field and export: the note's name is used. (b) In settings set **Export folder** to `Exports/PDF` (a folder that doesn't exist). Export: the folder is created and the PDF is in it; the window says "Saved in Exports/PDF". Empty the setting: exports go next to the note again. (c) Turn on **Open after export**: the PDF opens in a new tab after export, and the upload question (if on) still appears.
- [x] T-6.16 **Presets.** (a) In the export window **Preset** shows "No presets yet". Set formal style, Letter and a watermark, click the save button, name it `Contract`: a notice confirms and **Preset** shows `Contract`. (b) Change the font size: **Preset** goes back to "No preset". Pick `Contract`: every tab shows the saved options again and the preview updates; the file name typed earlier is kept. (c) Save again as `contract`: there is still one preset, with the new options. (d) Settings → **Presets**: rename it to `Agreement`, then delete it after the confirmation. Reopen the export window: the list is empty and the last options are still there. (e) Restart Obsidian with a preset saved: it is still listed.
- [x] T-6.17 **Options in properties.** Add `pdf_landscape: true`, `pdf_watermark: Draft` and `pdf_page_size: B5` to a note and open the export window: it starts in landscape with the watermark, the paper size is unchanged (B5 is not valid), and a line under **Preset** names `pdf_landscape` and `pdf_watermark`. Change the font size, export, then open the window on a note without `pdf_` properties: it shows the options from before, not landscape and not the new font size. With a preset `Contract` saved, set `pdf_preset: Contract` and `pdf_page_size: A5`: the window starts from the preset, on A5.
- [x] T-6.18 **Header and footer placeholders and position.** Header `{{file}} — draft`, position Center; footer `Printed {{date}}`, position Right; page numbers `{{current}} / {{total}}`, position Center. The preview shows the note's name in the middle of the top margin, today's date on the right at the bottom and the page number in the middle. Put the footer and the page number both on the left: they share the slot, joined by " · ". Reset all three positions (Left, Left, Right): the page looks as it did in 0.2.0.
- [x] T-6.19 **Custom CSS.** In settings set **Custom CSS** to `.lumin-export h1 { color: #c01c28; }` and export: level-1 headings are red in the preview and the PDF. Add `@import url("https://example.com/x.css");` and `body { background: url("https://example.com/x.png"); }`: with the developer tools open on the Network tab, exporting requests nothing from example.com. Empty the field: headings are back to normal.
- [x] T-6.20 **Export without the window.** Run **Export note to PDF with last options** on a note: a notice says it is exporting, no window opens, and the PDF is saved with the note's name in the export folder (or next to the note), with the options of the last export. Run it again: a second file with a number. On a note with `pdf_landscape: true` the PDF is landscape. With a PDF or no file active the command isn't offered. The command has no hotkey until one is set under **Hotkeys**.
- [x] T-7.1 **Table of contents.** On the **Document** tab turn on **Table of contents**: a "Contents" page appears after the title page (or first), listing the headings down to the chosen depth, nested by level. Click an entry in the saved PDF: it jumps to the heading. Set depth to 1: only level-1 headings. A note without headings gets no contents page. Headings in callouts are not listed.
- [x] T-7.2 **Title page.** Give a note `title`, `subtitle`, `author: [Ann, Bo]` and `date` properties and turn on **Title page**: page 1 shows them centred, with no header, footer or page number; page 2 says "Page 2 of N" (since 0.6.0 "Page 1 of N-1" by default, see T-12.2). Without properties the title is the file name. Try Letter landscape: the title page is still one page.
- [x] T-7.3 **Landscape pages.** In a portrait note put `/// landscape` before a wide table and `/// portrait` after it: the table is on a landscape page with the same header, footer and margins, then pages turn back. `/// landscape` inside a code block stays as text. With a watermark set, it is centred on the turned page as on the others, and on the title page (D-39).
- [x] T-7.4 **Several notes.** Right-click a folder → **Export folder to PDF**. (a) **One PDF per note**: a PDF next to each note (or in the export folder), a notice gives the count; a note with `pdf_landscape: true` comes out landscape. (b) **One PDF with all notes**: one PDF named after the folder, each note on a new page starting with its name, bookmarks list the notes; with **Table of contents** on, it lists every note. (c) Start a large folder and press **Stop**: it stops after the current note and says what was saved. (d) Select three notes with Ctrl/Cmd-click → **Export 3 notes to PDF**.
- [x] T-7.5 **Styles.** Pick **Report**: serif headings in blue with a rule under H1 and H2. Pick **Large print**: text clearly bigger at the same font size setting.
- [x] T-11.1 **Render once.** Open the export window on `Long note.md` (40 pages). The status reads "Rendering the note…", then "Making the pages…". Change paper size, margins, style, header and watermark: each time only "Making the pages…" shows and the preview updates faster than the first time. Turn **Title from file name** on: "Rendering the note…" shows again. T-6.11 still passes.
- [x] T-11.2 **Preview controls.** The pages fill the preview's width (**Fit width**). **Fit page** shows a whole page. Zoom in to 200 %: the page is wider than the view and scrolls sideways, nothing is cut off on the left. Zoom out steps down to 50 %. Resize the Obsidian window with **Fit width** on: the pages follow. The page box shows the page in view while scrolling; type 12 and press Enter: page 12 is at the top. The arrow buttons go one page up and down. A note with `/// landscape` shows the turned page at the same size of text.
- [x] T-11.3 **Other plugins.** With Dataview installed, a note with a `dataview` table and an inline `= this.file.name`; with Tasks, a `tasks` query. The preview and the PDF show them filled in, not empty or as code. A note with a block that never stops changing gives the status "Some content was still loading when the pages were made" after about 5 s.
- [x] T-11.4 **Export a selection.** Select two paragraphs and a table in a note. Right-click → **Export selection to PDF**: the window is titled "Export the selection from …", the preview shows only the selection, and the file name is "<note> (selection)". With **Title from file name** on, the note's name is the first heading. The command palette has **Export selection to PDF** only while text is selected.
- [x] T-11.5 **Stop an export.** In the export window of a long note press **Export**, then **Cancel** while it says "Exporting…": no PDF is saved. Run **Export note to PDF with last options** on the long note and press **Stop** in the notice: "Export stopped. Nothing was saved." and no PDF appears.
- [x] T-12.1 **Page numbers in the contents.** A note with a dozen headings over 6+ pages, **Title page** and **Table of contents** on. Each contents entry ends with a dotted line and a page number; click three entries in the saved PDF and check the page number at the bottom of the page you land on matches. Turn **Page numbers in the contents** off: the entries are plain links again, and the preview updates faster.
- [x] T-12.2 **Page 1.** Same note, footer "Page {{current}} of {{total}}". Default (**Page 1 is → The page after the title page**): the title page has no number, the contents page says "Page 1 of N" and N is one less than the PDF's page count. **The page after the contents**: the contents page has the header and footer text but no page number; the first page of the note says "Page 1". **The first page**: as in 0.5.0 (the contents is page 2).
- [x] T-12.3 **Math fonts.** Export `Fidelity.md` (or any note with `$$\sum_{i=1}^{n} i = \frac{n(n+1)}{2}$$` and `$$\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}$$`): ∑ and ∫ are as large as in Obsidian's reading view and the root bar sits on the π. Turn the Wi-Fi off and export again: same result.
- [x] T-12.4 **Watermark options.** Watermark "Draft": the colour, opacity and angle rows appear. Pick red, 20 %, angle 0: the word is red, level, fainter or stronger as the slider moves. It shows through a code block and a callout. Type an image's path (`Assets/logo.png`, or only `logo.png`) in **Watermark image** and leave the field: the image is in the middle of every page, title page and turned pages too. A path that doesn't exist: the preview says "The watermark image wasn't found". A 3 MB image: "larger than 1 MB".
- [x] T-12.5 **Combined PDF.** Export a folder of three notes as **One PDF with all notes** with **Table of contents** on: the contents lists each note's name with its headings indented under it, with page numbers; the bookmarks nest the same way. After saving, the upload offer appears (or the connect question when not connected).
- [x] T-12.6 **PDF details.** A note with `author: Ann Example`, `description: Quarter plan`, `tags: [plan, q1]` and `lang: vi`. Open the saved PDF in Lumin, Acrobat or a browser's document properties: Author "Ann Example", Subject "Quarter plan", Keywords "plan, q1", language Vietnamese. The PDF opens without a repair prompt.
- [x] T-12.7 **Code blocks.** A code block with one 150-character line. **Long code lines → Wrap**: the line wraps. **Shrink to fit**: the whole block's text is smaller and the line fits on one row; a block of short lines stays at normal size. **Code line numbers** on: lines are numbered 1, 2, 3 in grey, a wrapped line continues under its own text, not under the number.
- [x] T-12.8 **Heading order.** In the saved PDF of a long note, select all text on a page with a heading and paste it in a text editor: the heading comes before its paragraphs. The bookmarks show each heading once (T-6.8 still passes).
- [x] T-7.6 **Header and footer after the move to CSS.** Repeat T-6.18: positions, `{{file}}`, `{{date}}`, `{{current}} / {{total}}` look as in 0.3.0. A header with `"quotes"` and `<b>` prints as typed.

### Export fidelity (desktop, roadmap step 5.1)

Copy the three files in `test/fixtures/fidelity/` (`Fidelity.md`, `Fidelity embed.md`, `fidelity-image.svg`) into one folder of the test vault. Open `Fidelity.md` in reading view next to its export with the default options. Each T-10 number matches a numbered section of the note. Mark an item done when the PDF matches reading view, and write what differs after the item when it doesn't. The first run is recorded below the list. The results decide which of roadmap steps 5.2–5.8 are needed ([PLAN.md](PLAN.md#5-release-020--export-fidelity--owner-dev)).

- [ ] T-10.1 **Code blocks.** TypeScript, Python and JSON blocks have syntax colours; long lines wrap; the block with no language prints as plain monospace.
- [ ] T-10.2 **Math.** Inline and block formulas print as formulas with the right symbols and fonts, not as raw `$…$` or boxes.
- [ ] T-10.3 **Mermaid.** Both diagrams print as drawn diagrams, with text and arrows, not as code or an empty space. Try the preview twice: they should appear on the first render too.
- [ ] T-10.4 **Callouts.** Each type has its own colour and icon, the custom title shows, the folded callout prints its content, and the nested callout is inside its parent.
- [ ] T-10.5 **Embeds.** The whole-note, heading and block embeds print their content (including the code block inside), and both forms of the vault image appear.
- [ ] T-10.6 **Footnotes, highlights, tags, links.** Footnote markers link to notes at the end; the highlight has a background; tags are styled as tags; the internal link reads as a link; strikethrough and `kbd` keys are styled.
- [ ] T-10.7 **Lists and tasks.** Four levels of bullets indent correctly; nested numbered lists restart; task checkboxes show checked, unchecked and the custom status.
- [ ] T-10.8 **Tables.** Column alignment (left, centre, right) is kept; the wide table stays inside the page (wrapped or scaled), without text cut off at the right edge.
- [ ] T-10.9 **Quotes, rules and HTML.** Nested blockquotes, the horizontal rule and the inline red text print; the `details` element prints its summary (record whether the hidden content shows).
- [ ] T-10.10 **Page breaks and headings.** Section 10's headings start on a new page after `///`; headings 3–6 get smaller in order; the PDF bookmarks list every numbered section.
- [x] T-10.11 **No network.** With DevTools → Network open (Preserve log on), the export makes no request, including for the external links. Passed 2026-12-04 after D-35.

**First run, 2026-12-04** (Obsidian desktop on Windows, Chromium m150, default options; read from the exported PDF, 6 pages):

| Item | Result | What differs from reading view |
|------|--------|-------------------------------|
| T-10.1 | ❌ Fails | Every code token prints in the body colour: no syntax colours. Long lines wrap and the plain block is fine. |
| T-10.2 | ⚠️ Partly | The symbols print, in a fallback serif, but MathJax's layout doesn't: the fraction, the root and the integral limits come out as a run of characters. |
| T-10.3 | ❌ Fails | Both diagrams print as their Mermaid source code. |
| T-10.4 | ⚠️ Partly | The custom title and the nested callout are right. Every type has the same blue bar and no icon, and the folded callout prints only its title. |
| T-10.5 | ✅ Passes | All three embeds and both images print. Minor: the whole-note embed shows the note name twice (embed title, then its H1). |
| T-10.6 | ⚠️ Partly | Footnotes, highlight, strikethrough and links are right. Tags print as plain blue links, and `kbd` has no key style. |
| T-10.7 | ✅ Passes | Bullets, numbered lists and tasks are right; `[-]` prints as a checked box. |
| T-10.8 | ⚠️ Partly | Centre and right alignment are lost: `th, td { text-align: left }` in `buildCss` beats the cells' alignment. The wide table fits by wrapping. |
| T-10.9 | ✅ Passes | `details` prints its summary only; the hidden content is left out. |
| T-10.10 | ❌ Fails | The `///` break is right, but H4–H6 print at the same size and **the PDF has no bookmarks**: no `/Outlines` entry, and the PDF is untagged. |
| T-10.11 | ✅ Pass (after fix) | Needs DevTools open during the export. Print stage checked on 2026-12-04, see below. |

**Re-run after the bookmark fix, 2026-12-04** (`Fidelity 2.pdf`): the PDF now has bookmarks and is tagged, so the "no bookmarks" part of T-10.10 is fixed. Two problems remain in the outline: headings inside the embedded note become bookmarks too (its H1 becomes a second top-level entry and sections 6–10 are nested under it; "Second section" appears twice), and the headings that start a page appear doubled ("4. Callouts4. Callouts", "6. Footnotes…6. Footnotes…"). Both fixed in roadmap step 5.2b and confirmed with `Fidelity 3.pdf`: the outline lists sections 1–10 once each, headings 3–6 nested under 10, and nothing from the embedded note. **T-10.10 bookmarks: pass.** Still open in T-10.10: H4–H6 print at the same size.

**Re-run after steps 5.3–5.5, 2026-12-04** (`Fidelity 4.pdf`): **T-10.1 pass** (keywords, strings, numbers, functions and comments each in their colour). **T-10.8 pass** (centre and right columns aligned). T-10.4: every type has its own colour and the folded callout prints its content, but the icons are blank (space is kept, nothing drawn) and the nested callout's background mixes into a grey-brown; both fixed afterwards, to confirm with the next export. `Fidelity 5.pdf`: the nested background is fixed; the icons are still blank, so giving the SVG a stroke was not the cause (see roadmap 5.5). `Fidelity 8.pdf`: every callout shows its icon. **T-10.4 pass.**

**Re-run after step 5.6, 2026-12-04** (`Fidelity 9.pdf`): the flowchart and the sequence diagram print as diagrams. **T-10.3 pass.**

**Re-run after step 5.7, 2026-12-04** (`Fidelity 10.pdf`): math has its layout (stacked fraction, limits, superscripts, root), but the bottom of each character is cut off. Cause: Obsidian runs MathJax 4, which clips each character to the box its TeX font measures, and the export page uses a fallback font. Fixed by turning the clip off; T-10.2 needs one more export. Large operators stay smaller than in the app (no TeX fonts).

**Re-run after the clip fix, 2026-12-04** (`Fidelity 11.pdf`): every character prints whole; fraction, limits, superscripts and root are in place, variables italic. **T-10.2 pass**, with one known gap: ∑ and ∫ print smaller than in the app and the root bar sits a little loose, because the TeX fonts are not in the PDF. Closed in 0.6.0 by T-12.3 (MathJax's fonts inlined, [D-41](DECISIONS.md#d-41)).

**Re-run after step 5.8, 2026-12-04** (`Fidelity 12.pdf`): tags print as pills, `kbd` as keys, H4–H6 at decreasing sizes (H6 muted), and the whole-note embed shows the note name once, as its heading.

**T-10.11, print stage, 2026-12-04.** The export has two stages, and DevTools in Obsidian only shows the first (rendering the note in the app window). The second, the hidden print window, was checked outside Obsidian in Electron 45 with the plugin's own `buildDocument`, `printOptions` and the same window settings as `electronPdf.ts`. The page tried 18 kinds of network load that need no JavaScript (images, `srcset`, stylesheets, `@import`, fonts, CSS backgrounds, iframe, object, embed, video, audio, SVG image and `use`, preload, prefetch, script, meta refresh). Result: **0 requests** left the window. The same body in a bare page made all 18. The CSP stops 17 of them; meta refresh is a navigation, which the CSP doesn't cover, and is stopped by the `will-navigate` guard. Still to do in Obsidian: the DevTools check of the first stage.

**T-10.11, render stage, 2026-12-04: failed, then fixed.** With `![web](https://example.com/t10-11.png)` added to the fixture, DevTools showed one request for that image during the export, started by Obsidian's renderer (`app.js`). The PDF itself was right (the image was replaced by text), but the request had already gone out. Fix: web resources are replaced in the Markdown before it is rendered ([D-35](DECISIONS.md#d-35)). Confirmed by a second DevTools run on 2026-12-04: no request. **T-10.11 pass.**

### Panel tabs and tracking README

- [ ] T-7.1 Open the panel. It shows **Files** and **Activity** tabs. Files shows one line under each PDF, starting with its label: **Local · <folder>** or **Last uploaded on <date>**.
- [ ] T-7.2 Export a note, upload a PDF to a Space, send one for signature with two signers, refresh a status, cancel, download a signed copy. Each appears on **Activity** under "Today", newest first, with the location or signer count and no names or emails. Clicking an entry opens the file.
- [ ] T-7.3 Rename an exported PDF. Its Activity entries still open it. Restart Obsidian; the log is still there. The bin icon clears it.
- [ ] T-7.4 After the first upload, `Lumin/Tracking/README.md` exists. Edit it and upload another PDF: your edit stays. Delete it and restart Obsidian: it comes back. It never appears in the panel as a document.

- [ ] T-7.5 Upload a PDF, then edit it in the vault (for example annotate it in Obsidian's PDF viewer, or replace it with another file of the same name). The row shows **Last uploaded on <date> · Edited since upload** and an upload icon.
- [ ] T-7.6 Select the icon. **Upload new version?** appears with **Save to** preset to where the first version went. **Upload**: **View** opens the new document; the flag is gone; Activity shows "Uploaded a new version of …". The earlier document is still in Lumin.
- [ ] T-7.7 Only touch the file's modification time (`touch file.pdf`). The flag appears; **Upload new version** says "No changes found" and sends nothing (DevTools → Network); the flag goes away.
- [ ] T-7.8 While out for signature, the menu item is disabled and the icon isn't shown.

### Phase 5: Errors, compliance, mobile

- [ ] T-5.1 Turn off the network and share a file. "Could not reach Lumin" appears, and no tracking note is created.
- [ ] T-5.2 Put an invalid key into secret storage by hand (`app.secretStorage.setSecret('lumin-api-key','x')`) and refresh. "Lumin rejected your API key" appears.
- [ ] T-5.3 Try a file over 200 MB. The plugin refuses before showing the confirmation, and nothing is sent.
- [ ] T-5.4 `npm run lint` reports 0 errors and 0 warnings.
- [ ] T-5.5 Search Obsidian settings (1.13+) for "tracking folder". The Lumin setting appears.
- [ ] T-5.6 On Obsidian 1.11.x or 1.12.x the settings tab renders through the `display()` fallback.
- [ ] T-5.7 **Mobile** (iOS or Android): open the panel, share a small PDF, send for signature, refresh, download the signed copy. If any step fails, set `isDesktopOnly: true` (D-11).
- [ ] T-5.8 Read `main.js`. It is readable, has no telemetry, and its only network calls go through `requestUrl` in the LuminClient code.

### Panel labels and duplicate uploads (D-29)

- [x] T-9.1 Upload a PDF. Its row reads **Last uploaded on <today>** (no pill next to the name) and the tracking note has `lumin_uploaded_at`. Hover the label: it gives the date with the year, the location, and says the copy in Lumin is separate.
- [x] T-9.2 Hover **View**: "Open the copy uploaded on <date> in Lumin". Edit the PDF: the hint adds that Lumin has the earlier version.
- [x] T-9.3 A tracking note from an older build (no `lumin_uploaded_*` properties): the row shows **Last uploaded on <date>** if this device's Activity log has the upload, otherwise **Uploaded**. Hovering the label says the plugin can't tell whether the file changed, and ⋯ shows **Upload new version** without "(no changes found)".
- [x] T-9.4 Delete a tracking note. A notice says the PDF now shows as Local and its copy in Lumin wasn't deleted.
- [x] T-9.5 With "Confirm before uploading" **off**, press **Upload** on that PDF. The confirmation still appears with "This file was uploaded before, on <date>. Uploading again creates another copy in Lumin." **Cancel** sends nothing.
- [x] T-9.6 No user-visible text says "Share", "Offline" or "Cloud": command palette (**Lumin: Upload PDF**), PDF right-click menu (**Upload to Lumin**), the window after export, settings (**Confirm before uploading**), the tracking README of a new vault.

### Panel and upload, 0.7.0 (D-42, D-43)

- [x] T-13.1 **Export again.** Export `Plan.md` with A5 and a watermark. In the panel, **⋯** on the new PDF has **Open note** (opens `Plan.md`) and **Export again**. **Export again**: a notice with **Stop**, then a new PDF next to the old one ("Plan 2.pdf"), A5 with the watermark, while the last options in the export window are something else; the old PDF is unchanged. Add `pdf_watermark: Final` to the note and export again: the new copy says "Final". Rename the note and move the PDF to another folder: both items still work. Delete the note: **Export again** says the note is no longer in the vault.
- [x] T-13.2 **Export again, other kinds.** A PDF made with **Export selection to PDF** has **Open note** but no **Export again**. A combined PDF of three notes has **Open note: <name>** for each and **Export again** makes a new combined PDF; delete one of its notes first and the notice names it as left out. A PDF from **Export note to PDF with last options** and one from **Export folder to PDF → One PDF per note** have **Export again** too.
- [x] T-13.3 **Exported filter.** The **Exported** chip appears once a PDF was exported and counts them; it lists only those PDFs, and their line reads **Local · Exported from <note>**. Hover the label: "Exported from <path> on <date>". A PDF you copied into the vault has neither. Delete an exported PDF: the count goes down. Restart Obsidian: the links are still there; `data.json` holds `exports` with only the options that differ from the defaults.
- [x] T-13.4 **Upload several.** Connected, select the check-list icon: each row gets a check box; uploaded PDFs are dimmed and can't be ticked. Tick three Local PDFs: the bar says "3 selected" and **Upload 3**. **Cancel** leaves select mode with nothing sent. Tick them again and **Upload 3**: one confirmation lists the three files with sizes and the total, the workspace and **Save to**; it shows even with **Confirm before uploading** off. Pick a Space and **Upload 3**: one notice "Uploaded 3 PDFs to Space: …", three tracking notes, three Activity entries, and the three rows say **Last uploaded on <today>**. DevTools → Network: three `POST /documents` requests, none before the confirmation.
- [x] T-13.5 **Upload several, with problems.** Tick a PDF whose tracking note you deleted (uploaded before): the confirmation warns it makes another copy. Turn the network off after confirming: the first file fails with "Could not reach Lumin…", and the notice says how many were not tried. Not connected: **Upload** opens **Connect** first, then the confirmation.
- [x] T-13.6 **Error messages.** Upload with a revoked key: "Lumin rejected your API key… Run "Connect account"…". Rename a PDF in the file explorer while its upload confirmation is open, then confirm: the notice names the file and says it is no longer in the vault. Each error notice says what to do next.

### Accessibility, languages and large exports, 0.8.0 (D-44)

- [x] T-14.1 **Tagged PDF.** Export a note with headings, a list, a table, a link, an image (`![[photo.png]]`), an image with a description (`![[photo.png|A red bicycle]]`) and a Mermaid flowchart with `accTitle: Order flow`. Turn **Bookmarks** off. Open the PDF in Acrobat Reader → **File → Properties**: **Tagged PDF: Yes**, and the title bar shows the note's title. In Acrobat's **Tags** pane (or PAC's logical structure view): H1/H2, L/LI, Table with TH, Link, two Figures with alt text "photo" and "A red bicycle", and one Figure "Order flow" for the diagram instead of loose text. With the contents page on, its title is a heading and has a bookmark.
- [x] T-14.2 **Accessibility checker.** Run [PAC](https://pac.pdf-accessibility.org/) (Windows) or Acrobat Pro's **Accessibility → Full check** on the PDF from T-14.1 and write down here what it reports. Reported passing on 2026-12-07; the checker's own report was not recorded. Expected: language, title, tags, alt text and table headers pass; math (if the note has any) is reported as untagged content.
- [x] T-14.3 **Keyboard and screen reader.** With the keyboard only: open the export window; the focus is on the **Page** tab. ←/→ move between the tabs, Tab goes into the options, then the preview (arrow keys scroll it), then **Cancel** and **Export**. In the panel, ←/→ move between **Files** and **Activity** and between the filter chips; Enter or Space opens a row and an Activity entry. The window for several notes opens with the focus on **Export**. With NVDA or VoiceOver on: the status line is read when the preview is ready ("A4 portrait"), each preview page is "Page 2 of 9", and every button has a name.
- [x] T-14.4 **Other scripts.** A note in Arabic or Hebrew (a paragraph, a bulleted list, a quote, a heading) with a contents page: the text is aligned to the right, bullets and the quote bar are on the right, and the contents entry is right-aligned. A note in Chinese, Japanese and Vietnamese with emoji 😀 prints every character; on Windows, flag emoji show as letters. A header and footer in Japanese print too.
- [x] T-14.5 **Large exports.** Export a folder of 200 short notes as one PDF with a contents page: it finishes in under a minute and Obsidian stays responsive. Export a note of about 500 pages (paste a long text): the preview and the export finish. Note how long each took.
- [x] T-14.6 **Images over the limit.** A note with an image over 50 MB (a large TIFF or PNG): the export window's status line ends with "1 image left out: too large", and the PDF has "[Image not included: <name>, …]" in its place. **Export note to PDF with last options** on the same note shows a notice that stays. A PDF over 20 MB (many photos) shows "…, over the 20.0 MB upload limit on free Lumin plans" in the status line.
- [x] T-14.7 **Text table.** Commands, right-click menus, the panel, the export window's tabs and buttons, the window for several notes and settings read as before 0.8.0 (no missing or changed text).

### Compatibility

Fill in one cell per run: ✅ when T-14.1, T-14.3, T-14.4 and an upload passed, or what failed. 1.11.4 is `minAppVersion`; "Latest" is the newest public release on the day of the run (write its number).

| Operating system | Obsidian 1.11.4 | Obsidian latest |
|------------------|-----------------|-----------------|
| Windows 11 | Not run | ✅ 2026-12-07 |
| macOS | | |
| Linux (Ubuntu or Fedora) | | |
