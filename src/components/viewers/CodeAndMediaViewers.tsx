import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  ExternalLink,
  File as FileIcon,
  Folder as FolderIcon,
  FolderOpen,
  Grid,
  Maximize2,
  Music,
  Pencil,
  Save,
  Wand2,
  WrapText,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import hljs from 'highlight.js';
import JSZip from 'jszip';
import type { VaultFile } from '../../types/vault';
import {
  buildZipTree,
  detectHighlightLanguage,
  getDisplayLanguageLabel,
  prettyPrintCode,
  type ZipTreeNode,
} from '../../utils/documentParsers';
import { formatFileSize, getFileBadgeLabel, getFileExtension, saveBinaryFile } from '../../utils/fileStore';

function formatHexPreview(bytes: Uint8Array, limit = 1024): string {
  const slice = bytes.slice(0, limit);
  const lines: string[] = [];
  for (let i = 0; i < slice.length; i += 16) {
    const chunk = slice.slice(i, i + 16);
    const addr = i.toString(16).padStart(6, '0');
    const hex = Array.from(chunk)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ')
      .padEnd(47, ' ');
    const ascii = Array.from(chunk)
      .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.'))
      .join('');
    lines.push(`${addr}  ${hex}  |${ascii}|`);
  }
  return lines.join('\n');
}

export function CodeViewerBody({
  blob,
  file,
  onConvertToMarkdown,
  onDownload,
  onOpenExternal,
  onNotify,
}: {
  blob: Blob;
  file: VaultFile;
  onConvertToMarkdown: (title: string, markdown: string, folderId: string | null) => void;
  onDownload: () => void;
  onOpenExternal: () => void;
  onNotify?: (msg: string) => void;
}) {
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [wrap, setWrap] = useState(true);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [copied, setCopied] = useState(false);

  const lang = detectHighlightLanguage(file.ext);
  const langLabel = getDisplayLanguageLabel(file.ext);
  const canPretty = ['json', 'xml', 'html', 'htm', 'svg'].includes(file.ext.toLowerCase());

  useEffect(() => {
    let active = true;
    setLoading(true);
    void blob.text().then((txt) => {
      if (!active) return;
      setContent(txt);
      setDirty(false);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [blob]);

  const highlightedHtml = useMemo(() => {
    if (!content) return '';
    try {
      if (lang !== 'plaintext' && hljs.getLanguage(lang)) {
        return hljs.highlight(content, { language: lang, ignoreIllegals: true }).value;
      }
      return content
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    } catch {
      return content
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
  }, [content, lang]);

  const lineCount = useMemo(() => Math.max(1, content.split('\n').length), [content]);

  const handlePretty = () => {
    try {
      const formatted = prettyPrintCode(content, file.ext);
      setContent(formatted);
      setDirty(true);
      onNotify?.(`Formatted ${langLabel}`);
    } catch {
      onNotify?.(`Could not pretty-print ${langLabel}: invalid syntax`);
    }
  };

  const handleSave = async () => {
    const bytes = new TextEncoder().encode(content);
    const ok = await saveBinaryFile(file.storageKey, file.name, bytes, file.mimeType || 'text/plain');
    if (ok) {
      setDirty(false);
      onNotify?.(`Saved ${file.name}`);
    } else {
      onNotify?.(`Could not save ${file.name}`);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      onNotify?.('Clipboard copy unavailable');
    }
  };

  const handleConvert = () => {
    const base = file.name.replace(/\.[^.]+$/, '') || 'Note';
    const md =
      file.ext === 'txt' || file.ext === 'log'
        ? `# ${base}\n\n${content}`
        : `# ${base}\n\n\`\`\`${lang}\n${content}\n\`\`\`\n`;
    onConvertToMarkdown(base, md, file.folderId);
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-canvas)]">
      <div className="surface-header flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded bg-[var(--bg-active)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-heading)]">
            <Code2 className="h-3 w-3" />
            {langLabel}
          </span>
          <span className="truncate text-xs font-medium text-[var(--text-heading)]">
            {file.name}
          </span>
          <span className="hidden text-[11px] text-[var(--text-faint)] tabular-nums sm:inline">
            {lineCount} lines · {formatFileSize(file.size)}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setWrap((w) => !w)}
            aria-pressed={wrap}
            title="Toggle word wrap"
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
              wrap
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <WrapText className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Wrap</span>
          </button>
          {canPretty && (
            <button
              type="button"
              onClick={handlePretty}
              title={`Pretty-print ${langLabel}`}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Format</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            aria-pressed={editing}
            title="Toggle edit mode"
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
              editing
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Pencil className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{editing ? 'View' : 'Edit'}</span>
          </button>
          {dirty && (
            <button
              type="button"
              onClick={() => void handleSave()}
              className="motion-press inline-flex h-7 items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 text-[11px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
            >
              <Save className="h-3 w-3" />
              Save
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            title="Copy contents"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleConvert}
            title="Convert to Note"
            className="inline-flex h-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] whitespace-nowrap"
          >
            Convert to Note
          </button>
          <button
            type="button"
            onClick={onDownload}
            title="Download file"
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

      <div className="flex min-h-0 flex-1 overflow-auto bg-[var(--bg-code)]">
        {loading ? (
          <p className="w-full py-12 text-center text-xs text-[var(--text-muted)]">
            Loading file…
          </p>
        ) : editing ? (
          <div className="flex min-h-full w-full">
            <div
              aria-hidden="true"
              className="select-none border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-3 py-4 text-right font-mono text-[12px] leading-[1.6] text-[var(--text-faint)] tabular-nums"
            >
              {Array.from({ length: lineCount }, (_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <textarea
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                setDirty(true);
              }}
              spellCheck={false}
              aria-label={`Edit ${file.name}`}
              className={`min-h-full flex-1 resize-none bg-transparent p-4 font-mono text-[12.5px] leading-[1.6] text-[var(--text-primary)] focus:outline-none ${
                wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre overflow-x-auto'
              }`}
            />
          </div>
        ) : (
          <div className="flex min-h-full w-full">
            <div
              aria-hidden="true"
              className="select-none border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-3 py-4 text-right font-mono text-[12px] leading-[1.6] text-[var(--text-faint)] tabular-nums"
            >
              {Array.from({ length: lineCount }, (_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <pre
              className={`hljs min-w-0 flex-1 p-4 font-mono text-[12.5px] leading-[1.6] ${
                wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
              }`}
              dangerouslySetInnerHTML={{ __html: highlightedHtml || '&nbsp;' }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export function ImageViewerBody({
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
  const [url, setUrl] = useState('');
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  const [checker, setChecker] = useState(() => ['png', 'svg', 'webp', 'gif'].includes(file.ext.toLowerCase()));
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => {
    const objUrl = URL.createObjectURL(blob);
    setUrl(objUrl);
    return () => URL.revokeObjectURL(objUrl);
  }, [blob]);

  const numericZoom = zoom === 'fit' ? 1 : zoom;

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
          <span className="text-[11px] text-[var(--text-faint)] tabular-nums">
            {formatFileSize(file.size)}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setZoom('fit');
              setPan({ x: 0, y: 0 });
            }}
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
              zoom === 'fit'
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Maximize2 className="h-3 w-3" />
            Fit
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className={`h-7 rounded-md border px-2 text-[11px] font-medium tabular-nums ${
              zoom === 1
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            100%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.25, Number(((z === 'fit' ? 1 : z) - 0.25).toFixed(2))))}
            aria-label="Zoom out"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-10 text-center text-[11px] text-[var(--text-muted)] tabular-nums">
            {zoom === 'fit' ? 'Fit' : `${Math.round(zoom * 100)}%`}
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(4, Number(((z === 'fit' ? 1 : z) + 0.25).toFixed(2))))}
            aria-label="Zoom in"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setChecker((c) => !c)}
            aria-pressed={checker}
            title="Toggle transparency checkerboard"
            className={`flex h-7 w-7 items-center justify-center rounded-md border ${
              checker
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDownload}
            title="Download image"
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

      <div
        onPointerDown={(e) => {
          if (zoom === 'fit') return;
          dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          setPan({
            x: dragRef.current.px + (e.clientX - dragRef.current.x),
            y: dragRef.current.py + (e.clientY - dragRef.current.y),
          });
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        style={
          checker
            ? {
                backgroundImage:
                  'linear-gradient(45deg, rgba(128,128,128,0.18) 25%, transparent 25%), linear-gradient(-45deg, rgba(128,128,128,0.18) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(128,128,128,0.18) 75%), linear-gradient(-45deg, transparent 75%, rgba(128,128,128,0.18) 75%)',
                backgroundSize: '20px 20px',
                backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
              }
            : undefined
        }
        className={`flex flex-1 items-center justify-center overflow-hidden p-6 ${
          zoom === 'fit' ? '' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        {url && (
          <img
            src={url}
            alt={file.name}
            draggable={false}
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${numericZoom})`,
              transformOrigin: 'center center',
            }}
            className={`${
              zoom === 'fit' ? 'max-h-full max-w-full object-contain' : 'max-h-none max-w-none'
            } rounded-lg border border-[var(--border-subtle)] select-none`}
          />
        )}
      </div>
    </div>
  );
}

export function MediaPlayerBody({
  blob,
  file,
  kind,
  onDownload,
  onOpenExternal,
}: {
  blob: Blob;
  file: VaultFile;
  kind: 'video' | 'audio';
  onDownload: () => void;
  onOpenExternal: () => void;
}) {
  const [url, setUrl] = useState('');

  useEffect(() => {
    const objUrl = URL.createObjectURL(blob);
    setUrl(objUrl);
    return () => URL.revokeObjectURL(objUrl);
  }, [blob]);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-canvas)]">
      <div className="surface-header flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded bg-[var(--bg-active)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-heading)]">
            {getFileBadgeLabel(file.ext)}
          </span>
          <span className="truncate text-xs font-medium text-[var(--text-heading)]">
            {file.name}
          </span>
          <span className="text-[11px] text-[var(--text-faint)] tabular-nums">
            {formatFileSize(file.size)}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onDownload}
            title="Download file"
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

      <div className="flex flex-1 flex-col items-center justify-center p-6">
        {kind === 'video' ? (
          <div className="w-full max-w-4xl overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-black shadow-xl">
            {url && <video src={url} controls className="max-h-[75vh] w-full bg-black" />}
          </div>
        ) : (
          <div className="surface-card w-full max-w-lg rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-active)] text-[var(--text-heading)]">
                <Music className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[var(--text-heading)]">
                  {file.name}
                </div>
                <div className="text-xs text-[var(--text-muted)] tabular-nums">
                  {getFileBadgeLabel(file.ext)} · {formatFileSize(file.size)}
                </div>
              </div>
            </div>
            {url && <audio src={url} controls className="w-full" />}
          </div>
        )}
      </div>
    </div>
  );
}

export function ZipArchiveViewerBody({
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
  const [zipObj, setZipObj] = useState<JSZip | null>(null);
  const [tree, setTree] = useState<ZipTreeNode[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewImgUrl, setPreviewImgUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void blob
      .arrayBuffer()
      .then((ab) => JSZip.loadAsync(ab))
      .then((zip) => {
        if (!active) return;
        const entries = Object.values(zip.files).map((f) => ({
          path: f.name,
          isDir: f.dir,
          size: (f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0,
        }));
        setZipObj(zip);
        setTree(buildZipTree(entries));
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [blob]);

  useEffect(() => {
    return () => {
      if (previewImgUrl) URL.revokeObjectURL(previewImgUrl);
    };
  }, [previewImgUrl]);

  const handleSelectFile = async (node: ZipTreeNode) => {
    if (!zipObj || node.isDir) return;
    setSelectedPath(node.path);
    if (previewImgUrl) {
      URL.revokeObjectURL(previewImgUrl);
      setPreviewImgUrl(null);
    }
    setPreviewText(null);
    const entry = zipObj.file(node.path);
    if (!entry) return;
    const ext = getFileExtension(node.name);
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) {
      const bytes = await entry.async('uint8array');
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const mime = ext === 'svg' ? 'image/svg+xml' : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
      setPreviewImgUrl(URL.createObjectURL(new Blob([copy], { type: mime })));
      return;
    }
    const bytes = await entry.async('uint8array');
    const sample = bytes.slice(0, 512);
    const isBinary = sample.some((b) => b === 0);
    if (isBinary) {
      setPreviewText(formatHexPreview(bytes, 1024));
    } else {
      setPreviewText(new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 200_000)));
    }
  };

  const renderNode = (node: ZipTreeNode, depth: number) => {
    const isExp = expanded.has(node.path);
    const isSel = selectedPath === node.path;
    return (
      <div key={node.path}>
        <button
          type="button"
          onClick={() => {
            if (node.isDir) {
              setExpanded((prev) => {
                const next = new Set(prev);
                if (next.has(node.path)) next.delete(node.path);
                else next.add(node.path);
                return next;
              });
            } else {
              void handleSelectFile(node);
            }
          }}
          style={{ paddingLeft: `${depth * 14 + 8}px` }}
          className={`flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left text-xs transition-colors ${
            isSel
              ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
          }`}
        >
          {node.isDir ? (
            <>
              {isExp ? (
                <ChevronDown className="h-3 w-3 shrink-0 text-[var(--text-faint)]" />
              ) : (
                <ChevronRight className="h-3 w-3 shrink-0 text-[var(--text-faint)]" />
              )}
              {isExp ? (
                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              ) : (
                <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              )}
            </>
          ) : (
            <FileIcon className="ml-3.5 h-3.5 w-3.5 shrink-0 text-[var(--text-faint)]" />
          )}
          <span className="min-w-0 flex-1 truncate">{node.name}</span>
          {!node.isDir && node.size > 0 && (
            <span className="shrink-0 font-mono text-[10px] text-[var(--text-faint)] tabular-nums">
              {formatFileSize(node.size)}
            </span>
          )}
        </button>
        {node.isDir && isExp && node.children.map((ch) => renderNode(ch, depth + 1))}
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-canvas)]">
      <div className="surface-header flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded bg-[var(--bg-active)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-heading)]">
            ZIP
          </span>
          <span className="truncate text-xs font-medium text-[var(--text-heading)]">
            {file.name}
          </span>
          <span className="text-[11px] text-[var(--text-faint)] tabular-nums">
            {formatFileSize(file.size)}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onDownload}
            title="Download archive"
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

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="surface-sidebar w-64 shrink-0 overflow-y-auto border-r border-[var(--border-subtle)] p-2">
          {loading ? (
            <p className="p-3 text-xs text-[var(--text-muted)]">Reading archive…</p>
          ) : tree.length === 0 ? (
            <p className="p-3 text-xs text-[var(--text-muted)]">Empty archive.</p>
          ) : (
            tree.map((n) => renderNode(n, 0))
          )}
        </aside>
        <div className="flex-1 overflow-auto bg-[var(--bg-code)] p-4">
          {previewImgUrl ? (
            <div className="flex h-full items-center justify-center">
              <img
                src={previewImgUrl}
                alt={selectedPath ?? 'Preview'}
                className="max-h-full max-w-full rounded-lg border border-[var(--border-subtle)] object-contain"
              />
            </div>
          ) : previewText !== null ? (
            <div>
              <div className="mb-2 border-b border-[var(--border-subtle)] pb-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                {selectedPath}
              </div>
              <pre className="whitespace-pre-wrap break-words font-mono text-[12px] leading-[1.6] text-[var(--text-primary)]">
                {previewText}
              </pre>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
              Select a file from the archive tree to inspect it inline.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function BinaryInspectorBody({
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
  const [content, setContent] = useState<string>('');
  const [isText, setIsText] = useState(false);

  useEffect(() => {
    let active = true;
    void blob.arrayBuffer().then((ab) => {
      if (!active) return;
      const bytes = new Uint8Array(ab);
      const sample = bytes.slice(0, 512);
      const looksBinary = sample.some((b) => b === 0);
      if (!looksBinary) {
        setIsText(true);
        setContent(new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 200_000)));
      } else {
        setIsText(false);
        setContent(formatHexPreview(bytes, 1536));
      }
    });
    return () => {
      active = false;
    };
  }, [blob]);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-canvas)]">
      <div className="surface-header flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded bg-[var(--bg-active)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-heading)]">
            {getFileBadgeLabel(file.ext)}
          </span>
          <span className="truncate text-xs font-medium text-[var(--text-heading)]">
            {file.name}
          </span>
          <span className="text-[11px] text-[var(--text-muted)]">
            {isText ? 'Text Inspector' : 'Hex / ASCII Inspector'} · {formatFileSize(file.size)}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onDownload}
            title="Download file"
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
      <div className="flex-1 overflow-auto bg-[var(--bg-code)] p-4">
        <pre className="whitespace-pre-wrap break-words font-mono text-[12px] leading-[1.6] text-[var(--text-primary)]">
          {content || 'Inspecting bytes…'}
        </pre>
      </div>
    </div>
  );
}
