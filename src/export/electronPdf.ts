import { TEXT } from '../shared/text';
import { Platform } from 'obsidian';
import type { PrintOptions } from '../shared/exportHtml';
import { type PrinterOptions, runPrintJob } from '../shared/printing';

/**
 * Prints an HTML page to PDF with Chromium (Electron's `printToPDF`), in a
 * hidden window that has JavaScript turned off and can't navigate. The page
 * itself carries a CSP that blocks network loads (see exportHtml.ts).
 *
 * Printing on paper uses the same kind of window, shown, so the system's
 * print window has a window to open over on every platform.
 *
 * Desktop only. Electron isn't part of Obsidian's API, so everything here is
 * looked up at runtime and fails with a clear message if it's missing.
 */

interface PdfWebContents {
	loadFile(path: string): Promise<void>;
	printToPDF(options: PrintOptions): Promise<Uint8Array>;
	print(options: PrinterOptions, callback: (success: boolean, failureReason: string) => void): void;
	on(event: 'will-navigate', listener: (e: { preventDefault(): void }) => void): void;
	setWindowOpenHandler(handler: () => { action: 'deny' }): void;
	getPrintersAsync?(): Promise<unknown[]>;
}

interface PdfWindow {
	webContents: PdfWebContents;
	destroy(): void;
	isDestroyed(): boolean;
	show(): void;
	once(event: 'closed', listener: () => void): void;
}

type BrowserWindowCtor = new (options: Record<string, unknown>) => PdfWindow;

interface NodeFs {
	promises: { writeFile(path: string, data: string, enc: 'utf8'): Promise<void>; unlink(path: string): Promise<void> };
}
interface NodeOs {
	tmpdir(): string;
}
interface NodePath {
	join(...parts: string[]): string;
}

type NodeRequire = (id: string) => unknown;

/** Node's `require` in Obsidian's desktop app, or null elsewhere. */
export function nodeRequire(): NodeRequire | null {
	const r = (window as unknown as { require?: NodeRequire }).require;
	return typeof r === 'function' ? r : null;
}

/** Obsidian's own window, so a shown print window opens over it. Null when it can't be found. */
function currentWindow(req: NodeRequire): unknown {
	for (const id of ['@electron/remote', 'electron']) {
		try {
			const mod = req(id) as { remote?: { getCurrentWindow?: () => unknown }; getCurrentWindow?: () => unknown } | null;
			const get = id === 'electron' ? mod?.remote?.getCurrentWindow : mod?.getCurrentWindow;
			if (typeof get === 'function') return get() ?? null;
		} catch {
			// try the next one
		}
	}
	return null;
}

function browserWindow(req: NodeRequire): BrowserWindowCtor | null {
	for (const id of ['@electron/remote', 'electron']) {
		try {
			const mod = req(id) as { remote?: { BrowserWindow?: BrowserWindowCtor }; BrowserWindow?: BrowserWindowCtor } | null;
			const ctor = id === 'electron' ? mod?.remote?.BrowserWindow : mod?.BrowserWindow;
			if (typeof ctor === 'function') return ctor;
		} catch {
			// try the next one
		}
	}
	return null;
}

export class PdfExportUnavailableError extends Error {
	constructor() {
		super(TEXT.errors.desktopOnly);
		this.name = 'PdfExportUnavailableError';
	}
}

export function canExportPdf(): boolean {
	if (!Platform.isDesktopApp) return false;
	const req = nodeRequire();
	return req !== null && browserWindow(req) !== null;
}

let counter = 0;

/**
 * Loads `html` in a window with JavaScript off, runs `use` on it, then removes
 * the window and the temporary file. The window stays hidden unless `shown`.
 */
async function withPrintWindow<T>(html: string, use: (win: PdfWindow) => Promise<T>, shown = false): Promise<T> {
	const req = nodeRequire();
	const BrowserWindow = req && Platform.isDesktopApp ? browserWindow(req) : null;
	if (!req || !BrowserWindow) throw new PdfExportUnavailableError();
	const fs = req('fs') as NodeFs;
	const os = req('os') as NodeOs;
	const path = req('path') as NodePath;

	const tmp = path.join(os.tmpdir(), `lumin-export-${Date.now()}-${++counter}.html`);
	await fs.promises.writeFile(tmp, html, 'utf8');
	const options: Record<string, unknown> = {
		show: false,
		width: 900,
		height: shown ? 900 : 1200,
		...(shown ? { center: true, autoHideMenuBar: true, minimizable: false } : {}),
		webPreferences: {
			javascript: false,
			nodeIntegration: false,
			contextIsolation: true,
			sandbox: true,
			webSecurity: true,
			images: true,
		},
	};
	const parent = shown ? currentWindow(req) : null;
	let win: PdfWindow;
	try {
		win = new BrowserWindow(parent ? { ...options, parent } : options);
	} catch (e) {
		// Without a parent the window still opens, only not tied to Obsidian's.
		if (!parent) throw e;
		win = new BrowserWindow(options);
	}
	try {
		win.webContents.on('will-navigate', (e) => e.preventDefault());
		win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
		await win.webContents.loadFile(tmp);
		if (shown) win.show();
		return await use(win);
	} finally {
		if (!win.isDestroyed()) win.destroy();
		await fs.promises.unlink(tmp).catch(() => undefined);
	}
}

/** Returns the PDF bytes for `html`. Writes a temporary file and always removes it. */
export async function printHtmlToPdf(html: string, options: PrintOptions): Promise<ArrayBuffer> {
	return withPrintWindow(html, async (win) => {
		const bytes = await win.webContents.printToPDF(options);
		return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
	});
}

/**
 * Opens the system's print window for `html`, the same page the PDF is made
 * from, over a window that shows the page. Resolves to false when the user
 * cancels, or closes the window that shows the page. Nothing is saved in the
 * vault.
 */
export async function printHtmlToPrinter(html: string, options: PrinterOptions): Promise<boolean> {
	return withPrintWindow(
		html,
		(win) =>
			runPrintJob(
				{
					...(win.webContents.getPrintersAsync ? { getPrintersAsync: () => win.webContents.getPrintersAsync!() } : {}),
					print: (o, cb) => win.webContents.print(o, cb),
					onClosed: (listener) => win.once('closed', listener),
				},
				options,
			),
		true,
	);
}
