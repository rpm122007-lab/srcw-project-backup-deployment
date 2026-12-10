/**
 * SRCW Final-Year Project Monitoring Portal
 * Google Sheets Database Abstraction Layer (Private Master Spreadsheet)
 */

function getMasterSpreadsheet_() {
  const sheetId = getScriptProp_('MASTER_SHEET_ID', true);
  return SpreadsheetApp.openById(sheetId);
}

function getSheet_(sheetName) {
  const ss = getMasterSpreadsheet_();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    throw new Error('Required database sheet "' + sheetName + '" is missing.');
  }
  return sheet;
}

function generateId_(prefix) {
  const stamp = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyyMMdd');
  const rand = Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
  return prefix + '-' + stamp + '-' + rand;
}

function getAllRecords_(sheetName) {
  const sheet = getSheet_(sheetName);
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) {
    return [];
  }
  const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = values[0].map(function (h) {
    return String(h).trim();
  });

  const records = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var isBlank = row.every(function (cell) {
      return cell === '' || cell === null || cell === undefined;
    });
    if (isBlank) continue;

    var obj = { _rowNumber: r + 1 };
    for (var c = 0; c < headers.length; c++) {
      var val = row[c];
      if (val instanceof Date) {
        obj[headers[c]] = val.toISOString();
      } else {
        obj[headers[c]] = val === undefined || val === null ? '' : val;
      }
    }
    records.push(obj);
  }
  return records;
}

function findRecords_(sheetName, predicateFn) {
  return getAllRecords_(sheetName).filter(predicateFn);
}

function findOneRecord_(sheetName, predicateFn) {
  const all = getAllRecords_(sheetName);
  for (var i = 0; i < all.length; i++) {
    if (predicateFn(all[i])) return all[i];
  }
  return null;
}

function appendRecord_(sheetName, recordObj) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sheet = getSheet_(sheetName);
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) {
      return String(h).trim();
    });
    const rowValues = headers.map(function (h) {
      return recordObj[h] !== undefined && recordObj[h] !== null ? recordObj[h] : '';
    });
    sheet.appendRow(rowValues);
    return recordObj;
  } finally {
    lock.releaseLock();
  }
}

function updateRecordByKey_(sheetName, keyColumn, keyValue, updatesObj) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sheet = getSheet_(sheetName);
    const lastRow = sheet.getLastRow();
    const lastCol = sheet.getLastColumn();
    if (lastRow < 2) return null;

    const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    const headers = values[0].map(function (h) {
      return String(h).trim();
    });
    const keyIdx = headers.indexOf(keyColumn);
    if (keyIdx === -1) {
      throw new Error('Column "' + keyColumn + '" not found in sheet "' + sheetName + '".');
    }

    for (var r = 1; r < values.length; r++) {
      if (String(values[r][keyIdx]).trim() === String(keyValue).trim()) {
        var updated = {};
        for (var c = 0; c < headers.length; c++) {
          var colName = headers[c];
          if (Object.prototype.hasOwnProperty.call(updatesObj, colName)) {
            values[r][c] = updatesObj[colName];
          }
          updated[colName] = values[r][c] instanceof Date ? values[r][c].toISOString() : values[r][c];
        }
        sheet.getRange(r + 1, 1, 1, lastCol).setValues([values[r]]);
        return updated;
      }
    }
    return null;
  } finally {
    lock.releaseLock();
  }
}

function getSetting_(key, defaultValue) {
  const rec = findOneRecord_(PORTAL_CONFIG.SHEETS.CONFIG_SETTINGS, function (row) {
    return String(row.Setting_Key) === String(key);
  });
  return rec ? rec.Setting_Value : defaultValue;
}

function upsertSetting_(key, value, actorEmail) {
  const existing = findOneRecord_(PORTAL_CONFIG.SHEETS.CONFIG_SETTINGS, function (row) {
    return String(row.Setting_Key) === String(key);
  });
  const now = new Date().toISOString();
  if (existing) {
    return updateRecordByKey_(PORTAL_CONFIG.SHEETS.CONFIG_SETTINGS, 'Setting_Key', key, {
      Setting_Value: String(value),
      Updated_By: actorEmail,
      Updated_At: now,
    });
  }
  return appendRecord_(PORTAL_CONFIG.SHEETS.CONFIG_SETTINGS, {
    Setting_Key: String(key),
    Setting_Value: String(value),
    Updated_By: actorEmail,
    Updated_At: now,
  });
}

function getThresholds_() {
  const onTrack = Number(getSetting_('ON_TRACK_MIN_VARIANCE', PORTAL_CONFIG.DEFAULT_THRESHOLDS.ON_TRACK_MIN_VARIANCE));
  const attention = Number(getSetting_('ATTENTION_MIN_VARIANCE', PORTAL_CONFIG.DEFAULT_THRESHOLDS.ATTENTION_MIN_VARIANCE));
  return {
    onTrackMinVariance: isNaN(onTrack) ? -5 : onTrack,
    attentionMinVariance: isNaN(attention) ? -15 : attention,
  };
}
