import { LanguageCode } from '../types/allflix';

export interface Dictionary {
  brandName: string;
  navHome: string;
  navBrowse: string;
  navViva: string;
  navMyList: string;
  navWatchTogether: string;
  playNow: string;
  moreInfo: string;
  watchTogether: string;
  addToList: string;
  inMyList: string;
  searchPlaceholder: string;
  trendingNow: string;
  topRated: string;
  vivaFilmsRow: string;
  continueWatching: string;
  myListRow: string;
  becauseYouWatched: string;
  whosWatching: string;
  guestMode: string;
  signInGoogle: string;
  signOut: string;
  tmdbDisclaimer: string;
  hostingDisclaimer: string;
  roomLobbyTitle: string;
  createRoom: string;
  joinByCode: string;
  publicRooms: string;
  selectSeatPrompt: string;
  lightsOn: string;
  lightsDim: string;
  lightsCinema: string;
  lightsOff: string;
  thanksForWatching: string;
}

export const MESSAGES: Record<LanguageCode, Dictionary> = {
  en: {
    brandName: 'WatchFlixer',
    navHome: 'Home',
    navBrowse: 'Browse',
    navViva: 'Viva Films',
    navMyList: 'My List',
    navWatchTogether: 'Watch Together',
    playNow: 'Play Now',
    moreInfo: 'More Info',
    watchTogether: 'Watch Together',
    addToList: 'Add to My List',
    inMyList: 'In My List',
    searchPlaceholder: 'Search titles, genres, or cast...',
    trendingNow: 'Trending Now',
    topRated: 'Top Rated Cinema',
    vivaFilmsRow: 'Viva Films Official',
    continueWatching: 'Continue Watching',
    myListRow: 'My List',
    becauseYouWatched: 'Because You Watched Eclipse Horizon',
    whosWatching: "Who's watching?",
    guestMode: 'Continue as Guest',
    signInGoogle: 'Sign in with Google',
    signOut: 'Sign Out',
    tmdbDisclaimer: 'This product uses the TMDB API but is not endorsed or certified by TMDB.',
    hostingDisclaimer:
      'WatchFlixer does not host any video files. All streams play via legal .m3u8 FAST channels, Public Domain archives, and official YouTube embeds.',
    roomLobbyTitle: 'Watch Together Cinema Lobby',
    createRoom: 'Create Room',
    joinByCode: 'Join with Code',
    publicRooms: 'Live Public Theaters',
    selectSeatPrompt: 'Click any open seat in the 3D cinema to take your spot',
    lightsOn: 'Lights On',
    lightsDim: 'Dim',
    lightsCinema: 'Cinema',
    lightsOff: 'Off',
    thanksForWatching: 'Thanks for watching together',
  },
  fil: {
    brandName: 'WatchFlixer',
    navHome: 'Tahanan',
    navBrowse: 'Tuklasin',
    navViva: 'Viva Films',
    navMyList: 'Aking Listahan',
    navWatchTogether: 'Sabay Manood',
    playNow: 'Panoorin',
    moreInfo: 'Impormasyon',
    watchTogether: 'Sabay Manood',
    addToList: 'Idagdag sa Listahan',
    inMyList: 'Nasa Listahan',
    searchPlaceholder: 'Maghanap ng pelikula, genre, o artista...',
    trendingNow: 'Sikat Ngayon',
    topRated: 'Pinakamataas ang Marka',
    vivaFilmsRow: 'Opisyal na Viva Films',
    continueWatching: 'Ipagpatuloy ang Panonood',
    myListRow: 'Aking Listahan',
    becauseYouWatched: 'Dahil Pinanood Mo ang Eclipse Horizon',
    whosWatching: 'Sino ang nanonood?',
    guestMode: 'Magpatuloy bilang Bisita',
    signInGoogle: 'Mag-sign in gamit ang Google',
    signOut: 'Mag-sign Out',
    tmdbDisclaimer: 'Gumagamit ang produktong ito ng TMDB API ngunit hindi sertipikado ng TMDB.',
    hostingDisclaimer:
      'Hindi nagho-host ang WatchFlixer ng anumang video files. Lahat ay mula sa legal na .m3u8 FAST channels, Public Domain archives, at opisyal na YouTube embed.',
    roomLobbyTitle: 'Sinehan para sa Sabayang Panonood',
    createRoom: 'Gumawa ng Kwarto',
    joinByCode: 'Sumali gamit ang Code',
    publicRooms: 'Mga Bukas na Sinehan',
    selectSeatPrompt: 'Pumili ng bakanteng upuan sa 3D na sinehan',
    lightsOn: 'Maliwanag',
    lightsDim: 'Malabo',
    lightsCinema: 'Sinehan',
    lightsOff: 'Patay',
    thanksForWatching: 'Salamat sa sabayang panonood',
  },
};

export function getDictionary(lang: LanguageCode): Dictionary {
  return MESSAGES[lang] ?? MESSAGES.en;
}
