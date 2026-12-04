---
title: Export fidelity check
tags: [fixture, export]
---

# Export fidelity check

One of each thing a note can contain. Export this note with the default options and compare every numbered section with the same note in reading view. Record the results in `docs/TESTING.md` → T-10.x. The section numbers match the T-10 numbers.

## 1. Code blocks

```ts
// TypeScript: keywords, strings, numbers, comments
export function total(items: { price: number }[]): number {
	return items.reduce((sum, i) => sum + i.price, 0); // 42
}
```

```python
def greet(name: str) -> str:
    """Docstring."""
    return f"Hello, {name}!"  # comment
```

```json
{ "name": "fixture", "count": 3, "ok": true, "none": null }
```

A very long line that must wrap rather than run off the page: `const aVeryLongIdentifierName = someFunction(argumentNumberOne, argumentNumberTwo, argumentNumberThree);`

```
plain block with no language, and a line that is long enough to wrap onto the next line when printed on A4 paper
```

## 2. Math

Inline math: $E = mc^2$ and $\sum_{i=1}^{n} i = \frac{n(n+1)}{2}$.

Block math:

$$
\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

## 3. Mermaid

```mermaid
flowchart LR
  A[Write note] --> B{Export?}
  B -- yes --> C[PDF]
  B -- no --> D[Keep editing]
```

```mermaid
sequenceDiagram
  User->>Plugin: Export
  Plugin-->>User: PDF saved
```

## 4. Callouts

> [!note]
> Note callout.

> [!tip] Tip with a custom title
> Tip callout.

> [!info]
> Info callout.

> [!success]
> Success callout.

> [!question]
> Question callout.

> [!warning]
> Warning callout.

> [!failure]
> Failure callout.

> [!danger]
> Danger callout.

> [!bug]
> Bug callout.

> [!example]
> Example callout.

> [!quote]
> Quote callout.

> [!abstract]- Folded callout
> Folded by default. Its content should still be printed.

> [!note] Outer
> > [!warning] Nested
> > A callout inside a callout.

## 5. Embeds

Whole note:

![[Fidelity embed]]

One heading:

![[Fidelity embed#Second section]]

One block:

![[Fidelity embed#^fixture-block]]

Vault image (embed and Markdown link):

![[fidelity-image.svg]]

![Fidelity image](fidelity-image.svg)

## 6. Footnotes, highlights, tags, links

A sentence with a footnote.[^1] And another.[^long]

==Highlighted text== in the middle of a sentence.

Tags: #fixture #export/pdf

Internal link: [[Fidelity embed]]. External link: [Obsidian](https://obsidian.md).

~~Strikethrough~~, **bold**, *italic*, ***bold italic***, `inline code`, <kbd>Ctrl</kbd> + <kbd>P</kbd>.

[^1]: A short footnote.
[^long]: A longer footnote with **formatting** and a [link](https://obsidian.md).

## 7. Lists and tasks

- Bullet one
  - Nested two
    - Nested three
      - Nested four
- Bullet back at level one

1. Numbered one
2. Numbered two
   1. Nested numbered
   2. Nested numbered
3. Numbered three

- [ ] Open task
- [x] Done task
- [-] Cancelled task (custom status)
  - [ ] Nested task

## 8. Tables

| Left | Centre | Right |
|:-----|:------:|------:|
| a | b | 1 |
| longer cell text | **bold** | 1,000 |

A wide table that is wider than the page:

| Column 1 | Column 2 | Column 3 | Column 4 | Column 5 | Column 6 | Column 7 | Column 8 | Column 9 | Column 10 |
|----------|----------|----------|----------|----------|----------|----------|----------|----------|-----------|
| some longer text | some longer text | some longer text | some longer text | some longer text | some longer text | some longer text | some longer text | some longer text | some longer text |

## 9. Quotes, rules and HTML

> A plain blockquote.
>
> > A nested blockquote.

---

<details><summary>HTML details element</summary>Hidden content in a details element.</details>

<span style="color: red">Inline HTML with a style attribute.</span>

## 10. Page breaks and headings

Text before a manual page break. The next section should start on a new page.

///

### Heading 3

#### Heading 4

##### Heading 5

###### Heading 6

Last line of the fixture.
