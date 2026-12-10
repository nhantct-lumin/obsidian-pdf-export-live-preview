import { type CachedWorkspace, type UploadDestination, destinationKey } from '../settings';
import { FileTooLargeError, GateError } from './errors';
import { type GateTicket, issueTicket } from './gateTicket';
import { MAX_UPLOAD_BYTES } from './limits';

/**
 * The single gate every upload passes through. It shows the user exactly what
 * will leave the device (file, size, destination workspace, recipients) and
 * issues a one-time ticket that LuminClient requires for each upload.
 *
 * Confirmation for sending for signature cannot be turned off, because it
 * emails other people. Confirmation for "Share to workspace" follows the
 * `confirmShareUploads` setting.
 */

export interface Recipient {
	name: string;
	email: string;
	order: number;
}

export interface UploadPlan {
	kind: 'share' | 'sign';
	filePath: string;
	fileName: string;
	size: number;
	workspace: CachedWorkspace;
	/** Default destination for the upload (from settings). */
	destination: UploadDestination;
	/** Destinations the user may pick in the confirmation. Empty means only `destination`. */
	destinationChoices: UploadDestination[];
	/** True when the file is Local and will first be uploaded to the workspace. */
	uploadToWorkspace: boolean;
	recipients: Recipient[];
	title?: string;
	expiresAt?: Date;
	signingOrder?: boolean;
	/** Ask even when "Confirm before sharing" is off (the user hasn't chosen to upload yet). */
	alwaysAsk?: boolean;
	/**
	 * When this file was last uploaded from this device, if it was (ISO). The
	 * confirmation warns that uploading again creates another copy.
	 */
	previousUploadAt?: string;
	/**
	 * Sending a file that was uploaded before, and the vault file differs from
	 * that upload. The confirmation warns that the request uses the edited file.
	 */
	editedSinceUpload?: boolean;
	/** Sign only: the file was uploaded to the workspace before, so Lumin already has a document for it. */
	alreadyInLumin?: boolean;
	/** Where the upload was started, so the confirmation can word itself. */
	context?: 'export' | 'newVersion';
}

/**
 * Shows the confirmation. Resolves false to cancel, true to approve as shown,
 * or a destination from `plan.destinationChoices` to approve with that destination.
 */
export type ConfirmFn = (plan: Readonly<UploadPlan>) => Promise<boolean | UploadDestination>;

/** One file in an upload of several. */
export interface UploadManyItem {
	filePath: string;
	fileName: string;
	size: number;
	/** When this file was last uploaded from this device, if it was (ISO). */
	previousUploadAt?: string;
}

/** Several Local PDFs uploaded to one place after one confirmation. */
export interface UploadManyPlan {
	items: UploadManyItem[];
	workspace: CachedWorkspace;
	destination: UploadDestination;
	destinationChoices: UploadDestination[];
	/** Files that were picked but are left out, with the reason, to show in the confirmation. */
	skipped: Array<{ fileName: string; reason: string }>;
}

/** Shows the confirmation for several files. Same answers as `ConfirmFn`. */
export type ConfirmManyFn = (plan: Readonly<UploadManyPlan>) => Promise<boolean | UploadDestination>;

/** The most files one confirmation can cover. */
export const MAX_UPLOAD_MANY = 50;

export class UploadGate {
	constructor(
		private readonly confirm: ConfirmFn,
		private readonly options: () => { confirmShareUploads: boolean; maxUploadBytes?: number },
		private readonly confirmMany?: ConfirmManyFn,
	) {}

	/** The largest file this device uploads: lower in the mobile app. */
	maxBytes(): number {
		return Math.min(this.options().maxUploadBytes ?? MAX_UPLOAD_BYTES, MAX_UPLOAD_BYTES);
	}

	/** Returns a ticket if the user approved (or approval is not required), else null. */
	async approve(plan: UploadPlan): Promise<GateTicket | null> {
		const max = this.maxBytes();
		if (plan.size > max) throw new FileTooLargeError(plan.size, max);
		if (plan.kind === 'sign' && plan.recipients.length === 0) throw new GateError('A signature request needs at least one signer.');
		if (plan.kind === 'share' && plan.recipients.length > 0) throw new GateError('Sharing to the workspace has no recipients.');
		if (plan.kind === 'share' && !plan.uploadToWorkspace) throw new GateError('Nothing to upload.');

		let destination = plan.destination;
		const mustAsk = plan.kind === 'sign' || plan.alwaysAsk === true || this.options().confirmShareUploads;
		if (mustAsk) {
			const answer = await this.confirm(
				Object.freeze({
					...plan,
					recipients: plan.recipients.map((r) => ({ ...r })),
					destinationChoices: plan.destinationChoices.map((d) => ({ ...d })),
				}),
			);
			if (answer === false) return null;
			if (answer !== true) {
				if (!plan.uploadToWorkspace) throw new GateError('Nothing is uploaded, so there is no destination to choose.');
				destination = chosen(plan, answer);
			}
		}
		return issueTicket({
			kind: plan.kind,
			filePath: plan.filePath,
			fileName: plan.fileName,
			size: plan.size,
			workspaceId: plan.workspace.id,
			recipients: plan.recipients.map((r) => r.email.toLowerCase()),
			includesWorkspaceUpload: plan.uploadToWorkspace,
			destination: plan.uploadToWorkspace ? destination : null,
		});
	}

	/**
	 * Several files after one confirmation that lists them all. Always
	 * asks, whatever **Confirm before uploading** says. Returns one ticket per
	 * file, in the order given, or null if the user cancels.
	 */
	async approveMany(plan: UploadManyPlan): Promise<GateTicket[] | null> {
		if (!this.confirmMany) throw new GateError('Uploading several files needs a confirmation.');
		if (plan.items.length === 0) throw new GateError('Nothing to upload.');
		if (plan.items.length > MAX_UPLOAD_MANY) throw new GateError(`Up to ${MAX_UPLOAD_MANY} files can be uploaded at once.`);
		if (new Set(plan.items.map((i) => i.filePath)).size !== plan.items.length) throw new GateError('A file is listed twice.');
		const max = this.maxBytes();
		const big = plan.items.find((i) => i.size > max);
		if (big) throw new FileTooLargeError(big.size, max);
		const answer = await this.confirmMany(
			Object.freeze({
				...plan,
				items: plan.items.map((i) => ({ ...i })),
				destinationChoices: plan.destinationChoices.map((d) => ({ ...d })),
				skipped: plan.skipped.map((s) => ({ ...s })),
			}),
		);
		if (answer === false) return null;
		const destination = answer === true ? plan.destination : chosen(plan, answer);
		return plan.items.map((i) =>
			issueTicket({
				kind: 'share',
				filePath: i.filePath,
				fileName: i.fileName,
				size: i.size,
				workspaceId: plan.workspace.id,
				recipients: [],
				includesWorkspaceUpload: true,
				destination,
			}),
		);
	}
}

/** The destination picked in a confirmation, which must be one it offered. */
function chosen(plan: { destination: UploadDestination; destinationChoices: UploadDestination[] }, answer: UploadDestination): UploadDestination {
	const key = destinationKey(answer);
	const allowed = [plan.destination, ...plan.destinationChoices].find((d) => destinationKey(d) === key);
	if (!allowed) throw new GateError('The chosen destination was not offered.');
	return allowed;
}
