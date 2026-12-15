/**
 * Клиентский скрипт публичной страницы:
 * модальное окно файлов, фильтры по колонкам, подсказки на заголовках, тема.
 */
(function () {
  const overlay = document.getElementById('overlay');
  const body = document.getElementById('modal-body');
  const title = document.getElementById('modal-title');
  const filter = document.getElementById('modal-filter');
  const closeBtn = document.getElementById('modal-close');
  let allGroups = [];

  // ========== Тема публичной страницы ==========

  function initPublicTheme() {
    var toggle = document.getElementById('publicThemeToggle');
    if (!toggle) return;
    var storageKey = 'methodic-public-theme';
    var theme = 'light';
    try { theme = localStorage.getItem(storageKey) || 'light'; } catch (e) {}
    if (theme === 'dark') {
      document.body.dataset.theme = 'dark';
      toggle.textContent = 'Светлая тема';
    }
    toggle.addEventListener('click', function () {
      theme = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
      document.body.dataset.theme = theme;
      toggle.textContent = theme === 'dark' ? 'Светлая тема' : 'Темная тема';
      try { localStorage.setItem(storageKey, theme); } catch (e) {}
    });
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>\"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' }[char];
    });
  }

  function safeFileUrl(value) {
    const url = String(value || '');
    return /^(https?:\/\/|\/)/i.test(url) && !url.startsWith('//') ? url : '#';
  }

  /**
   * Рендер списка файлов с поиском.
   * @param {string} q — поисковый запрос.
   */
  function renderList(q) {
    const s = (q || '').toLowerCase();
    let html = '';
    if (!allGroups.length) {
      body.innerHTML = '<div class="no-files">Документы пока не размещены</div>';
      return;
    }
    for (const g of allGroups) {
      const subs = g.subs.map(sub => ({
        title: sub.title,
        items: s
          ? sub.items.filter(it => (it.name + ' ' + (it.path || '')).toLowerCase().includes(s))
          : sub.items,
      }));
      const total = subs.reduce((n, x) => n + x.items.length, 0);
      html += '<div class="group-header">' + escapeHtml(g.title) + ' — ' + total + '</div>';
      for (const sub of subs) {
        if (sub.title) {
          html += '<div class="subgroup-header">' + escapeHtml(sub.title) + ' — ' + sub.items.length + '</div>';
        }
        if (sub.items.length) {
          html += sub.items.map(it =>
            '<a class="file-item" href="' + escapeHtml(safeFileUrl(it.url)) + '" target="_blank" rel="noopener noreferrer" title="' + escapeHtml(it.path || '') + '">'
            + escapeHtml(it.name) + '</a>'
          ).join('');
        } else {
          html += '<div class="group-empty">нет файлов</div>';
        }
      }
    }
    body.innerHTML = html || '<div class="no-files">Ошибка загрузки</div>';
  }

  /**
   * Открыть модальное окно с группами файлов.
   * @param {{title: string, subs: {title: string|null, items: {name: string, url: string, path?: string}[]}[]}} groups
   * @param {string} headerTitle
   */
  function open(groups, headerTitle) {
    allGroups = groups;
    const total = groups.reduce((n, g) =>
      n + g.subs.reduce((m, s) => m + s.items.length, 0), 0);
    title.textContent = total
      ? headerTitle + ' — документов: ' + total
      : headerTitle + ' — файлы пока не размещены';
    filter.value = '';
    renderList('');
    overlay.classList.add('open');
    filter.focus();
  }

  // Клик по кнопке «Файлы ОПОП: N» / «нет файлов» — модалка с ОПОП
  document.addEventListener('click', function (e) {
    const btn = e.target.closest('.file-btn');
    if (!btn || btn.disabled) return;

    const rowTitle = btn.dataset.row || '';

    // ОПОП — файлы переданы прямо в data-opop-files
    if (btn.dataset.opopFiles) {
      let files = [];
      try { files = JSON.parse(btn.dataset.opopFiles); } catch (e) {}
      const groups = [{
        title: 'ОПОП',
        subs: [{ title: null, items: files }],
      }];
      open(groups, rowTitle || 'ОПОП');
      return;
    }

    // Документы — загружаем с сервера
    body.innerHTML = '<div class="no-files">Загрузка…</div>';
    overlay.classList.add('open');

    fetch('/api/files/' + btn.dataset.id)
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(data => {
        const groups = (data.documents || []).map(category => ({
          title: category.title,
          subs: [{ title: null, items: category.items || [] }],
        }));
        open(groups, rowTitle || 'Документы');
      })
      .catch(() => { body.innerHTML = '<div class="no-files">Ошибка загрузки</div>'; });
  });

  if (closeBtn) closeBtn.addEventListener('click', () => overlay.classList.remove('open'));
  if (overlay) overlay.addEventListener('click', e => { if (e.target === overlay) overlay.classList.remove('open'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') overlay.classList.remove('open'); });
  if (filter) filter.addEventListener('input', () => renderList(filter.value));

  // Раскрытие специальности: клик по строке группы или по кнопке-чеджеру.
  document.addEventListener('click', function (e) {
    // Игнорируем клики по кнопкам файлов — они обрабатываются отдельно
    if (e.target.closest('.file-btn')) return;

    // Клик по toggle-кнопке (в ячейке "Наименование")
    const toggle = e.target.closest('.group-toggle');
    if (toggle) {
      const groupId = toggle.dataset.groupKey;
      const detailRows = document.querySelectorAll('.program-detail-row[data-group-key="' + groupId + '"]');
      const expanded = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!expanded));
      detailRows.forEach(row => { row.hidden = expanded; });
      const groupRow = toggle.closest('.specialty-group-row');
      if (groupRow) groupRow.classList.toggle('is-expanded', !expanded);
      return;
    }

    // Клик по всей строке группы (кроме toggle-кнопки)
    const groupRow = e.target.closest('.specialty-group-row');
    if (!groupRow) return;

    const toggleEl = groupRow.querySelector('.group-toggle');
    if (!toggleEl) return;

    const groupKey = toggleEl.dataset.groupKey;
    const detailRows = document.querySelectorAll('.program-detail-row[data-group-key="' + groupKey + '"]');
    const expanded = toggleEl.getAttribute('aria-expanded') === 'true';
    toggleEl.setAttribute('aria-expanded', String(!expanded));
    detailRows.forEach(row => { row.hidden = expanded; });
    groupRow.classList.toggle('is-expanded', !expanded);
  });

  // Фильтры по колонкам (select): применяются сразу при выборе значения
  document.querySelectorAll('.col-filter').forEach(sel => {
    sel.addEventListener('change', () => {
      const q = new URLSearchParams();
      document.querySelectorAll('.col-filter').forEach(s => {
        if (s.value) q.set(s.dataset.col, s.value);
      });
      window.location.search = q.toString();
    });
  });

  // Фильтры по колонкам (text): применяются при Enter
  document.querySelectorAll('.col-filter-text').forEach(input => {
    let timer;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const q = new URLSearchParams();
        document.querySelectorAll('.col-filter').forEach(s => {
          if (s.value) q.set(s.dataset.col, s.value);
        });
        document.querySelectorAll('.col-filter-text').forEach(t => {
          if (t.value) q.set(t.dataset.col, t.value);
        });
        window.location.search = q.toString();
      }, 400);
    });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const q = new URLSearchParams();
        document.querySelectorAll('.col-filter').forEach(s => {
          if (s.value) q.set(s.dataset.col, s.value);
        });
        document.querySelectorAll('.col-filter-text').forEach(t => {
          if (t.value) q.set(t.dataset.col, t.value);
        });
        window.location.search = q.toString();
      }
    });
  });

  // Инициализация
  initPublicTheme();
})();

/**
 * Подсказки при наведении на заголовки колонок (.th-tip).
 */
(function () {
  const tip = document.createElement('div');
  tip.className = 'tip-box';
  document.body.appendChild(tip);
  let hideT;

  document.addEventListener('mouseover', e => {
    const th = e.target.closest('.th-tip');
    if (!th) return;
    clearTimeout(hideT);
    tip.textContent = th.dataset.tip || '';
    if (!tip.textContent) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const w = Math.min(26.25 * rem, window.innerWidth - 1.5 * rem);
    tip.style.width = w + 'px';
    const r = th.getBoundingClientRect();
    let left = r.left;
    if (left + w > window.innerWidth - 8) left = window.innerWidth - 8 - w;
    tip.style.left = left + 'px';
    tip.style.top = (r.bottom + 6) + 'px';
    tip.classList.add('show');
  });

  document.addEventListener('mouseout', e => {
    if (e.target.closest && e.target.closest('.th-tip')) {
      hideT = setTimeout(() => tip.classList.remove('show'), 120);
    }
  });
})();
