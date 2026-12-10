/**
 * SRCW Final-Year Project Monitoring Portal
 * Central Configuration, Controlled Enums & Academic Calendar Constants
 */

const PORTAL_CONFIG = {
  INSTITUTION: 'SRCW',
  DEPARTMENT_DEFAULT_ID: 'DEPT-CS',
  DEPARTMENT_DEFAULT_NAME: 'Department of B.Sc. Computer Science',
  ACADEMIC_YEAR: '2026-2027',
  SEMESTER: 'Sixth Semester',
  ALLOWED_DOMAIN: 'srcw.ac.in',
  COMPLETION_DEADLINE: '2027-02-28',
  FEATURE_FREEZE_DATE: '2027-02-20',
  FINAL_DEMO_DATE: '2027-03-01',

  // File constraints (Section 4.2 & Section 8.3)
  MAX_UPLOAD_BYTES: 15 * 1024 * 1024, // 15 MB per file
  ALLOWED_EXTENSIONS: ['pdf', 'docx', 'pptx', 'ppt', 'png', 'jpg', 'jpeg'],
  ALLOWED_MIME_TYPES: [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-powerpoint',
    'image/png',
    'image/jpeg',
  ],

  // Sheet Names (Exact 14 tables from Section 5 + Config_Settings)
  SHEETS: {
    DEPARTMENT_MASTER: 'Department_Master',
    USER_MASTER: 'User_Master',
    STUDENT_MASTER: 'Student_Master',
    FACULTY_MASTER: 'Faculty_Master',
    GUIDE_ALLOTMENT: 'Guide_Allotment',
    PROJECT_MASTER: 'Project_Master',
    MILESTONE_MASTER: 'Milestone_Master',
    STUDENT_MILESTONE: 'Student_Milestone',
    PROGRESS_UPDATES: 'Progress_Updates',
    REVIEW_MASTER: 'Review_Master',
    DOCUMENT_MASTER: 'Document_Master',
    PRESENTATION_MASTER: 'Presentation_Master',
    NOTIFICATION_LOG: 'Notification_Log',
    AUDIT_LOG: 'Audit_Log',
    CONFIG_SETTINGS: 'Config_Settings',
  },

  ROLES: {
    STUDENT: 'Student',
    GUIDE: 'Faculty Guide',
    HOD: 'HoD',
    DEAN: 'Dean',
    ADMIN: 'Administrator',
  },

  ACTIVE_STATUS: {
    ACTIVE: 'Active',
    INACTIVE: 'Inactive',
  },

  PROPOSAL_STATUS: {
    DRAFT: 'Draft',
    SUBMITTED: 'Submitted',
    APPROVED: 'Approved',
    REVISION_REQUIRED: 'Revision required',
  },

  REVIEW_STATUS: {
    PENDING: 'Pending',
    SUBMITTED: 'Submitted by student',
    REVIEWED: 'Reviewed',
    REVISION_REQUIRED: 'Revision required',
    APPROVED: 'Approved',
    NOT_READY: 'Not ready / absent',
  },

  MILESTONE_STATUS: {
    NOT_STARTED: 'Not started',
    SUBMITTED: 'Submitted',
    APPROVED: 'Approved',
    REVISION_REQUIRED: 'Revision required',
  },

  DEFAULT_THRESHOLDS: {
    ON_TRACK_MIN_VARIANCE: -5,
    ATTENTION_MIN_VARIANCE: -15,
  },
};

// Section 5 Exact Column Definitions
const SHEET_HEADERS = {
  Department_Master: ['Department_ID', 'Department_Name', 'Active_Status'],
  User_Master: ['User_ID', 'College_Email', 'Display_Name', 'Role', 'Department_ID', 'Active_Status'],
  Student_Master: ['Student_ID', 'Register_No', 'Student_Name', 'College_Email', 'Programme', 'Year', 'Section', 'Active_Status'],
  Faculty_Master: ['Faculty_ID', 'Faculty_Name', 'College_Email', 'Designation', 'Department_ID', 'Active_Status'],
  Guide_Allotment: ['Allotment_ID', 'Student_ID', 'Faculty_ID', 'Allotment_Date', 'Active_Status'],
  Project_Master: [
    'Project_ID',
    'Student_ID',
    'Project_Title',
    'Domain',
    'Problem_Statement',
    'Objectives',
    'Scope',
    'Methodology',
    'Tech_Stack',
    'Approval_Status',
    'Existing_System',
    'Proposed_Solution',
    'GitHub_URL',
    'Verified_Progress_Pct',
    'Demo_Ready',
    'Updated_At',
  ],
  Milestone_Master: ['Milestone_ID', 'Milestone_Name', 'Description', 'Due_Date', 'Required_Evidence', 'Sequence_No'],
  Student_Milestone: ['Student_Milestone_ID', 'Student_ID', 'Milestone_ID', 'Submitted_At', 'Evidence_Reference', 'Status', 'Guide_Decision', 'Guide_Remarks', 'Decided_At'],
  Progress_Updates: [
    'Update_ID',
    'Student_ID',
    'Week_No',
    'Reporting_Date',
    'Stage',
    'Work_Completed',
    'Challenges',
    'Resolution',
    'Next_Plan',
    'GitHub_URL',
    'Evidence_Reference',
    'Submitted_At',
    'Modules_Completed',
    'AI_Tools_Used',
    'Student_Proposed_Pct',
    'Declaration_Accepted',
  ],
  Review_Master: [
    'Review_ID',
    'Student_ID',
    'Review_No',
    'Review_Date',
    'Status',
    'Guide_Remarks',
    'Strengths',
    'Corrections',
    'Next_Action',
    'Next_Review_Date',
    'Reviewed_By',
    'Reviewed_At',
    'Technical_Understanding',
    'Verified_Progress_Pct',
    'Snapshot_Report_ID',
    'Snapshot_PDF_File_ID',
  ],
  Document_Master: ['Document_ID', 'Student_ID', 'Document_Type', 'Drive_File_ID', 'File_Name', 'Version_No', 'Submitted_At', 'Visibility'],
  Presentation_Master: ['Presentation_ID', 'Student_ID', 'Canva_URL', 'PPT_Drive_File_ID', 'Version_No', 'Updated_At', 'Demo_URL', 'Video_URL'],
  Notification_Log: ['Notification_ID', 'Recipient_Email', 'Type', 'Related_Record_ID', 'Sent_At', 'Delivery_Status', 'Error_Details', 'Reporting_Period'],
  Audit_Log: ['Audit_ID', 'Actor_Email', 'Action', 'Entity_Type', 'Entity_ID', 'Timestamp', 'Summary'],
  Config_Settings: ['Setting_Key', 'Setting_Value', 'Updated_By', 'Updated_At'],
};

// Section 10: Proposed Department Milestones (12 deliverables)
const DEFAULT_MILESTONES = [
  ['MS-01', 'Topic & Guide Discussion', 'Project title, domain and guide discussion.', '2026-12-12', 'Topic summary & guide confirmation', 1],
  ['MS-02', 'Initial Literature Survey', 'Initial literature survey and existing-system study.', '2026-12-19', 'Literature review summary', 2],
  ['MS-03', 'Proposal Approval', 'Problem statement, objectives and proposal approval.', '2026-12-24', 'Completed proposal form & guide approval', 3],
  ['MS-04', 'Literature Survey Completion', 'Literature survey completion.', '2027-01-19', 'Complete literature report', 4],
  ['MS-05', 'Requirement Analysis / SRS', 'Requirement analysis / SRS.', '2027-01-23', 'SRS document (PDF/DOCX)', 5],
  ['MS-06', 'System Design & Prototype', 'System design, prototype and initial GitHub repository.', '2027-01-30', 'Diagrams, UI prototype & GitHub URL', 6],
  ['MS-07', 'Development Phase I', 'Development Phase I – core modules.', '2027-02-07', 'Core module commits & screenshots', 7],
  ['MS-08', 'Integrated Working Application', 'Integrated working application.', '2027-02-14', 'Working demo link / video & commits', 8],
  ['MS-09', 'Testing & Debugging Report', 'Testing and debugging report.', '2027-02-20', 'Test report document & evidence', 9],
  ['MS-10', 'Final Internal Review', 'Final internal review and documentation completion.', '2027-02-26', 'Final Review PDF & draft report', 10],
  ['MS-11', 'Final Deliverables Ready', 'Final source code, report and presentation ready.', '2027-02-28', 'Final report, PPT/Canva, GitHub repo', 11],
  ['MS-12', 'Final Project Demonstration', 'Final project demonstration.', '2027-03-01', 'Demo readiness sign-off', 12],
];

// Section 24.3: Expected Cumulative Target Completion Checkpoints
const TARGET_PROGRESS_CHECKPOINTS = [
  { date: '2026-12-05', targetPct: 5, label: '05 Dec 2026', evidence: 'Topic/domain confirmed; guide discussion started' },
  { date: '2026-12-19', targetPct: 15, label: '19 Dec 2026', evidence: 'Proposal approved; problem statement and objectives' },
  { date: '2027-01-09', targetPct: 30, label: '09 Jan 2027', evidence: 'Literature review and requirements underway' },
  { date: '2027-01-23', targetPct: 45, label: '23 Jan 2027', evidence: 'SRS, design, database and UI prototype' },
  { date: '2027-02-06', targetPct: 65, label: '06 Feb 2027', evidence: 'Core modules developed; repository evidence' },
  { date: '2027-02-13', targetPct: 80, label: '13 Feb 2027', evidence: 'Integrated working application' },
  { date: '2027-02-20', targetPct: 92, label: '20 Feb 2027', evidence: 'Testing, debugging and documentation near completion' },
  { date: '2027-02-27', targetPct: 100, label: '27 Feb 2027', evidence: 'Final corrections and all deliverables ready' },
];

// Section 24: Weekly Saturday Review Calendar (13 weeks) & Section 24.1 Formal Reviews
const WEEKLY_REVIEW_CALENDAR = [
  { weekNo: 1, date: '2026-12-05', focus: 'Topic finalisation, literature survey, problem statement and proposal', formalReview: null },
  { weekNo: 2, date: '2026-12-12', focus: 'Topic finalisation, literature survey, problem statement and proposal', formalReview: null },
  { weekNo: 3, date: '2026-12-19', focus: 'Topic finalisation, literature survey, problem statement and proposal', formalReview: 'Review 1 (Proposal, problem statement, objectives, literature plan)' },
  { weekNo: 4, date: '2026-12-26', focus: 'SRS, requirements, use cases and system design', formalReview: null },
  { weekNo: 5, date: '2027-01-02', focus: 'SRS, requirements, use cases and system design', formalReview: null },
  { weekNo: 6, date: '2027-01-09', focus: 'SRS, requirements, use cases and system design', formalReview: null },
  { weekNo: 7, date: '2027-01-16', focus: 'Database, UI prototype, architecture and initial implementation', formalReview: null },
  { weekNo: 8, date: '2027-01-23', focus: 'Database, UI prototype, architecture and initial implementation', formalReview: 'Review 2 (SRS, system design, database, UI prototype, initial repo)' },
  { weekNo: 9, date: '2027-01-30', focus: 'Core module development and GitHub commits', formalReview: null },
  { weekNo: 10, date: '2027-02-06', focus: 'Core module development and GitHub commits', formalReview: null },
  { weekNo: 11, date: '2027-02-13', focus: 'Integration and working application', formalReview: null },
  { weekNo: 12, date: '2027-02-20', focus: 'Testing, debugging and evidence', formalReview: 'Review 3 (Working app, testing evidence, report, presentation readiness)' },
  { weekNo: 13, date: '2027-02-27', focus: 'Final corrections, report, PPT and demo readiness', formalReview: null },
];

function getScriptProp_(key, required) {
  const value = PropertiesService.getScriptProperties().getProperty(key);
  if (required && !value) {
    throw new Error('Missing Script Property "' + key + '". Run SetupProvisioner or configure Script Properties.');
  }
  return value || '';
}
