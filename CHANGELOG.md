# Changelog

All notable changes to this plugin. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). Release tags have no `v` prefix.

## [Unreleased]

## [1.9.0] - 2026-12-29

Content from other plugins prints as you see it.

### Added
- Charts (the Charts plugin, and charts made with DataviewJS) print. They were blank.
- Exporting an Excalidraw drawing prints the drawing and the notes on its back, instead of the plugin's data. Drawings shown as PNG or as an SVG image print too; they were left out.
- SQLSeal results print as a table. When the plugin shows one page of a long result, a line under the table says how many rows there are.

### Fixed
- The export window works again in Obsidian 1.15: the preview failed with "body.split is not a function", for every note.
- The header image and image watermarks were missing from the PDF.
- Inline Dataview queries print their result instead of the query.
- Tasks that are done keep their tick in Dataview and Tasks lists, and the filter box of a Tasks list is left out.
- The export waits for Tasks, Charts and SQLSeal blocks that are still empty, and for charts that are still being drawn.
- A Kanban list for finished cards no longer prints the word "Complete" under its name.

## [1.8.0] - 2026-12-24

Your own look: fonts, colours, a logo and your CSS snippets.

### Added
- **CSS snippets** on the Text tab: choose snippets from Obsidian's snippets folder to use in PDFs. All are off until you turn them on.
- **Font**, **Heading font** and **Code font**: a font installed on the computer, or a font file in the vault with its bold and italic files.
- **Alignment**, **Line height**, **Space between paragraphs**, **First line indent**, **Heading colour** and **Callout colours**.
- **Header image**: a logo from the vault on the left, in the centre or on the right, on every page or only the first.
- A `pdf_` property for each of them, such as `pdf_font`, `pdf_header_image` and `pdf_css_snippets`.

## [1.7.0] - 2026-12-23

Documents from many notes, and one long page.

### Added
- **Export note and linked notes to PDF**, a command and a file menu item: one PDF of a note and the notes it links to, in the order of the links. The index note's properties fill in the title page and `{{prop:name}}`, and **Export again** follows the links it has by then.
- Exporting a folder as one PDF can follow the order of the folder's index note: a note named after the folder, `index`, `_index` or `README`.
- **One long page** on the Page tab, or `pdf_long_page: true`: the whole note on a single page as wide as the paper, for reading on screen. A note longer than about 5 metres gets normal pages.

### Fixed
- "3 notes" in the panel now follows Obsidian's language.

## [1.6.0] - 2026-12-22

Properties in the PDF, Vietnamese, and fewer awkward page breaks.

### Added
- The note's properties can print as a table under the title, instead of as a code block. Choose **Properties** on the Text tab: leave out, as a table, or as written. **Only these properties** prints just the ones you name, in that order. A note can choose with `pdf_properties`.
- `{{prop:name}}` puts one of the note's properties in the header, footer or page number text, such as `{{prop:client}}`.
- The plugin speaks Vietnamese when Obsidian does. Text the plugin prints in the PDF, such as "Contents", follows too.

### Changed
- Quotes, list items, display math and the properties table no longer split across two pages, unless they are taller than a page.
- When properties are shown, they now print as a table by default. To keep the code block, choose **As written**.

## [1.5.1] - 2026-12-20

A small fix for the plugin review.

### Fixed
- Making images smaller now uses Obsidian's own way of creating page elements, as the plugin guidelines ask. Nothing changes in your PDFs.

## [1.5.0] - 2026-12-20

Lighter PDFs, booklets and appendices.

### Added
- **Smaller images.** **Images** on the Document tab makes large images smaller in the PDF: high quality for printing, or small for reading on screen. The images in your vault don't change. A note can choose with `pdf_images`.
- **Two pages per sheet, or a booklet.** **Pages per sheet** on the Page tab puts two pages side by side, or orders them for a booklet you print on both sides and fold. A note can choose with `pdf_layout`.
- **Appendix.** List PDFs from your vault in a note's `pdf_appendix` property, and their pages are added after the note's, each with a bookmark.
- **Images from the web**, a setting that is off by default. When on, the export downloads the images a note links from the web and puts them in the PDF. Videos and other web content are still left out.

### Changed
- **Print** sends two pages per sheet to the printer when that layout is chosen. A booklet and appended PDFs are only in the saved PDF; the export window says so after printing.

## [1.4.0] - 2026-12-20

Canvases and bases to PDF.

### Added
- **Export a canvas.** Its cards print from top to bottom and left to right, with each group's name as a heading, the notes and images on the cards, and a list of the connections between cards at the end.
- **Export a base.** Each view prints as a table of every result, with its columns, filters, sorting and grouping. Card and list views print as tables too.
- A **Print table** view in Bases, which shows a base the way it prints.
- Canvases and bases can be part of a selection exported to one PDF.

### Fixed
- A base embedded in a note printed only the rows that fit on screen. It now prints every result.
- The export now waits for Dataview queries that are still loading, as it does for diagrams, so they are less likely to print empty.

## [1.3.2] - 2026-12-20

Captions in your language, and mistakes in references you can see.

### Added
- **Captions in other languages.** A caption line can start with `Hình:` or `Bảng:`, `Abbildung:` or `Tabelle:`, `Figura:`, `Tabla:`, `Tableau:` and more, and prints with that word: "Hình 1. Doanh thu". References to it read "Hình 1".
- The export window lists references that found no caption, and labels used twice. In the PDF, a reference that found nothing prints in red.

### Changed
- A caption is now tied to the image or table next to it, so screen readers and copied text keep them together.
- Captions are italic in the formal style, and the numbers take the accent colour in the report style.
- The arrow back from a footnote is read out as "Back to the text".

### Fixed
- With **Title from file name** and **Number headings** both on, the title was numbered "1" when the note had headings of its own at the top level.
- A label on a caption of the other kind (`Table: Prices {#fig:prices}`) was dropped. It now labels that table.
- A label ending in `-` or `_` could not be referred to. Labels now follow the same rule as references.
- A link inside an embedded note went to the wrong note when the embedded note sat in another folder.

## [1.3.1] - 2026-12-20

Printing is more dependable.

### Changed
- **Print** shows the pages in a window of their own and opens your system's print window over it, so the print window can't open out of sight. Closing the page window cancels.

### Fixed
- Changing an option while the preview was being made, then selecting **Print**, did nothing. It now prints the pages for the options you had when you selected it.
- **Print** stayed clickable while a PDF was being saved, and did nothing.
- With no printer set up, **Print** now says so and what to do instead, rather than showing the system's message.
- After printing, the keyboard focus goes back to **Print**.
- The export window holds less memory for notes with many images.

## [1.3.0] - 2026-12-20

For longer documents: numbered headings, numbered captions you can refer to, and footnotes and links that work inside the PDF.

### Added
- **Number headings**, on the **Document** tab (and `pdf_heading_numbers`): 1, 1.1, 1.1.1 before the headings, in the contents and the bookmarks too. A single title heading at the top gets no number.
- **Captions**, on the **Document** tab (and `pdf_captions`): a line that starts with `Figure:` or `Table:` becomes a numbered caption, such as "Figure 1. Sales by region". Add a label like `{#fig:sales}` at the end and write `@fig:sales` in the text for a link that reads "Figure 1".

### Changed
- **Footnotes** print smaller at the end of their note, under a short line, and their links work both ways in the PDF. In a PDF of several notes, each note keeps its own footnotes.
- **Links to headings** (`[[#Budget]]`) jump to the heading in the PDF. In a PDF of several notes, links to the other notes in it jump there too.

### Fixed
- Links to notes that aren't in the PDF print as plain text. Before, they were links to a file that a PDF reader can't open.

## [1.2.0] - 2026-12-19

Print a note on paper, straight from the export window.

### Added
- **Print.** A **Print** button in the export window sends the pages in the preview to your system's print window, where you pick a printer. The pages are the same as the PDF's, with your paper size, margins, header, footer and page numbers. Nothing is saved in the vault. Desktop only.

## [1.1.2] - 2026-12-16

A clearer README. Nothing you use in the plugin changes.

### Changed
- The README is reorganized like a plugin listing: badges, contents, installation, task-by-task usage, reference tables for the export options, note properties and settings, and an FAQ. The disclosures are unchanged.
- Sending for signature, which is still switched off, now sends a Local file inside the signature request instead of uploading it to the workspace first. A refused request leaves no tracking note behind.

## [1.1.1] - 2026-12-10

Clearer on phones and tablets: export says where it works, and large uploads go through a computer.

### Changed
- **On a phone or tablet**, the **Export note to PDF** command is listed and says that export needs the desktop app, instead of being missing. The empty Lumin panel says the same.
- Uploads from a phone or tablet are limited to 50 MB per file, so a large PDF can't run the app out of memory. The message says to upload it from a computer.

## [1.1.0] - 2026-12-08

Mark where a document should be signed or filled in, right in your note, and get a PDF whose fields any PDF reader can fill in. Lumin Sign picks those fields up when you start an agreement with the PDF.

### Added
- **Fields to fill in or sign.** Write `field: signature`, `field: initials`, `field: text`, `field: date` or `field: checkbox` as inline code, with the signer's number and a name if you like (`field: text 2 Company name`). It prints as a blank line, or a box for a checkbox.
- **Fillable fields**, a new option on the **Document** tab (and `pdf_form_fields` in a note's properties): each field mark becomes a PDF form field that any PDF reader can fill in. Lumin Sign finds these fields when you start an agreement with the PDF, so you don't place them again. Off by default.

### Fixed
- Signed copies downloaded from Lumin by an earlier version are labelled **Signed copy of …** in the Lumin panel, with **Open the original** in the **⋯** menu. They're no longer offered for upload or counted as Local.

## [1.0.0] - 2026-12-07

The first stable release. Nothing changes in how the plugin works: this release fixes the names your notes, hotkeys and settings rely on, adds a user guide, and keeps your settings safe across versions.

### What stable means
From this version, these stay as they are until a 2.0.0: the `pdf_` note properties, the `///` page break and `{{…}}` placeholders, the tracking note properties, the command IDs (so your hotkeys keep working), and the settings in `data.json`. The full list is in [docs/FORMATS.md](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/blob/main/docs/FORMATS.md).

### Added
- **A user guide and a troubleshooting page**: [docs/GUIDE.md](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/blob/main/docs/GUIDE.md) and [docs/TROUBLESHOOTING.md](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/blob/main/docs/TROUBLESHOOTING.md).
- `CONTRIBUTING.md` for contributors, and `SECURITY.md` with how to report a vulnerability privately and what the plugin does with your data.

### Changed
- **Settings carry a format version.** Settings from every earlier release (0.1.0 onwards) load with nothing lost. From this version on, going back to an earlier version and forward again loses no settings.
- All text the plugin shows is kept in one place, ready for translation. No text changed.
- The README, which is the plugin's page in Obsidian, is now only about using the plugin, and lists every command.
- The repository holds only the plugin, its user docs and what contributors need.

## [0.8.0] - 2026-12-07

PDFs that screen readers can read, the panel and the export windows by keyboard, right-to-left text, and large images that no longer break an export.

### Added
- **Accessible PDFs.** Every PDF is now tagged, so screen readers read headings, lists, tables and links in order, and copied text keeps its structure. Images are described by their file name, or by the text after `|` in `![[image.png|A description]]`. A Mermaid diagram is one image described by its `accTitle`. The contents page title is a heading and a bookmark.
- **Limits for large images.** An image over 50 MB, or images past 250 MB in one export, are left out with a note in their place instead of the export failing. The export window and a notice say how many, and the window says when the PDF is over the 20 MB upload limit on free Lumin plans.

### Changed
- **Right-to-left text** (Arabic, Hebrew, Persian) is aligned to the right, with list markers and quote bars on the right, in the body and the contents page.
- **Keyboard and screen readers.** The tabs in the export window and the panel, and the panel's filters, move with the arrow keys. Rows open with Enter or Space. Status lines are read out when they change. Export windows open with the focus in a useful place.
- UI text is kept in one table, as a first step towards translations.

## [0.7.0] - 2026-12-07

The panel gets the same care as the export: export a PDF again from the note it came from, find the PDFs the plugin exported, upload several PDFs after one confirmation, and error messages that say what to do next.

### Added
- **Export again.** A PDF the plugin exported remembers its note and options. In the Lumin panel, **⋯ → Export again** makes a new copy next to it with the same options (and the note's current `pdf_` properties), and never overwrites the old one. A combined PDF is made again from the notes that are still there.
- **Exported PDFs in the panel.** An **Exported** filter lists the PDFs the plugin exported on this device; their line says which note they came from, and **⋯ → Open note** opens it.
- **Upload several PDFs.** **Select PDFs to upload** (the check-list icon above the list) lets you pick Local PDFs and upload them together, after one confirmation that lists every file, its size, the workspace and where they go.

### Changed
- **Error messages say what to do next**: when Lumin limits requests (and for how long), refuses a file, can't find a document, or the file was moved before the upload.

## [0.6.0] - 2026-12-07

The document features that earlier releases left as known gaps: page numbers in the contents, numbering that starts after the title page or the contents, math in MathJax's own fonts, more watermark options, a contents page for combined PDFs, PDF details from the note's properties, and options for code blocks.

### Added
- **Page numbers in the contents.** Each entry ends with the page its heading is on, after a dotted line. The PDF is printed twice to find them; turn it off with **Page numbers in the contents** on the **Document** tab.
- **Page 1 is** (on the **Header and footer** tab): the first page, the page after the title page (now the default), or the page after the contents. Pages before it show no page number, and `{{total}}` leaves them out.
- **Watermark colour, opacity and angle**, and a **watermark image** from the vault, printed faint in the middle of every page.
- **PDF details.** Author, subject and keywords from the note's `author`, `description` and `tags` properties (or `authors`, `subject`, `keywords`), and the document language from `lang`.
- **Long code lines** (on the **Text** tab): wrap them, or shrink the block's text until they fit. **Code line numbers** numbers the lines of code blocks.
- **Combined PDFs.** A **Table of contents** switch in the window for several notes; with each note's name as a heading, the note's own headings sit one level under it in the contents and bookmarks. After a combined export, the upload offer appears as it does for one note.
- Note properties for the new options: `pdf_page_numbers_from`, `pdf_toc_page_numbers`, `pdf_watermark_color`, `pdf_watermark_opacity`, `pdf_watermark_angle`, `pdf_watermark_image`, `pdf_code` and `pdf_code_line_numbers`.

### Fixed
- **Math prints with MathJax's own fonts.** Sums, integrals and roots are the size and shape they are in Obsidian. The fonts are read from Obsidian's app on your computer, not downloaded.
- **Headings are in the right place in the PDF's text.** Copying text from the PDF, or a screen reader, used to give a heading after its section.
- **The watermark shows through code blocks, tables and callouts**, which used to hide it.

## [0.5.0] - 2026-12-07

A faster live preview that is easier to look around in: the note is rendered once per window, the pages can be zoomed and jumped through, blocks from other plugins are waited for, part of a note can be exported on its own, and a running export can be stopped.

### Added
- **Preview controls**: zoom in and out, **Fit width** (the new default), **Fit page** and fixed sizes from 50 % to 200 %, and the page in view with a box to jump to another page.
- **Export selection to PDF**: a command and an editor menu item that export only the selected text, in the same export window. The PDF is named "<note> (selection)".
- **Stop** in the notice of **Export note to PDF with last options**.

### Changed
- The export window renders the note once. Changing the paper, margins, style, header, footer, title page, contents or watermark only makes the pages again, so the preview updates faster, most of all on long notes.
- The export waits until the note has stopped changing, up to 5 seconds, so blocks that other plugins fill in late (Dataview, Tasks and the like) are printed finished. If something is still loading at the limit, the export window says so.
- The export window shows what it is doing ("Rendering the note…", "Making the pages…"), and **Cancel** stops an export that is still running: nothing is saved.

## [0.4.1] - 2026-12-07

A watermark now sits in the middle of every page, also on pages turned with `/// landscape`. Everything added in 0.3.0 and 0.4.0 has now been checked by hand in Obsidian.

### Fixed
- A watermark is now centred on pages turned with `/// landscape` or `/// portrait`, and sized for that page. It used to be placed for the first page of the PDF.

### Changed
- The README's feature list covers what 0.2.0 to 0.4.0 added.
- Issue templates for bug reports and feature requests.
- The CI and release workflows use the current versions of GitHub's actions.

## [0.4.0] - 2026-12-06

For longer documents: a table of contents, a title page, landscape pages inside a portrait PDF, exporting a whole folder or several notes at once, and two new styles.

### Added
- **Table of contents**: a page of links to the headings, after the title page, with a depth setting (on the new **Document** tab). It has no page numbers; each entry jumps to its heading.
- **Title page**: a first page with the title, subtitle, author and date from the note's properties (`title`, `subtitle`, `author`, `date`), without header or footer.
- **Landscape pages in a portrait PDF**: `/// landscape` on its own line turns the pages that follow, `/// portrait` turns them back.
- **Export several notes**: right-click a folder, or select several notes in the file explorer, to export one PDF per note or one PDF with all of them.
- **Two styles**: **Report** (serif headings with a rule under them) and **Large print** (bigger text, more space).
- Properties `pdf_title_page`, `pdf_toc` and `pdf_toc_depth`.

### Changed
- The header, footer and page numbers are now drawn by the page itself (CSS page margin boxes) instead of Chromium's header templates. They look the same; the change lets the title page leave them out and turned pages keep them.
- **New page before each H1** and **Bookmarks** moved to the **Document** tab.

## [0.3.0] - 2026-12-05

More control over each export: custom margins, a file name and an export folder, presets, options set in a note's own properties, header and footer placeholders and positions, custom CSS, and a command that exports without opening the window.

### Added
- **Custom margins**: choose **Custom** under **Margins** and set the top, right, bottom and left margins in millimetres.
- **File name**: the export window has a **File name** field, so a PDF can be saved under another name than the note.
- **Export folder** (in settings): save every exported PDF in one folder instead of next to its note. The folder is created when needed.
- **Open after export** (in settings): open the PDF in a new tab as soon as it is saved.
- **Presets**: save the current export options under a name such as "Contract" with the save button next to **Preset** in the export window, and pick it again later. Rename or delete presets in settings.
- **Options in a note's properties**: a note can set its own export options with properties such as `pdf_preset`, `pdf_page_size`, `pdf_landscape` and `pdf_watermark`. They are used when that note is exported; the README lists them all.
- **Header and footer**: `{{file}}` (the note's name) and `{{date}}` (the export date) work in the header, the footer and the page number text. Each of the three can sit on the left, in the centre or on the right.
- **Custom CSS** (in settings): your own CSS, added to every exported PDF after the built-in styles.
- **Export note to PDF with last options**: a command that exports without opening the window, so it can have a hotkey.

## [0.2.0] - 2026-12-04

Exported PDFs now look much closer to the note in Obsidian: bookmarks, code colours, callouts, Mermaid diagrams and math all print properly. New: a watermark, option tabs in the export window, and a faster preview for long notes. Exporting no longer contacts any website, even when the note has web images.

### Added
- **Watermark**: text such as "Draft" printed large and faint across every page of an exported PDF.

### Changed
- GitHub releases now carry their release notes (this section of the changelog) instead of only a link to it.
- The options in the export window are split into three tabs: **Page**, **Text** and **Header and footer**. The watermark is on the **Page** tab.
- The export preview draws only the pages in view and keeps its scroll position when an option changes, so long notes update faster.
- Exported PDFs show tags as tags, keyboard keys as keys, and H4–H6 at decreasing sizes.
- The window that offers to upload after an export has a **Don't show this again** button, both before and after connecting to Lumin. Turn the offer back on with **Ask to upload after export** in settings.
- Code blocks in exported PDFs have syntax colours.
- Mermaid diagrams print as diagrams instead of their source code. A diagram that can't be drawn in time keeps its source, marked "[Diagram not rendered]".
- Callouts print in their own colour, with their icon, as in Obsidian's default theme. Folded callouts print their content too.

### Fixed
- Exporting a note with a web image, or other content from the web such as an embedded video, no longer contacts that site. The export prints a short note in its place, as it already did for web images.
- A whole-note embed no longer prints the note's name twice.
- Math keeps its layout in exported PDFs: fractions, roots, sub- and superscripts and limits, with italic variables.
- Exported PDFs now have bookmarks when **Bookmarks** is on. Chromium builds them from a tagged PDF, which the export didn't ask for, so the outline was always empty. With bookmarks on, the PDF is now also tagged, which helps screen readers.
- Bookmarks list only the note's own headings. Headings inside embedded notes still print as headings but are no longer bookmarked, so an embedded note no longer takes over the outline.
- A heading that starts a new page no longer has its bookmark text doubled ("Callouts Callouts").
- Table columns aligned to the centre or right keep their alignment.

## [0.1.4] - 2026-12-03

### Changed
- Releases are now built by GitHub Actions, and `main.js`, `manifest.json` and `styles.css` carry GitHub artifact attestations, so you can check they were built from this repository. No change to the plugin itself.
- The README's Disclosures say that the PDF panel reads the vault's file list, on your device only.

## [0.1.3] - 2026-12-03

### Changed
- Renamed the plugin to **PDF Export with Live Preview**, with the new ID `pdf-export-live-preview`. If you installed an earlier build by hand, reinstall it into `.obsidian/plugins/pdf-export-live-preview/` and set your settings and hotkeys again. Your API key stays connected.
- The README now leads with Export to PDF; uploading to Lumin is described after it.

## [0.1.2] - 2026-12-03

### Changed
- Published from [nhantct-lumin/obsidian-pdf-export-live-preview](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview). The author and copyright holder are now "Nhan Tran (Lumin)". No change to the plugin itself.

## [0.1.1] - 2026-12-03

### Fixed
- The upload confirmation no longer says the file "leaves your device". It says a copy is uploaded to Lumin and the file in your vault stays as it is.

## [0.1.0] - 2026-12-03

First release.

### Added
- **Lumin panel** in the right sidebar with two tabs.
  - **Files** lists every PDF in the vault, labelled **Local** or **Last uploaded on <date>**, with **Upload** or **View** as the main button and the rest in a ⋯ menu. Filter by All / Local / Uploaded, or search. Tooltips say where a file was uploaded, that the copy in Lumin is separate (no sync), and which upload **View** opens.
  - **Activity** lists exports and uploads, newest first and grouped by day. It's kept on this device only.
- **Connect account** with a Lumin API key. The key is verified before saving, stored only in Obsidian secret storage, and removed by **Disconnect account**.
- **Upload** a PDF (command **Upload PDF**, PDF menu **Upload to Lumin**, or the panel) after a confirmation that shows the file, size and workspace, with **Save to**: workspace documents, personal documents or a Space. Settings hold the default.
- **Edited since upload**: PDFs changed in the vault after upload are flagged. **Upload new version** checks the SHA-256 first and uploads nothing if the contents didn't change.
- Uploading a file that was uploaded before from this device always asks, and warns that it creates another copy in Lumin. Deleting a tracking note shows that the copy in Lumin stays.
- **Export to PDF** (desktop): a note to PDF with a live preview, paper size, orientation, margins, three styles, font size, `///` page breaks, header, footer, page numbers and bookmarks. Nothing is sent while exporting; an **Upload to Lumin?** window follows.
- **Tracking notes** in `Lumin/Tracking/`, one per uploaded PDF, named `<file> (Lumin).md`, with `lumin_*` properties and a `README.md` explaining them. They follow renames and moves and mark deleted originals.
- **Open document on the web** command.
- Readable error notices for network failures, rejected or expired keys, oversized files, rate limiting and server errors. Automatic retry on HTTP 429/503.

### Switched off
- **Sending for signature** (send, status checks, cancel, signed copy) is built and tested but switched off, because Lumin's signature API is on a paid quota. The plugin makes no request to the signature endpoints.

### Security and privacy
- No network request until you connect, and then only when you act.
- All requests go through one client (`requestUrl`). Every upload needs a single-use confirmation ticket.
- No telemetry, no self-update, unminified bundle, no private APIs.
- The API key is never written to `data.json`, notes or logs.

### Known limitations
- API keys can only be created by Lumin workspace owners. OAuth isn't supported yet.
- No sync: the plugin can't read, replace, list or delete documents in Lumin, so it doesn't see what happens to them after upload.
- The panel lists only documents uploaded from this vault.
- Mobile hasn't been tested on a device. Export to PDF is desktop only.

[Unreleased]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.9.0...main
[1.9.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.8.0...1.9.0
[1.8.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.7.0...1.8.0
[1.7.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.6.0...1.7.0
[1.6.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.5.1...1.6.0
[1.5.1]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.5.0...1.5.1
[1.5.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.4.0...1.5.0
[1.4.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.3.2...1.4.0
[1.3.2]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.3.1...1.3.2
[1.3.1]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.3.0...1.3.1
[1.3.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.2.0...1.3.0
[1.2.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.1.2...1.2.0
[1.1.2]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.1.1...1.1.2
[1.1.1]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.1.0...1.1.1
[1.1.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/1.0.0...1.1.0
[1.0.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/0.8.0...1.0.0
[0.8.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/0.7.0...0.8.0
[0.7.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/0.6.0...0.7.0
[0.6.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/0.5.0...0.6.0
[0.5.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/0.4.1...0.5.0
[0.4.1]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/0.4.0...0.4.1
[0.4.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/0.3.0...0.4.0
[0.3.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/0.2.0...0.3.0
[0.2.0]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/0.1.4...0.2.0
[0.1.4]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/compare/0.1.3...0.1.4
[0.1.3]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.1.3
[0.1.2]: https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/tag/0.1.2
[0.1.1]: https://github.com/luminpdf/lumin-for-Obsidian/releases/tag/0.1.1
[0.1.0]: https://github.com/luminpdf/lumin-for-Obsidian/releases/tag/0.1.0
