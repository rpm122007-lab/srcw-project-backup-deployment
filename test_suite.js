/**
 * SRCW Final-Year Project Monitoring Portal
 * Automated Acceptance & Security Verification Suite (Section 13)
 *
 * Run runAllSecurityAndFunctionalTests() from the Apps Script editor
 * on synthetic test data ONLY (never on live student records).
 */

function runAllSecurityAndFunctionalTests() {
  const results = [];
  const record = function (testId, passed, detail) {
    results.push({ testId: testId, passed: Boolean(passed), detail: String(detail || '') });
  };

  // SEC-01: Student trying to access another student's ID must fail
  try {
    assertCanReadStudent_(
      { authenticated: true, role: PORTAL_CONFIG.ROLES.STUDENT, studentId: 'STU-001', departmentId: 'DEPT-CS' },
      'STU-002'
    );
    record('SEC-01', false, 'Cross-student read was NOT blocked.');
  } catch (e) {
    record('SEC-01', e.message.indexOf('Access denied') !== -1, e.message);
  }

  // SEC-02: Guide requesting unallotted student must fail
  try {
    assertCanReadStudent_(
      { authenticated: true, role: PORTAL_CONFIG.ROLES.GUIDE, facultyId: 'FAC-001', departmentId: 'DEPT-CS' },
      'STU-002'
    );
    record('SEC-02', false, 'Unallotted student access was NOT blocked.');
  } catch (e) {
    record('SEC-02', e.message.indexOf('not allotted') !== -1 || e.message.indexOf('Access denied') !== -1, e.message);
  }

  // SEC-03: Dean attempting mutation must fail
  try {
    assertGuideCanReviewStudent_(
      { authenticated: true, role: PORTAL_CONFIG.ROLES.DEAN, departmentId: 'DEPT-CS' },
      'STU-001'
    );
    record('SEC-03', false, 'Dean mutation was NOT blocked.');
  } catch (e) {
    record('SEC-03', e.message.indexOf('read-only') !== -1, e.message);
  }

  // FILE-02: Unsupported file extension rejected
  try {
    validateUploadPayload_('malware.exe', 'application/octet-stream', Utilities.base64Encode('test'));
    record('FILE-02', false, 'Unsupported file extension was NOT rejected.');
  } catch (e) {
    record('FILE-02', e.message.indexOf('Unsupported file type') !== -1, e.message);
  }

  // FILE-03: Unauthorised file reference access rejected
  try {
    assertCanReadStudent_(
      { authenticated: true, role: PORTAL_CONFIG.ROLES.STUDENT, studentId: 'STU-001', departmentId: 'DEPT-CS' },
      'STU-999'
    );
    record('FILE-03', false, 'Unauthorised student file check did NOT fail.');
  } catch (e) {
    record('FILE-03', e.message.indexOf('Access denied') !== -1, e.message);
  }

  // Health classification math (Section 24.4)
  var h1 = classifyHealthStatus_(45, 45);
  var h2 = classifyHealthStatus_(35, 45);
  var h3 = classifyHealthStatus_(20, 45);
  record(
    'CALC-24.4',
    h1.healthStatus === 'On Track' && h2.healthStatus === 'Attention' && h3.healthStatus === 'Critical',
    '45/45=' + h1.healthStatus + ', 35/45=' + h2.healthStatus + ', 20/45=' + h3.healthStatus
  );

  // Admin impersonation prohibition (Section 3)
  try {
    assertCanReadStudent_(
      { authenticated: true, role: PORTAL_CONFIG.ROLES.ADMIN, departmentId: 'DEPT-CS' },
      'STU-001'
    );
    record('SEC-ADMIN', false, 'Admin student workspace read was NOT blocked.');
  } catch (e) {
    record('SEC-ADMIN', e.message.indexOf('impersonate') !== -1, e.message);
  }

  // BULK-01: Formula injection prefix stripped from CSV cells
  var sanitized = sanitizeCsvCellText_('=cmd|calc', 100);
  record('BULK-01', sanitized === 'cmd|calc', 'Sanitized CSV cell: ' + sanitized);

  // BULK-02: Bulk CSV validator rejects non-@srcw.ac.in email & duplicate Register_No
  var badCsv = [
    'Register_No,Student_Name,College_Email,Programme,Year,Section',
    '24BCS901,Test One,test1@gmail.com,B.Sc. Computer Science,III Year,A',
    '24BCS901,Test Two,test2@srcw.ac.in,B.Sc. Computer Science,III Year,A',
  ].join('\n');
  var bulkCheck = validateBulkStudentCsv_(
    badCsv,
    { authenticated: true, role: PORTAL_CONFIG.ROLES.ADMIN, departmentId: 'DEPT-CS' },
    { autoCreateGuides: false }
  );
  record('BULK-02', !bulkCheck.valid && bulkCheck.errorCount >= 2, 'Errors caught: ' + bulkCheck.errorCount);

  Logger.log(JSON.stringify(results, null, 2));
  return results;
}
