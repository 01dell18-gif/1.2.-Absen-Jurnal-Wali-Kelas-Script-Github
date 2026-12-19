/**
 * ============================================================================
 * SIGURU — Sistem Informasi Guru Terpadu (Absensi Murid & Jurnal KBM)
 * Dual-Host Backend: Google Apps Script Web App API (doGet / doPost / rpcCall)
 * Database Spreadsheet : 1pSL4ujUsXoD5x0tMw2slyftgCGxMnbOXVFo-VYWhNUQ
 * Google Drive Folder  : 1hTK1TcaEH0Etrc8SQgIdSHp-Z8u-9xuq
 * ============================================================================
 */

var CONFIG = {
  APP_NAME: 'SIGURU',
  SCHEMA_VERSION: '3.8.1',
  SPREADSHEET_ID: '1pSL4ujUsXoD5x0tMw2slyftgCGxMnbOXVFo-VYWhNUQ',
  UPLOAD_FOLDER_ID: '1hTK1TcaEH0Etrc8SQgIdSHp-Z8u-9xuq',
  DEFAULT_LOGO_ID: '1GUfUommgYjV-cnhU0tTB8kRJy8iXagkI',
  DEFAULT_KOP_ID: '1Z80pVGJv9v-GFwjE1_kBi_G9uRlR2gN7',
  DEFAULT_TTD_KEPSEK_ID: '1GUfUommgYjV-cnhU0tTB8kRJy8iXagkI',
  TIMEZONE: 'Asia/Makassar',
  CACHE_TTL_SEC: 600,
  CHUNK_SIZE_CHARS: 80000,
  MAX_CACHE_CHUNKS: 10,
  SESSION_TTL_HOURS: 168
};

var _SS_MEMO = null;
var _REQ_MEMO = {};

var SHEETS = {
  PENGATURAN: 'Pengaturan',
  MURID_GURU: 'DataMuridGuru',
  PERANGKAT_KELAS: 'DataPerangkatKelas',
  ABSENSI: 'HasilAbsen',
  JURNAL: 'DataJurnalGlobal',
  JURNAL_MURID: 'JurnalMurid',
  USERS: 'DataUser',
  SESSIONS: 'Sessions'
};

var HEADERS = {
  Pengaturan: [
    'Nama Sekolah', 'URL Logo Sekolah', 'Mata Pelajaran', 'Kelas', 'Tahun Ajaran',
    'Kop Surat', 'Tahun Ajaran Aktif', 'Semester Aktif', 'Link Hasil Absen',
    'Link Hasil Jurnal', 'Link Hasil Jurnal Murid', 'Folder ID Drive', 'Kepala Sekolah', 'NIP Kepala Sekolah',
    'TTD Kepala Sekolah', 'Alamat Sekolah', 'Kontak Sekolah', 'Kelas Mode Publik'
  ],
  DataMuridGuru: [
    'NISN', 'Nama Murid', 'Jenis Kelamin', 'Kelas', '', 'Nama Guru', 'NIP', 'MuridID', 'GuruID'
  ],
  DataPerangkatKelas: [
    'PerangkatID', 'MuridID', 'NISN', 'Nama Murid', 'Jenis Kelamin', 'Kelas', 'Jabatan', 'UpdatedAt'
  ],
  HasilAbsen: [
    'NISN', 'Nama Murid', 'Jenis Kelamin', 'Kelas', 'Tanggal', 'Keterangan',
    'Mata Pelajaran', 'Semester', 'Tahun Ajaran', 'Nama Guru',
    'AbsensiID', 'SesiKey', 'DiinputOleh', 'UpdatedAt'
  ],
  DataJurnalGlobal: [
    'Tanggal', 'Nama Guru', 'Semester', 'Tahun Ajaran', 'Mata Pelajaran',
    'Jam Ke', 'Kelas', 'Pertemuan Ke', 'Model Pembelajaran', 'Materi Pembelajaran',
    'Murid Tidak Hadir', 'Ketuntasan Materi', 'Bukti Kegiatan', 'Timestamp',
    'JurnalID', 'BuktiMode', 'BuktiJson', 'TtdDataUrl', 'DiinputOleh', 'UpdatedAt'
  ],
  JurnalMurid: [
    'JurnalMuridID', 'Tanggal', 'Tahun Ajaran', 'Semester', 'Kelas',
    'Nama Pembuat Jurnal', 'Ketidakhadiran', 'Deskripsi Jurnal', 'Bukti Kegiatan',
    'BuktiMode', 'BuktiJson', 'DiinputOleh', 'Timestamp', 'UpdatedAt'
  ],
  DataUser: [
    'No', 'Username', 'Password', 'Roll', 'Nama Guru', 'NIP', 'Foto Guru',
    'UserID', 'Kelas', 'PasswordHash', 'Salt', 'PasswordEnc', 'Status',
    'TtdDataUrl', 'CreatedAt', 'LastLogin'
  ],
  Sessions: [
    'Token', 'UserID', 'Username', 'NamaLengkap', 'Role', 'Kelas', 'ExpiresAt', 'CreatedAt'
  ]
};

var TEXT_COLUMNS = {
  Pengaturan: ['Tahun Ajaran', 'Tahun Ajaran Aktif', 'NIP Kepala Sekolah', 'Folder ID Drive'],
  DataMuridGuru: ['NISN', 'NIP', 'MuridID', 'GuruID'],
  DataPerangkatKelas: ['PerangkatID', 'MuridID', 'NISN', 'UpdatedAt'],
  HasilAbsen: ['NISN', 'Tanggal', 'Tahun Ajaran', 'AbsensiID', 'SesiKey'],
  DataJurnalGlobal: ['Tanggal', 'Tahun Ajaran', 'Jam Ke', 'Pertemuan Ke', 'Timestamp', 'JurnalID'],
  JurnalMurid: ['JurnalMuridID', 'Tanggal', 'Tahun Ajaran', 'Timestamp', 'UpdatedAt'],
  DataUser: ['Username', 'Password', 'NIP', 'Kelas', 'UserID'],
  Sessions: ['Token', 'UserID', 'Username', 'Kelas', 'ExpiresAt', 'CreatedAt']
};

var SHEET_HDR_CACHE_ = {};

/* ==================== ENTRYPOINTS (DUAL-MODE) ==================== */

function doGet(e) {
  var params = (e && e.parameter) ? e.parameter : {};
  var action = String(params.action || '').trim();
  if (!action) {
    if (String(params.format || '').toLowerCase() === 'json') {
      return jsonResponse_(handleApiRaw_('health', {}));
    }
    var h = HtmlService.createHtmlOutput(
      '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>SIGURU Backend API</title></head><body style="font-family:system-ui,sans-serif;background:#f8fafc;color:#0f172a;padding:32px;max-width:640px;margin:auto">' +
      '<div style="background:#fff;border:1px solid #cbd5e1;border-radius:16px;padding:24px">' +
      '<h1 style="margin:0 0 8px;font-size:20px;color:#0f766e">SIGURU Dual-Host API Aktif</h1>' +
      '<p style="margin:0 0 12px;font-size:14px;color:#475569">Layanan backend Google Apps Script berjalan normal dan siap melayani frontend eksternal (GitHub Pages / Google Sites).</p>' +
      '<div style="font-size:12px;background:#f1f5f9;padding:12px;border-radius:10px;font-family:monospace">' +
      'Schema: v' + CONFIG.SCHEMA_VERSION + '<br>Spreadsheet ID: ' + CONFIG.SPREADSHEET_ID + '<br>Status: OK' +
      '</div></div></body></html>'
    ).setTitle('SIGURU Backend API').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    return h;
  }
  return jsonResponse_(handleApiRaw_(action, params));
}

function doPost(e) {
  var payload = {};
  try {
    if (e && e.postData && e.postData.contents) {
      payload = JSON.parse(e.postData.contents);
    }
  } catch (err) {
    return jsonResponse_({ ok: false, error: 'Payload JSON tidak valid: ' + err.message });
  }
  var action = String((payload && payload.action) || (e && e.parameter && e.parameter.action) || '').trim();
  return jsonResponse_(handleApiRaw_(action, payload || {}));
}

function rpcCall(action, payload) {
  return handleApiRaw_(action, payload || {});
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function handleApiRaw_(action, payload) {
  payload = payload || {};
  try {
    switch (action) {
      case 'health':
        autoSyncSchemaAndHeal_(false);
        return {
          ok: true,
          service: 'SIGURU Dual-Host API',
          schemaVersion: CONFIG.SCHEMA_VERSION,
          version: getDataVersion_(),
          timestamp: nowIso_(),
          spreadsheetId: CONFIG.SPREADSHEET_ID
        };
      case 'setupSheets':
        return setupSheetsEndpoint(payload.token);
      case 'getDataVersion':
        return { ok: true, version: getDataVersion_() };
      case 'getPublicBootstrap':
        return getPublicBootstrap(payload);
      case 'getBootstrap':
        return getBootstrap(payload.token, payload);
      case 'getAssetDataUrl':
        return getAssetDataUrl(payload.fileId || payload.url || '');
      case 'login':
        return loginUser(payload);
      case 'logout':
        return logoutUser(payload.token);
      case 'verifySession':
        return verifySessionEndpoint(payload.token);
      case 'clearCache':
        return clearServerCache(payload.token);

      // Absensi
      case 'getExistingPresensiForClass':
        return getExistingPresensiForClassEndpoint(payload.token, payload);
      case 'submitAbsensi':
        return submitAbsensiEndpoint(payload.token, payload);
      case 'getRekapAbsen':
        return getRekapAbsenEndpoint(payload.token, payload);
      case 'updateRekapAbsen':
        return updateRekapAbsenEndpoint(payload.token, payload);
      case 'deleteRekapAbsen':
        return deleteRekapAbsenEndpoint(payload.token, payload);

      // Jurnal Guru
      case 'getAutoPertemuan':
        return getAutoPertemuanEndpoint(payload.token, payload);
      case 'getAbsensiForJurnal':
        return getAbsensiForJurnalEndpoint(payload.token, payload);
      case 'submitJurnal':
        return submitJurnalEndpoint(payload.token, payload);
      case 'getHasilJurnal':
        return getHasilJurnalEndpoint(payload.token, payload);
      case 'updateJurnal':
        return updateJurnalEndpoint(payload.token, payload);
      case 'deleteJurnal':
        return deleteJurnalEndpoint(payload.token, payload);

      // Jurnal Murid
      case 'submitJurnalMurid':
        return submitJurnalMuridEndpoint(payload.token, payload);
      case 'getHasilJurnalMurid':
        return getHasilJurnalMuridEndpoint(payload.token, payload);
      case 'updateJurnalMurid':
        return updateJurnalMuridEndpoint(payload.token, payload);
      case 'deleteJurnalMurid':
        return deleteJurnalMuridEndpoint(payload.token, payload);

      // Drive
      case 'uploadFileToDrive':
        return uploadFileToDriveEndpoint(payload.token, payload);
      case 'deleteFileFromDrive':
        return deleteFileFromDriveEndpoint(payload.token, payload);

      // Master Data (Admin) & Perangkat Kelas
      case 'getMasterData':
        return getMasterDataEndpoint(payload.token);
      case 'getPerangkatKelas':
        return getPerangkatKelasEndpoint(payload.token, payload);
      case 'upsertPerangkatKelas':
        return upsertPerangkatKelasEndpoint(payload.token, payload);
      case 'bulkAddPerangkatKelas':
        return bulkAddPerangkatKelasEndpoint(payload.token, payload);
      case 'deletePerangkatKelas':
        return deletePerangkatKelasEndpoint(payload.token, payload);
      case 'upsertStudent':
        return upsertStudentEndpoint(payload.token, payload);
      case 'deleteStudent':
        return deleteStudentEndpoint(payload.token, payload);
      case 'upsertTeacher':
        return upsertTeacherEndpoint(payload.token, payload);
      case 'deleteTeacher':
        return deleteTeacherEndpoint(payload.token, payload);
      case 'importDataMuridGuru':
        return importDataMuridGuruEndpoint(payload.token, payload);

      // Users & Profile
      case 'getUsers':
        return getUsersEndpoint(payload.token, payload);
      case 'saveUser':
        return saveUserEndpoint(payload.token, payload);
      case 'deleteUser':
        return deleteUserEndpoint(payload.token, payload);
      case 'importUsersFromExcel':
        return importUsersFromExcelEndpoint(payload.token, payload);
      case 'updateProfile':
        return updateProfileEndpoint(payload.token, payload);

      // Pengaturan (Admin)
      case 'getPengaturan':
        return getPengaturanEndpoint(payload.token, payload);
      case 'savePengaturan':
        return savePengaturanEndpoint(payload.token, payload);
      case 'resetSystemData':
        return resetSystemDataEndpoint(payload.token, payload);

      default:
        return { ok: false, error: 'Action tidak dikenali: ' + action };
    }
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

/* ==================== SPREADSHEET, LOCK & CACHE HELPERS ==================== */

function getSpreadsheet_() {
  if (!_SS_MEMO) {
    _SS_MEMO = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  }
  return _SS_MEMO;
}

function nowIso_() {
  return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function todayYmd_() {
  return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
}

function getAutoSemester_(dateStr) {
  var m = 0;
  if (dateStr && String(dateStr).indexOf('-') !== -1) {
    var parts = String(dateStr).split('-');
    if (parts.length >= 2) m = parseInt(parts[1], 10) || 0;
  }
  if (!m) {
    m = parseInt(Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'M'), 10);
  }
  return (m >= 7 && m <= 12) ? 'Ganjil' : 'Genap';
}

function withScriptLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    throw new Error('Server sedang sibuk memproses antrean. Silakan coba lagi beberapa detik.');
  }
  try {
    return fn();
  } finally {
    try { SpreadsheetApp.flush(); } catch (e) {}
    lock.releaseLock();
  }
}

function getDataVersion_() {
  var props = PropertiesService.getScriptProperties();
  var v = props.getProperty('DATA_VERSION');
  if (!v) {
    v = String(Date.now());
    props.setProperty('DATA_VERSION', v);
  }
  return v;
}

function expandChunkKeys_(baseKeys) {
  var all = [];
  (baseKeys || []).forEach(function (k) {
    all.push(k);
    for (var i = 0; i < CONFIG.MAX_CACHE_CHUNKS; i++) {
      all.push(k + '__C' + i);
    }
  });
  return all;
}

function bumpDataVersion_(extraKeys, targetSheets) {
  _REQ_MEMO = {};
  var v = String(Date.now());
  PropertiesService.getScriptProperties().setProperty('DATA_VERSION', v);
  try {
    var cache = CacheService.getScriptCache();
    var baseKeys = ['PUB_BOOT', 'PENGATURAN_MAP', 'MASTER_DATA'];
    if (Array.isArray(targetSheets) && targetSheets.length) {
      targetSheets.forEach(function (sn) { baseKeys.push('ROWCACHE_' + sn); });
    } else {
      Object.keys(SHEETS).forEach(function (k) {
        baseKeys.push('ROWCACHE_' + SHEETS[k]);
      });
    }
    if (extraKeys && extraKeys.length) {
      baseKeys = baseKeys.concat(extraKeys);
    }
    cache.removeAll(expandChunkKeys_(baseKeys));
  } catch (e) {}
  return v;
}

function cacheGetJson_(key) {
  try {
    var cache = CacheService.getScriptCache();
    var raw = cache.get(key);
    if (!raw) return null;
    var parsed = JSON.parse(raw);
    if (parsed && parsed.__chunked && parsed.chunks > 0) {
      var chunkKeys = [];
      for (var i = 0; i < parsed.chunks; i++) chunkKeys.push(key + '__C' + i);
      var map = cache.getAll(chunkKeys);
      var combined = '';
      for (var j = 0; j < chunkKeys.length; j++) {
        if (!map[chunkKeys[j]]) return null;
        combined += map[chunkKeys[j]];
      }
      return JSON.parse(combined);
    }
    return parsed;
  } catch (e) {
    return null;
  }
}

function cachePutJson_(key, obj, ttl) {
  try {
    var cache = CacheService.getScriptCache();
    var raw = JSON.stringify(obj);
    var useTtl = ttl || CONFIG.CACHE_TTL_SEC;
    if (raw.length <= CONFIG.CHUNK_SIZE_CHARS) {
      cache.put(key, raw, useTtl);
      return;
    }
    var n = Math.ceil(raw.length / CONFIG.CHUNK_SIZE_CHARS);
    if (n <= CONFIG.MAX_CACHE_CHUNKS) {
      var batch = {};
      for (var i = 0; i < n; i++) {
        batch[key + '__C' + i] = raw.slice(i * CONFIG.CHUNK_SIZE_CHARS, (i + 1) * CONFIG.CHUNK_SIZE_CHARS);
      }
      batch[key] = JSON.stringify({ __chunked: true, chunks: n });
      cache.putAll(batch, useTtl);
    }
  } catch (e) {}
}

function readSheetCached_(sheetName, forceFresh) {
  var memKey = 'SHEET_' + sheetName;
  if (!forceFresh && _REQ_MEMO[memKey]) return _REQ_MEMO[memKey];
  var key = 'ROWCACHE_' + sheetName;
  if (!forceFresh) {
    var cached = cacheGetJson_(key);
    if (cached && Array.isArray(cached)) {
      _REQ_MEMO[memKey] = cached;
      return cached;
    }
  }
  var rows = readSheetRows_(sheetName);
  _REQ_MEMO[memKey] = rows;
  cachePutJson_(key, rows, CONFIG.CACHE_TTL_SEC);
  return rows;
}

/* ==================== NORMALIZATION & CELL SANITIZATION ==================== */

function padNisn10_(val) {
  var s = String(val || '').replace(/'/g, '').trim();
  if (!s) return '';
  if (/^\d+$/.test(s) && s.length < 10) {
    while (s.length < 10) s = '0' + s;
  }
  return s;
}

function normalizeGenderShort_(val) {
  var s = String(val || '').trim().toUpperCase();
  if (s === 'L' || s === 'LAKI-LAKI' || s === 'LAKI' || s === 'PRIA') return 'L';
  if (s === 'P' || s === 'PEREMPUAN' || s === 'WANITA') return 'P';
  return String(val || '').trim();
}

function normalizeKeteranganAbsen_(val) {
  var s = String(val || '').trim().toLowerCase();
  if (s === 'h' || s === 'hadir') return 'Hadir';
  if (s === 's' || s === 'sakit') return 'Sakit';
  if (s === 'i' || s === 'izin' || s === 'ijin') return 'Izin';
  if (s === 'a' || s === 'alpa' || s === 'alpha') return 'Alpa';
  if (s.indexOf('dispen') !== -1 || s === 'd') return 'Dispen';
  return String(val || 'Hadir').trim() || 'Hadir';
}

function normalizeRole_(val) {
  var s = String(val || '').trim().toLowerCase();
  if (s === 'admin' || s === 'administrator') return 'Admin';
  if (s === 'guru mapel' || s === 'gurumapel') return 'Guru Mapel';
  if (s === 'murid' || s === 'siswa') return 'Murid';
  if (s === 'guru' || s === 'staf') return 'Guru';
  return String(val || 'Guru').trim() || 'Guru';
}

function generateRandomCode_(len) {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var out = '';
  for (var i = 0; i < (len || 6); i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

function sanitizeCellForSheet_(val, isTextCol) {
  if (val === null || val === undefined) return '';
  var s = String(val);
  if (s === '') return '';
  if (/^[=+\-@\t\r]/.test(s)) {
    return "'" + s;
  }
  if (isTextCol) {
    return "'" + (s.charAt(0) === "'" ? s.substring(1) : s);
  }
  return val;
}

function unsanitizeCell_(val) {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, CONFIG.TIMEZONE, 'yyyy-MM-dd');
  }
  var s = String(val);
  if (s.charAt(0) === "'") {
    return s.substring(1);
  }
  return s;
}

function stripRowMeta_(row) {
  var out = {};
  Object.keys(row).forEach(function (k) {
    if (k !== '_rowIndex') out[k] = row[k];
  });
  return out;
}

/* ==================== HEADER-MAPPED SHEET ENGINE ==================== */

function ensureSheet_(ss, name) {
  var sh = ss.getSheetByName(name);
  var expected = HEADERS[name] || [];
  if (!sh) {
    sh = ss.insertSheet(name);
    if (expected.length) {
      sh.getRange(1, 1, 1, expected.length).setValues([expected]).setFontWeight('bold');
      sh.setFrozenRows(1);
      SHEET_HDR_CACHE_[name] = expected.slice();
    }
    return sh;
  }
  if (sh.getLastRow() === 0 && expected.length) {
    sh.getRange(1, 1, 1, expected.length).setValues([expected]).setFontWeight('bold');
    sh.setFrozenRows(1);
    SHEET_HDR_CACHE_[name] = expected.slice();
    return sh;
  }
  if (expected.length) {
    var lastCol = sh.getLastColumn();
    var curHeaders = lastCol > 0
      ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h || '').trim(); })
      : [];

    // Khusus sheet Pengaturan: kolom G (index 6) & H (index 7) sering kosong di template lama
    if (name === SHEETS.PENGATURAN && curHeaders.length >= 8) {
      var fixedEmpty = false;
      if (!curHeaders[6]) {
        curHeaders[6] = 'Tahun Ajaran Aktif';
        sh.getRange(1, 7).setValue('Tahun Ajaran Aktif').setFontWeight('bold');
        fixedEmpty = true;
      }
      if (!curHeaders[7]) {
        curHeaders[7] = 'Semester Aktif';
        sh.getRange(1, 8).setValue('Semester Aktif').setFontWeight('bold');
        fixedEmpty = true;
      }
      if (fixedEmpty) SHEET_HDR_CACHE_[name] = curHeaders.slice();
    }

    var curMap = {};
    curHeaders.forEach(function (h) { if (h) curMap[h] = true; });
    var missing = [];
    for (var i = 0; i < expected.length; i++) {
      var colName = expected[i];
      if (!colName) continue; // Abaikan kolom pemisah kosong (mis. DataMuridGuru col E)
      if (!curMap[colName]) missing.push(colName);
    }
    if (missing.length) {
      sh.getRange(1, lastCol + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
      curHeaders = curHeaders.concat(missing);
    }
    SHEET_HDR_CACHE_[name] = curHeaders;
  }
  return sh;
}

function getSheetActualHeaders_(sheetName) {
  if (SHEET_HDR_CACHE_[sheetName] && SHEET_HDR_CACHE_[sheetName].length) {
    return SHEET_HDR_CACHE_[sheetName];
  }
  var ss = getSpreadsheet_();
  ensureSheet_(ss, sheetName);
  return SHEET_HDR_CACHE_[sheetName] || HEADERS[sheetName] || [];
}

function readSheetRows_(sheetName) {
  var ss = getSpreadsheet_();
  var sh = ss.getSheetByName(sheetName);
  if (!sh) {
    sh = ensureSheet_(ss, sheetName);
  } else if (PropertiesService.getScriptProperties().getProperty('SCHEMA_VERSION') !== CONFIG.SCHEMA_VERSION) {
    sh = ensureSheet_(ss, sheetName);
  }
  var values = sh.getDataRange().getValues();
  if (!values || values.length < 2) {
    if (values && values.length === 1 && !SHEET_HDR_CACHE_[sheetName]) {
      SHEET_HDR_CACHE_[sheetName] = values[0].map(function (h) { return String(h || '').trim(); });
    }
    return [];
  }
  var hdr = values[0];
  SHEET_HDR_CACHE_[sheetName] = hdr.map(function (h) { return String(h || '').trim(); });
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var rowObj = { _rowIndex: r + 1 };
    var empty = true;
    for (var c = 0; c < hdr.length; c++) {
      var key = SHEET_HDR_CACHE_[sheetName][c];
      if (!key) continue;
      var v = unsanitizeCell_(values[r][c]);
      if (v !== '') empty = false;
      rowObj[key] = v;
    }
    if (!empty) rows.push(rowObj);
  }
  return rows;
}

function buildRowArray_(sheetName, obj) {
  var hdr = getSheetActualHeaders_(sheetName);
  var textCols = TEXT_COLUMNS[sheetName] || [];
  var arr = [];
  for (var i = 0; i < hdr.length; i++) {
    var col = String(hdr[i] || '').trim();
    if (!col) {
      arr.push('');
      continue;
    }
    var isText = textCols.indexOf(col) !== -1;
    arr.push(sanitizeCellForSheet_(obj[col] !== undefined ? obj[col] : '', isText));
  }
  return arr;
}

function appendSheetRow_(sheetName, obj) {
  var ss = getSpreadsheet_();
  var sh = ensureSheet_(ss, sheetName);
  var arr = buildRowArray_(sheetName, obj);
  sh.appendRow(arr);
}

function updateSheetRow_(sheetName, rowIndex, obj) {
  var ss = getSpreadsheet_();
  var sh = ensureSheet_(ss, sheetName);
  var arr = buildRowArray_(sheetName, obj);
  sh.getRange(rowIndex, 1, 1, arr.length).setValues([arr]);
}

function deleteRowsBatch_(sheet, shouldDeleteFn) {
  var values = sheet.getDataRange().getValues();
  if (values.length <= 1) return 0;
  var headers = values[0];
  var kept = [headers];
  var removed = 0;
  for (var r = 1; r < values.length; r++) {
    var obj = { _rowIndex: r + 1 };
    for (var c = 0; c < headers.length; c++) {
      var key = String(headers[c] || '').trim();
      if (key) obj[key] = unsanitizeCell_(values[r][c]);
    }
    if (shouldDeleteFn(obj)) {
      removed++;
    } else {
      kept.push(values[r]);
    }
  }
  if (removed > 0) {
    sheet.clearContents();
    sheet.getRange(1, 1, kept.length, kept[0].length).setValues(kept);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return removed;
}

/* ==================== SCHEMA HEALING & LEGACY MIGRATION ==================== */

function autoSyncSchemaAndHeal_(forceRun) {
  var props = PropertiesService.getScriptProperties();
  if (!forceRun && props.getProperty('SCHEMA_VERSION') === CONFIG.SCHEMA_VERSION) {
    return false;
  }
  return withScriptLock_(function () {
    if (!forceRun && props.getProperty('SCHEMA_VERSION') === CONFIG.SCHEMA_VERSION) {
      return false;
    }
    SHEET_HDR_CACHE_ = {};
    var ss = getSpreadsheet_();
    var created = [];
    Object.keys(SHEETS).forEach(function (k) {
      var name = SHEETS[k];
      var existed = !!ss.getSheetByName(name);
      ensureSheet_(ss, name);
      if (!existed) created.push(name);
    });

    seedPengaturanDefaultsIfEmpty_();
    // Sinkronisasi awal Semester Aktif ke Otomatis bila sebelumnya statis tidak sesuai bulan berjalan
    var pSh = ensureSheet_(ss, SHEETS.PENGATURAN);
    var pRows = readSheetRows_(SHEETS.PENGATURAN);
    if (pRows.length) {
      var curSemRaw = String(pRows[0]['Semester Aktif'] || '').trim();
      var autoSemNow = getAutoSemester_();
      if (!curSemRaw || (curSemRaw !== 'Otomatis' && curSemRaw !== autoSemNow)) {
        var pHdr = getSheetActualHeaders_(SHEETS.PENGATURAN);
        var semColIdx = pHdr.indexOf('Semester Aktif') + 1;
        if (semColIdx > 0) pSh.getRange(2, semColIdx).setValue('Otomatis');
      }
    }
    healDataUserRows_();
    healDataMuridGuruRows_();
    healHasilAbsenRows_();
    healDataJurnalRows_();

    props.setProperty('SCHEMA_VERSION', CONFIG.SCHEMA_VERSION);
    bumpDataVersion_();
    return created;
  });
}

function seedPengaturanDefaultsIfEmpty_() {
  var ss = getSpreadsheet_();
  var sh = ensureSheet_(ss, SHEETS.PENGATURAN);
  if (sh.getLastRow() <= 1) {
    appendSheetRow_(SHEETS.PENGATURAN, {
      'Nama Sekolah': 'SMK Negeri FYJ Channel',
      'URL Logo Sekolah': CONFIG.DEFAULT_LOGO_ID ? ('https://drive.google.com/thumbnail?id=' + CONFIG.DEFAULT_LOGO_ID) : '',
      'Mata Pelajaran': 'Matematika',
      'Kelas': 'X',
      'Tahun Ajaran': '2026/2027',
      'Kop Surat': CONFIG.DEFAULT_KOP_ID ? ('https://drive.google.com/thumbnail?id=' + CONFIG.DEFAULT_KOP_ID) : '',
      'Tahun Ajaran Aktif': '2026/2027',
      'Semester Aktif': 'Otomatis',
      'Link Hasil Absen': '',
      'Link Hasil Jurnal': '',
      'Link Hasil Jurnal Murid': '',
      'Folder ID Drive': CONFIG.UPLOAD_FOLDER_ID,
      'Kepala Sekolah': 'Kepala Sekolah',
      'NIP Kepala Sekolah': '-',
      'TTD Kepala Sekolah': CONFIG.DEFAULT_TTD_KEPSEK_ID ? ('https://drive.google.com/thumbnail?id=' + CONFIG.DEFAULT_TTD_KEPSEK_ID) : '',
      'Alamat Sekolah': '',
      'Kontak Sekolah': ''
    });
  }
}

function healDataUserRows_() {
  var rows = readSheetRows_(SHEETS.USERS);
  var now = nowIso_();
  var hasValidAdmin = false;

  rows.forEach(function (u, idx) {
    var changed = false;
    if (!u.Username) return;

    u.Roll = normalizeRole_(u.Roll || 'Guru');
    if (!u.UserID) {
      u.UserID = 'USR-' + generateRandomCode_(6);
      changed = true;
    }
    if (!u.No) {
      u.No = idx + 1;
      changed = true;
    }
    if (!u.Status || (String(u.Status).toUpperCase() !== 'AKTIF' && String(u.Status).toUpperCase() !== 'NONAKTIF')) {
      u.Status = 'AKTIF';
      changed = true;
    }
    if (!u.CreatedAt) {
      u.CreatedAt = now;
      changed = true;
    }
    // Migrasi kelas Murid yang sebelumnya disimpan di kolom Foto Guru (kolom G)
    if (u.Roll === 'Murid' && !u.Kelas && u['Foto Guru'] && String(u['Foto Guru']).indexOf('http') === -1 && String(u['Foto Guru']).indexOf('data:') === -1) {
      u.Kelas = String(u['Foto Guru']).trim();
      changed = true;
    }
    // Migrasi password plaintext menjadi salted SHA-256 + PasswordEnc vault
    var rawPw = String(u.Password || '').trim();
    if (rawPw && rawPw !== '***' && rawPw !== 'HASHED' && !u.PasswordHash) {
      var salt = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
      u.Salt = salt;
      u.PasswordHash = hashPassword_(rawPw, salt);
      u.PasswordEnc = encryptVaultText_(rawPw, salt);
      u.Password = '***';
      changed = true;
    } else if (rawPw && rawPw !== '***' && rawPw !== 'HASHED' && u.PasswordHash) {
      // Jika admin baru saja mengedit password langsung di Spreadsheet secara manual
      var testHash = hashPassword_(rawPw, u.Salt || '');
      if (testHash !== u.PasswordHash) {
        var newSalt = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
        u.Salt = newSalt;
        u.PasswordHash = hashPassword_(rawPw, newSalt);
        u.PasswordEnc = encryptVaultText_(rawPw, newSalt);
      }
      u.Password = '***';
      changed = true;
    }

    if (u.Roll === 'Admin' && u.PasswordHash && String(u.Status).toUpperCase() === 'AKTIF') {
      hasValidAdmin = true;
    }
    if (changed) {
      updateSheetRow_(SHEETS.USERS, u._rowIndex, u);
    }
  });

  if (!hasValidAdmin) {
    // Pastikan sistem tidak pernah terkunci bila belum ada Admin ber-password valid
    var existingAdminRow = null;
    for (var i = 0; i < rows.length; i++) {
      if (normalizeRole_(rows[i].Roll) === 'Admin' && String(rows[i].Username || '').toLowerCase() === 'admin') {
        existingAdminRow = rows[i];
        break;
      }
    }
    var defSalt = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
    var defPass = 'Admin@2026';
    if (existingAdminRow) {
      existingAdminRow.Salt = defSalt;
      existingAdminRow.PasswordHash = hashPassword_(defPass, defSalt);
      existingAdminRow.PasswordEnc = encryptVaultText_(defPass, defSalt);
      existingAdminRow.Password = '***';
      existingAdminRow.Status = 'AKTIF';
      updateSheetRow_(SHEETS.USERS, existingAdminRow._rowIndex, existingAdminRow);
    } else {
      appendSheetRow_(SHEETS.USERS, {
        No: rows.length + 1,
        Username: 'admin',
        Password: '***',
        Roll: 'Admin',
        'Nama Guru': 'Administrator',
        NIP: '-',
        'Foto Guru': '',
        UserID: 'USR-ADMIN-001',
        Kelas: '',
        PasswordHash: hashPassword_(defPass, defSalt),
        Salt: defSalt,
        PasswordEnc: encryptVaultText_(defPass, defSalt),
        Status: 'AKTIF',
        TtdDataUrl: '',
        CreatedAt: now,
        LastLogin: ''
      });
    }
  }
}

function healDataMuridGuruRows_() {
  var ss = getSpreadsheet_();
  var sh = ensureSheet_(ss, SHEETS.MURID_GURU);
  var lr = sh.getLastRow();
  var hdr = getSheetActualHeaders_(SHEETS.MURID_GURU);
  if (lr < 2) return;
  var grid = sh.getRange(2, 1, lr - 1, hdr.length).getValues();
  var idxNisn = hdr.indexOf('NISN');
  var idxNamaM = hdr.indexOf('Nama Murid');
  var idxJk = hdr.indexOf('Jenis Kelamin');
  var idxMId = hdr.indexOf('MuridID');
  var idxNamaG = hdr.indexOf('Nama Guru');
  var idxGId = hdr.indexOf('GuruID');
  var dirty = false;

  for (var i = 0; i < grid.length; i++) {
    var namaM = idxNamaM !== -1 ? String(unsanitizeCell_(grid[i][idxNamaM]) || '').trim() : '';
    if (namaM) {
      if (idxNisn !== -1) {
        var rawN = unsanitizeCell_(grid[i][idxNisn]);
        var pad = padNisn10_(rawN);
        if (pad && pad !== rawN) { grid[i][idxNisn] = sanitizeCellForSheet_(pad, true); dirty = true; }
      }
      if (idxJk !== -1) {
        var rawJk = unsanitizeCell_(grid[i][idxJk]);
        var jk = normalizeGenderShort_(rawJk);
        if (jk && jk !== rawJk) { grid[i][idxJk] = jk; dirty = true; }
      }
      if (idxMId !== -1 && !String(unsanitizeCell_(grid[i][idxMId]) || '').trim()) {
        grid[i][idxMId] = sanitizeCellForSheet_('MRD-' + generateRandomCode_(6), true);
        dirty = true;
      }
    }
    var namaG = idxNamaG !== -1 ? String(unsanitizeCell_(grid[i][idxNamaG]) || '').trim() : '';
    if (namaG && idxGId !== -1 && !String(unsanitizeCell_(grid[i][idxGId]) || '').trim()) {
      grid[i][idxGId] = sanitizeCellForSheet_('GRU-' + generateRandomCode_(6), true);
      dirty = true;
    }
  }
  if (dirty) sh.getRange(2, 1, grid.length, hdr.length).setValues(grid);
}

function healHasilAbsenRows_() {
  var ss = getSpreadsheet_();
  var sh = ensureSheet_(ss, SHEETS.ABSENSI);
  var lr = sh.getLastRow();
  var hdr = getSheetActualHeaders_(SHEETS.ABSENSI);
  if (lr < 2) return;
  var grid = sh.getRange(2, 1, lr - 1, hdr.length).getValues();
  var idxNisn = hdr.indexOf('NISN');
  var idxKls = hdr.indexOf('Kelas');
  var idxTgl = hdr.indexOf('Tanggal');
  var idxKet = hdr.indexOf('Keterangan');
  var idxMpl = hdr.indexOf('Mata Pelajaran');
  var idxSem = hdr.indexOf('Semester');
  var idxTa = hdr.indexOf('Tahun Ajaran');
  var idxGuru = hdr.indexOf('Nama Guru');
  var idxId = hdr.indexOf('AbsensiID');
  var idxSesi = hdr.indexOf('SesiKey');
  var idxUpd = hdr.indexOf('UpdatedAt');
  var now = nowIso_();
  var dirty = false;

  for (var i = 0; i < grid.length; i++) {
    var rowEmpty = true;
    for (var c = 0; c < hdr.length; c++) { if (String(grid[i][c] || '').trim() !== '') { rowEmpty = false; break; } }
    if (rowEmpty) continue;

    if (idxNisn !== -1) {
      var rawN = unsanitizeCell_(grid[i][idxNisn]);
      var pad = padNisn10_(rawN);
      if (pad && String(grid[i][idxNisn]) !== "'" + pad) {
        grid[i][idxNisn] = sanitizeCellForSheet_(pad, true);
        dirty = true;
      }
    }
    if (idxKet !== -1) {
      var rawK = unsanitizeCell_(grid[i][idxKet]);
      var ket = normalizeKeteranganAbsen_(rawK);
      if (ket && ket !== rawK) { grid[i][idxKet] = ket; dirty = true; }
    }
    if (idxId !== -1 && !String(unsanitizeCell_(grid[i][idxId]) || '').trim()) {
      grid[i][idxId] = sanitizeCellForSheet_('ABS-' + generateRandomCode_(8), true);
      dirty = true;
    }
    if (idxSesi !== -1 && !String(unsanitizeCell_(grid[i][idxSesi]) || '').trim()) {
      var tgl = idxTgl !== -1 ? unsanitizeCell_(grid[i][idxTgl]) : '';
      var kls = idxKls !== -1 ? unsanitizeCell_(grid[i][idxKls]) : '';
      var mpl = idxMpl !== -1 ? unsanitizeCell_(grid[i][idxMpl]) : '';
      var gru = idxGuru !== -1 ? unsanitizeCell_(grid[i][idxGuru]) : '';
      var sem = idxSem !== -1 ? unsanitizeCell_(grid[i][idxSem]) : '';
      var ta = idxTa !== -1 ? unsanitizeCell_(grid[i][idxTa]) : '';
      grid[i][idxSesi] = sanitizeCellForSheet_(makeAbsenSesiKey_(tgl, kls, mpl, gru, sem, ta), true);
      dirty = true;
    }
    if (idxUpd !== -1 && !String(unsanitizeCell_(grid[i][idxUpd]) || '').trim()) {
      grid[i][idxUpd] = now;
      dirty = true;
    }
  }
  if (dirty) sh.getRange(2, 1, grid.length, hdr.length).setValues(grid);
}

function healDataJurnalRows_() {
  var ss = getSpreadsheet_();
  var sh = ensureSheet_(ss, SHEETS.JURNAL);
  var lr = sh.getLastRow();
  var hdr = getSheetActualHeaders_(SHEETS.JURNAL);
  if (lr < 2) return;
  var grid = sh.getRange(2, 1, lr - 1, hdr.length).getValues();
  var idxBukti = hdr.indexOf('Bukti Kegiatan');
  var idxTs = hdr.indexOf('Timestamp');
  var idxId = hdr.indexOf('JurnalID');
  var idxMode = hdr.indexOf('BuktiMode');
  var idxJson = hdr.indexOf('BuktiJson');
  var idxUpd = hdr.indexOf('UpdatedAt');
  var now = nowIso_();
  var dirty = false;

  for (var i = 0; i < grid.length; i++) {
    var rowEmpty = true;
    for (var c = 0; c < hdr.length; c++) { if (String(grid[i][c] || '').trim() !== '') { rowEmpty = false; break; } }
    if (rowEmpty) continue;

    if (idxId !== -1 && !String(unsanitizeCell_(grid[i][idxId]) || '').trim()) {
      grid[i][idxId] = sanitizeCellForSheet_('JRN-' + generateRandomCode_(8), true);
      dirty = true;
    }
    if (idxJson !== -1 && !String(unsanitizeCell_(grid[i][idxJson]) || '').trim() && idxBukti !== -1) {
      var bText = unsanitizeCell_(grid[i][idxBukti]);
      if (bText) {
        var parsed = parseBuktiFromLegacyText_(bText);
        if (parsed.length) {
          if (idxMode !== -1) grid[i][idxMode] = 'URL';
          grid[i][idxJson] = JSON.stringify(parsed);
          dirty = true;
        }
      }
    }
    if (idxUpd !== -1 && !String(unsanitizeCell_(grid[i][idxUpd]) || '').trim()) {
      var tsVal = idxTs !== -1 ? unsanitizeCell_(grid[i][idxTs]) : '';
      grid[i][idxUpd] = tsVal || now;
      dirty = true;
    }
  }
  if (dirty) sh.getRange(2, 1, grid.length, hdr.length).setValues(grid);
}

function setupSheetsEndpoint(token) {
  var ss = getSpreadsheet_();
  var uSh = ss.getSheetByName(SHEETS.USERS);
  if (uSh && uSh.getLastRow() > 1) {
    requireRole_(token, ['Admin']);
  }
  var created = autoSyncSchemaAndHeal_(true) || [];
  return {
    ok: true,
    createdSheets: created,
    message: 'Struktur sheet dan data database berhasil diverifikasi & disinkronkan.',
    version: getDataVersion_()
  };
}

/* ==================== PASSWORD HASHING, VAULT & SESSIONS ==================== */

function hashPassword_(password, salt) {
  var raw = String(salt || '') + ':' + String(password || '');
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  return digest.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function getServerVaultKey_() {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('VAULT_SECRET_V1');
  if (!key) {
    key = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty('VAULT_SECRET_V1', key);
  }
  return key;
}

function xorVaultBytes_(bytes, salt, secret) {
  var out = [];
  var blockIdx = -1;
  var keyBytes = [];
  for (var i = 0; i < bytes.length; i++) {
    var bIdx = Math.floor(i / 32);
    if (bIdx !== blockIdx) {
      blockIdx = bIdx;
      keyBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, secret + ':' + String(salt || '') + ':' + bIdx, Utilities.Charset.UTF_8);
    }
    var x = (bytes[i] & 255) ^ (keyBytes[i % 32] & 255);
    out.push(x > 127 ? x - 256 : x);
  }
  return out;
}

function encryptVaultText_(plain, salt) {
  if (plain === null || plain === undefined || plain === '') return '';
  var rawBytes = Utilities.newBlob(String(plain), 'text/plain', 'p.txt').getBytes();
  var encBytes = xorVaultBytes_(rawBytes, salt, getServerVaultKey_());
  return 'v1:' + Utilities.base64Encode(encBytes);
}

function decryptVaultText_(cipher, salt) {
  var s = String(cipher || '').trim();
  if (!s || s.indexOf('v1:') !== 0) return '';
  try {
    var encBytes = Utilities.base64Decode(s.substring(3));
    var decBytes = xorVaultBytes_(encBytes, salt, getServerVaultKey_());
    return Utilities.newBlob(decBytes).getDataAsString('UTF-8');
  } catch (e) {
    return '';
  }
}

function loginUser(payload) {
  var username = String(payload.username || '').trim();
  var password = String(payload.password || '');
  if (!username || !password) {
    return { ok: false, error: 'Username dan password wajib diisi.' };
  }

  autoSyncSchemaAndHeal_(false);
  var users = readSheetRows_(SHEETS.USERS);
  var found = null;
  var unameLow = username.toLowerCase();
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].Username || '').trim().toLowerCase() === unameLow) {
      found = users[i];
      break;
    }
  }
  if (!found) {
    return { ok: false, error: 'Username atau password salah!' };
  }
  if (String(found.Status || 'AKTIF').trim().toUpperCase() !== 'AKTIF') {
    return { ok: false, error: 'Akun ini dinonaktifkan. Hubungi Administrator.' };
  }

  // Cek kecocokan salted SHA-256 atau legacy plaintext yang belum termigrasi
  var rawSheetPw = String(found.Password || '').trim();
  var passwordValid = false;
  if (found.PasswordHash && found.Salt) {
    passwordValid = (hashPassword_(password, found.Salt) === found.PasswordHash);
  }
  if (!passwordValid && rawSheetPw && rawSheetPw !== '***' && rawSheetPw !== 'HASHED') {
    passwordValid = (rawSheetPw === password);
  }
  if (!passwordValid) {
    return { ok: false, error: 'Username atau password salah!' };
  }

  return withScriptLock_(function () {
    var role = normalizeRole_(found.Roll || 'Guru');
    var namaGuru = String(found['Nama Guru'] || '').trim();
    var nip = String(found.NIP || '').trim();
    var kelas = String(found.Kelas || '').trim();
    if (role === 'Murid' && !kelas && found['Foto Guru'] && String(found['Foto Guru']).indexOf('http') === -1) {
      kelas = String(found['Foto Guru']).trim();
    }

    // Sinkronkan nama & NIP dari DataMuridGuru jika kosong di DataUser
    if (!namaGuru && role !== 'Murid' && role !== 'Admin') {
      var mgRows = readSheetCached_(SHEETS.MURID_GURU);
      for (var j = 0; j < mgRows.length; j++) {
        var gNama = String(mgRows[j]['Nama Guru'] || '').trim();
        if (gNama && gNama.toLowerCase() === unameLow) {
          namaGuru = gNama;
          if (!nip) nip = String(mgRows[j].NIP || '').trim();
          break;
        }
      }
    }
    if (!namaGuru && role === 'Admin') namaGuru = 'Administrator';
    if (!namaGuru) namaGuru = found.Username;

    // Pastikan password termigrasi ke salted hash
    if (!found.PasswordHash || (rawSheetPw && rawSheetPw !== '***' && rawSheetPw !== 'HASHED')) {
      var salt = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
      found.Salt = salt;
      found.PasswordHash = hashPassword_(password, salt);
      found.PasswordEnc = encryptVaultText_(password, salt);
      found.Password = '***';
    }
    var now = new Date();
    var exp = new Date(now.getTime() + CONFIG.SESSION_TTL_HOURS * 3600 * 1000);
    var expIso = Utilities.formatDate(exp, CONFIG.TIMEZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
    var nowIso = nowIso_();

    found.LastLogin = nowIso;
    if (!found.UserID) found.UserID = 'USR-' + generateRandomCode_(6);
    if (kelas && !found.Kelas) found.Kelas = kelas;
    updateSheetRow_(SHEETS.USERS, found._rowIndex, found);

    var token = Utilities.getUuid() + '-' + generateRandomCode_(8);
    appendSheetRow_(SHEETS.SESSIONS, {
      Token: token,
      UserID: found.UserID,
      Username: found.Username,
      NamaLengkap: namaGuru,
      Role: role,
      Kelas: kelas,
      ExpiresAt: expIso,
      CreatedAt: nowIso
    });

    var userSafe = {
      userId: found.UserID,
      username: found.Username,
      namaGuru: namaGuru,
      namaLengkap: namaGuru,
      role: role,
      nip: nip,
      kelas: kelas,
      ttdDataUrl: found.TtdDataUrl || ''
    };
    cachePutJson_('SESS_' + token, { user: userSafe, expiresAt: exp.getTime() }, 3600);

    return {
      ok: true,
      token: token,
      expiresAt: expIso,
      user: userSafe,
      pengaturan: getPengaturanDataInternal_()
    };
  });
}

function resolveSession_(token) {
  token = String(token || '').trim();
  if (!token) return null;
  var cached = cacheGetJson_('SESS_' + token);
  if (cached && cached.expiresAt && cached.expiresAt > Date.now()) {
    return cached.user;
  }
  var sessions = readSheetRows_(SHEETS.SESSIONS);
  var nowMs = Date.now();
  for (var i = sessions.length - 1; i >= 0; i--) {
    var s = sessions[i];
    if (s.Token === token) {
      var expMs = new Date(s.ExpiresAt).getTime();
      if (isNaN(expMs) || expMs < nowMs) return null;
      var uRows = readSheetCached_(SHEETS.USERS);
      var nip = '', ttd = '', role = normalizeRole_(s.Role), kelas = s.Kelas || '', nama = s.NamaLengkap || s.Username;
      for (var j = 0; j < uRows.length; j++) {
        if (uRows[j].UserID === s.UserID || String(uRows[j].Username).toLowerCase() === String(s.Username).toLowerCase()) {
          if (String(uRows[j].Status || 'AKTIF').toUpperCase() !== 'AKTIF') return null;
          nip = uRows[j].NIP || '';
          ttd = uRows[j].TtdDataUrl || '';
          role = normalizeRole_(uRows[j].Roll || role);
          nama = uRows[j]['Nama Guru'] || nama;
          kelas = uRows[j].Kelas || kelas;
          break;
        }
      }
      var user = {
        userId: s.UserID,
        username: s.Username,
        namaGuru: nama,
        namaLengkap: nama,
        role: role,
        nip: nip,
        kelas: kelas,
        ttdDataUrl: ttd
      };
      cachePutJson_('SESS_' + token, { user: user, expiresAt: expMs }, 3600);
      return user;
    }
  }
  return null;
}

function requireAuth_(token) {
  var user = resolveSession_(token);
  if (!user) {
    throw new Error('AUTH_REQUIRED: Sesi berakhir atau Anda belum login.');
  }
  return user;
}

function requireRole_(token, allowedRoles) {
  var user = requireAuth_(token);
  if (allowedRoles && allowedRoles.length && allowedRoles.indexOf(user.role) === -1) {
    throw new Error('FORBIDDEN: Hak akses "' + user.role + '" tidak diizinkan untuk operasi ini.');
  }
  return user;
}

function verifySessionEndpoint(token) {
  var user = resolveSession_(token);
  if (!user) return { ok: false, error: 'Sesi tidak valid atau telah berakhir.' };
  return {
    ok: true,
    user: user,
    pengaturan: getPengaturanDataInternal_()
  };
}

function logoutUser(token) {
  token = String(token || '').trim();
  if (!token) return { ok: true };
  try { CacheService.getScriptCache().remove('SESS_' + token); } catch (e) {}
  return withScriptLock_(function () {
    var sh = ensureSheet_(getSpreadsheet_(), SHEETS.SESSIONS);
    deleteRowsBatch_(sh, function (r) { return r.Token === token; });
    return { ok: true };
  });
}

function clearServerCache(token) {
  requireAuth_(token);
  var ver = bumpDataVersion_();
  return {
    ok: true,
    version: ver,
    pengaturan: getPengaturanDataInternal_(),
    message: 'Cache server & versi data berhasil diperbarui.'
  };
}

/* ==================== PENGATURAN & BOOTSTRAP ==================== */

function extractDriveId_(val) {
  var s = String(val || '').trim();
  if (!s) return '';
  var m = s.match(/\/d\/([a-zA-Z0-9_-]{15,})/) || s.match(/[?&]id=([a-zA-Z0-9_-]{15,})/) || s.match(/folders\/([a-zA-Z0-9_-]{15,})/);
  if (m && m[1]) return m[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(s)) return s;
  return '';
}

function getPengaturanDataInternal_(forceFresh) {
  if (!forceFresh && _REQ_MEMO.__PENGATURAN__) return _REQ_MEMO.__PENGATURAN__;
  if (!forceFresh) {
    var cached = cacheGetJson_('PENGATURAN_MAP');
    if (cached) {
      _REQ_MEMO.__PENGATURAN__ = cached;
      return cached;
    }
  }

  var rows = readSheetCached_(SHEETS.PENGATURAN, !!forceFresh);
  var namaSekolah = '';
  var logoUrl = '';
  var kopSurat = '';
  var mapelList = [];
  var kelasList = [];
  var taList = [];
  var linkHasilAbsen = '';
  var linkHasilJurnal = '';
  var linkHasilJurnalMurid = '';
  var folderIdDrive = '';
  var tahunAjaranAktif = '';
  var semesterAktif = '';
  var kepalaSekolah = '';
  var nipKepalaSekolah = '';
  var ttdKepalaSekolah = '';
  var alamatSekolah = '';
  var kontakSekolah = '';
  var kelasModePublik = '';

  rows.forEach(function (r) {
    if (r['Nama Sekolah'] && !namaSekolah) namaSekolah = String(r['Nama Sekolah']).trim();
    if (r['URL Logo Sekolah'] && !logoUrl) logoUrl = String(r['URL Logo Sekolah']).trim();
    if (r['Mata Pelajaran']) mapelList.push(String(r['Mata Pelajaran']).trim());
    if (r['Kelas']) kelasList.push(String(r['Kelas']).trim());
    if (r['Tahun Ajaran']) taList.push(String(r['Tahun Ajaran']).trim());
    if (r['Kop Surat'] && !kopSurat) kopSurat = String(r['Kop Surat']).trim();
    if (r['Tahun Ajaran Aktif'] && !tahunAjaranAktif) tahunAjaranAktif = String(r['Tahun Ajaran Aktif']).trim();
    if (r['Semester Aktif'] && !semesterAktif) semesterAktif = String(r['Semester Aktif']).trim();
    if (r['Link Hasil Absen'] && !linkHasilAbsen) linkHasilAbsen = String(r['Link Hasil Absen']).trim();
    if (r['Link Hasil Jurnal'] && !linkHasilJurnal) linkHasilJurnal = String(r['Link Hasil Jurnal']).trim();
    if (r['Link Hasil Jurnal Murid'] && !linkHasilJurnalMurid) linkHasilJurnalMurid = String(r['Link Hasil Jurnal Murid']).trim();
    if (r['Folder ID Drive'] && !folderIdDrive) folderIdDrive = String(r['Folder ID Drive']).trim();
    if (r['Kepala Sekolah'] && !kepalaSekolah) kepalaSekolah = String(r['Kepala Sekolah']).trim();
    if (r['NIP Kepala Sekolah'] && !nipKepalaSekolah) nipKepalaSekolah = String(r['NIP Kepala Sekolah']).trim();
    if (r['TTD Kepala Sekolah'] && !ttdKepalaSekolah) ttdKepalaSekolah = String(r['TTD Kepala Sekolah']).trim();
    if (r['Alamat Sekolah'] && !alamatSekolah) alamatSekolah = String(r['Alamat Sekolah']).trim();
    if (r['Kontak Sekolah'] && !kontakSekolah) kontakSekolah = String(r['Kontak Sekolah']).trim();
    if (r['Kelas Mode Publik'] && !kelasModePublik) kelasModePublik = String(r['Kelas Mode Publik']).trim();
  });

  function uniqueList(arr) {
    var seen = {};
    return arr.filter(function (x) {
      if (!x || seen[x]) return false;
      seen[x] = true;
      return true;
    });
  }

  var uniqueTa = uniqueList(taList);
  if (!tahunAjaranAktif && uniqueTa.length) tahunAjaranAktif = uniqueTa[0];
  var semModeRaw = String(semesterAktif || '').trim();
  var semesterMode = (!semModeRaw || semModeRaw.toLowerCase() === 'otomatis' || semModeRaw.toLowerCase() === 'auto')
    ? 'Otomatis'
    : (semModeRaw === 'Genap' ? 'Genap' : 'Ganjil');
  var effectiveSemester = (semesterMode === 'Otomatis') ? getAutoSemester_() : semesterMode;
  if (!folderIdDrive) folderIdDrive = CONFIG.UPLOAD_FOLDER_ID;
  if (!logoUrl && CONFIG.DEFAULT_LOGO_ID) logoUrl = 'https://drive.google.com/thumbnail?id=' + CONFIG.DEFAULT_LOGO_ID;
  if (!kopSurat && CONFIG.DEFAULT_KOP_ID) kopSurat = 'https://drive.google.com/thumbnail?id=' + CONFIG.DEFAULT_KOP_ID;
  var ttdDisabled = (ttdKepalaSekolah === '-' || ttdKepalaSekolah.toUpperCase() === 'NONE');
  if (ttdDisabled) {
    ttdKepalaSekolah = '';
  } else if (!ttdKepalaSekolah && CONFIG.DEFAULT_TTD_KEPSEK_ID) {
    ttdKepalaSekolah = 'https://drive.google.com/thumbnail?id=' + CONFIG.DEFAULT_TTD_KEPSEK_ID;
  }

  // Gabungkan kelas dari DataMuridGuru agar dropdown selalu lengkap
  var mgRows = readSheetCached_(SHEETS.MURID_GURU, !!forceFresh);
  mgRows.forEach(function (m) {
    if (m['Nama Murid'] && m.Kelas) kelasList.push(String(m.Kelas).trim());
  });

  var out = {
    namaSekolah: namaSekolah || 'NAMA SEKOLAH',
    logoUrl: logoUrl,
    logoFileId: extractDriveId_(logoUrl) || CONFIG.DEFAULT_LOGO_ID,
    kopSurat: kopSurat,
    kopFileId: extractDriveId_(kopSurat) || CONFIG.DEFAULT_KOP_ID,
    linkHasilAbsen: linkHasilAbsen,
    linkHasilJurnal: linkHasilJurnal,
    linkHasilJurnalMurid: linkHasilJurnalMurid,
    folderIdDrive: folderIdDrive,
    tahunAjaranAktif: tahunAjaranAktif,
    semesterMode: semesterMode,
    semesterAktif: effectiveSemester,
    kepalaSekolah: kepalaSekolah || 'Kepala Sekolah',
    nipKepalaSekolah: nipKepalaSekolah || '-',
    ttdKepalaSekolah: ttdKepalaSekolah,
    ttdKepsekDisabled: ttdDisabled,
    ttdKepsekFileId: ttdDisabled ? '' : (extractDriveId_(ttdKepalaSekolah) || CONFIG.DEFAULT_TTD_KEPSEK_ID),
    alamatSekolah: alamatSekolah,
    kontakSekolah: kontakSekolah,
    kelasModePublik: kelasModePublik,
    mapelList: uniqueList(mapelList),
    kelasList: uniqueList(kelasList),
    taList: uniqueTa
  };
  _REQ_MEMO.__PENGATURAN__ = out;
  cachePutJson_('PENGATURAN_MAP', out, CONFIG.CACHE_TTL_SEC);
  return out;
}

function getMasterMuridGuruInternal_(forceFresh) {
  if (!forceFresh && _REQ_MEMO.__MASTER__) return _REQ_MEMO.__MASTER__;
  if (!forceFresh) {
    var cached = cacheGetJson_('MASTER_DATA');
    if (cached) {
      _REQ_MEMO.__MASTER__ = cached;
      return cached;
    }
  }

  var mgRows = readSheetCached_(SHEETS.MURID_GURU, !!forceFresh);
  var muridList = [];
  var guruList = [];
  var seenGuru = {};

  mgRows.forEach(function (r) {
    if (r['Nama Murid']) {
      muridList.push({
        muridId: r.MuridID || '',
        nisn: padNisn10_(r.NISN),
        nama: String(r['Nama Murid'] || '').trim(),
        jk: normalizeGenderShort_(r['Jenis Kelamin']),
        kelas: String(r.Kelas || '').trim()
      });
    }
    if (r['Nama Guru']) {
      var gNama = String(r['Nama Guru'] || '').trim();
      var gNip = String(r.NIP || '').trim();
      if (gNama && !seenGuru[gNama.toLowerCase()]) {
        seenGuru[gNama.toLowerCase()] = true;
        guruList.push({
          guruId: r.GuruID || '',
          nama: gNama,
          nip: gNip
        });
      }
    }
  });

  var out = { muridList: muridList, guruList: guruList };
  _REQ_MEMO.__MASTER__ = out;
  cachePutJson_('MASTER_DATA', out, CONFIG.CACHE_TTL_SEC);
  return out;
}

function getPerangkatKelasInternal_(forceFresh) {
  if (!forceFresh && _REQ_MEMO.__PERANGKAT__) return _REQ_MEMO.__PERANGKAT__;
  var rows = readSheetCached_(SHEETS.PERANGKAT_KELAS, !!forceFresh);
  var list = [];
  rows.forEach(function (r) {
    var nama = String(r['Nama Murid'] || '').trim();
    var kelas = String(r.Kelas || '').trim();
    if (!nama || !kelas) return;
    list.push({
      perangkatId: r.PerangkatID || '',
      rowIndex: r._rowIndex,
      muridId: r.MuridID || '',
      nisn: padNisn10_(r.NISN),
      nama: nama,
      jk: normalizeGenderShort_(r['Jenis Kelamin']),
      kelas: kelas,
      jabatan: String(r.Jabatan || 'Perangkat Kelas').trim()
    });
  });
  _REQ_MEMO.__PERANGKAT__ = list;
  return list;
}

function getTeacherSignaturesMap_() {
  var map = {};
  readSheetCached_(SHEETS.USERS).forEach(function (u) {
    var nama = String(u['Nama Guru'] || '').trim().toLowerCase();
    if (nama && u.TtdDataUrl) map[nama] = u.TtdDataUrl;
  });
  return map;
}

function getTeacherNipsMap_() {
  var map = {};
  readSheetCached_(SHEETS.USERS).forEach(function (u) {
    var k = String(u['Nama Guru'] || '').trim().toLowerCase();
    var nip = String(u.NIP || '').trim();
    if (k && nip && nip !== '-') map[k] = nip;
  });
  readSheetCached_(SHEETS.MURID_GURU).forEach(function (g) {
    var k = String(g['Nama Guru'] || '').trim().toLowerCase();
    var nip = String(g.NIP || '').trim();
    if (k && nip && nip !== '-') map[k] = nip;
  });
  return map;
}

function getPublicBootstrap(params) {
  var bypass = !!(params && (params.bypassCache === true || params.bypassCache === '1' || params.bypassCache === 'true'));
  autoSyncSchemaAndHeal_(false);
  var cached = !bypass ? cacheGetJson_('PUB_BOOT') : null;
  if (cached) return cached;

  var pengaturan = getPengaturanDataInternal_(bypass);
  var mg = getMasterMuridGuruInternal_(bypass);
  var absRows = readSheetCached_(SHEETS.ABSENSI, bypass);
  var jrnRows = readSheetCached_(SHEETS.JURNAL, bypass);
  var today = todayYmd_();

  var todayAbsenKelas = {};
  var todayCounts = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0, Dispen: 0 };
  absRows.forEach(function (r) {
    if (String(r.Tanggal || '').slice(0, 10) === today) {
      if (r.Kelas) todayAbsenKelas[r.Kelas] = true;
      var st = normalizeKeteranganAbsen_(r.Keterangan);
      if (todayCounts[st] !== undefined) todayCounts[st]++;
    }
  });

  var todayJurnalCount = jrnRows.filter(function (j) {
    return String(j.Tanggal || '').slice(0, 10) === today;
  }).length;

  var pubKelas = String(pengaturan.kelasModePublik || '').trim();
  var pubMuridList = pubKelas
    ? mg.muridList.filter(function (m) { return String(m.kelas || '').trim().toLowerCase() === pubKelas.toLowerCase(); })
    : mg.muridList;
  var perangkatAll = getPerangkatKelasInternal_(bypass);
  var pubPerangkat = pubKelas
    ? perangkatAll.filter(function (pk) { return String(pk.kelas || '').trim().toLowerCase() === pubKelas.toLowerCase(); })
    : perangkatAll;

  var res = {
    ok: true,
    version: getDataVersion_(),
    pengaturan: pengaturan,
    guruList: mg.guruList.map(function (g) { return { nama: g.nama }; }),
    muridList: pubMuridList.map(function (m) { return { nisn: m.nisn, nama: m.nama, jk: m.jk, kelas: m.kelas }; }),
    perangkatList: pubPerangkat.map(function (pk) {
      var maskedNisn = (pk.nisn && pk.nisn.length > 4) ? ('******' + pk.nisn.slice(-4)) : pk.nisn;
      return { perangkatId: pk.perangkatId, nisn: maskedNisn, nama: pk.nama, jk: pk.jk, kelas: pk.kelas, jabatan: pk.jabatan };
    }),
    stats: {
      totalMurid: mg.muridList.length,
      totalGuru: mg.guruList.length,
      totalKelas: pengaturan.kelasList.length,
      totalMapel: pengaturan.mapelList.length,
      totalAbsenRecords: absRows.length,
      totalJurnalRecords: jrnRows.length,
      todayAbsenKelas: Object.keys(todayAbsenKelas).length,
      todayCounts: todayCounts,
      todayJurnalCount: todayJurnalCount
    }
  };
  cachePutJson_('PUB_BOOT', res, CONFIG.CACHE_TTL_SEC);
  return res;
}

function getBootstrap(token, params) {
  var bypass = !!(params && (params.bypassCache === true || params.bypassCache === '1' || params.bypassCache === 'true'));
  var isLite = !!(params && (params.lite === true || params.lite === '1' || params.lite === 'true'));
  autoSyncSchemaAndHeal_(false);
  var user = requireAuth_(token);
  var pengaturan = getPengaturanDataInternal_(bypass);
  var mg = getMasterMuridGuruInternal_(bypass);
  var muridList = mg.muridList;
  var guruList = mg.guruList;
  var perangkatList = getPerangkatKelasInternal_(bypass);

  // Role Murid hanya boleh menerima daftar murid & perangkat pada kelasnya sendiri
  if (user.role === 'Murid') {
    var k = String(user.kelas || '').trim().toLowerCase();
    muridList = k ? muridList.filter(function (m) { return String(m.kelas || '').trim().toLowerCase() === k; }) : [];
    perangkatList = k ? perangkatList.filter(function (pk) { return String(pk.kelas || '').trim().toLowerCase() === k; }) : [];
    guruList = [];
  }

  if (isLite) {
    return {
      ok: true,
      lite: true,
      version: getDataVersion_(),
      user: user,
      pengaturan: pengaturan,
      muridList: muridList,
      guruList: guruList,
      perangkatList: perangkatList
    };
  }

  var absRows = readSheetCached_(SHEETS.ABSENSI, bypass);
  var jrnRows = readSheetCached_(SHEETS.JURNAL, bypass);
  var today = todayYmd_();
  var todayAbsenKelas = {};
  var todayCounts = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0, Dispen: 0 };
  var alpaMap = {};

  absRows.forEach(function (r) {
    var st = normalizeKeteranganAbsen_(r.Keterangan);
    if (String(r.Tanggal || '').slice(0, 10) === today) {
      if (r.Kelas) {
        if (!todayAbsenKelas[r.Kelas]) todayAbsenKelas[r.Kelas] = { kelas: r.Kelas, Hadir: 0, TidakHadir: 0 };
        if (st === 'Hadir') todayAbsenKelas[r.Kelas].Hadir++;
        else todayAbsenKelas[r.Kelas].TidakHadir++;
      }
      if (todayCounts[st] !== undefined) todayCounts[st]++;
    }
    if (st === 'Alpa') {
      var ak = (r.Kelas || '') + '||' + (r['Nama Murid'] || '');
      if (!alpaMap[ak]) alpaMap[ak] = { nama: r['Nama Murid'], kelas: r.Kelas, alpa: 0 };
      alpaMap[ak].alpa++;
    }
  });

  var highAlpa = Object.keys(alpaMap).map(function (k) { return alpaMap[k]; })
    .filter(function (x) { return x.alpa >= 2; })
    .sort(function (a, b) { return b.alpa - a.alpa; })
    .slice(0, 8);

  var todayClassStatus = (pengaturan.kelasList || []).map(function (kls) {
    var info = todayAbsenKelas[kls] || null;
    return {
      kelas: kls,
      sudahAbsen: !!info,
      hadir: info ? info.Hadir : 0,
      tidakHadir: info ? info.TidakHadir : 0
    };
  });

  var todayJurnalCount = jrnRows.filter(function (j) {
    return String(j.Tanggal || '').slice(0, 10) === today;
  }).length;

  return {
    ok: true,
    version: getDataVersion_(),
    user: user,
    pengaturan: pengaturan,
    muridList: muridList,
    guruList: guruList,
    perangkatList: perangkatList,
    teacherSignatures: user.role === 'Murid' ? {} : getTeacherSignaturesMap_(),
    teacherNips: user.role === 'Murid' ? {} : getTeacherNipsMap_(),
    todayClassStatus: user.role === 'Murid' ? [] : todayClassStatus,
    highAlpa: user.role === 'Murid' ? [] : highAlpa,
    stats: {
      totalMurid: mg.muridList.length,
      totalGuru: mg.guruList.length,
      totalKelas: pengaturan.kelasList.length,
      totalMapel: pengaturan.mapelList.length,
      totalAbsenRecords: absRows.length,
      totalJurnalRecords: jrnRows.length,
      todayAbsenKelas: Object.keys(todayAbsenKelas).length,
      todayCounts: todayCounts,
      todayJurnalCount: todayJurnalCount
    }
  };
}

function getPengaturanEndpoint(token, params) {
  requireRole_(token, ['Admin']);
  var bypass = !!(params && (params.bypassCache === true || params.bypassCache === '1' || params.bypassCache === 'true'));
  return { ok: true, pengaturan: getPengaturanDataInternal_(bypass) };
}

function savePengaturanEndpoint(token, payload) {
  requireRole_(token, ['Admin']);
  var p = payload.pengaturan || payload;
  var namaSekolah = String(p.namaSekolah || '').trim();
  if (!namaSekolah) {
    return { ok: false, error: 'Nama sekolah wajib diisi.' };
  }

  return withScriptLock_(function () {
    var ss = getSpreadsheet_();
    var sh = ensureSheet_(ss, SHEETS.PENGATURAN);
    var existing = getPengaturanDataInternal_();
    var folderId = String(p.folderIdDrive || existing.folderIdDrive || CONFIG.UPLOAD_FOLDER_ID).trim();

    function maybeUploadAsset(fileObj, fallbackVal, prefixName) {
      if (fileObj && fileObj.base64) {
        if (!folderId) throw new Error('Folder ID Google Drive belum ditentukan.');
        var up = saveBase64FileToDrive_(fileObj.base64, fileObj.name || (prefixName + '_' + Date.now() + '.png'), fileObj.mimeType || 'image/png', 'AsetSekolah', folderId);
        return up.thumbnailUrl;
      }
      return String(fallbackVal || '').trim();
    }

    var logoUrl = maybeUploadAsset(p.logoFile, p.logoUrl, 'Logo');
    var kopSurat = maybeUploadAsset(p.kopFile, p.kopSurat, 'Kop_Surat');
    var ttdKepsek = p.clearTtdKepsek
      ? '-'
      : maybeUploadAsset(p.ttdKepsekFile, p.ttdKepalaSekolah, 'TTD_Kepsek');

    var mapels = (p.mapelList || []).map(function (x) { return String(x || '').trim(); }).filter(Boolean);
    var kelass = (p.kelasList || []).map(function (x) { return String(x || '').trim(); }).filter(Boolean);
    var tas = (p.taList || []).map(function (x) { return String(x || '').trim(); }).filter(Boolean);
    var maxRows = Math.max(1, mapels.length, kelass.length, tas.length);

    var taAktif = String(p.tahunAjaranAktif || (tas[0] || '')).trim();
    var semModeInp = String(p.semesterMode || p.semesterAktif || 'Otomatis').trim();
    var semAktif = (semModeInp.toLowerCase() === 'otomatis' || semModeInp.toLowerCase() === 'auto') ? 'Otomatis' : semModeInp;

    var lr = sh.getLastRow();
    var lc = Math.max(sh.getLastColumn(), HEADERS.Pengaturan.length);
    if (lr > 1) {
      sh.getRange(2, 1, lr - 1, lc).clearContent();
    }

    var grid = [];
    for (var i = 0; i < maxRows; i++) {
      grid.push(buildRowArray_(SHEETS.PENGATURAN, {
        'Nama Sekolah': i === 0 ? namaSekolah : '',
        'URL Logo Sekolah': i === 0 ? logoUrl : '',
        'Mata Pelajaran': mapels[i] || '',
        'Kelas': kelass[i] || '',
        'Tahun Ajaran': tas[i] || '',
        'Kop Surat': i === 0 ? kopSurat : '',
        'Tahun Ajaran Aktif': i === 0 ? taAktif : '',
        'Semester Aktif': i === 0 ? semAktif : '',
        'Link Hasil Absen': i === 0 ? String(p.linkHasilAbsen || '').trim() : '',
        'Link Hasil Jurnal': i === 0 ? String(p.linkHasilJurnal || '').trim() : '',
        'Link Hasil Jurnal Murid': i === 0 ? String(p.linkHasilJurnalMurid || '').trim() : '',
        'Folder ID Drive': i === 0 ? folderId : '',
        'Kepala Sekolah': i === 0 ? String(p.kepalaSekolah || '').trim() : '',
        'NIP Kepala Sekolah': i === 0 ? String(p.nipKepalaSekolah || '').trim() : '',
        'TTD Kepala Sekolah': i === 0 ? ttdKepsek : '',
        'Alamat Sekolah': i === 0 ? String(p.alamatSekolah || '').trim() : '',
        'Kontak Sekolah': i === 0 ? String(p.kontakSekolah || '').trim() : '',
        'Kelas Mode Publik': i === 0 ? String(p.kelasModePublik || '').trim() : ''
      }));
    }

    sh.getRange(2, 1, grid.length, grid[0].length).setValues(grid);
    bumpDataVersion_();
    return {
      ok: true,
      message: 'Pengaturan sistem berhasil disimpan!',
      pengaturan: getPengaturanDataInternal_()
    };
  });
}

function trashDriveFolderContents_(folder, protectedIds) {
  var stats = { files: 0, folders: 0, keptProtected: false };
  if (!folder) return stats;
  try {
    var files = folder.getFiles();
    while (files.hasNext()) {
      var f = files.next();
      if (protectedIds && protectedIds[f.getId()]) {
        stats.keptProtected = true;
        continue;
      }
      f.setTrashed(true);
      stats.files++;
    }
    var subFolders = folder.getFolders();
    while (subFolders.hasNext()) {
      var sf = subFolders.next();
      var subRes = trashDriveFolderContents_(sf, protectedIds);
      stats.files += subRes.files;
      stats.folders += subRes.folders;
      if (subRes.keptProtected) {
        stats.keptProtected = true;
        continue;
      }
      sf.setTrashed(true);
      stats.folders++;
    }
  } catch (e) {}
  return stats;
}

function resetSystemDataEndpoint(token, payload) {
  var actor = requireRole_(token, ['Admin']);
  payload = payload || {};
  if (String(payload.confirmCode || '').trim().toUpperCase() !== 'HAPUS') {
    return { ok: false, error: 'Ketik kata konfirmasi "HAPUS" dengan benar.' };
  }
  var targets = payload.targets || {};
  var anyTarget = Object.keys(targets).some(function (k) { return !!targets[k]; });
  if (!anyTarget) {
    return { ok: false, error: 'Pilih minimal satu jenis data yang ingin dihapus.' };
  }

  return withScriptLock_(function () {
    var ss = getSpreadsheet_();
    var settings = getPengaturanDataInternal_(true);
    var summary = [];

    function clearSheetBody_(sheetName) {
      var sh = ensureSheet_(ss, sheetName);
      var lr = sh.getLastRow();
      var lc = Math.max(sh.getLastColumn(), (HEADERS[sheetName] || []).length || 1);
      if (lr > 1) {
        sh.getRange(2, 1, lr - 1, lc).clearContent();
        return lr - 1;
      }
      return 0;
    }

    if (targets.absensi) {
      summary.push('Presensi (' + clearSheetBody_(SHEETS.ABSENSI) + ' baris)');
    }
    if (targets.jurnal) {
      summary.push('Jurnal KBM (' + clearSheetBody_(SHEETS.JURNAL) + ' baris)');
    }
    if (targets.jurnalMurid) {
      summary.push('Jurnal Murid (' + clearSheetBody_(SHEETS.JURNAL_MURID) + ' baris)');
    }
    if (targets.masterData) {
      summary.push('Master Murid & Guru (' + clearSheetBody_(SHEETS.MURID_GURU) + ' baris)');
    }
    if (targets.perangkatKelas) {
      summary.push('Master Perangkat Kelas (' + clearSheetBody_(SHEETS.PERANGKAT_KELAS) + ' baris)');
    }
    if (targets.driveFiles) {
      var rootId = String(settings.folderIdDrive || CONFIG.UPLOAD_FOLDER_ID || '').trim();
      if (rootId) {
        try {
          var rootFolder = DriveApp.getFolderById(rootId);
          var protectedIds = {};
          [CONFIG.DEFAULT_LOGO_ID, CONFIG.DEFAULT_KOP_ID, CONFIG.DEFAULT_TTD_KEPSEK_ID, settings.logoFileId, settings.kopFileId, settings.ttdKepsekFileId].forEach(function (id) {
            if (id && !targets.pengaturan) protectedIds[id] = true;
          });
          var dStat = trashDriveFolderContents_(rootFolder, protectedIds);
          summary.push('File Drive (' + dStat.files + ' file, ' + dStat.folders + ' folder)');
        } catch (err) {
          summary.push('File Drive gagal: ' + err.message);
        }
      }
    }
    if (targets.pengaturan) {
      clearSheetBody_(SHEETS.PENGATURAN);
      seedPengaturanDefaultsIfEmpty_();
      summary.push('Pengaturan direset ke default');
    }
    if (targets.usersNonAdmin) {
      var uSh = ensureSheet_(ss, SHEETS.USERS);
      var removedU = deleteRowsBatch_(uSh, function (r) {
        return normalizeRole_(r.Roll) !== 'Admin' && r.UserID !== actor.userId;
      });
      var rem = readSheetRows_(SHEETS.USERS);
      rem.forEach(function (r, idx) {
        r.No = idx + 1;
        updateSheetRow_(SHEETS.USERS, r._rowIndex, r);
      });
      summary.push('User Non-Admin (' + removedU + ' akun)');
    }
    if (targets.sessions) {
      var sSh = ensureSheet_(ss, SHEETS.SESSIONS);
      var removedS = deleteRowsBatch_(sSh, function (s) {
        return s.Token !== String(token || '').trim();
      });
      summary.push('Sesi lain (' + removedS + ' sesi)');
    }

    bumpDataVersion_();
    return {
      ok: true,
      summary: summary,
      pengaturan: getPengaturanDataInternal_(true),
      message: 'Reset selesai: ' + summary.join(', ') + '.'
    };
  });
}

/* ==================== GOOGLE DRIVE: UPLOAD, RECURSIVE TRASH & CORS PROXY ==================== */

function saveBase64FileToDrive_(base64Str, fileName, mimeType, subFolderName, rootFolderId) {
  var b64 = String(base64Str || '');
  if (!b64) throw new Error('Data file kosong.');
  if (b64.indexOf(',') !== -1) b64 = b64.split(',')[1];
  if (b64.length > 5000000) {
    throw new Error('Ukuran file terlalu besar (maks ~3.5 MB). Kompres terlebih dahulu.');
  }
  var cleanName = String(fileName || ('upload_' + Date.now())).replace(/[^a-zA-Z0-9._-]/g, '_');
  var mime = String(mimeType || 'image/jpeg').toLowerCase();
  var allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'];
  if (allowed.indexOf(mime) === -1) {
    throw new Error('Format file tidak didukung. Hanya gambar (JPG, PNG, WEBP) atau PDF.');
  }

  var settings = getPengaturanDataInternal_();
  var rootId = String(rootFolderId || settings.folderIdDrive || CONFIG.UPLOAD_FOLDER_ID).trim();
  var rootFolder = DriveApp.getFolderById(rootId);
  var targetFolder = rootFolder;

  if (subFolderName) {
    var cache = CacheService.getScriptCache();
    var subKey = 'SUBFLD_' + rootId + '_' + subFolderName;
    var cachedId = cache.get(subKey);
    if (cachedId) {
      try { targetFolder = DriveApp.getFolderById(cachedId); } catch (e) { cachedId = null; }
    }
    if (!cachedId) {
      var it = rootFolder.getFoldersByName(subFolderName);
      targetFolder = it.hasNext() ? it.next() : rootFolder.createFolder(subFolderName);
      try { cache.put(subKey, targetFolder.getId(), 21600); } catch (e) {}
    }
  }

  var bytes = Utilities.base64Decode(b64);
  var blob = Utilities.newBlob(bytes, mime, cleanName);
  var file = targetFolder.createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {}

  var fid = file.getId();
  return {
    ok: true,
    fileId: fid,
    fileName: file.getName(),
    mimeType: mime,
    url: 'https://drive.google.com/file/d/' + fid + '/view?usp=sharing',
    thumbnailUrl: mime.indexOf('image/') === 0 ? ('https://lh3.googleusercontent.com/d/' + fid + '=w800') : ('https://drive.google.com/file/d/' + fid + '/view?usp=sharing')
  };
}

function uploadFileToDriveEndpoint(token, payload) {
  if (token) {
    requireRole_(token, ['Admin', 'Guru', 'Guru Mapel', 'Murid']);
  } else {
    var subF = String(payload.subFolder || 'BuktiJurnal');
    if (['BuktiJurnal', 'BuktiJurnalMurid'].indexOf(subF) === -1) {
      throw new Error('AUTH_REQUIRED: Folder unggahan tidak diizinkan untuk mode publik.');
    }
  }
  var res = saveBase64FileToDrive_(
    payload.base64,
    payload.fileName || payload.name,
    payload.mimeType,
    payload.subFolder || 'BuktiJurnal',
    payload.folderId
  );
  return res;
}

function isFileInsideUploadFolder_(item, rootFolderId, depth) {
  depth = depth || 0;
  if (depth > 6) return false;
  var cache = CacheService.getScriptCache();
  try {
    var fid = item.getId();
    if (depth > 0 && fid === rootFolderId) return true;
    var cKey = 'IN_UP_' + rootFolderId + '_' + fid;
    if (depth > 0) {
      var c = cache.get(cKey);
      if (c === '1') return true;
      if (c === '0') return false;
    }
    var parents = item.getParents();
    while (parents.hasNext()) {
      var p = parents.next();
      var pid = p.getId();
      if (pid === rootFolderId || isFileInsideUploadFolder_(p, rootFolderId, depth + 1)) {
        if (depth > 0) { try { cache.put(cKey, '1', 21600); } catch (e) {} }
        return true;
      }
    }
    if (depth > 0) { try { cache.put(cKey, '0', 3600); } catch (e) {} }
  } catch (e) {}
  return false;
}

function trashDriveFilesFromBukti_(buktiJson, legacyText) {
  var ids = [];
  if (buktiJson) {
    try {
      var arr = typeof buktiJson === 'string' ? JSON.parse(buktiJson) : buktiJson;
      if (Array.isArray(arr)) {
        arr.forEach(function (item) {
          var id = extractDriveId_((item && (item.fileId || item.url)) || '');
          if (id) ids.push(id);
        });
      }
    } catch (e) {}
  }
  if (legacyText) {
    String(legacyText).split(/[\s,\n]+/).forEach(function (tok) {
      var id = extractDriveId_(tok);
      if (id) ids.push(id);
    });
  }
  if (!ids.length) return 0;

  var settings = getPengaturanDataInternal_();
  var rootFolderId = settings.folderIdDrive || CONFIG.UPLOAD_FOLDER_ID;
  var protectedIds = {};
  [settings.logoFileId, settings.kopFileId, settings.ttdKepsekFileId, rootFolderId].forEach(function (pid) {
    if (pid) protectedIds[pid] = true;
  });

  var trashed = 0;
  var seen = {};
  ids.forEach(function (fid) {
    if (!fid || seen[fid] || protectedIds[fid]) return;
    seen[fid] = true;
    try {
      var file = DriveApp.getFileById(fid);
      if (isFileInsideUploadFolder_(file, rootFolderId, 0)) {
        file.setTrashed(true);
        trashed++;
      }
    } catch (eFile) {
      try {
        var fld = DriveApp.getFolderById(fid);
        if (fid !== rootFolderId && isFileInsideUploadFolder_(fld, rootFolderId, 0)) {
          fld.setTrashed(true);
          trashed++;
        }
      } catch (eFld) {}
    }
  });
  return trashed;
}

function deleteFileFromDriveEndpoint(token, payload) {
  requireRole_(token, ['Admin', 'Guru', 'Guru Mapel']);
  var fid = extractDriveId_(payload.fileId || payload.url || '');
  if (!fid) return { ok: false, error: 'File ID Google Drive tidak valid.' };

  var settings = getPengaturanDataInternal_();
  var rootFolderId = settings.folderIdDrive || CONFIG.UPLOAD_FOLDER_ID;
  if (fid === rootFolderId) {
    return { ok: false, error: 'Folder utama Drive sekolah dilindungi dan tidak dapat dihapus.' };
  }
  try {
    var file = DriveApp.getFileById(fid);
    if (!isFileInsideUploadFolder_(file, rootFolderId, 0)) {
      return { ok: false, error: 'File berada di luar folder bukti sekolah dan tidak diizinkan untuk dihapus.' };
    }
    file.setTrashed(true);
    return { ok: true, trashed: true, fileId: fid };
  } catch (err) {
    return { ok: false, error: 'Gagal menghapus file di Drive: ' + err.message };
  }
}

function isAllowedAssetId_(fileId) {
  if (!fileId) return false;
  var p = getPengaturanDataInternal_();
  if (fileId === p.logoFileId || fileId === p.kopFileId || fileId === p.ttdKepsekFileId ||
      fileId === CONFIG.DEFAULT_LOGO_ID || fileId === CONFIG.DEFAULT_KOP_ID || fileId === CONFIG.DEFAULT_TTD_KEPSEK_ID) {
    return true;
  }
  try {
    var rootId = p.folderIdDrive || CONFIG.UPLOAD_FOLDER_ID;
    var f = DriveApp.getFileById(fileId);
    if (isFileInsideUploadFolder_(f, rootId, 0)) return true;
  } catch (e) {}
  var jrnRows = readSheetCached_(SHEETS.JURNAL);
  for (var i = 0; i < jrnRows.length; i++) {
    if (String(jrnRows[i]['Bukti Kegiatan'] || '').indexOf(fileId) !== -1 ||
        String(jrnRows[i].BuktiJson || '').indexOf(fileId) !== -1) {
      return true;
    }
  }
  return false;
}

function getAssetDataUrl(fileIdOrUrl) {
  var rawStr = String(fileIdOrUrl || '').trim();
  var fileId = extractDriveId_(rawStr);

  // Dukungan URL gambar non-Drive khusus aset sekolah yang terdaftar di Pengaturan
  if (!fileId && /^https?:\/\//i.test(rawStr)) {
    var p = getPengaturanDataInternal_();
    if (rawStr === p.logoUrl || rawStr === p.kopSurat || rawStr === p.ttdKepalaSekolah) {
      var extCacheKey = 'ASSET_URL_' + Utilities.base64EncodeWebSafe(rawStr).slice(0, 40);
      var extCached = cacheGetJson_(extCacheKey);
      if (extCached) return extCached;
      try {
        var r = UrlFetchApp.fetch(rawStr, { muteHttpExceptions: true });
        if (r.getResponseCode() === 200) {
          var bl = r.getBlob();
          var mType = bl.getContentType() || 'image/png';
          if (mType.indexOf('image/') === 0) {
            var outUrl = { ok: true, mimeType: mType, dataUrl: 'data:' + mType + ';base64,' + Utilities.base64Encode(bl.getBytes()) };
            cachePutJson_(extCacheKey, outUrl, 3600);
            return outUrl;
          }
        }
      } catch (e) {}
    }
    return { ok: false, error: 'URL aset eksternal tidak terdaftar di Pengaturan.' };
  }

  if (!fileId) return { ok: false, error: 'File ID Drive tidak valid.' };
  if (!isAllowedAssetId_(fileId)) {
    return { ok: false, error: 'Akses aset Drive ditolak.' };
  }
  var cacheKey = 'ASSET_' + fileId;
  var cached = cacheGetJson_(cacheKey);
  if (cached) return cached;

  try {
    var file = DriveApp.getFileById(fileId);
    var blob = file.getBlob();
    var bytes = blob.getBytes();
    if (bytes.length > 750000 || String(blob.getContentType() || '').indexOf('image/') !== 0) {
      var thumbResp = UrlFetchApp.fetch('https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1000', {
        headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
        muteHttpExceptions: true
      });
      if (thumbResp.getResponseCode() === 200) {
        blob = thumbResp.getBlob();
        bytes = blob.getBytes();
      }
    }
    var mime = blob.getContentType() || 'image/png';
    if (mime.indexOf('image/') !== 0) {
      return { ok: false, error: 'Aset bukan berkas gambar.' };
    }
    var dataUrl = 'data:' + mime + ';base64,' + Utilities.base64Encode(bytes);
    var res = { ok: true, fileId: fileId, mimeType: mime, dataUrl: dataUrl };
    cachePutJson_(cacheKey, res, 3600);
    return res;
  } catch (err) {
    return { ok: false, error: 'Gagal memuat aset Drive (' + fileId + '): ' + err.message };
  }
}

/* ==================== ABSENSI ENDPOINTS ==================== */

function makeAbsenSesiKey_(tanggal, kelas, mapel, guru, semester, ta) {
  return [
    String(tanggal || '').trim().slice(0, 10),
    String(kelas || '').trim().toLowerCase(),
    String(mapel || '').trim().toLowerCase(),
    String(guru || '').trim().toLowerCase(),
    String(semester || '').trim().toLowerCase(),
    String(ta || '').trim().toLowerCase()
  ].join('|');
}

function getExistingPresensiForClassEndpoint(token, params) {
  var user = token ? requireRole_(token, ['Admin', 'Guru', 'Guru Mapel', 'Murid']) : { role: 'Guest', kelas: getPengaturanDataInternal_().kelasModePublik || '' };
  var tanggal = String(params.tanggal || todayYmd_()).trim().slice(0, 10);
  var kelas = ((user.role === 'Murid' || user.role === 'Guest') && user.kelas) ? user.kelas : String(params.kelas || '').trim();
  if (!kelas) return { ok: true, found: false };

  var data = readSheetCached_(SHEETS.ABSENSI);
  var targetKelas = kelas.toLowerCase();

  // Kelompokkan per sesi (Mapel + NamaGuru) agar tidak mencampur presensi guru yang berbeda
  var sessionsMap = {};
  data.forEach(function (r) {
    var rTgl = String(r.Tanggal || '').trim().slice(0, 10);
    var rKls = String(r.Kelas || '').trim().toLowerCase();
    if (rTgl === tanggal && rKls === targetKelas) {
      var rMapel = String(r['Mata Pelajaran'] || '').trim();
      var rGuru = String(r['Nama Guru'] || '').trim();
      var key = rMapel.toLowerCase() + '||' + rGuru.toLowerCase();
      if (!sessionsMap[key]) {
        sessionsMap[key] = {
          mapel: rMapel,
          guru: rGuru,
          isHarian: rMapel.toLowerCase().indexOf('harian') !== -1 || rGuru.toLowerCase().indexOf('murid') !== -1,
          records: []
        };
      }
      sessionsMap[key].records.push({
        nisn: padNisn10_(r.NISN),
        nama: String(r['Nama Murid'] || '').trim(),
        keterangan: normalizeKeteranganAbsen_(r.Keterangan)
      });
    }
  });

  var sessionKeys = Object.keys(sessionsMap);
  if (!sessionKeys.length) {
    return { ok: true, found: false };
  }

  // Prioritaskan Presensi Harian Murid, atau ambil sesi terbaru
  var chosen = null;
  for (var i = 0; i < sessionKeys.length; i++) {
    if (sessionsMap[sessionKeys[i]].isHarian) {
      chosen = sessionsMap[sessionKeys[i]];
      break;
    }
  }
  if (!chosen) chosen = sessionsMap[sessionKeys[sessionKeys.length - 1]];

  var studentsMap = {};
  var studentsByName = {};
  chosen.records.forEach(function (rec) {
    if (rec.nisn) studentsMap[rec.nisn] = rec.keterangan;
    if (rec.nama) studentsByName[rec.nama.toLowerCase()] = rec.keterangan;
  });

  var sourceInfo = chosen.isHarian
    ? 'Presensi Harian Murid'
    : ('Presensi Sebelumnya (' + (chosen.guru || 'Guru') + ' - ' + (chosen.mapel || 'Mapel') + ')');

  return {
    ok: true,
    found: true,
    source: sourceInfo,
    isHarian: chosen.isHarian,
    guru: chosen.guru || (chosen.isHarian ? 'Perwakilan Murid' : 'Guru Pengajar'),
    mapel: chosen.mapel || (chosen.isHarian ? 'Presensi Harian' : 'Mata Pelajaran'),
    studentsMap: studentsMap,
    studentsByName: studentsByName
  };
}

function submitAbsensiEndpoint(token, payload) {
  var user = token
    ? requireRole_(token, ['Admin', 'Guru', 'Guru Mapel', 'Murid'])
    : { role: 'Guest', username: 'publik', namaGuru: '', kelas: getPengaturanDataInternal_().kelasModePublik || '' };
  var formHeader = payload.formHeader || {};
  var attendanceList = payload.attendanceList || [];
  var replaceSameSession = payload.replaceSameSession !== false; // default true: cegah duplikasi baris

  var isLockedKelas = (user.role === 'Murid' || user.role === 'Guru' || user.role === 'Guru Mapel' || user.role === 'Guest') && user.kelas;
  var kelas = isLockedKelas
    ? String(user.kelas).trim()
    : String(formHeader.kelas || '').trim();
  var tanggal = String(formHeader.tanggal || '').trim().slice(0, 10);
  var semester = String(formHeader.semester || getAutoSemester_(tanggal)).trim();
  var ta = String(formHeader.tahunAjaran || '').trim();

  var namaGuru, mapel;
  if (user.role === 'Murid') {
    namaGuru = 'Murid (' + (user.namaGuru || user.username) + ')';
    mapel = 'Presensi Harian';
  } else if (user.role === 'Guru') {
    namaGuru = user.namaGuru || user.username;
    mapel = String(formHeader.mapel || '').trim();
  } else if (user.role === 'Guest') {
    namaGuru = String(formHeader.namaGuru || 'Mode Publik').trim() || 'Mode Publik';
    mapel = String(formHeader.mapel || 'Presensi Harian').trim() || 'Presensi Harian';
  } else {
    namaGuru = String(formHeader.namaGuru || user.namaGuru || user.username).trim();
    mapel = String(formHeader.mapel || '').trim();
  }

  if (!kelas || !tanggal || !mapel || !namaGuru || !ta || !attendanceList.length) {
    return { ok: false, error: 'Parameter presensi (Kelas, Tanggal, Mapel, Guru, TA, dan Daftar Siswa) wajib lengkap.' };
  }

  return withScriptLock_(function () {
    var ss = getSpreadsheet_();
    var sh = ensureSheet_(ss, SHEETS.ABSENSI);
    var sesiKey = makeAbsenSesiKey_(tanggal, kelas, mapel, namaGuru, semester, ta);
    var now = nowIso_();

    // Cek & ganti sesi yang identik agar tidak menggandakan baris saat submit ulang
    var replacedCount = 0;
    if (replaceSameSession) {
      replacedCount = deleteRowsBatch_(sh, function (r) {
        if (r.SesiKey && r.SesiKey === sesiKey) return true;
        return String(r.Tanggal || '').slice(0, 10) === tanggal &&
               String(r.Kelas || '').trim().toLowerCase() === kelas.toLowerCase() &&
               String(r['Mata Pelajaran'] || '').trim().toLowerCase() === mapel.toLowerCase() &&
               String(r['Nama Guru'] || '').trim().toLowerCase() === namaGuru.toLowerCase();
      });
    }

    var newRows = attendanceList.map(function (item) {
      return buildRowArray_(SHEETS.ABSENSI, {
        NISN: padNisn10_(item.nisn),
        'Nama Murid': String(item.nama || '').trim(),
        'Jenis Kelamin': normalizeGenderShort_(item.jk),
        Kelas: kelas,
        Tanggal: tanggal,
        Keterangan: normalizeKeteranganAbsen_(item.keterangan),
        'Mata Pelajaran': mapel,
        Semester: semester,
        'Tahun Ajaran': ta,
        'Nama Guru': namaGuru,
        AbsensiID: 'ABS-' + generateRandomCode_(8),
        SesiKey: sesiKey,
        DiinputOleh: user.username,
        UpdatedAt: now
      });
    });

    if (newRows.length) {
      sh.getRange(sh.getLastRow() + 1, 1, newRows.length, newRows[0].length).setValues(newRows);
    }
    bumpDataVersion_();
    return {
      ok: true,
      count: newRows.length,
      replaced: replacedCount,
      sesiKey: sesiKey,
      message: replacedCount > 0
        ? ('Berhasil memperbarui ' + newRows.length + ' data presensi kelas ' + kelas + '.')
        : ('Berhasil menyimpan ' + newRows.length + ' data presensi kelas ' + kelas + '.')
    };
  });
}

function getRekapAbsenEndpoint(token, params) {
  params = params || {};
  var bypass = !!(params.bypassCache === true || params.bypassCache === '1' || params.bypassCache === 'true');
  var user = token ? resolveSession_(token) : null;
  if (user && user.role === 'Murid') {
    throw new Error('FORBIDDEN: Akun Murid hanya memiliki akses ke Form Absen Siswa.');
  }
  var isGuest = !user;
  var pubKelas = isGuest ? String(getPengaturanDataInternal_().kelasModePublik || '').trim().toLowerCase() : '';
  var rows = readSheetCached_(SHEETS.ABSENSI, bypass);
  var fKelas = pubKelas || ((user && (user.role === 'Guru' || user.role === 'Guru Mapel') && user.kelas)
    ? String(user.kelas).trim().toLowerCase()
    : String(params.kelas || '').trim().toLowerCase());
  var fSem = String(params.semester || '').trim().toLowerCase();
  var fTa = String(params.tahunAjaran || '').trim().toLowerCase();
  var fMapel = String(params.mapel || '').trim().toLowerCase();
  var fGuru = String(params.namaGuru || '').trim().toLowerCase();
  var fNama = String(params.nama || '').trim().toLowerCase();
  var fStart = String(params.dateFrom || '').trim().slice(0, 10);
  var fEnd = String(params.dateTo || '').trim().slice(0, 10);
  var fQ = String(params.q || '').trim().toLowerCase();
  var limit = parseInt(params.limit, 10) || 0;
  var offset = Math.max(0, parseInt(params.offset, 10) || 0);

  var mapped = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var kls = String(r.Kelas || '').trim();
    var sem = String(r.Semester || '').trim();
    var ta = String(r['Tahun Ajaran'] || '').trim();
    var mp = String(r['Mata Pelajaran'] || '').trim();
    var gr = String(r['Nama Guru'] || '').trim();
    var nm = String(r['Nama Murid'] || '').trim();
    var tgl = String(r.Tanggal || '').slice(0, 10);

    if (fKelas && kls.toLowerCase() !== fKelas) continue;
    if (fSem && sem.toLowerCase() !== fSem) continue;
    if (fTa && ta.toLowerCase() !== fTa) continue;
    if (fMapel && mp.toLowerCase() !== fMapel) continue;
    if (fGuru && gr.toLowerCase() !== fGuru) continue;
    if (fNama && nm.toLowerCase() !== fNama) continue;
    if (fStart && tgl < fStart) continue;
    if (fEnd && tgl > fEnd) continue;

    var nisn = padNisn10_(r.NISN);
    var ket = normalizeKeteranganAbsen_(r.Keterangan);
    if (fQ && (nm + ' ' + nisn + ' ' + ket + ' ' + kls + ' ' + mp).toLowerCase().indexOf(fQ) === -1) continue;

    if (isGuest && nisn.length > 4) {
      nisn = '******' + nisn.slice(-4);
    }
    mapped.push({
      absensiId: r.AbsensiID || '',
      rowIndex: r._rowIndex,
      nisn: nisn,
      nama: nm,
      jk: normalizeGenderShort_(r['Jenis Kelamin']),
      kelas: kls,
      tanggal: tgl,
      keterangan: ket,
      mapel: mp,
      semester: sem,
      tahunAjaran: ta,
      namaGuru: gr,
      diinputOleh: r.DiinputOleh || ''
    });
  }

  if (String(params.sortDir || '').toLowerCase() === 'desc') {
    mapped.sort(function (a, b) { return String(b.tanggal || '').localeCompare(String(a.tanggal || '')); });
  }
  var totalMatched = mapped.length;
  var sliced = limit > 0 ? mapped.slice(offset, offset + limit) : mapped;
  return {
    ok: true,
    isGuest: isGuest,
    totalAll: rows.length,
    totalMatched: totalMatched,
    returned: sliced.length,
    offset: offset,
    limit: limit,
    version: getDataVersion_(),
    rows: sliced
  };
}

function updateRekapAbsenEndpoint(token, payload) {
  var user = requireRole_(token, ['Admin', 'Guru', 'Guru Mapel']);
  var d = payload.data || payload;
  var absensiId = String(d.absensiId || '').trim();
  var rowIndex = parseInt(d.rowIndex, 10) || 0;

  return withScriptLock_(function () {
    var rows = readSheetRows_(SHEETS.ABSENSI);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (absensiId && rows[i].AbsensiID === absensiId) { target = rows[i]; break; }
    }
    if (!target && rowIndex >= 2) {
      for (var j = 0; j < rows.length; j++) {
        if (rows[j]._rowIndex === rowIndex) { target = rows[j]; break; }
      }
    }
    if (!target) return { ok: false, error: 'Data presensi tidak ditemukan atau sudah berubah.' };

    if (user.role === 'Guru') {
      var owner = String(target['Nama Guru'] || '').trim().toLowerCase();
      var me = String(user.namaGuru || '').trim().toLowerCase();
      if (owner && owner !== me && target.DiinputOleh !== user.username) {
        return { ok: false, error: 'FORBIDDEN: Anda hanya dapat mengubah presensi milik Anda sendiri.' };
      }
    }

    var tgl = String(d.tanggal || target.Tanggal || '').trim().slice(0, 10);
    var kls = String(d.kelas || target.Kelas || '').trim();
    var mapel = String(d.mapel || target['Mata Pelajaran'] || '').trim();
    var guru = user.role === 'Guru' ? (user.namaGuru || target['Nama Guru']) : String(d.namaGuru || target['Nama Guru'] || '').trim();
    var sem = String(d.semester || target.Semester || '').trim();
    var ta = String(d.tahunAjaran || target['Tahun Ajaran'] || '').trim();

    var updated = {
      NISN: padNisn10_(d.nisn !== undefined ? d.nisn : target.NISN),
      'Nama Murid': String(d.nama || target['Nama Murid'] || '').trim(),
      'Jenis Kelamin': normalizeGenderShort_(d.jk || target['Jenis Kelamin']),
      Kelas: kls,
      Tanggal: tgl,
      Keterangan: normalizeKeteranganAbsen_(d.keterangan || target.Keterangan),
      'Mata Pelajaran': mapel,
      Semester: sem,
      'Tahun Ajaran': ta,
      'Nama Guru': guru,
      AbsensiID: target.AbsensiID || ('ABS-' + generateRandomCode_(8)),
      SesiKey: makeAbsenSesiKey_(tgl, kls, mapel, guru, sem, ta),
      DiinputOleh: target.DiinputOleh || user.username,
      UpdatedAt: nowIso_()
    };

    updateSheetRow_(SHEETS.ABSENSI, target._rowIndex, updated);
    bumpDataVersion_();
    return { ok: true, message: 'Data presensi berhasil diperbarui!' };
  });
}

function deleteRekapAbsenEndpoint(token, payload) {
  var user = requireRole_(token, ['Admin', 'Guru', 'Guru Mapel']);
  var absensiId = String(payload.absensiId || '').trim();
  var rowIndex = parseInt(payload.rowIndex, 10) || 0;

  return withScriptLock_(function () {
    var sh = ensureSheet_(getSpreadsheet_(), SHEETS.ABSENSI);
    var rows = readSheetRows_(SHEETS.ABSENSI);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (absensiId && rows[i].AbsensiID === absensiId) { target = rows[i]; break; }
    }
    if (!target && rowIndex >= 2) {
      for (var j = 0; j < rows.length; j++) {
        if (rows[j]._rowIndex === rowIndex) { target = rows[j]; break; }
      }
    }
    if (!target) return { ok: false, error: 'Data presensi tidak ditemukan.' };

    if (user.role === 'Guru') {
      var owner = String(target['Nama Guru'] || '').trim().toLowerCase();
      var me = String(user.namaGuru || '').trim().toLowerCase();
      if (owner && owner !== me && target.DiinputOleh !== user.username) {
        return { ok: false, error: 'FORBIDDEN: Anda hanya dapat menghapus presensi milik Anda sendiri.' };
      }
    }

    sh.deleteRow(target._rowIndex);
    bumpDataVersion_();
    return { ok: true, message: 'Data presensi berhasil dihapus!' };
  });
}

/* ==================== JURNAL KBM ENDPOINTS ==================== */

function parseBuktiFromLegacyText_(rawText) {
  var s = String(rawText || '').trim();
  if (!s) return [];
  var urls = s.split(/[\n,]+/).map(function (x) { return x.trim(); }).filter(function (x) {
    return /^https?:\/\//i.test(x);
  });
  return urls.map(function (u, i) {
    var fid = extractDriveId_(u);
    return {
      type: 'URL',
      fileId: fid || '',
      label: 'Lampiran ' + (i + 1),
      url: u,
      thumbnailUrl: fid ? ('https://lh3.googleusercontent.com/d/' + fid + '=w800') : ''
    };
  });
}

function getAutoPertemuanEndpoint(token, params) {
  var user = token ? requireRole_(token, ['Admin', 'Guru', 'Guru Mapel']) : { role: 'Guest', kelas: getPengaturanDataInternal_().kelasModePublik || '' };
  var namaGuru = user.role === 'Guru' ? (user.namaGuru || '') : String(params.namaGuru || '').trim();
  var semester = String(params.semester || '').trim();
  var ta = String(params.tahunAjaran || '').trim();
  var mapel = String(params.mapel || '').trim();
  var kelas = (user.role === 'Guest' && user.kelas) ? user.kelas : String(params.kelas || '').trim();

  var rows = readSheetCached_(SHEETS.JURNAL);
  var count = 0;
  rows.forEach(function (r) {
    if (
      String(r['Nama Guru'] || '').trim().toLowerCase() === namaGuru.toLowerCase() &&
      String(r.Semester || '').trim().toLowerCase() === semester.toLowerCase() &&
      String(r['Tahun Ajaran'] || '').trim().toLowerCase() === ta.toLowerCase() &&
      String(r['Mata Pelajaran'] || '').trim().toLowerCase() === mapel.toLowerCase() &&
      String(r.Kelas || '').trim().toLowerCase() === kelas.toLowerCase()
    ) {
      count++;
    }
  });
  return { ok: true, pertemuanKe: count + 1 };
}

function getAbsensiForJurnalEndpoint(token, params) {
  var user = token ? requireRole_(token, ['Admin', 'Guru', 'Guru Mapel']) : { role: 'Guest', kelas: getPengaturanDataInternal_().kelasModePublik || '' };
  var tanggal = String(params.tanggal || '').trim().slice(0, 10);
  var namaGuru = (user.role === 'Guru' ? user.namaGuru : String(params.namaGuru || '')).trim().toLowerCase();
  var mapel = String(params.mapel || '').trim().toLowerCase();
  var kelas = ((user.role === 'Guest' && user.kelas) ? user.kelas : String(params.kelas || '')).trim().toLowerCase();

  var rows = readSheetCached_(SHEETS.ABSENSI);
  var exactStudents = [];
  var harianStudents = [];
  var anyStudents = [];

  rows.forEach(function (r) {
    var rTgl = String(r.Tanggal || '').trim().slice(0, 10);
    var rKls = String(r.Kelas || '').trim().toLowerCase();
    if (rTgl !== tanggal || rKls !== kelas) return;

    var rMapel = String(r['Mata Pelajaran'] || '').trim().toLowerCase();
    var rGuru = String(r['Nama Guru'] || '').trim().toLowerCase();
    var stObj = {
      nisn: padNisn10_(r.NISN),
      nama: String(r['Nama Murid'] || '').trim(),
      jk: normalizeGenderShort_(r['Jenis Kelamin']),
      keterangan: normalizeKeteranganAbsen_(r.Keterangan)
    };

    if (rMapel === mapel && (!namaGuru || rGuru === namaGuru)) {
      exactStudents.push(stObj);
    } else if (rMapel.indexOf('harian') !== -1 || rGuru.indexOf('murid') !== -1 || !rMapel) {
      harianStudents.push(stObj);
    } else {
      anyStudents.push(stObj);
    }
  });

  function dedupeStudents(list) {
    var seen = {};
    var out = [];
    list.forEach(function (s) {
      var k = s.nisn || s.nama.toLowerCase();
      if (!seen[k]) {
        seen[k] = true;
        out.push(s);
      }
    });
    return out;
  }

  if (exactStudents.length) {
    var ex = dedupeStudents(exactStudents);
    return { ok: true, found: true, isFallbackHarian: false, source: 'Presensi Mapel Guru', total: ex.length, students: ex };
  }
  if (harianStudents.length) {
    var hr = dedupeStudents(harianStudents);
    return { ok: true, found: true, isFallbackHarian: true, source: 'Presensi Harian Murid', total: hr.length, students: hr };
  }
  if (anyStudents.length) {
    var an = dedupeStudents(anyStudents);
    return { ok: true, found: true, isFallbackHarian: true, source: 'Presensi Sebelumnya Hari Ini', total: an.length, students: an };
  }
  return {
    ok: true,
    found: false,
    message: 'Belum ada data presensi murid untuk kelas ' + params.kelas + ' pada tanggal ' + tanggal + '.'
  };
}

function submitJurnalEndpoint(token, payload) {
  var user = token
    ? requireRole_(token, ['Admin', 'Guru', 'Guru Mapel'])
    : { role: 'Guest', username: 'publik', namaGuru: '', kelas: getPengaturanDataInternal_().kelasModePublik || '', ttdDataUrl: '' };
  var d = payload.data || payload;
  var namaGuru = user.role === 'Guru' ? (user.namaGuru || user.username) : String(d.namaGuru || '').trim();
  var tanggal = String(d.tanggal || '').trim().slice(0, 10);
  var semester = String(d.semester || '').trim();
  var tahunAjaran = String(d.tahunAjaran || '').trim();
  var mapel = String(d.mapel || '').trim();
  var jamKe = String(d.jamKe || '').trim();
  var kelas = ((user.role === 'Guru' || user.role === 'Guru Mapel' || user.role === 'Guest') && user.kelas)
    ? String(user.kelas).trim()
    : String(d.kelas || '').trim();
  var pertemuanKe = String(d.pertemuanKe || '').trim();
  var modelPembelajaran = String(d.modelPembelajaran || '').trim();
  var muridTidakHadir = String(d.muridTidakHadir || '').trim();
  var ketuntasanMateri = String(d.ketuntasanMateri || '').trim();
  var materi = String(d.materiPembelajaran || d.materi || '').trim();
  var rawBuktiList = Array.isArray(d.buktiList) ? d.buktiList : [];
  var hasBukti = rawBuktiList.some(function (b) { return !!(b && (b.url || b.fileId)); }) || !!String(d.buktiKegiatan || '').trim();
  var ttdInput = String(d.ttdDataUrl || '').trim();

  if (!tanggal || !namaGuru || !semester || !tahunAjaran || !mapel || !kelas || !jamKe || !(parseInt(pertemuanKe, 10) >= 1) || !modelPembelajaran || !muridTidakHadir || !ketuntasanMateri || !materi) {
    return { ok: false, error: 'Semua kolom bertanda (*) pada Formulir Log Kegiatan Mengajar (KBM) wajib diisi lengkap.' };
  }
  if (!hasBukti) {
    return { ok: false, error: 'Lampiran Bukti Kegiatan (*) wajib diisi atau pastikan proses unggah ke Drive sudah selesai.' };
  }
  if (!ttdInput) {
    return { ok: false, error: 'Tanda Tangan Digital Guru (*) wajib diisi sebelum menyimpan jurnal.' };
  }

  return withScriptLock_(function () {
    var buktiList = rawBuktiList;
    var buktiMode = String(d.buktiMode || (buktiList.length ? buktiList[0].type || 'URL' : '')).trim();
    var buktiLinks = buktiList.map(function (b) { return b.url; }).filter(Boolean);
    var legacyText = buktiLinks.length ? buktiLinks.join(', \n') : String(d.buktiKegiatan || '').trim();
    if (!buktiList.length && legacyText) {
      buktiList = parseBuktiFromLegacyText_(legacyText);
      buktiMode = 'URL';
    }

    var now = nowIso_();
    var ttd = ttdInput;
    var jurnalId = 'JRN-' + generateRandomCode_(8);

    appendSheetRow_(SHEETS.JURNAL, {
      Tanggal: tanggal,
      'Nama Guru': namaGuru,
      Semester: semester,
      'Tahun Ajaran': tahunAjaran,
      'Mata Pelajaran': mapel,
      'Jam Ke': jamKe,
      Kelas: kelas,
      'Pertemuan Ke': pertemuanKe,
      'Model Pembelajaran': modelPembelajaran,
      'Materi Pembelajaran': materi,
      'Murid Tidak Hadir': muridTidakHadir,
      'Ketuntasan Materi': ketuntasanMateri,
      'Bukti Kegiatan': legacyText,
      Timestamp: now,
      JurnalID: jurnalId,
      BuktiMode: buktiMode,
      BuktiJson: buktiList.length ? JSON.stringify(buktiList) : '',
      TtdDataUrl: ttd,
      DiinputOleh: user.username,
      UpdatedAt: now
    });

    bumpDataVersion_();
    return { ok: true, jurnalId: jurnalId, message: 'Jurnal KBM berhasil disimpan!' };
  });
}

function getHasilJurnalEndpoint(token, params) {
  params = params || {};
  var bypass = !!(params.bypassCache === true || params.bypassCache === '1' || params.bypassCache === 'true');
  var user = token ? resolveSession_(token) : null;
  if (user && user.role === 'Murid') {
    throw new Error('FORBIDDEN: Akun Murid hanya memiliki akses ke Form Absen Siswa.');
  }
  var isGuest = !user;
  var pubKelas = isGuest ? String(getPengaturanDataInternal_().kelasModePublik || '').trim().toLowerCase() : '';
  var rows = readSheetCached_(SHEETS.JURNAL, bypass);
  var sigMap = getTeacherSignaturesMap_();
  var nipMap = getTeacherNipsMap_();

  var fKelas = pubKelas || ((user && (user.role === 'Guru' || user.role === 'Guru Mapel') && user.kelas)
    ? String(user.kelas).trim().toLowerCase()
    : String(params.kelas || '').trim().toLowerCase());
  var fSem = String(params.semester || '').trim().toLowerCase();
  var fTa = String(params.tahunAjaran || '').trim().toLowerCase();
  var fMapel = String(params.mapel || '').trim().toLowerCase();
  var fGuru = String(params.namaGuru || '').trim().toLowerCase();
  var fStart = String(params.dateFrom || '').trim().slice(0, 10);
  var fEnd = String(params.dateTo || '').trim().slice(0, 10);
  var fQ = String(params.q || '').trim().toLowerCase();
  var limit = parseInt(params.limit, 10) || 0;
  var offset = Math.max(0, parseInt(params.offset, 10) || 0);

  var mapped = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var tgl = String(r.Tanggal || '').slice(0, 10);
    var namaGuru = String(r['Nama Guru'] || '').trim();
    var sem = String(r.Semester || '').trim();
    var ta = String(r['Tahun Ajaran'] || '').trim();
    var mapel = String(r['Mata Pelajaran'] || '').trim();
    var kelas = String(r.Kelas || '').trim();
    var model = String(r['Model Pembelajaran'] || '').trim();
    var materi = String(r['Materi Pembelajaran'] || '').trim();
    var mtd = String(r['Murid Tidak Hadir'] || '').trim();

    if (fKelas && kelas.toLowerCase() !== fKelas) continue;
    if (fSem && sem.toLowerCase() !== fSem) continue;
    if (fTa && ta.toLowerCase() !== fTa) continue;
    if (fMapel && mapel.toLowerCase() !== fMapel) continue;
    if (fGuru && namaGuru.toLowerCase() !== fGuru) continue;
    if (fStart && tgl < fStart) continue;
    if (fEnd && tgl > fEnd) continue;
    if (fQ && (materi + ' ' + model + ' ' + mtd + ' ' + mapel + ' ' + namaGuru).toLowerCase().indexOf(fQ) === -1) continue;

    var buktiJsonStr = r.BuktiJson || '';
    var buktiText = String(r['Bukti Kegiatan'] || '').trim();
    var buktiList = [];
    if (buktiJsonStr) {
      try {
        var parsed = JSON.parse(buktiJsonStr);
        if (Array.isArray(parsed)) buktiList = parsed;
      } catch (e) {}
    }
    if (!buktiList.length && buktiText) {
      buktiList = parseBuktiFromLegacyText_(buktiText);
    }

    // Hemat bandwidth: jika TTD sama dengan profil guru di teacherSignatures, kirim penanda '@profile'
    var ttdVal = '';
    if (r.TtdDataUrl) {
      var profSig = sigMap[namaGuru.toLowerCase()] || '';
      ttdVal = (profSig && r.TtdDataUrl === profSig) ? '@profile' : r.TtdDataUrl;
    }

    mapped.push({
      jurnalId: r.JurnalID || '',
      rowIndex: r._rowIndex,
      tanggal: tgl,
      namaGuru: namaGuru,
      semester: sem,
      tahunAjaran: ta,
      mapel: mapel,
      jamKe: String(r['Jam Ke'] || '').trim(),
      kelas: kelas,
      pertemuanKe: String(r['Pertemuan Ke'] || '').trim(),
      modelPembelajaran: model,
      materi: materi,
      muridTidakHadir: mtd,
      ketuntasan: String(r['Ketuntasan Materi'] || '').trim(),
      bukti: buktiText,
      buktiMode: r.BuktiMode || (buktiList.length ? (buktiList[0].type || 'URL') : 'URL'),
      buktiList: buktiList,
      ttdDataUrl: ttdVal,
      diinputOleh: r.DiinputOleh || ''
    });
  }

  if (String(params.sortDir || '').toLowerCase() === 'desc') {
    mapped.sort(function (a, b) { return String(b.tanggal || '').localeCompare(String(a.tanggal || '')); });
  }
  var totalMatched = mapped.length;
  var sliced = limit > 0 ? mapped.slice(offset, offset + limit) : mapped;

  return {
    ok: true,
    isGuest: isGuest,
    totalAll: rows.length,
    totalMatched: totalMatched,
    returned: sliced.length,
    offset: offset,
    limit: limit,
    version: getDataVersion_(),
    rows: sliced,
    teacherSignatures: sigMap,
    teacherNips: nipMap
  };
}

function updateJurnalEndpoint(token, payload) {
  var user = requireRole_(token, ['Admin', 'Guru', 'Guru Mapel']);
  var d = payload.data || payload;
  var jurnalId = String(d.jurnalId || '').trim();
  var rowIndex = parseInt(d.rowIndex, 10) || 0;

  return withScriptLock_(function () {
    var rows = readSheetRows_(SHEETS.JURNAL);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (jurnalId && rows[i].JurnalID === jurnalId) { target = rows[i]; break; }
    }
    if (!target && rowIndex >= 2) {
      for (var j = 0; j < rows.length; j++) {
        if (rows[j]._rowIndex === rowIndex) { target = rows[j]; break; }
      }
    }
    if (!target) return { ok: false, error: 'Catatan jurnal tidak ditemukan.' };

    if (user.role === 'Guru') {
      var owner = String(target['Nama Guru'] || '').trim().toLowerCase();
      var me = String(user.namaGuru || '').trim().toLowerCase();
      if (owner && owner !== me && target.DiinputOleh !== user.username) {
        return { ok: false, error: 'FORBIDDEN: Anda hanya dapat mengedit jurnal KBM milik Anda sendiri.' };
      }
    }

    var buktiList = Array.isArray(d.buktiList) ? d.buktiList : null;
    var buktiMode = String(d.buktiMode || target.BuktiMode || 'URL').trim();
    var legacyText = d.buktiKegiatan !== undefined ? String(d.buktiKegiatan || '').trim() : String(target['Bukti Kegiatan'] || '').trim();
    if (buktiList !== null) {
      var urls = buktiList.map(function (b) { return b.url; }).filter(Boolean);
      legacyText = urls.join(', \n');
    } else if (legacyText) {
      buktiList = parseBuktiFromLegacyText_(legacyText);
    } else {
      buktiList = [];
    }

    // Hapus file Drive lama yang tidak lagi dipakai di buktiList baru
    var keepIds = {};
    buktiList.forEach(function (b) {
      var id = extractDriveId_((b && (b.fileId || b.url)) || '');
      if (id) keepIds[id] = true;
    });
    var oldArr = [];
    try { oldArr = target.BuktiJson ? JSON.parse(target.BuktiJson) : parseBuktiFromLegacyText_(target['Bukti Kegiatan']); } catch (e) {}
    var removedArr = oldArr.filter(function (o) {
      var oid = extractDriveId_((o && (o.fileId || o.url)) || '');
      return oid && !keepIds[oid];
    });
    if (removedArr.length) {
      trashDriveFilesFromBukti_(removedArr, '');
    }

    var updated = {
      Tanggal: String(d.tanggal || target.Tanggal || '').trim().slice(0, 10),
      'Nama Guru': user.role === 'Guru' ? (user.namaGuru || target['Nama Guru']) : String(d.namaGuru || target['Nama Guru'] || '').trim(),
      Semester: String(d.semester || target.Semester || '').trim(),
      'Tahun Ajaran': String(d.tahunAjaran || target['Tahun Ajaran'] || '').trim(),
      'Mata Pelajaran': String(d.mapel || target['Mata Pelajaran'] || '').trim(),
      'Jam Ke': String(d.jamKe !== undefined ? d.jamKe : target['Jam Ke']).trim(),
      Kelas: String(d.kelas || target.Kelas || '').trim(),
      'Pertemuan Ke': String(d.pertemuanKe || target['Pertemuan Ke'] || '1').trim(),
      'Model Pembelajaran': String(d.modelPembelajaran !== undefined ? d.modelPembelajaran : target['Model Pembelajaran']).trim(),
      'Materi Pembelajaran': String(d.materiPembelajaran || d.materi || target['Materi Pembelajaran'] || '').trim(),
      'Murid Tidak Hadir': String(d.muridTidakHadir !== undefined ? d.muridTidakHadir : target['Murid Tidak Hadir']).trim(),
      'Ketuntasan Materi': String(d.ketuntasanMateri || d.ketuntasan || target['Ketuntasan Materi'] || '').trim(),
      'Bukti Kegiatan': legacyText,
      Timestamp: target.Timestamp || nowIso_(),
      JurnalID: target.JurnalID || ('JRN-' + generateRandomCode_(8)),
      BuktiMode: buktiMode,
      BuktiJson: buktiList.length ? JSON.stringify(buktiList) : '',
      TtdDataUrl: d.ttdDataUrl !== undefined ? String(d.ttdDataUrl || '') : (target.TtdDataUrl || ''),
      DiinputOleh: target.DiinputOleh || user.username,
      UpdatedAt: nowIso_()
    };

    updateSheetRow_(SHEETS.JURNAL, target._rowIndex, updated);
    bumpDataVersion_();
    return { ok: true, message: 'Catatan jurnal KBM berhasil diperbarui!' };
  });
}

function deleteJurnalEndpoint(token, payload) {
  var user = requireRole_(token, ['Admin', 'Guru', 'Guru Mapel']);
  var jurnalId = String(payload.jurnalId || '').trim();
  var rowIndex = parseInt(payload.rowIndex, 10) || 0;

  return withScriptLock_(function () {
    var sh = ensureSheet_(getSpreadsheet_(), SHEETS.JURNAL);
    var rows = readSheetRows_(SHEETS.JURNAL);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (jurnalId && rows[i].JurnalID === jurnalId) { target = rows[i]; break; }
    }
    if (!target && rowIndex >= 2) {
      for (var j = 0; j < rows.length; j++) {
        if (rows[j]._rowIndex === rowIndex) { target = rows[j]; break; }
      }
    }
    if (!target) return { ok: false, error: 'Data jurnal tidak ditemukan.' };

    if (user.role === 'Guru') {
      var owner = String(target['Nama Guru'] || '').trim().toLowerCase();
      var me = String(user.namaGuru || '').trim().toLowerCase();
      if (owner && owner !== me && target.DiinputOleh !== user.username) {
        return { ok: false, error: 'FORBIDDEN: Anda hanya dapat menghapus jurnal milik Anda sendiri.' };
      }
    }

    trashDriveFilesFromBukti_(target.BuktiJson, target['Bukti Kegiatan']);
    sh.deleteRow(target._rowIndex);
    bumpDataVersion_();
    return { ok: true, message: 'Catatan jurnal & berkas bukti Drive terkait berhasil dihapus.' };
  });
}

/* ==================== MASTER DATA MURID & GURU (ADMIN) ==================== */

function getMasterDataEndpoint(token) {
  requireRole_(token, ['Admin']);
  return { ok: true, data: getMasterMuridGuruInternal_() };
}

function rewriteMuridGuruColumns_(muridArr, guruArr) {
  var ss = getSpreadsheet_();
  var sh = ensureSheet_(ss, SHEETS.MURID_GURU);
  var lr = sh.getLastRow();
  var lc = Math.max(sh.getLastColumn(), HEADERS.DataMuridGuru.length);
  if (lr > 1) {
    sh.getRange(2, 1, lr - 1, lc).clearContent();
  }
  var maxLen = Math.max(muridArr.length, guruArr.length);
  if (maxLen === 0) return;

  var grid = [];
  for (var i = 0; i < maxLen; i++) {
    var m = muridArr[i] || {};
    var g = guruArr[i] || {};
    grid.push(buildRowArray_(SHEETS.MURID_GURU, {
      NISN: m.nisn ? padNisn10_(m.nisn) : '',
      'Nama Murid': m.nama || '',
      'Jenis Kelamin': m.jk ? normalizeGenderShort_(m.jk) : '',
      Kelas: m.kelas || '',
      'Nama Guru': g.nama || '',
      NIP: g.nip || '',
      MuridID: m.muridId || (m.nama ? ('MRD-' + generateRandomCode_(6)) : ''),
      GuruID: g.guruId || (g.nama ? ('GRU-' + generateRandomCode_(6)) : '')
    }));
  }
  sh.getRange(2, 1, grid.length, grid[0].length).setValues(grid);
}

function upsertStudentEndpoint(token, payload) {
  requireRole_(token, ['Admin']);
  var d = payload.student || payload;
  var nama = String(d.nama || '').trim();
  var kelas = String(d.kelas || '').trim();
  if (!nama || !kelas) return { ok: false, error: 'Nama Murid dan Kelas wajib diisi.' };

  return withScriptLock_(function () {
    var rows = readSheetRows_(SHEETS.MURID_GURU);
    var murids = [];
    var gurus = [];
    var found = false;
    var targetId = String(d.muridId || '').trim();

    rows.forEach(function (r) {
      if (r['Nama Murid']) {
        var isMatch = targetId && r.MuridID === targetId;
        if (isMatch) {
          found = true;
          murids.push({
            muridId: r.MuridID,
            nisn: padNisn10_(d.nisn),
            nama: nama,
            jk: normalizeGenderShort_(d.jk || 'L'),
            kelas: kelas
          });
        } else {
          murids.push({
            muridId: r.MuridID || ('MRD-' + generateRandomCode_(6)),
            nisn: padNisn10_(r.NISN),
            nama: String(r['Nama Murid']).trim(),
            jk: normalizeGenderShort_(r['Jenis Kelamin']),
            kelas: String(r.Kelas || '').trim()
          });
        }
      }
      if (r['Nama Guru']) {
        gurus.push({
          guruId: r.GuruID || ('GRU-' + generateRandomCode_(6)),
          nama: String(r['Nama Guru']).trim(),
          nip: String(r.NIP || '').trim()
        });
      }
    });

    var savedStudent = null;
    if (found) {
      savedStudent = murids.filter(function (x) { return x.muridId === targetId; })[0] || null;
    } else {
      savedStudent = {
        muridId: 'MRD-' + generateRandomCode_(6),
        nisn: padNisn10_(d.nisn),
        nama: nama,
        jk: normalizeGenderShort_(d.jk || 'L'),
        kelas: kelas
      };
      murids.push(savedStudent);
    }

    rewriteMuridGuruColumns_(murids, gurus);
    bumpDataVersion_(null, [SHEETS.MURID_GURU]);
    return { ok: true, student: savedStudent, message: found ? 'Data murid berhasil diperbarui.' : 'Murid baru berhasil ditambahkan.' };
  });
}

function deleteStudentEndpoint(token, payload) {
  requireRole_(token, ['Admin']);
  var muridId = String(payload.muridId || '').trim();
  if (!muridId) return { ok: false, error: 'MuridID wajib diisi.' };

  return withScriptLock_(function () {
    var rows = readSheetRows_(SHEETS.MURID_GURU);
    var murids = [];
    var gurus = [];
    var removed = false;
    rows.forEach(function (r) {
      if (r['Nama Murid']) {
        if (r.MuridID === muridId) {
          removed = true;
        } else {
          murids.push({
            muridId: r.MuridID || ('MRD-' + generateRandomCode_(6)),
            nisn: padNisn10_(r.NISN),
            nama: String(r['Nama Murid']).trim(),
            jk: normalizeGenderShort_(r['Jenis Kelamin']),
            kelas: String(r.Kelas || '').trim()
          });
        }
      }
      if (r['Nama Guru']) {
        gurus.push({
          guruId: r.GuruID || ('GRU-' + generateRandomCode_(6)),
          nama: String(r['Nama Guru']).trim(),
          nip: String(r.NIP || '').trim()
        });
      }
    });
    if (!removed) return { ok: false, error: 'Data murid tidak ditemukan.' };
    rewriteMuridGuruColumns_(murids, gurus);
    bumpDataVersion_(null, [SHEETS.MURID_GURU]);
    return { ok: true, message: 'Data murid berhasil dihapus.' };
  });
}

function upsertTeacherEndpoint(token, payload) {
  requireRole_(token, ['Admin']);
  var d = payload.teacher || payload;
  var nama = String(d.nama || '').trim();
  if (!nama) return { ok: false, error: 'Nama Guru wajib diisi.' };

  return withScriptLock_(function () {
    var rows = readSheetRows_(SHEETS.MURID_GURU);
    var murids = [];
    var gurus = [];
    var found = false;
    var targetId = String(d.guruId || '').trim();

    rows.forEach(function (r) {
      if (r['Nama Murid']) {
        murids.push({
          muridId: r.MuridID || ('MRD-' + generateRandomCode_(6)),
          nisn: padNisn10_(r.NISN),
          nama: String(r['Nama Murid']).trim(),
          jk: normalizeGenderShort_(r['Jenis Kelamin']),
          kelas: String(r.Kelas || '').trim()
        });
      }
      if (r['Nama Guru']) {
        if (targetId && r.GuruID === targetId) {
          found = true;
          gurus.push({
            guruId: r.GuruID,
            nama: nama,
            nip: String(d.nip || '').trim()
          });
        } else {
          gurus.push({
            guruId: r.GuruID || ('GRU-' + generateRandomCode_(6)),
            nama: String(r['Nama Guru']).trim(),
            nip: String(r.NIP || '').trim()
          });
        }
      }
    });

    var savedTeacher = null;
    if (found) {
      savedTeacher = gurus.filter(function (x) { return x.guruId === targetId; })[0] || null;
    } else {
      savedTeacher = {
        guruId: 'GRU-' + generateRandomCode_(6),
        nama: nama,
        nip: String(d.nip || '').trim()
      };
      gurus.push(savedTeacher);
    }

    rewriteMuridGuruColumns_(murids, gurus);
    bumpDataVersion_(null, [SHEETS.MURID_GURU]);
    return { ok: true, teacher: savedTeacher, message: found ? 'Data guru berhasil diperbarui.' : 'Data guru baru berhasil ditambahkan.' };
  });
}

function deleteTeacherEndpoint(token, payload) {
  requireRole_(token, ['Admin']);
  var guruId = String(payload.guruId || '').trim();
  if (!guruId) return { ok: false, error: 'GuruID wajib diisi.' };

  return withScriptLock_(function () {
    var rows = readSheetRows_(SHEETS.MURID_GURU);
    var murids = [];
    var gurus = [];
    var removed = false;
    rows.forEach(function (r) {
      if (r['Nama Murid']) {
        murids.push({
          muridId: r.MuridID || ('MRD-' + generateRandomCode_(6)),
          nisn: padNisn10_(r.NISN),
          nama: String(r['Nama Murid']).trim(),
          jk: normalizeGenderShort_(r['Jenis Kelamin']),
          kelas: String(r.Kelas || '').trim()
        });
      }
      if (r['Nama Guru']) {
        if (r.GuruID === guruId) {
          removed = true;
        } else {
          gurus.push({
            guruId: r.GuruID || ('GRU-' + generateRandomCode_(6)),
            nama: String(r['Nama Guru']).trim(),
            nip: String(r.NIP || '').trim()
          });
        }
      }
    });
    if (!removed) return { ok: false, error: 'Data guru tidak ditemukan.' };
    rewriteMuridGuruColumns_(murids, gurus);
    bumpDataVersion_();
    return { ok: true, message: 'Data guru berhasil dihapus.' };
  });
}

function importDataMuridGuruEndpoint(token, payload) {
  requireRole_(token, ['Admin']);
  var dataArray = payload.rows || payload.dataArray || [];
  if (!dataArray.length) return { ok: false, error: 'Data impor kosong.' };

  return withScriptLock_(function () {
    var murids = [];
    var gurus = [];
    dataArray.forEach(function (item) {
      if (item.namaMurid) {
        murids.push({
          muridId: 'MRD-' + generateRandomCode_(6),
          nisn: padNisn10_(item.nisn),
          nama: String(item.namaMurid || '').trim(),
          jk: normalizeGenderShort_(item.jk || 'L'),
          kelas: String(item.kelas || '').trim()
        });
      }
      if (item.namaGuru) {
        gurus.push({
          guruId: 'GRU-' + generateRandomCode_(6),
          nama: String(item.namaGuru || '').trim(),
          nip: String(item.nip || '').trim()
        });
      }
    });
    rewriteMuridGuruColumns_(murids, gurus);
    bumpDataVersion_();
    return { ok: true, count: Math.max(murids.length, gurus.length), muridCount: murids.length, guruCount: gurus.length };
  });
}

/* ==================== MANAJEMEN PENGGUNA & PROFIL ==================== */

function getUsersEndpoint(token, params) {
  requireRole_(token, ['Admin']);
  var bypass = !!(params && (params.bypassCache === true || params.bypassCache === '1' || params.bypassCache === 'true'));
  autoSyncSchemaAndHeal_(false);
  var rows = readSheetCached_(SHEETS.USERS, bypass);
  var out = rows.filter(function (r) { return r.Username; }).map(function (r, idx) {
    var role = normalizeRole_(r.Roll);
    var kelas = String(r.Kelas || '').trim();
    if (role === 'Murid' && !kelas && r['Foto Guru'] && String(r['Foto Guru']).indexOf('http') === -1) {
      kelas = String(r['Foto Guru']).trim();
    }
    var plainPw = decryptVaultText_(r.PasswordEnc, r.Salt);
    if (!plainPw && r.Password && r.Password !== '***' && r.Password !== 'HASHED') {
      plainPw = String(r.Password);
    }
    return {
      userId: r.UserID || '',
      no: r.No || (idx + 1),
      username: String(r.Username || '').trim(),
      passwordPlain: plainPw || '',
      hasPassword: !!(r.PasswordHash || plainPw),
      role: role,
      namaGuru: String(r['Nama Guru'] || '').trim(),
      nip: String(r.NIP || '').trim(),
      kelas: kelas,
      status: String(r.Status || 'AKTIF').trim().toUpperCase(),
      lastLogin: r.LastLogin || ''
    };
  });
  return { ok: true, rows: out };
}

function saveUserEndpoint(token, payload) {
  var actor = requireRole_(token, ['Admin']);
  var d = payload.user || payload;
  var oldUsername = String(d.oldUsername || '').trim();
  var userId = String(d.userId || '').trim();
  var newUsername = String(d.username || '').trim();
  var password = String(d.password || '');
  var role = normalizeRole_(d.role || 'Guru');
  var namaGuru = String(d.namaGuru || '').trim();
  var nip = String(d.nip || '').trim();
  var kelas = String(d.kelas || '').trim();
  var status = String(d.status || 'AKTIF').trim().toUpperCase() === 'NONAKTIF' ? 'NONAKTIF' : 'AKTIF';

  if (!newUsername) return { ok: false, error: 'Username wajib diisi.' };
  if (role === 'Murid' && !kelas) return { ok: false, error: 'Untuk role Murid, Kelas Khusus wajib dipilih.' };

  return withScriptLock_(function () {
    var rows = readSheetRows_(SHEETS.USERS);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if (userId && rows[i].UserID === userId) { target = rows[i]; break; }
      if (oldUsername && String(rows[i].Username || '').trim().toLowerCase() === oldUsername.toLowerCase()) { target = rows[i]; break; }
    }

    // Cek duplikasi username
    for (var j = 0; j < rows.length; j++) {
      var rU = String(rows[j].Username || '').trim().toLowerCase();
      if (rU === newUsername.toLowerCase() && (!target || rows[j]._rowIndex !== target._rowIndex)) {
        return { ok: false, error: 'Username "' + newUsername + '" sudah terdaftar!' };
      }
    }

    if (!target && (!password || password.length < 4)) {
      return { ok: false, error: 'Password minimal 4 karakter untuk akun baru.' };
    }
    if (target && target.UserID === actor.userId && status === 'NONAKTIF') {
      return { ok: false, error: 'Tidak dapat menonaktifkan akun Anda sendiri yang sedang aktif.' };
    }

    var now = nowIso_();
    var salt = target ? (target.Salt || '') : '';
    var pwHash = target ? (target.PasswordHash || '') : '';
    var pwEnc = target ? (target.PasswordEnc || '') : '';
    if (password) {
      if (password.length < 4) return { ok: false, error: 'Password minimal 4 karakter.' };
      salt = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
      pwHash = hashPassword_(password, salt);
      pwEnc = encryptVaultText_(password, salt);
    }

    var savedKelas = (role === 'Murid' || role === 'Guru' || role === 'Guru Mapel') ? kelas : '';
    var obj = {
      No: target ? target.No : (rows.length + 1),
      Username: newUsername,
      Password: '***',
      Roll: role,
      'Nama Guru': namaGuru || newUsername,
      NIP: nip,
      'Foto Guru': role === 'Murid' ? kelas : (target ? (target['Foto Guru'] || '') : ''),
      UserID: target ? (target.UserID || ('USR-' + generateRandomCode_(6))) : ('USR-' + generateRandomCode_(6)),
      Kelas: savedKelas,
      PasswordHash: pwHash,
      Salt: salt,
      PasswordEnc: pwEnc,
      Status: status,
      TtdDataUrl: target ? (target.TtdDataUrl || '') : '',
      CreatedAt: target ? (target.CreatedAt || now) : now,
      LastLogin: target ? (target.LastLogin || '') : ''
    };

    if (target) {
      updateSheetRow_(SHEETS.USERS, target._rowIndex, obj);
      // Invalidasi sesi aktif pengguna yang diubah agar role/status baru langsung berlaku
      var sessRows = readSheetRows_(SHEETS.SESSIONS);
      var sessCache = CacheService.getScriptCache();
      sessRows.forEach(function (s) {
        if (s.UserID === obj.UserID || String(s.Username).toLowerCase() === String(obj.Username).toLowerCase()) {
          try { sessCache.remove('SESS_' + s.Token); } catch (e) {}
        }
      });
      if (status === 'NONAKTIF') {
        var sSh = ensureSheet_(getSpreadsheet_(), SHEETS.SESSIONS);
        deleteRowsBatch_(sSh, function (s) { return s.UserID === obj.UserID; });
      }
    } else {
      appendSheetRow_(SHEETS.USERS, obj);
    }
    bumpDataVersion_();
    return {
      ok: true,
      message: target ? 'Data pengguna berhasil diperbarui!' : 'Pengguna baru berhasil ditambahkan!'
    };
  });
}

function deleteUserEndpoint(token, payload) {
  var actor = requireRole_(token, ['Admin']);
  var username = String(payload.username || '').trim();
  var userId = String(payload.userId || '').trim();

  return withScriptLock_(function () {
    var sh = ensureSheet_(getSpreadsheet_(), SHEETS.USERS);
    var rows = readSheetRows_(SHEETS.USERS);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if ((userId && rows[i].UserID === userId) || (username && String(rows[i].Username || '').trim().toLowerCase() === username.toLowerCase())) {
        target = rows[i];
        break;
      }
    }
    if (!target) return { ok: false, error: 'Pengguna tidak ditemukan.' };
    if (normalizeRole_(target.Roll) === 'Admin' || String(target.Username).toLowerCase() === 'admin' || target.UserID === actor.userId) {
      return { ok: false, error: 'Akun Administrator utama / akun yang sedang login dilindungi dan tidak dapat dihapus.' };
    }

    sh.deleteRow(target._rowIndex);
    // Re-number kolom No
    var rem = readSheetRows_(SHEETS.USERS);
    rem.forEach(function (r, idx) {
      r.No = idx + 1;
      updateSheetRow_(SHEETS.USERS, r._rowIndex, r);
    });
    // Hapus sesi aktif milik user tersebut
    var sSh = ensureSheet_(getSpreadsheet_(), SHEETS.SESSIONS);
    deleteRowsBatch_(sSh, function (s) { return s.UserID === target.UserID; });

    bumpDataVersion_();
    return { ok: true, message: 'Pengguna berhasil dihapus.' };
  });
}

function importUsersFromExcelEndpoint(token, payload) {
  requireRole_(token, ['Admin']);
  var usersArray = payload.users || [];
  if (!usersArray.length) return { ok: false, error: 'Daftar pengguna impor kosong.' };

  return withScriptLock_(function () {
    var sh = ensureSheet_(getSpreadsheet_(), SHEETS.USERS);
    var existing = readSheetRows_(SHEETS.USERS);
    var admins = existing.filter(function (r) {
      return r.Username && normalizeRole_(r.Roll) === 'Admin';
    });

    if (!admins.length) {
      var salt = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
      admins.push({
        No: 1,
        Username: 'admin',
        Password: '***',
        Roll: 'Admin',
        'Nama Guru': 'Administrator',
        NIP: '-',
        'Foto Guru': '',
        UserID: 'USR-ADMIN-001',
        Kelas: '',
        PasswordHash: hashPassword_('Admin@2026', salt),
        Salt: salt,
        PasswordEnc: encryptVaultText_('Admin@2026', salt),
        Status: 'AKTIF',
        TtdDataUrl: '',
        CreatedAt: nowIso_(),
        LastLogin: ''
      });
    }

    var now = nowIso_();
    var validNew = [];
    var seenU = {};
    admins.forEach(function (a) { seenU[String(a.Username).toLowerCase()] = true; });

    usersArray.forEach(function (u) {
      var uname = String(u.username || '').trim();
      var role = normalizeRole_(u.role || 'Guru');
      if (!uname || role === 'Admin' || seenU[uname.toLowerCase()]) return;
      seenU[uname.toLowerCase()] = true;
      var pw = String(u.password || '123456').trim();
      var salt = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
      validNew.push({
        Username: uname,
        Password: '***',
        Roll: role,
        'Nama Guru': String(u.namaGuru || uname).trim(),
        NIP: String(u.nip || '').trim(),
        'Foto Guru': role === 'Murid' ? String(u.kelas || '').trim() : '',
        UserID: 'USR-' + generateRandomCode_(6),
        Kelas: role === 'Murid' ? String(u.kelas || '').trim() : '',
        PasswordHash: hashPassword_(pw, salt),
        Salt: salt,
        PasswordEnc: encryptVaultText_(pw, salt),
        Status: 'AKTIF',
        TtdDataUrl: '',
        CreatedAt: now,
        LastLogin: ''
      });
    });

    var finalRows = [];
    var noCounter = 1;
    admins.forEach(function (a) {
      a.No = noCounter++;
      finalRows.push(buildRowArray_(SHEETS.USERS, a));
    });
    validNew.forEach(function (nu) {
      nu.No = noCounter++;
      finalRows.push(buildRowArray_(SHEETS.USERS, nu));
    });

    var lr = sh.getLastRow();
    var lc = Math.max(sh.getLastColumn(), HEADERS.DataUser.length);
    if (lr > 1) sh.getRange(2, 1, lr - 1, lc).clearContent();
    if (finalRows.length) sh.getRange(2, 1, finalRows.length, finalRows[0].length).setValues(finalRows);

    bumpDataVersion_();
    return {
      ok: true,
      count: validNew.length,
      message: 'Berhasil mengimpor ' + validNew.length + ' akun pengguna. Akun Administrator tetap dilindungi.'
    };
  });
}

function updateProfileEndpoint(token, payload) {
  var actor = requireAuth_(token);
  return withScriptLock_(function () {
    var rows = readSheetRows_(SHEETS.USERS);
    for (var i = 0; i < rows.length; i++) {
      var u = rows[i];
      if (u.UserID === actor.userId || String(u.Username).toLowerCase() === String(actor.username).toLowerCase()) {
        if (payload.namaGuru !== undefined && String(payload.namaGuru).trim()) {
          u['Nama Guru'] = String(payload.namaGuru).trim();
        }
        if (payload.nip !== undefined) u.NIP = String(payload.nip).trim();
        if (payload.ttdDataUrl !== undefined) u.TtdDataUrl = String(payload.ttdDataUrl || '');

        if (payload.newPassword) {
          var newPw = String(payload.newPassword);
          if (newPw.length < 4) return { ok: false, error: 'Password baru minimal 4 karakter.' };
          var curPw = String(payload.currentPassword || '');
          var curValid = u.PasswordHash ? (hashPassword_(curPw, u.Salt) === u.PasswordHash) : (u.Password === curPw);
          if (!curValid) return { ok: false, error: 'Password saat ini tidak sesuai.' };
          u.Salt = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
          u.PasswordHash = hashPassword_(newPw, u.Salt);
          u.PasswordEnc = encryptVaultText_(newPw, u.Salt);
          u.Password = '***';
        }

        updateSheetRow_(SHEETS.USERS, u._rowIndex, u);
        bumpDataVersion_();
        try { CacheService.getScriptCache().remove('SESS_' + token); } catch (e) {}

        return {
          ok: true,
          message: 'Profil & tanda tangan digital berhasil diperbarui.',
          user: {
            userId: u.UserID,
            username: u.Username,
            namaGuru: u['Nama Guru'] || u.Username,
            namaLengkap: u['Nama Guru'] || u.Username,
            role: normalizeRole_(u.Roll),
            nip: u.NIP || '',
            kelas: u.Kelas || '',
            ttdDataUrl: u.TtdDataUrl || ''
          }
        };
      }
    }
    return { ok: false, error: 'Akun pengguna tidak ditemukan.' };
  });
}

/* ==================== MASTER PERANGKAT KELAS (ADMIN / LOOKUP) ==================== */

function getPerangkatKelasEndpoint(token, params) {
  params = params || {};
  var bypass = !!(params.bypassCache === true || params.bypassCache === '1' || params.bypassCache === 'true');
  var user = token ? resolveSession_(token) : null;
  var list = getPerangkatKelasInternal_(bypass);
  var filterKelas = String(params.kelas || '').trim().toLowerCase();

  if (!user) {
    var pubK = String(getPengaturanDataInternal_().kelasModePublik || '').trim().toLowerCase();
    if (pubK) filterKelas = pubK;
  } else if (user.role === 'Murid' && user.kelas) {
    filterKelas = String(user.kelas).trim().toLowerCase();
  } else if ((user.role === 'Guru' || user.role === 'Guru Mapel') && user.kelas) {
    filterKelas = String(user.kelas).trim().toLowerCase();
  }

  if (filterKelas) {
    list = list.filter(function (pk) { return String(pk.kelas || '').trim().toLowerCase() === filterKelas; });
  }
  if (!user) {
    list = list.map(function (pk) {
      return {
        perangkatId: pk.perangkatId,
        nisn: (pk.nisn && pk.nisn.length > 4) ? ('******' + pk.nisn.slice(-4)) : pk.nisn,
        nama: pk.nama,
        jk: pk.jk,
        kelas: pk.kelas,
        jabatan: pk.jabatan
      };
    });
  }
  return { ok: true, rows: list, version: getDataVersion_() };
}

function upsertPerangkatKelasEndpoint(token, payload) {
  requireRole_(token, ['Admin']);
  var d = payload.perangkat || payload.data || payload;
  var nama = String(d.nama || '').trim();
  var kelas = String(d.kelas || '').trim();
  var jabatan = String(d.jabatan || 'Perangkat Kelas').trim() || 'Perangkat Kelas';
  var muridId = String(d.muridId || '').trim();
  var nisn = padNisn10_(d.nisn);
  var jk = normalizeGenderShort_(d.jk || 'L');
  var targetId = String(d.perangkatId || '').trim();

  if (!nama || !kelas) {
    return { ok: false, error: 'Pilih siswa dari Master Data Murid dan pastikan Kelas terisi.' };
  }

  return withScriptLock_(function () {
    var rows = readSheetRows_(SHEETS.PERANGKAT_KELAS);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (targetId && r.PerangkatID === targetId) { target = r; continue; }
      var sameClass = String(r.Kelas || '').trim().toLowerCase() === kelas.toLowerCase();
      var sameStudent = (muridId && r.MuridID === muridId) || (String(r['Nama Murid'] || '').trim().toLowerCase() === nama.toLowerCase());
      if (sameClass && sameStudent) {
        return { ok: false, error: '"' + nama + '" sudah terdaftar sebagai Perangkat Kelas di kelas ' + kelas + '.' };
      }
    }

    var now = nowIso_();
    var rec = {
      PerangkatID: target ? (target.PerangkatID || ('PKL-' + generateRandomCode_(6))) : ('PKL-' + generateRandomCode_(6)),
      MuridID: muridId || (target ? target.MuridID : ''),
      NISN: nisn,
      'Nama Murid': nama,
      'Jenis Kelamin': jk,
      Kelas: kelas,
      Jabatan: jabatan,
      UpdatedAt: now
    };
    if (target) {
      updateSheetRow_(SHEETS.PERANGKAT_KELAS, target._rowIndex, rec);
    } else {
      appendSheetRow_(SHEETS.PERANGKAT_KELAS, rec);
    }
    bumpDataVersion_();
    return {
      ok: true,
      message: target ? ('Data perangkat "' + nama + '" diperbarui.') : ('"' + nama + '" ditambahkan ke Master Perangkat Kelas.'),
      item: { perangkatId: rec.PerangkatID, muridId: rec.MuridID, nisn: rec.NISN, nama: nama, jk: jk, kelas: kelas, jabatan: jabatan }
    };
  });
}

function bulkAddPerangkatKelasEndpoint(token, payload) {
  requireRole_(token, ['Admin']);
  var items = Array.isArray(payload.items) ? payload.items : [];
  if (!items.length) return { ok: false, error: 'Pilih minimal 1 siswa dari Data Induk Murid.' };

  return withScriptLock_(function () {
    var existing = readSheetRows_(SHEETS.PERANGKAT_KELAS);
    var seen = {};
    existing.forEach(function (r) {
      var k = String(r.Kelas || '').trim().toLowerCase() + '||' + String(r['Nama Murid'] || '').trim().toLowerCase();
      seen[k] = true;
    });
    var ss = getSpreadsheet_();
    var sh = ensureSheet_(ss, SHEETS.PERANGKAT_KELAS);
    var now = nowIso_();
    var toInsert = [];
    items.forEach(function (it) {
      var nama = String((it && it.nama) || '').trim();
      var kelas = String((it && it.kelas) || '').trim();
      if (!nama || !kelas) return;
      var key = kelas.toLowerCase() + '||' + nama.toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      toInsert.push(buildRowArray_(SHEETS.PERANGKAT_KELAS, {
        PerangkatID: 'PKL-' + generateRandomCode_(6),
        MuridID: String(it.muridId || '').trim(),
        NISN: padNisn10_(it.nisn),
        'Nama Murid': nama,
        'Jenis Kelamin': normalizeGenderShort_(it.jk || 'L'),
        Kelas: kelas,
        Jabatan: String(it.jabatan || 'Perangkat Kelas').trim() || 'Perangkat Kelas',
        UpdatedAt: now
      }));
    });
    if (!toInsert.length) {
      return { ok: false, error: 'Semua siswa yang dipilih sudah terdaftar di Master Perangkat Kelas.' };
    }
    var lr = Math.max(sh.getLastRow(), 1);
    sh.getRange(lr + 1, 1, toInsert.length, toInsert[0].length).setValues(toInsert);
    bumpDataVersion_();
    return { ok: true, count: toInsert.length, message: 'Berhasil menambahkan ' + toInsert.length + ' siswa ke Master Perangkat Kelas.' };
  });
}

function deletePerangkatKelasEndpoint(token, payload) {
  requireRole_(token, ['Admin']);
  var pid = String(payload.perangkatId || '').trim();
  var rowIndex = parseInt(payload.rowIndex, 10) || 0;
  return withScriptLock_(function () {
    var sh = ensureSheet_(getSpreadsheet_(), SHEETS.PERANGKAT_KELAS);
    var rows = readSheetRows_(SHEETS.PERANGKAT_KELAS);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if ((pid && rows[i].PerangkatID === pid) || (rowIndex >= 2 && rows[i]._rowIndex === rowIndex)) {
        target = rows[i];
        break;
      }
    }
    if (!target) return { ok: false, error: 'Data perangkat kelas tidak ditemukan.' };
    sh.deleteRow(target._rowIndex);
    bumpDataVersion_();
    return { ok: true, message: 'Data perangkat kelas "' + target['Nama Murid'] + '" berhasil dihapus.' };
  });
}

/* ==================== JURNAL MURID KESEHARIAN ==================== */

function submitJurnalMuridEndpoint(token, payload) {
  var user = token
    ? requireRole_(token, ['Admin', 'Guru', 'Guru Mapel', 'Murid'])
    : { role: 'Guest', username: 'publik', namaGuru: '', kelas: getPengaturanDataInternal_().kelasModePublik || '' };
  var d = payload.data || payload;
  var tahunAjaran = String(d.tahunAjaran || '').trim();
  var semester = String(d.semester || '').trim();
  var tanggal = String(d.tanggal || '').trim().slice(0, 10);
  var kelas = ((user.role === 'Murid' || user.role === 'Guru' || user.role === 'Guru Mapel' || user.role === 'Guest') && user.kelas)
    ? String(user.kelas).trim()
    : String(d.kelas || '').trim();
  var namaPembuat = String(d.namaPembuat || d.namaPembuatJurnal || '').trim();
  var ketidakhadiran = String(d.ketidakhadiran || '').trim() || 'Hadir Semua';
  var deskripsi = String(d.deskripsi || d.deskripsiJurnal || '').trim();

  if (!tahunAjaran || !semester || !kelas || !tanggal || !namaPembuat || !deskripsi) {
    return { ok: false, error: 'Tahun Ajaran, Semester, Kelas, Tanggal, Nama Pembuat Jurnal, dan Deskripsi Jurnal wajib diisi.' };
  }

  return withScriptLock_(function () {
    var buktiList = Array.isArray(d.buktiList) ? d.buktiList : [];
    var buktiMode = String(d.buktiMode || (buktiList.length ? buktiList[0].type || 'URL' : '')).trim();
    var buktiLinks = buktiList.map(function (b) { return b.url; }).filter(Boolean);
    var legacyText = buktiLinks.length ? buktiLinks.join(', \n') : String(d.buktiKegiatan || '').trim();
    if (!buktiList.length && legacyText) {
      buktiList = parseBuktiFromLegacyText_(legacyText);
      buktiMode = 'URL';
    }

    var now = nowIso_();
    var jmId = 'JRM-' + generateRandomCode_(8);

    appendSheetRow_(SHEETS.JURNAL_MURID, {
      JurnalMuridID: jmId,
      Tanggal: tanggal,
      'Tahun Ajaran': tahunAjaran,
      Semester: semester,
      Kelas: kelas,
      'Nama Pembuat Jurnal': namaPembuat,
      Ketidakhadiran: ketidakhadiran,
      'Deskripsi Jurnal': deskripsi,
      'Bukti Kegiatan': legacyText,
      BuktiMode: buktiMode,
      BuktiJson: buktiList.length ? JSON.stringify(buktiList) : '',
      DiinputOleh: user.username || 'publik',
      Timestamp: now,
      UpdatedAt: now
    });

    bumpDataVersion_();
    return { ok: true, jurnalMuridId: jmId, message: 'Jurnal keseharian murid berhasil dikirim!' };
  });
}

function getHasilJurnalMuridEndpoint(token, params) {
  params = params || {};
  var bypass = !!(params.bypassCache === true || params.bypassCache === '1' || params.bypassCache === 'true');
  var user = token ? resolveSession_(token) : null;
  if (user && user.role === 'Murid') {
    throw new Error('FORBIDDEN: Akun Murid hanya memiliki akses ke input Presensi dan Jurnal Murid.');
  }
  var isGuest = !user;
  var pubKelas = isGuest ? String(getPengaturanDataInternal_().kelasModePublik || '').trim().toLowerCase() : '';
  var rows = readSheetCached_(SHEETS.JURNAL_MURID, bypass);

  var fKelas = pubKelas || ((user && (user.role === 'Guru' || user.role === 'Guru Mapel') && user.kelas)
    ? String(user.kelas).trim().toLowerCase()
    : String(params.kelas || '').trim().toLowerCase());
  var fSem = String(params.semester || '').trim().toLowerCase();
  var fTa = String(params.tahunAjaran || '').trim().toLowerCase();
  var fPembuat = String(params.namaPembuat || '').trim().toLowerCase();
  var fStart = String(params.dateFrom || '').trim().slice(0, 10);
  var fEnd = String(params.dateTo || '').trim().slice(0, 10);
  var fQ = String(params.q || '').trim().toLowerCase();
  var limit = parseInt(params.limit, 10) || 0;
  var offset = Math.max(0, parseInt(params.offset, 10) || 0);

  var mapped = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var tgl = String(r.Tanggal || '').slice(0, 10);
    var ta = String(r['Tahun Ajaran'] || '').trim();
    var sem = String(r.Semester || '').trim();
    var kelas = String(r.Kelas || '').trim();
    var pembuat = String(r['Nama Pembuat Jurnal'] || '').trim();
    var ketidakhadiran = String(r.Ketidakhadiran || 'Hadir Semua').trim();
    var deskripsi = String(r['Deskripsi Jurnal'] || '').trim();

    if (fKelas && kelas.toLowerCase() !== fKelas) continue;
    if (fSem && sem.toLowerCase() !== fSem) continue;
    if (fTa && ta.toLowerCase() !== fTa) continue;
    if (fPembuat && pembuat.toLowerCase().indexOf(fPembuat) === -1) continue;
    if (fStart && tgl < fStart) continue;
    if (fEnd && tgl > fEnd) continue;
    if (fQ && (pembuat + ' ' + kelas + ' ' + ketidakhadiran + ' ' + deskripsi).toLowerCase().indexOf(fQ) === -1) continue;

    var buktiText = String(r['Bukti Kegiatan'] || '').trim();
    var buktiList = [];
    if (r.BuktiJson) {
      try {
        var parsedB = JSON.parse(r.BuktiJson);
        if (Array.isArray(parsedB)) buktiList = parsedB;
      } catch (e) {}
    }
    if (!buktiList.length && buktiText) {
      buktiList = parseBuktiFromLegacyText_(buktiText);
    }

    mapped.push({
      jurnalMuridId: r.JurnalMuridID || '',
      rowIndex: r._rowIndex,
      tanggal: tgl,
      tahunAjaran: ta,
      semester: sem,
      kelas: kelas,
      namaPembuat: pembuat,
      ketidakhadiran: ketidakhadiran,
      deskripsi: deskripsi,
      bukti: buktiText,
      buktiMode: r.BuktiMode || (buktiList.length ? (buktiList[0].type || 'URL') : 'URL'),
      buktiList: buktiList,
      diinputOleh: r.DiinputOleh || '',
      timestamp: r.Timestamp || ''
    });
  }

  if (String(params.sortDir || '').toLowerCase() === 'desc') {
    mapped.sort(function (a, b) { return String(b.tanggal || '').localeCompare(String(a.tanggal || '')); });
  }
  var totalMatched = mapped.length;
  var sliced = limit > 0 ? mapped.slice(offset, offset + limit) : mapped;

  return {
    ok: true,
    isGuest: isGuest,
    totalAll: rows.length,
    totalMatched: totalMatched,
    returned: sliced.length,
    offset: offset,
    limit: limit,
    version: getDataVersion_(),
    rows: sliced
  };
}

function updateJurnalMuridEndpoint(token, payload) {
  var user = requireRole_(token, ['Admin', 'Guru', 'Guru Mapel']);
  var d = payload.data || payload;
  var jmId = String(d.jurnalMuridId || '').trim();
  var rowIndex = parseInt(d.rowIndex, 10) || 0;

  return withScriptLock_(function () {
    var rows = readSheetRows_(SHEETS.JURNAL_MURID);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if ((jmId && rows[i].JurnalMuridID === jmId) || (rowIndex >= 2 && rows[i]._rowIndex === rowIndex)) {
        target = rows[i];
        break;
      }
    }
    if (!target) return { ok: false, error: 'Catatan jurnal murid tidak ditemukan.' };

    var buktiList = Array.isArray(d.buktiList) ? d.buktiList : null;
    var buktiMode = String(d.buktiMode || target.BuktiMode || 'URL').trim();
    var legacyText = d.buktiKegiatan !== undefined ? String(d.buktiKegiatan || '').trim() : String(target['Bukti Kegiatan'] || '').trim();
    if (buktiList !== null) {
      var urls = buktiList.map(function (b) { return b.url; }).filter(Boolean);
      legacyText = urls.join(', \n');
    } else if (legacyText) {
      buktiList = parseBuktiFromLegacyText_(legacyText);
    } else {
      buktiList = [];
    }

    var keepIds = {};
    buktiList.forEach(function (b) {
      var id = extractDriveId_((b && (b.fileId || b.url)) || '');
      if (id) keepIds[id] = true;
    });
    var oldArr = [];
    try { oldArr = target.BuktiJson ? JSON.parse(target.BuktiJson) : parseBuktiFromLegacyText_(target['Bukti Kegiatan']); } catch (e) {}
    var removedArr = oldArr.filter(function (o) {
      var oid = extractDriveId_((o && (o.fileId || o.url)) || '');
      return oid && !keepIds[oid];
    });
    if (removedArr.length) trashDriveFilesFromBukti_(removedArr, '');

    var updated = {
      JurnalMuridID: target.JurnalMuridID || ('JRM-' + generateRandomCode_(8)),
      Tanggal: String(d.tanggal || target.Tanggal || '').trim().slice(0, 10),
      'Tahun Ajaran': String(d.tahunAjaran || target['Tahun Ajaran'] || '').trim(),
      Semester: String(d.semester || target.Semester || '').trim(),
      Kelas: String(d.kelas || target.Kelas || '').trim(),
      'Nama Pembuat Jurnal': String(d.namaPembuat || target['Nama Pembuat Jurnal'] || '').trim(),
      Ketidakhadiran: String(d.ketidakhadiran !== undefined ? d.ketidakhadiran : target.Ketidakhadiran).trim() || 'Hadir Semua',
      'Deskripsi Jurnal': String(d.deskripsi !== undefined ? d.deskripsi : target['Deskripsi Jurnal']).trim(),
      'Bukti Kegiatan': legacyText,
      BuktiMode: buktiMode,
      BuktiJson: buktiList.length ? JSON.stringify(buktiList) : '',
      DiinputOleh: target.DiinputOleh || user.username,
      Timestamp: target.Timestamp || nowIso_(),
      UpdatedAt: nowIso_()
    };

    updateSheetRow_(SHEETS.JURNAL_MURID, target._rowIndex, updated);
    bumpDataVersion_();
    return { ok: true, message: 'Catatan jurnal murid berhasil diperbarui!' };
  });
}

function deleteJurnalMuridEndpoint(token, payload) {
  requireRole_(token, ['Admin', 'Guru', 'Guru Mapel']);
  var jmId = String(payload.jurnalMuridId || '').trim();
  var rowIndex = parseInt(payload.rowIndex, 10) || 0;

  return withScriptLock_(function () {
    var sh = ensureSheet_(getSpreadsheet_(), SHEETS.JURNAL_MURID);
    var rows = readSheetRows_(SHEETS.JURNAL_MURID);
    var target = null;
    for (var i = 0; i < rows.length; i++) {
      if ((jmId && rows[i].JurnalMuridID === jmId) || (rowIndex >= 2 && rows[i]._rowIndex === rowIndex)) {
        target = rows[i];
        break;
      }
    }
    if (!target) return { ok: false, error: 'Catatan jurnal murid tidak ditemukan.' };

    trashDriveFilesFromBukti_(target.BuktiJson, target['Bukti Kegiatan']);
    sh.deleteRow(target._rowIndex);
    bumpDataVersion_();
    return { ok: true, message: 'Catatan jurnal murid & berkas bukti terkait berhasil dihapus.' };
  });
}
