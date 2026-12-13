import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { BrandLogo } from '../ui/BrandLogo';
import { useAppStore } from '../../store/useAppStore';

export const SplashIntro: React.FC = () => {
  const setSplashDone = useAppStore((s) => s.setSplashDone);

  useEffect(() => {
    const timer = window.setTimeout(() => setSplashDone(true), 1400);
    return () => window.clearTimeout(timer);
  }, [setSplashDone]);

  return (
    <div className="fixed inset-0 z-50 bg-[#0B0B0F] flex flex-col items-center justify-center p-6 text-white">
      <motion.div
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col items-center gap-6"
      >
        <BrandLogo size="lg" />
        <p className="text-sm text-[#9AA1B2] tracking-wide">
          Legal Cinema &amp; Shared 3D Theaters
        </p>
      </motion.div>

      <button
        type="button"
        onClick={() => setSplashDone(true)}
        className="mt-10 px-4 py-2 rounded-lg text-xs font-medium text-[#9AA1B2] hover:text-white transition-colors"
      >
        Skip Intro
      </button>
    </div>
  );
};
