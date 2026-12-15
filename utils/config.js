'use strict';

const isProduction = process.env.NODE_ENV === 'production';

const config = {
  PORT: Number.parseInt(process.env.PORT || '3000', 10),
  HOST: process.env.HOST || '127.0.0.1',
  ADMIN_USER: process.env.ADMIN_USER || '',
  ADMIN_PASS: process.env.ADMIN_PASS || '',
  SESSION_SECRET: process.env.SESSION_SECRET || '',
  isProduction,
};

function validateConfig() {
  const missing = ['ADMIN_USER', 'ADMIN_PASS', 'SESSION_SECRET'].filter((key) => !config[key]);
  if (missing.length) {
    throw new Error(`Не заданы обязательные переменные окружения: ${missing.join(', ')}`);
  }
  if (config.SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET должен содержать не менее 32 символов');
  }
}

module.exports = { ...config, validateConfig };
