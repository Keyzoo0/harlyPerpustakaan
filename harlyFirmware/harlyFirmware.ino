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

const char* ssid = "ROSI1";
const char* password = "20517420";

#define RST_PIN 4
#define SS_PIN 5
#define BUZZER_PIN 26
#define I2C_SDA 21
#define I2C_SCL 22

LiquidCrystal_I2C lcd(0x27, 16, 2);

MFRC522DriverPinSimple ss_pin(SS_PIN);
MFRC522DriverSPI driver(ss_pin);
MFRC522 rfid(driver);

AsyncWebServer server(80);
AsyncEventSource events("/events");

enum Mode { USER_MODE, ADMIN_MODE };
Mode currentMode = USER_MODE;

String lastCardUID = "";
unsigned long lastCardTime = 0;
const unsigned long CARD_DEBOUNCE = 3000;
const unsigned long CARD_TIMEOUT = 1000;

bool cardPresent = false;
unsigned long lastCardFoundTime = 0;

SemaphoreHandle_t rfidMutex;
SemaphoreHandle_t lcdMutex;
TaskHandle_t rfidTaskHandle = NULL;

void bip() {
  digitalWrite(BUZZER_PIN, HIGH);
  delay(100);
  digitalWrite(BUZZER_PIN, LOW);
}

void bip_error() {
  for(int i = 0; i < 2; i++) {
    digitalWrite(BUZZER_PIN, HIGH);
    delay(100);
    digitalWrite(BUZZER_PIN, LOW);
    delay(100);
  }
}

void bip_success() {
  digitalWrite(BUZZER_PIN, HIGH);
  delay(300);
  digitalWrite(BUZZER_PIN, LOW);
}

void displayMessage(const char* line1, const char* line2) {
  BaseType_t schedulerState = xTaskGetSchedulerState();

  if(schedulerState == taskSCHEDULER_RUNNING) {
    if(xSemaphoreTake(lcdMutex, portMAX_DELAY) == pdTRUE) {
      lcd.clear();
      lcd.setCursor(0, 0);
      lcd.print(line1);
      lcd.setCursor(0, 1);
      lcd.print(line2);
      xSemaphoreGive(lcdMutex);
    }
  } else {
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print(line1);
    lcd.setCursor(0, 1);
    lcd.print(line2);
  }
}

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
  Serial.println("RFID Task started on Core: " + String(xPortGetCoreID()));

  SPI.begin();
  rfid.PCD_Init();
  Serial.println("MFRC522 initialized");

  while(true) {
    unsigned long currentTime = millis();

    if(xSemaphoreTake(rfidMutex, portMAX_DELAY) == pdTRUE) {
      if(rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
        String uid = uidToHexUpper(&rfid.uid);
        cardPresent = true;
        lastCardFoundTime = currentTime;

        if(uid != lastCardUID || (currentTime - lastCardTime) > CARD_DEBOUNCE) {
          lastCardUID = uid;
          lastCardTime = currentTime;

          Serial.println("Card detected: " + uid);
          bip();

          String json = "{\"uid\":\"" + uid + "\",\"mode\":\"" + String(currentMode == USER_MODE ? "user" : "admin") + "\"}";
          events.send(json.c_str(), "rfid", millis());

          if(currentMode == USER_MODE) {
            displayMessage("Kartu Terdeteksi", "Memproses...");
          } else {
            displayMessage("Mode Admin", "Kartu Terbaca");
          }
        }

        rfid.PICC_HaltA();
        rfid.PCD_StopCrypto1();
      } else {
        if(cardPresent && (currentTime - lastCardFoundTime) > CARD_TIMEOUT) {
          cardPresent = false;
          Serial.println("Card removed");
        }
      }

      xSemaphoreGive(rfidMutex);
    }

    vTaskDelay(100 / portTICK_PERIOD_MS);
  }
}

void listDir(fs::FS &fs, const char * dirname, uint8_t levels) {
  Serial.printf("Listing directory: %sdir\n", dirname);

  File root = fs.open(dirname);
  if(!root || !root.isDirectory()){
    Serial.println("  - failed to open directory");
    return;
  }

  File file = root.openNextFile();
  while(file){
    if(file.isDirectory()){
      Serial.printf("  DIR : %s\n", file.name());
      if(levels){
        listDir(fs, file.path(), levels -1);
      }
    } else {
      Serial.printf("  FILE: %s  SIZE: %d\n", file.name(), file.size());
    }
    file = root.openNextFile();
  }
}

bool setupLittleFS() {
  if(!LittleFS.begin()) {
    Serial.println("LittleFS mount failed");
    return false;
  }
  Serial.println("LittleFS mounted successfully\n");

  listDir(LittleFS, "/", 2);
  return true;
}

void setupWiFi() {
  Serial.print("Connecting to WiFi...");
  displayMessage("Koneksi WiFi...", "Mohon Tunggu");

  WiFi.begin(ssid, password);
  while(WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  Serial.println("\nWiFi connected. IP: " + WiFi.localIP().toString());
  displayMessage("WiFi Connected", WiFi.localIP().toString().c_str());
}

void setupmDNS() {
  if(!MDNS.begin("perpustakaan")) {
    Serial.println("Error setting up MDNS responder!");
    while(1) delay(1000);
  }

  MDNS.addService("http", "tcp", 80);

  Serial.println("mDNS responder started");
  Serial.println("Access via IP: http://" + WiFi.localIP().toString());
  Serial.println("User Portal: http://perpustakaan.local");
  Serial.println("Admin Panel: http://perpustakaan.local/admin/");
");
}

void setupWebServer() {
  // Serve user files at root /
  server.serveStatic("/", LittleFS, "/user/").setDefaultFile("index.html");

  // Serve admin files at /admin/
  server.serveStatic("/admin/", LittleFS, "/admin/").setDefaultFile("index.html");

  server.onNotFound([](AsyncWebServerRequest *request) {
    String path = request->url();
    Serial.println("404: " + path);
    request->send(404, "text/plain", "Not Found: " + path);
  });

  server.on("/api/mode", HTTP_POST, [](AsyncWebServerRequest *request) {
    if(request->hasParam("mode", true)) {
      String mode = request->getParam("mode", true)->value();
      if(mode == "admin") {
        currentMode = ADMIN_MODE;
        displayMessage("Mode Admin Aktif", "Scan Kartu");
        request->send(200, "application/json", "{\"status\":\"ok\",\"mode\":\"admin\"}");
      } else if(mode == "user") {
        currentMode = USER_MODE;
        displayMessage("Mode User Aktif", "Siap Scan");
        request->send(200, "application/json", "{\"status\":\"ok\",\"mode\":\"user\"}");
      } else {
        request->send(400, "application/json", "{\"status\":\"error\",\"message\":\"Invalid mode\"}");
      }
    } else {
      request->send(400, "application/json", "{\"status\":\"error\",\"message\":\"Missing mode parameter\"}");
    }
  });

  server.on("/api/lcd", HTTP_POST, [](AsyncWebServerRequest *request) {
    if(request->hasParam("line1", true) && request->hasParam("line2", true)) {
      String line1 = request->getParam("line1", true)->value();
      String line2 = request->getParam("line2", true)->value();
      
      if(line1.length() > 16) line1 = line1.substring(0, 16);
      if(line2.length() > 16) line2 = line2.substring(0, 16);

      displayMessage(line1.c_str(), line2.c_str());
      request->send(200, "application/json", "{\"status\":\"ok\"}");
    } else {
      request->send(400, "application/json", "{\"status\":\"error\",\"message\":\"Missing line1 or line2 parameter\"}");
    }
  });

  server.on("/api/ip", HTTP_GET, [](AsyncWebServerRequest *request) {
    String json = "{\"ip\":\"" + WiFi.localIP().toString() + "\",\"ssid\":\"" + String(ssid) + "\"}";
    request->send(200, "application/json", json);
  });

  events.onConnect([](AsyncEventSourceClient *client) {
    client->send("hello!", NULL, millis(), 1000);
  });
  server.addHandler(&events);

  server.begin();
  Serial.println("HTTP server started");
}

void setup() {
  Serial.begin(115200);
  delay(1000);

  Serial.println("=== Harly Library RFID System ===");
  Serial.println("Initializing...");

  Wire.begin(I2C_SDA, I2C_SCL);
  Wire.setClock(400000);

  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);

  rfidMutex = xSemaphoreCreateMutex();
  lcdMutex = xSemaphoreCreateMutex();

  lcd.init();
  lcd.backlight();
  displayMessage("Sistem Dimulai", "Mohon Tunggu...");
  delay(1000);

  setupWiFi();
  setupmDNS();

  if(setupLittleFS()) {
    setupWebServer();
  }

  xTaskCreatePinnedToCore(rfidTask, "RFID Task", 10000, NULL, 1, &rfidTaskHandle, 0);

  bip_success();
  displayMessage("Sistem Siap", "Harly Library");

  Serial.println("=== System Ready ===");
  Serial.println("Core 0: RFID Task");
  Serial.println("Core 1: AsyncWebServer");
}

void loop() {
}
