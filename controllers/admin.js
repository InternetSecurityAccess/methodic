'use strict';

/**
 * Контроллер админки — CRUD программ.
 * Маршруты: /admin, /admin/new, /admin/:id/edit, /admin/:id/delete
 */

const path = require('path');
const ejs = require('ejs');
const fs = require('fs');
const db = require('../database/db');
const { columns, FILTERABLE } = require('../utils/links');
const { safeParse, buildWhere, buildJoinWhere, collectAllOptions } = require('../utils/helpers');

const VIEWS_DIR = path.join(__dirname, '..', 'views');
const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads');

/**
 * Удалить файл с диска.
 * @param {string} url
 */
function deleteFileFromDisk(url) {
  if (!url || !String(url).startsWith('/uploads/')) return;
  const fileName = path.basename(url);
  const diskPath = path.join(UPLOAD_DIR, fileName);
  try {
    if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
  } catch (e) {
    console.error('Ошибка удаления файла с диска:', e.message);
  }
}

/**
 * Рендер страницы админки с layout.
 */
function renderAdmin(req, res, title, contentTemplate, data) {
  try {
    const contentHtml = ejs.render(
      fs.readFileSync(path.join(VIEWS_DIR, contentTemplate + '.ejs'), 'utf8'),
      data,
      { filename: path.join(VIEWS_DIR, contentTemplate + '.ejs') }
    );
    res.render('admin/base', {
      title,
      currentPath: (req.originalUrl || '').split('?')[0],
      content: contentHtml,
    });
  } catch (e) {
    console.error('renderAdmin error:', e.message);
    res.status(500).send('Ошибка рендеринга страницы');
  }
}

/**
 * Получить все данные для формы.
 */
function getFormData() {
  const specialties = db.prepare(`
    SELECT s.*, rv_level.value AS level_name, rv_duration.value AS duration_name, rv_form.value AS form_name
    FROM "specialties" s
    LEFT JOIN "reference_values" rv_level ON s.level_id = rv_level.id AND rv_level.type = 'level'
    LEFT JOIN "reference_values" rv_duration ON s.duration_id = rv_duration.id AND rv_duration.type = 'duration'
    LEFT JOIN "reference_values" rv_form ON s.form_id = rv_form.id AND rv_form.type = 'form'
    ORDER BY s.sort_order, s.code
  `).all();

  return {
    specialties,
    levels: db.prepare('SELECT * FROM "reference_values" WHERE type = ? ORDER BY sort_order, value').all('level'),
    forms: db.prepare('SELECT * FROM "reference_values" WHERE type = ? ORDER BY sort_order, value').all('form'),
    durations: db.prepare('SELECT * FROM "reference_values" WHERE type = ? ORDER BY sort_order, value').all('duration'),
    documentCategories: db.prepare('SELECT * FROM "reference_values" WHERE type = ? ORDER BY sort_order, value').all('document_category'),
  };
}

/**
 * GET /admin — список программ.
 */
function index(req, res) {
  try {
    const query = {};
    for (const f of FILTERABLE) {
      const v = req.query[f];
      if (v !== undefined) query[f] = v;
    }

    const [where, params] = buildWhere(query);
    const [joinWhere, joinParams] = buildJoinWhere(query);
    const allParams = [...params, ...joinParams];

    const rows = db.prepare(`
      SELECT p.*, s.code, s.name,
             rv_level.value AS level, rv_duration.value AS duration, rv_form.value AS form
      FROM programs p
      LEFT JOIN "specialties" s ON p.specialty_id = s.id
      LEFT JOIN "reference_values" rv_level ON s.level_id = rv_level.id AND rv_level.type = 'level'
      LEFT JOIN "reference_values" rv_duration ON s.duration_id = rv_duration.id AND rv_duration.type = 'duration'
      LEFT JOIN "reference_values" rv_form ON s.form_id = rv_form.id AND rv_form.type = 'form'
      ${where}
      ${joinWhere}
      ORDER BY s.code, p.year, p.profile
    `).all(...allParams);

    const options = collectAllOptions(db, FILTERABLE);

    const filters = {};
    for (const f of FILTERABLE) {
      const v = req.query[f];
      if (v !== undefined) filters[f] = v;
    }

    renderAdmin(req, res, 'Программы', 'admin/index-content', {
      rows, columns, filters, options,
    });
  } catch (e) {
    console.error('Ошибка /admin:', e.message, '\n', e.stack);
    res.status(500).send('Ошибка сервера');
  }
}

/**
 * GET /admin/new — форма создания.
 */
function newForm(req, res) {
  const data = { ...getFormData(), row: createEmptyRow(), documentFiles: [], columns, action: '/admin', isEdit: false, error: null };
  renderAdmin(req, res, 'Новая программа', 'admin/form-content', data);
}

/**
 * POST /admin — создание программы.
 */
function create(req, res) {
  const { specialty_id, year, profile, name } = req.body;

  if (!year) {
    const data = { ...getFormData(), row: { ...req.body, link_opop: [], link_documents: [] }, documentFiles: [], columns, action: '/admin', isEdit: false, error: 'Год обязателен' };
    return renderAdmin(req, res, 'Новая программа', 'admin/form-content', data);
  }

  let specialty = null;
  if (specialty_id) {
    specialty = db.prepare('SELECT * FROM "specialties" WHERE id = ?').get(specialty_id);
    if (!specialty) {
      const data = { ...getFormData(), row: { ...req.body, link_opop: [], link_documents: [] }, documentFiles: [], columns, action: '/admin', isEdit: false, error: 'Специальность не найдена' };
      return renderAdmin(req, res, 'Новая программа', 'admin/form-content', data);
    }
  }

  const FIELDS = ['specialty_id', 'year', 'profile', 'name', 'link_opop', 'link_documents'];
  const values = [
    specialty_id || null, year, profile || '',
    name || (specialty ? specialty.name : ''),
    _jsonField(req.body.link_opop),
    _jsonField(req.body.link_documents),
  ];

  try {
    const stmt = db.prepare(`INSERT INTO programs (${FIELDS.join(', ')}) VALUES (${FIELDS.map(() => '?').join(', ')})`);
    const result = stmt.run(...values);
    res.redirect('/admin');
  } catch (e) {
    console.error('[create] ERROR:', e.message);
    const data = { ...getFormData(), row: { ...req.body, link_opop: [], link_documents: [] }, documentFiles: [], columns, action: '/admin', isEdit: false, error: 'Ошибка создания: ' + e.message };
    renderAdmin(req, res, 'Новая программа', 'admin/form-content', data);
  }
}

/**
 * GET /admin/:id/edit — форма редактирования.
 */
function editForm(req, res) {
  const row = db.prepare('SELECT * FROM programs WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).send('Запись не найдена');

  const parsedRow = { ...row };
  parsedRow.link_opop = safeParse(row.link_opop);
  parsedRow.link_documents = safeParse(row.link_documents);

  const documentFiles = db.prepare(`SELECT d.*, c.value AS category_name FROM program_documents d JOIN reference_values c ON c.id = d.category_id WHERE d.program_id = ? ORDER BY c.sort_order, c.value, d.sort_order, d.id`).all(row.id);
  const data = { ...getFormData(), row: parsedRow, documentFiles, columns, action: `/admin/${row.id}/edit`, isEdit: true, error: null };
  renderAdmin(req, res, 'Редактирование', 'admin/form-content', data);
}

/**
 * POST /admin/:id/edit — обновление программы.
 */
function update(req, res) {
  const row = db.prepare('SELECT * FROM programs WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).send('Запись не найдена');

  // Удаление документов (после нажатия "Сохранить")
  const deleteIdsStr = req.body.delete_document_ids || '[]';
  let deleteIds = [];
  try { deleteIds = JSON.parse(deleteIdsStr); } catch (e) {}
  if (Array.isArray(deleteIds) && deleteIds.length) {
    const deleteStmt = db.prepare('DELETE FROM program_documents WHERE id = ? AND program_id = ?');
    const selectStmt = db.prepare('SELECT url FROM program_documents WHERE id = ? AND program_id = ?');
    for (const docId of deleteIds) {
      const doc = selectStmt.get(docId, row.id);
      if (doc) {
        deleteFileFromDisk(doc.url);
        deleteStmt.run(docId, row.id);
      }
    }
  }

  const { specialty_id, year, profile, name } = req.body;

  let specialty = null;
  if (specialty_id) {
    specialty = db.prepare('SELECT * FROM "specialties" WHERE id = ?').get(specialty_id);
  }

  const FIELDS = ['specialty_id', 'year', 'profile', 'name', 'link_opop', 'link_documents'];
  const values = [
    specialty_id || null, year, profile || '',
    name || (specialty ? specialty.name : ''),
    _jsonField(req.body.link_opop),
    _jsonField(req.body.link_documents),
    row.id,
  ];

  try {
    const set = FIELDS.map((f, i) => `${f} = ?`).join(', ');
    const result = db.prepare(`UPDATE programs SET ${set} WHERE id = ?`).run(...values);
    if (result.changes === 0) {
      return res.status(404).send('Запись не найдена');
    }
    res.redirect('/admin');
  } catch (e) {
    console.error('[update] ERROR:', e.message);
    const data = { ...getFormData(), row: { ...req.body, link_opop: [], link_documents: [] }, documentFiles: [], columns, action: `/admin/${row.id}/edit`, isEdit: true, error: 'Ошибка обновления: ' + e.message };
    renderAdmin(req, res, 'Редактирование', 'admin/form-content', data);
  }
}

/**
 * POST /admin/:id/delete — удаление программы.
 */
function remove(req, res) {
  const row = db.prepare('SELECT * FROM programs WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).send('Запись не найдена');

  db.prepare('DELETE FROM programs WHERE id = ?').run(row.id);
  res.redirect('/admin');
}

/**
 * Создание пустой строки для формы.
 */
function createEmptyRow() {
  return { specialty_id: '', year: '', profile: '', name: '', link_opop: [], link_documents: [] };
}

/**
 * Обработать JSON-поле: если строка — вернуть как есть, иначе сериализовать.
 * @param {unknown} val
 * @returns {string}
 */
function _jsonField(val) {
  if (typeof val === 'string') return val;
  return JSON.stringify(val || []);
}

module.exports = { index, newForm, create, editForm, update, remove };
