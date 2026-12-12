import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Search,
  Bookmark,
  Sparkles,
  Play,
  Plus,
  Check,
  X,
  LogIn,
  UserPlus,
  LogOut,
  Film,
  Tv,
  Leaf,
  Star,
  Clock3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Flame,
  ListChecks,
  PenLine,
} from 'lucide-react';

type MediaType = 'movie' | 'tv';
type Media = {
  id: number;
  title?: string;
  name?: string;
  poster_path: string | null;
  backdrop_path?: string | null;
  overview?: string;
  tagline?: string;
  release_date?: string;
  first_air_date?: string;
  media_type?: MediaType | 'person';
  vote_average?: number;
  genre_ids?: number[];
  genres?: Genre[];
  runtime?: number;
  episode_run_time?: number[];
  number_of_seasons?: number;
  number_of_episodes?: number;
  status?: string;
};
type User = { id: string; name: string; email: string };
type Genre = { id: number; name: string };
type WatchItem = {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  posterPath?: string | null;
  releaseDate?: string | null;
  watched?: boolean;
};
type Review = { tmdbId: number; mediaType: MediaType; rating: number; body?: string | null };
type CommunityReview = { id: string; name: string; rating: number; body?: string | null; updatedAt: string; mine: boolean };
type Community = { average: number | null; count: number; reviews: CommunityReview[] };
type Summary = Record<string, { average: number | null; count: number }>;
type TrailerVideo = {
  key: string;
  site: string;
  type: string;
  official?: boolean;
};
type ApiError = { error?: string };
type TmdbDetails = Media & { videos?: TrailerVideo[] };

const API = '/api';
const image = (path?: string | null, size = 'w500') =>
  path ? `https://image.tmdb.org/t/p/${size}${path}` : '';
const titleOf = (media: Media) => media.title || media.name || 'Untitled';
const mediaTypeOf = (media: Media): MediaType =>
  media.media_type === 'tv' || (!media.title && !!media.name) ? 'tv' : 'movie';

async function readJson<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = (data as ApiError)?.error;
    throw new Error(error || `Request failed (${response.status}).`);
  }
  return data as T;
}

function MiniRating({ value, label }: { value: number; label?: string }) {
  return <span className="mini-stars" role="img" aria-label={label ?? `You rated this ${value} out of 5`}>
    {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={11} fill={n <= value ? 'currentColor' : 'none'} />)}
  </span>;
}

export default function App() {
  const [type, setType] = useState<MediaType>('movie');
  const [items, setItems] = useState<Media[]>([]);
  const [recs, setRecs] = useState<Media[]>([]);
  const [recReason, setRecReason] = useState('');
  const recRef = useRef<HTMLDivElement>(null);
  const [trending, setTrending] = useState<Media[]>([]);
  const trendingRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [genres, setGenres] = useState<Genre[]>([]);
  const [genre, setGenre] = useState('');
  const [search, setSearch] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [watchlist, setWatchlist] = useState<WatchItem[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [pendingSave, setPendingSave] = useState<Media | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [watchlistLoading, setWatchlistLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<Media | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [trailer, setTrailer] = useState('');
  const [trailerUnavailable, setTrailerUnavailable] = useState(false);
  const [showWatchlist, setShowWatchlist] = useState(false);
  const [watchFilter, setWatchFilter] = useState<'all' | 'todo' | 'watched'>('all');
  const [savingKey, setSavingKey] = useState('');
  const [reviews, setReviews] = useState<Review[]>([]);
  const [draftRating, setDraftRating] = useState(0);
  const [draftBody, setDraftBody] = useState('');
  const [reviewSaving, setReviewSaving] = useState(false);
  const [community, setCommunity] = useState<Community | null>(null);
  const [communityLoading, setCommunityLoading] = useState(false);
  const [summary, setSummary] = useState<Summary>({});
  const detailsRequestId = useRef(0);

  const loadWatchlist = async () => {
    setWatchlistLoading(true);
    try {
      const response = await fetch(`${API}/watchlist`, { credentials: 'include' });
      const data = await readJson<{ items: WatchItem[] }>(response);
      const list = Array.isArray(data.items) ? data.items : [];
      setWatchlist(list);
      void loadSummary(list.map((entry) => ({ id: entry.tmdbId, type: entry.mediaType })));
      return list;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not load your watchlist.');
      return [];
    } finally {
      setWatchlistLoading(false);
    }
  };

  const loadSummary = async (list: { id: number; type: MediaType }[]) => {
    const keys = list.slice(0, 40).map((entry) => `${entry.type}:${entry.id}`);
    if (!keys.length) return;
    try {
      const response = await fetch(`${API}/reviews/summary?items=${encodeURIComponent(keys.join(','))}`);
      const data = await readJson<{ summary: Summary }>(response);
      setSummary((current) => ({ ...current, ...data.summary }));
    } catch {
      // Community scores are optional, so cards still render without them.
    }
  };

  const loadCommunity = async (media: Media) => {
    setCommunityLoading(true);
    try {
      const response = await fetch(`${API}/reviews/${mediaTypeOf(media)}/${media.id}`, { credentials: 'include' });
      const data = await readJson<Community>(response);
      setCommunity(data);
    } catch {
      setCommunity(null);
    } finally {
      setCommunityLoading(false);
    }
  };

  const loadRecommendations = async () => {
    try {
      const response = await fetch(`${API}/recommendations`, { credentials: 'include' });
      const data = await readJson<{ results: Media[]; reason?: string }>(response);
      setRecs(Array.isArray(data.results) ? data.results : []);
      setRecReason(data.reason || '');
    } catch {
      setRecs([]);
      setRecReason('');
    }
  };

  const loadReviews = async () => {
    try {
      const response = await fetch(`${API}/reviews`, { credentials: 'include' });
      const data = await readJson<{ reviews: Review[] }>(response);
      setReviews(Array.isArray(data.reviews) ? data.reviews : []);
    } catch {
      setReviews([]);
    }
  };

  const persistWatchlistItem = async (media: Media) => {
    const mediaType = mediaTypeOf(media);
    const key = `${mediaType}-${media.id}`;
    setSavingKey(key);
    try {
      const response = await fetch(`${API}/watchlist`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tmdbId: media.id,
          mediaType,
          title: titleOf(media),
          posterPath: media.poster_path,
          releaseDate: media.release_date || media.first_air_date || null,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 409) {
        await loadWatchlist();
        setMessage('This title is already in your watchlist.');
        return;
      }
      if (!response.ok) throw new Error((data as ApiError).error || 'Could not save this title.');
      await loadWatchlist();
      setMessage('Added to your watchlist.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save this title.');
    } finally {
      setSavingKey('');
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    const loadTitles = async () => {
      setLoading(true);
      try {
        const url = activeSearch
          ? `${API}/tmdb/search?query=${encodeURIComponent(activeSearch)}&page=${page}`
          : `${API}/tmdb/discover/${type}?page=${page}${genre ? `&with_genres=${encodeURIComponent(genre)}` : ''}`;
        const response = await fetch(url, { signal: controller.signal });
        const data = await readJson<{ results: Media[]; total_pages?: number }>(response);
        setTotalPages(Math.max(1, Math.min(500, data.total_pages || 1)));
        const results = Array.isArray(data.results) ? data.results : [];
        const visible = results.filter((media) => media.media_type !== 'person' && (media.poster_path || media.backdrop_path));
        setItems(visible);
        void loadSummary(visible.slice(0, 20).map((media) => ({ id: media.id, type: mediaTypeOf(media) })));
      } catch (error) {
        if (controller.signal.aborted) return;
        setItems([]);
        setMessage(error instanceof Error ? error.message : 'Could not load titles.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void loadTitles();
    return () => controller.abort();
  }, [type, genre, activeSearch, page]);

  useEffect(() => {
    const controller = new AbortController();
    const loadTrending = async () => {
      try {
        const response = await fetch(`${API}/tmdb/trending/all`, { signal: controller.signal });
        const data = await readJson<{ results: Media[] }>(response);
        const results = Array.isArray(data.results) ? data.results : [];
        setTrending(results.filter((media) => media.media_type !== 'person' && media.poster_path));
      } catch {
        // The trending shelf is optional, so the page still works without it.
      }
    };
    void loadTrending();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const loadGenres = async () => {
      try {
        const response = await fetch(`${API}/tmdb/genres/${type}`, { signal: controller.signal });
        const data = await readJson<{ genres: Genre[] }>(response);
        setGenres(Array.isArray(data.genres) ? data.genres : []);
      } catch {
        if (!controller.signal.aborted) setGenres([]);
      }
    };
    void loadGenres();
    return () => controller.abort();
  }, [type]);

  useEffect(() => {
    let cancelled = false;
    const restoreSession = async () => {
      try {
        const response = await fetch(`${API}/auth/me`, { credentials: 'include' });
        if (!response.ok) return;
        const data = await readJson<{ user: User }>(response);
        if (!cancelled && data.user) {
          setUser(data.user);
          await loadWatchlist();
          await loadReviews();
          void loadRecommendations();
        }
      } catch {
        // An unauthenticated visitor is expected to receive a 401 here.
      }
    };
    void restoreSession();
    return () => { cancelled = true; };
    // Session restoration runs once when the application starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelected(null);
        setAuthOpen(false);
        setPendingSave(null);
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, []);

  const submitAuth = async (event: FormEvent) => {
    event.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const endpoint = authMode === 'login' ? 'login' : 'register';
      const body = authMode === 'login'
        ? { email: authEmail, password: authPassword }
        : { name: authName, email: authEmail, password: authPassword };
      const response = await fetch(`${API}/auth/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      const data = await readJson<{ user: User }>(response);
      const itemToSave = pendingSave;
      setUser(data.user);
      setAuthOpen(false);
      setAuthPassword('');
      setPendingSave(null);
      await loadWatchlist();
      await loadReviews();
      void loadRecommendations();
      if (itemToSave) await persistWatchlistItem(itemToSave);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const openAuth = (mode: 'login' | 'register' = 'login') => {
    setAuthMode(mode);
    setAuthError('');
    setAuthOpen(true);
  };

  const closeAuth = () => {
    setAuthOpen(false);
    setAuthError('');
    setPendingSave(null);
  };

  const logout = async () => {
    try {
      await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include' });
    } catch {
      // Clear the local session view even if the API is temporarily unavailable.
    } finally {
      setUser(null);
      setWatchlist([]);
      setWatchFilter('all');
      setReviews([]);
      setRecs([]);
      setRecReason('');
      setShowWatchlist(false);
      setMessage('You have signed out.');
    }
  };

  const reviewFor = (media: Media) =>
    reviews.find((item) => item.tmdbId === media.id && item.mediaType === mediaTypeOf(media));

  useEffect(() => {
    if (!selected) return;
    const existing = reviews.find((item) => item.tmdbId === selected.id && item.mediaType === mediaTypeOf(selected));
    setDraftRating(existing?.rating ?? 0);
    setDraftBody(existing?.body ?? '');
    // Reset the draft only when a different title is opened or saved reviews change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, reviews]);

  const saveReview = async (media: Media) => {
    if (!user) {
      setSelected(null);
      openAuth('login');
      setAuthError('Sign in or create an account to rate this title.');
      return;
    }
    if (draftRating < 1) {
      setMessage('Choose a star rating first.');
      return;
    }
    setReviewSaving(true);
    try {
      const response = await fetch(`${API}/reviews/${mediaTypeOf(media)}/${media.id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: draftRating, body: draftBody.trim() || null }),
      });
      await readJson<{ review: Review }>(response);
      await loadReviews();
      await loadCommunity(media);
      void loadRecommendations();
      void loadSummary([{ id: media.id, type: mediaTypeOf(media) }]);
      setMessage('Your rating and comment have been saved.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save your rating.');
    } finally {
      setReviewSaving(false);
    }
  };

  const removeReview = async (media: Media) => {
    setReviewSaving(true);
    try {
      const response = await fetch(`${API}/reviews/${mediaTypeOf(media)}/${media.id}`, { method: 'DELETE', credentials: 'include' });
      await readJson<{ removed: boolean }>(response);
      await loadReviews();
      await loadCommunity(media);
      void loadRecommendations();
      void loadSummary([{ id: media.id, type: mediaTypeOf(media) }]);
      setMessage('Your rating has been removed.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not remove your rating.');
    } finally {
      setReviewSaving(false);
    }
  };

  const visibleWatchlist = watchlist.filter((entry) => watchFilter === 'all' || (watchFilter === 'watched' ? !!entry.watched : !entry.watched));

  const isSaved = (media: Media) =>
    watchlist.some((item) => item.tmdbId === media.id && item.mediaType === mediaTypeOf(media));

  const addToWatchlist = async (media: Media) => {
    if (!user) {
      setPendingSave(media);
      setSelected(null);
      openAuth('login');
      setAuthError('Sign in or create an account to save this title.');
      return;
    }
    await persistWatchlistItem(media);
  };

  const toggleWatched = async (item: WatchItem) => {
    const next = !item.watched;
    setWatchlist((current) => current.map((entry) => entry.tmdbId === item.tmdbId && entry.mediaType === item.mediaType ? { ...entry, watched: next } : entry));
    try {
      const response = await fetch(`${API}/watchlist/${item.mediaType}/${item.tmdbId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ watched: next }),
      });
      await readJson<{ watched: boolean }>(response);
      setMessage(next ? 'Marked as watched.' : 'Moved back to your to-watch list.');
    } catch (error) {
      await loadWatchlist();
      setMessage(error instanceof Error ? error.message : 'Could not update this title.');
    }
  };

  const removeFromWatchlist = async (item: WatchItem) => {
    try {
      const response = await fetch(`${API}/watchlist/${item.mediaType}/${item.tmdbId}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      await readJson<{ removed: boolean }>(response);
      await loadWatchlist();
      setMessage('Removed from your watchlist.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not remove this title.');
    }
  };

  const openDetails = async (media: Media) => {
    const requestId = ++detailsRequestId.current;
    setSelected(media);
    setDetailsLoading(true);
    setDetailsError('');
    setTrailer('');
    setTrailerUnavailable(false);
    setCommunity(null);
    void loadCommunity(media);
    try {
      const response = await fetch(`${API}/tmdb/${mediaTypeOf(media)}/${media.id}`);
      const details = await readJson<TmdbDetails>(response);
      if (detailsRequestId.current !== requestId) return;
      setSelected((current) => current && current.id === media.id
        ? { ...current, ...details, media_type: mediaTypeOf(media) }
        : current);
      const videos = Array.isArray(details.videos) ? details.videos : [];
      const video = videos.find((item) => item.site === 'YouTube' && item.type === 'Trailer' && item.official)
        || videos.find((item) => item.site === 'YouTube' && item.type === 'Trailer')
        || videos.find((item) => item.site === 'YouTube' && item.type === 'Teaser');
      if (video?.key) {
        setTrailer(`https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.key)}?rel=0&playsinline=1`);
      } else {
        setTrailerUnavailable(true);
      }
    } catch (error) {
      if (detailsRequestId.current === requestId) {
        setDetailsError(error instanceof Error ? error.message : 'Could not load title details.');
        setTrailerUnavailable(true);
      }
    } finally {
      if (detailsRequestId.current === requestId) setDetailsLoading(false);
    }
  };

  const closeDetails = () => {
    detailsRequestId.current += 1;
    setSelected(null);
    setDetailsLoading(false);
  };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    setGenre('');
    setPage(1);
    setActiveSearch(search.trim());
  };

  const scrollRecs = (direction: number) =>
    recRef.current?.scrollBy({ left: direction * 620, behavior: 'smooth' });

  const scrollTrending = (direction: number) =>
    trendingRef.current?.scrollBy({ left: direction * 620, behavior: 'smooth' });

  const goToPage = (next: number) => {
    setPage(Math.max(1, Math.min(totalPages, next)));
    document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const selectGenre = (nextGenre: string) => {
    setGenre(nextGenre);
    setPage(1);
    setActiveSearch('');
    setSearch('');
  };

  const changeMediaType = (nextType: MediaType) => {
    setType(nextType);
    setPage(1);
    setGenre('');
    setActiveSearch('');
    setSearch('');
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="JetBloom home">
          <span className="brand-mark"><Leaf size={20} /></span>
          <span>jet<span>bloom</span></span>
        </a>
        <nav aria-label="Main navigation">
          <button className={!showWatchlist ? 'nav-active' : ''} onClick={() => setShowWatchlist(false)}>Discover</button>
          <button className={showWatchlist ? 'nav-active' : ''} onClick={() => { setShowWatchlist(true); if (user) void loadWatchlist(); }}>My watchlist</button>
        </nav>
        <div className="top-actions">
          {user ? <>
            <span className="user-greeting">Hi, {user.name.split(' ')[0]}</span>
            <button className="icon-button" onClick={() => void logout()} title="Sign out" aria-label="Sign out"><LogOut size={18} /></button>
          </> : <>
            <button className="sign-up" onClick={() => openAuth('register')}><UserPlus size={16} /> Sign up</button>
            <button className="sign-in" onClick={() => openAuth('login')}><LogIn size={16} /> Sign in</button>
          </>}
        </div>
      </header>

      <main id="top">
        {!showWatchlist ? <>
          <section className="hero">
            <div className="hero-content">
              <div className="eyebrow"><Sparkles size={14} /> YOUR NEXT STORY STARTS HERE</div>
              <h1>Find your next<br /><em>favourite story.</em></h1>
              <p>Watch trailers, rate what you have seen, and keep a watchlist that is truly yours. Everything you need to pick tonight&apos;s film, in one calm place.</p>
              <form className="search-bar" onSubmit={submitSearch}>
                <Search size={19} />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search movies, TV shows..." aria-label="Search movies and TV shows" />
                <button type="submit">Search</button>
              </form>
              {genres.length > 0 && <div className="quick-genres">
                <span>Popular:</span>
                {genres.slice(0, 6).map((item) => <button key={item.id} onClick={() => { selectGenre(String(item.id)); document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>{item.name}</button>)}
              </div>}
              <div className="hero-cta">
                {!user && <button className="primary-button big" onClick={() => openAuth('register')}>Create free account <ChevronRight size={16} /></button>}
                {trending.length > 0 && <a className="ghost-link" href="#trending"><Flame size={15} /> See what&apos;s trending</a>}
              </div>
              <div className="hero-proof">
                <span><Play size={15} /> Official trailers</span>
                <span><Bookmark size={15} /> Personal watchlist</span>
                <span><Star size={15} /> Community ratings</span>
              </div>
            </div>
            {trending.length >= 9 && <div className="poster-wall" aria-hidden="true">
              {[0, 1, 2].map((column) => {
                const posters = trending.slice(0, 18).filter((_, index) => index % 3 === column);
                return <div className={`wall-col col-${column}`} key={column}>
                  <div className="wall-track">
                    {[...posters, ...posters].map((media, index) => <img key={`${media.id}-${index}`} src={image(media.poster_path, 'w342')} alt="" loading="lazy" />)}
                  </div>
                </div>;
              })}
            </div>}
          </section>

          {trending.length > 0 && <section className="trending-section" id="trending">
            <div className="section-heading">
              <div><div className="eyebrow muted"><Flame size={13} /> TRENDING THIS WEEK</div><h2>Top 10 right now</h2></div>
              <div className="scroll-buttons">
                <button onClick={() => scrollTrending(-1)} aria-label="Scroll trending left"><ChevronLeft size={18} /></button>
                <button onClick={() => scrollTrending(1)} aria-label="Scroll trending right"><ChevronRight size={18} /></button>
              </div>
            </div>
            <div className="top-row" ref={trendingRef}>
              {trending.slice(0, 10).map((media, index) => <button className="top-card" key={`${mediaTypeOf(media)}-${media.id}`} onClick={() => void openDetails(media)} aria-label={`Number ${index + 1}: ${titleOf(media)}`}>
                <span className="rank" aria-hidden="true">{index + 1}</span>
                <img src={image(media.poster_path, 'w342')} alt={`${titleOf(media)} poster`} loading="lazy" />
              </button>)}
            </div>
          </section>}

          {user && (recs.length > 0 ? <section className="rec-section" id="for-you">
            <div className="section-heading">
              <div><div className="eyebrow muted"><Sparkles size={13} /> MADE FOR YOU</div><h2>Recommended for you</h2><p className="section-sub">Based on the titles you rated 4 or 5 stars.</p></div>
              <div className="scroll-buttons">
                <button onClick={() => scrollRecs(-1)} aria-label="Scroll recommendations left"><ChevronLeft size={18} /></button>
                <button onClick={() => scrollRecs(1)} aria-label="Scroll recommendations right"><ChevronRight size={18} /></button>
              </div>
            </div>
            <div className="rec-row" ref={recRef}>
              {recs.map((media, index) => {
                const key = `${mediaTypeOf(media)}-${media.id}`;
                const saved = isSaved(media);
                return <article className="movie-card rec-card" key={key} style={{ ['--i' as string]: index } as React.CSSProperties}>
                  <button className="poster-button" onClick={() => void openDetails(media)} aria-label={`View details for ${titleOf(media)}`}>
                    {media.poster_path ? <img src={image(media.poster_path)} alt={`${titleOf(media)} poster`} loading="lazy" /> : <span className="poster-placeholder"><Film size={30} /></span>}
                    <span className="poster-overlay"><Play size={30} fill="currentColor" /> View details</span>
                  </button>
                  <div className="movie-info">
                    <div>
                      <h3>{titleOf(media)}</h3>
                      <p>{(media.release_date || media.first_air_date || '').slice(0, 4) || 'TBA'} <span>·</span> {mediaTypeOf(media) === 'movie' ? 'Movie' : 'TV series'}</p>
                      {media.vote_average ? <div className="rating-row"><span className="score" title="Audience score out of 5"><Star size={11} fill="currentColor" /> {(media.vote_average / 2).toFixed(1)}</span></div> : null}
                    </div>
                    <button className={saved ? 'save-button saved' : 'save-button'} onClick={() => void addToWatchlist(media)} title={saved ? 'Already saved' : 'Add to watchlist'} aria-label={saved ? `${titleOf(media)} is saved` : `Add ${titleOf(media)} to watchlist`} disabled={savingKey === key}>
                      {saved ? <Check size={17} /> : <Plus size={17} />}
                    </button>
                  </div>
                </article>;
              })}
            </div>
          </section> : recReason === 'no-ratings' ? <section className="rec-section">
            <div className="rec-prompt">
              <div><h3>Get picks made for you</h3><p>Rate a few titles 4 or 5 stars and JetBloom will suggest what to watch next.</p></div>
              <button className="primary-button" onClick={() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Browse titles <ChevronRight size={16} /></button>
            </div>
          </section> : null)}

          <section className="features-section">
            <div className="feature-card"><span className="feature-icon"><Play size={20} /></span><h3>Trailers in one tap</h3><p>Open any title and watch its official trailer without leaving the page.</p></div>
            <div className="feature-card"><span className="feature-icon"><ListChecks size={20} /></span><h3>Track what you watch</h3><p>Save titles, tick them off when you finish, and see what is still waiting.</p></div>
            <div className="feature-card"><span className="feature-icon"><PenLine size={20} /></span><h3>Rate and share your thoughts</h3><p>Give stars and leave a comment, so others and future you know exactly what you thought.</p></div>
          </section>

          <section className="catalog-section" id="catalog">
            <div className="section-heading">
              <div><div className="eyebrow muted">CURATED FOR YOUR NEXT NIGHT IN</div><h2>Explore the collection</h2></div>
              <div className="type-switch">
                <button className={type === 'movie' ? 'selected' : ''} onClick={() => changeMediaType('movie')}><Film size={15} /> Movies</button>
                <button className={type === 'tv' ? 'selected' : ''} onClick={() => changeMediaType('tv')}><Tv size={15} /> TV Shows</button>
              </div>
            </div>
            <div className="filter-row">
              <div className="genre-list">
                <button className={!genre ? 'genre active' : 'genre'} onClick={() => selectGenre('')}>All genres</button>
                {genres.map((item) => <button key={item.id} className={genre === String(item.id) ? 'genre active' : 'genre'} onClick={() => selectGenre(String(item.id))}>{item.name}</button>)}
              </div>
              {activeSearch && <button className="clear-search" onClick={() => { setPage(1); setActiveSearch(''); setSearch(''); }}><X size={14} /> Clear search: {activeSearch}</button>}
            </div>

            {loading ? <div className="loading-grid">{Array.from({ length: 8 }).map((_, index) => <div className="skeleton" key={index} />)}</div>
              : items.length ? <div className="movie-grid">
                {items.slice(0, 20).map((media, index) => {
                  const saved = isSaved(media);
                  const key = `${mediaTypeOf(media)}-${media.id}`;
                  const mine = reviewFor(media);
                  return <article className="movie-card" key={key} style={{ ['--i' as string]: index } as React.CSSProperties}>
                    <button className="poster-button" onClick={() => void openDetails(media)} aria-label={`View details for ${titleOf(media)}`}>
                      {media.poster_path ? <img src={image(media.poster_path)} alt={`${titleOf(media)} poster`} loading="lazy" /> : <span className="poster-placeholder"><Film size={30} /></span>}
                      <span className="poster-overlay"><Play size={30} fill="currentColor" /> View details</span>
                    </button>
                    <div className="movie-info">
                      <div>
                        <h3>{titleOf(media)}</h3>
                        <p>{(media.release_date || media.first_air_date || '').slice(0, 4) || 'Release date TBA'} <span>·</span> {mediaTypeOf(media) === 'movie' ? 'Movie' : 'TV series'}</p>
                        <div className="rating-row">
                          {media.vote_average ? <span className="score" title="Audience score out of 5"><Star size={11} fill="currentColor" /> {(media.vote_average / 2).toFixed(1)}</span> : null}
                          {summary[key]?.count ? <span className="community" title={`${summary[key].count} JetBloom rating${summary[key].count > 1 ? 's' : ''}`}>JetBloom {summary[key].average?.toFixed(1)} <small>({summary[key].count})</small></span> : null}
                          {mine ? <MiniRating value={mine.rating} /> : null}
                        </div>
                      </div>
                      <button className={saved ? 'save-button saved' : 'save-button'} onClick={() => void addToWatchlist(media)} title={saved ? 'Already saved' : 'Add to watchlist'} aria-label={saved ? `${titleOf(media)} is saved` : `Add ${titleOf(media)} to watchlist`} disabled={savingKey === key}>
                        {saved ? <Check size={17} /> : <Plus size={17} />}
                      </button>
                    </div>
                  </article>;
                })}
              </div> : <div className="empty-state"><Film size={30} /><h3>No titles found</h3><p>Try another search or genre.</p></div>}
            {!loading && items.length > 0 && totalPages > 1 && <nav className="pager" aria-label="Pagination">
              <button className="pager-button" onClick={() => goToPage(page - 1)} disabled={page <= 1}><ChevronLeft size={16} /> Previous</button>
              <span className="pager-count">Page {page} of {totalPages}</span>
              <button className="pager-button next" onClick={() => goToPage(page + 1)} disabled={page >= totalPages}>Next page <ChevronRight size={16} /></button>
            </nav>}
          </section>
          {!user && <section className="cta-band">
            <div><h2>Ready to build your watchlist?</h2><p>Create a free account in seconds and keep every story you care about in one place.</p></div>
            <button className="primary-button big" onClick={() => openAuth('register')}>Create free account <ChevronRight size={16} /></button>
          </section>}
        </> : <section className="watchlist-page">
          <div className="eyebrow muted">YOUR PERSONAL COLLECTION</div>
          <h1>My <em>watchlist.</em></h1>
          <p className="page-intro">All the stories you want to come back to, in one place.</p>
          {user && watchlist.length > 0 && <div className="watch-tabs" role="tablist" aria-label="Filter your watchlist">
            {([['all', 'All', watchlist.length], ['todo', 'To watch', watchlist.filter((entry) => !entry.watched).length], ['watched', 'Watched', watchlist.filter((entry) => entry.watched).length]] as const).map(([value, label, count]) => <button key={value} role="tab" aria-selected={watchFilter === value} className={watchFilter === value ? 'watch-tab active' : 'watch-tab'} onClick={() => setWatchFilter(value)}>{label} <span>{count}</span></button>)}
          </div>}
          {!user ? <div className="empty-state"><Bookmark size={32} /><h3>Your watchlist starts here</h3><p>Sign in to save films and series you want to watch.</p><button className="primary-button" onClick={() => openAuth('register')}>Create your account</button></div>
            : watchlistLoading ? <div className="loading-grid">{Array.from({ length: 4 }).map((_, index) => <div className="skeleton" key={index} />)}</div>
              : watchlist.length ? (visibleWatchlist.length ? <div className="movie-grid">
                {visibleWatchlist.map((item, index) => {
                  const media: Media = { id: item.tmdbId, media_type: item.mediaType, title: item.title, poster_path: item.posterPath || null, release_date: item.releaseDate || undefined };
                  const mine = reviewFor(media);
                  return <article className="movie-card" key={`${item.mediaType}-${item.tmdbId}`} style={{ ['--i' as string]: index } as React.CSSProperties}>
                    <button className="poster-button" onClick={() => void openDetails(media)} aria-label={`View details for ${item.title}`}>
                      {item.posterPath ? <img src={image(item.posterPath)} alt={`${item.title} poster`} loading="lazy" /> : <span className="poster-placeholder"><Film size={30} /></span>}
                      {item.watched && <span className="watched-badge"><Check size={12} /> Watched</span>}
                      <span className="poster-overlay"><Play size={30} fill="currentColor" /> View details</span>
                    </button>
                    <div className="movie-info">
                      <div><h3>{item.title}</h3><p>{item.mediaType === 'movie' ? 'Movie' : 'TV series'}</p>
                        <div className="rating-row">{summary[`${item.mediaType}-${item.tmdbId}`]?.count ? <span className="community">JetBloom {summary[`${item.mediaType}-${item.tmdbId}`].average?.toFixed(1)} <small>({summary[`${item.mediaType}-${item.tmdbId}`].count})</small></span> : null}{mine ? <MiniRating value={mine.rating} /> : <button className="rate-link" onClick={() => void openDetails(media)}>Rate it</button>}</div></div>
                      <div className="card-actions">
                        <button className={item.watched ? 'save-button watched-on' : 'save-button'} onClick={() => void toggleWatched(item)} title={item.watched ? 'Mark as not watched' : 'Mark as watched'} aria-pressed={!!item.watched} aria-label={item.watched ? `Mark ${item.title} as not watched` : `Mark ${item.title} as watched`}><Check size={17} /></button>
                        <button className="save-button" onClick={() => void removeFromWatchlist(item)} title="Remove from watchlist" aria-label={`Remove ${item.title} from watchlist`}><X size={17} /></button>
                      </div>
                    </div>
                  </article>;
                })}
              </div> : <div className="empty-state"><Check size={30} /><h3>{watchFilter === 'watched' ? 'Nothing watched yet' : 'All caught up'}</h3><p>{watchFilter === 'watched' ? 'Tick the check button on a title once you have seen it.' : 'Every title on your list is marked as watched.'}</p></div>) : <div className="empty-state"><Bookmark size={32} /><h3>Your watchlist is waiting</h3><p>Browse the collection and save titles you want to watch.</p><button className="primary-button" onClick={() => setShowWatchlist(false)}>Explore titles</button></div>}
        </section>}
      </main>

      <footer>
        <a className="brand" href="#top"><span className="brand-mark"><Leaf size={17} /></span><span>jet<span>bloom</span></span></a>
        <p>Where stories bloom. Movie and TV data provided by TMDB.</p>
      </footer>

      {message && <div className="toast" role="status" onClick={() => setMessage('')}>{message}<button aria-label="Dismiss message" onClick={() => setMessage('')}><X size={14} /></button></div>}

      {authOpen && <div className="modal-backdrop" onClick={closeAuth}>
        <div className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-heading" onClick={(event) => event.stopPropagation()}>
          <button className="modal-close" onClick={closeAuth} aria-label="Close sign-in dialog"><X /></button>
          <div className="brand modal-brand"><span className="brand-mark"><Leaf size={19} /></span><span>jet<span>bloom</span></span></div>
          <h2 id="auth-heading">{authMode === 'login' ? 'Welcome back.' : 'Create your account.'}</h2>
          <p>Keep all your favourite stories close.</p>
          <form onSubmit={submitAuth}>
            {authMode === 'register' && <input value={authName} onChange={(event) => setAuthName(event.target.value)} placeholder="Your name" required minLength={2} maxLength={60} autoComplete="name" />}
            <input type="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="Email address" required maxLength={254} autoComplete="email" />
            <input type="password" value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} placeholder="Password (at least 8 characters)" required minLength={8} maxLength={72} autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} />
            {authError && <div className="form-error" role="alert">{authError}</div>}
            <button className="primary-button" type="submit" disabled={authSubmitting}>{authSubmitting ? 'Please wait...' : authMode === 'login' ? <><LogIn size={16} /> Sign in</> : <><UserPlus size={16} /> Create account</>}</button>
          </form>
          <div className="auth-toggle">{authMode === 'login' ? 'New to JetBloom?' : 'Already have an account?'} <button onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setAuthError(''); }}>{authMode === 'login' ? 'Create account' : 'Sign in'}</button></div>
        </div>
      </div>}

      {selected && <div className="modal-backdrop" onClick={closeDetails}>
        <div className="detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-heading" onClick={(event) => event.stopPropagation()}>
          <button className="modal-close" onClick={closeDetails} aria-label="Close title details"><X /></button>
          <div className="detail-backdrop" style={{ backgroundImage: selected.backdrop_path ? `linear-gradient(90deg, #0b1110 5%, rgba(11,17,16,.8) 55%, rgba(11,17,16,.2)), url(${image(selected.backdrop_path, 'w1280')})` : undefined }} />
          <div className="detail-content">
            <div className="eyebrow">{mediaTypeOf(selected) === 'movie' ? 'FEATURE FILM' : 'TELEVISION SERIES'}</div>
            <h2 id="detail-heading">{titleOf(selected)}</h2>
            {selected.tagline && <p className="detail-tagline">{selected.tagline}</p>}
            <div className="detail-meta-row">
              {(selected.release_date || selected.first_air_date) && <span><CalendarDays size={14} /> {(selected.release_date || selected.first_air_date || '').slice(0, 4)}</span>}
              {selected.vote_average ? <span><Star size={14} /> {(selected.vote_average / 2).toFixed(1)} / 5</span> : null}
              {selected.runtime ? <span><Clock3 size={14} /> {selected.runtime} min</span> : null}
              {selected.number_of_seasons ? <span><Tv size={14} /> {selected.number_of_seasons} seasons</span> : null}
            </div>
            {selected.genres?.length ? <div className="detail-genres">{selected.genres.map((item) => <span key={item.id}>{item.name}</span>)}</div> : null}
            <p className="detail-overview">{selected.overview || 'Discover more about this title.'}</p>
            {detailsLoading && <div className="detail-loading">Loading full title information and trailer...</div>}
            {detailsError && <div className="form-error" role="alert">{detailsError}</div>}
            <button className="primary-button" onClick={() => void addToWatchlist(selected)} disabled={savingKey === `${mediaTypeOf(selected)}-${selected.id}`}>
              {isSaved(selected) ? <Check size={16} /> : <Plus size={16} />}
              {isSaved(selected) ? 'In your watchlist' : 'Add to watchlist'}
            </button>
            <div className="rating-box">
              <h3><Star size={16} /> Your rating &amp; comment</h3>
              <div className="star-row" role="radiogroup" aria-label="Your rating out of 5">
                {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" role="radio" aria-checked={draftRating === value} className={value <= draftRating ? 'star on' : 'star'} onClick={() => setDraftRating(value)} aria-label={`${value} star${value > 1 ? 's' : ''}`}><Star size={22} fill={value <= draftRating ? 'currentColor' : 'none'} /></button>)}
              </div>
              <textarea className="review-note" value={draftBody} onChange={(event) => setDraftBody(event.target.value)} placeholder="Write a comment for other viewers (optional)" maxLength={1000} rows={3} aria-label="Your public comment" />
              <div className="rating-actions">
                <button className="primary-button" type="button" onClick={() => void saveReview(selected)} disabled={reviewSaving}>{reviewSaving ? 'Saving...' : reviewFor(selected) ? 'Update rating' : 'Save rating'}</button>
                {reviewFor(selected) && <button className="text-button" type="button" onClick={() => void removeReview(selected)} disabled={reviewSaving}>Remove</button>}
              </div>
              <p className="rating-hint">{user ? 'You can change or remove your rating and comment at any time. Your first name and comment are visible to everyone.' : 'Sign in to rate and comment. Anyone can read ratings.'}</p>
            </div>
            <div className="community-box">
              <div className="community-head">
                <h3><Star size={16} /> Community ratings</h3>
                {community && community.count > 0 && community.average != null && <span className="community-avg"><strong>{community.average.toFixed(1)}</strong> / 5 <small>from {community.count} rating{community.count > 1 ? 's' : ''}</small></span>}
              </div>
              {communityLoading && !community ? <p className="rating-hint">Loading ratings...</p>
                : community && community.reviews.length ? <ul className="review-list">
                  {community.reviews.map((entry) => <li key={entry.id} className="review-item">
                    <div className="review-head">
                      <strong>{entry.name}{entry.mine && <span className="you-tag">You</span>}</strong>
                      <MiniRating value={entry.rating} label={`${entry.name} rated this ${entry.rating} out of 5`} />
                      <time dateTime={entry.updatedAt}>{new Date(entry.updatedAt).toLocaleDateString()}</time>
                    </div>
                    {entry.body && <p>{entry.body}</p>}
                  </li>)}
                </ul> : <p className="rating-hint">No ratings yet. Be the first to rate this title.</p>}
            </div>
            {trailer && <div className="trailer-wrap"><h3><Play size={16} /> Official trailer</h3><iframe src={trailer} title={`${titleOf(selected)} trailer`} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen /></div>}
            {!trailer && trailerUnavailable && !detailsLoading && <div className="trailer-empty"><Play size={16} /> No YouTube trailer is available for this title right now.</div>}
          </div>
        </div>
      </div>}
    </div>
  );
}
