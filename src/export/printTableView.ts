import { type BasesPropertyId, BasesView, NullValue, type QueryController, type Value } from 'obsidian';
import { BASE_DONE_CLASS, BASE_TABLE_CLASS, PRINT_TABLE_VIEW } from '../shared/baseDocument';
import { TEXT } from '../shared/text';

/**
 * A Bases view that lists every result in one plain table, for printing.
 * Obsidian's own table only draws the rows and columns on screen, so a PDF of
 * it would leave the rest out. Obsidian runs the query (filters, formulas,
 * sort, group, limit); this view only writes the results down.
 *
 * Exports use it through ```base blocks (see baseDocument.ts). It is also in
 * the Bases view list as "Print table", where it shows the same table.
 */
export class PrintTableView extends BasesView {
	readonly type = PRINT_TABLE_VIEW;

	constructor(
		controller: QueryController,
		private readonly containerEl: HTMLElement,
	) {
		super(controller);
	}

	onDataUpdated(): void {
		const el = this.containerEl;
		el.empty();
		el.addClass(BASE_DONE_CLASS);
		const data = this.data;
		if (!data || data.data.length === 0) {
			el.createEl('p', { cls: `${BASE_TABLE_CLASS}-empty`, text: TEXT.pdf.baseEmpty });
			return;
		}
		let columns: BasesPropertyId[] = this.config.getOrder();
		if (columns.length === 0) columns = data.properties;
		if (columns.length === 0) columns = ['file.name'];
		const table = el.createEl('table', { cls: BASE_TABLE_CLASS });
		const head = table.createEl('thead').createEl('tr');
		for (const c of columns) head.createEl('th', { text: this.config.getDisplayName(c), attr: { scope: 'col' } });
		for (const group of data.groupedData) {
			const body = table.createEl('tbody');
			if (group.hasKey()) {
				body.createEl('tr', { cls: `${BASE_TABLE_CLASS}-group` }).createEl('th', {
					text: textOf(group.key ?? null),
					attr: { colspan: String(columns.length), scope: 'colgroup' },
				});
			}
			for (const entry of group.entries) {
				const row = body.createEl('tr');
				for (const c of columns) {
					let value: Value | null = null;
					try {
						value = entry.getValue(c);
					} catch {
						value = null;
					}
					row.createEl('td', { text: textOf(value) });
				}
			}
		}
	}
}

/** A value as text; nothing for an empty one. */
function textOf(value: Value | null): string {
	if (value === null || value instanceof NullValue) return '';
	return value.toString();
}
