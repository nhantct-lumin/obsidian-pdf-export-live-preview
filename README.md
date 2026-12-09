# PDF Export with Live Preview

Turn any note into a clean, print-ready PDF while you watch the real pages update. Choose paper size, margins, style, headers, footers, page breaks and bookmarks, then keep every PDF in your vault in one panel. When you want to share or sign a PDF, upload it to [Lumin](https://www.luminpdf.com) in one step.

- **Export to PDF with a live preview**: see the actual pages as you change options. Runs on your device and sends nothing.
- **Page setup**: A4, Letter, Legal, A5 or A3, portrait or landscape, with normal, narrow, wide or your own margins. Single pages can be turned with `/// landscape`.
- **Styles**: clean, formal serif (good for contracts), compact, report or large print, with your choice of font size, plus your own CSS.
- **Page breaks, header, footer and page numbers**: `///` for a new page; your text on the left, in the centre or on the right, with `{{file}}`, `{{date}}`, `{{current}}` and `{{total}}` filled in.
- **Longer documents**: a title page, a table of contents and PDF bookmarks built from your headings.
- **Watermark**: text such as "Draft" across every page.
- **Several notes at once**: export a folder or a selection to one PDF per note, or to one PDF with all of them.
- **Presets and note properties**: save your options under a name, or let a note set its own with properties such as `pdf_preset`.
- **PDF panel**: every PDF in your vault in one list, with search and filters.
- **Upload to Lumin (optional)**: send a PDF to your Lumin workspace, personal documents or a Space, only when you choose and after you confirm.

**New here?** The [user guide](docs/GUIDE.md) walks through each task, and [Troubleshooting](docs/TROUBLESHOOTING.md) explains the messages you might see.

## Export to PDF

Desktop only. Run **Export note to PDF** from the command palette, or right-click a note and choose **Export to PDF (Advanced)**.

| Option | Choices |
|--------|---------|
| **Live preview** | The real pages on the right, updated as you change options. Zoom, fit to the width or the page, and jump to a page |
| **Page** | Paper size (A4, Letter, Legal, A5, A3), portrait or landscape, margins (normal, narrow, wide, or custom in mm) |
| **Text** | Five styles (clean, formal serif, compact, report, large print), font size, title from the file name, show or hide properties |
| **Document** | A title page from the note's `title`, `subtitle`, `author` and `date` properties, a table of contents with links and page numbers, a new page before every level-1 heading, bookmarks |
| **Page breaks** | Type `///` on its own line. `/// landscape` turns the pages that follow, `/// portrait` turns them back |
| **Fields to fill in** | Inline code such as `field: signature 2` prints a blank line to sign or write on. With **Fillable fields** on, the PDF gets a form field there that any PDF reader can fill in |
| **Header and footer** | Your own text and page numbers, each on the left, in the centre or on the right. `{{file}}`, `{{date}}`, `{{current}}` and `{{total}}` are filled in. Page 1 can be the first page, the page after the title page, or the page after the contents |
| **Watermark** | Text such as "Draft" printed large and faint across every page, in the colour, opacity and angle you pick, or an image from the vault |
| **Code** | Wrap long lines or shrink them to fit, and number the lines |
| **PDF details** | Author, subject and keywords from the note's `author`, `description` and `tags` properties; the language from `lang` |
| **File name** | The name the PDF is saved under (the note's name unless you change it) |
| **Presets** | Save the options under a name ("Contract", "Handout") and pick them again later; rename or delete them in settings |
| **Custom CSS** | Your own CSS for every exported PDF, set in the plugin settings |

The PDF is saved next to the note as `<note>.pdf` (or `<note> 2.pdf`; nothing is overwritten). To keep all exports in one place, set **Export folder** in the plugin settings; **Open after export** opens each PDF in a new tab. The options you pick are remembered for the next export; the file name is not.

To export part of a note, select it in the editor and run **Export selection to PDF** from the command palette or the editor's right-click menu. The same window opens, with the note's options and properties; the PDF is named "<note> (selection)".

To export without the window, run **Export note to PDF with last options** (give it a hotkey under **Settings → Hotkeys**). It uses the options from your last export, the note's name and the export folder.

To export several notes, right-click a folder and choose **Export folder to PDF**, or select notes in the file explorer and choose **Export N notes to PDF**. Make one PDF per note (each with its own `pdf_` properties) or one PDF with all of them, in file order, each note on a new page, with a table of contents if you like. You can stop between notes.

#### Options in a note's properties

A note can carry its own export options. They are applied when that note is exported, on top of the options from your last export. While a note has any of them, changes you make in the export window are not remembered.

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
| `pdf_hide_properties` | `false` to print the properties as a code block |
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

A value that isn't valid is ignored.

Images stored in the vault are included. Images from the web are left out (shown as `[Image not included]`), because exporting doesn't use the network.

After the export, a window asks whether to upload the PDF to Lumin now, or **Not now**. **Don't show this again** stops asking; turn it back on with **Ask to upload after export** in settings. Exporting works without a Lumin account.

### Fields to fill in or sign

Write a field as inline code, with backticks: `field: signature`, `field: initials`, `field: text`, `field: date` or `field: checkbox`. It prints as a blank line, or a box for a checkbox. A number after the type says who fills it in (`field: signature 2` is for the second signer), and words after that name the field (`field: text 2 Company name`).

Turn on **Fillable fields** on the **Document** tab, or set `pdf_form_fields: true` in the note, and each line becomes a form field in the PDF. Lumin Sign finds these fields when you start an agreement with the PDF, so you only add the signers there. More in the [user guide](docs/GUIDE.md#fields-to-fill-in-or-sign).

### Accessible PDFs

Every PDF is tagged: screen readers read its headings, lists, tables and links in order, and the language comes from the note's `lang` property. An image is described by its file name unless you give it a description: `![[chart.png|Sales by region, 2026]]`. A Mermaid diagram is read as one image; give it a description with `accTitle: Order flow` inside the diagram. Screen readers don't read math out.

Right-to-left text (Arabic, Hebrew, Persian) is aligned to the right, with list markers and quote bars on the right. Chinese, Japanese, Korean and emoji print with your system's fonts.

### Large exports

Long notes and many notes are fine: a 500-page note or 200 notes in one PDF take a few seconds. Images take the memory, so an image over 50 MB, or images past 250 MB in one export, are left out with a note in their place, and the export window says how many. It also tells you when the PDF is over the 20 MB upload limit on free Lumin plans.

## PDF panel

Open it from the ribbon icon or with **Open panel**. It has two tabs.

**Files**: every PDF in your vault in one list, newest activity first. Filter by **All**, **Local**, **Uploaded** or **Exported** (PDFs this plugin exported on this device), or search by name.

- **Local · <folder>**, or **Local · Exported from <note>** for a PDF the plugin made: only in this vault. Main button: **Upload**.
- **Last uploaded on <date>**: a copy was uploaded to Lumin on that date, plus **Edited since upload** if the file changed afterwards. Main button: **View** opens that copy; hover it to see which upload it is. Notes from older versions may show just **Uploaded** when the date wasn't recorded.
- **⋯** has the rest: open the PDF, open the note it was exported from, **Export again**, upload a new version, open the tracking note.

**Export again** makes a new PDF from the same note with the options it was made with (the note's current `pdf_` properties still apply), saved next to the old PDF as a new copy. The plugin remembers which note each PDF came from in its own data on this device, not in the PDF; PDFs exported on another device or by an older version of the plugin don't have it. A PDF exported from selected text has no **Export again**.

**Upload several PDFs**: select the check-list icon above the list, tick the Local PDFs you want (or **Select all**), then **Upload**. One confirmation lists every file and its size, the workspace and where they go; it is always shown. If Lumin refuses one file the others still go, and a notice at the end says what was uploaded and what wasn't.

Hover a label for details. Uploaded documents whose local file was deleted stay in the list, struck through.

**Activity**: what the plugin did, newest first and grouped by day: exports and uploads (and where to). It's kept on this device only; clear it with the bin icon.

## Upload to Lumin

Uploading is optional and needs a Lumin account. It's the only feature that uses the network.

1. Run **Connect account** and paste your Lumin API key. The plugin checks the key before saving it.
2. Choose **Upload** in the panel, run **Upload PDF**, or right-click a PDF and choose **Upload to Lumin**.
3. Confirm. The confirmation shows the file, its size and where it goes (**Save to**: workspace documents, personal documents or a Space).

A file is uploaded only when you choose **Upload** and confirm. There is no background sync and no background uploading. Your originals are never overwritten.

### Does an edit on one side sync to the other?

No. Uploading makes a one-time copy in Lumin. Lumin doesn't let plugins download or replace a document, so edits you make in Lumin don't come back to the vault, and edits to the vault PDF after uploading don't reach Lumin.

If you edit a PDF after uploading it, the panel marks it **Edited since upload**. Select the upload icon (or **⋯ → Upload new version**) to upload the current file as a new Lumin document; the panel then links to the new one, and the earlier document stays in Lumin until you delete it there. If the file's contents didn't actually change, nothing is uploaded.

### Tracking notes

The plugin keeps one small note per uploaded PDF in the tracking folder (default `Lumin/Tracking/`), plus a `README.md` that explains them. The notes are how the plugin remembers which PDFs are in Lumin, since Lumin doesn't let plugins list your documents.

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

The notes stay readable if you remove the plugin. Renaming or moving a PDF updates its note. Deleting a note makes its PDF show as Local again; nothing is deleted in Lumin. If you then upload the PDF again, the confirmation warns that it was uploaded before, because that creates a second copy in Lumin.

## Disclosures

- **Account.** Export to PDF and the panel work without an account. Uploading needs a Lumin account and an API key. API keys are created in Lumin under **Settings → Developer settings → API keys**, and only workspace owners can create them.
- **Payment.** The plugin is free. Lumin has free and paid plans. Upload size limits depend on your Lumin plan: 20 MB on free plans, 200 MB on paid plans. From a phone or tablet the plugin uploads files up to 50 MB; larger ones upload from a computer.
- **Network use.** Export to PDF never uses the network. The plugin talks only to Lumin, and only when you connect or upload:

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

## Commands

| Command | Does |
|---------|------|
| Export note to PDF | Open the export window for the active note (desktop only) |
| Export selection to PDF | Open the export window for the selected text (desktop only) |
| Export note to PDF with last options | Export the active note without the window (desktop only) |
| Open panel | Show the PDF panel |
| Upload PDF | Upload the active PDF to Lumin |
| Open document on the web | Open the uploaded copy in Lumin |
| Connect account / Disconnect account | Save or remove your Lumin API key |

Right-clicking a note offers **Export to PDF (Advanced)**, a folder **Export folder to PDF**, selected text **Export selection to PDF**, and a PDF **Upload to Lumin**.

## Limitations

- Export to PDF works in the desktop app only. The panel and uploading also work on mobile, for files up to 50 MB.
- Uploading works on PDF files. Export a note first to upload it.
- In the tagged PDF, screen readers don't read math out, and flag emoji show as letters on Windows, which has no flag emoji.
- The panel shows as uploaded only the PDFs uploaded through this plugin, because Lumin doesn't let plugins list your documents.

## Contributing

Bug reports and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems privately, as [SECURITY.md](SECURITY.md) describes.

## License

[MIT](LICENSE)
