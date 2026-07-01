import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  captureSheetsWorksheetLinksFromEditor,
  createSheetsEditorLinkCapture,
} from './editor-links';

function setLocation(href: string) {
  const location = { href };
  vi.stubGlobal('location', location);
  return location;
}

function installWorksheetEditorDom() {
  const location = setLocation(
    'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=101',
  );

  document.body.innerHTML = `
    <button role="tab" aria-selected="true" data-gid="101">Summary</button>
    <button role="tab" data-gid="202" aria-hidden="true">Hidden Data</button>
    <button role="tab" data-gid="303" hidden>Notes</button>
  `;

  const tabs = Array.from(
    document.querySelectorAll<HTMLElement>('[role="tab"]'),
  );
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      for (const other of tabs) {
        other.setAttribute('aria-selected', other === tab ? 'true' : 'false');
      }
      location.href = `https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=${tab.dataset.gid}`;
    });
  }
}

describe('sheets editor link capture', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('captures worksheet gids, hidden state, and restores the original active worksheet', async () => {
    installWorksheetEditorDom();

    const result = await captureSheetsWorksheetLinksFromEditor();

    expect(result).toEqual({
      error: null,
      ok: true,
      originalActiveSheetId: 101,
      worksheets: [
        {
          gid: 101,
          isHidden: false,
          title: 'Summary',
          webViewLink:
            'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=101',
        },
        {
          gid: 202,
          isHidden: true,
          title: 'Hidden Data',
          webViewLink:
            'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=202',
        },
        {
          gid: 303,
          isHidden: true,
          title: 'Notes',
          webViewLink:
            'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=303',
        },
      ],
    });
    expect(location.href).toBe(
      'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=101',
    );
  });

  it('returns editor-dom-unavailable when no worksheet tabs are present', async () => {
    setLocation('https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=101');
    document.body.innerHTML = '';

    await expect(captureSheetsWorksheetLinksFromEditor()).resolves.toEqual({
      error: {
        code: 'editor-dom-unavailable',
        message: 'Google Sheets editor tabs are unavailable.',
      },
      ok: false,
      originalActiveSheetId: 101,
      worksheets: [],
    });
  });

  it('returns null when the source tab is not currently open', async () => {
    const capture = createSheetsEditorLinkCapture({
      scripting: {
        executeScript: vi.fn(),
      },
      tabs: {
        query: vi.fn(async () => []),
      },
    });

    await expect(
      capture('https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=101'),
    ).resolves.toBeNull();
  });
});
