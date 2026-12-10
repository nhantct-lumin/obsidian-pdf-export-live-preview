import { describe, expect, it } from 'vitest';
import { CloudService } from '../src/cloud/cloudService';
import type { UploadPlan } from '../src/cloud/uploadGate';
import { FM } from '../src/shared/frontmatter';
import { type SignatureForm, type ValidatedForm, defaultForm, validateForm } from '../src/shared/signatureForm';
import { setup } from './setup';
import { jsonResponse, writeCalls } from './helpers';

const NOW = new Date('2026-11-30T10:00:00');

const form: ValidatedForm = {
	title: 'NDA',
	signers: [
		{ name: 'Signer One', email: 'signer1@example.com', order: 1 },
		{ name: 'Signer Two', email: 'signer2@example.com', order: 2 },
	],
	expiresAt: new Date('2026-12-14T23:59:59Z'),
	signingType: 'ORDER',
	emailHeading: 'Please sign',
};

const uploaded = jsonResponse(201, {
	id: 'doc_1',
	name: 'NDA.pdf',
	size: 10,
	preview_url: 'https://app.luminpdf.com/viewer/doc_1',
	location: { workspace_id: 'ws_1' },
});
const sent = jsonResponse(201, {
	signature_request: { signature_request_id: 'sr_1', created_at: '1', status: 'WAITING_FOR_PROCESSING', details_url: 'https://app.luminpdf.com/sign/sr_1' },
});

describe('send for signature from Local', () => {
	it('shows exactly one confirmation naming the file and every recipient', async () => {
		const t = setup({ confirmShareUploads: false });
		t.http.on('POST', '/signature_request/send', sent);
		await new CloudService(t.deps).sendForSignature('Contracts/NDA.pdf', form);
		expect(t.confirm).toHaveBeenCalledOnce();
		const plan = t.confirm.mock.calls[0]![0] as unknown as UploadPlan;
		expect(plan.kind).toBe('sign');
		expect(plan.fileName).toBe('NDA.pdf');
		expect(plan.size).toBe(10);
		// The file goes up with the request only: no separate copy in the workspace.
		expect(plan.uploadToWorkspace).toBe(false);
		expect(plan.alreadyInLumin).toBeUndefined();
		expect(plan.workspace.name).toBe('Acme');
		expect(plan.recipients.map((r) => r.email)).toEqual(['signer1@example.com', 'signer2@example.com']);
	});

	it('logs the request with a signer count, never an email', async () => {
		const t = setup();
		const log: Array<{ kind: string; detail?: string }> = [];
		t.http.on('POST', '/signature_request/send', sent);
		await new CloudService({ ...t.deps, log: (e) => log.push(e) }).sendForSignature('Contracts/NDA.pdf', form);
		expect(log.map((e) => e.kind)).toEqual(['sent']);
		expect(log[0]!.detail).toBe('2 signers, in order');
		expect(JSON.stringify(log)).not.toContain('example.com');
	});

	it('sends the file with the request, in one call, and only then writes the tracking note', async () => {
		const t = setup();
		t.http.on('POST', '/signature_request/send', sent);
		const r = await new CloudService(t.deps).sendForSignature('Contracts/NDA.pdf', form);
		expect(writeCalls(t.http)).toEqual(['POST /v1/signature_request/send']);
		expect(r?.status).toBe('signing');
		expect(r?.uploaded?.size).toBe(10);
		const fm = await t.vault.readFrontmatter('Lumin/NDA (Lumin).md');
		expect(fm?.[FM.documentId]).toBe('');
		expect(fm?.[FM.workspaceId]).toBe('ws_1');
		expect(fm?.[FM.signatureRequestId]).toBe('sr_1');
		expect(fm?.[FM.status]).toBe('signing');
		expect(fm?.[FM.apiStatus]).toBe('WAITING_FOR_PROCESSING');
		expect(fm?.[FM.title]).toBe('NDA');
		// No document in the workspace, so the only link is the request's.
		expect(fm?.[FM.url]).toBe('');
		expect(fm?.[FM.requestUrl]).toBe('https://app.luminpdf.com/sign/sr_1');
	});

	it('sends no request when the confirmation is canceled', async () => {
		const t = setup({ confirm: false });
		expect(await new CloudService(t.deps).sendForSignature('Contracts/NDA.pdf', form)).toBeNull();
		expect(writeCalls(t.http)).toEqual([]);
		expect(t.vault.writes).toEqual([]);
		expect(t.store.stateOf('Contracts/NDA.pdf')).toBe('local');
	});

	it('leaves nothing behind when Lumin refuses the request', async () => {
		const t = setup();
		const log: unknown[] = [];
		t.http.on('POST', '/signature_request/send', jsonResponse(403, { error_code: 'not_in_plan', error_message: 'no' }));
		await expect(new CloudService({ ...t.deps, log: (e) => log.push(e) }).sendForSignature('Contracts/NDA.pdf', form)).rejects.toMatchObject({ status: 403 });
		expect(writeCalls(t.http)).toEqual(['POST /v1/signature_request/send']);
		expect(t.vault.writes).toEqual([]);
		expect(log).toEqual([]);
		expect(t.store.stateOf('Contracts/NDA.pdf')).toBe('local');
	});
});

describe('send again after a request ended', () => {
	it('updates the same tracking note, still with no workspace upload', async () => {
		const t = setup();
		t.http.on('POST', '/signature_request/send', sent);
		const svc = new CloudService(t.deps);
		const first = (await svc.sendForSignature('Contracts/NDA.pdf', form))!;
		await t.store.update(first.notePath, { status: 'canceled' });
		const again = await svc.sendForSignature('Contracts/NDA.pdf', form);
		expect(again?.notePath).toBe(first.notePath);
		expect(again?.status).toBe('signing');
		expect(writeCalls(t.http)).toEqual(['POST /v1/signature_request/send', 'POST /v1/signature_request/send']);
		// Nothing was ever saved to the workspace, so the confirmation doesn't speak of a document in Lumin.
		expect((t.confirm.mock.calls[1]![0] as unknown as UploadPlan).alreadyInLumin).toBeUndefined();
	});
});

describe('send for signature from Shared', () => {
	it('does not upload to the workspace again but still confirms recipients', async () => {
		const t = setup({ confirmShareUploads: false });
		t.http.on('POST', '/documents', uploaded).on('POST', '/signature_request/send', sent);
		const svc = new CloudService(t.deps);
		await svc.share('Contracts/NDA.pdf');
		expect(t.confirm).not.toHaveBeenCalled();
		const r = await svc.sendForSignature('Contracts/NDA.pdf', form);
		expect(t.confirm).toHaveBeenCalledOnce();
		expect((t.confirm.mock.calls[0]![0] as unknown as UploadPlan).uploadToWorkspace).toBe(false);
		expect((t.confirm.mock.calls[0]![0] as unknown as UploadPlan).alreadyInLumin).toBe(true);
		// The uploaded document and its link stay; the request gets its own.
		expect(r?.documentId).toBe('doc_1');
		expect(r?.url).toBe('https://app.luminpdf.com/viewer/doc_1');
		expect(r?.requestUrl).toBe('https://app.luminpdf.com/sign/sr_1');
		expect(t.http.calls.filter((c) => c.url.endsWith('/documents'))).toHaveLength(1);
		expect((t.confirm.mock.calls[0]![0] as unknown as UploadPlan).editedSinceUpload).toBeUndefined();
	});

	it('warns in the confirmation when the file was edited since the upload', async () => {
		const t = setup({ confirmShareUploads: false });
		t.http.on('POST', '/documents', uploaded).on('POST', '/signature_request/send', sent);
		const svc = new CloudService(t.deps);
		await svc.share('Contracts/NDA.pdf');
		t.vault.editPdf('Contracts/NDA.pdf', new Uint8Array([1, 2, 3]).buffer, Date.parse('2026-12-01T00:00:00Z'));
		await svc.sendForSignature('Contracts/NDA.pdf', form);
		const plan = t.confirm.mock.calls[0]![0] as unknown as UploadPlan;
		expect(plan.editedSinceUpload).toBe(true);
		expect(plan.size).toBe(3);
	});

	it('refuses while a request is already out for signature', async () => {
		const t = setup();
		t.http.on('POST', '/documents', uploaded).on('POST', '/signature_request/send', sent);
		const svc = new CloudService(t.deps);
		await svc.sendForSignature('Contracts/NDA.pdf', form);
		await expect(svc.sendForSignature('Contracts/NDA.pdf', form)).rejects.toThrow(/already/);
	});
});

describe('cancel', () => {
	it('cancels and records the canceled state', async () => {
		const t = setup();
		t.http
			.on('POST', '/documents', uploaded)
			.on('POST', '/signature_request/send', sent)
			.on('PUT', '/signature_request/cancel/sr_1', jsonResponse(200, { signature_request_id: 'sr_1', status: 'CANCELLED' }));
		const svc = new CloudService(t.deps);
		const r = await svc.sendForSignature('Contracts/NDA.pdf', form);
		const c = await svc.cancel(r!);
		expect(c.status).toBe('canceled');
		expect((await t.vault.readFrontmatter('Lumin/NDA (Lumin).md'))?.[FM.apiStatus]).toBe('CANCELLED');
		await expect(svc.cancel(c)).rejects.toThrow(/Only a request/);
	});
});

describe('signature form validation', () => {
	const base = (over: Partial<SignatureForm> = {}): SignatureForm => ({
		...defaultForm('NDA', NOW),
		signers: [{ name: 'Signer', email: 'signer@example.com', order: 1 }],
		...over,
	});

	it('defaults the due date to 14 days out', () => {
		expect(defaultForm('x', NOW).dueDate).toBe('2026-12-14');
	});

	it('accepts a valid form and maps signing order', () => {
		const r = validateForm(
			base({
				signingOrder: true,
				signers: [
					{ name: 'B', email: 'b@example.com', order: 2 },
					{ name: 'A', email: 'a@example.com', order: 1 },
				],
			}),
			NOW,
		);
		expect(r.ok).toBe(true);
		if (r.ok) {
			expect(r.value.signingType).toBe('ORDER');
			expect(r.value.signers.map((s) => s.email)).toEqual(['a@example.com', 'b@example.com']);
		}
	});

	it('flattens order when signing order is off', () => {
		const r = validateForm(base({ signers: [{ name: 'A', email: 'a@example.com', order: 3 }] }), NOW);
		expect(r.ok && r.value.signers[0]!.order).toBe(1);
	});

	it('reports problems', () => {
		const r = validateForm(
			base({
				title: ' ',
				dueDate: '2026-11-01',
				signers: [
					{ name: '', email: 'not-an-email', order: 1 },
					{ name: 'X', email: 'dup@example.com', order: 1 },
					{ name: 'Y', email: 'DUP@example.com', order: 1 },
				],
			}),
			NOW,
		);
		expect(r.ok).toBe(false);
		if (!r.ok) {
			expect(r.errors).toEqual(
				expect.arrayContaining([
					'Enter a title.',
					'Signer 1: enter a name.',
					'Signer 1: enter a valid email address.',
					'Each signer needs a different email address.',
					'The due date must be in the future.',
				]),
			);
		}
	});

	it('ignores fully empty signer rows but needs at least one signer', () => {
		const r = validateForm(base({ signers: [{ name: '', email: '', order: 1 }] }), NOW);
		expect(!r.ok && r.errors).toContain('Add at least one signer.');
	});
});
