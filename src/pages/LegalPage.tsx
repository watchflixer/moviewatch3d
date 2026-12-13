import React from 'react';

export const LegalPage: React.FC = () => {
  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-8 py-10 space-y-10">
      <div className="space-y-2">
        <h1 className="font-display text-3xl sm:text-4xl font-bold">Legal, Terms &amp; Attribution</h1>
        <p className="text-sm text-[var(--af-text-muted)]">
          WatchFlixer operates strictly with legal metadata APIs and authorized embedded video playback.
        </p>
      </div>

      <section id="about" className="rounded-2xl bg-[var(--af-surface)] border border-[var(--af-border)] p-6 sm:p-8 space-y-3">
        <h2 className="font-display text-xl font-bold">Content &amp; Streaming Disclaimer</h2>
        <p className="text-sm text-[var(--af-text-muted)] leading-relaxed">
          WatchFlixer does not host any video files. All trailers, open-cinema films, and official Viva Films titles are streamed directly through the official YouTube IFrame Player API from verified rights-holder uploads. If a rights holder disables embedding, WatchFlixer provides a direct link to watch on YouTube.
        </p>
      </section>

      <section id="attribution" className="rounded-2xl bg-[var(--af-surface)] border border-[var(--af-border)] p-6 sm:p-8 space-y-4">
        <h2 className="font-display text-xl font-bold">TMDB &amp; YouTube API Attribution</h2>
        <p className="text-sm text-[var(--af-text-muted)] leading-relaxed">
          This product uses the TMDB API but is not endorsed or certified by TMDB. Poster imagery and metadata retrieved from TMDB remain the property of their respective copyright owners.
        </p>
        <p className="text-sm text-[var(--af-text-muted)] leading-relaxed">
          Video playback uses the official YouTube IFrame Player API in compliance with the YouTube API Services Terms of Service—no ads are stripped, no streams are downloaded, and player branding remains intact.
        </p>
      </section>

      <section id="privacy" className="rounded-2xl bg-[var(--af-surface)] border border-[var(--af-border)] p-6 sm:p-8 space-y-3">
        <h2 className="font-display text-xl font-bold">Privacy &amp; Safety</h2>
        <p className="text-sm text-[var(--af-text-muted)] leading-relaxed">
          WatchFlixer runs an ad-free, tracker-free experience. Authenticated user profiles, My List bookmarks, and playback progress are stored privately per user in Firebase Firestore under owner-only access rules. Watch Together chat is sanitized against XSS, filtered for profanity, and supports per-user blocking and abuse reporting.
        </p>
      </section>
    </main>
  );
};
