import { z } from 'zod';

import {
  type OfficeFileKind,
  type OfficeStructure,
  mapOfficeMimeTypeToKind,
  parseOfficeStructure,
} from './office';

export const PUBLIC_WORKSPACE_KINDS = [
  'google-docs',
  'google-sheets',
  'google-slides',
  'office-docx',
  'office-pptx',
  'office-xlsx',
] as const;

export type PublicWorkspaceKind = (typeof PUBLIC_WORKSPACE_KINDS)[number];

export type PublicWorkspaceResolutionStatus =
  | 'public-file'
  | 'office_public_ready'
  | 'office_authorization_required'
  | 'resource_key_required'
  | 'not_public'
  | 'not_found'
  | 'api_key_misconfigured'
  | 'file-not-found'
  | 'bridge-unavailable'
  | 'download_disabled'
  | 'office_file_too_large'
  | 'unsupported-file-type'
  | 'corrupted_office_file'
  | 'unsupported-url';

export type PublicWorkspaceResolution = {
  message: string | null;
  mode: 'public';
  status: PublicWorkspaceResolutionStatus;
};

export type PublicWorkspaceFileSummary = {
  fileId: string;
  isReadOnly: boolean;
  kind: PublicWorkspaceKind;
  title: string;
  webViewLink: string;
};

export type PublicWorkspaceResolveSuccess = {
  file: PublicWorkspaceFileSummary;
  ok: true;
  resolution: PublicWorkspaceResolution;
  structure: unknown;
};

export type PublicWorkspaceResolveFailure = {
  error: {
    code: PublicWorkspaceResolutionStatus;
    message: string;
  };
  ok: false;
  resolution: PublicWorkspaceResolution;
};

export type PublicWorkspaceResolveResult =
  | PublicWorkspaceResolveSuccess
  | PublicWorkspaceResolveFailure;

export type PublicWorkspaceResolveInput = {
  apiKey?: string;
  fileId: string;
  kind: PublicWorkspaceKind;
  resourceKey?: string;
  sourceUrl?: string;
};

class PublicWorkspaceApiError extends Error {
  constructor(
    readonly code: Exclude<PublicWorkspaceResolutionStatus, 'public-file'>,
    message: string,
  ) {
    super(message);
  }
}

const PUBLIC_OFFICE_DOWNLOAD_TIMEOUT_MS = 10000;
const PUBLIC_OFFICE_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const PUBLIC_OFFICE_MAX_ZIP_ENTRY_COUNT = 200;
const PUBLIC_OFFICE_MAX_ENTRY_UNCOMPRESSED_BYTES = 4 * 1024 * 1024;
const PUBLIC_OFFICE_MAX_TOTAL_UNCOMPRESSED_BYTES = 20 * 1024 * 1024;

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

const slidesApiSchema = z
  .object({
    presentationId: z.string().min(1),
    slides: z
      .array(
        z
          .object({
            notesPage: z
              .object({
                objectId: z.string().min(1).optional(),
              })
              .passthrough()
              .optional(),
            objectId: z.string().min(1),
            slideProperties: z
              .object({
                notesPageId: z.string().min(1).optional(),
              })
              .passthrough()
              .optional(),
          })
          .passthrough(),
      )
      .optional(),
    title: z.string().min(1).optional(),
  })
  .passthrough();

const drivePublicFileSchema = z
  .object({
    capabilities: z
      .object({
        canDownload: z.boolean().optional(),
      })
      .strict()
      .optional(),
    id: z.string().min(1),
    mimeType: z.string().min(1),
    name: z.string().min(1),
    resourceKey: z.string().min(1).optional(),
    size: z.string().regex(/^\d+$/).optional(),
    webViewLink: z.string().url().optional(),
  })
  .strict();

type DocsTabApiNode = {
  childTabs?: readonly DocsTabApiNode[] | undefined;
  tabId: string;
  title?: string | undefined;
};

type PublicDocsTabNode = {
  children: PublicDocsTabNode[];
  depth: number;
  id: string;
  index: number;
  isActive: boolean;
  isLegacyFallback: boolean;
  parentId: string | null;
  tabId: string;
  title: string;
  webViewLink: string;
};

function createResolution(
  status: PublicWorkspaceResolutionStatus,
  message: string | null,
): PublicWorkspaceResolution {
  return {
    message,
    mode: 'public',
    status,
  };
}

function isOfficeFileMessage(message: string) {
  return /(?:\.docx|\.xlsx|\.pptx|\bword\b|\bexcel\b|\bpowerpoint\b|\boffice\b|openxml|not supported for this (?:document|spreadsheet|presentation)|unsupported.*microsoft)/i.test(
    message,
  );
}

function extractGoogleErrorMessage(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  const maybeError = (payload as { error?: unknown }).error;
  if (!maybeError || typeof maybeError !== 'object') {
    return null;
  }

  const message = (maybeError as { message?: unknown }).message;
  return typeof message === 'string' && message.trim().length > 0
    ? message.trim()
    : null;
}

function buildPublicUrl(
  apiKey: string,
  host:
    | 'docs.googleapis.com'
    | 'www.googleapis.com'
    | 'sheets.googleapis.com'
    | 'slides.googleapis.com',
  path: string,
  query: Record<string, string>,
) {
  const url = new URL(`https://${host}${path}`);
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }
  url.searchParams.set('key', apiKey);
  return url;
}

function createDriveResourceKeyHeader(fileId: string, resourceKey?: string) {
  const trimmed = resourceKey?.trim();
  if (!trimmed) {
    return undefined;
  }

  return `${fileId}/${trimmed}`;
}

function createPublicRequestHeaders(
  fileId: string,
  resourceKey?: string,
  accept?: string,
) {
  const headers = new Headers();
  if (accept) {
    headers.set('accept', accept);
  }
  const driveResourceKey = createDriveResourceKeyHeader(fileId, resourceKey);
  if (driveResourceKey) {
    headers.set('X-Goog-Drive-Resource-Keys', driveResourceKey);
  }
  return headers;
}

function classifyPublicOfficeError(
  status: number,
  message: string,
): Exclude<
  PublicWorkspaceResolutionStatus,
  'public-file' | 'office_public_ready'
> {
  const normalizedMessage = message.toLowerCase();

  if (
    normalizedMessage.includes('api key') ||
    normalizedMessage.includes('api_key') ||
    normalizedMessage.includes('referer') ||
    normalizedMessage.includes('request is missing a valid api key')
  ) {
    return 'api_key_misconfigured';
  }

  if (normalizedMessage.includes('resource key')) {
    return 'resource_key_required';
  }

  if (status === 429 || status >= 500) {
    return 'bridge-unavailable';
  }

  if (status === 404) {
    return normalizedMessage.includes('not found') ? 'not_found' : 'not_public';
  }

  if (status === 401 || status === 403) {
    return 'not_public';
  }

  return 'bridge-unavailable';
}

function normalizeTitle(title: string | undefined, fallback: string) {
  const trimmed = title?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : fallback;
}

function createDocsWebViewLink(documentId: string, tabId?: string) {
  const baseUrl = `https://docs.google.com/document/d/${encodeURIComponent(
    documentId,
  )}/edit`;
  return tabId ? `${baseUrl}?tab=${encodeURIComponent(tabId)}` : baseUrl;
}

function createSheetWebViewLink(spreadsheetId: string, sheetId: number) {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    spreadsheetId,
  )}/edit#gid=${encodeURIComponent(String(sheetId))}`;
}

function createPresentationWebViewLink(
  presentationId: string,
  slideId?: string,
) {
  const baseUrl = `https://docs.google.com/presentation/d/${encodeURIComponent(
    presentationId,
  )}/edit`;
  return slideId
    ? `${baseUrl}#slide=id.${encodeURIComponent(slideId)}`
    : baseUrl;
}

function parseActiveTabId(sourceUrl?: string): string | null {
  if (!sourceUrl) {
    return null;
  }

  try {
    const url = new URL(sourceUrl);
    const tab = url.searchParams.get('tab');
    return tab && tab.trim().length > 0 ? tab : null;
  } catch {
    return null;
  }
}

function parseActiveSheetId(sourceUrl?: string): number | null {
  if (!sourceUrl) {
    return null;
  }

  try {
    const url = new URL(sourceUrl);
    const hash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
    const params = new URLSearchParams(hash);
    const gid = params.get('gid') ?? url.searchParams.get('gid');
    if (!gid) {
      return null;
    }

    const activeSheetId = Number(gid);
    return Number.isInteger(activeSheetId) && activeSheetId >= 0
      ? activeSheetId
      : null;
  } catch {
    return null;
  }
}

function parseActiveSlideId(sourceUrl?: string): string | null {
  if (!sourceUrl) {
    return null;
  }

  try {
    const url = new URL(sourceUrl);
    const hash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
    const params = new URLSearchParams(hash);
    const slide = params.get('slide');
    if (!slide || !slide.startsWith('id.')) {
      return null;
    }
    return slide.slice(3);
  } catch {
    return null;
  }
}

function createDocsNode(
  node: DocsTabApiNode,
  options: {
    activeTabId: string | null;
    documentId: string;
    isLegacyFallback: boolean;
    parentId: string | null;
    siblingIndex: number;
    depth: number;
  },
): PublicDocsTabNode {
  const tabId = node.tabId.trim();
  const title = normalizeTitle(node.title, 'Untitled tab');
  const children = (node.childTabs ?? []).map((child, index) =>
    createDocsNode(child, {
      ...options,
      parentId: `tab:${tabId}`,
      siblingIndex: index,
      depth: options.depth + 1,
    }),
  );

  return {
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
  };
}

function createDocsStructure(
  data: z.infer<typeof docsDocumentApiSchema>,
  sourceUrl?: string,
) {
  const activeTabId = parseActiveTabId(sourceUrl);
  const tabs = (data.tabs ?? [])
    .map((tab, index) =>
      createDocsNode(tab, {
        activeTabId,
        depth: 0,
        documentId: data.documentId,
        isLegacyFallback: false,
        parentId: null,
        siblingIndex: index,
      }),
    )
    .filter((tab) => tab.tabId.trim().length > 0);

  const title = normalizeTitle(data.title, 'Untitled document');
  return {
    activeTabId,
    documentId: data.documentId,
    isLegacyFallback: tabs.length === 0,
    isReadOnly: true,
    tabs:
      tabs.length > 0
        ? tabs
        : [
            {
              children: [],
              depth: 0,
              id: `document:${data.documentId}`,
              index: 0,
              isActive: activeTabId === null,
              isLegacyFallback: true,
              parentId: null,
              tabId: data.documentId,
              title,
              webViewLink: createDocsWebViewLink(data.documentId),
            },
          ],
    title,
    webViewLink: createDocsWebViewLink(data.documentId),
  };
}

function createSheetsStructure(
  data: z.infer<typeof spreadsheetApiSchema>,
  sourceUrl?: string,
) {
  const activeSheetId = parseActiveSheetId(sourceUrl);
  const sheets = [...(data.sheets ?? [])]
    .sort((left, right) => left.properties.index - right.properties.index)
    .map(({ properties }) => ({
      columnCount: properties.gridProperties?.columnCount ?? null,
      id: `sheet:${properties.sheetId}`,
      index: properties.index,
      isActive: activeSheetId === properties.sheetId,
      isHidden: properties.hidden ?? false,
      rowCount: properties.gridProperties?.rowCount ?? null,
      sheetId: properties.sheetId,
      sheetType: properties.sheetType ?? 'GRID',
      title: properties.title,
      webViewLink: createSheetWebViewLink(
        data.spreadsheetId,
        properties.sheetId,
      ),
    }));

  return {
    activeSheetId,
    isReadOnly: true,
    namedRanges: (data.namedRanges ?? []).map((namedRange) => ({
      name: namedRange.name,
      namedRangeId: namedRange.namedRangeId,
      sheetId: namedRange.range?.sheetId ?? null,
    })),
    sheets,
    spreadsheetId: data.spreadsheetId,
    title: data.properties.title,
  };
}

function createSlideItem(
  slide: NonNullable<z.infer<typeof slidesApiSchema>['slides']>[number],
  options: {
    activeSlideId: string | null;
    index: number;
    presentationId: string;
  },
) {
  const objectId = slide.objectId.trim();
  const slideNumber = options.index + 1;
  return {
    hasNotes: Boolean(slide.notesPage || slide.slideProperties?.notesPageId),
    id: `slide:${objectId}`,
    index: options.index,
    isActive: options.activeSlideId === objectId,
    number: slideNumber,
    objectId,
    slideProperties: slide.slideProperties
      ? {
          notesPageId: slide.slideProperties.notesPageId,
        }
      : null,
    thumbnailStatus: 'lazy' as const,
    title: `Slide ${slideNumber}`,
    webViewLink: createPresentationWebViewLink(
      options.presentationId,
      objectId,
    ),
  };
}

function createSlidesStructure(
  data: z.infer<typeof slidesApiSchema>,
  sourceUrl?: string,
) {
  const activeSlideId = parseActiveSlideId(sourceUrl);
  const slides = (data.slides ?? []).map((slide, index) =>
    createSlideItem(slide, {
      activeSlideId,
      index,
      presentationId: data.presentationId,
    }),
  );

  return {
    activeSlideId,
    isReadOnly: true,
    presentationId: data.presentationId,
    slides,
    title: normalizeTitle(data.title, 'Untitled presentation'),
    webViewLink: createPresentationWebViewLink(data.presentationId),
  };
}

async function fetchPublicJson<T>(
  url: URL,
  options?: { fileId?: string; resourceKey?: string },
): Promise<T> {
  const response = await fetch(url.toString(), {
    headers:
      options?.fileId != null
        ? createPublicRequestHeaders(
            options.fileId,
            options.resourceKey,
            'application/json',
          )
        : { accept: 'application/json' },
    signal: AbortSignal.timeout(PUBLIC_OFFICE_DOWNLOAD_TIMEOUT_MS),
  });

  const payload = (await response.json()) as T;
  if (!response.ok) {
    const message =
      extractGoogleErrorMessage(payload) ??
      `Public Google API request failed with status ${response.status}.`;

    if (message.toLowerCase().includes('api key')) {
      throw new PublicWorkspaceApiError('api_key_misconfigured', message);
    }

    if (isOfficeFileMessage(message)) {
      throw new PublicWorkspaceApiError(
        'unsupported-file-type',
        'This Workspace link points to an Office-format file. Office files opened in Google editors are not supported in this task.',
      );
    }
    if (response.status === 404) {
      throw new PublicWorkspaceApiError('file-not-found', message);
    }
    if (response.status === 429 || response.status >= 500) {
      throw new PublicWorkspaceApiError('bridge-unavailable', message);
    }

    throw new PublicWorkspaceApiError('not_public', message);
  }

  return payload;
}

async function fetchPublicBinary(
  url: URL,
  options: { fileId: string; resourceKey?: string },
): Promise<Uint8Array> {
  const response = await fetch(url.toString(), {
    headers: createPublicRequestHeaders(options.fileId, options.resourceKey),
    signal: AbortSignal.timeout(PUBLIC_OFFICE_DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as unknown;
    const message =
      extractGoogleErrorMessage(payload) ??
      `Public Google API request failed with status ${response.status}.`;
    throw new PublicWorkspaceApiError(
      classifyPublicOfficeError(response.status, message),
      message,
    );
  }

  const buffer = new Uint8Array(await response.arrayBuffer());
  return buffer;
}

async function resolvePublicOfficeFile(
  input: PublicWorkspaceResolveInput,
  fallbackKind: OfficeFileKind,
): Promise<PublicWorkspaceResolveResult> {
  let metadata: z.infer<typeof drivePublicFileSchema>;
  try {
    metadata = drivePublicFileSchema.parse(
      await fetchPublicJson(
        buildPublicUrl(
          input.apiKey!.trim(),
          'www.googleapis.com',
          `/drive/v3/files/${encodeURIComponent(input.fileId)}`,
          {
            fields:
              'id,name,mimeType,size,resourceKey,webViewLink,capabilities(canDownload)',
            supportsAllDrives: 'true',
          },
        ),
        {
          fileId: input.fileId,
          resourceKey: input.resourceKey,
        },
      ),
    );
  } catch (error) {
    if (error instanceof PublicWorkspaceApiError) {
      if (error.code === 'file-not-found') {
        const classified = classifyPublicOfficeError(404, error.message);
        throw new PublicWorkspaceApiError(
          classified === 'not_public'
            ? 'office_authorization_required'
            : classified,
          error.message,
        );
      }
      if (error.code === 'not_public') {
        throw new PublicWorkspaceApiError(
          classifyPublicOfficeError(403, error.message) === 'not_public'
            ? 'office_authorization_required'
            : classifyPublicOfficeError(403, error.message),
          error.message,
        );
      }
    }
    throw error;
  }
  const officeKind = mapOfficeMimeTypeToKind(metadata.mimeType);
  if (!officeKind || officeKind !== fallbackKind) {
    throw new PublicWorkspaceApiError(
      'unsupported-file-type',
      'This Google editor link does not point to a supported Office file.',
    );
  }
  if (!metadata.capabilities?.canDownload) {
    throw new PublicWorkspaceApiError(
      'download_disabled',
      'Download is disabled for this Office file.',
    );
  }
  if (
    metadata.size &&
    Number(metadata.size) > PUBLIC_OFFICE_MAX_FILE_SIZE_BYTES
  ) {
    throw new PublicWorkspaceApiError(
      'office_file_too_large',
      `Office files larger than ${PUBLIC_OFFICE_MAX_FILE_SIZE_BYTES} bytes are not supported.`,
    );
  }

  let binary: Uint8Array;
  try {
    binary = await fetchPublicBinary(
      buildPublicUrl(
        input.apiKey!.trim(),
        'www.googleapis.com',
        `/drive/v3/files/${encodeURIComponent(input.fileId)}`,
        {
          alt: 'media',
          supportsAllDrives: 'true',
        },
      ),
      {
        fileId: input.fileId,
        resourceKey: input.resourceKey,
      },
    );
  } catch (error) {
    if (
      error instanceof PublicWorkspaceApiError &&
      error.code === 'not_public'
    ) {
      throw new PublicWorkspaceApiError(
        'office_authorization_required',
        error.message,
      );
    }
    throw error;
  }
  if (binary.byteLength > PUBLIC_OFFICE_MAX_FILE_SIZE_BYTES) {
    throw new PublicWorkspaceApiError(
      'office_file_too_large',
      `Office files larger than ${PUBLIC_OFFICE_MAX_FILE_SIZE_BYTES} bytes are not supported.`,
    );
  }

  let structure: OfficeStructure;
  try {
    structure = await parseOfficeStructure(
      {
        fileId: metadata.id,
        kind: officeKind,
        name: metadata.name,
        webViewLink: metadata.webViewLink ?? null,
      },
      binary,
      {
        maxEntryUncompressedBytes: PUBLIC_OFFICE_MAX_ENTRY_UNCOMPRESSED_BYTES,
        maxTotalUncompressedBytes: PUBLIC_OFFICE_MAX_TOTAL_UNCOMPRESSED_BYTES,
        maxZipEntryCount: PUBLIC_OFFICE_MAX_ZIP_ENTRY_COUNT,
      },
    );
  } catch (error) {
    throw new PublicWorkspaceApiError(
      'corrupted_office_file',
      error instanceof Error
        ? error.message
        : 'Office file structure could not be parsed.',
    );
  }

  return {
    file: {
      fileId: metadata.id,
      isReadOnly: true,
      kind: officeKind,
      title: metadata.name,
      webViewLink:
        metadata.webViewLink ??
        `https://drive.google.com/file/d/${encodeURIComponent(metadata.id)}/view`,
    },
    ok: true,
    resolution: createResolution('office_public_ready', null),
    structure,
  };
}

export async function resolvePublicWorkspaceFile(
  input: PublicWorkspaceResolveInput,
): Promise<PublicWorkspaceResolveResult> {
  if (!input.apiKey?.trim()) {
    return {
      ok: false,
      error: {
        code: 'api_key_misconfigured',
        message: 'Public Workspace resolver is not configured.',
      },
      resolution: createResolution(
        'api_key_misconfigured',
        'Public Workspace resolver is not configured.',
      ),
    };
  }

  try {
    switch (input.kind) {
      case 'google-docs': {
        try {
          const payload = await fetchPublicJson<
            z.infer<typeof docsDocumentApiSchema>
          >(
            buildPublicUrl(
              input.apiKey,
              'docs.googleapis.com',
              `/v1/documents/${encodeURIComponent(input.fileId)}`,
              {
                fields: 'documentId,tabs,title',
                includeTabsContent: 'true',
              },
            ),
          );
          const parsed = docsDocumentApiSchema.parse(payload);
          return {
            file: {
              fileId: parsed.documentId,
              isReadOnly: true,
              kind: 'google-docs',
              title: normalizeTitle(parsed.title, 'Untitled document'),
              webViewLink: createDocsWebViewLink(parsed.documentId),
            },
            ok: true,
            resolution: createResolution('public-file', null),
            structure: createDocsStructure(parsed, input.sourceUrl),
          };
        } catch (error) {
          if (
            error instanceof PublicWorkspaceApiError &&
            error.code === 'unsupported-file-type'
          ) {
            return await resolvePublicOfficeFile(input, 'office-docx');
          }
          throw error;
        }
      }
      case 'google-sheets': {
        try {
          const payload = await fetchPublicJson<
            z.infer<typeof spreadsheetApiSchema>
          >(
            buildPublicUrl(
              input.apiKey,
              'sheets.googleapis.com',
              `/v4/spreadsheets/${encodeURIComponent(input.fileId)}`,
              {
                fields:
                  'spreadsheetId,properties(title),sheets(properties(sheetId,title,index,hidden,sheetType,gridProperties(rowCount,columnCount))),namedRanges(namedRangeId,name,range(sheetId))',
              },
            ),
          );
          const parsed = spreadsheetApiSchema.parse(payload);
          return {
            file: {
              fileId: parsed.spreadsheetId,
              isReadOnly: true,
              kind: 'google-sheets',
              title: parsed.properties.title,
              webViewLink: `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
                parsed.spreadsheetId,
              )}/edit`,
            },
            ok: true,
            resolution: createResolution('public-file', null),
            structure: createSheetsStructure(parsed, input.sourceUrl),
          };
        } catch (error) {
          if (
            error instanceof PublicWorkspaceApiError &&
            error.code === 'unsupported-file-type'
          ) {
            return await resolvePublicOfficeFile(input, 'office-xlsx');
          }
          throw error;
        }
      }
      case 'google-slides': {
        try {
          const payload = await fetchPublicJson<
            z.infer<typeof slidesApiSchema>
          >(
            buildPublicUrl(
              input.apiKey,
              'slides.googleapis.com',
              `/v1/presentations/${encodeURIComponent(input.fileId)}`,
              {
                fields:
                  'presentationId,title,slides(objectId,slideProperties,notesPage)',
              },
            ),
          );
          const parsed = slidesApiSchema.parse(payload);
          return {
            file: {
              fileId: parsed.presentationId,
              isReadOnly: true,
              kind: 'google-slides',
              title: normalizeTitle(parsed.title, 'Untitled presentation'),
              webViewLink: createPresentationWebViewLink(parsed.presentationId),
            },
            ok: true,
            resolution: createResolution('public-file', null),
            structure: createSlidesStructure(parsed, input.sourceUrl),
          };
        } catch (error) {
          if (
            error instanceof PublicWorkspaceApiError &&
            error.code === 'unsupported-file-type'
          ) {
            return await resolvePublicOfficeFile(input, 'office-pptx');
          }
          throw error;
        }
      }
      case 'office-docx':
      case 'office-pptx':
      case 'office-xlsx': {
        return await resolvePublicOfficeFile(input, input.kind);
      }
      default:
        return {
          ok: false,
          error: {
            code: 'unsupported-url',
            message: 'Unsupported Workspace URL.',
          },
          resolution: createResolution(
            'unsupported-url',
            'Unsupported Workspace URL.',
          ),
        };
    }
  } catch (error) {
    const status =
      error instanceof PublicWorkspaceApiError
        ? error.code
        : 'bridge-unavailable';
    const message =
      error instanceof Error ? error.message : 'Public file is not accessible.';
    return {
      ok: false,
      error: {
        code: status,
        message,
      },
      resolution: createResolution(status, message),
    };
  }
}
