/**
 * Printing on paper: the options for Electron's `webContents.print` and the
 * rules around one print job. No Obsidian, no Electron: the window is passed
 * in, so the rules can be tested.
 */
import type { ExportOptions } from './exportOptions';
import { TEXT } from './text';

/** Options for Electron's `webContents.print`, which opens the system's print window. */
export interface PrinterOptions {
	silent: boolean;
	printBackground: boolean;
	pageSize: string;
	landscape: boolean;
	margins: { marginType: 'default' };
	/** Pages on each sheet of paper; set for two pages per sheet. */
	pagesPerSheet?: number;
}

/**
 * Options for printing the same page on paper. The print window is always
 * shown. Margins are left to the page's own `@page` rules, as in the PDF; the
 * paper size is a starting value that the user can change in the print window.
 */
export function printerOptions(o: ExportOptions): PrinterOptions {
	const options: PrinterOptions = { silent: false, printBackground: true, pageSize: o.pageSize, landscape: o.landscape, margins: { marginType: 'default' } };
	// Two pages per sheet is the printer's own setting. A booklet needs its page order, which only the saved PDF has.
	if (o.sheetLayout === 'two-up') options.pagesPerSheet = 2;
	return options;
}

/** True when the reason a print job failed is that the user closed the print window. */
export function isPrintCancelled(reason: string | null | undefined): boolean {
	return /cancel/i.test(reason ?? '');
}

/** True when the reason a print job failed is that the computer has no printer. */
export function isNoPrinter(reason: string | null | undefined): boolean {
	return /no (valid )?printers?/i.test(reason ?? '');
}

/** Thrown when there is no printer to print on. */
export class NoPrinterError extends Error {
	constructor() {
		super(TEXT.errors.noPrinter);
		this.name = 'NoPrinterError';
	}
}

/** The window a page is printed from, as far as a print job needs it. */
export interface PrintTarget {
	/** Electron's list of printers; missing in Electron versions without it. */
	getPrintersAsync?: () => Promise<unknown[]>;
	print(options: PrinterOptions, callback: (success: boolean, failureReason: string) => void): void;
	/** Calls `listener` when the user closes the window the page is shown in. */
	onClosed(listener: () => void): void;
}

/**
 * Runs one print job. Resolves to true when the pages went to a printer and
 * false when the user cancelled, either in the system's print window or by
 * closing the window that shows the page. With no printer, it fails with a
 * message that says what to do instead.
 */
export async function runPrintJob(target: PrintTarget, options: PrinterOptions): Promise<boolean> {
	if (target.getPrintersAsync) {
		const printers = await target.getPrintersAsync().catch(() => null);
		if (Array.isArray(printers) && printers.length === 0) throw new NoPrinterError();
	}
	return new Promise<boolean>((resolve, reject) => {
		let done = false;
		const finish = (f: () => void): void => {
			if (done) return;
			done = true;
			f();
		};
		target.onClosed(() => finish(() => resolve(false)));
		target.print(options, (success, failureReason) =>
			finish(() => {
				if (success) resolve(true);
				else if (isPrintCancelled(failureReason)) resolve(false);
				else if (isNoPrinter(failureReason)) reject(new NoPrinterError());
				else reject(new Error(failureReason || TEXT.errors.printFailed));
			}),
		);
	});
}
