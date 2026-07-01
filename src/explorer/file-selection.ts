import { z } from 'zod';

import {
  normalizeScannedTabs,
  type CollectorTabRecord,
} from '../collector/normalize';
import type { ScannedBrowserTab } from '../collector/tab-scan';
import type { DriveFileReference, DriveFileKind } from '../drive/metadata';

export const FILE_SELECTION_PROVIDER_STATUS = [
  'ready',
  'not-configured',
  'expired',
  'unavailable',
] as const;

export const FILE_SELECTION_PROVIDER_ERROR_CODES = [
  'cancelled',
  'not-configured',
  'unavailable',
  'expired',
  'failed',
] as const;

const pickerFileKindSchema = z.enum([
  'google-docs',
  'google-sheets',
  'google-slides',
  'office-docx',
  'office-pptx',
  'office-xlsx',
]);
const fileSelectionProviderStatusSchema = z.enum(
  FILE_SELECTION_PROVIDER_STATUS,
);
const fileSelectionProviderErrorCodeSchema = z.enum(
  FILE_SELECTION_PROVIDER_ERROR_CODES,
);

const fileSelectionAvailabilitySchema = z
  .object({
    message: z.string().min(1),
    reasonCode: z.string().min(1),
    status: fileSelectionProviderStatusSchema,
  })
  .strict();

export const pickerSelectedFileSchema = z
  .object({
    fileId: z.string().min(1),
    kind: pickerFileKindSchema,
    name: z.string().min(1).optional(),
    resourceKey: z.string().min(1).optional(),
    webViewLink: z.string().url().optional(),
    source: z.literal('picker'),
  })
  .strict();

export const fileSelectionSuccessSchema = z
  .object({
    error: z.null(),
    files: z.array(pickerSelectedFileSchema),
    ok: z.literal(true),
  })
  .strict();

export const fileSelectionFailureSchema = z
  .object({
    error: z
      .object({
        code: fileSelectionProviderErrorCodeSchema,
        message: z.string().min(1),
      })
      .strict(),
    files: z.tuple([]),
    ok: z.literal(false),
  })
  .strict();

export type PickerFileKind = z.infer<typeof pickerFileKindSchema>;
export type PickerSelectedFile = z.infer<typeof pickerSelectedFileSchema>;
export type FileSelectionAvailability = z.infer<
  typeof fileSelectionAvailabilitySchema
>;
export type FileSelectionSuccess = z.infer<typeof fileSelectionSuccessSchema>;
export type FileSelectionFailure = z.infer<typeof fileSelectionFailureSchema>;
export type FileSelectionResult = FileSelectionSuccess | FileSelectionFailure;
export type FileSelectionProviderStatus = z.infer<
  typeof fileSelectionProviderStatusSchema
>;
export type FileSelectionProviderErrorCode = z.infer<
  typeof fileSelectionProviderErrorCodeSchema
>;

export type FileSelectionProvider = {
  getAvailability(): Promise<FileSelectionAvailability>;
  selectFiles(): Promise<FileSelectionResult>;
};

export type PickerBridgeSelectionClient = {
  selectFiles: () => Promise<FileSelectionResult>;
  getAvailability: () => Promise<FileSelectionAvailability>;
};

type FileSelectionUnavailableOptions = {
  message: string;
  reasonCode: string;
  status?: Exclude<FileSelectionProviderStatus, 'ready'>;
};

function createFailureResult(
  code: FileSelectionProviderErrorCode,
  message: string,
): FileSelectionFailure {
  return fileSelectionFailureSchema.parse({
    error: {
      code,
      message,
    },
    files: [],
    ok: false,
  });
}

export function createUnavailableFileSelectionProvider(
  options: FileSelectionUnavailableOptions,
): FileSelectionProvider {
  const availability = fileSelectionAvailabilitySchema.parse({
    message: options.message,
    reasonCode: options.reasonCode,
    status: options.status ?? 'unavailable',
  });

  return {
    async getAvailability() {
      return availability;
    },
    async selectFiles() {
      return createFailureResult(
        availability.status === 'not-configured'
          ? 'not-configured'
          : availability.status === 'expired'
            ? 'expired'
            : 'unavailable',
        availability.message,
      );
    },
  };
}

export function createStaticFileSelectionProvider(
  files: readonly PickerSelectedFile[],
): FileSelectionProvider {
  const parsedFiles = fileSelectionSuccessSchema.parse({
    error: null,
    files,
    ok: true,
  }).files;

  return {
    async getAvailability() {
      return fileSelectionAvailabilitySchema.parse({
        message: 'Google file selection is available.',
        reasonCode: 'available',
        status: 'ready',
      });
    },
    async selectFiles() {
      return fileSelectionSuccessSchema.parse({
        error: null,
        files: parsedFiles,
        ok: true,
      });
    },
  };
}

export function createPickerBridgeFileSelectionProvider(
  client: PickerBridgeSelectionClient,
): FileSelectionProvider {
  return {
    async getAvailability() {
      return client.getAvailability();
    },
    async selectFiles() {
      return client.selectFiles();
    },
  };
}

export function pickerSelectedFileToDriveReference(
  file: PickerSelectedFile,
): DriveFileReference {
  return {
    fileId: file.fileId,
    resourceKey: file.resourceKey,
    source: 'picker',
  };
}

function hashPickerFileId(fileId: string) {
  let hash = 0;
  for (let index = 0; index < fileId.length; index += 1) {
    hash = (hash * 31 + fileId.charCodeAt(index)) >>> 0;
  }

  return Math.max(1, hash % 2147483647);
}

function pickerFileWebViewLink(file: PickerSelectedFile) {
  if (file.webViewLink) {
    return file.webViewLink;
  }

  switch (file.kind) {
    case 'google-docs':
      return `https://docs.google.com/document/d/${file.fileId}/edit`;
    case 'google-sheets':
      return `https://docs.google.com/spreadsheets/d/${file.fileId}/edit`;
    case 'google-slides':
      return `https://docs.google.com/presentation/d/${file.fileId}/edit`;
    case 'office-docx':
    case 'office-pptx':
    case 'office-xlsx':
      return `https://drive.google.com/file/d/${file.fileId}/view`;
    default:
      return `https://docs.google.com/file/d/${file.fileId}/edit`;
  }
}

export function createPickerCollectorTabRecord(
  file: PickerSelectedFile,
  browserOrder = 1,
): CollectorTabRecord {
  const scannedTab: ScannedBrowserTab = {
    active: false,
    browserOrder,
    favIconUrl: undefined,
    groupId: null,
    highlighted: false,
    isChromeInternal: false,
    isExtensionPage: false,
    pinned: false,
    pendingUrl: undefined,
    status: 'complete',
    tabId: hashPickerFileId(file.fileId),
    tabIndex: browserOrder - 1,
    title: file.name ?? 'Untitled file',
    url: pickerFileWebViewLink(file),
    windowId: 0,
    windowIndex: 0,
  };

  return normalizeScannedTabs([scannedTab])[0];
}

type MergeableFileReference = Pick<DriveFileReference, 'fileId'> &
  Partial<Pick<DriveFileReference, 'resourceKey' | 'source'>>;

export function mergeDriveFileReferences(
  browserFiles: readonly MergeableFileReference[],
  pickerFiles: readonly PickerSelectedFile[],
): DriveFileReference[] {
  const merged: DriveFileReference[] = [];
  const seenFileIds = new Set<string>();

  for (const file of browserFiles) {
    if (seenFileIds.has(file.fileId)) {
      continue;
    }

    seenFileIds.add(file.fileId);
    merged.push({
      fileId: file.fileId,
      resourceKey: file.resourceKey,
      source: file.source ?? 'browser-tab',
    });
  }

  for (const file of pickerFiles) {
    if (seenFileIds.has(file.fileId)) {
      continue;
    }

    seenFileIds.add(file.fileId);
    merged.push(pickerSelectedFileToDriveReference(file));
  }

  return merged;
}

export function isPickerSupportedDriveKind(
  kind: DriveFileKind,
): kind is PickerFileKind {
  return (
    kind === 'google-docs' ||
    kind === 'google-sheets' ||
    kind === 'google-slides' ||
    kind === 'office-docx' ||
    kind === 'office-pptx' ||
    kind === 'office-xlsx'
  );
}
