import { TEXT } from '../shared/text';
import { MAX_UPLOAD_BYTES } from './limits';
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
	if (seconds === null) return TEXT.errors.inAMinute;
	if (seconds < 2) return TEXT.errors.inASecond;
	if (seconds < 90) return TEXT.errors.inSeconds(Math.ceil(seconds));
	return TEXT.errors.inMinutes(Math.ceil(seconds / 60));
}

/**
 * One-line message suitable for a Notice: what happened, then what to do
 * next. Never includes the API key.
 */
export function describeError(e: unknown): string {
	if (e instanceof NotConnectedError) return TEXT.errors.notConnected;
	if (e instanceof NetworkError) return TEXT.errors.network;
	if (e instanceof FileTooLargeError) {
		const size = (e.size / MB).toFixed(1);
		// Under the lower limit of the mobile app, a computer can still upload it.
		if (e.limit < MAX_UPLOAD_BYTES && e.size <= MAX_UPLOAD_BYTES) {
			return TEXT.errors.tooLargeOnDevice(size, Math.round(e.limit / MB), Math.round(MAX_UPLOAD_BYTES / MB));
		}
		return TEXT.errors.tooLarge(size, Math.round(e.limit / MB));
	}
	if (e instanceof GateError) {
		return /not the one that was confirmed/.test(e.message)
			? TEXT.errors.changedAfterConfirm
			: TEXT.errors.notConfirmed;
	}
	if (e instanceof LuminApiError) {
		const said = e.apiMessage || e.code;
		if (e.status === 401) {
			return TEXT.errors.badKey;
		}
		if (e.status === 413 || /too.?large|size/i.test(e.code)) {
			return TEXT.errors.tooLargeForPlan;
		}
		if (e.status === 429) return TEXT.errors.rateLimited(retryIn(e.retryAfterSeconds));
		if (e.status === 403) return TEXT.errors.refused(said);
		if (e.status === 404) return TEXT.errors.notFound;
		if (e.status >= 500) return TEXT.errors.serverTrouble;
		if (UNREADABLE.has(e.code)) return TEXT.errors.unreadable;
		if (e.status === 400 || e.status === 422) return TEXT.errors.notAccepted(said);
		return TEXT.errors.other(said);
	}
	return e instanceof Error ? e.message : TEXT.errors.unknown;
}
