/**
 * Small changes to the rendered note so the tagged PDF reads well in a screen
 * reader (step 13.1, D-44). Pure string work on the serialized HTML.
 */

/**
 * Arrow keys in a row of tabs (13.2): the tab to move to, or null when the key
 * isn't one that moves. Wraps around at both ends, like the ARIA tabs pattern.
 */
export function tabStep(key: string, index: number, count: number): number | null {
	if (count <= 0) return null;
	switch (key) {
		case 'ArrowRight':
		case 'ArrowDown':
			return (index + 1) % count;
		case 'ArrowLeft':
		case 'ArrowUp':
			return (index - 1 + count) % count;
		case 'Home':
			return 0;
		case 'End':
			return count - 1;
		default:
			return null;
	}
}

/** Mermaid's names that read badly when spelled out. */
const DIAGRAM_NAMES: Record<string, string> = {
	er: 'Entity relationship diagram',
	pie: 'Pie chart',
	gantt: 'Gantt chart',
	xychart: 'XY chart',
	journey: 'User journey diagram',
};

/** "flowchart-v2" → "Flowchart diagram", "stateDiagram" → "State diagram", "pie" → "Pie chart". */
export function diagramLabel(roleDescription: string): string {
	const id = roleDescription.replace(/-v\d+$/i, '').trim();
	const known = DIAGRAM_NAMES[id.toLowerCase()];
	if (known) return known;
	const words = id
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.replace(/[-_]+/g, ' ')
		.trim()
		.toLowerCase();
	if (words === '') return 'Diagram';
	const text = `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
	return /\b(diagram|chart|graph)$/.test(words) ? text : `${text} diagram`;
}

const ATTR = (name: string): RegExp => new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i');

/**
 * Mermaid draws a diagram as an <svg role="graphics-document document"> whose
 * labels Chromium tags as loose paragraphs. Marking it `role="img"` makes it
 * one Figure in the PDF, with its title (Mermaid's `accTitle`, through
 * `aria-labelledby`) or a label naming the kind of diagram as its alt text.
 */
export function labelDiagrams(html: string): string {
	return html.replace(/<svg\b[^>]*>/gi, (tag) => {
		const roleDescription = ATTR('aria-roledescription').exec(tag)?.[1];
		const role = ATTR('role').exec(tag)?.[1] ?? '';
		if (roleDescription === undefined || !/graphics-document/i.test(role)) return tag;
		let out = tag.replace(ATTR('role'), ' role="img"');
		if (!ATTR('aria-label').test(out) && !ATTR('aria-labelledby').test(out)) {
			out = out.replace(/\s*\/?>$/, (end) => ` aria-label="${diagramLabel(roleDescription).replace(/"/g, '&quot;')}"${end}`);
		}
		return out;
	});
}
