const PLACEHOLDER_HOSTS = new Set(['example.com', 'your-picker-host.example']);

export type PickerBridgeEnv = {
  WXT_PICKER_BRIDGE_PUBLIC_URL?: string;
  PICKER_BRIDGE_PUBLIC_URL?: string;
};

export type PickerBridgeBuildConfig = {
  configured: boolean;
  hostPermission: string | null;
  publicUrl: string | null;
};

function normalizeUrl(value: string | undefined) {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.username || parsed.password) {
    return null;
  }

  const isLocalhost = ['localhost', '127.0.0.1'].includes(parsed.hostname);
  if (
    parsed.protocol !== 'https:' &&
    !(isLocalhost && parsed.protocol === 'http:')
  ) {
    return null;
  }

  if (
    PLACEHOLDER_HOSTS.has(parsed.hostname) ||
    parsed.hostname.includes('YOUR_')
  ) {
    return null;
  }

  return parsed.toString().replace(/\/+$/, '');
}

function toHostPermission(publicUrl: string | null) {
  if (!publicUrl) {
    return null;
  }

  const parsed = new URL(publicUrl);
  return `${parsed.origin}/*`;
}

export function resolvePickerBridgeBuildConfig(
  env: PickerBridgeEnv,
): PickerBridgeBuildConfig {
  const publicUrl =
    normalizeUrl(env.WXT_PICKER_BRIDGE_PUBLIC_URL) ??
    normalizeUrl(env.PICKER_BRIDGE_PUBLIC_URL);

  return {
    configured: Boolean(publicUrl),
    hostPermission: toHostPermission(publicUrl),
    publicUrl,
  };
}
