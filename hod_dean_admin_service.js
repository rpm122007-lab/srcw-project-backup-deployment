/**
 * SRCW Final-Year Project Monitoring Portal
 * HoD, Dean (Read-Only) & Administrator Services (Section 3, 6.3, 6.4, 7.4, 7.5, 10)
 */

function buildDepartmentAnalytics_(departmentId, filters) {
  const f = filters || {};
  const todayStr = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  const currentTarget = getTargetProgressForDate_(todayStr);
  const weekAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const users = getAllRecords_(PORTAL_CONFIG.SHEETS.USER_MASTER);
  const students = findRecords_(PORTAL_CONFIG.SHEETS.STUDENT_MASTER, function (s) {
    if (String(s.Active_Status).toLowerCase() !== 'active') return false;
    var u = users.filter(function (usr) {
      return normalizeEmail_(usr.College_Email) === normalizeEmail_(s.College_Email);
    })[0];
    return !u || String(u.Department_ID) === String(departmentId);
  });

  const facultyList = findRecords_(PORTAL_CONFIG.SHEETS.FACULTY_MASTER, function (fac) {
    return String(fac.Department_ID) === String(departmentId) && String(fac.Active_Status).toLowerCase() === 'active';
  });
  const allotments = findRecords_(PORTAL_CONFIG.SHEETS.GUIDE_ALLOTMENT, function (a) {
    return String(a.Active_Status).toLowerCase() === 'active';
  });
  const projects = getAllRecords_(PORTAL_CONFIG.SHEETS.PROJECT_MASTER);
  const updates = getAllRecords_(PORTAL_CONFIG.SHEETS.PROGRESS_UPDATES);
  const reviews = getAllRecords_(PORTAL_CONFIG.SHEETS.REVIEW_MASTER);
  const milestonesMaster = getAllRecords_(PORTAL_CONFIG.SHEETS.MILESTONE_MASTER).sort(function (a, b) {
    return Number(a.Sequence_No) - Number(b.Sequence_No);
  });
  const studentMilestones = getAllRecords_(PORTAL_CONFIG.SHEETS.STUDENT_MILESTONE);
  const documents = getAllRecords_(PORTAL_CONFIG.SHEETS.DOCUMENT_MASTER);

  var registeredProjects = 0;
  var proposalsApproved = 0;
  var proposalsPending = 0;
  var overdueMilestonesCount = 0;
  var demoReadyCount = 0;
  var onTrackCount = 0;
  var attentionCount = 0;
  var criticalCount = 0;
  var totalReviewsCompleted = 0;

  const guideSummaryMap = {};
  facultyList.forEach(function (fac) {
    guideSummaryMap[fac.Faculty_ID] = {
      facultyId: fac.Faculty_ID,
      facultyName: fac.Faculty_Name,
      collegeEmail: fac.College_Email,
      designation: fac.Designation,
      studentCount: 0,
      avgProgressPct: 0,
      progressSum: 0,
      reviewsCompleted: 0,
      delayedCount: 0,
      demoReadyCount: 0,
    };
  });

  const rows = [];

  students.forEach(function (s) {
    var allot = allotments.filter(function (a) {
      return String(a.Student_ID) === String(s.Student_ID);
    })[0] || null;
    var fac = allot
      ? facultyList.filter(function (x) {
          return String(x.Faculty_ID) === String(allot.Faculty_ID);
        })[0] || null
      : null;
    var proj = projects.filter(function (p) {
      return String(p.Student_ID) === String(s.Student_ID);
    })[0] || null;
    var stuUpdates = updates
      .filter(function (u) {
        return String(u.Student_ID) === String(s.Student_ID);
      })
      .sort(function (a, b) {
        return Number(b.Week_No) - Number(a.Week_No);
      });
    var stuReviews = reviews
      .filter(function (r) {
        return String(r.Student_ID) === String(s.Student_ID);
      })
      .sort(function (a, b) {
        return Number(b.Review_No) - Number(a.Review_No);
      });
    var stuMs = studentMilestones.filter(function (sm) {
      return String(sm.Student_ID) === String(s.Student_ID);
    });
    var stuDocs = documents.filter(function (d) {
      return String(d.Student_ID) === String(s.Student_ID);
    });

    if (proj) {
      registeredProjects++;
      if (proj.Approval_Status === PORTAL_CONFIG.PROPOSAL_STATUS.APPROVED) proposalsApproved++;
      if (proj.Approval_Status === PORTAL_CONFIG.PROPOSAL_STATUS.SUBMITTED || proj.Approval_Status === PORTAL_CONFIG.PROPOSAL_STATUS.REVISION_REQUIRED) {
        proposalsPending++;
      }
      if (String(proj.Demo_Ready).toLowerCase() === 'true') demoReadyCount++;
    }

    var stuOverdueMs = milestonesMaster.filter(function (ms) {
      if (String(ms.Due_Date).slice(0, 10) >= todayStr) return false;
      var matched = stuMs.filter(function (sm) {
        return String(sm.Milestone_ID) === String(ms.Milestone_ID);
      })[0];
      return !matched || String(matched.Guide_Decision) !== PORTAL_CONFIG.MILESTONE_STATUS.APPROVED;
    }).length;
    overdueMilestonesCount += stuOverdueMs;

    var actualPct = proj ? Number(proj.Verified_Progress_Pct || 0) : 0;
    var health = classifyHealthStatus_(actualPct, currentTarget.targetPct);
    if (health.healthStatus === 'On Track') onTrackCount++;
    else if (health.healthStatus === 'Attention') attentionCount++;
    else criticalCount++;

    var hasRecentUpdate = stuUpdates.some(function (u) {
      return String(u.Submitted_At) >= weekAgoIso;
    });
    var completedReviewsForStudent = stuReviews.filter(function (r) {
      return r.Status === PORTAL_CONFIG.REVIEW_STATUS.APPROVED || r.Status === PORTAL_CONFIG.REVIEW_STATUS.REVIEWED || r.Status === PORTAL_CONFIG.REVIEW_STATUS.REVISION_REQUIRED;
    }).length;
    totalReviewsCompleted += completedReviewsForStudent;

    if (fac && guideSummaryMap[fac.Faculty_ID]) {
      var g = guideSummaryMap[fac.Faculty_ID];
      g.studentCount++;
      g.progressSum += actualPct;
      g.reviewsCompleted += completedReviewsForStudent;
      if (health.healthStatus !== 'On Track') g.delayedCount++;
      if (proj && String(proj.Demo_Ready).toLowerCase() === 'true') g.demoReadyCount++;
    }

    var approvedMsCount = stuMs.filter(function (sm) {
      return String(sm.Guide_Decision) === PORTAL_CONFIG.MILESTONE_STATUS.APPROVED;
    }).length;

    var rowObj = {
      studentId: s.Student_ID,
      registerNo: s.Register_No,
      studentName: s.Student_Name,
      collegeEmail: s.College_Email,
      programme: s.Programme,
      year: s.Year,
      section: s.Section,
      facultyId: fac ? fac.Faculty_ID : '',
      guideName: fac ? fac.Faculty_Name : 'Unassigned',
      projectId: proj ? proj.Project_ID : '',
      projectTitle: proj ? proj.Project_Title : 'Not registered',
      domain: proj ? proj.Domain : '—',
      approvalStatus: proj ? proj.Approval_Status : 'Not registered',
      actualVerifiedPct: health.actualVerifiedPct,
      targetPct: health.targetPct,
      variance: health.variance,
      healthStatus: health.healthStatus,
      missingWeeklyUpdate: !hasRecentUpdate,
      overdueMilestones: stuOverdueMs,
      approvedMilestones: approvedMsCount,
      totalMilestones: milestonesMaster.length,
      reviewsCompleted: completedReviewsForStudent,
      latestReviewStatus: stuReviews.length > 0 ? stuReviews[0].Status : 'Pending',
      documentCount: stuDocs.length,
      demoReady: proj ? String(proj.Demo_Ready).toLowerCase() === 'true' : false,
    };

    // Apply requested dashboard filters (DASH-01)
    if (f.facultyId && f.facultyId !== 'ALL' && rowObj.facultyId !== f.facultyId) return;
    if (f.healthStatus && f.healthStatus !== 'ALL' && rowObj.healthStatus !== f.healthStatus) return;
    if (f.approvalStatus && f.approvalStatus !== 'ALL' && rowObj.approvalStatus !== f.approvalStatus) return;
    if (f.programme && f.programme !== 'ALL' && String(rowObj.programme) !== String(f.programme)) return;
    if (f.year && f.year !== 'ALL' && String(rowObj.year) !== String(f.year)) return;
    if (f.section && f.section !== 'ALL' && String(rowObj.section) !== String(f.section)) return;
    if (f.missingUpdateOnly && !rowObj.missingWeeklyUpdate) return;
    if (f.milestoneId && f.milestoneId !== 'ALL') {
      var hasMsApproved = stuMs.some(function (sm) {
        return String(sm.Milestone_ID) === String(f.milestoneId) && String(sm.Guide_Decision) === PORTAL_CONFIG.MILESTONE_STATUS.APPROVED;
      });
      if (f.milestonePendingOnly && hasMsApproved) return;
      if (!f.milestonePendingOnly && !hasMsApproved) return;
    }

    rows.push(rowObj);
  });

  const guideSummary = Object.keys(guideSummaryMap).map(function (fid) {
    var g = guideSummaryMap[fid];
    g.avgProgressPct = g.studentCount > 0 ? Math.round((g.progressSum / g.studentCount) * 10) / 10 : 0;
    return g;
  });

  const classSet = {};
  students.forEach(function (s) {
    var prog = String(s.Programme || '').trim();
    var yr = String(s.Year || '').trim();
    var sec = String(s.Section || '').trim();
    if (prog || yr || sec) {
      var key = prog + '|' + yr + '|' + sec;
      classSet[key] = { programme: prog, year: yr, section: sec };
    }
  });
  const classOptions = Object.keys(classSet).map(function (k) {
    return classSet[k];
  });

  return {
    departmentName: PORTAL_CONFIG.DEPARTMENT_DEFAULT_NAME,
    academicYear: PORTAL_CONFIG.ACADEMIC_YEAR,
    targetCheckpoint: currentTarget,
    thresholds: getThresholds_(),
    kpis: {
      totalStudents: students.length,
      registeredProjects: registeredProjects,
      proposalsApproved: proposalsApproved,
      proposalsPending: proposalsPending,
      proposalApprovalRatePct: registeredProjects > 0 ? Math.round((proposalsApproved / registeredProjects) * 100) : 0,
      overdueMilestonesCount: overdueMilestonesCount,
      totalReviewsCompleted: totalReviewsCompleted,
      onTrackCount: onTrackCount,
      attentionCount: attentionCount,
      criticalCount: criticalCount,
      demoReadyCount: demoReadyCount,
    },
    guideSummary: guideSummary,
    milestones: milestonesMaster,
    students: rows,
    facultyOptions: facultyList,
    classOptions: classOptions,
  };
}

function getHodDashboard(filters) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.HOD]);
  const analytics = buildDepartmentAnalytics_(ctx.departmentId, filters);
  const notifications = getAllRecords_(PORTAL_CONFIG.SHEETS.NOTIFICATION_LOG)
    .sort(function (a, b) {
      return String(b.Sent_At).localeCompare(String(a.Sent_At));
    })
    .slice(0, 40);
  analytics.recentNotifications = notifications;
  return analytics;
}

function getDeanDashboard(filters) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.DEAN]);
  const analytics = buildDepartmentAnalytics_(ctx.departmentId, filters);
  analytics.readOnly = true;
  return analytics;
}

function getDepartmentStudentDetail(studentId) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.HOD, PORTAL_CONFIG.ROLES.DEAN]);
  assertCanReadStudent_(ctx, studentId);
  return buildStudentWorkspaceBundle_(studentId);
}

function reassignStudentGuide(studentId, newFacultyId) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.HOD, PORTAL_CONFIG.ROLES.ADMIN]);
  rejectDeanMutation_(ctx);

  const student = findOneRecord_(PORTAL_CONFIG.SHEETS.STUDENT_MASTER, function (s) {
    return String(s.Student_ID) === String(studentId);
  });
  const faculty = findOneRecord_(PORTAL_CONFIG.SHEETS.FACULTY_MASTER, function (f) {
    return String(f.Faculty_ID) === String(newFacultyId) && String(f.Active_Status).toLowerCase() === 'active';
  });
  if (!student || !faculty) {
    throw new Error('Valid active student and faculty records are required.');
  }

  // Retain reassignment history: mark existing active allotment Inactive before inserting new Active row
  const activeAllotments = findRecords_(PORTAL_CONFIG.SHEETS.GUIDE_ALLOTMENT, function (a) {
    return String(a.Student_ID) === String(studentId) && String(a.Active_Status).toLowerCase() === 'active';
  });
  activeAllotments.forEach(function (a) {
    updateRecordByKey_(PORTAL_CONFIG.SHEETS.GUIDE_ALLOTMENT, 'Allotment_ID', a.Allotment_ID, {
      Active_Status: PORTAL_CONFIG.ACTIVE_STATUS.INACTIVE,
    });
  });

  const newAllot = {
    Allotment_ID: generateId_('ALT'),
    Student_ID: studentId,
    Faculty_ID: newFacultyId,
    Allotment_Date: Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd'),
    Active_Status: PORTAL_CONFIG.ACTIVE_STATUS.ACTIVE,
  };
  appendRecord_(PORTAL_CONFIG.SHEETS.GUIDE_ALLOTMENT, newAllot);
  recordAudit_(ctx.email, 'ALLOT_GUIDE', 'Guide_Allotment', newAllot.Allotment_ID, 'Assigned ' + newFacultyId + ' to ' + studentId);
  return newAllot;
}

function updateMilestoneDueDate(milestoneId, newDueDate) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.HOD, PORTAL_CONFIG.ROLES.ADMIN]);
  rejectDeanMutation_(ctx);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(newDueDate || ''))) {
    throw new Error('Due date must be in YYYY-MM-DD format.');
  }
  const updated = updateRecordByKey_(PORTAL_CONFIG.SHEETS.MILESTONE_MASTER, 'Milestone_ID', milestoneId, {
    Due_Date: newDueDate,
  });
  if (!updated) throw new Error('Milestone not found.');
  recordAudit_(ctx.email, 'UPDATE_MILESTONE_DATE', 'Milestone_Master', milestoneId, 'Updated due date to ' + newDueDate);
  return updated;
}

function updateProgressThresholds(onTrackMinVariance, attentionMinVariance) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.HOD, PORTAL_CONFIG.ROLES.ADMIN]);
  rejectDeanMutation_(ctx);
  const onTrack = Number(onTrackMinVariance);
  const attention = Number(attentionMinVariance);
  if (isNaN(onTrack) || isNaN(attention) || onTrack < attention) {
    throw new Error('Invalid thresholds: On Track minimum variance must be >= Attention minimum variance.');
  }
  upsertSetting_('ON_TRACK_MIN_VARIANCE', onTrack, ctx.email);
  upsertSetting_('ATTENTION_MIN_VARIANCE', attention, ctx.email);
  recordAudit_(ctx.email, 'UPDATE_THRESHOLDS', 'Config_Settings', 'THRESHOLDS', 'OnTrack=' + onTrack + ', Attention=' + attention);
  return getThresholds_();
}

function exportDepartmentReportPdf(filters) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.HOD, PORTAL_CONFIG.ROLES.DEAN]);
  const analytics = buildDepartmentAnalytics_(ctx.departmentId, filters);
  const pdfResult = generateDepartmentReportPdf_(ctx, analytics, filters);
  recordAudit_(
    ctx.email,
    'EXPORT_DEPARTMENT_REPORT',
    'Department_Master',
    ctx.departmentId,
    'Exported department summary PDF (' + pdfResult.fileName + ', ' + analytics.students.length + ' rows)'
  );
  return pdfResult;
}

// Administrator Console Services (Role/User/Config/Audit/Backup — No Student/Guide Impersonation)
function getAdminConsoleData() {
  requireAuth_([PORTAL_CONFIG.ROLES.ADMIN]);
  return {
    departments: getAllRecords_(PORTAL_CONFIG.SHEETS.DEPARTMENT_MASTER),
    users: getAllRecords_(PORTAL_CONFIG.SHEETS.USER_MASTER),
    students: getAllRecords_(PORTAL_CONFIG.SHEETS.STUDENT_MASTER),
    faculty: getAllRecords_(PORTAL_CONFIG.SHEETS.FACULTY_MASTER),
    allotments: getAllRecords_(PORTAL_CONFIG.SHEETS.GUIDE_ALLOTMENT),
    milestones: getAllRecords_(PORTAL_CONFIG.SHEETS.MILESTONE_MASTER).sort(function (a, b) {
      return Number(a.Sequence_No) - Number(b.Sequence_No);
    }),
    thresholds: getThresholds_(),
    settings: getAllRecords_(PORTAL_CONFIG.SHEETS.CONFIG_SETTINGS),
    auditLogs: getAllRecords_(PORTAL_CONFIG.SHEETS.AUDIT_LOG)
      .sort(function (a, b) {
        return String(b.Timestamp).localeCompare(String(a.Timestamp));
      })
      .slice(0, 60),
    notificationLogs: getAllRecords_(PORTAL_CONFIG.SHEETS.NOTIFICATION_LOG)
      .sort(function (a, b) {
        return String(b.Sent_At).localeCompare(String(a.Sent_At));
      })
      .slice(0, 60),
  };
}

function saveUserAccount(payload) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.ADMIN]);
  const email = normalizeEmail_(payload && payload.collegeEmail);
  const displayName = sanitizeText_(payload && payload.displayName, 120);
  const role = sanitizeText_(payload && payload.role, 40);
  const departmentId = sanitizeText_(payload && payload.departmentId, 30) || PORTAL_CONFIG.DEPARTMENT_DEFAULT_ID;
  const activeStatus = payload && payload.activeStatus === 'Inactive' ? 'Inactive' : 'Active';

  if (!email || email.split('@')[1] !== PORTAL_CONFIG.ALLOWED_DOMAIN) {
    throw new Error('College email must end with @' + PORTAL_CONFIG.ALLOWED_DOMAIN);
  }
  const validRoles = [
    PORTAL_CONFIG.ROLES.STUDENT,
    PORTAL_CONFIG.ROLES.GUIDE,
    PORTAL_CONFIG.ROLES.HOD,
    PORTAL_CONFIG.ROLES.DEAN,
    PORTAL_CONFIG.ROLES.ADMIN,
  ];
  if (validRoles.indexOf(role) === -1) {
    throw new Error('Invalid role specified.');
  }

  const existing = findOneRecord_(PORTAL_CONFIG.SHEETS.USER_MASTER, function (u) {
    return normalizeEmail_(u.College_Email) === email;
  });

  if (existing) {
    const updated = updateRecordByKey_(PORTAL_CONFIG.SHEETS.USER_MASTER, 'User_ID', existing.User_ID, {
      Display_Name: displayName,
      Role: role,
      Department_ID: departmentId,
      Active_Status: activeStatus,
    });
    recordAudit_(ctx.email, 'UPDATE_USER_ROLE', 'User_Master', existing.User_ID, email + ' -> ' + role + ' (' + activeStatus + ')');
    return updated;
  }

  const row = {
    User_ID: generateId_('USR'),
    College_Email: email,
    Display_Name: displayName,
    Role: role,
    Department_ID: departmentId,
    Active_Status: activeStatus,
  };
  appendRecord_(PORTAL_CONFIG.SHEETS.USER_MASTER, row);
  recordAudit_(ctx.email, 'CREATE_USER', 'User_Master', row.User_ID, email + ' -> ' + role);
  return row;
}

function createSpreadsheetBackup() {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.ADMIN]);
  const backupFolderId = getScriptProp_('FOLDER_BACKUPS_ID', true);
  const sheetId = getScriptProp_('MASTER_SHEET_ID', true);
  const folder = DriveApp.getFolderById(backupFolderId);
  const stamp = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyyMMdd_HHmm');
  const backupCopy = DriveApp.getFileById(sheetId).makeCopy('SRCW_Portal_DB_Backup_' + stamp, folder);
  try {
    backupCopy.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  } catch (e) {
    Logger.log(e);
  }
  recordAudit_(ctx.email, 'CREATE_BACKUP', 'Spreadsheet', backupCopy.getId(), 'Created snapshot backup ' + backupCopy.getName());
  return {
    backupFileId: backupCopy.getId(),
    backupName: backupCopy.getName(),
  };
}

function installNotificationTriggers() {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.ADMIN]);
  // Clear existing portal notification triggers to prevent duplicates
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var fn = t.getHandlerFunction();
    if (
      fn === 'runWeeklyRemindersJob' ||
      fn === 'runPreReviewReminderJob' ||
      fn === 'triggerFortnightlyHodSummary' ||
      fn === 'triggerMonthlyDeanSummary'
    ) {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp.newTrigger('runWeeklyRemindersJob').timeBased().onWeekDay(ScriptApp.WeekDay.THURSDAY).atHour(9).create();
  ScriptApp.newTrigger('runPreReviewReminderJob').timeBased().onWeekDay(ScriptApp.WeekDay.FRIDAY).atHour(9).create();
  ScriptApp.newTrigger('triggerFortnightlyHodSummary').timeBased().everyWeeks(2).onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(9).create();
  ScriptApp.newTrigger('triggerMonthlyDeanSummary').timeBased().onMonthDay(1).atHour(9).create();

  recordAudit_(ctx.email, 'INSTALL_TRIGGERS', 'Script_Triggers', 'ALL', 'Installed scheduled email notification triggers');
  return { installed: 4 };
}

function triggerFortnightlyHodSummary() {
  runDepartmentSummaryJob('FORTNIGHTLY_HOD_SUMMARY');
}

function triggerMonthlyDeanSummary() {
  runDepartmentSummaryJob('MONTHLY_DEAN_SUMMARY');
}

// ---------------- BULK CLASS STUDENT & GUIDE-ALLOTMENT CSV UPLOAD (Section 12.2) ----------------

function sanitizeCsvCellText_(val, maxLen) {
  var s = sanitizeText_(val, maxLen || 200);
  // Prevent Google Sheets formula injection from untrusted CSV cells
  while (s && /^[=+\-@\t\r]/.test(s)) {
    s = s.slice(1).trim();
  }
  return s;
}

function downloadBulkStudentCsvTemplate() {
  requireAuth_([PORTAL_CONFIG.ROLES.HOD, PORTAL_CONFIG.ROLES.ADMIN]);
  var headers = [
    'Register_No',
    'Student_Name',
    'College_Email',
    'Programme',
    'Year',
    'Section',
    'Department_ID',
    'Guide_Email',
    'Guide_Name',
    'Guide_Designation',
    'Active_Status',
  ];
  var sampleRow1 = [
    '24BCS101',
    'Example Student One',
    'student101@srcw.ac.in',
    'B.Sc. Computer Science',
    'III Year',
    'A',
    PORTAL_CONFIG.DEPARTMENT_DEFAULT_ID,
    'guide01@srcw.ac.in',
    'Dr. Guide One',
    'Associate Professor',
    'Active',
  ];
  var sampleRow2 = [
    '24BCS102',
    'Example Student Two',
    'student102@srcw.ac.in',
    'B.Sc. Computer Science',
    'III Year',
    'B',
    PORTAL_CONFIG.DEPARTMENT_DEFAULT_ID,
    'guide02@srcw.ac.in',
    'Prof. Guide Two',
    'Assistant Professor',
    'Active',
  ];
  return {
    fileName: 'SRCW_Class_Student_Upload_Template.csv',
    csvContent: [headers.map(csvCell_).join(','), sampleRow1.map(csvCell_).join(','), sampleRow2.map(csvCell_).join(',')].join('\n'),
  };
}

function validateBulkStudentCsv_(csvText, ctx, options) {
  const opts = options || {};
  const autoCreateGuides = Boolean(opts.autoCreateGuides);
  const raw = String(csvText || '').trim();
  if (!raw) {
    throw new Error('CSV file is empty.');
  }
  if (raw.length > 2 * 1024 * 1024) {
    throw new Error('CSV text exceeds 2 MB limit.');
  }

  const grid = Utilities.parseCsv(raw);
  if (!grid || grid.length < 2) {
    throw new Error('CSV must include a header row and at least one student row.');
  }
  if (grid.length > 1001) {
    throw new Error('Maximum 1,000 student rows allowed per CSV upload.');
  }

  const headerMap = {};
  grid[0].forEach(function (h, idx) {
    var key = String(h || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_');
    if (key) headerMap[key] = idx;
  });

  const requiredCols = ['register_no', 'student_name', 'college_email', 'programme', 'year', 'section'];
  const missingCols = requiredCols.filter(function (c) {
    return headerMap[c] === undefined;
  });
  if (missingCols.length > 0) {
    throw new Error('Missing required CSV columns: ' + missingCols.join(', '));
  }

  const existingStudents = getAllRecords_(PORTAL_CONFIG.SHEETS.STUDENT_MASTER);
  const existingUsers = getAllRecords_(PORTAL_CONFIG.SHEETS.USER_MASTER);
  const existingFaculty = getAllRecords_(PORTAL_CONFIG.SHEETS.FACULTY_MASTER);
  const existingAllotments = findRecords_(PORTAL_CONFIG.SHEETS.GUIDE_ALLOTMENT, function (a) {
    return String(a.Active_Status).toLowerCase() === 'active';
  });

  const studentByReg = {};
  const studentByEmail = {};
  existingStudents.forEach(function (s) {
    studentByReg[String(s.Register_No).trim().toUpperCase()] = s;
    studentByEmail[normalizeEmail_(s.College_Email)] = s;
  });

  const facultyByEmail = {};
  existingFaculty.forEach(function (f) {
    facultyByEmail[normalizeEmail_(f.College_Email)] = f;
  });

  const seenRegs = {};
  const seenEmails = {};
  const newGuideEmails = {};

  const errors = [];
  const validRows = [];
  var studentsToCreate = 0;
  var studentsToUpdate = 0;
  var allotmentsToUpdate = 0;

  const getVal = function (row, key) {
    var idx = headerMap[key];
    return idx === undefined || idx >= row.length ? '' : String(row[idx] || '').trim();
  };

  for (var r = 1; r < grid.length; r++) {
    var row = grid[r];
    var isBlankRow = row.every(function (cell) {
      return String(cell || '').trim() === '';
    });
    if (isBlankRow) continue;

    var rowNum = r + 1;
    var registerNo = sanitizeCsvCellText_(getVal(row, 'register_no'), 40).toUpperCase();
    var studentName = sanitizeCsvCellText_(getVal(row, 'student_name'), 120);
    var collegeEmail = normalizeEmail_(getVal(row, 'college_email'));
    var programme = sanitizeCsvCellText_(getVal(row, 'programme'), 120);
    var year = sanitizeCsvCellText_(getVal(row, 'year'), 40);
    var section = sanitizeCsvCellText_(getVal(row, 'section'), 20);
    var departmentId = sanitizeCsvCellText_(getVal(row, 'department_id'), 30) || ctx.departmentId || PORTAL_CONFIG.DEPARTMENT_DEFAULT_ID;
    var guideEmail = normalizeEmail_(getVal(row, 'guide_email'));
    var guideName = sanitizeCsvCellText_(getVal(row, 'guide_name'), 120);
    var guideDesignation = sanitizeCsvCellText_(getVal(row, 'guide_designation'), 80) || 'Faculty Guide';
    var activeRaw = sanitizeCsvCellText_(getVal(row, 'active_status'), 20);
    var activeStatus = activeRaw && activeRaw.toLowerCase() === 'inactive' ? 'Inactive' : 'Active';

    var rowErrors = [];
    if (!registerNo) rowErrors.push('Missing Register_No');
    if (!studentName) rowErrors.push('Missing Student_Name');
    if (!collegeEmail || collegeEmail.split('@')[1] !== PORTAL_CONFIG.ALLOWED_DOMAIN) {
      rowErrors.push('College_Email must be a valid @' + PORTAL_CONFIG.ALLOWED_DOMAIN + ' address');
    }
    if (!programme) rowErrors.push('Missing Programme');
    if (!year) rowErrors.push('Missing Year');
    if (!section) rowErrors.push('Missing Section');

    if (registerNo) {
      if (seenRegs[registerNo]) rowErrors.push('Duplicate Register_No in CSV (first at row ' + seenRegs[registerNo] + ')');
      else seenRegs[registerNo] = rowNum;
    }
    if (collegeEmail) {
      if (seenEmails[collegeEmail]) rowErrors.push('Duplicate College_Email in CSV (first at row ' + seenEmails[collegeEmail] + ')');
      else seenEmails[collegeEmail] = rowNum;
    }

    var matchByReg = registerNo ? studentByReg[registerNo] : null;
    var matchByEmail = collegeEmail ? studentByEmail[collegeEmail] : null;
    if (matchByReg && normalizeEmail_(matchByReg.College_Email) !== collegeEmail) {
      rowErrors.push('Register_No ' + registerNo + ' is already registered to ' + matchByReg.College_Email);
    }
    if (matchByEmail && String(matchByEmail.Register_No).trim().toUpperCase() !== registerNo) {
      rowErrors.push('College_Email ' + collegeEmail + ' is already registered to Register_No ' + matchByEmail.Register_No);
    }

    if (guideEmail) {
      if (guideEmail.split('@')[1] !== PORTAL_CONFIG.ALLOWED_DOMAIN) {
        rowErrors.push('Guide_Email must be @' + PORTAL_CONFIG.ALLOWED_DOMAIN);
      } else if (!facultyByEmail[guideEmail]) {
        if (autoCreateGuides) {
          if (!guideName) {
            rowErrors.push('Guide_Name is required to auto-create new guide ' + guideEmail);
          } else {
            newGuideEmails[guideEmail] = {
              email: guideEmail,
              name: guideName,
              designation: guideDesignation,
              departmentId: departmentId,
            };
          }
        } else {
          rowErrors.push('Guide_Email ' + guideEmail + ' not found in Faculty_Master (never guess missing data)');
        }
      }
    }

    if (rowErrors.length > 0) {
      errors.push({
        rowNo: rowNum,
        registerNo: registerNo || '—',
        collegeEmail: collegeEmail || '—',
        message: rowErrors.join('; '),
      });
      continue;
    }

    var isUpdate = Boolean(matchByReg || matchByEmail);
    if (isUpdate) studentsToUpdate++;
    else studentsToCreate++;

    if (guideEmail) {
      var existingStu = matchByReg || matchByEmail;
      var matchedFac = facultyByEmail[guideEmail];
      var alreadyAllotted =
        existingStu &&
        matchedFac &&
        existingAllotments.some(function (a) {
          return String(a.Student_ID) === String(existingStu.Student_ID) && String(a.Faculty_ID) === String(matchedFac.Faculty_ID);
        });
      if (!alreadyAllotted) allotmentsToUpdate++;
    }

    validRows.push({
      rowNo: rowNum,
      action: isUpdate ? 'Update' : 'Create',
      existingStudentId: (matchByReg || matchByEmail || {}).Student_ID || null,
      registerNo: registerNo,
      studentName: studentName,
      collegeEmail: collegeEmail,
      programme: programme,
      year: year,
      section: section,
      departmentId: departmentId,
      guideEmail: guideEmail,
      guideName: guideName,
      activeStatus: activeStatus,
    });
  }

  return {
    valid: errors.length === 0 && validRows.length > 0,
    totalRows: validRows.length + errors.length,
    validRowsCount: validRows.length,
    errorCount: errors.length,
    errors: errors,
    rowsPreview: validRows.slice(0, 100),
    allValidRows: validRows,
    newGuides: Object.keys(newGuideEmails).map(function (k) {
      return newGuideEmails[k];
    }),
    summary: {
      studentsToCreate: studentsToCreate,
      studentsToUpdate: studentsToUpdate,
      guidesToCreate: Object.keys(newGuideEmails).length,
      allotmentsToUpdate: allotmentsToUpdate,
    },
    existingUsers: existingUsers,
    existingFacultyByEmail: facultyByEmail,
    existingAllotments: existingAllotments,
  };
}

function previewBulkStudentCsvUpload(csvText, options) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.HOD, PORTAL_CONFIG.ROLES.ADMIN]);
  rejectDeanMutation_(ctx);
  const result = validateBulkStudentCsv_(csvText, ctx, options);
  return {
    valid: result.valid,
    totalRows: result.totalRows,
    validRowsCount: result.validRowsCount,
    errorCount: result.errorCount,
    errors: result.errors,
    rowsPreview: result.rowsPreview,
    summary: result.summary,
  };
}

function commitBulkStudentCsvUpload(csvText, options) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.HOD, PORTAL_CONFIG.ROLES.ADMIN]);
  rejectDeanMutation_(ctx);

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const check = validateBulkStudentCsv_(csvText, ctx, options);
    if (!check.valid || check.errorCount > 0) {
      throw new Error('Cannot import CSV while ' + check.errorCount + ' validation error(s) exist. Fix the CSV and re-validate.');
    }

    const userByEmail = {};
    check.existingUsers.forEach(function (u) {
      userByEmail[normalizeEmail_(u.College_Email)] = u;
    });

    const facultyByEmail = Object.assign({}, check.existingFacultyByEmail);

    // 1. Create any validated new Faculty Guides first (when autoCreateGuides=true)
    check.newGuides.forEach(function (g) {
      if (!userByEmail[g.email]) {
        var newUser = {
          User_ID: generateId_('USR'),
          College_Email: g.email,
          Display_Name: g.name,
          Role: PORTAL_CONFIG.ROLES.GUIDE,
          Department_ID: g.departmentId,
          Active_Status: 'Active',
        };
        appendRecord_(PORTAL_CONFIG.SHEETS.USER_MASTER, newUser);
        userByEmail[g.email] = newUser;
      }
      if (!facultyByEmail[g.email]) {
        var newFac = {
          Faculty_ID: generateId_('FAC'),
          Faculty_Name: g.name,
          College_Email: g.email,
          Designation: g.designation,
          Department_ID: g.departmentId,
          Active_Status: 'Active',
        };
        appendRecord_(PORTAL_CONFIG.SHEETS.FACULTY_MASTER, newFac);
        facultyByEmail[g.email] = newFac;
      }
    });

    const todayStr = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');

    // 2. Upsert Users, Students, and Guide Allotments
    check.allValidRows.forEach(function (item) {
      var existingUser = userByEmail[item.collegeEmail];
      if (existingUser) {
        updateRecordByKey_(PORTAL_CONFIG.SHEETS.USER_MASTER, 'User_ID', existingUser.User_ID, {
          Display_Name: item.studentName,
          Role: PORTAL_CONFIG.ROLES.STUDENT,
          Department_ID: item.departmentId,
          Active_Status: item.activeStatus,
        });
      } else {
        var createdUser = {
          User_ID: generateId_('USR'),
          College_Email: item.collegeEmail,
          Display_Name: item.studentName,
          Role: PORTAL_CONFIG.ROLES.STUDENT,
          Department_ID: item.departmentId,
          Active_Status: item.activeStatus,
        };
        appendRecord_(PORTAL_CONFIG.SHEETS.USER_MASTER, createdUser);
        userByEmail[item.collegeEmail] = createdUser;
      }

      var studentId = item.existingStudentId;
      if (studentId) {
        updateRecordByKey_(PORTAL_CONFIG.SHEETS.STUDENT_MASTER, 'Student_ID', studentId, {
          Register_No: item.registerNo,
          Student_Name: item.studentName,
          College_Email: item.collegeEmail,
          Programme: item.programme,
          Year: item.year,
          Section: item.section,
          Active_Status: item.activeStatus,
        });
      } else {
        studentId = generateId_('STU');
        appendRecord_(PORTAL_CONFIG.SHEETS.STUDENT_MASTER, {
          Student_ID: studentId,
          Register_No: item.registerNo,
          Student_Name: item.studentName,
          College_Email: item.collegeEmail,
          Programme: item.programme,
          Year: item.year,
          Section: item.section,
          Active_Status: item.activeStatus,
        });
      }

      if (item.guideEmail && facultyByEmail[item.guideEmail]) {
        var targetFacultyId = facultyByEmail[item.guideEmail].Faculty_ID;
        var currentActive = check.existingAllotments.filter(function (a) {
          return String(a.Student_ID) === String(studentId);
        });
        var alreadyAssigned = currentActive.some(function (a) {
          return String(a.Faculty_ID) === String(targetFacultyId);
        });
        if (!alreadyAssigned) {
          currentActive.forEach(function (a) {
            updateRecordByKey_(PORTAL_CONFIG.SHEETS.GUIDE_ALLOTMENT, 'Allotment_ID', a.Allotment_ID, {
              Active_Status: PORTAL_CONFIG.ACTIVE_STATUS.INACTIVE,
            });
          });
          appendRecord_(PORTAL_CONFIG.SHEETS.GUIDE_ALLOTMENT, {
            Allotment_ID: generateId_('ALT'),
            Student_ID: studentId,
            Faculty_ID: targetFacultyId,
            Allotment_Date: todayStr,
            Active_Status: PORTAL_CONFIG.ACTIVE_STATUS.ACTIVE,
          });
        }
      }
    });

    recordAudit_(
      ctx.email,
      'BULK_CSV_IMPORT',
      'Student_Master',
      'BATCH',
      'Imported ' +
        check.summary.studentsToCreate +
        ' new, updated ' +
        check.summary.studentsToUpdate +
        ' students, created ' +
        check.summary.guidesToCreate +
        ' guides, updated ' +
        check.summary.allotmentsToUpdate +
        ' allotments'
    );

    return check.summary;
  } finally {
    lock.releaseLock();
  }
}

