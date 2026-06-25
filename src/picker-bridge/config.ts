const URL_PATTERN = /^https:\/\/.+/i;

export type PickerBridgeEnv = {
  WXT_PICKER_BRIDGE_PUBLIC_URL?: string;
  PICKER_BRIDGE_PUBLIC_URL?: string;
};

export type PickerBridgeBuildConfig = {
  publicUrl: string | null;
  configured: boolean;
};

function normalizeUrl(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }

  return URL_PATTERN.test(trimmed) ? trimmed.replace(/\/+$/, '') : null;
}

export function resolvePickerBridgeBuildConfig(
  env: PickerBridgeEnv,
): PickerBridgeBuildConfig {
  const publicUrl =
    normalizeUrl(env.WXT_PICKER_BRIDGE_PUBLIC_URL) ??
    normalizeUrl(env.PICKER_BRIDGE_PUBLIC_URL);

  return {
    configured: Boolean(publicUrl),
    publicUrl,
  };
}
