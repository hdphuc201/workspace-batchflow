const WORKSPACE_HOSTS = new Set(['docs.google.com', 'drive.google.com']);
const BROWSER_INTERNAL_PROTOCOLS = new Set([
  'about:',
  'brave:',
  'chrome:',
  'chrome-extension:',
  'devtools:',
  'edge:',
  'moz-extension:',
  'opera:',
  'vivaldi:',
]);

export const WORKSPACE_FILE_TYPES = [
  'google-docs',
  'google-sheets',
  'google-slides',
  'google-forms',
  'google-drive',
  'other-url',
  'unsupported',
] as const;

export const WORKSPACE_INTERNAL_ITEM_KINDS = [
  'document-tab',
  'sheet',
  'slide',
] as const;

export const WORKSPACE_URL_KINDS = [
  'google-docs',
  'google-sheets',
  'google-slides',
  'google-forms',
  'google-form-published',
  'google-drive-file',
  'google-drive-folder',
  'google-drive-open',
  'other-url',
  'browser-internal',
  'invalid-url',
  'unsupported-workspace-url',
] as const;

export const WORKSPACE_UNSUPPORTED_REASONS = [
  'browser-internal',
  'invalid-url',
  'missing-file-id',
  'unsupported-domain',
  'unsupported-protocol',
  'unsupported-workspace-url',
] as const;

export type WorkspaceFileType = (typeof WORKSPACE_FILE_TYPES)[number];
export type WorkspaceInternalItemKind =
  (typeof WORKSPACE_INTERNAL_ITEM_KINDS)[number];
export type WorkspaceUrlKind = (typeof WORKSPACE_URL_KINDS)[number];
export type WorkspaceUnsupportedReason =
  (typeof WORKSPACE_UNSUPPORTED_REASONS)[number];

export type ParsedWorkspaceUrl = {
  originalUrl: string;
  normalizedUrl: string;
  fileType: WorkspaceFileType;
  urlKind: WorkspaceUrlKind;
  fileId?: string;
  resourceKey?: string;
  publishedFormId?: string;
  internalItemId?: string;
  internalItemKind?: WorkspaceInternalItemKind;
  domain: string;
  isWorkspaceUrl: boolean;
  isSupported: boolean;
  unsupportedReason?: WorkspaceUnsupportedReason;
};

type WorkspaceParserResult = Omit<
  ParsedWorkspaceUrl,
  'originalUrl' | 'normalizedUrl' | 'domain'
> & {
  normalizedPath: string;
  normalizedSearchParams?: [string, string][];
  normalizedHash?: string;
};

function createResult(
  originalUrl: string,
  overrides: Partial<ParsedWorkspaceUrl>,
): ParsedWorkspaceUrl {
  return {
    originalUrl,
    normalizedUrl: originalUrl,
    fileType: 'other-url',
    urlKind: 'other-url',
    domain: '',
    isWorkspaceUrl: false,
    isSupported: true,
    ...overrides,
  };
}

function normalizeDomain(url: URL) {
  return url.hostname.toLowerCase();
}

function getFirstValue(values: string[]) {
  for (const value of values) {
    if (value.trim().length > 0) {
      return value;
    }
  }

  return undefined;
}

function getFirstSearchParam(searchParams: URLSearchParams, key: string) {
  return getFirstValue(searchParams.getAll(key));
}

function getHashParams(url: URL) {
  const hash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
  return new URLSearchParams(hash);
}

function normalizeWorkspaceUrl(
  originalUrl: string,
  url: URL,
  result: WorkspaceParserResult,
): ParsedWorkspaceUrl {
  const normalizedUrl = new URL(`${url.protocol}//${normalizeDomain(url)}`);
  normalizedUrl.pathname = result.normalizedPath;

  for (const [key, value] of result.normalizedSearchParams ?? []) {
    normalizedUrl.searchParams.set(key, value);
  }

  normalizedUrl.hash = result.normalizedHash ?? '';

  return {
    originalUrl,
    normalizedUrl: normalizedUrl.toString(),
    domain: normalizeDomain(url),
    fileType: result.fileType,
    urlKind: result.urlKind,
    fileId: result.fileId,
    resourceKey: result.resourceKey,
    publishedFormId: result.publishedFormId,
    internalItemId: result.internalItemId,
    internalItemKind: result.internalItemKind,
    isWorkspaceUrl: result.isWorkspaceUrl,
    isSupported: result.isSupported,
    unsupportedReason: result.unsupportedReason,
  };
}

function buildOtherUrlResult(
  originalUrl: string,
  url: URL,
): ParsedWorkspaceUrl {
  return createResult(originalUrl, {
    normalizedUrl: url.toString(),
    domain: normalizeDomain(url),
  });
}

function trimGoogleUserPrefix(pathSegments: string[]) {
  if (
    pathSegments[0] === 'u' &&
    typeof pathSegments[1] === 'string' &&
    /^\d+$/.test(pathSegments[1])
  ) {
    return pathSegments.slice(2);
  }

  return pathSegments;
}

function getActionSegment(segment?: string) {
  return segment?.replace(/\/+$/u, '') || undefined;
}

function hasMissingFileId(
  candidateId: string | undefined,
  actionSegment: string | undefined,
  knownActions: string[],
) {
  if (!candidateId) {
    return true;
  }

  return !actionSegment && knownActions.includes(candidateId);
}

function parseDocsUrl(originalUrl: string, url: URL, pathSegments: string[]) {
  const fileId = pathSegments[2];
  const action = getActionSegment(pathSegments[3]) ?? 'edit';

  if (hasMissingFileId(fileId, pathSegments[3], ['edit', 'preview', 'view'])) {
    return normalizeWorkspaceUrl(originalUrl, url, {
      fileType: 'unsupported',
      urlKind: 'unsupported-workspace-url',
      isWorkspaceUrl: true,
      isSupported: false,
      unsupportedReason: 'missing-file-id',
      normalizedPath: '/document/d',
    });
  }

  const tabId = getFirstSearchParam(url.searchParams, 'tab');
  const resourceKey = getFirstSearchParam(url.searchParams, 'resourcekey');
  const searchParams: [string, string][] = [];

  if (resourceKey) {
    searchParams.push(['resourcekey', resourceKey]);
  }

  if (tabId) {
    searchParams.push(['tab', tabId]);
  }

  return normalizeWorkspaceUrl(originalUrl, url, {
    fileType: 'google-docs',
    urlKind: 'google-docs',
    fileId,
    resourceKey,
    internalItemId: tabId,
    internalItemKind: tabId ? 'document-tab' : undefined,
    isWorkspaceUrl: true,
    isSupported: true,
    normalizedPath: `/document/d/${encodeURIComponent(fileId)}/${action}`,
    normalizedSearchParams: searchParams,
  });
}

function parseSheetsUrl(originalUrl: string, url: URL, pathSegments: string[]) {
  const fileId = pathSegments[2];
  const action = getActionSegment(pathSegments[3]) ?? 'edit';

  if (hasMissingFileId(fileId, pathSegments[3], ['edit', 'preview', 'view'])) {
    return normalizeWorkspaceUrl(originalUrl, url, {
      fileType: 'unsupported',
      urlKind: 'unsupported-workspace-url',
      isWorkspaceUrl: true,
      isSupported: false,
      unsupportedReason: 'missing-file-id',
      normalizedPath: '/spreadsheets/d',
    });
  }

  const hashParams = getHashParams(url);
  const gid =
    getFirstValue(hashParams.getAll('gid')) ??
    getFirstSearchParam(url.searchParams, 'gid');
  const resourceKey = getFirstSearchParam(url.searchParams, 'resourcekey');
  const searchParams: [string, string][] = [];

  if (resourceKey) {
    searchParams.push(['resourcekey', resourceKey]);
  }

  return normalizeWorkspaceUrl(originalUrl, url, {
    fileType: 'google-sheets',
    urlKind: 'google-sheets',
    fileId,
    resourceKey,
    internalItemId: gid,
    internalItemKind: gid ? 'sheet' : undefined,
    isWorkspaceUrl: true,
    isSupported: true,
    normalizedPath: `/spreadsheets/d/${encodeURIComponent(fileId)}/${action}`,
    normalizedSearchParams: searchParams,
    normalizedHash: gid ? `gid=${encodeURIComponent(gid)}` : undefined,
  });
}

function parseSlidesUrl(originalUrl: string, url: URL, pathSegments: string[]) {
  const fileId = pathSegments[2];
  const action = getActionSegment(pathSegments[3]) ?? 'edit';

  if (
    hasMissingFileId(fileId, pathSegments[3], ['edit', 'preview', 'present'])
  ) {
    return normalizeWorkspaceUrl(originalUrl, url, {
      fileType: 'unsupported',
      urlKind: 'unsupported-workspace-url',
      isWorkspaceUrl: true,
      isSupported: false,
      unsupportedReason: 'missing-file-id',
      normalizedPath: '/presentation/d',
    });
  }

  const hashParams = getHashParams(url);
  const slideValue = getFirstValue(hashParams.getAll('slide'));
  const slideId = slideValue?.startsWith('id.')
    ? slideValue.slice(3)
    : undefined;
  const resourceKey = getFirstSearchParam(url.searchParams, 'resourcekey');
  const searchParams: [string, string][] = [];

  if (resourceKey) {
    searchParams.push(['resourcekey', resourceKey]);
  }

  return normalizeWorkspaceUrl(originalUrl, url, {
    fileType: 'google-slides',
    urlKind: 'google-slides',
    fileId,
    resourceKey,
    internalItemId: slideId,
    internalItemKind: slideId ? 'slide' : undefined,
    isWorkspaceUrl: true,
    isSupported: true,
    normalizedPath: `/presentation/d/${encodeURIComponent(fileId)}/${action}`,
    normalizedSearchParams: searchParams,
    normalizedHash: slideId
      ? `slide=id.${encodeURIComponent(slideId)}`
      : undefined,
  });
}

function parseFormsUrl(originalUrl: string, url: URL, pathSegments: string[]) {
  if (pathSegments[1] === 'd' && pathSegments[2] === 'e') {
    const publishedFormId = pathSegments[3];

    if (!publishedFormId) {
      return normalizeWorkspaceUrl(originalUrl, url, {
        fileType: 'unsupported',
        urlKind: 'unsupported-workspace-url',
        isWorkspaceUrl: true,
        isSupported: false,
        unsupportedReason: 'missing-file-id',
        normalizedPath: '/forms/d/e',
      });
    }

    return normalizeWorkspaceUrl(originalUrl, url, {
      fileType: 'google-forms',
      urlKind: 'google-form-published',
      publishedFormId,
      isWorkspaceUrl: true,
      isSupported: true,
      normalizedPath: `/forms/d/e/${encodeURIComponent(publishedFormId)}/viewform`,
    });
  }

  if (pathSegments[1] === 'd') {
    const fileId = pathSegments[2];

    if (hasMissingFileId(fileId, pathSegments[3], ['edit', 'viewform'])) {
      return normalizeWorkspaceUrl(originalUrl, url, {
        fileType: 'unsupported',
        urlKind: 'unsupported-workspace-url',
        isWorkspaceUrl: true,
        isSupported: false,
        unsupportedReason: 'missing-file-id',
        normalizedPath: '/forms/d',
      });
    }

    const action = getActionSegment(pathSegments[3]) ?? 'edit';
    const resourceKey = getFirstSearchParam(url.searchParams, 'resourcekey');
    const searchParams: [string, string][] = [];

    if (resourceKey) {
      searchParams.push(['resourcekey', resourceKey]);
    }

    return normalizeWorkspaceUrl(originalUrl, url, {
      fileType: 'google-forms',
      urlKind: 'google-forms',
      fileId,
      resourceKey,
      isWorkspaceUrl: true,
      isSupported: true,
      normalizedPath: `/forms/d/${encodeURIComponent(fileId)}/${action}`,
      normalizedSearchParams: searchParams,
    });
  }

  return normalizeWorkspaceUrl(originalUrl, url, {
    fileType: 'unsupported',
    urlKind: 'unsupported-workspace-url',
    isWorkspaceUrl: true,
    isSupported: false,
    unsupportedReason: 'unsupported-workspace-url',
    normalizedPath: '/forms',
  });
}

function parseDriveUrl(originalUrl: string, url: URL, pathSegments: string[]) {
  if (pathSegments[0] === 'file' && pathSegments[1] === 'd') {
    const fileId = pathSegments[2];

    if (hasMissingFileId(fileId, pathSegments[3], ['view', 'edit'])) {
      return normalizeWorkspaceUrl(originalUrl, url, {
        fileType: 'unsupported',
        urlKind: 'unsupported-workspace-url',
        isWorkspaceUrl: true,
        isSupported: false,
        unsupportedReason: 'missing-file-id',
        normalizedPath: '/file/d',
      });
    }

    const action = getActionSegment(pathSegments[3]) ?? 'view';
    const resourceKey = getFirstSearchParam(url.searchParams, 'resourcekey');
    const searchParams: [string, string][] = [];

    if (resourceKey) {
      searchParams.push(['resourcekey', resourceKey]);
    }

    return normalizeWorkspaceUrl(originalUrl, url, {
      fileType: 'google-drive',
      urlKind: 'google-drive-file',
      fileId,
      resourceKey,
      isWorkspaceUrl: true,
      isSupported: true,
      normalizedPath: `/file/d/${encodeURIComponent(fileId)}/${action}`,
      normalizedSearchParams: searchParams,
    });
  }

  if (pathSegments[0] === 'drive' && pathSegments[1] === 'folders') {
    const fileId = pathSegments[2];

    if (!fileId) {
      return normalizeWorkspaceUrl(originalUrl, url, {
        fileType: 'unsupported',
        urlKind: 'unsupported-workspace-url',
        isWorkspaceUrl: true,
        isSupported: false,
        unsupportedReason: 'missing-file-id',
        normalizedPath: '/drive/folders',
      });
    }

    return normalizeWorkspaceUrl(originalUrl, url, {
      fileType: 'google-drive',
      urlKind: 'google-drive-folder',
      fileId,
      isWorkspaceUrl: true,
      isSupported: true,
      normalizedPath: `/drive/folders/${encodeURIComponent(fileId)}`,
    });
  }

  if (pathSegments[0] === 'open') {
    const fileId = getFirstSearchParam(url.searchParams, 'id');
    const resourceKey = getFirstSearchParam(url.searchParams, 'resourcekey');

    if (!fileId) {
      return normalizeWorkspaceUrl(originalUrl, url, {
        fileType: 'unsupported',
        urlKind: 'unsupported-workspace-url',
        isWorkspaceUrl: true,
        isSupported: false,
        unsupportedReason: 'missing-file-id',
        normalizedPath: '/open',
      });
    }

    const searchParams: [string, string][] = [['id', fileId]];

    if (resourceKey) {
      searchParams.push(['resourcekey', resourceKey]);
    }

    return normalizeWorkspaceUrl(originalUrl, url, {
      fileType: 'google-drive',
      urlKind: 'google-drive-open',
      fileId,
      resourceKey,
      isWorkspaceUrl: true,
      isSupported: true,
      normalizedPath: '/open',
      normalizedSearchParams: searchParams,
    });
  }

  return normalizeWorkspaceUrl(originalUrl, url, {
    fileType: 'unsupported',
    urlKind: 'unsupported-workspace-url',
    isWorkspaceUrl: true,
    isSupported: false,
    unsupportedReason: 'unsupported-workspace-url',
    normalizedPath: url.pathname,
  });
}

function parseDocsGoogleUrl(originalUrl: string, url: URL) {
  const rawSegments = url.pathname
    .split('/')
    .filter((segment) => segment.length > 0);
  const pathSegments = trimGoogleUserPrefix(rawSegments);

  switch (pathSegments[0]) {
    case 'document':
      return parseDocsUrl(originalUrl, url, pathSegments);
    case 'spreadsheets':
      return parseSheetsUrl(originalUrl, url, pathSegments);
    case 'presentation':
      return parseSlidesUrl(originalUrl, url, pathSegments);
    case 'forms':
      return parseFormsUrl(originalUrl, url, pathSegments);
    default:
      return normalizeWorkspaceUrl(originalUrl, url, {
        fileType: 'unsupported',
        urlKind: 'unsupported-workspace-url',
        isWorkspaceUrl: true,
        isSupported: false,
        unsupportedReason: 'unsupported-workspace-url',
        normalizedPath: url.pathname,
      });
  }
}

export function parseWorkspaceUrl(input: string): ParsedWorkspaceUrl {
  let url: URL;

  try {
    url = new URL(input);
  } catch {
    return createResult(input, {
      fileType: 'unsupported',
      urlKind: 'invalid-url',
      isSupported: false,
      unsupportedReason: 'invalid-url',
    });
  }

  const domain = normalizeDomain(url);

  if (BROWSER_INTERNAL_PROTOCOLS.has(url.protocol)) {
    return createResult(input, {
      normalizedUrl: url.toString(),
      fileType: 'unsupported',
      urlKind: 'browser-internal',
      domain,
      isSupported: false,
      unsupportedReason: 'browser-internal',
    });
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    return createResult(input, {
      normalizedUrl: url.toString(),
      fileType: 'unsupported',
      urlKind: 'other-url',
      domain,
      isSupported: false,
      unsupportedReason: 'unsupported-protocol',
    });
  }

  if (!WORKSPACE_HOSTS.has(domain)) {
    return buildOtherUrlResult(input, url);
  }

  if (domain === 'docs.google.com') {
    return parseDocsGoogleUrl(input, url);
  }

  return parseDriveUrl(
    input,
    url,
    url.pathname.split('/').filter((segment) => segment.length > 0),
  );
}
