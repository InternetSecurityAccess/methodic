'use strict';

/**
 * Контроллер справочника значений (уровни, формы, сроки, категории документов).
 * Маршруты: /admin/references
 */

const path = require('path');
const ejs = require('ejs');
const fs = require('fs');
const refDb = require('../database/references');

const VIEWS_DIR = path.join(__dirname, '..', 'views');

const ALLOWED_TYPES = new Set(['level', 'form', 'duration', 'document_category']);

const TYPE_NAMES = {
  level: 'Уровни образования',
  form: 'Формы обучения',
  duration: 'Нормативные сроки',
  document_category: 'Категории документов',
};

/**
 * Рендер страницы.
 */
function renderPage(req, res, title, data) {
  const contentHtml = ejs.render(
    fs.readFileSync(path.join(VIEWS_DIR, 'admin/references-content.ejs'), 'utf8'),
    data,
    { filename: path.join(VIEWS_DIR, 'admin/references-content.ejs') }
  );
  const layoutHtml = ejs.render(
    fs.readFileSync(path.join(VIEWS_DIR, 'admin/base.ejs'), 'utf8'),
    {
      title,
      currentPath: (req.originalUrl || '').split('?')[0],
      content: contentHtml,
    },
    { filename: path.join(VIEWS_DIR, 'admin/base.ejs') }
  );
  res.send(layoutHtml);
}

/**
 * GET /admin/references — список.
 */
function index(req, res) {
  const types = ['level', 'form', 'duration', 'document_category'];
  const data = {};
  for (const type of types) {
    const query = type === 'document_category'
      ? 'SELECT *, (SELECT COUNT(*) FROM program_documents WHERE category_id = "reference_values".id) AS doc_count FROM "reference_values" WHERE type = ? ORDER BY sort_order, value'
      : 'SELECT * FROM "reference_values" WHERE type = ? ORDER BY sort_order, value';
    data[type] = refDb.prepare(query).all(type);
  }

  renderPage(req, res, 'Справочники', {
    ...data,
    typeNames: TYPE_NAMES,
    types,
  });
}

/**
 * POST /admin/references — создание.
 */
function create(req, res) {
  const { type, value } = req.body;
  if (!ALLOWED_TYPES.has(type) || typeof value !== 'string' || !value.trim()) {
    return res.status(400).send('Некорректный тип или пустое значение');
  }

  try {
    refDb.prepare(
      'INSERT INTO "reference_values" (type, value, sort_order) VALUES (?, ?, ?)'
    ).run(type, value.trim(), refDb.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM "reference_values" WHERE type = ?').get(type).next);
  } catch (e) {
    if (e.message.includes('UNIQUE constraint failed')) {
      return res.status(400).send('Значение уже существует');
    }
    throw e;
  }

  res.redirect('/admin/references');
}

/**
 * POST /admin/references/:id/edit — обновление.
 */
function update(req, res) {
  const { id } = req.params;
  const { type, value } = req.body;
  if (!ALLOWED_TYPES.has(type) || typeof value !== 'string' || !value.trim()) {
    return res.status(400).send('Некорректный тип или пустое значение');
  }

  const orig = refDb.prepare('SELECT type FROM "reference_values" WHERE id = ?').get(id);
  if (!orig) return res.status(404).send('Значение не найдено');
  if (orig.type !== type) return res.status(400).send('Нельзя менять тип существующего значения справочника');

  try {
    refDb.prepare(
      'UPDATE "reference_values" SET type = ?, value = ? WHERE id = ?'
    ).run(type, value.trim(), id);
  } catch (e) {
    if (e.message.includes('UNIQUE constraint failed')) {
      return res.status(400).send('Такое значение уже существует в выбранном справочнике');
    }
    throw e;
  }

  res.redirect('/admin/references');
}

/**
 * POST /admin/references/:id/delete — удаление.
 */
function remove(req, res) {
  const { id } = req.params;
  const row = refDb.prepare('SELECT id, type FROM "reference_values" WHERE id = ?').get(id);
  if (!row) return res.status(404).send('Значение не найдено');
  const fkColumn = { level: 'level_id', form: 'form_id', duration: 'duration_id' };
  const used = fkColumn[row.type]
    ? refDb.prepare(`SELECT COUNT(*) AS n FROM \"specialties\" WHERE ${fkColumn[row.type]} = ?`).get(id).n
    : (row.type === 'document_category' ? refDb.prepare('SELECT COUNT(*) AS n FROM program_documents WHERE category_id = ?').get(id).n : 0);
  if (used) return res.status(400).send(row.type === 'document_category'
    ? 'Нельзя удалить: категория используется в ' + used + ' документах'
    : 'Нельзя удалить: значение используется в ' + used + ' специальностях');
  refDb.prepare('DELETE FROM "reference_values" WHERE id = ?').run(id);
  res.redirect('/admin/references');
}

/**
 * POST /admin/references/:id/toggle — переключение статуса.
 */
function toggle(req, res) {
  const { id } = req.params;
  const row = refDb.prepare('SELECT id, type, is_active FROM "reference_values" WHERE id = ?').get(id);
  if (!row) return res.status(404).send('Значение не найдено');

  const newStatus = row.is_active ? 0 : 1;
  refDb.prepare('UPDATE "reference_values" SET is_active = ? WHERE id = ?').run(newStatus, id);
  res.redirect('/admin/references');
}

/**
 * POST /admin/references/:id/move — изменение порядка.
 */
function move(req, res) {
  const { id } = req.params;
  const { direction } = req.body;
  if (!['up', 'down'].includes(direction)) return res.status(400).send('Некорректное направление');
  const row = refDb.prepare('SELECT id, type FROM "reference_values" WHERE id = ?').get(id);
  if (!row) return res.status(404).send('Значение не найдено');
  const items = refDb.prepare('SELECT id FROM "reference_values" WHERE type = ? ORDER BY sort_order, value, id').all(row.type);
  const index = items.findIndex((item) => String(item.id) === String(id));
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target >= 0 && target < items.length) {
    [items[index], items[target]] = [items[target], items[index]];
    const reorder = refDb.transaction((ordered) => {
      const update = refDb.prepare('UPDATE "reference_values" SET sort_order = ? WHERE id = ?');
      ordered.forEach((item, position) => update.run(position + 1, item.id));
    });
    reorder(items);
  }
  res.redirect('/admin/references');
}

module.exports = { index, create, update, remove, move, toggle };
