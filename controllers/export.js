'use strict';

/**
 * Экспорт данных в CSV.
 * Маршрут: GET /export
 */

const db = require('../database/db');
const { columns, FILTERABLE } = require('../utils/links');
const { safeParse, buildWhere, buildJoinWhere, buildTextSearchWhere, buildDocumentsWhere, escCsv } = require('../utils/helpers');

/**
 * Контроллер для /export — генерация CSV с учётом фильтров.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
function exportCsv(req, res, next) {
  try {
    const query = {};
    for (const f of FILTERABLE) {
      const v = req.query[f];
      if (v !== undefined) query[f] = v;
    }

    const [where, params] = buildWhere(query);
    const [joinWhere, joinParams] = buildJoinWhere(query);
    const [textWhere, textParams] = buildTextSearchWhere(query);
    const [docsWhere, docsParams] = buildDocumentsWhere(query);
    const allParams = [...params, ...joinParams, ...textParams, ...docsParams];

    const rows = db.prepare(`
      SELECT p.*, s.code, s.name, rv_level.value AS level, rv_duration.value AS duration, rv_form.value AS form
      FROM programs p
      LEFT JOIN "specialties" s ON p.specialty_id = s.id
      LEFT JOIN "reference_values" rv_level ON s.level_id = rv_level.id AND rv_level.type = 'level'
      LEFT JOIN "reference_values" rv_duration ON s.duration_id = rv_duration.id AND rv_duration.type = 'duration'
      LEFT JOIN "reference_values" rv_form ON s.form_id = rv_form.id AND rv_form.type = 'form'
      ${where}
      ${joinWhere}
      ${textWhere}
      ${docsWhere}
      ORDER BY s.code, p.year, p.profile
    `).all(...allParams);

    const header = columns.map(c => escCsv(c.title)).join(';');

    const lines = rows.map(r => columns.map(c => {
      if (c.key === 'opop_doc') {
        const files = safeParse(r.link_opop);
        return escCsv(files.map(f => f.name || '').join('\n'));
      }
      if (c.key === 'documents') {
        const files = db.prepare(`
          SELECT d.name
          FROM program_documents d
          WHERE d.program_id = ?
          ORDER BY d.sort_order, d.id
        `).all(r.id);
        return escCsv(files.map(f => f.name || '').join('\n'));
      }
      return escCsv(r[c.key]);
    }).join(';'));

    res.setHeader('Content-Disposition',
      'attachment; filename="obrazovatelnye-programmy-1493.csv"');
    res.type('text/csv; charset=utf-8');
    res.send('\ufeff' + [header, ...lines].join('\r\n'));
  } catch (e) {
    console.error('Ошибка /export:', e.message);
    res.status(500).json({ error: 'Ошибка генерации CSV' });
  }
}

module.exports = { exportCsv };
