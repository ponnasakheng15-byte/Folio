interface SaveMarkdownResult {
  saved: boolean;
  cancelled: boolean;
  filename?: string;
}

interface FolioDesktopBridge {
  isDesktop: boolean;
  platform: string;
  saveMarkdown: (filename: string, content: string) => Promise<SaveMarkdownResult>;
}

declare global {
  interface Window {
    folioDesktop?: FolioDesktopBridge;
  }
}

export {};
