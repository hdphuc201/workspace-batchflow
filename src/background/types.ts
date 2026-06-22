export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type SafeMetadata =
  | string
  | number
  | boolean
  | null
  | SafeMetadata[]
  | { [key: string]: SafeMetadata };

export type Logger = {
  debug: (message: string, metadata?: unknown) => void;
  info: (message: string, metadata?: unknown) => void;
  warn: (message: string, metadata?: unknown) => void;
  error: (message: string, metadata?: unknown) => void;
};

export type InstalledReason = 'install' | 'update' | 'chrome_update' | string;

export type OnInstalledDetails = {
  reason: InstalledReason;
  previousVersion?: string;
};

export type RuntimeEvent<Listener extends (...args: never[]) => unknown> = {
  addListener: (listener: Listener) => void;
  removeListener?: (listener: Listener) => void;
};

export type RuntimeApi = {
  getManifest: () => { version: string };
  onInstalled: RuntimeEvent<(details: OnInstalledDetails) => void>;
  onStartup?: RuntimeEvent<() => void>;
  onMessage: RuntimeEvent<
    (
      message: unknown,
      sender: unknown,
      sendResponse: (response: unknown) => void,
    ) => boolean | void
  >;
};

export type SidePanelApi = {
  setOptions?: (options: {
    path?: string;
    enabled?: boolean;
  }) => Promise<void> | void;
};
