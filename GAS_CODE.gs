/**
 * GOOGLE APPS SCRIPT - UPDATE CODE
 * Copy and Paste this code into your Google Apps Script editor.
 * ENSURE your Google Sheet "Warga" has these exact headers in row 1:
 * ID_WARGA, NOMOR_KK, NIK, NAMA_LENGKAP, TEMPAT_LAHIR, TANGGAL_LAHIR, JENIS_KELAMIN, AGAMA, PENDIDIKAN, PEKERJAAN, GOLONGAN_DARAH, STATUS_PERKAWINAN, HUBUNGAN_KELUARGA, KEWARGANEGARAAN, NOMOR_PASPOR, NOMOR_KITAS_KITAP, NAMA_AYAH, NAMA_IBU, ALAMAT, RT, RW, DESA_KELURAHAN, KECAMATAN, KABUPATEN_KOTA, PROVINSI, HP_WHATSAPP, STATUS_RUMAH, KETERANGAN, BPJS, BANTUAN_SOSIAL, KENDARAAN, CREATED_AT, STATUS_WARGA
 */

/**
 * DATABASE CONFIGURATION
 * Spreadsheet Link: https://docs.google.com/spreadsheets/d/1fZCTjlApFe2FlKhw8e2tJkNmoH5MFIRYHpw_9-3y94Y/edit
 */
const SPREADSHEET_ID = '1fZCTjlApFe2FlKhw8e2tJkNmoH5MFIRYHpw_9-3y94Y';

function doGet(e) {
  return handleRequest(e);
}

function doPost(e) {
  return handleRequest(e);
}

function handleRequest(e) {
  try {
    let params = {};
    if (e.postData && e.postData.contents) {
      params = JSON.parse(e.postData.contents);
    }
    
    // Action can be in query param or body
    const action = e.parameter.action || params.action;
    
    if (!action) {
      return response({ error: 'No action provided' });
    }

    switch(action) {
      // READ OPERATIONS
      case 'getWarga': return response(readData('Warga') || readData('Data Warga') || []);
      case 'getKeuangan': return response(readData('Keuangan') || readData('Data Keuangan') || []);
      case 'getPengaduan': return response(readData('Pengaduan') || []);
      case 'getSurat': return response(readData('Surat') || []);
      case 'getSettings': 
        var settingsSheet = findSheet(['Setting', 'Settings', 'Pengaturan', 'Konfigurasi']);
        var settings = settingsSheet ? readSheetData(settingsSheet) : [{ NAMA_DESA: 'Desa Digital' }];
        return response(settings);
      case 'getUsers': return response(readData('Users') || readData('Pengguna') || []);
      
      // WRITE OPERATIONS (Existing or missing ones)
      case 'login': return login(params.username, params.password);
      case 'tambahWarga': return response(addData('Warga', params.data));
      case 'updateWarga': return response(updateData('Warga', params.id, params.data, 'ID_WARGA'));
      case 'deleteWarga': return response(deleteData('Warga', params.id, 'ID_WARGA'));
      case 'hapusWarga': return response(deleteData('Warga', params.id, 'ID_WARGA'));
      case 'tambahKeuangan': return response(addData('Keuangan', params.data));
      case 'tambahPengaduan': return response(addData('Pengaduan', params.data));
      case 'tambahSurat': return response(addData('Surat', params.data));
      case 'tambahUser': return response(addData('Users', params.data));
      case 'deleteUser': return response(deleteData('Users', params.id, 'ID_USER'));
      case 'updateSettings': return response(updateSettings(params.data || params));
      case 'updateSurat': return response(updateData('Surat', params.id, params.data || {STATUS: params.status}, 'ID_SURAT'));
      case 'resetWarga': return response(resetWarga());

      default:
        return response({ error: 'Action ' + action + ' not found' });
    }
  } catch (err) {
    return response({ error: err.message });
  }
}

function response(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

// HELPER TO FIND SHEET BY NAMES
function findSheet(names) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  for (let name of names) {
    let sheet = ss.getSheetByName(name);
    if (sheet) return sheet;
  }
  return null;
}

// GENERIC READ
function readData(sheetName) {
  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(sheetName);
  if (!sheet) return null;
  return readSheetData(sheet);
}

function readSheetData(sheet) {
  const rows = sheet.getDataRange().getValues();
  if (rows.length < 1) return [];
  
  const headers = rows.shift();
  if (!headers || headers.length === 0) return [];

  return rows.map(row => {
    const obj = {};
    headers.forEach((h, i) => {
      if (h) obj[h] = row[i];
    });
    return obj;
  });
}

// GENERIC ADD
function addData(sheetName, data) {
  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(sheetName);
  if (!sheet) return { success: false, error: 'Sheet "' + sheetName + '" tidak ditemukan!' };
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const newRow = headers.map(h => data[h] || '');
  sheet.appendRow(newRow);
  return { success: true };
}

// GENERIC UPDATE
function updateData(sheetName, id, data, idColumnName) {
  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(sheetName);
  if (!sheet) return { success: false, error: 'Sheet "' + sheetName + '" tidak ditemukan!' };
  const rows = sheet.getDataRange().getValues();
  if (rows.length === 0) return { success: false, error: 'Sheet is empty' };
  
  const headers = rows[0];
  const idIdx = headers.indexOf(idColumnName);
  
  if (idIdx === -1) return { success: false, error: 'Column ' + idColumnName + ' not found' };
  
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][idIdx] == id) {
      headers.forEach((h, j) => {
        if (data[h] !== undefined) {
          sheet.getRange(i + 1, j + 1).setValue(data[h]);
        }
      });
      return { success: true };
    }
  }
  return { success: false, error: 'ID not found: ' + id };
}

// GENERIC DELETE
function deleteData(sheetName, id, idColumnName) {
  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(sheetName);
  if (!sheet) return { success: false, error: 'Sheet "' + sheetName + '" tidak ditemukan!' };
  
  const rows = sheet.getDataRange().getValues();
  const headers = rows[0];
  const idIdx = headers.indexOf(idColumnName);
  
  if (idIdx === -1) return { success: false, error: 'Column ' + idColumnName + ' not found' };
  
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][idIdx] == id) {
      sheet.deleteRow(i + 1);
      return { success: true };
    }
  }
  return { success: false, error: 'ID not found' };
}

function updateSettings(data) {
  var sheet = findSheet(['Setting', 'Settings', 'Pengaturan', 'Konfigurasi']);
  
  if (!sheet) return { success: false, error: 'Sheet Setting tidak ditemukan!' };
  
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  headers.forEach((h, j) => {
    if (data[h] !== undefined) {
      sheet.getRange(2, j + 1).setValue(data[h]);
    }
  });
  return { success: true };
}

function login(username, password) {
  const users = readData('Users');
  const user = users.find(u => u.USERNAME == username && u.PASSWORD == password);
  if (user) {
    return response({ success: true, user: user });
  }
  return response({ success: false, message: 'Invalid credentials' });
}

function resetWarga() {
  var sheet = findSheet(['Warga', 'Data Warga']);
  if (!sheet) return { success: false, error: 'Sheet Warga tidak ditemukan!' };
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.deleteRows(2, lastRow - 1);
  }
  return { success: true, message: 'Semua data warga berhasil direset.' };
}
