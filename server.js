const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// Ensure uploads directory exists
const UPLOADS_DIR = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// Multer config
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, uuidv4() + ext);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 4 * 1024 * 1024 }, // 4MB
  fileFilter: (req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, allowed.includes(ext));
  },
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// ─── API Routes ────────────────────────────────────────────────────────────────

// GET /api/boards
app.get('/api/boards', (req, res) => {
  const boards = db.prepare(`
    SELECT b.*,
      (SELECT COUNT(*) FROM threads WHERE board_id = b.id) AS thread_count,
      (SELECT COUNT(*) FROM posts p JOIN threads t ON p.thread_id = t.id WHERE t.board_id = b.id) AS post_count
    FROM boards b ORDER BY b.id ASC
  `).all();
  res.json(boards);
});

// GET /api/boards/:slug
app.get('/api/boards/:slug', (req, res) => {
  const board = db.prepare('SELECT * FROM boards WHERE slug = ?').get(req.params.slug);
  if (!board) return res.status(404).json({ error: 'Board not found' });
  res.json(board);
});

// GET /api/boards/:slug/threads?page=1
app.get('/api/boards/:slug/threads', (req, res) => {
  const board = db.prepare('SELECT * FROM boards WHERE slug = ?').get(req.params.slug);
  if (!board) return res.status(404).json({ error: 'Board not found' });

  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = 15;
  const offset = (page - 1) * limit;

  const total = db.prepare('SELECT COUNT(*) as c FROM threads WHERE board_id = ?').get(board.id);
  const threads = db.prepare(`
    SELECT t.*,
      (SELECT p.comment FROM posts p WHERE p.thread_id = t.id ORDER BY p.created_at DESC LIMIT 1) AS last_post_comment,
      (SELECT p.name FROM posts p WHERE p.thread_id = t.id ORDER BY p.created_at DESC LIMIT 1) AS last_post_name
    FROM threads t
    WHERE t.board_id = ?
    ORDER BY t.pinned DESC, t.last_reply_at DESC
    LIMIT ? OFFSET ?
  `).all(board.id, limit, offset);

  // Attach last 3 replies for each thread
  const getLastReplies = db.prepare(`
    SELECT * FROM posts WHERE thread_id = ?
    ORDER BY created_at DESC LIMIT 3
  `);

  const result = threads.map(t => ({
    ...t,
    last_replies: getLastReplies.all(t.id).reverse(),
  }));

  res.json({ board, threads: result, total: total.c, page, pages: Math.ceil(total.c / limit) });
});

// POST /api/boards/:slug/threads
app.post('/api/boards/:slug/threads', upload.single('image'), (req, res) => {
  const board = db.prepare('SELECT * FROM boards WHERE slug = ?').get(req.params.slug);
  if (!board) return res.status(404).json({ error: 'Board not found' });

  const { subject, name, comment } = req.body;
  if (!comment || comment.trim().length === 0) {
    return res.status(400).json({ error: 'Comment is required' });
  }

  const image_path = req.file ? '/uploads/' + req.file.filename : null;
  const image_name = req.file ? req.file.originalname : null;

  const result = db.prepare(`
    INSERT INTO threads (board_id, subject, name, comment, image_path, image_name)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(board.id, subject || null, name || 'Anonymous', comment.trim(), image_path, image_name);

  res.json({ id: result.lastInsertRowid });
});

// GET /api/threads/:id
app.get('/api/threads/:id', (req, res) => {
  const thread = db.prepare(`
    SELECT t.*, b.slug AS board_slug, b.name AS board_name
    FROM threads t JOIN boards b ON t.board_id = b.id
    WHERE t.id = ?
  `).get(req.params.id);
  if (!thread) return res.status(404).json({ error: 'Thread not found' });

  const posts = db.prepare('SELECT * FROM posts WHERE thread_id = ? ORDER BY created_at ASC').all(thread.id);
  res.json({ thread, posts });
});

// POST /api/threads/:id/posts
app.post('/api/threads/:id/posts', upload.single('image'), (req, res) => {
  const thread = db.prepare('SELECT * FROM threads WHERE id = ?').get(req.params.id);
  if (!thread) return res.status(404).json({ error: 'Thread not found' });
  if (thread.locked) return res.status(403).json({ error: 'Thread is locked' });

  const { name, comment } = req.body;
  if (!comment || comment.trim().length === 0) {
    return res.status(400).json({ error: 'Comment is required' });
  }

  const image_path = req.file ? '/uploads/' + req.file.filename : null;
  const image_name = req.file ? req.file.originalname : null;

  const insertPost = db.prepare(`
    INSERT INTO posts (thread_id, name, comment, image_path, image_name)
    VALUES (?, ?, ?, ?, ?)
  `);
  const updateThread = db.prepare(`
    UPDATE threads SET reply_count = reply_count + 1, last_reply_at = unixepoch() WHERE id = ?
  `);

  const txn = db.transaction(() => {
    const result = insertPost.run(thread.id, name || 'Anonymous', comment.trim(), image_path, image_name);
    updateThread.run(thread.id);
    return result.lastInsertRowid;
  });

  const postId = txn();
  res.json({ id: postId });
});

// ─── SPA Fallback ──────────────────────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  const { networkInterfaces } = require('os');
  const nets = networkInterfaces();
  const ips = Object.values(nets).flat().filter(n => n.family === 'IPv4' && !n.internal).map(n => n.address);
  console.log(`Forum running at:`);
  console.log(`  Local:   http://localhost:${PORT}`);
  ips.forEach(ip => console.log(`  Network: http://${ip}:${PORT}`));
});
