# 🔍 Checklist Debug Login Admin Panel

## 1. Cek File di LittleFS ESP32

Upload file ini ke LittleFS:
```
harlyFirmware/
├── data/
│   ├── admin/
│   │   ├── index.html    ← 44.3 KB
│   │   ├── script.js     ← 30.1 KB (v3.1)
│   │   └── style.css     ← 823 B
│   ├── user/
│   │   ├── index.html
│   │   ├── script.js
│   │   └── style.css
│   └── logo.ico
```

**Cara Upload:**
Arduino IDE → Tools → ESP32 Sketch Data Upload

**Verifikasi di Serial Monitor:**
```
LittleFS mounted successfully
Listing directory: /dir
  DIR : /admin/
  FILE: /admin/index.html  SIZE: 44310
  FILE: /admin/script.js  SIZE: 30119
  FILE: /admin/style.css  SIZE: 823
```

## 2. Test Akses Web Server

**Di Browser:**
```
http://<ESP32_IP>/admin/
```

Harusnya tampil halaman login "Admin Login"

**Jika 404 Not Found:**
- File admin/ belum di-upload ke LittleFS
- ESP32 di-reset tapi file tidak ada

**Jika Blank Page:**
- JavaScript error (buka F12 → Console)
- Firebase SDK gagal load (cek internet)

## 3. Test Firebase Configuration

**Buka Browser Console (F12):**
```
Cari pesan error:
- "Firebase not loaded" → CDN Firebase error
- "auth/invalid-api-key" → API key salah
- "auth/user-not-found" → User belum dibuat
- "auth/operation-not-allowed" → Sign-in method disabled
```

## 4. Buat User di Firebase Console

**Langkah:**
1. Buka https://console.firebase.google.com/
2. Pilih project: harlydatabasae
3. Masuk ke Authentication → Users
4. Klik "Add user"
5. Masukkan:
   - Email: `admin@test.com` (atau email yang diinginkan)
   - Password: `password` (atau password yang diinginkan)
   - Email verified: ✓ (centang)
6. Klik "Add user"

**Cek Sign-in Method:**
1. Firebase Console → Authentication
2. Tab: Sign-in method
3. Cari "Email/Password"
4. Jika Disabled, klik enable

## 5. Test dengan Debug Tool

**Cara pakai:**
1. Buka `debug-login.html` di browser (bisa double-click file)
2. Klik "Test Network"
3. Lihat hasil:
   - ✅ Firebase reachable
   - ✅ ESP32 connected
   - ✅ Admin panel files accessible

4. Masukkan email/password
5. Klik "Test Login"
6. Lihat error code di console

## 6. Cek ESP32 Serial Monitor

**Buka Serial Monitor (115200 baud):**
```
Expected output:
=== Harly Library RFID System ===
Connecting to WiFi........
WiFi connected. IP: 192.168.1.xxx
Configuring NTP...
NTP time synced successfully!
mDNS responder started
HTTP server started
=== System Ready ===
```

**Jika error:**
- "LittleFS mount failed" → Format ulang LittleFS
- "WiFi connection failed" → Cek SSID/password
- "NTP sync failed" → Cek koneksi internet

## 7. Test Login Flow Step-by-Step

**Step 1: Akses halaman admin**
```
URL: http://192.168.1.xxx/admin/
Expected: Login form muncul
Error: 404 → File belum di-upload
```

**Step 2: Buka Browser Console (F12)**
```
Expected:
=== SCRIPT.JS V2.0 ===
[INIT] DOM Content Loaded
[INIT] Firebase initialized successfully

Error:
"Firebase is not defined" → SDK gagal load
"loginForm is null" → DOM timing error
```

**Step 3: Input email/password dan klik Login**
```
Expected:
[LOGIN] Form submitted
[LOGIN] Attempting Firebase auth...
[LOGIN] Auth successful: admin@test.com

Error:
auth/user-not-found → Buat user di Firebase Console
auth/wrong-password → Cek password
auth/operation-not-allowed → Enable sign-in method
```

**Step 4: Cek Network Tab (F12)**
```
Request: https://identitytoolkit.googleapis.com/...
Status: 200 OK → Firebase connection OK

Request: https://firestore.googleapis.com/...
Status: 200 OK → Database connection OK
```

## 8. Perbaikan Berdasarkan Error

### Error: "admin@test.com is not registered"
**Solusi:**
Firebase Console → Authentication → Users → Add user

### Error: "There is no user record"
**Solusi:**
Same as above - create user in Firebase Console

### Error: "The password is invalid"
**Solusi:**
Reset password di Firebase Console atau gunakan password yang benar

### Error: "Operation not allowed"
**Solusi:**
Firebase Console → Authentication → Sign-in method → Enable Email/Password

### Error: "Invalid API key"
**Solusi:**
Cek firebaseConfig di script.js, bandingkan dengan Firebase Console

### Error: "Network request failed"
**Solusi:**
- Cek internet browser
- Cek firewall/router
- Test dari network lain (hotspot HP)

## 9. Quick Test Commands

**Test ESP32 Web Server:**
```bash
# Test admin page
curl http://192.168.1.100/admin/

# Test API
curl http://192.168.1.100/api/ip

# Test static file
curl http://192.168.1.100/admin/script.js
```

**Test Firebase Connectivity:**
```bash
# Test Firebase Auth API
curl https://identitytoolkit.googleapis.com/v1/projects/harlydatabasae

# Test Firebase Firestore
curl https://firestore.googleapis.com/v1/projects/harlydatabasae/databases
```

## 10. Final Verification

✅ ESP32 WiFi connected
✅ ESP32 IP dapat diakses
✅ LittleFS admin files ada
- /admin
  - index.html
  - script.js
  - style.css
✅ Admin page terbuka di browser
✅ Firebase SDK loaded tanpa error
✅ Firebase config valid
✅ User ada di Firebase Console
✅ Email/Password sign-in enabled
✅ Login berhasil
✅ Dashboard muncul

Jika semua ✅, sistem ready untuk digunakan!
