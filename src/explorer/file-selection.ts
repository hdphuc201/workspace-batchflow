import { z } from 'zod';

import type { DriveFileReference, DriveFileKind } from '../drive/metadata';

export const FILE_SELECTION_PROVIDER_STATUS = [
  'ready',
  'not-configured',
  'unavailable',
] as const;

export const FILE_SELECTION_PROVIDER_ERROR_CODES = [
  'cancelled',
  'not-configured',
  'unavailable',
  'failed',
] as const;

const pickerFileKindSchema = z.enum([
  'google-docs',
  'google-sheets',
  'google-slides',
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

const pickerSelectedFileSchema = z
  .object({
    fileId: z.string().min(1),
    kind: pickerFileKindSchema,
    name: z.string().min(1).optional(),
    resourceKey: z.string().min(1).optional(),
    source: z.literal('picker'),
  })
  .strict();

const fileSelectionSuccessSchema = z
  .object({
    error: z.null(),
    files: z.array(pickerSelectedFileSchema),
    ok: z.literal(true),
  })
  .strict();

const fileSelectionFailureSchema = z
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

export function pickerSelectedFileToDriveReference(
  file: PickerSelectedFile,
): DriveFileReference {
  return {
    fileId: file.fileId,
    resourceKey: file.resourceKey,
    source: 'picker',
  };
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
    kind === 'google-slides'
  );
}
