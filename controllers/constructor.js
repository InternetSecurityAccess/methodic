'use strict';

/**
 * Контроллер конструктора таблиц.
 * Маршруты: /constructor/*
 */

const path = require('path');
const ejs = require('ejs');
const fs = require('fs');
const db = require('../database/constructor');
const mainDb = require('../database/db');

const VIEWS_DIR = path.join(__dirname, '..', 'views');

/**
 * Рендер страницы конструктора с layout.
 */
function renderConstructor(req, res, title, contentTemplate, data) {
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
    console.error('renderConstructor error:', e.message);
    res.status(500).send('Ошибка рендеринга страницы');
  }
}

/**
 * Получить список всех проектов.
 */
function getProjects() {
  return db.prepare(`
    SELECT p.*, COUNT(t.id) AS table_count
    FROM projects p
    LEFT JOIN tables t ON t.project_id = p.id
    GROUP BY p.id
    ORDER BY p.created_at DESC
  `).all();
}

/**
 * GET /constructor — список проектов.
 */
function index(req, res) {
  try {
    const projects = getProjects();
    renderConstructor(req, res, 'Конструктор', 'constructor/projects-list', { projects });
  } catch (e) {
    console.error('Ошибка /constructor:', e.message, '\n', e.stack);
    res.status(500).send('Ошибка сервера');
  }
}

/**
 * GET /constructor/new — форма создания проекта.
 */
function newProject(req, res) {
  try {
    renderConstructor(req, res, 'Новый проект', 'constructor/new-project', {
      error: null,
      name: '',
      description: '',
      dbChoice: 'new',
    });
  } catch (e) {
    console.error('Ошибка /constructor/new:', e.message);
    res.status(500).send('Ошибка сервера');
  }
}

/**
 * POST /constructor — создание проекта.
 */
function createProject(req, res) {
  try {
    const { name, description, dbChoice, existingDb } = req.body;

    if (!name || !name.trim()) {
      return renderConstructor(req, res, 'Новый проект', 'constructor/new-project', {
        error: 'Название проекта обязательно',
        name,
        description: description || '',
        dbChoice: dbChoice || 'new',
        existingDb,
      });
    }

    let dbPath;
    if (dbChoice === 'existing' && existingDb) {
      // Используем существующую БД
      dbPath = existingDb;
    } else {
      // Создаём новую БД в папке data
      const sanitizedName = name.replace(/[^a-zA-Zа-яА-Я0-9\s]/g, '').replace(/\s+/g, '_').toLowerCase();
      dbPath = path.join(__dirname, '..', 'data', `${sanitizedName}.db`);
    }

    const result = db.prepare('INSERT INTO projects (name, description, db_path) VALUES (?, ?, ?)').run(
      name.trim(),
      description || '',
      dbPath
    );

    res.redirect(`/constructor/${result.lastInsertRowid}/tables`);
  } catch (e) {
    console.error('[createProject] ERROR:', e.message);
    res.status(500).send('Ошибка создания проекта: ' + e.message);
  }
}

/**
 * GET /constructor/:id — управление проектом (список таблиц).
 */
function projectTables(req, res) {
  try {
    const projectId = parseInt(req.params.id);
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);

    if (!project) {
      return res.status(404).send('Проект не найден');
    }

    const tables = db.prepare(`
      SELECT t.*, COUNT(c.id) AS column_count, COUNT(d.id) AS row_count
      FROM tables t
      LEFT JOIN columns c ON c.table_id = t.id
      LEFT JOIN table_data d ON d.table_id = t.id
      WHERE t.project_id = ?
      GROUP BY t.id
      ORDER BY t.created_at DESC
    `).all(projectId);

    renderConstructor(req, res, project.name, 'constructor/project-tables', {
      project,
      tables,
    });
  } catch (e) {
    console.error('Ошибка /constructor/:id:', e.message, '\n', e.stack);
    res.status(500).send('Ошибка сервера');
  }
}

/**
 * GET /constructor/:id/new-table — форма создания таблицы.
 */
function newTable(req, res) {
  try {
    const projectId = parseInt(req.params.id);
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);

    if (!project) {
      return res.status(404).send('Проект не найден');
    }

    renderConstructor(req, res, 'Новая таблица', 'constructor/new-table', {
      project,
      error: null,
      tableName: '',
      tableDescription: '',
      columns: [],
    });
  } catch (e) {
    console.error('Ошибка /constructor/:id/new-table:', e.message);
    res.status(500).send('Ошибка сервера');
  }
}

/**
 * POST /constructor/:id/tables — создание таблицы.
 */
function createTable(req, res) {
  try {
    const projectId = parseInt(req.params.id);
    const { tableName, tableDescription, columns } = req.body;

    if (!tableName || !tableName.trim()) {
      const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
      return renderConstructor(req, res, 'Новая таблица', 'constructor/new-table', {
        project,
        error: 'Название таблицы обязательно',
        tableName,
        tableDescription: tableDescription || '',
        columns: columns || [],
      });
    }

    // Создаём таблицу
    const tableResult = db.prepare(
      'INSERT INTO tables (project_id, name, description) VALUES (?, ?, ?)'
    ).run(projectId, tableName.trim(), tableDescription || '');

    const tableId = tableResult.lastInsertRowid;

    // Создаём колонки
    if (columns && Array.isArray(columns)) {
      const colInsert = db.prepare(
        'INSERT INTO columns (table_id, name, field_type, is_required, options, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
      );
      columns.forEach((col, index) => {
        if (col.name && col.name.trim()) {
          colInsert.run(
            tableId,
            col.name.trim(),
            col.field_type || 'text',
            col.is_required ? 1 : 0,
            col.options || '',
            index
          );
        }
      });
    }

    // Создаём таблицу в целевой БД
    const targetDb = new mainDb.Database(project.db_path);
    targetDb.pragma('journal_mode = WAL');

    // Создаём таблицу с колонками
    const colDefs = [];
    const colData = db.prepare('SELECT * FROM columns WHERE table_id = ? ORDER BY sort_order').all(tableId);
    colData.forEach(col => {
      let sqlType = 'TEXT';
      if (col.field_type === 'number') sqlType = 'INTEGER';
      else if (col.field_type === 'boolean') sqlType = 'INTEGER';
      else if (col.field_type === 'date' || col.field_type === 'datetime') sqlType = 'TEXT';
      else if (col.field_type === 'file') sqlType = 'TEXT';

      colDefs.push(`"${col.name}" ${sqlType}`);
    });

    const createTableSql = `CREATE TABLE IF NOT EXISTS "${tableName}" (${colDefs.join(', ')})`;
    targetDb.exec(createTableSql);
    targetDb.close();

    res.redirect(`/constructor/${projectId}/tables`);
  } catch (e) {
    console.error('[createTable] ERROR:', e.message);
    res.status(500).send('Ошибка создания таблицы: ' + e.message);
  }
}

/**
 * GET /constructor/:id/delete — удаление проекта.
 */
function deleteProject(req, res) {
  try {
    const projectId = parseInt(req.params.id);
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);

    if (!project) {
      return res.status(404).send('Проект не найден');
    }

    // Удаляем все данные
    db.prepare('DELETE FROM table_data WHERE table_id IN (SELECT id FROM tables WHERE project_id = ?)').run(projectId);
    db.prepare('DELETE FROM columns WHERE table_id IN (SELECT id FROM tables WHERE project_id = ?)').run(projectId);
    db.prepare('DELETE FROM tables WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM projects WHERE id = ?').run(projectId);

    res.redirect('/constructor');
  } catch (e) {
    console.error('[deleteProject] ERROR:', e.message);
    res.status(500).send('Ошибка удаления проекта: ' + e.message);
  }
}

module.exports = {
  index,
  newProject,
  createProject,
  projectTables,
  newTable,
  createTable,
  deleteProject,
};
