import {
  Editor,
  ItemView,
  MarkdownView,
  Notice,
  Plugin,
  TFile,
  WorkspaceLeaf,
  normalizePath,
} from 'obsidian';

const CALENDAR_VIEW_TYPE = 'folio-calendar-view';
const DAILY_FOLDER = 'Daily Notes';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TEXT_COLORS = ['#f43f5e', '#f59e0b', '#10b981', '#38bdf8', '#8b5cf6', '#94a3b8'];
const HIGHLIGHT_COLORS = ['#fde047', '#fdba74', '#86efac', '#7dd3fc', '#c4b5fd', '#f9a8d4'];

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Custom Calendar tab registered as an Obsidian ItemView.
 * Uses Obsidian CSS variables (--background-primary, --interactive-accent, etc.)
 * so it matches Light and Dark community themes automatically.
 */
class FolioCalendarView extends ItemView {
  private viewYear: number;
  private viewMonth: number;
  private selectedDate: string;
  private plugin: FolioCalendarToolbarPlugin;
  private slideDir: 'next' | 'prev' = 'next';

  constructor(leaf: WorkspaceLeaf, plugin: FolioCalendarToolbarPlugin) {
    super(leaf);
    this.plugin = plugin;
    const now = new Date();
    this.viewYear = now.getFullYear();
    this.viewMonth = now.getMonth();
    this.selectedDate = toDateKey(now);
  }

  getViewType(): string {
    return CALENDAR_VIEW_TYPE;
  }

  getDisplayText(): string {
    return 'Calendar';
  }

  getIcon(): string {
    return 'calendar';
  }

  async onOpen(): Promise<void> {
    this.renderCalendar();
    // Refresh dots automatically when notes are created, renamed, or deleted
    this.registerEvent(this.app.vault.on('create', () => this.renderCalendar()));
    this.registerEvent(this.app.vault.on('delete', () => this.renderCalendar()));
    this.registerEvent(this.app.vault.on('rename', () => this.renderCalendar()));
  }

  private getNotesByDate(): Map<string, TFile[]> {
    const map = new Map<string, TFile[]>();
    for (const file of this.app.vault.getMarkdownFiles()) {
      const match = file.basename.match(/^(\d{4}-\d{2}-\d{2})/);
      if (!match) continue;
      const key = match[1];
      const list = map.get(key) ?? [];
      list.push(file);
      map.set(key, list);
    }
    return map;
  }

  private shiftMonth(delta: number): void {
    this.slideDir = delta >= 0 ? 'next' : 'prev';
    const total = this.viewYear * 12 + this.viewMonth + delta;
    this.viewYear = Math.floor(total / 12);
    this.viewMonth = ((total % 12) + 12) % 12;
    this.renderCalendar();
  }

  renderCalendar(): void {
    const container = this.contentEl;
    container.empty();
    container.addClass('fct-calendar-root');

    const noteMap = this.getNotesByDate();
    const todayKey = toDateKey(new Date());

    // Header navigation (month/year steppers + quick year input + Today)
    const header = container.createDiv({ cls: 'fct-cal-header' });
    const monthLabel = new Date(this.viewYear, this.viewMonth, 1).toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    });
    header.createEl('h3', { text: monthLabel, cls: 'fct-cal-title' });

    const nav = header.createDiv({ cls: 'fct-cal-nav' });
    const mkBtn = (label: string, title: string, onClick: () => void) => {
      const btn = nav.createEl('button', { text: label, cls: 'fct-btn', attr: { title, 'aria-label': title } });
      btn.addEventListener('click', onClick);
      return btn;
    };

    mkBtn('«', 'Previous year', () => this.shiftMonth(-12));
    mkBtn('‹', 'Previous month', () => this.shiftMonth(-1));

    const yearInput = nav.createEl('input', {
      cls: 'fct-year-input',
      attr: { type: 'number', min: '1900', max: '2200', 'aria-label': 'Jump to year' },
    });
    yearInput.value = String(this.viewYear);
    yearInput.addEventListener('change', () => {
      const nextYear = Number(yearInput.value);
      if (Number.isInteger(nextYear) && nextYear >= 1900 && nextYear <= 2200) {
        this.slideDir = nextYear >= this.viewYear ? 'next' : 'prev';
        this.viewYear = nextYear;
        this.renderCalendar();
      }
    });

    mkBtn('›', 'Next month', () => this.shiftMonth(1));
    mkBtn('»', 'Next year', () => this.shiftMonth(12));
    mkBtn('Today', 'Jump to today', () => {
      const now = new Date();
      this.viewYear = now.getFullYear();
      this.viewMonth = now.getMonth();
      this.selectedDate = toDateKey(now);
      this.renderCalendar();
    });

    // Weekday row
    const weekdayRow = container.createDiv({ cls: 'fct-weekdays' });
    for (const day of WEEKDAYS) {
      weekdayRow.createDiv({ text: day, cls: 'fct-weekday' });
    }

    // 42-cell month grid with directional slide animation
    const grid = container.createDiv({
      cls: `fct-grid ${this.slideDir === 'next' ? 'fct-slide-next' : 'fct-slide-prev'}`,
    });
    const startWeekday = new Date(this.viewYear, this.viewMonth, 1).getDay();

    for (let i = 0; i < 42; i++) {
      const d = new Date(this.viewYear, this.viewMonth, 1 + (i - startWeekday));
      const key = toDateKey(d);
      const isCurrent = d.getMonth() === this.viewMonth && d.getFullYear() === this.viewYear;
      const files = noteMap.get(key) ?? [];

      const cell = grid.createEl('button', {
        cls: [
          'fct-day',
          isCurrent ? 'is-current' : 'is-outside',
          key === todayKey ? 'is-today' : '',
          key === this.selectedDate ? 'is-selected' : '',
        ]
          .filter(Boolean)
          .join(' '),
        attr: { type: 'button', 'aria-label': `${key} (${files.length} notes)` },
      });

      cell.createSpan({ text: String(d.getDate()), cls: 'fct-day-num' });
      if (files.length > 0) {
        cell.createSpan({ cls: 'fct-dot', attr: { title: `${files.length} note(s)` } });
      }

      cell.addEventListener('click', () => {
        this.selectedDate = key;
        if (!isCurrent) {
          this.viewYear = d.getFullYear();
          this.viewMonth = d.getMonth();
        }
        this.renderCalendar();
      });
    }

    // Selected date note list & quick create button
    const panel = container.createDiv({ cls: 'fct-day-panel' });
    const panelHeader = panel.createDiv({ cls: 'fct-panel-header' });
    panelHeader.createSpan({ text: this.selectedDate, cls: 'fct-panel-date' });

    const createBtn = panelHeader.createEl('button', {
      text: '+ Note',
      cls: 'fct-btn fct-btn-accent',
      attr: { type: 'button' },
    });
    createBtn.addEventListener('click', () => void this.plugin.openOrCreateDateNote(this.selectedDate, true));

    const attached = noteMap.get(this.selectedDate) ?? [];
    if (attached.length === 0) {
      panel.createDiv({ text: 'No notes attached to this date yet.', cls: 'fct-empty' });
    } else {
      for (const file of attached) {
        const row = panel.createEl('button', {
          text: file.basename,
          cls: 'fct-note-item',
          attr: { type: 'button' },
        });
        row.addEventListener('click', () => {
          void this.app.workspace.getLeaf(false).openFile(file);
        });
      }
    }
  }
}

/**
 * Main plugin entry point registering both the Calendar Tab and
 * the replacement visual Formatting Toolbar injected into Markdown views.
 */
export default class FolioCalendarToolbarPlugin extends Plugin {
  private toolbarEl: HTMLElement | null = null;
  private activePopover: HTMLElement | null = null;

  async onload(): Promise<void> {
    this.registerView(CALENDAR_VIEW_TYPE, (leaf) => new FolioCalendarView(leaf, this));

    this.addRibbonIcon('calendar', 'Open Folio Calendar', () => {
      void this.activateCalendarView();
    });

    this.addCommand({
      id: 'open-folio-calendar',
      name: 'Open Calendar tab',
      callback: () => void this.activateCalendarView(),
    });

    // Attach custom visual formatting toolbar to active Markdown view
    this.registerEvent(
      this.app.workspace.on('active-leaf-change', () => this.mountToolbarOnActiveView())
    );
    this.registerEvent(
      this.app.workspace.on('editor-change', () => this.refreshToolbarStates())
    );
    this.registerDomEvent(document, 'selectionchange', () => this.refreshToolbarStates());
    this.registerDomEvent(document, 'mousedown', (evt) => {
      if (this.activePopover && !this.activePopover.contains(evt.target as Node)) {
        this.activePopover.remove();
        this.activePopover = null;
      }
    });

    this.mountToolbarOnActiveView();
  }

  onunload(): void {
    this.toolbarEl?.remove();
    this.activePopover?.remove();
    this.app.workspace.detachLeavesOfType(CALENDAR_VIEW_TYPE);
  }

  async activateCalendarView(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(CALENDAR_VIEW_TYPE);
    const leaf = existing[0] ?? this.app.workspace.getRightLeaf(false);
    if (!leaf) return;
    await leaf.setViewState({ type: CALENDAR_VIEW_TYPE, active: true });
    this.app.workspace.revealLeaf(leaf);
  }

  async openOrCreateDateNote(dateKey: string, forceNew = false): Promise<void> {
    const folderPath = normalizePath(DAILY_FOLDER);
    if (!this.app.vault.getAbstractFileByPath(folderPath)) {
      await this.app.vault.createFolder(folderPath);
    }

    let targetPath = normalizePath(`${folderPath}/${dateKey}.md`);
    if (forceNew && this.app.vault.getAbstractFileByPath(targetPath)) {
      let counter = 2;
      while (this.app.vault.getAbstractFileByPath(normalizePath(`${folderPath}/${dateKey} (${counter}).md`))) {
        counter++;
      }
      targetPath = normalizePath(`${folderPath}/${dateKey} (${counter}).md`);
    }

    let file = this.app.vault.getAbstractFileByPath(targetPath);
    if (!(file instanceof TFile)) {
      file = await this.app.vault.create(targetPath, `# ${dateKey}\n\n#daily\n\n- [ ] `);
      new Notice(`Created ${dateKey}`);
    }
    if (file instanceof TFile) {
      await this.app.workspace.getLeaf(false).openFile(file);
    }
  }

  private getActiveEditor(): Editor | null {
    return this.app.workspace.getActiveViewOfType(MarkdownView)?.editor ?? null;
  }

  private mountToolbarOnActiveView(): void {
    this.toolbarEl?.remove();
    this.toolbarEl = null;

    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view) return;

    const bar = document.createElement('div');
    bar.className = 'fct-toolbar';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Visual formatting toolbar');

    const run = (fn: (editor: Editor) => void) => (e: MouseEvent) => {
      e.preventDefault();
      const editor = this.getActiveEditor();
      if (!editor) return;
      fn(editor);
      editor.focus();
      this.refreshToolbarStates();
    };

    const addBtn = (id: string, label: string, title: string, handler: (editor: Editor) => void) => {
      const btn = bar.createEl('button', {
        text: label,
        cls: 'fct-tb-btn',
        attr: { type: 'button', title, 'data-fmt': id },
      });
      btn.addEventListener('mousedown', run(handler));
    };

    // Heading dropdown selector
    const headingSelect = bar.createEl('select', {
      cls: 'fct-tb-select',
      attr: { 'aria-label': 'Heading level', title: 'Heading style' },
    });
    [
      ['0', 'Paragraph'],
      ['1', 'H1'],
      ['2', 'H2'],
      ['3', 'H3'],
      ['4', 'H4'],
    ].forEach(([val, text]) => {
      headingSelect.createEl('option', { value: val, text });
    });
    headingSelect.addEventListener('change', () => {
      const editor = this.getActiveEditor();
      if (!editor) return;
      const lvl = Number(headingSelect.value);
      const lineNum = editor.getCursor().line;
      const line = editor.getLine(lineNum).replace(/^#{1,6}\s+/, '');
      editor.setLine(lineNum, lvl > 0 ? `${'#'.repeat(lvl)} ${line}` : line);
      editor.focus();
    });

    addBtn('bold', 'B', 'Bold (Ctrl/Cmd + B)', (ed) => this.toggleWrap(ed, '**'));
    addBtn('italic', 'I', 'Italic (Ctrl/Cmd + I)', (ed) => this.toggleWrap(ed, '*'));
    addBtn('strike', 'S', 'Strikethrough', (ed) => this.toggleWrap(ed, '~~'));
    addBtn('highlight', 'H', 'Highlight (==text==)', (ed) => this.toggleWrap(ed, '=='));
    addBtn('code', '</>', 'Inline code', (ed) => this.toggleWrap(ed, '`'));
    addBtn('quote', '“”', 'Blockquote', (ed) => this.togglePrefix(ed, '> '));
    addBtn('bullet', '• List', 'Bulleted list', (ed) => this.togglePrefix(ed, '- '));
    addBtn('task', '☑', 'Checkbox task', (ed) => this.togglePrefix(ed, '- [ ] '));
    addBtn('link', 'Link', 'Insert link (Ctrl/Cmd + K)', (ed) => {
      const sel = ed.getSelection() || 'link text';
      ed.replaceSelection(`[${sel}](https://example.com)`);
    });

    // Color & Highlight Picker trigger
    const colorBtn = bar.createEl('button', {
      text: 'Color',
      cls: 'fct-tb-btn',
      attr: { type: 'button', title: 'Text color & highlight picker' },
    });
    colorBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.openColorPicker(colorBtn);
    });

    // Insert above editor content area (non-destructive workaround since Obsidian
    // has no official API to replace the built-in mobile/editor toolbar)
    const target = view.contentEl.querySelector('.cm-editor') ?? view.contentEl.firstChild;
    view.contentEl.insertBefore(bar, target);
    this.toolbarEl = bar;
    this.refreshToolbarStates();
  }

  private openColorPicker(anchor: HTMLElement): void {
    this.activePopover?.remove();
    const pop = document.createElement('div');
    pop.className = 'fct-color-popover';
    const rect = anchor.getBoundingClientRect();
    pop.style.top = `${rect.bottom + 6}px`;
    pop.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 220))}px`;

    const renderGroup = (title: string, colors: string[], kind: 'text' | 'bg') => {
      pop.createDiv({ text: title, cls: 'fct-pop-label' });
      const row = pop.createDiv({ cls: 'fct-swatches' });
      for (const hex of colors) {
        const sw = row.createEl('button', { cls: 'fct-swatch', attr: { type: 'button', title: hex } });
        sw.style.backgroundColor = hex;
        sw.addEventListener('mousedown', (e) => {
          e.preventDefault();
          const ed = this.getActiveEditor();
          if (ed) {
            const sel = ed.getSelection() || 'text';
            const wrapped =
              kind === 'text'
                ? `<span style="color:${hex}">${sel}</span>`
                : `<mark style="background-color:${hex}">${sel}</mark>`;
            ed.replaceSelection(wrapped);
            ed.focus();
          }
          pop.remove();
          this.activePopover = null;
        });
      }
    };

    renderGroup('Text color', TEXT_COLORS, 'text');
    renderGroup('Highlight', HIGHLIGHT_COLORS, 'bg');
    document.body.appendChild(pop);
    this.activePopover = pop;
  }

  private toggleWrap(editor: Editor, marker: string): void {
    const sel = editor.getSelection();
    if (sel.startsWith(marker) && sel.endsWith(marker) && sel.length >= marker.length * 2) {
      editor.replaceSelection(sel.slice(marker.length, sel.length - marker.length));
      return;
    }
    editor.replaceSelection(`${marker}${sel || 'text'}${marker}`);
  }

  private togglePrefix(editor: Editor, prefix: string): void {
    const lineNum = editor.getCursor().line;
    const line = editor.getLine(lineNum);
    editor.setLine(lineNum, line.startsWith(prefix) ? line.slice(prefix.length) : `${prefix}${line}`);
  }

  private refreshToolbarStates(): void {
    if (!this.toolbarEl) return;
    const editor = this.getActiveEditor();
    if (!editor) return;
    const line = editor.getLine(editor.getCursor().line);
    const sel = editor.getSelection();

    const setActive = (id: string, on: boolean) => {
      const btn = this.toolbarEl?.querySelector(`[data-fmt="${id}"]`);
      btn?.classList.toggle('is-active', on);
    };

    setActive('bold', sel.startsWith('**') && sel.endsWith('**'));
    setActive('italic', sel.startsWith('*') && sel.endsWith('*') && !sel.startsWith('**'));
    setActive('strike', sel.startsWith('~~') && sel.endsWith('~~'));
    setActive('highlight', sel.startsWith('==') && sel.endsWith('=='));
    setActive('code', sel.startsWith('`') && sel.endsWith('`'));
    setActive('quote', line.trimStart().startsWith('> '));
    setActive('task', /^\s*[-*+]\s+\[[ xX]\]\s/.test(line));
    setActive('bullet', /^\s*[-*+]\s/.test(line) && !/^\s*[-*+]\s+\[[ xX]\]\s/.test(line));

    const select = this.toolbarEl.querySelector('.fct-tb-select') as HTMLSelectElement | null;
    if (select) {
      const match = line.match(/^(#{1,4})\s/);
      select.value = match ? String(match[1].length) : '0';
    }
  }
}
