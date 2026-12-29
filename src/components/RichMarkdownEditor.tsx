import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { isSafeUrl } from '../utils/markdown';
import { normalizeUrlIfValid, type ActiveFormats, type HeadingLevel, type ListPrefixKind } from '../utils/formatting';
import {
  escapeHtml,
  markdownToRichHtml,
  richDomToMarkdown,
  richHtmlToMarkdown,
} from '../utils/richMarkdown';
import {
  canPrettierFormat,
  formatCodeWithPrettier,
  highlightCode,
} from '../utils/codeHighlight';
import {
  findSpellingIssues,
  getSpellDictionaryVersion,
  subscribeSpellDictionary,
  type SpellIssue,
} from '../utils/spellcheck';

export interface SpellPopoverAnchor {
  left: number;
  top: number;
  placement: 'above' | 'below';
}

export interface RichEditorHandle {
  focus: () => void;
  focusAtEnd: () => void;
  toggleInline: (marker: string, fallback: string) => void;
  toggleUnderline: () => void;
  setHeading: (level: HeadingLevel) => void;
  toggleList: (kind: ListPrefixKind) => void;
  insertCodeBlock: () => void;
  insertTable: () => void;
  insertLink: () => void;
  insertWikiLink: () => void;
  insertRule: () => void;
  insertPlainText: (text: string) => void;
  selectAll: () => void;
  applyColor: (kind: 'text' | 'highlight', hexColor: string | null) => void;
  getActiveFormats: () => ActiveFormats;
  replaceActiveSpellIssue: (replacement: string) => void;
}

interface RichMarkdownEditorProps {
  content: string;
  existingTitles: Set<string>;
  autoFormatCode?: boolean;
  customDictionary?: string[];
  spellPopoverOpen?: boolean;
  placeholder?: string;
  className?: string;
  onChange: (nextMarkdown: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  onActiveFormatsChange?: (formats: ActiveFormats) => void;
  onSpellPointerTrigger?: (issue: SpellIssue, anchor: SpellPopoverAnchor) => void;
  onSpellDismiss?: () => void;
  onSpellPopoverKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => boolean;
  onContextMenu?: (e: ReactMouseEvent<HTMLDivElement>, selectedText: string) => void;
  onOpenWikiLink?: (title: string) => void;
  onSelectTag?: (tag: string) => void;
  onNotify?: (message: string) => void;
}

const EMPTY_FORMATS: ActiveFormats = {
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
};

function findAncestor(
  node: Node | null,
  root: HTMLElement,
  predicate: (el: HTMLElement) => boolean
): HTMLElement | null {
  let curr: Node | null = node;
  while (curr && curr !== root) {
    if (curr.nodeType === 1) {
      const el = curr as HTMLElement;
      if (predicate(el)) return el;
    }
    curr = curr.parentNode;
  }
  return null;
}

function findDirectBlockChild(node: Node | null, root: HTMLElement): HTMLElement | null {
  let curr: Node | null = node;
  while (curr && curr !== root && curr.parentNode !== root) {
    curr = curr.parentNode;
  }
  if (curr && curr !== root && curr.nodeType === 1) {
    return curr as HTMLElement;
  }
  return null;
}

function detectDomActiveFormats(root: HTMLElement): ActiveFormats {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return EMPTY_FORMATS;
  const anchor = sel.anchorNode;
  if (!anchor || !root.contains(anchor)) return EMPTY_FORMATS;

  const isIn = (tags: string[]) =>
    Boolean(findAncestor(anchor, root, (el) => tags.includes(el.tagName.toLowerCase())));

  const headingEl = findAncestor(anchor, root, (el) => /^h[1-4]$/.test(el.tagName.toLowerCase()));
  const headingLevel = headingEl ? (Number(headingEl.tagName[1]) as HeadingLevel) : 0;

  const liEl = findAncestor(anchor, root, (el) => el.tagName.toLowerCase() === 'li');
  const taskList = Boolean(
    liEl && (liEl.getAttribute('data-task') === 'true' || liEl.querySelector('input[type="checkbox"]'))
  );
  const ulEl = findAncestor(anchor, root, (el) => el.tagName.toLowerCase() === 'ul');
  const olEl = findAncestor(anchor, root, (el) => el.tagName.toLowerCase() === 'ol');

  const bulletList = !taskList && Boolean(ulEl);
  const orderedList = !taskList && Boolean(olEl) && (!ulEl || (olEl !== null && !olEl.contains(ulEl)));

  const highlightEl = findAncestor(
    anchor,
    root,
    (el) => el.tagName.toLowerCase() === 'mark' && el.getAttribute('data-md-highlight') === 'true'
  );
  const bgMarkEl = findAncestor(
    anchor,
    root,
    (el) =>
      el.tagName.toLowerCase() === 'mark' &&
      (Boolean(el.getAttribute('data-md-bg')) || Boolean(el.style.backgroundColor))
  );
  const colorSpanEl = findAncestor(
    anchor,
    root,
    (el) =>
      el.tagName.toLowerCase() === 'span' &&
      (Boolean(el.getAttribute('data-md-color')) || Boolean(el.style.color))
  );

  return {
    bold: isIn(['strong', 'b']),
    italic: isIn(['em', 'i']),
    underline: isIn(['u']),
    strikethrough: isIn(['del', 's', 'strike']),
    highlight: Boolean(highlightEl),
    inlineCode: isIn(['code']) && !isIn(['pre']),
    codeBlock: isIn(['pre']),
    blockquote: isIn(['blockquote']),
    bulletList,
    orderedList,
    taskList,
    link: isIn(['a']),
    headingLevel,
    hasTextColor: Boolean(colorSpanEl),
    hasBgColor: Boolean(bgMarkEl),
  };
}

function isEditorEffectivelyEmpty(root: HTMLElement): boolean {
  const text = (root.textContent ?? '').replace(/\u00a0/g, '').trim();
  if (text.length > 0) return false;
  if (root.querySelector('hr, input[type="checkbox"], table, pre, [data-rich-code-block]')) return false;
  return true;
}

function placeCaretInside(el: HTMLElement, atEnd = true) {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(!atEnd);
  sel.removeAllRanges();
  sel.addRange(range);
}

function selectNodeContents(el: HTMLElement) {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  sel.removeAllRanges();
  sel.addRange(range);
}

function shouldSkipSpellNode(node: Node, root: HTMLElement): boolean {
  let curr: Node | null = node.parentNode;
  while (curr && curr !== root) {
    if (curr.nodeType === 1) {
      const el = curr as HTMLElement;
      const tag = el.tagName.toLowerCase();
      if (
        tag === 'pre' ||
        tag === 'code' ||
        el.getAttribute('contenteditable') === 'false' ||
        el.hasAttribute('data-wikilink') ||
        el.hasAttribute('data-tag') ||
        el.hasAttribute('data-rich-code-header')
      ) {
        return true;
      }
    }
    curr = curr.parentNode;
  }
  return false;
}

function measureRangeAnchor(range: Range): SpellPopoverAnchor {
  const rect = range.getBoundingClientRect();
  const gap = 6;
  const estimatedHeight = 58;
  const fitsBelow = rect.bottom + gap + estimatedHeight <= window.innerHeight - 16;
  const placement: 'above' | 'below' = fitsBelow ? 'below' : 'above';
  const left = Math.max(12, Math.min(rect.left, Math.max(12, window.innerWidth - 380)));
  const top = placement === 'below' ? rect.bottom + gap : Math.max(16, rect.top - gap);
  return { left, top, placement };
}

function createCodeHeaderElement(language: string, autoDetected: boolean, formattable: boolean): HTMLDivElement {
  const header = document.createElement('div');
  header.className = 'rich-code-header';
  header.setAttribute('data-rich-code-header', 'true');
  header.setAttribute('contenteditable', 'false');

  const left = document.createElement('div');
  left.className = 'rich-code-meta';
  const langSpan = document.createElement('span');
  langSpan.className = 'rich-code-lang';
  langSpan.textContent = language || 'plain';
  left.appendChild(langSpan);
  if (autoDetected && language && language !== 'plain') {
    const autoSpan = document.createElement('span');
    autoSpan.className = 'rich-code-auto';
    autoSpan.textContent = 'auto';
    left.appendChild(autoSpan);
  }

  const actions = document.createElement('div');
  actions.className = 'rich-code-actions';

  const formatBtn = document.createElement('button');
  formatBtn.type = 'button';
  formatBtn.className = 'rich-code-btn rich-code-format-btn';
  formatBtn.setAttribute('data-rich-action', 'format');
  formatBtn.setAttribute('aria-label', 'Format code block');
  formatBtn.disabled = !formattable;
  formatBtn.title = formattable
    ? `Format ${language} with Prettier`
    : `Formatting unavailable for ${language || 'plain'}`;
  formatBtn.textContent = 'Format';

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'rich-code-btn rich-code-copy-btn';
  copyBtn.setAttribute('data-rich-action', 'copy');
  copyBtn.setAttribute('aria-label', 'Copy code block');
  copyBtn.textContent = 'Copy';

  actions.appendChild(formatBtn);
  actions.appendChild(copyBtn);
  header.appendChild(left);
  header.appendChild(actions);
  return header;
}

export const RichMarkdownEditor = forwardRef<RichEditorHandle, RichMarkdownEditorProps>(
  function RichMarkdownEditor(
    {
      content,
      existingTitles,
      autoFormatCode = false,
      customDictionary = [],
      spellPopoverOpen = false,
      placeholder = 'Start writing… Select text to format, or use the toolbar above.',
      className = '',
      onChange,
      onFocus,
      onBlur,
      onActiveFormatsChange,
      onSpellPointerTrigger,
      onSpellDismiss,
      onSpellPopoverKeyDown,
      onContextMenu,
      onOpenWikiLink,
      onSelectTag,
      onNotify,
    },
    ref
  ) {
    const rootRef = useRef<HTMLDivElement>(null);
    const lastSyncedMdRef = useRef<string | null>(null);
    const savedRangeRef = useRef<Range | null>(null);
    const activeSpellTargetRef = useRef<{
      node: Text;
      start: number;
      end: number;
      issue: SpellIssue;
    } | null>(null);
    const [isEmpty, setIsEmpty] = useState(!content.trim());
    const [spellDictVersion, setSpellDictVersion] = useState(() => getSpellDictionaryVersion());

    useEffect(() => {
      return subscribeSpellDictionary(() => {
        setSpellDictVersion(getSpellDictionaryVersion());
      });
    }, []);

    const saveCurrentRange = useCallback(() => {
      const root = rootRef.current;
      const sel = window.getSelection();
      if (!root || !sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (root.contains(range.commonAncestorContainer)) {
        savedRangeRef.current = range.cloneRange();
      }
    }, []);

    const ensureFocusedSelection = useCallback((): Range | null => {
      const root = rootRef.current;
      if (!root) return null;
      const sel = window.getSelection();
      if (!sel) return null;

      if (sel.rangeCount > 0 && root.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        return sel.getRangeAt(0);
      }
      if (savedRangeRef.current && root.contains(savedRangeRef.current.commonAncestorContainer)) {
        root.focus();
        sel.removeAllRanges();
        sel.addRange(savedRangeRef.current);
        return sel.getRangeAt(0);
      }
      root.focus();
      const range = document.createRange();
      range.selectNodeContents(root);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
      return range;
    }, []);

    const refreshSpellHighlights = useCallback(() => {
      const root = rootRef.current;
      if (!root) return;
      const cssHighlights = (globalThis as unknown as { CSS?: { highlights?: Map<string, unknown> } }).CSS
        ?.highlights;
      const HighlightCtor = (globalThis as unknown as { Highlight?: new (...ranges: Range[]) => unknown })
        .Highlight;
      if (!cssHighlights || !HighlightCtor) return;

      const ranges: Range[] = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const textNode = node as Text;
        if (shouldSkipSpellNode(textNode, root)) continue;
        const text = textNode.nodeValue ?? '';
        if (!text.trim()) continue;
        const issues = findSpellingIssues(text, customDictionary);
        for (const issue of issues) {
          if (issue.end <= text.length) {
            try {
              const r = document.createRange();
              r.setStart(textNode, issue.start);
              r.setEnd(textNode, issue.end);
              ranges.push(r);
            } catch {
              // ignore invalid range offsets
            }
          }
        }
      }

      if (ranges.length > 0) {
        cssHighlights.set('folio-spell-error', new HighlightCtor(...ranges));
      } else {
        cssHighlights.delete('folio-spell-error');
      }
    }, [customDictionary]);

    const spellScanTimerRef = useRef<number | null>(null);
    const scheduleSpellHighlights = useCallback(() => {
      if (spellScanTimerRef.current !== null) {
        window.clearTimeout(spellScanTimerRef.current);
      }
      spellScanTimerRef.current = window.setTimeout(() => {
        spellScanTimerRef.current = null;
        if (!document.hidden) {
          refreshSpellHighlights();
        }
      }, 200);
    }, [refreshSpellHighlights]);

    useEffect(() => {
      return () => {
        if (spellScanTimerRef.current !== null) {
          window.clearTimeout(spellScanTimerRef.current);
        }
      };
    }, []);

    const enhanceCodeBlocks = useCallback((allowAutoFormat: boolean) => {
      const root = rootRef.current;
      if (!root) return;

      const rawPres = Array.from(root.querySelectorAll('pre')).filter(
        (pre) => !pre.closest('[data-rich-code-block="true"]')
      );

      for (const pre of rawPres) {
        const codeEl = pre.querySelector('code') ?? pre;
        const requestedLang = pre.getAttribute('data-code-lang') ?? '';
        const rawCode = (codeEl.textContent ?? '').replace(/\u00a0/g, ' ');
        const highlighted = highlightCode(rawCode, requestedLang);
        const effectiveLang = highlighted.language || requestedLang || 'plain';
        const formattable = canPrettierFormat(effectiveLang);

        const wrapper = document.createElement('div');
        wrapper.className = 'rich-code-block';
        wrapper.setAttribute('data-rich-code-block', 'true');
        wrapper.setAttribute('data-code-lang', requestedLang);

        const header = createCodeHeaderElement(effectiveLang, highlighted.autoDetected, formattable);

        const nextPre = document.createElement('pre');
        if (requestedLang) nextPre.setAttribute('data-code-lang', requestedLang);
        const nextCode = document.createElement('code');
        nextCode.className = `hljs language-${effectiveLang}`;
        nextCode.innerHTML = highlighted.html;
        nextPre.appendChild(nextCode);

        wrapper.appendChild(header);
        wrapper.appendChild(nextPre);
        pre.replaceWith(wrapper);

        if (allowAutoFormat && formattable && rawCode.trim()) {
          void formatCodeWithPrettier(rawCode, effectiveLang).then((res) => {
            if (!res.ok || res.formatted === rawCode) return;
            if (!rootRef.current?.contains(nextCode)) return;
            const reHighlighted = highlightCode(res.formatted, requestedLang || effectiveLang);
            nextCode.className = `hljs language-${reHighlighted.language || effectiveLang}`;
            nextCode.innerHTML = reHighlighted.html;
          });
        }
      }
    }, []);

    const emitMarkdown = useCallback(() => {
      const root = rootRef.current;
      if (!root) return;
      const nextMd = richDomToMarkdown(root);
      lastSyncedMdRef.current = nextMd;
      setIsEmpty(isEditorEffectivelyEmpty(root));
      onChange(nextMd);
      saveCurrentRange();
      onActiveFormatsChange?.(detectDomActiveFormats(root));
      scheduleSpellHighlights();
    }, [onActiveFormatsChange, onChange, saveCurrentRange, scheduleSpellHighlights]);

    const lastAutoFormatRef = useRef(autoFormatCode);
    useEffect(() => {
      const root = rootRef.current;
      if (!root) return;
      const autoFormatChanged = lastAutoFormatRef.current !== autoFormatCode;
      lastAutoFormatRef.current = autoFormatCode;
      if (lastSyncedMdRef.current === content && !autoFormatChanged) return;
      root.innerHTML = markdownToRichHtml(content, existingTitles);
      lastSyncedMdRef.current = content;
      setIsEmpty(isEditorEffectivelyEmpty(root));
      enhanceCodeBlocks(autoFormatCode);
      refreshSpellHighlights();
    }, [autoFormatCode, content, enhanceCodeBlocks, existingTitles, refreshSpellHighlights]);

    useEffect(() => {
      refreshSpellHighlights();
    }, [customDictionary, refreshSpellHighlights, spellDictVersion]);

    useEffect(() => {
      const handleSelectionChange = () => {
        const root = rootRef.current;
        if (!root) return;
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || !root.contains(sel.anchorNode)) return;
        saveCurrentRange();
        onActiveFormatsChange?.(detectDomActiveFormats(root));
      };
      document.addEventListener('selectionchange', handleSelectionChange);
      return () => document.removeEventListener('selectionchange', handleSelectionChange);
    }, [onActiveFormatsChange, saveCurrentRange]);

    const toggleElementWrap = useCallback(
      (
        matchPredicate: (el: HTMLElement) => boolean,
        createWrapper: () => HTMLElement,
        fallbackText: string
      ) => {
        const root = rootRef.current;
        if (!root) return;
        const range = ensureFocusedSelection();
        if (!range) return;

        const existing = findAncestor(range.commonAncestorContainer, root, matchPredicate);
        if (existing) {
          const parent = existing.parentNode;
          if (parent) {
            const first = existing.firstChild;
            const last = existing.lastChild;
            while (existing.firstChild) {
              parent.insertBefore(existing.firstChild, existing);
            }
            parent.removeChild(existing);
            if (first && last) {
              const sel = window.getSelection();
              const nextRange = document.createRange();
              nextRange.setStartBefore(first);
              nextRange.setEndAfter(last);
              sel?.removeAllRanges();
              sel?.addRange(nextRange);
            }
          }
          emitMarkdown();
          return;
        }

        const wrapper = createWrapper();
        if (range.collapsed) {
          wrapper.textContent = fallbackText;
          range.insertNode(wrapper);
          selectNodeContents(wrapper);
        } else {
          const fragment = range.extractContents();
          wrapper.appendChild(fragment);
          range.insertNode(wrapper);
          selectNodeContents(wrapper);
        }
        emitMarkdown();
      },
      [emitMarkdown, ensureFocusedSelection]
    );

    const handleToggleInline = useCallback(
      (marker: string, fallback: string) => {
        if (marker === '**') {
          toggleElementWrap(
            (el) => el.tagName.toLowerCase() === 'strong' || el.tagName.toLowerCase() === 'b',
            () => document.createElement('strong'),
            fallback
          );
          return;
        }
        if (marker === '*') {
          toggleElementWrap(
            (el) => el.tagName.toLowerCase() === 'em' || el.tagName.toLowerCase() === 'i',
            () => document.createElement('em'),
            fallback
          );
          return;
        }
        if (marker === '~~') {
          toggleElementWrap(
            (el) => ['del', 's', 'strike'].includes(el.tagName.toLowerCase()),
            () => document.createElement('del'),
            fallback
          );
          return;
        }
        if (marker === '==') {
          toggleElementWrap(
            (el) => el.tagName.toLowerCase() === 'mark' && el.getAttribute('data-md-highlight') === 'true',
            () => {
              const mark = document.createElement('mark');
              mark.setAttribute('data-md-highlight', 'true');
              return mark;
            },
            fallback
          );
          return;
        }
        if (marker === '`') {
          toggleElementWrap(
            (el) =>
              el.tagName.toLowerCase() === 'code' &&
              !findAncestor(el, rootRef.current!, (a) => a.tagName.toLowerCase() === 'pre'),
            () => document.createElement('code'),
            fallback
          );
        }
      },
      [toggleElementWrap]
    );

    const handleToggleUnderline = useCallback(() => {
      toggleElementWrap(
        (el) => el.tagName.toLowerCase() === 'u',
        () => document.createElement('u'),
        'underlined text'
      );
    }, [toggleElementWrap]);

    const handleSetHeading = useCallback(
      (level: HeadingLevel) => {
        const root = rootRef.current;
        if (!root) return;
        const range = ensureFocusedSelection();
        if (!range) return;

        const targetTag = level === 0 ? 'p' : `h${level}`;
        const directBlock = findDirectBlockChild(range.startContainer, root);
        const insideQuote = findAncestor(
          range.startContainer,
          root,
          (el) => el.tagName.toLowerCase() === 'blockquote'
        );

        if (insideQuote) {
          const pOrH = findAncestor(range.startContainer, insideQuote, (el) =>
            ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(el.tagName.toLowerCase())
          );
          if (pOrH) {
            const replacement = document.createElement(targetTag);
            replacement.innerHTML = pOrH.innerHTML || '<br>';
            pOrH.replaceWith(replacement);
            placeCaretInside(replacement, true);
            emitMarkdown();
            return;
          }
        }

        if (
          directBlock &&
          !['ul', 'ol', 'pre', 'table', 'hr'].includes(directBlock.tagName.toLowerCase()) &&
          !directBlock.hasAttribute('data-rich-code-block')
        ) {
          const replacement = document.createElement(targetTag);
          replacement.innerHTML = directBlock.innerHTML || '<br>';
          directBlock.replaceWith(replacement);
          placeCaretInside(replacement, true);
          emitMarkdown();
          return;
        }

        const block = document.createElement(targetTag);
        block.innerHTML = '<br>';
        root.appendChild(block);
        placeCaretInside(block, false);
        emitMarkdown();
      },
      [emitMarkdown, ensureFocusedSelection]
    );

    const handleToggleList = useCallback(
      (kind: ListPrefixKind) => {
        const root = rootRef.current;
        if (!root) return;
        const range = ensureFocusedSelection();
        if (!range) return;

        if (kind === 'bullet') {
          try {
            document.execCommand('insertUnorderedList', false);
          } catch {
            // ignore
          }
          emitMarkdown();
          return;
        }

        if (kind === 'ordered') {
          try {
            document.execCommand('insertOrderedList', false);
          } catch {
            // ignore
          }
          emitMarkdown();
          return;
        }

        if (kind === 'quote') {
          const existingQuote = findAncestor(
            range.startContainer,
            root,
            (el) => el.tagName.toLowerCase() === 'blockquote'
          );
          if (existingQuote) {
            const parent = existingQuote.parentNode;
            if (parent) {
              const first = existingQuote.firstChild;
              while (existingQuote.firstChild) {
                parent.insertBefore(existingQuote.firstChild, existingQuote);
              }
              parent.removeChild(existingQuote);
              if (first instanceof HTMLElement) placeCaretInside(first, true);
            }
          } else {
            const direct = findDirectBlockChild(range.startContainer, root);
            const bq = document.createElement('blockquote');
            const p = document.createElement('p');
            if (direct && ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(direct.tagName.toLowerCase())) {
              p.innerHTML = direct.innerHTML || '<br>';
              bq.appendChild(p);
              direct.replaceWith(bq);
            } else {
              p.innerHTML = range.toString() || '<br>';
              bq.appendChild(p);
              if (!range.collapsed) range.deleteContents();
              range.insertNode(bq);
            }
            placeCaretInside(p, true);
          }
          emitMarkdown();
          return;
        }

        const existingLi = findAncestor(range.startContainer, root, (el) => el.tagName.toLowerCase() === 'li');
        if (existingLi && existingLi.getAttribute('data-task') === 'true') {
          const textSpan = existingLi.querySelector('.rich-task-text') as HTMLElement | null;
          const p = document.createElement('p');
          p.innerHTML = textSpan?.innerHTML || '<br>';
          const list = existingLi.parentElement;
          if (list && list.children.length === 1) {
            list.replaceWith(p);
          } else if (list) {
            list.after(p);
            existingLi.remove();
          }
          placeCaretInside(p, true);
          emitMarkdown();
          return;
        }

        const ul = document.createElement('ul');
        ul.setAttribute('data-task-list', 'true');
        const li = document.createElement('li');
        li.setAttribute('data-task', 'true');
        li.setAttribute('data-checked', 'false');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.setAttribute('contenteditable', 'false');
        const textSpan = document.createElement('span');
        textSpan.className = 'rich-task-text';

        const direct = findDirectBlockChild(range.startContainer, root);
        if (direct && ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(direct.tagName.toLowerCase())) {
          textSpan.innerHTML = direct.innerHTML || '<br>';
          li.appendChild(checkbox);
          li.appendChild(textSpan);
          ul.appendChild(li);
          direct.replaceWith(ul);
        } else {
          textSpan.textContent = range.toString() || 'Task item';
          li.appendChild(checkbox);
          li.appendChild(textSpan);
          ul.appendChild(li);
          if (!range.collapsed) range.deleteContents();
          range.insertNode(ul);
        }
        placeCaretInside(textSpan, true);
        emitMarkdown();
      },
      [emitMarkdown, ensureFocusedSelection]
    );

    const handleInsertCodeBlock = useCallback(() => {
      const root = rootRef.current;
      if (!root) return;
      const range = ensureFocusedSelection();
      if (!range) return;

      const selected = range.toString();
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.textContent = selected || 'code here';
      pre.appendChild(code);

      const pAfter = document.createElement('p');
      pAfter.innerHTML = '<br>';

      const direct = findDirectBlockChild(range.startContainer, root);
      if (!range.collapsed) {
        range.deleteContents();
        range.insertNode(pre);
        pre.after(pAfter);
      } else if (direct) {
        direct.after(pre);
        pre.after(pAfter);
      } else {
        root.appendChild(pre);
        root.appendChild(pAfter);
      }
      enhanceCodeBlocks(false);
      const insertedCode = pAfter.previousElementSibling?.querySelector('code');
      if (insertedCode instanceof HTMLElement) {
        selectNodeContents(insertedCode);
      }
      emitMarkdown();
    }, [emitMarkdown, enhanceCodeBlocks, ensureFocusedSelection]);

    const handleInsertLink = useCallback(() => {
      const root = rootRef.current;
      if (!root) return;
      const range = ensureFocusedSelection();
      if (!range) return;

      const selected = range.toString().trim();
      const normalizedUrl = normalizeUrlIfValid(selected);
      const label = normalizedUrl ? selected : selected || 'link text';
      const url = normalizedUrl ?? 'https://example.com';

      const anchor = document.createElement('a');
      anchor.href = isSafeUrl(url) ? url : 'https://example.com';
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = label;

      range.deleteContents();
      range.insertNode(anchor);
      if (normalizedUrl) {
        const after = document.createRange();
        after.setStartAfter(anchor);
        after.collapse(true);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(after);
      } else {
        selectNodeContents(anchor);
      }
      emitMarkdown();
    }, [emitMarkdown, ensureFocusedSelection]);

    const handleInsertWikiLink = useCallback(() => {
      const root = rootRef.current;
      if (!root) return;
      const range = ensureFocusedSelection();
      if (!range) return;

      const selected = range.toString().trim() || 'Linked Note';
      const span = document.createElement('span');
      span.setAttribute('data-wikilink', selected);
      span.setAttribute('data-exists', existingTitles.has(selected.toLowerCase()) ? 'true' : 'false');
      span.className = 'rich-wikilink';
      span.textContent = selected;

      range.deleteContents();
      range.insertNode(span);
      selectNodeContents(span);
      emitMarkdown();
    }, [emitMarkdown, ensureFocusedSelection, existingTitles]);

    const handleInsertTable = useCallback(() => {
      const root = rootRef.current;
      if (!root) return;
      const range = ensureFocusedSelection();
      if (!range) return;

      const table = document.createElement('table');
      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      for (let i = 1; i <= 3; i++) {
        const th = document.createElement('th');
        th.textContent = `Column ${i}`;
        headRow.appendChild(th);
      }
      thead.appendChild(headRow);

      const tbody = document.createElement('tbody');
      const bodyRow = document.createElement('tr');
      for (let i = 1; i <= 3; i++) {
        const td = document.createElement('td');
        td.textContent = `Cell ${i}`;
        bodyRow.appendChild(td);
      }
      tbody.appendChild(bodyRow);
      table.appendChild(thead);
      table.appendChild(tbody);

      const pAfter = document.createElement('p');
      pAfter.innerHTML = '<br>';
      const direct = findDirectBlockChild(range.startContainer, root);
      if (direct) {
        direct.after(table);
        table.after(pAfter);
      } else {
        root.appendChild(table);
        root.appendChild(pAfter);
      }
      const firstTh = headRow.querySelector('th');
      if (firstTh) {
        selectNodeContents(firstTh);
      }
      emitMarkdown();
    }, [emitMarkdown, ensureFocusedSelection]);

    const handleInsertPlainText = useCallback(
      (text: string) => {
        const root = rootRef.current;
        if (!root || !text) return;
        const range = ensureFocusedSelection();
        if (!range) return;
        const escaped = escapeHtml(text).replace(/\r\n|\n/g, '<br>');
        try {
          document.execCommand('insertHTML', false, escaped);
        } catch {
          range.deleteContents();
          range.insertNode(document.createTextNode(text));
        }
        emitMarkdown();
      },
      [emitMarkdown, ensureFocusedSelection]
    );

    const handleSelectAll = useCallback(() => {
      const root = rootRef.current;
      if (!root) return;
      root.focus();
      const sel = window.getSelection();
      if (!sel) return;
      const range = document.createRange();
      range.selectNodeContents(root);
      sel.removeAllRanges();
      sel.addRange(range);
      saveCurrentRange();
    }, [saveCurrentRange]);

    const handleInsertRule = useCallback(() => {
      const root = rootRef.current;
      if (!root) return;
      const range = ensureFocusedSelection();
      if (!range) return;

      const hr = document.createElement('hr');
      const pAfter = document.createElement('p');
      pAfter.innerHTML = '<br>';
      const direct = findDirectBlockChild(range.startContainer, root);
      if (direct) {
        direct.after(hr);
        hr.after(pAfter);
      } else {
        root.appendChild(hr);
        root.appendChild(pAfter);
      }
      placeCaretInside(pAfter, false);
      emitMarkdown();
    }, [emitMarkdown, ensureFocusedSelection]);

    const handleApplyColor = useCallback(
      (kind: 'text' | 'highlight', hexColor: string | null) => {
        const root = rootRef.current;
        if (!root) return;
        const range = ensureFocusedSelection();
        if (!range) return;

        if (!hexColor) {
          const pred =
            kind === 'text'
              ? (el: HTMLElement) =>
                  el.tagName.toLowerCase() === 'span' &&
                  (Boolean(el.getAttribute('data-md-color')) || Boolean(el.style.color))
              : (el: HTMLElement) =>
                  el.tagName.toLowerCase() === 'mark' &&
                  (Boolean(el.getAttribute('data-md-bg')) || Boolean(el.style.backgroundColor));
          const existing = findAncestor(range.commonAncestorContainer, root, pred);
          if (existing && existing.parentNode) {
            while (existing.firstChild) {
              existing.parentNode.insertBefore(existing.firstChild, existing);
            }
            existing.parentNode.removeChild(existing);
            emitMarkdown();
          }
          return;
        }

        const safeHex = hexColor.toLowerCase();
        if (!/^#[0-9a-f]{6}$/.test(safeHex)) return;

        if (kind === 'text') {
          toggleElementWrap(
            (el) =>
              el.tagName.toLowerCase() === 'span' &&
              el.getAttribute('data-md-color')?.toLowerCase() === safeHex,
            () => {
              const span = document.createElement('span');
              span.setAttribute('data-md-color', safeHex);
              span.style.color = safeHex;
              return span;
            },
            'colored text'
          );
        } else {
          toggleElementWrap(
            (el) =>
              el.tagName.toLowerCase() === 'mark' &&
              el.getAttribute('data-md-bg')?.toLowerCase() === safeHex,
            () => {
              const mark = document.createElement('mark');
              mark.setAttribute('data-md-bg', safeHex);
              mark.style.backgroundColor = safeHex;
              return mark;
            },
            'highlighted text'
          );
        }
      },
      [emitMarkdown, ensureFocusedSelection, toggleElementWrap]
    );

    const replaceActiveSpellIssue = useCallback(
      (replacement: string) => {
        const target = activeSpellTargetRef.current;
        const root = rootRef.current;
        if (!target || !root || !root.contains(target.node)) return;

        const { node, start, end } = target;
        const text = node.nodeValue ?? '';
        const nextText = text.slice(0, start) + replacement + text.slice(end);
        node.nodeValue = nextText;

        const caretOffset = start + replacement.length;
        const sel = window.getSelection();
        if (sel) {
          const range = document.createRange();
          range.setStart(node, caretOffset);
          range.setEnd(node, caretOffset);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        activeSpellTargetRef.current = null;
        root.focus();
        emitMarkdown();
      },
      [emitMarkdown]
    );

    const focusAtEnd = useCallback(() => {
      const root = rootRef.current;
      if (!root) return;
      root.focus();
      const sel = window.getSelection();
      if (!sel) return;
      const range = document.createRange();
      range.selectNodeContents(root);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
      saveCurrentRange();
    }, [saveCurrentRange]);

    useImperativeHandle(
      ref,
      () => ({
        focus: () => {
          const root = rootRef.current;
          if (!root) return;
          root.focus();
          if (savedRangeRef.current && root.contains(savedRangeRef.current.commonAncestorContainer)) {
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(savedRangeRef.current);
          }
        },
        focusAtEnd,
        toggleInline: handleToggleInline,
        toggleUnderline: handleToggleUnderline,
        setHeading: handleSetHeading,
        toggleList: handleToggleList,
        insertCodeBlock: handleInsertCodeBlock,
        insertTable: handleInsertTable,
        insertLink: handleInsertLink,
        insertWikiLink: handleInsertWikiLink,
        insertRule: handleInsertRule,
        insertPlainText: handleInsertPlainText,
        selectAll: handleSelectAll,
        applyColor: handleApplyColor,
        getActiveFormats: () => (rootRef.current ? detectDomActiveFormats(rootRef.current) : EMPTY_FORMATS),
        replaceActiveSpellIssue,
      }),
      [
        focusAtEnd,
        handleApplyColor,
        handleInsertCodeBlock,
        handleInsertLink,
        handleInsertPlainText,
        handleInsertRule,
        handleInsertTable,
        handleInsertWikiLink,
        handleSelectAll,
        handleSetHeading,
        handleToggleInline,
        handleToggleList,
        handleToggleUnderline,
        replaceActiveSpellIssue,
      ]
    );

    const checkPointerSpellTrigger = useCallback(() => {
      const root = rootRef.current;
      if (!root || !onSpellPointerTrigger) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (!root.contains(range.startContainer)) return;
      if (range.startContainer.nodeType !== 3) {
        onSpellDismiss?.();
        return;
      }
      const textNode = range.startContainer as Text;
      if (shouldSkipSpellNode(textNode, root)) {
        onSpellDismiss?.();
        return;
      }

      const text = textNode.nodeValue ?? '';
      const selStart = range.startOffset;
      const selEnd = range.startContainer === range.endContainer ? range.endOffset : selStart;
      const issues = findSpellingIssues(text, customDictionary);
      const matched = issues.find((issue) =>
        selStart === selEnd
          ? selStart >= issue.start && selStart <= issue.end
          : Math.max(selStart, issue.start) <= Math.min(selEnd, issue.end)
      );

      if (matched) {
        const wordRange = document.createRange();
        wordRange.setStart(textNode, matched.start);
        wordRange.setEnd(textNode, Math.min(matched.end, text.length));
        activeSpellTargetRef.current = {
          node: textNode,
          start: matched.start,
          end: matched.end,
          issue: matched,
        };
        onSpellPointerTrigger(matched, measureRangeAnchor(wordRange));
      } else {
        activeSpellTargetRef.current = null;
        onSpellDismiss?.();
      }
    }, [customDictionary, onSpellDismiss, onSpellPointerTrigger]);

    const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
      const root = rootRef.current;
      if (!root) return;

      if (spellPopoverOpen && onSpellPopoverKeyDown && onSpellPopoverKeyDown(e)) {
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          const li = findAncestor(
            range.startContainer,
            root,
            (el) => el.tagName.toLowerCase() === 'li'
          );
          if (li && li.parentElement) {
            const parentList = li.parentElement;
            if (!e.shiftKey) {
              const prevLi = li.previousElementSibling as HTMLElement | null;
              if (prevLi && prevLi.tagName.toLowerCase() === 'li') {
                const listTag = parentList.tagName.toLowerCase() === 'ol' ? 'ol' : 'ul';
                let nestedList = Array.from(prevLi.children).find(
                  (child) =>
                    child.tagName.toLowerCase() === 'ul' || child.tagName.toLowerCase() === 'ol'
                ) as HTMLElement | undefined;
                if (!nestedList) {
                  nestedList = document.createElement(listTag);
                  prevLi.appendChild(nestedList);
                }
                nestedList.appendChild(li);
                sel.removeAllRanges();
                sel.addRange(range);
                emitMarkdown();
                return;
              }
            } else {
              const outerLi = parentList.parentElement;
              const outerList = outerLi?.parentElement;
              if (
                outerLi &&
                outerLi.tagName.toLowerCase() === 'li' &&
                outerList &&
                (outerList.tagName.toLowerCase() === 'ul' ||
                  outerList.tagName.toLowerCase() === 'ol')
              ) {
                outerLi.after(li);
                if (parentList.children.length === 0) {
                  parentList.remove();
                }
                sel.removeAllRanges();
                sel.addRange(range);
                emitMarkdown();
                return;
              }
            }
          }

          if (!e.shiftKey) {
            try {
              document.execCommand('insertText', false, '  ');
            } catch {
              const spaces = document.createTextNode('  ');
              range.deleteContents();
              range.insertNode(spaces);
              range.setStartAfter(spaces);
              range.collapse(true);
              sel.removeAllRanges();
              sel.addRange(range);
            }
            emitMarkdown();
            return;
          }

          // Shift+Tab outside nested list: remove up to 2 leading spaces/nbsp on current text line
          const startNode = range.startContainer;
          if (startNode.nodeType === Node.TEXT_NODE) {
            const txt = startNode.nodeValue ?? '';
            const offset = range.startOffset;
            const before = txt.slice(0, offset);
            const lastNl = before.lastIndexOf('\n');
            const lineStart = lastNl + 1;
            const leading = txt.slice(lineStart);
            const match = leading.match(/^(?:[ \u00a0]{1,2}|\t)/);
            if (match) {
              const removeLen = match[0].length;
              startNode.nodeValue = txt.slice(0, lineStart) + txt.slice(lineStart + removeLen);
              const nextPos = Math.max(lineStart, offset - removeLen);
              const nextRange = document.createRange();
              nextRange.setStart(startNode, nextPos);
              nextRange.collapse(true);
              sel.removeAllRanges();
              sel.addRange(nextRange);
              emitMarkdown();
            }
          }
        }
        return;
      }

      const isModifierShortcut = e.metaKey || e.ctrlKey || e.altKey;
      if (
        !isModifierShortcut &&
        (e.key === 'Backspace' ||
          e.key === 'Delete' ||
          e.key === 'Enter' ||
          e.key === ' ' ||
          e.key.length === 1)
      ) {
        activeSpellTargetRef.current = null;
        if (spellPopoverOpen) {
          onSpellDismiss?.();
        }
      }

      if (e.metaKey || e.ctrlKey) {
        const lower = e.key.toLowerCase();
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

      if (e.key === 'Enter' && !e.shiftKey) {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          const taskLi = findAncestor(
            range.startContainer,
            root,
            (el) => el.tagName.toLowerCase() === 'li' && el.getAttribute('data-task') === 'true'
          );
          if (taskLi) {
            e.preventDefault();
            const textSpan = taskLi.querySelector('.rich-task-text') as HTMLElement | null;
            const currentText = (textSpan?.textContent ?? '').replace(/\u00a0/g, '').trim();
            if (!currentText) {
              const p = document.createElement('p');
              p.innerHTML = '<br>';
              const list = taskLi.parentElement;
              if (list && list.children.length === 1) {
                list.replaceWith(p);
              } else if (list) {
                list.after(p);
                taskLi.remove();
              }
              placeCaretInside(p, false);
            } else {
              const newLi = document.createElement('li');
              newLi.setAttribute('data-task', 'true');
              newLi.setAttribute('data-checked', 'false');
              const checkbox = document.createElement('input');
              checkbox.type = 'checkbox';
              checkbox.setAttribute('contenteditable', 'false');
              const newSpan = document.createElement('span');
              newSpan.className = 'rich-task-text';
              newSpan.innerHTML = '<br>';
              newLi.appendChild(checkbox);
              newLi.appendChild(newSpan);
              taskLi.after(newLi);
              placeCaretInside(newSpan, false);
            }
            emitMarkdown();
            return;
          }

          const headingEl = findAncestor(range.startContainer, root, (el) =>
            /^h[1-6]$/.test(el.tagName.toLowerCase())
          );
          if (headingEl && range.collapsed) {
            const afterRange = range.cloneRange();
            afterRange.selectNodeContents(headingEl);
            afterRange.setStart(range.endContainer, range.endOffset);
            if (!afterRange.toString().trim()) {
              e.preventDefault();
              const p = document.createElement('p');
              p.innerHTML = '<br>';
              headingEl.after(p);
              placeCaretInside(p, false);
              emitMarkdown();
              return;
            }
          }
        }
      }
    };

    const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
      const root = rootRef.current;
      if (!root) return;
      e.preventDefault();

      const html = e.clipboardData.getData('text/html');
      const plain = e.clipboardData.getData('text/plain');
      const range = ensureFocusedSelection();
      if (!range) return;

      if (findAncestor(range.startContainer, root, (el) => el.tagName.toLowerCase() === 'pre')) {
        try {
          document.execCommand('insertText', false, plain);
        } catch {
          range.deleteContents();
          range.insertNode(document.createTextNode(plain));
        }
        emitMarkdown();
        return;
      }

      if (html) {
        const sanitizedMd = richHtmlToMarkdown(html);
        const cleanHtml = markdownToRichHtml(sanitizedMd, existingTitles);
        if (cleanHtml) {
          try {
            document.execCommand('insertHTML', false, cleanHtml);
          } catch {
            range.deleteContents();
            range.insertNode(document.createTextNode(plain));
          }
          enhanceCodeBlocks(autoFormatCode);
          emitMarkdown();
          return;
        }
      }

      if (plain) {
        const escaped = escapeHtml(plain).replace(/\r\n|\n/g, '<br>');
        try {
          document.execCommand('insertHTML', false, escaped);
        } catch {
          range.deleteContents();
          range.insertNode(document.createTextNode(plain));
        }
        emitMarkdown();
      }
    };

    const handleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement;

      const codeActionBtn = target.closest('[data-rich-action]') as HTMLButtonElement | null;
      if (codeActionBtn) {
        e.preventDefault();
        e.stopPropagation();
        const block = codeActionBtn.closest('[data-rich-code-block]') as HTMLElement | null;
        const pre = block?.querySelector('pre');
        const codeEl = pre?.querySelector('code');
        if (!block || !pre || !codeEl) return;

        const action = codeActionBtn.getAttribute('data-rich-action');
        const rawCode = (codeEl.textContent ?? '').replace(/\u00a0/g, ' ');
        const lang =
          pre.getAttribute('data-code-lang') ||
          block.querySelector('.rich-code-lang')?.textContent?.trim() ||
          'plain';

        if (action === 'copy') {
          void navigator.clipboard
            .writeText(rawCode)
            .then(() => {
              codeActionBtn.textContent = 'Copied';
              window.setTimeout(() => {
                codeActionBtn.textContent = 'Copy';
              }, 1400);
            })
            .catch(() => onNotify?.('Unable to access clipboard.'));
          return;
        }

        if (action === 'format') {
          if (codeActionBtn.disabled) return;
          codeActionBtn.disabled = true;
          codeActionBtn.textContent = 'Formatting…';
          void formatCodeWithPrettier(rawCode, lang).then((res) => {
            codeActionBtn.disabled = false;
            codeActionBtn.textContent = 'Format';
            if (res.ok) {
              const reHighlighted = highlightCode(res.formatted, pre.getAttribute('data-code-lang') || lang);
              codeEl.className = `hljs language-${reHighlighted.language || lang}`;
              codeEl.innerHTML = reHighlighted.html;
              emitMarkdown();
              onNotify?.(
                res.formatted === rawCode ? 'Code is already cleanly formatted' : `Formatted ${lang}`
              );
            } else {
              onNotify?.(res.error ?? 'Could not format code snippet');
            }
          });
          return;
        }
      }

      if (target instanceof HTMLInputElement && target.type === 'checkbox') {
        const li = target.closest('li[data-task="true"]');
        if (li) {
          li.setAttribute('data-checked', target.checked ? 'true' : 'false');
          if (target.checked) target.setAttribute('checked', 'checked');
          else target.removeAttribute('checked');
          emitMarkdown();
        }
        return;
      }

      const sel = window.getSelection();
      const isCollapsedClick = !sel || sel.isCollapsed;
      const hasModifier = e.metaKey || e.ctrlKey;

      if (hasModifier || isCollapsedClick) {
        const wikiEl = target.closest('[data-wikilink]') as HTMLElement | null;
        if (wikiEl && onOpenWikiLink) {
          e.preventDefault();
          const title = wikiEl.getAttribute('data-wikilink');
          if (title) onOpenWikiLink(title);
          return;
        }
        const tagEl = target.closest('[data-tag]') as HTMLElement | null;
        if (hasModifier && tagEl && onSelectTag) {
          e.preventDefault();
          const tag = tagEl.getAttribute('data-tag');
          if (tag) onSelectTag(tag);
          return;
        }
        const linkEl = target.closest('a[href]') as HTMLAnchorElement | null;
        if (linkEl && isSafeUrl(linkEl.getAttribute('href') || linkEl.href)) {
          e.preventDefault();
          const targetHref = linkEl.href;
          const externalAnchor = document.createElement('a');
          externalAnchor.href = targetHref;
          externalAnchor.target = '_blank';
          externalAnchor.rel = 'noopener noreferrer';
          document.body.appendChild(externalAnchor);
          externalAnchor.click();
          document.body.removeChild(externalAnchor);
          return;
        }
      }

      checkPointerSpellTrigger();
    };

    const trimSelectionTrailingWhitespace = (root: HTMLElement) => {
      try {
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;
        const range = selection.getRangeAt(0);
        if (range.collapsed) return;
        if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return;

        // Ignore selections inside non-editable code block headers
        const startEl =
          range.startContainer.nodeType === Node.ELEMENT_NODE
            ? (range.startContainer as HTMLElement)
            : range.startContainer.parentElement;
        if (startEl?.closest('[data-rich-code-header="true"]')) return;

        const selectedText = range.toString();
        if (!selectedText || !/\s$/.test(selectedText)) return;

        let remainingToTrim = selectedText.length - selectedText.trimEnd().length;
        if (remainingToTrim <= 0) return;

        // Collect all text nodes within the range order inside root
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const textNodes: Text[] = [];
        let curr = walker.nextNode();
        while (curr) {
          if (range.intersectsNode(curr)) {
            textNodes.push(curr as Text);
          }
          curr = walker.nextNode();
        }
        if (textNodes.length === 0) return;

        const lastNode = textNodes[textNodes.length - 1];
        let newEndNode: Text = lastNode;
        let newEndOffset: number =
          lastNode === range.endContainer
            ? Math.min(range.endOffset, (lastNode.nodeValue ?? '').length)
            : (lastNode.nodeValue ?? '').length;

        for (let i = textNodes.length - 1; i >= 0 && remainingToTrim > 0; i--) {
          const tn = textNodes[i];
          const val = tn.nodeValue ?? '';
          const sliceEnd =
            tn === range.endContainer ? Math.min(range.endOffset, val.length) : val.length;
          const sliceStart =
            tn === range.startContainer ? Math.max(0, Math.min(range.startOffset, sliceEnd)) : 0;

          let idx = sliceEnd;
          while (idx > sliceStart && remainingToTrim > 0 && /\s/.test(val[idx - 1])) {
            idx--;
            remainingToTrim--;
          }

          if (idx > sliceStart || (remainingToTrim === 0 && tn !== range.startContainer)) {
            newEndNode = tn;
            newEndOffset = idx;
            break;
          }

          if (tn === range.startContainer) {
            // Do not collapse the selection completely
            return;
          }
        }

        const nextRange = range.cloneRange();
        nextRange.setEnd(newEndNode, newEndOffset);
        if (!nextRange.collapsed && nextRange.toString().length > 0) {
          selection.removeAllRanges();
          selection.addRange(nextRange);
        }
      } catch {
        // Never break selection or double-click if a DOM boundary produces a range edge case
      }
    };

    const handleDoubleClick = () => {
      const root = rootRef.current;
      if (root) {
        trimSelectionTrailingWhitespace(root);
      }
      checkPointerSpellTrigger();
    };

    return (
      <div
        ref={rootRef}
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        autoCorrect="off"
        role="textbox"
        aria-multiline="true"
        aria-label="Rich text editor"
        data-empty={isEmpty ? 'true' : 'false'}
        data-placeholder={placeholder}
        onInput={emitMarkdown}
        onFocus={() => {
          onFocus?.();
          if (rootRef.current) {
            onActiveFormatsChange?.(detectDomActiveFormats(rootRef.current));
          }
        }}
        onBlur={() => onBlur?.()}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onClick={handleClick}
        onMouseUp={() => checkPointerSpellTrigger()}
        onDoubleClick={handleDoubleClick}
        onContextMenu={(e) => {
          if (!onContextMenu) return;
          e.preventDefault();
          saveCurrentRange();
          const selectedText = window.getSelection()?.toString() ?? '';
          onContextMenu(e, selectedText);
        }}
        className={`rich-editor editor-prose w-full min-h-full cursor-text pb-24 focus:outline-none ${className}`}
      />
    );
  }
);
