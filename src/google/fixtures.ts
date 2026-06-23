import { z } from 'zod';

export const googleAuthFixtureSchema = z
  .object({
    code: z.enum([
      'AUTH_CANCELLED',
      'AUTH_DENIED',
      'TOKEN_EXPIRED',
      'OAUTH_NOT_CONFIGURED',
      'INSUFFICIENT_SCOPE',
      'AUTH_SUCCESS',
    ]),
    message: z.string().min(1),
    token: z.string().min(1).optional(),
    grantedScopes: z.array(z.string().min(1)).optional(),
  })
  .strict();

export const driveMetadataFixtureSchema = z
  .object({
    id: z.string().min(1),
    mimeType: z.string().min(1),
    modifiedTime: z.string().min(1),
    name: z.string().min(1),
  })
  .strict();

export const sheetsMetadataFixtureSchema = z
  .object({
    properties: z
      .object({
        title: z.string().min(1),
      })
      .strict(),
    sheets: z.array(
      z
        .object({
          properties: z
            .object({
              hidden: z.boolean().optional(),
              index: z.number().int().nonnegative(),
              sheetId: z.number().int().nonnegative(),
              title: z.string().min(1),
            })
            .strict(),
        })
        .strict(),
    ),
    spreadsheetId: z.string().min(1),
  })
  .strict();

const docsTabSchema: z.ZodTypeAny = z.lazy(() =>
  z
    .object({
      childTabs: z.array(docsTabSchema).optional(),
      tabId: z.string().min(1),
      title: z.string().min(1),
    })
    .strict(),
);

export const docsMetadataFixtureSchema = z
  .object({
    documentId: z.string().min(1),
    tabs: z.array(docsTabSchema),
    title: z.string().min(1),
  })
  .strict();

export const slidesMetadataFixtureSchema = z
  .object({
    presentationId: z.string().min(1),
    slides: z.array(
      z
        .object({
          objectId: z.string().min(1),
          pageElements: z.array(z.unknown()),
        })
        .strict(),
    ),
    title: z.string().min(1),
  })
  .strict();

export const GOOGLE_FIXTURES = {
  auth: {
    missingConfig: {
      code: 'OAUTH_NOT_CONFIGURED',
      message: 'Google OAuth is not configured for this build.',
    },
    permissionDenied: {
      code: 'AUTH_DENIED',
      message: 'Google authorization was denied.',
    },
    success: {
      code: 'AUTH_SUCCESS',
      message: 'Google authorization succeeded.',
      token: 'fixture-token',
      grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
    },
    tokenExpired: {
      code: 'TOKEN_EXPIRED',
      message: 'Google access token expired.',
    },
    insufficientScope: {
      code: 'INSUFFICIENT_SCOPE',
      message: 'Google authorization did not grant the required scopes.',
    },
    userCancelled: {
      code: 'AUTH_CANCELLED',
      message: 'Google authorization was cancelled.',
    },
  },
  docs: {
    multipleTabs: {
      documentId: 'doc-fixture-1',
      tabs: [
        {
          tabId: 'tab-root',
          title: 'Overview',
          childTabs: [
            {
              tabId: 'tab-child-1',
              title: 'Regional Notes',
            },
          ],
        },
        {
          tabId: 'tab-root-2',
          title: 'Appendix',
        },
      ],
      title: 'Representative document',
    },
    permissionFailure: {
      error: {
        errors: [{ reason: 'insufficientPermissions' }],
        message: 'Insufficient Permission',
      },
    },
  },
  drive: {
    fileNotFound: {
      error: {
        errors: [{ reason: 'notFound' }],
        message: 'File not found',
      },
    },
    metadataSuccess: {
      id: 'drive-file-1',
      mimeType: 'application/vnd.google-apps.spreadsheet',
      modifiedTime: '2026-06-23T05:00:00.000Z',
      name: 'Representative spreadsheet',
    },
    quotaExceeded: {
      error: {
        errors: [{ reason: 'quotaExceeded' }],
        message: 'Quota exceeded',
      },
    },
    rateLimited: {
      error: {
        errors: [{ reason: 'rateLimitExceeded' }],
        message: 'Rate limit exceeded',
      },
    },
    readOnly: {
      error: {
        errors: [{ reason: 'cannotModifyFile' }],
        message: 'File is read only',
      },
    },
    serverError: {
      error: {
        errors: [{ reason: 'backendError' }],
        message: 'Backend error',
      },
    },
  },
  sheets: {
    emptySpreadsheet: {
      properties: {
        title: 'Empty spreadsheet',
      },
      sheets: [],
      spreadsheetId: 'sheet-fixture-empty',
    },
    multipleSheets: {
      properties: {
        title: 'Representative spreadsheet',
      },
      sheets: [
        {
          properties: {
            index: 0,
            sheetId: 1,
            title: 'Summary',
          },
        },
        {
          properties: {
            hidden: true,
            index: 1,
            sheetId: 2,
            title: 'Hidden Details',
          },
        },
      ],
      spreadsheetId: 'sheet-fixture-1',
    },
    permissionFailure: {
      error: {
        errors: [{ reason: 'insufficientPermissions' }],
        message: 'Insufficient Permission',
      },
    },
  },
  slides: {
    multipleSlides: {
      presentationId: 'slides-fixture-1',
      slides: [
        {
          objectId: 'slide-1',
          pageElements: [],
        },
        {
          objectId: 'slide-2',
          pageElements: [],
        },
      ],
      title: 'Representative deck',
    },
    permissionFailure: {
      error: {
        errors: [{ reason: 'insufficientPermissions' }],
        message: 'Insufficient Permission',
      },
    },
  },
} as const;
