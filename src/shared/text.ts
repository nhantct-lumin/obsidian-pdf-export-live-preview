import { FEATURES } from './features';
import type { ZoneFilter } from './panelItems';

/**
 * The plugin's UI text in one place (step 13.3, D-44), so it can be translated
 * later: a translation would be another object of the same shape. Plain text
 * and functions for text with values in it; nothing here touches the DOM.
 *
 * In 0.8.0 this holds the commands, menus, the panel, the window for several
 * notes, the export window's tabs and status line, settings, and the notices
 * from exporting and uploading. The export window's option rows, the upload
 * and signing windows and the error messages from `describeError` move here in
 * 0.9.0, once it is decided whether to ship a translation (PLAN, decisions
 * needed for 1.0.0).
 */
export const TEXT = {
	commands: {
		openPanel: 'Open panel',
		exportNote: 'Export note to PDF',
		exportSelection: 'Export selection to PDF',
		exportNoteNow: 'Export note to PDF with last options',
		connect: 'Connect account',
		disconnect: 'Disconnect account',
		upload: 'Upload PDF',
		openOnWeb: 'Open document on the web',
		send: 'Send for signature',
		cancelSignature: 'Cancel signature request',
		refresh: 'Refresh status',
		downloadSigned: 'Download signed copy',
	},

	menus: {
		exportSelection: 'Export selection to PDF',
		exportNotes: (n: number) => `Export ${n} notes to PDF`,
		exportFolder: 'Export folder to PDF',
		exportAdvanced: 'Export to PDF (Advanced)',
		upload: 'Upload to Lumin',
		send: 'Send for signature with Lumin',
	},

	panel: {
		tabs: 'Lumin panel',
		files: 'Files',
		activity: 'Activity',
		search: 'Search PDFs',
		filters: 'Filter by status',
		filter: { all: 'All', local: 'Local', uploaded: 'Uploaded', exported: 'Exported' } satisfies Record<ZoneFilter, string>,
		filterTip: {
			all: 'Every PDF in this vault',
			local: 'Only in this vault: never uploaded',
			uploaded: 'Uploaded to Lumin at some point',
			exported: 'Exported from a note with this plugin, on this device',
		} satisfies Record<ZoneFilter, string>,
		selectToUpload: 'Select PDFs to upload',
		refresh: 'Refresh status',
		localHint: 'Local files stay on this device. Upload asks you to connect your Lumin account first.',
		activityNote: 'On this device only',
		clearActivity: 'Clear activity',
		open: (name: string) => `Open ${name}`,
		newVersion: 'Upload new version',
		more: 'More actions',
		cancel: 'Cancel',
	},

	batch: {
		tooMany: (n: number, max: number) => `This is ${n} notes. Up to ${max} can be exported at once; pick a smaller folder or fewer notes.`,
		stopping: 'Stopping after the current note…',
		stop: 'Stop',
		exporting: (i: number, total: number, name: string) => `Exporting ${i} of ${total}: ${name}…`,
		rendering: (i: number, total: number, name: string) => `Rendering ${i} of ${total}: ${name}…`,
		printing: 'Printing the PDF…',
	},

	exportWindow: {
		tabs: 'Export options',
		tab: { page: 'Page', text: 'Text', doc: 'Document', marks: 'Header and footer' },
		stage: { render: 'Rendering the note…', print: 'Making the pages…' },
		preview: 'Preview',
		page: (i: number, n: number) => `Page ${i} of ${n}`,
		previousPage: 'Previous page',
		nextPage: 'Next page',
		pageInput: 'Page',
		zoom: 'Zoom',
		cancel: 'Cancel',
		export: 'Export',
		exportingButton: 'Exporting…',
		exporting: 'Exporting… Cancel stops it, and nothing is saved.',
		unfinished: ' · Some content was still loading when the pages were made',
		previewFailed: (why: string) => `Preview failed: ${why}`,
		exportFailed: (why: string) => `Export failed: ${why}`,
	},

	images: {
		notIncluded: (name: string, reason: string) => `[Image not included: ${name}, ${reason}]`,
		overOne: (size: string, max: string) => `${size}, over the ${max} limit for one image`,
		overTotal: (max: string) => `the images in this export pass ${max}`,
		leftOutShort: (n: number) => `${n} ${n === 1 ? 'image' : 'images'} left out: too large`,
		overUpload: (size: string, max: string) => `${size}, over the ${max} upload limit on free Lumin plans`,
		leftOut: (n: number) =>
			n === 1
				? '1 image was left out of the PDF because it was too large. The PDF shows a note in its place.'
				: `${n} images were left out of the PDF because they were too large. The PDF shows a note in their place.`,
	},

	notices: {
		connected: (workspace: string) => `Connected to ${workspace}.`,
		disconnected: 'Disconnected from Lumin. The API key was removed from this device.',
		saved: (path: string) => `PDF saved to ${path}.`,
		savedMany: (n: number) => `${n} PDFs saved.`,
		exportStopped: 'Export stopped. Nothing was saved.',
		couldNotExport: (n: number, list: string) => ` ${n} could not be exported: ${list}`,
		noAskAfterExport: 'You won\'t be asked to upload after exporting. Turn it back on in settings: "Ask to upload after export".',
		uploaded: (where: string) => `Uploaded to ${where}.`,
		unchanged: 'No changes found: the file matches the copy in Lumin.',
		newVersion: 'Uploaded a new version to Lumin.',
		connectFirst: 'Connect your Lumin account first (command: "Connect account").',
		missingFile: (name: string) => `"${name}" is no longer in the vault. It may have been moved outside the vault or deleted.`,
	},

	settings: {
		server: { name: 'Server', desc: 'Use the sandbox only with a sandbox API key, for testing.' },
		location: {
			name: 'Default upload location',
			desc: 'Preselected when you upload. You can pick another place, including a Space, in the upload confirmation.',
		},
		confirm: {
			name: 'Confirm before uploading',
			desc: FEATURES.signing
				? 'Ask before uploading a file. Sending for signature always asks, because it emails other people.'
				: 'Ask before uploading a file. Exports, new versions and files uploaded before always ask.',
		},
		afterExport: {
			name: 'Ask to upload after export',
			desc: 'After you export a note to PDF, offer to upload it to Lumin. When off, the PDF is saved and nothing is asked.',
		},
		exportFolder: {
			name: 'Export folder',
			desc: 'Exported PDFs are saved here. Leave empty to save each PDF next to its note. The folder is created when needed.',
		},
		openAfterExport: { name: 'Open after export', desc: 'Open the PDF in a new tab as soon as it is saved.' },
		css: {
			name: 'Custom CSS',
			desc: 'Added to every exported PDF after the built-in styles. The note is inside .lumin-export. Nothing can be loaded from the web or from files.',
		},
		presets: {
			name: 'Presets',
			desc: 'Named sets of export options. To add one, use the save button next to Preset in the export window.',
		},
		poll: {
			name: 'Status check interval',
			desc: 'Minutes between status checks while the Lumin panel is open. Checks run only for requests out for signature.',
		},
		tracking: {
			name: 'Tracking folder',
			desc: 'A tracking note for each PDF you upload to Lumin is kept here, with a README that explains them.',
		},
		signed: { name: 'Signed copies folder', desc: 'Signed copies are saved here as new files. Originals are never overwritten.' },
	},
} as const;
