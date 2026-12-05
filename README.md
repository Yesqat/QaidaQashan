# QaidaQashan

QaidaQashan is a Kazakh-language browser game about the history of Kazakhstan. Explore a 360° scene, mark a location on the map, and choose a year from **5000 BC to the current year**. Select **б.з.д.** next to the year field for years before the Common Era. After you submit, compare your guess with the historical record and revisit the details that help identify the place, period, and event.

The collection includes **200 distinct events**, each with a reviewed panorama and five visual clues. You can play without an account, an API key, or the original Excel workbook. All images are generated in advance.

## Run locally

Use **Python 3.13** and **Node.js 24** with npm. The repository includes the original panoramas and all web images as regular Git files. The build output, installed dependencies, and player database are created locally.

```sh
git clone https://github.com/Yesqat/QaidaQashan.git
cd QaidaQashan
```

### Windows

Run `play.cmd` from the repository root. On a fresh clone, it sets up a Python environment, installs dependencies, builds the frontend, and starts the server.

For a manual setup in PowerShell, run the following commands.

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r backend/requirements.txt
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\.venv\Scripts\python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

### Linux and macOS

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open [the game](http://127.0.0.1:8000) once Uvicorn reports that startup is complete. Press **Ctrl+C** to stop the server.

Build the frontend **before** starting the server. FastAPI mounts `frontend/dist` only if it exists at startup. If the homepage returns a 404, run the build and restart Uvicorn. Rebuild after frontend changes, even when using `play.cmd`.

For live development, keep FastAPI running on port 8000 and run `npm --prefix frontend run dev` in a second terminal. Open the address printed by Vite. To test the built game on a phone on a trusted local network, use `--host 0.0.0.0` and open the computer's local IP address on port 8000.

## How to play

| Section | What it does |
| --- | --- |
| Классика · Classic | Play five distinct rounds, with priority given to events you have yet to play. Filter by period, topic, or region. A selection needs at least five events. |
| Жаттығу · Practice | Explore one scene without a timer. Select a hint to turn toward the relevant detail. |
| Күндік тапсырма · Daily challenge | Play the same five events in the same order as other players that day. Return to resume your attempt or view its result. |
| Каталог · Catalog | Search and filter events, read the source notes, and revisit a panorama. |
| Жеке прогресс · Progress | See your latest score, best score, and attempt count for each event. Choose one to practice again. |
| Екеуара · Two players | Requires an account. One player opens a room and shares its six-character code or link. When a second registered player joins on another device, both play the same five events with their own timers and see each other's round scores and the winner. |
| Сабақ · Lesson | A teacher opens a lesson room and shows its QR code. Up to 20 students join without an account and play the same events on their own devices. The teacher watches a live rating. |

Select **Кіру** to register with your name, e-mail address and password, or continue with Google. When registering, choose **Ойыншы** (player) or **Мұғалім** (teacher). A teacher plays every mode and can also open lesson rooms. The role is chosen only at registration and cannot be changed later. Log in later with the same e-mail address or Google account. Accounts created earlier with a username can still log in with it. Registration keeps the anonymous progress and active game of that browser. After logging in, progress is available on any device. Passwords are hashed with scrypt, and the login session uses an HttpOnly cookie. E-mail addresses are not confirmed by a message.

### Lessons

1. A teacher selects **Сабақ** on the home page and opens a lesson room. The teacher chooses its name, an optional period, topic or region, 5 or 10 rounds, and 60–180 seconds per round.
   - To choose the events by hand, the teacher ticks **Оқиғаларды каталогтан өзім таңдаймын** and selects **Каталогтан таңдау**. In the catalog, the teacher clicks 1–10 events in the order students will see them. The period, topic, region and round count are then turned off: there is one round per chosen event.
   - Under **Жауап беру тәсілі** the teacher chooses how students answer: **Жыл жүгірткісі мен карта** (the year slider and the map, as in other modes) or **4 нұсқадан таңдау**. With four options, students pick one of four years and one of four places with buttons. The right answer is always among them, and scoring is the same.
2. The room shows a QR code, a six-character code and a link. **Экранға шығару** enlarges the QR code for a projector.
3. Students scan the code with a phone camera, or enter the code under **Сабақ** on the home page. They type their name, then pick one of 30 avatars in Kazakh historical dress (15 for boys, 15 for girls). Names and avatars must be unique in the lesson.
4. The teacher selects **Ойынды бастау**, and the game opens on every student's device. Students who arrive late can still join. Each student keeps their own timer.
5. The rating ranks students by total score and updates every few seconds. Students see it after each round. The teacher can remove a student from the lesson: that student's game stops, and their name and avatar become free.
6. **Сабақты аяқтау** freezes the rating, stops every student's lesson game and closes the room to new students. Students are taken to the final rating. Earlier lessons stay under **Менің сабақтарым**.
7. **Нәтиже мен статистика** shows the lesson results to its teacher, during the lesson and after it:
   - summary: how many students played, the average score and percentage, the best student, and the hardest and easiest rounds;
   - the rating with each student's statistics: year and place points, exact years and places, average year error and distance, and rounds that ran out of time;
   - each student's answers round by round, next to the right answer;
   - each round's average score and best result.

   **Excel жүктеу** downloads the results as an `.xlsx` file with three sheets: the summary and rating, every answer by student, and the rounds. **PDF сақтау** opens the browser's print window with a report layout. Choose **Save as PDF** there. Removed students are not included.

When the site is opened on `localhost`, the QR code uses this computer's local network address, such as `http://192.168.1.20:8000`. Students' phones must be on the same Wi-Fi network, and the firewall must allow incoming connections to the server's port. Set `PUBLIC_URL` when the site has a public address.

Every time the site is opened, a notice explains that the panoramas were generated with AI and invites feedback through Telegram. It can be reopened from **Қалай ойнаймыз?**.

Mark the location **depicted in the scene**. Some events span several places. Select **Еуразия** to zoom out for locations beyond Kazakhstan. After answering, use **Қалай тануға болатын еді?** to turn to a clue and read what it suggests.

A timed round starts when the first panorama frame is rendered. Refreshing the page preserves the server deadline. At timeout, the server scores the last saved guess and awards zero for a missing location or year. A manual submission sends both current selections together.

Each round awards up to **2,500 points for location** and **2,500 for time**, for a five-round maximum of **25,000**. The server subtracts the accepted radius from the distance to the scene's map center and measures the year error against the nearest accepted year or interval. Scores decrease exponentially outside those limits.

## Architecture

| Path | Responsibility |
| --- | --- |
| `frontend/` | React, TypeScript, and Vite. Photo Sphere Viewer renders panoramas and Leaflet displays the map. |
| `backend/` | FastAPI, SQLite, game selection, deadlines, scoring, progress, accounts, two-player rooms, lesson rooms, migrations, and Excel import with openpyxl. |
| `backend/manifest.json` | Published events, source references, accepted dates and locations, and links to reviewed assets. |
| `backend/editorial/` | Source records, selection decisions, scene plans, clue coordinates, and review reports. |
| `assets/` | Scene-specific prompts, original PNGs, and desktop, mobile, and preview WebP files with metadata and approval records. |
| `tools/check/` and `tools/pano/` | Browser tests, image processing, spherical review, and similarity checks. |

The server saves the content and scoring rules used for each game. The first daily challenge of the day fixes that day's selection and rules. Classic and daily round responses withhold the current answer until scoring. The study catalog deliberately exposes answers.

## Configuration

The root [`.env.example`](.env.example) is a reference. **The backend and `play.cmd` do not load a root `.env` file automatically.** Set variables in the shell or process environment before starting the server or importer.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_PATH` | `backend/game.sqlite3` | SQLite file. Relative paths resolve from the repository root. |
| `ROUND_SECONDS` | `120` | Duration of each timed round in seconds. |
| `DAILY_TIMEZONE` | `Asia/Qyzylorda` | IANA time zone used to determine the daily challenge date. |
| `GOOGLE_CLIENT_ID` | empty | OAuth client ID of a Google Cloud "Web application". When empty, the Google button is hidden. Add the site's address, such as `http://localhost:8000`, to its authorized JavaScript origins. |
| `PUBLIC_URL` | empty | Address used in lesson QR codes, such as `https://qaidaqashan.kz`. When empty, the QR code uses the address the teacher opened, or this computer's local network address when it is `localhost`. |

For example, use `$env:ROUND_SECONDS="90"` in PowerShell or `export ROUND_SECONDS=90` in a POSIX shell.

The default map uses local [Natural Earth](https://www.naturalearthdata.com/) data. Selecting **Көше картасы** requests street tiles for the visible area. To change providers, copy [`frontend/.env.example`](frontend/.env.example) to `frontend/.env.local`, set the tile URL and attribution, and rebuild. Set `VITE_TILE_URL=` to disable street tiles. Set `VITE_TELEGRAM_URL` to the Telegram link opened by the notice's feedback button. Vite exposes these settings to the browser, so keep secrets out of them. Follow the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/) when using its public service.

## Historical data and upgrades

The supplied `Qazaqstan_tarihy_hronologiya(1).xlsx` contained 461 records. Of the 371 within the release period, 227 were shortlisted and 200 published. The repository includes the extracted records and their source links. The workbook is optional and is excluded from Git.

To import or update the full collection, run the following command from the repository root. Replace the filename with the workbook path if it is stored elsewhere.

```sh
.venv/bin/python -m backend.import_excel "Qazaqstan_tarihy_hronologiya(1).xlsx"
```

On Windows, substitute `.\.venv\Scripts\python` for `.venv/bin/python`. Use the same `DATABASE_PATH` for import and play. The importer matches the `№` column on the `Хронология` sheet, preserves the original date text and hyperlinks, and reports records requiring review. Importing a record alone does not make it playable.

Before upgrading, stop the server and back up the SQLite database. Install the current dependencies, rebuild the frontend, and start the server with the existing database path. Startup applies pending migrations in a transaction. Existing games and recorded results are preserved.

## Verification

Run the server tests and release check from the repository root. The release check uses a temporary database. Pass the workbook path as an optional argument to test repeated imports.

```sh
.venv/bin/python -m unittest discover -s backend/tests -v
.venv/bin/python -m backend.check_release
npm --prefix frontend run build
```

For browser checks, start the built app with a separate `DATABASE_PATH` so test games do not affect player data. In a second terminal, run the following commands.

```sh
npm --prefix tools/check ci
node tools/check/node_modules/playwright/cli.js install chromium
node tools/check/home.mjs
node tools/check/game.mjs
node tools/check/learn.mjs
node tools/check/gestures.mjs
node tools/check/classroom.mjs
node tools/check/lessonpick.mjs
node tools/check/sphere.mjs a1 b2 c3 d4 e5
```

Set `APP_URL` to use a different server address or `CHROME_PATH` to use an installed Chromium executable. Screenshots are saved under `qa/`. The last command illustrates how to inspect individual panoramas by asset ID.

The [release report](CHECKS.md) records 18 passing server tests, a 40-game check covering all 200 events, and validation of all 600 WebP images. Desktop and mobile browser checks used Chromium emulation.

## Limitations

- Panoramas are artistic reconstructions. Both the 4096 × 2048 desktop and 2048 × 1024 mobile images were enlarged from 1774 × 887 originals. Fine detail and faces can be distorted.
- Map centers, accepted radii, and scoring intervals for approximate dates are editorial choices. Examples include the [Esik excavation area](https://www.gov.kz/api/v1/public/assets/2025/1/28/239ac9207dfa417d6d151a19bdf04d6b_original.41867142.pdf#page=77), the [Anyrakai region](https://mapcarta.com/34296158), and the [Semipalatinsk test site](https://www.nnc.kz/media/bulletin/files/9QZFCfDE86.pdf#page=50).
- Progress is tied to an anonymous browser profile through an HttpOnly cookie. Clearing the cookie removes access to that profile. Progress does not sync across devices.
- The viewer requires WebGL. A lighter image option is available in the help dialog. Physical-phone frame rates and loading times have not been measured.
- Serve the built frontend and approved image routes through FastAPI. Keep the database and repository root outside the static web directory.

Further documentation in Kazakh covers [event selection and publication](backend/editorial/README.md) and [panorama processing and review](tools/pano/README.md).
