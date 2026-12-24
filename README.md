# Folio

A local-first Markdown note-taking workspace inspired by Obsidian. Write notes in Markdown, connect ideas with bi-directional `[[wiki-links]]`, explore connections through backlinks and an interactive graph view, and keep everything stored directly in your browser.

No backend, accounts, or API keys are required — all notes, folders, and layout preferences persist automatically in `localStorage`.

## Features

- **Three-Pane Dark Workspace**
  - **Left Sidebar**: Collapsible file explorer with nested folders, inline folder renaming, drag-and-drop note organization, live title/content search, and tag filtering.
  - **Center Pane**: Toggle between **Write**, **Split** (side-by-side), and **Preview** modes with inline formatting controls, monospace code blocks (with copy buttons), tables, blockquotes, and interactive task checkboxes.
  - **Right Sidebar**: Collapsible **Connections** panel displaying **Backlinks** (with line context snippets), **Outgoing Links** (distinguishing existing vs. unresolved notes), and a **Tag Explorer** (`#tag`).
- **Bi-Directional `[[Wiki-Links]]`**
  - Supports both `[[Note Title]]` and aliased `[[Note Title|Custom Label]]` syntax.
  - Typing `[[` triggers an inline autocomplete dropdown of existing notes (plus an option to create a new note on selection).
  - Clicking an unresolved link automatically creates a new note with that title and opens it.
  - Renaming a note updates matching `[[wiki-links]]` across your vault while preserving aliases.
- **Interactive Graph View**
  - Force-directed HTML5 Canvas visualization of your notes and links.
  - Supports **Global** and **Local** scopes, unresolved-link toggling, node search highlighting, hover neighbor isolation, node dragging, pan/zoom, and fit-to-view.
  - Clicking any node opens that note (or creates it if unresolved).
- **Local Persistence & Export**
  - Saves automatically to `localStorage` under `folio-vault-v1`.
  - Ships with five interconnected sample notes (`Welcome`, `Daily Notes`, `Project Ideas`, `Markdown Guide`, and `Knowledge Graph`) across folders on first load, plus a reset option.
  - Export either the current note or the entire vault as `.md` files.
- **Responsive Layout**
  - Adapts to smaller screens with slide-over drawer navigation for the file explorer and connections panels.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + N` | Create a new note |
| `Ctrl/Cmd + E` | Cycle between Write, Split, and Preview modes |
| `Ctrl/Cmd + G` | Toggle the interactive Graph View |
| `Ctrl/Cmd + \` | Collapse or expand the left file explorer |
| `Escape` | Close autocomplete, Graph View, modals, or mobile drawers |

Inside the `[[` autocomplete menu, use `ArrowUp` / `ArrowDown` to navigate and `Enter` or `Tab` to insert the selected link.

## Tech Stack

- **React 19** + **TypeScript**
- **Vite 8**
- **Tailwind CSS v4**
- **Lucide React** (icons)
- **HTML5 Canvas** (force-directed Graph View)
- **Node built-in test runner (`node:test`)** via `tsx` for unit tests

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 20+ recommended
- npm

### Installation & Development

```bash
npm install
npm run dev
```

The app starts at `http://localhost:3000`.

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server on port `3000` |
| `npm run build` | Build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run clean` | Remove build output (`dist/`) |

### Running Tests

Core Markdown parsing, wiki-link/tag extraction, backlinks, autocomplete, rename propagation, search filtering, and graph layout logic are covered by unit tests:

```bash
npx tsx --test src/utils/vault.test.ts
```

## Download Windows App (`.exe`)

Users can download the packaged Windows desktop builds from the repository's **Releases** page:

- **`Folio-Setup-1.0.0-x64.exe`** — Standard Windows installer (adds Start Menu & desktop shortcuts and uninstaller)
- **`Folio-Portable-1.0.0-x64.exe`** — Standalone portable executable (runs directly without installation)

### How Releases Are Built on GitHub

This repository includes an automated GitHub Actions workflow (`.github/workflows/release-windows.yml`) that builds both `.exe` files on `windows-latest`:

1. **Tag a release** (recommended):
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
   GitHub Actions automatically runs tests, type-checks, builds the Vite bundle, packages both `.exe` files with `electron-builder`, and publishes them to the **Releases** page.
2. **Or run manually**: Open the **Actions** tab → **Build Windows Installer (.exe)** → **Run workflow** (optionally toggle **Attach built `.exe` files to a GitHub Release?** to `true`).

### Build the `.exe` Locally

On Windows (with Node.js 22+ installed):

```bash
npm install
npm run dist:win           # Builds both NSIS installer & portable .exe into release/
npm run dist:win:portable  # Builds only the portable .exe
```

To preview the desktop Electron shell locally after building:

```bash
npm run electron:preview
```

> **Note:** Unsigned `.exe` builds trigger Windows SmartScreen on first launch. Click **More info → Run anyway** to open the app, or configure Windows code signing secrets in GitHub Actions for signed releases.

## Project Structure

```text
├── .github/workflows/
│   └── release-windows.yml     # Automated Windows .exe build & GitHub Release workflow
├── build/
│   ├── icon.ico                # Multi-size Windows application icon
│   └── icon.png                # 256x256 desktop icon
├── electron/
│   ├── main.cjs                # Sandboxed Electron main process & native Save dialog
│   └── preload.cjs             # Minimal contextBridge API for desktop exports
├── electron-builder.yml        # NSIS installer + portable .exe packaging config
├── index.html                  # App metadata and fonts (DM Sans, JetBrains Mono)
├── src/
│   ├── App.tsx                 # Workspace state, shortcuts, persistence, and exports
│   ├── index.css               # Tailwind CSS theme setup and scrollbar styling
│   ├── main.tsx                # React entry point
│   ├── components/
│   │   ├── ConfirmDialog.tsx   # Accessible modal for delete and reset confirmations
│   │   ├── EditorPane.tsx      # Toolbar, title editor, Write/Split/Preview, [[ autocomplete
│   │   ├── GraphView.tsx       # Interactive HTML5 Canvas force-directed graph
│   │   ├── LeftSidebar.tsx     # File explorer, folders, search, drag-to-move, export
│   │   ├── MarkdownPreview.tsx # Safe React Markdown renderer (no raw HTML injection)
│   │   └── RightSidebar.tsx    # Backlinks, Outgoing Links, and Tag Explorer
│   ├── data/
│   │   └── seed.ts             # Initial sample notes and storage key
│   ├── types/
│   │   ├── electron.d.ts       # Optional desktop bridge types
│   │   └── vault.ts            # Shared TypeScript interfaces
│   └── utils/
│       ├── graph.ts            # Graph builder and force-directed layout physics
│       ├── markdown.ts         # Markdown block/inline parser, link & tag extractors
│       ├── vault.ts            # Backlinks, search, autocomplete, rename, export helpers
│       └── vault.test.ts       # Unit tests for core logic
└── vite.config.ts              # Configured with base: './' for Electron file:// loading
```

## Data Privacy & Security Notes

- All note data stays in your local `localStorage` (browser storage in web mode, Chromium `userData` storage in the desktop app) and is never sent to a server.
- In desktop mode, Electron runs with `nodeIntegration: false`, `contextIsolation: true`, and `sandbox: true`, restricts external navigation to safe protocols opened in the default browser, and uses native OS Save dialogs when exporting `.md` files.
- Markdown previews are rendered directly to React elements rather than injecting raw HTML, and external link URLs are restricted to safe protocols (`http:`, `https:`, `mailto:`, `#`, `/`).

## License

This project is licensed under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).
