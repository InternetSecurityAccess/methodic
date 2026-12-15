'use strict';

/**
 * Контроллер загрузки файлов.
 * Маршруты: POST /admin/:id/upload
 */

const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const fs = require('fs');
const db = require('../database/db');
const { safeParse } = require('../utils/helpers');

const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const ALLOWED_EXTENSIONS = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.odt', '.ods', '.odp', '.zip']);

/**
 * Генерация уникального имени файла (UUID).
 */
function generateFilename(originalname) {
  const ext = path.extname(originalname).toLowerCase();
  return crypto.randomUUID() + ext;
}

/**
 * Безопасное получение оригинального имени файла.
 * На Windows multer может вернуть Buffer или строку с неверной кодировкой.
 * Обработка: Buffer (UTF-8), строка-мошибейдж (UTF-8 байты как Latin-1).
 * @param {string|Buffer} name
 * @returns {string}
 */
function safeOriginalName(name) {
  // 1. Buffer → декодируем как UTF-8
  if (Buffer.isBuffer(name)) {
    return name.toString('utf8');
  }

  // 2. Строка — проверяем на мошибейдж
  // Паттерн: Ñ, Ð, Â, ¤ — характерные символы для UTF-8 байтов 0x80-0xFF,
  // интерпретированных как Latin-1 / Windows-1251
  if (typeof name !== 'string') return String(name);

  // Быстрый чек: если нет характерных символов мошибейджа — возвращаем как есть
  if (!/[ÑÐÂ¤]/.test(name)) return name;

  // Декодируем: Latin-1 → байты → UTF-8
  try {
    const bytes = Buffer.from(name, 'latin1');
    const decoded = bytes.toString('utf8');
    // Если после декодирования появилась кириллица — возвращаем
    if (/[\u0400-\u04FF]/.test(decoded)) return decoded;
  } catch (e) {
    // Если декодирование не удалось — возвращаем исходную строку
  }

  return name;
}

/**
 * Конфигурация multer для загрузки файлов.
 */
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    cb(null, generateFilename(file.originalname));
  },
});

const uploadMiddleware = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB
  fileFilter: (req, file, cb) => {
    const ext = path.extname(safeOriginalName(file.originalname)).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return cb(new Error('Недопустимый тип файла'));
    }
    cb(null, true);
  },
});

/**
 * POST /admin/:id/upload — загрузка файлов к программе.
 * @type {import('express').RequestHandler}
 */
const ALLOWED_UPLOAD_FIELDS = ['link_opop', 'link_documents'];

function handleUpload(req, res) {
  const row = db.prepare('SELECT * FROM programs WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).send('Запись не найдена');

  const uploaded = (req.files && Array.isArray(req.files) ? req.files : []).map(file => ({
    name: safeOriginalName(file.originalname),
    url: `/uploads/${file.filename}`,
  }));
  if (!uploaded.length) return res.status(400).send('Файлы не выбраны');

  // Документы загружаются в выбранную категорию справочника.
  if (req.body.category_id) {
    const category = db.prepare(
      'SELECT id FROM reference_values WHERE id = ? AND type = ? AND is_active = 1'
    ).get(req.body.category_id, 'document_category');
    if (!category) return res.status(400).send('Категория не найдена или неактивна');
    const insert = db.prepare('INSERT INTO program_documents (program_id, category_id, name, url, sort_order) VALUES (?, ?, ?, ?, ?)');
    const nextOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM program_documents WHERE program_id = ? AND category_id = ?').get(row.id, category.id).n;
    const save = db.transaction(files => files.forEach((file, index) => insert.run(row.id, category.id, file.name, file.url, nextOrder + index)));
    save(uploaded);
    return res.json({ ok: true, uploaded: uploaded.length });
  }

  // ОПОП остаётся отдельной группой, как и раньше.
  const field = req.body.field;
  if (field !== 'link_opop') return res.status(400).send('Некорректная группа загрузки');
  const files = safeParse(row.link_opop);
  files.push(...uploaded);
  db.prepare('UPDATE programs SET link_opop = ? WHERE id = ?').run(JSON.stringify(files), row.id);
  res.json({ ok: true, uploaded: uploaded.length });
}

function deleteDocument(req, res) {
  const document = db.prepare('SELECT url FROM program_documents WHERE id = ? AND program_id = ?').get(req.params.documentId, req.params.id);
  if (!document) return res.status(404).send('Документ не найден');
  db.prepare('DELETE FROM program_documents WHERE id = ? AND program_id = ?').run(req.params.documentId, req.params.id);
  const fileName = path.basename(document.url || '');
  if (String(document.url || '').startsWith('/uploads/') && fileName && fileName === path.basename(document.url)) {
    const diskPath = path.join(UPLOAD_DIR, fileName);
    if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
  }
  res.status(204).end();
}

/**
 * POST /admin/internal/delete-file — удаление файла с диска.
 * Вызывается из клиента при удалении файлов ОПОП.
 */
function deleteDiskFile(req, res) {
  const fileName = req.body && req.body.fileName;
  if (!fileName) return res.status(400).send('Не указано имя файла');
  const diskPath = path.join(UPLOAD_DIR, fileName);
  try {
    if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
  } catch (e) {
    console.error('Ошибка удаления файла с диска:', e.message);
  }
  res.json({ ok: true });
}

module.exports = { upload: uploadMiddleware.array('files', 50), handleUpload, deleteDocument, deleteDiskFile };
