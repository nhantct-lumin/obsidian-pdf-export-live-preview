import { apiVersion } from 'obsidian';
import { nodeRequire } from './electronPdf';

/**
 * MathJax's TeX fonts for the printed page (step 11.3, D-41). Obsidian keeps
 * them inside its own app package, which the export page can't load from. They
 * are read from that package on disk, with Node's file system (Electron reads
 * files inside `.asar` packages), and put into the page as `data:` URLs.
 *
 * Nothing goes over the network. The app package is the one Obsidian runs:
 * the updated copy in the user data folder (`obsidian-<version>.asar`) when
 * there is one, otherwise the one installed with the app. When no font can be
 * read, math is printed with the fallback fonts, as before.
 */

/** A font larger than this isn't a MathJax font, and isn't read. */
const MAX_FONT_BYTES = 1024 * 1024;

interface NodeFs {
	existsSync(path: string): boolean;
	statSync(path: string): { size: number; isFile(): boolean };
	readFileSync(path: string): { toString(encoding: 'base64'): string };
}
interface NodePath {
	join(...parts: string[]): string;
}
interface ElectronRemote {
	app?: { getPath(name: 'userData'): string };
}

/** The folders and packages to look in, most likely first. */
function appPackages(req: (id: string) => unknown): string[] {
	const path = req('path') as NodePath;
	const out: string[] = [];
	for (const id of ['@electron/remote', 'electron']) {
		try {
			const mod = req(id) as (ElectronRemote & { remote?: ElectronRemote }) | null;
			const remote = id === 'electron' ? mod?.remote : mod;
			const userData = remote?.app?.getPath('userData');
			if (userData) {
				out.push(path.join(userData, `obsidian-${apiVersion}.asar`));
				break;
			}
		} catch {
			// try the next one
		}
	}
	const resources = (window as unknown as { process?: { resourcesPath?: string } }).process?.resourcesPath;
	if (resources) out.push(path.join(resources, 'obsidian.asar'));
	return out;
}

/**
 * The fonts at `files` (paths inside the app package, from mathFontPath), as
 * base64 by path. A font that can't be found or read is left out.
 */
export function readMathFonts(files: readonly string[]): Map<string, string> {
	const fonts = new Map<string, string>();
	const req = nodeRequire();
	if (!req || files.length === 0) return fonts;
	let fs: NodeFs;
	let path: NodePath;
	try {
		fs = req('fs') as NodeFs;
		path = req('path') as NodePath;
	} catch {
		return fonts;
	}
	const packages = appPackages(req).filter((p) => {
		try {
			return fs.existsSync(p);
		} catch {
			return false;
		}
	});
	for (const file of new Set(files)) {
		for (const pkg of packages) {
			const full = path.join(pkg, ...file.split('/'));
			try {
				const stat = fs.statSync(full);
				if (!stat.isFile() || stat.size > MAX_FONT_BYTES) continue;
				fonts.set(file, fs.readFileSync(full).toString('base64'));
				break;
			} catch {
				// not in this package
			}
		}
	}
	return fonts;
}
