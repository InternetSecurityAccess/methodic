'use strict';

const fs = require('fs');
const path = require('path');

const files = [
  'server.js',
  'database/db.js',
  'database/constructor.js',
  'controllers/home.js',
  'controllers/admin.js',
  'controllers/upload.js',
  'controllers/files.js',
  'controllers/export.js',
  'controllers/auth.js',
  'controllers/references.js',
  'controllers/specialties.js',
  'controllers/constructor.js',
  'controllers/constructor-data.js',
  'middleware/auth.js',
  'utils/links.js',
  'utils/helpers.js',
  'utils/config.js',
];

let hasError = false;

files.forEach(file => {
  const filePath = path.join(__dirname, '..', file);
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    new Function(content);
    console.log(`✓ ${file} - OK`);
  } catch (e) {
    console.error(`✗ ${file} - ERROR: ${e.message}`);
    hasError = true;
  }
});

if (hasError) {
  process.exit(1);
} else {
  console.log('\nAll files passed syntax check!');
}
