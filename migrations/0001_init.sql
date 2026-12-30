-- The tables (Cloudflare D1). The MySQL ones for Node are in server/mysql.ts; change both together. For later changes add a new file to this folder and leave this one alone
-- Amounts are always whole numbers in the smallest unit of the currency; times are in milliseconds; dates are YYYY-MM-DD; AUTOINCREMENT makes sure ids are never reused

-- ---------- Accounts ----------
CREATE TABLE users(
  id INTEGER PRIMARY KEY AUTOINCREMENT, login TEXT NOT NULL, login_key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, pass TEXT NOT NULL, created_at INTEGER NOT NULL,
  is_ward INTEGER NOT NULL DEFAULT 0, -- managed member, cannot sign in
  theme TEXT,
  lang TEXT, -- zh-cn, zh-tw, en
  clock INTEGER, -- 12 or 24-hour format, NULL is 24
  map TEXT, -- the map this person wants, NULL follows the trip
  map_look TEXT, -- light or dark map, NULL follows the system
  avatar TEXT, -- id in the file name of the photo (without extension), NULL shows the initials
  admin INTEGER NOT NULL DEFAULT 0, -- site admin, can only be changed with scripts/admin.ts
  pass_temp INTEGER, -- until when a temporary password set by a site admin works, NULL means they set it themselves. After signing in with it, a new one has to be set first
  deleted_at INTEGER); -- when they deleted their account
CREATE TABLE sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE contacts(
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), type TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', value TEXT NOT NULL);
CREATE INDEX contacts_user ON contacts(user_id);
-- Nicknames: a name one person gives another, visible only to the one who gave it
CREATE TABLE aliases(user_id INTEGER NOT NULL REFERENCES users(id), target_id INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL, PRIMARY KEY(user_id,target_id));
-- Devices that get push notifications, the 10 most recent per person
CREATE TABLE push_subs(endpoint TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), p256dh TEXT NOT NULL, auth TEXT NOT NULL, at INTEGER NOT NULL DEFAULT 0);
CREATE INDEX push_subs_user ON push_subs(user_id);
-- Two-step verification: confirmed=0 is still being set up; last_step remembers the time slot used, so a code never works twice
CREATE TABLE twofa(
  user_id INTEGER PRIMARY KEY REFERENCES users(id), secret TEXT NOT NULL, confirmed INTEGER NOT NULL DEFAULT 0, last_step INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
-- Backup codes are stored only as hashes and deleted once used
CREATE TABLE recovery_codes(user_id INTEGER NOT NULL REFERENCES users(id), hash TEXT NOT NULL, PRIMARY KEY(user_id,hash));
CREATE TABLE passkeys(
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), public_key TEXT NOT NULL, counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT NOT NULL DEFAULT '', name TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER);
CREATE INDEX passkeys_user ON passkeys(user_id);
-- Halfway through signing in or setting something up: valid for 5 minutes and only once
CREATE TABLE auth_steps(token_hash TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id INTEGER REFERENCES users(id), data TEXT NOT NULL DEFAULT '', expires_at INTEGER NOT NULL);
CREATE INDEX auth_steps_expires ON auth_steps(expires_at);
CREATE INDEX auth_steps_user ON auth_steps(user_id);

-- ---------- Trips ----------
CREATE TABLE trip_groups(
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, base TEXT NOT NULL, rates TEXT NOT NULL DEFAULT '{}', start_date TEXT, end_date TEXT,
  owner_id INTEGER NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL,
  report_ratio INTEGER NOT NULL DEFAULT 50, -- the percentage of the other full members who have to report someone to mute them in the trip chat
  map TEXT NOT NULL DEFAULT 'osm', -- the map the owner chose for the trip
  locked_at INTEGER, -- when it was locked, NULL is not locked. A locked trip is view only, except for chat and repayments
  about TEXT NOT NULL DEFAULT ''); -- what this trip is for and where it is heading
CREATE TABLE members(
  group_id INTEGER NOT NULL REFERENCES trip_groups(id), user_id INTEGER NOT NULL REFERENCES users(id), status TEXT NOT NULL DEFAULT 'active',
  can_expenses INTEGER NOT NULL DEFAULT 0, can_members INTEGER NOT NULL DEFAULT 0, can_spots INTEGER NOT NULL DEFAULT 0, -- permissions given by the owner: expenses, members, places on the map
  notify_chat INTEGER NOT NULL DEFAULT 1, notify_expense INTEGER NOT NULL DEFAULT 1,
  joined_at INTEGER NOT NULL, ended_at INTEGER, guardian_id INTEGER REFERENCES users(id), added_by INTEGER REFERENCES users(id),
  muted_at INTEGER, mutes INTEGER NOT NULL DEFAULT 0, -- muted_at has a value while muted, mutes counts how often
  PRIMARY KEY(group_id,user_id));
CREATE INDEX members_user ON members(user_id);
CREATE TABLE invites(
  id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES trip_groups(id), creator_id INTEGER NOT NULL REFERENCES users(id),
  link_token TEXT NOT NULL UNIQUE, qr_token TEXT NOT NULL UNIQUE, label TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, revoked_at INTEGER, revoked_by INTEGER);
CREATE INDEX invites_group ON invites(group_id);
CREATE TABLE joins(
  id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES trip_groups(id), user_id INTEGER NOT NULL REFERENCES users(id),
  invite_id INTEGER NOT NULL REFERENCES invites(id), inviter_id INTEGER NOT NULL REFERENCES users(id), method TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX joins_group ON joins(group_id);
CREATE TABLE activity(
  id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES trip_groups(id), actor_id INTEGER NOT NULL REFERENCES users(id),
  action TEXT NOT NULL, entity_id INTEGER, data TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX activity_group ON activity(group_id,id);
CREATE INDEX activity_entity ON activity(group_id,entity_id,id);

-- ---------- Expenses ----------
CREATE TABLE expenses(
  id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES trip_groups(id), kind TEXT NOT NULL DEFAULT 'expense', title TEXT NOT NULL,
  place TEXT NOT NULL DEFAULT '', date TEXT NOT NULL, time TEXT, -- only repayments have a time, local HH:MM:SS
  amount INTEGER NOT NULL, currency TEXT NOT NULL, payer_id INTEGER NOT NULL REFERENCES users(id),
  note TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1, created_by INTEGER NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL, deleted_at INTEGER, client_key TEXT NOT NULL,
  split TEXT NOT NULL DEFAULT 'equal', -- equal | ratio | exact
  confirm_by INTEGER REFERENCES users(id), -- who has to confirm a repayment sent after locking, NULL means it counts
  UNIQUE(created_by,client_key));
CREATE INDEX expenses_group ON expenses(group_id);
CREATE TABLE expense_users(
  expense_id INTEGER NOT NULL REFERENCES expenses(id), user_id INTEGER NOT NULL REFERENCES users(id),
  weight INTEGER NOT NULL DEFAULT 1, -- ratio: ratio×100; exact: smallest unit of the currency
  PRIMARY KEY(expense_id,user_id));
CREATE TABLE photos(
  id INTEGER PRIMARY KEY AUTOINCREMENT, expense_id INTEGER NOT NULL REFERENCES expenses(id), uploader_id INTEGER NOT NULL REFERENCES users(id), file TEXT NOT NULL, at INTEGER NOT NULL,
  client_key TEXT); -- unique id for sending later when offline, so sending again does not duplicate
CREATE INDEX photos_expense ON photos(expense_id);
CREATE UNIQUE INDEX photos_key ON photos(uploader_id,client_key);

-- ---------- Map and plan ----------
-- Live locations members choose to share: only the last point per person and trip, no route; deleted when they stop. Not in the daily backup
-- sid is the device that shares: once it signs out (or is signed out) it is no longer visible; the last one to tap share counts
-- mode=1 is "while using the app": ends_at is a short lease that is renewed while the page is open; it runs out after closing or switching away, and the row stays so sharing continues on return
CREATE TABLE places(
  user_id INTEGER NOT NULL REFERENCES users(id), group_id INTEGER NOT NULL REFERENCES trip_groups(id), sid TEXT NOT NULL,
  lat REAL NOT NULL, lng REAL NOT NULL, acc INTEGER NOT NULL, at INTEGER NOT NULL, ends_at INTEGER NOT NULL, mode INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id,group_id));
CREATE INDEX places_group ON places(group_id);
-- Places a trip marks on its map (meeting point, hotel…), visible to all members; in the history and in the daily backup
CREATE TABLE spots(
  id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES trip_groups(id), user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL, kind TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', lat REAL NOT NULL, lng REAL NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX spots_group ON spots(group_id);
-- What to do each day. day is NULL while undecided; time is local HH:MM, NULL is no time yet
CREATE TABLE plans(
  id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES trip_groups(id), user_id INTEGER NOT NULL REFERENCES users(id), day TEXT, time TEXT,
  title TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', spot_id INTEGER REFERENCES spots(id), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX plans_group ON plans(group_id);

-- ---------- Chat ----------
-- room: g:trip, d:lower id:higher id (direct messages), s:group
CREATE TABLE messages(
  id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, sender_id INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '', file TEXT, mime TEXT, duration INTEGER,
  w INTEGER, h INTEGER, -- picture size, so its space is reserved before it loads and nothing jumps
  at INTEGER NOT NULL, client_key TEXT,
  reply_to INTEGER, -- the message in the same chat this one replies to
  deleted_at INTEGER); -- deleted by the sender: the content stays but is shown to nobody, and is really deleted when it expires
CREATE INDEX messages_room ON messages(room,id);
CREATE INDEX messages_kind ON messages(room,kind,id);
CREATE UNIQUE INDEX messages_key ON messages(sender_id,client_key);
-- In a direct message each side always has one row; the list on the home page comes from here
CREATE TABLE room_reads(room TEXT NOT NULL, user_id INTEGER NOT NULL, last_id INTEGER NOT NULL, PRIMARY KEY(room,user_id));
CREATE INDEX room_reads_user ON room_reads(user_id,room);
-- Pins: a message belongs to one chat only, so its id is the primary key
CREATE TABLE pins(message_id INTEGER PRIMARY KEY REFERENCES messages(id), room TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), at INTEGER NOT NULL);
CREATE INDEX pins_room ON pins(room);
-- Polls: the question is the body of the message (kind='poll'), options is a JSON array of strings; ends_at is the deadline, closed_at is when the person who started it ended it early
CREATE TABLE polls(message_id INTEGER PRIMARY KEY REFERENCES messages(id), options TEXT NOT NULL, multi INTEGER NOT NULL DEFAULT 0, ends_at INTEGER NOT NULL, closed_at INTEGER);
-- opt is the number of the option, starting at 0
CREATE TABLE poll_votes(
  message_id INTEGER NOT NULL REFERENCES polls(message_id), user_id INTEGER NOT NULL REFERENCES users(id), opt INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(message_id,user_id,opt));
-- Groups: started by people themselves, not part of any trip
CREATE TABLE circles(
  id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL DEFAULT '', report_ratio INTEGER NOT NULL DEFAULT 50, created_at INTEGER NOT NULL);
-- since is the id of the last message when they joined, earlier ones are not visible; muted_at and mutes work as in members
CREATE TABLE circle_members(
  circle_id INTEGER NOT NULL REFERENCES circles(id), user_id INTEGER NOT NULL REFERENCES users(id), added_by INTEGER NOT NULL REFERENCES users(id),
  since INTEGER NOT NULL, admin INTEGER NOT NULL DEFAULT 0, notify INTEGER NOT NULL DEFAULT 1, joined_at INTEGER NOT NULL, left_at INTEGER, muted_at INTEGER, mutes INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(circle_id,user_id));
CREATE INDEX circle_members_user ON circle_members(user_id,left_at);

-- ---------- Reports and reviews ----------
-- The pages never show who reported, but it is recorded here. outcome: NULL while open, muted once it counted, withdrawn if taken back
CREATE TABLE reports(
  id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES trip_groups(id), target_id INTEGER NOT NULL REFERENCES users(id), reporter_id INTEGER NOT NULL REFERENCES users(id),
  message_id INTEGER, reason TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, closed_at INTEGER, outcome TEXT);
CREATE INDEX reports_target ON reports(group_id,target_id,closed_at);
CREATE INDEX reports_message ON reports(message_id);
-- Reports in groups and direct messages. outcome works as in reports; a direct message report counts right away, and closed_at is NULL until it is withdrawn
CREATE TABLE room_reports(
  id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, target_id INTEGER NOT NULL REFERENCES users(id), reporter_id INTEGER NOT NULL REFERENCES users(id),
  message_id INTEGER, reason TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, closed_at INTEGER, outcome TEXT);
CREATE INDEX room_reports_target ON room_reports(room,target_id,closed_at);
CREATE INDEX room_reports_message ON room_reports(message_id);
-- Anonymous reviews: the pages never show who wrote them, author_id can tell. Editing and deleting never overwrite the old one, they only set ended_at
CREATE TABLE reviews(
  id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES trip_groups(id), target_id INTEGER NOT NULL REFERENCES users(id), author_id INTEGER NOT NULL REFERENCES users(id),
  stars INTEGER NOT NULL, body TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, ended_at INTEGER);
CREATE INDEX reviews_target ON reviews(target_id,ended_at);

-- ---------- Cleaning up and site admin ----------
-- Removed files, really deleted only after a while so that backups can be restored completely
CREATE TABLE trash(file TEXT PRIMARY KEY, at INTEGER NOT NULL);
-- Expiring photos: only chats that were notified have a row. base is the end date at the time of the notice (starts over if it changes), due is the day of deletion, told is how many days were left at the last notice
CREATE TABLE photo_expiry(room TEXT PRIMARY KEY, base TEXT NOT NULL, due TEXT NOT NULL, told INTEGER NOT NULL);
-- Settings a site admin can change on the site, v is JSON
CREATE TABLE settings(k TEXT PRIMARY KEY, v TEXT NOT NULL);
-- Every change by a site admin: who, when and what (data is JSON, see Change in shared/types.ts)
CREATE TABLE admin_log(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), data TEXT NOT NULL, at INTEGER NOT NULL);

-- These records can only be added: expense history, join records and site admin changes cannot be edited or deleted
CREATE TRIGGER activity_no_update BEFORE UPDATE ON activity BEGIN SELECT RAISE(ABORT,'activity is append-only'); END;
CREATE TRIGGER activity_no_delete BEFORE DELETE ON activity BEGIN SELECT RAISE(ABORT,'activity is append-only'); END;
CREATE TRIGGER joins_no_update BEFORE UPDATE ON joins BEGIN SELECT RAISE(ABORT,'joins is append-only'); END;
CREATE TRIGGER joins_no_delete BEFORE DELETE ON joins BEGIN SELECT RAISE(ABORT,'joins is append-only'); END;
CREATE TRIGGER admin_log_no_update BEFORE UPDATE ON admin_log BEGIN SELECT RAISE(ABORT,'admin_log is append-only'); END;
CREATE TRIGGER admin_log_no_delete BEFORE DELETE ON admin_log BEGIN SELECT RAISE(ABORT,'admin_log is append-only'); END;
