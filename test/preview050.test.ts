import { describe, expect, it } from 'vitest';
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, RENDER_OPTIONS, renderKey } from '../src/shared/exportOptions';
import { prepareMarkdown } from '../src/shared/exportMarkdown';
import { DEFAULT_ZOOM, PX_PER_PT, ZOOM_STEPS, pageIndex, parseZoom, stepZoom, zoomPercent, zoomScale } from '../src/shared/previewZoom';
import { QUIET_MS, waitState } from '../src/shared/renderWait';

const opts = (over: Partial<ExportOptions> = {}): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, ...over });

/** Another valid value for every option. A new option fails here until it is listed, so it gets sorted into render or print. */
const OTHER: { [K in keyof ExportOptions]: ExportOptions[K] } = {
	pageSize: 'Letter',
	landscape: true,
	margins: { top: 5, right: 6, bottom: 7, left: 8 },
	style: 'formal',
	fontSize: 15,
	headerText: 'Header',
	footerText: 'Footer',
	pageNumbers: false,
	pageNumberFormat: '{{current}}',
	hideFrontmatter: false,
	titleFromFileName: true,
	breakBeforeH1: true,
	outline: false,
	watermarkText: 'Draft',
	headerAlign: 'right',
	footerAlign: 'center',
	pageNumberAlign: 'left',
	titlePage: true,
	toc: true,
	tocDepth: 1,
	pageNumbersFrom: 'after-contents',
	tocPageNumbers: false,
	watermarkColor: '#c00000',
	watermarkOpacity: 20,
	watermarkAngle: 0,
	watermarkImage: 'logo.png',
	codeWrap: 'shrink',
	codeLineNumbers: true,
	formFields: true,
	headingNumbers: true,
	captions: true,
	imageQuality: 'screen',
	sheetLayout: 'booklet',
	propertiesStyle: 'yaml',
	propertyNames: 'client',
	longPage: true,
	bodyFont: 'Inter',
	headingFont: 'Lora.ttf',
	codeFont: 'Fira Code',
	textAlign: 'justify',
	lineHeight: 2,
	paragraphGap: 0,
	paragraphIndent: 2,
	headingColor: '#c00000',
	calloutColors: 'note: #c00000',
	cssSnippets: ['print'],
	headerImage: 'logo.png',
	headerImageAlign: 'left',
	headerImagePages: 'first',
};

/** Options that change the Markdown only while the properties are printed, so they are compared with properties on. */
const WITH_PROPERTIES: ReadonlyArray<keyof ExportOptions> = ['propertiesStyle', 'propertyNames'];
const PROPERTIES = { title: 'Plan', client: 'Acme' };

/** Options that change the rendered note without changing its Markdown: the images are drawn again. */
const RENDERED_IMAGES: ReadonlyArray<keyof ExportOptions> = ['imageQuality'];

const NOTE = `---
title: Plan
---
# One

Text.

Figure: A chart

///

# Two

/// landscape

More.
`;

describe('render once, print many', () => {
	it('lists another value for every option', () => {
		expect(Object.keys(OTHER).sort()).toEqual(Object.keys(DEFAULT_EXPORT_OPTIONS).sort());
		for (const k of Object.keys(OTHER) as Array<keyof ExportOptions>) expect(OTHER[k]).not.toEqual(DEFAULT_EXPORT_OPTIONS[k]);
	});

	it('renders again only for the options that change the Markdown', () => {
		for (const k of Object.keys(OTHER) as Array<keyof ExportOptions>) {
			const shown = WITH_PROPERTIES.includes(k) ? { hideFrontmatter: false } : {};
			const base = opts(shown);
			const changed = opts({ ...shown, [k]: OTHER[k] });
			const md = (o: ExportOptions): string => prepareMarkdown(NOTE, 'Plan', o, { properties: PROPERTIES });
			const sameMarkdown = md(changed) === md(base) && !RENDERED_IMAGES.includes(k);
			const sameKey = renderKey(changed) === renderKey(base);
			expect({ option: k, sameKey }).toEqual({ option: k, sameKey: sameMarkdown });
			expect((RENDER_OPTIONS as readonly string[]).includes(k)).toBe(!sameMarkdown);
		}
	});
});

describe('preview zoom', () => {
	const a4 = { width: 595, height: 842 };
	const a4turned = { width: 842, height: 595 };

	it('fits the widest page to the width, and the tallest page into the height for fit page', () => {
		expect(zoomScale('fit-width', [a4], { width: 595, height: 400 })).toBeCloseTo(1, 5);
		expect(zoomScale('fit-width', [a4, a4turned], { width: 842, height: 400 })).toBeCloseTo(1, 5);
		expect(zoomScale('fit-page', [a4], { width: 595, height: 421 })).toBeCloseTo(0.5, 5);
		expect(zoomScale('fit-page', [a4], { width: 300, height: 2000 })).toBeCloseTo(300 / 595, 5);
	});

	it('shows percentages of the printed size, within limits', () => {
		expect(zoomScale(100, [a4], { width: 10, height: 10 })).toBeCloseTo(PX_PER_PT, 5);
		expect(zoomPercent(zoomScale(150, [], { width: 0, height: 0 }))).toBe(150);
		expect(zoomScale('fit-width', [a4], { width: 5, height: 5 })).toBe(0.2);
		expect(zoomScale('fit-width', [], { width: 500, height: 500 })).toBe(PX_PER_PT);
	});

	it('steps in and out through the offered levels, from wherever the preview is', () => {
		expect(stepZoom(100, 1)).toBe(125);
		expect(stepZoom(100, -1)).toBe(75);
		expect(stepZoom(88, 1)).toBe(100);
		expect(stepZoom(88, -1)).toBe(75);
		expect(stepZoom(200, 1)).toBe(200);
		expect(stepZoom(50, -1)).toBe(50);
		expect(stepZoom(30, 1)).toBe(50);
	});

	it('reads the zoom menu and typed page numbers', () => {
		expect(DEFAULT_ZOOM).toBe('fit-width');
		expect(parseZoom('fit-page')).toBe('fit-page');
		expect(parseZoom('125')).toBe(125);
		expect(parseZoom('130')).toBe('fit-width');
		expect(ZOOM_STEPS).toContain(100);
		expect(pageIndex('3', 12)).toBe(2);
		expect(pageIndex(' 40 ', 12)).toBe(11);
		expect(pageIndex('0', 12)).toBe(0);
		expect(pageIndex('2.5', 12)).toBeNull();
		expect(pageIndex('', 12)).toBeNull();
		expect(pageIndex('1', 0)).toBeNull();
	});
});

describe('waiting for other plugins', () => {
	it('is done once nothing has changed for a moment, and gives up at the deadline', () => {
		expect(waitState(0, QUIET_MS - 1, 5000)).toBe('wait');
		expect(waitState(0, QUIET_MS, 5000)).toBe('done');
		expect(waitState(4900, 5000, 5000)).toBe('timeout');
		expect(waitState(4900, 5000 + QUIET_MS, 5000)).toBe('done');
	});
});
