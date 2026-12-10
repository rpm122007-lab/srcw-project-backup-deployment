/**
 * SRCW Final-Year Project Monitoring Portal
 * Automatic A4 Review PDF Snapshot Generator (Section 9 & 9.1)
 *
 * Uses a fixed approved Google Docs A4 template, populates a dated snapshot,
 * exports PDF to a private Drive folder, and stores Snapshot_Report_ID + Drive_File_ID
 * so later edits to project data never silently modify earlier PDFs.
 */

function generateReviewPdfSnapshot_(ctx, studentId, reviewIdOpt) {
  assertCanReadStudent_(ctx, studentId);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const dedupKey = 'rev_pdf_' + String(studentId) + '_' + String(reviewIdOpt || 'latest');
    const cache = CacheService.getScriptCache();
    const cachedMetaJson = cache.get(dedupKey);
    if (cachedMetaJson) {
      try {
        const cachedMeta = JSON.parse(cachedMetaJson);
        const existingBlob = DriveApp.getFileById(cachedMeta.driveFileId).getBlob();
        return {
          reportId: cachedMeta.reportId,
          documentId: cachedMeta.documentId,
          driveFileId: cachedMeta.driveFileId,
          fileName: cachedMeta.fileName,
          generatedAt: cachedMeta.generatedAt,
          mimeType: 'application/pdf',
          base64Data: Utilities.base64Encode(existingBlob.getBytes()),
        };
      } catch (cacheErr) {
        Logger.log('Review PDF dedup cache fallback: ' + cacheErr);
      }
    }

    const bundle = buildStudentWorkspaceBundle_(studentId);

    if (!bundle.project) {
      throw new Error('Please save your project proposal details before generating a Review PDF.');
    }

    const templateId = getScriptProp_('REVIEW_PDF_TEMPLATE_ID', true);
    const pdfFolderId = getScriptProp_('FOLDER_REVIEW_PDFS_ID', true);
    const pdfFolder = DriveApp.getFolderById(pdfFolderId);

    const generatedAt = new Date();
    const generatedIso = generatedAt.toISOString();
    const generatedDisplay = Utilities.formatDate(generatedAt, 'Asia/Kolkata', 'dd MMM yyyy, hh:mm a z');
    const reportId = generateId_('REVPDF');

    // Identify target review strictly from this student's own reviews
    var targetReview = null;
    var targetIdx = -1;
    if (reviewIdOpt) {
      for (var rIdx = 0; rIdx < bundle.reviews.length; rIdx++) {
        if (String(bundle.reviews[rIdx].Review_ID) === String(reviewIdOpt)) {
          targetReview = bundle.reviews[rIdx];
          targetIdx = rIdx;
          break;
        }
      }
      if (!targetReview) {
        throw new Error('Access denied or review record not found for your account.');
      }
    } else if (bundle.reviews.length > 0) {
      targetReview = bundle.reviews[0];
      targetIdx = 0;
    }

    var previousReview = null;
    if (targetIdx !== -1 && targetIdx + 1 < bundle.reviews.length) {
      previousReview = bundle.reviews[targetIdx + 1];
    }

    const reviewNo = targetReview ? targetReview.Review_No : bundle.reviews.length + 1;
    const reviewDate = targetReview
      ? String(targetReview.Review_Date).slice(0, 10)
      : Utilities.formatDate(generatedAt, 'Asia/Kolkata', 'yyyy-MM-dd');

    const completedMilestones =
      bundle.milestones
        .filter(function (m) {
          return String(m.guideDecision).toLowerCase() === 'approved';
        })
        .map(function (m) {
          return m.milestoneName + ' (' + m.dueDate + ')';
        })
        .join('; ') || 'None approved yet';

    const latestUpdate = bundle.updates.length > 0 ? bundle.updates[0] : null;
    const docNames =
      bundle.documents
        .slice(0, 8)
        .map(function (d) {
          return d.Document_Type + ' v' + d.Version_No + ': ' + d.File_Name;
        })
        .join('\n') || 'No documents uploaded yet';

    const guideDisplay = bundle.guide
      ? bundle.guide.facultyName + ' (' + bundle.guide.collegeEmail + ')'
      : 'Not allotted';
    const verifiedProgressDisplay =
      bundle.progressSummary.actualVerifiedPct + '% (Target: ' + bundle.progressSummary.targetPct + '%)';
    const prevRemarksDisplay = previousReview
      ? 'Review #' +
        previousReview.Review_No +
        ' (' +
        String(previousReview.Review_Date).slice(0, 10) +
        '): ' +
        (previousReview.Guide_Remarks || 'N/A')
      : 'No prior review recorded.';
    const prevActionsDisplay = previousReview
      ? previousReview.Corrections || previousReview.Next_Action || 'None'
      : 'None';
    const workCompletedDisplay = latestUpdate
      ? 'Week ' + latestUpdate.Week_No + ': ' + latestUpdate.Work_Completed
      : 'No weekly update submitted yet.';
    const challengesAndNextDisplay =
      'Challenges: ' +
      (latestUpdate ? latestUpdate.Challenges || 'None reported' : 'N/A') +
      ' | Next Plan: ' +
      (latestUpdate ? latestUpdate.Next_Plan || 'N/A' : 'N/A');
    const repoLinksDisplay =
      'GitHub: ' +
      ((latestUpdate && latestUpdate.GitHub_URL) || bundle.project.GitHub_URL || 'Not provided') +
      ' | Canva: ' +
      ((bundle.presentation && bundle.presentation.Canva_URL) || 'Not provided') +
      ' | Demo: ' +
      ((bundle.presentation && bundle.presentation.Demo_URL) || 'Not provided');
    const deptVerificationLabel =
      targetReview && targetReview.Status === PORTAL_CONFIG.REVIEW_STATUS.APPROVED
        ? 'Approved (Verified)'
        : targetReview && targetReview.Status
          ? String(targetReview.Status)
          : 'HoD Sign-off (if approved):';

    const tempName = 'TMP_' + reportId + '_' + bundle.student.Register_No;
    const copyFile = DriveApp.getFileById(templateId).makeCopy(tempName, pdfFolder);
    const doc = DocumentApp.openById(copyFile.getId());
    const body = doc.getBody();

    body.setPageWidth(595.28);
    body.setPageHeight(841.89);
    body.setMarginTop(36);
    body.setMarginBottom(36);
    body.setMarginLeft(42);
    body.setMarginRight(42);
    body.clear();

    const stylePara = function (p, fontSize, bold, color, spaceBefore, spaceAfter) {
      p.setHeading(DocumentApp.ParagraphHeading.NORMAL);
      p.setSpacingBefore(spaceBefore);
      p.setSpacingAfter(spaceAfter);
      const t = p.editAsText();
      t.setFontFamily('Arial');
      t.setFontSize(fontSize);
      t.setBold(Boolean(bold));
      t.setForegroundColor(color);
      return p;
    };

    // Page 1 Header
    const deptHeader = body.appendParagraph(
      PORTAL_CONFIG.INSTITUTION + ' - ' + PORTAL_CONFIG.DEPARTMENT_DEFAULT_NAME.toUpperCase()
    );
    stylePara(deptHeader, 9, true, '#0F4C81', 0, 2);

    const reportTitle = body.appendParagraph(
      'PROJECT REVIEW REPORT (' + PORTAL_CONFIG.ACADEMIC_YEAR + ' (' + PORTAL_CONFIG.SEMESTER + '))'
    );
    stylePara(reportTitle, 14.5, true, '#0F172A', 0, 2);

    const metaLine = body.appendParagraph('Report ID: ' + reportId + ' | Generated: ' + generatedDisplay);
    stylePara(metaLine, 8.5, false, '#64748B', 0, 4);

    body.appendHorizontalRule();

    const appendSectionHeading = function (titleText, spaceBefore) {
      const h = body.appendParagraph(titleText);
      stylePara(h, 10.5, true, '#1E40AF', spaceBefore, 4);
      return h;
    };

    const buildStyledTable = function (rows, colWidths, boldDataCols, minRowHeight) {
      const tbl = body.appendTable(rows);
      tbl.setBorderColor('#CBD5E1');
      tbl.setBorderWidth(0.75);
      for (var c = 0; c < colWidths.length; c++) {
        tbl.setColumnWidth(c, colWidths[c]);
      }
      for (var r = 0; r < tbl.getNumRows(); r++) {
        var row = tbl.getRow(r);
        var isHeader = r === 0;
        if (!isHeader && minRowHeight) {
          row.setMinimumHeight(minRowHeight);
        }
        for (var col = 0; col < row.getNumCells(); col++) {
          var cell = row.getCell(col);
          cell.setBackgroundColor(isHeader ? '#F1F5F9' : '#FFFFFF');
          cell.setPaddingTop(4);
          cell.setPaddingBottom(4);
          cell.setPaddingLeft(6);
          cell.setPaddingRight(6);
          cell.setVerticalAlignment(DocumentApp.VerticalAlignment.TOP);
          var cellPara = cell.getChild(0).asParagraph();
          cellPara.setSpacingBefore(0);
          cellPara.setSpacingAfter(0);
          var isBold = isHeader || boldDataCols.indexOf(col) !== -1;
          var txt = cell.editAsText();
          txt.setFontFamily('Arial');
          txt.setFontSize(8.5);
          txt.setBold(isBold);
          txt.setForegroundColor(isHeader ? '#0F172A' : isBold ? '#1E293B' : '#0F172A');
        }
      }
      return tbl;
    };

    // Section 1 — Student & Guide Details
    appendSectionHeading('1. Student & Guide Details', 7);
    buildStyledTable(
      [
        ['Field', 'Details', 'Field', 'Details'],
        ['Student Name', String(bundle.student.Student_Name || ''), 'Register No', String(bundle.student.Register_No || '')],
        ['College Email', String(bundle.student.College_Email || ''), 'Assigned Guide', guideDisplay],
      ],
      [88, 167, 92, 163],
      [0, 2],
      null
    );

    // Section 2 — Project Details
    appendSectionHeading('2. Project Details', 8);
    buildStyledTable(
      [
        ['Field', 'Details', 'Field', 'Details'],
        ['Project ID', String(bundle.project.Project_ID || ''), 'Domain', String(bundle.project.Domain || '')],
        ['Project Title', String(bundle.project.Project_Title || ''), 'Verified Progress', verifiedProgressDisplay],
        ['Objectives', String(bundle.project.Objectives || ''), '', ''],
      ],
      [88, 167, 92, 163],
      [0, 2],
      null
    );

    // Section 3 — Review Details & Previous Review
    appendSectionHeading('3. Review Details & Previous Review', 8);
    buildStyledTable(
      [
        ['Field', 'Details', 'Field', 'Details'],
        ['Review No', String(reviewNo), 'Review Date', String(reviewDate)],
        ['Previous Remarks', prevRemarksDisplay, 'Pending Actions', prevActionsDisplay],
      ],
      [88, 167, 92, 163],
      [0, 2],
      null
    );

    // Section 4 — Current Progress & Technical Evidence
    appendSectionHeading('4. Current Progress & Technical Evidence', 8);
    buildStyledTable(
      [
        ['Category', 'Summary'],
        ['Completed Milestones', completedMilestones],
        ['Work Completed', workCompletedDisplay],
        ['Challenges & Next Plan', challengesAndNextDisplay],
        ['Repository & Links', repoLinksDisplay],
        ['File References', docNames],
      ],
      [140, 370],
      [0],
      null
    );

    // Section 5 — Guide Evaluation (Header row + blank remarks area only)
    appendSectionHeading('5. Guide Evaluation', 8);
    buildStyledTable(
      [['Guide Remarks & Evaluation'], ['']],
      [510],
      [],
      44
    );

    // Page 2 — Section 6: Signatures
    body.appendPageBreak();
    appendSectionHeading('6. Signatures', 0);
    buildStyledTable(
      [
        ['Role', 'Sign-off', 'Role', 'Sign-off'],
        ['Student Signature & Date', '', 'Faculty Guide Signature & Date', ''],
        ['Department Verification', deptVerificationLabel, 'Optional HoD Sign-off (if approved)', ''],
      ],
      [105, 150, 115, 140],
      [0, 2],
      36
    );

    // Footer on both pages: preserve template native page numbering if configured,
    // otherwise populate a DocumentApp-compatible footer without unsupported methods.
    const existingFooter = doc.getFooter();
    if (existingFooter && existingFooter.getText().trim().length > 0) {
      existingFooter.replaceText('\\{\\{REPORT_ID\\}\\}', reportId);
      existingFooter.replaceText('REVPDF-[A-Za-z0-9-]+', reportId);
    } else {
      const footer = existingFooter || doc.addFooter();
      footer.clear();
      const footerTable = footer.appendTable([['SRCW Project Review Report — ' + reportId, 'Official A4 Review Report']]);
      footerTable.setBorderWidth(0);
      footerTable.setColumnWidth(0, 360);
      footerTable.setColumnWidth(1, 150);

      const fRow = footerTable.getRow(0);
      for (var fc = 0; fc < 2; fc++) {
        var fCell = fRow.getCell(fc);
        fCell.setPaddingTop(2);
        fCell.setPaddingBottom(0);
        fCell.setPaddingLeft(0);
        fCell.setPaddingRight(0);
      }

      const fLeftPara = fRow.getCell(0).getChild(0).asParagraph();
      stylePara(fLeftPara, 8, false, '#64748B', 0, 0);

      const fRightPara = fRow.getCell(1).getChild(0).asParagraph();
      stylePara(fRightPara, 8, false, '#64748B', 0, 0);
      fRightPara.setAlignment(DocumentApp.HorizontalAlignment.RIGHT);

      try {
        if (
          footer.getNumChildren() > 1 &&
          footer.getChild(0).getType() === DocumentApp.ElementType.PARAGRAPH &&
          !footer.getChild(0).asParagraph().getText()
        ) {
          footer.removeChild(footer.getChild(0));
        }
      } catch (footerCleanErr) {
        Logger.log('Footer spacer notice: ' + footerCleanErr);
      }
    }

    doc.saveAndClose();

    const pdfFileName = 'SRCW_Review_' + bundle.student.Register_No + '_R' + reviewNo + '_' + reportId + '.pdf';
    const pdfBlob = DriveApp.getFileById(copyFile.getId()).getAs('application/pdf').setName(pdfFileName);
    const pdfFile = pdfFolder.createFile(pdfBlob);
    try {
      pdfFile.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    } catch (e) {
      Logger.log('PDF sharing check notice: ' + e);
    }

    // Remove temporary Google Doc working copy so only immutable PDF snapshot remains
    copyFile.setTrashed(true);

    const existingDocs = findRecords_(PORTAL_CONFIG.SHEETS.DOCUMENT_MASTER, function (d) {
      return String(d.Student_ID) === String(studentId) && String(d.Document_Type) === 'Review PDF';
    });

    const docRecord = {
      Document_ID: generateId_('DOC'),
      Student_ID: studentId,
      Document_Type: 'Review PDF',
      Drive_File_ID: pdfFile.getId(),
      File_Name: pdfFileName,
      Version_No: existingDocs.length + 1,
      Submitted_At: generatedIso,
      Visibility: 'Student, Guide, HoD, Dean',
    };
    appendRecord_(PORTAL_CONFIG.SHEETS.DOCUMENT_MASTER, docRecord);

    // Link immutable PDF snapshot to Review_Master (or create Submitted snapshot row if none exists)
    if (targetReview && !targetReview.Snapshot_PDF_File_ID) {
      updateRecordByKey_(PORTAL_CONFIG.SHEETS.REVIEW_MASTER, 'Review_ID', targetReview.Review_ID, {
        Snapshot_Report_ID: reportId,
        Snapshot_PDF_File_ID: pdfFile.getId(),
      });
    } else if (!targetReview) {
      appendRecord_(PORTAL_CONFIG.SHEETS.REVIEW_MASTER, {
        Review_ID: generateId_('REV'),
        Student_ID: studentId,
        Review_No: reviewNo,
        Review_Date: reviewDate,
        Status: PORTAL_CONFIG.REVIEW_STATUS.SUBMITTED,
        Guide_Remarks: '',
        Strengths: '',
        Corrections: '',
        Next_Action: '',
        Next_Review_Date: '',
        Reviewed_By: '',
        Reviewed_At: '',
        Technical_Understanding: '',
        Verified_Progress_Pct: bundle.progressSummary.actualVerifiedPct,
        Snapshot_Report_ID: reportId,
        Snapshot_PDF_File_ID: pdfFile.getId(),
      });
    }

    recordAudit_(
      ctx.email,
      'GENERATE_REVIEW_PDF',
      'Review_PDF',
      reportId,
      'Generated immutable A4 PDF snapshot ' + pdfFileName + ' for ' + studentId
    );

    const resultPayload = {
      reportId: reportId,
      documentId: docRecord.Document_ID,
      driveFileId: pdfFile.getId(),
      fileName: pdfFileName,
      generatedAt: generatedDisplay,
      mimeType: 'application/pdf',
      base64Data: Utilities.base64Encode(pdfBlob.getBytes()),
    };

    try {
      cache.put(
        dedupKey,
        JSON.stringify({
          reportId: resultPayload.reportId,
          documentId: resultPayload.documentId,
          driveFileId: resultPayload.driveFileId,
          fileName: resultPayload.fileName,
          generatedAt: resultPayload.generatedAt,
        }),
        8
      );
    } catch (putErr) {
      Logger.log('Review PDF dedup cache write skipped: ' + putErr);
    }

    return resultPayload;
  } finally {
    lock.releaseLock();
  }
}

function escapeRegex_(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Generates an immutable A4 Weekly Progress Report PDF using the actual saved
 * Progress_Updates submission and Student/Project/Guide records (no mock data).
 */
function generateWeeklyProgressPdfReport_(ctx, studentId, updateIdOpt) {
  assertCanReadStudent_(ctx, studentId);
  const bundle = buildStudentWorkspaceBundle_(studentId);

  if (!bundle.updates || bundle.updates.length === 0) {
    throw new Error('No saved weekly progress submission found for your account.');
  }

  var targetUpdate = null;
  if (updateIdOpt) {
    targetUpdate =
      bundle.updates.filter(function (u) {
        return String(u.Update_ID) === String(updateIdOpt);
      })[0] || null;
    if (!targetUpdate) {
      throw new Error('Access denied or weekly progress record not found for your account.');
    }
  } else {
    targetUpdate = bundle.updates[0];
  }

  const pdfFolderId = getScriptProp_('FOLDER_REVIEW_PDFS_ID', false) || getScriptProp_('FOLDER_REPORTS_ID', true);
  const pdfFolder = DriveApp.getFolderById(pdfFolderId);

  const generatedAt = new Date();
  const generatedIso = generatedAt.toISOString();
  const generatedDisplay = Utilities.formatDate(generatedAt, 'Asia/Kolkata', 'dd MMM yyyy, hh:mm a z');

  const submittedDateObj = targetUpdate.Submitted_At ? new Date(targetUpdate.Submitted_At) : generatedAt;
  const submittedDisplay = isNaN(submittedDateObj.getTime())
    ? String(targetUpdate.Submitted_At || generatedDisplay)
    : Utilities.formatDate(submittedDateObj, 'Asia/Kolkata', 'dd MMM yyyy, hh:mm a z');
  const reportingDateDisplay = String(targetUpdate.Reporting_Date || '').slice(0, 10) || 'Not specified';

  const reportId = generateId_('WKPDF');
  const tempName = 'TMP_' + reportId + '_' + bundle.student.Register_No;
  const doc = DocumentApp.create(tempName);
  const tempFile = DriveApp.getFileById(doc.getId());
  tempFile.moveTo(pdfFolder);

  const body = doc.getBody();
  body.setPageWidth(595.28);
  body.setPageHeight(841.89);
  body.setMarginTop(42);
  body.setMarginBottom(42);
  body.setMarginLeft(44);
  body.setMarginRight(44);
  body.clear();

  const headerPara = body.appendParagraph(PORTAL_CONFIG.INSTITUTION + ' — ' + PORTAL_CONFIG.DEPARTMENT_DEFAULT_NAME);
  headerPara.setHeading(DocumentApp.ParagraphHeading.HEADING2);
  const subHeader = body.appendParagraph(
    'WEEKLY PROJECT PROGRESS REPORT (' + PORTAL_CONFIG.ACADEMIC_YEAR + ' · ' + PORTAL_CONFIG.SEMESTER + ')'
  );
  subHeader.setHeading(DocumentApp.ParagraphHeading.HEADING3);

  body.appendParagraph(
    'Report ID: ' +
      reportId +
      '    |    Update ID: ' +
      String(targetUpdate.Update_ID || '') +
      '    |    Generated: ' +
      generatedDisplay
  );
  body.appendHorizontalRule();

  const addSection = function (title, rows) {
    var h = body.appendParagraph(title);
    h.setHeading(DocumentApp.ParagraphHeading.HEADING4);
    var tbl = body.appendTable(rows);
    tbl.setBorderColor('#CBD5E1');
    tbl.setBorderWidth(1);
    return tbl;
  };

  const projectTitle =
    bundle.project && String(bundle.project.Project_Title || '').trim()
      ? String(bundle.project.Project_Title)
      : 'Not registered yet';
  const projectDomain =
    bundle.project && String(bundle.project.Domain || '').trim() ? String(bundle.project.Domain) : 'Not specified';

  addSection('1. Student & Guide Details', [
    ['Student Name', String(bundle.student.Student_Name || ''), 'Register No', String(bundle.student.Register_No || '')],
    [
      'Programme / Class',
      String(bundle.student.Programme || '') + ' · ' + String(bundle.student.Year || '') + ' Sec ' + String(bundle.student.Section || ''),
      'College Email',
      String(bundle.student.College_Email || ''),
    ],
    [
      'Assigned Guide',
      bundle.guide ? bundle.guide.facultyName + ' (' + bundle.guide.collegeEmail + ')' : 'Not allotted',
      'Project Title',
      projectTitle,
    ],
    ['Domain', projectDomain, 'Submission Date', submittedDisplay],
  ]);

  addSection('2. Weekly Reporting Summary', [
    [
      'Reporting Week',
      'Week ' + String(targetUpdate.Week_No || ''),
      'Reporting Date',
      reportingDateDisplay,
    ],
    [
      'Development Stage',
      String(targetUpdate.Stage || 'Not specified'),
      'Proposed Completion',
      String(targetUpdate.Student_Proposed_Pct !== '' ? targetUpdate.Student_Proposed_Pct : 0) +
        '% (Verified: ' +
        String(bundle.progressSummary.actualVerifiedPct) +
        '%)',
    ],
  ]);

  addSection('3. Progress Details & Technical Work', [
    ['Progress Description (Work Completed)', String(targetUpdate.Work_Completed || 'Not specified')],
    ['Completed Tasks / Modules', String(targetUpdate.Modules_Completed || 'Not specified')],
    ['Challenges Faced', String(targetUpdate.Challenges || 'None reported')],
    ['Actions Taken to Resolve Challenges', String(targetUpdate.Resolution || 'Not specified')],
    ['Next-Week Plan', String(targetUpdate.Next_Plan || 'Not specified')],
    ['GitHub / Repository URL', String(targetUpdate.GitHub_URL || (bundle.project && bundle.project.GitHub_URL) || 'Not provided')],
    ['Evidence Reference', String(targetUpdate.Evidence_Reference || 'Not provided')],
    ['AI / Tools Used', String(targetUpdate.AI_Tools_Used || 'None')],
  ]);

  addSection('4. Student Declaration', [
    [
      'Declaration',
      'Confirmed by ' + String(bundle.student.Student_Name || '') + ' (' + String(bundle.student.Register_No || '') + ') on ' + submittedDisplay,
    ],
  ]);

  doc.saveAndClose();

  const pdfFileName =
    'SRCW_Weekly_Progress_' +
    String(bundle.student.Register_No || studentId) +
    '_W' +
    String(targetUpdate.Week_No || '') +
    '_' +
    reportId +
    '.pdf';
  const pdfBlob = DriveApp.getFileById(doc.getId()).getAs('application/pdf').setName(pdfFileName);
  const pdfFile = pdfFolder.createFile(pdfBlob);
  try {
    pdfFile.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  } catch (e) {
    Logger.log('Weekly PDF sharing check notice: ' + e);
  }

  tempFile.setTrashed(true);

  const existingDocs = findRecords_(PORTAL_CONFIG.SHEETS.DOCUMENT_MASTER, function (d) {
    return String(d.Student_ID) === String(studentId) && String(d.Document_Type) === 'Weekly Progress PDF';
  });

  const docRecord = {
    Document_ID: generateId_('DOC'),
    Student_ID: studentId,
    Document_Type: 'Weekly Progress PDF',
    Drive_File_ID: pdfFile.getId(),
    File_Name: pdfFileName,
    Version_No: existingDocs.length + 1,
    Submitted_At: generatedIso,
    Visibility: 'Student, Guide, HoD, Dean',
  };
  appendRecord_(PORTAL_CONFIG.SHEETS.DOCUMENT_MASTER, docRecord);

  recordAudit_(
    ctx.email,
    'GENERATE_WEEKLY_PROGRESS_PDF',
    'Progress_Updates',
    String(targetUpdate.Update_ID || reportId),
    'Generated Weekly Progress PDF ' + pdfFileName + ' for ' + studentId
  );

  return {
    reportId: reportId,
    updateId: String(targetUpdate.Update_ID || ''),
    weekNo: Number(targetUpdate.Week_No || 0),
    documentId: docRecord.Document_ID,
    driveFileId: pdfFile.getId(),
    fileName: pdfFileName,
    generatedAt: generatedDisplay,
    mimeType: 'application/pdf',
    base64Data: Utilities.base64Encode(pdfBlob.getBytes()),
  };
}

/**
 * Generates an A4 Landscape Department Monitoring Report PDF for authorised HoD / Dean
 * exports, preserving all existing report contents, KPI/guide summaries, active filters,
 * and department-level data scope.
 */
function generateDepartmentReportPdf_(ctx, analytics, filters) {
  const f = filters || {};
  const generatedAt = new Date();
  const generatedDisplay = Utilities.formatDate(generatedAt, 'Asia/Kolkata', 'dd MMM yyyy, hh:mm a z');
  const fileStamp = Utilities.formatDate(generatedAt, 'Asia/Kolkata', 'yyyyMMdd_HHmm');
  const reportId = generateId_('DEPTRPT');
  const tempName = 'TMP_' + reportId + '_' + String(ctx.departmentId || PORTAL_CONFIG.DEPARTMENT_DEFAULT_ID);

  const doc = DocumentApp.create(tempName);
  const tempFile = DriveApp.getFileById(doc.getId());

  try {
    const reportsFolderId = getScriptProp_('FOLDER_REPORTS_ID', false) || getScriptProp_('FOLDER_REVIEW_PDFS_ID', false);
    if (reportsFolderId) {
      try {
        tempFile.moveTo(DriveApp.getFolderById(reportsFolderId));
      } catch (moveErr) {
        Logger.log('Dept PDF temp folder notice: ' + moveErr);
      }
    }

    const body = doc.getBody();
    // A4 Landscape (841.89 x 595.28 pt) with 28pt side margins -> 785.89pt usable width
    body.setPageWidth(841.89);
    body.setPageHeight(595.28);
    body.setMarginTop(30);
    body.setMarginBottom(30);
    body.setMarginLeft(28);
    body.setMarginRight(28);
    body.clear();

    const stylePara = function (p, fontSize, bold, color, spaceBefore, spaceAfter) {
      p.setHeading(DocumentApp.ParagraphHeading.NORMAL);
      p.setSpacingBefore(spaceBefore);
      p.setSpacingAfter(spaceAfter);
      const t = p.editAsText();
      t.setFontFamily('Arial');
      t.setFontSize(fontSize);
      t.setBold(Boolean(bold));
      t.setForegroundColor(color);
      return p;
    };

    const deptName = String(analytics.departmentName || PORTAL_CONFIG.DEPARTMENT_DEFAULT_NAME);
    const academicYear = String(analytics.academicYear || PORTAL_CONFIG.ACADEMIC_YEAR);
    const k = analytics.kpis || {};
    const targetCp = analytics.targetCheckpoint || { label: '', targetPct: 0 };

    // Header
    const deptHeader = body.appendParagraph(PORTAL_CONFIG.INSTITUTION + ' - ' + deptName.toUpperCase());
    stylePara(deptHeader, 9, true, '#0F4C81', 0, 2);

    const reportTitle = body.appendParagraph(
      'DEPARTMENT PROJECT MONITORING REPORT (' + academicYear + ' · ' + PORTAL_CONFIG.SEMESTER + ')'
    );
    stylePara(reportTitle, 14, true, '#0F172A', 0, 2);

    const metaLine = body.appendParagraph(
      'Report ID: ' +
        reportId +
        ' | Generated: ' +
        generatedDisplay +
        ' | Exported By: ' +
        String(ctx.displayName || ctx.email) +
        ' (' +
        String(ctx.role || '') +
        ') | Dept Scope: ' +
        String(ctx.departmentId || PORTAL_CONFIG.DEPARTMENT_DEFAULT_ID)
    );
    stylePara(metaLine, 8, false, '#64748B', 0, 2);

    // Resolve readable filter labels
    var guideFilterLabel = 'All Guides';
    if (f.facultyId && f.facultyId !== 'ALL') {
      var matchedFac = (analytics.facultyOptions || []).filter(function (fac) {
        return String(fac.Faculty_ID) === String(f.facultyId);
      })[0];
      guideFilterLabel = matchedFac ? matchedFac.Faculty_Name : String(f.facultyId);
    }
    const filterParts = [
      'Guide: ' + guideFilterLabel,
      'Section: ' + (f.section && f.section !== 'ALL' ? String(f.section) : 'All Sections'),
      'Health: ' + (f.healthStatus && f.healthStatus !== 'ALL' ? String(f.healthStatus) : 'All Health'),
    ];
    if (f.approvalStatus && f.approvalStatus !== 'ALL') filterParts.push('Approval: ' + String(f.approvalStatus));
    if (f.programme && f.programme !== 'ALL') filterParts.push('Programme: ' + String(f.programme));
    if (f.year && f.year !== 'ALL') filterParts.push('Year: ' + String(f.year));
    if (f.missingUpdateOnly) filterParts.push('Missing Weekly Update Only: Yes');
    if (f.milestoneId && f.milestoneId !== 'ALL') filterParts.push('Milestone: ' + String(f.milestoneId));

    const filterLine = body.appendParagraph(
      'Active Filters: ' +
        filterParts.join(' | ') +
        ' | Target (' +
        String(targetCp.label || 'Current') +
        '): ' +
        String(targetCp.targetPct || 0) +
        '% | Matching Students: ' +
        String((analytics.students || []).length) +
        ' of ' +
        String(k.totalStudents || 0)
    );
    stylePara(filterLine, 8, false, '#475569', 0, 4);

    body.appendHorizontalRule();

    const appendSectionHeading = function (titleText, spaceBefore) {
      const h = body.appendParagraph(titleText);
      stylePara(h, 10, true, '#1E40AF', spaceBefore, 3);
      return h;
    };

    const buildTable = function (rows, colWidths, boldDataCols, rightAlignCols, fontSize) {
      const tbl = body.appendTable(rows);
      tbl.setBorderColor('#CBD5E1');
      tbl.setBorderWidth(0.75);
      for (var c = 0; c < colWidths.length; c++) {
        tbl.setColumnWidth(c, colWidths[c]);
      }
      for (var r = 0; r < tbl.getNumRows(); r++) {
        var row = tbl.getRow(r);
        var isHeader = r === 0;
        for (var col = 0; col < row.getNumCells(); col++) {
          var cell = row.getCell(col);
          cell.setBackgroundColor(isHeader ? '#F1F5F9' : r % 2 === 1 ? '#FFFFFF' : '#F8FAFC');
          cell.setPaddingTop(3);
          cell.setPaddingBottom(3);
          cell.setPaddingLeft(4);
          cell.setPaddingRight(4);
          cell.setVerticalAlignment(DocumentApp.VerticalAlignment.TOP);
          var cellPara = cell.getChild(0).asParagraph();
          cellPara.setSpacingBefore(0);
          cellPara.setSpacingAfter(0);
          if (rightAlignCols && rightAlignCols.indexOf(col) !== -1) {
            cellPara.setAlignment(DocumentApp.HorizontalAlignment.RIGHT);
          }
          var isBold = isHeader || (boldDataCols && boldDataCols.indexOf(col) !== -1);
          var txt = cell.editAsText();
          txt.setFontFamily('Arial');
          txt.setFontSize(fontSize || 8);
          txt.setBold(isBold);
          txt.setForegroundColor(isHeader ? '#0F172A' : '#1E293B');
        }
      }
      return tbl;
    };

    // Section 1: Department KPI Summary
    appendSectionHeading('1. Department KPI Summary', 6);
    buildTable(
      [
        ['Total Students', 'Registered Projects', 'Proposal Approval Rate', 'Proposals Pending', 'Delayed (Attention + Critical)', 'Demo Ready'],
        [
          String(k.totalStudents || 0),
          String(k.registeredProjects || 0),
          String(k.proposalApprovalRatePct || 0) + '% (' + String(k.proposalsApproved || 0) + ' approved)',
          String(k.proposalsPending || 0),
          String((k.attentionCount || 0) + (k.criticalCount || 0)) + ' (' + String(k.attentionCount || 0) + ' Attn / ' + String(k.criticalCount || 0) + ' Crit)',
          String(k.demoReadyCount || 0),
        ],
      ],
      [110, 118, 152, 118, 178, 108],
      [],
      [],
      8
    );

    // Section 2: Guide-Wise Summary
    appendSectionHeading('2. Guide-Wise Summary', 7);
    const guideRows = [['Faculty Guide', 'Email', 'Designation', 'Students', 'Avg Progress %', 'Reviews Completed', 'Delayed', 'Demo Ready']];
    if (!analytics.guideSummary || analytics.guideSummary.length === 0) {
      guideRows.push(['No active faculty guides recorded in this department.', '', '', '', '', '', '', '']);
    } else {
      analytics.guideSummary.forEach(function (g) {
        guideRows.push([
          String(g.facultyName || ''),
          String(g.collegeEmail || ''),
          String(g.designation || ''),
          String(g.studentCount || 0),
          String(g.avgProgressPct || 0) + '%',
          String(g.reviewsCompleted || 0),
          String(g.delayedCount || 0),
          String(g.demoReadyCount || 0),
        ]);
      });
    }
    buildTable(guideRows, [138, 154, 114, 62, 82, 92, 68, 74], [0], [3, 4, 5, 6, 7], 8);

    // Section 3: Filtered Department Student Progress Details (preserves all 12 CSV report fields)
    appendSectionHeading('3. Student Project Progress Report (' + String((analytics.students || []).length) + ' matching records)', 8);
    const studentRows = [
      [
        'Register No',
        'Student Name',
        'Guide Name',
        'Project Title',
        'Approval Status',
        'Verified %',
        'Target %',
        'Variance',
        'Health Status',
        'Milestones',
        'Reviews',
        'Demo Ready',
      ],
    ];
    if (!analytics.students || analytics.students.length === 0) {
      studentRows.push(['—', 'No student records match the selected filters.', '', '', '', '', '', '', '', '', '', '']);
    } else {
      analytics.students.forEach(function (s) {
        var varianceNum = Number(s.variance || 0);
        var varianceStr = (varianceNum >= 0 ? '+' : '') + varianceNum + '%';
        studentRows.push([
          String(s.registerNo || ''),
          String(s.studentName || ''),
          String(s.guideName || ''),
          String(s.projectTitle || ''),
          String(s.approvalStatus || ''),
          String(s.actualVerifiedPct !== undefined ? s.actualVerifiedPct : 0) + '%',
          String(s.targetPct !== undefined ? s.targetPct : 0) + '%',
          varianceStr,
          String(s.healthStatus || ''),
          String(s.approvedMilestones || 0) + '/' + String(s.totalMilestones || 0),
          String(s.reviewsCompleted || 0),
          s.demoReady ? 'Yes' : 'No',
        ]);
      });
    }
    // 56 + 96 + 90 + 144 + 58 + 46 + 44 + 46 + 56 + 56 + 44 + 48 = 784pt
    buildTable(
      studentRows,
      [56, 96, 90, 144, 58, 46, 44, 46, 56, 56, 44, 48],
      [0, 1],
      [5, 6, 7, 9, 10],
      7.5
    );

    // Footer using DocumentApp-compatible methods only
    const footer = doc.getFooter() || doc.addFooter();
    footer.clear();
    const footerTable = footer.appendTable([
      ['SRCW Department Project Report — ' + reportId, 'Department Scope: ' + String(ctx.departmentId || PORTAL_CONFIG.DEPARTMENT_DEFAULT_ID)],
    ]);
    footerTable.setBorderWidth(0);
    footerTable.setColumnWidth(0, 520);
    footerTable.setColumnWidth(1, 264);
    const fRow = footerTable.getRow(0);
    for (var fc = 0; fc < 2; fc++) {
      var fCell = fRow.getCell(fc);
      fCell.setPaddingTop(2);
      fCell.setPaddingBottom(0);
      fCell.setPaddingLeft(0);
      fCell.setPaddingRight(0);
    }
    stylePara(fRow.getCell(0).getChild(0).asParagraph(), 7.5, false, '#64748B', 0, 0);
    const fRightPara = fRow.getCell(1).getChild(0).asParagraph();
    stylePara(fRightPara, 7.5, false, '#64748B', 0, 0);
    fRightPara.setAlignment(DocumentApp.HorizontalAlignment.RIGHT);
    try {
      if (
        footer.getNumChildren() > 1 &&
        footer.getChild(0).getType() === DocumentApp.ElementType.PARAGRAPH &&
        !footer.getChild(0).asParagraph().getText()
      ) {
        footer.removeChild(footer.getChild(0));
      }
    } catch (footerCleanErr) {
      Logger.log('Dept PDF footer spacer notice: ' + footerCleanErr);
    }

    doc.saveAndClose();

    const pdfFileName = 'SRCW_Department_Report_' + fileStamp + '.pdf';
    const pdfBlob = DriveApp.getFileById(doc.getId()).getAs('application/pdf').setName(pdfFileName);

    return {
      reportId: reportId,
      fileName: pdfFileName,
      generatedAt: generatedDisplay,
      mimeType: 'application/pdf',
      base64Data: Utilities.base64Encode(pdfBlob.getBytes()),
    };
  } finally {
    try {
      tempFile.setTrashed(true);
    } catch (trashErr) {
      Logger.log('Dept PDF temp cleanup notice: ' + trashErr);
    }
  }
}

