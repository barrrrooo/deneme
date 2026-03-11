const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(path.join(__dirname, 'forum.db'));

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS boards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at INTEGER DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS threads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    subject TEXT,
    name TEXT NOT NULL DEFAULT 'Anonymous',
    comment TEXT NOT NULL,
    image_path TEXT,
    image_name TEXT,
    reply_count INTEGER DEFAULT 0,
    pinned INTEGER DEFAULT 0,
    locked INTEGER DEFAULT 0,
    last_reply_at INTEGER DEFAULT (unixepoch()),
    created_at INTEGER DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    thread_id INTEGER NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT 'Anonymous',
    comment TEXT NOT NULL,
    image_path TEXT,
    image_name TEXT,
    created_at INTEGER DEFAULT (unixepoch())
  );

  CREATE INDEX IF NOT EXISTS idx_threads_board ON threads(board_id, last_reply_at DESC);
  CREATE INDEX IF NOT EXISTS idx_posts_thread ON posts(thread_id, created_at ASC);
`);

// Seed default boards if none exist
const boardCount = db.prepare('SELECT COUNT(*) as c FROM boards').get();
if (boardCount.c === 0) {
  const insertBoard = db.prepare(
    'INSERT INTO boards (slug, name, description) VALUES (?, ?, ?)'
  );
  const boards = [
    ['b', 'Random', 'Anything goes. No rules.'],
    ['tech', 'Technology', 'Computers, programming, and electronics.'],
    ['anime', 'Anime & Manga', 'Japanese animation and comics.'],
    ['g', 'Gaming', 'Video games, board games, and card games.'],
    ['sci', 'Science', 'Science, math, and academia.'],
    ['pol', 'Politics', 'World news, politics, and current events.'],
  ];
  for (const [slug, name, description] of boards) {
    insertBoard.run(slug, name, description);
  }
}

module.exports = db;
