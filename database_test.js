function testDatabaseConnection() {
  try {
    const db = getMasterSpreadsheet_();

    const sheetNames = db.getSheets().map(sheet => sheet.getName());

    Logger.log("Database connection: SUCCESS");
    Logger.log("Spreadsheet: " + db.getName());
    Logger.log("Number of tabs: " + sheetNames.length);
    Logger.log("Tabs: " + sheetNames.join(", "));

    return "Database connection successful!";
  } catch (error) {
    Logger.log("Database connection: FAILED");
    Logger.log(error.message);

    throw error;
  }
}

function testUserMasterRead() {
  try {
    const records = getAllRecords_('User_Master');

    Logger.log('User_Master read: SUCCESS');
    Logger.log('Number of records: ' + records.length);

    records.forEach((record, index) => {
      Logger.log(
        'Record ' + (index + 1) +
        ': ' + JSON.stringify(record)
      );
    });

  } catch (error) {
    Logger.log('User_Master read: FAILED');
    Logger.log(error.message);
    throw error;
  }
}


function testStudentMasterRead() {
  try {
    const records = getAllRecords_('Student_Master');

    Logger.log('Student_Master read: SUCCESS');
    Logger.log('Number of records: ' + records.length);

  } catch (error) {
    Logger.log('Student_Master read: FAILED');
    Logger.log(error.message);
    throw error;
  }
}

function testFacultyMasterRead() {
  try {
    const records = getAllRecords_('Faculty_Master');

    Logger.log('Faculty_Master read: SUCCESS');
    Logger.log('Number of records: ' + records.length);

  } catch (error) {
    Logger.log('Faculty_Master read: FAILED');
    Logger.log(error.message);
    throw error;
  }
}

function testGuideAllotmentRead() {
  try {
    const records = getAllRecords_('Guide_Allotment');

    Logger.log('Guide_Allotment read: SUCCESS');
    Logger.log('Number of records: ' + records.length);

  } catch (error) {
    Logger.log('Guide_Allotment read: FAILED');
    Logger.log(error.message);
    throw error;
  }
}

function testProjectMasterRead() {
  try {
    const records = getAllRecords_('Project_Master');

    Logger.log('Project_Master read: SUCCESS');
    Logger.log('Number of records: ' + records.length);

  } catch (error) {
    Logger.log('Project_Master read: FAILED');
    Logger.log(error.message);
    throw error;
  }
}

function testDatabaseWriteAndRead() {
  const sheet = getSheet_('Database_Test');

  const testId = 'TEST-001';
  const testName = 'Connection Check';

  sheet.appendRow([testId, testName]);

  const lastRow = sheet.getLastRow();
  const savedData = sheet.getRange(lastRow, 1, 1, 2).getValues()[0];

  Logger.log('Write successful: ' + (savedData[0] === testId));
  Logger.log('Read successful: ' + (savedData[1] === testName));
}