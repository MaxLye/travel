-- 资料表的样子（Cloudflare D1）。Node 版用的 MySQL 在 server/mysql.ts，两边要一起改；以后要改就在这个资料夹加新的档案，不要动这一个
-- 金额一律是该币别的最小单位整数；时间是毫秒；日期是 YYYY-MM-DD；AUTOINCREMENT 保证编号不会重复使用

-- ---------- 账号 ----------
CREATE TABLE users(
  id INTEGER PRIMARY KEY AUTOINCREMENT, login TEXT NOT NULL, login_key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, pass TEXT NOT NULL, created_at INTEGER NOT NULL,
  is_ward INTEGER NOT NULL DEFAULT 0, -- 代管成员，不能登录
  theme TEXT,
  lang TEXT, -- zh-cn、zh-tw、en
  clock INTEGER, -- 12 或 24 小时制，NULL 是 24
  map TEXT, -- 自己要用哪一家地图，NULL 跟着团
  map_look TEXT, -- 地图的深浅色：light、dark，NULL 跟随系统
  avatar TEXT, -- 头像档名的编号（不含副档名），NULL 就用名字缩写
  admin INTEGER NOT NULL DEFAULT 0, -- 站长，只能用 scripts/admin.ts 改
  pass_temp INTEGER, -- 站长重设的临时密码到什么时候有效，NULL 就是自己设的密码。用临时密码登录后要先设新密码，才算登录
  deleted_at INTEGER); -- 自己删除账号的时间
CREATE TABLE sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE contacts(
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), type TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', value TEXT NOT NULL);
CREATE INDEX contacts_user ON contacts(user_id);
-- 备注名：每个人可以给别人取一个自己看得懂的名字，只有自己看得到
CREATE TABLE aliases(user_id INTEGER NOT NULL REFERENCES users(id), target_id INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL, PRIMARY KEY(user_id,target_id));
-- 收推播的装置，每人最多留 10 台，依时间保留最新的
CREATE TABLE push_subs(endpoint TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), p256dh TEXT NOT NULL, auth TEXT NOT NULL, at INTEGER NOT NULL DEFAULT 0);
CREATE INDEX push_subs_user ON push_subs(user_id);
-- 两步验证：confirmed=0 是还在设定中；last_step 记住用过的时段，同一组验证码不能用两次
CREATE TABLE twofa(
  user_id INTEGER PRIMARY KEY REFERENCES users(id), secret TEXT NOT NULL, confirmed INTEGER NOT NULL DEFAULT 0, last_step INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
-- 备用码只存杂凑值，用过就删
CREATE TABLE recovery_codes(user_id INTEGER NOT NULL REFERENCES users(id), hash TEXT NOT NULL, PRIMARY KEY(user_id,hash));
CREATE TABLE passkeys(
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), public_key TEXT NOT NULL, counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT NOT NULL DEFAULT '', name TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER);
CREATE INDEX passkeys_user ON passkeys(user_id);
-- 登录或设定做到一半的状态，5 分钟内有效、只能用一次
CREATE TABLE auth_steps(token_hash TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id INTEGER REFERENCES users(id), data TEXT NOT NULL DEFAULT '', expires_at INTEGER NOT NULL);
CREATE INDEX auth_steps_expires ON auth_steps(expires_at);
CREATE INDEX auth_steps_user ON auth_steps(user_id);

-- ---------- 团 ----------
CREATE TABLE trip_groups(
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, base TEXT NOT NULL, rates TEXT NOT NULL DEFAULT '{}', start_date TEXT, end_date TEXT,
  owner_id INTEGER NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL,
  report_ratio INTEGER NOT NULL DEFAULT 50, -- 同团其他正式团员有百分之几检举，就在群聊禁言
  map TEXT NOT NULL DEFAULT 'osm', -- 团主替团选的地图
  locked_at INTEGER, -- 锁团的时间，NULL 就是没锁。锁住后整个团只能看，只剩聊天和还款
  about TEXT NOT NULL DEFAULT ''); -- 这趟旅程的目的与方向
CREATE TABLE members(
  group_id INTEGER NOT NULL REFERENCES trip_groups(id), user_id INTEGER NOT NULL REFERENCES users(id), status TEXT NOT NULL DEFAULT 'active',
  can_expenses INTEGER NOT NULL DEFAULT 0, can_members INTEGER NOT NULL DEFAULT 0, can_spots INTEGER NOT NULL DEFAULT 0, -- 团主给的权限：管账目、管成员、管地图地点
  notify_chat INTEGER NOT NULL DEFAULT 1, notify_expense INTEGER NOT NULL DEFAULT 1,
  joined_at INTEGER NOT NULL, ended_at INTEGER, guardian_id INTEGER REFERENCES users(id), added_by INTEGER REFERENCES users(id),
  muted_at INTEGER, mutes INTEGER NOT NULL DEFAULT 0, -- muted_at 有值就是禁言中，mutes 是累计次数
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

-- ---------- 账目 ----------
CREATE TABLE expenses(
  id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES trip_groups(id), kind TEXT NOT NULL DEFAULT 'expense', title TEXT NOT NULL,
  place TEXT NOT NULL DEFAULT '', date TEXT NOT NULL, time TEXT, -- 时间只有还款才有，当地时间 HH:MM:SS
  amount INTEGER NOT NULL, currency TEXT NOT NULL, payer_id INTEGER NOT NULL REFERENCES users(id),
  note TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1, created_by INTEGER NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL, deleted_at INTEGER, client_key TEXT NOT NULL,
  split TEXT NOT NULL DEFAULT 'equal', -- equal | ratio | exact
  confirm_by INTEGER REFERENCES users(id), -- 锁团后提交的还款在等谁确认，NULL 就是已经算数
  UNIQUE(created_by,client_key));
CREATE INDEX expenses_group ON expenses(group_id);
CREATE TABLE expense_users(
  expense_id INTEGER NOT NULL REFERENCES expenses(id), user_id INTEGER NOT NULL REFERENCES users(id),
  weight INTEGER NOT NULL DEFAULT 1, -- ratio：比例×100；exact：该币别最小单位
  PRIMARY KEY(expense_id,user_id));
CREATE TABLE photos(
  id INTEGER PRIMARY KEY AUTOINCREMENT, expense_id INTEGER NOT NULL REFERENCES expenses(id), uploader_id INTEGER NOT NULL REFERENCES users(id), file TEXT NOT NULL, at INTEGER NOT NULL,
  client_key TEXT); -- 离线补送用的唯一编号，重送时不会重复
CREATE INDEX photos_expense ON photos(expense_id);
CREATE UNIQUE INDEX photos_key ON photos(uploader_id,client_key);

-- ---------- 地图与行程 ----------
-- 团员自愿分享的即时位置：每人每团只有最后一个点，不留路线；停止就删除。不放进每日备份
-- sid 是哪一台装置在分享：那台登出（或被登出）就看不到了；最后按「分享」的那台说了算
-- mode=1 是「正在使用的时候」：ends_at 是短短的租期，开着画面时一直续；关掉、切走就到期，这一笔留着，回来才会接着分享
CREATE TABLE places(
  user_id INTEGER NOT NULL REFERENCES users(id), group_id INTEGER NOT NULL REFERENCES trip_groups(id), sid TEXT NOT NULL,
  lat REAL NOT NULL, lng REAL NOT NULL, acc INTEGER NOT NULL, at INTEGER NOT NULL, ends_at INTEGER NOT NULL, mode INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id,group_id));
CREATE INDEX places_group ON places(group_id);
-- 团自己标在地图上的地点（集合点、住宿…），团员都看得到；记在时间线，也进每日备份
CREATE TABLE spots(
  id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES trip_groups(id), user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL, kind TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', lat REAL NOT NULL, lng REAL NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX spots_group ON spots(group_id);
-- 每天要做的事。day 是 NULL 就是还没定哪一天；time 是当地时间 HH:MM，NULL 是没定时间
CREATE TABLE plans(
  id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES trip_groups(id), user_id INTEGER NOT NULL REFERENCES users(id), day TEXT, time TEXT,
  title TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', spot_id INTEGER REFERENCES spots(id), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX plans_group ON plans(group_id);

-- ---------- 聊天 ----------
-- room：g:团、d:小号:大号（私讯）、s:小群
CREATE TABLE messages(
  id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, sender_id INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '', file TEXT, mime TEXT, duration INTEGER,
  w INTEGER, h INTEGER, -- 图片的宽高，载入前先留好位置，画面不会跳
  at INTEGER NOT NULL, client_key TEXT,
  reply_to INTEGER, -- 回复同一个对话里的哪一则
  deleted_at INTEGER); -- 自己删除的：内容还在，只是不再给任何人看，到期才真的删
CREATE INDEX messages_room ON messages(room,id);
CREATE INDEX messages_kind ON messages(room,kind,id);
CREATE UNIQUE INDEX messages_key ON messages(sender_id,client_key);
-- 私讯双方一定各有一笔，首页的私讯清单就从这里找
CREATE TABLE room_reads(room TEXT NOT NULL, user_id INTEGER NOT NULL, last_id INTEGER NOT NULL, PRIMARY KEY(room,user_id));
CREATE INDEX room_reads_user ON room_reads(user_id,room);
-- 钉选：一则讯息只属于一个对话，所以讯息编号就是主键
CREATE TABLE pins(message_id INTEGER PRIMARY KEY REFERENCES messages(id), room TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), at INTEGER NOT NULL);
CREATE INDEX pins_room ON pins(room);
-- 投票：题目是那则讯息（kind='poll'）的 body，选项是 JSON 字串阵列；ends_at 是截止时间，closed_at 是发起人提早结束的时间
CREATE TABLE polls(message_id INTEGER PRIMARY KEY REFERENCES messages(id), options TEXT NOT NULL, multi INTEGER NOT NULL DEFAULT 0, ends_at INTEGER NOT NULL, closed_at INTEGER);
-- opt 是第几个选项，从 0 开始
CREATE TABLE poll_votes(
  message_id INTEGER NOT NULL REFERENCES polls(message_id), user_id INTEGER NOT NULL REFERENCES users(id), opt INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(message_id,user_id,opt));
-- 小群：使用者自己挑人开的群，不属于哪个团
CREATE TABLE circles(
  id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL DEFAULT '', report_ratio INTEGER NOT NULL DEFAULT 50, created_at INTEGER NOT NULL);
-- since 是加入时最后一则讯息的编号，之前的看不到；muted_at、mutes 跟 members 一样
CREATE TABLE circle_members(
  circle_id INTEGER NOT NULL REFERENCES circles(id), user_id INTEGER NOT NULL REFERENCES users(id), added_by INTEGER NOT NULL REFERENCES users(id),
  since INTEGER NOT NULL, admin INTEGER NOT NULL DEFAULT 0, notify INTEGER NOT NULL DEFAULT 1, joined_at INTEGER NOT NULL, left_at INTEGER, muted_at INTEGER, mutes INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(circle_id,user_id));
CREATE INDEX circle_members_user ON circle_members(user_id,left_at);

-- ---------- 检举与评价 ----------
-- 画面上不显示是谁检举的，这里都记着。outcome：还没结束是 NULL，muted 已成立，withdrawn 自己撤回
CREATE TABLE reports(
  id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES trip_groups(id), target_id INTEGER NOT NULL REFERENCES users(id), reporter_id INTEGER NOT NULL REFERENCES users(id),
  message_id INTEGER, reason TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, closed_at INTEGER, outcome TEXT);
CREATE INDEX reports_target ON reports(group_id,target_id,closed_at);
CREATE INDEX reports_message ON reports(message_id);
-- 小群与私讯的检举。outcome 跟 reports 一样；私讯是检举了就成立，还没撤回的 closed_at 是 NULL
CREATE TABLE room_reports(
  id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, target_id INTEGER NOT NULL REFERENCES users(id), reporter_id INTEGER NOT NULL REFERENCES users(id),
  message_id INTEGER, reason TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, closed_at INTEGER, outcome TEXT);
CREATE INDEX room_reports_target ON room_reports(room,target_id,closed_at);
CREATE INDEX room_reports_message ON room_reports(message_id);
-- 匿名评价：画面上不显示是谁写的，author_id 可以反查。修改和删除都不会盖掉旧的，只写上 ended_at
CREATE TABLE reviews(
  id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES trip_groups(id), target_id INTEGER NOT NULL REFERENCES users(id), author_id INTEGER NOT NULL REFERENCES users(id),
  stars INTEGER NOT NULL, body TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, ended_at INTEGER);
CREATE INDEX reviews_target ON reviews(target_id,ended_at);

-- ---------- 清理与站长 ----------
-- 已移除的档案，保留一阵子才真的删除，让备份能完整还原
CREATE TABLE trash(file TEXT PRIMARY KEY, at INTEGER NOT NULL);
-- 图片到期：已经通知过的对话才有一笔。base 是通知时的回程日期（改了就重新算），due 是删除日期，told 是最近一次通知时剩下几天
CREATE TABLE photo_expiry(room TEXT PRIMARY KEY, base TEXT NOT NULL, due TEXT NOT NULL, told INTEGER NOT NULL);
-- 站长在网站上能改的设定，v 是 JSON
CREATE TABLE settings(k TEXT PRIMARY KEY, v TEXT NOT NULL);
-- 站长的每次改动：谁、什么时候、改了什么（data 是 JSON，见 shared/types.ts 的 Change）
CREATE TABLE admin_log(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), data TEXT NOT NULL, at INTEGER NOT NULL);

-- 记录只能新增：账目异动、入团记录与站长的改动不可修改或删除
CREATE TRIGGER activity_no_update BEFORE UPDATE ON activity BEGIN SELECT RAISE(ABORT,'activity is append-only'); END;
CREATE TRIGGER activity_no_delete BEFORE DELETE ON activity BEGIN SELECT RAISE(ABORT,'activity is append-only'); END;
CREATE TRIGGER joins_no_update BEFORE UPDATE ON joins BEGIN SELECT RAISE(ABORT,'joins is append-only'); END;
CREATE TRIGGER joins_no_delete BEFORE DELETE ON joins BEGIN SELECT RAISE(ABORT,'joins is append-only'); END;
CREATE TRIGGER admin_log_no_update BEFORE UPDATE ON admin_log BEGIN SELECT RAISE(ABORT,'admin_log is append-only'); END;
CREATE TRIGGER admin_log_no_delete BEFORE DELETE ON admin_log BEGIN SELECT RAISE(ABORT,'admin_log is append-only'); END;
