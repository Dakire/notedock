'use strict';
const fs = require('fs');
const path = require('path');

const MAX_BYTES = 1024 * 1024; // rotation à 1 Mo (main.log -> main.log.1)

/** Logger fichier minimal, jamais bloquant : une erreur de log ne fait jamais planter l'app. */
function createLogger(dir, { echo = false } = {}) {
  const file = path.join(dir, 'main.log');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* ignoré */ }

  function write(level, args) {
    const msg = args.map(a => (a instanceof Error ? `${a.message}\n${a.stack}` : typeof a === 'string' ? a : safeJson(a))).join(' ');
    const line = `${new Date().toISOString()} ${level.padEnd(5)} ${msg}\n`;
    try {
      try { if (fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, file + '.1'); } catch { /* pas encore de fichier */ }
      fs.appendFileSync(file, line);
    } catch { /* ignoré */ }
    if (echo) process.stderr.write(line);
  }
  return {
    file,
    info: (...a) => write('INFO', a),
    warn: (...a) => write('WARN', a),
    error: (...a) => write('ERROR', a)
  };
}

function safeJson(v) { try { return JSON.stringify(v); } catch { return String(v); } }

module.exports = { createLogger };
