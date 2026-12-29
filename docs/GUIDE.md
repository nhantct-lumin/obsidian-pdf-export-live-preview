# User guide

How to do the common things with PDF Export with Live Preview. The [README](../README.md) lists every option; this page walks through them by task. Something not working? See [Troubleshooting](TROUBLESHOOTING.md).

## Export a note

1. Open the note and run **Export note to PDF** from the command palette, or right-click the note and choose **Export to PDF (Advanced)**.
2. The window shows the real pages on the right. Change options on the left; the pages update after a moment.
3. Check the file name under the tabs, then select **Export**.

The PDF is saved next to the note, or in the **Export folder** from settings. An existing file is never replaced: the new one gets a number ("Plan 2.pdf"). Exporting needs the desktop app and works without a Lumin account and without the internet.

**Print on paper:** select **Print** in the export window. A window shows the pages, and your system's print window opens over it; pick a printer there. The pages are the same as the preview's. Close either window to cancel. Nothing is saved in the vault, and the export window stays open.

**Only part of a note:** select it in the editor and run **Export selection to PDF** (also in the editor's right-click menu).

**Without the window:** **Export note to PDF with last options** uses your last options, the note's properties and its name. Give it a hotkey under **Settings → Hotkeys**.

### Canvases and bases

Open a canvas or a base, or right-click it in the file explorer, and export it like a note.

- **A canvas** prints as a document: its cards from top to bottom and left to right, each group's name as a heading over its cards, the notes and images on the cards, and web links as links. The connections between cards are listed at the end, such as "Plan → Budget: then". To get a picture of the whole board instead, use **Export as image** in the canvas's own menu.
- **A base** prints every view, each as a table under the view's name, with the view's columns, filters, sorting, grouping and limit. Every result is printed, not only the rows that fit on screen. Card and list views print as tables too.
- **A base in a note** (`![[Books.base]]`, `![[Books.base#Read]]` or a `base` code block) prints the same way, in full.

Bases need the **Bases** core plugin turned on. To print every row, the plugin adds a view called **Print table** to Bases; you can also pick it yourself to see a base the way it prints.

### Content from other plugins

Blocks that other plugins draw print as they look in reading view. Tried with these:

| Plugin | What prints |
|--------|-------------|
| Excalidraw | Drawings in a note. Exporting a drawing's own file prints the drawing, then the notes on its back |
| Dataview | Tables, lists, tasks, inline queries and DataviewJS |
| Tasks | The results, without the filter box and the edit buttons |
| Charts | Every chart, also those made with DataviewJS |
| Kanban | Each list as a heading with its cards under it |
| Table Extended | Tables in a `tx` code block. Tables marked with `-tx-` print as text |
| SQLSeal | Results as a table. A long result prints the page of rows the plugin shows, and says how many there are; start the query with `HTML` to print them all |

### The preview

- The bar above the pages shows the paper size and anything worth knowing about the PDF: content that was still loading, images left out because they were too large, or a PDF over the upload limit of free Lumin plans.
- ↑ and ↓ go to the previous and next page; type a page number to jump.
- Zoom with − and +, or pick **Fit width** or **Fit page**.

## Lay out the page

On the **Page** tab: paper size, portrait or landscape, and margins (**Normal**, **Narrow**, **Wide**, or **Custom** in millimetres).

**Pages per sheet.** **Two pages per sheet** puts two pages side by side on paper turned sideways, which saves paper for handouts. **Booklet** orders the pages for a folded booklet: print the PDF on both sides, flipping on the short edge, then fold the stack in half. Blank pages are added at the end to make a multiple of four. The pages are drawn as they are, text stays sharp, but links, bookmarks and fillable fields work only with one page per sheet. A note can set this with `pdf_layout: booklet`.

**Page breaks.** Type `///` on its own line where a new page should start. `/// landscape` turns the pages that follow sideways and `/// portrait` turns them back, for a wide table in the middle of a document. **New page before each H1** on the **Document** tab starts each level-1 heading on a new page.

## Style the text

On the **Text** tab: one of five styles (clean, formal, compact, report, large print) and the font size. **Title from file name** starts the PDF with the note's name as a heading. **Hide properties** leaves the frontmatter out.

Long code lines wrap onto the next line, or the block's text shrinks until they fit; **Code line numbers** numbers them.

For anything else, add **Custom CSS** in the plugin settings. The note is inside `.lumin-export`; nothing can be loaded from the web or from files.

## Title page and contents

On the **Document** tab:

- **Title page** makes a first page from the note's `title`, `subtitle`, `author` and `date` properties.
- **Table of contents** adds a page of links to the headings, down to the **Contents depth** you pick, with page numbers (the PDF is printed twice to find them).
- **Bookmarks** add a PDF outline that PDF readers show in their sidebar.

## Longer documents

On the **Document** tab:

- **Number headings** puts 1, 1.1, 1.1.1 before the headings. The numbers are in the contents and the bookmarks too. When the note starts with one heading that is the only one at its level, such as a title, that heading gets no number. The title from **Title from file name** never gets one.
- **Captions** turns a line that starts with `Figure:` or `Table:` into a numbered caption. Write it on its own line, under an image or above or under a table:

  ```markdown
  ![[chart.png]]
  Figure: Sales by region {#fig:sales}

  As @fig:sales shows, the north grew fastest.
  ```

  The caption prints as "Figure 1. Sales by region" and `@fig:sales` as a link reading "Figure 1". The label in `{#…}` is optional, starts with `fig:` or `tbl:`, and ends with a letter or digit. Figures and tables are numbered apart, through all the notes of a combined PDF. A reference finds captions in its own note; one it can't find prints as written, in red, and the export window lists it, as it does a label used twice.

  The caption line can start with the word in your language, and prints with that word: `Hình:` and `Bảng:` (Vietnamese), `Abbildung:` and `Tabelle:` (German), `Figura:` and `Tabla:` (Spanish), `Tableau:` (French), `Figura:` and `Tabela:` (Portuguese), `Tabella:` (Italian), `Figuur:` and `Tabel:` (Dutch), `Рисунок:` and `Таблица:` (Russian), `図：`/`图：` and `表：` (Japanese, Chinese). `Hình: Doanh thu` prints as "Hình 1. Doanh thu", and a reference to it reads "Hình 1".

  In the PDF, a caption is tied to the image or table next to it, so screen readers read them together.

**Footnotes** (`text[^1]` and `[^1]: the note`, or inline `^[the note]`) print at the end of their note, with links from the number to the note and back.

**Links between notes.** A link to a heading in the same note (`[[#Budget]]`) jumps to it in the PDF. In a PDF of several notes, a link to another note in the PDF (`[[Plan]]`, `[[Plan#Budget]]`) jumps there too. A link to a note that isn't in the PDF prints as plain text, because a PDF can't open your vault.

## Fields to fill in or sign

Write a field as inline code, with backticks, where it should go:

| Mark | Prints |
|------|--------|
| `field: signature` | A line for a signature |
| `field: initials` | A short line for initials |
| `field: text` | A line for a name or other text |
| `field: date` | A line for a date |
| `field: checkbox` | A small box to tick |

A number after the type says who fills the field in: `field: signature 2` is for the second signer, up to 20. Without a number, it's the first. Words after that name the field, for PDF readers and screen readers: `field: text 2 Company name`.

```markdown
`field: checkbox` I agree to the terms above.

Name: `field: text Full name`
Signature: `field: signature`   Date: `field: date`

Second signer: `field: signature 2`   Date: `field: date 2`
```

**Fillable fields.** On the **Document** tab, or with `pdf_form_fields: true` in the note, each mark also becomes a form field in the PDF, in the same place. Any PDF reader can then fill it in. A date field shows day/month/year, or month/day/year when the note's `lang` is `en-US`. Without the option, the marks print as blank lines for a pen.

**Signing in Lumin.** In Lumin Sign, start a new agreement with the PDF: the fields are already where you put them, as signature, text, date and checkbox fields. Lumin gives all of them to the first signer, so add the other signers there and give them their fields. The signer numbers in your note can't travel inside the PDF.

## Header, footer and page numbers

On the **Header and footer** tab, type the header and footer text and pick where each goes: left, centre or right. These are filled in:

| Placeholder | Becomes |
|-------------|---------|
| `{{file}}` | The note's name |
| `{{date}}` | Today's date |
| `{{current}}` | The page number |
| `{{total}}` | The number of pages |

**Page 1 is** sets where numbering starts: the first page, the page after the title page, or the page after the contents. Pages before it have no number and aren't counted in `{{total}}`.

## Watermark

Text such as "Draft" printed large and faint across every page, in the colour, opacity and angle you choose. Or an image from the vault (PNG, JPEG, GIF, WebP or SVG, up to 1 MB), printed faint in the middle of every page.

## Save options for later

**Presets.** Set the options, then select the save button next to **Preset** and give it a name ("Contract", "Handout"). Pick it from the list next time. Rename or delete presets in the plugin settings.

**Per note.** A note can carry its own options in its properties, such as `pdf_preset: Contract` or `pdf_page_size: Letter`. They apply whenever that note is exported, on top of your last options. The full list is in the README, under "Options in a note's properties".

## Export several notes

Right-click a folder and choose **Export folder to PDF**, or select notes in the file explorer and choose **Export N notes to PDF**. A selection can include canvases and bases; a folder exports only its notes. Then pick:

- **One PDF per note**: each note with your last options and its own `pdf_` properties.
- **One PDF with all notes**: in file order, each note on a new page, optionally starting each note with its name as a heading and with a table of contents.

Up to 200 notes at a time. **Stop** ends the export after the current note.

## Export again

A PDF the plugin exported remembers its notes and options, on this device. In the Lumin panel, **⋯ → Export again** makes a new copy next to it with the same options and the notes' current text and properties. The old PDF is kept. **⋯ → Open note** opens the note it came from.

## The PDF panel

Open it with the ribbon icon or **Open panel**. **Files** lists every PDF in the vault:

- **Local**: only in this vault, never uploaded.
- **Last uploaded on …**: you uploaded it to Lumin; the copy there doesn't change when the file here does.
- **Exported**: the filter for PDFs the plugin exported on this device.

Search by name, filter by status, and use **⋯** for the rest. **Activity** lists what the plugin did on this device, newest first.

With the keyboard: ←/→ move between tabs and filters, Enter or Space opens a row, Tab reaches the buttons.

## Upload to Lumin

Optional. Nothing leaves your device until you choose to upload and confirm.

1. Run **Connect account** and paste a Lumin API key (in Lumin: **Settings → Developer settings → API keys**; only workspace owners can create keys). The key stays in Obsidian's secret storage on this device.
2. Select **Upload** on a Local PDF in the panel, or right-click a PDF and choose **Upload to Lumin**.
3. Check the confirmation: the file, its size, the workspace and **Save to** (the workspace, your personal documents or a Space). Select **Upload**.

**Several at once:** the check-list icon above the list lets you tick Local PDFs and upload them after one confirmation.

**A changed file:** after an uploaded PDF is edited, **Upload new version** sends the current file as a new document in Lumin. Lumin can't replace a document, so the earlier one stays there.

Each upload makes a small tracking note in the tracking folder (default `Lumin/Tracking`), with a README that explains it. Delete a tracking note and the PDF shows as Local again; the copy in Lumin isn't touched.

## Accessible PDFs and other languages

Every PDF is tagged, so screen readers read it in order. Give images a description with `![[photo.png|A red bicycle]]`, and Mermaid diagrams one with `accTitle: …`. The language comes from the note's `lang` property.

Right-to-left text (Arabic, Hebrew, Persian) is aligned to the right. Chinese, Japanese, Korean and emoji print with your system's fonts.

## Images and appendices

**Lighter PDFs.** **Images** on the **Document** tab makes large images smaller in the PDF; the files in your vault stay as they are. **High, for printing** keeps up to 2400 pixels on the longest side, enough for a sharp A4 page, and keeps screenshots lossless. **Small, for reading on screen** keeps up to 1400 pixels and saves photos as JPEG, for a PDF to send by email. An image that wouldn't get smaller is kept as it is. A note can set this with `pdf_images: screen`.

**Images from the web.** By default the export uses only your vault, and a web image prints as `[Image not included]`. Turn on **Images from the web** in the plugin settings to include them: the export then downloads them from their sites, each time you export or the preview is made. Videos, embedded pages and web styles are still left out. An image that can't be downloaded prints as a broken image.

**Appendix.** To add PDFs from your vault after the note, list them in the note's properties:

```yaml
pdf_appendix:
  - "[[Terms.pdf]]"
  - "[[Price list.pdf]]"
```

Their pages come after the note's, in that order, each PDF with a bookmark under its name (when **Bookmarks** is on). They keep their own look: no header, footer or page numbers are added. In a combined export, the appendices of every note go at the end, each once. A PDF protected with a password can't be added; together the appendices can be up to 200 MB.

## Large exports

Long notes and many notes are fine. Images take the memory: one image over 50 MB, or images past 250 MB in one export, are left out with a note in their place, and the export window says how many. Lumin's free plans take PDFs up to 20 MB; **Images** set to **Small, for reading on screen** often brings a PDF with photos under it.
