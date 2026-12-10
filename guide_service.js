/**
 * SRCW Final-Year Project Monitoring Portal
 * Faculty Guide Role Backend Service (Section 6.2, 7.3, 9.2, 9.3, 24.4)
 */

function getGuideDashboard() {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.GUIDE]);
  if (!ctx.facultyId) {
    throw new Error('Active Faculty_Master profile is required.');
  }

  const activeAllotments = findRecords_(PORTAL_CONFIG.SHEETS.GUIDE_ALLOTMENT, function (a) {
    return String(a.Faculty_ID) === String(ctx.facultyId) && String(a.Active_Status).toLowerCase() === 'active';
  });

  const allottedIds = {};
  activeAllotments.forEach(function (a) {
    allottedIds[String(a.Student_ID)] = true;
  });

  const students = findRecords_(PORTAL_CONFIG.SHEETS.STUDENT_MASTER, function (s) {
    return Boolean(allottedIds[String(s.Student_ID)]);
  });
  const projects = getAllRecords_(PORTAL_CONFIG.SHEETS.PROJECT_MASTER);
  const updates = getAllRecords_(PORTAL_CONFIG.SHEETS.PROGRESS_UPDATES);
  const reviews = getAllRecords_(PORTAL_CONFIG.SHEETS.REVIEW_MASTER);

  const todayStr = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  const currentTarget = getTargetProgressForDate_(todayStr);
  const weekAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  var updatesReceived7d = 0;
  var overdueUpdates = 0;
  var reviewsPending = 0;

  const studentRows = students.map(function (s) {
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

    var hasRecentUpdate = stuUpdates.some(function (u) {
      return String(u.Submitted_At) >= weekAgoIso;
    });
    if (hasRecentUpdate) updatesReceived7d++;
    else overdueUpdates++;

    var latestReview = stuReviews.length > 0 ? stuReviews[0] : null;
    if (!latestReview || latestReview.Status === PORTAL_CONFIG.REVIEW_STATUS.PENDING || latestReview.Status === PORTAL_CONFIG.REVIEW_STATUS.SUBMITTED) {
      reviewsPending++;
    }

    var actualPct = proj ? Number(proj.Verified_Progress_Pct || 0) : 0;
    var health = classifyHealthStatus_(actualPct, currentTarget.targetPct);

    return {
      studentId: s.Student_ID,
      registerNo: s.Register_No,
      studentName: s.Student_Name,
      collegeEmail: s.College_Email,
      projectTitle: proj ? proj.Project_Title : 'Not registered',
      domain: proj ? proj.Domain : '—',
      approvalStatus: proj ? proj.Approval_Status : 'Not started',
      actualVerifiedPct: health.actualVerifiedPct,
      targetPct: health.targetPct,
      variance: health.variance,
      healthStatus: health.healthStatus,
      demoReady: proj ? String(proj.Demo_Ready).toLowerCase() === 'true' : false,
      totalUpdates: stuUpdates.length,
      lastUpdateDate: stuUpdates.length > 0 ? String(stuUpdates[0].Submitted_At).slice(0, 10) : 'None',
      hasRecentUpdate: hasRecentUpdate,
      latestReviewStatus: latestReview ? latestReview.Status : 'Pending',
      latestReviewDate: latestReview ? String(latestReview.Review_Date).slice(0, 10) : '—',
    };
  });

  return {
    faculty: ctx.facultyProfile,
    kpis: {
      allottedStudents: students.length,
      updatesReceived7d: updatesReceived7d,
      overdueUpdates: overdueUpdates,
      reviewsPending: reviewsPending,
      targetPct: currentTarget.targetPct,
      targetLabel: currentTarget.label,
    },
    students: studentRows,
  };
}

function getAllottedStudentDetail(studentId) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.GUIDE]);
  assertCanReadStudent_(ctx, studentId);
  return buildStudentWorkspaceBundle_(studentId);
}

function decideStudentProposal(studentId, decision, remarks) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.GUIDE]);
  assertGuideCanReviewStudent_(ctx, studentId);

  const valid = [PORTAL_CONFIG.PROPOSAL_STATUS.APPROVED, PORTAL_CONFIG.PROPOSAL_STATUS.REVISION_REQUIRED];
  if (valid.indexOf(decision) === -1) {
    throw new Error('Decision must be Approved or Revision required.');
  }

  const project = findOneRecord_(PORTAL_CONFIG.SHEETS.PROJECT_MASTER, function (p) {
    return String(p.Student_ID) === String(studentId);
  });
  if (!project) {
    throw new Error('Student has not submitted a project proposal yet.');
  }

  const updated = updateRecordByKey_(PORTAL_CONFIG.SHEETS.PROJECT_MASTER, 'Project_ID', project.Project_ID, {
    Approval_Status: decision,
    Updated_At: new Date().toISOString(),
  });

  recordAudit_(
    ctx.email,
    'PROPOSAL_DECISION',
    'Project_Master',
    project.Project_ID,
    decision + ': ' + sanitizeText_(remarks, 300)
  );
  return updated;
}

function decideStudentMilestone(studentId, milestoneId, decision, remarks) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.GUIDE]);
  assertGuideCanReviewStudent_(ctx, studentId);

  const valid = [PORTAL_CONFIG.MILESTONE_STATUS.APPROVED, PORTAL_CONFIG.MILESTONE_STATUS.REVISION_REQUIRED];
  if (valid.indexOf(decision) === -1) {
    throw new Error('Milestone decision must be Approved or Revision required.');
  }

  const existing = findOneRecord_(PORTAL_CONFIG.SHEETS.STUDENT_MILESTONE, function (sm) {
    return String(sm.Student_ID) === String(studentId) && String(sm.Milestone_ID) === String(milestoneId);
  });
  const now = new Date().toISOString();

  if (existing) {
    const updated = updateRecordByKey_(PORTAL_CONFIG.SHEETS.STUDENT_MILESTONE, 'Student_Milestone_ID', existing.Student_Milestone_ID, {
      Status: decision,
      Guide_Decision: decision,
      Guide_Remarks: sanitizeText_(remarks, 500),
      Decided_At: now,
    });
    recordAudit_(ctx.email, 'MILESTONE_DECISION', 'Student_Milestone', existing.Student_Milestone_ID, milestoneId + ' -> ' + decision);
    return updated;
  }

  const row = {
    Student_Milestone_ID: generateId_('SMS'),
    Student_ID: studentId,
    Milestone_ID: milestoneId,
    Submitted_At: now,
    Evidence_Reference: 'Guide verified directly',
    Status: decision,
    Guide_Decision: decision,
    Guide_Remarks: sanitizeText_(remarks, 500),
    Decided_At: now,
  };
  appendRecord_(PORTAL_CONFIG.SHEETS.STUDENT_MILESTONE, row);
  recordAudit_(ctx.email, 'MILESTONE_DECISION', 'Student_Milestone', row.Student_Milestone_ID, milestoneId + ' -> ' + decision);
  return row;
}

function submitGuideReview(payload) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.GUIDE]);
  if (!payload) throw new Error('Review payload is required.');

  const studentId = sanitizeText_(payload.studentId, 40);
  assertGuideCanReviewStudent_(ctx, studentId);

  const reviewNo = Number(payload.reviewNo);
  if (!reviewNo || reviewNo < 1 || reviewNo > 20) {
    throw new Error('Review number must be between 1 and 20.');
  }

  const allowedStatuses = [
    PORTAL_CONFIG.REVIEW_STATUS.PENDING,
    PORTAL_CONFIG.REVIEW_STATUS.REVIEWED,
    PORTAL_CONFIG.REVIEW_STATUS.REVISION_REQUIRED,
    PORTAL_CONFIG.REVIEW_STATUS.APPROVED,
    PORTAL_CONFIG.REVIEW_STATUS.NOT_READY,
  ];
  const status = sanitizeText_(payload.status, 40);
  if (allowedStatuses.indexOf(status) === -1) {
    throw new Error('Invalid review status.');
  }

  const verifiedPct = Number(payload.verifiedProgressPct);
  if (isNaN(verifiedPct) || verifiedPct < 0 || verifiedPct > 100) {
    throw new Error('Verified progress percentage must be between 0 and 100.');
  }

  const reviewDate = sanitizeText_(payload.reviewDate, 20) || Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  const nextReviewDate = sanitizeText_(payload.nextReviewDate, 20);
  const remarks = sanitizeText_(payload.guideRemarks, 2500);
  const techUnderstanding = sanitizeText_(payload.technicalUnderstanding, 1500);
  const strengths = sanitizeText_(payload.strengths, 1500);
  const corrections = sanitizeText_(payload.corrections, 2000);
  const nextAction = sanitizeText_(payload.nextAction, 1500);

  if (!remarks) {
    throw new Error('Guide remarks are required.');
  }

  // Append-only review history (Section 5.1 DATA-02)
  const reviewRow = {
    Review_ID: generateId_('REV'),
    Student_ID: studentId,
    Review_No: reviewNo,
    Review_Date: reviewDate,
    Status: status,
    Guide_Remarks: remarks,
    Strengths: strengths,
    Corrections: corrections,
    Next_Action: nextAction,
    Next_Review_Date: nextReviewDate,
    Reviewed_By: ctx.displayName + ' (' + ctx.email + ')',
    Reviewed_At: new Date().toISOString(),
    Technical_Understanding: techUnderstanding,
    Verified_Progress_Pct: verifiedPct,
    Snapshot_Report_ID: '',
    Snapshot_PDF_File_ID: '',
  };
  appendRecord_(PORTAL_CONFIG.SHEETS.REVIEW_MASTER, reviewRow);

  const project = findOneRecord_(PORTAL_CONFIG.SHEETS.PROJECT_MASTER, function (p) {
    return String(p.Student_ID) === String(studentId);
  });
  if (project) {
    updateRecordByKey_(PORTAL_CONFIG.SHEETS.PROJECT_MASTER, 'Project_ID', project.Project_ID, {
      Verified_Progress_Pct: verifiedPct,
      Updated_At: new Date().toISOString(),
    });
  }

  recordAudit_(ctx.email, 'RECORD_REVIEW', 'Review_Master', reviewRow.Review_ID, 'Review #' + reviewNo + ' for ' + studentId + ' (' + status + ', ' + verifiedPct + '%)');

  const student = findOneRecord_(PORTAL_CONFIG.SHEETS.STUDENT_MASTER, function (s) {
    return String(s.Student_ID) === studentId;
  });
  if (student) {
    notifyAfterReview_(student, reviewRow);
  }

  return reviewRow;
}

function setProjectDemoReady(studentId, isDemoReady) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.GUIDE]);
  assertGuideCanReviewStudent_(ctx, studentId);

  const bundle = buildStudentWorkspaceBundle_(studentId);
  if (!bundle.project) {
    throw new Error('Project proposal does not exist.');
  }
  if (Boolean(isDemoReady) && !bundle.demoReadiness.allPrerequisitesMet) {
    throw new Error(
      'Section 24.4 requirement: Demo Ready can only be confirmed when GitHub/application (>=80% verified), testing evidence, final report, and presentation are complete.'
    );
  }

  const updated = updateRecordByKey_(PORTAL_CONFIG.SHEETS.PROJECT_MASTER, 'Project_ID', bundle.project.Project_ID, {
    Demo_Ready: Boolean(isDemoReady) ? 'true' : 'false',
    Updated_At: new Date().toISOString(),
  });
  recordAudit_(ctx.email, 'SET_DEMO_READY', 'Project_Master', bundle.project.Project_ID, 'Demo_Ready=' + Boolean(isDemoReady));
  return updated;
}

function exportGuideProgressCsv() {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.GUIDE]);
  const dash = getGuideDashboard();
  const lines = [
    ['Register_No', 'Student_Name', 'Project_Title', 'Approval_Status', 'Verified_Pct', 'Target_Pct', 'Variance', 'Health_Status', 'Latest_Review_Status', 'Demo_Ready'].join(','),
  ];
  dash.students.forEach(function (s) {
    lines.push(
      [
        csvCell_(s.registerNo),
        csvCell_(s.studentName),
        csvCell_(s.projectTitle),
        csvCell_(s.approvalStatus),
        s.actualVerifiedPct,
        s.targetPct,
        s.variance,
        csvCell_(s.healthStatus),
        csvCell_(s.latestReviewStatus),
        s.demoReady ? 'Yes' : 'No',
      ].join(',')
    );
  });
  recordAudit_(ctx.email, 'EXPORT_GUIDE_REPORT', 'Faculty_Master', ctx.facultyId, 'Exported guide progress CSV');
  return {
    fileName: 'SRCW_Guide_Progress_' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyyMMdd') + '.csv',
    csvContent: lines.join('\n'),
  };
}

function csvCell_(val) {
  const str = String(val === undefined || val === null ? '' : val).replace(/"/g, '""');
  return '"' + str + '"';
}
