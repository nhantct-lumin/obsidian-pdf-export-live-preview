import { describe, expect, it } from 'vitest';
import { diagramLabel, labelDiagrams, tabStep } from '../src/shared/accessibility';
import { buildDocument } from '../src/shared/exportHtml';
import { DEFAULT_EXPORT_OPTIONS } from '../src/shared/exportOptions';
import { FREE_UPLOAD_BYTES, ImageBudget, MAX_IMAGE_BYTES, MAX_IMAGES_TOTAL_BYTES, leftOutNotice, sizeNotes } from '../src/shared/imageBudget';

const MB = 1024 * 1024;

describe('diagramLabel (13.1)', () => {
	it('names the kind of diagram', () => {
		expect(diagramLabel('flowchart-v2')).toBe('Flowchart diagram');
		expect(diagramLabel('sequence')).toBe('Sequence diagram');
		expect(diagramLabel('stateDiagram')).toBe('State diagram');
		expect(diagramLabel('quadrantChart')).toBe('Quadrant chart');
		expect(diagramLabel('gitGraph')).toBe('Git graph');
		expect(diagramLabel('class_diagram')).toBe('Class diagram');
		expect(diagramLabel('er')).toBe('Entity relationship diagram');
		expect(diagramLabel('pie')).toBe('Pie chart');
	});

	it('falls back to "Diagram" when there is no kind', () => {
		expect(diagramLabel('')).toBe('Diagram');
		expect(diagramLabel('-v3')).toBe('Diagram');
	});
});

describe('labelDiagrams (13.1)', () => {
	it('makes a Mermaid diagram one image with a label', () => {
		const out = labelDiagrams('<svg id="m1" role="graphics-document document" aria-roledescription="flowchart-v2" viewBox="0 0 10 10"><g></g></svg>');
		expect(out).toContain('role="img"');
		expect(out).toContain('aria-label="Flowchart diagram"');
		expect(out).not.toContain('graphics-document');
		expect(out).toContain('<g></g></svg>');
	});

	it("keeps the diagram's own title (accTitle) instead of adding a label", () => {
		const out = labelDiagrams('<svg role="graphics-document document" aria-roledescription="pie" aria-labelledby="chart-title-m1"><title id="chart-title-m1">Budget</title></svg>');
		expect(out).toContain('role="img"');
		expect(out).toContain('aria-labelledby="chart-title-m1"');
		expect(out).not.toContain('aria-label=');
	});

	it('keeps an existing aria-label', () => {
		const out = labelDiagrams('<svg role="graphics-document document" aria-roledescription="pie" aria-label="Sales by region"></svg>');
		expect(out).toContain('aria-label="Sales by region"');
		expect(out.match(/aria-label=/g)).toHaveLength(1);
	});

	it('leaves other SVGs alone: icons, and SVGs without a diagram role', () => {
		const icon = '<svg class="svg-icon" viewBox="0 0 24 24"><path d="M0 0"/></svg>';
		expect(labelDiagrams(icon)).toBe(icon);
		const described = '<svg aria-roledescription="thing" role="presentation"></svg>';
		expect(labelDiagrams(described)).toBe(described);
	});

	it('escapes quotes in the label and handles self-closing tags', () => {
		const out = labelDiagrams('<svg role="graphics-document" aria-roledescription="my&quot;kind"/>');
		expect(out).toMatch(/aria-label="My&quot;kind diagram"\s*\/>$/);
	});
});

describe('ImageBudget (13.5)', () => {
	it('takes images up to the limits', () => {
		const budget = new ImageBudget();
		expect(budget.take(10 * MB)).toEqual({ ok: true });
		expect(budget.take(MAX_IMAGE_BYTES)).toEqual({ ok: true });
		expect(budget.leftOut).toBe(0);
	});

	it('leaves out one image over the limit for one image, and keeps going', () => {
		const budget = new ImageBudget();
		const verdict = budget.take(MAX_IMAGE_BYTES + 1);
		expect(verdict.ok).toBe(false);
		expect(!verdict.ok && verdict.reason).toContain('over the 50.0 MB limit for one image');
		expect(budget.take(MB)).toEqual({ ok: true });
		expect(budget.leftOut).toBe(1);
	});

	it('leaves out images past the total, but still takes smaller ones that fit', () => {
		const budget = new ImageBudget(10, 25);
		expect(budget.take(10).ok).toBe(true);
		expect(budget.take(10).ok).toBe(true);
		const over = budget.take(10);
		expect(over.ok).toBe(false);
		expect(!over.ok && over.reason).toContain('the images in this export pass 25 B');
		expect(budget.take(5).ok).toBe(true);
		expect(budget.leftOut).toBe(1);
	});

	it('uses limits that keep memory in hand', () => {
		expect(MAX_IMAGE_BYTES).toBeLessThan(MAX_IMAGES_TOTAL_BYTES);
		expect(MAX_IMAGES_TOTAL_BYTES).toBeLessThanOrEqual(250 * MB);
	});
});

describe('sizeNotes and leftOutNotice (13.5)', () => {
	it('says nothing for a small PDF with every image', () => {
		expect(sizeNotes(MB, 0)).toBe('');
		expect(leftOutNotice(0)).toBeNull();
	});

	it('counts the images left out', () => {
		expect(sizeNotes(MB, 1)).toBe(' · 1 image left out: too large');
		expect(sizeNotes(MB, 3)).toBe(' · 3 images left out: too large');
		expect(leftOutNotice(1)).toBe('1 image was left out of the PDF because it was too large. The PDF shows a note in its place.');
		expect(leftOutNotice(2)).toBe('2 images were left out of the PDF because they were too large. The PDF shows a note in their place.');
	});

	it('warns about a PDF over the free upload limit', () => {
		expect(sizeNotes(FREE_UPLOAD_BYTES, 0)).toBe('');
		expect(sizeNotes(FREE_UPLOAD_BYTES + MB, 2)).toBe(' · 2 images left out: too large · 21.0 MB, over the 20.0 MB upload limit on free Lumin plans');
	});
});

describe('right-to-left text in the page CSS (13.4)', () => {
	const html = buildDocument('<p dir="auto">שלום</p>', 't', DEFAULT_EXPORT_OPTIONS);

	it('aligns paragraphs and table cells to the start of the line, not the left', () => {
		expect(html).not.toMatch(/text-align:\s*left/);
		expect(html).toMatch(/th, td \{[^}]*text-align: start/);
	});

	it('moves list markers and quote bars to the right for right-to-left text', () => {
		expect(html).toContain('li:dir(rtl)');
		expect(html).toContain('blockquote:has(> :first-child:dir(rtl))');
	});
});

describe('tabStep (13.2)', () => {
	it('moves to the next and previous tab, wrapping around', () => {
		expect(tabStep('ArrowRight', 0, 3)).toBe(1);
		expect(tabStep('ArrowRight', 2, 3)).toBe(0);
		expect(tabStep('ArrowLeft', 0, 3)).toBe(2);
		expect(tabStep('ArrowDown', 1, 3)).toBe(2);
		expect(tabStep('ArrowUp', 1, 3)).toBe(0);
	});

	it('jumps to the first and last tab', () => {
		expect(tabStep('Home', 2, 4)).toBe(0);
		expect(tabStep('End', 0, 4)).toBe(3);
	});

	it('ignores other keys and empty rows', () => {
		expect(tabStep('Enter', 0, 3)).toBeNull();
		expect(tabStep('a', 0, 3)).toBeNull();
		expect(tabStep('ArrowRight', 0, 0)).toBeNull();
	});
});
