'use strict';

/**
 * Контроллер загрузки файлов.
 * Маршруты: POST /admin/:id/upload
 */

const path = require('path');
const multer = require('multer');
const fs = require('fs');
const db = require('../database/db');
const { safeParse } = require('../utils/helpers');

const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const ALLOWED_EXTENSIONS = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.odt', '.ods', '.odp', '.zip']);

/**
 * Конфигурация multer для загрузки файлов.
 */
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const baseName = path.basename(file.originalname, path.extname(file.originalname))
      .replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'document';
    const safeName = `${Date.now()}_${baseName}${ext}`;
    cb(null, safeName);
  },
});

const uploadMiddleware = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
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
    name: file.originalname,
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

module.exports = { upload: uploadMiddleware.array('files', 50), handleUpload, deleteDocument };
