'use strict';

/**
 * Middleware для проверки авторизации в админке.
 * Простая проверка сессии — логин/пароль из .env.
 */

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

module.exports = { requireAuth };
