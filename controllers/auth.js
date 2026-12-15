'use strict';

/**
 * Контроллер авторизации.
 * Маршруты: GET /admin/login, POST /admin/login, POST /admin/logout
 */

const config = require('../utils/config');
const crypto = require('crypto');

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * GET /admin/login — форма входа.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
function loginForm(req, res) {
  res.render('admin/login', { error: null });
}

/**
 * POST /admin/login — проверка логина/пароля.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
function login(req, res) {
  const { user, pass } = req.body;
  if (safeEqual(user || '', config.ADMIN_USER) && safeEqual(pass || '', config.ADMIN_PASS)) {
    return req.session.regenerate((err) => {
      if (err) return res.status(500).send('Не удалось создать сессию');
      req.session.adminAuth = true;
      req.session.save((saveErr) => {
        if (saveErr) return res.status(500).send('Не удалось сохранить сессию');
        res.redirect('/admin');
      });
    });
  }
  res.render('admin/login', { error: 'Неверный логин или пароль' });
}

/**
 * POST /admin/logout — выход.
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
function logout(req, res) {
  req.session.destroy((err) => {
    if (err) return res.status(500).send('Не удалось завершить сессию');
    res.clearCookie('connect.sid');
    res.redirect('/admin/login');
  });
}

module.exports = { loginForm, login, logout };
