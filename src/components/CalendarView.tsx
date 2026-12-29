import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ExternalLink,
  FilePlus2,
  FileText,
  Globe,
  Palette,
  Trash2,
  X,
} from 'lucide-react';
import type { CalendarEntry, Note } from '../types/vault';
import {
  CALENDAR_COLOR_PRESETS,
  WEEKDAY_LABELS,
  buildDateNotesMap,
  detectCalendarSwipeDelta,
  formatMonthLabel,
  formatReadableDate,
  getCalendarEntryPreviewLabel,
  getMonthGridDays,
  getNotePreviewLabel,
  getTodayDateKey,
  hexToRgba,
  parseDateKey,
  shiftMonth,
} from '../utils/calendar';
import {
  HOLIDAY_MODE_OPTIONS,
  buildHolidayMapForYear,
  loadHolidayMode,
  saveHolidayMode,
  type HolidayEntry,
  type HolidayMode,
} from '../utils/holidays';

interface CalendarViewProps {
  notes: Note[];
  calendarEntries: Record<string, CalendarEntry[]>;
  dateColors: Record<string, string>;
  isDarkTheme: boolean;
  onSetDateColor: (dateKey: string, colorHex: string | null) => void;
  onCreateCalendarEntry: (dateKey: string) => CalendarEntry;
  onUpdateCalendarEntry: (
    dateKey: string,
    entryId: string,
    patch: { title?: string; content?: string }
  ) => void;
  onDeleteCalendarEntry: (dateKey: string, entryId: string) => void;
  onPromoteCalendarEntry: (entry: CalendarEntry) => void;
  onUpdateNoteContent: (noteId: string, newContent: string) => void;
  onUpdateNoteTitle: (noteId: string, newTitle: string) => void;
  onOpenNoteInEditor: (noteId: string) => void;
  onClose?: () => void;
}

type DayItem =
  | { kind: 'entry'; id: string; dateKey: string; label: string; title: string; content: string; updatedAt: number; entry: CalendarEntry }
  | { kind: 'note'; id: string; dateKey: string; label: string; title: string; content: string; updatedAt: number; note: Note };

interface PickerAnchor {
  dateKey: string;
  rect: DOMRect;
  containerLeft: number;
  triggerEl: HTMLElement | null;
}

function DateColorPopover({
  anchor,
  currentColor,
  onSelect,
  onClose,
}: {
  anchor: PickerAnchor;
  currentColor: string;
  onSelect: (hex: string | null) => void;
  onClose: () => void;
}) {
  const [customHex, setCustomHex] = useState(currentColor || '#71717a');
  const [pos, setPos] = useState<{ top: number; left: number }>({
    top: anchor.rect.bottom + 6,
    left: anchor.rect.left,
  });
  const popRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = popRef.current;
    const width = el?.offsetWidth || 228;
    const height = el?.offsetHeight || 168;
    const pad = 12;

    // Prefer right-aligned to trigger; flip inward if it would cross the container/viewport left edge
    let left = anchor.rect.right - width;
    const minLeft = Math.max(pad, anchor.containerLeft + 8);
    if (left < minLeft) {
      left = anchor.rect.left;
    }
    left = Math.max(pad, Math.min(left, window.innerWidth - width - pad));

    // Prefer below trigger; flip upward if near bottom edge
    let top = anchor.rect.bottom + 6;
    if (top + height > window.innerHeight - pad) {
      top = Math.max(pad, anchor.rect.top - height - 6);
    }

    setPos({ top, left });
  }, [anchor]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popRef.current?.contains(target)) return;
      if (anchor.triggerEl?.contains(target)) return;
      onClose();
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onViewportChange = () => onClose();
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onEsc);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onEsc);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [anchor.triggerEl, onClose]);

  return createPortal(
    <div
      ref={popRef}
      role="dialog"
      aria-label={`Color for ${anchor.dateKey}`}
      onClick={(e) => e.stopPropagation()}
      style={{ top: pos.top, left: pos.left }}
      className="animate-popover surface-popover fixed z-[9999] w-[228px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 shadow-2xl shadow-black/50"
    >
      <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
        <span>Date highlight</span>
        <span className="font-mono text-[10px] tabular-nums">{anchor.dateKey}</span>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {CALENDAR_COLOR_PRESETS.map((preset) => {
          const isSelected = (currentColor || '').toLowerCase() === preset.hex.toLowerCase();
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                onSelect(preset.hex || null);
                onClose();
              }}
              title={preset.name}
              aria-label={`Set date color ${preset.name}`}
              className={`motion-press flex h-7 items-center justify-center rounded-md border text-[10px] font-medium ${
                isSelected
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-heading)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-heading)]'
              }`}
            >
              {preset.hex ? (
                <span
                  className="h-3.5 w-3.5 rounded-full border border-black/25"
                  style={{ backgroundColor: preset.hex }}
                />
              ) : (
                <span>Def</span>
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center gap-2 border-t border-[var(--border-subtle)] pt-2">
        <input
          type="color"
          value={customHex}
          onChange={(e) => setCustomHex(e.target.value)}
          aria-label="Custom date color"
          className="h-7 w-8 shrink-0 cursor-pointer rounded-md border border-[var(--border-strong)] bg-transparent p-0"
        />
        <button
          type="button"
          onClick={() => {
            onSelect(customHex);
            onClose();
          }}
          className="motion-press flex-1 rounded-md bg-[var(--accent)] px-2 py-1 text-[11px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] whitespace-nowrap"
        >
          Apply {customHex.toUpperCase()}
        </button>
      </div>
    </div>,
    document.body
  );
}

function HolidayModeSwitcher({
  mode,
  onChange,
}: {
  mode: HolidayMode;
  onChange: (next: HolidayMode) => void;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 44, left: 16 });

  const currentOption =
    HOLIDAY_MODE_OPTIONS.find((opt) => opt.id === mode) ?? HOLIDAY_MODE_OPTIONS[0];

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const width = menuRef.current?.offsetWidth || 236;
    const pad = 12;
    let left = rect.right - width;
    left = Math.max(pad, Math.min(left, window.innerWidth - width - pad));
    const top = Math.min(rect.bottom + 6, window.innerHeight - 220);
    setPos({ top, left });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onClose = () => setOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onEsc);
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onEsc);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Holiday calendar region"
        title="Switch calendar holiday region"
        className="motion-press inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] whitespace-nowrap"
      >
        <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
        <span className="max-w-[132px] truncate">{currentOption.shortLabel}</span>
        <ChevronDown className="h-3 w-3 shrink-0 opacity-65" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Holiday calendar mode"
            style={{ top: pos.top, left: pos.left }}
            className="animate-popover surface-popover fixed z-[9999] w-[236px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 shadow-2xl shadow-black/50"
          >
            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Calendar Holidays
            </div>
            {HOLIDAY_MODE_OPTIONS.map((opt) => {
              const active = opt.id === mode;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    onChange(opt.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-start justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                    active
                      ? 'bg-[var(--bg-active)] text-[var(--text-heading)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium">{opt.label}</div>
                  </div>
                  {active && (
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-heading)]" />
                  )}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}

export const CalendarView = memo(function CalendarView({
  notes,
  calendarEntries,
  dateColors,
  isDarkTheme,
  onSetDateColor,
  onCreateCalendarEntry,
  onUpdateCalendarEntry,
  onDeleteCalendarEntry,
  onPromoteCalendarEntry,
  onUpdateNoteContent,
  onUpdateNoteTitle,
  onOpenNoteInEditor,
  onClose,
}: CalendarViewProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const swipeContainerRef = useRef<HTMLDivElement>(null);
  const swipeCooldownRef = useRef<number>(0);
  const isTransitioningRef = useRef<boolean>(false);
  const transitionTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const initialDate = useMemo(() => parseDateKey(todayKey) ?? { year: 2026, month: 11, day: 25 }, [todayKey]);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [monthTransition, setMonthTransition] = useState<{
    id: number;
    from: { year: number; month: number };
    to: { year: number; month: number };
    dir: 'next' | 'prev';
  } | null>(null);
  const transitionIdRef = useRef<number>(0);
  const [yearInput, setYearInput] = useState(String(initialDate.year));
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [pickerAnchor, setPickerAnchor] = useState<PickerAnchor | null>(null);
  const [holidayMode, setHolidayMode] = useState<HolidayMode>(() => loadHolidayMode());

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current);
    };
  }, []);

  const handleChangeHolidayMode = (next: HolidayMode) => {
    setHolidayMode(next);
    saveHolidayMode(next);
  };

  const itemsByDate = useMemo(() => {
    const map = new Map<string, DayItem[]>();
    const promotedNoteIds = new Set<string>();

    for (const [dateKey, list] of Object.entries(calendarEntries)) {
      if (!Array.isArray(list) || list.length === 0) continue;
      const items: DayItem[] = list.map((entry) => {
        if (entry.promotedNoteId) promotedNoteIds.add(entry.promotedNoteId);
        return {
          kind: 'entry',
          id: entry.id,
          dateKey,
          label: getCalendarEntryPreviewLabel(entry),
          title: entry.title,
          content: entry.content,
          updatedAt: entry.updatedAt,
          entry,
        };
      });
      map.set(dateKey, items);
    }

    const notesByDate = buildDateNotesMap(notes);
    for (const [dateKey, list] of notesByDate.entries()) {
      const existing = map.get(dateKey) ?? [];
      for (const note of list) {
        if (promotedNoteIds.has(note.id)) continue;
        existing.push({
          kind: 'note',
          id: note.id,
          dateKey,
          label: getNotePreviewLabel(note),
          title: note.title,
          content: note.content,
          updatedAt: note.updatedAt,
          note,
        });
      }
      if (existing.length > 0) map.set(dateKey, existing);
    }

    for (const [dateKey, list] of map.entries()) {
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      map.set(dateKey, list);
    }

    return map;
  }, [calendarEntries, notes]);

  const gridCells = useMemo(
    () => getMonthGridDays(viewYear, viewMonth, todayKey),
    [viewYear, viewMonth, todayKey]
  );
  // Cover previous, current, and transition years so spillover & sliding panels show holidays accurately
  const holidayMap = useMemo(() => {
    const merged = new Map<string, HolidayEntry[]>();
    if (holidayMode === 'off') return merged;
    const years = new Set<number>([viewYear - 1, viewYear, viewYear + 1]);
    if (monthTransition) {
      years.add(monthTransition.from.year - 1);
      years.add(monthTransition.from.year);
      years.add(monthTransition.from.year + 1);
      years.add(monthTransition.to.year - 1);
      years.add(monthTransition.to.year);
      years.add(monthTransition.to.year + 1);
    }
    for (const yr of years) {
      const yearMap = buildHolidayMapForYear(yr, holidayMode);
      for (const [key, list] of yearMap.entries()) {
        merged.set(key, list);
      }
    }
    return merged;
  }, [viewYear, holidayMode, monthTransition]);
  const selectedDayHolidays = useMemo(
    () => holidayMap.get(selectedDateKey) ?? [],
    [holidayMap, selectedDateKey]
  );
  const selectedDayItems = useMemo(
    () => itemsByDate.get(selectedDateKey) ?? [],
    [itemsByDate, selectedDateKey]
  );

  const activeDayItem = useMemo(() => {
    if (selectedDayItems.length === 0) return null;
    if (editingItemId) {
      return selectedDayItems.find((item) => item.id === editingItemId) ?? selectedDayItems[0];
    }
    return selectedDayItems[0];
  }, [selectedDayItems, editingItemId]);

  const toggleColorPicker = (dateKey: string, triggerEl: HTMLElement) => {
    if (pickerAnchor?.dateKey === dateKey && pickerAnchor.triggerEl === triggerEl) {
      setPickerAnchor(null);
      return;
    }
    const containerLeft = sectionRef.current?.getBoundingClientRect().left ?? 0;
    setPickerAnchor({
      dateKey,
      rect: triggerEl.getBoundingClientRect(),
      containerLeft,
      triggerEl,
    });
  };

  const finishMonthTransition = () => {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    setMonthTransition(null);
    isTransitioningRef.current = false;
  };

  const startMonthTransition = (targetYear: number, targetMonth: number, dir: 'next' | 'prev') => {
    if (targetYear === viewYear && targetMonth === viewMonth) return;
    if (isTransitioningRef.current) return;

    const from = { year: viewYear, month: viewMonth };
    const to = { year: targetYear, month: targetMonth };

    isTransitioningRef.current = true;
    swipeCooldownRef.current = Date.now() + 360;
    transitionIdRef.current += 1;
    setViewYear(targetYear);
    setViewMonth(targetMonth);
    setYearInput(String(targetYear));
    setMonthTransition({ id: transitionIdRef.current, from, to, dir });

    if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = window.setTimeout(() => {
      setMonthTransition(null);
      isTransitioningRef.current = false;
      transitionTimerRef.current = null;
    }, 360);
  };

  const navigateMonth = (delta: number) => {
    if (isTransitioningRef.current) return;
    const next = shiftMonth(viewYear, viewMonth, delta);
    startMonthTransition(next.year, next.month, delta >= 0 ? 'next' : 'prev');
  };

  const navigateMonthRef = useRef(navigateMonth);
  navigateMonthRef.current = navigateMonth;

  useEffect(() => {
    const el = swipeContainerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const dir = detectCalendarSwipeDelta(e.deltaX, e.deltaY, 36);
      if (dir === 0) return;
      const now = Date.now();
      if (isTransitioningRef.current || now < swipeCooldownRef.current) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      navigateMonthRef.current(dir);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handleCalendarTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleCalendarTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length === 0) return;
    const dx = start.x - e.changedTouches[0].clientX;
    const dy = start.y - e.changedTouches[0].clientY;
    const dir = detectCalendarSwipeDelta(dx, dy, 45);
    if (dir === 0) return;
    const now = Date.now();
    if (isTransitioningRef.current || now < swipeCooldownRef.current) return;
    navigateMonth(dir);
  };

  const handleJumpYear = (raw: string) => {
    setYearInput(raw);
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed >= 1900 && parsed <= 2200 && parsed !== viewYear) {
      startMonthTransition(parsed, viewMonth, parsed >= viewYear ? 'next' : 'prev');
    }
  };

  const handleGoToday = () => {
    const t = parseDateKey(todayKey);
    if (!t) return;
    if (t.year !== viewYear || t.month !== viewMonth) {
      startMonthTransition(
        t.year,
        t.month,
        t.year * 12 + t.month >= viewYear * 12 + viewMonth ? 'next' : 'prev'
      );
    }
    setSelectedDateKey(todayKey);
    setEditingItemId(null);
  };

  const handleSelectDay = (dateKey: string, cellYear: number, cellMonth: number) => {
    if (cellYear !== viewYear || cellMonth !== viewMonth) {
      startMonthTransition(
        cellYear,
        cellMonth,
        cellYear * 12 + cellMonth >= viewYear * 12 + viewMonth ? 'next' : 'prev'
      );
    }
    setSelectedDateKey(dateKey);
    setEditingItemId(null);
  };

  const handleCreateForSelectedDate = () => {
    const created = onCreateCalendarEntry(selectedDateKey);
    setEditingItemId(created.id);
  };

  const monthNoteTotal = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    let total = 0;
    for (const [k, list] of itemsByDate.entries()) {
      if (k.startsWith(prefix)) total += list.length;
    }
    return total;
  }, [itemsByDate, viewYear, viewMonth]);

  return (
    <section
      ref={sectionRef}
      aria-label="Calendar view"
      className="animate-pane @container flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Calendar Header Bar */}
      <header className="surface-header flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <CalendarIcon className="h-4 w-4 shrink-0 text-[var(--text-heading)]" />
          <h1 className="truncate text-sm font-semibold text-[var(--text-heading)]">Calendar</h1>
          <span className="hidden whitespace-nowrap font-mono text-[11px] text-[var(--text-muted)] tabular-nums @lg:inline">
            {monthNoteTotal} {monthNoteTotal === 1 ? 'note' : 'notes'} this month
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <HolidayModeSwitcher mode={holidayMode} onChange={handleChangeHolidayMode} />
          <button
            type="button"
            onClick={handleGoToday}
            className="motion-press rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] whitespace-nowrap"
          >
            Today
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close calendar view"
              className="motion-press inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)] whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Main Split: Uses container query so right sidebar NEVER clips at narrow widths or inside split panes */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto @4xl:flex-row @4xl:overflow-hidden">
        {/* Left: Month/Year Navigation & Grid (supports two-finger horizontal swipe & touch swipe) */}
        <div
          ref={swipeContainerRef}
          data-calendar-swipe-area="true"
          onTouchStart={handleCalendarTouchStart}
          onTouchEnd={handleCalendarTouchEnd}
          className="flex shrink-0 min-w-0 flex-col overflow-x-hidden p-3 sm:p-5 @4xl:min-h-0 @4xl:flex-1 @4xl:overflow-y-auto"
        >
          {/* Navigation Strip */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-[var(--text-heading)] sm:text-xl">
              {formatMonthLabel(viewYear, viewMonth)}
            </h2>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => navigateMonth(-12)}
                aria-label="Previous year"
                title="Previous year"
                className="motion-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
              >
                <ChevronsLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => navigateMonth(-1)}
                aria-label="Previous month"
                title="Previous month"
                className="motion-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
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
                className="h-8 w-[4.5rem] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2 text-center font-mono text-xs font-medium text-[var(--text-heading)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
              />

              <button
                type="button"
                onClick={() => navigateMonth(1)}
                aria-label="Next month"
                title="Next month"
                className="motion-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => navigateMonth(12)}
                aria-label="Next year"
                title="Next year"
                className="motion-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
              >
                <ChevronsRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="mb-1.5 grid min-w-0 grid-cols-7 gap-1.5 text-center">
            {WEEKDAY_LABELS.map((day) => (
              <div
                key={day}
                className="truncate py-1 font-mono text-[11px] font-medium text-[var(--text-muted)] uppercase"
              >
                {day}
              </div>
            ))}
          </div>

          {/* Smooth Continuous 6x7 Month Slide Track (outgoing & incoming side-by-side) */}
          {(() => {
            const renderMonthGrid = (cells: ReturnType<typeof getMonthGridDays>, gridKey: string) => (
              <div
                key={gridKey}
                className="grid min-h-[420px] min-w-0 flex-1 grid-cols-7 grid-rows-6 gap-1.5"
              >
                {cells.map((cell) => {
                  const dayItems = itemsByDate.get(cell.dateKey) ?? [];
                  const dayHolidays = holidayMap.get(cell.dateKey) ?? [];
                  const isSelected = cell.dateKey === selectedDateKey;
                  const customColor = dateColors[cell.dateKey] ?? '';
                  const hasPublicHoliday = dayHolidays.some((h) => h.type === 'public');
                  const isPublicRed = hasPublicHoliday && !customColor;
                  const maxNotePills = dayHolidays.length > 0 ? 2 : 3;
                  const visibleHolidays = dayHolidays.slice(0, 1);
                  const extraHolidayCount = dayHolidays.length - visibleHolidays.length;
                  const visiblePills = dayItems.slice(0, maxNotePills);
                  const extraCount = dayItems.length - visiblePills.length + extraHolidayCount;

                  const cellStyle = customColor
                    ? {
                        backgroundColor: hexToRgba(customColor, isDarkTheme ? 0.18 : 0.13),
                        borderColor: hexToRgba(customColor, isDarkTheme ? 0.48 : 0.38),
                      }
                    : undefined;

                  return (
                    <div
                      key={cell.dateKey}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectDay(cell.dateKey, cell.year, cell.month)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectDay(cell.dateKey, cell.year, cell.month);
                        }
                      }}
                      aria-label={`${formatReadableDate(cell.dateKey)}${
                        dayHolidays.length > 0 ? `, ${dayHolidays.map((h) => h.name).join(', ')}` : ''
                      }${dayItems.length > 0 ? `, ${dayItems.length} entries` : ''}`}
                      aria-pressed={isSelected}
                      style={cellStyle}
                      className={`group relative flex min-h-[70px] min-w-0 cursor-pointer flex-col overflow-hidden rounded-lg border p-1.5 text-left transition-all duration-150 ${
                        customColor
                          ? isSelected
                            ? 'border-[var(--border-strong)]'
                            : 'hover:brightness-105'
                          : isPublicRed
                            ? isSelected
                              ? `${isDarkTheme ? 'bg-[#b91c1c]' : 'bg-[#dc2626]'} border-[#ef4444] ring-2 ring-[#ef4444] ${cell.isCurrentMonth ? '' : 'opacity-80'}`
                              : `${isDarkTheme ? 'bg-[#b91c1c] hover:bg-[#c81e1e]' : 'bg-[#dc2626] hover:bg-[#b91c1c]'} border-[#ef4444]/80 hover:border-[#ef4444] ${cell.isCurrentMonth ? '' : 'opacity-70 hover:opacity-95'}`
                            : isSelected
                              ? 'border-[var(--border-strong)] bg-[var(--bg-active)]'
                              : cell.isToday
                                ? 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                                : cell.isCurrentMonth
                                  ? 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]'
                                  : 'border-transparent bg-transparent opacity-45 hover:opacity-80 hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {/* Top Row: Day number + Hover Palette Button */}
                      <div className="mb-1 flex items-center justify-between gap-1">
                        <span
                          className={`inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] px-1 text-[11px] font-semibold tabular-nums ${
                            cell.isToday
                              ? isPublicRed
                                ? 'bg-white text-[#b91c1c]'
                                : 'bg-[var(--accent)] text-[var(--accent-fg)]'
                              : isPublicRed
                                ? 'text-white'
                                : cell.isCurrentMonth
                                  ? 'text-[var(--text-heading)]'
                                  : 'text-[var(--text-faint)]'
                          }`}
                        >
                          {cell.day}
                        </span>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleColorPicker(cell.dateKey, e.currentTarget);
                          }}
                          aria-label={`Highlight date ${cell.dateKey}`}
                          title="Change date highlight color"
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] transition-opacity ${
                            isPublicRed
                              ? pickerAnchor?.dateKey === cell.dateKey
                                ? 'opacity-100 text-white hover:bg-white/20'
                                : 'opacity-0 group-hover:opacity-100 text-white/90 hover:bg-white/20 hover:text-white'
                              : pickerAnchor?.dateKey === cell.dateKey || customColor
                                ? 'opacity-100 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                                : 'opacity-0 group-hover:opacity-100 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]'
                          }`}
                        >
                          <Palette
                            className="h-3 w-3"
                            style={customColor ? { color: customColor } : undefined}
                          />
                        </button>
                      </div>

                      {/* Stacked Holiday & Note Preview Chips */}
                      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-hidden">
                        {visibleHolidays.map((holiday, hIdx) => {
                          const isKH = holiday.source === 'kh';
                          const pillTone = isPublicRed
                            ? 'border-l-white bg-black/25 text-white'
                            : isKH
                              ? isDarkTheme
                                ? 'border-l-amber-400 bg-amber-500/15 text-amber-200'
                                : 'border-l-amber-500 bg-amber-500/15 text-amber-900'
                              : isDarkTheme
                                ? 'border-l-cyan-400 bg-cyan-500/15 text-cyan-200'
                                : 'border-l-cyan-600 bg-cyan-600/12 text-cyan-900';
                          return (
                            <div
                              key={`${holiday.dateKey}-${holiday.source}-${hIdx}`}
                              title={`${holiday.name} (${isKH ? 'Cambodia' : 'Global'} · ${holiday.type === 'public' ? 'Public Holiday' : 'Observance'})`}
                              className={`block w-full truncate rounded-l-none rounded-r-[4px] border-l-2 px-1.5 py-[3px] text-left text-[9.5px] font-medium leading-[1.55] ${pillTone}`}
                            >
                              {holiday.name}
                            </div>
                          );
                        })}
                        {visiblePills.map((item) => {
                          const label = item.label;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDateKey(cell.dateKey);
                                setEditingItemId(item.id);
                              }}
                              title={label}
                              style={
                                customColor
                                  ? {
                                      backgroundColor: hexToRgba(customColor, isDarkTheme ? 0.28 : 0.2),
                                      borderLeftColor: customColor,
                                    }
                                  : undefined
                              }
                              className={`block w-full truncate rounded-l-none rounded-r-[4px] border-l-2 px-1.5 py-[3px] text-left text-[10px] font-medium leading-[1.55] transition-colors ${
                                customColor
                                  ? 'text-[var(--text-heading)] hover:brightness-110'
                                  : isPublicRed
                                    ? 'border-l-white/80 bg-white/18 text-white hover:bg-white/28'
                                    : 'border-l-[var(--text-muted)] bg-[var(--bg-hover)] text-[var(--text-heading)] hover:bg-[var(--bg-active)]'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                        {extraCount > 0 && (
                          <span
                            className={`px-1 font-mono text-[9.5px] font-medium tabular-nums ${
                              isPublicRed ? 'text-white/90' : 'text-[var(--text-muted)]'
                            }`}
                          >
                            +{extraCount} more
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );

            if (!monthTransition) {
              return (
                <div className="cal-slide-viewport">
                  {renderMonthGrid(gridCells, `${viewYear}-${viewMonth}`)}
                </div>
              );
            }

            const fromCells = getMonthGridDays(
              monthTransition.from.year,
              monthTransition.from.month,
              todayKey
            );
            const toCells = getMonthGridDays(
              monthTransition.to.year,
              monthTransition.to.month,
              todayKey
            );
            const isNext = monthTransition.dir === 'next';

            return (
              <div className="cal-slide-viewport" data-cal-sliding="true">
                <div
                  key={monthTransition.id}
                  onAnimationEnd={finishMonthTransition}
                  className={`cal-slide-track ${isNext ? 'is-slide-next' : 'is-slide-prev'}`}
                >
                  <div className="cal-slide-panel pr-2">
                    {renderMonthGrid(
                      isNext ? fromCells : toCells,
                      isNext
                        ? `${monthTransition.from.year}-${monthTransition.from.month}`
                        : `${monthTransition.to.year}-${monthTransition.to.month}`
                    )}
                  </div>
                  <div className="cal-slide-panel pl-2">
                    {renderMonthGrid(
                      isNext ? toCells : fromCells,
                      isNext
                        ? `${monthTransition.to.year}-${monthTransition.to.month}`
                        : `${monthTransition.from.year}-${monthTransition.from.month}`
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Right: Selected Date Notes Panel */}
        <aside className="surface-sidebar flex min-h-[260px] w-full min-w-0 shrink-0 flex-col overflow-x-hidden border-t border-[var(--border-subtle)] @4xl:min-h-0 @4xl:w-[292px] @5xl:w-[320px] @4xl:border-t-0 @4xl:border-l">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold text-[var(--text-heading)]">
                {formatReadableDate(selectedDateKey)}
              </div>
              <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                {selectedDayItems.length} {selectedDayItems.length === 1 ? 'entry' : 'entries'}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => toggleColorPicker(selectedDateKey, e.currentTarget)}
                aria-label="Date highlight color"
                title="Change date highlight color"
                className="motion-press flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
              >
                <Palette
                  className="h-3.5 w-3.5"
                  style={dateColors[selectedDateKey] ? { color: dateColors[selectedDateKey] } : undefined}
                />
              </button>
              <button
                type="button"
                onClick={handleCreateForSelectedDate}
                className="motion-press inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-2.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                <span>Add Note</span>
              </button>
            </div>
          </div>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overflow-x-hidden p-3">
            {selectedDayHolidays.length > 0 && (
              <div className="mb-3 space-y-1.5">
                {selectedDayHolidays.map((holiday, hIdx) => {
                  const isKH = holiday.source === 'kh';
                  const tone = isKH
                    ? isDarkTheme
                      ? 'border-l-amber-400 bg-amber-500/12 text-amber-200'
                      : 'border-l-amber-500 bg-amber-500/12 text-amber-900'
                    : isDarkTheme
                      ? 'border-l-cyan-400 bg-cyan-500/12 text-cyan-200'
                      : 'border-l-cyan-600 bg-cyan-600/10 text-cyan-900';
                  return (
                    <div
                      key={`${holiday.dateKey}-${holiday.source}-${hIdx}`}
                      className={`rounded-md border border-[var(--border-subtle)] border-l-2 px-2.5 py-2 ${tone}`}
                    >
                      <div className="text-xs font-semibold leading-snug">{holiday.name}</div>
                      <div className="mt-0.5 text-[10px] opacity-80">
                        {isKH ? 'Cambodia (KH)' : 'Global'}
                        {holiday.note ? ` · ${holiday.note}` : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {selectedDayItems.length === 0 ? (
              <div className="animate-pane flex flex-1 flex-col items-center justify-center px-4 py-8 text-center">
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
                  className="motion-lift mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-heading)] hover:bg-[var(--bg-hover)]"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  <span>Create {selectedDateKey}</span>
                </button>
              </div>
            ) : (
              <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3" key={selectedDateKey}>
                {selectedDayItems.length > 1 && (
                  <div className="space-y-1">
                    {selectedDayItems.map((dayItem, idx) => {
                      const active = activeDayItem?.id === dayItem.id;
                      return (
                        <button
                          key={dayItem.id}
                          type="button"
                          onClick={() => setEditingItemId(dayItem.id)}
                          style={{ ['--stagger-i' as string]: idx }}
                          className={`stagger-item motion-press flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs ${
                            active
                              ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-heading)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          <span className="truncate py-0.5 font-medium leading-[1.6]">{dayItem.label}</span>
                          <FileText className="h-3 w-3 shrink-0 opacity-60" />
                        </button>
                      );
                    })}
                  </div>
                )}

                {activeDayItem && (
                  <div
                    key={activeDayItem.id}
                    className="stagger-item flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                    style={{ ['--stagger-i' as string]: 1 }}
                  >
                    <div className="flex min-w-0 items-center justify-between gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
                      <input
                        type="text"
                        value={activeDayItem.title}
                        onChange={(e) => {
                          if (activeDayItem.kind === 'entry') {
                            onUpdateCalendarEntry(selectedDateKey, activeDayItem.id, {
                              title: e.target.value,
                            });
                          } else {
                            onUpdateNoteTitle(activeDayItem.id, e.target.value);
                          }
                        }}
                        aria-label="Date note title"
                        className="min-w-0 flex-1 bg-transparent text-[13px] font-semibold text-[var(--text-heading)] focus:outline-none"
                      />
                      {activeDayItem.kind === 'entry' && (
                        <button
                          type="button"
                          onClick={() => onDeleteCalendarEntry(selectedDateKey, activeDayItem.id)}
                          aria-label={`Delete entry "${activeDayItem.title}"`}
                          title="Delete calendar entry"
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--text-faint)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (activeDayItem.kind === 'entry') {
                            onPromoteCalendarEntry(activeDayItem.entry);
                          } else {
                            onOpenNoteInEditor(activeDayItem.id);
                          }
                        }}
                        title="Open in full editor"
                        aria-label={`Open "${activeDayItem.title}" in full editor`}
                        className="motion-press inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-heading)]"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>Open</span>
                      </button>
                    </div>
                    <textarea
                      value={activeDayItem.content}
                      onChange={(e) => {
                        if (activeDayItem.kind === 'entry') {
                          onUpdateCalendarEntry(selectedDateKey, activeDayItem.id, {
                            content: e.target.value,
                          });
                        } else {
                          onUpdateNoteContent(activeDayItem.id, e.target.value);
                        }
                      }}
                      placeholder="Write notes for this date..."
                      aria-label="Date note content"
                      spellCheck={true}
                      className="min-h-[180px] min-w-0 flex-1 resize-none bg-transparent p-3 font-mono text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {pickerAnchor && (
        <DateColorPopover
          anchor={pickerAnchor}
          currentColor={dateColors[pickerAnchor.dateKey] ?? ''}
          onSelect={(hex) => onSetDateColor(pickerAnchor.dateKey, hex)}
          onClose={() => setPickerAnchor(null)}
        />
      )}
    </section>
  );
});
