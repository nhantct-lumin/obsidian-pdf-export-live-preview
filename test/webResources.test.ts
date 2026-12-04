import { describe, expect, it } from 'vitest';
import { dropEmbeds, hasWebResources, mapOutsideCode, stripWebResources } from '../src/shared/webResources';

const IMAGE = '<span class="lumin-missing-image">[Image not included: web]</span>';
const IMAGE_NO_ALT = '<span class="lumin-missing-image">[Image not included]</span>';
const WEB = '<span class="lumin-missing-image">[Web content not included]</span>';

describe('stripWebResources', () => {
	it('replaces Markdown images that point at the web', () => {
		expect(stripWebResources('![web](https://example.com/a.png)')).toBe(IMAGE);
		expect(stripWebResources('![web](http://example.com/a.png "Title")')).toBe(IMAGE);
		expect(stripWebResources('![web](<https://example.com/a b.png>)')).not.toContain('example.com');
		expect(stripWebResources('![web](//example.com/a.png)')).toBe(IMAGE);
		expect(stripWebResources('![web|300](https://example.com/a.png)')).toBe(IMAGE);
		expect(stripWebResources('![](https://example.com/a.png)')).toBe(IMAGE_NO_ALT);
		expect(stripWebResources('Before ![web](https://example.com/a.png) after')).toBe(`Before ${IMAGE} after`);
	});

	it('keeps vault images, embeds and links', () => {
		const md = ['![pic](pic.png)', '![pic](folder/pic%20one.png)', '![[pic.png]]', '![[Note#Heading]]', '[Obsidian](https://obsidian.md)', '<a href="https://obsidian.md">x</a>', 'https://obsidian.md'].join('\n');
		expect(stripWebResources(md)).toBe(md);
		expect(hasWebResources(md)).toBe(false);
	});

	it('replaces reference-style images whose definition points at the web', () => {
		const md = ['![web][logo]', '![logo][]', '![logo]', '![local][pic]', '', '[logo]: https://example.com/logo.png', '[pic]: pic.png'].join('\n');
		const out = stripWebResources(md);
		expect(out.split('\n').slice(0, 4)).toEqual([IMAGE, '<span class="lumin-missing-image">[Image not included: logo]</span>', '<span class="lumin-missing-image">[Image not included: logo]</span>', '![local][pic]']);
	});

	it('replaces HTML that loads from the web', () => {
		expect(stripWebResources('<img src="https://example.com/a.png" alt="web">')).toBe(IMAGE);
		expect(stripWebResources("<img alt='web' src='//example.com/a.png'/>")).toBe(IMAGE);
		expect(stripWebResources('<img src=https://example.com/a.png>')).toBe(IMAGE_NO_ALT);
		expect(stripWebResources('<img srcset="pic.png 1x, https://example.com/a.png 2x" src="pic.png">')).toBe(IMAGE_NO_ALT);
		expect(stripWebResources('<iframe src="https://example.com/embed" width="560"></iframe>')).toBe(WEB);
		expect(stripWebResources('<video controls>\n<source src="https://example.com/v.mp4">\n</video>')).toBe(WEB);
		expect(stripWebResources('<video poster="https://example.com/p.png" src="clip.mp4"></video>')).toBe(WEB);
		expect(stripWebResources('<audio src="https://example.com/a.mp3"></audio>')).toBe(WEB);
		expect(stripWebResources('<link rel="stylesheet" href="https://example.com/s.css">')).toBe(WEB);
		expect(stripWebResources('<embed src="https://example.com/e">')).toBe(WEB);
	});

	it('keeps HTML that loads only from the vault', () => {
		const md = '<img src="pic.png" alt="local">\n<video src="clip.mp4"></video>\n<iframe src="page.html"></iframe>';
		expect(stripWebResources(md)).toBe(md);
	});

	it('takes web URLs out of inline styles and style blocks', () => {
		expect(stripWebResources('<span style="background: url(https://example.com/bg.png); color: red">x</span>')).toBe('<span style="background: none; color: red">x</span>');
		expect(stripWebResources("<div style='background-image:url(\"//example.com/bg.png\")'>x</div>")).toBe("<div style='background-image:none'>x</div>");
		const block = stripWebResources('<style>@import url("https://example.com/s.css"); p { background: url(https://example.com/b.png); }</style>');
		expect(block).not.toContain('example.com');
		expect(stripWebResources('<span style="background: url(pic.png)">x</span>')).toContain('url(pic.png)');
	});

	it('leaves code alone', () => {
		const md = ['```md', '![web](https://example.com/a.png)', '<img src="https://example.com/a.png">', '```', '', 'Inline `![web](https://example.com/a.png)` code.', '', '~~~', '<iframe src="https://example.com"></iframe>', '~~~'].join('\n');
		expect(stripWebResources(md)).toBe(md);
		expect(hasWebResources(md)).toBe(false);
	});

	it('cleans text between code blocks', () => {
		const md = ['```', 'code', '```', '![web](https://example.com/a.png)', '```', 'more', '```'].join('\n');
		expect(stripWebResources(md)).toBe(['```', 'code', '```', IMAGE, '```', 'more', '```'].join('\n'));
	});

	it('escapes the alt text it prints', () => {
		expect(stripWebResources('![<b>&](https://example.com/a.png)')).toBe('<span class="lumin-missing-image">[Image not included: &lt;b&gt;&amp;]</span>');
	});

	it('reports whether a note would load from the web', () => {
		expect(hasWebResources('Text\r\n![pic](pic.png)\r\n')).toBe(false);
		expect(hasWebResources('Text\n\n![web](https://example.com/a.png)')).toBe(true);
		expect(hasWebResources('<iframe src="https://example.com"></iframe>')).toBe(true);
	});
});

describe('dropEmbeds', () => {
	it('replaces the named embeds, outside code only', () => {
		const md = ['![[Web note]]', '![[Local note]]', '`![[Web note]]`', '```', '![[Web note]]', '```'].join('\n');
		const out = dropEmbeds(md, [{ original: '![[Web note]]', name: 'Web note' }]).split('\n');
		expect(out[0]).toBe('<span class="lumin-missing-image">[Embedded note not included, it loads content from the web: Web note]</span>');
		expect(out.slice(1)).toEqual(['![[Local note]]', '`![[Web note]]`', '```', '![[Web note]]', '```']);
	});

	it('changes nothing without embeds to drop', () => {
		expect(dropEmbeds('![[Note]]', [])).toBe('![[Note]]');
	});
});

describe('mapOutsideCode', () => {
	it('passes only non-code text to the function', () => {
		const seen: string[] = [];
		mapOutsideCode(['a `code` b', '```', 'fenced', '```', 'c'].join('\n'), (t) => {
			seen.push(t);
			return t;
		});
		expect(seen.join('|')).not.toContain('code');
		expect(seen.join('|')).not.toContain('fenced');
		expect(seen).toHaveLength(2);
	});
});
