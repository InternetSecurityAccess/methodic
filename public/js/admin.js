'use strict';

/**
 * Admin panel JavaScript: поиск, toast-уведомления, confirm-удаление, управление файлами, автозаполнение.
 * Подключается через <script src="/js/admin.js" defer></script> в base.ejs.
 */

(function () {
  // ========== Тема оформления админки ==========

  function initTheme() {
    var toggle = document.getElementById('adminThemeToggle');
    if (!toggle) return;
    var storageKey = 'methodic-admin-theme';
    var theme = 'light';
    try { theme = localStorage.getItem(storageKey) || 'light'; } catch (e) {}
    applyTheme(theme);
    toggle.addEventListener('click', function () {
      theme = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(theme);
      try { localStorage.setItem(storageKey, theme); } catch (e) {}
    });
    function applyTheme(value) {
      document.body.dataset.theme = value;
      toggle.textContent = value === 'dark' ? 'Светлая тема' : 'Тёмная тема';
      toggle.setAttribute('aria-pressed', value === 'dark' ? 'true' : 'false');
      toggle.setAttribute('aria-label', value === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
    }
  }

  // ========== Сворачивание боковой панели ==========

  function initSidebarToggle() {
    var sidebar = document.getElementById('adminSidebar');
    var toggle = document.getElementById('sidebarToggle');
    if (!sidebar || !toggle) return;

    var storageKey = 'methodic-sidebar-collapsed';
    var collapsed = false;
    try { collapsed = localStorage.getItem(storageKey) === 'true'; } catch (e) {}

    if (collapsed) {
      sidebar.classList.add('collapsed');
      toggle.setAttribute('aria-expanded', 'true');
    }

    toggle.addEventListener('click', function () {
      collapsed = !collapsed;
      sidebar.classList.toggle('collapsed', collapsed);
      toggle.setAttribute('aria-expanded', String(collapsed));
      try { localStorage.setItem(storageKey, String(collapsed)); } catch (e) {}
    });
  }

  // ========== Поиск по таблице ==========

  /**
   * Поиск по таблице программ.
   */
  function initSearch() {
    var searchInput = document.getElementById('searchInput');
    var clearBtn = document.getElementById('clearSearch');
    if (!searchInput) return;

    searchInput.addEventListener('input', function () {
      var query = this.value.toLowerCase().trim();
      var rows = document.querySelectorAll('.program-row');
      var visibleCount = 0;

      rows.forEach(function (row) {
        var searchData = row.getAttribute('data-search') || '';
        if (searchData.indexOf(query) !== -1) {
          row.style.display = '';
          visibleCount++;
        } else {
          row.style.display = 'none';
        }
      });

      // Показать/скрыть кнопку сброса
      if (clearBtn) {
        clearBtn.style.display = query ? 'inline-block' : 'none';
      }

      // Показать счётчик найденных
      var countEl = document.getElementById('searchCount');
      if (countEl) {
        countEl.textContent = 'Найдено: ' + visibleCount;
      }
    });
  }

  /**
   * Сбросить поиск.
   */
  window.clearSearch = function () {
    var searchInput = document.getElementById('searchInput');
    var clearBtn = document.getElementById('clearSearch');
    if (searchInput) searchInput.value = '';
    if (clearBtn) clearBtn.style.display = 'none';

    // Скрыть все строки (показать все)
    var rows = document.querySelectorAll('.program-row');
    rows.forEach(function (row) {
      row.style.display = '';
    });

    var countEl = document.getElementById('searchCount');
    if (countEl) countEl.textContent = '';
  };

  // ========== Toast-уведомления ==========

  /**
   * Показать toast-уведомление.
   * @param {string} message
   * @param {string} [type='success']
   */
  window.showToast = function (message, type) {
    type = type || 'success';
    var toast = document.createElement('div');
    toast.className = 'toast toast-' + type;
    toast.textContent = message;

    var container = document.getElementById('toastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toastContainer';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    container.appendChild(toast);

    // Анимация появления
    setTimeout(function () { toast.classList.add('show'); }, 50);

    // Автоудаление через 3 секунды
    setTimeout(function () {
      toast.classList.remove('show');
      setTimeout(function () { toast.remove(); }, 300);
    }, 3000);
  };

  // ========== Удаление с подтверждением ==========

  /**
   * Инициализация кнопок удаления с подтверждением.
   */
  function initDeleteForms() {
    document.querySelectorAll('.delete-form').forEach(function (form) {
      var message = form.getAttribute('data-confirm') || 'Удалить?';
      form.addEventListener('submit', function (e) {
        if (!confirm(message)) {
          e.preventDefault();
        }
      });
    });
  }

  // ========== Управление файлами ==========

  /**
   * Удаление документа из списка (крестик).
   * Сразу удаляет запись из БД и файл с диска.
   */
  function initDeleteDocumentButtons() {
    document.querySelectorAll('.btn-delete-document').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!confirm('Удалить документ?')) return;
        var docId = this.dataset.documentId;
        var form = document.getElementById('program-form');
        var action = form ? form.action : '';
        // action = "/admin/123/edit" → "/admin/123/documents/456/delete"
        var basePath = action.replace('/edit', '');
        var deleteUrl = basePath + '/documents/' + docId + '/delete';
        fetch(deleteUrl, { method: 'POST', credentials: 'same-origin' })
          .then(function (response) {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            var fileItem = this.closest('.file-item');
            if (fileItem) fileItem.remove();
          }.bind(this))
          .catch(function () { alert('Не удалось удалить документ.'); });
      });
    });
  }

  /**
   * Удаление файла ОПОП из списка (кнопка ×).
   * Удаляет файл с диска и из JSON.
   */
  function initRemoveOpopButtons() {
    document.querySelectorAll('.btn-remove-opop').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!confirm('Удалить файл?')) return;
        var url = this.dataset.url;
        var hidden = document.querySelector('input[name="link_opop"]');
        if (hidden) {
          // Удаляем файл с диска
          if (url && url.startsWith('/uploads/')) {
            var fileName = url.split('/').pop();
            fetch('/admin/internal/delete-file', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fileName: fileName }),
            }).catch(function () {});
          }
          var idx = parseInt(this.dataset.idx, 10);
          var files = JSON.parse(hidden.value);
          files.splice(idx, 1);
          hidden.value = JSON.stringify(files);
          this.parentElement.remove();
        }
      });
    });
  }

  /**
   * Удаление файла из списка (старый стиль, для обратной совместимости).
   */
  function initRemoveFileButtons() {
    document.querySelectorAll('.btn-remove-file:not(.btn-delete-document):not(.btn-remove-opop)').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var field = this.dataset.field;
        var idx = parseInt(this.dataset.idx, 10);
        var hidden = document.querySelector('input[name="' + field + '"]');
        if (!hidden) return;

        var files = JSON.parse(hidden.value);
        files.splice(idx, 1);
        hidden.value = JSON.stringify(files);
        this.parentElement.remove();
      });
    });
  }

  /**
   * Загрузка файлов — кнопка "Загрузить".
   */
  function initUploadButtons() {
    document.querySelectorAll('.btn-upload').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var field = this.dataset.field;
        // Имя поля БД отличается от id элемента input; связываем через data-upload-field.
        var categoryId = this.dataset.categoryId || '';
        var inputToken = categoryId ? ('documents-' + categoryId) : field;
        var input = document.querySelector('[data-upload-field="' + inputToken + '"]');
        if (!input || !input.files || !input.files.length) {
          alert('Выберите файлы для загрузки');
          return;
        }

        var form = this.closest('form');
        var uploadUrl = form && form.dataset.uploadUrl;
        if (!uploadUrl) {
          alert('Сначала сохраните программу, затем загрузите файлы.');
          return;
        }

        var payload = new FormData();
        payload.append('field', field);
        if (categoryId) payload.append('category_id', categoryId);
        Array.prototype.forEach.call(input.files, function (file) {
          payload.append('files', file);
        });

        btn.disabled = true;
        fetch(uploadUrl, { method: 'POST', body: payload, credentials: 'same-origin' })
          .then(function (response) {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            window.location.reload();
          })
          .catch(function () {
            alert('Не удалось загрузить файлы. Проверьте формат и размер файлов.');
          })
          .finally(function () { btn.disabled = false; });
      });
    });
  }

  // ========== Автозаполнение из справочника специальностей ==========

  /**
   * Инициализация автозаполнения наименования по коду специальности.
   */
  function initAutoFill() {
    var specialtySelect = document.getElementById('specialty_id');
    var codeInput = document.getElementById('code');
    var nameInput = document.getElementById('name');
    if (!specialtySelect) return;

    specialtySelect.addEventListener('change', function () {
      var selected = specialtySelect.options[specialtySelect.selectedIndex];
      if (!selected || !selected.value) return;

      if (codeInput) codeInput.value = selected.dataset.code || '';
      if (nameInput) nameInput.value = selected.dataset.name || '';

      ['level', 'duration', 'form'].forEach(function (field) {
        var input = document.getElementById(field);
        if (input) input.value = selected.dataset[field] || '';
      });
    });
  }

  // ========== Фильтры админки — автоотправка при изменении ==========

  /**
   * Инициализация фильтров: отправка формы при смене select.
   */
  function initAdminFilters() {
    var form = document.getElementById('filterForm');
    if (!form) return;

    form.addEventListener('change', function (e) {
      if (e.target.tagName === 'SELECT' && e.target.name) {
        form.submit();
      }
    });
  }

  // ========== Аккордеон справочников ==========

  /**
   * Инициализация аккордеона в разделе "Глобальные справочники".
   */
  function initReferenceAccordion() {
    var toggles = document.querySelectorAll('.accordion-toggle');
    if (!toggles.length) return;

    toggles.forEach(function (toggle) {
      var storageKey = 'methodic-accordion-';
      var section = toggle.closest('.reference-section');
      if (!section) return;

      var type = section.getAttribute('data-accordion-type');
      if (type) storageKey += type;

      var body = document.getElementById(toggle.getAttribute('aria-controls'));
      if (!body) return;

      // Загрузить состояние из localStorage
      var collapsed = false;
      try { collapsed = localStorage.getItem(storageKey) === 'true'; } catch (e) {}

      if (collapsed) {
        toggle.setAttribute('aria-expanded', 'false');
        body.classList.add('collapsed');
      } else {
        toggle.setAttribute('aria-expanded', 'true');
        body.classList.remove('collapsed');
      }

      toggle.addEventListener('click', function () {
        var isExpanded = toggle.getAttribute('aria-expanded') === 'true';
        toggle.setAttribute('aria-expanded', String(!isExpanded));
        body.classList.toggle('collapsed');

        try { localStorage.setItem(storageKey, String(isExpanded)); } catch (e) {}
      });

      toggle.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle.click();
        }
      });
    });
  }

  // ========== Инициализация ==========

  function init() {
    initTheme();
    initSidebarToggle();
    initSearch();
    initDeleteForms();
    initDeleteDocumentButtons();
    initRemoveOpopButtons();
    initRemoveFileButtons();
    initUploadButtons();
    initAutoFill();
    initAdminFilters();
    initReferenceAccordion();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
