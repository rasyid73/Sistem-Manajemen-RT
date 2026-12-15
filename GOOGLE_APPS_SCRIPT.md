# SISTEM MANAJEMEN RT - BACKEND SETUP (EXISTING SPREADSHEET)

## 1. Persiapan Google Spreadsheet
Gunakan spreadsheet Anda yang sudah ada:
[https://docs.google.com/spreadsheets/d/1DBE9UEtQQ_p2YyklP47iJSbfRO-Wen5OG1NlRgazOHM/edit?gid=451215578#gid=451215578]

Pastikan di dalam Spreadsheet tersebut terdapat sheet dengan nama berikut (sesuai spesifikasi awal):
- **Users**: `ID_USER`, `NAMA`, `USERNAME`, `PASSWORD`, `ROLE`, `STATUS`
- **Warga**: `ID_WARGA`, `NOMOR_KK`, `NIK`, `NAMA_LENGKAP`, `JENIS_KELAMIN`, `TEMPAT_LAHIR`, `TANGGAL_LAHIR`, `AGAMA`, `PENDIDIKAN`, `PEKERJAAN`, `STATUS_PERKAWINAN`, `HUBUNGAN_KELUARGA`, `RT`, `RW`, `ALAMAT`, `HP_WHATSAPP`, `STATUS_RUMAH`
- **Keuangan**: `ID_TRANSAKSI`, `TANGGAL`, `URAIAN`, `JENIS`, `PENERIMAAN`, `PENGELUARAN`, `SALDO`, `SALDO_BANK`, `WARGA_ID`
- **Pengaduan**: `ID_PENGADUAN`, `TANGGAL`, `WARGA_ID`, `KATEGORI`, `ISI_PENGADUAN`, `STATUS`, `FOTO`
- **Surat**: `ID_SURAT`, `NOMOR_SURAT`, `TANGGAL`, `WARGA_ID`, `JENIS_SURAT`, `KEPERLUAN`, `STATUS`, `FILE_PDF`
- **Setting**: `ID_SETTING`, `RT`, `RW`, `KELURAHAN_DESA`, `KECAMATAN`, `KABUPATEN_KOTA`, `PROVINSI`, `KETUA_RT`, `SEKRETARIS`, `BENDAHARA`, `ALAMAT_LENGKAP`, `NOMOR_HP`, `TOKEN_FONNTE`

---

## 2. Implementasi Google Apps Script
1. Di dalam Google Spreadsheet Anda, buka menu **Extensions** > **Apps Script**.
2. Hapus semua kode yang ada dan tempelkan kode berikut:

```javascript
/*
 * REST API for Sistem Manajemen RT (RT.ID)
 * Backend for: [https://docs.google.com/spreadsheets/d/1DBE9UEtQQ_p2YyklP47iJSbfRO-Wen5OG1NlRgazOHM/edit?gid=451215578#gid=451215578](https://docs.google.com/spreadsheets/d/1DBE9UEtQQ_p2YyklP47iJSbfRO-Wen5OG1NlRgazOHM/edit?gid=451215578#gid=451215578)
 */

const SS = SpreadsheetApp.getActiveSpreadsheet();

function doGet(e) {
  const action = e.parameter.action;
  let data = [];
  
  try {
    switch(action) {
      case 'getWarga': data = getSheetData('Warga'); break;
      case 'getKeuangan': data = getSheetData('Keuangan'); break;
      case 'getPengaduan': data = getSheetData('Pengaduan'); break;
      case 'getSurat': data = getSheetData('Surat'); break;
      case 'getUsers': data = getSheetData('Users'); break;
      case 'login': return login(e.parameter.username, e.parameter.password);
      case 'getSettings': 
        // Logic to combine Setting sheet and Pengaturan sheet
        const settingsRaw = getSheetData('Pengaturan');
        const settingsObj = {};
        settingsRaw.forEach(row => {
          settingsObj[row.Parameter] = row.Nilai;
        });
        data = [settingsObj]; 
        break;
      default: return response({error: 'Action ' + action + ' not found'});
    }
    return response(data);
  } catch(err) {
    return response({error: err.message});
  }
}

function doPost(e) {
  try {
    const params = JSON.parse(e.postData.contents);
    const action = e.parameter.action || params.action;
    
    switch(action) {
      case 'login': return login(params.username, params.password);
      case 'tambahWarga': return addData('Warga', params.data);
      case 'updateWarga': return updateData('Warga', params.id, params.data, 'ID_WARGA');
      case 'tambahKeuangan': return addData('Keuangan', params.data);
      case 'tambahPengaduan': return addData('Pengaduan', params.data);
      case 'tambahSurat': return addData('Surat', params.data);
      case 'tambahUser': return addData('Users', params.data);
      case 'deleteUser': return deleteData('Users', params.id, 'ID_USER');
      case 'updateSettings': return updatePengaturan(params);
      default: return response({error: 'Action ' + action + ' not found'});
    }
  } catch(err) {
    return response({error: err.message});
  }
}

function getSheetData(name) {
  const sheet = SS.getSheetByName(name);
  if (!sheet) throw new Error('Sheet "' + name + '" tidak ditemukan!');
  const rows = sheet.getDataRange().getValues();
  if (rows.length < 1) return [];
  const headers = rows[0];
  const data = [];
  
  for (let i = 1; i < rows.length; i++) {
    let obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = rows[i][j];
    }
    data.push(obj);
  }
  return data;
}

function login(username, password) {
  const users = getSheetData('Users');
  const user = users.find(u => {
    const uName = (u.USERNAME || "").toString().trim();
    const uPass = (u.PASSWORD || "").toString().trim();
    const reqName = (username || "").toString().trim();
    const reqPass = (password || "").toString().trim();
    return uName === reqName && uPass === reqPass;
  });
  
  if (user) {
    console.log('Login success for: ' + username);
    return response({success: true, user: user});
  }
  
  console.log('Login failed for: ' + username);
  return response({success: false, message: 'Invalid credentials'});
}

function addData(sheetName, data) {
  const sheet = SS.getSheetByName(sheetName);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  
  if (!data.ID_WARGA && sheetName === 'Warga') data.ID_WARGA = 'W-' + Date.now();
  if (!data.ID_USER && sheetName === 'Users') data.ID_USER = 'U-' + Date.now();
  
  // Logic khusus Keuangan
  if (sheetName === 'Keuangan') {
    data.ID_TRANSAKSI = 'T-' + Date.now();
    const lastRow = sheet.getLastRow();
    let lastSaldo = 0;
    let lastSaldoBank = 0;
    
    if (lastRow > 1) {
      const lastData = sheet.getRange(lastRow, 1, 1, headers.length).getValues()[0];
      const saldoIdx = headers.indexOf('SALDO');
      const bankIdx = headers.indexOf('SALDO_BANK');
      if (saldoIdx > -1) lastSaldo = parseFloat(lastData[saldoIdx]) || 0;
      if (bankIdx > -1) lastSaldoBank = parseFloat(lastData[bankIdx]) || 0;
    }
    
    const masuk = parseFloat(data.PENERIMAAN) || 0;
    const keluar = parseFloat(data.PENGELUARAN) || 0;
    
    data.SALDO = lastSaldo + masuk - keluar;
    
    // Logika SALDO_BANK (Setor Bank)
    if (data.URAIAN === 'Setor Bank') {
      // Setor bank: cash berkurang (keluar), bank bertambah
      data.SALDO_BANK = lastSaldoBank + keluar;
    } else if (data.URAIAN === 'Tarik Bank') {
      // Tarik bank: bank berkurang, cash bertambah (masuk)
      data.SALDO_BANK = lastSaldoBank - masuk;
    } else {
      data.SALDO_BANK = lastSaldoBank;
    }
  }
  
  const newRow = headers.map(h => data[h] !== undefined ? data[h] : "");
  sheet.appendRow(newRow);
  return response({success: true});
}

function updateData(sheetName, id, data, idColumnName) {
  const sheet = SS.getSheetByName(sheetName);
  const rows = sheet.getDataRange().getValues();
  const headers = rows[0];
  const idIndex = headers.indexOf(idColumnName);
  
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][idIndex] == id) {
      const range = sheet.getRange(i + 1, 1, 1, headers.length);
      const newValues = headers.map(h => data[h] !== undefined ? data[h] : rows[i][headers.indexOf(h)]);
      range.setValues([newValues]);
      return response({success: true});
    }
  }
  return response({success: false, message: 'ID ' + id + ' not found'});
}

function deleteData(sheetName, id, idColumnName) {
  const sheet = SS.getSheetByName(sheetName);
  const rows = sheet.getDataRange().getValues();
  const headers = rows[0];
  const idIndex = headers.indexOf(idColumnName);
  
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][idIndex] == id) {
      sheet.deleteRow(i + 1);
      return response({success: true});
    }
  }
  return response({success: false, message: 'ID ' + id + ' not found'});
}

function updatePengaturan(payload) {
  const sheet = SS.getSheetByName('Pengaturan');
  const rows = sheet.getDataRange().getValues();
  
  for (const key in payload) {
    let found = false;
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][0] == key) {
        sheet.getRange(i + 1, 2).setValue(payload[key]);
        found = true;
        break;
      }
    }
    if (!found && key !== 'action') {
      sheet.appendRow([key, payload[key]]);
    }
  }
  return response({success: true});
}

function response(content) {
  return ContentService.createTextOutput(JSON.stringify(content))
    .setMimeType(ContentService.MimeType.JSON);
}
```

---

## 3. Deploy dan Hubungkan
1. Klik **Deploy** (kanan atas) > **New Deployment**.
2. Pilih **Web App**.
3. **Execute as**: Me.
4. **Who has access**: Anyone.
5. Klik **Deploy** dan salin **Web App URL**.
6. Di project ini, buka panel **Secrets** dan masukkan:
   - Key: `VITE_GAS_URL`
   - Value: (URL yang Anda salin)
7. Restart server untuk menerapkan perubahan.

