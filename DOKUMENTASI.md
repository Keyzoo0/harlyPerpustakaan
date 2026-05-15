# Sistem Perpustakaan RFID ESP32 - Dokumentasi Lengkap

## Daftar Isi
1. [Gambaran Umum](#1-gambaran-umum)
2. [Komponen Hardware](#2-komponen-hardware)
3. [Arsitektur Sistem](#3-arsitektur-sistem)
4. [Struktur File](#4-struktur-file)
5. [Konfigurasi](#5-konfigurasi)
6. [Cara Kerja](#6-cara-kerja)
7. [Installasi & Upload](#7-installasi--upload)
8. [Troubleshooting](#8-troubleshooting)
9. [Referensi API](#9-referensi-api)

---

## 1. Gambaran Umum

Sistem perpustakaan otomatis menggunakan RFID ESP32 yang memungkinkan:
- **User Portal**: Scan kartu RFID untuk check-in/check-out
- **Admin Panel**: Kelola user, lihat statistik dan log kunjungan
- **Firebase Firestore**: Simpan data user dan log secara cloud

### Fitur Utama
- Scan kartu RFID untuk identifikasi user
- Input keperluan kunjungan (meminjam buku, belajar, dll)
- Dashboard analitik pengunjung
- Manajemen user (tambah, edit, hapus)
- Display LCD 16x2 untuk feedback ke user
- Sinkronisasi waktu otomatis via NTP

---

## 2. Komponen Hardware

| Komponen | Spesifikasi | Keterangan |
|----------|-------------|------------|
| ESP32 | DevKit V1 | Mikrokontroler utama |
| LCD | I2C 16x2 | Display informasi |
| RFID Reader | MFRC522 | Pembaca kartu RFID |
| Buzzer | Aktif 5V | Feedback audio |
| Kabel & Jumper | - | Koneksi |

### Pinout ESP32

```
RFID MFRC522:
  - SDA (SS):  Pin 5
  - SCK:       Pin 18
  - MOSI:      Pin 23
  - MISO:      Pin 19
  - RST:       Pin 4

LCD I2C:
  - SDA:       Pin 21
  - SCL:       Pin 22
  - Address:   0x27

Buzzer:
  - Data:      Pin 26
```

---

## 3. Arsitektur Sistem

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   User Portal   │     │   Admin Panel   │     │     ESP32       │
│  (perpustakaan  │     │  (perpustakaan  │     │                 │
│    .local/)     │     │    .local/admin)│     │  - Web Server   │
└────────┬────────┘     └────────┬────────┘     │  - RFID Reader  │
         │                      │              │  - LCD Display   │
         │                      │              │  - Buzzer        │
         └──────────┬───────────┘              └────────┬────────┘
                    │                                     │
                    │           HTTP/SSE                  │
                    └─────────────┬───────────────────────┘
                                  │
                                  ▼
                    ┌─────────────────────────┐
                    │    Firebase Firestore    │
                    │    (Cloud Database)      │
                    └─────────────────────────┘
```

### Alur Data

1. **Scan Kartu User**:
   ```
   User tempel kartu → RFID baca UID → ESP32 kirim via SSE → 
   Web → Firebase Firestore cek user → Tampilkan hasil
   ```

2. **Tambah User (Admin)**:
   ```
   Admin isi form → Web minta scan kartu → User tempel kartu → 
   ESP32 kirim UID via SSE → Web simpan ke Firestore
   ```

---

## 4. Struktur File

```
harlyPerpustakaan/
├── harlyFirmware/
│   ├── harlyFirmware.ino       # Program utama ESP32
│   └── data/
│       ├── logo.ico            # Logo perpustakaan
│       ├── user/
│       │   ├── index.html      # Halaman user portal
│       │   ├── script.js       # Logika user portal
│       │   └── style.css       # Styling user portal
│       └── admin/
│           ├── index.html      # Halaman admin panel
│           ├── script.js       # Logika admin panel
│           └── style.css       # Styling admin panel
├── DOKUMENTASI.md              # Dokumentasi ini
├── KONSEP_PROYEK.md            # Konsep awal proyek
└── ANALISIS.md                 # Analisis troubleshooting
```

---

## 5. Konfigurasi

### WiFi (harlyFirmware.ino)
```cpp
const char* ssid = "ROSI1";
const char* password = "20517420";
```

### Firebase (script.js - Admin)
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

### Admin Login
- **Email**: `admin@gmail.com`
- **Password**: `admin123`

> **Catatan**: Login admin menggunakan autentikasi hardcoded (bukan Firebase Auth) untuk kesederhanaan. Database tetap menggunakan Firebase Firestore.

### Firebase Firestore Structure

**Collection: `users`**
```json
{
  "uid": "AA:BB:CC:DD:EE:FF",    // UID kartu RFID
  "nama": "John Doe",            // Nama lengkap
  "nama_panggilan": "John",      // Nama panggilan
  "no_hp": "081234567890",      // Nomor HP
  "alamat": "Jl. Contoh No.1",  // Alamat
  "role": "mahasiswa",           // Role: mahasiswa/dosen/pengunjung
  "nim": "12345678",            // NIM (jika mahasiswa)
  "prodi": "Teknik Informatika", // Prodi (jika mahasiswa)
  "fakultas": "FT",             // Fakultas (jika mahasiswa)
  "created_at": timestamp        // Tanggal dibuat
}
```

**Collection: `logs`**
```json
{
  "uid": "AA:BB:CC:DD:EE:FF",   // UID kartu RFID
  "nama": "John Doe",           // Nama user
  "role": "mahasiswa",          // Role user
  "keperluan": "Belajar",       // Keperluan kunjungan
  "timestamp": timestamp        // Waktu scan
}
```

---

## 6. Cara Kerja

### 6.1 User Portal

1. **Tampilan Awal**: Tombol "Scan Kartu"
2. **Scanning**: User tempelkan kartu RFID
3. **Validasi**: Sistem cek ke Firestore
4. **Hasil**:
   - Terdaftar → Tampilkan nama, form keperluan
   - Tidak terdaftar → Tampilkan pesan error
5. **Simpan Log**: Data kunjungan disimpan ke Firestore

### 6.2 Admin Panel

1. **Login**: Masukkan email/password
2. **Dashboard**: Statistik pengunjung
3. **Manajemen User**:
   - Tambah user (isi form + scan kartu)
   - Edit user (ubah data atau ganti kartu)
   - Hapus user (dengan konfirmasi)
4. **Analytics**: Grafik pengunjung per bulan/tahun
5. **Cek Log**: Filter berdasarkan tanggal

---

## 7. Installasi & Upload

### Step 1: Install Library Arduino

Install library berikut via Arduino IDE Library Manager:
- `ESPAsyncWebServer`
- `AsyncTCP`
- `LittleFS` (ESP32 Filesystem Uploader)
- `MFRC522_I2C` (atau `MFRC522` dengan driver SPI)
- `LiquidCrystal I2C`
- `ESP32Time` (opsional, untuk NTP)

### Step 2: Upload Firmware

1. Buka `harlyFirmware.ino` di Arduino IDE
2. Pilih board: `ESP32 Dev Module`
3. Upload sketch

### Step 3: Upload File System (LittleFS)

1. Letakkan folder `data` di dalam folder sketch:
   ```
   harlyFirmware/
   ├── harlyFirmware.ino
   └── data/
       ├── logo.ico
       ├── user/
       └── admin/
   ```
2. Install **ESP32 LittleFS Data Upload** tool
3. Upload: `Tools` → `ESP32 LittleFS Data Upload`

### Step 4: Setup Firebase

1. Buat project di [Firebase Console](https://console.firebase.google.com)
2. Aktifkan **Cloud Firestore**
3. Buat database dalam mode test (atau atur rules)
4. Salin config ke script.js

### Step 5: Akses Sistem

- **User Portal**: `http://perpustakaan.local` atau `http://[IP-ESP32]`
- **Admin Panel**: `http://perpustakaan.local/admin` atau `http://[IP-ESP32]/admin`

---

## 8. Troubleshooting

### ESP32 Tidak Connect WiFi
- Cek SSID dan password
- Pastikan WiFi 2.4GHz (bukan 5GHz)
- Cek power supply sufficient

### File Tidak Ditemukan (404)
- Upload ulang LittleFS
- Cek struktur folder `data/`
- Serial monitor: cek output LittleFS

### Admin Login Gagal
- Pastikan menggunakan email/password yang benar
- Cek console browser (F12) untuk error
- Upload ulang file admin

### Firebase Error
- Cek internet connection
- Pastikan project ID dan API key benar
- Firestore rules mengizinkan akses

### RFID Tidak Terbaca
- Cek koneksi pin RFID
- Pastikan kartu RFID kompatibel (ISO 14443A)
- Cek Serial Monitor untuk log

---

## 9. Referensi API

### ESP32 Endpoints

| Method | Path | Parameter | Deskripsi |
|--------|------|-----------|-----------|
| GET | `/` | - | Serve user portal |
| GET | `/admin/` | - | Serve admin panel |
| GET | `/api/ip` | - | Get ESP32 IP & SSID |
| POST | `/api/request` | `type=user\|admin\|cancel` | Set scan mode |
| POST | `/api/lcd` | `line1`, `line2` | Display ke LCD |
| GET | `/events` | - | Server-Sent Events (RFID) |

### Contoh Penggunaan

```bash
# Get IP
curl http://192.168.1.18/api/ip

# Set mode user scan
curl -X POST http://192.168.1.18/api/request -d "type=user"

# Set mode admin scan  
curl -X POST http://192.168.1.18/api/request -d "type=admin"

# Cancel scan mode
curl -X POST http://192.168.1.18/api/request -d "type=cancel"

# Display ke LCD
curl -X POST http://192.168.1.18/api/lcd -d "line1=Halo&line2=John"
```

---

## Changelog

### v1.0 (2026-04-21)
- Rilis awal dengan Firebase Auth

### v2.0 (2026-04-21)
- Ganti Firebase Auth → Login hardcoded admin
- Tetap menggunakan Firebase Firestore untuk database

---

**Dibuat**: 2026-04-20  
**Update**: 2026-04-21  
**Author**: Harly Project
