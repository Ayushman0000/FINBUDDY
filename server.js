
import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import Database from 'better-sqlite3';
import mime from 'mime-types';
import cors from 'cors';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 8080;
const JWT_SECRET = process.env.JWT_SECRET || 'devsecret';
const APP_NAME = process.env.APP_NAME || 'FinBuddy';

// --- Security & parsing ---
app.use(helmet());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(cors({ origin: false })); // same-origin

const limiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
});
app.use('/api/', limiter);

// --- Static ---
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// --- DB setup (SQLite) ---
const dbFile = path.join(__dirname, 'finbuddy.sqlite');
const db = new Database(dbFile);
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  category TEXT NOT NULL,
  note TEXT,
  date TEXT NOT NULL,
  payment_method TEXT,
  receipt_path TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS budgets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  period TEXT NOT NULL,
  amount REAL NOT NULL,
  start TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  target REAL NOT NULL,
  saved REAL NOT NULL DEFAULT 0,
  deadline TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  bill_from TEXT NOT NULL,
  bill_to TEXT NOT NULL,
  items_json TEXT NOT NULL,
  total REAL NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(user_id) REFERENCES users(id)
);
`);

// --- Helpers ---
function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

function authMiddleware(req, res, next) {
  const token = req.cookies['fb_token'];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

// Multer for receipts
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, 'uploads', String(req.user?.id || 'anon'));
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = mime.extension(file.mimetype) || 'bin';
    const name = Date.now() + '-' + Math.random().toString(36).slice(2) + '.' + ext;
    cb(null, name);
  }
});
const upload = multer({ storage });

// --- Auth routes ---
app.post('/api/auth/register', (req,res)=>{
  const { name, email, password } = req.body;
  if(!name || !email || !password) return res.status(400).json({ error:'Missing fields'});
  const hash = bcrypt.hashSync(password, 10);
  try {
    const stmt = db.prepare('INSERT INTO users (name,email,password_hash) VALUES (?,?,?)');
    const info = stmt.run(name.trim(), email.toLowerCase().trim(), hash);
    const token = signToken({ id: info.lastInsertRowid, name, email: email.toLowerCase() });
    res.cookie('fb_token', token, { httpOnly: true, sameSite: 'lax', maxAge: 7*24*3600*1000 });
    res.json({ id: info.lastInsertRowid, name, email });
  } catch (e) {
    if (String(e).includes('UNIQUE')) return res.status(409).json({ error: 'Email already registered' });
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/auth/login', (req,res)=>{
  const { email, password } = req.body;
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase().trim());
  if(!row) return res.status(401).json({ error: 'Invalid credentials' });
  const ok = bcrypt.compareSync(password, row.password_hash);
  if(!ok) return res.status(401).json({ error: 'Invalid credentials' });
  const token = signToken({ id: row.id, name: row.name, email: row.email });
  res.cookie('fb_token', token, { httpOnly: true, sameSite: 'lax', maxAge: 7*24*3600*1000 });
  res.json({ id: row.id, name: row.name, email: row.email });
});

app.post('/api/auth/logout', (req,res)=>{
  res.clearCookie('fb_token');
  res.json({ ok: true });
});

app.get('/api/auth/me', authMiddleware, (req,res)=>{
  const u = db.prepare('SELECT id,name,email,created_at FROM users WHERE id=?').get(req.user.id);
  res.json(u);
});

// --- Expense routes ---
app.post('/api/expenses', authMiddleware, upload.single('receipt'), (req,res)=>{
  const { amount, category, note, date, payment_method } = req.body;
  const a = Number(amount);
  if (!a || !category || !date) return res.status(400).json({ error:'Bad fields' });
  const receipt_path = req.file ? path.relative(path.join(__dirname), req.file.path) : null;
  const info = db.prepare(`INSERT INTO expenses (user_id,amount,category,note,date,payment_method,receipt_path) VALUES (?,?,?,?,?,?,?)`)
    .run(req.user.id, a, category, note || null, date, payment_method || null, receipt_path);
  const row = db.prepare('SELECT * FROM expenses WHERE id=?').get(info.lastInsertRowid);
  res.json(row);
});

app.get('/api/expenses', authMiddleware, (req,res)=>{
  const rows = db.prepare('SELECT * FROM expenses WHERE user_id=? ORDER BY date DESC, id DESC').all(req.user.id);
  res.json(rows);
});

app.delete('/api/expenses/:id', authMiddleware, (req,res)=>{
  const info = db.prepare('DELETE FROM expenses WHERE id=? AND user_id=?').run(req.params.id, req.user.id);
  res.json({ deleted: info.changes });
});

// Export CSV
app.get('/api/expenses.csv', authMiddleware, (req,res)=>{
  const rows = db.prepare('SELECT amount,category,note,date,payment_method FROM expenses WHERE user_id=? ORDER BY date DESC').all(req.user.id);
  const header = "amount,category,note,date,payment_method\n";
  const body = rows.map(r=>[r.amount, r.category, (r.note||'').replace(/"/g,'""'), r.date, r.payment_method||''].map(v=>`"${String(v)}"`).join(',')).join('\n');
  res.setHeader('Content-Type','text/csv');
  res.setHeader('Content-Disposition','attachment; filename="expenses.csv"');
  res.send(header+body);
});

// --- Budgets ---
app.post('/api/budgets', authMiddleware, (req,res)=>{
  const { period, amount, start } = req.body;
  const info = db.prepare('INSERT INTO budgets (user_id, period, amount, start) VALUES (?,?,?,?)')
    .run(req.user.id, period, Number(amount), start);
  const row = db.prepare('SELECT * FROM budgets WHERE id=?').get(info.lastInsertRowid);
  res.json(row);
});
app.get('/api/budgets', authMiddleware, (req,res)=>{
  const rows = db.prepare('SELECT * FROM budgets WHERE user_id=? ORDER BY created_at DESC').all(req.user.id);
  res.json(rows);
});
app.delete('/api/budgets/:id', authMiddleware, (req,res)=>{
  const info = db.prepare('DELETE FROM budgets WHERE id=? AND user_id=?').run(req.params.id, req.user.id);
  res.json({ deleted: info.changes });
});

// --- Goals ---
app.post('/api/goals', authMiddleware, (req,res)=>{
  const { title, target, deadline } = req.body;
  const info = db.prepare('INSERT INTO goals (user_id,title,target,deadline,saved) VALUES (?,?,?,?,0)')
    .run(req.user.id, title, Number(target), deadline);
  const row = db.prepare('SELECT * FROM goals WHERE id=?').get(info.lastInsertRowid);
  res.json(row);
});
app.get('/api/goals', authMiddleware, (req,res)=>{
  const rows = db.prepare('SELECT * FROM goals WHERE user_id=? ORDER BY created_at DESC').all(req.user.id);
  res.json(rows);
});
app.post('/api/goals/:id/saved', authMiddleware, (req,res)=>{
  const { delta } = req.body;
  const g = db.prepare('SELECT * FROM goals WHERE id=? AND user_id=?').get(req.params.id, req.user.id);
  if(!g) return res.status(404).json({ error:'Not found' });
  const saved = Math.max(0, Math.min(g.target, Number(g.saved) + Number(delta)));
  db.prepare('UPDATE goals SET saved=? WHERE id=?').run(saved, g.id);
  res.json({ id: g.id, saved });
});
app.delete('/api/goals/:id', authMiddleware, (req,res)=>{
  const info = db.prepare('DELETE FROM goals WHERE id=? AND user_id=?').run(req.params.id, req.user.id);
  res.json({ deleted: info.changes });
});

// --- Invoices ---
app.post('/api/invoices', authMiddleware, (req,res)=>{
  const { date, bill_from, bill_to, items } = req.body;
  const items_json = JSON.stringify(items || []);
  const total = (items||[]).reduce((s,i)=> s + (Number(i.qty)||0)*(Number(i.rate)||0), 0);
  const info = db.prepare('INSERT INTO invoices (user_id,date,bill_from,bill_to,items_json,total) VALUES (?,?,?,?,?,?)')
    .run(req.user.id, date, bill_from, bill_to, items_json, total);
  const row = db.prepare('SELECT * FROM invoices WHERE id=?').get(info.lastInsertRowid);
  res.json(row);
});
app.get('/api/invoices', authMiddleware, (req,res)=>{
  const rows = db.prepare('SELECT * FROM invoices WHERE user_id=? ORDER BY created_at DESC').all(req.user.id);
  res.json(rows);
});
// PDF generation
app.get('/api/invoices/:id/pdf', authMiddleware, async (req,res)=>{
  const inv = db.prepare('SELECT * FROM invoices WHERE id=? AND user_id=?').get(req.params.id, req.user.id);
  if(!inv) return res.status(404).send('Not found');
  const PDFDocument = (await import('pdfkit')).default;
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  res.setHeader('Content-Type','application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="invoice-${inv.id}.pdf"`);
  doc.pipe(res);
  doc.fontSize(20).text(`${APP_NAME} — INVOICE`, { align:'left' });
  doc.moveDown();
  doc.fontSize(10).text(`Date: ${inv.date}`);
  doc.moveDown();
  doc.fontSize(12).text('From:'); doc.fontSize(10).text(inv.bill_from); doc.moveDown(0.5);
  doc.fontSize(12).text('To:'); doc.fontSize(10).text(inv.bill_to); doc.moveDown();
  doc.fontSize(12).text('Items'); doc.moveDown(0.5);
  const items = JSON.parse(inv.items_json||'[]');
  items.forEach((it,i)=>{
    doc.fontSize(10).text(`${i+1}. ${it.description} — Qty ${it.qty} × ₹${it.rate} = ₹${(Number(it.qty)||0)*(Number(it.rate)||0)}`);
  });
  doc.moveDown();
  doc.fontSize(12).text(`Total: ₹${inv.total}`, { align:'right' });
  doc.end();
});

// --- Fallback to index.html ---
app.get('*', (req,res)=>{
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, ()=>{
  console.log(`✅ ${APP_NAME} server running on http://localhost:${PORT}`);
});
