import type { CalendarEntry, Note } from '../types/vault';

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

export function buildDateNotesMap(notes: Note[]): Map<string, Note[]> {
  const map = new Map<string, Note[]>();
  for (const note of notes) {
    const key = resolveNoteDateKey(note);
    if (!key) continue;
    const list = map.get(key) ?? [];
    list.push(note);
    map.set(key, list);
  }
  for (const [k, list] of map.entries()) {
    list.sort((a, b) => b.updatedAt - a.updatedAt);
    map.set(k, list);
  }
  return map;
}

export function getNotePreviewLabel(note: Note): string {
  const rawTitle = note.title.trim();
  const isDefaultDateTitle = /^\d{4}-\d{2}-\d{2}$/.test(rawTitle);
  const isUntitled = !rawTitle || /^untitled(\s+\d+)?$/i.test(rawTitle) || isDefaultDateTitle;

  if (!isUntitled) {
    // Strip leading YYYY-MM-DD prefix if note also has a descriptive title
    const stripped = rawTitle.replace(/^\d{4}-\d{2}-\d{2}\s*[-–—:]?\s*/, '').trim();
    return stripped || rawTitle;
  }

  const lines = note.content.split('\n');
  for (const line of lines) {
    const clean = line
      .replace(/^#{1,6}\s+/, '')
      .replace(/^[-*+]\s+\[[ xX]\]\s+/, '')
      .replace(/^[-*+]\s+/, '')
      .replace(/^>\s*/, '')
      .replace(/[*_`~]/g, '')
      .trim();
    if (clean) {
      return clean;
    }
  }
  return rawTitle || 'Untitled';
}

export interface CalendarColorPreset {
  id: string;
  name: string;
  hex: string; // '' means default (no custom color)
}

export const CALENDAR_COLOR_PRESETS: CalendarColorPreset[] = [
  { id: 'default', name: 'Default', hex: '' },
  { id: 'blue', name: 'Blue', hex: '#3b82f6' },
  { id: 'green', name: 'Green', hex: '#10b981' },
  { id: 'purple', name: 'Purple', hex: '#8b5cf6' },
  { id: 'amber', name: 'Amber', hex: '#f59e0b' },
  { id: 'red', name: 'Red', hex: '#ef4444' },
  { id: 'pink', name: 'Pink', hex: '#ec4899' },
];

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return `rgba(124, 58, 237, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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

export function getCalendarEntryPreviewLabel(
  entry: Pick<CalendarEntry, 'title' | 'content' | 'dateKey'>
): string {
  const rawTitle = entry.title.trim();
  const isDefaultDateTitle = rawTitle === entry.dateKey || /^\d{4}-\d{2}-\d{2}$/.test(rawTitle);
  const isUntitled = !rawTitle || /^untitled(\s+\d+)?$/i.test(rawTitle) || isDefaultDateTitle;

  if (!isUntitled) {
    const stripped = rawTitle.replace(/^\d{4}-\d{2}-\d{2}\s*[-–—:]?\s*/, '').trim();
    return stripped || rawTitle;
  }

  const lines = entry.content.split('\n');
  for (const line of lines) {
    const clean = line
      .replace(/^#{1,6}\s+/, '')
      .replace(/^[-*+]\s+\[[ xX]\]\s+/, '')
      .replace(/^[-*+]\s+/, '')
      .replace(/^>\s*/, '')
      .replace(/[*_`~]/g, '')
      .trim();
    if (clean) return clean;
  }
  return rawTitle || entry.dateKey;
}

/**
 * Determines whether a horizontal wheel/touch gesture should flip the calendar month.
 * Returns 1 for next month (swipe left), -1 for previous month (swipe right), or 0.
 */
export function detectCalendarSwipeDelta(
  deltaX: number,
  deltaY: number,
  threshold = 40
): -1 | 0 | 1 {
  const absX = Math.abs(deltaX);
  const absY = Math.abs(deltaY);
  if (absX <= threshold) return 0;
  if (absX <= absY * 1.3) return 0;
  return deltaX > 0 ? 1 : -1;
}

export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
