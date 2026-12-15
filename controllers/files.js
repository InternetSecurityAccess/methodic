'use strict';

/**
 * API для получения файлов одной программы.
 * Маршрут: GET /api/files/:id
 */

const db = require('../database/db');
const { safeParse } = require('../utils/helpers');

/**
 * Контроллер для /api/files/:id — возвращает файлы программы.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
function getFileGroups(req, res, next) {
  try {
    const row = db.prepare(`
      SELECT p.*, s.code, s.name
      FROM programs p
      LEFT JOIN "specialties" s ON p.specialty_id = s.id
      WHERE p.id = ?
    `).get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Запись не найдена' });

    const opopFiles = safeParse(row.link_opop).map((f, i) => ({
      ...f,
      name: i === 0 ? 'ОПОП_' + (row.code || '') + '_' + (row.name || '') : 'ОПОП_' + (row.code || '') + '_' + (row.name || '') + '_' + f.name,
    }));

    const documentRows = db.prepare(`
      SELECT d.id, d.name, d.url, c.value AS category
      FROM program_documents d
      JOIN reference_values c ON c.id = d.category_id AND c.type = 'document_category' AND c.is_active = 1
      WHERE d.program_id = ?
      ORDER BY c.sort_order, c.value, d.sort_order, d.id
    `).all(row.id);
    const categories = [];
    const categoryMap = new Map();
    for (const file of documentRows) {
      if (!categoryMap.has(file.category)) {
        const group = { title: file.category, items: [] };
        categoryMap.set(file.category, group);
        categories.push(group);
      }
      categoryMap.get(file.category).items.push({ id: file.id, name: file.name, url: file.url });
    }

    res.json({ opop: opopFiles, documents: categories });
  } catch (e) {
    console.error('Ошибка /api/files/:id:', e.message);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  }
}

module.exports = { getFileGroups };
