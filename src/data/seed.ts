import type { VaultState } from '../types/vault';

export const VAULT_STORAGE_KEY = 'folio-vault-v1';

const BASE_TIME = 1735000000000;

export function createSeedVault(): VaultState {
  return {
    folders: [
      {
        id: 'folder-journal',
        name: 'Journal',
        parentId: null,
        createdAt: BASE_TIME,
      },
      {
        id: 'folder-projects',
        name: 'Projects',
        parentId: null,
        createdAt: BASE_TIME + 1000,
      },
      {
        id: 'folder-guides',
        name: 'Guides',
        parentId: null,
        createdAt: BASE_TIME + 2000,
      },
    ],
    notes: [
      {
        id: 'note-welcome',
        title: 'Welcome',
        folderId: null,
        createdAt: BASE_TIME,
        updatedAt: BASE_TIME + 45000,
        content: `# Welcome to Folio

Folio is your local-first Markdown workspace. Every note, folder, and connection lives right in your browser using \`localStorage\` — fast, private, and ready offline.

## Connected Knowledge

Notes link together using wiki-link syntax. Click any link below to jump straight to it (or create it automatically if it doesn't exist yet):

- Review today's thoughts in [[Daily Notes]]
- Explore active concepts inside [[Project Ideas]]
- Brush up on syntax with the [[Markdown Guide]]
- Visualize how everything connects in the [[Knowledge Graph]]

Try typing \`[[\` anywhere in the editor to open the autocomplete menu. You can also organize notes with inline tags like #getting-started and #pkm.

## Quick Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| \`Ctrl/Cmd + N\` | Create a new note |
| \`Ctrl/Cmd + E\` | Cycle Write, Split, and Preview modes |
| \`Ctrl/Cmd + G\` | Toggle the interactive Graph View |
| \`Ctrl/Cmd + \\\` | Collapse or expand the left file explorer |

> Good notes aren't collected in isolation — they're grown into a network you can actually think inside.

## First Steps

- [x] Explore the three-pane workspace
- [ ] Open [[Daily Notes]] and add a quick reflection
- [ ] Toggle the Graph View to inspect your linked notes
- [ ] Create a link to a [[Reading List]] note to see auto-creation in action
`,
      },
      {
        id: 'note-daily',
        title: 'Daily Notes',
        folderId: 'folder-journal',
        createdAt: BASE_TIME + 10000,
        updatedAt: BASE_TIME + 60000,
        content: `# Daily Notes

A quiet log for daily observations, decisions, and loose threads before they settle into evergreen notes. #journal #daily

## Today's Focus

1. Refine the search and linking workflow described in [[Project Ideas]].
2. Review formatting examples inside [[Markdown Guide]].
3. Map out how notes cluster in the [[Knowledge Graph]].

## Notes & Scratchpad

- Started sketching a lightweight index note linked back from [[Welcome]].
- Notice how **Backlinks** in the right sidebar update instantly as you add \`[[Daily Notes]]\` elsewhere.
- Ideas worth exploring later: #workflow and #writing.

### Morning Check-In

- [x] Clear inbox and pick one main priority
- [x] Capture rough reading notes
- [ ] Export a Markdown backup of active notes
`,
      },
      {
        id: 'note-projects',
        title: 'Project Ideas',
        folderId: 'folder-projects',
        createdAt: BASE_TIME + 20000,
        updatedAt: BASE_TIME + 70000,
        content: `# Project Ideas

A living shortlist of experiments, tools, and essays worth building next. #projects #ideas

## Active Concepts

### 1. Local Knowledge Graph
Build an interactive map of notes connected by wiki-links — documented further in [[Knowledge Graph]]. Useful for spotting orphan notes and unexpected clusters.

### 2. Daily Capture Template
Standardize morning prompts and weekly rollups inside [[Daily Notes]] so friction stays close to zero.

### 3. Snippet Library
Keep reusable code patterns and clean Markdown templates alongside the [[Markdown Guide]].

\`\`\`ts
interface LinkRef {
  source: string;
  target: string;
  label?: string;
}

export function isUnresolved(ref: LinkRef, titles: Set<string>): boolean {
  return !titles.has(ref.target.trim().toLowerCase());
}
\`\`\`

## Backlog Checklist

- [ ] Prototype quick switcher search scoring
- [ ] Add custom CSS export presets
- [ ] Link project retrospectives back to [[Welcome]]

Tagged with #pkm and #workflow.
`,
      },
      {
        id: 'note-markdown-guide',
        title: 'Markdown Guide',
        folderId: 'folder-guides',
        createdAt: BASE_TIME + 30000,
        updatedAt: BASE_TIME + 80000,
        content: `# Markdown Guide

A compact reference for formatting notes cleanly inside Folio. #reference #markdown

## Text Styles

Use **bold** for emphasis, *italics* for subtle inflection, ~~strikethrough~~ for retired thoughts, and \`inline code\` for syntax.

## Links & Tags

- Internal note link: [[Welcome]]
- Aliased note link: [[Knowledge Graph|Graph Overview]]
- External link: [CommonMark Spec](https://commonmark.org)
- Inline tags: #getting-started #reference

## Lists & Quotes

> Writing clarifies thinking. Linking turns isolated notes into lasting insight.

- First bullet item
  - Nested idea linked to [[Project Ideas]]
- Second bullet item

## Code Block

\`\`\`javascript
// Extract unique wiki-link targets from Markdown text
const matches = content.matchAll(/\\[\\[([^\\]|]+)(?:\\|[^\\]]+)?\\]\\]/g);
const targets = [...new Set([...matches].map((m) => m[1].trim()))];
\`\`\`

See also: [[Daily Notes]].
`,
      },
      {
        id: 'note-graph',
        title: 'Knowledge Graph',
        folderId: 'folder-guides',
        createdAt: BASE_TIME + 35000,
        updatedAt: BASE_TIME + 85000,
        content: `# Knowledge Graph

The Graph View renders every note in your vault as a node and every \`[[wiki-link]]\` as a connecting edge. #pkm #visualization

## How to Read the Graph

- **Node size** reflects how many links connect to that note.
- **Hover** over any node to highlight its direct neighbors and dim the rest.
- **Drag** nodes around to untangle dense clusters, or use the mouse wheel to zoom.
- **Click** any node to jump directly to that note in the editor.

## Current Hub Notes

Right now, [[Welcome]] acts as the entry point linking out to [[Daily Notes]], [[Project Ideas]], and [[Markdown Guide]].

Try toggling **Local** scope inside Graph View to focus strictly on the active note and its immediate neighbors.
`,
      },
    ],
    activeNoteId: 'note-welcome',
    expandedFolderIds: ['folder-journal', 'folder-projects', 'folder-guides'],
    editorMode: 'split',
    leftSidebarOpen: true,
    rightSidebarOpen: true,
  };
}
