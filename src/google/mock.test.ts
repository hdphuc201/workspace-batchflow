import { describe, expect, it } from 'vitest';

import {
  GOOGLE_FIXTURES,
  docsMetadataFixtureSchema,
  driveMetadataFixtureSchema,
  googleAuthFixtureSchema,
  sheetsMetadataFixtureSchema,
  slidesMetadataFixtureSchema,
} from './fixtures';
import { createGoogleApiMockFetch, createIdentityAdapterMock } from './mock';

describe('google fixtures and mocks', () => {
  it('parses the representative auth fixtures', () => {
    expect(
      googleAuthFixtureSchema.parse(GOOGLE_FIXTURES.auth.success),
    ).toMatchObject({
      code: 'AUTH_SUCCESS',
    });
    expect(
      googleAuthFixtureSchema.parse(GOOGLE_FIXTURES.auth.userCancelled),
    ).toMatchObject({
      code: 'AUTH_CANCELLED',
    });
  });

  it('parses representative Drive, Sheets, Docs, and Slides fixtures', () => {
    expect(
      driveMetadataFixtureSchema.parse(GOOGLE_FIXTURES.drive.metadataSuccess),
    ).toMatchObject({
      id: 'drive-file-1',
    });
    expect(
      sheetsMetadataFixtureSchema.parse(GOOGLE_FIXTURES.sheets.multipleSheets),
    ).toMatchObject({
      spreadsheetId: 'sheet-fixture-1',
    });
    expect(
      docsMetadataFixtureSchema.parse(GOOGLE_FIXTURES.docs.multipleTabs),
    ).toMatchObject({
      documentId: 'doc-fixture-1',
    });
    expect(
      slidesMetadataFixtureSchema.parse(GOOGLE_FIXTURES.slides.multipleSlides),
    ).toMatchObject({
      presentationId: 'slides-fixture-1',
    });
  });

  it('supports auth success and error scenarios without calling Google', async () => {
    const success = createIdentityAdapterMock('auth-success');
    await expect(success.getToken()).resolves.toMatchObject({
      token: 'fixture-token',
    });

    const cancelled = createIdentityAdapterMock('auth-cancelled');
    await expect(cancelled.getToken()).rejects.toThrow(
      'Google authorization was cancelled.',
    );
  });

  it('switches API scenarios and resets deterministically', async () => {
    const mock = createGoogleApiMockFetch();

    mock.setScenario('drive-rate-limited');
    const rateLimited = await mock.fetch(
      'https://www.googleapis.com/drive/v3/files/file-1',
    );
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.headers.get('retry-after')).toBe('2');

    mock.reset();
    const resetResponse = await mock.fetch(
      'https://www.googleapis.com/drive/v3/files/file-1',
    );
    expect(resetResponse.status).toBe(200);
    await expect(resetResponse.json()).resolves.toMatchObject({
      id: 'drive-file-1',
    });
  });

  it('returns binary mock responses for export paths', async () => {
    const mock = createGoogleApiMockFetch();
    mock.setScenario('binary-success');

    const response = await mock.fetch(
      'https://www.googleapis.com/drive/v3/files/file-1/export',
    );

    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3]),
    );
  });

  it('does not leak mock state between instances', async () => {
    const first = createGoogleApiMockFetch();
    first.setScenario('docs-permission-failure');
    expect(first.getScenario()).toBe('docs-permission-failure');

    const second = createGoogleApiMockFetch();
    expect(second.getScenario()).toBe('drive-metadata-success');
    const response = await second.fetch(
      'https://www.googleapis.com/drive/v3/files/file-1',
    );
    expect(response.status).toBe(200);
  });
});
