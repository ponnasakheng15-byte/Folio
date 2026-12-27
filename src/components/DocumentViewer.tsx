import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Layers,
  Maximize2,
  Search,
  Square,
  WrapText,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { VaultFile } from '../types/vault';
import {
  classifyFileKind,
  getFileBadgeLabel,
  inferMimeTypeFromExt,
  readBinaryFile,
  triggerBlobDownload,
} from '../utils/fileStore';
import { extractReadableStringsFromBinary, parseRtfToHtml } from '../utils/rtfParser';
import {
  getInitialDocumentViewMode,
  splitHtmlIntoLogicalPages,
  type DocumentViewMode,
} from '../utils/viewerState';
import { BackToTopButton } from './BackToTopButton';
import { PresentationViewer } from './viewers/PresentationViewer';
import { EpubViewer } from './viewers/EpubViewer';
import {
  BinaryInspectorBody,
  CodeViewerBody,
  ImageViewerBody,
  MediaPlayerBody,
  ZipArchiveViewerBody,
} from './viewers/CodeAndMediaViewers';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

interface DocumentViewerProps {
  file: VaultFile;
  onConvertToMarkdown: (title: string, markdown: string, folderId: string | null) => void;
  onNotify?: (msg: string) => void;
}

function sanitizeHtmlForPreview(rawHtml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  doc.querySelectorAll('script, style, iframe, object, embed, form, input').forEach((el) =>
    el.remove()
  );
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
      } else if (
        (name === 'href' || name === 'src') &&
        (val.startsWith('javascript:') || val.startsWith('vbscript:'))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML;
}

function htmlToSimpleMarkdown(rawHtml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');

  const serialize = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const inner = Array.from(el.childNodes).map(serialize).join('');

    switch (tag) {
      case 'h1':
        return `\n# ${inner.trim()}\n\n`;
      case 'h2':
        return `\n## ${inner.trim()}\n\n`;
      case 'h3':
        return `\n### ${inner.trim()}\n\n`;
      case 'h4':
        return `\n#### ${inner.trim()}\n\n`;
      case 'p':
        return inner.trim() ? `${inner.trim()}\n\n` : '\n';
      case 'strong':
      case 'b':
        return `**${inner}**`;
      case 'em':
      case 'i':
        return `*${inner}*`;
      case 'u':
        return `<u>${inner}</u>`;
      case 's':
      case 'del':
        return `~~${inner}~~`;
      case 'br':
        return '\n';
      case 'li':
        return `- ${inner.trim()}\n`;
      case 'ul':
      case 'ol':
        return `\n${inner}\n`;
      case 'blockquote':
        return `\n> ${inner.trim().replace(/\n/g, '\n> ')}\n\n`;
      case 'a': {
        const href = el.getAttribute('href') ?? '';
        return href ? `[${inner}](${href})` : inner;
      }
      case 'tr': {
        const cells = Array.from(el.querySelectorAll('th, td')).map((c) =>
          (c.textContent ?? '').trim().replace(/\|/g, '\\|')
        );
        return `| ${cells.join(' | ')} |\n`;
      }
      case 'table':
        return `\n${inner}\n`;
      default:
        return inner;
    }
  };

  return serialize(doc.body)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function parseOdtToHtml(blob: Blob): Promise<{ html: string; revokeUrls: string[] }> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const revokeUrls: string[] = [];
  const xmlStr = await zip.file('content.xml')?.async('string');
  if (!xmlStr) return { html: '<p>(Empty ODT document)</p>', revokeUrls };

  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlStr, 'application/xml');
  const body = Array.from(doc.getElementsByTagName('*')).find((el) => el.localName === 'text');
  if (!body) return { html: '<p>(No readable text found in ODT)</p>', revokeUrls };

  const parts: string[] = [];
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  for (const child of Array.from(body.children)) {
    const tag = child.localName;
    if (tag === 'h') {
      const level = Math.max(1, Math.min(4, Number(child.getAttribute('text:outline-level') ?? '1') || 1));
      const txt = (child.textContent ?? '').trim();
      if (txt) parts.push(`<h${level}>${esc(txt)}</h${level}>`);
    } else if (tag === 'p') {
      // Check for embedded images inside paragraph
      const imgs = Array.from(child.getElementsByTagName('*')).filter((el) => el.localName === 'image');
      for (const img of imgs) {
        const href = img.getAttribute('xlink:href') ?? '';
        const entry = href ? zip.file(href) : null;
        if (entry) {
          const bytes = await entry.async('uint8array');
          const copy = new Uint8Array(bytes.byteLength);
          copy.set(bytes);
          const ext = href.split('.').pop()?.toLowerCase() ?? 'png';
          const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`;
          const url = URL.createObjectURL(new Blob([copy], { type: mime }));
          revokeUrls.push(url);
          parts.push(`<img src="${url}" alt="" />`);
        }
      }
      const txt = (child.textContent ?? '').trim();
      if (txt) parts.push(`<p>${esc(txt)}</p>`);
    } else if (tag === 'list') {
      const items = Array.from(child.children)
        .filter((li) => li.localName === 'list-item')
        .map((li) => `<li>${esc((li.textContent ?? '').trim())}</li>`)
        .join('');
      if (items) parts.push(`<ul>${items}</ul>`);
    } else if (tag === 'table') {
      const rows = Array.from(child.children)
        .filter((r) => r.localName === 'table-row')
        .map((r, ri) => {
          const cells = Array.from(r.children)
            .filter((c) => c.localName === 'table-cell')
            .map((c) => {
              const t = ri === 0 ? 'th' : 'td';
              return `<${t}>${esc((c.textContent ?? '').trim())}</${t}>`;
            })
            .join('');
          return `<tr>${cells}</tr>`;
        })
        .join('');
      if (rows) parts.push(`<table>${rows}</table>`);
    }
  }

  return {
    html: parts.length > 0 ? parts.join('\n') : '<p>(Empty ODT document)</p>',
    revokeUrls,
  };
}

function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  scale,
  isCurrentMatch,
}: {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  isCurrentMatch: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const viewport = page.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        renderTask = page.render({ canvasContext: ctx, viewport, canvas });
        await renderTask.promise;

        // Build selectable transparent text layer aligned over canvas
        const layer = textLayerRef.current;
        if (!cancelled && layer) {
          const textContent = await page.getTextContent();
          if (cancelled) return;
          layer.innerHTML = '';
          layer.style.width = `${Math.floor(viewport.width)}px`;
          layer.style.height = `${Math.floor(viewport.height)}px`;
          const frag = document.createDocumentFragment();
          for (const item of textContent.items) {
            if (!('str' in item) || !item.str) continue;
            const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
            const fontHeight = Math.hypot(tx[2], tx[3]);
            const span = document.createElement('span');
            span.textContent = item.str;
            span.style.position = 'absolute';
            span.style.left = `${tx[4]}px`;
            span.style.top = `${tx[5] - fontHeight}px`;
            span.style.fontSize = `${fontHeight}px`;
            span.style.lineHeight = '1';
            span.style.whiteSpace = 'pre';
            span.style.color = 'transparent';
            span.style.cursor = 'text';
            span.style.transformOrigin = '0% 0%';
            if (item.width && item.width > 0) {
              span.style.width = `${item.width * scale}px`;
            }
            frag.appendChild(span);
          }
          layer.appendChild(frag);
        }
      } catch {
        // Ignore cancelled renders during rapid zoom changes
      }
    })();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNumber, scale]);

  return (
    <div
      data-pdf-page={pageNumber}
      className={`relative mx-auto w-fit overflow-hidden rounded-md bg-white shadow-md ${
        isCurrentMatch ? 'ring-2 ring-amber-400' : 'border border-[var(--border-subtle)]'
      }`}
    >
      <canvas ref={canvasRef} className="block" />
      <div
        ref={textLayerRef}
        className="pdf-text-layer absolute inset-0 select-text overflow-hidden"
      />
      <div className="pointer-events-none absolute right-2 bottom-2 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[10px] text-white/90 tabular-nums">
        {pageNumber}
      </div>
    </div>
  );
}

function PdfViewerBody({
  blob,
  file,
  onOpenExternal,
  onDownload,
}: {
  blob: Blob;
  file: VaultFile;
  onOpenExternal: () => void;
  onDownload: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [viewMode, setViewMode] = useState<DocumentViewMode>(() =>
    getInitialDocumentViewMode(1, file.ext)
  );
  const [scale, setScale] = useState(1.15);
  const [error, setError] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [matchPages, setMatchPages] = useState<number[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [toolbarCompact, setToolbarCompact] = useState(false);
  const pageTextsRef = useRef<string[]>([]);

  useEffect(() => {
    let active = true;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    setError(null);

    (async () => {
      try {
        const buffer = await blob.arrayBuffer();
        loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        const doc = await loadingTask.promise;
        if (!active) {
          void loadingTask?.destroy();
          return;
        }
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setViewMode(getInitialDocumentViewMode(doc.numPages, file.ext));
        setCurrentPage(1);
        setPageInput('1');
        pageTextsRef.current = [];
      } catch {
        if (active) {
          setError('Could not render this PDF directly. You can inspect its raw contents or download it.');
        }
      }
    })();

    return () => {
      active = false;
      void loadingTask?.destroy();
    };
  }, [blob]);

  const scrollToPage = useCallback((pageNum: number) => {
    const clamped = Math.max(1, Math.min(numPages || 1, pageNum));
    setCurrentPage(clamped);
    setPageInput(String(clamped));
    if (viewMode === 'all') {
      const el = scrollRef.current?.querySelector(`[data-pdf-page="${clamped}"]`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [numPages, viewMode]);

  const handleFitWidth = useCallback(async () => {
    if (!pdfDoc || !scrollRef.current) return;
    const page = await pdfDoc.getPage(1);
    const vp = page.getViewport({ scale: 1 });
    const avail = Math.max(320, scrollRef.current.clientWidth - 48);
    setScale(Math.max(0.5, Math.min(2.6, Number((avail / vp.width).toFixed(2)))));
  }, [pdfDoc]);

  const handleScroll = useCallback(() => {
    const container = scrollRef.current;
    if (!container) return;
    const nextCompact = container.scrollTop > 48;
    setToolbarCompact((prev) => (prev === nextCompact ? prev : nextCompact));
    if (viewMode !== 'all') return;
    const top = container.getBoundingClientRect().top + 80;
    const pages = container.querySelectorAll<HTMLElement>('[data-pdf-page]');
    for (const el of pages) {
      const r = el.getBoundingClientRect();
      if (r.bottom >= top) {
        const n = Number(el.dataset.pdfPage || 1);
        if (n !== currentPage) {
          setCurrentPage(n);
          setPageInput(String(n));
        }
        break;
      }
    }
  }, [currentPage, viewMode]);

  const runSearch = useCallback(async (q: string) => {
    const needle = q.trim().toLowerCase();
    if (!pdfDoc || !needle) {
      setMatchPages([]);
      setActiveMatchIdx(0);
      return;
    }
    if (pageTextsRef.current.length !== pdfDoc.numPages) {
      const texts: string[] = [];
      for (let i = 1; i <= pdfDoc.numPages; i++) {
        const page = await pdfDoc.getPage(i);
        const content = await page.getTextContent();
        texts.push(
          content.items
            .map((it) => ('str' in it ? it.str : ''))
            .join(' ')
            .toLowerCase()
        );
      }
      pageTextsRef.current = texts;
    }
    const hits: number[] = [];
    pageTextsRef.current.forEach((txt, i) => {
      if (txt.includes(needle)) hits.push(i + 1);
    });
    setMatchPages(hits);
    setActiveMatchIdx(0);
    if (hits.length > 0) scrollToPage(hits[0]);
  }, [pdfDoc, scrollToPage]);

  const pageNumbers = useMemo(
    () => Array.from({ length: numPages }, (_, i) => i + 1),
    [numPages]
  );

  const activeMatchPage = matchPages[activeMatchIdx] ?? -1;

  if (error) {
    return (
      <BinaryInspectorBody
        blob={blob}
        file={file}
        onDownload={onDownload}
        onOpenExternal={onOpenExternal}
      />
    );
  }

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col">
      <div
        className={`compact-header surface-header flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 ${
          toolbarCompact ? 'py-1' : 'py-1.5'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded bg-[var(--bg-active)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-heading)]">
            PDF
          </span>
          <span className="truncate text-xs font-medium text-[var(--text-heading)]">
            {file.name}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => scrollToPage(currentPage - 1)}
            aria-label="Previous page"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              scrollToPage(Number(pageInput) || 1);
            }}
            className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]"
          >
            <input
              type="text"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => scrollToPage(Number(pageInput) || currentPage)}
              aria-label="Current page number"
              className="h-7 w-11 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] text-center text-xs text-[var(--text-heading)] tabular-nums focus:border-[var(--border-strong)] focus:outline-none"
            />
            <span className="tabular-nums">of {numPages || '…'}</span>
          </form>
          <button
            type="button"
            disabled={currentPage >= numPages}
            onClick={() => scrollToPage(currentPage + 1)}
            aria-label="Next page"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>

          <div className="ml-1 inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('single')}
              title="Single page view"
              aria-pressed={viewMode === 'single'}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                viewMode === 'single'
                  ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
              }`}
            >
              <Square className="h-3 w-3" />
              <span className="hidden sm:inline">Single</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('all')}
              title="Scroll all pages"
              aria-pressed={viewMode === 'all'}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                viewMode === 'all'
                  ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
              }`}
            >
              <Layers className="h-3 w-3" />
              <span className="hidden sm:inline">All</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))))}
            aria-label="Zoom out"
            title="Zoom out"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-11 text-center text-[11px] text-[var(--text-muted)] tabular-nums">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.6, Number((s + 0.15).toFixed(2))))}
            aria-label="Zoom in"
            title="Zoom in"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleFitWidth()}
            aria-label="Fit width"
            title="Fit width"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Find in PDF"
            title="Find in PDF"
            className={`flex h-7 w-7 items-center justify-center rounded-md border ${
              searchOpen
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDownload}
            title="Download file"
            aria-label="Download PDF"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          {window.folioDesktop?.openVaultFileExternal && (
            <button
              type="button"
              onClick={onOpenExternal}
              title="Open in System Default App"
              aria-label="Open in System Default App"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {searchOpen && (
        <div className="surface-header flex shrink-0 items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-faint)]" />
          <input
            autoFocus
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              void runSearch(e.target.value);
            }}
            placeholder="Find text in PDF…"
            className="min-w-0 flex-1 bg-transparent text-xs text-[var(--text-heading)] placeholder:text-[var(--text-faint)] focus:outline-none"
          />
          {searchQuery && (
            <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {matchPages.length > 0
                ? `${activeMatchIdx + 1}/${matchPages.length} pages`
                : 'No matches'}
            </span>
          )}
          {matchPages.length > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const next = (activeMatchIdx - 1 + matchPages.length) % matchPages.length;
                  setActiveMatchIdx(next);
                  scrollToPage(matchPages[next]);
                }}
                className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] hover:bg-[var(--bg-hover)]"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = (activeMatchIdx + 1) % matchPages.length;
                  setActiveMatchIdx(next);
                  scrollToPage(matchPages[next]);
                }}
                className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] hover:bg-[var(--bg-hover)]"
              >
                Next
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
              setMatchPages([]);
            }}
            className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-heading)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 space-y-4 overflow-auto bg-[var(--bg-canvas)] p-5"
      >
        {!pdfDoc ? (
          <div className="py-16 text-center text-xs text-[var(--text-muted)]">
            Loading PDF pages…
          </div>
        ) : viewMode === 'single' ? (
          <PdfPageCanvas
            key={currentPage}
            pdfDoc={pdfDoc}
            pageNumber={currentPage}
            scale={scale}
            isCurrentMatch={currentPage === activeMatchPage}
          />
        ) : (
          pageNumbers.map((pageNum) => (
            <PdfPageCanvas
              key={pageNum}
              pdfDoc={pdfDoc}
              pageNumber={pageNum}
              scale={scale}
              isCurrentMatch={pageNum === activeMatchPage}
            />
          ))
        )}
      </div>
      {viewMode === 'all' && <BackToTopButton scrollRef={scrollRef} />}
    </div>
  );
}

function DocxViewerBody({
  blob,
  file,
  onConvertToMarkdown,
  onDownload,
  onOpenExternal,
}: {
  blob: Blob;
  file: VaultFile;
  onConvertToMarkdown: (title: string, markdown: string, folderId: string | null) => void;
  onDownload: () => void;
  onOpenExternal: () => void;
}) {
  const docxScrollRef = useRef<HTMLDivElement>(null);
  const [docxCompact, setDocxCompact] = useState(false);
  const [html, setHtml] = useState<string>('');
  const [viewMode, setViewMode] = useState<DocumentViewMode>(() =>
    getInitialDocumentViewMode(1, file.ext)
  );
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [formatHint, setFormatHint] = useState<string | null>(null);

  const logicalPages = useMemo(() => splitHtmlIntoLogicalPages(html, 10), [html]);

  useEffect(() => {
    let active = true;
    let revokeUrls: string[] = [];
    setLoading(true);
    setFormatHint(null);

    (async () => {
      try {
        const ext = file.ext.toLowerCase();
        if (ext === 'rtf') {
          const text = await blob.text();
          if (active) {
            setHtml(sanitizeHtmlForPreview(parseRtfToHtml(text)));
            setLoading(false);
          }
          return;
        }
        if (ext === 'odt') {
          const res = await parseOdtToHtml(blob);
          revokeUrls = res.revokeUrls;
          if (active) {
            setHtml(sanitizeHtmlForPreview(res.html));
            setLoading(false);
          }
          return;
        }
        if (ext === 'doc') {
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const lines = extractReadableStringsFromBinary(bytes, 4);
          const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          if (active) {
            setHtml(
              lines.length > 0
                ? lines.map((l) => `<p>${esc(l)}</p>`).join('\n')
                : '<p>(No readable text found inside this legacy .doc file.)</p>'
            );
            setFormatHint('Legacy DOC · extracted text');
            setLoading(false);
          }
          return;
        }
        const mammoth = await import('mammoth');
        const arrayBuffer = await blob.arrayBuffer();
        const result = await mammoth.convertToHtml({ arrayBuffer });
        if (active) {
          setHtml(sanitizeHtmlForPreview(result.value || '<p>(Empty document)</p>'));
          setLoading(false);
        }
      } catch {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const lines = extractReadableStringsFromBinary(bytes, 4);
        const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        if (active) {
          setHtml(
            lines.length > 0
              ? lines.map((l) => `<p>${esc(l)}</p>`).join('\n')
              : '<p>(Could not extract structured paragraphs from this document.)</p>'
          );
          setFormatHint('Extracted text view');
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
      for (const u of revokeUrls) URL.revokeObjectURL(u);
    };
  }, [blob, file.ext]);

  useEffect(() => {
    setCurrentPageIdx(0);
    setViewMode(getInitialDocumentViewMode(logicalPages.length, file.ext));
  }, [file.ext, file.storageKey, logicalPages.length]);

  const handleConvert = () => {
    const baseTitle = file.name.replace(/\.(docx|doc|rtf|odt)$/i, '').trim() || 'Converted Document';
    const md = htmlToSimpleMarkdown(html);
    onConvertToMarkdown(baseTitle, md || `# ${baseTitle}\n`, file.folderId);
  };

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col">
      <div
        className={`compact-header surface-header flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 ${
          docxCompact ? 'py-1' : 'py-1.5'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded bg-[var(--bg-active)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-heading)]">
            {getFileBadgeLabel(file.ext)}
          </span>
          <span className="truncate text-xs font-medium text-[var(--text-heading)]">
            {file.name}
          </span>
          {formatHint && (
            <span className="hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] sm:inline">
              {formatHint}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {logicalPages.length > 0 && (
            <div className="inline-flex items-center gap-1">
              {viewMode === 'single' && logicalPages.length > 1 && (
                <>
                  <button
                    type="button"
                    disabled={currentPageIdx <= 0}
                    onClick={() => setCurrentPageIdx((i) => Math.max(0, i - 1))}
                    aria-label="Previous document page"
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[44px] text-center text-[11px] text-[var(--text-muted)] tabular-nums">
                    {currentPageIdx + 1}/{logicalPages.length}
                  </span>
                  <button
                    type="button"
                    disabled={currentPageIdx >= logicalPages.length - 1}
                    onClick={() => setCurrentPageIdx((i) => Math.min(logicalPages.length - 1, i + 1))}
                    aria-label="Next document page"
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <div className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('single')}
                  title="Single page view"
                  aria-pressed={viewMode === 'single'}
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                    viewMode === 'single'
                      ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
                  }`}
                >
                  <Square className="h-3 w-3" />
                  <span className="hidden sm:inline">Single</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('all')}
                  title="Scroll all pages"
                  aria-pressed={viewMode === 'all'}
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                    viewMode === 'all'
                      ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
                  }`}
                >
                  <Layers className="h-3 w-3" />
                  <span className="hidden sm:inline">All</span>
                </button>
              </div>
            </div>
          )}
          {html && (
            <button
              type="button"
              onClick={handleConvert}
              className="motion-press inline-flex h-7 items-center justify-center rounded-lg bg-[var(--accent)] px-3 text-[11px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] whitespace-nowrap"
            >
              Convert to Note
            </button>
          )}
          <button
            type="button"
            onClick={onDownload}
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            title="Download file"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          {window.folioDesktop?.openVaultFileExternal && (
            <button
              type="button"
              onClick={onOpenExternal}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              title="Open in System Default App"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div
        ref={docxScrollRef}
        onScroll={(e) => {
          const next = e.currentTarget.scrollTop > 48;
          if (next !== docxCompact) setDocxCompact(next);
        }}
        className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] px-5 py-7 sm:px-10"
      >
        {loading ? (
          <p className="py-12 text-center text-xs text-[var(--text-muted)]">
            Rendering document…
          </p>
        ) : viewMode === 'single' ? (
          <article
            className="docx-preview mx-auto max-w-[76ch] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-sm sm:p-11"
            dangerouslySetInnerHTML={{ __html: logicalPages[currentPageIdx] ?? html }}
          />
        ) : (
          <div className="space-y-6">
            {logicalPages.map((pageHtml, idx) => (
              <article
                key={idx}
                className="docx-preview mx-auto max-w-[76ch] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-sm sm:p-11"
                dangerouslySetInnerHTML={{ __html: pageHtml }}
              />
            ))}
          </div>
        )}
      </div>
      {viewMode === 'all' && <BackToTopButton scrollRef={docxScrollRef} />}
    </div>
  );
}

function SpreadsheetViewerBody({
  blob,
  file,
  onDownload,
  onOpenExternal,
}: {
  blob: Blob;
  file: VaultFile;
  onDownload: () => void;
  onOpenExternal: () => void;
}) {
  const [sheets, setSheets] = useState<Array<{ name: string; rows: string[][] }>>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [wrapCells, setWrapCells] = useState(false);
  const [sortState, setSortState] = useState<{ col: number; dir: 'asc' | 'desc' } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    (async () => {
      try {
        const XLSX = await import('xlsx');
        const arrayBuffer = await blob.arrayBuffer();
        const wb = XLSX.read(arrayBuffer, { type: 'array' });
        const parsed = wb.SheetNames.map((name) => {
          const ws = wb.Sheets[name];
          const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
            header: 1,
            defval: '',
          });
          return {
            name,
            rows: rawRows.slice(0, 1000).map((row) =>
              (Array.isArray(row) ? row : []).map((cell) => String(cell ?? ''))
            ),
          };
        });
        if (active) {
          setSheets(parsed);
          setActiveSheetIdx(0);
          setSortState(null);
        }
      } catch {
        if (active) setError('Could not parse this spreadsheet.');
      }
    })();
    return () => {
      active = false;
    };
  }, [blob]);

  const currentSheet = sheets[activeSheetIdx];
  const colCount = useMemo(() => {
    if (!currentSheet) return 0;
    return currentSheet.rows.reduce((max, r) => Math.max(max, r.length), 0);
  }, [currentSheet]);

  const filteredAndSortedRows = useMemo(() => {
    if (!currentSheet || currentSheet.rows.length <= 1) return [];
    const q = searchQuery.trim().toLowerCase();
    let body = currentSheet.rows.slice(1).map((row, idx) => ({ row, origRowNum: idx + 2 }));
    if (q) {
      body = body.filter(({ row }) => row.some((c) => c.toLowerCase().includes(q)));
    }
    if (sortState) {
      const { col, dir } = sortState;
      body = [...body].sort((a, b) => {
        const av = (a.row[col] ?? '').trim();
        const bv = (b.row[col] ?? '').trim();
        const an = Number(av.replace(/,/g, ''));
        const bn = Number(bv.replace(/,/g, ''));
        const bothNum = av !== '' && bv !== '' && Number.isFinite(an) && Number.isFinite(bn);
        const cmp = bothNum ? an - bn : av.localeCompare(bv);
        return dir === 'asc' ? cmp : -cmp;
      });
    }
    return body;
  }, [currentSheet, searchQuery, sortState]);

  const toggleSort = (colIdx: number) => {
    setSortState((prev) => {
      if (!prev || prev.col !== colIdx) return { col: colIdx, dir: 'asc' };
      if (prev.dir === 'asc') return { col: colIdx, dir: 'desc' };
      return null;
    });
  };

  if (error) {
    return (
      <BinaryInspectorBody
        blob={blob}
        file={file}
        onDownload={onDownload}
        onOpenExternal={onOpenExternal}
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-canvas)]">
      <div className="surface-header flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded bg-[var(--bg-active)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-heading)]">
            {getFileBadgeLabel(file.ext)}
          </span>
          <span className="truncate text-xs font-medium text-[var(--text-heading)]">
            {file.name}
          </span>
          {currentSheet && (
            <span className="hidden text-[11px] text-[var(--text-faint)] tabular-nums sm:inline">
              {filteredAndSortedRows.length} rows
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-[var(--text-faint)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter rows…"
              aria-label="Filter spreadsheet rows"
              className="h-7 w-36 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] pr-2 pl-7 text-xs text-[var(--text-heading)] placeholder:text-[var(--text-faint)] focus:border-[var(--border-strong)] focus:outline-none sm:w-44"
            />
          </div>
          <button
            type="button"
            onClick={() => setWrapCells((w) => !w)}
            aria-pressed={wrapCells}
            title="Toggle cell text wrapping"
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
              wrapCells
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <WrapText className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Wrap</span>
          </button>
          <button
            type="button"
            onClick={onDownload}
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            title="Download file"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          {window.folioDesktop?.openVaultFileExternal && (
            <button
              type="button"
              onClick={onOpenExternal}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              title="Open in System Default App"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-[var(--bg-canvas)] p-3">
        {!currentSheet ? (
          <p className="py-12 text-center text-xs text-[var(--text-muted)]">
            <FileSpreadsheet className="mx-auto mb-2 h-7 w-7 text-[var(--text-faint)]" />
            Loading spreadsheet…
          </p>
        ) : currentSheet.rows.length === 0 ? (
          <p className="py-12 text-center text-xs text-[var(--text-muted)]">Empty sheet.</p>
        ) : (
          <table className="w-max min-w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[var(--bg-surface)]">
              <tr>
                <th className="w-10 border border-[var(--border-subtle)] px-2 py-1.5 text-center text-[10px] text-[var(--text-faint)]">
                  #
                </th>
                {Array.from({ length: colCount }, (_, ci) => {
                  const isSorted = sortState?.col === ci;
                  return (
                    <th
                      key={ci}
                      className="border border-[var(--border-subtle)] p-0 font-semibold text-[var(--text-heading)]"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(ci)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-hover)]"
                      >
                        <span className="truncate">{currentSheet.rows[0]?.[ci] || `Col ${ci + 1}`}</span>
                        {isSorted ? (
                          sortState.dir === 'asc' ? (
                            <ArrowUp className="h-3 w-3 shrink-0 text-[var(--text-heading)]" />
                          ) : (
                            <ArrowDown className="h-3 w-3 shrink-0 text-[var(--text-heading)]" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3 w-3 shrink-0 text-[var(--text-faint)] opacity-60" />
                        )}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {filteredAndSortedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={colCount + 1}
                    className="border border-[var(--border-subtle)] py-10 text-center text-xs text-[var(--text-muted)]"
                  >
                    No matching rows.
                  </td>
                </tr>
              ) : (
                filteredAndSortedRows.map(({ row, origRowNum }) => (
                  <tr key={origRowNum} className="hover:bg-[var(--bg-hover)]">
                    <td className="border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2 py-1 text-center text-[10px] text-[var(--text-faint)] tabular-nums">
                      {origRowNum}
                    </td>
                    {Array.from({ length: colCount }, (_, ci) => (
                      <td
                        key={ci}
                        title={row[ci] ?? ''}
                        className={`border border-[var(--border-subtle)] px-3 py-1.5 text-[var(--text-secondary)] ${
                          wrapCells
                            ? 'max-w-[340px] whitespace-normal break-words align-top'
                            : 'max-w-[280px] truncate'
                        }`}
                      >
                        {row[ci] ?? ''}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {sheets.length > 0 && (
        <div className="surface-header flex shrink-0 items-center gap-1 overflow-x-auto border-t border-[var(--border-subtle)] px-2 py-1">
          {sheets.map((s, idx) => (
            <button
              key={s.name}
              type="button"
              onClick={() => {
                setActiveSheetIdx(idx);
                setSortState(null);
              }}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                idx === activeSheetIdx
                  ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                  : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export const DocumentViewer = memo(function DocumentViewer({
  file,
  onConvertToMarkdown,
  onNotify,
}: DocumentViewerProps) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [loading, setLoading] = useState(true);
  const notifiedMissingKeyRef = useRef<string | null>(null);

  const effectiveMimeType = useMemo(
    () => inferMimeTypeFromExt(file.ext, file.mimeType),
    [file.ext, file.mimeType]
  );
  const effectiveKind = useMemo(
    () => classifyFileKind(file.ext, effectiveMimeType),
    [file.ext, effectiveMimeType]
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setBlob(null);
    void readBinaryFile(file.storageKey, effectiveMimeType).then((loaded) => {
      if (!active) return;
      if (!loaded) {
        setBlob(null);
        setLoading(false);
        if (notifiedMissingKeyRef.current !== file.storageKey) {
          notifiedMissingKeyRef.current = file.storageKey;
          onNotify?.('File data missing—please re-upload this file');
        }
        return;
      }
      const typedBlob =
        loaded.type && loaded.type !== 'application/octet-stream'
          ? loaded
          : new Blob([loaded], { type: effectiveMimeType });
      notifiedMissingKeyRef.current = null;
      setBlob(typedBlob);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [file.storageKey, effectiveMimeType, onNotify]);

  const handleOpenExternal = useCallback(async () => {
    if (window.folioDesktop?.openVaultFileExternal) {
      const ok = await window.folioDesktop.openVaultFileExternal(file.storageKey);
      if (!ok) onNotify?.('Could not open file in system app');
      return;
    }
    if (blob) triggerBlobDownload(blob, file.name);
  }, [blob, file.name, file.storageKey, onNotify]);

  const handleDownload = useCallback(() => {
    if (blob) triggerBlobDownload(blob, file.name);
  }, [blob, file.name]);

  if (loading) {
    return (
      <div className="flex h-full flex-1 items-center justify-center bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]">
        Loading {file.name}…
      </div>
    );
  }

  if (!blob) {
    return (
      <div className="flex h-full flex-1 flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] p-6 text-center">
        <FileText className="h-9 w-9 text-[var(--text-faint)]" />
        <p className="text-sm font-medium text-[var(--text-heading)]">{file.name}</p>
        <p className="text-xs text-[var(--text-muted)]">
          File data missing—please re-upload this file
        </p>
      </div>
    );
  }

  if (effectiveKind === 'pdf') {
    return (
      <PdfViewerBody
        blob={blob}
        file={file}
        onOpenExternal={() => void handleOpenExternal()}
        onDownload={handleDownload}
      />
    );
  }

  if (effectiveKind === 'epub') {
    return (
      <EpubViewer
        blob={blob}
        file={file}
        onOpenExternal={() => void handleOpenExternal()}
        onDownload={handleDownload}
      />
    );
  }

  if (effectiveKind === 'pptx') {
    return (
      <PresentationViewer
        blob={blob}
        file={file}
        onConvertToMarkdown={onConvertToMarkdown}
        onOpenExternal={() => void handleOpenExternal()}
        onDownload={handleDownload}
      />
    );
  }

  if (effectiveKind === 'docx') {
    return (
      <DocxViewerBody
        blob={blob}
        file={file}
        onConvertToMarkdown={onConvertToMarkdown}
        onOpenExternal={() => void handleOpenExternal()}
        onDownload={handleDownload}
      />
    );
  }

  if (effectiveKind === 'xlsx') {
    return (
      <SpreadsheetViewerBody
        blob={blob}
        file={file}
        onOpenExternal={() => void handleOpenExternal()}
        onDownload={handleDownload}
      />
    );
  }

  if (effectiveKind === 'code') {
    return (
      <CodeViewerBody
        blob={blob}
        file={file}
        onConvertToMarkdown={onConvertToMarkdown}
        onOpenExternal={() => void handleOpenExternal()}
        onDownload={handleDownload}
        onNotify={onNotify}
      />
    );
  }

  if (effectiveKind === 'image') {
    return (
      <ImageViewerBody
        blob={blob}
        file={file}
        onOpenExternal={() => void handleOpenExternal()}
        onDownload={handleDownload}
      />
    );
  }

  if (effectiveKind === 'video' || effectiveKind === 'audio') {
    return (
      <MediaPlayerBody
        blob={blob}
        file={file}
        kind={effectiveKind}
        onOpenExternal={() => void handleOpenExternal()}
        onDownload={handleDownload}
      />
    );
  }

  if (effectiveKind === 'archive') {
    return (
      <ZipArchiveViewerBody
        blob={blob}
        file={file}
        onOpenExternal={() => void handleOpenExternal()}
        onDownload={handleDownload}
      />
    );
  }

  // Zero blocking fallback cards: inspect any unknown format inline as text or hex/ASCII
  return (
    <BinaryInspectorBody
      blob={blob}
      file={file}
      onOpenExternal={() => void handleOpenExternal()}
      onDownload={handleDownload}
    />
  );
});
