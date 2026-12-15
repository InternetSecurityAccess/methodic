'use strict';

/**
 * Конфигурация колонок таблицы и фильтруемых полей.
 * Простая структура: ОПОП и Документы.
 */

/** @type {{ key: string, title: string, desc: string }[]} */
const columns = [
  { key: 'code', title: 'Код',
    desc: 'Код профессии или специальности по ФГОС (например, 08.02.01).' },
  { key: 'name', title: 'Наименование профессии, специальности',
    desc: 'Наименование по ФГОС и ФИС ФРДО.' },
  { key: 'level', title: 'Уровень образования',
    desc: 'Уровень образования по ст. 10 ФЗ-273.' },
  { key: 'duration', title: 'Нормативный срок обучения',
    desc: 'Срок получения образования по ФГОС.' },
  { key: 'form', title: 'Форма обучения',
    desc: 'Форма обучения: очная, очно-заочная, заочная (ст. 17 ФЗ-273).' },
  { key: 'opop_doc', title: 'Основная профессиональная образовательная программа',
    desc: 'Сводный документ ОПОП одним файлом (п. 9 ст. 2 ФЗ-273).' },
  { key: 'documents', title: 'Документы',
    desc: 'Все остальные документы образовательной программы.' },
];

/** Поля, которые хранятся напрямую в таблице programs. */
const DIRECT_FILTERABLE = ['year'];

/** Поля, которые хранятся в specialties (нужен JOIN с programs). */
const SPECIALTY_FILTERABLE = ['code', 'name'];

/** Поля, которые хранятся в reference_values → specialties (нужен JOIN). */
const JOIN_FILTERABLE = ['level', 'duration', 'form'];

/** Текстовый поиск по JSON/связанным таблицам. */
const TEXT_SEARCHABLE = ['opop_doc', 'documents'];

/** Фильтруемые поля — включаются в URL при переключении фильтров. */
const FILTERABLE = [...DIRECT_FILTERABLE, ...SPECIALTY_FILTERABLE, ...JOIN_FILTERABLE, ...TEXT_SEARCHABLE];

module.exports = { columns, FILTERABLE, DIRECT_FILTERABLE, SPECIALTY_FILTERABLE, JOIN_FILTERABLE };
