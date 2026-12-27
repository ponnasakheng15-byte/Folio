import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Layers,
  MessageSquareText,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import JSZip from 'jszip';
import type { VaultFile } from '../../types/vault';
import { naturalSortSlidePaths, resolveZipRelativePath } from '../../utils/documentParsers';
import { getFileBadgeLabel } from '../../utils/fileStore';
import { extractReadableStringsFromBinary } from '../../utils/rtfParser';
import {
  getInitialDocumentViewMode,
  isMultiPageFileExtension,
  type DocumentViewMode,
} from '../../utils/viewerState';
import { BackToTopButton } from '../BackToTopButton';

interface SlideElementTable {
  kind: 'table';
  rows: string[][];
}

interface SlideElementText {
  kind: 'heading' | 'bullet' | 'paragraph';
  text: string;
  level: number;
}

interface SlideElementImage {
  kind: 'image';
  src: string;
  alt: string;
}

type SlideElement = SlideElementText | SlideElementTable | SlideElementImage;

interface ParsedSlide {
  index: number;
  title: string;
  elements: SlideElement[];
  notes: string;
}

function getAllByLocalName(parent: Element | Document, localName: string): Element[] {
  const out: Element[] = [];
  const all = parent.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName === localName) out.push(el);
  }
  return out;
}

function getDirectChildrenByLocalName(parent: Element, localName: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < parent.children.length; i++) {
    const ch = parent.children[i];
    if (ch.localName === localName) out.push(ch);
  }
  return out;
}

function extractParagraphText(pEl: Element): string {
  const texts = getAllByLocalName(pEl, 't');
  let out = '';
  for (const t of texts) {
    out += t.textContent ?? '';
  }
  return out.replace(/\s+/g, ' ').trim();
}

function mimeFromExt(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    bmp: 'image/bmp',
  };
  return map[ext] ?? 'application/octet-stream';
}

async function parsePptxBlob(
  blob: Blob
): Promise<{ slides: ParsedSlide[]; revokeUrls: string[]; warning?: string }> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const parser = new DOMParser();
  const revokeUrls: string[] = [];
  const mediaCache = new Map<string, string>();

  const getMediaUrl = async (targetPath: string): Promise<string | null> => {
    if (mediaCache.has(targetPath)) return mediaCache.get(targetPath)!;
    const entry = zip.file(targetPath);
    if (!entry) return null;
    try {
      const bytes = await entry.async('uint8array');
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const url = URL.createObjectURL(new Blob([copy], { type: mimeFromExt(targetPath) }));
      revokeUrls.push(url);
      mediaCache.set(targetPath, url);
      return url;
    } catch {
      return null;
    }
  };

  const slidePaths = naturalSortSlidePaths(
    Object.keys(zip.files).filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
  );

  const slides: ParsedSlide[] = [];

  for (let i = 0; i < slidePaths.length; i++) {
    const slidePath = slidePaths[i];
    const xmlStr = await zip.file(slidePath)?.async('string');
    if (!xmlStr) continue;
    const doc = parser.parseFromString(xmlStr, 'application/xml');

    // Parse slide relationships for images & speaker notes
    const relsPath = slidePath.replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels';
    const relsMap = new Map<string, { target: string; type: string }>();
    const relsStr = await zip.file(relsPath)?.async('string');
    if (relsStr) {
      const relsDoc = parser.parseFromString(relsStr, 'application/xml');
      for (const rel of getAllByLocalName(relsDoc, 'Relationship')) {
        const id = rel.getAttribute('Id') ?? '';
        const target = rel.getAttribute('Target') ?? '';
        const type = rel.getAttribute('Type') ?? '';
        if (id && target) {
          relsMap.set(id, { target: resolveZipRelativePath(slidePath, target), type });
        }
      }
    }

    let title = '';
    const elements: SlideElement[] = [];

    // Shapes (p:sp)
    for (const sp of getAllByLocalName(doc, 'sp')) {
      const ph = getAllByLocalName(sp, 'ph')[0];
      const phType = ph?.getAttribute('type') ?? '';
      const isTitle = phType === 'title' || phType === 'ctrTitle';
      const pEls = getAllByLocalName(sp, 'p');
      for (const pEl of pEls) {
        const txt = extractParagraphText(pEl);
        if (!txt) continue;
        const pPr = getDirectChildrenByLocalName(pEl, 'pPr')[0];
        const lvl = Number(pPr?.getAttribute('lvl') ?? '0') || 0;
        const hasBullet =
          Boolean(pPr && (getDirectChildrenByLocalName(pPr, 'buChar').length > 0 || getDirectChildrenByLocalName(pPr, 'buAutoNum').length > 0));
        if (isTitle && !title) {
          title = txt;
          elements.push({ kind: 'heading', text: txt, level: 0 });
        } else if (isTitle) {
          elements.push({ kind: 'heading', text: txt, level: 0 });
        } else if (hasBullet || lvl > 0) {
          elements.push({ kind: 'bullet', text: txt, level: lvl });
        } else {
          elements.push({ kind: 'paragraph', text: txt, level: lvl });
        }
      }
    }

    // Tables (a:tbl)
    for (const tbl of getAllByLocalName(doc, 'tbl')) {
      const rows: string[][] = [];
      for (const tr of getDirectChildrenByLocalName(tbl, 'tr')) {
        const cells = getDirectChildrenByLocalName(tr, 'tc').map((tc) =>
          getAllByLocalName(tc, 'p').map(extractParagraphText).filter(Boolean).join(' ')
        );
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length > 0) {
        elements.push({ kind: 'table', rows });
      }
    }

    // Embedded images (p:pic)
    for (const pic of getAllByLocalName(doc, 'pic')) {
      const blip = getAllByLocalName(pic, 'blip')[0];
      const rId =
        blip?.getAttribute('r:embed') ||
        blip?.getAttributeNS(
          'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
          'embed'
        ) ||
        '';
      const rel = rId ? relsMap.get(rId) : undefined;
      if (rel && rel.target) {
        const url = await getMediaUrl(rel.target);
        if (url) {
          const cNvPr = getAllByLocalName(pic, 'cNvPr')[0];
          const alt = cNvPr?.getAttribute('descr') || cNvPr?.getAttribute('name') || `Slide ${i + 1} image`;
          elements.push({ kind: 'image', src: url, alt });
        }
      }
    }

    // Speaker notes
    let notes = '';
    for (const rel of relsMap.values()) {
      if (/notesSlide/i.test(rel.type) || /notesSlides\//i.test(rel.target)) {
        const notesStr = await zip.file(rel.target)?.async('string');
        if (notesStr) {
          const nDoc = parser.parseFromString(notesStr, 'application/xml');
          notes = getAllByLocalName(nDoc, 'p')
            .map(extractParagraphText)
            .filter((line) => line && !/^\d+$/.test(line))
            .join('\n');
        }
      }
    }

    slides.push({
      index: i + 1,
      title: title || `Slide ${i + 1}`,
      elements,
      notes,
    });
  }

  return { slides, revokeUrls };
}

async function parseOdpBlob(
  blob: Blob
): Promise<{ slides: ParsedSlide[]; revokeUrls: string[] }> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const parser = new DOMParser();
  const revokeUrls: string[] = [];
  const contentStr = await zip.file('content.xml')?.async('string');
  if (!contentStr) return { slides: [], revokeUrls };

  const doc = parser.parseFromString(contentStr, 'application/xml');
  const pages = getAllByLocalName(doc, 'page');
  const slides: ParsedSlide[] = [];

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const pageName = page.getAttribute('draw:name') || `Slide ${i + 1}`;
    const elements: SlideElement[] = [];
    let title = '';

    for (const frame of getAllByLocalName(page, 'frame')) {
      const presClass = frame.getAttribute('presentation:class') ?? '';
      const isTitle = presClass === 'title';

      for (const pEl of getAllByLocalName(frame, 'p')) {
        const txt = (pEl.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (!txt) continue;
        if (isTitle && !title) {
          title = txt;
          elements.push({ kind: 'heading', text: txt, level: 0 });
        } else if (presClass === 'outline' || pEl.parentElement?.localName === 'list-item') {
          elements.push({ kind: 'bullet', text: txt, level: 0 });
        } else {
          elements.push({ kind: 'paragraph', text: txt, level: 0 });
        }
      }

      for (const img of getAllByLocalName(frame, 'image')) {
        const href = img.getAttribute('xlink:href') ?? '';
        if (!href) continue;
        const entry = zip.file(href);
        if (entry) {
          const bytes = await entry.async('uint8array');
          const copy = new Uint8Array(bytes.byteLength);
          copy.set(bytes);
          const url = URL.createObjectURL(new Blob([copy], { type: mimeFromExt(href) }));
          revokeUrls.push(url);
          elements.push({ kind: 'image', src: url, alt: href.split('/').pop() ?? 'image' });
        }
      }
    }

    let notes = '';
    const notesEl = getAllByLocalName(page, 'notes')[0];
    if (notesEl) {
      notes = getAllByLocalName(notesEl, 'p')
        .map((p) => (p.textContent ?? '').trim())
        .filter(Boolean)
        .join('\n');
    }

    slides.push({
      index: i + 1,
      title: title || pageName,
      elements,
      notes,
    });
  }

  return { slides, revokeUrls };
}

function slidesToMarkdown(fileName: string, slides: ParsedSlide[]): string {
  const base = fileName.replace(/\.(pptx|ppt|odp)$/i, '').trim() || 'Presentation';
  const blocks = [`# ${base}`];
  for (const slide of slides) {
    blocks.push(`\n---\n\n## Slide ${slide.index}: ${slide.title}`);
    for (const el of slide.elements) {
      if (el.kind === 'heading') {
        if (el.text !== slide.title) blocks.push(`### ${el.text}`);
      } else if (el.kind === 'bullet') {
        blocks.push(`${'  '.repeat(el.level)}- ${el.text}`);
      } else if (el.kind === 'paragraph') {
        blocks.push(el.text);
      } else if (el.kind === 'table' && el.rows.length > 0) {
        const header = `| ${el.rows[0].map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`;
        const sep = `| ${el.rows[0].map(() => '---').join(' | ')} |`;
        const body = el.rows
          .slice(1)
          .map((r) => `| ${r.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`)
          .join('\n');
        blocks.push([header, sep, body].filter(Boolean).join('\n'));
      }
    }
    if (slide.notes) {
      blocks.push(`\n> **Speaker Notes:** ${slide.notes.replace(/\n/g, '\n> ')}`);
    }
  }
  return blocks.join('\n\n').trim() + '\n';
}

function SlideCanvas({
  slide,
  zoom,
  total,
}: {
  slide: ParsedSlide;
  zoom: number;
  total: number;
}) {
  const hasExplicitHeading = slide.elements.some((e) => e.kind === 'heading');
  const images = slide.elements.filter((e): e is SlideElementImage => e.kind === 'image');
  const body = slide.elements.filter((e) => e.kind !== 'image');

  return (
    <div
      style={{ width: `${Math.round(840 * zoom)}px`, maxWidth: '100%' }}
      className="mx-auto transition-[width] duration-150"
    >
      <div className="relative flex aspect-[16/9] w-full flex-col overflow-hidden rounded-lg border border-[var(--border-strong)] bg-white p-7 text-zinc-900 shadow-lg sm:p-10">
        {/* Top subtle slide bar */}
        <div className="mb-3 flex shrink-0 items-center justify-between border-b border-zinc-200 pb-2 text-[10px] font-medium uppercase tracking-wider text-zinc-400">
          <span className="truncate">{slide.title}</span>
          <span className="tabular-nums">
            {slide.index} / {total}
          </span>
        </div>

        {/* Slide Body Content */}
        <div className="flex min-h-0 flex-1 gap-5 overflow-y-auto pr-1">
          <div className="min-w-0 flex-1 space-y-2.5">
            {!hasExplicitHeading && slide.title && (
              <h2 className="text-xl font-bold leading-tight text-zinc-950 sm:text-2xl">
                {slide.title}
              </h2>
            )}
            {body.length === 0 && images.length === 0 ? (
              <p className="pt-8 text-center text-xs text-zinc-400">
                (No text elements detected on this slide)
              </p>
            ) : (
              body.map((el, idx) => {
                if (el.kind === 'heading') {
                  return (
                    <h2
                      key={idx}
                      className="text-xl font-bold leading-tight tracking-tight text-zinc-950 sm:text-2xl"
                    >
                      {el.text}
                    </h2>
                  );
                }
                if (el.kind === 'bullet') {
                  return (
                    <div
                      key={idx}
                      style={{ paddingLeft: `${el.level * 18 + 14}px` }}
                      className="relative text-sm leading-relaxed text-zinc-800"
                    >
                      <span
                        aria-hidden="true"
                        style={{ left: `${el.level * 18}px` }}
                        className="absolute top-2 h-1.5 w-1.5 rounded-full bg-zinc-700"
                      />
                      {el.text}
                    </div>
                  );
                }
                if (el.kind === 'table') {
                  return (
                    <div key={idx} className="overflow-x-auto pt-1">
                      <table className="w-full border-collapse text-left text-xs">
                        <tbody>
                          {el.rows.map((row, ri) => (
                            <tr
                              key={ri}
                              className={ri === 0 ? 'bg-zinc-100 font-semibold text-zinc-900' : 'text-zinc-700'}
                            >
                              {row.map((cell, ci) => (
                                <td key={ci} className="border border-zinc-300 px-2.5 py-1.5">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                }
                return (
                  <p key={idx} className="text-sm leading-relaxed text-zinc-800">
                    {el.text}
                  </p>
                );
              })
            )}
          </div>

          {images.length > 0 && (
            <div className="flex w-[38%] shrink-0 flex-col gap-3 overflow-y-auto">
              {images.map((img, ii) => (
                <img
                  key={ii}
                  src={img.src}
                  alt={img.alt}
                  className="max-h-56 w-full rounded border border-zinc-200 bg-zinc-50 object-contain"
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PresentationViewer({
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
  const scrollRef = useRef<HTMLDivElement>(null);
  const [slides, setSlides] = useState<ParsedSlide[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [viewMode, setViewMode] = useState<DocumentViewMode>(() =>
    getInitialDocumentViewMode(1, isMultiPageFileExtension(file.ext))
  );
  const [zoom, setZoom] = useState(1);
  const [notesOpen, setNotesOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [parseNote, setParseNote] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let urlsToRevoke: string[] = [];
    setLoading(true);
    setParseNote(null);

    (async () => {
      try {
        const ext = file.ext.toLowerCase();
        if (ext === 'pptx') {
          const res = await parsePptxBlob(blob);
          urlsToRevoke = res.revokeUrls;
          if (!active) return;
          setSlides(res.slides);
          setCurrentIdx(0);
          setViewMode(getInitialDocumentViewMode(res.slides.length, file.ext));
        } else if (ext === 'odp') {
          const res = await parseOdpBlob(blob);
          urlsToRevoke = res.revokeUrls;
          if (!active) return;
          setSlides(res.slides);
          setCurrentIdx(0);
          setViewMode(getInitialDocumentViewMode(res.slides.length, file.ext));
        } else {
          // Legacy binary .ppt / .key: extract readable text strings into slide cards
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const lines = extractReadableStringsFromBinary(bytes, 5);
          if (!active) return;
          const chunkSize = 10;
          const built: ParsedSlide[] = [];
          for (let i = 0; i < lines.length; i += chunkSize) {
            const chunk = lines.slice(i, i + chunkSize);
            built.push({
              index: built.length + 1,
              title: chunk[0] ?? `Slide ${built.length + 1}`,
              elements: chunk.slice(1).map((t) => ({ kind: 'bullet', text: t, level: 0 })),
              notes: '',
            });
          }
          const resolvedSlides: ParsedSlide[] =
            built.length > 0
              ? built
              : [{ index: 1, title: file.name, elements: [{ kind: 'paragraph', text: `Binary .${ext || 'ppt'} contains no readable text strings.`, level: 0 }], notes: '' }];
          setSlides(resolvedSlides);
          setParseNote(`${ext.toUpperCase() || 'PPT'} · extracted text view`);
          setCurrentIdx(0);
          setViewMode(getInitialDocumentViewMode(resolvedSlides.length, file.ext));
        }
      } catch {
        if (!active) return;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const fallbackLines = extractReadableStringsFromBinary(bytes, 5);
        setSlides([
          {
            index: 1,
            title: file.name,
            elements:
              fallbackLines.length > 0
                ? fallbackLines.slice(0, 24).map((t) => ({ kind: 'paragraph', text: t, level: 0 }))
                : [{ kind: 'paragraph', text: 'Could not extract structured slides from this file.', level: 0 }],
            notes: '',
          },
        ]);
        setParseNote('Text fallback extracted');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      for (const u of urlsToRevoke) URL.revokeObjectURL(u);
    };
  }, [blob, file.ext, file.name]);

  const activeSlide = slides[currentIdx];
  const goPrev = useCallback(() => setCurrentIdx((i) => Math.max(0, i - 1)), []);
  const goNext = useCallback(
    () => setCurrentIdx((i) => Math.min(Math.max(0, slides.length - 1), i + 1)),
    [slides.length]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === 'ArrowRight') goNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goPrev, goNext]);

  const handleConvert = useMemo(
    () => () => {
      const baseTitle = file.name.replace(/\.(pptx|ppt|odp|key)$/i, '').trim() || 'Presentation';
      onConvertToMarkdown(baseTitle, slidesToMarkdown(file.name, slides), file.folderId);
    },
    [file.folderId, file.name, onConvertToMarkdown, slides]
  );

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-canvas)]">
      {/* Toolbar */}
      <div className="surface-header flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded bg-[var(--bg-active)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-heading)]">
            {getFileBadgeLabel(file.ext)}
          </span>
          <span className="truncate text-xs font-medium text-[var(--text-heading)]">
            {file.name}
          </span>
          {parseNote && (
            <span className="hidden rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] sm:inline">
              {parseNote}
            </span>
          )}
        </div>

        {/* Slide navigation */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={currentIdx <= 0 || viewMode === 'all'}
            onClick={goPrev}
            aria-label="Previous slide"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[64px] text-center text-xs text-[var(--text-muted)] tabular-nums">
            {slides.length > 0 ? `${currentIdx + 1} of ${slides.length}` : '0 of 0'}
          </span>
          <button
            type="button"
            disabled={currentIdx >= slides.length - 1 || viewMode === 'all'}
            onClick={goNext}
            aria-label="Next slide"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <div className="ml-1 inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('single')}
              title="Single slide view"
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
              title="Scroll all slides"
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

        {/* Zoom + Speaker Notes + Convert + Utility */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
            aria-label="Zoom out slides"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-10 text-center text-[11px] text-[var(--text-muted)] tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
            aria-label="Zoom in slides"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setNotesOpen((v) => !v)}
            aria-pressed={notesOpen}
            title="Toggle speaker notes"
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
              notesOpen
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <MessageSquareText className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Notes</span>
          </button>
          <button
            type="button"
            onClick={handleConvert}
            disabled={slides.length === 0}
            className="motion-press inline-flex h-7 items-center justify-center rounded-lg bg-[var(--accent)] px-3 text-[11px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40 whitespace-nowrap"
          >
            Convert to Note
          </button>
          <button
            type="button"
            onClick={onDownload}
            title="Download file"
            aria-label="Download presentation"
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

      {/* Main slide area */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-auto bg-[var(--bg-canvas)] px-4 py-6 sm:px-8"
      >
        {loading ? (
          <p className="py-16 text-center text-xs text-[var(--text-muted)]">
            Parsing slides…
          </p>
        ) : slides.length === 0 ? (
          <p className="py-16 text-center text-xs text-[var(--text-muted)]">
            No slides found in this archive.
          </p>
        ) : viewMode === 'single' && activeSlide ? (
          <SlideCanvas slide={activeSlide} zoom={zoom} total={slides.length} />
        ) : (
          <div className="space-y-6">
            {slides.map((s) => (
              <SlideCanvas key={s.index} slide={s} zoom={zoom} total={slides.length} />
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Speaker Notes drawer */}
      {notesOpen && (
        <div className="surface-header max-h-40 shrink-0 overflow-y-auto border-t border-[var(--border-subtle)] px-4 py-3">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Speaker Notes {activeSlide ? `· Slide ${activeSlide.index}` : ''}
          </div>
          <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-secondary)]">
            {viewMode === 'single'
              ? activeSlide?.notes || 'No speaker notes for this slide.'
              : slides.map((s) => s.notes ? `[Slide ${s.index}] ${s.notes}` : '').filter(Boolean).join('\n\n') ||
                'No speaker notes in this presentation.'}
          </p>
        </div>
      )}

      {viewMode === 'all' && <BackToTopButton scrollRef={scrollRef} />}
    </div>
  );
}
