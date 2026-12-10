/**
 * SRCW Final-Year Project Monitoring Portal
 * Progress Calculation, Target Comparison & Student Bundle Builder (Section 24.3–24.5)
 */

function getTargetProgressForDate_(isoDateStr) {
  const dateStr = String(isoDateStr || Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd')).slice(0, 10);
  var matched = TARGET_PROGRESS_CHECKPOINTS[0];
  for (var i = 0; i < TARGET_PROGRESS_CHECKPOINTS.length; i++) {
    if (dateStr >= TARGET_PROGRESS_CHECKPOINTS[i].date) {
      matched = TARGET_PROGRESS_CHECKPOINTS[i];
    }
  }
  return matched;
}

function classifyHealthStatus_(actualPct, targetPct) {
  const thresholds = getThresholds_();
  const actual = Number(actualPct || 0);
  const target = Number(targetPct || 0);
  const variance = Math.round((actual - target) * 10) / 10;

  var status = 'On Track';
  if (variance < thresholds.attentionMinVariance) {
    status = 'Critical';
  } else if (variance < thresholds.onTrackMinVariance) {
    status = 'Attention';
  }

  return {
    actualPct: actual,
    targetPct: target,
    variance: variance,
    healthStatus: status,
    thresholds: thresholds,
  };
}

function getAllottedFacultyForStudent_(studentId) {
  const allotment = findOneRecord_(PORTAL_CONFIG.SHEETS.GUIDE_ALLOTMENT, function (a) {
    return String(a.Student_ID) === String(studentId) && String(a.Active_Status).toLowerCase() === 'active';
  });
  if (!allotment) return null;

  const faculty = findOneRecord_(PORTAL_CONFIG.SHEETS.FACULTY_MASTER, function (f) {
    return String(f.Faculty_ID) === String(allotment.Faculty_ID);
  });
  return faculty
    ? {
        allotmentId: allotment.Allotment_ID,
        allotmentDate: allotment.Allotment_Date,
        facultyId: faculty.Faculty_ID,
        facultyName: faculty.Faculty_Name,
        collegeEmail: faculty.College_Email,
        designation: faculty.Designation,
      }
    : null;
}

function computeDemoReadiness_(studentId, project, documents, presentation, studentMilestones) {
  const hasApprovedApplication =
    project &&
    String(project.GitHub_URL || '').trim().length > 0 &&
    Number(project.Verified_Progress_Pct || 0) >= 80;

  const hasTestingEvidence = documents.some(function (d) {
    var t = String(d.Document_Type || '').toLowerCase();
    return t === 'test report' || t === 'screenshots';
  });

  const hasFinalReport = documents.some(function (d) {
    return String(d.Document_Type || '').toLowerCase() === 'project report';
  });

  const hasPresentation =
    presentation &&
    (String(presentation.Canva_URL || '').trim().length > 0 ||
      String(presentation.PPT_Drive_File_ID || '').trim().length > 0);

  const guideConfirmed = project && String(project.Demo_Ready).toLowerCase() === 'true';

  const completedMilestonesCount = studentMilestones.filter(function (sm) {
    return String(sm.Guide_Decision).toLowerCase() === 'approved';
  }).length;

  return {
    hasApprovedApplication: Boolean(hasApprovedApplication),
    hasTestingEvidence: Boolean(hasTestingEvidence),
    hasFinalReport: Boolean(hasFinalReport),
    hasPresentation: Boolean(hasPresentation),
    guideConfirmed: Boolean(guideConfirmed),
    allPrerequisitesMet: Boolean(hasApprovedApplication && hasTestingEvidence && hasFinalReport && hasPresentation),
    completedMilestonesCount: completedMilestonesCount,
  };
}

function buildStudentWorkspaceBundle_(studentId) {
  const normalizedStudentId = String(studentId || '').trim();
  if (!normalizedStudentId) {
    throw new Error('Student_ID is required.');
  }

  const student = findOneRecord_(PORTAL_CONFIG.SHEETS.STUDENT_MASTER, function (s) {
    return String(s.Student_ID).trim() === normalizedStudentId;
  });
  if (!student) {
    throw new Error('Student record not found.');
  }

  const guide = getAllottedFacultyForStudent_(normalizedStudentId);
  const project = findOneRecord_(PORTAL_CONFIG.SHEETS.PROJECT_MASTER, function (p) {
    return String(p.Student_ID).trim() === normalizedStudentId;
  });

  const milestonesMaster = getAllRecords_(PORTAL_CONFIG.SHEETS.MILESTONE_MASTER).sort(function (a, b) {
    return Number(a.Sequence_No) - Number(b.Sequence_No);
  });

  const studentMilestones = findRecords_(PORTAL_CONFIG.SHEETS.STUDENT_MILESTONE, function (sm) {
    return String(sm.Student_ID).trim() === normalizedStudentId;
  });

  const milestonesMerged = milestonesMaster.map(function (ms) {
    var sub = null;
    for (var i = 0; i < studentMilestones.length; i++) {
      if (String(studentMilestones[i].Milestone_ID) === String(ms.Milestone_ID)) {
        sub = studentMilestones[i];
        break;
      }
    }
    return {
      milestoneId: ms.Milestone_ID,
      milestoneName: ms.Milestone_Name,
      description: ms.Description,
      dueDate: String(ms.Due_Date).slice(0, 10),
      requiredEvidence: ms.Required_Evidence,
      sequenceNo: Number(ms.Sequence_No),
      status: sub ? sub.Status : PORTAL_CONFIG.MILESTONE_STATUS.NOT_STARTED,
      guideDecision: sub ? sub.Guide_Decision : 'Pending',
      guideRemarks: sub ? sub.Guide_Remarks : '',
      evidenceReference: sub ? sub.Evidence_Reference : '',
      submittedAt: sub ? sub.Submitted_At : '',
    };
  });

  const updates = findRecords_(PORTAL_CONFIG.SHEETS.PROGRESS_UPDATES, function (u) {
    return String(u.Student_ID).trim() === normalizedStudentId;
  }).sort(function (a, b) {
    return Number(b.Week_No) - Number(a.Week_No);
  });

  const reviews = findRecords_(PORTAL_CONFIG.SHEETS.REVIEW_MASTER, function (r) {
    return String(r.Student_ID).trim() === normalizedStudentId;
  }).sort(function (a, b) {
    return Number(b.Review_No) - Number(a.Review_No);
  });

  const documents = findRecords_(PORTAL_CONFIG.SHEETS.DOCUMENT_MASTER, function (d) {
    return String(d.Student_ID).trim() === normalizedStudentId;
  }).sort(function (a, b) {
    return String(b.Submitted_At).localeCompare(String(a.Submitted_At));
  });

  const presentations = findRecords_(PORTAL_CONFIG.SHEETS.PRESENTATION_MASTER, function (p) {
    return String(p.Student_ID).trim() === normalizedStudentId;
  }).sort(function (a, b) {
    return Number(b.Version_No) - Number(a.Version_No);
  });
  const latestPresentation = presentations.length > 0 ? presentations[0] : null;

  const notifications = findRecords_(PORTAL_CONFIG.SHEETS.NOTIFICATION_LOG, function (n) {
    return normalizeEmail_(n.Recipient_Email) === normalizeEmail_(student.College_Email);
  })
    .sort(function (a, b) {
      return String(b.Sent_At).localeCompare(String(a.Sent_At));
    })
    .slice(0, 15);

  const todayStr = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  const currentCheckpoint = getTargetProgressForDate_(todayStr);
  const actualVerified = project ? Number(project.Verified_Progress_Pct || 0) : 0;
  const latestReported = updates.length > 0 ? Number(updates[0].Student_Proposed_Pct || 0) : 0;
  const health = classifyHealthStatus_(actualVerified, currentCheckpoint.targetPct);

  const demoReadiness = computeDemoReadiness_(studentId, project, documents, latestPresentation, studentMilestones);

  // Build weekly trend points combining target checkpoints & student updates/reviews
  const trendSeries = TARGET_PROGRESS_CHECKPOINTS.map(function (cp) {
    var verifiedAtPoint = null;
    for (var i = reviews.length - 1; i >= 0; i--) {
      if (String(reviews[i].Review_Date).slice(0, 10) <= cp.date && reviews[i].Verified_Progress_Pct !== '') {
        verifiedAtPoint = Number(reviews[i].Verified_Progress_Pct);
      }
    }
    if (verifiedAtPoint === null && cp.date <= todayStr && project && Number(project.Verified_Progress_Pct) > 0) {
      verifiedAtPoint = actualVerified;
    }
    return {
      label: cp.label,
      date: cp.date,
      targetPct: cp.targetPct,
      actualVerifiedPct: verifiedAtPoint,
    };
  });

  return {
    student: student,
    guide: guide,
    project: project,
    milestones: milestonesMerged,
    updates: updates,
    reviews: reviews,
    documents: documents,
    presentation: latestPresentation,
    presentationHistory: presentations,
    notifications: notifications,
    progressSummary: {
      targetPct: health.targetPct,
      targetLabel: currentCheckpoint.label,
      actualVerifiedPct: health.actualPct,
      latestStudentReportedPct: latestReported,
      variance: health.variance,
      healthStatus: health.healthStatus,
      thresholds: health.thresholds,
      trendSeries: trendSeries,
    },
    demoReadiness: demoReadiness,
    weeklyCalendar: WEEKLY_REVIEW_CALENDAR,
    deadlines: {
      featureFreeze: PORTAL_CONFIG.FEATURE_FREEZE_DATE,
      completion: PORTAL_CONFIG.COMPLETION_DEADLINE,
      finalDemo: PORTAL_CONFIG.FINAL_DEMO_DATE,
    },
  };
}
