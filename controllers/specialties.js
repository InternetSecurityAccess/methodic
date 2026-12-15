'use strict';

/**
 * Контроллер справочника специальностей (наших).
 * Маршруты: /admin/specialties
 */

const path = require('path');
const ejs = require('ejs');
const fs = require('fs');
const specDb = require('../database/specialties');
const refDb = require('../database/references');

const VIEWS_DIR = path.join(__dirname, '..', 'views');

/**
 * Рендер страницы.
 */
function renderPage(req, res, title, data) {
  const contentHtml = ejs.render(
    fs.readFileSync(path.join(VIEWS_DIR, 'admin/specialties-content.ejs'), 'utf8'),
    data,
    { filename: path.join(VIEWS_DIR, 'admin/specialties-content.ejs') }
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
 * Получить specialty с привязанными значениями справочников.
 */
function getSpecialtiesWithRefs() {
  return specDb.prepare(`
    SELECT s.id, s.code, s.name, s.level_id, s.duration_id, s.form_id, s.sort_order,
      lv.value AS level_name,
      du.value AS duration_name,
      fo.value AS form_name
    FROM "specialties" s
    LEFT JOIN "reference_values" lv ON s.level_id = lv.id AND lv.type = 'level'
    LEFT JOIN "reference_values" du ON s.duration_id = du.id AND du.type = 'duration'
    LEFT JOIN "reference_values" fo ON s.form_id = fo.id AND fo.type = 'form'
    ORDER BY s.sort_order, s.code
  `).all();
}

/**
 * GET /admin/specialties — список.
 */
function index(req, res) {
  const items = getSpecialtiesWithRefs();
  const levels = refDb.prepare('SELECT * FROM "reference_values" WHERE type = ? ORDER BY sort_order, value').all('level');
  const durations = refDb.prepare('SELECT * FROM "reference_values" WHERE type = ? ORDER BY sort_order, value').all('duration');
  const forms = refDb.prepare('SELECT * FROM "reference_values" WHERE type = ? ORDER BY sort_order, value').all('form');

  renderPage(req, res, 'Справочник специальностей', { items, levels, durations, forms });
}

/**
 * POST /admin/specialties — создание.
 */
function create(req, res) {
  const { code, name, level_id, duration_id, form_id } = req.body;
  if (typeof code !== 'string' || !code.trim() || typeof name !== 'string' || !name.trim()) {
    return res.status(400).send('Код и наименование специальности обязательны');
  }

  try {
    specDb.prepare(
      'INSERT INTO "specialties" (code, name, level_id, duration_id, form_id, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(code.trim(), name.trim(), toId(level_id, 'level'), toId(duration_id, 'duration'), toId(form_id, 'form'), nextSortOrder());
    res.redirect('/admin/specialties');
  } catch (e) {
    console.error('[specialties create] ERROR:', e.message);
    return res.status(400).send('Не удалось создать специальность. Проверьте код и выбранные значения справочников.');
  }
}

/**
 * POST /admin/specialties/:id/edit — обновление.
 */
function update(req, res) {
  const { id } = req.params;
  const { code, name, level_id, duration_id, form_id } = req.body;
  if (typeof code !== 'string' || !code.trim() || typeof name !== 'string' || !name.trim()) {
    return res.status(400).send('Код и наименование специальности обязательны');
  }

  try {
    const result = specDb.prepare(
      'UPDATE "specialties" SET code = ?, name = ?, level_id = ?, duration_id = ?, form_id = ? WHERE id = ?'
    ).run(code.trim(), name.trim(), toId(level_id, 'level'), toId(duration_id, 'duration'), toId(form_id, 'form'), id);
    if (result.changes === 0) return res.status(404).send('Специальность не найдена');
    res.redirect('/admin/specialties');
  } catch (e) {
    console.error('[specialties update] ERROR:', e.message);
    return res.status(400).send('Не удалось сохранить специальность. Проверьте введённые данные.');
  }
}

/**
 * POST /admin/specialties/:id/delete — удаление.
 */
function remove(req, res) {
  const { id } = req.params;
  const linked = specDb.prepare('SELECT COUNT(*) AS n FROM "programs" WHERE specialty_id = ?').get(id).n;
  if (linked > 0) {
    return res.status(400).send('Нельзя удалить: специальность используется в ' + linked + ' программах');
  }
  specDb.prepare('DELETE FROM "specialties" WHERE id = ?').run(id);
  res.redirect('/admin/specialties');
}

/**
 * POST /admin/specialties/:id/move — изменение порядка.
 */
function move(req, res) {
  const { id } = req.params;
  const { direction } = req.body;
  if (!['up', 'down'].includes(direction)) return res.status(400).send('Некорректное направление');
  const items = specDb.prepare('SELECT id FROM "specialties" ORDER BY sort_order, code, id').all();
  const index = items.findIndex((item) => String(item.id) === String(id));
  if (index < 0) return res.status(404).send('Специальность не найдена');
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target >= 0 && target < items.length) {
    [items[index], items[target]] = [items[target], items[index]];
    const reorder = specDb.transaction((ordered) => {
      const update = specDb.prepare('UPDATE "specialties" SET sort_order = ? WHERE id = ?');
      ordered.forEach((item, position) => update.run(position + 1, item.id));
    });
    reorder(items);
  }
  res.redirect('/admin/specialties');
}

function toId(value, expectedType) {
  if (value === undefined || value === null || value === '') return null;
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Некорректный ID справочника');
  const ref = specDb.prepare('SELECT id FROM \"reference_values\" WHERE id = ? AND type = ?').get(id, expectedType);
  if (!ref) throw new Error('Выбрано значение из другого справочника');
  return id;
}

function nextSortOrder() {
  return specDb.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM "specialties"').get().next;
}

module.exports = { index, create, update, remove, move, getSpecialtiesWithRefs };
