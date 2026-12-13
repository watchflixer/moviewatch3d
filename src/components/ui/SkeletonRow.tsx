import React from 'react';

export const SkeletonRow: React.FC<{ title?: string }> = ({ title }) => {
  return (
    <section className="space-y-4 px-4 sm:px-8 lg:px-12 py-4" aria-busy="true" aria-label={title || 'Loading titles'}>
      <div className="h-6 w-48 rounded-md af-skeleton" />
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="aspect-[3/4] rounded-xl af-skeleton" />
        ))}
      </div>
    </section>
  );
};
