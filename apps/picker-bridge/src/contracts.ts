export const PICKER_ALLOWED_MIME_TYPES = [
  'application/vnd.google-apps.document',
  'application/vnd.google-apps.presentation',
  'application/vnd.google-apps.spreadsheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
] as const;

export const PICKER_BRIDGE_SESSION_STATUSES = [
  'opening',
  'awaiting-selection',
  'selected',
  'cancelled',
  'expired',
  'failed',
] as const;

export type PickerAllowedMimeType = (typeof PICKER_ALLOWED_MIME_TYPES)[number];

export type PickerBridgeSessionStatus =
  (typeof PICKER_BRIDGE_SESSION_STATUSES)[number];

export type PickerSelectedFile = {
  fileId: string;
  kind:
    | 'google-docs'
    | 'google-sheets'
    | 'google-slides'
    | 'office-docx'
    | 'office-pptx'
    | 'office-xlsx';
  name?: string;
  resourceKey?: string;
  source: 'picker';
  webViewLink?: string;
};

export type PickerConsumeMode = 'extension-file-ids';

export type PickerBridgeSessionRecord = {
  consumed: boolean;
  createdAt: string;
  expiresAt: string;
  extensionId: string;
  requestedMimeTypes: readonly PickerAllowedMimeType[];
  selectedFiles: readonly PickerSelectedFile[];
  sessionId: string;
  state: PickerBridgeSessionStatus;
  stateNonce: string;
};

export type PickerBridgeCreateSessionInput = {
  extensionId: string;
  requestedMimeTypes?: readonly string[];
};

export type PickerBridgeCreateSessionResult = {
  bindingToken: string;
  expiresAt: string;
  sessionId: string;
  startUrl: string;
  status: 'opening';
};

export type PickerBridgeSessionStatusResponse = {
  consumed: boolean;
  error: {
    code:
      | 'already-consumed'
      | 'cancelled'
      | 'expired'
      | 'failed'
      | 'malformed-callback';
    message: string;
  } | null;
  expiresAt: string;
  selectedCount: number;
  sessionId: string;
  status: PickerBridgeSessionStatus;
};

export type PickerBridgeConsumeResponse = {
  consumed: true;
  expiresAt: string;
  files: readonly PickerSelectedFile[];
  mode: PickerConsumeMode;
  sessionId: string;
  status: 'selected';
};

export type PickerBridgeFlowErrorCode =
  | 'already-consumed'
  | 'cancelled'
  | 'exchange-failed'
  | 'expired'
  | 'failed'
  | 'invalid-state'
  | 'malformed-callback'
  | 'not-found'
  | 'unauthorized-extension';

export type PickerBridgeFlowError = {
  code: PickerBridgeFlowErrorCode;
  message: string;
};

export type PickerBridgeConsumeResult =
  | {
      ok: true;
      value: PickerBridgeConsumeResponse;
    }
  | {
      ok: false;
      error: PickerBridgeFlowError;
    };

export type PickerBridgeCallbackResult =
  | {
      ok: true;
      session: PickerBridgeSessionRecord;
    }
  | {
      ok: false;
      error: PickerBridgeFlowError;
    };

export type PickerSessionStore = {
  consume: (sessionId: string) => Promise<PickerBridgeConsumeResult | null>;
  create: (session: PickerBridgeSessionRecord) => Promise<void>;
  delete: (sessionId: string) => Promise<void>;
  get: (sessionId: string) => Promise<PickerBridgeSessionRecord | null>;
  update: (
    sessionId: string,
    update: (
      current: PickerBridgeSessionRecord,
    ) =>
      | PickerBridgeSessionRecord
      | null
      | Promise<PickerBridgeSessionRecord | null>,
  ) => Promise<PickerBridgeSessionRecord | null>;
};

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
};

export type PickerRateLimiter = {
  check: (
    key: string,
    limit: number,
    windowMs: number,
  ) => Promise<RateLimitResult>;
};

export type Logger = {
  debug: (message: string, metadata?: unknown) => void;
  info: (message: string, metadata?: unknown) => void;
  warn: (message: string, metadata?: unknown) => void;
  error: (message: string, metadata?: unknown) => void;
};
