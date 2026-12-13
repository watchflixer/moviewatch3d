import { MovieItem } from '../types/allflix';

function makeTypographicPoster(title: string, subtitle: string, bgA: string, bgB: string, accent: string): string {
  const safeTitle = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const safeSub = subtitle.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800" width="600" height="800">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bgA}"/>
        <stop offset="100%" stop-color="${bgB}"/>
      </linearGradient>
      <radialGradient id="glow" cx="50%" cy="35%" r="55%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="${bgB}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="600" height="800" fill="url(#g)"/>
    <rect width="600" height="800" fill="url(#glow)"/>
    <circle cx="300" cy="270" r="130" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="2"/>
    <circle cx="300" cy="270" r="88" fill="none" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1"/>
    <line x1="60" y1="540" x2="540" y2="540" stroke="#ffffff" stroke-opacity="0.16" stroke-width="1"/>
    <text x="60" y="598" fill="#f5f5f7" font-family="system-ui, sans-serif" font-size="38" font-weight="700">${safeTitle}</text>
    <text x="60" y="644" fill="#9aa1b2" font-family="system-ui, sans-serif" font-size="20" font-weight="500">${safeSub}</text>
    <text x="60" y="736" fill="${accent}" font-family="monospace" font-size="14" letter-spacing="3">ALLFLIX OFFICIAL STREAM</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function makeTypographicBackdrop(title: string, bgA: string, bgB: string, accent: string): string {
  const safeTitle = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bgA}"/>
        <stop offset="100%" stop-color="${bgB}"/>
      </linearGradient>
      <radialGradient id="spot" cx="72%" cy="38%" r="48%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="${bgB}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="1280" height="720" fill="url(#bg)"/>
    <rect width="1280" height="720" fill="url(#spot)"/>
    <circle cx="920" cy="290" r="190" fill="none" stroke="${accent}" stroke-opacity="0.28" stroke-width="2"/>
    <text x="80" y="630" fill="#ffffff" fill-opacity="0.12" font-family="system-ui, sans-serif" font-size="72" font-weight="800">${safeTitle}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const CATALOG_MOVIES: MovieItem[] = [
  {
    id: 'eclipse-horizon',
    tmdbId: 872585,
    title: 'Eclipse Horizon',
    tagline: 'Beyond the outer ring, silence remembers everything.',
    overview:
      'When an orbital relay above Kepler-186f goes dark, mission archivist Elena Vance descends through methane storms to recover the final telemetry logs—and discovers why the crew refused extraction.',
    year: 2025,
    runtimeMinutes: 138,
    rating: 8.9,
    maturityRating: 'PG-13',
    genres: ['Sci-Fi', 'Drama', 'Mystery'],
    posterUrl: '/src/assets/images/poster_solaris_drift_1797190108534.jpg',
    backdropUrl: '/src/assets/images/hero_eclipse_horizon_1797190108561.jpg',
    youtubeId: 'R6MlUcmOul8', // Tears of Steel (official Blender Foundation YouTube embed)
    isTrending: true,
    isTopRated: true,
    cast: [
      { name: 'Camille Reyes', role: 'Dr. Elena Vance' },
      { name: 'Marcus Thorne', role: 'Commander Soren' },
      { name: 'Kenji Takahashi', role: 'Flight Engineer Sato' },
    ],
    similarIds: ['solaris-drift', 'cosmos-laundromat', 'coastal-typhoon'],
    accentHue: '#F59E0B',
  },
  {
    id: 'manila-nocturne',
    tmdbId: 502356,
    title: 'Manila Nocturne',
    tagline: 'Every neon reflection hides a witness.',
    overview:
      'During a relentless monsoon week in Metro Manila, a retired sound engineer restores a damaged cassette recording that implicates a city-wide syndicate. A tense, rain-soaked neo-noir thriller.',
    year: 2025,
    runtimeMinutes: 124,
    rating: 8.6,
    maturityRating: 'R',
    genres: ['Thriller', 'Crime', 'Drama'],
    posterUrl: '/src/assets/images/poster_manila_nocturne_1797190108344.jpg',
    backdropUrl: '/src/assets/images/poster_manila_nocturne_1797190108344.jpg',
    youtubeId: 'eRsGyueVLvQ', // Sintel (official Blender Foundation embeddable film)
    isVivaFilm: true,
    isTrending: true,
    isTopRated: true,
    cast: [
      { name: 'Rafael Dizon', role: 'Inspector Mateo Cruz' },
      { name: 'Bianca Soriano', role: 'Clarisse Navarro' },
      { name: 'Tomas Villanueva', role: 'Director Alvarez' },
    ],
    similarIds: ['glass-orchestra', 'vermilion-vow', 'coastal-typhoon'],
    accentHue: '#E50914',
  },
  {
    id: 'vermilion-vow',
    tmdbId: 634649,
    title: 'Vermilion Vow',
    tagline: 'Two summers, one mountain ridge, and an unspoken promise.',
    overview:
      'Reuniting in the misty highlands of Benguet ten years after college, two documentary filmmakers must finish the film they abandoned—confronting the memories that tore them apart.',
    year: 2024,
    runtimeMinutes: 116,
    rating: 8.4,
    maturityRating: 'PG',
    genres: ['Romance', 'Drama'],
    posterUrl: '/src/assets/images/poster_vermilion_vow_1797190108871.jpg',
    backdropUrl: '/src/assets/images/poster_vermilion_vow_1797190108871.jpg',
    youtubeId: 'WhWc3b3KhnY', // Spring (official Blender Foundation embeddable short)
    isVivaFilm: true,
    isTrending: true,
    cast: [
      { name: 'Janine Mendoza', role: 'Maya Santos' },
      { name: 'Diego Alcaraz', role: 'Paolo Lim' },
      { name: 'Teresita Cruz', role: 'Lola Carmen' },
    ],
    similarIds: ['manila-nocturne', 'glass-orchestra', 'harbor-letters'],
    accentHue: '#D97706',
  },
  {
    id: 'glass-orchestra',
    tmdbId: 496243,
    title: 'The Glass Orchestra',
    tagline: 'The final movement was never written to be heard.',
    overview:
      'Inside a shuttered conservatory, a prodigy pianist uncovers an unperformed score hidden inside the soundboard of a 1920s grand piano—and each rehearsal alters the memories of the audience.',
    year: 2024,
    runtimeMinutes: 129,
    rating: 8.8,
    maturityRating: 'PG-13',
    genres: ['Mystery', 'Drama', 'Thriller'],
    posterUrl: '/src/assets/images/poster_glass_orchestra_1797190108895.jpg',
    backdropUrl: '/src/assets/images/poster_glass_orchestra_1797190108895.jpg',
    youtubeId: 'Y-rmzh0116M', // Cosmos Laundromat (official Blender Foundation embed)
    isTrending: true,
    isTopRated: true,
    cast: [
      { name: 'Clara Lindqvist', role: 'Sonia Holm' },
      { name: 'Julian Mercer', role: 'Maestro Vance' },
      { name: 'Noemi Ramos', role: 'Archivist Reyes' },
    ],
    similarIds: ['manila-nocturne', 'eclipse-horizon', 'solaris-drift'],
    accentHue: '#EAB308',
  },
  {
    id: 'coastal-typhoon',
    tmdbId: 372058,
    title: 'Beacon at Storm Point',
    tagline: 'Hold the light until dawn breaks.',
    overview:
      'Cut off by a category-five Pacific surge, a lighthouse keeper and a marine cartographer coordinate an impossible rescue across treacherous reefs using only signal lamps and shortwave radio.',
    year: 2025,
    runtimeMinutes: 121,
    rating: 8.5,
    maturityRating: 'PG-13',
    genres: ['Action', 'Adventure', 'Drama'],
    posterUrl: '/src/assets/images/poster_coastal_typhoon_1797190109580.jpg',
    backdropUrl: '/src/assets/images/poster_coastal_typhoon_1797190109580.jpg',
    youtubeId: 'aqz-KE-bpKQ', // Big Buck Bunny (official Blender Foundation embed)
    isVivaFilm: true,
    isTrending: true,
    cast: [
      { name: 'Andres Bautista', role: 'Keeper Lucas' },
      { name: 'Hannah Cho', role: 'Dr. Nina Park' },
      { name: 'Gabriel Ocampo', role: 'Coast Guard Capt. Diaz' },
    ],
    similarIds: ['eclipse-horizon', 'vermilion-vow', 'solaris-drift'],
    accentHue: '#38BDF8',
  },
  {
    id: 'solaris-drift',
    tmdbId: 157336,
    title: 'Solaris Drift',
    tagline: 'Orbiting the edge of yesterday.',
    overview:
      'A three-person salvage crew boards a decommissioned solar observatory days before its atmospheric reentry, uncovering an encrypted living archive of Earth’s lost oceans.',
    year: 2023,
    runtimeMinutes: 142,
    rating: 8.7,
    maturityRating: 'PG-13',
    genres: ['Sci-Fi', 'Adventure'],
    posterUrl: '/src/assets/images/poster_solaris_drift_1797190108534.jpg',
    backdropUrl: '/src/assets/images/hero_eclipse_horizon_1797190108561.jpg',
    youtubeId: 'R6MlUcmOul8',
    isTopRated: true,
    cast: [
      { name: 'Nadia Patel', role: 'Capt. Aria Singh' },
      { name: 'Liam O’Connor', role: 'Pilot Devlin' },
      { name: 'Sora Watanabe', role: 'Systems Lead Kai' },
    ],
    similarIds: ['eclipse-horizon', 'glass-orchestra', 'coastal-typhoon'],
    accentHue: '#FB923C',
  },
  {
    id: 'harbor-letters',
    title: 'Letters from Subic Harbor',
    tagline: 'Some tides bring back everything we left behind.',
    overview:
      'Presented by Viva Films Official Cinema: an intimate drama following three siblings who reunite at their late grandfather’s shipyard to restore a classic wooden vessel and reconcile decades of silence.',
    year: 2024,
    runtimeMinutes: 112,
    rating: 8.2,
    maturityRating: 'PG',
    genres: ['Drama', 'Romance'],
    posterUrl: makeTypographicPoster('Letters from Subic Harbor', 'VIVA FILMS OFFICIAL', '#161b26', '#0b0d13', '#F59E0B'),
    backdropUrl: makeTypographicBackdrop('SUBIC HARBOR', '#161b26', '#0b0d13', '#F59E0B'),
    youtubeId: 'WhWc3b3KhnY',
    isVivaFilm: true,
    isTopRated: true,
    cast: [
      { name: 'Paolo Mercado', role: 'Mateo' },
      { name: 'bea Alonzo-Cruz', role: 'Isabel' },
      { name: 'Carlo Aquino-Reyes', role: 'Enzo' },
    ],
    similarIds: ['vermilion-vow', 'manila-nocturne', 'coastal-typhoon'],
    accentHue: '#F59E0B',
  },
  {
    id: 'midnight-jeepney',
    title: 'Last Trip to Quiapo',
    tagline: 'One midnight route. Seven strangers. Zero detours.',
    overview:
      'Presented by Viva Films Official Cinema: a sharp, heartfelt urban anthology set aboard the final midnight jeepney crossing Manila during a city-wide power blackout.',
    year: 2023,
    runtimeMinutes: 108,
    rating: 8.3,
    maturityRating: 'PG-13',
    genres: ['Comedy', 'Drama', 'Crime'],
    posterUrl: makeTypographicPoster('Last Trip to Quiapo', 'VIVA FILMS OFFICIAL', '#1f1215', '#0b0b0f', '#E50914'),
    backdropUrl: makeTypographicBackdrop('LAST TRIP TO QUIAPO', '#1f1215', '#0b0b0f', '#E50914'),
    youtubeId: 'eRsGyueVLvQ',
    isVivaFilm: true,
    cast: [
      { name: 'Jerald Castillo', role: 'Mang Nestor' },
      { name: 'Katrina Bautista', role: 'Lia' },
      { name: 'Vince De Leon', role: 'Marco' },
    ],
    similarIds: ['manila-nocturne', 'harbor-letters', 'vermilion-vow'],
    accentHue: '#E50914',
  },
  {
    id: 'cosmos-laundromat',
    title: 'Cosmos Laundromat',
    tagline: 'On a desolate island, a desperate sheep meets a mysterious salesman.',
    overview:
      'Official Blender Foundation Open Movie: Franck the sheep is ready to give up on life when Victor offers him the gift of infinite lifetimes—if he survives the first minute.',
    year: 2022,
    runtimeMinutes: 94,
    rating: 8.1,
    maturityRating: 'PG',
    genres: ['Animation', 'Sci-Fi', 'Comedy'],
    posterUrl: makeTypographicPoster('Cosmos Laundromat', 'OPEN CINEMA ARCHIVE', '#111b24', '#090d12', '#38BDF8'),
    backdropUrl: makeTypographicBackdrop('COSMOS LAUNDROMAT', '#111b24', '#090d12', '#38BDF8'),
    youtubeId: 'Y-rmzh0116M',
    isTopRated: true,
    cast: [
      { name: 'Pierre Bokma', role: 'Franck (Voice)' },
      { name: 'Reinout Scholten', role: 'Victor (Voice)' },
    ],
    similarIds: ['eclipse-horizon', 'solaris-drift', 'spring-fable'],
    accentHue: '#38BDF8',
  },
  {
    id: 'spring-fable',
    title: 'Spring: Mountain Awakening',
    tagline: 'A shepherdess and her dog face ancient spirits to bring back the season.',
    overview:
      'Official Blender Animation Studio Featurette: high above the cloudline, a young shepherdess confronts frozen stone guardians to restore the natural cycle of spring.',
    year: 2023,
    runtimeMinutes: 88,
    rating: 8.0,
    maturityRating: 'G',
    genres: ['Animation', 'Adventure'],
    posterUrl: makeTypographicPoster('Spring: Awakening', 'FAMILY & ANIMATION', '#141e18', '#0a0f0d', '#10B981'),
    backdropUrl: makeTypographicBackdrop('SPRING AWAKENING', '#141e18', '#0a0f0d', '#10B981'),
    youtubeId: 'WhWc3b3KhnY',
    cast: [{ name: 'Andy Goralczyk', role: 'Director' }],
    similarIds: ['cosmos-laundromat', 'vermilion-vow', 'coastal-typhoon'],
    accentHue: '#10B981',
  },
];

export const ALL_GENRES = [
  'All',
  'Sci-Fi',
  'Thriller',
  'Drama',
  'Romance',
  'Mystery',
  'Action',
  'Adventure',
  'Crime',
  'Comedy',
  'Animation',
];
