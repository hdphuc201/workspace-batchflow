import { describe, expect, it } from 'vitest';

import { resolvePickerBridgeBuildConfig } from './config';

describe('picker bridge build config', () => {
  it('accepts exact https bridge origins and strips path/query from host permissions', () => {
    const config = resolvePickerBridgeBuildConfig({
      WXT_PICKER_BRIDGE_PUBLIC_URL:
        'https://picker.example.com/bridge/start?debug=1',
    });

    expect(config.configured).toBe(true);
    expect(config.publicUrl).toBe(
      'https://picker.example.com/bridge/start?debug=1',
    );
    expect(config.hostPermission).toBe('https://picker.example.com/*');
  });

  it('rejects wildcard-like or placeholder bridge URLs', () => {
    expect(
      resolvePickerBridgeBuildConfig({
        WXT_PICKER_BRIDGE_PUBLIC_URL: 'https://example.com',
      }),
    ).toEqual({
      configured: false,
      hostPermission: null,
      publicUrl: null,
    });
  });

  it('rejects non-https URLs except explicit localhost development', () => {
    expect(
      resolvePickerBridgeBuildConfig({
        WXT_PICKER_BRIDGE_PUBLIC_URL: 'http://bridge.example.com',
      }).configured,
    ).toBe(false);

    expect(
      resolvePickerBridgeBuildConfig({
        WXT_PICKER_BRIDGE_PUBLIC_URL: 'http://localhost:3000',
      }).hostPermission,
    ).toBe('http://localhost:3000/*');
  });

  it('rejects URLs with embedded credentials', () => {
    expect(
      resolvePickerBridgeBuildConfig({
        WXT_PICKER_BRIDGE_PUBLIC_URL: 'https://user:pass@picker.example.com',
      }),
    ).toEqual({
      configured: false,
      hostPermission: null,
      publicUrl: null,
    });
  });
});
