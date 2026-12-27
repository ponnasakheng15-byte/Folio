/**
 * Markdown-aware English spellchecker powered by nspell + Hunspell dictionary-en (100,000+ inflected words).
 * Ignores fenced code blocks, inline code, URLs, file paths, #tags, [[wiki-links]], HTML tags, hex colors,
 * and tokens containing Khmer Unicode characters (U+1780–U+17FF, U+19E0–U+19FF).
 */

import nspell, { type NSpellInstance } from 'nspell';

export const COMMON_TYPOS: Record<string, string> = {
  teh: 'the',
  adn: 'and',
  nad: 'and',
  taht: 'that',
  tath: 'that',
  htat: 'that',
  wiht: 'with',
  wtih: 'with',
  waht: 'what',
  whta: 'what',
  form: 'form', // valid word, never autocorrect
  fro: 'for',
  fo: 'of',
  si: 'is',
  hte: 'the',
  becuase: 'because',
  beacuse: 'because',
  becouse: 'because',
  recieve: 'receive',
  recieved: 'received',
  recieving: 'receiving',
  acheive: 'achieve',
  beleive: 'believe',
  freind: 'friend',
  seperate: 'separate',
  seperately: 'separately',
  definately: 'definitely',
  definetly: 'definitely',
  occured: 'occurred',
  occuring: 'occurring',
  untill: 'until',
  sucess: 'success',
  sucessful: 'successful',
  tommorow: 'tomorrow',
  tomorow: 'tomorrow',
  calender: 'calendar',
  langauge: 'language',
  progam: 'program',
  progrma: 'program',
  writting: 'writing',
  writeing: 'writing',
  exmaple: 'example',
  exampel: 'example',
  feautre: 'feature',
  feauture: 'feature',
  fetaure: 'feature',
  docuemnt: 'document',
  documnet: 'document',
  improtant: 'important',
  importnat: 'important',
  diferent: 'different',
  diffrent: 'different',
  intresting: 'interesting',
  necesary: 'necessary',
  neccessary: 'necessary',
  accomodate: 'accommodate',
  enviroment: 'environment',
  goverment: 'government',
  knowlege: 'knowledge',
  knwo: 'know',
  konw: 'know',
  wierd: 'weird',
  theirf: 'their',
  thier: 'their',
  yuo: 'you',
  oyu: 'you',
  jsut: 'just',
  dont: "don't",
  cant: "can't",
  wont: "won't",
  doesnt: "doesn't",
  didnt: "didn't",
  isnt: "isn't",
  wasnt: "wasn't",
  arent: "aren't",
  shouldnt: "shouldn't",
  couldnt: "couldn't",
  wouldnt: "wouldn't",
  im: "I'm",
  ive: "I've",
  alot: 'a lot',
  similiar: 'similar',
  begining: 'beginning',
  beleived: 'believed',
  buisness: 'business',
  commitee: 'committee',
  completly: 'completely',
  concious: 'conscious',
  decison: 'decision',
  developement: 'development',
  embarass: 'embarrass',
  existance: 'existence',
  foriegn: 'foreign',
  fourty: 'forty',
  garantee: 'guarantee',
  happend: 'happened',
  immediatly: 'immediately',
  independant: 'independent',
  interupt: 'interrupt',
  liason: 'liaison',
  maintainance: 'maintenance',
  mispelled: 'misspelled',
  noticable: 'noticeable',
  ocassion: 'occasion',
  persistant: 'persistent',
  posession: 'possession',
  prefered: 'preferred',
  priviledge: 'privilege',
  pronounciation: 'pronunciation',
  publically: 'publicly',
  realy: 'really',
  refered: 'referred',
  relevent: 'relevant',
  rember: 'remember',
  remeber: 'remember',
  responsable: 'responsible',
  rythm: 'rhythm',
  scedule: 'schedule',
  shedule: 'schedule',
  speach: 'speech',
  stright: 'straight',
  studing: 'studying',
  succesful: 'successful',
  suprise: 'surprise',
  throught: 'through',
  truely: 'truly',
  upate: 'update',
  upadte: 'update',
  usefull: 'useful',
  whcih: 'which',
  wich: 'which',
  wrok: 'work',
  writtingg: 'writing',
  mesage: 'message',
  messege: 'message',
  setings: 'settings',
  seting: 'setting',
  foldre: 'folder',
  floder: 'folder',
  serach: 'search',
  seach: 'search',
  helo: 'hello',
  helllo: 'hello',
  wrold: 'world',
  wolrd: 'world',
  noets: 'notes',
  noet: 'note',
  nto: 'not',
  ntoebook: 'notebook',
  mardown: 'markdown',
  markdwon: 'markdown',
  shorcut: 'shortcut',
  shorcuts: 'shortcuts',
  shortuct: 'shortcut',
  preveiw: 'preview',
  preivew: 'preview',
  formating: 'formatting',
  formatng: 'formatting',
  hightlight: 'highlight',
  higlight: 'highlight',
  hilight: 'highlight',
  undersore: 'underscore',
  apparant: 'apparent',
  arguement: 'argument',
  comitted: 'committed',
  commited: 'committed',
  conciousness: 'consciousness',
  conscince: 'conscience',
  experiance: 'experience',
  grammer: 'grammar',
  intelligance: 'intelligence',
  occurence: 'occurrence',
  occurrance: 'occurrence',
  paralell: 'parallel',
  parallell: 'parallel',
  perserverance: 'perseverance',
  questionaire: 'questionnaire',
  reciept: 'receipt',
  recomend: 'recommend',
  recommened: 'recommend',
  referance: 'reference',
  supercede: 'supersede',
  catagory: 'category',
  categry: 'category',
  backlink: 'backlink',
  wiki: 'wiki',
  persisted: 'persisted',
  relaunch: 'relaunch',
  smartscreen: 'SmartScreen',
};

// Exclude words that are valid English even if listed above for suggestions
const STRICT_AUTOCORRECT_EXCLUDE = new Set([
  'form',
  'backlink',
  'wiki',
  'persisted',
  'relaunch',
  'smartscreen',
]);

// Supplemental everyday, casual, and modern tech vocabulary recognized out of the box
export const SUPPLEMENTAL_WORDS = new Set<string>([
  // Casual / everyday modern
  'bro', 'sis', 'bruh', 'okay', 'ok', 'yup', 'yep', 'nope', 'yeah', 'gonna', 'wanna', 'kinda',
  'tbh', 'imo', 'fyi', 'btw', 'idk', 'emoji', 'emojis', 'gif', 'gifs', 'meme', 'memes',
  'selfie', 'selfies', 'blog', 'blogs', 'vlog', 'podcast', 'podcasts',
  // File formats & extensions
  'pdf', 'pdfs', 'docx', 'doc', 'xlsx', 'xls', 'pptx', 'ppt', 'odp', 'odt', 'ods', 'rtf',
  'epub', 'csv', 'tsv', 'md', 'txt', 'png', 'jpg', 'jpeg', 'webp', 'svg', 'mp3', 'mp4', 'wav',
  'ogg', 'flac', 'webm', 'mov', 'zip', 'json', 'xml', 'yaml', 'yml', 'sql', 'css', 'scss',
  'html', 'htm', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py',
  // Product / UI / Folio terms
  'app', 'apps', 'wifi', 'screenshot', 'screenshots', 'sidebar', 'sidebars', 'dropdown',
  'dropdowns', 'popover', 'popovers', 'tooltip', 'tooltips', 'toolbar', 'toolbars',
  'darkmode', 'lightmode', 'offline', 'online', 'sync', 'synced', 'syncing', 'unpin',
  'unpinned', 'todo', 'todos', 'changelog', 'roadmap', 'workflow', 'workflows', 'workspace',
  'workspaces', 'metadata', 'autofill', 'autocorrect', 'autocomplete', 'autoformat',
  'backlink', 'backlinks', 'wikilink', 'wikilinks', 'wiki', 'folio', 'obsidian', 'markdown',
  'navbar', 'modal', 'modals', 'flexbox', 'hotkey', 'hotkeys', 'codeblock', 'codeblocks',
  'checkbox', 'checkboxes', 'checklist', 'checklists', 'callout', 'callouts', 'breadcrumb',
  'breadcrumbs', 'subfolder', 'subfolders', 'spellcheck', 'spellchecker', 'spellchecking',
  'strikethrough', 'formatter', 'textarea', 'untracked', 'onboarding', 'cheatsheet',
  'standup', 'smartscreen', 'playwright', 'tailwind', 'tailwindcss', 'vite', 'electron',
  'prettier', 'eslint', 'github', 'npm', 'npx', 'regex', 'debounce', 'debounced', 'api',
  'apis', 'cli', 'gui', 'ide', 'ipc', 'sdk', 'seo', 'ui', 'ux', 'url', 'urls', 'localhost',
  'localstorage', 'indexeddb', 'headless', 'persisted', 'relaunch', 'repo', 'repos',
  'refactor', 'refactored', 'refactoring', 'backend', 'frontend', 'fullstack', 'serverless',
  'microservice', 'microservices', 'graphql', 'websocket', 'websockets', 'webhook',
  'webhooks', 'config', 'configs', 'env', 'enum', 'boolean', 'nullable', 'readonly',
  'monospace', 'serif', 'stylesheet', 'breakpoint', 'viewport', 'retina', 'rgba', 'hex',
  'grayscale', 'dropzone', 'uninstaller', 'uninstall', 'kanban', 'pkm', 'untitled', 'unknown',
  'khmer', 'kdam', 'thmor', 'typiqal', 'hunspell', 'nspell',
]);

// Track lowercase versions of common typos that are explicitly NOT valid words
const KNOWN_TYPO_SET = new Set(
  Object.keys(COMMON_TYPOS).filter((k) => !STRICT_AUTOCORRECT_EXCLUDE.has(k))
);

// Khmer Unicode block + symbols (U+1780–U+17FF, U+19E0–U+19FF)
const KHMER_CHAR_REGEX = /[\u1780-\u17FF\u19E0-\u19FF]/;

export interface SpellIssue {
  word: string;
  start: number;
  end: number;
  suggestions: string[];
}

// Singleton Hunspell checker (loaded asynchronously in browser via virtual:hunspell-en,
// or synchronously in Node unit tests via registerHunspellDictionary).
let hunspellInstance: NSpellInstance | null = null;
let loadPromise: Promise<NSpellInstance | null> | null = null;
const dictListeners = new Set<() => void>();
let dictVersion = 0;

function notifyDictionaryListeners(): void {
  dictVersion += 1;
  for (const listener of dictListeners) {
    listener();
  }
}

export function subscribeSpellDictionary(listener: () => void): () => void {
  dictListeners.add(listener);
  return () => {
    dictListeners.delete(listener);
  };
}

export function getSpellDictionaryVersion(): number {
  return dictVersion;
}

export function isEnglishDictionaryReady(): boolean {
  return hunspellInstance !== null;
}

export function registerHunspellDictionary(aff: string, dic: string): NSpellInstance {
  const checker = nspell(aff, dic);
  // Add supplemental modern everyday, tech, and casual words so nspell treats them as valid
  for (const word of SUPPLEMENTAL_WORDS) {
    checker.add(word);
  }
  hunspellInstance = checker;
  notifyDictionaryListeners();
  return checker;
}

export function ensureEnglishDictionaryLoaded(): Promise<NSpellInstance | null> {
  if (hunspellInstance) return Promise.resolve(hunspellInstance);
  if (loadPromise) return loadPromise;

  loadPromise = import('virtual:hunspell-en')
    .then(({ aff, dic }) => registerHunspellDictionary(aff, dic))
    .catch(() => {
      // Allow tests or non-Vite environments to load dictionary manually
      loadPromise = null;
      return null;
    });

  return loadPromise;
}

function buildMaskedRanges(text: string): boolean[] {
  const masked = new Array<boolean>(text.length).fill(false);
  const markRange = (start: number, end: number) => {
    const s = Math.max(0, start);
    const e = Math.min(text.length, end);
    for (let i = s; i < e; i++) masked[i] = true;
  };

  // Fenced code blocks
  const lines = text.split('\n');
  let offset = 0;
  let inFence = false;
  let fenceChar = '';
  for (const line of lines) {
    const lineEnd = offset + line.length;
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const ch = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
      } else if (ch === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      markRange(offset, lineEnd);
    } else if (inFence) {
      markRange(offset, lineEnd);
    }
    offset = lineEnd + 1;
  }

  // Inline code, wiki-links, HTML tags, URLs, emails, file paths, #tags, hex colors,
  // and any token containing Khmer Unicode characters (U+1780–U+17FF, U+19E0–U+19FF)
  const ignorePatterns = [
    /`[^`\n]+`/g,
    /\[\[[^\]\n]+\]\]/g,
    /<[^>]+>/g,
    /https?:\/\/[^\s)>\]]+/gi,
    /\bwww\.[^\s)>\]]+/gi,
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    /(?:\.{0,2}\/|[a-zA-Z]:\\)[a-zA-Z0-9._\-/\\]+/g,
    /(?:^|[\s([,;:])#[a-zA-Z][a-zA-Z0-9_/-]*/g,
    /#[0-9a-fA-F]{3,8}\b/g,
    /[a-zA-Z\u1780-\u17FF\u19E0-\u19FF]*[\u1780-\u17FF\u19E0-\u19FF]+[a-zA-Z\u1780-\u17FF\u19E0-\u19FF]*/g,
  ];

  for (const regex of ignorePatterns) {
    let match: RegExpExecArray | null;
    regex.lastIndex = 0;
    while ((match = regex.exec(text)) !== null) {
      markRange(match.index, match.index + match[0].length);
    }
  }

  return masked;
}

function matchCase(source: string, replacement: string): string {
  if (!source || !replacement) return replacement;
  if (source === source.toUpperCase() && source.length > 1) {
    return replacement.toUpperCase();
  }
  if (source[0] === source[0].toUpperCase() && source[0] !== source[0].toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

export function getAutoCorrectReplacement(
  word: string,
  customDictionary: string[] = []
): string | null {
  if (KHMER_CHAR_REGEX.test(word)) return null;
  const lower = word.toLowerCase();
  if (STRICT_AUTOCORRECT_EXCLUDE.has(lower)) return null;
  if (SUPPLEMENTAL_WORDS.has(lower)) return null;
  if (customDictionary.includes(lower)) return null;
  const replacement = COMMON_TYPOS[lower];
  if (!replacement || replacement.toLowerCase() === lower) return null;
  if (replacement.startsWith("I'") || replacement === 'SmartScreen') {
    return replacement;
  }
  return matchCase(word, replacement);
}

export function getSpellingSuggestions(word: string, limit = 5): string[] {
  if (KHMER_CHAR_REGEX.test(word)) return [];
  const lower = word.toLowerCase();
  const results: string[] = [];

  const exact = COMMON_TYPOS[lower];
  if (exact && !STRICT_AUTOCORRECT_EXCLUDE.has(lower)) {
    results.push(
      exact.startsWith("I'") || exact === 'SmartScreen' ? exact : matchCase(word, exact)
    );
  }

  if (hunspellInstance) {
    const rawSuggestions = hunspellInstance.suggest(word);
    const lowerSuggestions =
      rawSuggestions.length < limit && word !== lower ? hunspellInstance.suggest(lower) : [];
    for (const candidate of [...rawSuggestions, ...lowerSuggestions]) {
      const formatted = matchCase(word, candidate);
      if (!results.some((r) => r.toLowerCase() === formatted.toLowerCase())) {
        results.push(formatted);
      }
      if (results.length >= limit) break;
    }
  }

  return results.slice(0, limit);
}

export function isLikelyMisspelled(
  word: string,
  customDictionary: Set<string>
): boolean {
  if (!word || word.length < 2) return false;
  // Never flag Khmer text or mixed tokens containing Khmer characters
  if (KHMER_CHAR_REGEX.test(word)) return false;
  // Ignore ALL-CAPS acronyms (e.g., HTML, CSS, IPC, API, JSON)
  if (/^[A-Z]{2,}$/.test(word)) return false;
  // Ignore camelCase/PascalCase code identifiers (e.g., localStorage, EditorPane)
  if (/[a-z][A-Z]/.test(word)) return false;
  // Ignore words containing digits
  if (/\d/.test(word)) return false;

  const lower = word.toLowerCase();
  if (customDictionary.has(lower)) return false;
  if (SUPPLEMENTAL_WORDS.has(lower)) return false;

  // Always flag high-confidence common typos immediately (even before Hunspell finishes loading)
  if (KNOWN_TYPO_SET.has(lower)) return true;

  // Wait for full Hunspell dictionary before flagging general words to avoid false positives
  if (!hunspellInstance) return false;

  // Normalize to lowercase so headings/sentence-starts like "Untitled" validate against "untitled"
  if (hunspellInstance.correct(lower)) return false;
  // Also accept proper nouns recognized with original casing (e.g. "Monday", "December", "English")
  if (word !== lower && hunspellInstance.correct(word)) return false;

  return true;
}

/**
 * Find misspelled word spans inside Markdown text while ignoring code blocks,
 * inline code, URLs, paths, #tags, [[wiki-links]], HTML tags, and Khmer script.
 */
export function findSpellingIssues(
  text: string,
  customDictionary: string[] = []
): SpellIssue[] {
  if (!text) return [];
  const masked = buildMaskedRanges(text);
  const customSet = new Set(customDictionary.map((w) => w.toLowerCase()));
  const issues: SpellIssue[] = [];
  const wordRegex = /[a-zA-Z][a-zA-Z']*[a-zA-Z]|[a-zA-Z]{2}/g;

  let match: RegExpExecArray | null;
  while ((match = wordRegex.exec(text)) !== null) {
    const start = match.index;
    const rawWord = match[0];
    const end = start + rawWord.length;

    // Skip if any character overlaps a masked region (includes Khmer tokens)
    let skip = false;
    for (let i = start; i < end; i++) {
      if (masked[i]) {
        skip = true;
        break;
      }
    }
    if (skip) continue;

    // Skip contractions like don't or user's
    if (rawWord.includes("'")) continue;

    if (isLikelyMisspelled(rawWord, customSet)) {
      const suggestions = getSpellingSuggestions(rawWord, 5);
      issues.push({ word: rawWord, start, end, suggestions });
    }
  }

  return issues;
}

export function findIssueAtCursor(issues: SpellIssue[], cursorPos: number): SpellIssue | null {
  for (const issue of issues) {
    if (cursorPos >= issue.start && cursorPos <= issue.end) {
      return issue;
    }
  }
  return null;
}

export function findIssueInSelection(
  issues: SpellIssue[],
  selStart: number,
  selEnd: number
): SpellIssue | null {
  const start = Math.min(selStart, selEnd);
  const end = Math.max(selStart, selEnd);
  if (start === end) return findIssueAtCursor(issues, start);
  for (const issue of issues) {
    if (issue.start < end && issue.end > start) {
      return issue;
    }
  }
  return null;
}

export function escapeSpellHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildSpellBackdropHtml(text: string, issues: SpellIssue[]): string {
  if (issues.length === 0) return escapeSpellHtml(text) + '\n';
  let out = '';
  let cursor = 0;
  for (const issue of issues) {
    if (issue.start < cursor) continue;
    out += escapeSpellHtml(text.slice(cursor, issue.start));
    out += `<span class="spell-error-wave">${escapeSpellHtml(text.slice(issue.start, issue.end))}</span>`;
    cursor = issue.end;
  }
  out += escapeSpellHtml(text.slice(cursor)) + '\n';
  return out;
}
