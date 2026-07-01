import type { GoogleOAuthBuildConfig } from '../auth/config';
import type { ChromeIdentityApi } from '../auth/identity';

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
  id?: string;
  lastError?: { message?: string } | null;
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

export type BackgroundAuthDependencies = {
  authConfig: GoogleOAuthBuildConfig;
  identity?: ChromeIdentityApi;
};

export type SidePanelApi = {
  setOptions?: (options: {
    path?: string;
    enabled?: boolean;
  }) => Promise<void> | void;
};

export type BrowserTab = {
  id?: number;
  windowId?: number;
  index?: number;
  groupId?: number;
  title?: string;
  url?: string;
  pendingUrl?: string;
  favIconUrl?: string;
  pinned?: boolean;
  active?: boolean;
  highlighted?: boolean;
  status?: string;
};

export type BrowserWindow = {
  id?: number;
  type?: string;
  tabs?: BrowserTab[];
};

export type TabsApi = {
  query: (queryInfo: Record<string, unknown>) => Promise<BrowserTab[]>;
  get?: (tabId: number) => Promise<BrowserTab>;
  create?: (createProperties: {
    active?: boolean;
    url: string;
  }) => Promise<{ id?: number } | undefined>;
};

export type WindowsApi = {
  getAll: (options: { populate?: boolean }) => Promise<BrowserWindow[]>;
};

export type PickerBridgeConfig = {
  publicUrl: string | null;
};
