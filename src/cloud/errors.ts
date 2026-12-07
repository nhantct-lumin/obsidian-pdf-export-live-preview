/** Errors raised by the cloud zone, with user-facing messages. */

export class NotConnectedError extends Error {
	constructor() {
		super('Not connected to Lumin.');
		this.name = 'NotConnectedError';
	}
}

export class NetworkError extends Error {
	constructor(readonly underlying: unknown) {
		super('Could not reach Lumin.');
		this.name = 'NetworkError';
	}
}

export class FileTooLargeError extends Error {
	constructor(
		readonly size: number,
		readonly limit: number,
	) {
		super('File is too large to upload.');
		this.name = 'FileTooLargeError';
	}
}

/** Raised when an upload is attempted without a valid, unused UploadGate ticket. */
export class GateError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'GateError';
	}
}

export class LuminApiError extends Error {
	constructor(
		readonly status: number,
		readonly code: string,
		readonly apiMessage: string,
		readonly retryAfterSeconds: number | null = null,
	) {
		super(`Lumin API error ${status} ${code}`);
		this.name = 'LuminApiError';
	}

	get isAuthError(): boolean {
		return this.status === 401;
	}
}

const MB = 1024 * 1024;

/** Codes the client uses when Lumin's reply can't be read. */
const UNREADABLE = new Set(['unexpected_response', 'invalid_json']);

/** "in 30 seconds", "in 2 minutes", or "in a minute" when Lumin didn't say. */
export function retryIn(seconds: number | null): string {
	if (seconds === null) return 'in a minute';
	if (seconds < 2) return 'in a second';
	if (seconds < 90) return `in ${Math.ceil(seconds)} seconds`;
	return `in ${Math.ceil(seconds / 60)} minutes`;
}

/**
 * One-line message suitable for a Notice: what happened, then what to do
 * next (step 12.4). Never includes the API key.
 */
export function describeError(e: unknown): string {
	if (e instanceof NotConnectedError) return 'Connect your Lumin account first: run "Connect account", or press Upload in the Lumin panel.';
	if (e instanceof NetworkError) return 'Could not reach Lumin. Check your internet connection and try again.';
	if (e instanceof FileTooLargeError) {
		return `This file is ${(e.size / MB).toFixed(1)} MB, over the ${Math.round(e.limit / MB)} MB upload limit. Make it smaller (for example, export it with fewer or smaller images), then upload it again.`;
	}
	if (e instanceof GateError) {
		return /not the one that was confirmed/.test(e.message)
			? 'The file changed after you confirmed the upload, so it wasn\'t sent. Upload it again.'
			: 'Upload stopped: it wasn\'t confirmed, so nothing was sent.';
	}
	if (e instanceof LuminApiError) {
		const said = e.apiMessage || e.code;
		if (e.status === 401) {
			return 'Lumin rejected your API key. It may have been revoked or expired. Run "Connect account" to enter a new key.';
		}
		if (e.status === 413 || /too.?large|size/i.test(e.code)) {
			return 'Lumin says the file is too large for your plan (20 MB on free plans, 200 MB on paid plans). Make it smaller, or check your plan in Lumin.';
		}
		if (e.status === 429) return `Lumin is limiting requests right now. Try again ${retryIn(e.retryAfterSeconds)}.`;
		if (e.status === 403) return `Lumin refused this for your plan or role (${said}). Check your plan in Lumin, or ask your workspace admin.`;
		if (e.status === 404) return 'Lumin couldn\'t find this document. It may have been deleted in Lumin; upload the file again to make a new copy.';
		if (e.status >= 500) return 'Lumin is having trouble right now. Nothing was lost; try again in a few minutes.';
		if (UNREADABLE.has(e.code)) return 'Lumin sent a reply the plugin couldn\'t read. Try again; if it keeps happening, report it with the plugin\'s version.';
		if (e.status === 400 || e.status === 422) return `Lumin couldn't accept the file (${said}). Check that the PDF opens in Obsidian, then try again.`;
		return `Lumin: ${said}`;
	}
	return e instanceof Error ? e.message : 'Something went wrong.';
}
