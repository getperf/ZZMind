# File format

A map is a Markdown file: front matter, then one bulleted list. Any Markdown viewer shows it as a list, and Obsidian shows it as a note.

```markdown
---
mindmap: 1
wrapEm: 25
---

- Plan a small vegetable garden
  - Site <!-- mm right -->
    - Sunlight
    - Soil
  - Crops <!-- mm left hl -->
    - Lettuce <!-- mm fold -->
      - Sow in spring
```

This page describes format version 1.

## Front matter

| Key | Value |
|---|---|
| `mindmap` | The format version, `1`. Its presence marks the file as a ZZMind map. |
| `hspace`, `vspace` | Horizontal and vertical spacing, 0–100. Missing: the default. |
| `wrapEm` | Wrap width in em. Missing: the default. |

Other keys in the front matter (`tags`, `aliases` and so on) are kept as they are.

A file whose `mindmap` is newer than the app knows opens read-only, so an older app does not save over it.

## The list

- The first item is the center of the map. There is exactly one item at the top level; everything else is nested under it.
- Each item is a node; nesting is the tree. Items start with `-`, `*` or `+`. Tabs or spaces both work; the file's own indent is kept when saving.
- A node's text can have more lines: indent them past the item's marker. Blank lines inside a node's text are kept.
- Text that would read as Markdown structure is escaped with a leading `\`: a line starting with a space, `-`, `*`, `+`, `#`, `>`, `[` or `\`, or with `1.` (written `1\.`). `<!--` in text is written `\<!--`.

## Attributes

Attributes sit in an HTML comment at the end of the item's first line. Markdown viewers do not show it.

| Word | Meaning |
|---|---|
| `left`, `right` | The side of a main branch (a child of the center). Ignored on other nodes. |
| `fold` | The branch is folded. |
| `hl` | The node is emphasized. |

Words the app does not know are kept as they are.

## A plain Markdown list

A file without `mindmap` in the front matter, or without front matter, opens as an import: the list is read, comments are ignored, and main branches alternate right and left. Saving writes the front matter.

## Code block in Obsidian

In an Obsidian note, a fenced code block with the language `zzmind` shows a map. The first line carries the version and settings instead of front matter:

````markdown
```zzmind
<!-- mindmap 1 wrapEm=25 height=600 -->
- Center
  - Branch <!-- mm right -->
```
````

`height` (80–4000, in pixels) sets the block's height; it is written only by hand. The rest is the same list as in a file. A block is only looked at: folds and view changes there are not saved.
