import type { OutputFormat } from './output-formatter';

export const DOWNLOAD_FILE_KINDS = [
  'txt',
  'md',
  'csv',
  'json',
  'html',
] as const;
export type DownloadFileKind = (typeof DOWNLOAD_FILE_KINDS)[number];

export type ClipboardCopyOptions = {
  text: string;
  document?: Document;
  navigatorClipboard?: Pick<Clipboard, 'writeText'>;
};

export type DownloadTextOptions = {
  text: string;
  fileKind: DownloadFileKind;
  scopeLabel: string;
  filenameStyle?: 'date' | 'date-time' | 'scope-date';
  now?: Date;
  document?: Document;
  blobCtor?: typeof Blob;
  urlApi?: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
};

export class ClipboardCopyError extends Error {
  code: 'CLIPBOARD_FAILED' | 'EMPTY_OUTPUT';

  constructor(code: 'CLIPBOARD_FAILED' | 'EMPTY_OUTPUT', message: string) {
    super(message);
    this.name = 'ClipboardCopyError';
    this.code = code;
  }
}

export class DownloadTextError extends Error {
  code: 'DOWNLOAD_FAILED' | 'EMPTY_OUTPUT';

  constructor(code: 'DOWNLOAD_FAILED' | 'EMPTY_OUTPUT', message: string) {
    super(message);
    this.name = 'DownloadTextError';
    this.code = code;
  }
}

const MIME_TYPES: Record<DownloadFileKind, string> = {
  csv: 'text/csv;charset=utf-8',
  html: 'text/html;charset=utf-8',
  json: 'application/json;charset=utf-8',
  md: 'text/markdown;charset=utf-8',
  txt: 'text/plain;charset=utf-8',
};

function padNumber(value: number) {
  return String(value).padStart(2, '0');
}

function sanitizeFilenamePart(value: string) {
  return value
    .trim()
    .split('')
    .map((character) => {
      const charCode = character.charCodeAt(0);

      if (
        charCode <= 31 ||
        ['<', '>', ':', '"', '/', '\\', '|', '?', '*'].includes(character)
      ) {
        return '-';
      }

      return character;
    })
    .join('')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

export function getFileKindForOutputFormat(
  format: OutputFormat,
): DownloadFileKind {
  switch (format) {
    case 'markdown-list':
    case 'markdown-table':
      return 'md';
    case 'csv':
      return 'csv';
    case 'json':
      return 'json';
    case 'html-anchors':
      return 'html';
    default:
      return 'txt';
  }
}

export function getMimeTypeForFileKind(fileKind: DownloadFileKind) {
  return MIME_TYPES[fileKind];
}

export function generateDownloadFilename(options: {
  fileKind: DownloadFileKind;
  scopeLabel: string;
  style?: 'date' | 'date-time' | 'scope-date';
  now?: Date;
}) {
  const now = options.now ?? new Date();
  const date = `${now.getFullYear()}-${padNumber(now.getMonth() + 1)}-${padNumber(
    now.getDate(),
  )}`;
  const time = `${padNumber(now.getHours())}-${padNumber(now.getMinutes())}-${padNumber(
    now.getSeconds(),
  )}`;
  const sanitizedScope =
    sanitizeFilenamePart(options.scopeLabel) || 'selection';
  const baseName =
    options.style === 'scope-date'
      ? `${sanitizedScope}-workspace-tabs-${date}`
      : options.style === 'date-time'
        ? `workspace-tabs-${date}-${time}`
        : `workspace-tabs-${date}`;

  return `${baseName}.${options.fileKind}`;
}

export async function copyTextToClipboard(
  options: ClipboardCopyOptions,
): Promise<void> {
  if (options.text.length === 0) {
    throw new ClipboardCopyError('EMPTY_OUTPUT', 'Nothing to copy.');
  }

  if (options.navigatorClipboard) {
    try {
      await options.navigatorClipboard.writeText(options.text);
      return;
    } catch {
      // Fall through to the local fallback.
    }
  }

  const documentRef = options.document ?? globalThis.document;
  if (!documentRef || typeof documentRef.execCommand !== 'function') {
    throw new ClipboardCopyError(
      'CLIPBOARD_FAILED',
      'Clipboard API unavailable.',
    );
  }

  const textarea = documentRef.createElement('textarea');
  textarea.value = options.text;
  textarea.setAttribute('readonly', 'true');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  documentRef.body.appendChild(textarea);
  textarea.select();

  try {
    const copied = documentRef.execCommand('copy');

    if (!copied) {
      throw new ClipboardCopyError(
        'CLIPBOARD_FAILED',
        'Clipboard copy failed.',
      );
    }
  } finally {
    if (textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}

export function downloadTextFile(options: DownloadTextOptions) {
  if (options.text.length === 0) {
    throw new DownloadTextError('EMPTY_OUTPUT', 'Nothing to download.');
  }

  const documentRef = options.document ?? globalThis.document;
  const BlobCtor = options.blobCtor ?? Blob;
  const urlApi = options.urlApi ?? URL;

  if (!documentRef?.body) {
    throw new DownloadTextError('DOWNLOAD_FAILED', 'Document unavailable.');
  }

  const filename = generateDownloadFilename({
    fileKind: options.fileKind,
    scopeLabel: options.scopeLabel,
    style: options.filenameStyle ?? 'date-time',
    now: options.now,
  });
  const blob = new BlobCtor([options.text], {
    type: getMimeTypeForFileKind(options.fileKind),
  });
  const objectUrl = urlApi.createObjectURL(blob);
  const link = documentRef.createElement('a');
  link.href = objectUrl;
  link.download = filename;

  try {
    documentRef.body.appendChild(link);
    link.click();
  } catch {
    throw new DownloadTextError('DOWNLOAD_FAILED', 'Download failed.');
  } finally {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
    urlApi.revokeObjectURL(objectUrl);
  }

  return {
    filename,
    mimeType: getMimeTypeForFileKind(options.fileKind),
  };
}
