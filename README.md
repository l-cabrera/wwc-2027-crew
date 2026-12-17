# Brasil 2027 · Crew Trip Planner

A lightweight, phone-first web app for our crew's trip to the 2027 Women's World Cup in Brazil.
The Google Sheet stays the backend. The app is a nicer way to read and write it.

- **Matches**: a schedule grid like the official poster (host cities × every day, group-colored tiles,
  crew faces on each match), plus a card list. Filter to "crew going" or "mine". Tap a game to RSVP
  (Going / Interested / Need a ticket / Have extra ticket) and see who's going.
- **My trip**: your city stays in date order, with your matches and plans inside each one,
  who else is in town those days, and a nudge when you RSVP'd to a match but haven't logged travel there.
  A stay can be **just planning** (rough dates, shown dashed everywhere) or **booked**; "I booked it" flips it.
  Also **My ticket purchase numbers**: the number from each ticket purchase and the matches it covers,
  so crew buying the same match can enter it to try to sit together.
- **Crew**: everyone in the group; tap someone to see the matches they're going to, interested in or
  need tickets for, their travel, purchase numbers and plans, and which matches you're both down for.
  The **Timeline** view shows every day of the trip: how many of the crew are in each city, and each
  person's stays (dashed = planning) and matches. Match pages list everyone's purchase numbers, tap to copy.
  **Show map of host cities** opens a map of Brazil with the host cities where they really are (tap one to open it).
- **City pages**: a "who's in town" timeline, a shared-Airbnb board (who's open to sharing,
  overlapping nights), joinable places and plans, the matches there, and the crew guide from the sheet.
- **Your squad**: on Crew, *Build your squad* picks the people you're going with (or tap *Add to my squad* on
  someone's page). With a squad, a *My squad / Everyone* switch on Matches and Crew shows just your squad's RSVPs,
  travel, purchase numbers and plans, or everyone's. Only you see your squad. No squad = you see everyone.
- **Tutorial** (button in the top bar): a quick three-step tour that spotlights the match grid, the My trip tab and the Crew tab.
- **Extras** (shows "coming soon" while `EXTRAS_OPEN` is `false` in `js/config.js`; add `?extras` to the address to preview it):
  - **Bracket challenge**: call every group match (win / draw / loss; sort ties on points yourself), then
    the knockouts to the final (a draw means penalties: pick who wins them), plus a tiebreaker (total goals in
    the final). Locks at the opening kickoff. Picks are secret until then.
  - **Knockout bracket**: a second chance once the real Round of 16 is set; locks at its first kickoff.
  - **Leaderboard** for both: 1 pt per group result; knockouts 2 / 3 / 5 / 3 (third place) / 8 (final) for the
    team that goes through, +1 for calling whether it went to penalties.
  - **Dream XI**: your favorite starting 11 from any country, in 4-3-3, 4-4-2, 3-4-3, 4-2-3-1, 3-5-2 or 5-3-2,
    with a captain, plus the crew's most-picked players. Goalkeepers only in goal; anyone else anywhere.
    Needs the squads in `js/data/squads.js` (FIFA announces them about a month before kickoff).
- **?** (top right): how to reach LC with questions, ideas or bugs. Set in `js/config.js`.

Try the tournament in demo mode with `?demo&now=2027-07-12` (any date): made-up results fill in up to that
day, so you can see locks, the knockout bracket and the leaderboard.

No build step, no framework, no server: plain HTML, CSS and JavaScript modules.

## Try it locally (demo mode)

With `API_URL` empty in `js/config.js`, the app runs on sample data saved in your browser only.

```powershell
python -m http.server 5173
```

Open http://localhost:5173 and use the code **brasil27**.

Once `API_URL` is set, add `?demo` to the address (e.g. `https://…/wwc-2027-crew/?demo`) to get the
sample-data version anyway. It's stored separately and never touches the sheet.

## Go live with the Google Sheet (about 10 minutes)

### 1. Add the script to the spreadsheet
1. Open the spreadsheet, then **Extensions → Apps Script**.
2. Delete what's in `Code.gs`, paste in all of [`apps-script/Code.gs`](apps-script/Code.gs), and save.
3. **Project Settings** (gear icon) → **Script properties** → **Add script property**:
   `GROUP_CODE` = the code your crew will type (e.g. `vamos2027`). It isn't case-sensitive.
4. Back in the editor, choose the `setup` function in the toolbar and click **Run**. Approve the permissions.
   This creates the **Members**, **Places & Plans** and (hidden) **Photos** tabs, adds an **ID** column
   to *Travel & Lodging*, and adds everyone already in the sheet to Members.

### 2. Deploy it as a web app
1. **Deploy → New deployment** → type **Web app**.
2. *Execute as*: **Me**. *Who has access*: **Anyone**.
   ("Anyone" only means the URL can be called. Every request still needs the group code,
   and the URL returns no data without it.)
3. Copy the **Web app URL** (ends in `/exec`) into `API_URL` in [`js/config.js`](js/config.js).
   You can also set `CREW_NAME` there.

### 3. Lock down the sheet
**Share → General access → Restricted.** Keep only the organizers as editors.
Everyone else goes through the app and the group code.

### 4. Updating the script later
After editing `Code.gs`: **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**.
The URL stays the same. Until then, new features that save something (e.g. purchase numbers) say the
script needs updating. Running `setup` again is optional: the new tab and columns are created on first use.

## The draw

Teams, flags and the play-offs live in [`js/data/teams.js`](js/data/teams.js). Fill in `DRAW`
(`A2: 'JPN'`, …). Play-off winners come from ESPN automatically (see *Results from ESPN* below), or from rows
P1, P2, P3 of the sheet's *Results* tab; setting a `winner` in `teams.js` also works. Every "A2"-style placeholder in the
sheet's Matchup column then shows as the real team with its flag, and a team filter appears on Matches.
The sheet itself doesn't have to change.

Which teams meet in each match, and the kick-off times, come from FIFA's official schedule in
[`js/data/fixtures.js`](js/data/fixtures.js), by match number. It wins over the sheet's Matchup column. Flags load from flagcdn.com.

## How the sheet is used

The script finds columns **by header name**, so you can reorder or add columns and restyle tabs freely.
Just don't rename these headers:

| Tab | Used for | Key headers |
|---|---|---|
| Match Schedule | read only | Match #, Date, Stage / Group, City, Stadium, Matchup |
| RSVP Log | one row per person per match | Member Name, Match #, RSVP Status, Ticket Qty, Notes / Contact |
| Travel & Lodging | one row per person per city stay | Member Name, Host City, Arrival Date, Landing Time, Departure Date, Lodging Status, Hotel / Airbnb Name, Address / Neighborhood, Notes / Flight Info, ID, Plan (Planning / Booked; blank = Booked) |
| Ticket Purchases | ticket purchase numbers, one row per purchase | ID, Member Name, Purchase #, Seats, Matches (e.g. `1, 18`), Notes, Updated |
| Cities & Hangouts | read only (the crew guide) | Host City, Travel Dates, Lodging Status, Accommodation Notes, Best Neighborhoods to Stay, Places to Party & Nightlife, Must-Visit Between Games |
| Members | the name picker, PINs, optional emails, squads | Name, Color, Added, PIN, Photo, Email, Squad (names, comma-separated; only that person sees it) |
| Photos (hidden) | profile pictures, one small image per person | Name, Version, Photo, Updated |
| Places & Plans | joinable plans | ID, City, Title, Category, Date, Time, Link, Notes, Added By, Going, Created |
| Extras | brackets and Dream XIs, one row per person per game | Member Name, Kind (bracket / knockout / xi), Data (the picks, JSON), Progress, Updated |
| Results | results typed by hand; they win over ESPN's | Match # (1–64, or P1–P3 for the play-offs), Home, Away (team codes, e.g. BRA), Home Goals, Away Goals, PK Winner, Updated |

**Results from ESPN.** The app reads ESPN's public scoreboard (`site.api.espn.com`, no key needed),
the same feed the home panel uses. Each phone fetches it directly, because ESPN blocks requests coming from
Google Apps Script. It only asks about play-off days (`fifa.wwcq.ply`, February 2027) and match days
(`fifa.wwc`) that have started, and keeps finished days cached, so there's nothing to set up.

- World Cup games are matched to our Match # by date and city; only final scores count, with the shootout winner as PK winner.
- Once a play-off is decided, the app shows the winner everywhere instead of "AUT/SLV" (two legs are added up).
- Anything typed into the sheet's *Results* tab wins over ESPN: rows 1–64, or P1, P2, P3 for the play-offs.
  Use it to fix a mistake or if ESPN is down.

*Group Intake* and *Trip Hub* aren't used by the app. They can stay or go.

Organizers can still edit the sheet by hand: rows typed directly into the sheet show up in the app
(travel rows get an ID the first time the app reads them). For matches 1-48 the app ignores the Matchup column
and uses `js/data/fixtures.js`; the knockout matchups still come from the sheet.

**PINs.** Seeing everything needs only the group code. Changing anything needs your own 4-digit PIN,
picked when you join (people already in the sheet pick one the first time they sign in).
The PIN column in *Members* is visible only to sheet editors and never sent to the app.
Five wrong PINs in a row lock that name for 15 minutes.
If someone forgets theirs, read it to them from the sheet, or clear the cell so they can pick a new one.
Someone could claim a name before its owner does; if that happens, clear the PIN cell.

**Photos.** People add one from the menu (tap your avatar, top right). The app crops and shrinks it
on the phone to a ~20 KB square, stored in the hidden *Photos* tab, and each phone caches it.
Delete a row there to remove a photo.

**Names and emails.** From the menu, *Edit name & email* lets people rename themselves (for example to
add a last name) and add an optional email, which shows on their crew page. A rename is written to every
tab that holds their name: Members, Photos, RSVP Log, Travel & Lodging, Places & Plans (Added By and
Going), Ticket Purchases, Extras and other people's squads. The PIN stays the same. Names must be unique and can't contain commas.
If you rename someone by hand in the sheet, change it in all those tabs too.

**Rules the script enforces:** you can only edit or delete your own travel and RSVPs, and only the person
who added a plan can edit or delete it. Anyone can join a plan. Text that looks like a formula
(starting with `=`, `+`, `-`, `@`) is stored as plain text.

## Project layout

```
index.html            app shell (header, tab bar)
css/styles.css        all styling
js/config.js          API_URL, crew name, refresh interval  ← the only file to edit
js/api.js             data layer: live (Apps Script) or demo backend
js/mutations.js       write rules, shared by demo mode and instant UI updates
js/store.js           session, cached snapshot, optimistic writes, selectors
js/ui.js              avatars, bottom sheets, toasts, chevron cards
js/photos.js          photo resize, upload cache
js/views/*.js         join, matches, schedule (grid), trip, cities (map pop-up), city, crew, extras, forms
js/bracket.js         bracket rules: groups, ties, knockout tree, locks, scoring
js/xi.js              Dream XI: formations, players, seating rules
js/data/squads.js     official squads for the Dream XI  ← fill in when FIFA announces them
js/views/squad.js     your squad: the picker and the My squad / Everyone switch
js/espn.js            real results and play-off winners from ESPN's scoreboard
js/demo-sim.js        made-up results and sample entries (demo mode only)
js/teams.js           matchup text → teams with flags
js/data/teams.js      the 32 teams, play-offs and the draw  ← fill in after the draw
js/data/seed.js       copy of the sheet's matches & city guide (demo mode only)
js/data/demo-extras.js  made-up sample people and plans (demo mode only)
apps-script/Code.gs   the backend: paste into the spreadsheet's Apps Script
```

## Hosting on GitHub Pages (when you're ready)

Push this folder to a GitHub repo, then **Settings → Pages → Deploy from a branch → main / (root)**.
The app will be at `https://<you>.github.io/<repo>/`. The repo can be public: it contains no group data
and no code, since both live in the sheet and the script.

## If the crew grows

Every call returns the whole snapshot. To keep that quick for up to 100 people:

- **Reads don't wait for saves.** The script keeps a copy of the whole snapshot in its cache for 30 seconds,
  shared by every phone; a save refreshes it right away. Edits typed straight into the sheet show up within 30 seconds.
- **Phones check for news every 2 minutes** while the app is open (`REFRESH_MS` in `js/config.js`), and when you come back to it.
- **The crew is capped at 100 people** (`MAX_MEMBERS` in the script). Person 101 is told to ask LC.

Past that, or for real logins and per-person privacy, move to a real database: write a new backend in `js/api.js`
(e.g. Supabase or Firebase) with the same `call(action, payload) → snapshot` shape.
The screens don't need to change.
