#include <SPI.h>
#include <LoRa.h>
#include <WiFi.h>

// Upload this sketch to BOTH ESP32 bin boards.
// Change BIN_CODE to BIN-02 on the second board.
#define BIN_CODE "BIN-01"
#define LORA_FREQUENCY 433E6
#define BIN_DEPTH_CM 100.0f
// During Wi-Fi calibration, paste the reference-point UUID here; otherwise leave empty.
#define CALIBRATION_POINT_ID ""
#define SEND_INTERVAL_MS 60000UL
#define WIFI_SCAN_INTERVAL_MS 300000UL
#define ACK_WAIT_MS 2500UL

// SX1278 RA-02: ESP32 DevKit V1
static const int LORA_SCK=18, LORA_MISO=19, LORA_MOSI=23;
static const int LORA_CS=15, LORA_RST=22, LORA_DIO0=26;
// HC-SR04. ECHO must pass through a 5V-to-3.3V divider.
static const int SONAR_TRIG=5, SONAR_ECHO=4;

uint32_t sequenceNumber=0, lastSend=0, lastWifiScan=0;
String wifiFingerprint;

float readDistanceCm() {
  digitalWrite(SONAR_TRIG, LOW); delayMicroseconds(3);
  digitalWrite(SONAR_TRIG, HIGH); delayMicroseconds(10);
  digitalWrite(SONAR_TRIG, LOW);
  unsigned long duration=pulseIn(SONAR_ECHO,HIGH,30000UL);
  if (!duration) return -1.0f;
  return duration*0.0343f/2.0f;
}
int fillPercent(float d) {
  float f=(BIN_DEPTH_CM-d)*100.0f/BIN_DEPTH_CM;
  return constrain((int)(f+0.5f),0,100);
}

// Scan strongest six APs; collect BSSID/RSSI only, never SSID names.
void scanFingerprint() {
  WiFi.mode(WIFI_STA);
  WiFi.disconnect(false,false);
  int n=WiFi.scanNetworks(false,true);
  String b[6]; int r[6]; int used=0;
  for(int i=0;i<n;i++) {
    String mac=WiFi.BSSIDstr(i); int signal=WiFi.RSSI(i);
    if(mac.length()!=17 || signal < -100 || signal > -20) continue;
    int p=used;
    while(p>0 && r[p-1]<signal) {
      if(p<6){b[p]=b[p-1];r[p]=r[p-1];} p--;
    }
    if(p<6){b[p]=mac;r[p]=signal;if(used<6)used++;}
  }
  WiFi.scanDelete();
  wifiFingerprint="";
  for(int i=0;i<used;i++){
    if(i)wifiFingerprint+=";";
    wifiFingerprint+=b[i]+"="+String(r[i]);
  }
  WiFi.mode(WIFI_OFF);
  lastWifiScan=millis();
}
bool waitForAck(uint32_t seq) {
  uint32_t start=millis();
  while(millis()-start<ACK_WAIT_MS) {
    int size=LoRa.parsePacket();
    if(!size){delay(5);continue;}
    String ack;while(LoRa.available())ack+=(char)LoRa.read();
    if(ack=="ACK|"+String(BIN_CODE)+"|"+String(seq))return true;
  }
  return false;
}
void sendReading() {
  float d=readDistanceCm();
  if(d<0 || d>10000){Serial.println("Ultrasonic timeout; skipped.");return;}
  int fill=fillPercent(d); uint32_t seq=++sequenceNumber;
  // SB1|bin|sequence|fill|distance|BSSID=RSSI;BSSID=RSSI
  String msg="SB1|"+String(BIN_CODE)+"|"+String(seq)+"|"+
    String(fill)+"|"+String(d,1)+"|"+wifiFingerprint+"|"+String(CALIBRATION_POINT_ID);
  bool ack=false;
  for(int tries=0;tries<3 && !ack;tries++){
    LoRa.beginPacket();LoRa.print(msg);LoRa.endPacket();
    ack=waitForAck(seq);if(!ack)delay(300);
  }
  Serial.printf("%s #%lu fill=%d%% distance=%.1fcm ack=%s\n",
    BIN_CODE,(unsigned long)seq,fill,d,ack?"yes":"no");
}
void setup() {
  Serial.begin(115200);
  pinMode(SONAR_TRIG,OUTPUT);pinMode(SONAR_ECHO,INPUT);
  digitalWrite(SONAR_TRIG,LOW);
  SPI.begin(LORA_SCK,LORA_MISO,LORA_MOSI,LORA_CS);
  LoRa.setPins(LORA_CS,LORA_RST,LORA_DIO0);
  if(!LoRa.begin(LORA_FREQUENCY)){Serial.println("LoRa init failed");while(true)delay(1000);}
  LoRa.setSpreadingFactor(7);LoRa.setSignalBandwidth(125E3);
  LoRa.setCodingRate4(5);LoRa.setSyncWord(0x34);LoRa.enableCrc();
  scanFingerprint();
  Serial.printf("SwacchConnect %s ready\n",BIN_CODE);
}
void loop() {
  if(millis()-lastWifiScan>=WIFI_SCAN_INTERVAL_MS)scanFingerprint();
  if(lastSend==0 || millis()-lastSend>=SEND_INTERVAL_MS){lastSend=millis();sendReading();}
  delay(10);
}
