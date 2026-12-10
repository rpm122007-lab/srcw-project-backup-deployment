/**
 * SRCW Final-Year Project Monitoring Portal
 * One-Time Workspace Provisioner & Synthetic Sample Data Seeder
 *
 * Run provisionPortalWorkspace() ONCE from the Apps Script editor
 * under your @srcw.ac.in owner account to automatically create:
 * 1. Private Master Google Sheet with all required tabs & Section 10 milestones
 * 2. Controlled Private Drive Folders
 * 3. Fixed A4 Google Docs Review Report Template (Section 9)
 * 4. Script Properties linking all resource IDs
 */

function provisionPortalWorkspace() {
  const ownerEmail = normalizeEmail_(Session.getActiveUser().getEmail()) || normalizeEmail_(Session.getEffectiveUser().getEmail());
  const props = PropertiesService.getScriptProperties();

  // 1. Create or reuse Master Spreadsheet
  var sheetId = props.getProperty('MASTER_SHEET_ID');
  var ss;
  if (sheetId) {
    ss = SpreadsheetApp.openById(sheetId);
  } else {
    ss = SpreadsheetApp.create('SRCW_FinalYear_Project_Portal_DB');
    sheetId = ss.getId();
    props.setProperty('MASTER_SHEET_ID', sheetId);
    try {
      DriveApp.getFileById(sheetId).setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    } catch (e) {
      Logger.log(e);
    }
  }

  // Ensure all required tabs exist with exact headers
  Object.keys(SHEET_HEADERS).forEach(function (tabName) {
    var sheet = ss.getSheetByName(tabName);
    if (!sheet) {
      sheet = ss.insertSheet(tabName);
    }
    var headers = SHEET_HEADERS[tabName];
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    }
  });

  // Remove default "Sheet1" if empty
  var defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1 && defaultSheet.getLastRow() <= 1) {
    ss.deleteSheet(defaultSheet);
  }

  // Populate Department_Master & Milestone_Master if empty
  var deptSheet = ss.getSheetByName(PORTAL_CONFIG.SHEETS.DEPARTMENT_MASTER);
  if (deptSheet.getLastRow() < 2) {
    deptSheet.appendRow([PORTAL_CONFIG.DEPARTMENT_DEFAULT_ID, PORTAL_CONFIG.DEPARTMENT_DEFAULT_NAME, 'Active']);
  }

  var msSheet = ss.getSheetByName(PORTAL_CONFIG.SHEETS.MILESTONE_MASTER);
  if (msSheet.getLastRow() < 2) {
    msSheet.getRange(2, 1, DEFAULT_MILESTONES.length, 6).setValues(DEFAULT_MILESTONES);
  }

  // Register deploying owner as Administrator if User_Master is empty
  var userSheet = ss.getSheetByName(PORTAL_CONFIG.SHEETS.USER_MASTER);
  if (userSheet.getLastRow() < 2 && ownerEmail) {
    userSheet.appendRow(['USR-ADMIN-001', ownerEmail, 'Portal Administrator', PORTAL_CONFIG.ROLES.ADMIN, PORTAL_CONFIG.DEPARTMENT_DEFAULT_ID, 'Active']);
  }

  // 2. Create Controlled Private Drive Folder Hierarchy
  var rootId = props.getProperty('FOLDER_ROOT_ID');
  var rootFolder;
  if (rootId) {
    rootFolder = DriveApp.getFolderById(rootId);
  } else {
    rootFolder = DriveApp.createFolder('SRCW_Project_Portal_Private_Storage');
    rootFolder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
    rootId = rootFolder.getId();
    props.setProperty('FOLDER_ROOT_ID', rootId);
  }

  var folderSpecs = [
    ['FOLDER_REPORTS_ID', '01_Reports_SRS_Diagrams'],
    ['FOLDER_PRESENTATIONS_ID', '02_Presentations_PPTX'],
    ['FOLDER_EVIDENCE_ID', '03_Evidence_Screenshots'],
    ['FOLDER_REVIEW_PDFS_ID', '04_Generated_Review_PDFs'],
    ['FOLDER_BACKUPS_ID', '05_Database_Backups'],
  ];

  folderSpecs.forEach(function (spec) {
    var existingId = props.getProperty(spec[0]);
    if (!existingId) {
      var sub = rootFolder.createFolder(spec[1]);
      sub.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
      props.setProperty(spec[0], sub.getId());
    }
  });

  // 3. Create Fixed Approved A4 Google Docs Template (Section 9)
  var templateId = props.getProperty('REVIEW_PDF_TEMPLATE_ID');
  if (!templateId) {
    templateId = createA4ReviewTemplate_(rootFolder);
    props.setProperty('REVIEW_PDF_TEMPLATE_ID', templateId);
  }

  recordAudit_(ownerEmail || 'SYSTEM', 'PROVISION_WORKSPACE', 'System', sheetId, 'Provisioned Master DB, Drive folders, and A4 PDF template');

  Logger.log('Provisioning complete:');
  Logger.log(JSON.stringify(props.getProperties(), null, 2));
  return props.getProperties();
}

function createA4ReviewTemplate_(parentFolder) {
  const doc = DocumentApp.create('SRCW_Review_Report_A4_Template');
  const file = DriveApp.getFileById(doc.getId());
  file.moveTo(parentFolder);
  file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);

  const body = doc.getBody();
  // Set A4 Page Size (595.28 x 841.89 pt) with 42pt margins
  body.setPageWidth(595.28);
  body.setPageHeight(841.89);
  body.setMarginTop(42);
  body.setMarginBottom(42);
  body.setMarginLeft(44);
  body.setMarginRight(44);

  body.clear();

  const headerPara = body.appendParagraph('{{INSTITUTION}} — {{DEPARTMENT}}');
  headerPara.setHeading(DocumentApp.ParagraphHeading.HEADING2);
  const subHeader = body.appendParagraph('PROJECT REVIEW REPORT ({{ACADEMIC_YEAR}})');
  subHeader.setHeading(DocumentApp.ParagraphHeading.HEADING3);

  body.appendParagraph('Report ID: {{REPORT_ID}}    |    Generated: {{GENERATED_AT}}');
  body.appendHorizontalRule();

  const addSection = function (title, rows) {
    var h = body.appendParagraph(title);
    h.setHeading(DocumentApp.ParagraphHeading.HEADING4);
    var tbl = body.appendTable(rows);
    tbl.setBorderColor('#CBD5E1');
    tbl.setBorderWidth(1);
    return tbl;
  };

  addSection('1. Student & Guide Details', [
    ['Student Name', '{{STUDENT_NAME}}', 'Register No', '{{REGISTER_NO}}'],
    ['College Email', '{{STUDENT_EMAIL}}', 'Assigned Guide', '{{GUIDE_NAME}}'],
  ]);

  addSection('2. Project Details', [
    ['Project ID', '{{PROJECT_ID}}', 'Domain', '{{DOMAIN}}'],
    ['Project Title', '{{PROJECT_TITLE}}', 'Verified Progress', '{{VERIFIED_PROGRESS}}'],
    ['Objectives', '{{OBJECTIVES}}', '', ''],
  ]);

  addSection('3. Review Details & Previous Review', [
    ['Review No', '{{REVIEW_NO}}', 'Review Date', '{{REVIEW_DATE}}'],
    ['Previous Remarks', '{{PREV_REVIEW_REMARKS}}', 'Pending Actions', '{{PREV_ACTION_ITEMS}}'],
  ]);

  addSection('4. Current Progress & Technical Evidence', [
    ['Completed Milestones', '{{MILESTONES_COMPLETED}}'],
    ['Work Completed', '{{WORK_COMPLETED}}'],
    ['Challenges & Next Plan', 'Challenges: {{CHALLENGES}} | Next Plan: {{NEXT_PLAN}}'],
    ['Repository & Links', 'GitHub: {{GITHUB_URL}} | Canva: {{CANVA_URL}} | Demo: {{DEMO_URL}}'],
    ['File References', '{{FILE_REFERENCES}}'],
  ]);

  addSection('5. Guide Evaluation', [
    ['Decision Status', '{{GUIDE_DECISION}}', 'Next Review Date', '{{NEXT_REVIEW_DATE}}'],
    ['Guide Remarks', '{{GUIDE_REMARKS}}', 'Corrections / Action Items', '{{GUIDE_CORRECTIONS}}'],
  ]);

  addSection('6. Signatures', [
    ['Student Signature & Date', '__________________________', 'Faculty Guide Signature & Date', '__________________________'],
    ['Department Verification', '{{HOD_SIGNOFF}}', '', ''],
  ]);

  doc.saveAndClose();
  return doc.getId();
}

/**
 * Seeds synthetic sample data for development & acceptance testing ONLY (Section 12.4).
 * Never uses real student or faculty PII.
 */
function seedSyntheticSampleData() {
  const actor = normalizeEmail_(Session.getActiveUser().getEmail()) || 'admin@srcw.ac.in';
  const studentsSheet = getSheet_(PORTAL_CONFIG.SHEETS.STUDENT_MASTER);
  if (studentsSheet.getLastRow() > 1) {
    throw new Error('Sample data or live records already exist in Student_Master. Clear synthetic data first if re-seeding.');
  }

  const syntheticUsers = [
    ['USR-STU-01', 'student.sample01@srcw.ac.in', 'Sample Student One', 'Student', 'DEPT-CS', 'Active'],
    ['USR-STU-02', 'student.sample02@srcw.ac.in', 'Sample Student Two', 'Student', 'DEPT-CS', 'Active'],
    ['USR-STU-03', 'student.inactive@srcw.ac.in', 'Inactive Sample Student', 'Student', 'DEPT-CS', 'Inactive'],
    ['USR-FAC-01', 'guide.sample01@srcw.ac.in', 'Dr. Sample Guide One', 'Faculty Guide', 'DEPT-CS', 'Active'],
    ['USR-FAC-02', 'guide.sample02@srcw.ac.in', 'Prof. Sample Guide Two', 'Faculty Guide', 'DEPT-CS', 'Active'],
    ['USR-HOD-01', 'hod.cs.sample@srcw.ac.in', 'Sample HoD CS', 'HoD', 'DEPT-CS', 'Active'],
    ['USR-DEAN-01', 'dean.sample@srcw.ac.in', 'Sample Dean Academics', 'Dean', 'DEPT-CS', 'Active'],
  ];
  syntheticUsers.forEach(function (r) {
    getSheet_(PORTAL_CONFIG.SHEETS.USER_MASTER).appendRow(r);
  });

  const syntheticStudents = [
    ['STU-001', '24BCS001', 'Sample Student One', 'student.sample01@srcw.ac.in', 'B.Sc. Computer Science', 'III Year', 'A', 'Active'],
    ['STU-002', '24BCS002', 'Sample Student Two', 'student.sample02@srcw.ac.in', 'B.Sc. Computer Science', 'III Year', 'A', 'Active'],
    ['STU-003', '24BCS003', 'Inactive Sample Student', 'student.inactive@srcw.ac.in', 'B.Sc. Computer Science', 'III Year', 'B', 'Inactive'],
  ];
  syntheticStudents.forEach(function (r) {
    studentsSheet.appendRow(r);
  });

  const syntheticFaculty = [
    ['FAC-001', 'Dr. Sample Guide One', 'guide.sample01@srcw.ac.in', 'Associate Professor', 'DEPT-CS', 'Active'],
    ['FAC-002', 'Prof. Sample Guide Two', 'guide.sample02@srcw.ac.in', 'Assistant Professor', 'DEPT-CS', 'Active'],
    ['FAC-003', 'Sample HoD CS', 'hod.cs.sample@srcw.ac.in', 'Head of Department', 'DEPT-CS', 'Active'],
  ];
  syntheticFaculty.forEach(function (r) {
    getSheet_(PORTAL_CONFIG.SHEETS.FACULTY_MASTER).appendRow(r);
  });

  const syntheticAllotments = [
    ['ALT-001', 'STU-001', 'FAC-001', '2026-12-05', 'Active'],
    ['ALT-002', 'STU-002', 'FAC-002', '2026-12-05', 'Active'],
  ];
  syntheticAllotments.forEach(function (r) {
    getSheet_(PORTAL_CONFIG.SHEETS.GUIDE_ALLOTMENT).appendRow(r);
  });

  recordAudit_(actor, 'SEED_SYNTHETIC_DATA', 'System', 'ALL', 'Seeded synthetic test accounts and allotments');
  return { seededUsers: syntheticUsers.length, seededStudents: syntheticStudents.length };
}
