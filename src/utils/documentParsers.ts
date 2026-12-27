export interface ZipTreeNode {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  children: ZipTreeNode[];
}

export function detectHighlightLanguage(ext: string): string {
  const map: Record<string, string> = {
    js: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    jsx: 'javascript',
    ts: 'typescript',
    mts: 'typescript',
    cts: 'typescript',
    tsx: 'typescript',
    py: 'python',
    html: 'xml',
    htm: 'xml',
    svg: 'xml',
    xml: 'xml',
    css: 'css',
    scss: 'scss',
    json: 'json',
    yaml: 'yaml',
    yml: 'yaml',
    sql: 'sql',
    sh: 'bash',
    bash: 'bash',
    zsh: 'bash',
    java: 'java',
    cpp: 'cpp',
    cc: 'cpp',
    cxx: 'cpp',
    c: 'c',
    h: 'c',
    hpp: 'cpp',
    go: 'go',
    rs: 'rust',
    php: 'php',
    rb: 'ruby',
    kt: 'kotlin',
    swift: 'swift',
    md: 'markdown',
    markdown: 'markdown',
    ini: 'ini',
    toml: 'ini',
    env: 'bash',
    log: 'plaintext',
    txt: 'plaintext',
  };
  return map[ext.toLowerCase()] ?? 'plaintext';
}

export function getDisplayLanguageLabel(ext: string): string {
  const labels: Record<string, string> = {
    js: 'JavaScript',
    mjs: 'JavaScript',
    cjs: 'JavaScript',
    jsx: 'JSX',
    ts: 'TypeScript',
    mts: 'TypeScript',
    cts: 'TypeScript',
    tsx: 'TSX',
    py: 'Python',
    html: 'HTML',
    htm: 'HTML',
    svg: 'SVG / XML',
    xml: 'XML',
    css: 'CSS',
    scss: 'SCSS',
    json: 'JSON',
    yaml: 'YAML',
    yml: 'YAML',
    sql: 'SQL',
    sh: 'Shell',
    bash: 'Bash',
    zsh: 'Shell',
    java: 'Java',
    cpp: 'C++',
    cc: 'C++',
    cxx: 'C++',
    c: 'C',
    h: 'C Header',
    hpp: 'C++ Header',
    go: 'Go',
    rs: 'Rust',
    php: 'PHP',
    rb: 'Ruby',
    kt: 'Kotlin',
    swift: 'Swift',
    md: 'Markdown',
    markdown: 'Markdown',
    toml: 'TOML',
    ini: 'INI',
    log: 'Log',
    txt: 'Plain Text',
  };
  return labels[ext.toLowerCase()] ?? (ext ? ext.toUpperCase() : 'Text');
}

export function prettyPrintCode(content: string, ext: string): string {
  const e = ext.toLowerCase();
  if (e === 'json') {
    const parsed = JSON.parse(content);
    return JSON.stringify(parsed, null, 2);
  }
  if (e === 'xml' || e === 'html' || e === 'htm' || e === 'svg') {
    return prettyPrintXml(content);
  }
  return content;
}

export function prettyPrintXml(xml: string): string {
  const normalized = xml.replace(/>\s*</g, '><').trim();
  const tokens = normalized.replace(/(>)(<)(\/*)/g, '$1\n$2$3').split('\n');
  let indent = 0;
  const lines: string[] = [];

  for (const raw of tokens) {
    const token = raw.trim();
    if (!token) continue;
    if (/^<\/[^>]+>/.test(token)) {
      indent = Math.max(0, indent - 1);
    }
    lines.push(`${'  '.repeat(indent)}${token}`);
    if (
      /^<[^!?/][^>]*[^/]>$/.test(token) &&
      !/^<[^>]+>.*<\/[^>]+>$/.test(token)
    ) {
      indent += 1;
    }
  }
  return lines.join('\n');
}

export function buildZipTree(
  entries: Array<{ path: string; isDir: boolean; size: number }>
): ZipTreeNode[] {
  const root: ZipTreeNode = { name: '', path: '', isDir: true, size: 0, children: [] };

  for (const entry of entries) {
    const cleaned = entry.path.replace(/^\/+|\/+$/g, '');
    if (!cleaned) continue;
    const parts = cleaned.split('/');
    let cursor = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      const nodePath = parts.slice(0, i + 1).join('/');
      const isDir = isLast ? entry.isDir : true;
      let existing = cursor.children.find((c) => c.name === part && c.isDir === isDir);
      if (!existing) {
        existing = {
          name: part,
          path: nodePath,
          isDir,
          size: isLast ? entry.size : 0,
          children: [],
        };
        cursor.children.push(existing);
      }
      cursor = existing;
    }
  }

  const sortNodes = (nodes: ZipTreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      if (n.isDir) sortNodes(n.children);
    }
  };
  sortNodes(root.children);
  return root.children;
}

export function naturalSortSlidePaths(paths: string[]): string[] {
  return [...paths].sort((a, b) => {
    const na = Number(a.match(/(\d+)(?!.*\d)/)?.[1] ?? 0);
    const nb = Number(b.match(/(\d+)(?!.*\d)/)?.[1] ?? 0);
    if (na !== nb) return na - nb;
    return a.localeCompare(b);
  });
}

export function resolveZipRelativePath(baseFilePath: string, relativeRef: string): string {
  if (/^(https?:|data:|mailto:)/i.test(relativeRef)) return relativeRef;
  const cleanRef = relativeRef.split('#')[0];
  const baseDir = baseFilePath.includes('/')
    ? baseFilePath.slice(0, baseFilePath.lastIndexOf('/'))
    : '';
  const combined = cleanRef.startsWith('/')
    ? cleanRef.slice(1)
    : baseDir
      ? `${baseDir}/${cleanRef}`
      : cleanRef;
  const out: string[] = [];
  for (const seg of combined.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return out.join('/');
}
