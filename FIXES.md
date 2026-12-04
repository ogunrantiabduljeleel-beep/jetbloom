# JetBloom fixes in this package

- Detail dialogs now merge the full TMDB detail response into the selected title.
- Trailer lookup prefers official YouTube trailers, falls back to other trailers/teasers, and uses the YouTube privacy-enhanced embed host.
- A clear message is shown when no YouTube trailer is available or the detail request fails.
- Saving a title while signed out now opens authentication without leaving the detail dialog over the sign-in dialog. After successful sign-in or registration, JetBloom saves the title the visitor originally selected.
- Watchlist entries can be opened to view full TMDB details, and removal/save errors are surfaced to the user.
- Changing media type or genre clears the previous search so filters work as expected.
- Frontend search requests handle loading states, failed HTTP responses and stale requests more reliably.
- API async handlers now forward server errors to the Express error handler. The health endpoint also verifies PostgreSQL connectivity.
- A minimum-length JWT secret is required before the API starts.
- The package excludes `node_modules` and `server/.env`. Keep your local `server/.env` private and restore it locally if you replace the project folder.

## Validation

- TypeScript check: passed.
- Server JavaScript syntax check: passed.
- Full Vite production build: not run in this Linux validation environment because the uploaded `node_modules` contained Windows-only optional Rollup binaries. Install dependencies on Windows with the included lockfiles before running the build.
