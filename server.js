'use strict';

/**
 * Express-сервер — раздача статистики, главная страница, API файлов,
 * админка, загрузка файлов, единая правда данных в Node.js.
 */

require('dotenv').config();

const express = require('express');
const path = require('path');
const session = require('express-session');
const config = require('./utils/config');
const db = require('./database/db');
const { prepareIndexData } = require('./controllers/home');
const { getFileGroups } = require('./controllers/files');
const { exportCsv } = require('./controllers/export');
const { index: adminIndex, newForm, create, editForm, update, remove } = require('./controllers/admin');
const { upload, handleUpload, deleteDocument } = require('./controllers/upload');
const { loginForm, login, logout } = require('./controllers/auth');
const { requireAuth } = require('./middleware/auth');
const { index: referencesIndex, create: refCreate, update: refUpdate, remove: refRemove, move: refMove, toggle: refToggle } = require('./controllers/references');
const { index: specialtiesIndex, create: specCreate, update: specUpdate, remove: specRemove, move: specMove } = require('./controllers/specialties');

config.validateConfig();
const PORT = config.PORT;
const HOST = config.HOST;

/**
 * Проверка: приватный ли IP-адрес (для доступа к кнопке "Документы").
 * @param {string} ip
 * @returns {boolean}
 */
function isPrivateIp(ip) {
  if (ip === '::1') return true;
  const octets = String(ip).split('.').map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [first, second] = octets;
  return first === 10 || first === 127 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168);
}

/**
 * Определить, идёт ли запрос с локального IP.
 * @param {import('express').Request} req
 * @returns {boolean}
 */
function isLocal(req) {
  const ip = String(req.socket?.remoteAddress || req.ip || '').replace(/^::ffff:/, '');
  return isPrivateIp(ip);
}

const app = express();

// ---------- Настройки ----------
app.set('trust proxy', process.env.TRUST_PROXY === '1' ? 1 : false);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('view cache', true);
app.disable('x-powered-by');

// ---------- Сессии ----------
app.use(session({
  secret: config.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
 // cookie: { httpOnly: true, sameSite: 'lax', secure: config.isProduction, maxAge: 86400000 },
}));

// ---------- Middleware ----------
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ---------- Безопасность: CSP заголовки ----------
app.use(function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// ---------- Статика ----------
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '1d',
  dotfiles: 'ignore',
}));

// ---------- Раздача загруженных файлов ----------
app.get('/uploads/:file', (req, res) => {
  const fileName = path.basename(req.params.file);
  if (fileName !== req.params.file) return res.status(400).send('Invalid filename');
  const file = path.join(__dirname, 'public', 'uploads', fileName);
  res.sendFile(file, (err) => {
    if (err) res.status(404).send('Файл не найден');
  });
});

// ---------- API ----------
app.get('/api/specialties', function (req, res) {
  const items = db.prepare(`
    SELECT s.id, s.code, s.name, s.level_id, s.duration_id, s.form_id,
           lv.value AS level_name, du.value AS duration_name, fo.value AS form_name
    FROM "specialties" s
    LEFT JOIN "reference_values" lv ON lv.id = s.level_id AND lv.type = 'level'
    LEFT JOIN "reference_values" du ON du.id = s.duration_id AND du.type = 'duration'
    LEFT JOIN "reference_values" fo ON fo.id = s.form_id AND fo.type = 'form'
    ORDER BY s.sort_order, s.code, s.id
  `).all();
  res.json(items);
});

// ---------- Публичные маршруты ----------
app.get('/', (req, res) => {
  const showDocs = isLocal(req);
  const data = prepareIndexData(req, showDocs);
  res.render('index', data);
});

app.get('/api/files/:id', getFileGroups);
app.get('/export', exportCsv);

// ---------- Маршруты админки ----------
app.get('/admin/login', loginForm);
app.post('/admin/login', login);
app.post('/admin/logout', requireAuth, logout);

app.get('/admin', requireAuth, adminIndex);
app.get('/admin/new', requireAuth, newForm);
app.post('/admin', requireAuth, create);
app.get('/admin/:id/edit', requireAuth, editForm);
app.post('/admin/:id/edit', requireAuth, update);
app.post('/admin/:id/delete', requireAuth, remove);
app.post('/admin/:id/upload', requireAuth, upload, handleUpload);
app.post('/admin/:id/documents/:documentId/delete', requireAuth, deleteDocument);

// ---------- Справочники ----------
app.get('/admin/references', requireAuth, referencesIndex);
app.post('/admin/references', requireAuth, refCreate);
app.post('/admin/references/:id/edit', requireAuth, refUpdate);
app.post('/admin/references/:id/delete', requireAuth, refRemove);
app.post('/admin/references/:id/move', requireAuth, refMove);
app.post('/admin/references/:id/toggle', requireAuth, refToggle);

app.get('/admin/specialties', requireAuth, specialtiesIndex);
app.post('/admin/specialties', requireAuth, specCreate);
app.post('/admin/specialties/:id/edit', requireAuth, specUpdate);
app.post('/admin/specialties/:id/delete', requireAuth, specRemove);
app.post('/admin/specialties/:id/move', requireAuth, specMove);

// ---------- 404 ----------
app.use((req, res) => res.status(404).send('Страница не найдена'));

// ---------- Единый error handler ----------
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err.message, '\n', err.stack);
  res.status(500).send('Внутренняя ошибка сервера');
});

app.listen(PORT, HOST, () => console.log(`http://${HOST}:${PORT}`));
