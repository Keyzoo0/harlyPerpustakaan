/*
 * ============================================================
 *  Harly Library RFID System - Firmware
 *  Universitas PGRI Mahadewa Indonesia
 * ============================================================
 *
 * URL Routing:
 *   http://perpustakaan.local/         -> User portal (data/user/)
 *   http://perpustakaan.local/admin/   -> Admin panel  (data/admin/)
 *   http://perpustakaan.local/api/*    -> REST API
 *   http://perpustakaan.local/events   -> Server-Sent Events (RFID)
 *
 * PENTING:
 *   1. Pada flash PERTAMA setelah ubah struktur file, set
 *      FORCE_FORMAT_LITTLEFS = true di line bawah, flash sekali,
 *      lalu set kembali ke false dan flash ulang.
 *   2. Struktur folder data/ harus persis seperti ini:
 *        data/
 *        ├── admin/
 *        │   ├── index.html
 *        │   ├── script.js
 *        │   └── style.css
 *        ├── user/
 *        │   ├── index.html
 *        │   ├── script.js
 *        │   └── style.css
 *        └── logo.ico
 */

#include <WiFi.h>
#include <ESPAsyncWebServer.h>
#include <LittleFS.h>
#include <ESPmDNS.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <SPI.h>
#include <MFRC522v2.h>
#include <MFRC522DriverSPI.h>
#include <MFRC522DriverPinSimple.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <time.h>

// ==================== KONFIGURASI ====================
const char* ssid = "WIFI PERPUSTAKAAN";
const char* password = "PerpustakaanJaya";

// Set true HANYA pada flash pertama setelah ubah struktur file.
#define FORCE_FORMAT_LITTLEFS false

#define RST_PIN   4
#define SS_PIN    5
#define BUZZER_PIN 26
#define I2C_SDA   21
#define I2C_SCL   22

// ==================== HARDWARE ====================
LiquidCrystal_I2C lcd(0x27, 16, 2);

MFRC522DriverPinSimple ss_pin(SS_PIN);
MFRC522DriverSPI driver(ss_pin);
MFRC522 rfid(driver);

AsyncWebServer server(80);
AsyncEventSource events("/events");

// ==================== STATE ====================
enum DisplayMode { STANDBY_MODE, WAIT_CARD_MODE, MESSAGE_MODE };
volatile DisplayMode currentDisplayMode = STANDBY_MODE;
volatile unsigned long modeStartTime = 0;
const unsigned long MESSAGE_TIMEOUT = 2000;
const unsigned long WAIT_CARD_TIMEOUT = 15000;

String lastCardUID = "";
unsigned long lastCardTime = 0;
const unsigned long CARD_DEBOUNCE = 3000;

bool cardPresent = false;
unsigned long lastCardFoundTime = 0;

SemaphoreHandle_t rfidMutex;
SemaphoreHandle_t lcdMutex;

const long gmtOffset_sec = 8 * 3600;
const int daylightOffset_sec = 0;
bool timeSynced = false;
unsigned long lastNTPAttempt = 0;
const unsigned long NTP_RETRY_INTERVAL = 60000;

const char* hariIndonesia[] = {"Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"};

// ==================== BUZZER ====================
void bip() {
  digitalWrite(BUZZER_PIN, HIGH); delay(100); digitalWrite(BUZZER_PIN, LOW);
}
void bip_success() {
  digitalWrite(BUZZER_PIN, HIGH); delay(300); digitalWrite(BUZZER_PIN, LOW);
}

// ==================== LCD ====================
String padCenter(const String& text, uint8_t width) {
  if (text.length() >= width) return text;
  uint8_t leftPad = (width - text.length()) / 2;
  uint8_t rightPad = width - text.length() - leftPad;
  String result = "";
  for (uint8_t i = 0; i < leftPad; i++) result += " ";
  result += text;
  for (uint8_t i = 0; i < rightPad; i++) result += " ";
  return result;
}

void displayMessage(const char* line1, const char* line2) {
  if (xTaskGetSchedulerState() == taskSCHEDULER_RUNNING) {
    if (xSemaphoreTake(lcdMutex, portMAX_DELAY) == pdTRUE) {
      lcd.clear();
      lcd.setCursor(0, 0); lcd.print(line1);
      lcd.setCursor(0, 1); lcd.print(line2);
      xSemaphoreGive(lcdMutex);
    }
  } else {
    lcd.clear();
    lcd.setCursor(0, 0); lcd.print(line1);
    lcd.setCursor(0, 1); lcd.print(line2);
  }
}

void displayTimeLoop() {
  static unsigned long lastUpdate = 0;
  static uint8_t displayState = 0;
  unsigned long now = millis();

  if (now - lastUpdate >= 3000 || lastUpdate == 0) {
    lastUpdate = now;
    displayState = (displayState + 1) % 2;

    if (timeSynced) {
      time_t now_time; time(&now_time);
      struct tm timeinfo; localtime_r(&now_time, &timeinfo);

      char jam[10], tanggal[20];
      strftime(jam, sizeof(jam), "%H:%M", &timeinfo);
      strftime(tanggal, sizeof(tanggal), "%d/%m/%y", &timeinfo);

      String hari = String(hariIndonesia[timeinfo.tm_wday]);

      if (displayState == 0) {
        displayMessage(padCenter(hari, 16).c_str(), padCenter(String(jam), 16).c_str());
      } else {
        displayMessage(padCenter(hari, 16).c_str(), padCenter(String(tanggal), 16).c_str());
      }
    } else {
      displayMessage(padCenter("NTP Syncing...", 16).c_str(), padCenter("Mohon Tunggu", 16).c_str());
    }
  }
}

void setDisplayMode(DisplayMode mode) {
  currentDisplayMode = mode;
  modeStartTime = millis();
}

// ==================== RFID ====================
String uidToHexUpper(const MFRC522::Uid* uid) {
  String s;
  for (byte i = 0; i < uid->size; i++) {
    if (uid->uidByte[i] < 0x10) s += '0';
    s += String(uid->uidByte[i], HEX);
    if (i < uid->size - 1) s += ':';
  }
  s.toUpperCase();
  return s;
}

void rfidTask(void* pvParameters) {
  Serial.println("[RFID] Task started on Core: " + String(xPortGetCoreID()));
  SPI.begin();
  rfid.PCD_Init();
  Serial.println("[RFID] MFRC522 initialized");

  while (true) {
    unsigned long currentTime = millis();

    if (xSemaphoreTake(rfidMutex, portMAX_DELAY) == pdTRUE) {
      if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
        String uid = uidToHexUpper(&rfid.uid);
        cardPresent = true;
        lastCardFoundTime = currentTime;

        if (uid != lastCardUID || (currentTime - lastCardTime) > CARD_DEBOUNCE) {
          lastCardUID = uid;
          lastCardTime = currentTime;

          Serial.println("[RFID] Card detected: " + uid);
          bip();

          if (currentDisplayMode == WAIT_CARD_MODE) {
            String json = "{\"uid\":\"" + uid + "\"}";
            events.send(json.c_str(), "rfid", millis());
            displayMessage(padCenter("Processing", 16).c_str(), padCenter(uid, 16).c_str());
            setDisplayMode(MESSAGE_MODE);
          }
        }

        rfid.PICC_HaltA();
        rfid.PCD_StopCrypto1();
      } else {
        if (cardPresent && (currentTime - lastCardFoundTime) > 1000) cardPresent = false;
      }
      xSemaphoreGive(rfidMutex);
    }
    vTaskDelay(100 / portTICK_PERIOD_MS);
  }
}

void displayTask(void* pvParameters) {
  while (true) {
    unsigned long now = millis();
    switch (currentDisplayMode) {
      case STANDBY_MODE: displayTimeLoop(); break;
      case WAIT_CARD_MODE:
        if (now - modeStartTime > WAIT_CARD_TIMEOUT) setDisplayMode(STANDBY_MODE);
        break;
      case MESSAGE_MODE:
        if (now - modeStartTime > MESSAGE_TIMEOUT) setDisplayMode(STANDBY_MODE);
        break;
    }
    vTaskDelay(500 / portTICK_PERIOD_MS);
  }
}

// ==================== FILE SYSTEM ====================
void listDir(fs::FS &fs, const char* dirname, uint8_t levels) {
  Serial.printf("[FS] Listing: %s\n", dirname);
  File root = fs.open(dirname);
  if (!root || !root.isDirectory()) { Serial.println("  - failed to open"); return; }

  File file = root.openNextFile();
  while (file) {
    if (file.isDirectory()) {
      Serial.printf("  DIR : %s\n", file.name());
      if (levels) listDir(fs, file.path(), levels - 1);
    } else {
      Serial.printf("  FILE: %s  SIZE: %u\n", file.name(), file.size());
    }
    file = root.openNextFile();
  }
}

bool setupLittleFS() {
  if (!LittleFS.begin(true)) {
    Serial.println("[FS] LittleFS mount failed");
    return false;
  }

  if (FORCE_FORMAT_LITTLEFS) {
    Serial.println("[FS] FORCE FORMAT - menghapus semua file lama...");
    LittleFS.format();
    Serial.println("[FS] Format selesai. SET FORCE_FORMAT_LITTLEFS = false dan flash ulang!");
    delay(2000);
  }

  Serial.println("[FS] LittleFS mounted successfully");
  listDir(LittleFS, "/", 2);
  return true;
}

// ==================== WiFi & NTP & mDNS ====================
void setupWiFi() {
  Serial.print("[WiFi] Connecting...");
  displayMessage(padCenter("Koneksi WiFi", 16).c_str(), padCenter("Mohon Tunggu", 16).c_str());

  WiFi.begin(ssid, password);
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 20) {
    delay(500); Serial.print("."); attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n[WiFi] Connected. IP: " + WiFi.localIP().toString());
    displayMessage(padCenter("WiFi Tersedia", 16).c_str(), padCenter(WiFi.localIP().toString(), 16).c_str());
    delay(2000);
  } else {
    Serial.println("\n[WiFi] FAILED!");
    displayMessage(padCenter("WiFi Gagal", 16).c_str(), padCenter("Cek Network", 16).c_str());
  }
}

void setupNTP() {
  Serial.println("[NTP] Configuring...");
  configTime(gmtOffset_sec, daylightOffset_sec, "pool.ntp.org", "time.google.com", "time.cloudflare.com");
  struct tm timeinfo;
  if (getLocalTime(&timeinfo, 10000)) {
    timeSynced = true;
    Serial.println("[NTP] Synced!");
  } else {
    Serial.println("[NTP] Failed - akan retry");
    lastNTPAttempt = millis();
  }
}

void syncNTP() {
  unsigned long now = millis();
  if (!timeSynced && (now - lastNTPAttempt >= NTP_RETRY_INTERVAL || lastNTPAttempt == 0)) {
    lastNTPAttempt = now;
    struct tm timeinfo;
    if (getLocalTime(&timeinfo, 5000)) {
      timeSynced = true;
      Serial.println("[NTP] Synced (retry)");
    }
  }
}

void setupmDNS() {
  if (!MDNS.begin("perpustakaan")) {
    Serial.println("[mDNS] Error!");
    while (1) delay(1000);
  }
  MDNS.addService("http", "tcp", 80);
  Serial.println("[mDNS] Started");
  Serial.println("  IP    : http://" + WiFi.localIP().toString());
  Serial.println("  User  : http://perpustakaan.local/");
  Serial.println("  Admin : http://perpustakaan.local/admin/");
}

// ==================== WEB SERVER ====================
//
// STRUKTUR FLAT: semua file di root LittleFS, nama unik.
// Tidak ada subfolder → tidak ada masalah nested path di ESPAsyncWebServer.
//
//   LittleFS root:
//     /index.html   → user portal
//     /script.js    → user JS
//     /style.css    → user CSS
//     /admin.html   → admin panel
//     /admin.js     → admin JS
//     /admin.css    → admin CSS
//     /logo.ico
//
void setupWebServer() {

  // --- API Endpoints ---
  server.on("/api/request", HTTP_POST, [](AsyncWebServerRequest *request) {
    if (request->hasParam("type", true)) {
      String type = request->getParam("type", true)->value();
      if (type == "user") {
        setDisplayMode(WAIT_CARD_MODE);
        displayMessage(padCenter("Tempel Kartu", 16).c_str(), padCenter("Sekarang", 16).c_str());
        request->send(200, "application/json", "{\"status\":\"ok\",\"type\":\"user\"}");
      } else if (type == "admin") {
        setDisplayMode(WAIT_CARD_MODE);
        displayMessage(padCenter("Mode Admin", 16).c_str(), padCenter("Scan Kartu", 16).c_str());
        request->send(200, "application/json", "{\"status\":\"ok\",\"type\":\"admin\"}");
      } else if (type == "cancel") {
        setDisplayMode(STANDBY_MODE);
        request->send(200, "application/json", "{\"status\":\"ok\",\"type\":\"cancel\"}");
      } else {
        request->send(400, "application/json", "{\"status\":\"error\",\"message\":\"Invalid type\"}");
      }
    } else {
      request->send(400, "application/json", "{\"status\":\"error\",\"message\":\"Missing type\"}");
    }
  });

  server.on("/api/lcd", HTTP_POST, [](AsyncWebServerRequest *request) {
    if (request->hasParam("line1", true)) {
      String line1 = request->getParam("line1", true)->value();
      String line2 = request->hasParam("line2", true) ? request->getParam("line2", true)->value() : "";
      if (line1.length() > 16) line1 = line1.substring(0, 16);
      if (line2.length() > 16) line2 = line2.substring(0, 16);
      setDisplayMode(MESSAGE_MODE);
      displayMessage(padCenter(line1, 16).c_str(), padCenter(line2, 16).c_str());
      request->send(200, "application/json", "{\"status\":\"ok\"}");
    } else {
      request->send(400, "application/json", "{\"status\":\"error\",\"message\":\"Missing line1\"}");
    }
  });

  server.on("/api/ip", HTTP_GET, [](AsyncWebServerRequest *request) {
    String json = "{\"ip\":\"" + WiFi.localIP().toString() + "\",\"ssid\":\"" + String(ssid) + "\"}";
    request->send(200, "application/json", json);
  });

  // --- EventSource (SSE) ---
  events.onConnect([](AsyncEventSourceClient *client) {
    Serial.println("[SSE] Client connected");
    client->send("{\"status\":\"connected\"}", NULL, millis(), 1000);
  });
  server.addHandler(&events);

  // ============================================================
  // STATIC FILES — semua di root, path sederhana, tidak nested
  // ============================================================

  server.on("/logo.ico", HTTP_GET, [](AsyncWebServerRequest *request) {
    request->send(LittleFS, "/logo.ico", "image/x-icon");
  });

  // USER PORTAL
  server.on("/", HTTP_GET, [](AsyncWebServerRequest *request) {
    Serial.println("[USER] -> /index.html");
    request->send(LittleFS, "/index.html", "text/html");
  });
  server.on("/index.html", HTTP_GET, [](AsyncWebServerRequest *request) {
    request->send(LittleFS, "/index.html", "text/html");
  });
  server.on("/script.js", HTTP_GET, [](AsyncWebServerRequest *request) {
    request->send(LittleFS, "/script.js", "application/javascript");
  });
  server.on("/style.css", HTTP_GET, [](AsyncWebServerRequest *request) {
    request->send(LittleFS, "/style.css", "text/css");
  });

  // ADMIN PANEL
  server.on("/admin", HTTP_GET, [](AsyncWebServerRequest *request) {
    Serial.println("[ADMIN] -> /admin.html");
    request->send(LittleFS, "/admin.html", "text/html");
  });
  server.on("/admin.html", HTTP_GET, [](AsyncWebServerRequest *request) {
    request->send(LittleFS, "/admin.html", "text/html");
  });
  server.on("/admin.js", HTTP_GET, [](AsyncWebServerRequest *request) {
    request->send(LittleFS, "/admin.js", "application/javascript");
  });
  server.on("/admin.css", HTTP_GET, [](AsyncWebServerRequest *request) {
    request->send(LittleFS, "/admin.css", "text/css");
  });

  // --- 404 ---
  server.onNotFound([](AsyncWebServerRequest *request) {
    Serial.println("[404] " + request->url());
    request->send(404, "text/plain", "Not Found: " + request->url());
  });

  server.begin();
  Serial.println("[HTTP] Server started");
}

// ==================== SETUP & LOOP ====================
void setup() {
  Serial.begin(115200);
  delay(1000);

  Serial.println("\n=== Harly Library RFID System ===");

  Wire.begin(I2C_SDA, I2C_SCL);
  Wire.setClock(400000);

  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);

  rfidMutex = xSemaphoreCreateMutex();
  lcdMutex  = xSemaphoreCreateMutex();

  lcd.init();
  lcd.backlight();
  displayMessage(padCenter("Sistem Dimulai", 16).c_str(), padCenter("Mohon Tunggu", 16).c_str());
  delay(1000);

  setupWiFi();
  setupNTP();

  // LittleFS harus mount SEBELUM mDNS & WebServer
  // supaya semua file sudah siap sebelum ada request masuk
  if (setupLittleFS()) {
    setupWebServer();
  }

  setupmDNS();

  xTaskCreatePinnedToCore(rfidTask,    "RFID Task",    10000, NULL, 1, NULL, 0);
  xTaskCreatePinnedToCore(displayTask, "Display Task",  5000, NULL, 1, NULL, 1);

  bip_success();
  setDisplayMode(STANDBY_MODE);
  Serial.println("=== System Ready ===");
}

void loop() {
  if(Serial.available() !=0)if (char(Serial.read()) == 'r') ESP.restart();
  syncNTP();
  delay(1000);
}