# Stable formats

What this plugin reads and writes that people and other tools rely on. From 1.0.0, a name or meaning listed here only changes in a major version, or with a migration that keeps old notes and settings working. `test/formats.test.ts` fails when one of them changes, so the change is a choice and not an accident.

## Settings (`data.json`)

`.obsidian/plugins/pdf-export-live-preview/data.json`. No secrets: the API key is in Obsidian's secret storage as `lumin-api-key`.

| Field | Since | What it holds |
|-------|-------|---------------|
| `dataVersion` | 1.0.0 | The format version, now `1`. Data without it is from 0.1.0–0.8.x and counts as `0` |
| `environment` | 0.1.0 | `production` or `sandbox` |
| `trackingFolder`, `signedFolder` | 0.1.0 | Folders for tracking notes and signed copies |
| `pollMinutes` | 0.1.0 | Minutes between status checks |
| `confirmShareUploads` | 0.1.0 | Ask before an upload |
| `uploadLocation`, `defaultSpace`, `workspace` | 0.1.0 | Where uploads go, and the connected workspace (name and ID only) |
| `askUploadAfterExport` | 0.2.0 | Offer an upload after an export |
| `exportFolder`, `openAfterExport` | 0.3.0 | Where PDFs are saved, and whether they open |
| `webImages` | 1.5.0 | Whether exports may show images from the web (off by default) |
| `exportOptions` | 0.1.0 | The last export options. Fields were added in 0.2.0, 0.3.0, 0.4.0, 0.6.0, 1.1.0, 1.3.0, 1.5.0, 1.6.0, 1.7.0 and 1.8.0; a missing one takes its default |
| `exportCss` | 0.3.0 | Custom CSS, up to 20,000 characters |
| `exportPresets` | 0.3.0 | Up to 20 presets: `{ name, options }` |
| `activity` | 0.1.0 | The Activity log, up to 200 entries: `{ at, kind, path, detail? }`. Never holds signer details |
| `exports` | 0.7.0 | Which notes each exported PDF came from, up to 200: `{ pdf, notes, options, name, at, selection?, headingPerNote?, index?, withIndex? }`, with only the options that differ from the defaults. `index` and `withIndex` (1.7.0): the index note it was made from, and whether that note is in the PDF |

**Migrations.** `migrateSettings` in `src/settings.ts` brings older data up to `SETTINGS_VERSION`, one step at a time. A field that is renamed, removed or changes meaning needs a new version and a step; a new field with a default doesn't. Each step must also accept data that already has the newer fields, because a downgrade followed by an upgrade produces it.

**Downgrades.** From 1.0.0 on, a version reads the fields it knows and keeps the others as they are when it saves, so going back a version and forward again loses nothing it didn't understand. Versions before 1.0.0 drop fields they don't know; 1.0.0 adds only `dataVersion`, so going back to 0.8.0 loses nothing today.

## Note properties read by the export

| Property | Used for |
|----------|----------|
| `title`, `subtitle`, `author` (or `authors`), `date` | The title page |
| `author`/`authors`, `description`/`subject`/`summary`, `keywords`/`tags`, `lang`/`language` | The PDF's details; the first one present wins |
| `pdf_preset` | A preset by name, before the other `pdf_` properties |
| `pdf_page_size`, `pdf_landscape`, `pdf_margins`, `pdf_style`, `pdf_font_size` | Page and text |
| `pdf_header`, `pdf_footer`, `pdf_page_numbers`, `pdf_page_numbers_from` | Header and footer |
| `pdf_title`, `pdf_hide_properties`, `pdf_break_before_h1`, `pdf_bookmarks` | Document |
| `pdf_properties` | 1.6.0: how the note's properties print: `hide`, `table`, `yaml`, or the names to list in the table |
| `pdf_title_page`, `pdf_toc`, `pdf_toc_depth`, `pdf_toc_page_numbers` | Title page and contents |
| `pdf_watermark`, `pdf_watermark_color`, `pdf_watermark_opacity`, `pdf_watermark_angle`, `pdf_watermark_image` | Watermark |
| `pdf_code`, `pdf_code_line_numbers` | Code blocks |
| `pdf_form_fields` | Fillable fields |
| `pdf_heading_numbers`, `pdf_captions` | Numbered headings; captions and references |
| `pdf_images`, `pdf_layout` | Image size; pages per sheet |
| `pdf_long_page` | 1.7.0: the whole note on one long page |
| `pdf_font`, `pdf_heading_font`, `pdf_code_font` | 1.8.0: fonts, by name or as a file in the vault |
| `pdf_text_align`, `pdf_line_height`, `pdf_paragraph_spacing`, `pdf_paragraph_indent` | 1.8.0: paragraphs |
| `pdf_heading_color`, `pdf_callout_colors` | 1.8.0: colours |
| `pdf_css_snippets` | 1.8.0: CSS snippets from Obsidian's snippets folder, by name |
| `pdf_header_image`, `pdf_header_image_position`, `pdf_header_image_pages` | 1.8.0: an image in the header |
| `pdf_appendix` | PDFs from the vault added after the note's pages: a link or a list of links |

The values each `pdf_` property accepts are in the README ("Options in a note's properties").

## In the note's text

| Syntax | Meaning |
|--------|---------|
| `///` on its own line | A page break. `/// landscape` and `/// portrait` turn the pages that follow |
| `{{file}}`, `{{title}}`, `{{date}}`, `{{current}}`, `{{total}}` | Filled in in the header, footer and page number text |
| `{{prop:name}}` | 1.6.0: the note's property `name` (any case), in the header, footer and page number text. Empty when the note doesn't have it |
| `![[image.png\|Description]]` | The image's description in the tagged PDF |
| `` `field: signature 2` `` (inline code) | A field to fill in: `signature`, `initials`, `text`, `date` or `checkbox`, then the signer's number (1 when left out, up to 20) and an optional label. Printed as a blank line, or a box for a checkbox; with **Fillable fields** on, also a PDF form field |
| `Figure: Text {#fig:name}`, `Table: Text {#tbl:name}` on their own line | With **Captions** on: a numbered caption. The label in `{#…}` is optional. The line's word decides figure or table; these words work too: Hình, Abbildung, Figura, Figuur, Figur, Рисунок, 図, 图; Bảng, Tabelle, Tabla, Tableau, Tabella, Tabela, Tabel, Таблица, 表 |
| `@fig:name`, `@tbl:name` | With **Captions** on: a link reading "Figure 2" or "Table 1" |

## Tracking notes

One Markdown note per uploaded PDF in the tracking folder, tagged `lumin`, with a `README.md` the plugin never overwrites. Properties, written only through `src/shared/frontmatter.ts`:

`lumin_source`, `lumin_source_missing`, `lumin_document_id`, `lumin_workspace_id`, `lumin_signature_request_id`, `lumin_status`, `lumin_api_status`, `lumin_updated`, `lumin_url`, `lumin_request_url`, `lumin_signed_copy`, `lumin_expires`, `lumin_title`, `lumin_location`, `lumin_uploaded_size`, `lumin_uploaded_modified`, `lumin_uploaded_sha256`, `lumin_uploaded_at`.

What the main properties mean: the README, under "Tracking notes". `lumin_url` opens the uploaded document and `lumin_request_url` the signature request; the second is written only once a request was sent. A request sent from a file that was never uploaded has no document, so its note has only `lumin_request_url`. `lumin_uploaded_size`, `lumin_uploaded_modified` and `lumin_uploaded_sha256` record the uploaded file, so the panel can tell when it was edited since.

## Command IDs

Hotkeys are saved against these IDs, so they don't change. Obsidian adds the plugin ID in front (`pdf-export-live-preview:`).

`open-panel`, `export-to-pdf`, `export-linked-to-pdf` (1.7.0), `export-selection-to-pdf`, `export-to-pdf-last-options`, `connect-account`, `disconnect-account`, `share-to-workspace`, `open-in-lumin`, `send-for-signature`, `cancel-signature-request`, `refresh-status`, `download-signed-copy`.

The signing commands exist only while signing is switched on (it is off in this version), and keep their IDs for when it is.

## Plugin ID and view type

The plugin ID is `pdf-export-live-preview` and the panel's view type is `lumin-panel`.
