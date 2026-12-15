'use strict';

/**
 * Middleware для проверки авторизации и локального доступа в админку.
 * Простая проверка сессии — логин/пароль из .env.
 */

/**
 * Проверка: приватный ли IP-адрес.
 * @param {string} ip
 * @returns {boolean}
 */
function isPrivateIp(ip) {
  if (ip === '::1') return true;
  if (ip === '127.0.0.1') return true;
  const octets = String(ip).split('.').map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [first, second] = octets;
  return first === 10 || first === 127 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168);
}

/**
 * Middleware: разрешить доступ только с локальных IP.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 * @returns {void}
 */
function requireLocal(req, res, next) {
  const ip = String(req.socket?.remoteAddress || req.ip || '').replace(/^::ffff:/, '');
  if (isPrivateIp(ip)) {
    return next();
  }
  return res.status(403).send('Доступ разрешён только с локальных адресов');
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
