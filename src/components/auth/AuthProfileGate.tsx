import React, { useState } from 'react';
import { AlertCircle, Copy, Loader2, Plus, ShieldCheck, UserCheck } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { AvatarBadge, BrandLogo } from '../ui/BrandLogo';
import { AvatarKey } from '../../types/allflix';
import { getDictionary } from '../../i18n/messages';
import { describeSignInEnvironment, requiredAuthDomains } from '../../utils/authEnvironment';

const AVATAR_KEYS: AvatarKey[] = ['crimson', 'amber', 'emerald', 'cobalt', 'slate', 'obsidian'];

export const AuthProfileGate: React.FC = () => {
  const {
    firebaseUser,
    isGuest,
    profiles,
    language,
    signInGoogle,
    enterGuestMode,
    selectProfile,
    createProfile,
    signOut,
    authPending,
    authError,
    authNeedsTopLevelTab,
    continueGoogleInNewTab,
    dismissAuthError,
    showToast,
  } = useAppStore();

  const t = getDictionary(language);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAvatar, setNewAvatar] = useState<AvatarKey>('crimson');
  const [isKids, setIsKids] = useState(false);

  const [copied, setCopied] = useState<string | null>(null);
  const [env] = useState(() => describeSignInEnvironment());
  const isAuthenticatedOrGuest = Boolean(firebaseUser) || isGuest;

  const currentOrigin = typeof window === 'undefined' ? '' : window.location.origin;
  const currentHost = typeof window === 'undefined' ? '' : window.location.hostname;

  const authDomains = requiredAuthDomains(currentHost);

  const copyHost = async (host: string) => {
    try {
      await navigator.clipboard.writeText(host);
      setCopied(host);
      window.setTimeout(() => setCopied((current) => (current === host ? null : current)), 2000);
    } catch {
      showToast(`Add this domain in Firebase: ${host}`, 'info');
    }
  };

  if (!isAuthenticatedOrGuest) {
    return (
      <div className="min-h-screen bg-[#0B0B0F] text-white flex flex-col justify-between p-6 sm:p-10 relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-30 bg-cover bg-center pointer-events-none"
          style={{ backgroundImage: `url(${import.meta.env.BASE_URL}src/assets/images/hero_eclipse_horizon_1797190108561.jpg)` }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0F] via-[#0B0B0F]/85 to-[#0B0B0F]/60 pointer-events-none" />

        <header className="relative z-10 flex items-center justify-between max-w-6xl w-full mx-auto">
          <BrandLogo size="md" />
        </header>

        <main className="relative z-10 max-w-xl mx-auto w-full py-12 space-y-8">
          <div className="space-y-4">
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-balance">
              Stream official cinema together in 3D.
            </h1>
            <p className="text-base text-[#9AA1B2] leading-relaxed">
              Curated trailers, official Viva Films releases, and real-time Watch Together theaters with synchronized playback and spatial seating.
            </p>
          </div>

          <div className="rounded-2xl bg-[#14151C]/95 border border-white/10 p-6 sm:p-8 space-y-4">
            {authError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-[#E50914]/40 bg-[#E50914]/10 p-3.5 text-xs leading-relaxed text-[#FFD9DB]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="flex-1 space-y-2">
                  <p>{authError}</p>
                  <div className="flex items-center gap-3">
                    {authNeedsTopLevelTab && (
                      <button
                        type="button"
                        onClick={continueGoogleInNewTab}
                        className="px-2.5 py-1.5 rounded-lg bg-[#E50914] text-white text-[10px] font-semibold uppercase tracking-wide hover:bg-[#c80812]"
                      >
                        Open in new tab
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={dismissAuthError}
                      className="text-[10px] font-semibold uppercase tracking-wide text-[#FFD9DB]/70 hover:text-white"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              </div>
            )}

            {env.isEmbedded && (
              <div className="rounded-xl border border-[#E50914]/30 bg-[#E50914]/[0.07] p-3.5 text-[11px] leading-relaxed text-[#FFD9DB]">
                Naka-embed na preview ito. Bubukas ang Google sign-in sa <span className="font-semibold">bagong tab</span> —
                pagkatapos mong pumili ng account, balik lang dito at awtomatikong naka-sign in ka na.
              </div>
            )}

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-[11px] leading-relaxed text-[#9AA1B2] space-y-2">
              <p className="font-semibold text-white/80">Checklist para gumana ang Google sign-in</p>
              <ol className="list-decimal list-inside space-y-1">
                <li>
                  Firebase Console → <span className="text-white/70">Authentication → Settings → Authorized domains</span>
                </li>
                <li className="space-y-1.5">
                  <span>Idagdag ang mga domain na ito (isa-isa, walang `https://`):</span>
                  <ul className="space-y-1 pl-1">
                    {authDomains.map((host) => (
                      <li key={host} className="flex items-center gap-1.5">
                        <code className="px-1.5 py-0.5 rounded bg-black/50 text-[#FFD9DB] font-mono text-[10px] break-all">
                          {host}
                        </code>
                        <button
                          type="button"
                          onClick={() => void copyHost(host)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-white shrink-0"
                        >
                          <Copy className="w-3 h-3" />
                          {copied === host ? 'Copied' : 'Copy'}
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
                <li>
                  Buksan ang app sa sariling tab (hindi sa embedded preview) at i-click ulit ang Google button.
                </li>
              </ol>
              <p className="text-[10px] text-[#9AA1B2]/70 break-all">Origin: {currentOrigin || 'unknown'}</p>
            </div>

            <button
              type="button"
              onClick={() => (env.isEmbedded ? continueGoogleInNewTab() : void signInGoogle())}
              disabled={authPending !== 'none'}
              aria-busy={authPending === 'google'}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#E50914] hover:bg-[#c80812] text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {authPending === 'google' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
              {authPending === 'google'
                ? 'Connecting to Google…'
                : env.isEmbedded
                  ? 'Sign in with Google (new tab)'
                  : t.signInGoogle}
            </button>

            <button
              type="button"
              onClick={() => void enterGuestMode()}
              disabled={authPending === 'guest'}
              aria-busy={authPending === 'guest'}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {authPending === 'guest' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <UserCheck className="w-4 h-4" />
              )}
              {t.guestMode}
            </button>

            <p className="text-xs text-[#9AA1B2] text-center pt-2">
              {t.hostingDisclaimer}
            </p>
          </div>
        </main>

        <footer className="relative z-10 max-w-6xl w-full mx-auto text-xs text-[#9AA1B2] flex flex-wrap gap-4 justify-between">
          <span>WatchFlixer · Ad-Free Legal Cinema</span>
          <span>{t.tmdbDisclaimer}</span>
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--af-bg)] text-[var(--af-text)] flex flex-col justify-between p-6 sm:p-10">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <BrandLogo size="md" />
        <button
          type="button"
          onClick={() => void signOut()}
          className="px-4 py-2 rounded-lg text-xs font-medium text-[var(--af-text-muted)] hover:text-[var(--af-text)] border border-[var(--af-border)] transition-colors"
        >
          {firebaseUser ? t.signOut : 'Switch Account'}
        </button>
      </header>

      <main className="max-w-4xl w-full mx-auto py-10 space-y-8">
        <div className="text-center space-y-2">
          <h1 className="font-display text-3xl sm:text-4xl font-bold">{t.whosWatching}</h1>
          <p className="text-sm text-[var(--af-text-muted)]">
            {firebaseUser ? `Signed in as ${firebaseUser.email ?? firebaseUser.displayName}` : 'Guest session · Profiles saved locally'}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-5 max-w-3xl mx-auto">
          {profiles.map((profile) => (
            <button
              key={profile.id}
              type="button"
              onClick={() => selectProfile(profile)}
              className="group rounded-2xl p-5 bg-[var(--af-surface)] border border-[var(--af-border)] hover:border-[#E50914] flex flex-col items-center gap-3 transition-transform duration-150 hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-[#E50914]"
            >
              <AvatarBadge name={profile.name} avatarKey={profile.avatarKey} size="lg" />
              <div className="text-center">
                <p className="font-display font-semibold text-base group-hover:text-[#E50914] transition-colors">
                  {profile.name}
                </p>
                <p className="text-xs text-[var(--af-text-muted)]">
                  {profile.isKids ? 'Family' : 'Standard'} · {profile.language.toUpperCase()}
                </p>
              </div>
            </button>
          ))}

          {!creating && profiles.length < 6 && (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="rounded-2xl p-5 border border-dashed border-[var(--af-border)] hover:border-[#E50914] flex flex-col items-center justify-center gap-3 min-h-[164px] text-[var(--af-text-muted)] hover:text-[var(--af-text)] transition-colors"
            >
              <span className="w-12 h-12 rounded-xl bg-[var(--af-surface-elevated)] flex items-center justify-center">
                <Plus className="w-6 h-6" />
              </span>
              <span className="text-sm font-semibold">Add Profile</span>
            </button>
          )}
        </div>

        {creating && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newName.trim()) return;
              void createProfile(newName, newAvatar, isKids);
              setNewName('');
              setCreating(false);
            }}
            className="max-w-md mx-auto rounded-2xl bg-[var(--af-surface)] border border-[var(--af-border)] p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold">New Viewer Profile</h2>
            <div className="space-y-1.5">
              <label htmlFor="profile-name-input" className="block text-xs font-medium text-[var(--af-text-muted)]">
                Profile Name
              </label>
              <input
                id="profile-name-input"
                type="text"
                required
                maxLength={32}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Alex"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--af-bg)] border border-[var(--af-border)] text-sm focus:outline-none focus:border-[#E50914]"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[var(--af-text-muted)]">Avatar Color</span>
              <div className="flex items-center gap-2 flex-wrap">
                {AVATAR_KEYS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setNewAvatar(key)}
                    aria-label={`Select ${key} avatar`}
                    className={`p-1 rounded-xl border-2 transition-colors ${
                      newAvatar === key ? 'border-[#E50914]' : 'border-transparent'
                    }`}
                  >
                    <AvatarBadge name={newName || key} avatarKey={key} size="sm" />
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={isKids}
                onChange={(e) => setIsKids(e.target.checked)}
                className="rounded accent-[#E50914]"
              />
              Family / Kids friendly catalog filter
            </label>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-[var(--af-text-muted)] hover:text-[var(--af-text)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-[#E50914] text-white text-sm font-semibold hover:bg-[#c80812]"
              >
                Save Profile
              </button>
            </div>
          </form>
        )}
      </main>

      <div className="h-8" />
    </div>
  );
};
