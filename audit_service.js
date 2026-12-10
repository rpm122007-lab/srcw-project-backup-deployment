/**
 * SRCW Final-Year Project Monitoring Portal
 * Audit Service (Append-Only Audit_Log)
 */

function recordAudit_(actorEmail, action, entityType, entityId, summary) {
  const row = {
    Audit_ID: generateId_('AUD'),
    Actor_Email: String(actorEmail || 'SYSTEM'),
    Action: String(action || ''),
    Entity_Type: String(entityType || ''),
    Entity_ID: String(entityId || ''),
    Timestamp: new Date().toISOString(),
    Summary: String(summary || '').slice(0, 500),
  };
  appendRecord_(PORTAL_CONFIG.SHEETS.AUDIT_LOG, row);
  return row;
}
