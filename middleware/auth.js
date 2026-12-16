'use strict';

/**
 * Middleware для проверки авторизации и локального доступа в админку.
 * Простая проверка сессии — логин/пароль из .env.
 */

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
 * Проверка: приватный ли IP-адрес.
 * @param {string} ip
 * @returns {boolean}
 */
function isPrivateIp(ip) {
  ip = String(ip || '').trim();

  // IPv6 loopback
  if (ip === '::1' || ip === '0:0:0:0:0:0:0:1') return true;

  // IPv4-mapped IPv6: ::ffff:192.168.x.x
  const mapped = ip.replace(/^::ffff:/i, '');
  if (mapped !== ip) ip = mapped;

  // IPv4
  const parts = ip.split('.');
  if (parts.length === 4) {
    const nums = parts.map(Number);
    if (nums.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) {
      const [a, b] = nums;
      return a === 10 ||
        a === 127 ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168);
    }
  }

  return false;
}

/**
 * Middleware: разрешить доступ только с локальных IP.
 * Внешние IP получают 404 (не раскрываем существование админки).
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {void}
 */
function requireLocal(req, res, next) {
  const ip = getClientIp(req);
  const private = isPrivateIp(ip);
  console.log('[requireLocal] IP:', ip, '-> private:', private);
  if (private) {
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
