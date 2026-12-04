// Prints the release notes for one version: its section of CHANGELOG.md.
// Used by .github/workflows/release.yml, so a release carries its notes
// instead of a link to the changelog.
//
//   node scripts/release-notes.mjs 0.2.0 > notes.md
//
// Exits with an error when the version has no section or the section is
// empty, so a release can't go out without notes.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The body of `## [version]` in a Keep a Changelog file, without the heading. Null if missing or empty. */
export function releaseNotes(changelog, version) {
	const lines = changelog.split(/\r?\n/);
	const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
	if (start < 0) return null;
	let end = lines.findIndex((l, i) => i > start && /^## \[/.test(l));
	if (end < 0) end = lines.length;
	const body = lines
		.slice(start + 1, end)
		.join('\n')
		.trim();
	return body === '' ? null : body;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const version = process.argv[2];
	if (!version) {
		console.error('Usage: node scripts/release-notes.mjs <version>');
		process.exit(2);
	}
	const notes = releaseNotes(readFileSync('CHANGELOG.md', 'utf8'), version);
	if (notes === null) {
		console.error(`CHANGELOG.md has no notes for ${version}. Add a "## [${version}] - <date>" section before tagging.`);
		process.exit(1);
	}
	process.stdout.write(`${notes}\n`);
}
