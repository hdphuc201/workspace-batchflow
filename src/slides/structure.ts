import { z } from 'zod';

import { parseWorkspaceUrl } from '../collector/url-parser';
import { createLogger } from '../background/logger';
import { GoogleApiClientError, createGoogleApiClient } from '../google/client';

export const SLIDES_STRUCTURE_FIELDS =
  'presentationId,title,slides(objectId,slideProperties,notesPage)';

const slidesApiSchema = z
  .object({
    presentationId: z.string().min(1),
    slides: z
      .array(
        z
          .object({
            notesPage: z
              .object({
                objectId: z.string().min(1).optional(),
              })
              .passthrough()
              .optional(),
            objectId: z.string().min(1),
            pageElements: z.array(z.unknown()).optional(),
            slideProperties: z
              .object({
                notesPageId: z.string().min(1).optional(),
              })
              .passthrough()
              .optional(),
          })
          .passthrough(),
      )
      .optional(),
    title: z.string().min(1).optional(),
  })
  .passthrough();

const slideItemSchema = z
  .object({
    hasNotes: z.boolean(),
    id: z.string().min(1),
    index: z.number().int().nonnegative(),
    isActive: z.boolean(),
    number: z.number().int().positive(),
    objectId: z.string().min(1),
    slideProperties: z
      .object({
        notesPageId: z.string().min(1).optional(),
      })
      .strict()
      .nullable(),
    thumbnailStatus: z.enum(['lazy', 'not-requested']),
    title: z.string().min(1),
    webViewLink: z.string().url(),
  })
  .strict();

const slidesStructureSchema = z
  .object({
    activeSlideId: z.string().min(1).nullable(),
    isReadOnly: z.boolean(),
    presentationId: z.string().min(1),
    slides: z.array(slideItemSchema),
    title: z.string().min(1),
    webViewLink: z.string().url(),
  })
  .strict();

const slidesStructureErrorSchema = z
  .object({
    code: z.enum([
      'auth-required',
      'authorization-required',
      'insufficient-scope',
      'permission-denied',
      'not-found',
      'read-only',
      'rate-limited',
      'quota-exceeded',
      'network-error',
      'invalid-response',
      'unsupported-file-type',
    ]),
    correlationId: z.string().min(1),
    message: z.string().min(1),
    retryable: z.boolean(),
  })
  .strict();

const slidesStructureSuccessSchema = z
  .object({
    error: z.null(),
    ok: z.literal(true),
    structure: slidesStructureSchema,
  })
  .strict();

const slidesStructureFailureSchema = z
  .object({
    error: slidesStructureErrorSchema,
    ok: z.literal(false),
    structure: z.null(),
  })
  .strict();

export type SlidesStructure = z.infer<typeof slidesStructureSchema>;
export type SlideItem = z.infer<typeof slideItemSchema>;
export type SlidesStructureError = z.infer<typeof slidesStructureErrorSchema>;
export type SlidesStructureSuccess = z.infer<
  typeof slidesStructureSuccessSchema
>;
export type SlidesStructureFailure = z.infer<
  typeof slidesStructureFailureSchema
>;
export type SlidesStructureResult =
  | SlidesStructureSuccess
  | SlidesStructureFailure;

type GoogleApiClient = ReturnType<typeof createGoogleApiClient>;
type Logger = ReturnType<typeof createLogger>;
type SlidesApiPayload = z.infer<typeof slidesApiSchema>;

export type SlidesStructureResolverDependencies = {
  apiClient: GoogleApiClient;
  logger: Logger;
};

export type SlidesStructureResolveInput = {
  file: {
    fileId: string;
    isReadOnly: boolean;
  };
  sourceUrl?: string;
};

function createCorrelationId() {
  return crypto.randomUUID();
}

function isOfficeFileMessage(message: string) {
  return /(?:\.docx|\.xlsx|\.pptx|\bword\b|\bexcel\b|\bpowerpoint\b|\boffice\b|openxml|not supported for this presentation|unsupported.*microsoft)/i.test(
    message,
  );
}

function createPresentationWebViewLink(
  presentationId: string,
  slideId?: string,
) {
  const baseUrl = `https://docs.google.com/presentation/d/${encodeURIComponent(
    presentationId,
  )}/edit`;
  return slideId
    ? `${baseUrl}#slide=id.${encodeURIComponent(slideId)}`
    : baseUrl;
}

function normalizeTitle(title: string | undefined, fallback: string) {
  const trimmed = title?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : fallback;
}

function parseActiveSlideId(sourceUrl?: string): string | null {
  if (!sourceUrl) {
    return null;
  }

  const parsedUrl = parseWorkspaceUrl(sourceUrl);
  if (
    parsedUrl.fileType !== 'google-slides' ||
    parsedUrl.internalItemKind !== 'slide' ||
    !parsedUrl.internalItemId
  ) {
    return null;
  }

  return parsedUrl.internalItemId;
}

function createSlidesStructureError(
  code: SlidesStructureError['code'],
  correlationId: string,
  message: string,
): SlidesStructureError {
  return {
    code,
    correlationId,
    message,
    retryable:
      code === 'rate-limited' ||
      code === 'quota-exceeded' ||
      code === 'network-error',
  };
}

function mapSlidesApiError(
  error: unknown,
  correlationId: string,
): SlidesStructureError {
  if (error instanceof GoogleApiClientError) {
    switch (error.code) {
      case 'INSUFFICIENT_SCOPE':
        return createSlidesStructureError(
          'insufficient-scope',
          correlationId,
          error.message,
        );
      case 'FILE_NOT_FOUND':
        return createSlidesStructureError(
          'not-found',
          correlationId,
          error.message,
        );
      case 'RATE_LIMITED':
        return createSlidesStructureError(
          'rate-limited',
          correlationId,
          error.message,
        );
      case 'QUOTA_EXCEEDED':
        return createSlidesStructureError(
          'quota-exceeded',
          correlationId,
          error.message,
        );
      case 'INVALID_RESPONSE':
        return createSlidesStructureError(
          'invalid-response',
          correlationId,
          error.message,
        );
      case 'NETWORK_ERROR':
      case 'REQUEST_TIMEOUT':
      case 'CANCELLED':
        return createSlidesStructureError(
          'network-error',
          correlationId,
          error.message,
        );
      case 'AUTH_REQUIRED':
      case 'AUTH_DENIED':
      case 'AUTH_CANCELLED':
      case 'TOKEN_EXPIRED':
      case 'OAUTH_NOT_CONFIGURED':
      case 'OAUTH_CLIENT_MISMATCH':
      case 'UNKNOWN':
        return createSlidesStructureError(
          'auth-required',
          correlationId,
          error.message,
        );
      case 'GOOGLE_API_ERROR':
      default:
        if (isOfficeFileMessage(error.message)) {
          return createSlidesStructureError(
            'unsupported-file-type',
            correlationId,
            'This Slides link points to an Office-format file. Office files opened in Google editors are not supported in this task.',
          );
        }

        if (/read.?only|cannot.?modify/i.test(error.message)) {
          return createSlidesStructureError(
            'read-only',
            correlationId,
            error.message,
          );
        }

        return createSlidesStructureError(
          'permission-denied',
          correlationId,
          error.message,
        );
    }
  }

  return createSlidesStructureError(
    'invalid-response',
    correlationId,
    'Slides structure resolver failed unexpectedly.',
  );
}

function assertSlidesDocument(
  data: unknown,
  correlationId: string,
): SlidesApiPayload {
  const parsed = slidesApiSchema.safeParse(data);
  if (!parsed.success) {
    throw new GoogleApiClientError(
      'INVALID_RESPONSE',
      'Slides metadata response did not match the expected schema.',
      correlationId,
    );
  }

  return parsed.data;
}

function createSlideItem(
  slide: NonNullable<SlidesApiPayload['slides']>[number],
  options: {
    activeSlideId: string | null;
    index: number;
    presentationId: string;
  },
): SlideItem {
  const objectId = slide.objectId.trim();
  const slideNumber = options.index + 1;
  const title = `Slide ${slideNumber}`;
  const hasNotes = Boolean(
    slide.notesPage || slide.slideProperties?.notesPageId,
  );

  return slideItemSchema.parse({
    hasNotes,
    id: `slide:${objectId}`,
    index: options.index,
    isActive: options.activeSlideId === objectId,
    number: slideNumber,
    objectId,
    slideProperties: slide.slideProperties
      ? {
          notesPageId: slide.slideProperties.notesPageId,
        }
      : null,
    thumbnailStatus: 'lazy',
    title,
    webViewLink: createPresentationWebViewLink(
      options.presentationId,
      objectId,
    ),
  });
}

function createSlidesStructureSuccess(
  structure: SlidesStructure,
): SlidesStructureSuccess {
  return slidesStructureSuccessSchema.parse({
    error: null,
    ok: true,
    structure,
  });
}

function createSlidesStructureFailure(
  error: SlidesStructureError,
): SlidesStructureFailure {
  return slidesStructureFailureSchema.parse({
    error,
    ok: false,
    structure: null,
  });
}

export function createSlidesStructureResolver(
  dependencies: SlidesStructureResolverDependencies,
) {
  async function resolveStructure(
    input: SlidesStructureResolveInput,
  ): Promise<SlidesStructureResult> {
    const correlationId = createCorrelationId();

    try {
      const response = await dependencies.apiClient.request<unknown>({
        correlationId,
        endpoint: {
          host: 'slides.googleapis.com',
          path: `/v1/presentations/${encodeURIComponent(input.file.fileId)}`,
          query: {
            fields: SLIDES_STRUCTURE_FIELDS,
          },
        },
        method: 'GET',
        responseType: 'json',
      });

      const payload = assertSlidesDocument(response.data, correlationId);
      const activeSlideId = parseActiveSlideId(input.sourceUrl);
      const slides = (payload.slides ?? []).map((slide, index) =>
        createSlideItem(slide, {
          activeSlideId,
          index,
          presentationId: payload.presentationId,
        }),
      );
      const title = normalizeTitle(payload.title, 'Untitled presentation');

      return createSlidesStructureSuccess({
        activeSlideId,
        isReadOnly: input.file.isReadOnly,
        presentationId: payload.presentationId,
        slides,
        title,
        webViewLink: createPresentationWebViewLink(payload.presentationId),
      });
    } catch (error) {
      const mappedError = mapSlidesApiError(error, correlationId);
      dependencies.logger.warn('Slides structure resolution failed.', {
        code: mappedError.code,
        correlationId,
      });
      return createSlidesStructureFailure(mappedError);
    }
  }

  async function resolveStructures(
    inputs: readonly SlidesStructureResolveInput[],
  ): Promise<SlidesStructureResult[]> {
    return Promise.all(inputs.map((input) => resolveStructure(input)));
  }

  return {
    resolveStructure,
    resolveStructures,
  };
}
