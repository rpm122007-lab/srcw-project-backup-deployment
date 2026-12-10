/**
 * SRCW Final-Year Project Monitoring Portal
 * Server-Side Authentication & Role-Based Access Control (Section 3 & 4.1)
 *
 * NON-NEGOTIABLE SECURITY RULE:
 * Every server function MUST verify identity from Session.getActiveUser().getEmail()
 * and verify active role, department, and record ownership before reading or mutating data.
 */

function normalizeEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function sanitizeText_(value, maxLen) {
  return String(value || '').trim().slice(0, maxLen || 2000);
}

function validateSafeUrl_(url, allowedHosts) {
  var raw = String(url || '').trim();
  if (!raw) return '';
  if (/[\s\u0000-\u001F\u007F]/.test(raw)) {
    throw new Error('URL must not contain whitespace or control characters.');
  }
  if (!/^https:\/\/[^\s/$.?#][^\s]*$/i.test(raw)) {
    throw new Error('URL must begin with https:// and be valid.');
  }

  // Extract authority strictly before path/query/fragment to block userinfo (@) and path/query spoofing
  var afterScheme = raw.slice('https://'.length);
  var authorityMatch = afterScheme.match(/^([^/?#]+)/);
  var authority = authorityMatch ? authorityMatch[1] : '';
  if (!authority || authority.indexOf('@') !== -1) {
    throw new Error('URL must begin with https:// and be valid.');
  }

  // Strip optional numeric port if present
  var hostPart = authority;
  var colonIdx = authority.indexOf(':');
  if (colonIdx !== -1) {
    var portStr = authority.slice(colonIdx + 1);
    if (!/^\d{1,5}$/.test(portStr) || Number(portStr) < 1 || Number(portStr) > 65535) {
      throw new Error('URL contains an invalid port.');
    }
    hostPart = authority.slice(0, colonIdx);
  }

  var hostname = hostPart.toLowerCase().replace(/\.$/, '');
  if (
    !hostname ||
    hostname.indexOf('..') !== -1 ||
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(hostname)
  ) {
    throw new Error('URL must begin with https:// and have a valid domain name.');
  }

  if (allowedHosts && allowedHosts.length > 0) {
    var matched = allowedHosts.some(function (host) {
      var h = String(host || '').trim().toLowerCase();
      if (!h) return false;
      if (h === 'canva.link') {
        return hostname === 'canva.link';
      }
      return hostname === h || (hostname.length > h.length + 1 && hostname.slice(-(h.length + 1)) === '.' + h);
    });
    if (!matched) {
      throw new Error('URL host must be one of: ' + allowedHosts.join(', '));
    }
  }
  return raw;
}

/**
 * Resolves and verifies the signed-in user strictly on the server.
 */
function authenticateSession_() {
  const activeEmail = normalizeEmail_(Session.getActiveUser().getEmail());
  if (!activeEmail) {
    return {
      authenticated: false,
      code: 'IDENTITY_UNAVAILABLE',
      message: 'Server could not verify your Google Workspace identity. Ensure deployment is Execute as: Me and Who has access: Anyone within srcw.ac.in.',
    };
  }

  const domain = activeEmail.split('@')[1] || '';
  if (domain !== PORTAL_CONFIG.ALLOWED_DOMAIN) {
    return {
      authenticated: false,
      code: 'DENIED_DOMAIN',
      email: activeEmail,
      message: 'Access denied. Only official @' + PORTAL_CONFIG.ALLOWED_DOMAIN + ' Google Workspace accounts are permitted.',
    };
  }

  const user = findOneRecord_(PORTAL_CONFIG.SHEETS.USER_MASTER, function (u) {
    return normalizeEmail_(u.College_Email) === activeEmail;
  });

  if (!user) {
    return {
      authenticated: false,
      code: 'DENIED_UNREGISTERED',
      email: activeEmail,
      message: 'Access denied. Your @' + PORTAL_CONFIG.ALLOWED_DOMAIN + ' account is not registered in User_Master.',
    };
  }

  if (String(user.Active_Status).trim().toLowerCase() !== 'active') {
    return {
      authenticated: false,
      code: 'DENIED_INACTIVE',
      email: activeEmail,
      message: 'Access denied. Your portal account is marked Inactive.',
    };
  }

  const normalizedRole = String(user.Role || '').trim();
  var studentRecord = null;
  var facultyRecord = null;

  if (normalizedRole === PORTAL_CONFIG.ROLES.STUDENT) {
    studentRecord = findOneRecord_(PORTAL_CONFIG.SHEETS.STUDENT_MASTER, function (s) {
      return normalizeEmail_(s.College_Email) === activeEmail && String(s.Active_Status).toLowerCase() === 'active';
    });
    if (!studentRecord) {
      return {
        authenticated: false,
        code: 'DENIED_STUDENT_INACTIVE',
        email: activeEmail,
        message: 'Access denied. No active Student_Master record found for this account.',
      };
    }
  } else if (normalizedRole === PORTAL_CONFIG.ROLES.GUIDE || normalizedRole === PORTAL_CONFIG.ROLES.HOD) {
    facultyRecord = findOneRecord_(PORTAL_CONFIG.SHEETS.FACULTY_MASTER, function (f) {
      return normalizeEmail_(f.College_Email) === activeEmail && String(f.Active_Status).toLowerCase() === 'active';
    });
  }

  return {
    authenticated: true,
    userId: String(user.User_ID),
    email: activeEmail,
    displayName: String(user.Display_Name),
    role: normalizedRole,
    departmentId: String(user.Department_ID),
    studentId: studentRecord ? String(studentRecord.Student_ID) : null,
    facultyId: facultyRecord ? String(facultyRecord.Faculty_ID) : null,
    studentProfile: studentRecord,
    facultyProfile: facultyRecord,
  };
}

function requireAuth_(allowedRoles) {
  const ctx = authenticateSession_();
  if (!ctx.authenticated) {
    throw new Error(ctx.message || 'Access denied.');
  }
  if (allowedRoles && allowedRoles.length > 0 && allowedRoles.indexOf(ctx.role) === -1) {
    throw new Error('Access denied. Role "' + ctx.role + '" is not authorized for this operation.');
  }
  return ctx;
}

function rejectDeanMutation_(ctx) {
  if (ctx.role === PORTAL_CONFIG.ROLES.DEAN) {
    throw new Error('Access denied. Dean access is strictly read-only in Version 1.');
  }
}

/**
 * Enforces record-level ownership for Student, Guide, HoD, Dean.
 */
function assertCanReadStudent_(ctx, targetStudentId) {
  const studentId = String(targetStudentId || '').trim();
  if (!studentId) {
    throw new Error('Student_ID is required.');
  }

  if (ctx.role === PORTAL_CONFIG.ROLES.STUDENT) {
    if (ctx.studentId !== studentId) {
      throw new Error('Access denied. Students can only access their own project record.');
    }
    return true;
  }

  if (ctx.role === PORTAL_CONFIG.ROLES.GUIDE) {
    if (!ctx.facultyId) {
      throw new Error('Access denied. Active Faculty_Master record required.');
    }
    const allotment = findOneRecord_(PORTAL_CONFIG.SHEETS.GUIDE_ALLOTMENT, function (a) {
      return (
        String(a.Student_ID) === studentId &&
        String(a.Faculty_ID) === ctx.facultyId &&
        String(a.Active_Status).toLowerCase() === 'active'
      );
    });
    if (!allotment) {
      throw new Error('Access denied. This student is not allotted to you.');
    }
    return true;
  }

  if (ctx.role === PORTAL_CONFIG.ROLES.HOD || ctx.role === PORTAL_CONFIG.ROLES.DEAN) {
    const student = findOneRecord_(PORTAL_CONFIG.SHEETS.STUDENT_MASTER, function (s) {
      return String(s.Student_ID) === studentId;
    });
    if (!student) {
      throw new Error('Student record not found.');
    }
    const studentUser = findOneRecord_(PORTAL_CONFIG.SHEETS.USER_MASTER, function (u) {
      return normalizeEmail_(u.College_Email) === normalizeEmail_(student.College_Email);
    });
    if (studentUser && String(studentUser.Department_ID) !== ctx.departmentId) {
      throw new Error('Access denied. Student belongs to another department.');
    }
    return true;
  }

  if (ctx.role === PORTAL_CONFIG.ROLES.ADMIN) {
    throw new Error('Access denied. Administrators cannot open or impersonate student workspaces.');
  }

  throw new Error('Access denied.');
}

function assertGuideCanReviewStudent_(ctx, targetStudentId) {
  rejectDeanMutation_(ctx);
  if (ctx.role === PORTAL_CONFIG.ROLES.ADMIN) {
    throw new Error('Access denied. Administrators must not impersonate guides.');
  }
  if (ctx.role !== PORTAL_CONFIG.ROLES.GUIDE) {
    throw new Error('Access denied. Only the assigned Faculty Guide can submit review decisions.');
  }
  return assertCanReadStudent_(ctx, targetStudentId);
}
