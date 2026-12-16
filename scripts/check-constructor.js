'use strict';

const fs = require('fs');
const path = require('path');

const files = [
  'server.js',
  'database/constructor.js',
  'controllers/constructor.js',
  'controllers/constructor-data.js',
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
