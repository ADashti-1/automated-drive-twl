# Video Tracker Apps Script

This is a Google Apps Script-only tracker for raw walking-video folders. Google Drive remains the file store and the selected Google Sheet is the tracker UI. No external service, server, database, public link, or downloaded video is used.

## Install

1. Open the Google Sheet that will host the custom `Video Tracker` menu. Choose **Extensions > Apps Script**.
2. Add `Code.gs` and `SpreadsheetSelector.html` from this project. In **Project Settings**, enable the manifest and replace it with `appsscript.json`. The manifest enables **Drive API v3** exactly once.
3. If **Services** already lists Drive API, remove that entry before saving the supplied manifest. Do not add Drive API manually after the manifest is saved; its single v3 entry is managed by `appsscript.json`. If the script uses a standard Google Cloud project, enable the Google Drive API in that Cloud project as well.
4. Run `setup` once from the editor and approve the requested Google Drive, Sheets, trigger, and UI permissions. Drive write access is required so the tracker can rename a completed location folder with its video date. Google may warn that a personal, unpublished script is unverified; review that it is your own project before proceeding.
5. In the host Sheet, reload the page. Open **Video Tracker > Select Tracking Spreadsheet**, search, and click **Select**. The selector validates access and creates the `Video Tracking` and `Video Tracker Log` sheets without overwriting existing data.

Google Picker was considered but is intentionally not used: Google documents that it needs a standard Cloud project, the Google Picker API, an Apps Script OAuth token, and a restricted developer API key. The built-in HTML sidebar instead searches the signed-in user's accessible Google Sheets through the Advanced Drive service, remains entirely Google-native, and avoids adding an API key or external configuration.

## Local checks and deployment

Google Apps Script services only exist in Google's runtime, so local tests use small mocks and exercise the pure logic plus the selected-sheet property boundary. They do not connect to your Drive or alter a spreadsheet.

1. Install Node.js LTS on Windows: `winget install OpenJS.NodeJS.LTS`. Close and reopen the terminal after installation.
2. In this directory, run `npm install`, then `npm run check` and `npm test`.
3. To synchronise this folder with Apps Script, run `npm run clasp:login`, copy `.clasp.json.example` to `.clasp.json`, replace its placeholder with the **Apps Script project ID** from Project Settings, and run `npm run clasp:push`.

The `scriptId` used by clasp identifies the Apps Script project only. It is not a Google Sheets ID and does not replace the in-app spreadsheet selector. `.clasp.json` is ignored by Git to keep that project identifier local. Do not add a second Drive service through the editor; the manifest already records the required v3 service.

## Using it

Create the Drive folder using only the location, for example `EastVillageMarshes-1`. In a new tracker row, enter that initial location in **Final Location**, **Name**, or **Folder Name (Autofill)**. On scan, the tracker finds the folder, reads the earliest available video timestamp, fills the sheet, and renames the Drive folder to `20260920_EastVillageMarshes-1`. It also writes that dated name into column R, so future automatic scans continue to find it.

The first blank **VideoID** is assigned `5000`; each later blank ID receives the next number. A blank **Planned Location** is filled from **Final Location**. Existing video IDs and planned locations are never overwritten. The tracker derives a readable final location such as `East Village Marshes` and writes video filenames, recording date/time, duration, and the Drive link. Payment, status, backup, weather, notes, tips, and repeat columns remain untouched. At the end of the row, columns U:Z retain scanner metadata: video count, total size, combined recording timestamp, last update, error detail, and timestamp source.

Choose **Scan All Rows**, or open the tracker sheet itself and select a data row before choosing **Scan Selected Row**. `Refresh` bypasses the short-lived metadata cache. The optional automatic trigger runs every 15 minutes and keeps rows current while Status is blank, Planned, Uploading, or Uploaded. It deliberately stops changing rows whose Status is `Downloaded`, `Ready`, `Scheduled`, or `Live`; manual scan and refresh actions can still scan those rows. Apps Script clock timings are approximate rather than real-time.

The first `setup` after this update automatically migrates the original 13-column tracker layout into this 20-column production layout. It first creates a dated `Video Tracking Legacy Backup ...` tab, then retains the original folder, video title, recording date/time, duration, and Drive link data; workflow and editorial fields remain blank.

The configured drive path is `TWL-OS/RawVideos(AD)/<folder name>`. The folder is renamed only after at least one video has an available timestamp. To use another videographer, change only `VIDEOGRAPHER_FOLDER_NAME` in `CONFIG`, then run **Clear Cached Drive IDs** and `setup`. No spreadsheet ID belongs in source code.

## Selection and sharing

The selected sheet and cached folder IDs are stored in `PropertiesService.getUserProperties()`, not Script Properties. Each authorised user can select their own tracker, and every action runs using `SpreadsheetApp.openById` through `getTrackingSpreadsheet()`. A user who opens the script must independently have access to both the selected sheet and Drive folders; Apps Script runs as that user and does not bypass sharing permissions.

A container-bound Apps Script menu can only appear in the spreadsheet that hosts that script. It can write to a separately selected tracker, but Google Apps Script cannot inject its menu into an unrelated spreadsheet. For selected-row scanning, open the script from the selected tracking spreadsheet; from a different host spreadsheet use **Scan All Rows**. A domain-wide add-on is the Google-native path for placing this menu in every spreadsheet, but it requires an add-on deployment and is outside this copy-and-paste project.

## Metadata limits

The Advanced Drive API provides `videoMediaMetadata.durationMillis` once Drive has processed a video, so the script sums only those values. A video whose duration is unavailable is reported individually and the row becomes `PARTIAL`; it is never guessed. Drive's File resource provides `createdTime` and `modifiedTime`, but not an original camera capture timestamp for video. The tracker therefore uses `createdTime` only as an explicitly labelled low-confidence fallback; it does not treat upload order, filename order, or Drive created time as camera recording time. If no timestamp is available, the date/time columns remain empty.

Large files are never downloaded. Only Drive metadata is requested. Scan-all pauses before the Apps Script execution limit and schedules one continuation trigger. The log sheet records selections, scans, partial results, and errors.

## Troubleshooting

- **Drive is not defined**: restore the supplied `appsscript.json` and save the project so its Drive API v3 dependency is enabled.
- **Invalid field selection name**: the project has Drive API v2 enabled. Remove the existing Drive service, then save the supplied `appsscript.json`, which enables Drive API v3.
- **Drive API Invalid Value**: update `Code.gs` with the current version, save it, then run `setup` again. The scanner retries without shared-drive flags when an account rejects them.
- **Folder not found / multiple folders**: ensure exactly one `TWL-OS` and exactly one `RawVideos(AD)` in the required parent; clear cached Drive IDs after renaming or moving folders.
- **No videos or duration unavailable**: wait for Drive video processing to finish, then use Refresh.
- **Selected sheet unavailable**: share the spreadsheet and Drive folders with the user running the script, then select the sheet again.
- **Automatic scans do not run for a collaborator**: triggers execute under the account that created them. Each collaborator who needs automation should run `setup` after selecting a sheet they can access.
