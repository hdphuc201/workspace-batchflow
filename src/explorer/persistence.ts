import { z } from 'zod';

import {
  explorerResolveFileSuccessResponseSchema,
  type ExplorerResolveFileResponsePayload,
} from '../messaging/contracts';
import { createMemoryStorageArea } from '../storage/settings';
import { scannedBrowserTabSchema } from '../collector/tab-scan';

export const EXPLORER_DRAFT_SCHEMA_VERSION = 1;

const EXPLORER_DRAFT_STORAGE_PREFIX = 'explorerDraft';
const EXPLORER_SCAN_SCOPES = ['current-window', 'all-windows'] as const;
const EXPLORER_STATUS_VALUES = [
  'authenticated-accessible',
  'additional-oauth-consent-required',
  'bridge-unavailable',
  'configuration-error',
  'download-disabled',
  'file-not-found',
  'file-not-public',
  'office-authorization-required',
  'office-authorized',
  'office-file-too-large',
  'office-public',
  'unresolved',
  'loading',
  'ready',
  'authorization-required',
  'sign-in-required',
  'not-supported',
  'permission-denied',
  'public-file',
  'resource-key-required',
  'rate-limited',
  'failed',
  'stale',
  'unsupported-file-type',
  'unsupported-or-corrupted-office-file',
  'unsupported-url',
] as const;

export type ExplorerStatus = (typeof EXPLORER_STATUS_VALUES)[number];

const explorerTabSnapshotSchema = scannedBrowserTabSchema
  .extend({
    browserOrder: z.number().int().positive(),
    domain: z.string(),
    fileId: z.string().optional(),
    resourceKey: z.string().optional(),
    fileType: z.enum([
      'google-docs',
      'google-drive',
      'google-forms',
      'google-sheets',
      'google-slides',
      'other-url',
      'unsupported',
    ]),
    internalItemId: z.string().optional(),
    internalItemKind: z.enum(['document-tab', 'sheet', 'slide']).optional(),
    isSupported: z.boolean(),
    isWorkspaceUrl: z.boolean(),
    normalizedUrl: z.string(),
    publishedFormId: z.string().optional(),
    recordId: z.string().min(1),
    sourceUrl: z.string().optional(),
    unsupportedReason: z
      .enum([
        'browser-internal',
        'invalid-url',
        'missing-file-id',
        'missing-url',
        'unsupported-domain',
        'unsupported-protocol',
        'unsupported-workspace-url',
      ])
      .optional(),
    urlKind: z.string(),
    parsedUrl: z.unknown().optional(),
  })
  .strict();

const explorerDraftFileSchema = z
  .object({
    activeInternalId: z.string().min(1).nullable(),
    browserTab: explorerTabSnapshotSchema,
    expandedNodeIds: z.array(z.string().min(1)),
    fileMessage: z.string().nullable(),
    fileState: z.enum(EXPLORER_STATUS_VALUES),
    lastResolvedModifiedTime: z.string().datetime({ offset: true }).nullable(),
    lastResolvedRevisionId: z.string().nullable(),
    resolved: explorerResolveFileSuccessResponseSchema.shape.payload.nullable(),
    selectedInternalIds: z.array(z.string().min(1)),
  })
  .strict();

const explorerDraftSchema = z
  .object({
    files: z.array(explorerDraftFileSchema),
    scanScope: z.enum(EXPLORER_SCAN_SCOPES),
    schemaVersion: z.literal(EXPLORER_DRAFT_SCHEMA_VERSION),
    sessionKey: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict();

const legacyExplorerDraftSchema = z
  .object({
    files: z.array(z.unknown()).default([]),
    scanScope: z.enum(EXPLORER_SCAN_SCOPES).default('current-window'),
    sessionKey: z.string().min(1),
    updatedAt: z.string().min(1).default(new Date(0).toISOString()),
  })
  .passthrough();

export type ExplorerDraftFile = z.infer<typeof explorerDraftFileSchema>;
export type ExplorerDraft = z.infer<typeof explorerDraftSchema>;
export type ExplorerTabSnapshot = z.infer<typeof explorerTabSnapshotSchema>;
export type ExplorerResolvedFileSnapshot = ExplorerResolveFileResponsePayload;

export type ExplorerDraftStorageAreaLike = {
  get: (
    key: string,
  ) => Promise<Record<string, unknown>> | Record<string, unknown>;
  set: (value: Record<string, unknown>) => Promise<void> | void;
};

export class ExplorerDraftStorageError extends Error {
  code: 'STORAGE_UNAVAILABLE';

  constructor(message: string) {
    super(message);
    this.name = 'ExplorerDraftStorageError';
    this.code = 'STORAGE_UNAVAILABLE';
  }
}

function getDefaultExplorerStorageArea() {
  const globalBrowser = globalThis as typeof globalThis & {
    browser?: {
      storage?: {
        local?: ExplorerDraftStorageAreaLike;
      };
    };
  };

  return globalBrowser.browser?.storage?.local ?? createMemoryStorageArea();
}

function storageKey(sessionKey: string) {
  return `${EXPLORER_DRAFT_STORAGE_PREFIX}:${sessionKey}`;
}

function normalizeDraftFile(value: unknown): ExplorerDraftFile | null {
  const parsed = explorerDraftFileSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function normalizeDraft(value: unknown): ExplorerDraft | null {
  const parsed = explorerDraftSchema.safeParse(value);
  if (parsed.success) {
    return parsed.data;
  }

  const legacy = legacyExplorerDraftSchema.safeParse(value);
  if (!legacy.success) {
    return null;
  }

  const files = legacy.data.files
    .map((file) => normalizeDraftFile(file))
    .filter((file): file is ExplorerDraftFile => file !== null);

  return {
    files,
    scanScope: legacy.data.scanScope,
    schemaVersion: EXPLORER_DRAFT_SCHEMA_VERSION,
    sessionKey: legacy.data.sessionKey,
    updatedAt: legacy.data.updatedAt,
  };
}

async function readStoredDraft(
  storage: ExplorerDraftStorageAreaLike,
  key: string,
) {
  try {
    return await Promise.resolve(storage.get(key));
  } catch (error) {
    throw new ExplorerDraftStorageError(
      error instanceof Error ? error.message : 'Storage read failed.',
    );
  }
}

async function writeStoredDraft(
  storage: ExplorerDraftStorageAreaLike,
  key: string,
  value: unknown,
) {
  try {
    await Promise.resolve(
      storage.set({
        [key]: value,
      }),
    );
  } catch (error) {
    throw new ExplorerDraftStorageError(
      error instanceof Error ? error.message : 'Storage write failed.',
    );
  }
}

export function createExplorerDraftRepository(
  storage: ExplorerDraftStorageAreaLike = getDefaultExplorerStorageArea(),
) {
  return {
    async loadDraft(sessionKey: string): Promise<ExplorerDraft | null> {
      const stored = await readStoredDraft(storage, storageKey(sessionKey));
      return normalizeDraft(stored[storageKey(sessionKey)] ?? null);
    },

    async saveDraft(draft: ExplorerDraft): Promise<ExplorerDraft> {
      const parsed = explorerDraftSchema.parse(draft);
      await writeStoredDraft(storage, storageKey(parsed.sessionKey), parsed);
      return parsed;
    },

    async clearDraft(sessionKey: string): Promise<void> {
      await writeStoredDraft(storage, storageKey(sessionKey), null);
    },
  };
}
