export const API_BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

export const isApiConfigured =
  import.meta.env.DEV || import.meta.env.BASE_URL === '/' || API_BASE_URL.length > 0;

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export {
  RoomServiceUnavailableError,
  isRoomServiceUnavailable,
  isFunctionsUnavailable,
  functionsUnavailableError,
} from '../utils/roomBackend';

/**
 * The bundled Express + Socket.IO server can back Watch Together whenever the
 * app is served by it (dev, or an explicit VITE_API_URL host).
 */
export const canUseLocalRoomBackend = import.meta.env.DEV || Boolean(API_BASE_URL);
