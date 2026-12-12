import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';

const app = express();
const prisma = new PrismaClient();
const PORT = Number(process.env.PORT || 5000);
const JWT_SECRET = process.env.JWT_SECRET;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('JetBloom requires JWT_SECRET in server/.env (at least 32 characters).');
  process.exit(1);
}

const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

app.disable('x-powered-by');
app.set('trust proxy', 2);
app.use(helmet());
app.use(cors({ origin: CLIENT_ORIGIN, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000,
  path: '/',
};

const signToken = (user) => jwt.sign(
  { sub: user.id, email: user.email },
  JWT_SECRET,
  { expiresIn: '7d' },
);

const auth = async (req, res, next) => {
  try {
    const token = req.cookies.jetbloom_session;
    if (!token) return res.status(401).json({ error: 'Please sign in to continue.' });

    const payload = jwt.verify(token, JWT_SECRET);
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, name: true, email: true },
    });
    if (!user) return res.status(401).json({ error: 'Session is no longer valid.' });

    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ error: 'Please sign in again.' });
  }
};

app.get('/api/health', asyncHandler(async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.json({ status: 'ok', service: 'JetBloom API', database: 'connected' });
  } catch {
    return res.status(503).json({ status: 'error', service: 'JetBloom API', database: 'disconnected' });
  }
}));

const authSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(72),
});

app.post('/api/auth/register', asyncHandler(async (req, res) => {
  const parsed = authSchema.safeParse(req.body);
  if (!parsed.success || !parsed.data.name) {
    return res.status(400).json({ error: 'Enter a name, valid email and password (at least 8 characters).' });
  }

  const { name, email, password } = parsed.data;
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.user.create({
      data: { name, email: email.toLowerCase(), passwordHash },
      select: { id: true, name: true, email: true },
    });
    return res.cookie('jetbloom_session', signToken(user), cookieOptions).status(201).json({ user });
  } catch (error) {
    if (error?.code === 'P2002') {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    throw error;
  }
}));

app.post('/api/auth/login', asyncHandler(async (req, res) => {
  const parsed = authSchema.omit({ name: true }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email and password.' });

  const userRecord = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  if (!userRecord || !(await bcrypt.compare(parsed.data.password, userRecord.passwordHash))) {
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  }

  const user = { id: userRecord.id, name: userRecord.name, email: userRecord.email };
  return res.cookie('jetbloom_session', signToken(user), cookieOptions).json({ user });
}));

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('jetbloom_session', { ...cookieOptions, maxAge: undefined }).json({ ok: true });
});
app.get('/api/auth/me', auth, (req, res) => res.json({ user: req.user }));

const tmdb = async (path) => {
  const token = process.env.TMDB_READ_ACCESS_TOKEN;
  if (!token) throw new Error('TMDB token is not configured on the server. Add it to server/.env.');

  const response = await fetch(`https://api.themoviedb.org/3${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      accept: 'application/json',
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    if (response.status === 401) throw new Error('TMDB rejected the token. Check the API Read Access Token in server/.env.');
    if (response.status === 429) throw new Error('TMDB rate limit reached. Please try again shortly.');
    throw new Error(`TMDB request failed (${response.status}).`);
  }
  return response.json();
};

app.get('/api/tmdb/genres/:type', asyncHandler(async (req, res) => {
  const { type } = req.params;
  if (!['movie', 'tv'].includes(type)) return res.status(400).json({ error: 'Unsupported media type.' });
  const data = await tmdb(`/genre/${type}/list?language=en-US`);
  return res.json(data);
}));

app.get('/api/tmdb/discover/:type', asyncHandler(async (req, res) => {
  const { type } = req.params;
  if (!['movie', 'tv'].includes(type)) return res.status(400).json({ error: 'Unsupported media type.' });

  const requestedPage = Number(req.query.page) || 1;
  const page = Math.max(1, Math.min(500, Math.floor(requestedPage)));
  const params = new URLSearchParams({
    include_adult: 'false',
    language: 'en-US',
    sort_by: 'popularity.desc',
    page: String(page),
  });
  if (req.query.with_genres) params.set('with_genres', String(req.query.with_genres));

  const data = await tmdb(`/discover/${type}?${params.toString()}`);
  return res.json(data);
}));

app.get('/api/tmdb/search', asyncHandler(async (req, res) => {
  const query = String(req.query.query || '').trim();
  if (!query) return res.status(400).json({ error: 'Enter a search term.' });
  if (query.length > 100) return res.status(400).json({ error: 'Search terms must be 100 characters or fewer.' });

  const params = new URLSearchParams({
    query,
    include_adult: 'false',
    language: 'en-US',
    page: String(Math.max(1, Math.min(500, Math.floor(Number(req.query.page) || 1)))),
  });
  const data = await tmdb(`/search/multi?${params.toString()}`);
  return res.json(data);
}));

app.get('/api/tmdb/trending/:type', asyncHandler(async (req, res) => {
  const { type } = req.params;
  if (!['all', 'movie', 'tv'].includes(type)) return res.status(400).json({ error: 'Unsupported media type.' });
  const data = await tmdb(`/trending/${type}/week?language=en-US`);
  return res.json(data);
}));

app.get('/api/tmdb/:type/:id', asyncHandler(async (req, res) => {
  const { type, id } = req.params;
  if (!['movie', 'tv'].includes(type) || !/^\d+$/.test(id)) {
    return res.status(400).json({ error: 'Invalid title.' });
  }

  const [details, videos] = await Promise.all([
    tmdb(`/${type}/${id}?language=en-US`),
    tmdb(`/${type}/${id}/videos?language=en-US`),
  ]);
  return res.json({ ...details, videos: videos.results || [] });
}));

app.get('/api/watchlist', auth, asyncHandler(async (req, res) => {
  const items = await prisma.watchlistItem.findMany({
    where: { userId: req.user.id },
    orderBy: { createdAt: 'desc' },
  });
  return res.json({ items });
}));

const watchlistItemSchema = z.object({
  tmdbId: z.number().int().positive(),
  mediaType: z.enum(['movie', 'tv']),
  title: z.string().trim().min(1).max(250),
  posterPath: z.string().nullable().optional(),
  releaseDate: z.string().nullable().optional(),
});

app.post('/api/watchlist', auth, asyncHandler(async (req, res) => {
  const parsed = watchlistItemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid watchlist item.' });

  try {
    const item = await prisma.watchlistItem.create({
      data: { ...parsed.data, userId: req.user.id },
    });
    return res.status(201).json({ item });
  } catch (error) {
    if (error?.code === 'P2002') {
      return res.status(409).json({ error: 'This title is already in your watchlist.' });
    }
    throw error;
  }
}));

const parseMediaParams = (req) => {
  const tmdbId = Number(req.params.tmdbId);
  if (!['movie', 'tv'].includes(req.params.mediaType) || !Number.isSafeInteger(tmdbId) || tmdbId <= 0) return null;
  return { mediaType: req.params.mediaType, tmdbId };
};

const watchedSchema = z.object({ watched: z.boolean() });

app.patch('/api/watchlist/:mediaType/:tmdbId', auth, asyncHandler(async (req, res) => {
  const media = parseMediaParams(req);
  const parsed = watchedSchema.safeParse(req.body);
  if (!media || !parsed.success) return res.status(400).json({ error: 'Invalid watched status.' });

  const result = await prisma.watchlistItem.updateMany({
    where: { userId: req.user.id, ...media },
    data: { watched: parsed.data.watched, watchedAt: parsed.data.watched ? new Date() : null },
  });
  if (!result.count) return res.status(404).json({ error: 'This title is not in your watchlist.' });
  return res.json({ watched: parsed.data.watched });
}));

app.delete('/api/watchlist/:mediaType/:tmdbId', auth, asyncHandler(async (req, res) => {
  const tmdbId = Number(req.params.tmdbId);
  if (!['movie', 'tv'].includes(req.params.mediaType) || !Number.isSafeInteger(tmdbId) || tmdbId <= 0) {
    return res.status(400).json({ error: 'Invalid watchlist item.' });
  }

  const result = await prisma.watchlistItem.deleteMany({
    where: { userId: req.user.id, tmdbId, mediaType: req.params.mediaType },
  });
  return res.json({ removed: result.count > 0 });
}));

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().max(1000).nullable().optional(),
});

app.get('/api/reviews', auth, asyncHandler(async (req, res) => {
  const reviews = await prisma.review.findMany({
    where: { userId: req.user.id },
    select: { tmdbId: true, mediaType: true, rating: true, body: true },
  });
  return res.json({ reviews });
}));

const publicName = (name) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Member';
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
};

const viewerIdFrom = (req) => {
  try {
    const token = req.cookies.jetbloom_session;
    return token ? jwt.verify(token, JWT_SECRET).sub : null;
  } catch {
    return null;
  }
};

const roundOne = (value) => (value == null ? null : Math.round(value * 10) / 10);

const recommendationCache = new Map();
const recommendationsFor = async (mediaType, tmdbId) => {
  const key = `${mediaType}:${tmdbId}`;
  const hit = recommendationCache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.items;
  const data = await tmdb(`/${mediaType}/${tmdbId}/recommendations?language=en-US&page=1`);
  const items = Array.isArray(data.results) ? data.results : [];
  recommendationCache.set(key, { at: Date.now(), items });
  if (recommendationCache.size > 500) recommendationCache.delete(recommendationCache.keys().next().value);
  return items;
};

app.get('/api/recommendations', auth, asyncHandler(async (req, res) => {
  const [liked, reviewed, saved] = await Promise.all([
    prisma.review.findMany({ where: { userId: req.user.id, rating: { gte: 4 } }, orderBy: { updatedAt: 'desc' }, take: 5, select: { tmdbId: true, mediaType: true } }),
    prisma.review.findMany({ where: { userId: req.user.id }, select: { tmdbId: true, mediaType: true } }),
    prisma.watchlistItem.findMany({ where: { userId: req.user.id }, select: { tmdbId: true, mediaType: true } }),
  ]);
  if (!liked.length) return res.json({ results: [], reason: 'no-ratings' });

  const exclude = new Set([...reviewed, ...saved].map((entry) => `${entry.mediaType}-${entry.tmdbId}`));
  const settled = await Promise.allSettled(liked.map(async (seed) => ({ seed, items: await recommendationsFor(seed.mediaType, seed.tmdbId) })));
  if (settled.every((entry) => entry.status === 'rejected')) throw settled[0].reason;

  const scores = new Map();
  for (const entry of settled) {
    if (entry.status !== 'fulfilled') continue;
    const { seed, items } = entry.value;
    items.forEach((item, rank) => {
      if (!item.poster_path) return;
      const key = `${seed.mediaType}-${item.id}`;
      if (exclude.has(key)) return;
      const current = scores.get(key) || { item: { ...item, media_type: seed.mediaType }, score: 0 };
      current.score += 3 + (item.vote_average || 0) / 2 - rank * 0.05;
      scores.set(key, current);
    });
  }
  const results = [...scores.values()].sort((a, b) => b.score - a.score).slice(0, 20).map((entry) => entry.item);
  return res.json({ results, reason: results.length ? 'ok' : 'no-matches' });
}));

app.get('/api/reviews/summary', asyncHandler(async (req, res) => {
  const pairs = String(req.query.items || '').split(',').filter(Boolean).slice(0, 40).map((entry) => {
    const [mediaType, rawId] = entry.split(':');
    const tmdbId = Number(rawId);
    return ['movie', 'tv'].includes(mediaType) && Number.isSafeInteger(tmdbId) && tmdbId > 0 ? { mediaType, tmdbId } : null;
  }).filter(Boolean);
  if (!pairs.length) return res.json({ summary: {} });

  const rows = await prisma.review.groupBy({
    by: ['mediaType', 'tmdbId'],
    where: { OR: pairs },
    _avg: { rating: true },
    _count: { rating: true },
  });
  const summary = {};
  for (const row of rows) summary[`${row.mediaType}-${row.tmdbId}`] = { average: roundOne(row._avg.rating), count: row._count.rating };
  return res.json({ summary });
}));

app.get('/api/reviews/:mediaType/:tmdbId', asyncHandler(async (req, res) => {
  const media = parseMediaParams(req);
  if (!media) return res.status(400).json({ error: 'Invalid title.' });

  const [aggregate, rows] = await Promise.all([
    prisma.review.aggregate({ where: media, _avg: { rating: true }, _count: { rating: true } }),
    prisma.review.findMany({
      where: media,
      orderBy: { updatedAt: 'desc' },
      take: 30,
      select: { id: true, rating: true, body: true, updatedAt: true, user: { select: { id: true, name: true } } },
    }),
  ]);
  const viewerId = viewerIdFrom(req);
  return res.json({
    average: roundOne(aggregate._avg.rating),
    count: aggregate._count.rating,
    reviews: rows.map((row) => ({
      id: row.id,
      name: publicName(row.user.name),
      rating: row.rating,
      body: row.body,
      updatedAt: row.updatedAt,
      mine: viewerId === row.user.id,
    })),
  });
}));

app.put('/api/reviews/:mediaType/:tmdbId', auth, asyncHandler(async (req, res) => {
  const media = parseMediaParams(req);
  const parsed = reviewSchema.safeParse(req.body);
  if (!media || !parsed.success) return res.status(400).json({ error: 'Please choose a rating from 1 to 5 (notes up to 1000 characters).' });

  const data = { rating: parsed.data.rating, body: parsed.data.body || null };
  const review = await prisma.review.upsert({
    where: { userId_tmdbId_mediaType: { userId: req.user.id, ...media } },
    update: data,
    create: { userId: req.user.id, ...media, ...data },
    select: { tmdbId: true, mediaType: true, rating: true, body: true },
  });
  return res.json({ review });
}));

app.delete('/api/reviews/:mediaType/:tmdbId', auth, asyncHandler(async (req, res) => {
  const media = parseMediaParams(req);
  if (!media) return res.status(400).json({ error: 'Invalid title.' });
  const result = await prisma.review.deleteMany({ where: { userId: req.user.id, ...media } });
  return res.json({ removed: result.count > 0 });
}));

app.use((error, _req, res, _next) => {
  console.error('JetBloom API error:', error);
  if (res.headersSent) return;
  return res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
});

const server = app.listen(PORT, () => {
  console.log(`JetBloom API listening on http://localhost:${PORT}`);
});

const shutdown = async (signal) => {
  console.log(`${signal} received. Shutting down JetBloom API...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
