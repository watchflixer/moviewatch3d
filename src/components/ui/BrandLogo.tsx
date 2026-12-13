import React from 'react';
import { AvatarKey } from '../../types/allflix';

export const BrandLogo: React.FC<{ size?: 'sm' | 'md' | 'lg' }> = ({ size = 'md' }) => {
  const textClass =
    size === 'lg'
      ? 'text-4xl sm:text-5xl tracking-[0.06em]'
      : size === 'sm'
        ? 'text-xl tracking-[0.05em]'
        : 'text-2xl tracking-[0.05em]';

  return (
    <span
      className={`inline-block font-display font-extrabold uppercase select-none whitespace-nowrap shrink-0 leading-none ${textClass}`}
    >
      <span className="text-slate-950 dark:text-white">WATCH</span>
      <span className="text-[#E50914]">FLIXER</span>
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
