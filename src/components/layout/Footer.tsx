import React from 'react';
import { Link } from 'react-router-dom';
import { Globe, Moon, Sun, User } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { getDictionary } from '../../i18n/messages';

export const Footer: React.FC = () => {
  const { theme, toggleTheme, language, setLanguage, activeProfile, clearActiveProfile } = useAppStore();
  const t = getDictionary(language);

  return (
    <footer className="border-t border-[var(--af-border)] bg-[var(--af-surface)] mt-16 pb-24 md:pb-12">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-10 space-y-8">
        {/* User Preferences & Profile Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[var(--af-border)]">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--af-border)] text-xs font-medium hover:bg-[var(--af-surface-elevated)] transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-[#F59E0B]" /> : <Moon className="w-4 h-4" />}
              {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            </button>

            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'fil' : 'en')}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--af-border)] text-xs font-medium hover:bg-[var(--af-surface-elevated)] transition-colors"
            >
              <Globe className="w-4 h-4" />
              Language: {language === 'en' ? 'English' : 'Filipino'}
            </button>

            {activeProfile && (
              <button
                type="button"
                onClick={clearActiveProfile}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--af-border)] text-xs font-medium hover:bg-[var(--af-surface-elevated)] transition-colors"
              >
                <User className="w-4 h-4" />
                Switch Profile ({activeProfile.name})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-[var(--af-text-muted)]">
            <Link to="/legal" className="hover:text-[var(--af-text)] transition-colors">
              Terms &amp; Privacy
            </Link>
            <Link to="/legal#attribution" className="hover:text-[var(--af-text)] transition-colors">
              TMDB &amp; YouTube Attribution
            </Link>
            <Link to="/viva-films" className="hover:text-[var(--af-text)] transition-colors">
              Viva Films Official
            </Link>
          </div>
        </div>

        {/* Legal & TMDB Attribution */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[var(--af-text-muted)]">
          <div className="flex items-center gap-3">
            <svg width="46" height="18" viewBox="0 0 46 18" aria-label="TMDB Logo" className="shrink-0">
              <rect width="46" height="18" rx="4" fill="#01B4E4" fillOpacity="0.16" />
              <text x="6" y="13" fill="#01B4E4" fontFamily="sans-serif" fontSize="9" fontWeight="800">
                TMDB
              </text>
            </svg>
            <span>{t.tmdbDisclaimer}</span>
          </div>
          <span>{t.hostingDisclaimer}</span>
        </div>
      </div>
    </footer>
  );
};
