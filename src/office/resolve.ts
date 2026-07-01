import { XMLParser } from 'fast-xml-parser';
import JSZip from 'jszip';
import { z } from 'zod';

import { createLogger } from '../background/logger';
import type { DriveResolvedMetadata } from '../drive/metadata';
import { GoogleApiClientError, createGoogleApiClient } from '../google/client';

export const OFFICE_XLSX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const OFFICE_DOCX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const OFFICE_PPTX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export const OFFICE_FILE_KINDS = [
  'office-xlsx',
  'office-docx',
  'office-pptx',
] as const;

export const OFFICE_ITEM_LINK_CAPABILITIES = [
  'deep-link',
  'file-link-only',
  'no-link',
] as const;

const OFFICE_DOWNLOAD_TIMEOUT_MS = 10000;
const OFFICE_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const OFFICE_MAX_ZIP_ENTRY_COUNT = 200;
const OFFICE_MAX_ENTRY_UNCOMPRESSED_BYTES = 4 * 1024 * 1024;
const OFFICE_MAX_TOTAL_UNCOMPRESSED_BYTES = 20 * 1024 * 1024;

const officeWorksheetSchema = z
  .object({
    id: z.string().min(1),
    isHidden: z.boolean(),
    linkCapability: z.enum(OFFICE_ITEM_LINK_CAPABILITIES),
    order: z.number().int().nonnegative(),
    title: z.string().min(1),
    webViewLink: z.string().url().nullable(),
  })
  .strict();

const officeOutlineNodeSchema: z.ZodType<OfficeOutlineNode> = z.lazy(() =>
  z
    .object({
      children: z.array(officeOutlineNodeSchema),
      id: z.string().min(1),
      kind: z.enum(['bookmark', 'heading', 'section']),
      level: z.number().int().positive(),
      linkCapability: z.enum(OFFICE_ITEM_LINK_CAPABILITIES),
      title: z.string().min(1),
      webViewLink: z.string().url().nullable(),
    })
    .strict(),
);

const officeSlideSchema = z
  .object({
    id: z.string().min(1),
    linkCapability: z.enum(OFFICE_ITEM_LINK_CAPABILITIES),
    order: z.number().int().nonnegative(),
    title: z.string().min(1),
    webViewLink: z.string().url().nullable(),
  })
  .strict();

const officeSpreadsheetStructureSchema = z
  .object({
    kind: z.literal('office-xlsx'),
    title: z.string().min(1),
    webViewLink: z.string().url().nullable(),
    worksheets: z.array(officeWorksheetSchema),
  })
  .strict();

const officeDocumentStructureSchema = z
  .object({
    kind: z.literal('office-docx'),
    outline: z.array(officeOutlineNodeSchema),
    title: z.string().min(1),
    webViewLink: z.string().url().nullable(),
  })
  .strict();

const officePresentationStructureSchema = z
  .object({
    kind: z.literal('office-pptx'),
    slides: z.array(officeSlideSchema),
    title: z.string().min(1),
    webViewLink: z.string().url().nullable(),
  })
  .strict();

const officeStructureSchema = z.discriminatedUnion('kind', [
  officeSpreadsheetStructureSchema,
  officeDocumentStructureSchema,
  officePresentationStructureSchema,
]);

const officeStructureErrorSchema = z
  .object({
    code: z.enum([
      'auth-required',
      'insufficient-scope',
      'permission-denied',
      'not-found',
      'download-disabled',
      'office-file-too-large',
      'unsupported-file-type',
      'unsupported-or-corrupted-office-file',
      'api-unavailable',
    ]),
    correlationId: z.string().min(1),
    message: z.string().min(1),
    retryable: z.boolean(),
  })
  .strict();

const officeStructureSuccessSchema = z
  .object({
    error: z.null(),
    ok: z.literal(true),
    structure: officeStructureSchema,
  })
  .strict();

const officeStructureFailureSchema = z
  .object({
    error: officeStructureErrorSchema,
    ok: z.literal(false),
    structure: z.null(),
  })
  .strict();

export type OfficeFileKind = (typeof OFFICE_FILE_KINDS)[number];
export type OfficeItemLinkCapability =
  (typeof OFFICE_ITEM_LINK_CAPABILITIES)[number];
export type OfficeWorksheetLinkCapture = {
  gid: number;
  isHidden: boolean;
  title: string;
  webViewLink: string;
};
export type OfficeWorksheet = z.infer<typeof officeWorksheetSchema>;
export type OfficeOutlineNode = {
  children: OfficeOutlineNode[];
  id: string;
  kind: 'bookmark' | 'heading' | 'section';
  level: number;
  linkCapability: OfficeItemLinkCapability;
  title: string;
  webViewLink: string | null;
};
export type OfficeSlide = z.infer<typeof officeSlideSchema>;
export type OfficeStructure = z.infer<typeof officeStructureSchema>;
export type OfficeStructureError = z.infer<typeof officeStructureErrorSchema>;
export type OfficeStructureSuccess = z.infer<
  typeof officeStructureSuccessSchema
>;
export type OfficeStructureFailure = z.infer<
  typeof officeStructureFailureSchema
>;
export type OfficeStructureResult =
  | OfficeStructureSuccess
  | OfficeStructureFailure;

// fast-xml-parser returns schema-less nested objects for OOXML documents.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ParsedXml = Record<string, any>;

type GoogleApiClient = ReturnType<typeof createGoogleApiClient>;
type Logger = ReturnType<typeof createLogger>;

type OfficeDriveFile = Pick<
  DriveResolvedMetadata,
  | 'capabilities'
  | 'fileId'
  | 'kind'
  | 'mimeType'
  | 'name'
  | 'sizeBytes'
  | 'webViewLink'
>;

export type OfficeStructureResolverDependencies = {
  apiClient: GoogleApiClient;
  logger: Logger;
  maxEntryUncompressedBytes?: number;
  maxFileSizeBytes?: number;
  maxTotalUncompressedBytes?: number;
  maxZipEntryCount?: number;
};

export type OfficeStructureResolveInput = {
  file: OfficeDriveFile;
};

function normalizeOfficeTitle(title: string, fallback: string) {
  const trimmed = title.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function createOfficeStructureError(
  code: OfficeStructureError['code'],
  correlationId: string,
  message: string,
): OfficeStructureError {
  return {
    code,
    correlationId,
    message,
    retryable: code === 'api-unavailable',
  };
}

function createOfficeStructureSuccess(
  structure: OfficeStructure,
): OfficeStructureSuccess {
  return officeStructureSuccessSchema.parse({
    error: null,
    ok: true,
    structure,
  });
}

function createOfficeStructureFailure(
  error: OfficeStructureError,
): OfficeStructureFailure {
  return officeStructureFailureSchema.parse({
    error,
    ok: false,
    structure: null,
  });
}

function getOfficeItemLinkCapability(
  webViewLink: string | null,
): OfficeItemLinkCapability {
  return webViewLink ? 'file-link-only' : 'no-link';
}

function normalizeOfficeWorksheetTitle(title: string) {
  return title.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function enrichOfficeWorksheetLinks(
  structure: OfficeStructure,
  worksheetLinks: readonly OfficeWorksheetLinkCapture[],
): OfficeStructure {
  if (structure.kind !== 'office-xlsx' || worksheetLinks.length === 0) {
    return structure;
  }

  const byTitle = new Map(
    worksheetLinks.map((link) => [
      normalizeOfficeWorksheetTitle(link.title),
      link,
    ]),
  );

  return officeSpreadsheetStructureSchema.parse({
    ...structure,
    worksheets: structure.worksheets.map((worksheet) => {
      const captured = byTitle.get(
        normalizeOfficeWorksheetTitle(worksheet.title),
      );

      if (!captured) {
        return worksheet;
      }

      return officeWorksheetSchema.parse({
        ...worksheet,
        isHidden: worksheet.isHidden || captured.isHidden,
        linkCapability: 'deep-link',
        webViewLink: captured.webViewLink,
      });
    }),
  });
}

function getOfficeMimeType(kind: OfficeFileKind) {
  switch (kind) {
    case 'office-docx':
      return OFFICE_DOCX_MIME_TYPE;
    case 'office-pptx':
      return OFFICE_PPTX_MIME_TYPE;
    case 'office-xlsx':
      return OFFICE_XLSX_MIME_TYPE;
  }
}

export function isOfficeFileKind(kind: string): kind is OfficeFileKind {
  return OFFICE_FILE_KINDS.includes(kind as OfficeFileKind);
}

export function mapOfficeMimeTypeToKind(
  mimeType: string,
): OfficeFileKind | null {
  switch (mimeType) {
    case OFFICE_XLSX_MIME_TYPE:
      return 'office-xlsx';
    case OFFICE_DOCX_MIME_TYPE:
      return 'office-docx';
    case OFFICE_PPTX_MIME_TYPE:
      return 'office-pptx';
    default:
      return null;
  }
}

function toArray<T>(value: T | readonly T[] | undefined): T[] {
  if (!value) {
    return [];
  }

  return (Array.isArray(value) ? Array.from(value) : [value]) as T[];
}

function parseXml(xml: string) {
  return new XMLParser({
    attributeNamePrefix: '',
    ignoreAttributes: false,
    parseTagValue: false,
    trimValues: false,
  }).parse(xml) as ParsedXml;
}

function decodeText(data: Uint8Array) {
  return new TextDecoder().decode(data);
}

type OfficeArchive = Record<string, Uint8Array>;

function normalizeArchivePath(path: string) {
  return path.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/+/, '');
}

async function loadOfficeArchive(
  buffer: Uint8Array,
  limits: {
    maxEntryUncompressedBytes: number;
    maxTotalUncompressedBytes: number;
    maxZipEntryCount: number;
  },
): Promise<OfficeArchive> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('Office ZIP archive could not be decompressed.');
  }

  const files = Object.values(zip.files).filter((entry) => !entry.dir);
  if (files.length === 0 || files.length > limits.maxZipEntryCount) {
    throw new Error('Office ZIP entry count exceeds the allowed limit.');
  }

  const archive: OfficeArchive = {};
  let totalUncompressed = 0;
  for (const entry of files) {
    const normalizedPath = normalizeArchivePath(entry.name);
    const bytes = await entry.async('uint8array');
    if (bytes.byteLength > limits.maxEntryUncompressedBytes) {
      throw new Error('Office ZIP entry exceeds the allowed size.');
    }
    totalUncompressed += bytes.byteLength;
    if (totalUncompressed > limits.maxTotalUncompressedBytes) {
      throw new Error('Office ZIP content exceeds the allowed size.');
    }
    archive[normalizedPath] = bytes;
  }

  return archive;
}

function getArchiveBytes(archive: OfficeArchive, path: string) {
  return archive[normalizeArchivePath(path)] ?? null;
}

function getNestedText(value: unknown): string[] {
  if (value == null) {
    return [];
  }
  if (typeof value === 'string') {
    return [value];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => getNestedText(item));
  }
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(
      ([key, child]) =>
        key === '#text' ? getNestedText(child) : getNestedText(child),
    );
  }
  return [];
}

function collectXmlTextNodes(value: unknown): string[] {
  if (value == null) {
    return [];
  }
  if (typeof value === 'string') {
    return [value];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => collectXmlTextNodes(item));
  }
  if (typeof value !== 'object') {
    return [];
  }
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => {
      if (key === '#text' || key === 'a:t' || key === 'w:t' || key === 't') {
        return collectXmlTextNodes(child);
      }
      if (key.startsWith('?') || key.startsWith('xmlns')) {
        return [];
      }
      return collectXmlTextNodes(child);
    },
  );
}

function normalizeZipEntryTarget(basePath: string, target: string) {
  const baseSegments = basePath.split('/').slice(0, -1);
  const normalized = [...baseSegments, ...target.split('/')];
  const resolved: string[] = [];
  for (const segment of normalized) {
    if (!segment || segment === '.') {
      continue;
    }
    if (segment === '..') {
      resolved.pop();
      continue;
    }
    resolved.push(segment);
  }
  return resolved.join('/');
}

function getRequiredZipEntry(
  archive: OfficeArchive,
  path: string,
  message: string,
) {
  const entry = getArchiveBytes(archive, path);
  if (!entry) {
    throw new Error(message);
  }
  return entry;
}

function resolveWorkbookSheetPath(
  workbookRels: Record<string, string>,
  relationshipId: string,
) {
  const target = workbookRels[relationshipId];
  return target ? normalizeZipEntryTarget('xl/workbook.xml', target) : null;
}

function createWorkbookRelations(archive: OfficeArchive) {
  const rels = getArchiveBytes(archive, 'xl/_rels/workbook.xml.rels');
  if (!rels) {
    return {};
  }
  const parsed = parseXml(decodeText(rels));
  const relations = toArray(parsed.Relationships?.Relationship);
  return Object.fromEntries(
    relations
      .map((item) => [
        typeof item?.Id === 'string' ? item.Id : '',
        typeof item?.Target === 'string' ? item.Target : '',
      ])
      .filter(([id, target]) => id && target),
  );
}

function parseOfficeSpreadsheet(
  archive: OfficeArchive,
  file: OfficeDriveFile,
): OfficeStructure {
  const workbookText = decodeText(
    getRequiredZipEntry(
      archive,
      'xl/workbook.xml',
      'Workbook metadata is missing from this Excel file.',
    ),
  );
  const workbook = parseXml(workbookText);
  const sheets = toArray(workbook.workbook?.sheets?.sheet);
  const relations = createWorkbookRelations(archive);
  const worksheets = sheets.map((sheet, index) => {
    const title = normalizeOfficeTitle(
      typeof sheet?.name === 'string' ? sheet.name : `Sheet ${index + 1}`,
      `Sheet ${index + 1}`,
    );
    const relationshipId =
      typeof sheet?.['r:id'] === 'string' ? sheet['r:id'] : '';
    const path = relationshipId
      ? resolveWorkbookSheetPath(relations, relationshipId)
      : null;
    const sheetId =
      typeof sheet?.sheetId === 'string'
        ? sheet.sheetId
        : typeof sheet?.sheetId === 'number'
          ? String(sheet.sheetId)
          : String(index + 1);
    return officeWorksheetSchema.parse({
      id: `office-worksheet:${sheetId}`,
      isHidden:
        typeof sheet?.state === 'string' &&
        sheet.state.toLowerCase() !== 'visible',
      linkCapability: getOfficeItemLinkCapability(file.webViewLink ?? null),
      order: index,
      title: path ? title : title,
      webViewLink: file.webViewLink ?? null,
    });
  });

  return officeSpreadsheetStructureSchema.parse({
    kind: 'office-xlsx',
    title: normalizeOfficeTitle(file.name, 'Untitled workbook'),
    webViewLink: file.webViewLink ?? null,
    worksheets,
  });
}

function createHeadingLevelMap(archive: OfficeArchive) {
  const stylesXml = getArchiveBytes(archive, 'word/styles.xml');
  if (!stylesXml) {
    return new Map<string, number>();
  }
  const parsed = parseXml(decodeText(stylesXml));
  const styles = toArray(
    parsed['w:styles']?.['w:style'] ?? parsed.styles?.style,
  );
  const levels = new Map<string, number>();
  for (const style of styles) {
    const styleId =
      typeof style?.['w:styleId'] === 'string'
        ? style['w:styleId']
        : typeof style?.styleId === 'string'
          ? style.styleId
          : '';
    if (!styleId) {
      continue;
    }
    const nameValue =
      style?.['w:name']?.['w:val'] ??
      style?.['w:name']?.val ??
      style?.name?.val ??
      style?.name?.['w:val'] ??
      '';
    const outlineLevel =
      style?.['w:pPr']?.['w:outlineLvl']?.['w:val'] ??
      style?.['w:pPr']?.['w:outlineLvl']?.val ??
      style?.pPr?.outlineLvl?.val ??
      '';
    if (typeof outlineLevel === 'string' && /^\d+$/.test(outlineLevel)) {
      levels.set(styleId, Number(outlineLevel) + 1);
      continue;
    }
    const headingMatch = String(nameValue || styleId).match(
      /heading\s*([1-6])/i,
    );
    if (headingMatch) {
      levels.set(styleId, Number(headingMatch[1]));
    }
  }
  return levels;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractParagraphText(paragraph: Record<string, any>) {
  const runs = toArray(paragraph['w:r'] ?? paragraph.r);
  const texts = runs.flatMap((run) => getNestedText(run['w:t'] ?? run.t));
  return texts.join('').replace(/\s+/g, ' ').trim();
}

function parseOfficeDocument(
  archive: OfficeArchive,
  file: OfficeDriveFile,
): OfficeStructure {
  const documentText = decodeText(
    getRequiredZipEntry(
      archive,
      'word/document.xml',
      'Document content is missing from this Word file.',
    ),
  );
  const documentXml = parseXml(documentText);
  const headingLevels = createHeadingLevelMap(archive);
  const paragraphs = toArray(
    documentXml['w:document']?.['w:body']?.['w:p'] ??
      documentXml.document?.body?.p,
  );

  const rawNodes: Array<{
    kind: OfficeOutlineNode['kind'];
    level: number;
    title: string;
  }> = [];

  for (const paragraph of paragraphs) {
    const text = extractParagraphText(paragraph);
    const styleId =
      paragraph?.['w:pPr']?.['w:pStyle']?.['w:val'] ??
      paragraph?.['w:pPr']?.['w:pStyle']?.val ??
      paragraph?.pPr?.pStyle?.val ??
      '';
    const headingLevel =
      typeof styleId === 'string' ? (headingLevels.get(styleId) ?? null) : null;
    if (headingLevel && text) {
      rawNodes.push({
        kind: 'heading',
        level: headingLevel,
        title: text,
      });
      continue;
    }

    const bookmarks = toArray(
      paragraph?.['w:bookmarkStart'] ?? paragraph?.bookmarkStart,
    );
    for (const bookmark of bookmarks) {
      const name =
        bookmark?.['w:name'] ??
        bookmark?.name ??
        bookmark?.['w:val'] ??
        bookmark?.val ??
        '';
      if (typeof name === 'string' && name.trim() && !name.startsWith('_')) {
        rawNodes.push({
          kind: 'bookmark',
          level: 1,
          title: name.trim(),
        });
      }
    }
  }

  if (rawNodes.length === 0) {
    rawNodes.push({
      kind: 'section',
      level: 1,
      title: normalizeOfficeTitle(file.name, 'Document'),
    });
  }

  const roots: OfficeOutlineNode[] = [];
  const stack: OfficeOutlineNode[] = [];
  rawNodes.forEach((node, index) => {
    const next = officeOutlineNodeSchema.parse({
      children: [],
      id: `office-outline:${index + 1}`,
      kind: node.kind,
      level: node.level,
      linkCapability: getOfficeItemLinkCapability(file.webViewLink ?? null),
      title: node.title,
      webViewLink: file.webViewLink ?? null,
    });
    while (stack.length > 0 && stack[stack.length - 1]!.level >= next.level) {
      stack.pop();
    }
    if (stack.length === 0) {
      roots.push(next);
    } else {
      stack[stack.length - 1]!.children.push(next);
    }
    stack.push(next);
  });

  return officeDocumentStructureSchema.parse({
    kind: 'office-docx',
    outline: roots,
    title: normalizeOfficeTitle(file.name, 'Untitled document'),
    webViewLink: file.webViewLink ?? null,
  });
}

function createPresentationRelationships(archive: OfficeArchive) {
  const rels = getRequiredZipEntry(
    archive,
    'ppt/_rels/presentation.xml.rels',
    'Presentation relationships are missing from this PowerPoint file.',
  );
  const parsed = parseXml(decodeText(rels));
  const relationships = toArray(parsed.Relationships?.Relationship);
  return Object.fromEntries(
    relationships
      .map((item) => [
        typeof item?.Id === 'string' ? item.Id : '',
        typeof item?.Target === 'string' ? item.Target : '',
      ])
      .filter(([id, target]) => id && target),
  );
}

function extractSlideTitle(archive: OfficeArchive, slidePath: string) {
  const entry = getRequiredZipEntry(
    archive,
    slidePath,
    'Slide content is missing from this PowerPoint file.',
  );
  const parsed = parseXml(decodeText(entry));
  const texts = collectXmlTextNodes(parsed).map((value) =>
    value.replace(/\s+/g, ' ').trim(),
  );
  const title = texts.find((value) => value.length > 0);
  return title ?? null;
}

function parseOfficePresentation(
  archive: OfficeArchive,
  file: OfficeDriveFile,
): OfficeStructure {
  const presentationText = decodeText(
    getRequiredZipEntry(
      archive,
      'ppt/presentation.xml',
      'Presentation metadata is missing from this PowerPoint file.',
    ),
  );
  const presentationXml = parseXml(presentationText);
  const rels = createPresentationRelationships(archive);
  const slideIds = toArray(
    presentationXml['p:presentation']?.['p:sldIdLst']?.['p:sldId'] ??
      presentationXml.presentation?.sldIdLst?.sldId,
  );
  const slides = slideIds.map((slide, index) => {
    const relationshipId =
      typeof slide?.['r:id'] === 'string' ? slide['r:id'] : '';
    const target = rels[relationshipId];
    if (!target) {
      throw new Error('PowerPoint slide relationship is missing.');
    }
    const slidePath = normalizeZipEntryTarget('ppt/presentation.xml', target);
    const title = extractSlideTitle(archive, slidePath) ?? `Slide ${index + 1}`;
    return officeSlideSchema.parse({
      id: `office-slide:${index + 1}`,
      linkCapability: getOfficeItemLinkCapability(file.webViewLink ?? null),
      order: index,
      title,
      webViewLink: file.webViewLink ?? null,
    });
  });

  return officePresentationStructureSchema.parse({
    kind: 'office-pptx',
    slides,
    title: normalizeOfficeTitle(file.name, 'Untitled presentation'),
    webViewLink: file.webViewLink ?? null,
  });
}

async function parseOfficeStructure(
  file: OfficeDriveFile,
  buffer: Uint8Array,
  limits: {
    maxEntryUncompressedBytes: number;
    maxTotalUncompressedBytes: number;
    maxZipEntryCount: number;
  },
) {
  const archive = await loadOfficeArchive(buffer, limits);
  switch (file.kind) {
    case 'office-docx':
      return parseOfficeDocument(archive, file);
    case 'office-pptx':
      return parseOfficePresentation(archive, file);
    case 'office-xlsx':
      return parseOfficeSpreadsheet(archive, file);
    default:
      throw new Error('Unsupported Office file type.');
  }
}

function mapOfficeApiError(
  error: unknown,
  correlationId: string,
): OfficeStructureError {
  if (error instanceof GoogleApiClientError) {
    switch (error.code) {
      case 'AUTH_REQUIRED':
      case 'AUTH_DENIED':
      case 'AUTH_CANCELLED':
      case 'TOKEN_EXPIRED':
      case 'OAUTH_NOT_CONFIGURED':
      case 'OAUTH_CLIENT_MISMATCH':
      case 'UNKNOWN':
        return createOfficeStructureError(
          'auth-required',
          correlationId,
          error.message,
        );
      case 'INSUFFICIENT_SCOPE':
        return createOfficeStructureError(
          'insufficient-scope',
          correlationId,
          error.message,
        );
      case 'FILE_NOT_FOUND':
        return createOfficeStructureError(
          'not-found',
          correlationId,
          error.message,
        );
      case 'RATE_LIMITED':
      case 'QUOTA_EXCEEDED':
      case 'REQUEST_TIMEOUT':
      case 'NETWORK_ERROR':
      case 'CANCELLED':
        return createOfficeStructureError(
          'api-unavailable',
          correlationId,
          error.message,
        );
      case 'GOOGLE_API_ERROR':
        return createOfficeStructureError(
          error.status === 403 ? 'permission-denied' : 'api-unavailable',
          correlationId,
          error.message,
        );
      case 'INVALID_RESPONSE':
      default:
        return createOfficeStructureError(
          'unsupported-or-corrupted-office-file',
          correlationId,
          error.message,
        );
    }
  }

  if (error instanceof Error) {
    return createOfficeStructureError(
      'unsupported-or-corrupted-office-file',
      correlationId,
      error.message,
    );
  }

  return createOfficeStructureError(
    'unsupported-or-corrupted-office-file',
    correlationId,
    'Office structure resolver failed unexpectedly.',
  );
}

export function createOfficeStructureResolver(
  dependencies: OfficeStructureResolverDependencies,
) {
  const maxEntryUncompressedBytes =
    dependencies.maxEntryUncompressedBytes ??
    OFFICE_MAX_ENTRY_UNCOMPRESSED_BYTES;
  const maxFileSizeBytes =
    dependencies.maxFileSizeBytes ?? OFFICE_MAX_FILE_SIZE_BYTES;
  const maxTotalUncompressedBytes =
    dependencies.maxTotalUncompressedBytes ??
    OFFICE_MAX_TOTAL_UNCOMPRESSED_BYTES;
  const maxZipEntryCount =
    dependencies.maxZipEntryCount ?? OFFICE_MAX_ZIP_ENTRY_COUNT;

  async function resolveStructure(
    input: OfficeStructureResolveInput,
  ): Promise<OfficeStructureResult> {
    const correlationId = crypto.randomUUID();

    try {
      if (!isOfficeFileKind(input.file.kind)) {
        return createOfficeStructureFailure(
          createOfficeStructureError(
            'unsupported-file-type',
            correlationId,
            'Only .xlsx, .docx, and .pptx files are supported.',
          ),
        );
      }

      if (input.file.mimeType !== getOfficeMimeType(input.file.kind)) {
        return createOfficeStructureFailure(
          createOfficeStructureError(
            'unsupported-file-type',
            correlationId,
            'This Office file MIME type is not supported by the resolver.',
          ),
        );
      }

      if (!input.file.capabilities.canDownload) {
        return createOfficeStructureFailure(
          createOfficeStructureError(
            'download-disabled',
            correlationId,
            'Download is disabled for this Office file.',
          ),
        );
      }

      if (
        typeof input.file.sizeBytes === 'number' &&
        input.file.sizeBytes > maxFileSizeBytes
      ) {
        return createOfficeStructureFailure(
          createOfficeStructureError(
            'office-file-too-large',
            correlationId,
            `Office files larger than ${maxFileSizeBytes} bytes are not supported.`,
          ),
        );
      }

      const response = await dependencies.apiClient.request<
        ArrayBuffer,
        'arrayBuffer'
      >({
        correlationId,
        endpoint: {
          host: 'www.googleapis.com',
          path: `/drive/v3/files/${encodeURIComponent(input.file.fileId)}`,
          query: {
            alt: 'media',
            supportsAllDrives: true,
          },
        },
        method: 'GET',
        responseType: 'arrayBuffer',
        timeoutMs: OFFICE_DOWNLOAD_TIMEOUT_MS,
      });
      const buffer = new Uint8Array(response.data ?? new ArrayBuffer(0));
      if (buffer.byteLength > maxFileSizeBytes) {
        return createOfficeStructureFailure(
          createOfficeStructureError(
            'office-file-too-large',
            correlationId,
            `Office files larger than ${maxFileSizeBytes} bytes are not supported.`,
          ),
        );
      }

      const structure = await parseOfficeStructure(input.file, buffer, {
        maxEntryUncompressedBytes,
        maxTotalUncompressedBytes,
        maxZipEntryCount,
      });

      return createOfficeStructureSuccess(structure);
    } catch (error) {
      const mapped = mapOfficeApiError(error, correlationId);
      dependencies.logger.warn('Office structure resolution failed.', {
        code: mapped.code,
        correlationId,
        kind: input.file.kind,
      });
      return createOfficeStructureFailure(mapped);
    }
  }

  return {
    resolveStructure,
  };
}
