import { describe, expect, it } from 'vitest';

import {
  createPickerCollectorTabRecord,
  createStaticFileSelectionProvider,
  createUnavailableFileSelectionProvider,
  isPickerSupportedDriveKind,
  mergeDriveFileReferences,
  pickerSelectedFileToDriveReference,
} from './file-selection';

describe('file selection provider', () => {
  it('returns unavailable and not-configured states without exposing tokens', async () => {
    const unavailableProvider = createUnavailableFileSelectionProvider({
      message:
        'Google Picker is not available inside MV3 extension pages without a compliant companion flow.',
      reasonCode: 'mv3-remote-code-blocked',
    });

    const unavailableAvailability = await unavailableProvider.getAvailability();
    const unavailableResult = await unavailableProvider.selectFiles();

    expect(unavailableAvailability.status).toBe('unavailable');
    expect(unavailableAvailability.reasonCode).toBe('mv3-remote-code-blocked');
    expect(unavailableResult).toEqual({
      error: {
        code: 'unavailable',
        message:
          'Google Picker is not available inside MV3 extension pages without a compliant companion flow.',
      },
      files: [],
      ok: false,
    });
    expect(JSON.stringify(unavailableResult)).not.toContain('token');

    const notConfiguredProvider = createUnavailableFileSelectionProvider({
      message: 'Google Picker companion configuration is incomplete.',
      reasonCode: 'picker-config-missing',
      status: 'not-configured',
    });

    const notConfiguredAvailability =
      await notConfiguredProvider.getAvailability();
    const notConfiguredResult = await notConfiguredProvider.selectFiles();

    expect(notConfiguredAvailability.status).toBe('not-configured');
    expect(notConfiguredResult).toEqual({
      error: {
        code: 'not-configured',
        message: 'Google Picker companion configuration is incomplete.',
      },
      files: [],
      ok: false,
    });
  });

  it('creates synthetic collector records for picker files', () => {
    const record = createPickerCollectorTabRecord({
      fileId: 'doc-1',
      kind: 'google-docs',
      name: 'Doc 1',
      source: 'picker',
      webViewLink: 'https://docs.google.com/document/d/doc-1/edit',
    });

    expect(record.fileId).toBe('doc-1');
    expect(record.sourceUrl).toBe(
      'https://docs.google.com/document/d/doc-1/edit',
    );
    expect(record.fileType).toBe('google-docs');
    expect(record.recordId).toMatch(/^tab:/);
  });

  it('creates drive file records for picker-authorized office files', () => {
    const record = createPickerCollectorTabRecord({
      fileId: 'xlsx-1',
      kind: 'office-xlsx',
      name: 'Workbook.xlsx',
      source: 'picker',
    });

    expect(record.fileId).toBe('xlsx-1');
    expect(record.sourceUrl).toBe(
      'https://drive.google.com/file/d/xlsx-1/view',
    );
  });

  it('returns static picker files through the provider abstraction', async () => {
    const provider = createStaticFileSelectionProvider([
      {
        fileId: 'doc-1',
        kind: 'google-docs',
        name: 'Doc 1',
        source: 'picker',
      },
      {
        fileId: 'sheet-1',
        kind: 'google-sheets',
        resourceKey: 'resource-key-1',
        source: 'picker',
      },
    ]);

    const availability = await provider.getAvailability();
    const result = await provider.selectFiles();

    expect(availability.status).toBe('ready');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.files).toHaveLength(2);
      expect(result.files[1]).toEqual({
        fileId: 'sheet-1',
        kind: 'google-sheets',
        resourceKey: 'resource-key-1',
        source: 'picker',
      });
    }
  });

  it('converts picker selections to drive references and dedupes with browser ordering first', () => {
    const merged = mergeDriveFileReferences(
      [
        {
          fileId: 'sheet-1',
          source: 'browser-tab',
        },
        {
          fileId: 'doc-1',
          source: 'browser-tab',
        },
      ],
      [
        {
          fileId: 'doc-1',
          kind: 'google-docs',
          source: 'picker',
        },
        {
          fileId: 'slide-1',
          kind: 'google-slides',
          resourceKey: 'resource-key-2',
          source: 'picker',
        },
      ],
    );

    expect(merged).toEqual([
      {
        fileId: 'sheet-1',
        source: 'browser-tab',
      },
      {
        fileId: 'doc-1',
        source: 'browser-tab',
      },
      {
        fileId: 'slide-1',
        resourceKey: 'resource-key-2',
        source: 'picker',
      },
    ]);

    expect(
      pickerSelectedFileToDriveReference({
        fileId: 'slide-1',
        kind: 'google-slides',
        resourceKey: 'resource-key-2',
        source: 'picker',
      }),
    ).toEqual({
      fileId: 'slide-1',
      resourceKey: 'resource-key-2',
      source: 'picker',
    });
  });

  it('filters picker-supported kinds correctly', () => {
    expect(isPickerSupportedDriveKind('google-docs')).toBe(true);
    expect(isPickerSupportedDriveKind('google-sheets')).toBe(true);
    expect(isPickerSupportedDriveKind('google-slides')).toBe(true);
    expect(isPickerSupportedDriveKind('office-docx')).toBe(true);
    expect(isPickerSupportedDriveKind('office-pptx')).toBe(true);
    expect(isPickerSupportedDriveKind('office-xlsx')).toBe(true);
    expect(isPickerSupportedDriveKind('unsupported')).toBe(false);
  });
});
