/**
 * SRCW Final-Year Project Monitoring Portal
 * Google Drive Controlled File Storage & Mediated Downloads (Section 4.2 & 8.3)
 */

function getFolderIdForType_(documentType) {
  const type = String(documentType || '').toLowerCase();
  if (type === 'ppt' || type === 'pptx' || type === 'presentation') {
    return getScriptProp_('FOLDER_PRESENTATIONS_ID', true);
  }
  if (type === 'review pdf') {
    return getScriptProp_('FOLDER_REVIEW_PDFS_ID', true);
  }
  if (type === 'screenshots' || type === 'evidence') {
    return getScriptProp_('FOLDER_EVIDENCE_ID', true);
  }
  return getScriptProp_('FOLDER_REPORTS_ID', true);
}

function sanitizeFilename_(rawName) {
  const clean = String(rawName || 'file')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^\.+/, '');
  return clean.slice(0, 120) || 'document';
}

function validateUploadPayload_(fileName, mimeType, base64Data) {
  if (!fileName || !base64Data) {
    throw new Error('File name and file content are required.');
  }
  const parts = String(fileName).split('.');
  const ext = parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
  if (PORTAL_CONFIG.ALLOWED_EXTENSIONS.indexOf(ext) === -1) {
    throw new Error(
      'Unsupported file type ".' + ext + '". Allowed types: ' + PORTAL_CONFIG.ALLOWED_EXTENSIONS.join(', ').toUpperCase()
    );
  }

  const decoded = Utilities.base64Decode(base64Data);
  if (decoded.length > PORTAL_CONFIG.MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds maximum allowed size of 15 MB.');
  }

  const normalizedMime = String(mimeType || '').toLowerCase();
  if (normalizedMime && PORTAL_CONFIG.ALLOWED_MIME_TYPES.indexOf(normalizedMime) === -1) {
    throw new Error('Unsupported MIME type "' + normalizedMime + '".');
  }

  return {
    ext: ext,
    bytes: decoded,
    mimeType: normalizedMime || 'application/octet-stream',
  };
}

function savePrivateDriveFile_(studentId, documentType, fileName, mimeType, base64Data) {
  const validated = validateUploadPayload_(fileName, mimeType, base64Data);
  const folderId = getFolderIdForType_(documentType);
  const folder = DriveApp.getFolderById(folderId);

  const safeName = studentId + '_' + sanitizeFilename_(documentType) + '_' + Date.now() + '_' + sanitizeFilename_(fileName);
  const blob = Utilities.newBlob(validated.bytes, validated.mimeType, safeName);
  const file = folder.createFile(blob);

  // Enforce private access — never share publicly via ANYONE_WITH_LINK
  try {
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  } catch (e) {
    Logger.log('Private sharing check notice: ' + e);
  }

  return {
    driveFileId: file.getId(),
    safeFileName: safeName,
  };
}

/**
 * Mediated file download: enforces server-side RBAC before returning file bytes.
 */
function downloadAuthorizedFile(documentId) {
  const ctx = requireAuth_([
    PORTAL_CONFIG.ROLES.STUDENT,
    PORTAL_CONFIG.ROLES.GUIDE,
    PORTAL_CONFIG.ROLES.HOD,
    PORTAL_CONFIG.ROLES.DEAN,
  ]);

  const docRecord = findOneRecord_(PORTAL_CONFIG.SHEETS.DOCUMENT_MASTER, function (d) {
    return String(d.Document_ID) === String(documentId);
  });
  if (!docRecord) {
    throw new Error('Document record not found.');
  }

  assertCanReadStudent_(ctx, docRecord.Student_ID);

  const file = DriveApp.getFileById(docRecord.Drive_File_ID);
  const blob = file.getBlob();
  recordAudit_(ctx.email, 'FILE_DOWNLOAD', 'Document_Master', documentId, 'Downloaded ' + docRecord.File_Name);

  return {
    fileName: docRecord.File_Name || blob.getName(),
    mimeType: blob.getContentType(),
    base64Data: Utilities.base64Encode(blob.getBytes()),
  };
}

/**
 * Mediated download by raw Drive File ID (used for PPTX in Presentation_Master or Review PDF).
 */
function downloadAuthorizedDriveFileForStudent(studentId, driveFileId) {
  const ctx = requireAuth_([
    PORTAL_CONFIG.ROLES.STUDENT,
    PORTAL_CONFIG.ROLES.GUIDE,
    PORTAL_CONFIG.ROLES.HOD,
    PORTAL_CONFIG.ROLES.DEAN,
  ]);

  assertCanReadStudent_(ctx, studentId);

  // Confirm the Drive File ID genuinely belongs to this student in our DB (blocks arbitrary file probing)
  const docMatch = findOneRecord_(PORTAL_CONFIG.SHEETS.DOCUMENT_MASTER, function (d) {
    return String(d.Student_ID) === String(studentId) && String(d.Drive_File_ID) === String(driveFileId);
  });
  const pptMatch = findOneRecord_(PORTAL_CONFIG.SHEETS.PRESENTATION_MASTER, function (p) {
    return String(p.Student_ID) === String(studentId) && String(p.PPT_Drive_File_ID) === String(driveFileId);
  });
  const revMatch = findOneRecord_(PORTAL_CONFIG.SHEETS.REVIEW_MASTER, function (r) {
    return String(r.Student_ID) === String(studentId) && String(r.Snapshot_PDF_File_ID) === String(driveFileId);
  });

  if (!docMatch && !pptMatch && !revMatch) {
    throw new Error('Access denied. File reference is not linked to the authorised student record.');
  }

  const file = DriveApp.getFileById(driveFileId);
  const blob = file.getBlob();
  recordAudit_(ctx.email, 'FILE_DOWNLOAD', 'Drive_File', driveFileId, 'Mediated download for student ' + studentId);

  return {
    fileName: file.getName(),
    mimeType: blob.getContentType(),
    base64Data: Utilities.base64Encode(blob.getBytes()),
  };
}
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

  // Identify target review (or latest review, or create a new Submitted-by-student snapshot entry)
  var targetReview = null;
  if (reviewIdOpt) {
    targetReview = bundle.reviews.filter(function (r) {
      return String(r.Review_ID) === String(reviewIdOpt);
    })[0] || null;
  } else if (bundle.reviews.length > 0) {
    targetReview = bundle.reviews[0];
  }

  var previousReview = null;
  if (bundle.reviews.length > 1) {
    previousReview = bundle.reviews[1];
  } else if (bundle.reviews.length === 1 && (!targetReview || targetReview.Review_ID !== bundle.reviews[0].Review_ID)) {
    previousReview = bundle.reviews[0];
  }

  const reviewNo = targetReview ? targetReview.Review_No : (bundle.reviews.length + 1);
  const reviewDate = targetReview ? String(targetReview.Review_Date).slice(0, 10) : Utilities.formatDate(generatedAt, 'Asia/Kolkata', 'yyyy-MM-dd');

  const completedMilestones = bundle.milestones
    .filter(function (m) {
      return String(m.guideDecision).toLowerCase() === 'approved';
    })
    .map(function (m) {
      return m.milestoneName + ' (' + m.dueDate + ')';
    })
    .join('; ') || 'None approved yet';

  const latestUpdate = bundle.updates.length > 0 ? bundle.updates[0] : null;
  const docNames = bundle.documents
    .slice(0, 8)
    .map(function (d) {
      return d.Document_Type + ' v' + d.Version_No + ': ' + d.File_Name;
    })
    .join('\n') || 'No documents uploaded yet';

  const tempName = 'TMP_' + reportId + '_' + bundle.student.Register_No;
  const copyFile = DriveApp.getFileById(templateId).makeCopy(tempName, pdfFolder);
  const doc = DocumentApp.openById(copyFile.getId());
  const body = doc.getBody();

  const replacements = {
    '{{INSTITUTION}}': PORTAL_CONFIG.INSTITUTION,
    '{{DEPARTMENT}}': PORTAL_CONFIG.DEPARTMENT_DEFAULT_NAME,
    '{{ACADEMIC_YEAR}}': PORTAL_CONFIG.ACADEMIC_YEAR + ' (' + PORTAL_CONFIG.SEMESTER + ')',
    '{{REPORT_ID}}': reportId,
    '{{GENERATED_AT}}': generatedDisplay,
    '{{STUDENT_NAME}}': String(bundle.student.Student_Name || ''),
    '{{REGISTER_NO}}': String(bundle.student.Register_No || ''),
    '{{STUDENT_EMAIL}}': String(bundle.student.College_Email || ''),
    '{{GUIDE_NAME}}': bundle.guide ? bundle.guide.facultyName + ' (' + bundle.guide.collegeEmail + ')' : 'Not allotted',
    '{{PROJECT_ID}}': String(bundle.project.Project_ID || ''),
    '{{PROJECT_TITLE}}': String(bundle.project.Project_Title || ''),
    '{{DOMAIN}}': String(bundle.project.Domain || ''),
    '{{OBJECTIVES}}': String(bundle.project.Objectives || ''),
    '{{REVIEW_NO}}': String(reviewNo),
    '{{REVIEW_DATE}}': String(reviewDate),
    '{{PREV_REVIEW_REMARKS}}': previousReview
      ? 'Review #' + previousReview.Review_No + ' (' + String(previousReview.Review_Date).slice(0, 10) + '): ' + (previousReview.Guide_Remarks || 'N/A')
      : 'No prior review recorded.',
    '{{PREV_ACTION_ITEMS}}': previousReview ? (previousReview.Corrections || previousReview.Next_Action || 'None') : 'None',
    '{{MILESTONES_COMPLETED}}': completedMilestones,
    '{{WORK_COMPLETED}}': latestUpdate ? ('Week ' + latestUpdate.Week_No + ': ' + latestUpdate.Work_Completed) : 'No weekly update submitted yet.',
    '{{CHALLENGES}}': latestUpdate ? (latestUpdate.Challenges || 'None reported') : 'N/A',
    '{{NEXT_PLAN}}': latestUpdate ? (latestUpdate.Next_Plan || 'N/A') : 'N/A',
    '{{GITHUB_URL}}': (latestUpdate && latestUpdate.GitHub_URL) || bundle.project.GitHub_URL || 'Not provided',
    '{{CANVA_URL}}': (bundle.presentation && bundle.presentation.Canva_URL) || 'Not provided',
    '{{DEMO_URL}}': (bundle.presentation && bundle.presentation.Demo_URL) || 'Not provided',
    '{{FILE_REFERENCES}}': docNames,
    '{{GUIDE_REMARKS}}': targetReview && targetReview.Guide_Remarks ? targetReview.Guide_Remarks : 'Pending review evaluation by guide.',
    '{{GUIDE_CORRECTIONS}}': targetReview && targetReview.Corrections ? targetReview.Corrections : 'Pending review evaluation.',
    '{{GUIDE_DECISION}}': targetReview && targetReview.Status ? targetReview.Status : PORTAL_CONFIG.REVIEW_STATUS.SUBMITTED,
    '{{NEXT_REVIEW_DATE}}': targetReview && targetReview.Next_Review_Date ? String(targetReview.Next_Review_Date).slice(0, 10) : 'To be scheduled',
    '{{VERIFIED_PROGRESS}}': bundle.progressSummary.actualVerifiedPct + '% (Target: ' + bundle.progressSummary.targetPct + '%)',
    '{{HOD_SIGNOFF}}': targetReview && targetReview.Status === PORTAL_CONFIG.REVIEW_STATUS.APPROVED ? 'Optional HoD Sign-off: ______________________' : 'Optional HoD Sign-off (if approved): ______________________',
  };

  Object.keys(replacements).forEach(function (placeholder) {
    body.replaceText(escapeRegex_(placeholder), replacements[placeholder]);
  });

  doc.saveAndClose();

  const pdfFileName = 'SRCW_Review_' + bundle.student.Register_No + '_R' + reviewNo + '_' + reportId + '.pdf';
  const pdfBlob = copyFile.getAs('application/pdf').setName(pdfFileName);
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

  return {
    reportId: reportId,
    documentId: docRecord.Document_ID,
    driveFileId: pdfFile.getId(),
    fileName: pdfFileName,
    generatedAt: generatedDisplay,
    mimeType: 'application/pdf',
    base64Data: Utilities.base64Encode(pdfBlob.getBytes()),
  };
}

function escapeRegex_(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
