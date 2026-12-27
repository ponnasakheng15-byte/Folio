import Holidays from 'date-holidays';

export type HolidayMode = 'kh' | 'global' | 'both' | 'off';

export type HolidaySource = 'kh' | 'global';

export type HolidayType = 'public' | 'observance';

export interface HolidayEntry {
  dateKey: string; // YYYY-MM-DD
  name: string;
  source: HolidaySource;
  type: HolidayType;
  note?: string;
}

export const HOLIDAY_MODE_STORAGE_KEY = 'folio-calendar-holiday-mode';

export const HOLIDAY_MODE_OPTIONS: { id: HolidayMode; label: string; shortLabel: string }[] = [
  { id: 'kh', label: 'Cambodia (KH)', shortLabel: 'KH' },
  { id: 'global', label: 'Global', shortLabel: 'Global' },
  { id: 'both', label: 'Cambodia + Global', shortLabel: 'KH + Global' },
  { id: 'off', label: 'Off', shortLabel: 'Off' },
];

export function loadHolidayMode(): HolidayMode {
  try {
    const raw = window.localStorage.getItem(HOLIDAY_MODE_STORAGE_KEY);
    if (raw === 'kh' || raw === 'global' || raw === 'both' || raw === 'off') {
      return raw;
    }
  } catch {
    // Fallback to Cambodia (KH) default
  }
  return 'kh';
}

export function saveHolidayMode(mode: HolidayMode): void {
  try {
    window.localStorage.setItem(HOLIDAY_MODE_STORAGE_KEY, mode);
  } catch {
    // Non-fatal storage error
  }
}

// Fixed annual Cambodia (KH) national holidays & royal events
const KH_FIXED_HOLIDAYS: Array<{ month: number; day: number; name: string }> = [
  { month: 1, day: 1, name: "International New Year's Day" },
  { month: 1, day: 7, name: 'Victory over Genocide Day' },
  { month: 3, day: 8, name: "International Women's Day" },
  { month: 4, day: 14, name: 'Khmer New Year (Day 1)' },
  { month: 4, day: 15, name: 'Khmer New Year (Day 2)' },
  { month: 4, day: 16, name: 'Khmer New Year (Day 3)' },
  { month: 5, day: 1, name: 'International Labour Day' },
  { month: 5, day: 14, name: "King Sihamoni's Birthday" },
  { month: 6, day: 18, name: "Queen Mother's Birthday" },
  { month: 9, day: 24, name: 'Constitution Day' },
  { month: 10, day: 15, name: 'Commemoration of King Father' },
  { month: 10, day: 29, name: "King's Coronation Day" },
  { month: 11, day: 9, name: 'Independence Day' },
  { month: 12, day: 29, name: 'Peace Day in Cambodia' },
];

// Official Khmer lunar festival dates (Royal Government sub-decrees)
const KH_LUNAR_HOLIDAYS_BY_YEAR: Record<number, Array<{ date: string; name: string }>> = {
  2024: [
    { date: '2024-02-24', name: 'Meak Bochea Day' },
    { date: '2024-05-22', name: 'Visak Bochea Day' },
    { date: '2024-05-26', name: 'Royal Plowing Ceremony' },
    { date: '2024-10-01', name: 'Pchum Ben (Day 1)' },
    { date: '2024-10-02', name: 'Pchum Ben (Day 2)' },
    { date: '2024-10-03', name: 'Pchum Ben (Day 3)' },
    { date: '2024-11-14', name: 'Water Festival (Bon Om Touk)' },
    { date: '2024-11-15', name: 'Water Festival (Day 2)' },
    { date: '2024-11-16', name: 'Water Festival (Day 3)' },
  ],
  2025: [
    { date: '2025-02-12', name: 'Meak Bochea Day' },
    { date: '2025-05-11', name: 'Visak Bochea Day' },
    { date: '2025-05-15', name: 'Royal Plowing Ceremony' },
    { date: '2025-09-21', name: 'Pchum Ben (Day 1)' },
    { date: '2025-09-22', name: 'Pchum Ben (Day 2)' },
    { date: '2025-09-23', name: 'Pchum Ben (Day 3)' },
    { date: '2025-11-04', name: 'Water Festival (Bon Om Touk)' },
    { date: '2025-11-05', name: 'Water Festival (Day 2)' },
    { date: '2025-11-06', name: 'Water Festival (Day 3)' },
  ],
  2026: [
    { date: '2026-02-02', name: 'Meak Bochea Day' },
    { date: '2026-05-01', name: 'Visak Bochea Day' },
    { date: '2026-05-05', name: 'Royal Plowing Ceremony' },
    { date: '2026-10-10', name: 'Pchum Ben (Day 1)' },
    { date: '2026-10-11', name: 'Pchum Ben (Day 2)' },
    { date: '2026-10-12', name: 'Pchum Ben (Day 3)' },
    { date: '2026-11-23', name: 'Water Festival (Bon Om Touk)' },
    { date: '2026-11-24', name: 'Water Festival (Day 2)' },
    { date: '2026-11-25', name: 'Water Festival (Day 3)' },
  ],
  2027: [
    { date: '2027-02-21', name: 'Meak Bochea Day' },
    { date: '2027-05-20', name: 'Visak Bochea Day' },
    { date: '2027-05-24', name: 'Royal Plowing Ceremony' },
    { date: '2027-09-29', name: 'Pchum Ben (Day 1)' },
    { date: '2027-09-30', name: 'Pchum Ben (Day 2)' },
    { date: '2027-10-01', name: 'Pchum Ben (Day 3)' },
    { date: '2027-11-12', name: 'Water Festival (Bon Om Touk)' },
    { date: '2027-11-13', name: 'Water Festival (Day 2)' },
    { date: '2027-11-14', name: 'Water Festival (Day 3)' },
  ],
};

// Built-in Global observances & international holidays
const GLOBAL_HOLIDAYS: Array<{ month: number; day: number; name: string; type: HolidayType }> = [
  { month: 1, day: 1, name: "New Year's Day", type: 'public' },
  { month: 2, day: 14, name: "Valentine's Day", type: 'observance' },
  { month: 3, day: 8, name: "International Women's Day", type: 'observance' },
  { month: 3, day: 20, name: 'Intl Day of Happiness', type: 'observance' },
  { month: 4, day: 7, name: 'World Health Day', type: 'observance' },
  { month: 4, day: 22, name: 'Earth Day', type: 'observance' },
  { month: 5, day: 1, name: 'International Labour Day', type: 'public' },
  { month: 6, day: 5, name: 'World Environment Day', type: 'observance' },
  { month: 6, day: 21, name: 'Intl Day of Yoga', type: 'observance' },
  { month: 7, day: 30, name: 'Intl Day of Friendship', type: 'observance' },
  { month: 8, day: 12, name: 'Intl Youth Day', type: 'observance' },
  { month: 9, day: 21, name: 'Intl Day of Peace', type: 'observance' },
  { month: 10, day: 10, name: 'World Mental Health Day', type: 'observance' },
  { month: 10, day: 31, name: 'Halloween', type: 'observance' },
  { month: 11, day: 11, name: 'Singles Day / Remembrance', type: 'observance' },
  { month: 12, day: 24, name: 'Christmas Eve', type: 'observance' },
  { month: 12, day: 25, name: 'Christmas Day', type: 'public' },
  { month: 12, day: 31, name: "New Year's Eve", type: 'observance' },
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function normalizeNameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/international\s+/g, '')
    .replace(/day/g, '')
    .replace(/[^a-z0-9]/g, '');
}

let khEngine: Holidays | null = null;

function getDateHolidaysKh(year: number): HolidayEntry[] {
  try {
    if (!khEngine) {
      khEngine = new Holidays('KH');
    }
    const items = khEngine.getHolidays(year) ?? [];
    return items
      .filter((h) => h && typeof h.date === 'string' && typeof h.name === 'string')
      .map((h) => ({
        dateKey: h.date.slice(0, 10),
        name: h.name,
        source: 'kh' as const,
        type: (h.type === 'observance' || h.type === 'optional' ? 'observance' : 'public') as HolidayType,
      }));
  } catch {
    return [];
  }
}

export function getCambodiaHolidays(year: number): HolidayEntry[] {
  const entries: HolidayEntry[] = [];
  const seen = new Set<string>();

  const pushUnique = (entry: HolidayEntry) => {
    const key = `${entry.dateKey}::${normalizeNameKey(entry.name)}`;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push(entry);
  };

  // Merge date-holidays('KH') entries if present in library version
  for (const h of getDateHolidaysKh(year)) {
    pushUnique(h);
  }

  for (const h of KH_FIXED_HOLIDAYS) {
    pushUnique({
      dateKey: `${year}-${pad2(h.month)}-${pad2(h.day)}`,
      name: h.name,
      source: 'kh',
      type: 'public',
    });
  }

  const lunar = KH_LUNAR_HOLIDAYS_BY_YEAR[year] ?? [];
  for (const h of lunar) {
    pushUnique({
      dateKey: h.date,
      name: h.name,
      source: 'kh',
      type: 'public',
    });
  }

  return entries;
}

export function getGlobalHolidays(year: number): HolidayEntry[] {
  return GLOBAL_HOLIDAYS.map((h) => ({
    dateKey: `${year}-${pad2(h.month)}-${pad2(h.day)}`,
    name: h.name,
    source: 'global' as const,
    type: h.type,
  }));
}

/**
 * Returns a Map<dateKey, HolidayEntry[]> for a given year and HolidayMode.
 * Deduplicates overlapping dates (e.g., Jan 1, Mar 8, May 1) in 'both' mode.
 */
export function buildHolidayMapForYear(
  year: number,
  mode: HolidayMode
): Map<string, HolidayEntry[]> {
  const map = new Map<string, HolidayEntry[]>();
  if (mode === 'off') return map;

  const list: HolidayEntry[] = [];
  if (mode === 'kh' || mode === 'both') {
    list.push(...getCambodiaHolidays(year));
  }
  if (mode === 'global' || mode === 'both') {
    const globals = getGlobalHolidays(year);
    if (mode === 'both') {
      const existingByDate = new Map<string, Set<string>>();
      for (const h of list) {
        if (!existingByDate.has(h.dateKey)) existingByDate.set(h.dateKey, new Set());
        existingByDate.get(h.dateKey)!.add(normalizeNameKey(h.name));
      }
      for (const g of globals) {
        const dateSet = existingByDate.get(g.dateKey);
        const norm = normalizeNameKey(g.name);
        if (dateSet && dateSet.has(norm)) continue;
        // Deduplicate common overlapping international dates like Jan 1 New Year's Day
        if (g.dateKey.endsWith('-01-01') && dateSet && [...dateSet].some((k) => k.includes('newyear'))) {
          continue;
        }
        list.push(g);
      }
    } else {
      list.push(...globals);
    }
  }

  for (const entry of list) {
    const arr = map.get(entry.dateKey) ?? [];
    arr.push(entry);
    map.set(entry.dateKey, arr);
  }
  return map;
}
