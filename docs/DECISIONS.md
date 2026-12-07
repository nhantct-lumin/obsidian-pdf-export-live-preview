# Decision log

Each entry records a choice that the code alone doesn't explain, especially where research disagreed with the original brief.

**Rules**
- The two-zone model (PRD §4) and the technical invariants (PRD §7.1) are fixed product decisions. No entry here changes them.
- Statuses: **Accepted** (in effect), **Needs owner** (in effect but a human should confirm), **Proposed**, **Superseded by D-xx**.
- Add new entries at the end with the next ID. Don't renumber. To reverse a decision, add a new entry and mark the old one superseded.

**Next ID: D-45**

## Index

| ID | Decision | Status |
|----|----------|--------|
| [D-01](#d-01) | API key auth first, OAuth later | Needs owner |
| [D-02](#d-02) | `X-API-Key` header, not `Authorization: API-key` | Accepted |
| [D-03](#d-03) | Plugin-owned secret ID; disconnect writes empty | Accepted |
| [D-04](#d-04) | Sending re-sends the file; Local → upload + send with one confirmation | Needs owner |
| [D-05](#d-05) | Status mapping, `failed` added, `expired` derived | Accepted |
| [D-06](#d-06) | Corrected endpoint paths | Accepted |
| [D-07](#d-07) | "Message" maps to the email heading | Needs owner |
| [D-08](#d-08) | Shared tab lists plugin-uploaded documents only | Accepted |
| [D-09](#d-09) | Multipart nested fields in bracket notation | Accepted, unverified |
| [D-10](#d-10) | Signed copy download path and naming | Accepted |
| [D-11](#d-11) | Mobile enabled (`isDesktopOnly: false`) | Needs owner |
| [D-12](#d-12) | Server (production/sandbox) is a setting | Accepted |
| [D-13](#d-13) | Plugin identity `lumin` / `Lumin`, minAppVersion 1.11.4 | Accepted |
| [D-14](#d-14) | Command named "Open document on the web" | Accepted |
| [D-15](#d-15) | Unminified bundle | Accepted |
| [D-16](#d-16) | Declarative settings with fallback | Accepted |
| [D-17](#d-17) | Copyright holder and author "Lumin" | Superseded by D-30 |
| [D-18](#d-18) | Integration test against a production test account | Accepted |
| [D-19](#d-19) | Gate enforcement through single-use tickets | Accepted |
| [D-20](#d-20) | Local zone talks to the vault through `VaultPort` | Accepted |

---

<a id="d-01"></a>
## D-01 · API key auth first, OAuth later

- **Date:** 2026-11-30 · **Status:** Needs owner
- **Context:** The brief assumed API keys. Lumin also offers OAuth 2.0 (PKCE for public clients), but public clients get no refresh token, so users would re-authorize every hour. The docs also don't say whether users in other workspaces can authorize an app registered in Lumin's workspace. API keys can only be created by **workspace owners**.
- **Decision:** v0.1 uses API keys. Credentials sit behind `LuminClient`'s `apiKey()` provider, so OAuth can be added without touching callers.
- **Consequences:** Members and admins can't use the plugin yet.
- **Owner question:** Can Lumin provide a public OAuth app with an `obsidian://` redirect that any Lumin user can authorize, and allow refresh tokens? (PRD Q1)

<a id="d-02"></a>
## D-02 · `X-API-Key` header

- **Date:** 2026-11-30 · **Status:** Accepted
- **Context:** The docs show both `X-API-KEY` and `Authorization: API-key <key>`. Tested with a fake key on both hosts: `X-API-Key` → `invalid_credentials` (recognized), Basic → recognized, `Authorization: API-key` → `missing_credentials` (**not** recognized).
- **Decision:** Send `X-API-Key`.
- **Consequences:** The API reference page should be corrected (PRD Q3).

<a id="d-03"></a>
## D-03 · Key storage and disconnect

- **Date:** 2026-11-30 · **Status:** Accepted
- **Context:** SecretStorage is shared across plugins and has no delete method. The recommended `SecretComponent` stores a reference to a user-chosen secret in `data.json`. Disconnecting would then either leave the key behind or wipe a secret other plugins use.
- **Decision:** The key is stored under the fixed ID `lumin-api-key`, entered through a password field in our own Connect modal, and saved only after the API accepts it. Disconnect writes `''`, and an empty value means "not connected". `data.json` holds no key and no secret reference.
- **Consequences:** Users can't pick a shared secret from SecretStorage. That's acceptable for a single-purpose key.

<a id="d-04"></a>
## D-04 · Sending for signature re-sends the file

- **Date:** 2026-11-30 · **Status:** Needs owner
- **Context:** `POST /signature_request/send` accepts only file bytes or public URLs, not a workspace `document_id`. The two-zone model says a document being signed is in Shared.
- **Decision:** For a **Local** file, after **one** confirmation: (1) `POST /documents` creates the tracking note as `shared`, then (2) `POST /signature_request/send` sends the same bytes and the state becomes `signing`. The confirmation states both steps. If (2) fails, the document stays `shared` and can be retried. For an already-**Shared** file only (2) runs, and the recipients are still confirmed. The gate ticket for a Local send allows exactly one upload and one send.
- **Consequences:** The file leaves the device twice for a Local send, and re-sending a Shared document uploads its bytes again.
- **Owner question:** Can the API accept `document_id`, or confirm that requests appear in the workspace? (PRD Q2)

<a id="d-05"></a>
## D-05 · Status mapping

- **Date:** 2026-11-30 · **Status:** Accepted
- **Context:** The API statuses are `WAITING_FOR_PROCESSING`, `NEED_TO_SIGN`, `WAITING_FOR_OTHERS`, `APPROVED`, `REJECTED`, `FAILED`, `CANCELLED`. There is no `EXPIRED`. The brief listed `expired` but not `failed`.

| API | Plugin state |
|-----|--------------|
| (no tracking note) | `local` |
| uploaded, no request | `shared` |
| `WAITING_FOR_PROCESSING`, `NEED_TO_SIGN`, `WAITING_FOR_OTHERS` | `signing` |
| `APPROVED` | `signed` |
| `REJECTED` | `rejected` |
| `CANCELLED` | `canceled` |
| `FAILED` | `failed` (added) |
| pending and `expires_at` ≤ now | `expired` (derived) |
| unknown value | `signing` (keep polling) |

- **Decision:** As in the table. The raw value is stored in `lumin_api_status` so the mapping can be audited.
- **Consequences:** `expired` can change again if the due date is extended in Lumin, so it stays refreshable.

<a id="d-06"></a>
## D-06 · Corrected endpoint paths

- **Date:** 2026-11-30 · **Status:** Accepted
- **Decision:** Upload is `POST /documents` (the brief said `/documents/upload`). Workspace info is `GET /workspaces/info`. The deprecated `/signature_request/files/...` endpoints (removed 2026-05-27) are not used; `GET /signature_request/{id}/file` is.

<a id="d-07"></a>
## D-07 · "Message" field

- **Date:** 2026-11-30 · **Status:** Needs owner
- **Context:** The brief asked for a message to signers. The API has only `custom_email{sender_email, subject_name, title}`.
- **Decision:** The form field is labeled **Email heading** and maps to `custom_email.title`. The request title is sent as `custom_email.subject_name`. `sender_email` is never set.
- **Owner question:** Will the API support a message body?

<a id="d-08"></a>
## D-08 · Shared tab scope

- **Date:** 2026-11-30 · **Status:** Accepted
- **Context:** There is no endpoint for listing workspace documents.
- **Decision:** The Shared workspace tab is built from tracking notes only, so it lists documents this vault uploaded.

<a id="d-09"></a>
## D-09 · Multipart encoding of nested fields

- **Date:** 2026-11-30 · **Status:** Accepted, **unverified**
- **Context:** `requestUrl` has no FormData, and the docs don't say how nested fields are encoded in multipart. The error envelope suggests NestJS with multer, which parses bracket notation.
- **Decision:** `signers[0][email_address]`, `location[type]`, `document_data[file]`, `custom_email[title]`. Isolated in `flattenFields` / `buildMultipart`.
- **Verification:** `npm run test:integration` checks that signer groups come back as `[1, 2]`. If they don't, change only `multipart.ts`.

<a id="d-10"></a>
## D-10 · Signed copy download

- **Date:** 2026-11-30 · **Status:** Accepted
- **Decision:** `GET /signature_request/{id}/file?type=agreement` with `Accept: application/pdf, application/json`. If JSON comes back, the plugin fetches `signed_url` **without** the API key header, `https://` only, and checks for the `%PDF` magic bytes. The file is saved as `<name> (signed).pdf` in the signed copies folder (default `Lumin/Signed`), with a suffix if the name is taken. Never overwrite.
- **Consequences:** The signed URL's host isn't fixed in advance. The README discloses it as "a temporary HTTPS download link returned by Lumin".

<a id="d-11"></a>
## D-11 · Mobile support

- **Date:** 2026-11-30 · **Status:** Needs owner
- **Decision:** `isDesktopOnly: false`. Only cross-platform APIs are used (`requestUrl`, Vault, SecretStorage, views, modals), and lint forbids Node and Electron.
- **Consequences:** Large PDFs are held in memory before upload, and the mobile UI is untested. If TESTING T-5.7 fails, set `true` before release (PRD Q6).

<a id="d-12"></a>
## D-12 · Server selection

- **Date:** 2026-11-30 · **Status:** Accepted
- **Decision:** The Settings → Server dropdown offers Production (default) and Sandbox. Switching clears the cached workspace. The integration test uses `LUMIN_ENV`.

<a id="d-13"></a>
## D-13 · Plugin identity

- **Date:** 2026-11-30 · **Status:** Accepted
- **Decision:** `id: lumin` and `name: Lumin`, both free in the directory (checked against 11,077 entries). `minAppVersion: 1.11.4`, because SecretStorage needs it. MIT license.

<a id="d-14"></a>
## D-14 · "Open in Lumin" command name

- **Date:** 2026-11-30 · **Status:** Accepted
- **Context:** The lint rule `obsidianmd/commands/no-plugin-name-in-command-name` rejects "Open in Lumin".
- **Decision:** The command is named **Open document on the web** (shown as "Lumin: Open document on the web"). The ID stays `open-in-lumin`, and the panel tooltip stays "Open in Lumin".

<a id="d-15"></a>
## D-15 · Unminified bundle

- **Date:** 2026-11-30 · **Status:** Accepted
- **Decision:** esbuild `minify: false`, so the shipped `main.js` (about 60 KB) is readable by reviewers and users. That keeps clear of the no-obfuscation policy.

<a id="d-16"></a>
## D-16 · Declarative settings with fallback

- **Date:** 2026-11-30 · **Status:** Accepted
- **Decision:** `getSettingDefinitions()` makes settings searchable on 1.13+, satisfying the lint rule `prefer-setting-definitions`. `display()` renders the same settings on 1.11.4–1.12. The Connection row redraws itself, so it works in both modes. No API newer than 1.11.4 is used unguarded (for example, `.setClass('mod-warning')` instead of `setDestructive`).

<a id="d-17"></a>
## D-17 · Copyright holder

- **Date:** 2026-11-30, settled 2026-12-03 · **Status:** Superseded by [D-30](#d-30)
- **Decision:** `LICENSE` and the manifest `author` say "Lumin". On 2026-12-03 the maintainer decided to keep "Lumin" rather than a full legal entity name, which closes PRD Q5. The repository lives in the `luminpdf` GitHub organisation.

<a id="d-18"></a>
## D-18 · Integration test against a production test account

- **Date:** 2026-11-30 · **Status:** Accepted
- **Context:** The sandbox isn't documented and no sandbox key was available. The owner approved using a test account on production.
- **Decision:** `test/integration/lumin.integration.test.ts` runs only when `LUMIN_API_KEY` is set (in env or a gitignored `.env.local`). `LUMIN_ENV` defaults to `production`. It uploads small generated PDFs, sends requests only to `@example.com` addresses, cancels every request it created (including in `afterAll`), and never prints the key or emails. `npm test` excludes it.
- **Consequences:** Test documents accumulate in the test workspace and need occasional manual cleanup. Signing and rejecting still need a manual pass with real inboxes (TESTING T-4.3/T-4.4).

<a id="d-19"></a>
## D-19 · Gate enforcement through single-use tickets

- **Date:** 2026-11-30 · **Status:** Accepted
- **Context:** Invariant 3 requires every upload to pass the confirmation gate. A convention alone ("call the gate first") is easy to break.
- **Decision:** `UploadGate.approve()` returns an opaque `GateTicket`. `LuminClient.uploadDocument` and `sendSignatureRequest` require one and call `consumeTicket` before any request, which checks that the ticket was issued, has uses left, and matches the file name, size and recipients. Static tests make sure only the gate issues tickets.
- **Consequences:** A new upload endpoint has to extend `ApprovedUpload` and the confirmation UI. That extra step is the point.

<a id="d-20"></a>
## D-20 · `VaultPort` for the Local zone

- **Date:** 2026-11-30 · **Status:** Accepted
- **Decision:** Local-zone modules use a small `VaultPort` interface instead of `App`. `ObsidianVaultPort` implements it with public APIs, and `FakeVault` implements it in memory for tests.
- **Consequences:** Tracking logic is fully unit-tested without Obsidian. `ObsidianVaultPort` itself is covered only by manual testing.

<a id="d-21"></a>
## D-21 · Tracking note names carry a "(Lumin)" suffix

- **Date:** 2026-12-03 · **Status:** Accepted
- **Context:** Tracking notes were named after the PDF (`NDA.pdf` → `NDA.md`). When a user keeps PDFs in the tracking folder, the file explorer hides extensions and shows two entries with the same name, which reads as a duplicate.
- **Decision:** New tracking notes are named `<stem> (Lumin).md`, with the usual ` 2`, ` 3` suffix on collisions. Existing notes keep their names; records are found through `lumin_source`, not the note name.
- **Consequences:** The note and the PDF are easy to tell apart in the explorer, search and quick switcher. No migration is needed.

<a id="d-22"></a>
## D-22 · Tracking folder defaults to `Lumin/Tracking`

- **Date:** 2026-12-03 · **Status:** Accepted
- **Context:** With the tracking folder at `Lumin/`, users who keep their PDFs in `Lumin/` see tracking notes and `Lumin documents.base` mixed into their own files.
- **Decision:** The default tracking folder is `Lumin/Tracking`, so the notes and the `.base` file live in a folder of their own. The setting can still point anywhere. Vaults that already saved `Lumin` keep it; there is no automatic migration, since v0.1 isn't released.
- **Consequences:** `Lumin/` stays free for the user's files. Signed copies still default to `Lumin/Signed`.

<a id="d-23"></a>
## D-23 · Pick the upload location, including a Space, in the confirmation

- **Date:** 2026-12-03 · **Status:** Accepted
- **Context:** Users want to choose where each upload goes, including a shared Space. `GET /workspaces/spaces` now exists, and `POST /documents` takes `location[type]=space` with `location[space_id]`.
- **Decision:** The upload confirmation has a **Save to** dropdown with workspace documents, personal documents and every Space. The setting **Default upload location** only preselects it, and can itself be a Space (`uploadLocation: space` + `defaultSpace {id, name}`). The chosen destination is stored in the gate ticket, and `LuminClient.uploadDocument` reads it from the ticket, so the upload always goes where the user confirmed. Spaces are listed (read-only `GET`) only when a confirmation with an upload is about to be shown, or when the user clicks **Load spaces** in settings, and the list is reused for 5 minutes. If listing fails, the dropdown offers the workspace, personal documents and the saved default Space. A saved Space that is no longer listed falls back to the workspace. With "Confirm before sharing" off, Share uses the default without listing Spaces.
- **Consequences:** One extra read request before the confirmation. Moving a document between Spaces after upload is still done on the Lumin web app (no API for it).

<a id="d-24"></a>
## D-24 · Export to PDF with Electron's print engine, as a Local-zone feature

- **Date:** 2026-12-03 · **Status:** Accepted
- **Context:** Users write contracts as notes and want to turn them into PDFs to share or sign. Obsidian has no public "export to PDF" API, and its built-in command can't be driven or configured by plugins. Advanced PDF Export (GPL-3.0) was used as a feature reference only; no code was copied, because this repo is MIT.
- **Decision:** Notes are rendered with the public `MarkdownRenderer.render`, wrapped in our own HTML and CSS, and printed with Chromium's `printToPDF` in a hidden `BrowserWindow` from `@electron/remote` (JavaScript off, navigation and pop-ups blocked, temp file removed afterwards). Vault images are inlined; the page has a CSP that blocks all network loads, so web images are left out. Header, footer and page numbers use Chromium's header/footer templates; bookmarks use `generateDocumentOutline` together with `generateTaggedPDF` (Chromium builds the outline from the tags; without them the outline is empty, found 2026-12-04). The live preview renders the same PDF bytes with Obsidian's `loadPdfJs()`. The feature lives in `src/export/` with the Local-zone rules (no cloud or UI imports, no network). The result is saved next to the note with `availablePath`, and a **Share to Lumin?** modal follows (see D-25), which goes through the normal upload gate. Desktop only; hidden on mobile. Last-used options are saved in `data.json`.
- **Consequences:** Depends on `@electron/remote` being available in Obsidian desktop, like other export plugins. Fidelity is our CSS, not the user's theme. Mermaid and other async renderers get a short settle time and may need a follow-up. Scope for later is tracked in PLAN.md.

<a id="d-25"></a>
## D-25 · One panel list instead of tabs; no `.base` file; ask to share after export

- **Date:** 2026-12-03 · **Status:** Accepted (panel metadata and "no tabs" superseded by [D-26](#d-26)) · Supersedes the `.base` part of D-21/D-22 and the Shared-tab layout of D-13
- **Context:** Users found the `.base` file and the split into Local and Shared tabs redundant, and the post-export toast easy to miss.
- **Decision:** The panel shows one list of every PDF, each marked **Offline** or **Cloud**, with metadata (Cloud: Lumin status, location in Lumin, due date / signed copy / last update; all: folder, size, last edit), filter chips and search. The main button is **Upload** (Offline) or **View** (Cloud); other actions are in a ⋯ menu. The list is built in `src/shared/panelItems.ts`. Tracking notes stay (they are the record), gain `lumin_location`, and no `.base` file is created any more. After Export to PDF, a **Share to Lumin?** modal always appears (`alwaysAsk`, `context: 'export'` on the upload plan), even when "Confirm before sharing" is off, because the user hasn't chosen to upload yet. The file menu item is named **Export to PDF (Advanced)**.
- **Consequences:** Existing `Lumin documents.base` files are left alone; users can delete them. The tracking notes remain queryable with Bases or Dataview if someone wants a table.

<a id="d-26"></a>
## D-26 · Files and Activity tabs; a README in the tracking folder; no content sync

- **Date:** 2026-12-03 · **Status:** Accepted · Supersedes the "no tabs" and metadata parts of D-25
- **Context:** The single list carried too much metadata per row, and users asked what the tracking folder is for and whether edits sync between the vault and Lumin.
- **Decision:**
  - The panel has two tabs. **Files** is the D-25 list with one line under each name: the folder (Offline), or the Lumin status with the due date while out for signature (Cloud). **Activity** lists what the plugin did (exported, uploaded with location, sent with a signer count, status changes, canceled, signed copy downloaded), newest first, grouped by day; clicking an entry opens the file.
  - The Activity log is stored in `data.json` (`activity`, capped at 200 entries, sanitised on load, follows renames). It is per device and never holds signer names or emails (invariant 8), only counts. `CloudService` records cloud events through an optional `log` dependency; `main.ts` records exports.
  - The tracking folder gets a `README.md` explaining the notes. It is created with the first tracking note, or on load when the folder already has notes; it is never overwritten and has no `lumin_*` properties, so it is never read as a tracking note.
  - **No content sync.** An upload is a one-time copy. Lumin's API has no endpoint to download or replace a document's content, so edits in Lumin don't reach the vault and later vault edits don't reach Lumin. The only thing that comes back is the signed copy, saved as a new file.
- **Consequences:** Activity isn't shared across devices (tracking notes still are). Edits after upload are flagged and can be re-uploaded as a new document ([D-27](#d-27)).

<a id="d-27"></a>
## D-27 · "Edited since upload" and Upload new version

- **Date:** 2026-12-03 · **Status:** Accepted
- **Context:** With no content sync (D-26), a PDF edited in the vault after upload silently differs from the copy in Lumin.
- **Decision:**
  - When a PDF is uploaded or sent for signature, the tracking note records the local file's size, modification time and SHA-256 (`lumin_uploaded_size`, `lumin_uploaded_modified`, `lumin_uploaded_sha256`).
  - The panel flags a Cloud PDF as **Edited since upload** when its size differs or its modification time is more than 2 s later (`src/shared/changes.ts`). This is cheap enough for every row; no file is read to draw the panel.
  - **Upload new version** (an icon on flagged rows, and in the ⋯ menu) first compares the SHA-256. If it matches, nothing is sent and the snapshot is refreshed (this clears false alarms such as sync touching the file). Otherwise it always shows the upload confirmation (`context: 'newVersion'`), preselecting where the previous version was saved, uploads a **new** Lumin document, and points the same tracking note at it (status back to Shared; the old request, due date and signed-copy link are cleared from the note).
  - Not offered while out for signature: the request is for the earlier file, so the user cancels first.
- **Consequences:** The previous document stays in Lumin (the API can't delete or replace it); the confirmation says so. Notes created before this change have no snapshot and are never flagged until they are uploaded or sent again.

<a id="d-28"></a>
## D-28 · Signing is switched off until there is a clearer plan

- **Date:** 2026-12-03 · **Status:** Accepted · Pauses D-05, D-08 and the signing parts of D-13, D-26 and D-27 (they stay valid for when signing returns)
- **Context:** Lumin's signature API is on a paid quota. The test workspace is allowed 0 requests per hour, so sending can't be verified end to end, and shipping a main action that fails for most users is worse than not showing it.
- **Decision:**
  - One switch, `FEATURES.signing` in `src/shared/features.ts`, is `false`. The code, the tests and the docs for signing stay in the repo.
  - While it is off, `main.ts` registers no signing command (send, cancel, refresh status, download signed copy), adds no **Send for signature** file-menu item, gives the panel no signing actions, and the settings tab hides **Status check interval** and **Signed copies folder**.
  - `CloudService` is the backstop: `sendForSignature`, `cancel`, `refresh` and `downloadSigned` throw `SigningDisabledError` before reading a file, asking for confirmation or making a request; `pendingRecords` returns nothing, so the poller never calls the API. No `/signature_request` endpoint is reached.
  - Unit tests turn the switch on through `CloudDeps.signingEnabled` so the code stays covered; `test/features.test.ts` pins the shipped behaviour. The integration test's signature cases run only with `LUMIN_TEST_SIGNING=1`.
- **Consequences:** The plugin is, for now, Export to PDF plus upload to Lumin. Tracking notes written while signing was on keep their properties and last known status, which is no longer refreshed; **View** still opens the request in Lumin, where it can be checked or canceled. Invariants 2 and 5 are unchanged and apply again as soon as the switch is on. Turning it on is a product decision: update this entry, `test/features.test.ts`, the README and the CHANGELOG together. Signing-related UX work is parked in [UX_PLAN.md](UX_PLAN.md#6-when-signing-comes-back).

<a id="d-29"></a>
## D-29 · Panel wording and the scope of the UX fixes

- **Date:** 2026-12-03 · **Status:** Accepted and built (steps in [UX_PLAN.md](UX_PLAN.md)) · Supersedes the Offline / Cloud wording of D-25 and D-26
- **Context:** A UX review found that "Cloud" reads as "synced" although an upload is a one-time copy, that one PDF can end up with several copies in Lumin, and that **View** doesn't say which copy it opens. The plugin can't read a document's state from Lumin, so it can only report what it did itself.
- **Decision:**
  - A PDF is labelled **Local** or **Last uploaded on &lt;date&gt;** (plain **Uploaded** when the date wasn't recorded). The date is stored in the tracking note as `lumin_uploaded_at`. Filter chips are All / Local / Uploaded.
  - Uploading a file that this device uploaded before always asks first and says so, even when "Confirm before sharing" is off, because a duplicate in Lumin can't be removed from the plugin.
  - Links to earlier uploads of the same PDF are not kept. The note points at the latest upload only; the Activity tab shows when earlier ones happened.
  - Signed copies listed as files to upload are left as they are while signing is off (D-28) and handled when it returns.
  - The label moves from a pill next to the name to the start of the line under it, so long names keep the full width. Dates follow the system locale ("Dec 2" or "2 Dec").
  - The user-visible verb is **Upload** everywhere. The command is **Upload PDF** (the directory lint forbids the plugin name in command names); its ID stays `share-to-workspace`.
- **Consequences:** "Last" tells the user there may be earlier copies without the panel tracking them. Notes written before the date was recorded show **Uploaded** until the file is uploaded again or the date is backfilled from the Activity log. The duplicate warning relies on the per-device Activity log, so it is best effort.

<a id="d-30"></a>
## D-30 · Published from the maintainer's personal repository

- **Date:** 2026-12-03 · **Status:** Accepted · Supersedes [D-17](#d-17)
- **Context:** The Obsidian community directory lets you claim a repository only when it can verify through GitHub that you own it. The repo had moved to the `luminpdf` organisation, where the maintainer has write access but isn't an admin, and the claim was refused ("You do not own this repository").
- **Decision:** The plugin is published from `nhantct-lumin/lumin-for-obsidian`, a public repository under the maintainer's own account, and claimed as an individual. The manifest `author` and the `LICENSE` holder are "Nhan Tran (Lumin)", and `authorUrl` is the maintainer's GitHub profile. The plugin `id` (`lumin`) and name are unchanged. `luminpdf/lumin-for-Obsidian` stays as the `upstream` remote.
- **Consequences:** Releases from 0.1.2 on are made in the personal repository, because Obsidian downloads release files from the repository it has on record. Moving the listing to an organisation later means claiming it again from a repo the claimant owns.

<a id="d-31"></a>
## D-31 · Feature-first plugin name and new ID

- **Date:** 2026-12-03 · **Status:** Accepted · Changes the `id` and name kept in [D-30](#d-30)

**Context.** The plugin was named "Lumin" (ID `lumin`). People browsing the community plugins search for what a plugin does, and the main feature that works without an account is Export to PDF with a live preview. Obsidian also asks that plugin names and IDs don't contain "Obsidian".

**Decision.** Before the first directory submission:
- Name: **PDF Export with Live Preview**. Lumin is left out of the name to keep it short in the command palette and the directory, and so it doesn't suggest that exporting needs a Lumin account. Lumin still shows in the author ("Nhan Tran (Lumin)") and the description.
- ID: `pdf-export-live-preview` (`advanced-pdf-export` is already taken by another plugin).
- Repository: `nhantct-lumin/lumin-for-obsidian` is renamed to `nhantct-lumin/obsidian-pdf-export-live-preview` (D-30 keeps it under the maintainer's account).
- The README leads with the export features and puts Lumin upload after them.

**Consequences.** The ID can't change after the plugin is in the directory. Anyone who installed a build with the old ID by hand must reinstall into `.obsidian/plugins/pdf-export-live-preview/`; their settings in the old folder aren't carried over, and hotkeys bound to the old command IDs must be set again. The API key is unaffected, because the secret ID `lumin-api-key` doesn't depend on the plugin ID (D-03). In-app labels (panel title "Lumin", the `lumin_*` properties and the `Lumin/Tracking/` folder) are unchanged.

<a id="d-32"></a>
## D-32 · Releases built and attested by GitHub Actions

- **Date:** 2026-12-03 · **Status:** Accepted
- **Context:** The community directory's scan flagged the 0.1.3 release with "Missing GitHub artifact attestations": its files were built on the maintainer's machine and uploaded by hand, so nothing showed they came from this source. The scan also lists Vault Enumeration, because the PDF panel calls `vault.getFiles()`.
- **Decision:** `.github/workflows/release.yml` runs on a version tag. It runs lint, tests and the build, checks the tag matches `manifest.json`, attests `main.js`, `manifest.json` and `styles.css` with `actions/attest-build-provenance`, and creates the release. Releases are no longer uploaded by hand. The README's Disclosures say the panel reads the vault's file list on the device only, and "no vault scanning" now reads "no background uploading", since listing files is what the panel does.
- **Consequences:** Earlier releases (0.1.0–0.1.3) have no attestations and can't get them now. The workflow needs `contents`, `id-token` and `attestations` write permissions, and attestations need the repository to be public.

<a id="d-33"></a>
## D-33 · The offer to upload after an export can be turned off

- **Date:** 2026-12-04 · **Status:** Accepted · Changes the "always shown" part of D-25 and FR-E6
- **Context:** After every export a window offers to upload the PDF: **Connect and upload** when not connected, the upload confirmation when connected. Someone who only exports, or never uploads right away, sees it every time.
- **Decision:** Both windows get a **Don't show this again** button. It sets `askUploadAfterExport` to `false` in `data.json`, closes the window without uploading, and a notice says where to turn it back on (**Ask to upload after export**, under Uploads in settings). When it is off, an export only shows a "PDF saved" notice.
- **Consequences:** Uploading still needs an explicit command and the usual confirmation (invariants 1 and 5 unchanged); the setting only removes the offer. The button appears only on the offer after an export, never on other upload confirmations.

<a id="d-34"></a>
## D-34 · Watermarks are text, drawn over the page

- **Date:** 2026-12-04 · **Status:** Accepted
- **Context:** A watermark ("Draft", "Confidential") was asked for. The export page is printed with JavaScript off, so the watermark has to be plain HTML and CSS.
- **Decision:** One option, `watermarkText` (up to 40 characters, empty for none). The page gets a single `position: fixed` element, which Chromium repeats on every printed page. It is centred, rotated 35°, grey at 9% opacity, and sized in `vw` from the text length so it fits any paper size. It is drawn over the content, not under it: under the content it would be hidden by code blocks, callouts, table headers and images.
- **Consequences:** The watermark is real text in the PDF, so it can be selected, found by search, and removed by anyone with a PDF editor; it marks a document, it doesn't protect it. There are no image watermarks and no colour, angle or opacity settings yet.

<a id="d-35"></a>
## D-35 · Web resources are removed from the Markdown before it is rendered

- **Date:** 2026-12-04 · **Status:** Accepted
- **Context:** The export renders the note with Obsidian's own renderer in the app window, then replaces images that aren't in the vault with text. T-10.11 showed that this is too late: Chromium requests an image as soon as its element is created, so a note with `![](https://…)` contacted that site on every export and every preview refresh. The print window was never the problem (its CSP and navigation guard block everything). Nothing at DOM level runs early enough, and blocking requests for the whole app would need Electron's session API and would affect Obsidian itself.
- **Decision:** Before rendering, `stripWebResources` replaces what would load from the web with a short note: Markdown images (inline and reference-style) with an `http`, `https`, `ftp` or `//` URL, HTML `img`, `iframe`, `video`, `audio`, `source`, `embed`, `object`, `track`, `link` and `input` tags with such a URL, `url()` in inline styles and style blocks, and `@import`. Code blocks and inline code are left alone; links are kept. An embedded note is read by Obsidian, not by the export, so it can't be cleaned: if it (or a note it embeds, up to five levels) would load from the web, the embed is replaced by "Embedded note not included, it loads content from the web".
- **Consequences:** Web images and embedded videos don't appear in the PDF; the export has never included them. An embedded note with a single web image is left out whole, which is blunt; expanding embeds in the export itself would fix that and is not done. The check is on the Markdown source, so it doesn't cover a URL hidden behind HTML entities, an indented (unfenced) code block that contains an image is changed too, and content another plugin adds while rendering is outside it.

<a id="d-36"></a>
## D-36 · An export preset is a full copy of the options

- **Date:** 2026-12-04 · **Status:** Accepted
- **Context:** People export different kinds of notes (a contract, a handout) and want to switch between sets of options without setting each one again.
- **Decision:** A preset is a name plus a complete `ExportOptions` object, stored in `data.json` under `exportPresets` and read through `sanitizeExportOptions`. Picking a preset replaces every option; changing any option afterwards doesn't change the preset, and the window then shows "No preset". Saving under an existing name (compared without case) replaces that preset. There are at most 20 presets, with names up to 40 characters. The file name, the export folder and **Open after export** are not options and are not part of a preset.
- **Consequences:** A preset saved before a new option exists gets that option's default when it is read. There is no "partial" preset that changes only some options, and no built-in presets. The window shows which preset the options match by comparing all of them, so two presets with the same options show as the first one.

<a id="d-37"></a>
## D-37 · A note sets its own export options with `pdf_` properties

- **Date:** 2026-12-04 · **Status:** Accepted
- **Context:** Some notes always need the same export (a contract on Letter with a watermark). Picking the options again each time, or remembering to pick a preset, is easy to get wrong.
- **Decision:** A note can set these properties: `pdf_preset`, `pdf_page_size`, `pdf_landscape`, `pdf_margins`, `pdf_style`, `pdf_font_size`, `pdf_header`, `pdf_footer`, `pdf_page_numbers`, `pdf_watermark`, `pdf_title`, `pdf_hide_properties`, `pdf_break_before_h1`, `pdf_bookmarks`. Names are snake case with a `pdf_` prefix, so they sort together in the properties list and don't clash with the tracking properties (`lumin_…`). The order is: the remembered options, replaced by `pdf_preset` when that preset exists, then each other property. A value that isn't valid is ignored without a message. The plugin only reads these properties; it never writes them. While a note has any that apply, the export window says which, and changes made there are not saved as the remembered options.
- **Consequences:** The options of such a note can't leak into the next export of another note. The cost: a change made in the window for such a note is lost when the window closes, unless it is written into the properties by hand. Header and footer positions and the page number text have no property yet. The properties are read from Obsidian's metadata cache, so a note edited a moment ago may still show its old values.

<a id="d-38"></a>
## D-38 · Header, footer and page setup move to CSS `@page`; the contents page has no page numbers

- **Date:** 2026-12-05 · **Status:** Accepted · Changes how 6.5 is drawn
- **Context:** 0.4.0 needs a title page without header or footer, and single pages in landscape. Chromium's header and footer templates are the same on every page and can't be turned off for one page. A spike on 2026-12-05 (Electron's Chromium) showed that CSS page margin boxes (`@page { @top-left { … } }`) work, that `@page` margins win over printToPDF's margins, that named pages can have their own `size`, and that in-page `#id` links become PDF links.
- **Decision:** Page size, margins, header, footer and page numbers are CSS `@page` rules built by `pageCss`; printToPDF gets `displayHeaderFooter: false` and `preferCSSPageSize: true`. `{{current}}` and `{{total}}` become `counter(page)` and `counter(pages)`; text is written as CSS strings with `<` escaped. The title page is a named page `lumin-cover` with no margins and no margin boxes; `/// landscape` and `/// portrait` wrap the following blocks in named pages `lumin-landscape` and `lumin-portrait`. The title page reads the `title`, `subtitle`, `author` (or `authors`) and `date` properties. The table of contents lists links only: Chromium doesn't support `target-counter()`, and a second print pass to find page numbers was judged too fragile for now.
- **Consequences:** Header and footer look as before and can now differ per page. The title page counts as page 1. A watermark is a fixed element sized for the first page, so on a turned page it sits off centre (fixed in [D-39](#d-39)). Contents page numbers would need a second pass (print, find each heading's page with pdf.js, print again) and are left for later.

<a id="d-39"></a>
## D-39 · The watermark is an image in a page margin box

- **Date:** 2026-12-07 · **Status:** Accepted · Changes how [D-34](#d-34) is drawn
- **Context:** The watermark was one `position: fixed` element. Chromium lays a fixed element out once, for the first page, and repeats it, so on a page turned with `/// landscape` it sat off centre and at the wrong size ([D-38](#d-38)). A fixed element can't differ per page. A spike on 2026-12-07 (Electron's Chromium, JavaScript off, the export CSP) tried three ways to draw per page: a background on `@page` isn't painted; a margin box stretched over the page with a background isn't painted either; an image as the `content` of the `@top-left-corner` margin box is painted, starts at the paper's corner whatever the margins (also with margins of 0), and runs out of the box over the whole page.
- **Decision:** `pageCss` gives every `@page` rule (the default one, `lumin-landscape`, `lumin-portrait`, `lumin-cover`) a `@top-left-corner` box whose content is an SVG `data:` image as large as that page (`watermarkSvg`). The SVG holds the text, turned 35°, centred between the margins, at the size the old rule gave (a share of the width between the left and right margins, by text length). The note's HTML no longer has a watermark element. The CSP already allows `data:` images.
- **Consequences:** Every page shape gets its own watermark, the title page included. The look on ordinary pages is unchanged (compared in the print harness before and after). The text is still real text in the PDF. The class `lumin-watermark` is gone, so custom CSS can no longer restyle the watermark; colour, opacity and angle are planned as options (PLAN 11.4). The SVG is drawn with the system's Helvetica or Arial, like before.

<a id="d-40"></a>
## D-40 · The export window renders a note once; renders wait until the note stops changing

- **Date:** 2026-12-07 · **Status:** Accepted
- **Context:** Every option change in the export window rendered the note with Obsidian's renderer and printed it again, though most options only change the printed page. Blocks that other plugins fill in after the renderer returns (Dataview, Tasks…) could be printed empty: the export waited a fixed 50 ms, plus up to 5 s for Mermaid only.
- **Decision:**
  - `RENDER_OPTIONS` in `exportOptions.ts` lists the options that change the Markdown that is rendered (title from file name, hide properties, new page before each H1). A test changes every option and checks that exactly these change `prepareMarkdown`'s output, so a new option has to be sorted into one group. The export window keeps a `RenderCache` keyed by the note's path, its modification time and `renderKey`; other options only print again. Builds asked for with the same options share one promise, so the preview and **Export** don't render twice.
  - A render watches the note with a `MutationObserver` from before `MarkdownRenderer.render` is called, and waits until nothing has changed for 250 ms, and no Mermaid block is still undrawn, up to 5 s from the start (`renderWait.ts`). Only public APIs; no plugin is asked anything directly.
  - When the wait runs out, the PDF is made anyway and the export window's status line says some content was still loading. Nothing is printed in the PDF about it (step 10.3 suggested a line in the PDF; a status line tells the person exporting without putting a note on paper they may send on).
  - A build can be stopped between steps (before rendering, before printing, before saving). Closing the export window stops it; the notice of **Export note to PDF with last options** has a **Stop** button. A render or a print already running finishes, and its result is dropped.
- **Consequences:** Every render takes at least 250 ms longer, also for notes without late blocks; with the cache that happens once per window. A note whose content keeps changing (a live clock, an animation) always takes the full 5 s and gets the warning. The wait wasn't tried against Dataview or Tasks themselves: it is generic, and T-11.3 checks it in Obsidian.

<a id="d-41"></a>
## D-41 · Document features in 0.6.0: a second print for page numbers, MathJax fonts from Obsidian's app, details added after printing

- **Date:** 2026-12-07 · **Status:** Accepted
- **Context:** Step 11 closes the gaps earlier releases wrote down. Chromium prints in one pass and can't print the page a link points to (D-38), so the contents had no page numbers, and `counter(pages)` counts every page, title page included. MathJax's TeX fonts live inside Obsidian's app package, which the export page can't load (step 5.7), so large operators printed small. Chromium writes only the title and the language into a PDF. Spikes in Electron 45 / Chromium 156 on 2026-12-07 checked each part below.
- **Decision:**
  - **Page 1.** A new option, **Page 1 is**: the first page, the page after the title page (the default), or the page after the contents. The title page and the contents page reset the page counter with `counter-reset: page 0` in their `@page` rules; the contents then sits on a named page (`lumin-front`) that keeps the header and footer but not the page number. The default changed from counting the title page: a title page numbered "1" read as a mistake.
  - **A second print, only when needed.** When the contents shows page numbers (a new option, on by default) or `{{total}}` must leave pages out, the PDF is printed once with empty, fixed-width places for the numbers and an empty marker where the notes start. Every link target becomes a named destination in Chromium's PDF; the pages they point to are read with the pdf.js that ships with Obsidian (`loadPdfJs`), and the PDF is printed again with the numbers and the total written in. The places keep their width, so the second print lays out the same; it is read again, and if a heading moved anyway, printed a third time, never more. Headings whose text isn't ASCII (Vietnamese) came back by name.
  - **Math fonts.** The `@font-face` rules MathJax writes are kept, and each WOFF2 file under `lib/mathjax/` is read from Obsidian's app package on disk with Node's file system (Electron reads inside `.asar` files) and inlined as a `data:` URL, which the page's CSP already allows. The package is the one Obsidian runs: `<user data>/obsidian-<version>.asar` after an in-app update, otherwise `<resources>/obsidian.asar`. Nothing goes over the network, and no network API is used (rule 3 holds: the boundaries test still passes). When no font is found, the fallback fonts from step 5.7 are used as before.
  - **PDF details.** Author (`author`/`authors`), subject (`description`/`subject`/`summary`) and keywords (`keywords`/`tags`) come from the note's properties. Chromium ignores `<meta>` tags for these, so they are added after printing as an incremental update: a new information dictionary (keeping Chromium's title, creator and dates) and a one-entry cross-reference section appended to the file, so no byte Chromium wrote changes. When the file's end isn't laid out the way Chromium writes it, the PDF is left as it is. The language comes from a `lang`/`language` property through `<html lang>`, which Chromium does write; there is no default, because the app's language says nothing about the note's.
  - **Heading order.** Headings get `overflow: clip` instead of `contain: paint`. Both stop Chromium tagging a heading pushed to the next page twice (its bookmark read "4. Callouts4. Callouts"), but paint containment also put every heading's text after its section's text in the PDF's text, so copying or reading it aloud came out in the wrong order. Measured on a 60-section test: 9 doubled bookmarks with neither, 0 with either; 45 to 60 headings out of order with `contain: paint` or `contain: layout`, 0 with `overflow: clip`.
  - **Watermark under blocks.** The watermark (D-39) turned out to be painted under the page's content, so code blocks, tables and callouts hid it. Their backgrounds are now see-through colours that look the same on white paper.
- **Consequences:** Exports with a contents page or a title page and "of {{total}}" print twice, about 0.5 s more for a short note in the spike; a preview change does too. A PDF with details carries a small update section at its end, which every reader handles. If Obsidian moves or renames its MathJax fonts, math falls back to the 0.5.0 look without an error. Changing the default page 1 changes existing exports with a title page; **Page 1 is → The first page** brings the old numbering back.

<a id="d-42"></a>
## D-42 · Which note a PDF came from is kept in the plugin's data, not in the PDF

- **Date:** 2026-12-07 · **Status:** Accepted
- **Context:** Step 12.1 asks for **Export again** on a PDF the plugin made, and 12.2 for a filter of those PDFs and a link to the note. Something has to remember, for each exported PDF, its notes and the options used. Candidates: a hidden entry in the PDF (its Info dictionary, which 0.6.0 already writes), a tracking note, a property or sidecar file next to the PDF, or the plugin's `data.json`.
- **Decision:** `data.json` keeps an `exports` list (`src/shared/exportLinks.ts`): for each PDF its vault path, the note or notes it came from, the options used, the file name asked for, the time, and whether it was a selection or a combined PDF. At most 200 entries, newest first, like the Activity log. The options are stored as the changes from the defaults, which keeps `data.json` small; an option whose default changes in a later version takes the new default on **Export again**. Vault renames and moves update both the PDF's and the notes' paths, folders included; deleting the PDF drops its entry. A deleted note keeps the entry, and **Export again** then says the note is gone.
  - Not in the PDF: the PDF is what people upload and send, and the vault path of a note and the export settings are nobody else's business. Reading the panel would also mean opening every PDF.
  - Not a tracking note or a file next to the PDF: one more file per export in the vault, for something only the plugin reads. Tracking notes stay for uploads (D-29).
  - **Export again** builds a new PDF from the stored options, with the note's current `pdf_` properties applied on top as in any export (D-37), and saves it next to the old PDF under the name first asked for. `availablePath` picks a free name, so nothing is overwritten. A PDF made from a selection has no **Export again**: the selection is gone. A combined PDF is made again from the notes that still exist; the notice names the ones that are missing.
- **Consequences:** The link is per device, like the Activity log: PDFs exported on another device, or before 0.7.0, show no note and no **Export again**. If `.obsidian` is synced, the list travels with it. Replacing a PDF by hand with another file of the same name keeps the link; the plugin can't tell.

<a id="d-43"></a>
## D-43 · Uploading several PDFs: one confirmation, one ticket per file

- **Date:** 2026-12-07 · **Status:** Accepted
- **Context:** Step 12.3: select rows in the panel and upload them together. Rule 5 in AGENTS.md says every upload needs an `UploadGate` ticket, and a ticket covers one file (D-19).
- **Decision:** `UploadGate.approveMany` shows one confirmation that lists every file with its size, the total, the workspace and the place to save, and returns one ticket per file, all for the destination picked. Each upload still spends its own ticket, so the client checks every file against what was shown. The confirmation is always shown for several files, even with **Confirm before uploading** off: the list is the point of it. Only Local PDFs can be selected; files over the size limit or no longer in the vault are named in the confirmation as left out. At most 50 files at once.
  - Files are uploaded one after the other. A file Lumin refuses is reported and the rest continue. A rejected API key, no connection or Lumin limiting requests stops the rest, since they would fail the same way; nothing already uploaded is undone.
- **Consequences:** One notice at the end says how many were uploaded and which failed, with the reason. Each upload gets its own tracking note and Activity entry, as a single upload does.

## D-44 · Accessible PDFs, other scripts, image limits and the text table

- **Date:** 2026-12-07 · **Status:** Accepted
- **Context:** Step 13 (0.8.0): PDFs that screen readers can read, the windows and the panel by keyboard, right-to-left and CJK text, large exports, and UI text that can be translated. Spikes printed the plugin's pages with Electron's `printToPDF` and read the structure tree back with pdf.js.
- **Decision:**
  - **Always tagged.** `generateTaggedPDF` is on for every export; it used to follow the Bookmarks option. Chromium then writes the language, the title shown in the title bar, headings, lists, tables with header scope, and links. Bookmarks still follow their option.
  - **Images.** An image with no `alt` gets the file's name, which is what Obsidian shows for embeds. `![[photo.png|A description]]` gives a better one. `alt=""` is kept, so the image stays decorative and a screen reader skips it.
  - **Diagrams.** A Mermaid diagram becomes one image (`role="img"`) instead of loose text, with its `accTitle` as the description, or "Flowchart diagram" and the like when there is none (`src/shared/accessibility.ts`). Math is a known gap: MathJax leaves no text or speech in the page to tag.
  - **Contents page.** Its title is a heading, so it is in the structure tree and has a bookmark.
  - **Right-to-left text.** Paragraphs and table cells align to the start of the line instead of the left. Lists and quotes in right-to-left text put their markers and bars on the right. Contents entries and cover lines get `dir="auto"`.
  - **Large exports.** Pages are cheap: in the spike a 485-page note printed in 3 s and 200 notes in 1.2 s. Images are not: 122 MB of photos took 1.35 GB of memory. One image over 50 MB, or images past 250 MB in one export, are left out with a note in their place (`ImageBudget`, shared by the notes of a combined PDF), and the export window and a notice say how many. The export window also says when a PDF is over the 20 MB upload limit on free Lumin plans.
  - **Keyboard.** The tabs and filter chips move with the arrow keys, Home and End, with only the selected one in the Tab order. Rows that act as buttons open with Enter or Space. Status lines are live regions, preview pages are images named "Page 2 of 9", and the preview can be scrolled from the keyboard. The export window opens with the focus on its options tab, and the window for several notes on Export.
  - **Text table.** UI text moves to `src/shared/text.ts`, one object a translation could replace, with a test that it is in sentence case. In 0.8.0 it holds the commands, menus, panel, the window for several notes, the export window's tabs and status line, settings, and the export and upload notices. The export window's option rows, the upload and signing windows and `describeError` follow in 0.9.0. No translation ships until Obsidian's i18n API for plugins is settled (PLAN, decisions needed for 1.0.0).
- **Consequences:** Every PDF is a little bigger for its structure tree (a few KB). A note with a 60 MB photo exports without it, instead of failing or running out of memory. Moving the rest of the text is mechanical work for 0.9.0.
