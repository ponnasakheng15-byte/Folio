# Folio Calendar & Visual Toolbar (Obsidian Plugin)

Standalone Obsidian plugin containing:
1. **Calendar Tab** (`ItemView`) with month/year navigation, quick year jump, note dots, and daily note creation (`Daily Notes/YYYY-MM-DD.md`).
2. **Visual Formatting Toolbar** with heading dropdown, one-click formatting buttons, active-state detection, and a text color / highlight picker.

## Installation
1. Copy `manifest.json`, `styles.css`, and compiled `main.js` (compile `main.ts` with `esbuild` targeting `obsidian` as external):
   ```bash
   npx esbuild main.ts --bundle --external:obsidian --format=cjs --target=es2020 --outfile=main.js
   ```
2. Place `manifest.json`, `main.js`, and `styles.css` into:
   `<YourVault>/.obsidian/plugins/folio-calendar-toolbar/`
3. Open **Obsidian → Settings → Community plugins**, reload plugins, and enable **Folio Calendar & Visual Toolbar**.
4. Click the calendar icon in the left ribbon (or run **Open Calendar tab** from the Command Palette).

## Known Obsidian API Limitations & Workarounds
- **Replacing the native toolbar:** Obsidian does not provide a public API to replace the built-in mobile/editor toolbar. This plugin safely mounts a custom toolbar element right above `.cm-editor` inside each active `MarkdownView`.
- **Inline text colors:** Standard Markdown has no native text-color syntax. Color and highlight swatches wrap text in `<span style="color:#hex">` and `<mark style="background-color:#hex">`, which Obsidian renders natively in Reading View and Live Preview.
- **Cursor-based active states:** Detecting formatting around an unhighlighted cursor in CodeMirror 6 without a CM6 `ViewPlugin` is limited to selection wrappers and line prefixes. For full AST-level detection, pair this with a CodeMirror 6 `syntaxTree` extension.
