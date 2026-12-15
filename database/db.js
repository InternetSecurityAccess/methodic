'use strict';

/**
 * Инициализация SQLite-базы (better-sqlite3):
 * единый экземпляр, все таблицы, миграции, seed-данные.
 */

const path = require('path');
const Database = require('better-sqlite3');

const db = new Database(path.join(__dirname, '..', 'data', 'data.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ============================================================
// Таблица programs
// ============================================================

db.exec(`
CREATE TABLE IF NOT EXISTS programs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  specialty_id INTEGER,
  year TEXT NOT NULL,
  profile TEXT NOT NULL DEFAULT '',
  name TEXT,
  link_opop TEXT DEFAULT '[]',
  link_documents TEXT DEFAULT '[]',
  FOREIGN KEY (specialty_id) REFERENCES "specialties"(id)
);
`);

// Добавляем link_documents если нет
const cols = db.prepare('PRAGMA table_info(programs)').all().map(c => c.name);
if (!cols.includes('link_documents')) {
  db.exec('ALTER TABLE programs ADD COLUMN link_documents TEXT DEFAULT \'[]\'');
}

// Миграция: specialty_id
if (!cols.includes('specialty_id')) {
  console.log('Миграция: добавляю specialty_id в programs');
  db.exec('ALTER TABLE programs ADD COLUMN specialty_id INTEGER');
}

// Миграция: перенос старых link_* в link_documents
const oldLinkCols = ['link_desc', 'link_plan', 'link_calendar', 'link_work_programs',
  'link_practices', 'link_kos', 'link_mu_prakt', 'link_mu_sam', 'link_docs'];

const existingOldLinkCols = oldLinkCols.filter((column) => cols.includes(column));
if (existingOldLinkCols.length) {
  console.log('Миграция: перенос старых link_* в link_documents');
  const rows = db.prepare('SELECT id, ' + existingOldLinkCols.join(', ') + ' FROM programs').all();
  const stmt = db.prepare('UPDATE programs SET link_documents = ? WHERE id = ?');
  rows.forEach(row => {
    const allFiles = [];
    for (const col of existingOldLinkCols) {
      try {
        const files = JSON.parse(row[col] || '[]');
        if (Array.isArray(files)) allFiles.push(...files);
      } catch (e) {}
    }
    stmt.run(JSON.stringify(allFiles), row.id);
  });
}

// Миграция 3NF: удаляем level/duration/form/forms из programs
const cols3nf = db.prepare('PRAGMA table_info(programs)').all().map(c => c.name);
const columnsToRemove = ['level', 'duration', 'form', 'forms'];
const columnsToDrop = columnsToRemove.filter(c => cols3nf.includes(c));

if (columnsToDrop.length > 0) {
  console.log(`Миграция 3NF: удаляю ${columnsToDrop.join(', ')} из programs`);
  for (const col of columnsToDrop) {
    db.exec(`ALTER TABLE programs DROP COLUMN ${col};`);
  }
}

// ============================================================
// Таблица reference_values (глобальные справочники ФГОС)
// ============================================================

db.exec(`
CREATE TABLE IF NOT EXISTS "reference_values" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  value TEXT NOT NULL,
  description TEXT DEFAULT '',
  is_active INTEGER DEFAULT 1,
  sort_order INTEGER DEFAULT 0,
  UNIQUE(type, value)
);
`);

// Миграция: добавляем description и is_active для существующих записей
const refCols = db.prepare('PRAGMA table_info(reference_values)').all().map((c) => c.name);
if (!refCols.includes('description')) {
  db.exec('ALTER TABLE "reference_values" ADD COLUMN description TEXT DEFAULT \'\'');
}
if (!refCols.includes('is_active')) {
  db.exec('ALTER TABLE "reference_values" ADD COLUMN is_active INTEGER DEFAULT 1');
}

const REF_DEFAULTS = [
  { type: 'level', value: 'Среднее профессиональное образование', sort: 1 },
  { type: 'level', value: 'Высшее образование — бакалавриет', sort: 2 },
  { type: 'level', value: 'Высшее образование — специалитет', sort: 3 },
  { type: 'level', value: 'Высшее образование — магистратура', sort: 4 },
  { type: 'form', value: 'очная', sort: 1 },
  { type: 'form', value: 'очно-заочная', sort: 2 },
  { type: 'form', value: 'заочная', sort: 3 },
  { type: 'duration', value: '2 года 10 месяцев', sort: 1 },
  { type: 'duration', value: '3 года 10 месяцев', sort: 2 },
  { type: 'duration', value: '4 года', sort: 3 },
  { type: 'duration', value: '5 лет', sort: 4 },
  { type: 'duration', value: '3 года', sort: 5 },
  { type: 'duration', value: '2 года', sort: 6 },
];

const defaultsByType = REF_DEFAULTS.reduce((groups, item) => {
  (groups[item.type] ||= []).push(item);
  return groups;
}, {});

for (const [type, items] of Object.entries(defaultsByType)) {
  const count = db.prepare('SELECT COUNT(*) AS n FROM "reference_values" WHERE type = ?').get(type).n;
  if (count === 0) {
    const stmt = db.prepare('INSERT INTO "reference_values" (type, value, sort_order) VALUES (?, ?, ?)');
    for (const item of items) {
      stmt.run(type, item.value, item.sort);
    }
  }
}

// ============================================================
// Таблица specialties (специальности учреждения)
// ============================================================

// Миграция схемы specialties без удаления существующих данных.

db.exec(`
CREATE TABLE IF NOT EXISTS "specialties" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  level_id INTEGER,
  duration_id INTEGER,
  form_id INTEGER,
  sort_order INTEGER DEFAULT 0,
  FOREIGN KEY (level_id) REFERENCES "reference_values"(id),
  FOREIGN KEY (duration_id) REFERENCES "reference_values"(id),
  FOREIGN KEY (form_id) REFERENCES "reference_values"(id)
);
`);

const specialtyColumns = db.prepare('PRAGMA table_info(specialties)').all().map((column) => column.name);
for (const [column, definition] of Object.entries({
  level_id: 'INTEGER', duration_id: 'INTEGER', form_id: 'INTEGER', sort_order: 'INTEGER DEFAULT 0',
})) {
  if (!specialtyColumns.includes(column)) {
    db.exec(`ALTER TABLE specialties ADD COLUMN ${column} ${definition}`);
  }
}

const SPEC_DEFAULTS = [
  { code: '08.02.01', name: 'Строительство и эксплуатация зданий и сооружений', sort: 1 },
  { code: '09.02.07', name: 'Информационные системы и программирование (Разработчик веб и мультимедийных технологий)', sort: 2 },
  { code: '09.02.09', name: 'Веб-разработка', sort: 3 },
  { code: '09.02.12', name: 'Техническая эксплуатация и сопровождение информационных систем', sort: 4 },
  { code: '13.02.11', name: 'Техническая эксплуатация и обслуживание электрического и электромеханического оборудования (по отраслям)', sort: 5 },
  { code: '13.02.13', name: 'Эксплуатация и обслуживание электрического и электромеханического оборудования (по отраслям)', sort: 6 },
  { code: '21.02.15', name: 'Открытые горные работы', sort: 7 },
  { code: '21.02.18', name: 'Обогащение полезных ископаемых', sort: 8 },
  { code: '23.02.01', name: 'Организация перевозок и управление на транспорте (по видам)', sort: 9 },
  { code: '23.02.07', name: 'Техническое обслуживание и ремонт автотранспортных средств', sort: 10 },
];

const specCount = db.prepare('SELECT COUNT(*) AS n FROM "specialties"').get().n;
if (specCount === 0) {
  const stmt = db.prepare('INSERT INTO "specialties" (code, name, sort_order) VALUES (?, ?, ?)');
  for (const item of SPEC_DEFAULTS) {
    stmt.run(item.code, item.name, item.sort);
  }

  // Привязка к глобальным справочникам
  const levelId = db.prepare('SELECT id FROM "reference_values" WHERE type = ? AND value = ?').get('level', 'Среднее профессиональное образование');
  const durationId = db.prepare('SELECT id FROM "reference_values" WHERE type = ? AND value = ?').get('duration', '3 года 10 месяцев');
  const formId = db.prepare('SELECT id FROM "reference_values" WHERE type = ? AND value = ?').get('form', 'очная');

  if (levelId && durationId && formId) {
    const update = db.prepare('UPDATE "specialties" SET level_id = ?, duration_id = ?, form_id = ?');
    update.run(levelId.id, durationId.id, formId.id);
  }
}


// ============================================================
// Категории документов и документы программ
// ============================================================

const DOCUMENT_CATEGORY_DEFAULTS = [
  'Учебные планы',
  'Календарные учебные графики',
  'Рабочие программы дисциплин и модулей',
  'Программы практик',
  'Оценочные материалы',
  'Методические материалы',
  'Прочие документы',
];
const categoryInsert = db.prepare(
  'INSERT OR IGNORE INTO "reference_values" (type, value, sort_order) VALUES (?, ?, ?)'
);
DOCUMENT_CATEGORY_DEFAULTS.forEach((value, index) => categoryInsert.run('document_category', value, index + 1));

db.exec(`
CREATE TABLE IF NOT EXISTS program_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  program_id INTEGER NOT NULL,
  category_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  sort_order INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (program_id) REFERENCES programs(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES reference_values(id)
);
CREATE INDEX IF NOT EXISTS idx_program_documents_program ON program_documents(program_id, category_id, sort_order);
`);

// Однократный перенос старых документов в категорию «Прочие документы».
// Старые файлы не удаляются: меняется только способ их группировки в БД.
const legacyCategory = db.prepare(
  'SELECT id FROM "reference_values" WHERE type = ? AND value = ?'
).get('document_category', 'Прочие документы');
if (legacyCategory) {
  const legacyRows = db.prepare("SELECT id, link_documents FROM programs WHERE link_documents IS NOT NULL AND link_documents NOT IN ('', '[]')").all();
  const insertLegacy = db.prepare(`
    INSERT INTO program_documents (program_id, category_id, name, url, sort_order)
    VALUES (?, ?, ?, ?, ?)
  `);
  const clearLegacy = db.prepare("UPDATE programs SET link_documents = '[]' WHERE id = ?");
  const migrateLegacy = db.transaction((rows) => {
    for (const program of rows) {
      let files = [];
      try { files = JSON.parse(program.link_documents || '[]'); } catch (e) { files = []; }
      if (!Array.isArray(files)) continue;
      files.forEach((file, index) => {
        if (file && file.name && file.url) {
          insertLegacy.run(program.id, legacyCategory.id, String(file.name), String(file.url), index + 1);
        }
      });
      clearLegacy.run(program.id);
    }
  });
  if (legacyRows.length) migrateLegacy(legacyRows);
}

// ============================================================
// Миграция: переименование файлов на диск в UUID
// ============================================================

const fs = require('fs');
const crypto = require('crypto');

const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads');

/**
 * Проверка: является ли имя файла UUID-формата.
 */
function isUuidFilename(name) {
  const ext = path.extname(name).toLowerCase();
  const base = path.basename(name, ext);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(base);
}

/**
 * Генерация нового UUID-имени для файла.
 */
function uuidName(originalname) {
  const ext = path.extname(originalname).toLowerCase();
  return crypto.randomUUID() + ext;
}

try {
  const files = fs.readdirSync(UPLOAD_DIR);
  const nonUuidFiles = files.filter(f => !isUuidFilename(f));

  if (nonUuidFiles.length) {
    console.log(`Миграция: переименование ${nonUuidFiles.length} файлов в UUID...`);

    const updateDoc = db.prepare(
      'UPDATE program_documents SET url = ? WHERE url = ?'
    );
    const updateOpop = db.prepare(
      "UPDATE programs SET link_opop = ? WHERE id = ?"
    );

    // Собираем все программы с link_opop для обновления
    const opopPrograms = db.prepare(
      "SELECT id, link_opop FROM programs WHERE link_opop IS NOT NULL AND link_opop NOT IN ('', '[]')"
    ).all();
    const opopUpdates = new Map(); // oldUrl -> { id, files }

    opopPrograms.forEach(prog => {
      let files;
      try { files = JSON.parse(prog.link_opop); } catch (e) { return; }
      if (!Array.isArray(files)) return;
      files.forEach(f => {
        if (f && f.url) {
          const oldUrl = f.url;
          if (!opopUpdates.has(oldUrl)) {
            opopUpdates.set(oldUrl, { id: prog.id, files: [] });
          }
          opopUpdates.get(oldUrl).files.push(f);
        }
      });
    });

    const updateOpopStmt = db.transaction((updates) => {
      updates.forEach(({ id, files }) => {
        const json = JSON.stringify(files);
        updateOpop.run(json, id);
      });
    });

    let renamed = 0;
    nonUuidFiles.forEach(oldName => {
      const oldPath = path.join(UPLOAD_DIR, oldName);
      if (!fs.statSync(oldPath).isFile()) return;

      const newName = uuidName(oldName);
      const newPath = path.join(UPLOAD_DIR, newName);

      try {
        fs.renameSync(oldPath, newPath);
        renamed++;

        // Обновляем URL в program_documents
        const oldUrl = '/uploads/' + oldName;
        updateDoc.run('/uploads/' + newName, oldUrl);

        // Обновляем URL в link_opop
        if (opopUpdates.has(oldUrl)) {
          opopUpdates.get(oldUrl).files.forEach(f => { f.url = '/uploads/' + newName; });
        }
      } catch (e) {
        console.error(`Ошибка переименования ${oldName}:`, e.message);
      }
    });

    // Применяем обновления link_opop
    if (opopUpdates.size) {
      updateOpopStmt([...opopUpdates.values()]);
    }

    console.log(`Переименовано: ${renamed} файлов`);
  }
} catch (e) {
  console.error('Миграция UUID (пропуск — нет директории или ошибка):', e.message);
}

module.exports = db;
