import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  List,
  Minus,
  Plus,
} from 'lucide-react';
import JSZip from 'jszip';
import type { VaultFile } from '../../types/vault';
import { resolveZipRelativePath } from '../../utils/documentParsers';
import { getFileBadgeLabel } from '../../utils/fileStore';
import { BackToTopButton } from '../BackToTopButton';

interface EpubChapter {
  id: string;
  label: string;
  path: string;
  html: string;
}

function sanitizeEpubHtml(rawHtml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  doc.querySelectorAll('script, style, iframe, object, embed, form, link').forEach((el) =>
    el.remove()
  );
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) el.removeAttribute(attr.name);
      if ((name === 'href' || name === 'src') && val.startsWith('javascript:')) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML;
}

export function EpubViewer({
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
  const scrollRef = useRef<HTMLDivElement>(null);
  const [chapters, setChapters] = useState<EpubChapter[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [tocOpen, setTocOpen] = useState(true);
  const [fontSize, setFontSize] = useState(15);
  const [bookTitle, setBookTitle] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const revokeUrls: string[] = [];
    setLoading(true);

    (async () => {
      try {
        const zip = await JSZip.loadAsync(await blob.arrayBuffer());
        const parser = new DOMParser();

        // 1. Locate OPF path from META-INF/container.xml
        let opfPath = '';
        const containerXml = await zip.file('META-INF/container.xml')?.async('string');
        if (containerXml) {
          const cDoc = parser.parseFromString(containerXml, 'application/xml');
          const rootfile = cDoc.getElementsByTagName('rootfile')[0];
          opfPath = rootfile?.getAttribute('full-path') ?? '';
        }
        if (!opfPath) {
          opfPath = Object.keys(zip.files).find((k) => k.endsWith('.opf')) ?? '';
        }

        const parsedChapters: EpubChapter[] = [];
        let title = file.name.replace(/\.epub$/i, '');

        if (opfPath && zip.file(opfPath)) {
          const opfXml = await zip.file(opfPath)!.async('string');
          const opfDoc = parser.parseFromString(opfXml, 'application/xml');
          const titleEl = Array.from(opfDoc.getElementsByTagName('*')).find(
            (el) => el.localName === 'title'
          );
          if (titleEl?.textContent?.trim()) title = titleEl.textContent.trim();

          const manifest = new Map<string, { href: string; mediaType: string }>();
          for (const item of Array.from(opfDoc.getElementsByTagName('item'))) {
            const id = item.getAttribute('id') ?? '';
            const href = item.getAttribute('href') ?? '';
            const mediaType = item.getAttribute('media-type') ?? '';
            if (id && href) {
              manifest.set(id, {
                href: resolveZipRelativePath(opfPath, href),
                mediaType,
              });
            }
          }

          // Optional NCX labels
          const labelByPath = new Map<string, string>();
          for (const entry of manifest.values()) {
            if (entry.mediaType.includes('ncx') || entry.href.endsWith('.ncx')) {
              const ncxXml = await zip.file(entry.href)?.async('string');
              if (ncxXml) {
                const nDoc = parser.parseFromString(ncxXml, 'application/xml');
                for (const nav of Array.from(nDoc.getElementsByTagName('navPoint'))) {
                  const text = nav.getElementsByTagName('text')[0]?.textContent?.trim() ?? '';
                  const src = nav.getElementsByTagName('content')[0]?.getAttribute('src') ?? '';
                  if (text && src) {
                    labelByPath.set(resolveZipRelativePath(entry.href, src), text);
                  }
                }
              }
            }
          }

          const spineIds = Array.from(opfDoc.getElementsByTagName('itemref')).map(
            (ref) => ref.getAttribute('idref') ?? ''
          );

          // Helper to inline images as blob URLs
          const rewriteImages = async (html: string, chapterPath: string) => {
            const hDoc = parser.parseFromString(html, 'text/html');
            for (const img of Array.from(hDoc.querySelectorAll('img'))) {
              const src = img.getAttribute('src') ?? '';
              if (!src || /^(https?:|data:)/i.test(src)) continue;
              const resolved = resolveZipRelativePath(chapterPath, src);
              const entry = zip.file(resolved);
              if (!entry) continue;
              const bytes = await entry.async('uint8array');
              const copy = new Uint8Array(bytes.byteLength);
              copy.set(bytes);
              const ext = resolved.split('.').pop()?.toLowerCase() ?? 'png';
              const mime =
                ext === 'jpg' || ext === 'jpeg'
                  ? 'image/jpeg'
                  : ext === 'gif'
                    ? 'image/gif'
                    : ext === 'svg'
                      ? 'image/svg+xml'
                      : 'image/png';
              const url = URL.createObjectURL(new Blob([copy], { type: mime }));
              revokeUrls.push(url);
              img.setAttribute('src', url);
            }
            return hDoc.body.innerHTML;
          };

          for (let i = 0; i < spineIds.length; i++) {
            const item = manifest.get(spineIds[i]);
            if (!item) continue;
            const raw = await zip.file(item.href)?.async('string');
            if (!raw) continue;
            const clean = sanitizeEpubHtml(raw);
            const withImages = await rewriteImages(clean, item.href);
            const fallbackHeading =
              raw.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i)?.[1]?.replace(/<[^>]+>/g, '').trim() ||
              `Chapter ${parsedChapters.length + 1}`;
            parsedChapters.push({
              id: spineIds[i] || `ch-${i}`,
              label: labelByPath.get(item.href) || fallbackHeading,
              path: item.href,
              html: withImages,
            });
          }
        }

        // Fallback if OPF wasn't structured cleanly
        if (parsedChapters.length === 0) {
          const htmlFiles = Object.keys(zip.files)
            .filter((k) => /\.(xhtml|html|htm)$/i.test(k))
            .sort();
          for (let i = 0; i < htmlFiles.length; i++) {
            const raw = await zip.file(htmlFiles[i])?.async('string');
            if (!raw) continue;
            parsedChapters.push({
              id: `raw-${i}`,
              label: htmlFiles[i].split('/').pop() || `Section ${i + 1}`,
              path: htmlFiles[i],
              html: sanitizeEpubHtml(raw),
            });
          }
        }

        if (active) {
          setBookTitle(title);
          setChapters(parsedChapters);
          setActiveIdx(0);
          setLoading(false);
        }
      } catch {
        if (active) {
          setChapters([]);
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
      for (const u of revokeUrls) URL.revokeObjectURL(u);
    };
  }, [blob, file.name]);

  const currentChapter = chapters[activeIdx];

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-canvas)]">
      {/* Header Toolbar */}
      <div className="surface-header flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setTocOpen((v) => !v)}
            aria-pressed={tocOpen}
            title="Toggle table of contents"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <span className="rounded bg-[var(--bg-active)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-heading)]">
            {getFileBadgeLabel(file.ext)}
          </span>
          <span className="truncate text-xs font-medium text-[var(--text-heading)]">
            {bookTitle || file.name}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={activeIdx <= 0}
            onClick={() => {
              setActiveIdx((i) => Math.max(0, i - 1));
              if (scrollRef.current) scrollRef.current.scrollTop = 0;
            }}
            aria-label="Previous chapter"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[54px] text-center text-[11px] text-[var(--text-muted)] tabular-nums">
            {chapters.length > 0 ? `${activeIdx + 1} / ${chapters.length}` : '0 / 0'}
          </span>
          <button
            type="button"
            disabled={activeIdx >= chapters.length - 1}
            onClick={() => {
              setActiveIdx((i) => Math.min(Math.max(0, chapters.length - 1), i + 1));
              if (scrollRef.current) scrollRef.current.scrollTop = 0;
            }}
            aria-label="Next chapter"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setFontSize((s) => Math.max(12, s - 1))}
            aria-label="Decrease reading font size"
            className="ml-1 flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="w-8 text-center text-[11px] text-[var(--text-muted)] tabular-nums">
            {fontSize}
          </span>
          <button
            type="button"
            onClick={() => setFontSize((s) => Math.min(24, s + 1))}
            aria-label="Increase reading font size"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onDownload}
            title="Download EPUB"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          {window.folioDesktop?.openVaultFileExternal && (
            <button
              type="button"
              onClick={onOpenExternal}
              title="Open in System Default App"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Content + Collapsible TOC */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {tocOpen && chapters.length > 0 && (
          <aside className="surface-sidebar w-56 shrink-0 overflow-y-auto border-r border-[var(--border-subtle)] p-2.5">
            <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Chapters ({chapters.length})
            </div>
            <div className="space-y-0.5">
              {chapters.map((ch, idx) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setActiveIdx(idx);
                    if (scrollRef.current) scrollRef.current.scrollTop = 0;
                  }}
                  className={`block w-full truncate rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                    idx === activeIdx
                      ? 'bg-[var(--bg-active)] font-medium text-[var(--text-heading)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
                  }`}
                >
                  {ch.label}
                </button>
              ))}
            </div>
          </aside>
        )}

        <div ref={scrollRef} className="relative flex-1 overflow-y-auto px-5 py-7 sm:px-10">
          {loading ? (
            <p className="py-12 text-center text-xs text-[var(--text-muted)]">
              Opening EPUB book…
            </p>
          ) : !currentChapter ? (
            <p className="py-12 text-center text-xs text-[var(--text-muted)]">
              No readable chapters found inside this EPUB archive.
            </p>
          ) : (
            <article
              style={{ fontSize: `${fontSize}px` }}
              className="docx-preview mx-auto max-w-[68ch] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 sm:p-10"
              dangerouslySetInnerHTML={{ __html: currentChapter.html }}
            />
          )}
        </div>
      </div>
      <BackToTopButton scrollRef={scrollRef} />
    </div>
  );
}
