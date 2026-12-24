import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SETTINGS_VERSION } from '../src/settings';
import { TITLE_PAGE_PROPS } from '../src/shared/documentParts';
import { DEFAULT_EXPORT_OPTIONS } from '../src/shared/exportOptions';
import { FM, TRACKING_TAG } from '../src/shared/frontmatter';
import { NOTE_PROPS } from '../src/shared/noteExportOptions';
import { DETAIL_PROPS } from '../src/shared/pdfInfo';

/**
 * The formats listed in docs/FORMATS.md. A failure here means a
 * name people's notes, hotkeys or settings depend on has changed: if that is
 * meant, it needs a migration and an update to FORMATS.md.
 */
describe('stable formats', () => {
	it('keeps the command IDs', () => {
		const main = readFileSync('src/main.ts', 'utf8');
		const ids = [...main.matchAll(/\bid: '([a-z-]+)'/g)].map((m) => m[1]);
		expect(ids).toEqual([
			'open-panel',
			'export-to-pdf',
			'export-linked-to-pdf',
			'export-selection-to-pdf',
			'export-to-pdf-last-options',
			'connect-account',
			'disconnect-account',
			'share-to-workspace',
			'open-in-lumin',
			'send-for-signature',
			'cancel-signature-request',
			'refresh-status',
			'download-signed-copy',
		]);
	});

	it('keeps the plugin ID', () => {
		expect(JSON.parse(readFileSync('manifest.json', 'utf8')).id).toBe('pdf-export-live-preview');
	});

	it('keeps the tracking note properties', () => {
		expect(TRACKING_TAG).toBe('lumin');
		expect(Object.values(FM)).toEqual([
			'lumin_source',
			'lumin_source_missing',
			'lumin_document_id',
			'lumin_workspace_id',
			'lumin_signature_request_id',
			'lumin_status',
			'lumin_api_status',
			'lumin_updated',
			'lumin_url',
			'lumin_request_url',
			'lumin_signed_copy',
			'lumin_expires',
			'lumin_title',
			'lumin_location',
			'lumin_uploaded_size',
			'lumin_uploaded_modified',
			'lumin_uploaded_sha256',
			'lumin_uploaded_at',
		]);
	});

	it('keeps the note properties the export reads', () => {
		expect(Object.values(NOTE_PROPS).sort()).toEqual(
			[
				'pdf_preset',
				'pdf_page_size',
				'pdf_landscape',
				'pdf_margins',
				'pdf_style',
				'pdf_font_size',
				'pdf_header',
				'pdf_footer',
				'pdf_page_numbers',
				'pdf_watermark',
				'pdf_title',
				'pdf_hide_properties',
				'pdf_break_before_h1',
				'pdf_bookmarks',
				'pdf_title_page',
				'pdf_toc',
				'pdf_toc_depth',
				'pdf_toc_page_numbers',
				'pdf_page_numbers_from',
				'pdf_watermark_color',
				'pdf_watermark_opacity',
				'pdf_watermark_angle',
				'pdf_watermark_image',
				'pdf_code',
				'pdf_code_line_numbers',
				'pdf_form_fields',
				'pdf_heading_numbers',
				'pdf_captions',
				'pdf_images',
				'pdf_layout',
				'pdf_properties',
				'pdf_long_page',
				'pdf_font',
				'pdf_heading_font',
				'pdf_code_font',
				'pdf_text_align',
				'pdf_line_height',
				'pdf_paragraph_spacing',
				'pdf_paragraph_indent',
				'pdf_heading_color',
				'pdf_callout_colors',
				'pdf_css_snippets',
				'pdf_header_image',
				'pdf_header_image_position',
				'pdf_header_image_pages',
				'pdf_appendix',
			].sort(),
		);
		expect(TITLE_PAGE_PROPS).toEqual({ title: 'title', subtitle: 'subtitle', author: 'author', date: 'date' });
		expect(DETAIL_PROPS).toEqual({
			author: ['author', 'authors'],
			subject: ['description', 'subject', 'summary'],
			keywords: ['keywords', 'tags'],
			lang: ['lang', 'language'],
		});
	});

	it('keeps the settings fields, and says which version they are', () => {
		expect(SETTINGS_VERSION).toBe(1);
		expect(Object.keys(DEFAULT_SETTINGS).sort()).toEqual(
			[
				'environment',
				'trackingFolder',
				'signedFolder',
				'pollMinutes',
				'confirmShareUploads',
				'askUploadAfterExport',
				'uploadLocation',
				'defaultSpace',
				'workspace',
				'exportFolder',
				'openAfterExport',
				'webImages',
				'exportOptions',
				'exportCss',
				'exportPresets',
				'activity',
				'exports',
			].sort(),
		);
		// Stored in exportOptions, presets and exports: renaming one loses people's choices.
		expect(Object.keys(DEFAULT_EXPORT_OPTIONS)).toEqual([
			'pageSize',
			'landscape',
			'margins',
			'style',
			'fontSize',
			'headerText',
			'footerText',
			'pageNumbers',
			'pageNumberFormat',
			'hideFrontmatter',
			'titleFromFileName',
			'breakBeforeH1',
			'outline',
			'watermarkText',
			'headerAlign',
			'footerAlign',
			'pageNumberAlign',
			'titlePage',
			'toc',
			'tocDepth',
			'pageNumbersFrom',
			'tocPageNumbers',
			'watermarkColor',
			'watermarkOpacity',
			'watermarkAngle',
			'watermarkImage',
			'codeWrap',
			'codeLineNumbers',
			'formFields',
			'headingNumbers',
			'captions',
			'imageQuality',
			'sheetLayout',
			'propertiesStyle',
			'propertyNames',
			'longPage',
			'bodyFont',
			'headingFont',
			'codeFont',
			'textAlign',
			'lineHeight',
			'paragraphGap',
			'paragraphIndent',
			'headingColor',
			'calloutColors',
			'cssSnippets',
			'headerImage',
			'headerImageAlign',
			'headerImagePages',
		]);
	});

	it('lists every pdf_ property and command ID in FORMATS.md', () => {
		const doc = readFileSync('docs/FORMATS.md', 'utf8');
		for (const p of Object.values(NOTE_PROPS)) expect(doc, p).toContain(`\`${p}\``);
		for (const p of Object.values(FM)) expect(doc, p).toContain(`\`${p}\``);
		const main = readFileSync('src/main.ts', 'utf8');
		for (const [, id] of main.matchAll(/\bid: '([a-z-]+)'/g)) expect(doc, id).toContain(`\`${id}\``);
	});
});
