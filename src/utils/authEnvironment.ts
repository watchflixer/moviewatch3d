/**
 * Detects browser environments where `signInWithPopup` cannot work.
 *
 * Google/Firebase sign-in opens a cross-origin pop-up that talks back to the
 * opener window. Inside an iframe (like an embedded preview host) browsers
 * either refuse `window.open` outright or block the auth handler page because
 * of `X-Frame-Options`, so the pop-up dies before the user can pick an account.
 */

export interface SignInEnvironment {
  /** True when the app runs inside an iframe rather than a top-level tab. */
  isEmbedded: boolean;
  /** True when third-party/opener restrictions make popups unreliable. */
  popupsUnreliable: boolean;
  hint: string | null;
}

export function isEmbeddedContext(win: Window | null = typeof window === 'undefined' ? null : window): boolean {
  if (!win) return false;
  try {
    return win.self !== win.top;
  } catch {
    // Cross-origin parent: accessing `top` throws, which itself means we're framed.
    return true;
  }
}

export function describeSignInEnvironment(
  win: Window | null = typeof window === 'undefined' ? null : window,
): SignInEnvironment {
  const isEmbedded = isEmbeddedContext(win);
  return {
    isEmbedded,
    popupsUnreliable: isEmbedded,
    hint: isEmbedded
      ? 'Google sign-in is blocked inside this embedded preview frame. Open the app in its own tab to sign in.'
      : null,
  };
}

/**
 * Firebase reports a blocked pop-up as `popup-closed-by-user` when the browser
 * closes it almost immediately. A real user cancellation always takes longer
 * than this threshold, so we can separate "broken environment" from "cancelled".
 */
export const INSTANT_POPUP_CLOSE_MS = 1500;

export function isInstantPopupClose(startedAt: number, finishedAt: number): boolean {
  return finishedAt - startedAt < INSTANT_POPUP_CLOSE_MS;
}

/** Opens the current app URL as a top-level tab where popups are allowed. */
export function openInTopLevelTab(href: string, open: (url: string, target: string, features?: string) => unknown): void {
  open(href, '_blank', 'noopener,noreferrer');
}

/**
 * Builds the URL for a dedicated top-level sign-in tab.
 *
 * The new tab starts the Google redirect flow itself (`?signin=1`), which does
 * not need a pop-up and therefore works outside an embedded frame.
 */
export function buildSignInUrl(href: string): string {
  try {
    const url = new URL(href);
    url.searchParams.set('signin', '1');
    url.hash = '';
    return url.toString();
  } catch {
    const separator = href.includes('?') ? '&' : '?';
    return `${href}${separator}signin=1`;
  }
}

/** True when the current URL asks this tab to start the Google redirect flow. */
export function hasSignInRequest(search: string): boolean {
  try {
    return new URLSearchParams(search).get('signin') === '1';
  } catch {
    return false;
  }
}

/**
 * Opens a top-level tab. Uses a real anchor click rather than `window.open`
 * because browsers are more permissive with user-initiated link navigation
 * inside sandboxed frames. Returns false when it could not even be attempted.
 */
export function openTopLevelTab(url: string): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return true;
  } catch {
    return false;
  }
}

/**
 * Domains this app is served from that are NOT Firebase defaults.
 * Firebase rejects sign-in unless the page's host is listed under
 * Authentication → Settings → Authorized domains.
 */
export const KNOWN_DEPLOY_DOMAINS = ['watchflixer.github.io'] as const;

/** Every host that must be authorized for Google sign-in to work. */
export function requiredAuthDomains(hostname: string): string[] {
  const hosts = new Set<string>();
  if (hostname && hostname !== 'localhost' && hostname !== '127.0.0.1') {
    hosts.add(hostname);
  }
  for (const domain of KNOWN_DEPLOY_DOMAINS) {
    hosts.add(domain);
  }
  return [...hosts];
}
