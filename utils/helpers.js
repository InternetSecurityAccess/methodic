'use strict';

/**
 * Общие утилиты: парсинг JSON, построение WHERE-условий, экранирование CSV.
 */

const { FILTERABLE, DIRECT_FILTERABLE, SPECIALTY_FILTERABLE, JOIN_FILTERABLE } = require('./links');

/** Поля, которые хранятся как JSON и ищутся по подстроке. */
const TEXT_SEARCHABLE = ['opop_doc', 'documents'];

/**
 * Парсинг JSON-поля с обработкой ошибок.
 * @param {string|null} val
 * @returns {unknown[]}
 */
function safeParse(val) {
  if (Array.isArray(val)) return val;
  if (val == null || val === '') return [];
  if (typeof val !== 'string') return [];
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Построение WHERE-условия для полей, хранящихся напрямую в programs.
 * @param {Record<string, string>} query
 * @returns {[string, unknown[]]}
 */
function buildWhere(query) {
  const conds = [];
  const params = [];
  for (const f of DIRECT_FILTERABLE) {
    const v = String(query[f] || '').trim();
    if (v) {
      conds.push(`UPPER(${f}) LIKE UPPER(?)`);
      params.push('%' + v + '%');
    }
  }
  return ['WHERE 1 = 1' + (conds.length ? ' AND ' + conds.join(' AND ') : ''), params];
}

/**
 * Построение WHERE-условия для полей из specialties/reference_values (JOIN).
 * @param {Record<string, string>} query
 * @returns {[string, unknown[]]}
 */
function buildJoinWhere(query) {
  const conds = [];
  const params = [];
  // code, name — из specialties
  for (const f of SPECIALTY_FILTERABLE) {
    const v = String(query[f] || '').trim();
    if (v) {
      conds.push(`UPPER(s.${f}) LIKE UPPER(?)`);
      params.push('%' + v + '%');
    }
  }
  // level, duration, form — из reference_values
  for (const f of JOIN_FILTERABLE) {
    const v = String(query[f] || '').trim();
    if (v) {
      conds.push(`UPPER(rv_${f}.value) LIKE UPPER(?)`);
      params.push('%' + v + '%');
    }
  }
  return [conds.length ? 'AND ' + conds.join(' AND ') : '', params];
}

/**
 * Построение WHERE-условия для текстового поиска по JSON-полям.
 * @param {Record<string, string>} query
 * @returns {[string, unknown[]]}
 */
function buildTextSearchWhere(query) {
  const conds = [];
  const params = [];
  for (const f of TEXT_SEARCHABLE) {
    const v = String(query[f] || '').trim();
    if (v) {
      if (f === 'opop_doc') {
        // column name in programs table is link_opop
        conds.push(`UPPER(COALESCE(link_opop, '')) LIKE UPPER(?)`);
        params.push('%' + v + '%');
      } else if (f === 'documents') {
        // documents — ищем в program_documents через EXISTS
        // (добавляется отдельно в buildDocumentsWhere)
      }
    }
  }
  return [conds.length ? 'AND ' + conds.join(' AND ') : '', params];
}

/**
 * Получить EXISTS-условие для поиска документов по имени файла.
 * @param {Record<string, string>} query
 * @returns {[string, unknown[]]}
 */
function buildDocumentsWhere(query) {
  const v = String(query.documents || '').trim();
  if (v) {
    return [`AND EXISTS (SELECT 1 FROM program_documents pd WHERE pd.program_id = p.id AND UPPER(pd.name) LIKE UPPER(?))`, ['%' + v + '%']];
  }
  return ['', []];
}

/**
 * Собрать уникальные значения для фильтра.
 * programs — прямой запрос, specialties — через specialties,
 * level/duration/form — из reference_values.
 * @param {import('better-sqlite3').Database} db
 * @param {string} field
 * @returns {string[]}
 */
function collectOptions(db, field) {
  if (SPECIALTY_FILTERABLE.includes(field)) {
    return db.prepare(
      `SELECT DISTINCT ${field} AS v FROM "specialties" WHERE TRIM(COALESCE(${field}, '')) != '' ORDER BY ${field}`
    ).all().map(r => r.v);
  }
  if (JOIN_FILTERABLE.includes(field)) {
    const expectedType = { level: 'level', duration: 'duration', form: 'form' }[field];
    return db.prepare(
      `SELECT DISTINCT rv.value AS v FROM "reference_values" rv ` +
      `JOIN "specialties" s ON s.${field}_id = rv.id ` +
      `WHERE rv.type = ? AND TRIM(COALESCE(rv.value, '')) != '' ORDER BY rv.sort_order, rv.value`
    ).all(expectedType).map(r => r.v);
  }
  return db.prepare(
    `SELECT DISTINCT ${field} AS v FROM programs WHERE TRIM(${field}) != '' ORDER BY v`
  ).all().map(r => r.v);
}

/**
 * Собрать все опции для фильтров за один проход.
 * @param {import('better-sqlite3').Database} db
 * @param {string[]} fields
 * @returns {Record<string, string[]>}
 */
function collectAllOptions(db, fields) {
  const result = {};

  // Поля programs — один запрос
  const directFields = fields.filter(f => DIRECT_FILTERABLE.includes(f));
  if (directFields.length) {
    const rows = db.prepare(
      `SELECT ${directFields.join(', ')} FROM programs WHERE ${directFields.map(f => `TRIM(COALESCE(${f}, '')) != ''`).join(' OR ')}`
    ).all();
    for (const f of directFields) {
      result[f] = [...new Set(rows.map(r => r[f]).filter(Boolean))];
    }
  }

  // Поля specialties
  const specFields = fields.filter(f => SPECIALTY_FILTERABLE.includes(f));
  if (specFields.length) {
    const rows = db.prepare(
      `SELECT ${specFields.join(', ')} FROM "specialties" WHERE ${specFields.map(f => `TRIM(COALESCE(${f}, '')) != ''`).join(' OR ')}`
    ).all();
    for (const f of specFields) {
      result[f] = [...new Set(rows.map(r => r[f]).filter(Boolean))];
    }
  }

  // Поля reference_values
  const joinFields = fields.filter(f => JOIN_FILTERABLE.includes(f));
  for (const f of joinFields) {
    result[f] = collectOptions(db, f);
  }

  return result;
}

/**
 * Экранирование CSV-поля.
 * @param {string} v
 * @returns {string}
 */
function escCsv(v) {
  const value = String(v == null ? '' : v);
  const protectedValue = /^[\s]*[=+@\-]/.test(value) ? "'" + value : value;
  return '"' + protectedValue.replace(/"/g, '""') + '"';
}

module.exports = { safeParse, buildWhere, buildJoinWhere, buildTextSearchWhere, buildDocumentsWhere, collectOptions, collectAllOptions, escCsv };
