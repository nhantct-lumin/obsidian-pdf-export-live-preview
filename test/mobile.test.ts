import { describe, expect, it, vi } from 'vitest';
import { CloudService } from '../src/cloud/cloudService';
import { FileTooLargeError, describeError } from '../src/cloud/errors';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_BYTES_MOBILE } from '../src/cloud/limits';
import { UploadGate } from '../src/cloud/uploadGate';
import { TEXT } from '../src/shared/text';
import { writeCalls } from './helpers';
import { setup } from './setup';

const MB = 1024 * 1024;

/** The gate as the mobile app builds it. */
const mobileGate = (confirm = vi.fn(async () => true)) =>
	new UploadGate(confirm, () => ({ confirmShareUploads: false, maxUploadBytes: MAX_UPLOAD_BYTES_MOBILE }), confirm);

describe('upload limit on phones and tablets', () => {
	it('is lower than on a computer, and never above the hard cap', () => {
		expect(MAX_UPLOAD_BYTES_MOBILE).toBeLessThan(MAX_UPLOAD_BYTES);
		expect(mobileGate().maxBytes()).toBe(MAX_UPLOAD_BYTES_MOBILE);
		expect(new UploadGate(vi.fn(), () => ({ confirmShareUploads: true })).maxBytes()).toBe(MAX_UPLOAD_BYTES);
		expect(new UploadGate(vi.fn(), () => ({ confirmShareUploads: true, maxUploadBytes: 10 * MAX_UPLOAD_BYTES })).maxBytes()).toBe(MAX_UPLOAD_BYTES);
	});

	it('refuses a larger file before asking', async () => {
		const confirm = vi.fn(async () => true);
		const gate = mobileGate(confirm);
		const plan = {
			kind: 'share' as const,
			filePath: 'Big.pdf',
			fileName: 'Big.pdf',
			size: MAX_UPLOAD_BYTES_MOBILE + 1,
			workspace: { id: 'ws_1', name: 'Acme' },
			destination: { type: 'workspace' as const },
			destinationChoices: [],
			uploadToWorkspace: true,
			recipients: [],
			alwaysAsk: true,
		};
		await expect(gate.approve(plan)).rejects.toBeInstanceOf(FileTooLargeError);
		expect(await gate.approve({ ...plan, size: MAX_UPLOAD_BYTES_MOBILE })).not.toBeNull();
		await expect(
			gate.approveMany({ items: [{ filePath: 'Big.pdf', fileName: 'Big.pdf', size: MAX_UPLOAD_BYTES_MOBILE + 1 }] } as never),
		).rejects.toBeInstanceOf(FileTooLargeError);
		expect(confirm).toHaveBeenCalledOnce();
	});

	it('reads and sends nothing for a file over the limit', async () => {
		const t = setup({ confirmShareUploads: false });
		t.vault.addPdf('Big.pdf', MAX_UPLOAD_BYTES_MOBILE + MB);
		const svc = new CloudService({ ...t.deps, gate: mobileGate() });
		await expect(svc.share('Big.pdf')).rejects.toBeInstanceOf(FileTooLargeError);
		const many = await svc.shareMany(['Big.pdf']);
		expect(many.skipped).toEqual([{ path: 'Big.pdf', reason: expect.stringMatching(/phones and tablets/) }]);
		expect(writeCalls(t.http)).toEqual([]);
	});

	it('says a computer can upload it, when one can', () => {
		const onPhone = describeError(new FileTooLargeError(60 * MB, MAX_UPLOAD_BYTES_MOBILE));
		expect(onPhone).toBe(
			'This file is 60.0 MB, over the 50 MB upload limit on phones and tablets. Upload it from Obsidian on a computer, where the limit is 200 MB.',
		);
		// Too large for a computer too: the usual message.
		expect(describeError(new FileTooLargeError(300 * MB, MAX_UPLOAD_BYTES_MOBILE))).toMatch(/^This file is 300\.0 MB, over the 50 MB upload limit\. Make it smaller/);
	});
});

describe('export on phones and tablets', () => {
	it('says where export works, instead of leaving the panel without a word', () => {
		expect(TEXT.errors.desktopOnly).toMatch(/desktop app/);
		expect(TEXT.panel.emptyVaultNoExport).toMatch(/desktop app/);
		expect(TEXT.panel.emptyVaultNoExport).not.toMatch(/Export to PDF \(Advanced\)/);
	});
});
