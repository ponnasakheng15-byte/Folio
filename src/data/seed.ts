import type { VaultState } from '../types/vault';

export const VAULT_STORAGE_KEY = 'folio-vault-v1';

const BASE_TIME = 1735000000000;

export function createSeedVault(): VaultState {
  return {
    folders: [],
    notes: [
      {
        id: 'note-welcome',
        title: 'Welcome',
        folderId: null,
        createdAt: BASE_TIME,
        updatedAt: BASE_TIME,
        content: `# Welcome to Folio

Folio is your fast, local-first Markdown workspace. Every note, folder, calendar entry, and infinite canvas board lives right on your device — private, instant, and ready offline.

## Quick Start

- Click **New Note** (or press \`Ctrl/Cmd + N\`) to start writing.
- Click the **Folder** icon in the sidebar or visit **Home** in the left ribbon bar to create and color-code folders.
- Click the **folder breadcrumb** at the top of any note to move it between folders in one click.
- Use **\`[[Note Title]]\`** anywhere to link notes together and build your personal knowledge graph.

## Formatting & Editor Modes

Switch seamlessly between **Rich**, **Split**, and **Markdown** modes with \`Ctrl/Cmd + E\`. Use the formatting toolbar or shortcuts to style text:

- **Bold** (\`Ctrl/Cmd + B\`), *Italic* (\`Ctrl/Cmd + I\`), <u>Underline</u> (\`Ctrl/Cmd + U\`), ~~Strikethrough~~, and ==Highlight==
- Checklists, tables, callouts, and inline tags like #getting-started

> Good notes start simple. Add structure and links only as your thinking grows.

- [x] Open your clean Folio workspace
- [ ] Create a folder and drag this note inside
- [ ] Try the **Board** canvas and **Calendar** views from the ribbon bar

## Code Blocks & Auto-Formatting

Folio automatically detects code languages, highlights syntax with VS Code–style colors, and includes **Format** (Prettier) and **Copy** buttons on every block:

\`\`\`
<!DOCTYPE html>
<html lang="en">
  <head><meta charset="UTF-8"><title>Hello Folio</title></head>
  <body><main class="card"><h1>Ready to write</h1><p>Click Format or Copy above.</p></main></body>
</html>
\`\`\`

## Calendar, Boards & Graph View

- **Calendar** — View note preview pills inside each date cell, click a pill to open the note, and assign custom highlight colors to important dates.
- **Board** — Open an infinite pan-and-zoom canvas for sketching, sticky notes, arrows, and pasted screenshots (\`Ctrl/Cmd + V\`).
- **Graph** — Explore how your notes connect through \`[[wiki-links]]\` in an interactive force-directed map.

## Themes, Customization & Shortcuts

| Shortcut | Action |
| --- | --- |
| \`Ctrl/Cmd + N\` | New note |
| \`Ctrl/Cmd + T\` / \`W\` | New tab / Close tab |
| \`Ctrl/Cmd + P\` | Quick search notes |
| \`Ctrl/Cmd + S\` | Save immediately |
| \`Ctrl/Cmd + E\` | Cycle Rich / Split / Markdown |
| \`Ctrl/Cmd + ,\` | Open Settings (Themes, Fonts, Spellcheck, Export) |
| \`Ctrl/Cmd + \\\` | Toggle file sidebar |

Open **Settings** from the bottom-left gear icon to switch themes, customize fonts, toggle **Auto-format code blocks**, choose your **Spellcheck** mode, view the full shortcut list, or export all your notes as Markdown/JSON.
`,
      },
    ],
    activeNoteId: 'note-welcome',
    expandedFolderIds: [],
    editorMode: 'preview',
    leftSidebarOpen: true,
    dateColors: {},
  };
}
