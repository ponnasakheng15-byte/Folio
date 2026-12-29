import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type SyntheticEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  BookPlus,
  Check,
  ChevronDown,
  Code2,
  Columns2,
  FilePlus2,
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  Sparkles,
  SpellCheck2,
} from 'lucide-react';
import type { EditorMode, Folder, Note, WikiAutocompleteMatch } from '../types/vault';
import type { LineWidthMode, SpellcheckMode } from '../types/settings';
import { countWords } from '../utils/markdown';
import {
  applyInlineColor,
  detectActiveFormats,
  indentMarkdownLines,
  insertCodeBlock,
  insertHorizontalRule,
  insertMarkdownLink,
  insertMarkdownTable,
  outdentMarkdownLines,
  setLineHeading,
  toggleInlineFormat,
  toggleLinePrefix,
  toggleUnderlineFormat,
  type ActiveFormats,
  type HeadingLevel,
  type ListPrefixKind,
  type TextEditResult,
} from '../utils/formatting';
import {
  applyWikiAutocomplete,
  getWikiAutocompleteAtCursor,
  normalizeTitle,
} from '../utils/vault';
import {
  ensureEnglishDictionaryLoaded,
  findIssueInSelection,
  findSpellingIssues,
  getAutoCorrectReplacement,
  getSpellDictionaryVersion,
  subscribeSpellDictionary,
} from '../utils/spellcheck';
import { buildHighlightedMarkdownHtml } from '../utils/markdownHighlight';
import { flattenFolderTree, getFolderPathLabel } from '../utils/folderTree';
import { BackToTopButton } from './BackToTopButton';
import { EditorContextMenu } from './EditorContextMenu';
import { FormattingToolbar } from './FormattingToolbar';
import { RichMarkdownEditor, type RichEditorHandle, type SpellPopoverAnchor } from './RichMarkdownEditor';

interface EditorPaneProps {
  note: Note | null;
  notes: Note[];
  folders: Folder[];
  editorMode: EditorMode;
  lineWidthMode: LineWidthMode;
  autoFormatCode: boolean;
  spellcheckMode: SpellcheckMode;
  syntaxHighlightEnabled?: boolean;
  customDictionary: string[];
  editorSplitRatio: number;
  onChangeSplitRatio: (ratio: number) => void;
  onChangeMode: (mode: EditorMode) => void;
  onUpdateTitle: (noteId: string, newTitle: string) => void;
  onUpdateContent: (noteId: string, newContent: string) => void;
  onMoveNoteToFolder: (noteId: string, folderId: string | null) => void;
  onCreateFolder: (name: string, parentId: string | null) => Folder;
  onAddCustomDictionaryWord: (word: string) => void;
  onOpenWikiLink: (title: string) => void;
  onSelectTag: (tag: string) => void;
  onSearchInSidebar?: (query: string) => void;
  onCreateNote: () => void;
  onNotify?: (message: string) => void;
}

export function EditorPane({
  note,
  notes,
  folders,
  editorMode,
  lineWidthMode,
  autoFormatCode,
  spellcheckMode,
  syntaxHighlightEnabled = true,
  customDictionary,
  editorSplitRatio,
  onChangeSplitRatio,
  onChangeMode,
  onUpdateTitle,
  onUpdateContent,
  onMoveNoteToFolder,
  onCreateFolder,
  onAddCustomDictionaryWord,
  onOpenWikiLink,
  onSelectTag,
  onSearchInSidebar,
  onCreateNote,
  onNotify,
}: EditorPaneProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const richEditorRef = useRef<RichEditorHandle>(null);
  const lastFocusedPaneRef = useRef<'markdown' | 'rich'>(editorMode === 'write' ? 'markdown' : 'rich');
  const backdropRef = useRef<HTMLDivElement>(null);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const breadcrumbRef = useRef<HTMLDivElement>(null);
  const folderTriggerRef = useRef<HTMLButtonElement>(null);
  const folderMenuRef = useRef<HTMLDivElement>(null);

  const [titleDraft, setTitleDraft] = useState(note?.title ?? '');
  const [contextMenu, setContextMenu] = useState<{
    open: boolean;
    x: number;
    y: number;
    selectedText: string;
    source: 'markdown' | 'rich';
  }>({ open: false, x: 0, y: 0, selectedText: '', source: 'rich' });
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [autocomplete, setAutocomplete] = useState<WikiAutocompleteMatch | null>(null);
  const [selectedSuggestionIdx, setSelectedSuggestionIdx] = useState(0);
  const [folderMenuOpen, setFolderMenuOpen] = useState(false);
  const [folderMenuPos, setFolderMenuPos] = useState<{ top: number; left: number }>({
    top: 48,
    left: 16,
  });
  const [newFolderDraft, setNewFolderDraft] = useState('');
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const writeWrapRef = useRef<HTMLDivElement>(null);
  const [headerCompact, setHeaderCompact] = useState(false);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [spellPopoverOpen, setSpellPopoverOpen] = useState(false);
  const [spellPopoverClosing, setSpellPopoverClosing] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(0);
  const [dictOptionFocused, setDictOptionFocused] = useState(false);
  const [spellPopoverPos, setSpellPopoverPos] = useState<{
    left: number;
    top: number;
    placement: 'above' | 'below';
  } | null>(null);
  const [renderedSpellIssue, setRenderedSpellIssue] = useState<ReturnType<typeof findIssueInSelection>>(null);
  const lastTriggerSourceRef = useRef<'typing' | 'pointer'>('typing');
  const spellSourceRef = useRef<'markdown' | 'rich'>('markdown');
  const spellCloseTimerRef = useRef<number | null>(null);
  const spellPopoverElRef = useRef<HTMLDivElement>(null);
  const [spellDictVersion, setSpellDictVersion] = useState(() => getSpellDictionaryVersion());
  const [richActiveFormats, setRichActiveFormats] = useState<ActiveFormats>({
    bold: false,
    italic: false,
    underline: false,
    strikethrough: false,
    highlight: false,
    inlineCode: false,
    codeBlock: false,
    blockquote: false,
    bulletList: false,
    orderedList: false,
    taskList: false,
    link: false,
    headingLevel: 0,
    hasTextColor: false,
    hasBgColor: false,
  });
  const [focusedPane, setFocusedPane] = useState<'markdown' | 'rich'>(
    editorMode === 'write' ? 'markdown' : 'rich'
  );

  useEffect(() => {
    const unsubscribe = subscribeSpellDictionary(() => {
      setSpellDictVersion(getSpellDictionaryVersion());
    });
    void ensureEnglishDictionaryLoaded();
    return () => {
      unsubscribe();
      if (spellCloseTimerRef.current !== null) {
        window.clearTimeout(spellCloseTimerRef.current);
      }
    };
  }, []);

  // Per-note undo/redo history stacks so toolbar & programmatic edits support Ctrl+Z / Ctrl+Y
  const historyRef = useRef<Map<string, { past: string[]; future: string[] }>>(new Map());

  const pushHistoryContent = useCallback(
    (noteId: string, previousContent: string, nextContent: string) => {
      if (previousContent === nextContent) return;
      let entry = historyRef.current.get(noteId);
      if (!entry) {
        if (historyRef.current.size >= 20) {
          const oldestKey = historyRef.current.keys().next().value;
          if (oldestKey) historyRef.current.delete(oldestKey);
        }
        entry = { past: [], future: [] };
        historyRef.current.set(noteId, entry);
      }
      if (entry.past[entry.past.length - 1] !== previousContent) {
        entry.past.push(previousContent);
        if (entry.past.length > 60) entry.past.shift();
      }
      entry.future = [];
      onUpdateContent(noteId, nextContent);
    },
    [onUpdateContent]
  );

  const performUndo = () => {
    if (!note) return;
    const entry = historyRef.current.get(note.id);
    if (!entry || entry.past.length === 0) return;
    const prev = entry.past.pop()!;
    entry.future.push(note.content);
    onUpdateContent(note.id, prev);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const performRedo = () => {
    if (!note) return;
    const entry = historyRef.current.get(note.id);
    if (!entry || entry.future.length === 0) return;
    const next = entry.future.pop()!;
    entry.past.push(note.content);
    onUpdateContent(note.id, next);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  // Defer and debounce heavy preview parsing, word count & spellchecking so typing stays instantaneous
  const rawContent = note?.content ?? '';
  const deferredContent = useDeferredValue(rawContent);
  const [debouncedSpellContent, setDebouncedSpellContent] = useState(rawContent);
  const debouncedSpellNoteIdRef = useRef<string | undefined>(note?.id);

  useEffect(() => {
    // Switching notes should update immediately without stale underlines from the previous note
    if (debouncedSpellNoteIdRef.current !== note?.id) {
      debouncedSpellNoteIdRef.current = note?.id;
      setDebouncedSpellContent(rawContent);
      return;
    }
    const timer = window.setTimeout(() => {
      if (!document.hidden) {
        setDebouncedSpellContent(rawContent);
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [rawContent, note?.id]);

  useEffect(() => {
    setTitleDraft(note?.title ?? '');
    setAutocomplete(null);
    setSelectedSuggestionIdx(0);
    setSpellPopoverOpen(false);
    setSpellPopoverClosing(false);
    setRenderedSpellIssue(null);
    setActiveSuggestionIdx(0);
    setDictOptionFocused(false);
    lastTriggerSourceRef.current = 'typing';
    setFolderMenuOpen(false);
  }, [note?.id, note?.title]);

  useLayoutEffect(() => {
    if (!folderMenuOpen) return;
    const trigger = folderTriggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuWidth = folderMenuRef.current?.offsetWidth || 248;
    const menuHeight = folderMenuRef.current?.offsetHeight || 260;
    const pad = 12;

    let left = rect.left;
    left = Math.max(pad, Math.min(left, window.innerWidth - menuWidth - pad));

    let top = rect.bottom + 6;
    if (top + menuHeight > window.innerHeight - pad) {
      top = Math.max(pad, rect.top - menuHeight - 6);
    }

    setFolderMenuPos({ top, left });
  }, [folderMenuOpen]);

  useEffect(() => {
    if (!folderMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (folderMenuRef.current?.contains(target)) return;
      if (folderTriggerRef.current?.contains(target)) return;
      if (breadcrumbRef.current?.contains(target)) return;
      setFolderMenuOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFolderMenuOpen(false);
    };
    const onResize = () => setFolderMenuOpen(false);
    const onScroll = (e: Event) => {
      // Allow scrolling inside the folder dropdown list itself
      if (folderMenuRef.current?.contains(e.target as Node)) return;
      setFolderMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onEsc as unknown as EventListener);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onEsc as unknown as EventListener);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [folderMenuOpen]);

  const existingTitles = useMemo(
    () => new Set(notes.map((n) => normalizeTitle(n.title))),
    [notes]
  );

  const currentFolder = useMemo(() => {
    if (!note?.folderId) return null;
    return folders.find((f) => f.id === note.folderId) ?? null;
  }, [folders, note?.folderId]);

  const flattenedFolders = useMemo(() => flattenFolderTree(folders), [folders]);

  const currentFolderPathLabel = useMemo(
    () => getFolderPathLabel(folders, note?.folderId ?? null),
    [folders, note?.folderId]
  );

  const wordCount = useMemo(() => countWords(debouncedSpellContent), [debouncedSpellContent]);

  // Smart Markdown-aware spellcheck issues (debounced during typing; recomputes once dictionary loads)
  const spellIssues = useMemo(
    () => findSpellingIssues(debouncedSpellContent, customDictionary),
    [debouncedSpellContent, customDictionary, spellDictVersion]
  );

  const customDictSet = useMemo(
    () => new Set(customDictionary.map((w) => w.toLowerCase())),
    [customDictionary]
  );

  const showLiveSpellcheckInBackdrop = rawContent === debouncedSpellContent;
  const editorBackdropHtml = useMemo(
    () =>
      buildHighlightedMarkdownHtml(deferredContent, {
        syntaxEnabled: syntaxHighlightEnabled,
        customDictionary: customDictSet,
        showSpellcheck: showLiveSpellcheckInBackdrop,
      }),
    [deferredContent, syntaxHighlightEnabled, customDictSet, spellDictVersion, showLiveSpellcheckInBackdrop]
  );

  const activeSpellIssue = useMemo(
    () => findIssueInSelection(spellIssues, selection.start, selection.end),
    [spellIssues, selection.start, selection.end]
  );

  const measureSpellPopoverAnchor = useCallback((charIndex: number) => {
    const textarea = textareaRef.current;
    const container = writeWrapRef.current;
    if (!textarea || !container) return null;

    const styles = window.getComputedStyle(textarea);
    const mirror = document.createElement('div');
    mirror.style.position = 'fixed';
    mirror.style.visibility = 'hidden';
    mirror.style.pointerEvents = 'none';
    mirror.style.top = '-9999px';
    mirror.style.left = '-9999px';
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.wordWrap = 'break-word';
    mirror.style.overflowWrap = 'break-word';
    mirror.style.boxSizing = styles.boxSizing;
    mirror.style.width = `${textarea.clientWidth}px`;
    mirror.style.fontFamily = styles.fontFamily;
    mirror.style.fontSize = styles.fontSize;
    mirror.style.fontWeight = styles.fontWeight;
    mirror.style.fontStyle = styles.fontStyle;
    mirror.style.lineHeight = styles.lineHeight;
    mirror.style.letterSpacing = styles.letterSpacing;
    mirror.style.paddingTop = styles.paddingTop;
    mirror.style.paddingRight = styles.paddingRight;
    mirror.style.paddingBottom = styles.paddingBottom;
    mirror.style.paddingLeft = styles.paddingLeft;
    mirror.style.borderWidth = styles.borderWidth;

    const clamped = Math.max(0, Math.min(textarea.value.length, charIndex));
    mirror.textContent = textarea.value.slice(0, clamped);
    const marker = document.createElement('span');
    marker.textContent = textarea.value.slice(clamped, clamped + 1) || '\u200b';
    mirror.appendChild(marker);
    document.body.appendChild(mirror);

    const mirrorRect = mirror.getBoundingClientRect();
    const markerRect = marker.getBoundingClientRect();
    const offsetLeft = markerRect.left - mirrorRect.left;
    const offsetTop = markerRect.top - mirrorRect.top - textarea.scrollTop;
    const lineHeight = markerRect.height || parseFloat(styles.lineHeight) || 22;
    document.body.removeChild(mirror);

    const textareaRect = textarea.getBoundingClientRect();
    const viewportX = textareaRect.left + offsetLeft;
    const wordTop = textareaRect.top + offsetTop;
    const wordBottom = wordTop + lineHeight;
    const estimatedPopoverHeight = spellPopoverElRef.current?.offsetHeight || 58;
    const gap = 6;
    const fitsBelow = wordBottom + gap + estimatedPopoverHeight <= window.innerHeight - 16;
    const placement: 'above' | 'below' = fitsBelow ? 'below' : 'above';
    const clampedLeft = Math.max(12, Math.min(viewportX, Math.max(12, window.innerWidth - 380)));
    const top = placement === 'below' ? wordBottom + gap : Math.max(16, wordTop - gap);

    return { left: clampedLeft, top, placement };
  }, []);

  const dismissSpellPopover = useCallback((immediate = false) => {
    if (spellCloseTimerRef.current !== null) {
      window.clearTimeout(spellCloseTimerRef.current);
      spellCloseTimerRef.current = null;
    }
    if (immediate) {
      setSpellPopoverOpen(false);
      setSpellPopoverClosing(false);
      setRenderedSpellIssue(null);
      setSpellPopoverPos(null);
      setActiveSuggestionIdx(0);
      setDictOptionFocused(false);
      return;
    }
    setSpellPopoverOpen((wasOpen) => {
      if (!wasOpen) return false;
      setSpellPopoverClosing(true);
      spellCloseTimerRef.current = window.setTimeout(() => {
        setSpellPopoverClosing(false);
        setRenderedSpellIssue(null);
        setSpellPopoverPos(null);
        setActiveSuggestionIdx(0);
        setDictOptionFocused(false);
        spellCloseTimerRef.current = null;
      }, 140);
      return false;
    });
  }, []);

  const openSpellPopoverFor = useCallback(
    (
      issue: NonNullable<ReturnType<typeof findIssueInSelection>>,
      overrideAnchor?: SpellPopoverAnchor,
      source: 'markdown' | 'rich' = 'markdown'
    ) => {
      if (spellCloseTimerRef.current !== null) {
        window.clearTimeout(spellCloseTimerRef.current);
        spellCloseTimerRef.current = null;
      }
      const pos = overrideAnchor ?? measureSpellPopoverAnchor(issue.start);
      if (!pos) return;
      spellSourceRef.current = source;
      setRenderedSpellIssue(issue);
      setSpellPopoverPos(pos);
      setActiveSuggestionIdx(0);
      setDictOptionFocused(issue.suggestions.length === 0);
      setSpellPopoverClosing(false);
      setSpellPopoverOpen(true);
    },
    [measureSpellPopoverAnchor]
  );

  // Keep popover anchored while visible in Markdown mode
  useLayoutEffect(() => {
    if (!spellPopoverOpen) return;
    if (spellSourceRef.current !== 'markdown') return;
    if (editorMode === 'preview') {
      dismissSpellPopover(true);
      return;
    }
    const targetIssue = activeSpellIssue ?? renderedSpellIssue;
    if (!targetIssue) return;
    const anchor = measureSpellPopoverAnchor(targetIssue.start);
    if (anchor) setSpellPopoverPos(anchor);
  }, [activeSpellIssue, dismissSpellPopover, editorMode, measureSpellPopoverAnchor, renderedSpellIssue, spellPopoverOpen]);

  useEffect(() => {
    const onSelectionChange = () => {
      const el = textareaRef.current;
      if (!el || document.activeElement !== el) return;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      setSelection((prev) =>
        prev.start === start && prev.end === end ? prev : { start, end }
      );
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, []);

  const suggestions = useMemo(() => {
    if (!autocomplete || !note) return [];
    const q = autocomplete.query.trim().toLowerCase();
    const matches = notes
      .filter((n) => n.id !== note.id && (!q || n.title.toLowerCase().includes(q)))
      .sort((a, b) => {
        const aStarts = q && a.title.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = q && b.title.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.title.localeCompare(b.title);
      })
      .slice(0, 8)
      .map((n) => ({ title: n.title, isNew: false }));

    const trimmedQuery = autocomplete.query.trim();
    if (trimmedQuery && !existingTitles.has(normalizeTitle(trimmedQuery))) {
      matches.push({ title: trimmedQuery, isNew: true });
    }
    return matches;
  }, [autocomplete, note, notes, existingTitles]);

  useEffect(() => {
    setSelectedSuggestionIdx(0);
  }, [autocomplete?.query]);

  const markdownActiveFormats = useMemo(
    () => detectActiveFormats(note?.content ?? '', selection.start, selection.end),
    [note?.content, selection.start, selection.end]
  );

  const isTargetingRich =
    editorMode === 'preview' || (editorMode === 'split' && focusedPane === 'rich');

  const activeFormats = isTargetingRich ? richActiveFormats : markdownActiveFormats;

  const syncAutocomplete = (content: string, start: number, end = start) => {
    setSelection({ start, end });
    const match = getWikiAutocompleteAtCursor(content, start);
    setAutocomplete(match);
  };

  const commitTitle = () => {
    if (!note) return;
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(note.title);
      return;
    }
    if (trimmed !== note.title) {
      onUpdateTitle(note.id, trimmed);
    }
  };

  const insertSuggestion = (targetTitle: string) => {
    if (!note || !autocomplete) return;
    const { content: updated, cursorPosition } = applyWikiAutocomplete(
      note.content,
      autocomplete,
      targetTitle
    );
    pushHistoryContent(note.id, note.content, updated);
    setAutocomplete(null);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(cursorPosition, cursorPosition);
      }
    });
  };

  const applySpellReplacement = (replacement: string) => {
    const targetIssue = renderedSpellIssue ?? activeSpellIssue;
    if (!note || !targetIssue) return;
    if (spellSourceRef.current === 'rich' && richEditorRef.current) {
      richEditorRef.current.replaceActiveSpellIssue(replacement);
      lastTriggerSourceRef.current = 'typing';
      dismissSpellPopover(true);
      return;
    }
    const updated =
      note.content.slice(0, targetIssue.start) +
      replacement +
      note.content.slice(targetIssue.end);
    const cursorPos = targetIssue.start + replacement.length;
    lastTriggerSourceRef.current = 'typing';
    pushHistoryContent(note.id, note.content, updated);
    dismissSpellPopover(true);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(cursorPos, cursorPos);
        syncAutocomplete(updated, cursorPos, cursorPos);
      }
    });
  };

  const handleRichSpellPopoverKeyDown = (e: KeyboardEvent<HTMLDivElement>): boolean => {
    const currentIssue = renderedSpellIssue;
    if (!spellPopoverOpen || !currentIssue) return false;
    const shownSuggestions = currentIssue.suggestions.slice(0, 5);
    if (e.key === 'Escape') {
      e.preventDefault();
      dismissSpellPopover();
      return true;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (shownSuggestions.length > 0) {
        setDictOptionFocused(false);
        setActiveSuggestionIdx((prev) => (prev + 1) % shownSuggestions.length);
      } else {
        setDictOptionFocused(true);
      }
      return true;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (shownSuggestions.length > 0) {
        setDictOptionFocused(false);
        setActiveSuggestionIdx((prev) => (prev - 1 + shownSuggestions.length) % shownSuggestions.length);
      } else {
        setDictOptionFocused(true);
      }
      return true;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setDictOptionFocused(true);
      return true;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (shownSuggestions.length > 0) {
        setDictOptionFocused(false);
      }
      return true;
    }
    if (e.key === 'Tab' || e.key === 'Enter') {
      e.preventDefault();
      if (dictOptionFocused || shownSuggestions.length === 0) {
        onAddCustomDictionaryWord(currentIssue.word);
        lastTriggerSourceRef.current = 'typing';
        dismissSpellPopover();
      } else {
        const chosen = shownSuggestions[activeSuggestionIdx] ?? shownSuggestions[0];
        if (chosen) applySpellReplacement(chosen);
      }
      return true;
    }
    return false;
  };

  const handleEditorKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (autocomplete && suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedSuggestionIdx((prev) => (prev + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedSuggestionIdx((prev) => (prev - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const chosen = suggestions[selectedSuggestionIdx] ?? suggestions[0];
        if (chosen) insertSuggestion(chosen.title);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setAutocomplete(null);
        return;
      }
    }

    // Spell suggestion popover keyboard navigation when visible
    const currentIssue = renderedSpellIssue ?? activeSpellIssue;
    if (spellPopoverOpen && currentIssue) {
      const shownSuggestions = currentIssue.suggestions.slice(0, 5);
      if (e.key === 'Escape') {
        e.preventDefault();
        dismissSpellPopover();
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (shownSuggestions.length > 0) {
          setDictOptionFocused(false);
          setActiveSuggestionIdx((prev) => (prev + 1) % shownSuggestions.length);
        } else {
          setDictOptionFocused(true);
        }
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (shownSuggestions.length > 0) {
          setDictOptionFocused(false);
          setActiveSuggestionIdx((prev) => (prev - 1 + shownSuggestions.length) % shownSuggestions.length);
        } else {
          setDictOptionFocused(true);
        }
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setDictOptionFocused(true);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (shownSuggestions.length > 0) {
          setDictOptionFocused(false);
        }
        return;
      }
      if (e.key === 'Tab' || e.key === 'Enter') {
        e.preventDefault();
        if (dictOptionFocused || shownSuggestions.length === 0) {
          onAddCustomDictionaryWord(currentIssue.word);
          lastTriggerSourceRef.current = 'typing';
          dismissSpellPopover();
        } else {
          const chosen = shownSuggestions[activeSuggestionIdx] ?? shownSuggestions[0];
          if (chosen) applySpellReplacement(chosen);
        }
        return;
      }
    }

    // Typing / editing keys suppress popover immediately while keeping wavy underlines
    const isModifierShortcut = e.metaKey || e.ctrlKey || e.altKey;
    if (
      !isModifierShortcut &&
      (e.key === 'Backspace' ||
        e.key === 'Delete' ||
        e.key === 'Enter' ||
        e.key === ' ' ||
        e.key.length === 1)
    ) {
      lastTriggerSourceRef.current = 'typing';
      if (spellPopoverOpen) {
        dismissSpellPopover();
      }
    }

    // Optional Auto-Correct Common Typos on Spacebar
    if (note && spellcheckMode === 'autocorrect' && e.key === ' ') {
      const el = e.currentTarget;
      const pos = el.selectionStart;
      if (pos === el.selectionEnd && pos > 1) {
        const before = note.content.slice(0, pos);
        const wordMatch = before.match(/(?:^|[\s([{"'])([a-zA-Z]{2,24})$/);
        if (wordMatch) {
          const word = wordMatch[1];
          const replacement = getAutoCorrectReplacement(word, customDictionary);
          // Skip inside inline code or wiki-links
          const recentBackticks = (before.match(/`/g) ?? []).length % 2 === 1;
          const insideWiki = before.lastIndexOf('[[') > before.lastIndexOf(']]');
          if (replacement && !recentBackticks && !insideWiki) {
            e.preventDefault();
            const start = pos - word.length;
            const updated = `${note.content.slice(0, start)}${replacement} ${note.content.slice(pos)}`;
            const nextCursor = start + replacement.length + 1;
            pushHistoryContent(note.id, note.content, updated);
            requestAnimationFrame(() => {
              el.setSelectionRange(nextCursor, nextCursor);
              syncAutocomplete(updated, nextCursor, nextCursor);
            });
            return;
          }
        }
      }
    }

    // Editor-local formatting & undo/redo shortcuts
    if (note && (e.metaKey || e.ctrlKey)) {
      const lower = e.key.toLowerCase();
      if (lower === 'z' && !e.shiftKey) {
        e.preventDefault();
        performUndo();
        return;
      }
      if ((lower === 'y' && !e.shiftKey) || (lower === 'z' && e.shiftKey)) {
        e.preventDefault();
        performRedo();
        return;
      }
      if (lower === '.' && activeSpellIssue) {
        e.preventDefault();
        lastTriggerSourceRef.current = 'pointer';
        openSpellPopoverFor(activeSpellIssue);
        return;
      }
      if (lower === 'b' && !e.shiftKey) {
        e.preventDefault();
        handleToggleInline('**', 'bold text');
        return;
      }
      if (lower === 'i' && !e.shiftKey) {
        e.preventDefault();
        handleToggleInline('*', 'italic text');
        return;
      }
      if (lower === 'u' && !e.shiftKey) {
        e.preventDefault();
        handleToggleUnderline();
        return;
      }
      if (lower === 'x' && e.shiftKey) {
        e.preventDefault();
        handleToggleInline('~~', 'strikethrough');
        return;
      }
      if (lower === 'h' && e.shiftKey) {
        e.preventDefault();
        handleToggleInline('==', 'highlighted text');
        return;
      }
      if (lower === 'k' && !e.shiftKey) {
        e.preventDefault();
        handleInsertLink();
        return;
      }
      if (e.key === '`' && !e.shiftKey) {
        e.preventDefault();
        handleToggleInline('`', 'code');
        return;
      }
    }

    if (e.altKey && e.key === 'Enter' && activeSpellIssue) {
      e.preventDefault();
      lastTriggerSourceRef.current = 'pointer';
      openSpellPopoverFor(activeSpellIssue);
      return;
    }

    if (e.key === 'Tab' && note) {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const result = e.shiftKey
        ? outdentMarkdownLines(note.content, start, end)
        : indentMarkdownLines(note.content, start, end);
      if (result.content !== note.content) {
        pushHistoryContent(note.id, note.content, result.content);
        requestAnimationFrame(() => {
          el.focus();
          el.setSelectionRange(result.selectionStart, result.selectionEnd);
          syncAutocomplete(result.content, result.selectionStart, result.selectionEnd);
        });
      }
    }
  };

  const commitEditResult = (result: TextEditResult) => {
    if (!note) return;
    pushHistoryContent(note.id, note.content, result.content);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(result.selectionStart, result.selectionEnd);
      syncAutocomplete(result.content, result.selectionStart, result.selectionEnd);
    });
  };

  const getSelectionRange = () => {
    const el = textareaRef.current;
    return {
      start: el ? el.selectionStart : selection.start,
      end: el ? el.selectionEnd : selection.end,
    };
  };

  const handleToggleInline = (marker: string, fallback: string) => {
    if (!note) return;
    if (isTargetingRich && richEditorRef.current) {
      richEditorRef.current.toggleInline(marker, fallback);
      return;
    }
    const { start, end } = getSelectionRange();
    commitEditResult(toggleInlineFormat(note.content, start, end, marker, fallback));
  };

  const handleToggleUnderline = () => {
    if (!note) return;
    if (isTargetingRich && richEditorRef.current) {
      richEditorRef.current.toggleUnderline();
      return;
    }
    const { start, end } = getSelectionRange();
    commitEditResult(toggleUnderlineFormat(note.content, start, end));
  };

  const handleSetHeading = (level: HeadingLevel) => {
    if (!note) return;
    if (isTargetingRich && richEditorRef.current) {
      richEditorRef.current.setHeading(level);
      return;
    }
    const { start, end } = getSelectionRange();
    commitEditResult(setLineHeading(note.content, start, end, level));
  };

  const handleToggleList = (kind: ListPrefixKind) => {
    if (!note) return;
    if (isTargetingRich && richEditorRef.current) {
      richEditorRef.current.toggleList(kind);
      return;
    }
    const { start, end } = getSelectionRange();
    commitEditResult(toggleLinePrefix(note.content, start, end, kind));
  };

  const handleInsertCodeBlock = () => {
    if (!note) return;
    if (isTargetingRich && richEditorRef.current) {
      richEditorRef.current.insertCodeBlock();
      return;
    }
    const { start, end } = getSelectionRange();
    commitEditResult(insertCodeBlock(note.content, start, end));
  };

  const handleInsertLink = () => {
    if (!note) return;
    if (isTargetingRich && richEditorRef.current) {
      richEditorRef.current.insertLink();
      return;
    }
    const { start, end } = getSelectionRange();
    commitEditResult(insertMarkdownLink(note.content, start, end));
  };

  const handleInsertWikiLink = () => {
    if (!note) return;
    if (isTargetingRich && richEditorRef.current) {
      richEditorRef.current.insertWikiLink();
      return;
    }
    const { start, end } = getSelectionRange();
    const updated = `${note.content.slice(0, start)}[[${note.content.slice(start, end)}${note.content.slice(end)}`;
    const nextPos = start + 2;
    commitEditResult({ content: updated, selectionStart: nextPos, selectionEnd: nextPos });
  };

  const handleInsertTable = () => {
    if (!note) return;
    if (isTargetingRich && richEditorRef.current) {
      richEditorRef.current.insertTable();
      return;
    }
    const { start, end } = getSelectionRange();
    commitEditResult(insertMarkdownTable(note.content, start, end));
  };

  const handleInsertRule = () => {
    if (!note) return;
    if (isTargetingRich && richEditorRef.current) {
      richEditorRef.current.insertRule();
      return;
    }
    const { start, end } = getSelectionRange();
    commitEditResult(insertHorizontalRule(note.content, start, end));
  };

  const handleContextSelectAll = () => {
    if (contextMenu.source === 'rich' && richEditorRef.current) {
      richEditorRef.current.selectAll();
      return;
    }
    const el = textareaRef.current;
    if (el) {
      el.focus();
      el.select();
    }
  };

  const handleContextCut = async () => {
    const selected = contextMenu.selectedText;
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(selected);
    } catch {
      // Fallback to execCommand below
    }
    try {
      document.execCommand('cut');
    } catch {
      if (contextMenu.source === 'markdown' && note) {
        const el = textareaRef.current;
        if (el) {
          const s = el.selectionStart;
          const e = el.selectionEnd;
          commitEditResult({
            content: note.content.slice(0, s) + note.content.slice(e),
            selectionStart: s,
            selectionEnd: s,
          });
        }
      }
    }
  };

  const handleContextCopy = async () => {
    const selected = contextMenu.selectedText;
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(selected);
    } catch {
      try {
        document.execCommand('copy');
      } catch {
        onNotify?.('Unable to access clipboard.');
      }
    }
  };

  const handleContextPaste = async (plainOnly = false) => {
    if (contextMenu.source === 'rich' && richEditorRef.current) {
      richEditorRef.current.focus();
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          richEditorRef.current.insertPlainText(text);
        }
      } catch {
        try {
          document.execCommand('paste');
        } catch {
          onNotify?.(
            plainOnly
              ? 'Use Ctrl+Shift+V to paste as plain text.'
              : 'Use Ctrl+V to paste from clipboard.'
          );
        }
      }
      return;
    }
    const el = textareaRef.current;
    if (!el || !note) return;
    el.focus();
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        const s = el.selectionStart;
        const e = el.selectionEnd;
        const updated = `${note.content.slice(0, s)}${text}${note.content.slice(e)}`;
        commitEditResult({
          content: updated,
          selectionStart: s + text.length,
          selectionEnd: s + text.length,
        });
      }
    } catch {
      try {
        document.execCommand('paste');
      } catch {
        onNotify?.(
          plainOnly
            ? 'Use Ctrl+Shift+V to paste as plain text.'
            : 'Use Ctrl+V to paste from clipboard.'
        );
      }
    }
  };

  const handleApplyColor = (kind: 'text' | 'highlight', hexColor: string | null) => {
    if (!note) return;
    if (isTargetingRich && richEditorRef.current) {
      richEditorRef.current.applyColor(kind, hexColor);
      return;
    }
    const { start, end } = getSelectionRange();
    commitEditResult(applyInlineColor(note.content, start, end, kind, hexColor));
  };

  const handleRichContentChange = useCallback(
    (nextMarkdown: string) => {
      if (!note) return;
      pushHistoryContent(note.id, note.content, nextMarkdown);
    },
    [note, pushHistoryContent]
  );

  const handleCursorEvent = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    if (!note) return;
    const target = e.currentTarget;
    syncAutocomplete(note.content, target.selectionStart, target.selectionEnd);
  };

  const handlePointerSpellTrigger = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    if (!note) return;
    const target = e.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    lastTriggerSourceRef.current = 'pointer';
    syncAutocomplete(note.content, start, end);
    const issue = findIssueInSelection(spellIssues, start, end);
    if (issue) {
      openSpellPopoverFor(issue);
    } else if (spellPopoverOpen) {
      dismissSpellPopover();
    }
  };

  const handleSplitDividerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingSplit(true);
    const startRect = splitContainerRef.current?.getBoundingClientRect();
    if (!startRect) return;

    const onMove = (ev: PointerEvent) => {
      const ratio = (ev.clientX - startRect.left) / startRect.width;
      const minRatio = Math.min(0.38, 220 / Math.max(startRect.width, 440));
      onChangeSplitRatio(Math.max(minRatio, Math.min(1 - minRatio, ratio)));
    };
    const onUp = () => {
      setIsDraggingSplit(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleCreateFolderAndMove = () => {
    if (!note) return;
    const name = newFolderDraft.trim();
    if (!name) return;
    const created = onCreateFolder(name, null);
    onMoveNoteToFolder(note.id, created.id);
    setNewFolderDraft('');
    setFolderMenuOpen(false);
    onNotify?.(`Moved "${note.title}" to "${created.name}"`);
  };

  if (!note) {
    return (
      <div className="flex h-full flex-1 flex-col items-center justify-center px-6 text-center bg-[var(--bg-canvas)]">
        <FileText className="mb-3 h-10 w-10 text-[var(--text-faint)]" />
        <h2 className="text-lg font-medium text-[var(--text-heading)]">No note selected</h2>
        <p className="mt-1.5 max-w-sm text-sm text-[var(--text-muted)]">
          Pick a note from the file explorer or create a new Markdown note to start writing.
        </p>
        <button
          type="button"
          onClick={onCreateNote}
          className="mt-5 inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] transition-colors duration-150 hover:bg-[var(--accent-hover)]"
        >
          <FilePlus2 className="h-4 w-4" />
          <span>New Note</span>
        </button>
      </div>
    );
  }

  return (
    <div className="@container flex h-full min-h-0 min-w-0 flex-1 flex-col bg-[var(--bg-canvas)]">
      {/* Sub-Header: Clickable Folder Breadcrumb + Mode Toggle + Word Count (compacts smoothly on scroll) */}
      <div
        className={`compact-header surface-header flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 sm:px-5 ${
          headerCompact ? 'h-8' : 'h-10'
        }`}
      >
        {/* Clickable Folder Breadcrumb */}
        <div ref={breadcrumbRef} className="relative flex min-w-0 flex-1 items-center gap-1.5 text-xs">
          <button
            ref={folderTriggerRef}
            type="button"
            onClick={() => setFolderMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={folderMenuOpen}
            title="Click to move this note to another folder"
            className="motion-press inline-flex max-w-[240px] shrink-0 items-center gap-1.5 rounded-md border border-transparent px-1.5 py-0.5 text-[var(--text-muted)] hover:border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
          >
            <FolderIcon
              className="h-3.5 w-3.5 shrink-0"
              style={currentFolder?.color ? { color: currentFolder.color } : undefined}
            />
            <span className="truncate">{currentFolderPathLabel}</span>
            <ChevronDown className="h-3 w-3 shrink-0 opacity-65" />
          </button>
          <span aria-hidden="true" className="text-[var(--text-faint)]">
            /
          </span>
          <span className="truncate font-medium text-[var(--text-heading)]">{note.title}</span>

          {folderMenuOpen &&
            createPortal(
              <div
                ref={folderMenuRef}
                role="menu"
                aria-label="Move note to folder"
                style={{ top: folderMenuPos.top, left: folderMenuPos.left }}
                className="animate-popover surface-popover fixed z-[9999] w-[248px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 shadow-2xl shadow-black/50"
              >
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Move note to folder
                </div>
                <div className="max-h-60 overflow-y-auto space-y-0.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onMoveNoteToFolder(note.id, null);
                      setFolderMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                      note.folderId === null
                        ? 'bg-[var(--accent-soft)] text-[var(--text-heading)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
                    }`}
                  >
                    <span className="truncate">No Folder (Root)</span>
                    {note.folderId === null && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                    )}
                  </button>
                  {flattenedFolders.map(({ folder, depth, pathLabel }) => {
                    const active = note.folderId === folder.id;
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        role="menuitem"
                        title={pathLabel}
                        onClick={() => {
                          onMoveNoteToFolder(note.id, folder.id);
                          setFolderMenuOpen(false);
                        }}
                        style={{ paddingLeft: `${8 + depth * 14}px` }}
                        className={`flex w-full items-center justify-between gap-2 rounded-md pr-2 py-1.5 text-left text-xs transition-colors ${
                          active
                            ? 'bg-[var(--accent-soft)] text-[var(--text-heading)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: folder.color || '#71717a' }}
                          />
                          <span className="truncate">{depth > 0 ? pathLabel : folder.name}</span>
                        </span>
                        {active && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="my-2 border-t border-[var(--border-subtle)]" />
                <div className="flex items-center gap-1.5 px-0.5">
                  <FolderPlus className="h-3.5 w-3.5 shrink-0 text-[var(--text-faint)]" />
                  <input
                    type="text"
                    value={newFolderDraft}
                    onChange={(e) => setNewFolderDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleCreateFolderAndMove();
                      }
                    }}
                    placeholder="New folder…"
                    className="min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-heading)] focus:border-[var(--border-strong)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCreateFolderAndMove}
                    className="rounded-md bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                  >
                    Move
                  </button>
                </div>
              </div>,
              document.body
            )}
        </div>

        {/* Mode Segmented Control & Word Count */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden font-mono text-[11px] text-[var(--text-faint)] tabular-nums whitespace-nowrap @md:inline">
            {wordCount} {wordCount === 1 ? 'word' : 'words'}
          </span>

          <div
            role="group"
            aria-label="Editor view mode"
            className="flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5"
          >
            <button
              type="button"
              onClick={() => {
                lastFocusedPaneRef.current = 'markdown';
                setFocusedPane('markdown');
                onChangeMode('write');
              }}
              aria-label="Markdown mode"
              aria-pressed={editorMode === 'write'}
              title="Raw Markdown mode"
              className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                editorMode === 'write'
                  ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
              }`}
            >
              <Code2 className="h-3 w-3" />
              <span className="hidden @lg:inline">Markdown</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('split')}
              aria-label="Split mode"
              aria-pressed={editorMode === 'split'}
              title="Split Markdown & Visual mode"
              className={`hidden items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors @sm:flex whitespace-nowrap ${
                editorMode === 'split'
                  ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
              }`}
            >
              <Columns2 className="h-3 w-3" />
              <span className="hidden @lg:inline">Split</span>
            </button>
            <button
              type="button"
              onClick={() => {
                lastFocusedPaneRef.current = 'rich';
                setFocusedPane('rich');
                onChangeMode('preview');
              }}
              aria-label="Visual mode"
              aria-pressed={editorMode === 'preview'}
              title="Visual editor mode"
              className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                editorMode === 'preview'
                  ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span className="hidden @lg:inline">Visual</span>
            </button>
          </div>
        </div>
      </div>

      {/* Note Title (centered to match readable column default) */}
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            if (editorMode === 'preview') richEditorRef.current?.focus();
            else textareaRef.current?.focus();
          }
        }}
        className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-6 py-2 sm:px-8"
      >
        <div
          style={{
            maxWidth:
              editorMode !== 'split' && lineWidthMode === 'readable'
                ? 'var(--editor-max-width)'
                : '100%',
          }}
          className="mx-auto flex w-full items-center justify-between gap-3"
        >
          <input
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
                if (editorMode === 'preview') {
                  richEditorRef.current?.focus();
                } else {
                  textareaRef.current?.focus();
                }
              }
            }}
            placeholder="Note title"
            aria-label="Note title"
            className="min-w-0 flex-1 bg-transparent text-lg font-semibold tracking-tight text-[var(--text-heading)] placeholder:text-[var(--text-faint)] focus:outline-none"
          />
        </div>
      </div>

      {/* Visual Formatting Toolbar — full-width, connected to both Rich and Markdown modes */}
      <FormattingToolbar
        active={activeFormats}
        onToggleInline={handleToggleInline}
        onToggleUnderline={handleToggleUnderline}
        onSetHeading={handleSetHeading}
        onToggleList={handleToggleList}
        onInsertCodeBlock={handleInsertCodeBlock}
        onInsertLink={handleInsertLink}
        onInsertWikiLink={handleInsertWikiLink}
        onInsertRule={handleInsertRule}
        onApplyColor={handleApplyColor}
      />

      {/* Editor / Preview Split Body */}
      <div ref={splitContainerRef} className="flex min-h-0 flex-1 overflow-hidden">
        {editorMode !== 'preview' && (
          <div
            ref={writeWrapRef}
            style={
              editorMode === 'split'
                ? { width: `${editorSplitRatio * 100}%`, minWidth: 200 }
                : undefined
            }
            className={`relative flex min-h-0 flex-col ${
              editorMode === 'split' ? 'shrink-0' : 'w-full'
            }`}
          >
            <div
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  textareaRef.current?.focus();
                }
              }}
              className="relative flex min-h-0 flex-1 cursor-default justify-center overflow-hidden bg-[var(--bg-canvas)] px-6 sm:px-8"
            >
              <div
                style={{
                  maxWidth:
                    editorMode === 'write' && lineWidthMode === 'readable'
                      ? 'var(--editor-max-width)'
                      : '100%',
                }}
                className="relative mx-auto h-full w-full flex-1"
              >
                {/* Synchronized Markdown Syntax + Spellcheck Overlay Layer */}
                <div
                  ref={backdropRef}
                  aria-hidden="true"
                  className={`editor-input pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words py-6 ${
                    syntaxHighlightEnabled ? 'text-[var(--text-primary)]' : 'text-transparent'
                  }`}
                  dangerouslySetInnerHTML={{ __html: editorBackdropHtml }}
                />

                <textarea
                  ref={textareaRef}
                  value={note.content}
                  onChange={(e) => {
                    lastTriggerSourceRef.current = 'typing';
                    if (spellPopoverOpen) dismissSpellPopover();
                    pushHistoryContent(note.id, note.content, e.target.value);
                    syncAutocomplete(e.target.value, e.target.selectionStart, e.target.selectionEnd);
                  }}
                  onScroll={(e) => {
                    if (backdropRef.current) {
                      backdropRef.current.scrollTop = e.currentTarget.scrollTop;
                      backdropRef.current.scrollLeft = e.currentTarget.scrollLeft;
                    }
                    const nextCompact = e.currentTarget.scrollTop > 48;
                    if (nextCompact !== headerCompact) setHeaderCompact(nextCompact);
                    if (spellPopoverOpen && (renderedSpellIssue ?? activeSpellIssue)) {
                      setSpellPopoverPos(
                        measureSpellPopoverAnchor((renderedSpellIssue ?? activeSpellIssue)!.start)
                      );
                    }
                  }}
                  onFocus={() => {
                    lastFocusedPaneRef.current = 'markdown';
                    setFocusedPane('markdown');
                  }}
                  onSelect={handleCursorEvent}
                  onMouseUp={handlePointerSpellTrigger}
                  onDoubleClick={handlePointerSpellTrigger}
                  onClick={handlePointerSpellTrigger}
                  onBlur={() => {
                    if (spellPopoverOpen) dismissSpellPopover();
                  }}
                  onKeyUp={(e) => {
                    if (['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
                      return;
                    }
                    handleCursorEvent(e);
                  }}
                  onKeyDown={handleEditorKeyDown}
                  onContextMenu={(e: ReactMouseEvent<HTMLTextAreaElement>) => {
                    e.preventDefault();
                    lastFocusedPaneRef.current = 'markdown';
                    setFocusedPane('markdown');
                    const el = e.currentTarget;
                    const selectedText = el.value.slice(el.selectionStart, el.selectionEnd);
                    setContextMenu({
                      open: true,
                      x: e.clientX,
                      y: e.clientY,
                      selectedText,
                      source: 'markdown',
                    });
                  }}
                  spellCheck={false}
                  autoCorrect="off"
                  placeholder="Write Markdown here... Type [[ to link a note or # for tags."
                  aria-label="Markdown editor"
                  className={`editor-input hw-accel-layer relative z-10 h-full w-full cursor-text resize-none bg-transparent py-6 placeholder:text-[var(--text-faint)] focus:outline-none ${
                    syntaxHighlightEnabled
                      ? 'text-transparent caret-[var(--text-heading)] selection:bg-[var(--accent)]/25'
                      : 'text-[var(--text-primary)]'
                  }`}
                />
              </div>
              <BackToTopButton scrollRef={textareaRef} />
            </div>

            {/* Wiki-link Autocomplete Dropdown */}
            {autocomplete && suggestions.length > 0 && (
              <div
                role="listbox"
                aria-label="Link to note"
                className="animate-modal surface-popover absolute bottom-4 left-5 z-30 w-72 max-w-[calc(100%-2.5rem)] overflow-hidden rounded-lg border border-[var(--border-strong)] shadow-xl shadow-black/45 sm:left-7"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
                  <span>Link to note</span>
                  <span className="font-mono">Enter</span>
                </div>
                <div className="max-h-56 overflow-y-auto p-1">
                  {suggestions.map((suggestion, idx) => {
                    const active = idx === selectedSuggestionIdx;
                    return (
                      <button
                        key={`${suggestion.title}-${suggestion.isNew ? 'new' : 'existing'}`}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          insertSuggestion(suggestion.title);
                        }}
                        onMouseEnter={() => setSelectedSuggestionIdx(idx)}
                        className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors duration-100 ${
                          active
                            ? 'bg-[var(--accent-soft)] text-[var(--text-heading)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <span className="truncate">{suggestion.title}</span>
                        {suggestion.isNew && (
                          <span className="shrink-0 font-mono text-[11px] text-[var(--accent-text)]">
                            create
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Draggable Split Divider */}
        {editorMode === 'split' && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize editor and preview panes"
            data-dragging={isDraggingSplit}
            onPointerDown={handleSplitDividerDown}
            className="resize-handle hidden w-[5px] bg-[var(--border-subtle)]/70 sm:block"
          />
        )}

        {(editorMode === 'preview' || editorMode === 'split') && (
          <div
            style={editorMode === 'split' ? { minWidth: 200 } : undefined}
            className={`relative min-h-0 flex-1 ${
              editorMode === 'split' ? 'hidden sm:flex sm:flex-col' : 'flex w-full flex-col'
            }`}
          >
            <div
              ref={previewScrollRef}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  richEditorRef.current?.focusAtEnd();
                }
              }}
              onScroll={(e) => {
                if (editorMode === 'preview') {
                  const nextCompact = e.currentTarget.scrollTop > 48;
                  if (nextCompact !== headerCompact) setHeaderCompact(nextCompact);
                }
              }}
              className="min-h-0 flex-1 cursor-default overflow-y-auto bg-[var(--bg-canvas)] px-6 py-6 sm:px-8"
            >
              <div
                onClick={(e) => {
                  if (e.target === e.currentTarget) {
                    richEditorRef.current?.focusAtEnd();
                  }
                }}
                style={{
                  maxWidth:
                    editorMode === 'preview' && lineWidthMode === 'readable'
                      ? 'var(--editor-max-width)'
                      : '100%',
                }}
                className="mx-auto min-h-full w-full"
              >
                <RichMarkdownEditor
                  ref={richEditorRef}
                  content={note.content}
                  existingTitles={existingTitles}
                  autoFormatCode={autoFormatCode}
                  customDictionary={customDictionary}
                  spellPopoverOpen={spellPopoverOpen}
                  onChange={handleRichContentChange}
                  onFocus={() => {
                    lastFocusedPaneRef.current = 'rich';
                    setFocusedPane('rich');
                  }}
                  onBlur={() => {
                    if (spellPopoverOpen && spellSourceRef.current === 'rich') {
                      dismissSpellPopover();
                    }
                  }}
                  onActiveFormatsChange={setRichActiveFormats}
                  onSpellPointerTrigger={(issue, anchor) => {
                    lastTriggerSourceRef.current = 'pointer';
                    openSpellPopoverFor(issue, anchor, 'rich');
                  }}
                  onSpellDismiss={() => {
                    if (spellPopoverOpen) dismissSpellPopover();
                  }}
                  onSpellPopoverKeyDown={handleRichSpellPopoverKeyDown}
                  onContextMenu={(e, selectedText) => {
                    lastFocusedPaneRef.current = 'rich';
                    setFocusedPane('rich');
                    setContextMenu({
                      open: true,
                      x: e.clientX,
                      y: e.clientY,
                      selectedText,
                      source: 'rich',
                    });
                  }}
                  onOpenWikiLink={onOpenWikiLink}
                  onSelectTag={onSelectTag}
                  onNotify={onNotify}
                />
              </div>
            </div>
            <BackToTopButton scrollRef={previewScrollRef} />
          </div>
        )}
      </div>

      {/* Shared Floating Spelling Suggestion Popover (works in Rich, Split & Markdown modes with zero hover outline flicker) */}
      {(spellPopoverOpen || spellPopoverClosing) &&
        renderedSpellIssue &&
        spellPopoverPos &&
        createPortal(
          <div
            style={{
              left: `${spellPopoverPos.left}px`,
              top: `${spellPopoverPos.top}px`,
              transform:
                spellPopoverPos.placement === 'above' ? 'translateY(-100%)' : 'translateY(0)',
            }}
            className="pointer-events-none fixed z-[9998]"
          >
            <div
              ref={spellPopoverElRef}
              role="dialog"
              aria-label="Spelling suggestions"
              data-placement={spellPopoverPos.placement}
              className={`${
                spellPopoverClosing ? 'animate-spell-pop-exit' : 'animate-spell-pop'
              } surface-popover pointer-events-auto flex max-w-[min(420px,calc(100vw-24px))] flex-wrap items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs shadow-xl shadow-black/20 dark:shadow-black/50`}
            >
              <SpellCheck2 className="h-3.5 w-3.5 shrink-0 text-red-500 dark:text-red-400" />
              <span className="font-mono text-[11px] text-[var(--text-muted)] line-through">
                {renderedSpellIssue.word}
              </span>
              {renderedSpellIssue.suggestions.length > 0 && (
                <>
                  <span className="text-[var(--text-faint)]">→</span>
                  {renderedSpellIssue.suggestions.slice(0, 5).map((suggestion, idx) => {
                    const isActive = !dictOptionFocused && idx === activeSuggestionIdx;
                    return (
                      <button
                        key={suggestion}
                        type="button"
                        aria-selected={isActive}
                        tabIndex={-1}
                        onMouseEnter={() => {
                          setDictOptionFocused(false);
                          setActiveSuggestionIdx(idx);
                        }}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          applySpellReplacement(suggestion);
                        }}
                        style={{ outline: 'none' }}
                        className={`rounded-md border px-2 py-0.5 font-medium outline-none focus:outline-none focus-visible:outline-none transition-colors duration-100 ${
                          isActive
                            ? 'border-[#09090b] bg-[#09090b] text-white dark:border-white dark:bg-white dark:text-[#09090b]'
                            : 'border-transparent bg-black/5 text-[var(--text-primary)] hover:bg-black/10 dark:bg-white/5 dark:hover:bg-white/10'
                        }`}
                      >
                        {suggestion}
                      </button>
                    );
                  })}
                </>
              )}
              <button
                type="button"
                aria-selected={dictOptionFocused}
                tabIndex={-1}
                onMouseEnter={() => setDictOptionFocused(true)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onAddCustomDictionaryWord(renderedSpellIssue.word);
                  lastTriggerSourceRef.current = 'typing';
                  dismissSpellPopover();
                }}
                style={{ outline: 'none' }}
                title="Add to custom dictionary (ArrowDown + Tab/Enter)"
                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] outline-none focus:outline-none focus-visible:outline-none transition-colors duration-100 ${
                  dictOptionFocused
                    ? 'border-[#09090b] bg-[#09090b] font-medium text-white dark:border-white dark:bg-white dark:text-[#09090b]'
                    : 'border-transparent text-[var(--text-muted)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/5'
                }`}
              >
                <BookPlus className="h-3 w-3" />
                <span>Add to Dictionary</span>
              </button>
            </div>
          </div>,
          document.body
        )}

      <EditorContextMenu
        open={contextMenu.open}
        x={contextMenu.x}
        y={contextMenu.y}
        selectedText={contextMenu.selectedText}
        onClose={() => setContextMenu((prev) => (prev.open ? { ...prev, open: false } : prev))}
        onInsertLink={handleInsertLink}
        onInsertWikiLink={handleInsertWikiLink}
        onSelectAll={handleContextSelectAll}
        onSearchNotes={(q) => onSearchInSidebar?.(q)}
        onToggleInline={handleToggleInline}
        onToggleUnderline={handleToggleUnderline}
        onApplyColor={handleApplyColor}
        onSetHeading={handleSetHeading}
        onToggleList={handleToggleList}
        onInsertCodeBlock={handleInsertCodeBlock}
        onInsertTable={handleInsertTable}
        onInsertRule={handleInsertRule}
        onCut={() => void handleContextCut()}
        onCopy={() => void handleContextCopy()}
        onPaste={() => void handleContextPaste(false)}
        onPastePlain={() => void handleContextPaste(true)}
      />
    </div>
  );
}
