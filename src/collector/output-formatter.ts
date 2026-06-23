import type { CollectorTabRecord } from './normalize';

export const OUTPUT_FORMATS = [
  'url-only',
  'title-only',
  'title-url',
  'markdown-list',
  'markdown-table',
  'csv',
  'json',
  'html-anchors',
  'custom-template',
] as const;

export const CUSTOM_OUTPUT_TOKENS = [
  'index',
  'title',
  'url',
  'domain',
  'fileType',
  'fileId',
  'windowIndex',
  'tabIndex',
  'groupId',
  'internalItemId',
] as const;

export type OutputFormat = (typeof OUTPUT_FORMATS)[number];
export type OutputNewline = 'crlf' | 'lf';

export type OutputFormatterOptions = {
  format: OutputFormat;
  customTemplate?: string;
  newline?: OutputNewline;
};

export type OutputFormatterResult = {
  output: string;
  warnings: string[];
  characterCount: number;
  itemCount: number;
};

type TokenResolver = Record<(typeof CUSTOM_OUTPUT_TOKENS)[number], string>;

const MARKDOWN_SPECIAL_PATTERN = /([\\`*_{}[\]()#+\-.!|])/g;
const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '"': '&quot;',
  "'": '&#39;',
  '<': '&lt;',
  '>': '&gt;',
};
const TOKEN_PATTERN = /\{([^}]+)\}/g;

function getNewlineSequence(newline: OutputNewline | undefined) {
  return newline === 'crlf' ? '\r\n' : '\n';
}

function getTitle(record: CollectorTabRecord) {
  return record.title.trim().length > 0 ? record.title : '(Untitled tab)';
}

function getUrl(record: CollectorTabRecord) {
  return record.sourceUrl ?? '';
}

function escapeMarkdownInline(value: string) {
  return value.replace(MARKDOWN_SPECIAL_PATTERN, '\\$1');
}

function escapeMarkdownTableCell(value: string) {
  return escapeMarkdownInline(value).replace(/\r?\n/g, '<br />');
}

function escapeHtml(value: string) {
  return value.replace(/[&"'<>]/g, (match) => HTML_ESCAPE_MAP[match]);
}

function neutralizeCsvCell(value: string) {
  if (/^[=+\-@]/.test(value) && !/^[a-z]+:\/\//i.test(value)) {
    return `'${value}`;
  }

  return value;
}

function quoteCsvCell(value: string) {
  return `"${neutralizeCsvCell(value).replace(/"/g, '""')}"`;
}

function getTokenResolver(
  record: CollectorTabRecord,
  index: number,
): TokenResolver {
  return {
    index: String(index + 1),
    title: getTitle(record),
    url: getUrl(record),
    domain: record.domain,
    fileType: record.fileType,
    fileId: record.fileId ?? record.publishedFormId ?? '',
    windowIndex: String(record.windowIndex),
    tabIndex: String(record.tabIndex),
    groupId: record.groupId === null ? '' : String(record.groupId),
    internalItemId: record.internalItemId ?? '',
  };
}

function renderCustomTemplate(
  records: readonly CollectorTabRecord[],
  template: string,
  newline: string,
) {
  const warnings = new Set<string>();
  const output = records
    .map((record, index) => {
      const resolver = getTokenResolver(record, index);

      return template.replace(TOKEN_PATTERN, (token, tokenName: string) => {
        if (tokenName in resolver) {
          return resolver[tokenName as keyof TokenResolver];
        }

        warnings.add(`Unknown template token: {${tokenName}}`);
        return token;
      });
    })
    .join(newline);

  return {
    output,
    warnings: [...warnings],
  };
}

export function formatCollectorOutput(
  records: readonly CollectorTabRecord[],
  options: OutputFormatterOptions,
): OutputFormatterResult {
  const newline = getNewlineSequence(options.newline);
  const itemCount = records.length;

  if (records.length === 0) {
    return {
      output: '',
      warnings: [],
      characterCount: 0,
      itemCount,
    };
  }

  let output: string;
  let warnings: string[] = [];

  switch (options.format) {
    case 'url-only':
      output = records.map((record) => getUrl(record)).join(newline);
      break;
    case 'title-only':
      output = records.map((record) => getTitle(record)).join(newline);
      break;
    case 'title-url':
      output = records
        .map((record) => `${getTitle(record)}${newline}${getUrl(record)}`)
        .join(`${newline}${newline}`);
      break;
    case 'markdown-list':
      output = records
        .map(
          (record) =>
            `- [${escapeMarkdownInline(getTitle(record))}](${escapeMarkdownInline(getUrl(record))})`,
        )
        .join(newline);
      break;
    case 'markdown-table':
      output = [
        '| # | Title | URL | File type |',
        '| --- | --- | --- | --- |',
        ...records.map(
          (record, index) =>
            `| ${index + 1} | ${escapeMarkdownTableCell(
              getTitle(record),
            )} | ${escapeMarkdownTableCell(getUrl(record))} | ${escapeMarkdownTableCell(record.fileType)} |`,
        ),
      ].join(newline);
      break;
    case 'csv':
      output = [
        ['Index', 'Title', 'URL', 'Domain', 'File Type']
          .map(quoteCsvCell)
          .join(','),
        ...records.map((record, index) =>
          [
            String(index + 1),
            getTitle(record),
            getUrl(record),
            record.domain,
            record.fileType,
          ]
            .map(quoteCsvCell)
            .join(','),
        ),
      ].join(newline);
      break;
    case 'json':
      output = JSON.stringify(
        records.map((record, index) => ({
          index: index + 1,
          title: getTitle(record),
          url: getUrl(record),
          domain: record.domain,
          fileType: record.fileType,
          fileId: record.fileId ?? record.publishedFormId ?? '',
          windowIndex: record.windowIndex,
          tabIndex: record.tabIndex,
          groupId: record.groupId,
          internalItemId: record.internalItemId ?? '',
        })),
        null,
        2,
      );
      break;
    case 'html-anchors':
      output = [
        '<ul>',
        ...records.map(
          (record) =>
            `  <li><a href="${escapeHtml(getUrl(record))}">${escapeHtml(
              getTitle(record),
            )}</a></li>`,
        ),
        '</ul>',
      ].join(newline);
      break;
    case 'custom-template': {
      const result = renderCustomTemplate(
        records,
        options.customTemplate ?? '{title} {url}',
        newline,
      );
      output = result.output;
      warnings = result.warnings;
      break;
    }
    default:
      output = records.map((record) => getUrl(record)).join(newline);
  }

  return {
    output,
    warnings,
    characterCount: output.length,
    itemCount,
  };
}
