const db = require('../db/db');

function logAction(entityType, entityId, action, details = '', actor = 'system') {
  db.prepare(
    `INSERT INTO audit_log (entity_type, entity_id, action, details, actor) VALUES (?, ?, ?, ?, ?)`
  ).run(entityType, entityId, action, details, actor);
}

module.exports = { logAction };
