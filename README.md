# Cricket Live

Live cricket scores with over predictions, fan chat, AI commentary and "Ask the match".

## Parts
| Folder | What | Tools |
|---|---|---|
| `server` | API, WebSocket, rules, AI | Node, Express, TypeScript, `ws` |
| `client` | Screens | React, Vite, Tailwind |
| database | Users, matches, balls, predictions, chat | PostgreSQL |

## Setup
Needs Node 24 and PostgreSQL.

```sh
cd server
npm install
cp .env.example .env      # then fill in DATABASE_URL, JWT_SECRET and GEMINI_API_KEY
npm run db:setup
npm run db:seed

cd ../client
npm install
```

## Run
Start each in its own window:

```sh
npm --prefix server run dev   # http://localhost:4000
npm --prefix client run dev   # http://localhost:5173
```

New accounts are fans. To make one an admin: `npm --prefix server run make-admin -- you@example.com`.

## Test
`npm --prefix server test` uses your database (it removes what it creates) and never calls the AI.

## API
`GET /api/health`, `POST /api/auth/signup`, `POST /api/auth/login`, then with `Authorization: Bearer <token>`:

| Request | Purpose |
|---|---|
| `GET /api/matches` | Matches and scores |
| `GET /api/matches/:id/balls?since=<seq>` | Balls after `seq` |
| `POST /api/matches/:id/simulate` | Next ball (admin) |
| `POST /api/matches/:id/auto` `{on}` | Start or stop a ball every 3 seconds (admin) |
| `GET`, `POST /api/matches/:id/predictions` | Own predictions, make one (fan) |
| `GET /api/matches/:id/leaderboard` | Points |
| `GET`, `POST /api/matches/:id/chat` | Chat |
| `POST /api/matches/:id/ask` | Ask about the match |

Live feed: `ws://localhost:4000/ws?matchId=<id>&since=<seq>` sends `ball`, `commentary` and `chat` messages.

The primary demo match is available as `demo`. Its REST and WebSocket routes accept `demo`,
for example `GET /api/matches/demo/balls?since=0` and
`ws://localhost:4000/ws?matchId=demo&since=0`. It bowls a ball every 2.5 seconds, forever, and an admin cannot stop it. The server starts this match automatically
and starts a new game straight after a finished one.

## Extras
- Ask by voice (Chrome, Edge, Safari): tap the microphone; the answer is also read aloud. The browser turns speech into text, and some browsers send the audio to their maker to do it.
- A client that reconnects after a new game has started still gets the old game's missed balls (up to 2000).

## Choices made
- Matches are 20 overs a side. Player names are real (from each team's latest announced T20I squad, December 2026); the matches are simulated.
- The WebSocket needs no login.
- A match plays a ball every 3 seconds while a fan has it open (`watch=1` on the WebSocket). An admin can stop it.
- A finished match shows the winner and starts again after 1 minute. The chat is cleared too. Earlier games are kept in `past_balls`, `past_predictions` and `past_chat_messages`.
- Admins cannot predict, because they control the balls.
- The AI never calculates numbers: answers come from the database.
- Without the AI, commentary uses ready-made lines and chat uses a word filter.

## Known limits
- The chat rate limit and the live feed are kept in one server's memory (no Redis yet).
- Simulated matches have no run-outs, and a tie is not broken.

## Deploy
`render.yaml` sets up one web service and one PostgreSQL database on Render. Set `GEMINI_API_KEY` in the Render dashboard.

## AI providers
Groq is preferred for ball commentary (12 balls per request), with Gemini as a fallback if Groq is unavailable. The `demo` match uses Groq only, so it cannot use up the Gemini quota. Gemini also moderates chat and interprets questions. Set `GROQ_API_KEY` and `GEMINI_API_KEY`.
