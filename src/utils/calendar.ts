import type { Note } from '../types/vault';

export interface CalendarCell {
  dateKey: string;
  year: number;
  month: number; // 0-indexed (0 = Jan, 11 = Dec)
  day: number;
  isCurrentMonth: boolean;
  isToday: boolean;
}

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayDateKey(): string {
  return formatDateKey(new Date());
}

export function parseDateKey(dateKey: string): { year: number; month: number; day: number } | null {
  const match = dateKey.trim().match(DATE_KEY_RE);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  const check = new Date(year, month, day);
  if (check.getFullYear() !== year || check.getMonth() !== month || check.getDate() !== day) {
    return null;
  }
  return { year, month, day };
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const total = year * 12 + month + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12;
  return { year: nextYear, month: nextMonth };
}

export function getMonthGridDays(year: number, month: number, todayKey = getTodayDateKey()): CalendarCell[] {
  const firstDayOfMonth = new Date(year, month, 1);
  const startWeekday = firstDayOfMonth.getDay(); // 0 = Sun ... 6 = Sat
  const cells: CalendarCell[] = [];

  // Always render 6 full weeks (42 cells) so layout height stays steady across months
  for (let i = 0; i < 42; i++) {
    const dayOffset = i - startWeekday;
    const cellDate = new Date(year, month, 1 + dayOffset);
    const cellKey = formatDateKey(cellDate);
    cells.push({
      dateKey: cellKey,
      year: cellDate.getFullYear(),
      month: cellDate.getMonth(),
      day: cellDate.getDate(),
      isCurrentMonth: cellDate.getMonth() === month && cellDate.getFullYear() === year,
      isToday: cellKey === todayKey,
    });
  }

  return cells;
}

export function resolveNoteDateKey(note: Note): string | null {
  if (note.dateKey && parseDateKey(note.dateKey)) {
    return note.dateKey;
  }
  const trimmedTitle = note.title.trim();
  // Match notes titled exactly YYYY-MM-DD or prefixed with YYYY-MM-DD (e.g. "2026-12-24 Standup")
  const prefixMatch = trimmedTitle.match(/^(\d{4}-\d{2}-\d{2})(?:\s|$|[-–—:])/);
  if (prefixMatch && parseDateKey(prefixMatch[1])) {
    return prefixMatch[1];
  }
  return null;
}

export function buildDateNoteCountMap(notes: Note[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const note of notes) {
    const key = resolveNoteDateKey(note);
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

export function getNotesForDate(notes: Note[], dateKey: string): Note[] {
  return notes
    .filter((note) => resolveNoteDateKey(note) === dateKey)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function formatMonthLabel(year: number, month: number): string {
  const date = new Date(year, month, 1);
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export function formatReadableDate(dateKey: string): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return dateKey;
  const date = new Date(parsed.year, parsed.month, parsed.day);
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
