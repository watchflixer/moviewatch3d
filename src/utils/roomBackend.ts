/**
 * Room state is served either by Firebase Cloud Functions (production path) or
 * by the bundled Express + Socket.IO server. The Express fallback lets Watch
 * Together work on hosts where the Cloud Functions were never deployed.
 */
export class RoomServiceUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoomServiceUnavailableError';
  }
}

export function isRoomServiceUnavailable(error: unknown): error is RoomServiceUnavailableError {
  return error instanceof RoomServiceUnavailableError;
}

/** Matches the codes the Firebase callable SDK produces when nothing is deployed. */
export function isFunctionsUnavailable(error: unknown): boolean {
  const code =
    error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code) : '';
  const message = error instanceof Error ? error.message : String(error ?? '');
  return (
    code.includes('not-found') ||
    code.includes('internal') ||
    code.includes('unavailable') ||
    /not found|does not exist|failed to fetch|couldn't create|CORS/i.test(message)
  );
}

export function functionsUnavailableError(): Error {
  return new RoomServiceUnavailableError(
    'Watch Together is not available: the Firebase Cloud Functions are not deployed for this project, and no hosted room server is reachable. Deploy them with `firebase deploy --only functions,database` on the Blaze plan, or run the bundled server.',
  );
}
