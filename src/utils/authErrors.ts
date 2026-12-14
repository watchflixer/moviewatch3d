/**
 * Translates raw Firebase Auth errors into short, actionable messages.
 *
 * The auth gate used to swallow these into a generic "Sign-in failed" toast (or
 * no toast at all when the popup was blocked), which made the Sign in with
 * Google / Continue as Guest buttons look broken.
 */

export type AuthErrorKind =
  | 'cancelled'
  | 'popup-blocked'
  | 'provider-disabled'
  | 'unauthorized-domain'
  | 'network'
  | 'invalid-key'
  | 'unknown';

export interface AuthErrorInfo {
  kind: AuthErrorKind;
  /** Whether the failure is caused by browser/embedding restrictions. */
  isEnvironmentIssue: boolean;
  message: string;
}

function readCode(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.length > 0) return code;
  }
  if (error instanceof Error && error.message) return error.message;
  return '';
}

export function describeAuthError(error: unknown): AuthErrorInfo {
  const code = readCode(error);
  const haystack = code.toLowerCase();

  if (haystack.includes('popup-closed-by-user') || haystack.includes('cancelled-popup-request')) {
    return {
      kind: 'cancelled',
      isEnvironmentIssue: false,
      message: 'Sign-in cancelled.',
    };
  }

  if (haystack.includes('popup-blocked') || haystack.includes('popup-and-redirect-unsupported')) {
    return {
      kind: 'popup-blocked',
      isEnvironmentIssue: true,
      message:
        'The Google pop-up was blocked. Allow pop-ups for this site and try again — or continue as guest.',
    };
  }

  if (haystack.includes('operation-not-allowed') || haystack.includes('admin-restricted-operation')) {
    return {
      kind: 'provider-disabled',
      isEnvironmentIssue: false,
      message:
        'This sign-in method is disabled in Firebase Console → Authentication → Sign-in method. Enable it, or continue as guest.',
    };
  }

  if (haystack.includes('unauthorized-domain') || haystack.includes('auth/unauthorized-continue-uri')) {
    return {
      kind: 'unauthorized-domain',
      isEnvironmentIssue: true,
      message:
        'This domain is not authorized for Firebase sign-in. Add it under Firebase Console → Authentication → Settings → Authorized domains.',
    };
  }

  if (
    haystack.includes('network-request-failed') ||
    haystack.includes('internal-error') ||
    haystack.includes('timeout') ||
    haystack.includes('offline')
  ) {
    return {
      kind: 'network',
      isEnvironmentIssue: true,
      message:
        'Could not reach Firebase (network or embedded-browser restriction). Guest browsing still works offline.',
    };
  }

  if (haystack.includes('api-key-not-valid') || haystack.includes('invalid-api-key')) {
    return {
      kind: 'invalid-key',
      isEnvironmentIssue: false,
      message: 'The Firebase API key is invalid. Check firebase-applet-config.json.',
    };
  }

  return {
    kind: 'unknown',
    isEnvironmentIssue: false,
    message: code ? `Sign-in failed: ${code}` : 'Sign-in failed. Please try again, or continue as guest.',
  };
}
