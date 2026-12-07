import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SETTINGS_VERSION, dataVersionOf, migrateSettings, sanitizeSettings, unknownFields } from '../src/settings';
import { serializeExportLinks } from '../src/shared/exportLinks';

/**
 * data.json as each release wrote it, with values changed from
 * the defaults so a lost field shows. Releases not listed wrote the same
 * fields as the one before them (0.1.x = 0.1.0, 0.4.1 and 0.5.0 = 0.4.0,
 * 0.8.0 = 0.7.0).
 */
const v010 = {
	environment: 'sandbox',
	trackingFolder: 'Work/Tracking',
	signedFolder: 'Work/Signed',
	pollMinutes: 5,
	confirmShareUploads: false,
	uploadLocation: 'space',
	defaultSpace: { id: 'space-1', name: 'Legal' },
	workspace: { id: 'ws-1', name: 'Acme' },
	exportOptions: {
		pageSize: 'Letter',
		landscape: true,
		margins: { top: 10, right: 12, bottom: 10, left: 12 },
		style: 'formal',
		fontSize: 14,
		headerText: 'Draft',
		footerText: '',
		pageNumbers: false,
		pageNumberFormat: '{{current}}',
		hideFrontmatter: false,
		titleFromFileName: true,
		breakBeforeH1: true,
		outline: false,
	},
	activity: [{ at: '2026-12-01T10:00:00.000Z', kind: 'exported', path: 'Notes/Plan.pdf' }],
};

const v020 = { ...v010, askUploadAfterExport: false, exportOptions: { ...v010.exportOptions, watermarkText: 'Confidential' } };

const v030 = {
	...v020,
	exportFolder: 'Exports',
	openAfterExport: false,
	exportCss: '.lumin-export h1 { color: navy; }',
	exportPresets: [{ name: 'Handout', options: { ...v020.exportOptions, pageSize: 'A5' } }],
	exportOptions: { ...v020.exportOptions, headerAlign: 'right', footerAlign: 'left', pageNumberAlign: 'center' },
};

const v040 = { ...v030, exportOptions: { ...v030.exportOptions, style: 'report', titlePage: true, toc: true, tocDepth: 2 } };

const v060 = {
	...v040,
	exportOptions: {
		...v040.exportOptions,
		pageNumbersFrom: 'after-contents',
		tocPageNumbers: false,
		watermarkColor: '#cc0000',
		watermarkOpacity: 30,
		watermarkAngle: 30,
		watermarkImage: 'Assets/logo.png',
		codeWrap: 'shrink',
		codeLineNumbers: true,
	},
};

const v070 = {
	...v060,
	exports: serializeExportLinks([
		{ pdf: 'Exports/Plan.pdf', notes: ['Notes/Plan.md'], options: { ...sanitizeSettings(v060).exportOptions, pageSize: 'A5' }, name: 'Plan', at: '2026-12-07T09:00:00.000Z' },
	]),
};

const RELEASES: Array<[string, Record<string, unknown>]> = [
	['0.1.0', v010],
	['0.2.0', v020],
	['0.3.0', v030],
	['0.4.0', v040],
	['0.6.0', v060],
	['0.7.0', v070],
];

describe('data.json from every release', () => {
	it.each(RELEASES)('keeps what %s stored', (_v, raw) => {
		const s = sanitizeSettings(JSON.parse(JSON.stringify(raw)));
		expect(s.environment).toBe('sandbox');
		expect(s.trackingFolder).toBe('Work/Tracking');
		expect(s.signedFolder).toBe('Work/Signed');
		expect(s.pollMinutes).toBe(5);
		expect(s.confirmShareUploads).toBe(false);
		expect(s.uploadLocation).toBe('space');
		expect(s.defaultSpace).toEqual({ id: 'space-1', name: 'Legal' });
		expect(s.workspace).toEqual({ id: 'ws-1', name: 'Acme' });
		expect(s.activity).toHaveLength(1);
		const o = s.exportOptions;
		expect(o.pageSize).toBe('Letter');
		expect(o.landscape).toBe(true);
		expect(o.margins).toEqual({ top: 10, right: 12, bottom: 10, left: 12 });
		expect(o.fontSize).toBe(14);
		expect(o.headerText).toBe('Draft');
		expect(o.pageNumbers).toBe(false);
		expect(o.pageNumberFormat).toBe('{{current}}');
		expect(o.hideFrontmatter).toBe(false);
		expect(o.titleFromFileName).toBe(true);
		expect(o.outline).toBe(false);
		// Every field of today's options is there, from the stored data or the defaults.
		expect(Object.keys(o).sort()).toEqual(Object.keys(DEFAULT_SETTINGS.exportOptions).sort());
	});

	it('keeps the fields each release added', () => {
		expect(sanitizeSettings(v020).askUploadAfterExport).toBe(false);
		expect(sanitizeSettings(v020).exportOptions.watermarkText).toBe('Confidential');
		const s3 = sanitizeSettings(v030);
		expect(s3.exportFolder).toBe('Exports');
		expect(s3.openAfterExport).toBe(false);
		expect(s3.exportCss).toContain('navy');
		expect(s3.exportPresets.map((p) => [p.name, p.options.pageSize])).toEqual([['Handout', 'A5']]);
		expect(s3.exportOptions.headerAlign).toBe('right');
		const s4 = sanitizeSettings(v040);
		expect([s4.exportOptions.style, s4.exportOptions.titlePage, s4.exportOptions.toc, s4.exportOptions.tocDepth]).toEqual(['report', true, true, 2]);
		const s6 = sanitizeSettings(v060).exportOptions;
		expect([s6.pageNumbersFrom, s6.tocPageNumbers, s6.watermarkColor, s6.watermarkOpacity, s6.watermarkAngle, s6.watermarkImage, s6.codeWrap, s6.codeLineNumbers]).toEqual([
			'after-contents',
			false,
			'#cc0000',
			30,
			30,
			'Assets/logo.png',
			'shrink',
			true,
		]);
		const s7 = sanitizeSettings(v070);
		expect(s7.exports).toHaveLength(1);
		expect(s7.exports[0]!.options.pageSize).toBe('A5');
	});

	it('reads its own saved data back unchanged', () => {
		const s = sanitizeSettings(v070);
		const saved = JSON.parse(JSON.stringify({ ...s, exports: serializeExportLinks(s.exports), dataVersion: SETTINGS_VERSION }));
		expect(sanitizeSettings(saved)).toEqual(s);
	});
});

describe('data format version', () => {
	it('counts data without a version as 0 and brings it up to date', () => {
		expect(dataVersionOf(v010)).toBe(0);
		expect(dataVersionOf({ ...v070, dataVersion: SETTINGS_VERSION })).toBe(SETTINGS_VERSION);
		expect(dataVersionOf({ dataVersion: 'x' })).toBe(0);
		expect(migrateSettings(v010)).toMatchObject({ environment: 'sandbox' });
		expect(migrateSettings(null)).toEqual({});
	});

	it('reads data from a newer version and keeps the fields it does not know', () => {
		const newer = { ...v070, dataVersion: SETTINGS_VERSION + 1, teamFolder: 'Shared', exportOptions: { ...v070.exportOptions, futureOption: true } };
		const s = sanitizeSettings(newer);
		expect(s.exportFolder).toBe('Exports');
		expect(unknownFields(newer)).toEqual({ teamFolder: 'Shared' });
		expect(unknownFields(v070)).toEqual({});
	});

	it('starts from the defaults with no data', () => {
		expect(sanitizeSettings(null)).toEqual(sanitizeSettings({}));
		expect(dataVersionOf(undefined)).toBe(SETTINGS_VERSION);
	});
});
