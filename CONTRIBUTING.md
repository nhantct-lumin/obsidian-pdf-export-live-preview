# Contributing

Thanks for helping. Bug reports, fixes and small improvements are welcome. For a new feature, open an issue first so we can agree on the scope: the plugin has a few rules it won't bend (below), and from 1.0.0 some names are fixed ([docs/FORMATS.md](docs/FORMATS.md)).

## Report a bug

Use the [bug report form](https://github.com/nhantct-lumin/obsidian-pdf-export-live-preview/issues/new/choose). The shortest note that shows the problem helps most. Don't paste an API key, and remove anything private from notes, PDFs and screenshots. Security problems go through [SECURITY.md](SECURITY.md) instead.

## Set up

You need Node.js 22 and a test vault (not your real one).

```bash
npm ci
npm run dev      # rebuilds main.js on every change
```

Link or copy `main.js`, `manifest.json` and `styles.css` into `<vault>/.obsidian/plugins/pdf-export-live-preview/`, then turn the plugin on in **Settings → Community plugins**. Reload the plugin after each build.

## Before you open a pull request

```bash
npm test         # unit tests, no network
npm run lint     # must report 0 errors and 0 warnings
npm run build    # type check and bundle
```

- Add or update tests for what you changed. Pure logic belongs in `src/shared/` with a unit test.
- Put new UI text in `src/shared/text.ts`, in sentence case, and the same entry in every translation (`src/shared/text.vi.ts`). The tests list any entry a translation is missing.
- Add a line to `CHANGELOG.md` under **Unreleased** for anything a user would notice.
- If you made a choice someone might question later, explain it in the pull request.
- Commit messages start with `feat:`, `fix:`, `docs:`, `test:` or `chore:`.
- Never commit `main.js`, `data.json` or `.env*` files.

## Rules the code keeps

Lint and tests check most of these:

1. **Two zones.** Vault files stay local. Nothing goes to Lumin without an explicit command and a confirmation, and there is no background sync or vault scanning.
2. **One place for the network.** Only `src/cloud/luminClient.ts` makes HTTP requests, through Obsidian's `requestUrl`. `src/local/`, `src/shared/` and `src/export/` never touch the network; lint checks this.
3. **Every upload needs a ticket** from `UploadGate`, issued after the user confirms.
4. **The API key** lives only in Obsidian's secret storage, never in `data.json`, notes, logs or tests.
5. **No telemetry, no self-update, no minified or obfuscated code, no private Obsidian APIs.**
6. **Never overwrite a file in the vault**; use `availablePath`.
7. **Signing stays switched off** (`FEATURES.signing`) until there is a product decision.

## Code layout

| Folder | Holds |
|--------|-------|
| `src/shared/` | Pure logic with no Obsidian import: export options, the Markdown and HTML steps, panel rows, tracking note properties, and `text.ts`, every text the plugin shows |
| `src/local/` | The vault: the PDF list, tracking notes, file events |
| `src/export/` | Export to PDF: rendering a note and printing it with Electron |
| `src/cloud/` | Lumin: `luminClient.ts` (the only file with HTTP requests), `uploadGate.ts`, `cloudService.ts` |
| `src/ui/` | The panel, windows and settings |
| `test/` | Unit tests with a fake vault and mocked HTTP. `test/integration/` runs against the real Lumin API and needs `LUMIN_API_KEY` |

The names other people rely on (settings fields, `pdf_` properties, tracking properties, command IDs) are listed in [docs/FORMATS.md](docs/FORMATS.md) and must not change. The README is what people see in Obsidian's plugin browser, so keep it about using the plugin.

## Translate the plugin

The plugin shows its text in Obsidian's language when it has a translation for it. To add a language:

1. Copy `src/shared/text.vi.ts` to `src/shared/text.<code>.ts`, using Obsidian's code for the language (Settings → General → Language), such as `de` or `pt-BR`.
2. Translate every entry. Keep the function parameters, the `{{…}}` placeholders and `pdf_` property names as they are.
3. Add it to `TRANSLATIONS` in `src/shared/i18n.ts`.
4. Run `npm test`: it lists any entry that is missing, extra, or drops a value.

Use the words Obsidian itself uses in that language, so the plugin reads like the rest of the app.

## Releases

Releases are built by GitHub Actions: push a tag that matches the `manifest.json` version (for example `1.0.1`, no `v`). The workflow runs the checks, attests `main.js`, `manifest.json` and `styles.css` with [GitHub artifact attestations](https://docs.github.com/en/actions/security-for-github-actions/using-artifact-attestations), and creates the release with that version's section of `CHANGELOG.md` as its release notes. A tag whose version has no section in the changelog fails, so add `## [x.y.z] - date` before tagging.

## License

By contributing you agree that your work is released under the [MIT License](LICENSE).
