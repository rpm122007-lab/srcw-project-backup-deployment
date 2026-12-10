/**
 * SRCW Final-Year Project Monitoring Portal
 * Automated & Event-Driven Notification Service (Section 11)
 *
 * Implements all 8 notification rules, duplicate-prevention in Notification_Log,
 * error logging, and authorised manual resend.
 */

function hasNotificationBeenSent_(recipientEmail, type, relatedRecordId, reportingPeriod) {
  const targetEmail = normalizeEmail_(recipientEmail);
  return Boolean(
    findOneRecord_(PORTAL_CONFIG.SHEETS.NOTIFICATION_LOG, function (n) {
      return (
        normalizeEmail_(n.Recipient_Email) === targetEmail &&
        String(n.Type) === String(type) &&
        String(n.Related_Record_ID) === String(relatedRecordId) &&
        String(n.Reporting_Period) === String(reportingPeriod) &&
        String(n.Delivery_Status) === 'SENT'
      );
    })
  );
}

function sendPortalEmail_(recipientEmail, subject, bodyText, type, relatedRecordId, reportingPeriod, forceResend) {
  const email = normalizeEmail_(recipientEmail);
  const period = String(reportingPeriod || Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd'));

  if (!email) {
    return { skipped: true, reason: 'Empty recipient email' };
  }

  if (!forceResend && hasNotificationBeenSent_(email, type, relatedRecordId, period)) {
    return { skipped: true, reason: 'Duplicate prevented for period ' + period };
  }

  var status = 'SENT';
  var errorDetails = '';
  try {
    MailApp.sendEmail({
      to: email,
      subject: '[SRCW Project Portal] ' + subject,
      body: bodyText + '\n\n--\nSRCW Department of B.Sc. Computer Science\nFinal-Year Project Monitoring Portal (2026-2027)',
    });
  } catch (err) {
    status = 'FAILED';
    errorDetails = err && err.message ? err.message : String(err);
  }

  const logRow = {
    Notification_ID: generateId_('NTF'),
    Recipient_Email: email,
    Type: String(type),
    Related_Record_ID: String(relatedRecordId || ''),
    Sent_At: new Date().toISOString(),
    Delivery_Status: status,
    Error_Details: errorDetails,
    Reporting_Period: period,
  };
  appendRecord_(PORTAL_CONFIG.SHEETS.NOTIFICATION_LOG, logRow);
  return logRow;
}

function getCurrentReportingWeekKey_() {
  return Utilities.formatDate(new Date(), 'Asia/Kolkata', "yyyy-'W'ww");
}

function getDepartmentRoleEmails_(roleName) {
  return findRecords_(PORTAL_CONFIG.SHEETS.USER_MASTER, function (u) {
    return String(u.Role) === String(roleName) && String(u.Active_Status).toLowerCase() === 'active';
  }).map(function (u) {
    return normalizeEmail_(u.College_Email);
  });
}

// Event Rule 2: After student submission -> Guide
function notifyGuideOnStudentSubmission_(student, guide, updateRecord) {
  if (!guide || !guide.collegeEmail) return;
  sendPortalEmail_(
    guide.collegeEmail,
    'New Weekly Progress Submitted by ' + student.Student_Name + ' (' + student.Register_No + ')',
    'Student ' +
      student.Student_Name +
      ' (' +
      student.Register_No +
      ') submitted Week ' +
      updateRecord.Week_No +
      ' progress.\n\nStage: ' +
      updateRecord.Stage +
      '\nProposed Completion: ' +
      updateRecord.Student_Proposed_Pct +
      '%\nGitHub: ' +
      (updateRecord.GitHub_URL || 'N/A') +
      '\n\nPlease sign in to the SRCW Project Portal to verify evidence and record your review.',
    'AFTER_SUBMISSION_GUIDE',
    updateRecord.Update_ID,
    'WEEK-' + updateRecord.Week_No,
    false
  );
}

// Event Rules 7 & 8: After review -> Student and HoD
function notifyAfterReview_(student, reviewRecord) {
  sendPortalEmail_(
    student.College_Email,
    'Guide Review Recorded — Review #' + reviewRecord.Review_No + ' (' + reviewRecord.Status + ')',
    'Your Faculty Guide (' +
      reviewRecord.Reviewed_By +
      ') recorded Review #' +
      reviewRecord.Review_No +
      '.\n\nDecision: ' +
      reviewRecord.Status +
      '\nVerified Progress: ' +
      reviewRecord.Verified_Progress_Pct +
      '%\nRemarks: ' +
      reviewRecord.Guide_Remarks +
      '\nCorrections / Action Items: ' +
      (reviewRecord.Corrections || 'None') +
      '\nNext Review Date: ' +
      (reviewRecord.Next_Review_Date || 'TBD'),
    'AFTER_REVIEW_STUDENT',
    reviewRecord.Review_ID,
    String(reviewRecord.Review_Date).slice(0, 10),
    false
  );

  const hodEmails = getDepartmentRoleEmails_(PORTAL_CONFIG.ROLES.HOD);
  hodEmails.forEach(function (hodEmail) {
    sendPortalEmail_(
      hodEmail,
      'Review #' + reviewRecord.Review_No + ' Completed for ' + student.Register_No,
      'Student: ' +
        student.Student_Name +
        ' (' +
        student.Register_No +
        ')\nReviewed By: ' +
        reviewRecord.Reviewed_By +
        '\nDecision: ' +
        reviewRecord.Status +
        '\nVerified Progress: ' +
        reviewRecord.Verified_Progress_Pct +
        '%\nAction Items: ' +
        (reviewRecord.Corrections || 'None'),
      'AFTER_REVIEW_HOD',
      reviewRecord.Review_ID,
      String(reviewRecord.Review_Date).slice(0, 10),
      false
    );
  });
}

// Scheduled Rule 1 & 3: Weekly Student Reminder + Weekly Guide Summary
function runWeeklyRemindersJob() {
  const period = getCurrentReportingWeekKey_();
  const students = findRecords_(PORTAL_CONFIG.SHEETS.STUDENT_MASTER, function (s) {
    return String(s.Active_Status).toLowerCase() === 'active';
  });
  const updates = getAllRecords_(PORTAL_CONFIG.SHEETS.PROGRESS_UPDATES);
  const weekAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const guideBuckets = {};

  students.forEach(function (s) {
    const recent = updates.some(function (u) {
      return String(u.Student_ID) === String(s.Student_ID) && String(u.Submitted_At) >= weekAgoIso;
    });
    const guide = getAllottedFacultyForStudent_(s.Student_ID);

    if (!recent) {
      sendPortalEmail_(
        s.College_Email,
        'Weekly Progress Submission Reminder',
        'Dear ' +
          s.Student_Name +
          ',\n\nPlease submit your weekly project progress update, GitHub commits, and evidence in the SRCW Project Portal before your Saturday review.',
        'WEEKLY_STUDENT_REMINDER',
        s.Student_ID,
        period,
        false
      );
    }

    if (guide && guide.collegeEmail) {
      if (!guideBuckets[guide.collegeEmail]) {
        guideBuckets[guide.collegeEmail] = { received: [], pending: [] };
      }
      if (recent) {
        guideBuckets[guide.collegeEmail].received.push(s.Register_No + ' - ' + s.Student_Name);
      } else {
        guideBuckets[guide.collegeEmail].pending.push(s.Register_No + ' - ' + s.Student_Name);
      }
    }
  });

  Object.keys(guideBuckets).forEach(function (guideEmail) {
    const b = guideBuckets[guideEmail];
    sendPortalEmail_(
      guideEmail,
      'Weekly Allotted Students Progress Summary (' + period + ')',
      'Updates Received (' +
        b.received.length +
        '):\n' +
        (b.received.join('\n') || 'None') +
        '\n\nPending Updates (' +
        b.pending.length +
        '):\n' +
        (b.pending.join('\n') || 'None'),
      'WEEKLY_GUIDE_SUMMARY',
      guideEmail,
      period,
      false
    );
  });
}

// Scheduled Rule 6: Before Review Reminder (Student + Guide)
function runPreReviewReminderJob() {
  const todayStr = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  const nextWeekStr = Utilities.formatDate(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000), 'Asia/Kolkata', 'yyyy-MM-dd');

  const upcoming = WEEKLY_REVIEW_CALENDAR.filter(function (w) {
    return w.date >= todayStr && w.date <= nextWeekStr;
  });
  if (upcoming.length === 0) return;

  const targetReview = upcoming[0];
  const period = 'REVIEW-' + targetReview.date;
  const students = findRecords_(PORTAL_CONFIG.SHEETS.STUDENT_MASTER, function (s) {
    return String(s.Active_Status).toLowerCase() === 'active';
  });
  const guidesNotified = {};

  students.forEach(function (s) {
    sendPortalEmail_(
      s.College_Email,
      'Upcoming Review & PDF Preparation Reminder (' + targetReview.date + ')',
      'Upcoming Week ' +
        targetReview.weekNo +
        ' Review on ' +
        targetReview.date +
        '\nFocus: ' +
        targetReview.focus +
        (targetReview.formalReview ? '\nFormal Review: ' + targetReview.formalReview : '') +
        '\n\nPlease update all portal details, generate your Review PDF, and bring a printed copy to the review.',
      'BEFORE_REVIEW_REMINDER',
      s.Student_ID,
      period,
      false
    );

    const guide = getAllottedFacultyForStudent_(s.Student_ID);
    if (guide && guide.collegeEmail && !guidesNotified[guide.collegeEmail]) {
      guidesNotified[guide.collegeEmail] = true;
      sendPortalEmail_(
        guide.collegeEmail,
        'Upcoming Project Review Schedule (' + targetReview.date + ')',
        'Reminder: Week ' +
          targetReview.weekNo +
          ' project reviews are scheduled for ' +
          targetReview.date +
          '.\nFocus: ' +
          targetReview.focus,
        'BEFORE_REVIEW_REMINDER',
        guide.facultyId,
        period,
        false
      );
    }
  });
}

// Scheduled Rules 4 & 5: Fortnightly HoD & Monthly Dean Department Summary
function runDepartmentSummaryJob(summaryType) {
  const type = summaryType === 'MONTHLY_DEAN_SUMMARY' ? 'MONTHLY_DEAN_SUMMARY' : 'FORTNIGHTLY_HOD_SUMMARY';
  const period = Utilities.formatDate(new Date(), 'Asia/Kolkata', type === 'MONTHLY_DEAN_SUMMARY' ? 'yyyy-MM' : 'yyyy-MM-dd');
  const summary = buildDepartmentAnalytics_(PORTAL_CONFIG.DEPARTMENT_DEFAULT_ID, {});

  const recipients =
    type === 'MONTHLY_DEAN_SUMMARY'
      ? getDepartmentRoleEmails_(PORTAL_CONFIG.ROLES.DEAN)
      : getDepartmentRoleEmails_(PORTAL_CONFIG.ROLES.HOD);

  const body =
    'Department: ' +
    PORTAL_CONFIG.DEPARTMENT_DEFAULT_NAME +
    '\nTotal Students: ' +
    summary.kpis.totalStudents +
    '\nRegistered Projects: ' +
    summary.kpis.registeredProjects +
    '\nProposals Approved: ' +
    summary.kpis.proposalsApproved +
    '\nProposals Pending: ' +
    summary.kpis.proposalsPending +
    '\nDelayed / Attention+Critical Projects: ' +
    (summary.kpis.attentionCount + summary.kpis.criticalCount) +
    '\nDemo Ready Projects: ' +
    summary.kpis.demoReadyCount;

  recipients.forEach(function (email) {
    sendPortalEmail_(email, 'Department Project Monitoring Summary (' + period + ')', body, type, PORTAL_CONFIG.DEPARTMENT_DEFAULT_ID, period, false);
  });
}

// Manual resend for authorised HoD/Admin (Section 11)
function manualResendNotification(notificationId) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.HOD, PORTAL_CONFIG.ROLES.ADMIN]);
  const existing = findOneRecord_(PORTAL_CONFIG.SHEETS.NOTIFICATION_LOG, function (n) {
    return String(n.Notification_ID) === String(notificationId);
  });
  if (!existing) {
    throw new Error('Notification log entry not found.');
  }

  const resent = sendPortalEmail_(
    existing.Recipient_Email,
    'Resent Notification (' + existing.Type + ')',
    'This is an authorised manual resend of portal notification ' +
      existing.Notification_ID +
      ' (Record: ' +
      existing.Related_Record_ID +
      '). Please check the SRCW Final-Year Project Portal for full details.',
    existing.Type,
    existing.Related_Record_ID,
    existing.Reporting_Period || 'MANUAL',
    true
  );

  recordAudit_(ctx.email, 'MANUAL_RESEND_NOTIFICATION', 'Notification_Log', notificationId, 'Resent to ' + existing.Recipient_Email);
  return resent;
}
