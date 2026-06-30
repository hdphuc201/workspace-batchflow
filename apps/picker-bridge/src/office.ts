import { XMLParser } from 'fast-xml-parser';
import JSZip from 'jszip';
import { z } from 'zod';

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

const officeWorksheetSchema = z
  .object({
    id: z.string().min(1),
    isHidden: z.boolean(),
    order: z.number().int().nonnegative(),
    title: z.string().min(1),
    webViewLink: z.string().url().nullable(),
  })
  .strict();

type OfficeOutlineNode = {
  children: OfficeOutlineNode[];
  id: string;
  kind: 'bookmark' | 'heading' | 'section';
  level: number;
  title: string;
  webViewLink: string | null;
};

const officeOutlineNodeSchema: z.ZodType<OfficeOutlineNode> = z.lazy(() =>
  z
    .object({
      children: z.array(officeOutlineNodeSchema),
      id: z.string().min(1),
      kind: z.enum(['bookmark', 'heading', 'section']),
      level: z.number().int().positive(),
      title: z.string().min(1),
      webViewLink: z.string().url().nullable(),
    })
    .strict(),
);

const officeSlideSchema = z
  .object({
    id: z.string().min(1),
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

export const officeStructureSchema = z.discriminatedUnion('kind', [
  officeSpreadsheetStructureSchema,
  officeDocumentStructureSchema,
  officePresentationStructureSchema,
]);

export type OfficeFileKind = (typeof OFFICE_FILE_KINDS)[number];
export type OfficeStructure = z.infer<typeof officeStructureSchema>;

export type OfficeArchiveFile = {
  fileId: string;
  kind: OfficeFileKind;
  name: string;
  webViewLink: string | null;
};

// fast-xml-parser returns schema-less nested objects for OOXML documents.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ParsedXml = Record<string, any>;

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

function normalizeOfficeTitle(title: string, fallback: string) {
  const trimmed = title.trim();
  return trimmed.length > 0 ? trimmed : fallback;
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

function parseOfficeSpreadsheet(
  archive: OfficeArchive,
  file: OfficeArchiveFile,
) {
  const workbook = parseXml(
    decodeText(
      getRequiredZipEntry(
        archive,
        'xl/workbook.xml',
        'Workbook metadata is missing from this Excel file.',
      ),
    ),
  );
  const sheets = toArray(workbook.workbook?.sheets?.sheet);
  const worksheets = sheets.map((sheet, index) =>
    officeWorksheetSchema.parse({
      id: `office-worksheet:${typeof sheet?.sheetId === 'string' ? sheet.sheetId : index + 1}`,
      isHidden:
        typeof sheet?.state === 'string' &&
        sheet.state.toLowerCase() !== 'visible',
      order: index,
      title: normalizeOfficeTitle(
        typeof sheet?.name === 'string' ? sheet.name : `Sheet ${index + 1}`,
        `Sheet ${index + 1}`,
      ),
      webViewLink: file.webViewLink,
    }),
  );
  return officeSpreadsheetStructureSchema.parse({
    kind: 'office-xlsx',
    title: normalizeOfficeTitle(file.name, 'Untitled workbook'),
    webViewLink: file.webViewLink,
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
      '';
    const outlineLevel =
      style?.['w:pPr']?.['w:outlineLvl']?.['w:val'] ??
      style?.['w:pPr']?.['w:outlineLvl']?.val ??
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

function parseOfficeDocument(archive: OfficeArchive, file: OfficeArchiveFile) {
  const documentXml = parseXml(
    decodeText(
      getRequiredZipEntry(
        archive,
        'word/document.xml',
        'Document content is missing from this Word file.',
      ),
    ),
  );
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
      '';
    const headingLevel =
      typeof styleId === 'string' ? (headingLevels.get(styleId) ?? null) : null;
    if (headingLevel && text) {
      rawNodes.push({ kind: 'heading', level: headingLevel, title: text });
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
        rawNodes.push({ kind: 'bookmark', level: 1, title: name.trim() });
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
      title: node.title,
      webViewLink: file.webViewLink,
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
    webViewLink: file.webViewLink,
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
  file: OfficeArchiveFile,
) {
  const presentationXml = parseXml(
    decodeText(
      getRequiredZipEntry(
        archive,
        'ppt/presentation.xml',
        'Presentation metadata is missing from this PowerPoint file.',
      ),
    ),
  );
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
    return officeSlideSchema.parse({
      id: `office-slide:${index + 1}`,
      order: index,
      title: extractSlideTitle(archive, slidePath) ?? `Slide ${index + 1}`,
      webViewLink: file.webViewLink,
    });
  });
  return officePresentationStructureSchema.parse({
    kind: 'office-pptx',
    slides,
    title: normalizeOfficeTitle(file.name, 'Untitled presentation'),
    webViewLink: file.webViewLink,
  });
}

export async function parseOfficeStructure(
  file: OfficeArchiveFile,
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
  }
}
