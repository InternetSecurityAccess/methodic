/**
 * Получить реальный IP клиента.
 * Учитывает прокси (x-forwarded-for, x-real-ip).
 * @param {import('express').Request} req
 * @returns {string}
 */
function getClientIp(req) {
  // Прокси-заголовки (первый в списке — реальный клиент)
  const forwarded = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (forwarded && forwarded !== 'unknown') return forwarded;

  const realIp = req.headers['x-real-ip'];
  if (realIp) return String(realIp).trim();

  // Прямое соединение
  const addr = req.socket?.remoteAddress || req.ip || '';
  return String(addr).replace(/^::ffff:/i, '').trim();
}

/**
 * Проверка: частный ли IPv4-адрес.
 * Разрешаем: 127.0.0.1, 10.x.x.x, 172.16-31.x.x, 192.168.x.x.
 * @param {string} ip
 * @returns {boolean}
 */
function isPrivateIp(ip) {
  ip = String(ip || '').trim();

  // IPv4
  const parts = ip.split('.');
  if (parts.length === 4) {
    const nums = parts.map(Number);
    if (nums.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) {
      const [a, b] = nums;
      return a === 127 ||
        a === 10 ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168);
    }
  }

  return false;
}

/**
 * Проверка: есть ли IP в белом списке.
 * @param {string} ip
 * @returns {boolean}
 */
function isAllowedIp(ip) {
  const allowed = process.env.ALLOWED_IPS;
  if (!allowed) return false;
  const list = allowed.split(',').map(s => s.trim()).filter(Boolean);
  return list.includes(ip);
}

/**
 * Middleware: разрешить доступ с частных IPv4-сетей или из белого списка.
 * Внешние IP получают 404.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {void}
 */
function requireLocal(req, res, next) {
  const ip = getClientIp(req);

  // Белый список имеет приоритет
  if (isAllowedIp(ip)) {
    return next();
  }

  // Иначе — только частные IPv4-сети
  if (isPrivateIp(ip)) {
    return next();
  }

  console.log('[requireLocal] Блокировка доступа с IP:', ip);
  return res.status(404).send('Страница не найдена');
}

/**
 * Проверка: авторизован ли пользователь.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {void}
 */
function requireAuth(req, res, next) {
  if (req.session && req.session.adminAuth) {
    return next();
  }
  return res.status(401).redirect('/admin/login');
}

module.exports = { requireAuth, requireLocal };
