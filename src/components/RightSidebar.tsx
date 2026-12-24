import { memo, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  CornerDownLeft,
  Hash,
  Plus,
  X,
} from 'lucide-react';
import type { BacklinkEntry, OutgoingLinkEntry, TagEntry } from '../types/vault';

interface RightSidebarProps {
  activeNoteTitle: string | null;
  backlinks: BacklinkEntry[];
  outgoingLinks: OutgoingLinkEntry[];
  tags: TagEntry[];
  activeTagFilter: string | null;
  onOpenNoteById: (noteId: string) => void;
  onOpenWikiLink: (title: string) => void;
  onSelectTag: (tag: string) => void;
  onCloseMobile?: () => void;
}

export const RightSidebar = memo(function RightSidebar({
  activeNoteTitle,
  backlinks,
  outgoingLinks,
  tags,
  activeTagFilter,
  onOpenNoteById,
  onOpenWikiLink,
  onSelectTag,
  onCloseMobile,
}: RightSidebarProps) {
  const [backlinksOpen, setBacklinksOpen] = useState(true);
  const [outgoingOpen, setOutgoingOpen] = useState(true);
  const [tagsOpen, setTagsOpen] = useState(true);

  return (
    <aside
      aria-label="Connections and tags"
      className="flex h-full w-full flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-colors duration-180"
    >
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3.5">
        <span className="text-[13px] font-medium text-[var(--text-secondary)]">Connections</span>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close connections panel"
            className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
        {/* Backlinks Section */}
        <section className="py-2">
          <button
            type="button"
            onClick={() => setBacklinksOpen((prev) => !prev)}
            aria-expanded={backlinksOpen}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <span className="flex items-center gap-1.5">
              {backlinksOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-faint)]" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-[var(--text-faint)]" />
              )}
              <span>Backlinks</span>
            </span>
            <span className="font-mono text-[11px] font-normal text-[var(--text-muted)] tabular-nums">
              {backlinks.length}
            </span>
          </button>

          {backlinksOpen && (
            <div className="animate-pane mt-1 space-y-1 px-2.5 pb-1.5">
              {!activeNoteTitle ? (
                <p className="px-1.5 py-2 text-xs text-[var(--text-faint)]">
                  Select a note to inspect backlinks.
                </p>
              ) : backlinks.length === 0 ? (
                <p className="px-1.5 py-2 text-xs text-[var(--text-faint)]">
                  No notes link to &ldquo;{activeNoteTitle}&rdquo; yet.
                </p>
              ) : (
                backlinks.map((entry, idx) => (
                  <button
                    key={`${entry.sourceNoteId}-${entry.lineNumber}-${idx}`}
                    type="button"
                    onClick={() => {
                      onOpenNoteById(entry.sourceNoteId);
                      onCloseMobile?.();
                    }}
                    className="block w-full rounded-md border border-transparent p-2 text-left transition-colors duration-150 hover:border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                  >
                    <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-heading)]">
                      <CornerDownLeft className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />
                      <span className="truncate">{entry.sourceTitle}</span>
                    </div>
                    {entry.folderName && (
                      <div className="mt-0.5 pl-[18px] text-[11px] text-[var(--text-faint)]">
                        {entry.folderName} · Line {entry.lineNumber}
                      </div>
                    )}
                    <p className="mt-1 line-clamp-2 pl-[18px] text-xs leading-relaxed text-[var(--text-muted)]">
                      {entry.context}
                    </p>
                  </button>
                ))
              )}
            </div>
          )}
        </section>

        {/* Outgoing Links Section */}
        <section className="py-2">
          <button
            type="button"
            onClick={() => setOutgoingOpen((prev) => !prev)}
            aria-expanded={outgoingOpen}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <span className="flex items-center gap-1.5">
              {outgoingOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-faint)]" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-[var(--text-faint)]" />
              )}
              <span>Outgoing Links</span>
            </span>
            <span className="font-mono text-[11px] font-normal text-[var(--text-muted)] tabular-nums">
              {outgoingLinks.length}
            </span>
          </button>

          {outgoingOpen && (
            <div className="animate-pane mt-1 space-y-0.5 px-2.5 pb-1.5">
              {!activeNoteTitle ? (
                <p className="px-1.5 py-2 text-xs text-[var(--text-faint)]">
                  Select a note to see outgoing links.
                </p>
              ) : outgoingLinks.length === 0 ? (
                <p className="px-1.5 py-2 text-xs text-[var(--text-faint)]">
                  Add a [[wiki-link]] to connect this note to others.
                </p>
              ) : (
                outgoingLinks.map((link) => (
                  <button
                    key={link.targetTitle}
                    type="button"
                    onClick={() => {
                      onOpenWikiLink(link.targetTitle);
                      onCloseMobile?.();
                    }}
                    title={
                      link.exists
                        ? `Open "${link.targetTitle}"`
                        : `Create new note "${link.targetTitle}"`
                    }
                    className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors duration-150 hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {link.exists ? (
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                      ) : (
                        <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--accent-muted)]" />
                      )}
                      <span
                        className={`truncate ${
                          link.exists
                            ? 'text-[var(--text-primary)]'
                            : 'text-[var(--accent-muted)]'
                        }`}
                      >
                        {link.targetTitle}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-[var(--text-faint)] tabular-nums">
                      {link.exists ? link.count : 'new'}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </section>

        {/* Tag Explorer Section */}
        <section className="py-2">
          <button
            type="button"
            onClick={() => setTagsOpen((prev) => !prev)}
            aria-expanded={tagsOpen}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:text-[var(--text-heading)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <span className="flex items-center gap-1.5">
              {tagsOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-faint)]" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-[var(--text-faint)]" />
              )}
              <span>Tags</span>
            </span>
            <span className="font-mono text-[11px] font-normal text-[var(--text-muted)] tabular-nums">
              {tags.length}
            </span>
          </button>

          {tagsOpen && (
            <div className="animate-pane mt-1 space-y-0.5 px-2.5 pb-3">
              {tags.length === 0 ? (
                <p className="px-1.5 py-2 text-xs text-[var(--text-faint)]">
                  Add #tags in any note to organize your vault.
                </p>
              ) : (
                tags.map((entry) => {
                  const isSelected = activeTagFilter === entry.tag;
                  return (
                    <button
                      key={entry.tag}
                      type="button"
                      onClick={() => onSelectTag(entry.tag)}
                      className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[13px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                        isSelected
                          ? 'bg-[var(--bg-active)] text-[var(--accent-text)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Hash
                          className={`h-3 w-3 shrink-0 ${
                            isSelected ? 'text-[var(--accent-text)]' : 'text-[var(--text-faint)]'
                          }`}
                        />
                        <span className="truncate">{entry.tag}</span>
                      </span>
                      <span className="ml-2 shrink-0 font-mono text-[11px] text-[var(--text-faint)] tabular-nums">
                        {entry.count}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
});
