import { z } from 'zod';

import { parseWorkspaceUrl } from '../collector/url-parser';
import { createLogger } from '../background/logger';
import { GoogleApiClientError, createGoogleApiClient } from '../google/client';

export const DOCS_TABS_FIELDS = 'documentId,title,tabs';

const docsTabApiSchema: z.ZodType<DocsTabApiNode> = z.lazy(() =>
  z
    .object({
      childTabs: z.array(docsTabApiSchema).optional(),
      tabId: z.string().min(1),
      title: z.string().min(1).optional(),
    })
    .passthrough(),
);

const docsDocumentApiSchema = z
  .object({
    documentId: z.string().min(1),
    tabs: z.array(docsTabApiSchema).optional(),
    title: z.string().min(1).optional(),
  })
  .passthrough();

export interface DocsTabNode {
  children: DocsTabNode[];
  depth: number;
  id: string;
  index: number;
  isActive: boolean;
  isLegacyFallback: boolean;
  parentId: string | null;
  tabId: string;
  title: string;
  webViewLink: string;
}

const docsTabNodeSchema: z.ZodType<DocsTabNode> = z.lazy(() =>
  z
    .object({
      children: z.array(docsTabNodeSchema),
      depth: z.number().int().nonnegative(),
      id: z.string().min(1),
      index: z.number().int().nonnegative(),
      isActive: z.boolean(),
      isLegacyFallback: z.boolean(),
      parentId: z.string().min(1).nullable(),
      tabId: z.string().min(1),
      title: z.string().min(1),
      webViewLink: z.string().url(),
    })
    .strict(),
);

const docsStructureSchema = z
  .object({
    activeTabId: z.string().min(1).nullable(),
    documentId: z.string().min(1),
    isLegacyFallback: z.boolean(),
    isReadOnly: z.boolean(),
    tabs: z.array(docsTabNodeSchema),
    title: z.string().min(1),
    webViewLink: z.string().url(),
  })
  .strict();

const docsStructureErrorSchema = z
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

const docsStructureSuccessSchema = z
  .object({
    error: z.null(),
    ok: z.literal(true),
    structure: docsStructureSchema,
  })
  .strict();

const docsStructureFailureSchema = z
  .object({
    error: docsStructureErrorSchema,
    ok: z.literal(false),
    structure: z.null(),
  })
  .strict();

export type DocsTabApiNode = {
  childTabs?: readonly DocsTabApiNode[] | undefined;
  tabId: string;
  title?: string | undefined;
};

export type DocsStructure = z.infer<typeof docsStructureSchema>;
export type DocsStructureError = z.infer<typeof docsStructureErrorSchema>;
export type DocsStructureSuccess = z.infer<typeof docsStructureSuccessSchema>;
export type DocsStructureFailure = z.infer<typeof docsStructureFailureSchema>;
export type DocsStructureResult = DocsStructureSuccess | DocsStructureFailure;

type GoogleApiClient = ReturnType<typeof createGoogleApiClient>;
type Logger = ReturnType<typeof createLogger>;

export type DocsTabsResolverDependencies = {
  apiClient: GoogleApiClient;
  logger: Logger;
};

export type DocsTabsResolveInput = {
  file: {
    fileId: string;
    isReadOnly: boolean;
  };
  sourceUrl?: string;
};

function createCorrelationId() {
  return crypto.randomUUID();
}

function isOfficeFileMessage(message: string) {
  return /(?:\.docx|\.xlsx|\.pptx|\bword\b|\bexcel\b|\bpowerpoint\b|\boffice\b|openxml|not supported for this document|unsupported.*microsoft)/i.test(
    message,
  );
}

function createDocsWebViewLink(documentId: string, tabId?: string) {
  const baseUrl = `https://docs.google.com/document/d/${encodeURIComponent(
    documentId,
  )}/edit`;
  return tabId
    ? `${baseUrl}?tab=${encodeURIComponent(tabId)}`
    : baseUrl;
}

function normalizeTitle(title: string | undefined, fallback: string) {
  const trimmed = title?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : fallback;
}

function parseActiveTabId(sourceUrl?: string): string | null {
  if (!sourceUrl) {
    return null;
  }

  const parsedUrl = parseWorkspaceUrl(sourceUrl);
  if (
    parsedUrl.fileType !== 'google-docs' ||
    parsedUrl.internalItemKind !== 'document-tab' ||
    !parsedUrl.internalItemId
  ) {
    return null;
  }

  return parsedUrl.internalItemId;
}

function createDocsStructureError(
  code: DocsStructureError['code'],
  correlationId: string,
  message: string,
): DocsStructureError {
  return {
    code,
    correlationId,
    message,
    retryable:
      code === 'rate-limited' ||
      code === 'quota-exceeded' ||
      code === 'network-error',
  };
}

function mapDocsApiError(error: unknown, correlationId: string): DocsStructureError {
  if (error instanceof GoogleApiClientError) {
    switch (error.code) {
      case 'INSUFFICIENT_SCOPE':
        return createDocsStructureError(
          'insufficient-scope',
          correlationId,
          error.message,
        );
      case 'FILE_NOT_FOUND':
        return createDocsStructureError('not-found', correlationId, error.message);
      case 'RATE_LIMITED':
        return createDocsStructureError(
          'rate-limited',
          correlationId,
          error.message,
        );
      case 'QUOTA_EXCEEDED':
        return createDocsStructureError(
          'quota-exceeded',
          correlationId,
          error.message,
        );
      case 'INVALID_RESPONSE':
        return createDocsStructureError(
          'invalid-response',
          correlationId,
          error.message,
        );
      case 'NETWORK_ERROR':
      case 'REQUEST_TIMEOUT':
      case 'CANCELLED':
        return createDocsStructureError(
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
        return createDocsStructureError('auth-required', correlationId, error.message);
      case 'GOOGLE_API_ERROR':
      default:
        if (isOfficeFileMessage(error.message)) {
          return createDocsStructureError(
            'unsupported-file-type',
            correlationId,
            'This Docs link points to an Office-format file. Office files opened in Google editors are not supported in this task.',
          );
        }

        if (/read.?only|cannot.?modify/i.test(error.message)) {
          return createDocsStructureError('read-only', correlationId, error.message);
        }

        return createDocsStructureError(
          'permission-denied',
          correlationId,
          error.message,
        );
    }
  }

  return createDocsStructureError(
    'invalid-response',
    correlationId,
    'Docs tab resolver failed unexpectedly.',
  );
}

function assertDocsDocument(data: unknown, correlationId: string) {
  const parsed = docsDocumentApiSchema.safeParse(data);
  if (!parsed.success) {
    throw new GoogleApiClientError(
      'INVALID_RESPONSE',
      'Docs response did not match the expected schema.',
      correlationId,
    );
  }

  return parsed.data;
}

function createNode(
  node: DocsTabApiNode,
  options: {
    activeTabId: string | null;
    documentId: string;
    isLegacyFallback: boolean;
    parentId: string | null;
    siblingIndex: number;
    depth: number;
  },
): DocsTabNode {
  const tabId = node.tabId.trim();
  const title = normalizeTitle(node.title, 'Untitled tab');
  const children = (node.childTabs ?? []).map((child, index) =>
    createNode(child, {
      ...options,
      parentId: `tab:${tabId}`,
      siblingIndex: index,
      depth: options.depth + 1,
    }),
  );

  return docsTabNodeSchema.parse({
    children,
    depth: options.depth,
    id: `tab:${tabId}`,
    index: options.siblingIndex,
    isActive: options.activeTabId === tabId,
    isLegacyFallback: options.isLegacyFallback,
    parentId: options.parentId,
    tabId,
    title,
    webViewLink: createDocsWebViewLink(options.documentId, tabId),
  });
}

function createLegacyFallbackNode(structure: {
  activeTabId: string | null;
  documentId: string;
  title: string;
}): DocsTabNode {
  return docsTabNodeSchema.parse({
    children: [],
    depth: 0,
    id: `document:${structure.documentId}`,
    index: 0,
    isActive: structure.activeTabId === null,
    isLegacyFallback: true,
    parentId: null,
    tabId: structure.documentId,
    title: structure.title,
    webViewLink: createDocsWebViewLink(structure.documentId),
  });
}

function createDocsStructureSuccess(
  structure: DocsStructure,
): DocsStructureSuccess {
  return docsStructureSuccessSchema.parse({
    error: null,
    ok: true,
    structure,
  });
}

function createDocsStructureFailure(
  error: DocsStructureError,
): DocsStructureFailure {
  return docsStructureFailureSchema.parse({
    error,
    ok: false,
    structure: null,
  });
}

export function createDocsTabsResolver(
  dependencies: DocsTabsResolverDependencies,
) {
  async function resolveStructure(
    input: DocsTabsResolveInput,
  ): Promise<DocsStructureResult> {
    const correlationId = createCorrelationId();

    try {
      const response = await dependencies.apiClient.request<unknown>({
        correlationId,
        endpoint: {
          host: 'docs.googleapis.com',
          path: `/v1/documents/${encodeURIComponent(input.file.fileId)}`,
          query: {
            fields: DOCS_TABS_FIELDS,
            includeTabsContent: true,
          },
        },
        method: 'GET',
        responseType: 'json',
      });

      const payload = assertDocsDocument(response.data, correlationId);
      const activeTabId = parseActiveTabId(input.sourceUrl);
      const tabs = (payload.tabs ?? [])
        .map((tab, index) =>
          createNode(tab, {
            activeTabId,
            depth: 0,
            documentId: payload.documentId,
            isLegacyFallback: false,
            parentId: null,
            siblingIndex: index,
          }),
        )
        .filter((tab) => tab.tabId.trim().length > 0);

      const fallbackTitle = normalizeTitle(payload.title, 'Untitled document');
      const normalizedTabs =
        tabs.length > 0
          ? tabs
          : [
              createLegacyFallbackNode({
                activeTabId,
                documentId: payload.documentId,
                title: fallbackTitle,
              }),
            ];

      return createDocsStructureSuccess({
        activeTabId,
        documentId: payload.documentId,
        isLegacyFallback: tabs.length === 0,
        isReadOnly: input.file.isReadOnly,
        tabs: normalizedTabs,
        title: fallbackTitle,
        webViewLink: createDocsWebViewLink(payload.documentId),
      });
    } catch (error) {
      const mappedError = mapDocsApiError(error, correlationId);
      dependencies.logger.warn('Docs tab resolution failed.', {
        code: mappedError.code,
        correlationId,
      });
      return createDocsStructureFailure(mappedError);
    }
  }

  async function resolveStructures(
    inputs: readonly DocsTabsResolveInput[],
  ): Promise<DocsStructureResult[]> {
    return Promise.all(inputs.map((input) => resolveStructure(input)));
  }

  return {
    resolveStructure,
    resolveStructures,
  };
}
