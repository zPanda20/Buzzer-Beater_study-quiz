# Buzzer Beater

Live multiplayer class quizzes built from the Fall Sports Business study guide's question bank. The host puts the game on the projector, classmates join on their phones with a PIN or QR code, and faster right answers score more. Standings are shown after every question, there's a podium at the end, and each player gets a review of the questions they missed.

It's an unofficial, student-made study aid and uses the same look as the study guide.

## How it's built

| Part | Folder | Hosted on | What it does |
|---|---|---|---|
| Game screens | `client/` | GitHub Pages | The host screen (projector) and the player screen (phones). React + Vite, static files only. |
| Game server | `server/` | Render (free web service) | Rooms, PINs, the timer, scoring and live updates through Socket.IO. Holds the answers, so phones never see them early. |
| Question bank | `server/bank.json` | built from the study guide | Every single-answer, 4-option multiple-choice question from the study guide (568 at the moment). |

Only small game messages go through Render; GitHub Pages serves all the pages and images.

## Features

- **Host setup:** choose courses or single topics (or "My bookmarked topics" from the study guide), 5 to 30 questions, 10 to 60 seconds each
- **Lobby:** a big PIN, a QR code, players appearing as they join, removing a player, locking the game
- **Each question:** reading time first, then the answers open with a countdown. Ends early when everyone has answered
- **Gemstone answers:** amethyst, aquamarine, topaz and rose quartz, each with its own cut (hexagon, emerald, pear, oval), so they can be told apart without colour. Same faceted style as the study guide's final-exam cards
- **Two display modes:** questions on every phone (good for remote players), or only the four gems on phones so everyone looks at the big screen
- **Scoring:** 500 to 1,000 points for a right answer depending on speed, plus a streak bonus of +100 per answer in a row (up to +500)
- **After each question:** the right answer, how the room answered, the fastest correct player and the explanation, then the standings with up/down arrows and streak flames
- **End:** a podium, everyone's ranking, the three toughest questions. Each phone lists that player's missed questions with the explanation, a link to the topic in the study guide, and "Ask ChatGPT" / "Ask Perplexity" buttons with the question filled in
- **Seraph and Demon** host the big screen (both, one or off). Demon stays classroom-friendly
- **Reliable in a classroom:** a phone that locks or refreshes rejoins with its score. The host can refresh too. A double click on Next can't skip a question
- **Keyboard and clicker:** Space, Enter, → or Page Down = Next. F = full screen
- Dark mode, shared with the study guide

## Setting it up (once)

### 1. The code
It lives in [zPanda20/Buzzer-Beater_study-quiz](https://github.com/zPanda20/Buzzer-Beater_study-quiz).

### 2. Start the game server on Render
1. In Render: **New → Blueprint**, pick the `Buzzer-Beater_study-quiz` repo. It reads `render.yaml` and creates a free web service called `buzzer-beater-server`.
2. When it's live, open `https://<its-address>/health`. You should see `{"ok":true,...}`.
3. Note its address. If it's exactly `https://buzzer-beater-server.onrender.com`, you're done with this step. If Render gave it a different one, add a repository variable in GitHub: **Settings → Secrets and variables → Actions → Variables → New variable**, name `SERVER_URL`, value the Render address.

### 3. Publish the game screens on GitHub Pages
1. In the repo: **Settings → Pages → Source: GitHub Actions**.
2. Go to **Actions → Deploy game screens to GitHub Pages → Run workflow** (it also runs on every push that changes `client/`).
3. The game is at `https://zpanda20.github.io/Buzzer-Beater_study-quiz/`.

### 4. Keep the questions in step with the study guide
Nothing to do: **Actions → Update question bank** runs every night. It rebuilds `server/bank.json` from the study guide repo, commits it if any question changed, and Render redeploys. Press **Run workflow** after adding questions to the study guide if you want them straight away.

## Running a game

1. **A couple of minutes before class**, open the game and click **Host a game**. The free Render server sleeps after 15 quiet minutes and takes up to a minute to wake; the page shows "Waking up the game server…" until it's ready.
2. Pick topics and settings, click **Create game**, and put the lobby on the projector (press **F** for full screen).
3. Classmates scan the QR code, or go to the address and type the PIN, then pick a nickname.
4. Press **Start**, then **Next** (or Space) to move through each question, answer and standings.

## Working on it locally

```bash
cd server && npm install && npm start        # game server on http://localhost:3001
cd client && npm install && npm run dev      # game screens on http://localhost:5173
node scripts/build-bank.mjs                  # rebuild the question bank from GitHub
node scripts/build-bank.mjs ../Fall-Sports-Business-Studyguides   # or from a local copy
```

When the screens run on `localhost` they use the local server automatically. Adding `?server=https://...` before the `#` in the address points the screens at any server.

`tests/bots.mjs` plays a full game against a running server with simulated players (`cd tests && npm install && node bots.mjs 6`).

## Notes

- Games live in the server's memory. If Render restarts the server, a game in progress ends and players see that it closed. Finished games are cleared after an hour and idle ones after three hours.
- Up to 100 players per game. Nicknames are 1 to 16 characters and must be unique in the game.
- "Choose ALL correct answers" exam questions and written exercises from the study guide are left out, because the game has four single-answer tiles.
- Mascot art (Seraph and Demon) and the streak flames are copied from the study guide.
