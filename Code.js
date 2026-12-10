/**
 * SRCW Final-Year Project Monitoring Portal
 * Web App Entry Point & Initial State Bootstrapper
 */

function doGet(e) {
  const mode = e && e.parameter && e.parameter.mode ? String(e.parameter.mode) : '';
  if (mode === 'poc') {
    const authResult =
      typeof verifyUserIdentity_ === 'function'
        ? verifyUserIdentity_()
        : {
            status: 'POC_READY',
            allowed: false,
            message: 'AuthPoc.gs helper not loaded; falling back to portal session check.',
            checkedAt: new Date().toISOString(),
          };
    if (typeof logAuthAttempt_ === 'function') {
      logAuthAttempt_(authResult);
    }

    try {
      const pocTemplate = createTemplateFromCandidates_(['AuthPoc', 'auth_poc']);
      pocTemplate.initialAuthJson = JSON.stringify(authResult);
      return pocTemplate
        .evaluate()
        .setTitle('SRCW Project Portal — Auth Proof of Concept')
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT)
        .addMetaTag('viewport', 'width=device-width, initial-scale=1');
    } catch (pocErr) {
      if (typeof buildInlinePocHtmlOutput_ === 'function') {
        return buildInlinePocHtmlOutput_(authResult);
      }
      return HtmlService.createHtmlOutput(
        '<pre>' + JSON.stringify(authResult, null, 2).replace(/</g, '&lt;') + '</pre>'
      );
    }
  }

  const template = createTemplateFromCandidates_(['Index', 'index']);
  return template
    .evaluate()
    .setTitle('SRCW Final-Year Project Monitoring Portal')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function createTemplateFromCandidates_(candidates) {
  for (var i = 0; i < candidates.length; i++) {
    try {
      return HtmlService.createTemplateFromFile(candidates[i]);
    } catch (err) {
      // Try next filename candidate
    }
  }
  throw new Error(
    'HTML file "' +
      candidates[0] +
      '.html" was not found. In Apps Script, click + -> HTML (not Script) and name it ' +
      candidates[0] +
      '.'
  );
}

function include_(filename) {
  const map = {
    Styles: ['Styles', 'styles'],
    ClientApp: ['ClientApp', 'client_app', 'clientapp', 'Client_App'],
  };
  const candidates = map[filename] || [filename];
  for (var i = 0; i < candidates.length; i++) {
    try {
      return HtmlService.createHtmlOutputFromFile(candidates[i]).getContent();
    } catch (err) {
      // Try next filename candidate
    }
  }
  throw new Error(
    'HTML partial "' +
      filename +
      '.html" was not found. Create it in Apps Script via + -> HTML.'
  );
}

/**
 * Called on initial load by ClientApp.html.
 * Returns server-verified identity and initial role-specific data without trusting any client input.
 */
function getInitialPortalState() {
  try {
    const auth = authenticateSession_();
    if (!auth.authenticated) {
      return {
        authenticated: false,
        authError: auth,
      };
    }

    var initialData = null;
    if (auth.role === PORTAL_CONFIG.ROLES.STUDENT) {
      initialData = buildStudentWorkspaceBundle_(auth.studentId);
    } else if (auth.role === PORTAL_CONFIG.ROLES.GUIDE) {
      initialData = getGuideDashboard();
    } else if (auth.role === PORTAL_CONFIG.ROLES.HOD) {
      initialData = getHodDashboard({});
    } else if (auth.role === PORTAL_CONFIG.ROLES.DEAN) {
      initialData = getDeanDashboard({});
    } else if (auth.role === PORTAL_CONFIG.ROLES.ADMIN) {
      initialData = getAdminConsoleData();
    }

    if (!initialData || typeof initialData !== 'object') {
      return {
        authenticated: false,
        authError: {
          code: 'ROLE_OR_DATA_ERROR',
          message:
            'Unable to load dashboard data for role "' +
            (auth.role || 'None') +
            '". Verify your User_Master role and profile records.',
        },
      };
    }

    return JSON.parse(
      JSON.stringify({
        authenticated: true,
        user: {
          userId: auth.userId,
          email: auth.email,
          displayName: auth.displayName,
          role: auth.role,
          departmentId: auth.departmentId,
          studentId: auth.studentId,
          facultyId: auth.facultyId,
        },
        initialData: initialData,
      })
    );
  } catch (err) {
    return {
      authenticated: false,
      authError: {
        code: 'SETUP_OR_SERVER_ERROR',
        message: err && err.message ? err.message : String(err),
      },
    };
  }
}
