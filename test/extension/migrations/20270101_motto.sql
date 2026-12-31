-- The same column and table as in register.ts, for D1. A date in the name sorts it after the ones of the core
ALTER TABLE users ADD COLUMN motto TEXT;
CREATE TABLE mottos(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), motto TEXT NOT NULL, at INTEGER NOT NULL);
