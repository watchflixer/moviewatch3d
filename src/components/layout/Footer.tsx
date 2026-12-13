import React from 'react';
import { Link } from 'react-router-dom';
import { Globe, Instagram, Moon, Sun, User, Youtube } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { getDictionary } from '../../i18n/messages';
import { BrandLogo } from '../ui/BrandLogo';

export const Footer: React.FC = () => {
  const { theme, toggleTheme, language, setLanguage, activeProfile, clearActiveProfile } = useAppStore();
  const t = getDictionary(language);

  return (
    <footer className="border-t border-[var(--af-border)] bg-[var(--af-surface)] mt-16 pb-24 md:pb-8">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-8 space-y-6">
        {/* Main Footer Bar matching reference layout */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          {/* Left: WATCHFLIXER wordmark | About, Privacy Policy & Copyright */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
            <Link to="/" aria-label="WatchFlixer Home" className="shrink-0">
              <BrandLogo size="sm" />
            </Link>

            <div className="hidden sm:block h-10 w-px bg-[var(--af-border)]" aria-hidden="true" />

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-5 text-xs sm:text-sm font-medium text-[var(--af-text)]">
                <Link to="/legal#about" className="hover:text-[#E50914] transition-colors">
                  About
                </Link>
                <Link to="/legal#privacy" className="hover:text-[#E50914] transition-colors">
                  Privacy Policy
                </Link>
              </div>
              <p className="text-xs text-[var(--af-text-muted)]">
                © 2026 WatchFlixer. All rights reserved.
              </p>
            </div>
          </div>

          {/* Right: Circular social buttons & Support email */}
          <div className="flex flex-col items-start md:items-end gap-2.5">
            <div className="flex items-center gap-2.5">
              <a
                href="https://www.facebook.com"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WatchFlixer on Facebook"
                className="w-8 h-8 rounded-full border border-[var(--af-border)] bg-[var(--af-bg)]/60 hover:border-[#E50914] text-[var(--af-text-muted)] hover:text-[var(--af-text)] flex items-center justify-center text-xs font-bold transition-colors"
              >
                f
              </a>
              <a
                href="https://x.com"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WatchFlixer on X"
                className="w-8 h-8 rounded-full border border-[var(--af-border)] bg-[var(--af-bg)]/60 hover:border-[#E50914] text-[var(--af-text-muted)] hover:text-[var(--af-text)] flex items-center justify-center text-xs font-bold transition-colors"
              >
                X
              </a>
              <a
                href="https://www.youtube.com/@VivaFilms"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WatchFlixer on YouTube"
                className="w-8 h-8 rounded-full border border-[var(--af-border)] bg-[var(--af-bg)]/60 hover:border-[#E50914] text-[var(--af-text-muted)] hover:text-[var(--af-text)] flex items-center justify-center transition-colors"
              >
                <Youtube className="w-3.5 h-3.5" />
              </a>
              <a
                href="https://www.instagram.com"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WatchFlixer on Instagram"
                className="w-8 h-8 rounded-full border border-[var(--af-border)] bg-[var(--af-bg)]/60 hover:border-[#E50914] text-[var(--af-text-muted)] hover:text-[var(--af-text)] flex items-center justify-center transition-colors"
              >
                <Instagram className="w-3.5 h-3.5" />
              </a>
            </div>

            <p className="text-xs text-[var(--af-text-muted)]">
              Support:{' '}
              <a
                href="mailto:watchflixer12@gmail.com"
                className="underline text-[var(--af-text)] hover:text-[#E50914] transition-colors"
              >
                watchflixer12@gmail.com
              </a>
            </p>
          </div>
        </div>

        {/* Compact Preferences & TMDB Attribution strip */}
        <div className="pt-5 border-t border-[var(--af-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-[11px] text-[var(--af-text-muted)]">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--af-border)] hover:bg-[var(--af-surface-elevated)] transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-[#F59E0B]" /> : <Moon className="w-3.5 h-3.5" />}
              {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            </button>

            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'fil' : 'en')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--af-border)] hover:bg-[var(--af-surface-elevated)] transition-colors"
            >
              <Globe className="w-3.5 h-3.5" />
              {language === 'en' ? 'English' : 'Filipino'}
            </button>

            {activeProfile && (
              <button
                type="button"
                onClick={clearActiveProfile}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--af-border)] hover:bg-[var(--af-surface-elevated)] transition-colors"
              >
                <User className="w-3.5 h-3.5" />
                Switch Profile ({activeProfile.name})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <svg width="42" height="16" viewBox="0 0 46 18" aria-label="TMDB Logo" className="shrink-0">
              <rect width="46" height="18" rx="4" fill="#01B4E4" fillOpacity="0.16" />
              <text x="6" y="13" fill="#01B4E4" fontFamily="sans-serif" fontSize="9" fontWeight="800">
                TMDB
              </text>
            </svg>
            <span>{t.tmdbDisclaimer}</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
