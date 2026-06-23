import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  DownloadTextError,
  copyTextToClipboard,
  downloadTextFile,
  generateDownloadFilename,
  getFileKindForOutputFormat,
  getMimeTypeForFileKind,
} from './export';

describe('collector export helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('copies text with the Clipboard API when available', async () => {
    const writeText = vi.fn(async () => undefined);

    await expect(
      copyTextToClipboard({
        text: 'preview output',
        navigatorClipboard: { writeText },
      }),
    ).resolves.toBeUndefined();

    expect(writeText).toHaveBeenCalledWith('preview output');
  });

  it('falls back to execCommand copy when the Clipboard API fails', async () => {
    const execCommand = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: execCommand,
    });

    await expect(
      copyTextToClipboard({
        text: 'fallback output',
        document,
        navigatorClipboard: {
          writeText: vi.fn(async () => {
            throw new Error('Clipboard blocked');
          }),
        },
      }),
    ).resolves.toBeUndefined();

    expect(execCommand).toHaveBeenCalledWith('copy');
  });

  it('reports clipboard failures when both primary and fallback paths fail', async () => {
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: vi.fn(() => false),
    });

    await expect(
      copyTextToClipboard({
        text: 'copy me',
        document,
      }),
    ).rejects.toEqual(
      expect.objectContaining({
        code: 'CLIPBOARD_FAILED',
        message: 'Clipboard copy failed.',
      }),
    );
  });

  it('rejects empty clipboard output', async () => {
    await expect(copyTextToClipboard({ text: '' })).rejects.toEqual(
      expect.objectContaining({
        code: 'EMPTY_OUTPUT',
      }),
    );
  });

  it('maps output formats to file kinds and MIME types', () => {
    expect(getFileKindForOutputFormat('markdown-list')).toBe('md');
    expect(getFileKindForOutputFormat('csv')).toBe('csv');
    expect(getFileKindForOutputFormat('json')).toBe('json');
    expect(getFileKindForOutputFormat('html-anchors')).toBe('html');
    expect(getFileKindForOutputFormat('title-only')).toBe('txt');
    expect(getMimeTypeForFileKind('csv')).toBe('text/csv;charset=utf-8');
  });

  it('generates sanitized Windows-compatible filenames', () => {
    expect(
      generateDownloadFilename({
        fileKind: 'csv',
        scopeLabel: 'Current Window: 1/2',
        style: 'scope-date',
        now: new Date('2026-06-22T13:14:15'),
      }),
    ).toBe('Current-Window-1-2-workspace-tabs-2026-06-22.csv');
  });

  it('downloads text files with the correct filename, MIME type, and cleanup', () => {
    const createObjectURL = vi.fn(() => 'blob:preview');
    const revokeObjectURL = vi.fn();
    const click = vi.fn();
    const appendChild = vi.spyOn(document.body, 'appendChild');
    const removeChild = vi.spyOn(document.body, 'removeChild');
    const createElement = vi
      .spyOn(document, 'createElement')
      .mockImplementation(((tagName: string) => {
        const element = document.createElementNS(
          'http://www.w3.org/1999/xhtml',
          tagName,
        );

        if (tagName === 'a') {
          Object.assign(element, { click });
        }

        return element;
      }) as typeof document.createElement);

    const result = downloadTextFile({
      text: 'Unicode xin chao',
      fileKind: 'txt',
      scopeLabel: 'all windows',
      filenameStyle: 'date',
      now: new Date('2026-06-22T13:14:15'),
      document,
      urlApi: { createObjectURL, revokeObjectURL },
    });

    expect(result).toEqual({
      filename: 'workspace-tabs-2026-06-22.txt',
      mimeType: 'text/plain;charset=utf-8',
    });
    expect(createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview');
    expect(appendChild).toHaveBeenCalled();
    expect(removeChild).toHaveBeenCalled();
    createElement.mockRestore();
  });

  it('reports download failures and still revokes object URLs', () => {
    const createObjectURL = vi.fn(() => 'blob:failure');
    const revokeObjectURL = vi.fn();
    const createElement = vi
      .spyOn(document, 'createElement')
      .mockImplementation(((tagName: string) => {
        const element = document.createElementNS(
          'http://www.w3.org/1999/xhtml',
          tagName,
        );

        if (tagName === 'a') {
          Object.assign(element, {
            click: () => {
              throw new Error('blocked');
            },
          });
        }

        return element;
      }) as typeof document.createElement);

    expect(() =>
      downloadTextFile({
        text: 'preview output',
        fileKind: 'html',
        scopeLabel: 'current-window',
        document,
        urlApi: { createObjectURL, revokeObjectURL },
      }),
    ).toThrowError(DownloadTextError);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:failure');
    createElement.mockRestore();
  });

  it('rejects empty downloads', () => {
    expect(() =>
      downloadTextFile({
        text: '',
        fileKind: 'json',
        scopeLabel: 'current-window',
        document,
      }),
    ).toThrowError(DownloadTextError);
  });
});
