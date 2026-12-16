'use strict';

/**
 * Контроллер главной страницы: подготовка данных для таблицы.
 */

const db = require('../database/db');
const { columns, FILTERABLE } = require('../utils/links');
const { buildWhere, buildJoinWhere, buildTextSearchWhere, buildDocumentsWhere, collectAllOptions, safeParse } = require('../utils/helpers');

/**
 * Подготовить данные для рендера главной страницы.
 * @param {import('express').Request} req
 * @returns {Record<string, unknown>}
 */
function prepareIndexData(req) {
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
  const total = db.prepare(`
    SELECT COUNT(*) AS n
    FROM programs p
    LEFT JOIN "specialties" s ON p.specialty_id = s.id
    LEFT JOIN "reference_values" rv_level ON s.level_id = rv_level.id AND rv_level.type = 'level'
    LEFT JOIN "reference_values" rv_duration ON s.duration_id = rv_duration.id AND rv_duration.type = 'duration'
    LEFT JOIN "reference_values" rv_form ON s.form_id = rv_form.id AND rv_form.type = 'form'
    ${where}
    ${joinWhere}
    ${textWhere}
    ${docsWhere}
  `).get(...allParams).n;

  const allRows = db.prepare(`
    SELECT p.*, s.code, s.name,
           rv_level.value AS level, rv_duration.value AS duration, rv_form.value AS form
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

  // Количество документов по программам (категории раскрываются через API).
  const documentCounts = new Map(db.prepare('SELECT program_id, COUNT(*) AS n FROM program_documents GROUP BY program_id').all().map(item => [item.program_id, item.n]));

  // Подготовим строки с кнопками
  const rows = allRows.map((row) => {
    // ОПОП кнопка
    let opopBtn = null;
    try {
      const files = safeParse(row.link_opop);
      if (files.length) {
        const prefix = 'ОПОП_' + (row.code || '') + '_' + (row.name || '');
        opopBtn = {
          class: 'file-btn',
          row: row.code + ' — ' + row.name,
          prefix,
          files,
          count: files.length,
        };
      } else {
        const prefix = 'ОПОП_' + (row.code || '') + '_' + (row.name || '');
        opopBtn = {
          class: 'file-btn empty',
          row: row.code + ' — ' + row.name,
          prefix,
          files: [],
          count: 0,
        };
      }
    } catch (e) {
      opopBtn = { class: 'file-btn empty', row: row.code + ' — ' + row.name, prefix: '', files: [], count: 0 };
    }

    // Документы кнопка
    let docsBtn = null;
    try {
      const count = documentCounts.get(row.id) || 0;
      if (count) {
        docsBtn = {
          class: 'file-btn',
          row: row.code + ' — ' + row.name,
          count,
        };
      } else {
        docsBtn = {
          class: 'file-btn empty',
          row: row.code + ' — ' + row.name,
          count: 0,
        };
      }
    } catch (e) {
      docsBtn = { class: 'file-btn empty', row: row.code + ' — ' + row.name, count: 0 };
    }

    return {
      id: row.id,
      specialty_id: row.specialty_id,
      code: row.code,
      year: row.year,
      name: row.name,
      profile: row.profile,
      form: row.form,
      level: row.level,
      duration: row.duration,
      link_opop: row.link_opop,
      link_documents: row.link_documents,
      opopBtn,
      docsBtn,
    };
  });

  // Группируем строки по идентификатору специальности. При этом каждая
  // запись программы (год/профиль/файлы) остаётся самостоятельной строкой.
  const groupMap = new Map();
  for (const row of rows) {
    const groupKey = row.specialty_id == null ? `program-${row.id}` : `specialty-${row.specialty_id}`;
    if (!groupMap.has(groupKey)) {
      groupMap.set(groupKey, {
        id: groupKey,
        code: row.code,
        name: row.name,
        level: row.level,
        duration: row.duration,
        form: row.form,
        rows: [],
        years: new Set(),
      });
    }
    const group = groupMap.get(groupKey);
    group.rows.push(row);
    if (row.year != null && String(row.year).trim()) group.years.add(String(row.year));
  }
  const groups = [...groupMap.values()].map(group => {
    // Общее кол-во файлов ОПОП по специальности
    let totalOpop = 0;
    let totalDocs = 0;
    group.rows.forEach(r => {
      totalOpop += safeParse(r.link_opop).length;
      totalDocs += documentCounts.get(r.id) || 0;
    });
    const sortedYears = [...group.years].sort((a, b) => String(b).localeCompare(String(a), 'ru', { numeric: true }));
    const yearMin = sortedYears[sortedYears.length - 1] || '';
    const yearMax = sortedYears[0] || '';
    const yearRange = yearMin && yearMax && yearMin !== yearMax ? yearMin + '–' + yearMax : (yearMin || '—');
    return {
      ...group,
      years: sortedYears,
      yearCount: group.years.size,
      yearRange,
      totalOpop,
      totalDocs,
    };
  });

  // Явно собираем filters
  const filters = {};
  for (const f of FILTERABLE) {
    const v = req.query[f];
    if (v !== undefined) filters[f] = v;
  }

  // Опции для каждого фильтра — один проход
  const options = collectAllOptions(db, FILTERABLE);

  // URL для экспорта и сброса фильтров
  const activeFilters = {};
  for (const f of FILTERABLE) {
    if (filters[f]) activeFilters[f] = filters[f];
  }
  const qs = new URLSearchParams(activeFilters).toString();
  const exportUrl = '/export' + (qs ? '?' + qs : '');
  const hasActiveFilters = Object.keys(activeFilters).length > 0;

  return { rows, groups, columns, total, filters, options, exportUrl, hasActiveFilters };
}

module.exports = { prepareIndexData };
