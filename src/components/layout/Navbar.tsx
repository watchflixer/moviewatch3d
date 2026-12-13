import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Bookmark, Film, Home, Search, Users } from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';
import { useAppStore } from '../../store/useAppStore';
import { getDictionary } from '../../i18n/messages';

export const Navbar: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const t = getDictionary(language);

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `text-sm font-medium whitespace-nowrap shrink-0 transition-colors pb-0.5 border-b-2 ${
      isActive
        ? 'text-[var(--af-text)] border-[#E50914]'
        : 'text-[var(--af-text-muted)] border-transparent hover:text-[var(--af-text)]'
    }`;

  return (
    <>
      {/* Desktop & Tablet 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-16 border-b border-[var(--af-border)] bg-[var(--af-bg)]/90 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto h-full px-4 sm:px-8 lg:px-12 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <Link to="/" aria-label="WatchFlixer Home" className="whitespace-nowrap shrink-0">
            <BrandLogo size="sm" />
          </Link>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-7">
            <NavLink to="/" end className={linkClass}>
              {t.navHome}
            </NavLink>
            <NavLink to="/browse" className={linkClass}>
              {t.navBrowse}
            </NavLink>
            <NavLink to="/viva-films" className={linkClass}>
              {t.navViva}
            </NavLink>
            <NavLink to="/my-list" className={linkClass}>
              {t.navMyList}
            </NavLink>
            <NavLink to="/search" className={linkClass}>
              Search
            </NavLink>
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="shrink-0">
            <Link
              to="/watch-together"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E50914] hover:bg-[#c80812] text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <Users className="w-4 h-4" />
              {t.navWatchTogether}
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar (Thumb Zone) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-[var(--af-surface)]/95 backdrop-blur-md border-t border-[var(--af-border)] grid grid-cols-5 items-center"
      >
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
              isActive ? 'text-[#E50914]' : 'text-[var(--af-text-muted)]'
            }`
          }
        >
          <Home className="w-5 h-5 mb-0.5" />
          <span>{t.navHome}</span>
        </NavLink>
        <NavLink
          to="/search"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
              isActive ? 'text-[#E50914]' : 'text-[var(--af-text-muted)]'
            }`
          }
        >
          <Search className="w-5 h-5 mb-0.5" />
          <span>Search</span>
        </NavLink>
        <NavLink
          to="/viva-films"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
              isActive ? 'text-[#E50914]' : 'text-[var(--af-text-muted)]'
            }`
          }
        >
          <Film className="w-5 h-5 mb-0.5" />
          <span>Viva</span>
        </NavLink>
        <NavLink
          to="/my-list"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
              isActive ? 'text-[#E50914]' : 'text-[var(--af-text-muted)]'
            }`
          }
        >
          <Bookmark className="w-5 h-5 mb-0.5" />
          <span>My List</span>
        </NavLink>
        <NavLink
          to="/watch-together"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
              isActive ? 'text-[#E50914]' : 'text-[var(--af-text-muted)]'
            }`
          }
        >
          <Users className="w-5 h-5 mb-0.5" />
          <span>Theater</span>
        </NavLink>
      </nav>
    </>
  );
};
