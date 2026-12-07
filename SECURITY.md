# Security

## Report a vulnerability

Please don't open a public issue. Report it privately on GitHub: **Security → Report a vulnerability** in this repository. Include the plugin version, what an attacker could do, and the steps to show it. Leave out real API keys and personal data; a made-up key and `@example.com` addresses are enough.

A confirmed problem is fixed in a new release, and the advisory names you unless you'd rather it didn't.

## Supported versions

Fixes go into the latest release. Update through **Settings → Community plugins**.

## What the plugin does with your data

- **Exporting** runs on your device and never uses the network. Images and other content from the web are left out of the PDF instead of being fetched.
- **The network** is used only for Lumin, only after you connect an account, and only for an action you start: uploading, refreshing a status, opening a document. Every request goes through one file, `src/cloud/luminClient.ts`, using Obsidian's `requestUrl`.
- **Uploads** happen only after you confirm a window that shows the file, its size and where it goes. Each confirmation covers exactly the files it shows.
- **The API key** is kept in Obsidian's secret storage on this device (`lumin-api-key`), never in `data.json`, notes or logs. **Disconnect account** removes it.
- **No telemetry**: the plugin sends nothing about you or your vault anywhere.

## Check a release

Releases are built by GitHub Actions from a tagged commit, and `main.js`, `manifest.json` and `styles.css` carry a [build attestation](https://docs.github.com/en/actions/security-for-github-actions/using-artifact-attestations). To check a downloaded file:

```bash
gh attestation verify main.js -R nhantct-lumin/obsidian-pdf-export-live-preview
```

The code isn't minified, so `main.js` can be read and compared with the source.
