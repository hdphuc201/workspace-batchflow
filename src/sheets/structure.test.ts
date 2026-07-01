import { describe, expect, it, vi } from 'vitest';

import { createLogger } from '../background/logger';
import { createGoogleApiClient } from '../google/client';
import {
  SHEETS_STRUCTURE_FIELDS,
  createSheetsStructureResolver,
} from './structure';

type FetchImpl = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;
type FetchStub = ReturnType<typeof vi.fn<FetchImpl>>;

function createSheetsResolver(fetchImpl: FetchStub) {
  const auth = {
    getAccessToken: vi.fn().mockResolvedValue({
      grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
      token: 'test-token',
    }),
    invalidateToken: vi.fn().mockResolvedValue(undefined),
  };
  const sink = {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  };
  const logger = createLogger({
    mode: 'development',
    sink,
  });
  const apiClient = createGoogleApiClient({
    auth,
    fetchImpl,
    logger,
    wait: () => Promise.resolve(),
  });

  return {
    resolver: createSheetsStructureResolver({
      apiClient,
      logger,
    }),
    sink,
  };
}

function createJsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    headers: {
      'content-type': 'application/json',
    },
    status,
  });
}

function createSpreadsheetPayload(overrides: Record<string, unknown> = {}) {
  return {
    namedRanges: [
      {
        name: 'BudgetArea',
        namedRangeId: 'range-1',
        range: {
          sheetId: 200,
        },
      },
    ],
    properties: {
      title: 'Representative spreadsheet',
    },
    sheets: [
      {
        properties: {
          gridProperties: {
            columnCount: 12,
            rowCount: 200,
          },
          index: 1,
          sheetId: 200,
          title: 'Summary',
        },
      },
      {
        properties: {
          gridProperties: {
            columnCount: 4,
            rowCount: 50,
          },
          hidden: true,
          index: 2,
          sheetId: 300,
          title: 'Hidden Details',
        },
      },
      {
        properties: {
          gridProperties: {
            columnCount: 2,
            rowCount: 30,
          },
          index: 0,
          sheetId: 100,
          sheetType: 'OBJECT',
          title: 'Cover',
        },
      },
    ],
    spreadsheetId: 'sheet-1',
    ...overrides,
  };
}

describe('sheets structure resolver', () => {
  it('resolves multiple sheets, hidden flags, ordering, named ranges, and active gid', async () => {
    const fetchImpl = vi
      .fn<FetchImpl>()
      .mockResolvedValue(createJsonResponse(createSpreadsheetPayload()));
    const { resolver } = createSheetsResolver(fetchImpl);

    const result = await resolver.resolveStructure({
      file: {
        fileId: 'sheet-1',
        isReadOnly: false,
      },
      sourceUrl: 'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=200',
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.structure.title).toBe('Representative spreadsheet');
      expect(result.structure.activeSheetId).toBe(200);
      expect(result.structure.sheets.map((sheet) => sheet.sheetId)).toEqual([
        100, 200, 300,
      ]);
      expect(result.structure.sheets[0]).toMatchObject({
        id: 'sheet:100',
        index: 0,
        isActive: false,
        sheetType: 'OBJECT',
        title: 'Cover',
        webViewLink:
          'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=100',
      });
      expect(result.structure.sheets[1]).toMatchObject({
        id: 'sheet:200',
        isActive: true,
        isHidden: false,
        rowCount: 200,
        columnCount: 12,
      });
      expect(result.structure.sheets[2]).toMatchObject({
        id: 'sheet:300',
        isHidden: true,
      });
      expect(result.structure.namedRanges).toEqual([
        {
          name: 'BudgetArea',
          namedRangeId: 'range-1',
          sheetId: 200,
        },
      ]);
    }
  });

  it('handles empty spreadsheets and invalid gid values', async () => {
    const fetchImpl = vi.fn<FetchImpl>().mockResolvedValue(
      createJsonResponse(
        createSpreadsheetPayload({
          namedRanges: [],
          sheets: [],
          spreadsheetId: 'empty-sheet',
        }),
      ),
    );
    const { resolver } = createSheetsResolver(fetchImpl);

    const result = await resolver.resolveStructure({
      file: {
        fileId: 'empty-sheet',
        isReadOnly: false,
      },
      sourceUrl:
        'https://docs.google.com/spreadsheets/d/empty-sheet/edit#gid=not-a-number',
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.structure.activeSheetId).toBeNull();
      expect(result.structure.sheets).toEqual([]);
      expect(result.structure.namedRanges).toEqual([]);
    }
  });

  it('preserves read-only state from drive metadata', async () => {
    const fetchImpl = vi
      .fn<FetchImpl>()
      .mockResolvedValue(createJsonResponse(createSpreadsheetPayload()));
    const { resolver } = createSheetsResolver(fetchImpl);

    const result = await resolver.resolveStructure({
      file: {
        fileId: 'sheet-1',
        isReadOnly: true,
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.structure.isReadOnly).toBe(true);
    }
  });

  it('maps permission errors, malformed responses, and partial batch failures', async () => {
    const permissionFetch = vi.fn<FetchImpl>().mockResolvedValue(
      createJsonResponse(
        {
          error: {
            errors: [{ reason: 'forbidden' }],
            message: 'The caller does not have permission',
          },
        },
        403,
      ),
    );
    const permissionResolver = createSheetsResolver(permissionFetch).resolver;
    const permissionResult = await permissionResolver.resolveStructure({
      file: {
        fileId: 'sheet-1',
        isReadOnly: false,
      },
    });

    expect(permissionResult.ok).toBe(false);
    if (!permissionResult.ok) {
      expect(permissionResult.error.code).toBe('permission-denied');
    }

    const malformedFetch = vi
      .fn<FetchImpl>()
      .mockResolvedValue(createJsonResponse({ spreadsheetId: 1 }));
    const malformedResolver = createSheetsResolver(malformedFetch).resolver;
    const malformedResult = await malformedResolver.resolveStructure({
      file: {
        fileId: 'sheet-1',
        isReadOnly: false,
      },
    });

    expect(malformedResult.ok).toBe(false);
    if (!malformedResult.ok) {
      expect(malformedResult.error.code).toBe('invalid-response');
    }

    const batchFetch = vi.fn<FetchImpl>((input: string | URL | Request) => {
      const url = new URL(String(input));
      const spreadsheetId = url.pathname.split('/').pop();

      if (spreadsheetId === 'sheet-1') {
        return Promise.resolve(
          createJsonResponse(
            createSpreadsheetPayload({
              spreadsheetId: 'sheet-1',
            }),
          ),
        );
      }

      return Promise.resolve(
        createJsonResponse(
          {
            error: {
              errors: [{ reason: 'notFound' }],
              message: 'Spreadsheet not found',
            },
          },
          404,
        ),
      );
    });
    const batchResolver = createSheetsResolver(batchFetch).resolver;

    const batchResults = await batchResolver.resolveStructures([
      {
        file: {
          fileId: 'sheet-1',
          isReadOnly: false,
        },
      },
      {
        file: {
          fileId: 'sheet-2',
          isReadOnly: false,
        },
      },
    ]);

    expect(batchResults[0]?.ok).toBe(true);
    expect(batchResults[1]?.ok).toBe(false);
    if (batchResults[1] && !batchResults[1].ok) {
      expect(batchResults[1].error.code).toBe('not-found');
    }
  });

  it('uses a metadata-only fields mask and does not request grid data or ranges', async () => {
    const fetchImpl = vi
      .fn<FetchImpl>()
      .mockResolvedValue(createJsonResponse(createSpreadsheetPayload()));
    const { resolver } = createSheetsResolver(fetchImpl);

    await resolver.resolveStructure({
      file: {
        fileId: 'sheet-1',
        isReadOnly: false,
      },
      sourceUrl: 'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=200',
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const requestUrl = new URL(String(fetchImpl.mock.calls[0]?.[0]));
    expect(requestUrl.searchParams.get('fields')).toBe(SHEETS_STRUCTURE_FIELDS);
    expect(requestUrl.searchParams.has('includeGridData')).toBe(false);
    expect(requestUrl.searchParams.has('ranges')).toBe(false);
  });
});
