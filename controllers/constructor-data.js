'use strict';

/**
 * Контроллер данных таблиц конструктора.
 * Маршруты: /constructor/:projectId/table/:tableName/*
 */

const path = require('path');
const ejs = require('ejs');
const fs = require('fs');
const db = require('../database/constructor');
const mainDb = require('../database/db');

const VIEWS_DIR = path.join(__dirname, '..', 'views');

/**
 * Рендер страницы данных таблицы.
 */
function renderTableData(req, res, title, contentTemplate, data) {
  try {
    const contentHtml = ejs.render(
      fs.readFileSync(path.join(VIEWS_DIR, contentTemplate + '.ejs'), 'utf8'),
      data,
      { filename: path.join(VIEWS_DIR, contentTemplate + '.ejs') }
    );
    res.render('constructor/base', {
      title,
      currentPath: (req.originalUrl || '').split('?')[0],
      content: contentHtml,
    });
  } catch (e) {
    console.error('renderTableData error:', e.message);
    res.status(500).send('Ошибка рендеринга страницы');
  }
}

/**
 * GET /constructor/:projectId/table/:tableName — просмотр данных таблицы.
 */
function viewTable(req, res) {
  try {
    const projectId = parseInt(req.params.projectId);
    const tableName = req.params.tableName;

    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
    if (!project) {
      return res.status(404).send('Проект не найден');
    }

    const table = db.prepare('SELECT * FROM tables WHERE project_id = ? AND name = ?').get(projectId, tableName);
    if (!table) {
      return res.status(404).send('Таблица не найдена');
    }

    const columns = db.prepare('SELECT * FROM columns WHERE table_id = ? ORDER BY sort_order').all(table.id);

    // Пагинация
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 25;
    const offset = (page - 1) * limit;

    // Фильтры
    const filters = {};
    columns.forEach(col => {
      const val = req.query[`filter_${col.name}`];
      if (val !== undefined && val !== '') {
        filters[col.name] = val;
      }
    });

    // Текстовый поиск
    const searchText = req.query.search || '';

    // Построение WHERE для фильтрации
    const whereClauses = [];
    const params = [];

    if (Object.keys(filters).length > 0 || searchText) {
      Object.keys(filters).forEach(colName => {
        whereClauses.push(`"${colName}" LIKE ?`);
        params.push(`%${filters[colName]}%`);
      });

      if (searchText) {
        const searchClauses = columns.map(col => `"${col.name}" LIKE ?`);
        whereClauses.push(`(${searchClauses.join(' OR ')})`);
        params.push(...columns.map(() => `%${searchText}%`));
      }
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // Подсчёт общего количества записей
    const countSql = `SELECT COUNT(*) AS total FROM "${tableName}" ${whereSql}`;
    const totalRows = db.prepare(countSql).get(...params).total;
    const totalPages = Math.ceil(totalRows / limit);

    // Получение данных
    const dataSql = `SELECT * FROM "${tableName}" ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`;
    const rows = db.prepare(dataSql).all(...params, limit, offset);

    renderTableData(req, res, `${project.name} / ${tableName}`, 'constructor/table-data', {
      project,
      table,
      columns,
      rows,
      filters,
      searchText,
      pagination: {
        page,
        limit,
        total: totalRows,
        totalPages,
      },
    });
  } catch (e) {
    console.error('Ошибка /constructor/:projectId/table/:tableName:', e.message, '\n', e.stack);
    res.status(500).send('Ошибка сервера');
  }
}

/**
 * GET /constructor/:projectId/table/:tableName/new — форма создания записи.
 */
function newRecord(req, res) {
  try {
    const projectId = parseInt(req.params.projectId);
    const tableName = req.params.tableName;

    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
    if (!project) {
      return res.status(404).send('Проект не найден');
    }

    const table = db.prepare('SELECT * FROM tables WHERE project_id = ? AND name = ?').get(projectId, tableName);
    if (!table) {
      return res.status(404).send('Таблица не найдена');
    }

    const columns = db.prepare('SELECT * FROM columns WHERE table_id = ? ORDER BY sort_order').all(table.id);

    renderTableData(req, res, `Новая запись`, 'constructor/new-record', {
      project,
      table,
      columns,
      error: null,
      row: {},
    });
  } catch (e) {
    console.error('Ошибка /constructor/:projectId/table/:tableName/new:', e.message);
    res.status(500).send('Ошибка сервера');
  }
}

/**
 * POST /constructor/:projectId/table/:tableName — создание записи.
 */
function createRecord(req, res) {
  try {
    const projectId = parseInt(req.params.projectId);
    const tableName = req.params.tableName;
    const body = req.body;

    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
    if (!project) {
      return res.status(404).send('Проект не найден');
    }

    const table = db.prepare('SELECT * FROM tables WHERE project_id = ? AND name = ?').get(projectId, tableName);
    if (!table) {
      return res.status(404).send('Таблица не найдена');
    }

    const columns = db.prepare('SELECT * FROM columns WHERE table_id = ? ORDER BY sort_order').all(table.id);

    // Валидация
    const errors = [];
    const data = {};

    columns.forEach(col => {
      const value = body[col.name];
      if (col.is_required && (!value || !value.trim())) {
        errors.push(`Поле "${col.name}" обязательно для заполнения`);
      }

      // Обработка значений
      if (col.field_type === 'number' && value) {
        data[col.name] = parseInt(value) || null;
      } else if (col.field_type === 'boolean') {
        data[col.name] = value === 'on' || value === '1' ? 1 : 0;
      } else {
        data[col.name] = value || '';
      }
    });

    if (errors.length > 0) {
      return renderTableData(req, res, `Новая запись`, 'constructor/new-record', {
        project,
        table,
        columns,
        error: errors.join('<br>'),
        row: body,
      });
    }

    // Вставка записи
    const colNames = Object.keys(data);
    const placeholders = colNames.map(() => '?').join(', ');
    const values = colNames.map(name => data[name]);

    const insertSql = `INSERT INTO "${tableName}" (${colNames.map(n => `"${n}"`).join(', ')}) VALUES (${placeholders})`;
    db.prepare(insertSql).run(...values);

    res.redirect(`/constructor/${projectId}/table/${tableName}`);
  } catch (e) {
    console.error('[createRecord] ERROR:', e.message);
    res.status(500).send('Ошибка создания записи: ' + e.message);
  }
}

/**
 * GET /constructor/:projectId/table/:tableName/:id/edit — форма редактирования записи.
 */
function editRecord(req, res) {
  try {
    const projectId = parseInt(req.params.projectId);
    const tableName = req.params.tableName;
    const recordId = parseInt(req.params.id);

    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
    if (!project) {
      return res.status(404).send('Проект не найден');
    }

    const table = db.prepare('SELECT * FROM tables WHERE project_id = ? AND name = ?').get(projectId, tableName);
    if (!table) {
      return res.status(404).send('Таблица не найдена');
    }

    const columns = db.prepare('SELECT * FROM columns WHERE table_id = ? ORDER BY sort_order').all(table.id);

    // Получение записи
    const record = db.prepare(`SELECT * FROM "${tableName}" WHERE id = ?`).get(recordId);
    if (!record) {
      return res.status(404).send('Запись не найдена');
    }

    renderTableData(req, res, `Редактирование`, 'constructor/edit-record', {
      project,
      table,
      columns,
      record,
      error: null,
    });
  } catch (e) {
    console.error('Ошибка /constructor/:projectId/table/:tableName/:id/edit:', e.message);
    res.status(500).send('Ошибка сервера');
  }
}

/**
 * POST /constructor/:projectId/table/:tableName/:id/edit — обновление записи.
 */
function updateRecord(req, res) {
  try {
    const projectId = parseInt(req.params.projectId);
    const tableName = req.params.tableName;
    const recordId = parseInt(req.params.id);
    const body = req.body;

    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
    if (!project) {
      return res.status(404).send('Проект не найден');
    }

    const table = db.prepare('SELECT * FROM tables WHERE project_id = ? AND name = ?').get(projectId, tableName);
    if (!table) {
      return res.status(404).send('Таблица не найдена');
    }

    const columns = db.prepare('SELECT * FROM columns WHERE table_id = ? ORDER BY sort_order').all(table.id);

    // Валидация
    const errors = [];
    const data = {};

    columns.forEach(col => {
      const value = body[col.name];
      if (col.is_required && (!value || !value.trim())) {
        errors.push(`Поле "${col.name}" обязательно для заполнения`);
      }

      if (col.field_type === 'number' && value) {
        data[col.name] = parseInt(value) || null;
      } else if (col.field_type === 'boolean') {
        data[col.name] = value === 'on' || value === '1' ? 1 : 0;
      } else {
        data[col.name] = value || '';
      }
    });

    if (errors.length > 0) {
      const record = db.prepare(`SELECT * FROM "${tableName}" WHERE id = ?`).get(recordId);
      return renderTableData(req, res, `Редактирование`, 'constructor/edit-record', {
        project,
        table,
        columns,
        record,
        error: errors.join('<br>'),
      });
    }

    // Обновление записи
    const setClauses = Object.keys(data).map(name => `"${name}" = ?`);
    const values = Object.keys(data).map(name => data[name]);
    values.push(recordId);

    const updateSql = `UPDATE "${tableName}" SET ${setClauses.join(', ')} WHERE id = ?`;
    db.prepare(updateSql).run(...values);

    res.redirect(`/constructor/${projectId}/table/${tableName}`);
  } catch (e) {
    console.error('[updateRecord] ERROR:', e.message);
    res.status(500).send('Ошибка обновления записи: ' + e.message);
  }
}

/**
 * POST /constructor/:projectId/table/:tableName/:id/delete — удаление записи.
 */
function deleteRecord(req, res) {
  try {
    const projectId = parseInt(req.params.projectId);
    const tableName = req.params.tableName;
    const recordId = parseInt(req.params.id);

    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
    if (!project) {
      return res.status(404).send('Проект не найден');
    }

    const table = db.prepare('SELECT * FROM tables WHERE project_id = ? AND name = ?').get(projectId, tableName);
    if (!table) {
      return res.status(404).send('Таблица не найдена');
    }

    db.prepare(`DELETE FROM "${tableName}" WHERE id = ?`).run(recordId);
    res.redirect(`/constructor/${projectId}/table/${tableName}`);
  } catch (e) {
    console.error('[deleteRecord] ERROR:', e.message);
    res.status(500).send('Ошибка удаления записи: ' + e.message);
  }
}

/**
 * GET /constructor/:projectId/table/:tableName/export — экспорт в CSV.
 */
function exportCsv(req, res) {
  try {
    const projectId = parseInt(req.params.projectId);
    const tableName = req.params.tableName;

    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
    if (!project) {
      return res.status(404).send('Проект не найден');
    }

    const table = db.prepare('SELECT * FROM tables WHERE project_id = ? AND name = ?').get(projectId, tableName);
    if (!table) {
      return res.status(404).send('Таблица не найдена');
    }

    const columns = db.prepare('SELECT * FROM columns WHERE table_id = ? ORDER BY sort_order').all(table.id);

    // Получение всех записей
    const rows = db.prepare(`SELECT * FROM "${tableName}" ORDER BY id DESC`).all();

    // Формирование CSV
    const header = columns.map(col => `"${col.name}"`).join(',');
    const csvRows = rows.map(row => {
      return columns.map(col => {
        const value = row[col.name];
        if (value === null || value === undefined) return '';
        return `"${String(value).replace(/"/g, '""')}"`;
      }).join(',');
    });

    const csv = [header, ...csvRows].join('\n');

    // Заголовки для скачивания
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${tableName}.csv"`);

    // BOM для Excel
    res.write('\uFEFF');
    res.send(csv);
  } catch (e) {
    console.error('[exportCsv] ERROR:', e.message);
    res.status(500).send('Ошибка экспорта: ' + e.message);
  }
}

module.exports = {
  viewTable,
  newRecord,
  createRecord,
  editRecord,
  updateRecord,
  deleteRecord,
  exportCsv,
};
