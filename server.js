'use strict';

/**
 * Express-сервер — раздача статистики, главная страница, API файлов,
 * админка, загрузка файлов, единая правда данных в Node.js.
 */

require('dotenv').config();

const express = require('express');
const path = require('path');
const fs = require('fs');
const session = require('express-session');
const FileStore = require('session-file-store')(session);
const config = require('./utils/config');
const db = require('./database/db');
const { prepareIndexData } = require('./controllers/home');
const { getFileGroups } = require('./controllers/files');
const { exportCsv } = require('./controllers/export');
const { index: adminIndex, newForm, create, editForm, update, remove } = require('./controllers/admin');
const { upload, handleUpload, deleteDocument, deleteDiskFile } = require('./controllers/upload');
const { loginForm, login, logout } = require('./controllers/auth');
const { requireAuth, requireLocal } = require('./middleware/auth');
const { index: referencesIndex, create: refCreate, update: refUpdate, remove: refRemove, move: refMove, toggle: refToggle } = require('./controllers/references');
const { index: specialtiesIndex, create: specCreate, update: specUpdate, remove: specRemove, move: specMove } = require('./controllers/specialties');
const { index: constructorIndex, newProject, createProject, projectTables, newTable, createTable, deleteProject } = require('./controllers/constructor');
const { viewTable, newRecord, createRecord, editRecord, updateRecord, deleteRecord, exportCsv: constructorExport } = require('./controllers/constructor-data');

config.validateConfig();
const PORT = config.PORT;
const HOST = config.HOST;

const app = express();

// ---------- Настройки ----------
app.set('trust proxy', process.env.TRUST_PROXY === '1' ? 1 : false);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('view cache', true);
app.disable('x-powered-by');

// ---------- Сессии ----------
const sessionsDir = path.join(__dirname, 'sessions');
fs.mkdirSync(sessionsDir, { recursive: true });

app.use(session({
  secret: config.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: new FileStore({ path: sessionsDir }),
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 86400000 },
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
  const data = prepareIndexData(req);
  res.render('index', data);
});

app.get('/api/files/:id', getFileGroups);
app.get('/export', exportCsv);

// ---------- Маршруты админки ----------
app.get('/admin/login', requireLocal, loginForm);
app.post('/admin/login', requireLocal, login);
app.post('/admin/logout', requireAuth, requireLocal, logout);

app.get('/admin', requireAuth, requireLocal, adminIndex);
app.get('/admin/new', requireAuth, requireLocal, newForm);
app.post('/admin', requireAuth, requireLocal, create);
app.get('/admin/:id/edit', requireAuth, requireLocal, editForm);
app.post('/admin/:id/edit', requireAuth, requireLocal, update);
app.post('/admin/:id/delete', requireAuth, requireLocal, remove);
app.post('/admin/:id/upload', requireAuth, requireLocal, upload, handleUpload);
app.post('/admin/:id/documents/:documentId/delete', requireAuth, requireLocal, deleteDocument);
app.post('/admin/internal/delete-file', requireAuth, requireLocal, deleteDiskFile);

// ---------- Справочники ----------
app.get('/admin/references', requireAuth, requireLocal, referencesIndex);
app.post('/admin/references', requireAuth, requireLocal, refCreate);
app.post('/admin/references/:id/edit', requireAuth, requireLocal, refUpdate);
app.post('/admin/references/:id/delete', requireAuth, requireLocal, refRemove);
app.post('/admin/references/:id/move', requireAuth, requireLocal, refMove);
app.post('/admin/references/:id/toggle', requireAuth, requireLocal, refToggle);

app.get('/admin/specialties', requireAuth, requireLocal, specialtiesIndex);
app.post('/admin/specialties', requireAuth, requireLocal, specCreate);
app.post('/admin/specialties/:id/edit', requireAuth, requireLocal, specUpdate);
app.post('/admin/specialties/:id/delete', requireAuth, requireLocal, specRemove);
app.post('/admin/specialties/:id/move', requireAuth, requireLocal, specMove);

// ---------- Конструктор таблиц ----------
app.get('/constructor', requireAuth, requireLocal, constructorIndex);
app.get('/constructor/new', requireAuth, requireLocal, newProject);
app.post('/constructor', requireAuth, requireLocal, createProject);
app.get('/constructor/:id/tables', requireAuth, requireLocal, projectTables);
app.get('/constructor/:id/new-table', requireAuth, requireLocal, newTable);
app.post('/constructor/:id/tables', requireAuth, requireLocal, createTable);
app.post('/constructor/:id/delete', requireAuth, requireLocal, deleteProject);

app.get('/constructor/:projectId/table/:tableName', requireAuth, requireLocal, viewTable);
app.get('/constructor/:projectId/table/:tableName/new', requireAuth, requireLocal, newRecord);
app.post('/constructor/:projectId/table/:tableName', requireAuth, requireLocal, createRecord);
app.get('/constructor/:projectId/table/:tableName/:id/edit', requireAuth, requireLocal, editRecord);
app.post('/constructor/:projectId/table/:tableName/:id/edit', requireAuth, requireLocal, updateRecord);
app.post('/constructor/:projectId/table/:tableName/:id/delete', requireAuth, requireLocal, deleteRecord);
app.get('/constructor/:projectId/table/:tableName/export', requireAuth, requireLocal, constructorExport);

// ---------- 404 ----------
app.use((req, res) => res.status(404).send('Страница не найдена'));

// ---------- Единый error handler ----------
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err.message, '\n', err.stack);
  res.status(500).send('Внутренняя ошибка сервера');
});

app.listen(PORT, HOST, () => console.log(`http://${HOST}:${PORT}`));
