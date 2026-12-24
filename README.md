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

## Full Installation Guide (Command Line)

### 1. Prerequisites

Make sure you have **Git** and **Node.js 22+** (which includes **npm**) installed:

```bash
git --version
node -v
npm -v
```

If Node.js or Git is missing, install them from [nodejs.org](https://nodejs.org/) and [git-scm.com](https://git-scm.com/).

---

### 2. Clone the Repository

Replace `<your-username>` with the GitHub owner of your repository:

```bash
git clone https://github.com/<your-username>/Folio.git
cd Folio
```

---

### 3. Install Dependencies

```bash
npm install
```

*(If npm ever reports a strict peer dependency conflict, run `npm install --legacy-peer-deps` instead.)*

---

### 4. Verify the Installation (Optional)

Run the unit tests and TypeScript type-check:

```bash
npm test
npm run lint
```

---

### 5. Run the App

#### Web Mode (Browser)

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

To build and preview the production web bundle:

```bash
npm run build
npm run preview
```

#### Desktop Mode (Electron Window)

```bash
npm run electron:preview
```

---

### 6. Build the Windows `.exe` Files Locally

Run these commands on Windows (PowerShell, Command Prompt, or Git Bash):

```bash
# Build both NSIS installer & single-file portable .exe into release/
npm run dist:win

# Or build only the standalone portable .exe
npm run dist:win:portable
```

Generated executables appear inside the `release/` folder:

- **`release/Folio-Setup-1.0.0-x64.exe`** — Standard Windows installer (adds Start Menu & desktop shortcuts and an uninstaller)
- **`release/Folio-Portable-1.0.0-x64.exe`** — Standalone portable executable (runs directly without installation)

> **Windows SmartScreen:** Unsigned `.exe` builds may show a SmartScreen warning on first launch. Click **More info → Run anyway** to launch Folio.

---

### 7. Publish Downloadable `.exe` Files to GitHub Releases

This repository includes an automated GitHub Actions workflow (`.github/workflows/release-windows.yml`) that builds both Windows `.exe` files on `windows-latest`.

#### Push and Tag a Release via CLI

```bash
# Stage and commit your latest changes
git add .
git commit -m "Prepare Folio v1.0.0 release"
git push origin main

# Tag the release (triggers GitHub Actions automatically)
git tag v1.0.0
git push origin v1.0.0
```

Once the workflow completes, both `.exe` files are attached to your repository's **Releases** page for anyone to download.

*(You can also trigger a build manually on GitHub: **Actions → Build Windows Installer (.exe) → Run workflow**, and set **Attach built `.exe` files to a GitHub Release?** to `true`.)*

---

### 8. Update or Clean Your Local Copy

```bash
# Pull latest changes and reinstall dependencies
git pull origin main
npm install

# Remove generated dist/ and release/ folders
npm run clean
```

---

### Available Scripts

| Command | Description |
| --- | --- |
| `npm install` | Install project and Electron dependencies |
| `npm run dev` | Start the Vite development server on port `3000` |
| `npm run build` | Build the production web bundle into `dist/` |
| `npm run preview` | Preview the production web build locally |
| `npm run test` | Run unit tests (`tsx --test src/utils/vault.test.ts`) |
| `npm run lint` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run electron:preview` | Build the web bundle and launch it inside Electron |
| `npm run dist:win` | Package Windows NSIS installer and portable `.exe` into `release/` |
| `npm run dist:win:portable` | Package only the standalone Windows portable `.exe` |
| `npm run clean` | Delete build output folders (`dist/`, `release/`) |

### Troubleshooting

```bash
# Fix peer dependency resolution errors
npm install --legacy-peer-deps

# Clean corrupted npm cache and reinstall from scratch (PowerShell)
Remove-Item -Recurse -Force node_modules, dist, release -ErrorAction SilentlyContinue
npm cache clean --force
npm install

# Clean corrupted npm cache and reinstall from scratch (Git Bash / macOS / Linux)
rm -rf node_modules dist release
npm cache clean --force
npm install
```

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
