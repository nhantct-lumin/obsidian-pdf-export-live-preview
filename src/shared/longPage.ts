/**
 * The whole document on one long page, for reading on screen. The export
 * prints it on the tallest page allowed, reads where the content ended, and
 * prints again on a page of that height. Pure numbers and CSS, no Obsidian.
 */
import type { ExportOptions, Margins } from './exportOptions';

/**
 * The ids of empty blocks before and after everything. The content's height is
 * the distance between them: where Chromium says each one is can leave out the
 * page's top margin, but it does so for both.
 */
export const START_ANCHOR = 'lumin-start';
export const END_ANCHOR = 'lumin-end';

const MM_PER_PT = 25.4 / 72;

/** The tallest page: 200 inches (14,400 points). Chromium prints taller ones, but Acrobat can't show them. */
export const MAX_LONG_PAGE_MM = 5080;

/** Room under the content, in mm, tried in turn: a page a hair too short spills onto a second one. */
export const LONG_PAGE_SLACK_MM = [2, 20] as const;

/** The options for one long page: nothing that belongs to separate pages. */
export function longPageOptions(o: ExportOptions): ExportOptions {
	return { ...o, headerText: '', headerImage: '', footerText: '', pageNumbers: false, tocPageNumbers: false, sheetLayout: 'single' };
}

/** The page's height in mm for content this many points high. At least the paper's own height. */
export function longPageHeight(contentPt: number, margins: Pick<Margins, 'top' | 'bottom'>, paperMm: number, slackMm: number): number {
	const height = Math.min(MAX_LONG_PAGE_MM, Math.max(paperMm, margins.top + contentPt * MM_PER_PT + margins.bottom + slackMm));
	return Math.round(height * 100) / 100;
}

/** Takes out every page break and named page, so the content stays on the one page. */
export function longPageCss(coverClass: string): string {
	return `body * { break-before: auto !important; break-after: auto !important; page: auto !important; }
.${coverClass} { height: auto; padding: 2em 0 3em; }`;
}
