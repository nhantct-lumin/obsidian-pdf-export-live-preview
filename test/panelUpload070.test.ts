import { describe, expect, it, vi } from 'vitest';
import { CloudService } from '../src/cloud/cloudService';
import { FileTooLargeError, GateError, LuminApiError, describeError, retryIn } from '../src/cloud/errors';
import { consumeTicket } from '../src/cloud/gateTicket';
import { type UploadManyPlan, UploadGate } from '../src/cloud/uploadGate';
import { type ExportLink, addExportLink, againPlan, canExportAgain, dropExportLinks, MAX_EXPORT_LINKS, renameInExportLinks, sanitizeExportLinks, serializeExportLinks, sourceLabel, storedOptions } from '../src/shared/exportLinks';
import { DEFAULT_EXPORT_OPTIONS } from '../src/shared/exportOptions';
import { buildPanelItems, canSelectForUpload, countByZone, describeItem, exportedFrom, filterItems, selectedForUpload, zoneTooltip } from '../src/shared/panelItems';
import { sanitizeSettings, type UploadDestination } from '../src/settings';
import type { TrackingRecord } from '../src/shared/types';
import { jsonResponse, writeCalls } from './helpers';
import { setup } from './setup';

const AT = '2026-12-07T10:00:00.000Z';
const link = (over: Partial<ExportLink> = {}): ExportLink => ({
	pdf: 'Exports/Plan.pdf',
	notes: ['Notes/Plan.md'],
	options: { ...DEFAULT_EXPORT_OPTIONS },
	name: 'Plan',
	at: AT,
	...over,
});

describe('export links (12.1, D-42)', () => {
	it('keeps one link per PDF, newest first, and a limited number', () => {
		let list = addExportLink([], link());
		list = addExportLink(list, link({ pdf: 'Exports/Other.pdf' }));
		list = addExportLink(list, link({ name: 'Plan again' }));
		expect(list.map((l) => l.pdf)).toEqual(['Exports/Plan.pdf', 'Exports/Other.pdf']);
		expect(list[0]!.name).toBe('Plan again');
		for (let i = 0; i < MAX_EXPORT_LINKS + 5; i++) list = addExportLink(list, link({ pdf: `x/${i}.pdf` }));
		expect(list).toHaveLength(MAX_EXPORT_LINKS);
	});

	it('follows renamed PDFs, notes and folders, and forgets deleted PDFs', () => {
		const list = [link(), link({ pdf: 'Exports/Both.pdf', notes: ['Notes/Plan.md', 'Notes/Sub/Two.md'] })];
		const a = renameInExportLinks(list, 'Exports/Plan.pdf', 'Exports/Plan v1.pdf')!;
		expect(a[0]!.pdf).toBe('Exports/Plan v1.pdf');
		const b = renameInExportLinks(a, 'Notes', 'Work')!;
		expect(b[0]!.notes).toEqual(['Work/Plan.md']);
		expect(b[1]!.notes).toEqual(['Work/Plan.md', 'Work/Sub/Two.md']);
		expect(renameInExportLinks(b, 'Elsewhere.md', 'Moved.md')).toBeNull();
		// "Exports2" is not inside "Exports".
		expect(renameInExportLinks([link({ pdf: 'Exports2/a.pdf' })], 'Exports', 'Out')).toBeNull();
		expect(dropExportLinks(b, 'Exports')).toEqual([]);
		expect(dropExportLinks(b, 'Exports/Both.pdf')!.map((l) => l.pdf)).toEqual(['Exports/Plan v1.pdf']);
		// Deleting a note keeps the link, so Export again can say what is missing.
		expect(dropExportLinks(b, 'Work/Plan.md')).toBeNull();
	});

	it('stores only the options that differ from the defaults, and reads them back', () => {
		const changed = link({ options: { ...DEFAULT_EXPORT_OPTIONS, pageSize: 'Letter', watermarkText: 'Draft' }, selection: true });
		expect(storedOptions(changed.options)).toEqual({ pageSize: 'Letter', watermarkText: 'Draft' });
		const json = JSON.parse(JSON.stringify(serializeExportLinks([changed]))) as unknown;
		const back = sanitizeExportLinks(json);
		expect(back).toEqual([changed]);
	});

	it('drops broken entries when reading data.json', () => {
		const back = sanitizeExportLinks([
			null,
			{ pdf: 'a.pdf', notes: [], at: AT },
			{ pdf: 'b.pdf', notes: ['b.md'], at: 'yesterday' },
			{ pdf: 'c.pdf', notes: ['c.md', 7], at: AT, options: { pageSize: 'Huge' } },
			{ pdf: 'c.pdf', notes: ['other.md'], at: AT },
		]);
		expect(back).toHaveLength(1);
		expect(back[0]!.notes).toEqual(['c.md']);
		expect(back[0]!.options.pageSize).toBe(DEFAULT_EXPORT_OPTIONS.pageSize);
		expect(back[0]!.name).toBe('c');
		expect(sanitizeSettings({ exports: [{ pdf: 'd.pdf', notes: ['d.md'], at: AT }] }).exports).toHaveLength(1);
		expect(sanitizeSettings(null).exports).toEqual([]);
	});

	it('plans Export again next to the old PDF, with the name first asked for', () => {
		expect(againPlan(link({ pdf: 'Exports/Plan 2.pdf' }), () => true)).toEqual({ notes: ['Notes/Plan.md'], missing: [], folder: 'Exports', name: 'Plan' });
		expect(againPlan(link({ pdf: 'Plan.pdf' }), () => true).folder).toBe('');
		const both = link({ notes: ['a.md', 'b.md'] });
		expect(againPlan(both, (p) => p === 'b.md')).toMatchObject({ notes: ['b.md'], missing: ['a.md'] });
		expect(() => againPlan(link(), () => false)).toThrow('"Plan.md" is no longer in the vault');
		expect(() => againPlan(both, () => false)).toThrow('None of the notes');
		expect(() => againPlan(link({ selection: true }), () => true)).toThrow('selected text');
		expect(canExportAgain(link({ selection: true }))).toBe(false);
		expect(canExportAgain(null)).toBe(false);
		expect(sourceLabel(link())).toBe('Plan');
		expect(sourceLabel(both)).toBe('2 notes');
	});
});

describe('exported PDFs in the panel (12.2)', () => {
	const pdfs = [
		{ path: 'Exports/Plan.pdf', size: 10, mtime: 3 },
		{ path: 'Scans/Receipt.pdf', size: 10, mtime: 2 },
	];
	const items = buildPanelItems(pdfs, [], () => null, (p) => (p === 'Exports/Plan.pdf' ? link() : null));

	it('filters and counts the PDFs this plugin exported', () => {
		expect(countByZone(items).exported).toBe(1);
		expect(filterItems(items, 'exported', '').map((i) => i.path)).toEqual(['Exports/Plan.pdf']);
	});

	it('names the note on the row and in the tooltip', () => {
		const now = Date.parse(AT);
		expect(describeItem(items[0]!, now)).toBe('Local · Exported from Plan');
		expect(describeItem(items[1]!, now)).toBe('Local · Scans');
		expect(exportedFrom(items[0]!)).toMatch(/^Exported from Notes\/Plan\.md on /);
		expect(zoneTooltip(items[0]!)).toContain('Exported from Notes/Plan.md');
		const sel = buildPanelItems(pdfs.slice(0, 1), [], () => null, () => link({ selection: true }));
		expect(exportedFrom(sel[0]!)).toMatch(/^Exported from a selection in Notes\/Plan\.md/);
	});
});

describe('picking PDFs to upload (12.3)', () => {
	it('only Local PDFs in the vault can be picked', () => {
		const items = buildPanelItems(
			[
				{ path: 'a.pdf', size: 1, mtime: 2 },
				{ path: 'b.pdf', size: 1, mtime: 1 },
			],
			[{ notePath: 'n.md', sourcePath: 'b.pdf', sourceMissing: false, documentId: 'd', workspaceId: 'w', signatureRequestId: null, status: 'shared', apiStatus: null, updatedAt: AT, url: null, signedCopyPath: null, expiresAt: null, title: null  } as TrackingRecord],
		);
		expect(items.filter(canSelectForUpload).map((i) => i.path)).toEqual(["a.pdf"]);
		expect(selectedForUpload(items, new Set(['b.pdf', 'a.pdf', 'gone.pdf']))).toEqual(['a.pdf']);
	});
});

const many = (over: Partial<UploadManyPlan> = {}): UploadManyPlan => ({
	items: [
		{ filePath: 'a/One.pdf', fileName: 'One.pdf', size: 10 },
		{ filePath: 'a/Two.pdf', fileName: 'Two.pdf', size: 20 },
	],
	workspace: { id: 'ws_1', name: 'Acme' },
	destination: { type: 'workspace' },
	destinationChoices: [{ type: 'workspace' }, { type: 'personal' }],
	skipped: [],
	...over,
});

describe('UploadGate.approveMany (12.3, D-43)', () => {
	it('always asks, once, and returns one ticket per file', async () => {
		const confirm = vi.fn(async () => true);
		const confirmMany = vi.fn(async (): Promise<boolean | UploadDestination> => true);
		const gate = new UploadGate(confirm, () => ({ confirmShareUploads: false }), confirmMany);
		const tickets = (await gate.approveMany(many()))!;
		expect(confirmMany).toHaveBeenCalledOnce();
		expect(confirm).not.toHaveBeenCalled();
		expect(tickets).toHaveLength(2);
		// A ticket covers its own file only, once.
		expect(() => consumeTicket(tickets[0]!, 'upload', { fileName: 'Two.pdf', size: 20 })).toThrow(GateError);
		consumeTicket(tickets[0]!, 'upload', { fileName: 'One.pdf', size: 10 });
		expect(() => consumeTicket(tickets[0]!, 'upload', { fileName: 'One.pdf', size: 10 })).toThrow(GateError);
		consumeTicket(tickets[1]!, 'upload', { fileName: 'Two.pdf', size: 20 });
	});

	it('uses the place picked in the confirmation for every file, and nothing on cancel', async () => {
		const gate = new UploadGate(vi.fn(), () => ({ confirmShareUploads: true }), async () => ({ type: 'personal' }));
		const tickets = (await gate.approveMany(many()))!;
		expect(tickets.map((t) => t.approved.destination?.type)).toEqual(['personal', 'personal']);
		const no = new UploadGate(vi.fn(), () => ({ confirmShareUploads: true }), async () => false);
		expect(await no.approveMany(many())).toBeNull();
		const odd = new UploadGate(vi.fn(), () => ({ confirmShareUploads: true }), async () => ({ type: 'space', space: { id: 'x', name: 'X' } }));
		await expect(odd.approveMany(many())).rejects.toBeInstanceOf(GateError);
	});

	it('rejects lists it can\'t confirm before asking', async () => {
		const confirmMany = vi.fn(async () => true);
		const gate = new UploadGate(vi.fn(), () => ({ confirmShareUploads: true }), confirmMany);
		await expect(gate.approveMany(many({ items: [] }))).rejects.toBeInstanceOf(GateError);
		const one = { filePath: 'a.pdf', fileName: 'a.pdf', size: 1 };
		await expect(gate.approveMany(many({ items: [one, one] }))).rejects.toBeInstanceOf(GateError);
		await expect(gate.approveMany(many({ items: Array.from({ length: 51 }, (_, i) => ({ ...one, filePath: `${i}.pdf` })) }))).rejects.toBeInstanceOf(GateError);
		await expect(gate.approveMany(many({ items: [{ ...one, size: 300 * 1024 * 1024 }] }))).rejects.toBeInstanceOf(FileTooLargeError);
		await expect(new UploadGate(vi.fn(), () => ({ confirmShareUploads: true })).approveMany(many())).rejects.toBeInstanceOf(GateError);
		expect(confirmMany).not.toHaveBeenCalled();
	});
});

/** CloudService with a gate that answers the confirmation for several files with `answer`. */
function manySetup(answer: boolean | UploadDestination = true) {
	const t = setup();
	t.vault.addPdf('Contracts/Two.pdf', 20);
	t.vault.addPdf('Contracts/Three.pdf', 30);
	const confirmMany = vi.fn(async (_plan: Readonly<UploadManyPlan>): Promise<boolean | UploadDestination> => answer);
	const svc = new CloudService({ ...t.deps, gate: new UploadGate(t.confirm, () => ({ confirmShareUploads: true }), confirmMany) });
	return { ...t, svc, confirmMany };
}

const uploaded = (id: string) => jsonResponse(201, { id, name: `${id}.pdf`, size: 1, preview_url: `https://app.luminpdf.com/viewer/${id}`, location: { type: 'workspace', workspace_id: 'ws_1' } });

describe('CloudService.shareMany (12.3, D-43)', () => {
	it('uploads each file with its own request after one confirmation, and leaves out what it can\'t upload', async () => {
		const t = manySetup();
		let n = 0;
		t.http.on('POST', '/documents', () => uploaded(`doc_${++n}`));
		await new CloudService(t.deps).share('Contracts/NDA.pdf');
		n = 0;
		t.http.calls.length = 0;
		const r = await t.svc.shareMany(['Contracts/NDA.pdf', 'Contracts/Two.pdf', 'Contracts/Gone.pdf', 'Contracts/Three.pdf', 'Contracts/Two.pdf']);
		expect(t.confirmMany).toHaveBeenCalledOnce();
		const shown = t.confirmMany.mock.calls[0]![0];
		expect(shown.items.map((i) => [i.fileName, i.size])).toEqual([
			['Two.pdf', 20],
			['Three.pdf', 30],
		]);
		expect(shown.skipped.map((s) => s.fileName)).toEqual(['NDA.pdf', 'Gone.pdf']);
		expect(shown.workspace.name).toBe('Acme');
		expect(writeCalls(t.http)).toEqual(['POST /v1/documents', 'POST /v1/documents']);
		expect(r.uploaded.map((x) => x.sourcePath)).toEqual(['Contracts/Two.pdf', 'Contracts/Three.pdf']);
		expect(r.location).toBe('Workspace documents');
		expect(t.store.stateOf('Contracts/Three.pdf')).toBe('shared');
	});

	it('sends and writes nothing when the confirmation is canceled', async () => {
		const t = manySetup(false);
		const r = await t.svc.shareMany(['Contracts/NDA.pdf', 'Contracts/Two.pdf']);
		expect(r.confirmed).toBe(false);
		expect(writeCalls(t.http)).toEqual([]);
		expect(t.vault.writes).toEqual([]);
	});

	it('goes on after a file Lumin refuses, and stops the rest after a rejected key', async () => {
		const t = manySetup();
		const replies = [jsonResponse(400, { error_code: 'invalid_file', error_message: 'Broken PDF' }), uploaded('doc_2'), jsonResponse(401, { error_code: 'invalid_credentials' })];
		t.http.on('POST', '/documents', () => replies.shift()!);
		t.vault.addPdf('Contracts/Four.pdf', 40);
		const r = await t.svc.shareMany(['Contracts/NDA.pdf', 'Contracts/Two.pdf', 'Contracts/Three.pdf', 'Contracts/Four.pdf']);
		expect(r.failed.map((f) => f.path)).toEqual(['Contracts/NDA.pdf', 'Contracts/Three.pdf']);
		expect(r.failed[0]!.message).toContain('Broken PDF');
		expect(r.failed[1]!.message).toMatch(/rejected your API key/);
		expect(r.uploaded.map((x) => x.sourcePath)).toEqual(['Contracts/Two.pdf']);
		expect(r.notTried).toEqual(['Contracts/Four.pdf']);
		expect(writeCalls(t.http)).toHaveLength(3);
	});

	it('asks nothing when no file can be uploaded', async () => {
		const t = manySetup();
		const r = await t.svc.shareMany(['Contracts/Gone.pdf']);
		expect(t.confirmMany).not.toHaveBeenCalled();
		expect(r.skipped).toEqual([{ path: 'Contracts/Gone.pdf', reason: 'no longer in the vault' }]);
	});
});

describe('error messages say what to do next (12.4)', () => {
	it.each([
		[new LuminApiError(429, 'rate_limited', '', 30), 'Try again in 30 seconds.'],
		[new LuminApiError(429, 'rate_limited', '', null), 'Try again in a minute.'],
		[new LuminApiError(400, 'invalid_file', 'Broken PDF'), 'Lumin couldn\'t accept the file (Broken PDF). Check that the PDF opens in Obsidian'],
		[new LuminApiError(201, 'unexpected_response', 'x'), 'report it with the plugin\'s version'],
		[new LuminApiError(403, 'forbidden', 'No access'), 'ask your workspace admin'],
		[new LuminApiError(404, 'not_found', ''), 'upload the file again to make a new copy'],
		[new LuminApiError(503, 'unavailable', ''), 'try again in a few minutes'],
		[new LuminApiError(413, 'too_large', ''), 'Make it smaller'],
		[new FileTooLargeError(300 * 1024 * 1024, 200 * 1024 * 1024), 'then upload it again'],
		[new GateError('The file being uploaded is not the one that was confirmed.'), 'The file changed after you confirmed the upload'],
		[new GateError('Upload attempted without a confirmation ticket.'), 'nothing was sent'],
	])('%s', (e, text) => {
		expect(describeError(e)).toContain(text);
	});

	it('words the wait', () => {
		expect(retryIn(0)).toBe('in a second');
		expect(retryIn(45.2)).toBe('in 46 seconds');
		expect(retryIn(150)).toBe('in 3 minutes');
	});

	it('names a file that was moved before the upload', async () => {
		const t = setup();
		await expect(new CloudService(t.deps).share('Contracts/Gone.pdf')).rejects.toThrow('"Gone.pdf" is no longer in the vault');
	});
});
