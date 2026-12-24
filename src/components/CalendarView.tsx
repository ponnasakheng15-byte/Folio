import { memo, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ExternalLink,
  FilePlus2,
  FileText,
  X,
} from 'lucide-react';
import type { Note } from '../types/vault';
import {
  WEEKDAY_LABELS,
  buildDateNoteCountMap,
  formatMonthLabel,
  formatReadableDate,
  getMonthGridDays,
  getNotesForDate,
  getTodayDateKey,
  parseDateKey,
  shiftMonth,
} from '../utils/calendar';

interface CalendarViewProps {
  notes: Note[];
  onCreateNoteForDate: (dateKey: string) => Note;
  onUpdateNoteContent: (noteId: string, newContent: string) => void;
  onUpdateNoteTitle: (noteId: string, newTitle: string) => void;
  onOpenNoteInEditor: (noteId: string) => void;
  onClose: () => void;
}

export const CalendarView = memo(function CalendarView({
  notes,
  onCreateNoteForDate,
  onUpdateNoteContent,
  onUpdateNoteTitle,
  onOpenNoteInEditor,
  onClose,
}: CalendarViewProps) {
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const initialDate = useMemo(() => parseDateKey(todayKey) ?? { year: 2026, month: 11, day: 24 }, [todayKey]);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [slideDir, setSlideDir] = useState<'next' | 'prev'>('next');
  const [yearInput, setYearInput] = useState(String(initialDate.year));
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);

  const noteCountMap = useMemo(() => buildDateNoteCountMap(notes), [notes]);
  const gridCells = useMemo(
    () => getMonthGridDays(viewYear, viewMonth, todayKey),
    [viewYear, viewMonth, todayKey]
  );
  const selectedDayNotes = useMemo(
    () => getNotesForDate(notes, selectedDateKey),
    [notes, selectedDateKey]
  );

  const activeDayNote = useMemo(() => {
    if (selectedDayNotes.length === 0) return null;
    if (editingNoteId) {
      return selectedDayNotes.find((n) => n.id === editingNoteId) ?? selectedDayNotes[0];
    }
    return selectedDayNotes[0];
  }, [selectedDayNotes, editingNoteId]);

  const navigateMonth = (delta: number) => {
    setSlideDir(delta >= 0 ? 'next' : 'prev');
    const next = shiftMonth(viewYear, viewMonth, delta);
    setViewYear(next.year);
    setViewMonth(next.month);
    setYearInput(String(next.year));
  };

  const handleJumpYear = (raw: string) => {
    setYearInput(raw);
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed >= 1900 && parsed <= 2200) {
      setSlideDir(parsed >= viewYear ? 'next' : 'prev');
      setViewYear(parsed);
    }
  };

  const handleGoToday = () => {
    const t = parseDateKey(todayKey);
    if (!t) return;
    setSlideDir(t.year * 12 + t.month >= viewYear * 12 + viewMonth ? 'next' : 'prev');
    setViewYear(t.year);
    setViewMonth(t.month);
    setYearInput(String(t.year));
    setSelectedDateKey(todayKey);
    setEditingNoteId(null);
  };

  const handleSelectDay = (dateKey: string, cellYear: number, cellMonth: number) => {
    if (cellYear !== viewYear || cellMonth !== viewMonth) {
      setSlideDir(cellYear * 12 + cellMonth >= viewYear * 12 + viewMonth ? 'next' : 'prev');
      setViewYear(cellYear);
      setViewMonth(cellMonth);
      setYearInput(String(cellYear));
    }
    setSelectedDateKey(dateKey);
    setEditingNoteId(null);
  };

  const handleCreateForSelectedDate = () => {
    const created = onCreateNoteForDate(selectedDateKey);
    setEditingNoteId(created.id);
  };

  const monthNoteTotal = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    let total = 0;
    for (const [k, count] of noteCountMap.entries()) {
      if (k.startsWith(prefix)) total += count;
    }
    return total;
  }, [noteCountMap, viewYear, viewMonth]);

  return (
    <section
      aria-label="Calendar view"
      className="animate-view flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Calendar Header Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <CalendarIcon className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
          <h1 className="truncate text-sm font-semibold text-[var(--text-heading)]">Calendar</h1>
          <span className="hidden font-mono text-[11px] text-[var(--text-muted)] tabular-nums sm:inline">
            {monthNoteTotal} {monthNoteTotal === 1 ? 'note' : 'notes'} this month
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleGoToday}
            className="motion-press rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] whitespace-nowrap"
          >
            Today
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close calendar view"
            className="motion-press inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] whitespace-nowrap"
          >
            <X className="h-3.5 w-3.5" />
            <span>Done</span>
          </button>
        </div>
      </header>

      {/* Main Split: Calendar Grid + Selected Date Notes Panel */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        {/* Left: Month/Year Navigation & Grid */}
        <div className="flex flex-1 flex-col overflow-y-auto p-4 sm:p-6">
          {/* Navigation Strip */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-[var(--text-heading)] sm:text-xl">
              {formatMonthLabel(viewYear, viewMonth)}
            </h2>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => navigateMonth(-12)}
                aria-label="Previous year"
                title="Previous year"
                className="motion-press flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
              >
                <ChevronsLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => navigateMonth(-1)}
                aria-label="Previous month"
                title="Previous month"
                className="motion-press flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <input
                type="number"
                min={1900}
                max={2200}
                value={yearInput}
                onChange={(e) => handleJumpYear(e.target.value)}
                onBlur={() => setYearInput(String(viewYear))}
                aria-label="Jump to year"
                title="Type any year (1900–2200) to jump"
                className="h-8 w-[4.5rem] rounded-md border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-center font-mono text-xs font-medium text-[var(--text-heading)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
              />

              <button
                type="button"
                onClick={() => navigateMonth(1)}
                aria-label="Next month"
                title="Next month"
                className="motion-press flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => navigateMonth(12)}
                aria-label="Next year"
                title="Next year"
                className="motion-press flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
              >
                <ChevronsRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center">
            {WEEKDAY_LABELS.map((day) => (
              <div
                key={day}
                className="py-1 font-mono text-[11px] font-medium text-[var(--text-muted)] uppercase"
              >
                {day}
              </div>
            ))}
          </div>

          {/* Animated 6x7 Month Grid */}
          <div
            key={`${viewYear}-${viewMonth}`}
            className={`grid min-h-0 flex-1 grid-cols-7 grid-rows-6 gap-1.5 ${
              slideDir === 'next' ? 'animate-cal-next' : 'animate-cal-prev'
            }`}
          >
            {gridCells.map((cell) => {
              const count = noteCountMap.get(cell.dateKey) ?? 0;
              const isSelected = cell.dateKey === selectedDateKey;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => handleSelectDay(cell.dateKey, cell.year, cell.month)}
                  aria-label={`${formatReadableDate(cell.dateKey)}${count > 0 ? `, ${count} ${count === 1 ? 'note' : 'notes'}` : ''}`}
                  aria-pressed={isSelected}
                  className={`motion-press relative flex min-h-[54px] flex-col items-center justify-between rounded-lg border p-2 text-sm tabular-nums sm:min-h-[68px] ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-heading)] shadow-sm'
                      : cell.isToday
                        ? 'border-[var(--accent)]/60 bg-[var(--bg-surface)] text-[var(--accent-text)]'
                        : cell.isCurrentMonth
                          ? 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/55 text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]'
                          : 'border-transparent bg-transparent text-[var(--text-faint)] hover:bg-[var(--bg-hover)]/60'
                  }`}
                >
                  <span
                    className={`font-medium ${
                      cell.isToday && !isSelected ? 'font-semibold text-[var(--accent-text)]' : ''
                    }`}
                  >
                    {cell.day}
                  </span>

                  {count > 0 ? (
                    <span className="flex items-center gap-1" aria-hidden="true">
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                      {count > 1 && (
                        <span className="font-mono text-[10px] leading-none text-[var(--accent-text)]">
                          {count}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="h-1.5" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Selected Date Notes Panel */}
        <aside className="flex min-h-[260px] w-full flex-col border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] lg:min-h-0 lg:w-[340px] lg:border-t-0 lg:border-l">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
            <div className="min-w-0">
              <div className="truncate text-[13px] font-semibold text-[var(--text-heading)]">
                {formatReadableDate(selectedDateKey)}
              </div>
              <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                {selectedDayNotes.length} {selectedDayNotes.length === 1 ? 'entry' : 'entries'}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCreateForSelectedDate}
              className="motion-press inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>Add Note</span>
            </button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
            {selectedDayNotes.length === 0 ? (
              <div className="animate-pane flex flex-1 flex-col items-center justify-center px-4 py-10 text-center">
                <FileText className="mb-2.5 h-8 w-8 text-[var(--text-faint)]" />
                <p className="text-[13px] font-medium text-[var(--text-secondary)]">
                  No notes for this date
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Capture a daily reflection, meeting summary, or task list attached to{' '}
                  <span className="font-mono">{selectedDateKey}</span>.
                </p>
                <button
                  type="button"
                  onClick={handleCreateForSelectedDate}
                  className="motion-lift mt-4 inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-heading)] hover:bg-[var(--bg-hover)]"
                >
                  <FilePlus2 className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  <span>Create {selectedDateKey}</span>
                </button>
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col gap-3" key={selectedDateKey}>
                {/* Note selector list if multiple notes exist for the same day */}
                {selectedDayNotes.length > 1 && (
                  <div className="space-y-1">
                    {selectedDayNotes.map((dayNote, idx) => {
                      const active = activeDayNote?.id === dayNote.id;
                      return (
                        <button
                          key={dayNote.id}
                          type="button"
                          onClick={() => setEditingNoteId(dayNote.id)}
                          style={{ ['--stagger-i' as string]: idx }}
                          className={`stagger-item motion-press flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs ${
                            active
                              ? 'border-[var(--accent)]/50 bg-[var(--bg-active)] text-[var(--text-heading)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          <span className="truncate font-medium">{dayNote.title}</span>
                          <FileText className="h-3 w-3 shrink-0 opacity-60" />
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Inline quick editor for active date note */}
                {activeDayNote && (
                  <div
                    key={activeDayNote.id}
                    className="stagger-item flex min-h-0 flex-1 flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden"
                    style={{ ['--stagger-i' as string]: 1 }}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
                      <input
                        type="text"
                        value={activeDayNote.title}
                        onChange={(e) => onUpdateNoteTitle(activeDayNote.id, e.target.value)}
                        aria-label="Date note title"
                        className="min-w-0 flex-1 bg-transparent text-[13px] font-semibold text-[var(--text-heading)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => onOpenNoteInEditor(activeDayNote.id)}
                        title="Open in full editor"
                        aria-label={`Open "${activeDayNote.title}" in full editor`}
                        className="motion-press inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft)]"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>Open</span>
                      </button>
                    </div>
                    <textarea
                      value={activeDayNote.content}
                      onChange={(e) => onUpdateNoteContent(activeDayNote.id, e.target.value)}
                      placeholder="Write notes for this date..."
                      aria-label="Date note content"
                      spellCheck={false}
                      className="min-h-[180px] flex-1 resize-none bg-transparent p-3 font-mono text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
});
