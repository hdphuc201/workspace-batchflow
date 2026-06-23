import { z } from 'zod';

export const AUTH_ERROR_CODES = [
  'AUTH_REQUIRED',
  'AUTH_DENIED',
  'AUTH_CANCELLED',
  'TOKEN_EXPIRED',
  'OAUTH_NOT_CONFIGURED',
  'OAUTH_CLIENT_MISMATCH',
  'INSUFFICIENT_SCOPE',
  'NETWORK_ERROR',
  'UNKNOWN',
] as const;

export const authErrorCodeSchema = z.enum(AUTH_ERROR_CODES);

export const authErrorSchema = z
  .object({
    code: authErrorCodeSchema,
    message: z.string().min(1),
  })
  .strict();

export const authStatusSchema = z.enum([
  'not-configured',
  'disconnected',
  'connected',
]);

export const authSnapshotSchema = z
  .object({
    configured: z.boolean(),
    status: authStatusSchema,
    scopes: z.array(z.string().min(1)),
    grantedScopes: z.array(z.string().min(1)),
    canConnect: z.boolean(),
    canDisconnect: z.boolean(),
    canRetry: z.boolean(),
    error: authErrorSchema.nullable(),
  })
  .strict();

export type AuthErrorCode = z.infer<typeof authErrorCodeSchema>;
export type AuthErrorState = z.infer<typeof authErrorSchema>;
export type AuthSnapshot = z.infer<typeof authSnapshotSchema>;

export class AuthServiceError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode, message: string) {
    super(message);
    this.name = 'AuthServiceError';
    this.code = code;
  }
}

export function createAuthSnapshot(
  overrides: Partial<AuthSnapshot> &
    Pick<AuthSnapshot, 'configured' | 'status'>,
): AuthSnapshot {
  return {
    configured: overrides.configured,
    status: overrides.status,
    scopes: overrides.scopes ?? [],
    grantedScopes: overrides.grantedScopes ?? [],
    canConnect:
      overrides.canConnect ??
      (overrides.configured && overrides.status !== 'connected'),
    canDisconnect:
      overrides.canDisconnect ??
      (overrides.configured && overrides.status === 'connected'),
    canRetry:
      overrides.canRetry ??
      (overrides.configured && overrides.status !== 'connected'),
    error: overrides.error ?? null,
  };
}
