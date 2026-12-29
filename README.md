# PDF Export with Live Preview

[![Release](https://img.shields.io/github/v/release/nhantct-lumin/obsidian-pdf-export-live-preview?label=release)](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/latest)
[![License: MIT](https://img.shields.io/github/license/nhantct-lumin/obsidian-pdf-export-live-preview)](LICENSE)
[![Obsidian 1.11.4+](https://img.shields.io/badge/Obsidian-1.11.4%2B-7c3aed)](https://obsidian.md)

Turn any note into a clean, print-ready PDF while you watch the real pages update. Choose paper size, margins, style, headers, footers, page breaks, a title page and a table of contents, then keep every PDF in your vault in one panel. When you want to share a PDF, upload it to [Lumin](https://www.luminpdf.com) in one step.

> **Export needs the desktop app.** Exporting runs on your device and never uses the network. The PDF panel and uploading also work on phones and tablets.

**New here?** The [user guide](docs/GUIDE.md) walks through each task, and [Troubleshooting](docs/TROUBLESHOOTING.md) explains the messages you might see.

## Contents

- [Features](#features)
- [Installation](#installation)
- [Usage](#usage)
- [Export options reference](#export-options-reference)
- [Note properties reference](#note-properties-reference)
- [Settings reference](#settings-reference)
- [Commands](#commands)
- [FAQ](#faq)
- [Disclosures](#disclosures)
- [Limitations](#limitations)
- [Contributing](#contributing)
- [License](#license)

## Features

- **Live preview** — the real PDF pages, redrawn as you change options. Zoom, fit to the width or the page, and jump to a page.
- **Page setup** — A4, Letter, Legal, A5 or A3, portrait or landscape, with normal, narrow, wide or your own margins in millimetres.
- **Mixed orientation** — `/// landscape` turns the pages that follow and `/// portrait` turns them back, for wide tables in a portrait document.
- **Five styles** — clean, formal serif (good for contracts), compact, report or large print, with your choice of font size.
- **Your own look** — fonts installed on your computer or kept in the vault, line height, paragraph spacing and indent, heading and callout colours, your Obsidian CSS snippets, or CSS you write in the settings.
- **Page breaks** — type `///` on its own line, or start every level-1 heading on a new page.
- **Header, footer and page numbers** — your text on the left, in the centre or on the right, with `{{file}}`, `{{date}}`, `{{current}}`, `{{total}}` and any property, such as `{{prop:client}}`, filled in, and a logo from the vault.
- **Properties** — the note's properties as a neat table under the title, all of them or only the ones you name.
- **Title page and contents** — a title page from the note's properties, and a table of contents with links and page numbers.
- **Bookmarks** — a PDF outline built from your headings.
- **Longer documents** — numbered headings, numbered figure and table captions you can refer to, footnotes and links to other notes that jump inside the PDF.
- **Print** — send the same pages to a printer from the export window.
- **Canvas and Bases** — export a canvas as a document of its cards, and a base as full tables of every result.
- **Content from other plugins** — Excalidraw drawings, Dataview, Tasks, Charts, Kanban, Table Extended and SQLSeal print as you see them.
- **Lighter PDFs and printing layouts** — make large images smaller, put two pages on each sheet or make a booklet, and add PDFs from your vault at the end as an appendix.
- **Fields to fill in or sign** — `field: signature 2` in inline code prints a line to sign on, or a form field any PDF reader can fill in. Lumin Sign picks the fields up.
- **Watermark** — text such as "Draft", or an image from the vault, faint across every page.
- **Code blocks** — wrap long lines or shrink them to fit, and number the lines.
- **Accessible PDFs** — tagged for screen readers, with image descriptions, the note's language and right-to-left text.
- **Several notes at once** — export a folder or a selection of notes to one PDF each, or to one PDF with all of them.
- **Documents from an index note** — one PDF of a note and the notes it links to, in the order of the links.
- **One long page** — the whole note on a single page, for reading on screen.
- **Presets and note properties** — save options under a name, or let a note set its own with properties such as `pdf_preset`.
- **In your language** — English and Vietnamese, following Obsidian's language setting.
- **Never overwrites** — the PDF is saved next to the note or in your export folder; if the name is taken, a number is added.
- **PDF panel** — every PDF in your vault in one list, with search, filters, **Export again** and an activity log.
- **Upload to Lumin (optional)** — send one PDF or several to your Lumin workspace, personal documents or a Space, only when you choose and after you confirm.

## Installation

### Community plugins (recommended)

Open **Settings → Community plugins → Browse**, search for **PDF Export with Live Preview**, then select **Install** and **Enable**.

### Manual (GitHub releases)

1. Open the [latest release](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/releases/latest).
2. Download `main.js`, `manifest.json` and `styles.css`.
3. Put them in `<your vault>/.obsidian/plugins/pdf-export-live-preview/`.
4. Reload Obsidian, then enable the plugin under **Settings → Community plugins**.

Release files carry [GitHub artifact attestations](https://docs.github.com/en/actions/security-for-github-actions/using-artifact-attestations). To check that a download was built from this repository:

```bash
gh attestation verify main.js -R nhantct-lumin/obsidian-pdf-export-live-preview
```

## Usage

**Export a note.** Open the note and run **Export note to PDF** from the command palette (Ctrl/Cmd+P), or right-click the note and choose **Export to PDF (Advanced)**. Change options on the four tabs on the left (**Page**, **Text**, **Document**, **Header and footer**); the real pages on the right update after a moment. Check the file name, then select **Export**.

**Where the PDF goes.** It's saved next to the note as `<note>.pdf`, or in the **Export folder** from settings. An existing file is never replaced: the new one gets a number (`<note> 2.pdf`). **Open after export** in settings opens each PDF in a new tab. The options you pick are remembered for the next export; the file name is not.

**Insert a page break.** Type `///` on its own line. `/// landscape` starts a new page and turns the pages that follow; `/// portrait` turns them back. To start every level-1 heading on a new page, turn on **New page before each H1**.

**Add a header and footer.** Type text into **Header** and **Footer**, and pick left, centre or right for each. `{{file}}`, `{{date}}`, `{{current}}` and `{{total}}` are filled in. **Page 1 is** chooses whether numbering starts on the first page, after the title page, or after the contents.

**Add a title page and contents.** Turn on **Title page** to start with the note's `title`, `subtitle`, `author` and `date` properties. Turn on **Table of contents** for a page of links to the headings, with page numbers if you like.

**Write a longer document.** Turn on **Number headings** for 1, 1.1, 1.1.1. Turn on **Captions**, then write `Figure: Sales by region {#fig:sales}` on its own line under an image, or `Table: Prices {#tbl:prices}` above or under a table: they print as "Figure 1. Sales by region" and "Table 1. Prices". Write `@fig:sales` in the text for a link that reads "Figure 1". Footnotes (`[^1]`) print at the end of their note, with links both ways. Links to headings (`[[#Budget]]`) and, in a PDF of several notes, links to the other notes jump to that place; other links to notes print as plain text.

**Mark fields to fill in or sign.** Write a field as inline code: `field: signature`, `field: initials`, `field: text`, `field: date` or `field: checkbox`. A number says who fills it in (`field: signature 2` is for the second signer), and words after it name the field (`field: text 2 Company name`). It prints as a blank line, or a box for a checkbox. With **Fillable fields** on, each becomes a PDF form field, and Lumin Sign finds them when you start an agreement with the PDF. More in the [user guide](docs/GUIDE.md#fields-to-fill-in-or-sign).

**Add a logo.** Type the path or name of an image in your vault into **Header image** on the **Header and footer** tab, and pick its side and whether it is on every page or only the first. A larger top margin makes it larger.

**Use your own fonts.** On the **Text** tab, type the name of a font installed on your computer into **Font**, or the path of a font file in the vault, such as `Fonts/Lora-Regular.ttf`. `Lora-Bold.ttf`, `Lora-Italic.ttf` and `Lora-BoldItalic.ttf` in the same folder are used for bold and italic text. A font that isn't installed prints in the style's font. A vault font travels with the vault, so the PDF looks the same on every computer.

**Use your CSS snippets.** At the end of the **Text** tab, turn on the snippets to use in PDFs. All are off to start with, and it doesn't matter whether they are on in Obsidian. The PDF doesn't have your theme, so rules for the note's content work (`.markdown-rendered h2`, `.callout`, variables such as `--h1-color`), and rules for the rest of the app do nothing.

**Add a watermark.** Type text such as `Draft` into **Watermark**, or pick an image from the vault, and set its colour, opacity and angle.

**Save options for later.** Select the save button next to **Preset** and give the options a name, such as "Contract" or "Handout". Pick it again from **Preset** next time; rename or delete presets in settings. A note can also choose its own options with `pdf_` properties (see the [reference](#note-properties-reference)).

**Print on paper.** Select **Print** in the export window. Your system's print window opens with the same pages as the preview; pick a printer there. Nothing is saved in the vault.

**Export a canvas or a base.** Open it and run **Export note to PDF**, or right-click it and choose **Export to PDF (Advanced)**. A canvas prints its cards from top to bottom and left to right, with groups as headings, the notes and images it shows, and a list of its connections at the end. A base prints each view as a table with every result, using the view's filters, sorting and grouping. A base embedded in a note prints in full too. Bases need the Bases core plugin on; the plugin adds a **Print table** view to Bases for this.

**Export part of a note.** Select text in the editor and run **Export selection to PDF**, from the command palette or the editor's right-click menu. The PDF is named `<note> (selection)`.

**Export without the window.** Run **Export note to PDF with last options**. It uses your last options, the note's properties and its name. Give it a hotkey under **Settings → Hotkeys**.

**Export several notes.** Right-click a folder and choose **Export folder to PDF**, or select notes in the file explorer and choose **Export N notes to PDF**. Make one PDF per note (each with its own `pdf_` properties) or one PDF with all of them, in file order, each note on a new page, with a table of contents if you like. You can stop between notes.

**Export an index note.** Run **Export note and linked notes to PDF**, or right-click the note. The PDF has the note and the notes it links to, each once, in the order of the links. Only links in the note's text count, not links inside the linked notes or in properties. The title page, the PDF's details and `{{prop:name}}` come from the index note. Turn off **Start with this note** to leave the index itself out. **Export again** follows the links the note has by then.

**Order a folder.** When a folder has an index note (named after the folder, `index`, `_index` or `README`) that links to its notes, **Export folder to PDF** can follow that order: choose it under **Order**.

**Images.** Images stored in the vault are included. Give one a description for screen readers with `![[chart.png|Sales by region, 2026]]`. Images from the web are left out and shown as `[Image not included]`, because exporting doesn't use the network. To include them, turn on **Images from the web** in settings: the export then downloads them from their sites. Videos and other web content are always left out. To make a PDF lighter, set **Images** in the **Document** tab to **High, for printing** or **Small, for reading on screen**: large images are made smaller, and the images in your vault don't change.

**Add PDFs at the end.** List PDFs from your vault in the note's `pdf_appendix` property, such as `[[Terms.pdf]]`. Their pages are added after the note's, each with a bookmark, in the order listed. The export window's status line says how many were added.

**Two pages per sheet, or a booklet.** In the **Page** tab, set **Pages per sheet**. **Two pages per sheet** puts pages side by side on paper turned sideways. **Booklet** orders the pages so that, printed on both sides (flip on the short edge) and folded in half, they read in order. Links, bookmarks and fillable fields work only with one page per sheet. **Print** in the export window sends two pages per sheet to the printer, but not a booklet or the added PDFs: for those, save the PDF and print it from a PDF viewer.

**Open the PDF panel.** Select the ribbon icon or run **Open panel**. The **Files** tab lists every PDF in the vault, newest activity first. Filter by **All**, **Local**, **Uploaded** or **Exported**, or search by name. Each row says where the file is:

- **Local · <folder>**, or **Local · Exported from <note>**: only in this vault. Main button: **Upload**.
- **Last uploaded on <date>**: a copy was uploaded to Lumin that day, plus **Edited since upload** if the file changed afterwards. Main button: **View** opens that copy.
- **⋯** has the rest: open the PDF, open the note it came from, **Export again**, upload a new version, open the tracking note.

**Export again.** From **⋯**, make a new PDF from the same note with the options it was made with. It's saved next to the old PDF as a new copy. PDFs exported on another device, by an older version or from selected text don't have it.

**Activity.** The panel's **Activity** tab lists exports and uploads, newest first and grouped by day. It's kept on this device only; clear it with the bin icon.

**Upload to Lumin.** Run **Connect account** and paste your Lumin API key; the plugin checks it before saving. Then choose **Upload** in the panel, run **Upload PDF**, or right-click a PDF and choose **Upload to Lumin**. Confirm, and pick **Save to**: workspace documents, personal documents or a Space. After an export, a window also offers to upload the new PDF, or **Not now**.

**Upload several PDFs.** Select the check-list icon above the list, tick the Local PDFs you want (or **Select all**), then **Upload**. One confirmation lists every file, its size, the workspace and where they go. If Lumin refuses one file the others still go, and a notice says what was uploaded and what wasn't.

**Upload a new version.** If you edit a PDF after uploading it, the panel marks it **Edited since upload**. Select the upload icon, or **⋯ → Upload new version**, to upload the current file as a new Lumin document. If the contents didn't actually change, nothing is uploaded.

## Export options reference

The options in the export window, by tab. Your last choices are saved and preselected next time.

### Above the tabs

| Option | Description |
|--------|-------------|
| Preset | Pick a saved set of options, or save the current ones under a name. Up to 20 presets. |
| File name | The name the PDF is saved under, without `.pdf`. The note's name unless you change it; not remembered. |

### Page

| Option | Description |
|--------|-------------|
| Paper size | A4, Letter, Legal, A5 or A3. Default A4. |
| Orientation | Portrait or landscape. Default portrait. |
| Pages per sheet | One page per sheet, two pages per sheet, or a booklet. Default one. |
| One long page | The whole note on one page as wide as the paper, for reading on screen, without page breaks, header, footer or page numbers. A watermark shows once, in the middle. A note longer than about 5 metres gets normal pages, and the window says so. **Print** always uses normal pages. Default off. |
| Margins | Normal, narrow, wide or custom. Default normal. |
| Custom margins | Top, right, bottom and left, 0 to 50 mm. |
| Watermark | Text printed large and faint across every page, such as "Draft". Default none. |
| Watermark image | An image from the vault, printed faint in the middle of every page. |
| Watermark colour | Default black. |
| Watermark opacity | 3 to 60 percent. Default 9. |
| Watermark angle | -90 to 90 degrees; positive rises to the right. Default 35. |

### Text

| Option | Description |
|--------|-------------|
| Style | Clean (sans-serif), formal (serif, for contracts), compact (smaller, tighter), report (serif headings, numbered look) or large print (bigger text, more space). Default clean. |
| Font size | 9 to 18 px. Default 12. |
| Font, Heading font, Code font | Installed fonts by name (several separated by commas are tried in turn), or a TTF, OTF, WOFF or WOFF2 file in the vault, up to 25 MB. Headings follow **Font** in styles with one font. Default as the style. |
| Alignment | As the style, left or justified. |
| Line height | As the style, or 1 to 2 times the font size. |
| Space between paragraphs | As the style, or none to 2 lines. |
| First line indent | For paragraphs that follow another one. Default none. |
| Heading colour | Also for the title page's title and the contents. Default as the style. |
| Callout colours | Types and colours, such as `note: #2f5bd3, recipe: #00aa77`. Default as in Obsidian. |
| Title from file name | Start with the note's name as a heading. Default off. |
| Properties | Leave out the note's properties, print them as a table under the title, or as written (a YAML code block). Links print as their text and lists with commas; `pdf_` settings and empty values are left out. Default leave out. |
| Only these properties | For the table: property names separated by commas, in the order to print them. Empty prints all. Default empty. |
| Long code lines | Wrap onto the next line, or shrink the block's text until they fit. Default wrap. |
| Code line numbers | Number the lines of code blocks. Default off. |
| CSS snippets | One toggle for each snippet in the vault's snippets folder. They come after the built-in styles and before **Custom CSS** from the settings. Default all off. |

### Document

| Option | Description |
|--------|-------------|
| Title page | A first page with the title, subtitle, author and date from the note's properties, without header or footer. Default off. |
| Table of contents | A page of links to the headings, after the title page. Default off. |
| Contents depth | The deepest heading level in the contents, 1 to 6. Default 3. |
| Page numbers in the contents | Takes a little longer, because the PDF is printed twice. Default on. |
| New page before each H1 | Start a new page before every level-1 heading except the first. Default off. |
| Bookmarks | Add a PDF outline from the headings. Default on. |
| Number headings | Put 1, 1.1, 1.1.1 before the headings, in the contents and the bookmarks too. A single title heading at the top gets no number. Default off. |
| Images | Original, high (for printing, up to 2400 pixels on the longest side) or small (for reading on screen, up to 1400 pixels, photos saved as JPEG). Only makes images smaller, never larger. Default original. |
| Captions | A line that starts with `Figure:` or `Table:` (or the word in your language, such as `Hình:` or `Bảng:`) becomes a numbered caption, and `@fig:name` refers to it. Default off. |
| Fillable fields | Turn field marks into form fields that can be filled in or signed. Without this, they print as blank lines. Default off. |

### Header and footer

| Option | Description |
|--------|-------------|
| Header, Header position | Text at the top of every page, on the left, centre or right. Default none, left. |
| Header image, Header image position | An image from the vault at the top of the page, up to 1 MB. It takes up to 60 percent of the top margin. Default none, right. |
| Header image on | Every page except the title page, or the first page only (the title page, when there is one). Default every page. |
| Footer, Footer position | Text at the bottom of every page, on the left, centre or right. Default none, left. |
| Page numbers, Page number position | A toggle and a format. Default on, `Page {{current}} of {{total}}`, right. |
| Page 1 is | The first page, the page after the title page, or the page after the contents. Pages before it show no number and aren't counted in `{{total}}`. Default after the title page. |

The header, footer and page number text can use `{{file}}` (the note's name), `{{date}}`, `{{current}}` and `{{total}}`, and `{{prop:name}}` for any of the note's properties, such as `{{prop:client}}` or `{{prop:version}}`. A property the note doesn't have prints nothing.

## Note properties reference

A note can carry its own export options. They're applied when that note is exported, on top of the options from your last export. While a note has any of them, changes you make in the export window aren't remembered. A value that isn't valid is ignored.

| Property | Value |
|----------|-------|
| `pdf_preset` | The name of a saved preset. The other properties below are applied after it |
| `pdf_page_size` | `A4`, `Letter`, `Legal`, `A5` or `A3` |
| `pdf_landscape` | `true` or `false` |
| `pdf_margins` | `normal`, `narrow`, `wide`, one number in mm for every side, or a list of four: top, right, bottom, left |
| `pdf_style` | `clean`, `formal`, `compact`, `report` or `large` |
| `pdf_font_size` | 9 to 18 |
| `pdf_header`, `pdf_footer` | Text. Leave the value as `""` for none |
| `pdf_page_numbers` | `true` or `false` |
| `pdf_watermark` | Text, such as `Draft` |
| `pdf_title` | `true` to start the PDF with the file name as a heading |
| `pdf_hide_properties` | `false` to print the properties |
| `pdf_properties` | `hide`, `table` or `yaml`, or the names of the properties to print as a table, such as `client, due date` or a list |
| `pdf_break_before_h1` | `true` to start a new page before each level-1 heading |
| `pdf_bookmarks` | `true` or `false` |
| `pdf_title_page` | `true` to start with a title page |
| `pdf_toc` | `true` to add a table of contents |
| `pdf_toc_depth` | 1 to 6: the deepest heading level in the contents |
| `pdf_toc_page_numbers` | `false` for a contents page without page numbers |
| `pdf_page_numbers_from` | `first`, `title page` or `contents`: which page is page 1 |
| `pdf_watermark_color` | A colour such as `#c00000` |
| `pdf_watermark_opacity` | 3 to 60 (percent) |
| `pdf_watermark_angle` | -90 to 90 (degrees) |
| `pdf_watermark_image` | An image in the vault, such as `Assets/logo.png` or `[[logo.png]]` |
| `pdf_code` | `wrap` or `shrink` |
| `pdf_code_line_numbers` | `true` or `false` |
| `pdf_form_fields` | `true` or `false` |
| `pdf_heading_numbers` | `true` or `false` |
| `pdf_captions` | `true` or `false` |
| `pdf_images` | `original`, `print` or `screen` |
| `pdf_long_page` | `true` for one long page |
| `pdf_font`, `pdf_heading_font`, `pdf_code_font` | A font name such as `Inter`, or a font file in the vault such as `[[Lora-Regular.ttf]]` |
| `pdf_text_align` | `style`, `left` or `justify` |
| `pdf_line_height` | 1 to 3, such as `1.5` |
| `pdf_paragraph_spacing` | 0 to 3 (times the font size) |
| `pdf_paragraph_indent` | 0 to 5 (times the font size) |
| `pdf_heading_color` | A colour such as `"#1a5fb4"`, in quotes |
| `pdf_callout_colors` | Types and colours, such as `"note #2f5bd3, tip #00aa77"`, in quotes |
| `pdf_css_snippets` | A snippet's name, or a list. An empty list for none |
| `pdf_header_image` | An image in the vault, such as `[[logo.png]]` |
| `pdf_header_image_position` | `left`, `center` or `right` |
| `pdf_header_image_pages` | `all` or `first` |
| `pdf_layout` | `single`, `two-up` or `booklet` |
| `pdf_appendix` | A PDF in the vault, such as `[[Terms.pdf]]`, or a list of them, added after the note's pages |

The export also reads `title`, `subtitle`, `author` and `date` for the title page, `author`, `description` and `tags` for the PDF's details, and `lang` for its language.

## Settings reference

Open **Settings → PDF Export with Live Preview**.

### Account

| Setting | Description |
|---------|-------------|
| Connection | Connect or disconnect your Lumin API key, and test the connection. The key is kept in Obsidian's secret storage on this device. |
| Server | Production (`api.luminpdf.com`) or Sandbox (`api-sandbox.luminpdf.com`). Use the sandbox only with a sandbox API key, for testing. |

### Export to PDF

| Setting | Description |
|---------|-------------|
| Export folder | Where exported PDFs are saved. Leave empty to save each PDF next to its note. The folder is created when needed. |
| Open after export | Open the PDF in a new tab as soon as it's saved. |
| Images from the web | Include images that a note links from the web, downloaded from their sites when you export. Default off: the export uses only your vault. |
| Presets | Rename or delete your saved presets. Add one with the save button next to **Preset** in the export window. |
| Custom CSS | Added to every exported PDF after the built-in styles. The note is inside `.lumin-export`. Nothing can be loaded from the web or from files. |

### Uploads

| Setting | Description |
|---------|-------------|
| Default upload location | Workspace documents, personal documents or a Space. Preselected when you upload; you can pick another place in the confirmation. Use the refresh button to load your Spaces. |
| Confirm before uploading | Ask before uploading a file. Default on. Exports, new versions and files uploaded before always ask. |
| Ask to upload after export | Offer to upload each new PDF to Lumin. When off, the PDF is saved and nothing is asked. Default on. |

### Files

| Setting | Description |
|---------|-------------|
| Tracking folder | Where a tracking note for each uploaded PDF is kept, with a `README.md` that explains them. Default `Lumin/Tracking`. |

## Commands

| Command | Does |
|---------|------|
| Export note to PDF | Open the export window for the active note (desktop only) |
| Export note and linked notes to PDF | Make one PDF of the active note and the notes it links to (desktop only) |
| Export selection to PDF | Open the export window for the selected text (desktop only) |
| Export note to PDF with last options | Export the active note without the window (desktop only) |
| Open panel | Show the PDF panel |
| Upload PDF | Upload the active PDF to Lumin |
| Open document on the web | Open the uploaded copy in Lumin |
| Connect account / Disconnect account | Save or remove your Lumin API key |

Right-clicking a note offers **Export to PDF (Advanced)**, a folder **Export folder to PDF**, selected text **Export selection to PDF**, and a PDF **Upload to Lumin**. No command has a default hotkey; set your own under **Settings → Hotkeys**.

## FAQ

### Do I need a Lumin account?

No. Export to PDF and the PDF panel work without an account. Only uploading needs one.

### Are the PDFs accessible?

Yes. Every PDF is tagged: screen readers read its headings, lists, tables and links in order, and the language comes from the note's `lang` property. An image is described by its file name unless you give it a description, such as `![[chart.png|Sales by region, 2026]]`. A Mermaid diagram is read as one image; describe it with `accTitle: Order flow` inside the diagram. Screen readers don't read math out.

Right-to-left text (Arabic, Hebrew, Persian) is aligned to the right, with list markers and quote bars on the right. Chinese, Japanese, Korean and emoji print with your system's fonts.

### How large can an export be?

Long notes and many notes are fine: a 500-page note or 200 notes in one PDF take a few seconds. Images take the memory, so an image over 50 MB, or images past 250 MB in one export, are left out with a note in their place, and the export window says how many. It also tells you when the PDF is over the 20 MB upload limit on free Lumin plans.

### Does it work on my phone or tablet?

The PDF panel and uploading do, for files up to 50 MB. Exporting needs the desktop app; on a phone, **Export note to PDF** says so.

### Does an edit on one side sync to the other?

No. Uploading makes a one-time copy in Lumin. Lumin doesn't let plugins download or replace a document, so edits you make in Lumin don't come back to the vault, and edits to the vault PDF don't reach Lumin. Use **Upload new version** to send the current file as a new document; the earlier one stays in Lumin until you delete it there.

### Is anything uploaded in the background?

No. A file is uploaded only when you choose **Upload** and confirm. There is no background sync, and your originals are never overwritten.

### Why are there notes in `Lumin/Tracking/`?

Lumin doesn't let plugins list your documents, so the plugin keeps one small note per uploaded PDF to remember which files are in Lumin. The notes stay readable if you remove the plugin. Renaming or moving a PDF updates its note. Deleting a note makes its PDF show as Local again; nothing is deleted in Lumin. If you then upload the PDF again, the confirmation warns that this creates a second copy.

<details>
<summary>Tracking note properties</summary>

| Property | Meaning |
|----------|---------|
| `lumin_source` | Link to the original PDF |
| `lumin_status` | `shared` |
| `lumin_api_status` | The raw status from Lumin |
| `lumin_document_id`, `lumin_workspace_id` | Lumin identifiers |
| `lumin_uploaded_at` | When the file was last uploaded (shown as **Last uploaded on …**) |
| `lumin_location` | Where it was saved in Lumin (workspace, personal documents or a Space) |
| `lumin_url` | Link to open it on the web |
| `lumin_updated` | Last update by the plugin |
| `lumin_source_missing` | `true` if you deleted the original PDF |

</details>

### Where do I get an API key?

In Lumin, under **Settings → Developer settings → API keys**. Only workspace owners can create them.

### Something went wrong. What does this message mean?

See [Troubleshooting](docs/TROUBLESHOOTING.md) for the messages you might see while exporting, uploading or changing settings.

## Disclosures

- **Account.** Export to PDF and the panel work without an account. Uploading needs a Lumin account and an API key. API keys are created in Lumin under **Settings → Developer settings → API keys**, and only workspace owners can create them.
- **Payment.** The plugin is free. Lumin has free and paid plans. Upload size limits depend on your Lumin plan: 20 MB on free plans, 200 MB on paid plans. From a phone or tablet the plugin uploads files up to 50 MB; larger ones upload from a computer.
- **Network use.** Export to PDF doesn't use the network, unless you turn on **Images from the web** in settings: then exporting a note downloads the web images it shows, from the sites they are on, and nothing else. Apart from that, the plugin talks only to Lumin, and only when you connect or upload:

  | Host | Why |
  |------|-----|
  | `api.luminpdf.com` | Check your API key and workspace, list your Spaces, upload documents. |
  | `api-sandbox.luminpdf.com` | The same, only if you switch **Server** to *Sandbox* in settings (for testing). |

- **Which files are sent to Lumin, and when** (a copy is uploaded; the file in your vault stays as it is):
  - **Upload**: the one PDF you picked, after you confirm. You can turn this confirmation off in settings, except after an export, for a new version, and for a file that was uploaded before.
  - **Upload several**: the PDFs you ticked, after one confirmation that lists them all. This confirmation can't be turned off.
  - **Never sent**: your notes, tracking notes, other files and vault structure.
- **File list.** To show every PDF in one panel, the plugin reads the list of files in your vault (names, sizes and dates) and keeps the PDFs. This stays on your device. It doesn't read the contents of your notes, and the list is never sent anywhere. Which note each exported PDF came from, and the options used, are kept in the plugin's `data.json` on this device, never in the PDF.
- **No telemetry.** The plugin collects no usage data and does not update itself.
- **Your API key** is stored in Obsidian's secret storage on this device. It is never written to your vault or to the plugin's `data.json`. **Disconnect account** removes it.

## Limitations

- Export to PDF works in the desktop app only. The panel and uploading also work on mobile, for files up to 50 MB.
- Images from the web are included only when you turn on **Images from the web**. Videos and other web content are never included.
- Uploading works on PDF files. Export a note first to upload it.
- In the tagged PDF, screen readers don't read math out, and flag emoji show as letters on Windows, which has no flag emoji.
- The panel shows as uploaded only the PDFs uploaded through this plugin, because Lumin doesn't let plugins list your documents.

## Contributing

Bug reports and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems privately, as [SECURITY.md](SECURITY.md) describes. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE)
