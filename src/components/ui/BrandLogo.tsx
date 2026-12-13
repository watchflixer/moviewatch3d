import React from 'react';
import { AvatarKey } from '../../types/allflix';

export const BrandLogo: React.FC<{ size?: 'sm' | 'md' | 'lg' }> = ({ size = 'md' }) => {
  const height = size === 'lg' ? 38 : size === 'sm' ? 22 : 28;
  const textClass =
    size === 'lg' ? 'text-3xl tracking-tight' : size === 'sm' ? 'text-lg tracking-tight' : 'text-2xl tracking-tight';

  return (
    <span className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <svg
        width={height}
        height={height}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="allflix-grad" x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E50914" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="32" height="32" rx="8" fill="url(#allflix-grad)" />
        <path d="M13.5 10.5L25 18L13.5 25.5V10.5Z" fill="#0B0B0F" />
        <path d="M13.5 10.5L19.5 18L13.5 25.5V10.5Z" fill="#FFFFFF" fillOpacity="0.92" />
      </svg>
      <span className={`font-display font-extrabold ${textClass}`}>
        <span className="text-slate-950 dark:text-white">All</span>
        <span className="bg-gradient-to-r from-[#E50914] to-[#F59E0B] bg-clip-text text-transparent">Flix</span>
      </span>
    </span>
  );
};

const AVATAR_STYLES: Record<AvatarKey, { bg: string; ring: string }> = {
  crimson: { bg: 'from-[#E50914] to-[#991B1B]', ring: 'ring-[#E50914]/40' },
  amber: { bg: 'from-[#F59E0B] to-[#B45309]', ring: 'ring-[#F59E0B]/40' },
  emerald: { bg: 'from-[#10B981] to-[#047857]', ring: 'ring-[#10B981]/40' },
  cobalt: { bg: 'from-[#3B82F6] to-[#1D4ED8]', ring: 'ring-[#3B82F6]/40' },
  slate: { bg: 'from-[#64748B] to-[#334155]', ring: 'ring-[#64748B]/40' },
  obsidian: { bg: 'from-[#27272A] to-[#09090B]', ring: 'ring-white/25' },
};

export const AvatarBadge: React.FC<{
  name: string;
  avatarKey: AvatarKey;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}> = ({ name, avatarKey, size = 'md' }) => {
  const style = AVATAR_STYLES[avatarKey] ?? AVATAR_STYLES.crimson;
  const dims =
    size === 'lg'
      ? 'w-20 h-20 text-2xl rounded-2xl'
      : size === 'md'
        ? 'w-10 h-10 text-sm rounded-xl'
        : size === 'sm'
          ? 'w-8 h-8 text-xs rounded-lg'
          : 'w-6 h-6 text-[10px] rounded-md';

  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div
      className={`inline-flex items-center justify-center bg-gradient-to-br ${style.bg} ring-1 ${style.ring} text-white font-display font-bold shrink-0 select-none ${dims}`}
      aria-hidden="true"
    >
      {initials || 'A'}
    </div>
  );
};
