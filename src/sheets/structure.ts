import { z } from 'zod';

import { parseWorkspaceUrl } from '../collector/url-parser';
import { createLogger } from '../background/logger';
import { type DriveResolvedMetadata } from '../drive/metadata';
import { GoogleApiClientError, createGoogleApiClient } from '../google/client';

const SHEETS_STRUCTURE_FIELDS =
  'spreadsheetId,properties(title),' +
  'sheets(properties(sheetId,title,index,hidden,sheetType,gridProperties(rowCount,columnCount))),' +
  'namedRanges(namedRangeId,name,range(sheetId))';

const sheetGridPropertiesSchema = z
  .object({
    columnCount: z.number().int().nonnegative().optional(),
    rowCount: z.number().int().nonnegative().optional(),
  })
  .strict();

const sheetPropertiesSchema = z
  .object({
    gridProperties: sheetGridPropertiesSchema.optional(),
    hidden: z.boolean().optional(),
    index: z.number().int().nonnegative(),
    sheetId: z.number().int().nonnegative(),
    sheetType: z.string().min(1).optional(),
    title: z.string().min(1),
  })
  .strict();

const spreadsheetApiSchema = z
  .object({
    namedRanges: z
      .array(
        z
          .object({
            name: z.string().min(1),
            namedRangeId: z.string().min(1),
            range: z
              .object({
                sheetId: z.number().int().nonnegative().optional(),
              })
              .strict()
              .optional(),
          })
          .strict(),
      )
      .optional(),
    properties: z
      .object({
        title: z.string().min(1),
      })
      .strict(),
    sheets: z
      .array(
        z
          .object({
            properties: sheetPropertiesSchema,
          })
          .strict(),
      )
      .optional(),
    spreadsheetId: z.string().min(1),
  })
  .strict();

const sheetItemSchema = z
  .object({
    columnCount: z.number().int().nonnegative().nullable(),
    id: z.string().min(1),
    index: z.number().int().nonnegative(),
    isActive: z.boolean(),
    isHidden: z.boolean(),
    rowCount: z.number().int().nonnegative().nullable(),
    sheetId: z.number().int().nonnegative(),
    sheetType: z.string().min(1),
    title: z.string().min(1),
    webViewLink: z.string().url(),
  })
  .strict();

const namedRangeItemSchema = z
  .object({
    name: z.string().min(1),
    namedRangeId: z.string().min(1),
    sheetId: z.number().int().nonnegative().nullable(),
  })
  .strict();

const sheetsStructureSchema = z
  .object({
    activeSheetId: z.number().int().nonnegative().nullable(),
    isReadOnly: z.boolean(),
    namedRanges: z.array(namedRangeItemSchema),
    sheets: z.array(sheetItemSchema),
    spreadsheetId: z.string().min(1),
    title: z.string().min(1),
  })
  .strict();

const sheetsStructureErrorSchema = z
  .object({
    code: z.enum([
      'auth-required',
      'authorization-required',
      'insufficient-scope',
      'permission-denied',
      'not-found',
      'read-only',
      'rate-limited',
      'quota-exceeded',
      'network-error',
      'invalid-response',
      'unsupported-file-type',
    ]),
    correlationId: z.string().min(1),
    message: z.string().min(1),
    retryable: z.boolean(),
  })
  .strict();

const sheetsStructureSuccessSchema = z
  .object({
    error: z.null(),
    ok: z.literal(true),
    structure: sheetsStructureSchema,
  })
  .strict();

const sheetsStructureFailureSchema = z
  .object({
    error: sheetsStructureErrorSchema,
    ok: z.literal(false),
    structure: z.null(),
  })
  .strict();

export type SheetsStructure = z.infer<typeof sheetsStructureSchema>;
export type SheetItem = z.infer<typeof sheetItemSchema>;
export type NamedRangeItem = z.infer<typeof namedRangeItemSchema>;
export type SheetsStructureError = z.infer<typeof sheetsStructureErrorSchema>;
export type SheetsStructureSuccess = z.infer<
  typeof sheetsStructureSuccessSchema
>;
export type SheetsStructureFailure = z.infer<
  typeof sheetsStructureFailureSchema
>;
export type SheetsStructureResult =
  | SheetsStructureSuccess
  | SheetsStructureFailure;

type GoogleApiClient = ReturnType<typeof createGoogleApiClient>;
type Logger = ReturnType<typeof createLogger>;
type SpreadsheetApiPayload = z.infer<typeof spreadsheetApiSchema>;

export type SheetsStructureResolverDependencies = {
  apiClient: GoogleApiClient;
  logger: Logger;
};

export type SheetsStructureResolveInput = {
  file: Pick<DriveResolvedMetadata, 'fileId' | 'isReadOnly'>;
  sourceUrl?: string;
};

function createCorrelationId() {
  return crypto.randomUUID();
}

function isOfficeFileMessage(message: string) {
  return /(?:\.docx|\.xlsx|\.pptx|\bword\b|\bexcel\b|\bpowerpoint\b|\boffice\b|openxml|not supported for this spreadsheet|unsupported.*microsoft)/i.test(
    message,
  );
}

function buildSheetSelectionId(sheetId: number) {
  return `sheet:${sheetId}`;
}

function buildSheetWebViewLink(spreadsheetId: string, sheetId: number) {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    spreadsheetId,
  )}/edit#gid=${encodeURIComponent(String(sheetId))}`;
}

function parseActiveSheetId(sourceUrl?: string): number | null {
  if (!sourceUrl) {
    return null;
  }

  const parsedUrl = parseWorkspaceUrl(sourceUrl);
  if (
    parsedUrl.fileType !== 'google-sheets' ||
    parsedUrl.internalItemKind !== 'sheet' ||
    !parsedUrl.internalItemId
  ) {
    return null;
  }

  const activeSheetId = Number(parsedUrl.internalItemId);
  return Number.isInteger(activeSheetId) && activeSheetId >= 0
    ? activeSheetId
    : null;
}

function createSheetsStructureError(
  code: SheetsStructureError['code'],
  correlationId: string,
  message: string,
): SheetsStructureError {
  return {
    code,
    correlationId,
    message,
    retryable:
      code === 'network-error' ||
      code === 'rate-limited' ||
      code === 'quota-exceeded',
  };
}

function mapSheetsApiError(
  error: unknown,
  correlationId: string,
): SheetsStructureError {
  if (error instanceof GoogleApiClientError) {
    switch (error.code) {
      case 'INSUFFICIENT_SCOPE':
        return createSheetsStructureError(
          'insufficient-scope',
          correlationId,
          error.message,
        );
      case 'FILE_NOT_FOUND':
        return createSheetsStructureError(
          'not-found',
          correlationId,
          error.message,
        );
      case 'RATE_LIMITED':
        return createSheetsStructureError(
          'rate-limited',
          correlationId,
          error.message,
        );
      case 'QUOTA_EXCEEDED':
        return createSheetsStructureError(
          'quota-exceeded',
          correlationId,
          error.message,
        );
      case 'INVALID_RESPONSE':
        return createSheetsStructureError(
          'invalid-response',
          correlationId,
          error.message,
        );
      case 'NETWORK_ERROR':
      case 'REQUEST_TIMEOUT':
      case 'CANCELLED':
        return createSheetsStructureError(
          'network-error',
          correlationId,
          error.message,
        );
      case 'AUTH_REQUIRED':
      case 'AUTH_DENIED':
      case 'AUTH_CANCELLED':
      case 'TOKEN_EXPIRED':
      case 'OAUTH_NOT_CONFIGURED':
      case 'OAUTH_CLIENT_MISMATCH':
      case 'UNKNOWN':
        return createSheetsStructureError(
          'auth-required',
          correlationId,
          error.message,
        );
      case 'GOOGLE_API_ERROR':
      default:
        if (isOfficeFileMessage(error.message)) {
          return createSheetsStructureError(
            'unsupported-file-type',
            correlationId,
            'This Sheets link points to an Office-format file. Office files opened in Google editors are not supported in this task.',
          );
        }

        return createSheetsStructureError(
          'permission-denied',
          correlationId,
          error.message,
        );
    }
  }

  return createSheetsStructureError(
    'invalid-response',
    correlationId,
    'Sheets structure resolver failed unexpectedly.',
  );
}

function assertSpreadsheetPayload(
  data: unknown,
  correlationId: string,
): SpreadsheetApiPayload {
  const parsed = spreadsheetApiSchema.safeParse(data);
  if (!parsed.success) {
    throw new GoogleApiClientError(
      'INVALID_RESPONSE',
      'Sheets metadata response did not match the expected schema.',
      correlationId,
    );
  }

  return parsed.data;
}

function createSheetsStructureSuccess(
  structure: SheetsStructure,
): SheetsStructureSuccess {
  return sheetsStructureSuccessSchema.parse({
    error: null,
    ok: true,
    structure,
  });
}

function createSheetsStructureFailure(
  error: SheetsStructureError,
): SheetsStructureFailure {
  return sheetsStructureFailureSchema.parse({
    error,
    ok: false,
    structure: null,
  });
}

export function createSheetsStructureResolver(
  dependencies: SheetsStructureResolverDependencies,
) {
  async function resolveStructure(
    input: SheetsStructureResolveInput,
  ): Promise<SheetsStructureResult> {
    const correlationId = createCorrelationId();

    try {
      const response = await dependencies.apiClient.request<unknown>({
        correlationId,
        endpoint: {
          host: 'sheets.googleapis.com',
          path: `/v4/spreadsheets/${encodeURIComponent(input.file.fileId)}`,
          query: {
            fields: SHEETS_STRUCTURE_FIELDS,
          },
        },
        method: 'GET',
        responseType: 'json',
      });

      const payload = assertSpreadsheetPayload(response.data, correlationId);
      const activeSheetId = parseActiveSheetId(input.sourceUrl);
      const sheets = [...(payload.sheets ?? [])]
        .sort((left, right) => left.properties.index - right.properties.index)
        .map(({ properties }) => ({
          columnCount: properties.gridProperties?.columnCount ?? null,
          id: buildSheetSelectionId(properties.sheetId),
          index: properties.index,
          isActive: activeSheetId === properties.sheetId,
          isHidden: properties.hidden ?? false,
          rowCount: properties.gridProperties?.rowCount ?? null,
          sheetId: properties.sheetId,
          sheetType: properties.sheetType ?? 'GRID',
          title: properties.title,
          webViewLink: buildSheetWebViewLink(
            payload.spreadsheetId,
            properties.sheetId,
          ),
        }));

      return createSheetsStructureSuccess({
        activeSheetId,
        isReadOnly: input.file.isReadOnly,
        namedRanges: (payload.namedRanges ?? []).map((namedRange) => ({
          name: namedRange.name,
          namedRangeId: namedRange.namedRangeId,
          sheetId: namedRange.range?.sheetId ?? null,
        })),
        sheets,
        spreadsheetId: payload.spreadsheetId,
        title: payload.properties.title,
      });
    } catch (error) {
      const mappedError = mapSheetsApiError(error, correlationId);
      dependencies.logger.warn('Sheets structure resolution failed.', {
        code: mappedError.code,
        correlationId,
      });
      return createSheetsStructureFailure(mappedError);
    }
  }

  async function resolveStructures(
    inputs: readonly SheetsStructureResolveInput[],
  ): Promise<SheetsStructureResult[]> {
    return Promise.all(inputs.map((input) => resolveStructure(input)));
  }

  return {
    resolveStructure,
    resolveStructures,
  };
}

export { SHEETS_STRUCTURE_FIELDS };
