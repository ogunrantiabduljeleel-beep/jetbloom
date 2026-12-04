# JetBloom

**Where Stories Bloom.** JetBloom is a commercial-minded Movie & TV Watchlist App. Its first release lets people discover movies and TV shows through TMDB, browse trailers, filter by genre, create secure accounts, and maintain personal watchlists.

## Architecture

- `client/`: React 18 + TypeScript + Vite responsive web app
- `server/`: Express API, TMDB proxy, cookie-based authentication
- `server/prisma/`: PostgreSQL data model for users, watchlist items and reviews
- `docker-compose.yml`: local PostgreSQL database

TMDB credentials stay on the server and are never sent to the browser.

## Requirements

- Node.js 20 or newer
- Docker Desktop (or a local PostgreSQL 16+ server)
- A TMDB API Read Access Token

## Run locally on Windows

Open PowerShell or the VS Code terminal in the main `JetBloom` folder.

1. Install root tooling:
   ```powershell
   npm install
   ```
2. Install the API dependencies:
   ```powershell
   npm --prefix server install
   ```
3. Install the web dependencies:
   ```powershell
   npm --prefix client install
   ```
4. Create the private environment file:
   ```powershell
   Copy-Item .env.example server\.env
   ```
5. Open `server/.env` and set `TMDB_READ_ACCESS_TOKEN` and a private `JWT_SECRET` (at least 32 characters). Keep this file private; never upload it or commit it to Git.
6. Start Docker Desktop, then start PostgreSQL:
   ```powershell
   docker compose up -d
   ```
7. Generate Prisma Client and create the initial database migration:
   ```powershell
   npm run db:generate
   npm run db:migrate -- --name init
   ```
8. Start both the API and web app:
   ```powershell
   npm run dev
   ```
9. Open `http://localhost:5173` in your browser.

Do not use VS Code **Go Live** for this React app. Run it with Vite using `npm --prefix client run dev`, or start both applications with `npm run dev` as above.

## Local addresses

- Web app: `http://localhost:5173`
- API: `http://localhost:5000`
- Health check (also checks PostgreSQL): `http://localhost:5000/api/health`

The Vite development server proxies `/api` requests to the Express API.

## Useful commands

- `npm run dev` — run frontend and backend together
- `npm --prefix client run dev` — run only the frontend
- `npm --prefix server run dev` — run only the backend
- `npm run build` — type-check and production-build the frontend
- `npm run db:generate` — generate Prisma Client
- `npm run db:migrate -- --name <migration-name>` — create and apply a database migration

## Current foundation

- TMDB movie/TV multi-search, discovery and genre lists
- Full movie/TV detail data and YouTube trailer selection
- Registration, login, logout and current-session endpoint
- Password hashing and HttpOnly session cookie
- Per-user watchlist create/list/delete
- PostgreSQL schema includes reviews as a foundation for a later release
- Detail modal, trailer fallback states, account-gated saving and watchlist detail reopening

## Before a public launch

This is a development foundation, not a production-certified service. Before launch, add automated tests, email verification, password reset, CSRF protections appropriate to the final cookie/session strategy, account/session management, stricter operational logging, privacy/terms pages, monitoring, backups, deployment secrets, and an independent security review. Add formal TMDB attribution and follow its current API branding and usage requirements. The TMDB API is not an endorsement of JetBloom. Review TMDB's commercial licensing terms before charging users or otherwise using the service commercially.
