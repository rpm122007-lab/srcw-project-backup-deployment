/**
 * SRCW Final-Year Project Monitoring Portal
 * Section 4.1 Authentication Proof-of-Concept (Server-Side)
 *
 * SECURITY RULE: Never accept an email address supplied by the browser.
 * Always resolve identity server-side via Session.getActiveUser().getEmail()
 * and enforce domain + User_Master active status checks on every call.
 */

const ALLOWED_DOMAIN = 'srcw.ac.in';

/**
 * Re-verifies identity from an authenticated client call (never accepts email arguments).
 */
function checkServerIdentity() {
  const authResult = verifyUserIdentity_();
  logAuthAttempt_(authResult);
  return authResult;
}

/**
 * Core server-side identity & role lookup against User_Master.
 */
function verifyUserIdentity_() {
  const timestamp = new Date().toISOString();
  const activeEmail = normalizeEmail_(Session.getActiveUser().getEmail());
  const effectiveEmail = normalizeEmail_(Session.getEffectiveUser().getEmail());

  // 1. Check whether Apps Script actually exposed the signed-in visitor's email
  if (!activeEmail) {
    return {
      status: 'IDENTITY_UNAVAILABLE',
      allowed: false,
      testCodeHint: 'BLOCKER',
      message:
        'Server could not read Session.getActiveUser().getEmail(). Verify deployment is Execute as: Me and Who has access: Anyone within srcw.ac.in, or switch to Firebase Auth / Google Identity Services per Section 4.1.',
      verifiedEmail: null,
      effectiveScriptOwner: effectiveEmail || null,
      role: null,
      departmentId: null,
      checkedAt: timestamp,
    };
  }

  // 2. Enforce official @srcw.ac.in Workspace domain
  const domain = activeEmail.split('@')[1] || '';
  if (domain !== ALLOWED_DOMAIN) {
    return {
      status: 'DENIED_DOMAIN',
      allowed: false,
      testCodeHint: 'AUTH-02',
      message: 'Access denied. Sign in with an official @srcw.ac.in Google Workspace account.',
      verifiedEmail: activeEmail,
      role: null,
      departmentId: null,
      checkedAt: timestamp,
    };
  }

  // 3. Look up user in private User_Master sheet
  const sheetId = PropertiesService.getScriptProperties().getProperty('MASTER_SHEET_ID');
  if (!sheetId) {
    return {
      status: 'CONFIG_MISSING',
      allowed: false,
      testCodeHint: 'SETUP',
      message: 'MASTER_SHEET_ID Script Property is not configured by the administrator.',
      verifiedEmail: activeEmail,
      role: null,
      departmentId: null,
      checkedAt: timestamp,
    };
  }

  const ss = SpreadsheetApp.openById(sheetId);
  const userSheet = ss.getSheetByName('User_Master');
  if (!userSheet) {
    return {
      status: 'SCHEMA_MISSING',
      allowed: false,
      testCodeHint: 'SETUP',
      message: 'User_Master tab was not found in the master spreadsheet.',
      verifiedEmail: activeEmail,
      role: null,
      departmentId: null,
      checkedAt: timestamp,
    };
  }

  const rows = userSheet.getDataRange().getValues();
  if (rows.length < 2) {
    return {
      status: 'DENIED_UNREGISTERED',
      allowed: false,
      testCodeHint: 'AUTH-03',
      message: 'Access denied. Your @srcw.ac.in account is not registered in User_Master.',
      verifiedEmail: activeEmail,
      role: null,
      departmentId: null,
      checkedAt: timestamp,
    };
  }

  const headers = rows[0].map(function (h) {
    return String(h).trim();
  });
  const col = {
    userId: headers.indexOf('User_ID'),
    email: headers.indexOf('College_Email'),
    name: headers.indexOf('Display_Name'),
    role: headers.indexOf('Role'),
    deptId: headers.indexOf('Department_ID'),
    status: headers.indexOf('Active_Status'),
  };

  for (var i = 1; i < rows.length; i++) {
    var rowEmail = normalizeEmail_(rows[i][col.email]);
    if (rowEmail === activeEmail) {
      var activeStatus = String(rows[i][col.status] || '').trim();
      if (activeStatus.toLowerCase() !== 'active') {
        return {
          status: 'DENIED_INACTIVE',
          allowed: false,
          testCodeHint: 'AUTH-04',
          message: 'Access denied. Your portal account is currently marked Inactive.',
          verifiedEmail: activeEmail,
          displayName: String(rows[i][col.name] || ''),
          role: String(rows[i][col.role] || ''),
          departmentId: String(rows[i][col.deptId] || ''),
          checkedAt: timestamp,
        };
      }

      return {
        status: 'ALLOWED',
        allowed: true,
        testCodeHint: 'AUTH-01',
        message: 'Identity verified via Google Workspace (@srcw.ac.in). Active role mapped.',
        userId: String(rows[i][col.userId] || ''),
        verifiedEmail: activeEmail,
        displayName: String(rows[i][col.name] || ''),
        role: String(rows[i][col.role] || ''),
        departmentId: String(rows[i][col.deptId] || ''),
        checkedAt: timestamp,
      };
    }
  }

  return {
    status: 'DENIED_UNREGISTERED',
    allowed: false,
    testCodeHint: 'AUTH-03',
    message: 'Access denied. Your @srcw.ac.in account is not registered in the portal.',
    verifiedEmail: activeEmail,
    role: null,
    departmentId: null,
    checkedAt: timestamp,
  };
}

function logAuthAttempt_(authResult) {
  try {
    var sheetId = PropertiesService.getScriptProperties().getProperty('MASTER_SHEET_ID');
    if (!sheetId) return;
    var ss = SpreadsheetApp.openById(sheetId);
    var auditSheet = ss.getSheetByName('Audit_Log');
    if (!auditSheet) return;

    auditSheet.appendRow([
      'AUD-' + Utilities.getUuid().slice(0, 8).toUpperCase(),
      authResult.verifiedEmail || 'UNIDENTIFIED_SESSION',
      'AUTH_POC_CHECK_' + authResult.status,
      'User_Session',
      authResult.userId || 'N/A',
      authResult.checkedAt,
      authResult.message,
    ]);
  } catch (err) {
    Logger.log('Audit log write skipped: ' + err);
  }
}

