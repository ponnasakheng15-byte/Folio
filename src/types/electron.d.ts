interface SaveMarkdownResult {
  saved: boolean;
  cancelled: boolean;
  filename?: string;
}

interface FolioDesktopBridge {
  isDesktop: boolean;
  platform: string;
  saveMarkdown: (filename: string, content: string) => Promise<SaveMarkdownResult>;
  setTitleBarTheme?: (color: string, symbolColor: string) => void;
  onShortcut?: (callback: (action: string) => void) => () => void;
  saveVaultFile?: (storageKey: string, originalName: string, data: Uint8Array) => Promise<boolean>;
  readVaultFile?: (storageKey: string) => Promise<Uint8Array | null>;
  deleteVaultFile?: (storageKey: string) => Promise<boolean>;
  openVaultFileExternal?: (storageKey: string) => Promise<boolean>;
  setHardwareAcceleration?: (enabled: boolean) => void;
}

declare global {
  interface Window {
    folioDesktop?: FolioDesktopBridge;
  }
}

export {};
