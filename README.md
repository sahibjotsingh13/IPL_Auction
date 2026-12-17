# AUCTION XI — Build Your Legacy

A mobile-first, unofficial IPL auction and franchise-management simulation. Run a private multiplayer room or manage a franchise against AI, then take the same squad through a full T20 season.

## Run locally

Requires Node.js 24 or newer and npm. Run these commands from this directory.

```sh
npm install
npm run dev
```

Open [the development game](http://localhost:5173). For the production frontend and backend on one port:

```sh
npm run build
npm start
```

Open [the production game](http://localhost:3000). On Windows PowerShell, use `npm.cmd` if the execution policy blocks `npm.ps1`.

## Auction and season play

- Create a room, select a franchise and share the room code or invitation link. Guests select a different franchise and ready up. The host starts the room and unclaimed franchises become AI.
- Accepted bids reset the server timer. Pass leaves you eligible to bid on the same player. The host can pause or resume. Disconnected managers regain control when they reconnect with the room token on the same browser. AI takes over bidding after the selected delay.
- Choose the full verified pool or the explicitly shortened 24-player sprint. The full pool visits each published lot in list order. Optional unsold recall visits unsold lots once more. The 2025 right-to-match sequence lets the eligible franchise claim, the leading franchise name a final offer and the claimant confirm.
- In solo play, **Simulate this player** completes the current lot with AI bidding. Already accepted bids remain binding. Once a human manager’s own franchise reaches 18 players, **Simulate to tournament** puts that franchise under AI control. The manager watches while others bid. When all human managers opt in, AI resolves the remaining lots within the usual rules and the room moves directly to the league. Colour-coded franchise reactions are available throughout the auction.
- After the auction, set the Playing XI, batting order and preferred Impact Player, then start the season. The schedule has 70 league fixtures in the 2025 IPL format and four playoffs. Managers can call individual deliveries or full overs, set a striker’s batting approach, rotate bowlers, and choose eligible variations, line, length and field presets. The host can simulate an innings, a full fixture or neutral AI fixtures.
- Match simulation includes 20-over innings, chases, wides, no-balls, free hits, one Impact substitution between overs, scorecards and Super Overs. Season stats track batting and bowling leaders. Training modifies preparation and fatigue for the next fixture. League standings use two points per win and net run rate. The simulator generates its own fixture order using the 2025 group structure for all three auction years. Weather, DLS, injuries and national-team careers are outside the current match model.
- The header music control plays a shuffled eight-clip playlist made from the supplied Yello recording. The clips cover the full track and are credited in Settings.

Sources for the schedule and tiebreak rules include the [IPL 2025 schedule announcement](https://www.iplt20.com/news/article/bcci-announces-schedule-for-tata-ipl-2025), the [2025 playoff announcement](https://www.iplt20.com/news/article/schedule-for-tata-ipl-2025-playoffs-announced), the [official playing conditions](https://documents.iplt20.com/bcci/documents/1742707993986_Match_Playing_Conditions.pdf) and [Mumbai Indians’ season format notes](https://www.mumbaiindians.com/news/mi-ipl-2025-everything-you-need-to-know-mumbai-indians-cricket).

## Historical data

| IPL season | Announced entrants | Imported list entries | Opening players | Historical sales |
| --- | ---: | ---: | ---: | ---: |
| 2025 mega | 574 | 577 | 46 | 182 |
| 2026 mini | 350 | 369 | 173 | 77 |
| 2027 mini | 282 | 295 | 181 | 68 |

The committed season files contain official list order, reserves, opening franchise purses and squads, and separately stored official sales. The source lists and verified counts appear in the [manifest](data/manifest.json). Unsold versus uncalled historical lots and complete player performance statistics are incomplete. Additional seasons are outside the current scope.

Run `npm run data:import -- --fetch` with Python 3, curl and Poppler `pdftotext` to refresh the official inputs and regenerate the datasets. Import checks enforce player, franchise, retained-player and sales counts, unique IDs and reconciliation of sale names. Previously downloaded inputs can be processed with `npm run data:import`.

Overall ratings are simulation values. Auction ratings combine reserve tier, capped status, marquee category and available pre-auction international and IPL match counts. Retained-player values use known metadata and reserve or retention information when available. Squad scores use the same role, depth and compliance model for human and AI franchises, with penalties for short squads. IPL dates, base prices and historical sales come from the source data.

## Verify

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser suite needs port 43121 free and uses an isolated memory database. Set `AUCTION_XI_TEST_PORT` to use another port. It checks responsive widths from 320px to 1440px and a two-client session. The server suite verifies bid races, state recovery, three AI levels and a complete 74-fixture tournament.

## Host on a LAN or deploy

Production serves the client and Socket.IO together. For LAN testing, run `npm start` after a build and open `http://<host-LAN-IP>:3000` on each device on the same Wi-Fi. Use that LAN address in invitations. Allow port 3000 through the host firewall if required.

Deploy as a **single** Node.js 24 service or container. Enable HTTPS and WebSocket upgrades, preserve the public `Host` header on the reverse proxy, and mount a persistent volume at the SQLite directory. Open the deployed URL, test two browsers and copy invites from that public origin.

```sh
docker build -t auction-xi .
docker run -d --name auction-xi -p 3000:3000 -v auction-xi-data:/game/storage auction-xi
```

For a non-container host use `npm ci && npm run build` and `npm start`. Configure `PORT`, `HOST` and `DB_PATH` in the hosting service. Locally, `npm start` defaults to `0.0.0.0:3000` and `storage/auction.sqlite`. Use `node --env-file=.env server/index.mjs` to load a local environment file. The database persists auction and match state after each accepted action. Keep the same volume when upgrading the service. An expired auction deadline advances on restart.

The room creator remains host and can recover using the original browser session. Unfinished rooms resume from the home screen. The app is installable from an HTTPS origin or localhost, with an offline fallback page. Auction and match requests are live network traffic.

On Railway, deploy this repository's Dockerfile, attach a volume at `/game/storage`, configure `DB_PATH=/game/storage/auction.sqlite` and set `RAILWAY_RUN_UID=0` so the service can write to Railway's mounted volume. Generate a public domain targeting port 3000 and set the deployment health check to `/api/seasons`. The [Railway volume documentation](https://docs.railway.com/volumes) describes the mount permissions.

For a free Vercel Hobby frontend, import the repository as a Vite project. In Vercel set `VITE_AUCTION_BACKEND` to the public HTTPS origin running the Node.js service. On the backend set `AUCTION_ALLOWED_ORIGINS` to the exact Vercel site origin. The frontend uses the secure WebSocket endpoint at that backend. Its SQLite files and room timers remain with the Node.js service.
