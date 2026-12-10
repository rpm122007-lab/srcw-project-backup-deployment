/**
 * SRCW Final-Year Project Monitoring Portal
 * Student Role Backend Service (Section 6.1, 7.2, 8, 9.1)
 */

function getStudentDashboard() {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.STUDENT]);
  return buildStudentWorkspaceBundle_(ctx.studentId);
}

function saveStudentProposal(payload) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.STUDENT]);
  if (!payload) throw new Error('Proposal data is required.');

  const title = sanitizeText_(payload.projectTitle, 200);
  const domain = sanitizeText_(payload.domain, 120);
  const problem = sanitizeText_(payload.problemStatement, 2000);
  const objectives = sanitizeText_(payload.objectives, 2000);
  const existingSystem = sanitizeText_(payload.existingSystem, 2000);
  const proposedSolution = sanitizeText_(payload.proposedSolution, 2000);
  const scope = sanitizeText_(payload.scope, 1500);
  const techStack = sanitizeText_(payload.techStack, 500);
  const methodology = sanitizeText_(payload.methodology, 2000);
  const githubUrl = validateSafeUrl_(payload.githubUrl, ['github.com']);
  const submitForApproval = Boolean(payload.submitForApproval);

  if (!title || !domain || !problem || !objectives) {
    throw new Error('Project title, domain, problem statement, and objectives are mandatory.');
  }

  const existing = findOneRecord_(PORTAL_CONFIG.SHEETS.PROJECT_MASTER, function (p) {
    return String(p.Student_ID) === String(ctx.studentId);
  });

  const now = new Date().toISOString();
  if (existing) {
    // Preserve guide Approved status unless student explicitly resubmits after Revision required
    var nextStatus = existing.Approval_Status;
    if (submitForApproval && existing.Approval_Status !== PORTAL_CONFIG.PROPOSAL_STATUS.APPROVED) {
      nextStatus = PORTAL_CONFIG.PROPOSAL_STATUS.SUBMITTED;
    }

    const updated = updateRecordByKey_(PORTAL_CONFIG.SHEETS.PROJECT_MASTER, 'Project_ID', existing.Project_ID, {
      Project_Title: title,
      Domain: domain,
      Problem_Statement: problem,
      Objectives: objectives,
      Scope: scope,
      Methodology: methodology,
      Tech_Stack: techStack,
      Existing_System: existingSystem,
      Proposed_Solution: proposedSolution,
      GitHub_URL: githubUrl,
      Approval_Status: nextStatus,
      Updated_At: now,
    });
    recordAudit_(ctx.email, 'UPDATE_PROPOSAL', 'Project_Master', existing.Project_ID, 'Updated proposal (' + nextStatus + ')');
    return updated;
  }

  const newProject = {
    Project_ID: generateId_('PRJ'),
    Student_ID: ctx.studentId,
    Project_Title: title,
    Domain: domain,
    Problem_Statement: problem,
    Objectives: objectives,
    Scope: scope,
    Methodology: methodology,
    Tech_Stack: techStack,
    Approval_Status: submitForApproval ? PORTAL_CONFIG.PROPOSAL_STATUS.SUBMITTED : PORTAL_CONFIG.PROPOSAL_STATUS.DRAFT,
    Existing_System: existingSystem,
    Proposed_Solution: proposedSolution,
    GitHub_URL: githubUrl,
    Verified_Progress_Pct: 0,
    Demo_Ready: 'false',
    Updated_At: now,
  };
  appendRecord_(PORTAL_CONFIG.SHEETS.PROJECT_MASTER, newProject);
  recordAudit_(ctx.email, 'CREATE_PROPOSAL', 'Project_Master', newProject.Project_ID, 'Registered project: ' + title);
  return newProject;
}

function submitWeeklyProgress(payload) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.STUDENT]);
  if (!payload) throw new Error('Weekly progress data is required.');

  const weekNo = Number(payload.weekNo);
  if (!weekNo || weekNo < 1 || weekNo > 20) {
    throw new Error('Week number must be between 1 and 20.');
  }
  const reportingDate = sanitizeText_(payload.reportingDate, 20) || Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  const stage = sanitizeText_(payload.stage, 120);
  const workCompleted = sanitizeText_(payload.workCompleted, 3000);
  const modulesCompleted = sanitizeText_(payload.modulesCompleted, 1000);
  const evidenceRef = sanitizeText_(payload.evidenceReference, 500);
  const challenges = sanitizeText_(payload.challenges, 1500);
  const resolution = sanitizeText_(payload.resolution, 1500);
  const nextPlan = sanitizeText_(payload.nextPlan, 1500);
  const githubUrl = validateSafeUrl_(payload.githubUrl, ['github.com']);
  const aiToolsUsed = sanitizeText_(payload.aiToolsUsed, 1000) || 'None';
  const proposedPct = Number(payload.studentProposedPct);
  const declarationAccepted = Boolean(payload.declarationAccepted);

  if (!stage || !workCompleted || !nextPlan) {
    throw new Error('Stage, work completed, and next week plan are required.');
  }
  if (isNaN(proposedPct) || proposedPct < 0 || proposedPct > 100) {
    throw new Error('Proposed completion percentage must be between 0 and 100.');
  }
  if (!declarationAccepted) {
    throw new Error('You must confirm the accuracy declaration before submitting weekly progress.');
  }

  const submissionToken = sanitizeText_(payload.submissionToken, 80).replace(/[^a-zA-Z0-9_-]/g, '');
  const cache = submissionToken ? CacheService.getScriptCache() : null;
  const cacheKey = submissionToken ? 'wk_prog_' + String(ctx.studentId) + '_' + submissionToken : '';

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  var updateRecord;
  try {
    if (cache && cacheKey) {
      const cachedJson = cache.get(cacheKey);
      if (cachedJson) {
        const cachedRecord = JSON.parse(cachedJson);
        cachedRecord._duplicatePrevented = true;
        return cachedRecord;
      }
    }

    // Append-only: never overwrite previous weekly submissions (Section 5.1 DATA-01)
    updateRecord = {
      Update_ID: generateId_('UPD'),
      Student_ID: ctx.studentId,
      Week_No: weekNo,
      Reporting_Date: reportingDate,
      Stage: stage,
      Work_Completed: workCompleted,
      Challenges: challenges,
      Resolution: resolution,
      Next_Plan: nextPlan,
      GitHub_URL: githubUrl,
      Evidence_Reference: evidenceRef,
      Submitted_At: new Date().toISOString(),
      Modules_Completed: modulesCompleted,
      AI_Tools_Used: aiToolsUsed,
      Student_Proposed_Pct: proposedPct,
      Declaration_Accepted: 'true',
    };
    appendRecord_(PORTAL_CONFIG.SHEETS.PROGRESS_UPDATES, updateRecord);

    if (cache && cacheKey) {
      try {
        cache.put(cacheKey, JSON.stringify(updateRecord), 600);
      } catch (cacheErr) {
        Logger.log('Submission dedup cache skipped: ' + cacheErr);
      }
    }
  } finally {
    lock.releaseLock();
  }

  // Sync latest GitHub URL on Project_Master if provided
  if (githubUrl) {
    const project = findOneRecord_(PORTAL_CONFIG.SHEETS.PROJECT_MASTER, function (p) {
      return String(p.Student_ID) === String(ctx.studentId);
    });
    if (project) {
      updateRecordByKey_(PORTAL_CONFIG.SHEETS.PROJECT_MASTER, 'Project_ID', project.Project_ID, {
        GitHub_URL: githubUrl,
        Updated_At: new Date().toISOString(),
      });
    }
  }

  recordAudit_(ctx.email, 'SUBMIT_WEEKLY_PROGRESS', 'Progress_Updates', updateRecord.Update_ID, 'Submitted Week ' + weekNo + ' (' + proposedPct + '%)');

  const guide = getAllottedFacultyForStudent_(ctx.studentId);
  notifyGuideOnStudentSubmission_(ctx.studentProfile, guide, updateRecord);

  return updateRecord;
}

function submitStudentMilestone(payload) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.STUDENT]);
  const milestoneId = sanitizeText_(payload && payload.milestoneId, 30);
  const evidenceReference = sanitizeText_(payload && payload.evidenceReference, 500);
  if (!milestoneId || !evidenceReference) {
    throw new Error('Milestone and evidence reference are required.');
  }

  const msMaster = findOneRecord_(PORTAL_CONFIG.SHEETS.MILESTONE_MASTER, function (m) {
    return String(m.Milestone_ID) === milestoneId;
  });
  if (!msMaster) {
    throw new Error('Milestone definition not found.');
  }

  const existing = findOneRecord_(PORTAL_CONFIG.SHEETS.STUDENT_MILESTONE, function (sm) {
    return String(sm.Student_ID) === String(ctx.studentId) && String(sm.Milestone_ID) === milestoneId;
  });

  const now = new Date().toISOString();
  if (existing) {
    if (String(existing.Guide_Decision) === PORTAL_CONFIG.MILESTONE_STATUS.APPROVED) {
      throw new Error('This milestone is already approved by your guide.');
    }
    const updated = updateRecordByKey_(PORTAL_CONFIG.SHEETS.STUDENT_MILESTONE, 'Student_Milestone_ID', existing.Student_Milestone_ID, {
      Submitted_At: now,
      Evidence_Reference: evidenceReference,
      Status: PORTAL_CONFIG.MILESTONE_STATUS.SUBMITTED,
      Guide_Decision: 'Pending',
    });
    recordAudit_(ctx.email, 'RESUBMIT_MILESTONE', 'Student_Milestone', existing.Student_Milestone_ID, 'Resubmitted ' + milestoneId);
    return updated;
  }

  const row = {
    Student_Milestone_ID: generateId_('SMS'),
    Student_ID: ctx.studentId,
    Milestone_ID: milestoneId,
    Submitted_At: now,
    Evidence_Reference: evidenceReference,
    Status: PORTAL_CONFIG.MILESTONE_STATUS.SUBMITTED,
    Guide_Decision: 'Pending',
    Guide_Remarks: '',
    Decided_At: '',
  };
  appendRecord_(PORTAL_CONFIG.SHEETS.STUDENT_MILESTONE, row);
  recordAudit_(ctx.email, 'SUBMIT_MILESTONE', 'Student_Milestone', row.Student_Milestone_ID, 'Submitted ' + milestoneId);
  return row;
}

function uploadStudentDocument(payload) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.STUDENT]);
  const docType = sanitizeText_(payload && payload.documentType, 60) || 'Project Report';
  const allowedDocTypes = ['Project Report', 'SRS', 'Diagrams', 'Test Report', 'Screenshots', 'PPTX'];
  if (allowedDocTypes.indexOf(docType) === -1) {
    throw new Error('Invalid document category.');
  }

  const saved = savePrivateDriveFile_(ctx.studentId, docType, payload.fileName, payload.mimeType, payload.base64Data);
  const existingSameType = findRecords_(PORTAL_CONFIG.SHEETS.DOCUMENT_MASTER, function (d) {
    return String(d.Student_ID) === String(ctx.studentId) && String(d.Document_Type) === docType;
  });

  const docRow = {
    Document_ID: generateId_('DOC'),
    Student_ID: ctx.studentId,
    Document_Type: docType,
    Drive_File_ID: saved.driveFileId,
    File_Name: saved.safeFileName,
    Version_No: existingSameType.length + 1,
    Submitted_At: new Date().toISOString(),
    Visibility: 'Student, Guide, HoD, Dean',
  };
  appendRecord_(PORTAL_CONFIG.SHEETS.DOCUMENT_MASTER, docRow);
  recordAudit_(ctx.email, 'UPLOAD_DOCUMENT', 'Document_Master', docRow.Document_ID, 'Uploaded ' + docType + ' v' + docRow.Version_No);
  return docRow;
}

function savePresentationSubmission(payload) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.STUDENT]);
  if (!payload) throw new Error('Presentation payload is required.');

  const canvaUrl = validateSafeUrl_(payload.canvaUrl, ['canva.com', 'canva.link']);
  const demoUrl = validateSafeUrl_(payload.demoUrl, []);
  const videoUrl = validateSafeUrl_(payload.videoUrl, []);

  var pptDriveFileId = '';
  if (payload.pptFileName && payload.pptBase64Data) {
    const ext = String(payload.pptFileName).split('.').pop().toLowerCase();
    if (ext !== 'ppt' && ext !== 'pptx') {
      throw new Error('Presentation upload must be .ppt or .pptx.');
    }
    const saved = savePrivateDriveFile_(ctx.studentId, 'PPTX', payload.pptFileName, payload.pptMimeType, payload.pptBase64Data);
    pptDriveFileId = saved.driveFileId;

    const existingPptDocs = findRecords_(PORTAL_CONFIG.SHEETS.DOCUMENT_MASTER, function (d) {
      return String(d.Student_ID) === String(ctx.studentId) && String(d.Document_Type) === 'PPTX';
    });
    appendRecord_(PORTAL_CONFIG.SHEETS.DOCUMENT_MASTER, {
      Document_ID: generateId_('DOC'),
      Student_ID: ctx.studentId,
      Document_Type: 'PPTX',
      Drive_File_ID: pptDriveFileId,
      File_Name: saved.safeFileName,
      Version_No: existingPptDocs.length + 1,
      Submitted_At: new Date().toISOString(),
      Visibility: 'Student, Guide, HoD, Dean',
    });
  }

  const existingPres = findRecords_(PORTAL_CONFIG.SHEETS.PRESENTATION_MASTER, function (p) {
    return String(p.Student_ID) === String(ctx.studentId);
  }).sort(function (a, b) {
    return Number(b.Version_No) - Number(a.Version_No);
  });

  const latestPrev = existingPres.length > 0 ? existingPres[0] : null;
  if (!canvaUrl && !pptDriveFileId && !(latestPrev && latestPrev.PPT_Drive_File_ID)) {
    throw new Error('Provide a valid Canva presentation URL or upload a PPT/PPTX file.');
  }

  const presRow = {
    Presentation_ID: generateId_('PRS'),
    Student_ID: ctx.studentId,
    Canva_URL: canvaUrl || (latestPrev ? latestPrev.Canva_URL : ''),
    PPT_Drive_File_ID: pptDriveFileId || (latestPrev ? latestPrev.PPT_Drive_File_ID : ''),
    Version_No: existingPres.length + 1,
    Updated_At: new Date().toISOString(),
    Demo_URL: demoUrl || (latestPrev ? latestPrev.Demo_URL : ''),
    Video_URL: videoUrl || (latestPrev ? latestPrev.Video_URL : ''),
  };
  appendRecord_(PORTAL_CONFIG.SHEETS.PRESENTATION_MASTER, presRow);
  recordAudit_(ctx.email, 'SAVE_PRESENTATION', 'Presentation_Master', presRow.Presentation_ID, 'Saved presentation v' + presRow.Version_No);
  return presRow;
}

function generateOwnReviewPdf(reviewIdOpt) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.STUDENT]);
  return generateReviewPdfSnapshot_(ctx, ctx.studentId, reviewIdOpt || null);
}

function generateOwnWeeklyProgressPdf(updateIdOpt) {
  const ctx = requireAuth_([PORTAL_CONFIG.ROLES.STUDENT]);
  return generateWeeklyProgressPdfReport_(ctx, ctx.studentId, updateIdOpt || null);
}

