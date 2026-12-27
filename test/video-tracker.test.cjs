const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function loadTracker(overrides = {}) {
  const properties = new Map();
  const openedIds = [];
  const sandbox = {
    console,
    Date,
    JSON,
    Map,
    Math,
    Number,
    Object,
    RegExp,
    Set,
    String,
    Utilities: {},
    Drive: {Files: {get() { throw new Error('Unexpected Drive call in unit test.'); }, list() { return {files: []}; }}},
    CacheService: {getUserCache() { return {get() { return null; }, put() {}}; }},
    LockService: {getUserLock() { return {waitLock() {}, releaseLock() {}}; }},
    PropertiesService: {
      getUserProperties() {
        return {
          getProperty(key) { return properties.get(key) || null; },
          setProperty(key, value) { properties.set(key, String(value)); },
          setProperties(values) { Object.entries(values).forEach(([key, value]) => properties.set(key, String(value))); },
          deleteProperty(key) { properties.delete(key); }
        };
      }
    },
    SpreadsheetApp: {
      openById(id) { openedIds.push(id); return {getId() { return id; }}; },
      getActiveSpreadsheet() { return null; },
      getUi() { return {}; }
    },
    ScriptApp: {},
    ...overrides
  };
  sandbox.globalThis = sandbox;
  const source = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8') + `
    globalThis.__videoTrackerTestApi = {
      extractSpreadsheetId_, isVideoFile, getVideoDuration, getBestRecordingTimestamp,
      calculateTotals, compareVideos_, escapeDriveQuery_, getTrackingSpreadsheet,
      getUserProperties_, parseFolderName_, isFinalisedStatus_, PROP, TRACKING_HEADERS,
      TRACKING_COLUMN, getFolderNameFromRowValues_, formatDatedFolderName_, getNextVideoId_
    };
  `;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, {filename: 'Code.gs'});
  return {api: sandbox.__videoTrackerTestApi, properties, openedIds};
}

test('extractSpreadsheetId_ accepts a Google Sheets URL or raw ID only', () => {
  const {api} = loadTracker();
  const id = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
  assert.equal(api.extractSpreadsheetId_('https://docs.google.com/spreadsheets/d/' + id + '/edit#gid=0'), id);
  assert.equal(api.extractSpreadsheetId_(id), id);
  assert.equal(api.extractSpreadsheetId_('https://example.test/not-a-sheet'), null);
  assert.equal(api.extractSpreadsheetId_('too-short'), null);
});

test('isVideoFile_ accepts supported video MIME types and extensions only', () => {
  const {api} = loadTracker();
  assert.equal(api.isVideoFile({name: 'DJI_001.MP4', mimeType: 'application/octet-stream'}), true);
  assert.equal(api.isVideoFile({name: 'clip.unknown', mimeType: 'video/quicktime'}), true);
  assert.equal(api.isVideoFile({name: 'notes.txt', mimeType: 'text/plain'}), false);
  assert.equal(api.isVideoFile({name: 'image.mp4', mimeType: 'application/vnd.google-apps.document'}), false);
});

test('getVideoDuration_ uses Drive durationMillis and refuses invalid values', () => {
  const {api} = loadTracker();
  assert.equal(api.getVideoDuration({videoMediaMetadata: {durationMillis: '90500'}}), 90.5);
  assert.equal(api.getVideoDuration({videoMediaMetadata: {durationMillis: '-1'}}), null);
  assert.equal(api.getVideoDuration({}), null);
});

test('getBestRecordingTimestamp explicitly marks Drive timestamps as low-confidence fallbacks', () => {
  const {api} = loadTracker();
  const created = api.getBestRecordingTimestamp({createdTime: '2026-09-24T20:00:00Z'});
  assert.equal(created.timestamp.toISOString(), '2026-09-24T20:00:00.000Z');
  assert.equal(created.confidence, 'low');
  assert.match(created.source, /not camera metadata/);
  const modified = api.getBestRecordingTimestamp({modifiedTime: '2026-09-24T21:00:00Z'});
  assert.match(modified.source, /modified time/);
  assert.equal(api.getBestRecordingTimestamp({}).source, 'Unavailable');
});

test('calculateTotals sums available durations and uses the earliest known timestamp', () => {
  const {api} = loadTracker();
  const totals = api.calculateTotals([
    {name: 'later.mp4', bytes: 2000, durationSeconds: 20, timestamp: '2026-09-24T10:00:00Z', timestampSource: 'Drive created time (fallback, not camera metadata)'},
    {name: 'earlier.mp4', bytes: 1000, durationSeconds: 10, timestamp: '2026-09-24T09:00:00Z', timestampSource: 'Drive created time (fallback, not camera metadata)'},
    {name: 'pending.mp4', bytes: 500, durationSeconds: null, timestamp: null, timestampSource: 'Unavailable'}
  ]);
  assert.equal(totals.totalSeconds, 30);
  assert.equal(totals.totalBytes, 3500);
  assert.equal(totals.earliest.toISOString(), '2026-09-24T09:00:00.000Z');
  assert.deepEqual(Array.from(totals.errors), ['Duration unavailable: pending.mp4']);
});

test('compareVideos_ sorts by timestamp then by filename', () => {
  const {api} = loadTracker();
  const files = [
    {name: 'z.mp4', timestamp: '2026-09-24T10:00:00Z'},
    {name: 'a.mp4', timestamp: '2026-09-24T10:00:00Z'},
    {name: 'later.mp4', timestamp: null}
  ];
  files.sort(api.compareVideos_);
  assert.deepEqual(files.map(file => file.name), ['a.mp4', 'z.mp4', 'later.mp4']);
});

test('getTrackingSpreadsheet uses only the selected ID in User Properties', () => {
  const {api, properties, openedIds} = loadTracker();
  assert.throws(() => api.getTrackingSpreadsheet(), /No tracking spreadsheet selected/);
  properties.set(api.PROP.SPREADSHEET_ID, '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789');
  const spreadsheet = api.getTrackingSpreadsheet();
  assert.equal(spreadsheet.getId(), '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789');
  assert.deepEqual(openedIds, ['1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789']);
});

test('escapeDriveQuery_ preserves Drive query boundaries', () => {
  const {api} = loadTracker();
  assert.equal(api.escapeDriveQuery_("O'Reilly\\Raw"), "O\\'Reilly\\\\Raw");
});

test('parseFolderName_ removes the leading date and derives a readable final location', () => {
  const {api} = loadTracker();
  const parsed = api.parseFolderName_('20260920_EastVillageMarshes-1');
  assert.equal(parsed.name, 'EastVillageMarshes-1');
  assert.equal(parsed.finalLocation, 'East Village Marshes');
  assert.equal(parsed.folderDate.getFullYear(), 2026);
  assert.equal(parsed.folderDate.getMonth(), 8);
  assert.equal(parsed.folderDate.getDate(), 20);
});

test('a row can use Final Location or Name as its initial folder name', () => {
  const {api} = loadTracker();
  const row = Array(api.TRACKING_HEADERS.length).fill('');
  row[api.TRACKING_COLUMN.FINAL_LOCATION - 1] = 'EastVillageMarshes-1';
  assert.equal(api.getFolderNameFromRowValues_(row), 'EastVillageMarshes-1');
  row[api.TRACKING_COLUMN.FOLDER_NAME - 1] = '20260920_EastVillageMarshes-1';
  assert.equal(api.getFolderNameFromRowValues_(row), '20260920_EastVillageMarshes-1');
  row[api.TRACKING_COLUMN.FOLDER_NAME - 1] = '';
  row[api.TRACKING_COLUMN.FINAL_LOCATION - 1] = '';
  row[api.TRACKING_COLUMN.NAME - 1] = 'EastVillageMarshes-1';
  assert.equal(api.getFolderNameFromRowValues_(row), 'EastVillageMarshes-1');
});

test('formatDatedFolderName_ puts the video date before the location', () => {
  const {api} = loadTracker({Utilities: {formatDate(date) {
    assert.equal(date.toISOString(), '2026-09-20T09:15:00.000Z');
    return '20260920';
  }}});
  assert.equal(api.formatDatedFolderName_(new Date('2026-09-20T09:15:00Z'), 'EastVillageMarshes-1'), '20260920_EastVillageMarshes-1');
});

test('getNextVideoId_ begins at 5000 and continues from the highest existing ID', () => {
  const {api} = loadTracker();
  const emptySheet = {getLastRow() { return 1; }};
  assert.equal(api.getNextVideoId_(emptySheet), 5000);
  const populatedSheet = {
    getLastRow() { return 4; },
    getRange() { return {getDisplayValues() { return [['4999'], ['5000'], ['TWL_5008']]; }}; }
  };
  assert.equal(api.getNextVideoId_(populatedSheet), 5009);
});

test('terminal workflow statuses stop automatic refreshes while active statuses remain eligible', () => {
  const {api} = loadTracker();
  ['Downloaded', 'ready', ' SCHEDULED ', 'Live'].forEach(status => assert.equal(api.isFinalisedStatus_(status), true));
  ['', 'Planned', 'Uploading', 'Uploaded'].forEach(status => assert.equal(api.isFinalisedStatus_(status), false));
});

test('the production layout keeps Folder Name and Status in columns R and J', () => {
  const {api} = loadTracker();
  assert.equal(api.TRACKING_HEADERS.length, 26);
  assert.equal(api.TRACKING_COLUMN.STATUS, 10);
  assert.equal(api.TRACKING_COLUMN.FOLDER_NAME, 18);
  assert.equal(api.TRACKING_COLUMN.VIDEO_COUNT, 21);
  assert.equal(api.TRACKING_COLUMN.TIMESTAMP_SOURCE, 26);
});
