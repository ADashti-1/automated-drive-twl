/**
 * Video Tracker - Google-native raw video inventory.
 * Enable the Advanced Google service named "Drive API" before first use.
 */

const CONFIG = Object.freeze({
  ROOT_FOLDER_NAME: 'TWL-OS',
  VIDEOGRAPHER_FOLDER_NAME: 'RawVideos(AD)',
  TRACKING_SHEET_NAME: 'Video Tracking',
  LOG_SHEET_NAME: 'Video Tracker Log',
  TIMEZONE: 'Europe/London',
  RECURSIVE_SCAN: false,
  USE_BINARY_GIB: false,
  AUTO_SCAN_ENABLED: true,
  SCAN_INTERVAL_MINUTES: 15,
  FIRST_VIDEO_ID: 5000
});

const PROP = Object.freeze({
  SPREADSHEET_ID: 'SELECTED_SPREADSHEET_ID',
  SPREADSHEET_NAME: 'SELECTED_SPREADSHEET_NAME',
  ROOT_ID: 'ROOT_FOLDER_ID',
  VIDEOGRAPHER_ID: 'VIDEOGRAPHER_FOLDER_ID',
  SCAN_CURSOR: 'VIDEO_TRACKER_SCAN_CURSOR',
  SCAN_FORCE: 'VIDEO_TRACKER_SCAN_FORCE',
  SCAN_SPREADSHEET_ID: 'VIDEO_TRACKER_SCAN_SPREADSHEET_ID',
  SCAN_SKIP_FINALISED: 'VIDEO_TRACKER_SCAN_SKIP_FINALISED'
});

const TRACKING_HEADERS = [
  'VideoID', 'Set', 'Payment Status', 'Payment Date', 'Planned Location',
  'Final Location', 'Name', 'Video Title', 'Audio Title', 'Status',
  'Backedup?', 'Date of Recording', 'Start Timestamp', 'Length of Video',
  'Weather', 'Notes (AD)', 'Tips (AK)', 'Folder Name (Autofill)', 'Repeat (SM)',
  'Google Drive Link', 'Number of Videos', 'Total Size (GB)',
  'Recording Start Date & Time', 'Last Updated', 'Error', 'Timestamp Source'
];
const PRODUCTION_V1_HEADERS = TRACKING_HEADERS.slice(0, 20);
const LEGACY_TRACKING_HEADERS = [
  'Folder Name', 'Status', 'Video File Names', 'Number of Videos',
  'Total Recording Time', 'Total Size (GB)', 'Recording Start Date',
  'Recording Start Time', 'Recording Start Date & Time', 'Drive Folder URL',
  'Last Updated', 'Error', 'Timestamp Source'
];
const TRACKING_COLUMN = Object.freeze({
  VIDEO_ID: 1, PLANNED_LOCATION: 5, FINAL_LOCATION: 6, NAME: 7, VIDEO_TITLE: 8, STATUS: 10, DATE_OF_RECORDING: 12,
  START_TIMESTAMP: 13, LENGTH_OF_VIDEO: 14, FOLDER_NAME: 18, DRIVE_LINK: 20,
  VIDEO_COUNT: 21, TOTAL_SIZE: 22, RECORDING_START: 23, LAST_UPDATED: 24,
  ERROR: 25, TIMESTAMP_SOURCE: 26
});
const FINAL_STATUSES = new Set(['downloaded', 'ready', 'scheduled', 'live']);
const LOG_HEADERS = ['Timestamp', 'Action', 'Folder Name', 'Folder ID', 'File Name', 'File ID', 'Result', 'Message'];
const VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'm4v', 'avi', 'mkv', 'webm', 'ts', 'mts', 'm2ts']);
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
const MAX_SCAN_MILLIS = 270000;

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Video Tracker')
    .addItem('Select Tracking Spreadsheet', 'showSpreadsheetSelector')
    .addItem('Current Tracking Spreadsheet', 'showCurrentSpreadsheet')
    .addSeparator()
    .addItem('Scan Selected Row', 'scanSelectedRow')
    .addItem('Scan All Rows', 'scanAllRows')
    .addItem('Refresh Selected Row', 'refreshSelectedRow')
    .addItem('Refresh All', 'refreshAll')
    .addSeparator()
    .addItem('Setup / Initialise', 'setup')
    .addItem('Open RawVideos Folder', 'openRawVideosFolder')
    .addItem('Clear Cached Drive IDs', 'clearCachedDriveIds')
    .addItem('Diagnostics', 'runDiagnostics')
    .addToUi();
}

// ----------------------- Spreadsheet selection -----------------------

function getUserProperties_() {
  return PropertiesService.getUserProperties();
}

function getSelectedSpreadsheetId() {
  return getUserProperties_().getProperty(PROP.SPREADSHEET_ID);
}

function getTrackingSpreadsheet() {
  const id = getSelectedSpreadsheetId();
  if (!id) throw new Error('No tracking spreadsheet selected. Use Video Tracker > Select Tracking Spreadsheet.');
  try {
    return SpreadsheetApp.openById(id);
  } catch (error) {
    throw new Error('The selected tracking spreadsheet is unavailable to this account. Select another spreadsheet or ask its owner for access. Details: ' + error.message);
  }
}

function showSpreadsheetSelector() {
  SpreadsheetApp.getUi().showSidebar(HtmlService.createHtmlOutputFromFile('SpreadsheetSelector').setTitle('Video Tracker'));
}

function searchSpreadsheets(query) {
  const cleanQuery = String(query || '').trim();
  const clauses = ["mimeType = '" + SHEET_MIME + "'", 'trashed = false'];
  if (cleanQuery) clauses.push("name contains '" + escapeDriveQuery_(cleanQuery) + "'");
  const files = listDriveFiles_({
    q: clauses.join(' and '),
    orderBy: 'modifiedTime desc,name_natural',
    fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink)',
    pageSize: 100
  }, 10);
  return files.map(function(file) {
    return {
      id: file.id,
      name: file.name,
      modified: file.modifiedTime ? Utilities.formatDate(new Date(file.modifiedTime), CONFIG.TIMEZONE, 'dd MMM yyyy HH:mm') : 'Unavailable',
      url: file.webViewLink || spreadsheetUrl_(file.id)
    };
  });
}

function selectTrackingSpreadsheet(idOrUrl) {
  const id = extractSpreadsheetId_(idOrUrl);
  if (!id) throw new Error('Enter a valid Google Sheets URL or spreadsheet ID.');
  let file;
  let spreadsheet;
  try {
    file = Drive.Files.get(id, {fields: 'id,name,mimeType,webViewLink', supportsAllDrives: true});
    if (file.mimeType !== SHEET_MIME) throw new Error('The selected item is not a Google Spreadsheet.');
    spreadsheet = SpreadsheetApp.openById(id);
  } catch (error) {
    throw new Error('Could not use that spreadsheet. Confirm that it is a Google Sheet shared with this account. Details: ' + error.message);
  }
  const lock = LockService.getUserLock();
  lock.waitLock(10000);
  try {
    getUserProperties_().setProperties({
      [PROP.SPREADSHEET_ID]: spreadsheet.getId(),
      [PROP.SPREADSHEET_NAME]: file.name || spreadsheet.getName()
    });
    initialiseTrackingSpreadsheet_(spreadsheet);
  } finally {
    lock.releaseLock();
  }
  logEvent_('SELECT_SPREADSHEET', '', '', '', '', 'SUCCESS', 'Tracking spreadsheet selected: ' + spreadsheet.getName());
  return {name: spreadsheet.getName(), url: spreadsheetUrl_(spreadsheet.getId())};
}

function clearSelectedSpreadsheet() {
  getUserProperties_().deleteProperty(PROP.SPREADSHEET_ID);
  getUserProperties_().deleteProperty(PROP.SPREADSHEET_NAME);
  return 'Selected tracking spreadsheet cleared for this user.';
}

function getCurrentSpreadsheetInfo() {
  const id = getSelectedSpreadsheetId();
  if (!id) return {selected: false};
  try {
    const spreadsheet = getTrackingSpreadsheet();
    return {selected: true, name: spreadsheet.getName(), id: id, url: spreadsheetUrl_(id)};
  } catch (error) {
    return {selected: false, stale: true, message: error.message};
  }
}

function showCurrentSpreadsheet() {
  const info = getCurrentSpreadsheetInfo();
  const body = info.selected
    ? '<p><b>Tracking spreadsheet</b><br>' + escapeHtml_(info.name) + '</p><p><a target="_blank" href="' + escapeHtml_(info.url) + '">Open Spreadsheet</a></p><p class="subtle">Selected: YES</p>'
    : '<p>No tracking spreadsheet has been selected yet.</p>';
  const html = HtmlService.createHtmlOutput('<!doctype html><html><head><base target="_top"><style>body{font:14px Arial;padding:16px;color:#202124}.subtle{color:#5f6368}button{background:#1a73e8;border:0;border-radius:4px;color:#fff;padding:9px 12px;cursor:pointer}</style></head><body>' + body + '<button onclick="google.script.run.showSpreadsheetSelector();google.script.host.close()">Change Spreadsheet</button></body></html>').setWidth(360).setHeight(220);
  SpreadsheetApp.getUi().showModalDialog(html, 'Current Tracking Spreadsheet');
}

// ----------------------- Setup and sheets -----------------------

function setup() {
  try {
    getRootFolder();
    getVideographerFolder();
    if (!getSelectedSpreadsheetId()) {
      SpreadsheetApp.getUi().alert('Video Tracker', 'No tracking spreadsheet has been selected yet. Choose one in the selector that is opening now.', SpreadsheetApp.getUi().ButtonSet.OK);
      showSpreadsheetSelector();
      return;
    }
    initialiseTrackingSpreadsheet_(getTrackingSpreadsheet());
    if (CONFIG.AUTO_SCAN_ENABLED) createTrigger();
    SpreadsheetApp.getUi().alert('Video Tracker', 'Setup complete. The selected tracking spreadsheet is ready.', SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (error) {
    logEvent_('SETUP', '', '', '', '', 'ERROR', error.message);
    throw error;
  }
}

function initialiseTrackingSpreadsheet_(spreadsheet) {
  createTrackingSheet_(spreadsheet);
  createLogSheet_(spreadsheet);
}

function createTrackingSheet_(spreadsheet) {
  let sheet = spreadsheet.getSheetByName(CONFIG.TRACKING_SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(CONFIG.TRACKING_SHEET_NAME);
  const headerRange = sheet.getRange(1, 1, 1, TRACKING_HEADERS.length);
  const existing = headerRange.getValues()[0];
  const isBlank = existing.every(function(value) { return value === ''; });
  if (isBlank) headerRange.setValues([TRACKING_HEADERS]);
  else if (existing.slice(0, LEGACY_TRACKING_HEADERS.length).join('\u0000') === LEGACY_TRACKING_HEADERS.join('\u0000')) migrateLegacyTrackingSheet_(sheet);
  else if (existing.slice(0, PRODUCTION_V1_HEADERS.length).join('\u0000') === PRODUCTION_V1_HEADERS.join('\u0000')) upgradeProductionV1TrackingSheet_(sheet);
  else if (existing.join('\u0000') !== TRACKING_HEADERS.join('\u0000')) {
    throw new Error('The "' + CONFIG.TRACKING_SHEET_NAME + '" sheet has unexpected headers. Rename it or restore the expected 26 columns before initialising.');
  }
  headerRange.setFontWeight('bold').setBackground('#d9ead3').setWrap(true);
  sheet.setFrozenRows(1);
  sheet.getRange('H:H').setWrap(true);
  sheet.getRange('N:N').setNumberFormat('[h]:mm:ss');
  sheet.getRange('L:L').setNumberFormat('dd/MM/yyyy');
  sheet.getRange('M:M').setNumberFormat('HH:mm:ss');
  sheet.getRange('V:V').setNumberFormat('0.00 "GB"');
  sheet.getRange('W:W').setNumberFormat('dd/MM/yyyy HH:mm:ss');
  sheet.getRange('X:X').setNumberFormat('dd/MM/yyyy HH:mm:ss');
  [12, 10, 15, 15, 26, 32, 30, 42, 22, 16, 14, 18, 18, 18, 18, 34, 42, 38, 15, 30, 16, 16, 24, 24, 42, 30].forEach(function(width, index) { sheet.setColumnWidth(index + 1, width * 7); });
  const statusRule = SpreadsheetApp.newDataValidation().requireValueInList(['Planned', 'Uploading', 'Uploaded', 'Downloaded', 'Ready', 'Scheduled', 'Live'], true).setAllowInvalid(true).build();
  sheet.getRange(2, TRACKING_COLUMN.STATUS, Math.max(sheet.getMaxRows() - 1, 1), 1).setDataValidation(statusRule);
  const filter = sheet.getFilter();
  if (filter && filter.getRange().getNumColumns() < TRACKING_HEADERS.length) filter.remove();
  if (!sheet.getFilter()) sheet.getRange(1, 1, Math.max(sheet.getMaxRows(), 2), TRACKING_HEADERS.length).createFilter();
  return sheet;
}

function upgradeProductionV1TrackingSheet_(sheet) {
  sheet.getRange(1, 1, 1, TRACKING_HEADERS.length).setValues([TRACKING_HEADERS]);
}

function migrateLegacyTrackingSheet_(sheet) {
  const lastRow = sheet.getLastRow();
  const legacyRows = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, LEGACY_TRACKING_HEADERS.length).getValues() : [];
  const backup = sheet.copyTo(sheet.getParent());
  backup.setName('Video Tracking Legacy Backup ' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyyMMdd_HHmmss'));
  if (sheet.getFilter()) sheet.getFilter().remove();
  sheet.clear();
  sheet.getRange(1, 1, 1, TRACKING_HEADERS.length).setValues([TRACKING_HEADERS]);
  if (!legacyRows.length) return;
  const migrated = legacyRows.map(function(row) {
    const folder = normaliseFolderName_(row[0]);
    const parsed = parseFolderName_(folder);
    const target = Array(TRACKING_HEADERS.length).fill('');
    target[TRACKING_COLUMN.FINAL_LOCATION - 1] = parsed.finalLocation;
    target[TRACKING_COLUMN.NAME - 1] = parsed.name;
    target[TRACKING_COLUMN.VIDEO_TITLE - 1] = row[2] || '';
    target[TRACKING_COLUMN.DATE_OF_RECORDING - 1] = row[6] || row[8] || parsed.folderDate || '';
    target[TRACKING_COLUMN.START_TIMESTAMP - 1] = row[7] || '';
    target[TRACKING_COLUMN.LENGTH_OF_VIDEO - 1] = row[4] || '';
    target[TRACKING_COLUMN.FOLDER_NAME - 1] = folder;
    target[TRACKING_COLUMN.DRIVE_LINK - 1] = row[9] || '';
    target[TRACKING_COLUMN.VIDEO_COUNT - 1] = row[3] || '';
    target[TRACKING_COLUMN.TOTAL_SIZE - 1] = row[5] || '';
    target[TRACKING_COLUMN.RECORDING_START - 1] = row[8] || '';
    target[TRACKING_COLUMN.LAST_UPDATED - 1] = row[10] || '';
    target[TRACKING_COLUMN.ERROR - 1] = row[11] || '';
    target[TRACKING_COLUMN.TIMESTAMP_SOURCE - 1] = row[12] || '';
    return target;
  });
  sheet.getRange(2, 1, migrated.length, TRACKING_HEADERS.length).setValues(migrated);
}

function createLogSheet_(spreadsheet) {
  let sheet = spreadsheet.getSheetByName(CONFIG.LOG_SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(CONFIG.LOG_SHEET_NAME);
  const range = sheet.getRange(1, 1, 1, LOG_HEADERS.length);
  const current = range.getValues()[0];
  if (current.every(function(value) { return value === ''; })) range.setValues([LOG_HEADERS]);
  range.setFontWeight('bold').setBackground('#fce8b2');
  sheet.setFrozenRows(1);
  sheet.getRange('A:A').setNumberFormat('dd/MM/yyyy HH:mm:ss');
  sheet.getRange('H:H').setWrap(true);
  [24, 22, 28, 28, 30, 28, 14, 60].forEach(function(width, index) { sheet.setColumnWidth(index + 1, width * 7); });
  return sheet;
}

function getTrackingSheet_() {
  return createTrackingSheet_(getTrackingSpreadsheet());
}

// ----------------------- Scanning -----------------------

function scanSelectedRow() { return scanSelectedRow_(false); }
function refreshSelectedRow() { return scanSelectedRow_(true); }

function scanSelectedRow_(forceRefresh) {
  const spreadsheet = getTrackingSpreadsheet();
  const sheet = getTrackingSheet_();
  const host = SpreadsheetApp.getActiveSpreadsheet();
  if (!host || host.getId() !== spreadsheet.getId()) {
    throw new Error('Scan Selected Row requires this script to be opened from the selected tracking spreadsheet, so Apps Script can read the user\'s selected row. Use Scan All Rows from another bound spreadsheet.');
  }
  const activeSheet = host.getActiveSheet();
  if (activeSheet.getSheetId() !== sheet.getSheetId()) throw new Error('Select a row on the "' + CONFIG.TRACKING_SHEET_NAME + '" sheet first.');
  const row = activeSheet.getActiveRange().getRow();
  if (row < 2) throw new Error('Select a data row, not the header row.');
  return scanRow_(sheet, row, forceRefresh);
}

function scanAllRows() { return scanAllRowsInternal_(false, false, false); }
function refreshAll() { return scanAllRowsInternal_(true, false, false); }
function resumeScanAll() { return scanAllRowsInternal_(getUserProperties_().getProperty(PROP.SCAN_FORCE) === 'true', true, getUserProperties_().getProperty(PROP.SCAN_SKIP_FINALISED) === 'true'); }

function scanAllRowsInternal_(forceRefresh, resumed, skipFinalised) {
  const sheet = getTrackingSheet_();
  const props = getUserProperties_();
  const expectedId = props.getProperty(PROP.SCAN_SPREADSHEET_ID);
  if (resumed && expectedId && expectedId !== sheet.getParent().getId()) {
    clearScanContinuation_();
    throw new Error('The selected spreadsheet changed while a scan was queued; the queued scan was cancelled.');
  }
  const lastRow = sheet.getLastRow();
  let row = resumed ? Number(props.getProperty(PROP.SCAN_CURSOR) || 2) : 2;
  const started = Date.now();
  let processed = 0;
  const rows = lastRow >= 2 ? sheet.getRange(2, 1, lastRow - 1, TRACKING_HEADERS.length).getDisplayValues() : [];
  const names = rows.map(getFolderNameFromRowValues_);
  const duplicateNames = new Set(names.filter(function(name, index) { return name && names.indexOf(name) !== index; }));
  while (row <= lastRow) {
    if (Date.now() - started > MAX_SCAN_MILLIS) {
      props.setProperties({[PROP.SCAN_CURSOR]: String(row), [PROP.SCAN_FORCE]: String(forceRefresh), [PROP.SCAN_SPREADSHEET_ID]: sheet.getParent().getId(), [PROP.SCAN_SKIP_FINALISED]: String(skipFinalised)});
      createContinuationTrigger_();
      logEvent_('SCAN_ALL', '', '', '', '', 'PARTIAL', 'Scan queued to continue at row ' + row + '.');
      return {processed: processed, queued: true};
    }
    const folderName = getFolderNameFromRowValues_(rows[row - 2] || sheet.getRange(row, 1, 1, TRACKING_HEADERS.length).getDisplayValues()[0]);
    if (folderName) {
      if (skipFinalised && isFinalisedStatus_(sheet.getRange(row, TRACKING_COLUMN.STATUS).getDisplayValue())) {
        // Terminal workflow statuses are intentionally left untouched by automatic scans.
      } else if (duplicateNames.has(folderName)) {
        logEvent_('SCAN_FOLDER', folderName, '', '', '', 'ERROR', 'Duplicate folder name in Folder Name (Autofill). Keep one row per folder name.');
      } else {
        scanRow_(sheet, row, forceRefresh);
      }
      processed++;
    }
    row++;
  }
  clearScanContinuation_();
  logEvent_('SCAN_ALL', '', '', '', '', 'SUCCESS', 'Completed scan of ' + processed + ' tracked row(s).');
  return {processed: processed, queued: false};
}

function scanRow_(sheet, row, forceRefresh) {
  const rowValues = sheet.getRange(row, 1, 1, TRACKING_HEADERS.length).getDisplayValues()[0];
  const folderName = getFolderNameFromRowValues_(rowValues);
  if (!folderName) throw new Error('Enter the location in Final Location, Name, or Folder Name (Autofill) for row ' + row + '.');
  try {
    const result = scanFolderByName(folderName, forceRefresh);
    try {
      renameFolderFromVideoDate_(result);
    } catch (renameError) {
      result.status = 'PARTIAL';
      result.error = [result.error, 'Folder rename failed: ' + renameError.message].filter(Boolean).join('\n');
    }
    writeRowResult_(sheet, row, result);
    logEvent_('SCAN_FOLDER', folderName, result.folderId || '', '', '', result.status, result.error || '');
    return result;
  } catch (error) {
    const result = {status: 'ERROR', folderName: folderName, error: error.message, updatedAt: new Date()};
    writeRowResult_(sheet, row, result);
    logEvent_('SCAN_FOLDER', folderName, '', '', '', 'ERROR', error.message);
    return result;
  }
}

function scanFolderByName(folderName, forceRefresh) {
  const parsedFolder = parseFolderName_(folderName);
  const folder = getTrackedFolder(folderName);
  if (!folder) return {status: 'NOT FOUND', folderName: folderName, finalLocation: parsedFolder.finalLocation, name: parsedFolder.name, folderDate: parsedFolder.folderDate, error: 'Folder could not be found inside ' + CONFIG.ROOT_FOLDER_NAME + '/' + CONFIG.VIDEOGRAPHER_FOLDER_NAME, updatedAt: new Date()};
  if (folder.multiple) return {status: 'ERROR', folderName: folderName, finalLocation: parsedFolder.finalLocation, name: parsedFolder.name, folderDate: parsedFolder.folderDate, error: 'Multiple matching folders found inside ' + CONFIG.VIDEOGRAPHER_FOLDER_NAME + '. Rename or remove the duplicate.', updatedAt: new Date()};
  const files = getVideoFiles(folder.id);
  if (!files.length) return {status: 'NO VIDEOS', folderName: folderName, finalLocation: parsedFolder.finalLocation, name: parsedFolder.name, folderDate: parsedFolder.folderDate, folderId: folder.id, folderUrl: folder.webViewLink || driveFolderUrl_(folder.id), error: '', updatedAt: new Date()};
  const metadata = files.map(function(file) {
    try { return getVideoMetadata(file, forceRefresh); }
    catch (error) { return {id: file.id, name: file.name, error: error.message}; }
  });
  metadata.sort(compareVideos_);
  const totals = calculateTotals(metadata);
  return {
    status: totals.errors.length ? 'PARTIAL' : 'COMPLETE', folderName: folderName, finalLocation: parsedFolder.finalLocation, name: parsedFolder.name, folderDate: parsedFolder.folderDate, folderId: folder.id,
    folderUrl: folder.webViewLink || driveFolderUrl_(folder.id), files: metadata, videoCount: metadata.length,
    totalSeconds: totals.totalSeconds, totalBytes: totals.totalBytes, earliest: totals.earliest,
    timestampSource: totals.timestampSource, error: totals.errors.join('\n'), updatedAt: new Date()
  };
}

// ----------------------- Drive and metadata -----------------------

function getRootFolder() { return getConfiguredFolder_(PROP.ROOT_ID, CONFIG.ROOT_FOLDER_NAME, null); }
function getVideographerFolder() { return getConfiguredFolder_(PROP.VIDEOGRAPHER_ID, CONFIG.VIDEOGRAPHER_FOLDER_NAME, getRootFolder().id); }

function getConfiguredFolder_(propertyName, name, parentId) {
  const props = getUserProperties_();
  const cachedId = props.getProperty(propertyName);
  if (cachedId) {
    try {
      const cached = Drive.Files.get(cachedId, {fields: 'id,name,mimeType,webViewLink,parents', supportsAllDrives: true});
      if (cached.mimeType === FOLDER_MIME && cached.name === name && (!parentId || (cached.parents || []).indexOf(parentId) !== -1)) return cached;
    } catch (ignore) {}
    props.deleteProperty(propertyName);
  }
  const clauses = ["name = '" + escapeDriveQuery_(name) + "'", "mimeType = '" + FOLDER_MIME + "'", 'trashed = false'];
  if (parentId) clauses.push("'" + parentId + "' in parents");
  const matches = listDriveFiles_({q: clauses.join(' and '), fields: 'files(id,name,mimeType,webViewLink,parents)', pageSize: 10}, 1);
  if (!matches.length) throw new Error('Folder not found: ' + name + (parentId ? ' under its required parent folder.' : '.'));
  if (matches.length > 1) throw new Error('Multiple folders named "' + name + '" were found. Rename duplicates so the tracker can identify the correct folder.');
  props.setProperty(propertyName, matches[0].id);
  return matches[0];
}

function getTrackedFolder(folderName) {
  const parent = getVideographerFolder();
  const matches = listDriveFiles_({
    q: "name = '" + escapeDriveQuery_(folderName) + "' and mimeType = '" + FOLDER_MIME + "' and trashed = false and '" + parent.id + "' in parents",
    fields: 'files(id,name,webViewLink)', pageSize: 10
  }, 1);
  if (!matches.length) return null;
  if (matches.length > 1) return {multiple: true};
  return matches[0];
}

function getVideoFiles(folderId) {
  const results = listDriveFiles_({
    q: "'" + folderId + "' in parents and trashed = false",
    fields: 'nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime,videoMediaMetadata(durationMillis),webViewLink)', pageSize: 1000
  }, 100);
  return results.filter(isVideoFile);
}

function isVideoFile(file) {
  if (!file || !file.name || String(file.mimeType || '').indexOf('application/vnd.google-apps') === 0) return false;
  if (String(file.mimeType || '').indexOf('video/') === 0) return true;
  const extension = String(file.name).split('.').pop().toLowerCase();
  return VIDEO_EXTENSIONS.has(extension);
}

function getVideoMetadata(file, forceRefresh) {
  const cache = CacheService.getUserCache();
  const cacheKey = 'VT_META_' + file.id;
  if (!forceRefresh) {
    const cached = cache.get(cacheKey);
    if (cached) return JSON.parse(cached);
  }
  const data = file.videoMediaMetadata ? file : Drive.Files.get(file.id, {fields: 'id,name,mimeType,size,createdTime,modifiedTime,videoMediaMetadata(durationMillis),webViewLink', supportsAllDrives: true});
  const timestamp = getBestRecordingTimestamp(data);
  const durationSeconds = getVideoDuration(data);
  const result = {
    id: data.id, name: data.name, mimeType: data.mimeType, bytes: Number(data.size || 0), durationSeconds: durationSeconds,
    timestamp: timestamp.timestamp ? timestamp.timestamp.toISOString() : null, timestampSource: timestamp.source,
    timestampConfidence: timestamp.confidence, modifiedTime: data.modifiedTime || null
  };
  cache.put(cacheKey, JSON.stringify(result), 21600);
  return result;
}

function getVideoDuration(file) {
  const milliseconds = file && file.videoMediaMetadata && file.videoMediaMetadata.durationMillis;
  if (milliseconds === undefined || milliseconds === null || milliseconds === '') return null;
  const seconds = Number(milliseconds) / 1000;
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

function getBestRecordingTimestamp(file) {
  // Drive v3 exposes duration for videos, but no original camera capture timestamp field.
  if (file.createdTime) return {timestamp: new Date(file.createdTime), source: 'Drive created time (fallback, not camera metadata)', confidence: 'low'};
  if (file.modifiedTime) return {timestamp: new Date(file.modifiedTime), source: 'Drive modified time (fallback, not camera metadata)', confidence: 'low'};
  return {timestamp: null, source: 'Unavailable', confidence: 'none'};
}

function calculateTotals(files) {
  let totalSeconds = 0;
  let totalBytes = 0;
  const dated = [];
  const errors = [];
  files.forEach(function(file) {
    totalBytes += Number(file.bytes || 0);
    if (Number.isFinite(file.durationSeconds)) totalSeconds += file.durationSeconds;
    else errors.push('Duration unavailable: ' + file.name);
    if (file.error) errors.push('Metadata unavailable: ' + file.name + ' (' + file.error + ')');
    if (file.timestamp) dated.push(file);
  });
  dated.sort(compareVideos_);
  const earliest = dated.length ? new Date(dated[0].timestamp) : null;
  return {totalSeconds: totalSeconds, totalBytes: totalBytes, earliest: earliest, timestampSource: earliest ? dated[0].timestampSource : 'Unavailable', errors: errors};
}

function compareVideos_(left, right) {
  const leftTime = left.timestamp ? new Date(left.timestamp).getTime() : Number.POSITIVE_INFINITY;
  const rightTime = right.timestamp ? new Date(right.timestamp).getTime() : Number.POSITIVE_INFINITY;
  return leftTime - rightTime || String(left.name || '').localeCompare(String(right.name || ''));
}

// ----------------------- Sheet writing and logs -----------------------

function writeRowResult_(sheet, row, result) {
  const filenames = (result.files || []).map(function(file) { return file.name; }).join('\n');
  const durationDays = Number(result.totalSeconds || 0) / 86400;
  const sizeGb = Number(result.totalBytes || 0) / (CONFIG.USE_BINARY_GIB ? 1073741824 : 1000000000);
  const recordingDate = result.earliest || result.folderDate || '';
  const startTime = result.earliest || '';
  const folderFormula = result.folderUrl ? '=HYPERLINK("' + result.folderUrl.replace(/"/g, '""') + '","Open Folder")' : '';
  if (result.folderId) {
    setVideoIdIfBlank_(sheet, row);
    setPlannedLocationIfBlank_(sheet, row, result.finalLocation);
  }
  // Only automation-owned columns are written. Workflow and editorial columns remain untouched.
  sheet.getRange(row, TRACKING_COLUMN.FINAL_LOCATION, 1, 3).setValues([[result.finalLocation || '', result.name || '', filenames]]);
  sheet.getRange(row, TRACKING_COLUMN.DATE_OF_RECORDING, 1, 3).setValues([[recordingDate, startTime, durationDays]]);
  sheet.getRange(row, TRACKING_COLUMN.FOLDER_NAME).setValue(result.folderName || '');
  sheet.getRange(row, TRACKING_COLUMN.DRIVE_LINK).setValue(folderFormula);
  sheet.getRange(row, TRACKING_COLUMN.VIDEO_COUNT, 1, 6).setValues([[
    result.videoCount || 0, sizeGb, result.earliest || '', result.updatedAt || new Date(),
    result.error || '', result.timestampSource || 'Unavailable'
  ]]);
}

function setVideoIdIfBlank_(sheet, row) {
  const range = sheet.getRange(row, TRACKING_COLUMN.VIDEO_ID);
  if (!normaliseFolderName_(range.getDisplayValue())) range.setValue(getNextVideoId_(sheet));
}

function setPlannedLocationIfBlank_(sheet, row, finalLocation) {
  if (!finalLocation) return;
  const range = sheet.getRange(row, TRACKING_COLUMN.PLANNED_LOCATION);
  if (!normaliseFolderName_(range.getDisplayValue())) range.setValue(finalLocation);
}

function getNextVideoId_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return CONFIG.FIRST_VIDEO_ID;
  const ids = sheet.getRange(2, TRACKING_COLUMN.VIDEO_ID, lastRow - 1, 1).getDisplayValues();
  const highestId = ids.reduce(function(highest, values) {
    const match = String(values[0] || '').match(/(\d+)$/);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, CONFIG.FIRST_VIDEO_ID - 1);
  return Math.max(CONFIG.FIRST_VIDEO_ID, highestId + 1);
}

function renameFolderFromVideoDate_(result) {
  if (!result.folderId || !result.earliest || parseFolderName_(result.folderName).folderDate) return result;
  const renamed = Drive.Files.update({name: formatDatedFolderName_(result.earliest, result.name)}, result.folderId, {
    fields: 'id,name,webViewLink',
    supportsAllDrives: true
  });
  result.folderName = renamed.name;
  result.folderUrl = renamed.webViewLink || result.folderUrl;
  return result;
}

function logEvent_(action, folderName, folderId, fileName, fileId, result, message) {
  try {
    const spreadsheet = getTrackingSpreadsheet();
    const sheet = createLogSheet_(spreadsheet);
    sheet.appendRow([new Date(), action, folderName || '', folderId || '', fileName || '', fileId || '', result || '', message || '']);
  } catch (ignore) {
    console.log('Video Tracker log unavailable: ' + message);
  }
}

// ----------------------- Automation and diagnostics -----------------------

function createTrigger() {
  removeExistingTriggers('automaticScan');
  ScriptApp.newTrigger('automaticScan').timeBased().everyMinutes(CONFIG.SCAN_INTERVAL_MINUTES).create();
}

function automaticScan() {
  if (!CONFIG.AUTO_SCAN_ENABLED || !getSelectedSpreadsheetId()) return;
  scanAllRowsInternal_(false, false, true);
}

function createContinuationTrigger_() {
  removeExistingTriggers('resumeScanAll');
  ScriptApp.newTrigger('resumeScanAll').timeBased().after(60000).create();
}

function clearScanContinuation_() {
  [PROP.SCAN_CURSOR, PROP.SCAN_FORCE, PROP.SCAN_SPREADSHEET_ID, PROP.SCAN_SKIP_FINALISED].forEach(function(key) { getUserProperties_().deleteProperty(key); });
  removeExistingTriggers('resumeScanAll');
}

function removeExistingTriggers(handlerName) {
  ScriptApp.getProjectTriggers().forEach(function(trigger) {
    if (!handlerName || trigger.getHandlerFunction() === handlerName) ScriptApp.deleteTrigger(trigger);
  });
}

function clearCachedDriveIds() {
  getUserProperties_().deleteProperty(PROP.ROOT_ID);
  getUserProperties_().deleteProperty(PROP.VIDEOGRAPHER_ID);
  SpreadsheetApp.getUi().alert('Video Tracker', 'Cached Drive folder IDs cleared. They will be rediscovered on the next scan.', SpreadsheetApp.getUi().ButtonSet.OK);
}

function openRawVideosFolder() {
  const folder = getVideographerFolder();
  SpreadsheetApp.getUi().alert('RawVideos folder', driveFolderUrl_(folder.id), SpreadsheetApp.getUi().ButtonSet.OK);
}

function runDiagnostics() {
  const info = getCurrentSpreadsheetInfo();
  const diagnostics = {
    selectedSpreadsheet: info.selected ? info.name : 'Not selected',
    selectedSpreadsheetAccessible: info.selected,
    rootFolder: getUserProperties_().getProperty(PROP.ROOT_ID) || 'Not cached',
    videographerFolder: getUserProperties_().getProperty(PROP.VIDEOGRAPHER_ID) || 'Not cached',
    advancedDriveService: 'Required (Drive API)',
    timezone: CONFIG.TIMEZONE,
    recursiveScan: CONFIG.RECURSIVE_SCAN,
    autoScan: CONFIG.AUTO_SCAN_ENABLED ? CONFIG.SCAN_INTERVAL_MINUTES + ' minutes' : 'Disabled'
  };
  const html = HtmlService.createHtmlOutput('<!doctype html><html><body style="font:13px monospace;padding:16px;white-space:pre-wrap">' + escapeHtml_(JSON.stringify(diagnostics, null, 2)) + '</body></html>').setWidth(520).setHeight(380);
  SpreadsheetApp.getUi().showModalDialog(html, 'Video Tracker Diagnostics');
}

// ----------------------- Small helpers -----------------------

function listDriveFiles_(params, maxPages) {
  const files = [];
  let pageToken;
  let pages = 0;
  do {
    const request = Object.assign({}, params, {supportsAllDrives: true, includeItemsFromAllDrives: true});
    if (pageToken) request.pageToken = pageToken;
    let response;
    try {
      response = Drive.Files.list(request);
    } catch (error) {
      // Some Drive API configurations reject shared-drive flags for a My Drive query.
      const fallback = Object.assign({}, params);
      if (pageToken) fallback.pageToken = pageToken;
      try {
        response = Drive.Files.list(fallback);
      } catch (fallbackError) {
        throw new Error('Drive search failed. Query: ' + params.q + '. Details: ' + fallbackError.message);
      }
    }
    files.push.apply(files, response.files || []);
    pageToken = response.nextPageToken;
    pages++;
  } while (pageToken && pages < maxPages);
  return files;
}

function extractSpreadsheetId_(input) {
  const value = String(input || '').trim();
  const urlMatch = value.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch) return urlMatch[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(value) ? value : null;
}

function escapeDriveQuery_(value) { return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'"); }
function normaliseFolderName_(value) { return String(value || '').trim(); }
function getFolderNameFromRowValues_(values) {
  return normaliseFolderName_(values[TRACKING_COLUMN.FOLDER_NAME - 1]) ||
    normaliseFolderName_(values[TRACKING_COLUMN.FINAL_LOCATION - 1]) ||
    normaliseFolderName_(values[TRACKING_COLUMN.NAME - 1]);
}
function isFinalisedStatus_(value) { return FINAL_STATUSES.has(String(value || '').trim().toLowerCase()); }
function formatDatedFolderName_(date, name) {
  return Utilities.formatDate(new Date(date), CONFIG.TIMEZONE, 'yyyyMMdd') + '_' + normaliseFolderName_(name);
}
function parseFolderName_(folderName) {
  const value = normaliseFolderName_(folderName);
  const match = value.match(/^(\d{8})[_ -]+(.+)$/);
  const name = match ? match[2] : value;
  const dateText = match ? match[1] : '';
  const folderDate = dateText ? new Date(Number(dateText.slice(0, 4)), Number(dateText.slice(4, 6)) - 1, Number(dateText.slice(6, 8))) : null;
  const locationSlug = name.replace(/-\d+$/, '');
  const finalLocation = locationSlug.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' - ').replace(/\s+/g, ' ').trim();
  return {name: name, finalLocation: finalLocation, folderDate: folderDate};
}
function spreadsheetUrl_(id) { return 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(id) + '/edit'; }
function driveFolderUrl_(id) { return 'https://drive.google.com/drive/folders/' + encodeURIComponent(id); }
function escapeHtml_(value) { return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
