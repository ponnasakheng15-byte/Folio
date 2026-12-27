export type DocumentViewMode = 'single' | 'all';

export const DEFAULT_MULTI_PAGE_VIEW_MODE: DocumentViewMode = 'all';

export const MULTI_PAGE_EXTENSIONS = new Set([
  'pptx',
  'ppt',
  'odp',
  'key',
  'pdf',
  'docx',
  'doc',
  'odt',
]);

export function isMultiPageFileExtension(ext: string): boolean {
  const clean = ext.trim().toLowerCase().replace(/^\./, '');
  return MULTI_PAGE_EXTENSIONS.has(clean);
}

/**
 * Resolves the default view mode for any document/presentation viewer.
 * Multi-page/multi-slide formats and files with > 1 page/slide always default to 'all'.
 */
export function getInitialDocumentViewMode(
  pageOrSlideCount: number,
  extOrIsMultiPage: string | boolean
): DocumentViewMode {
  if (pageOrSlideCount > 1) return 'all';
  const isMulti =
    typeof extOrIsMultiPage === 'boolean'
      ? extOrIsMultiPage
      : isMultiPageFileExtension(extOrIsMultiPage);
  return isMulti ? DEFAULT_MULTI_PAGE_VIEW_MODE : 'single';
}

/**
 * Splits an HTML document string into logical pages for optional Single-page stepping
 * while keeping full continuous rendering intact in 'all' mode.
 */
export function splitHtmlIntoLogicalPages(rawHtml: string, blocksPerPage = 10): string[] {
  const trimmed = rawHtml.trim();
  if (!trimmed) return ['<p>(Empty document)</p>'];

  // Respect explicit page breaks when present
  const explicit = trimmed
    .split(/<hr[^>]*data-page-break[^>]*>|<div[^>]*page-break[^>]*><\/div>/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (explicit.length > 1) return explicit;

  // Match top-level block elements safely without requiring DOMParser in Node tests
  const blocks =
    trimmed.match(
      /<img\b[^>]*\/?>|<(h[1-6]|p|ul|ol|table|blockquote|pre|figure|div)\b[^>]*>[\s\S]*?<\/\1>/gi
    ) ?? [];
  if (blocks.length <= blocksPerPage) return [trimmed];

  const pages: string[] = [];
  for (let i = 0; i < blocks.length; i += blocksPerPage) {
    pages.push(blocks.slice(i, i + blocksPerPage).join('\n'));
  }
  return pages.length > 0 ? pages : [trimmed];
}
