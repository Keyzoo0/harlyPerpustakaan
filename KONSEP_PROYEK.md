# Dokumentasi Konsep Proyek Perpustakaan RFID ESP32

## 1. Komponen Hardware

| Komponen | Tipe | Pin/Address |
|-----------|------|-------------|
| ESP32 | - | - |
| LCD | I2C 16x2 | 0x27 |
| RFID | MFRC522 SPI | SDA:5, SCK:18, MOSI:23, MISO:19, (RST:22) |
| Buzzer | - | Pin 26 |

## 2. Arsitektur Web Server

### 2.1 Web Server Setup
- Menggunakan AsyncWebServer (non-blocking)
- LittleFS untuk hosting file web
- 2 endpoint mDNS:
  - `perpustakaan.local` → Web User
  - `admin.local` → Web Admin
- DHCP + mDNS (tidak static IP)
- Keduanya dapat diakses bersamaan tanpa blocking

### 2.2 Struktur Folder LittleFS
```
/data
  /user
    index.html
    style.css
    script.js
  /admin
    index.html
    style.css
    script.js
```

## 3. Firebase Structure

### 3.1 Realtime Database (RTDB)
```
rfidScan: {
  uid: "string (card uid)",
  access: boolean/null,
  timestamp: number
}
```

### 3.2 Firestore Database (Users Collection)
```
users: {
  [documentId]: {
    uid: string,      // kartu RFID
    nama: string,
    no_hp: string,
    alamat: string,
    role: string,     // mahasiswa/dosen/pengunjung
    created_at: timestamp
  }
}
```

### 3.3 Firestore Database (Logs Collection)
```
logs: {
  [documentId]: {
    uid: string,
    nama: string,
    role: string,
    keperluan: string,
    timestamp: timestamp
  }
}
```

### 3.4 Firebase Authentication
- Untuk login admin web
- Menggunakan email/password

## 4. Firebase Functions

### 4.1 Function: validateRFIDAccess
**Trigger:** On write to RTDB `/rfidScan/uid`

**Logic:**
1. Ambil nilai uid dari RTDB
2. Jika uid != "nan":
   - Query Firestore `users` collection untuk mencari dokumen dengan uid tersebut
   - Jika ditemukan:
     - Set RTDB `/rfidScan/access` = true
   - Jika tidak ditemukan:
     - Set RTDB `/rfidScan/access` = false
   - Set RTDB `/rfidScan/uid` = "nan" (reset)

### 4.2 Function: checkCardExistence
**Trigger:** HTTP callable function

**Logic:**
- Cek apakah uid kartu sudah terdaftar di Firestore
- Return boolean (true jika ada, false jika belum)

## 5. Web Perpustakaan (User Flow)

### 5.1 State UI
1. **Initial State**
   - Tampilkan tombol "Scan Kartu"

2. **Scanning State**
   - Tampilkan pesan "Silahkan tempelkan kartu"
   - ESP32 menunggu RFID scan
   - Jika kartu terdeteksi:
     - Buzzer bip 1x
     - ESP32 kirim UID via SSE ke web
     - Web kirim UID ke Firebase RTDB

3. **Waiting State**
   - Tampilkan loading "Memproses..."
   - Web listen ke RTDB `/rfidScan/access`
   - Jika access = true:
     - Tampilkan "Selamat datang [nama user]"
     - Tampilkan form keperluan
   - Jika access = false:
     - Tampilkan "Kartu tidak terdaftar"
     - Kembali ke initial state

4. **Input Keperluan State**
   - Form pilihan:
     - [ ] Meminjam buku/jurnal
     - [ ] Belajar
     - [ ] Tulis sendiri (input max 50 karakter)
   - Setelah submit:
     - Simpan ke Firestore `logs`
     - Kirim data ke ESP32 via HTTP POST untuk display di LCD
     - Reset ke initial state

### 5.2 Komunikasi Hybrid (CONFIRMED)
- ESP32 → Web: SSE (Server-Sent Events) untuk UID kartu
- Web → ESP32: HTTP POST untuk data display LCD
- Firebase RTDB ↔ Web: Real-time sync untuk validasi

## 6. Web Admin Flow

### 6.1 Authentication Flow
1. Tampilkan login form (email/password)
2. Firebase Auth sign in
3. Jika success → redirect ke dashboard
4. Jika fail → tampilkan error

### 6.2 Navigasi
- Dashboard Analitik
- Manajemen User

### 6.3 Manajemen User

#### Tampilan Tabel
| UID Kartu | Nama | No HP | Alamat | Role | Aksi |
|------------|------|------|-------|------|------|
| ... | ... | ... | ... | ... | [Edit] [Delete] |

#### Fitur Tambah User
1. Form input:
   - Nama
   - No HP
   - Role (dropdown: mahasiswa/dosen/pengunjung)
   - Alamat
2. Tombol "Lanjut"
3. Web kirim command "SCAN_MODE" ke ESP32 via HTTP POST
4. ESP32 masuk mode scan admin
5. Tampilkan "Silahkan tempelkan kartu baru"
6. User tempel kartu → ESP32 kirim UID via SSE ke web admin
7. Call Firebase Function `checkCardExistence`
   - Jika belum terdaftar:
     - Simpan ke Firestore
     - Tampilkan "Pendaftaran berhasil"
   - Jika sudah terdaftar:
     - Tampilkan dialog "Punya kartu lain?"
     - [Ya] → scan kartu lagi
     - [Tidak] → kembali ke tabel

#### Fitur Edit User
1. Klik tombol edit → tampilkan form edit
2. Opsi:
   - Edit data (nama, no hp, alamat, role)
   - Ganti kartu (trigger SCAN_MODE ke ESP32)
3. Validasi kartu baru (cek duplikasi)
4. Simpan ke Firestore

#### Fitur Delete User
1. Klik tombol delete
2. Konfirmasi dialog
3. Hapus dokumen dari Firestore

### 6.4 Dashboard Analitik

#### Statistik Header
- Total Pengunjung (dengan opsi filter: hari/bulan/tahun)

#### Grafik Tahun Ini
- Line chart atau bar chart
- Data per bulan:
  - Mahasiswa
  - Dosen
  - Pengunjung
  - Total

#### Grafik Bulan Ini
- Line chart atau bar chart
- Data per hari:
  - Mahasiswa
  - Dosen
  - Pengunjung
  - Total

#### Cek Log
1. Tombol "Cek Log"
2. Date picker: Tanggal Awal dan Tanggal Akhir
3. Query Firestore `logs` dengan filter timestamp
4. Tampilkan tabel hasil:
   | UID | Nama | Role | Keperluan | Timestamp |

## 7. ESP32 Code Flow

### 7.1 Setup
- Initialize Serial
- Initialize LCD I2C (address 0x27)
- Initialize RFID MFRC522 SPI (pin config di atas)
- Initialize Buzzer (Pin 26)
- Initialize WiFi (SSID: harly, Pass: 12345678)
- Initialize AsyncWebServer
- Mount LittleFS
- Serve static files untuk `/` dan `/admin`
- Setup mDNS untuk perpustakaan.local dan admin.local

### 7.2 RFID Handling
- Non-blocking read
- Mode: USER_MODE atau ADMIN_MODE
- Jika kartu terdeteksi:
  - Buzzer bip 1x
  - Kirim UID via SSE ke web
  - Reset PICC

### 7.3 Web Handling
- SSE handler untuk kirim UID ke web
- HTTP POST `/api/lcd` - terima data display dari web
- HTTP POST `/api/mode` - set mode (USER/ADMIN)
- HTTP GET `/api/ip` - kirim IP WiFi

### 7.4 Buzzer Control
- `bip()` - 1 beep pendek (100ms)
- `bip_error()` - 2 beep pendek (100ms x 2)
- `bip_success()` - 1 beep panjang (300ms)

### 7.5 LCD Display
- `displayMessage(line1, line2)` - display 2 baris, max 16 char/baris
- Auto-truncate jika text > 16 char
- LCD startup: "Koneksi WiFi..." → IP saat connected
- LCD user access: "Halo [Nama]" / "[Keperluan]"

## 8. Data Flow Diagram

### Scan Kartu Flow (User)
```
[User] → [Tempel Kartu]
   ↓
[RFID] → [ESP32] → [Buzzer Bip]
   ↓
[ESP32] → [SSE to Web User]
   ↓
[Web User] → [Firebase RTDB]
   ↓
[Firebase RTDB Write] → [Firebase Function Trigger]
   ↓
[Firebase Function] → [Firestore Query]
   ↓
[Firebase Function] → [Firebase RTDB access=true/false]
   ↓
[Web User Listener] → [Update UI]
   ↓
[User] → [Input Keperluan]
   ↓
[Web User] → [Firestore Logs Write]
   ↓
[Web User] → [HTTP POST to ESP32 /api/lcd]
   ↓
[ESP32] → [LCD Display]
```

### Scan Kartu Flow (Admin - Tambah User)
```
[Admin] → [Isi Form User Data]
   ↓
[Web Admin] → [HTTP POST to ESP32 /api/mode=ADMIN]
   ↓
[Web Admin] → [Tampilkan "Scan Kartu"]
   ↓
[User] → [Tempel Kartu di ESP32]
   ↓
[RFID] → [ESP32] → [SSE to Web Admin]
   ↓
[Web Admin] → [Firebase Function checkCardExistence]
   ↓
[Firebase Function] → [Firestore Query]
   ↓
[Web Admin] → [Tampilkan Result]
```

## 9. Konfigurasi WiFi (CONFIRMED)
- **SSID:** harly
- **Password:** 12345678
- **IP Mode:** DHCP
- **DNS:** mDNS (`perpustakaan.local`, `admin.local`)

## 10. Konfigurasi Firebase

### Firebase Web Config
```javascript
const firebaseConfig = {
  apiKey: "AIzaSyDhwDcb_bEtBruOWGrHoXDUTWjjAWuPvz8",
  authDomain: "harlydatabasae.firebaseapp.com",
  projectId: "harlydatabasae",
  storageBucket: "harlydatabasae.firebasestorage.app",
  messagingSenderId: "1070277665093",
  appId: "1:1070277665093:web:c2725b637dcc4d52adde2c",
  measurementId: "G-Q8YPWB50QM"
};
```

### RTDB URL
```
https://harlydatabasae-default-rtdb.firebaseio.com/
```

### Service Account
- File: `firebase-admin.json` (disimpan terpisah untuk keamanan)
- Project ID: `harlydatabasae`

### Firebase Auth
- Email/Password untuk admin
- Admin user akan dibuat manual di Firebase Console

## 11. Keamanan

### Firebase Rules
#### RTDB Rules
```json
{
  "rules": {
    ".read": "auth != null",
    ".write": "auth != null",
    "rfidScan": {
      ".read": true,
      ".write": "auth != null"
    }
  }
}
```

#### Firestore Rules
```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if request.auth != null;
    }
  }
}
```

## 12. Pilihan Teknis (CONFIRMED)

### 12.1 Komunikasi ESP32 ↔ Web
- **Pilihan:** Hybrid (SSE + HTTP POST)
- ESP32 → Web: SSE untuk UID kartu
- Web → ESP32: HTTP POST untuk display data
- Sederhana dan efisien

### 12.2 Scan Kartu di Web Admin
- **Pilihan:** Auto via ESP32
- Web admin kirim command "SCAN_MODE" ke ESP32
- ESP32 mengirim UID via SSE ke web admin

### 12.3 MFRC522 Pinout
```
SDA (SS): Pin 5
SCK: Pin 18
MOSI: Pin 23
MISO: Pin 19
RST: Pin 22 (atau tidak connected jika tidak diperlukan)
```

### 12.4 Static IP
- **Pilihan:** Tidak
- Menggunakan DHCP
- mDNS digunakan untuk domain lokal

### 12.5 LCD Display
- **Startup:** Menampilkan "Koneksi WiFi..." lalu IP saat terkoneksi
- **User Access:**
  - Baris 1: "Halo [Nama]"
  - Baris 2: "[Keperluan]" (truncated ke 16 char jika perlu)

---

**Dibuat:** 2026-04-20
**Status:** Konsep - Selesai, Ready untuk Implementasi
