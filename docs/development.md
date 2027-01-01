# Development notes

For people who want to change the code. For installing and configuring it, see the [README](../README.md). To add your own features without changing it, see [Adding your own features](extending.md).

The same code runs in two places. The SQL only uses syntax both databases support, and the tests run once on each:

| | Node (Docker) | Cloudflare |
|---|---|---|
| Backend | Hono on Node | Hono on Workers |
| Database | MySQL 8.4 | D1 |
| Photos, voice messages, chat images | A folder (`DATA_DIR`) | R2 |
| Live updates | `ws` | Durable Objects |
| Frontend | Vue 3 + Vite + Vue Router + Pinia | Same |
| Language | TypeScript | Same |

## Folders

- `src/` frontend: `views/` pages, `dialogs/` dialogs, `components/` shared components, `stores/` state
- `worker/` backend: `routes/` one file per feature, `hub.ts` write queue and live updates, `config.ts` reads the environment variables, `backup.ts` daily backup on Cloudflare
- `shared/` used by both: `types.ts` data formats, `calc.ts` money (whole numbers in the smallest unit), `config.ts` the settings whoever hosts it can change
- `server/` Node only: startup (`main.ts`), MySQL connection and tables, backup
- `migrations/` the D1 tables. Don't edit one that has been released; add a new file for changes, with a date at the start of its name (`20270105_what.sql`). Change `server/mysql.ts` at the same time (it upgrades itself at startup, see the notes there)
- `scripts/` making a site admin, resetting a password, deploying to Cloudflare
- `test/extension/` an example of [adding features from outside](extending.md), which is also the test for it
- `guide/` the text of the user guide; the PDFs and images it produces are in `src/guide/`

## Running it on your computer

You need Node 22.13 or later and MySQL 8.4. Put the database connection in `.env` (see `.env.example`).

```bash
npm ci
npm run dev              # backend: 127.0.0.1:3108, restarts itself after a change
npm run dev:ui           # pages: open http://127.0.0.1:3109, updates live, requests go to 3108
npm run dev:cloudflare   # uses Cloudflare's local simulator instead, no MySQL needed
npm run check            # type check, a little over ten seconds
npm test                 # type check and all tests; starts a temporary MySQL and never touches yours
```

Running every test needs `mysqld`, `python3` and Chrome. To run a part of them: `npm run test:d1`, `npm run test:mysql`, `npm run test:extension`, `npm run test:e2e:d1`, `npm run test:e2e:mysql` (browser tests; put `ONLY=main,lang` in front to run just those flows). Offline features only work with the built files: `npm run build && npm start`.

## TypeScript

Everything is TypeScript (`strict`), and components use `<script setup lang="ts">`. There is no separate compile step: Node runs files directly with `node --import tsx file.ts`, Vite handles the pages and the service worker, and wrangler bundles for Cloudflare. All of these only strip the types and **don't check them**, so run `npm run check` after a change (`npm test` starts with it too).

- Import with the full file name, `./x.ts`, and use `import type` when you only need a type. Don't use syntax that produces code, such as `enum` and `namespace` (`erasableSyntaxOnly`).
- The formats of API responses and live updates are in `shared/types.ts`, and pages call `api<Format>('GET', …)`. If the two sides disagree after a change, the check fails. Types only the backend needs (rows, Hono's Context, the database) are in `worker/types.ts`.
- Queries look like `db.get<{ id: number }>('SELECT …')`. The type is only a description that the database doesn't check, so keep it in line with the SQL.
- There are four configurations because each has different built-in features: the root (backend, shared, server, scripts, backend tests), `src/` (browser), `src/tsconfig.sw.json` (service worker) and `test/e2e/` (Node plus browser).

## Languages

Which language is used: the one the person chose (stored in the account and on the device) → the browser's (`pickLang`) → English, the default (`FIRST` in `shared/i18n/index.ts`). Signing up stores the current language in the account, and push notifications follow the account. The settlement currency suggested for a new trip depends on the language too: TWD in Traditional Chinese and MYR in the others (`GroupDialog.vue`), unless `DEFAULT_CURRENCY` is set.

The codes are `zh-cn`, `zh-tw` and `en`. Always read them through `toLang()`.

The code contains the English text itself, and that text is the key. The Chinese translations are in `shared/i18n/` and are used by both the pages and the backend. Write `tr('Save')` in a page, `tr('{n} selected', { n })` with values, and `need(ok, 400, 'Please enter your password')` for errors in the backend, which are translated into the reader's language when the response is sent. After adding text, add one line each to `zh-cn.ts` and `zh-tw.ts`; `test/i18n.test.ts` names the sentence if you forget. To add a language, add its file and list it in `shared/i18n/index.ts`.

## Settings for whoever hosts it

Environment variables are checked in `worker/config.ts`, which throws an error if one is wrong and puts the rest into `config` in `shared/config.ts`. `GET /site` and `GET /me` send them to the pages as they are, so both sides work out the same results. To add a setting, change these two files and `.env.example`, and extend `test/config.test.ts`.

- Always use `dayOf()` and `startOf()` in `shared/keep.ts` for dates. They follow `TIMEZONE`, including daylight saving time.
- Take texts about how long things are kept from `src/lib/keep.ts`; don't write "1 year" yourself.
- An extra currency without decimals follows ISO 4217. Amounts are stored as whole numbers in the smallest unit, so the decimals can't change once the currency has been used.

Passkeys are tied to a domain name, and browsers don't allow them on an IP address. The rule is `canPasskeyAt()` in `shared/site.ts`, shared by both sides: without a domain name and https (except `localhost`) they aren't shown, and the backend refuses them.

## Nicknames

Anyone can give someone else a name that only they see (the `aliases` table, across all trips). Pages swap names in `stores/group.ts` and `session.nick()`: `m.name` is the one to show and `m.own` is the person's own. Push notifications swap them with `nick(id, name)` in `push()`. Always use `own` when saving a name back, for example when editing a managed member. If a new feature sends a name to others (sharing, posting to a chat), use the original name and never reveal a nickname.

## Repayments

A repayment is an expense with `kind='transfer'` and uses the same photos (`sync.addPhotos`). Its time is in `expenses.time` (`HH:MM:SS` where the person is, never converted; older ones are NULL and only show the date).

## Direct messages and groups

- "Direct messages & groups" on the home page is at the same level as "My trips" (`TalkList.vue`, and `SideBar.vue` on a computer) and isn't tied to a trip. "Chat" inside a trip is only for the whole trip. `session.talks` combines both, most recent first; on phones the back button shows their unread count (`session.unread`).
- Rooms: `g:<trip>`, `d:<lower id>:<higher id>` for direct messages, `s:<id>` for groups. `roomAccess()` and `canWrite()` in `chat.ts` decide who can read and write.
- **Who can start a direct message** (to prevent mass harassment): only with full members of a trip you're both in now, and only if you aren't muted there. Without a trip in common, you can only continue if the other person has written to you too; having written alone isn't enough, and neither is being in the same group. The same rules decide who can be added to a group (`GET /me/people`).
- Groups (`circles`, `circle_members`, `worker/circles.ts`) have at least 3 people and an optional name. Only the people in them can see them, not even the trip owner, and leaving the trip doesn't leave the group. People who join later don't see earlier messages (`since`), not even in quotes.
- Permissions: the owner chooses admins and the report ratio. The owner and admins can add people, remove people, rename the group and lift mutes. Admins can't remove the owner or other admins. When the owner leaves, an admin takes over, or else the person who joined first (`heir`).
- Pins, replies, deleting, the album, mentions and notification settings use the same code as the trip chat (`ChatRoom.vue`).

## Replying in chat

`messages.reply_to` points to another message in the same chat. The backend includes the start of the original (`reply`) and only allows quoting from the same chat, so nothing leaks from elsewhere. Offline, the start of the quote is kept in the queue, so it shows first and is sent later.

On phones, swiping a message left or right replies too (`src/lib/pull.ts`, touch only; use "⋯" on a computer). The chat area needs its non-passive `touchmove`: without stopping the event during the swipe, the browser thinks it is still scrolling, and tapping a photo right afterwards does nothing.

## Polls

- Trip chats and groups can have polls, direct messages can't (`worker/routes/polls.ts`, `PollBox.vue`). A poll is a message with `kind='poll'`: the question is in `messages.body`, the options and deadline in `polls`, and the votes in `poll_votes`.
- 2 to 10 options, one or several choices, and always a deadline (1 year at most). Votes can be changed or taken back until then. It closes without a scheduled job: `ends_at` is checked on every vote, and the page switches by itself. The person who started it can end it early.
- Votes aren't anonymous: everyone in the chat sees who picked what and who hasn't voted. Muted people can't start a poll but can vote. Starting and voting need a connection.
- A vote is sent live to those looking at the chat with `{t:'poll'}`, without a notification. Only starting a poll sends one.

## Pins and mentions

- Pins: the `pins` table, 20 per chat at most. Anyone in the chat can pin and unpin, the newest is shown at the top, and changes are sent live (`{t:'pins'}`).
- Mentions: messages store `@{id}` or `@{all}`, which only becomes a name when shown or sent as a notification (`shared/mention.ts`, `Said.vue`), so everyone sees the nicknames they chose. Use `<Said>` for message text in new pages and never print `body` directly.
- Everyone chooses chat notifications per trip and group: all, only @me or @everyone, or off (`members.notify_chat` and `circle_members.notify` store 1, 0 and 2; `audience()` in `chat.ts` picks the receivers). Managed members have no account and aren't listed.

## Deleting messages

You can only delete your own, at any time. The backend only sets `messages.deleted_at`: the content and files stay in the database, but no page, notification, quote or album gets the content any more (`{t:'del'}` tells everyone live). Remember `deleted_at` whenever a new query reads `messages`.

## Album and retention

- Albums: `/g/:gid/album`, `/dm/:uid/album`, `/s/:cid/album`; the trip album also has a tab for receipts. Downloading several makes a zip on a computer (`src/lib/zip.ts`), saves them one by one on a phone, and uses the share sheet on iPhone, 20 at a time.
- `KEEP_PHOTOS` and `KEEP_CHAT` set how long, 1 year and 3 years by default, which the text below assumes. `off` never deletes. If something is kept for less than 30 days, the notice is there from the start.
- Trip images (chat images and receipt photos) are deleted 1 year after the end date. Notifications go out 30 days, 7 days and one day before, and the pages show a notice too. They stay at least 30 days after the first notice, so a trip from long ago isn't deleted right away. The state is in `photo_expiry`, and changing the end date starts it over.
- Images in direct messages and groups don't depend on a trip: **each one is deleted 1 year after it was sent**, even if new ones keep coming. One notice covers everything that expires in the next 30 days (`photo_expiry.base` is the day covered so far, `due` is the first day something is deleted). Nothing is deleted without notice, and it stays at least 30 days after it.
- Chat history (including deleted messages and voice messages) is removed from the database 3 years after each message, in direct messages and groups alike; for a trip, 3 years also have to pass after the end date. Expenses are never deleted.
- Creating and editing a trip needs an end date (`groupDates`), because retention counts from it. It can be 1 year after the start date at most, or after the day the trip was created if there is no start date (`lastDay`). Trips without one aren't deleted.
- The rules are in `shared/keep.ts` and run daily in `worker/expire.ts`: on Cloudflare after the daily backup has succeeded, on Node once a day from `server/main.ts`. Files go to `trash` first and are really deleted after 15 days; backups keep them for 14 days at most.

## Plan

- The "Plan" tab of a trip has an introduction at the top (`trip_groups.about`) and every day by date below (the `plans` table, 300 items per trip at most). Everyone in the trip can see it; the owner and people allowed to manage the plan and map (`members.can_spots`) can edit it. Changes go into the history.
- Trips up to 31 days list every day, even the empty ones; longer ones only list days with something planned. Items without a date come last. The order is in `shared/plan.ts`.
- An item can link to a place on the map. Deleting the place only removes the link. The plan is part of `GET /groups/:gid`, so it can be seen offline but not edited.

## Locking a trip

The owner can lock a trip in its settings (`trip_groups.locked_at`). After that it is view only, for the owner too: expenses, receipts, rates, plan, map, members, invitations, reviews and settings can't change, and nobody can join, leave or share their location (sharing that is on stops).

- What still works: chat (including polls, pins, the album, reports and mutes), everyone's own notification settings and nicknames, repayments (see below), and unlocking by the owner. Deleting an account isn't affected.
- `access` in `worker/common.ts` blocks this in the backend, for new routes too; only routes that should work on a locked trip pass `open`. `frozen` in `shared/expense.ts` covers repayments that are already recorded, which only the owner can change. Pages always ask `may` in `stores/group.ts` instead of looking at the permissions of `me`.
- Repayments recorded after locking have to match who owes whom (`confirmBy` in `shared/expense.ts`): if the person paying sends it, the receiver has to confirm; if the receiver records it, it counts right away, and only an amount above what is owed has to be confirmed by the payer; if the owner records it for others or pays someone themselves, it counts right away.
- `expenses.confirm_by` says who has to confirm. Until then it doesn't count and can't be edited, only withdrawn; sending back and withdrawing are soft deletes. Two people can only have one waiting at a time. All of this needs a connection and never goes into the offline queue.
- After locking, "who owes whom" keeps the list from that moment and every repayment is taken off it (`afterLock`), so a partial repayment doesn't move anyone else. If someone paid too much, the receiver gives it back.
- Locking and unlocking go into the history. Changes made offline before locking are refused with the reason once connected, and can be sent again after unlocking.

## Map and live locations

- Sharing only starts when someone taps "Share my location", chooses 15 minutes, 1 hour or 8 hours, and the browser has asked for permission. Nobody can turn it on for someone else. Every trip is separate, and only full members of that trip can see it. People who don't share or don't give permission can still use the map and see others. When nobody shares, the map shows the destination (`src/lib/home.ts` guesses it from the trip's foreign currency).
- The `places` table only has the last point per person and trip, never a route, and it isn't in the history. It is gone after stopping, signing out, being signed out, leaving the trip or deleting the account; expired ones are removed at the next share or by the daily check (`worker/expire.ts`). The daily backup leaves this table out (D1's Time Travel still has the old data for 7 days on the free plan and 30 days on the paid plan, which is how Cloudflare works).
- "While using the app" (`places.mode=1`) is visible only while Easy Travel is open, until the person stops it. `ends_at` is a lease of 100 seconds that the open page renews every 40 seconds with `POST /places/alive`. Closing, switching away or locking the screen sends `POST /places/pause`: others stop seeing it right away and the coordinates are set to 0, so only the setting is left. If that can't be sent (no battery, no connection), the lease runs out. It only resumes with a new position; renewing the lease doesn't bring a paused one back.
- `places.sid` is the device that sends the position: the last one to tap share counts, and signing it out stops sharing.
- How often is in `shared/place.ts`: it sends after moving more than 20 metres and at least 15 seconds after the last one, and every 2 minutes when not moving. That is a little over a thousand requests for someone who walks all day. Browsers stop positioning in the background and when the phone is locked, so the page says how many minutes old a position is.
- The map in the page uses Leaflet, with the public tiles of OpenStreetMap by default (free, no key). Their [usage policy](https://operations.osmfoundation.org/policies/tiles/) asks for attribution and a Referer (only the site, not the page), and forbids downloading ahead, saving for offline use and automated tests (`test/e2e/map.ts` uses fake tiles). There is no guaranteed service. To change the provider when usage grows, edit `TILES` in `shared/place.ts` and `img-src` in `public/_headers`. The provider sees the IP address and the area being viewed, but no names or who is where.

## Places on the map

- The owner and people allowed to manage the plan and map (`members.can_spots`, given by the owner under "Members", off at first) can add, edit, move and delete places on the "Map" tab, no matter who added them. Everyone in the trip sees them (the `spots` table: name, type, note, coordinates, 200 per trip at most). They are in `group.spots` of `GET /groups/:gid`, so the list also shows offline.
- To add one, move the map under the crosshair, or paste coordinates or a full link from Google Maps or OpenStreetMap (`pointOf` in `shared/place.ts`). Short share links (maps.app.goo.gl) contain no coordinates and can't be read.
- Adding, editing and deleting go into the history, but moving is only recorded as such, without coordinates: the history can't be deleted, and someone might mark their home by accident.

## Choosing a map provider

- The owner chooses the default in the trip settings (`trip_groups.map`, `osm` at first), and everyone can choose their own on the map page or in "My profile" (`users.map`, empty follows the trip). The list is in `shared/maps.ts`.
- **OpenStreetMap and Google** can be shown inside the page. **Amap and Baidu** are only used to open a place: their terms are in principle for mainland China only, maps abroad need a separate paid application, and their tiles can't be used outside their own programs. Opening places with them needs no key.
- Coordinates are always stored as WGS84. Amap's navigation link doesn't convert them and would be hundreds of metres off in China, so the marker link is used, which does; navigation is one tap further. Google's tiles are shifted in mainland China, so markers don't line up there. Taiwan, Hong Kong, Macau and other countries don't have this problem.
- On a computer (900px and wider) the map fills the right side and the left column scrolls by itself; on phones they are stacked. Both use the same markup and differ only in `.mapview` in `src/style.css`. Tapping a place in the list marks it on the map first, and tapping the marker opens it. If the map can't load, it opens directly.
- Google uses the [Map Tiles API](https://developers.google.com/maps/documentation/tile): the first 100,000 tiles each month are free, then US$0.60 per 1,000, and a billing account is required. The key is always visible in the browser after signing in, so protect it with the website restriction and a daily limit in Google Cloud. Without a key, or when it stops working or the quota is used up, the map falls back to OpenStreetMap. Tiles can't be saved for offline use, and Google's logo and attribution must be shown (`src/lib/gmap.ts`).
- Tiles are counted, so they are loaded sparingly (`src/lib/gmap.ts`): the session token is kept on the device and reused so the addresses stay the same and the browser can use what it already has (Google allows keeping tiles for a day). They load once dragging stops, and zoom levels passed with the wheel are skipped. Tokens are kept per key, language, resolution and light or dark, and are replaced when a tile can't be loaded.
- Light or dark follows the system by default and can be fixed on the map page or in "My profile" (`users.map_look`). Google has its own style options (`styles`), which are different tiles and load again after switching; OpenStreetMap only changes colours in the page.

The key goes in the `GOOGLE_MAPS_KEY` environment variable.

## Reports and mutes

- The threshold (`shared/report.ts`) is the other full members of the trip × the ratio chosen by the owner (`trip_groups.report_ratio`, 50% at first), rounded up, and at least 2 people. Managed members and the reported person don't count, and neither do reports from people who have left. Every member can see the ratio, but only the owner can change it.
- Someone can report several messages of the same person but counts only once. When the threshold is reached (checked after a report, a new ratio or someone leaving), `members.muted_at` is set and `mutes` goes up by one. A muted person can't post messages, photos or voice messages in the trip chat, or pin. Reading, expenses and direct messages work as usual. Leaving and joining again doesn't lift it.
- The owner or anyone who can manage members can lift a mute, except their own. After that counting starts from zero, and the person can be muted again.
- Messages are hidden under the same condition: when the threshold is reached, the messages reported in this round (`flagged()`) are locked as well. Their author can't delete them, and everyone sees them hidden (chat, quotes, pins, album) until they tap "Show"; leaving the page or switching apps hides them again (`src/lib/veil.ts`). Below the threshold they show as usual and can still be deleted. They stay hidden after the mute is lifted. Other messages reported during a mute need to reach the threshold too, and reports that haven't by the time it is lifted end (`lapsed`). Retention applies as usual.
- No page, notification, history entry or response says who reported. The owner and people who manage members only see the reasons.
- Groups work the same way: the group owner sets the ratio (`circles.report_ratio`), the owner or an admin lifts mutes, and a mute only applies to that group. The records are in `room_reports`.
- A direct message has only two people, so there is no ratio: one report counts right away. The message is hidden, its author can't delete it, and neither side can write until the person who reported withdraws it, which shows the message again. The page says beforehand that the other person can guess who reported.

## Anonymous reviews

- Full members of the same trip can give each other 1 to 5 stars and a comment. The member dialog shows everyone the reviews someone got in all their trips, without saying which trip, and with the day only.
- Responses don't include the author; only your own are marked with `mine`.

Who did something can only be looked up in the database. Withdrawing and editing never overwrite the old record: look for `reports.outcome` being `withdrawn`, or a value in `reviews.ended_at`.

```sql
SELECT r.id, u.name reporter, t.name reported, r.message_id, r.reason, r.outcome, r.at FROM reports r JOIN users u ON u.id=r.reporter_id JOIN users t ON t.id=r.target_id WHERE r.group_id=1;
SELECT r.id, u.name author, t.name subject, r.stars, r.body, r.at, r.ended_at FROM reviews r JOIN users u ON u.id=r.author_id JOIN users t ON t.id=r.target_id WHERE r.target_id=1;
```

## Deleting an account

At the bottom of "My profile", in three steps: see what happens and choose new owners, enter the password (and a code with two-step verification), then type the username once. The backend also takes two requests (`worker/routes/close.ts`), and nothing is deleted without the `step` from the first one. Sign-in data, contact details, nicknames and push notifications are deleted; the name, old expenses and messages stay. A value in `users.deleted_at` means the account was deleted.

## Showing times

Everyone can choose the 12 or 24-hour format (`users.clock`, 24 if never chosen). Data is always stored in the 24-hour format, and every time on a page goes through `timeText()` in `format.ts`. In new pages use `clock()`, `when()` or `at()` instead of putting the text together yourself.

## User guide

The "?" at the top right of every page and in every dialog (`HelpButton.vue`) opens the guide at the right chapter. `src/lib/guide.ts` says which, and dialogs use `help` on `BaseModal`. The page shows images of the PDF pages instead of opening the PDF: phone browsers leave the app to open one, and there is no back button when it was opened from the home screen.

Each language has its own: the text is in `guide/zh-cn.ts`, `zh-tw.ts` and `en.ts` (with the same chapters and number of pages) and the layout in `guide/guide.css`. The trips, currencies, amounts and map positions in the screenshots are in `guide/trips.ts`: Simplified Chinese and English go to Chiang Mai and settle in MYR, Traditional Chinese goes to Osaka and settles in TWD. If you change an amount, change the numbers in the text too. After changing a page or feature, update all three and build them again (this starts a temporary backend and takes the screenshots in each language with made-up data; it needs `pdftoppm` and the Noto Sans CJK fonts):

```bash
npm run build && npm run guide     # takes new screenshots; npm run guide -- --keep if only the text changed; add en for English only
```

The PDFs and images are in `src/guide/` and have to be committed too. `test/i18n.test.ts` checks that all three have the same chapters and that quoted button names match the pages in that language. A new app language needs its own guide (`guide/book.ts` doesn't compile without it).

## Images

All images are made smaller and encoded again in the browser, and the original is never uploaded. They are stored as WebP (quality 85), chat images up to 1600 pixels on the longest side and receipt photos up to 2000. Safari can't make WebP, so `@jsquash/webp` is loaded when needed. Receipt uploads accept JPEG too.

## Viewing photos

Every photo opens in the same dialog, `PhotosDialog.vue`, always through `useViewer()` (`src/lib/viewer.ts`): give it a list of photos and where to start, and swiping, arrows and the keyboard work. This covers chat, pins, expenses and repayments, albums, photos chosen in a form, photos that are queued or not synced yet, and avatars. Use it for new places that show photos instead of making another dialog.

- The list is a function, so it follows photos being added or removed while viewing. If the current one disappears the next one is shown, and it only closes when none are left.
- If more can be loaded before or after (chat, album), pass `more` and it loads at the end.
- Reported photos are hidden here too.
- Zooming uses `ZoomImage.vue` (gestures in `src/lib/zoom.ts`): pinching or double tapping only zooms the photo, not the page, and dragging while zoomed in doesn't change the photo. Ordinary pages can still be pinched, for people who have trouble reading.

## Avatars

Uploaded in "My profile" (choose, drop or paste) and cropped in the browser to a 512-pixel square WebP (256 if the chosen area is very small). `users.avatar` has a random id and the file is `avatar/<id>.webp`. When it is replaced or removed, the old file is **deleted right away** and doesn't go to `trash`. The daily backup leaves avatars out, and initials are shown if the file is missing after a restore. Visible to: the person, people in the same trip or group, and people they have exchanged direct messages with (`knows()` in `worker/common.ts`). Always use `<Avatar :id :name />`; `session.face(id)` finds the id. Add `open` to let people tap it for the large view, but not inside a button or link, where it would clash with what that does (in the member list, for example, the large view is only available inside the member's details).

## Offline and syncing

- `src/sw.ts` stores the files needed to open the app, and photos and voice messages that were seen. `src/lib/idb.ts` (IndexedDB) stores data that was seen (`cache`) and changes not sent yet (`outbox`). Signing out, an expired session and switching accounts all clear the data. Unsent changes survive an expired session and are sent once the same person signs in again.
- `src/stores/sync.ts`: adding, editing and deleting expenses, receipt photos and chat are sent directly first and only queued without a connection, then sent in order once it is back. Nothing syncs while the app is closed (iPhone doesn't allow it); opening it sends everything.
- No duplicates: each change has a unique `client_key`, and the backend returns the original one if it already has it.
- Nobody is overwritten: edits and deletions carry a version number, and if it doesn't match, the newest content is fetched and compared. Different fields are merged automatically; for the same field (amount, payer and split count as one) the change is kept as "Choose one" and the person decides. The rules are in `merge` in `shared/expense.ts`.
- Validation and settling up are in `shared/`, so the backend and the offline pages use the same code.

## Security

- Signing in: passwords are stored with scrypt, and very common ones are refused. After 10 tries on the same account or 60 on any account from one source, there is a 15 minute wait. Two-step codes also stop at 60 wrong ones a day. Two-step verification and passkeys are available. Only a hash of the session is stored, and the cookie name starts with `__Host-`.
- Source address: Cloudflare uses `CF-Connecting-IP`. Node uses the address of the connection, and only looks at `X-Real-IP` or the last entry of `X-Forwarded-For` from the reverse proxy when `TRUST_PROXY=1`.
- Permissions: every route requires signing in and checks membership. `test/access.test.ts` takes all routes from the code and tries each one signed out, as a stranger, as someone who left and as the owner of another trip. A new route that doesn't need signing in only passes after being added to `OPEN` in that test.
- Writes and live connections are only accepted from the site itself (by comparing `Origin`). Uploads only accept JPEG, WebP and voice messages whose format was checked, 200 MB per person and 2 GB per source per day.
- Floods: one source gets 1,500 requests a minute; without signing in, 300 invitation links or made-up sign-ins every 15 minutes. On Cloudflare the first one is `ratelimits` in `wrangler.jsonc`: it counts roughly and per Cloudflare location, and stops them before the database is asked. It is still your Worker that answers, so for a public site also add a [rate limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/) for paths starting with `/api/` under your domain in Cloudflare. The free plan has one such rule. On your own server, put a reverse proxy with a limit in front.
- Data in requests: values always go into SQL as parameters. JSON with names that every object has (`toString`, `__proto__` and so on) is refused, and numbers in addresses only count the way we write them, so `1e0` is not trip 1.
- Changing a password signs out the other devices and stops their notifications. Removing a member also turns off the invitation links they made that are still on.
- For a forgotten or possibly stolen password, a site admin taps "Reset password" under "Site admin → People" (after entering their own password). The old password stops working right away, all devices are signed out, and the admin gets a temporary password that is shown only once. `users.pass_temp` says how long it works (3 days): signing in with it only gives a step called `renew`, and the person is signed in after setting a new password (`POST /login/renew`). Two-step verification and passkeys stay as they are, unless the admin also ticks the box that removes them (`clear`), for someone who lost their authenticator app and backup codes or whose phone was stolen. Every reset goes into the change log, without the password but with whether those were removed.
- Site admins (`users.admin`) can only be set on the server with `scripts/admin.ts`; the site has no way to change it. There can be several. A site admin can't see trips they aren't part of.
- The history, join records and the site admin change log are protected in the database and can't be edited or deleted.

## Releasing a new version

1. Change `version` in `package.json`, push to `main` and wait for the tests to pass.
2. Tag it and push the tag: `git tag v1.2.3 && git push origin v1.2.3`.

`.github/workflows/release.yml` builds the Docker images for amd64 and arm64, really sets them up once with `test/docker.sh` (sign up, back up, restore), and publishes them on GitHub Releases if that works.
