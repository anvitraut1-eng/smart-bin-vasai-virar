#include <Arduino.h>
#include <SPI.h>
#include <LoRa.h>
#include <ESP8266WiFi.h>
#include <WiFiClientSecureBearSSL.h>
#include <ESP8266HTTPClient.h>
#include <ArduinoJson.h>
#include <LittleFS.h>
#include "secrets.h"

#define LORA_FREQUENCY 433E6
#define TELEMETRY_URL "https://smart-bin-vasai-virar.vercel.app/api/telemetry"
#define QUEUE_FILE "/queue.txt"
#define QUEUE_TEMP "/queue.tmp"
#define MAX_QUEUE_BYTES 28000

// NodeMCU ESP8266: SCK D5, MISO D6, MOSI D7, CS D8, RST D0, DIO0 D2
static const int LORA_CS=D8, LORA_RST=D0, LORA_DIO0=D2;
uint32_t lastWifiAttempt=0,lastFlush=0;

String makeJson(const String &bin,int fill,float distance,int rssi,float snr,const String &wifi,const String &calibrationId) {
  StaticJsonDocument<1200> doc;
  doc["bin_code"]=bin;doc["fill_percent"]=fill;doc["distance_cm"]=distance;
  doc["rssi"]=rssi;doc["snr"]=snr;
  if(calibrationId.length()==36)doc["calibration_point_id"]=calibrationId;
  JsonArray arr=doc.createNestedArray("wifi_networks");
  int start=0;
  while(start<(int)wifi.length() && arr.size()<6) {
    int end=wifi.indexOf(';',start);if(end<0)end=wifi.length();
    String item=wifi.substring(start,end);int eq=item.lastIndexOf('=');
    if(eq==17) {
      int level=item.substring(eq+1).toInt();
      if(level>=-100 && level<=-20) {
        JsonObject ap=arr.createNestedObject();
        ap["bssid"]=item.substring(0,eq);ap["rssi"]=level;
      }
    }
    start=end+1;
  }
  String out;serializeJson(doc,out);return out;
}
bool appendQueue(const String &json) {
  File f=LittleFS.open(QUEUE_FILE,"a");if(!f)return false;
  if(f.size()>MAX_QUEUE_BYTES){f.close();return false;}
  f.println(json);f.close();return true;
}
bool postJson(const String &json) {
  if(WiFi.status()!=WL_CONNECTED)return false;
  // Prototype setting: TLS encryption is used, but certificate verification is
  // disabled. Replace setInsecure() with CA validation before production.
  BearSSL::WiFiClientSecure client;client.setInsecure();
  HTTPClient http;if(!http.begin(client,TELEMETRY_URL))return false;
  http.setTimeout(8000);http.addHeader("Content-Type","application/json");
  http.addHeader("x-gateway-token",GATEWAY_INGEST_TOKEN);
  int code=http.POST((uint8_t*)json.c_str(),json.length());http.end();
  return code>=200 && code<300;
}
void flushQueue() {
  if(WiFi.status()!=WL_CONNECTED || !LittleFS.exists(QUEUE_FILE))return;
  File src=LittleFS.open(QUEUE_FILE,"r");
  if(!src || !src.size()){if(src)src.close();LittleFS.remove(QUEUE_FILE);return;}
  String first=src.readStringUntil('\n');String rest=src.readString();src.close();
  first.trim();if(!first.length()){LittleFS.remove(QUEUE_FILE);return;}
  if(!postJson(first))return;
  File tmp=LittleFS.open(QUEUE_TEMP,"w");if(!tmp)return;
  if(rest.length())tmp.print(rest);tmp.close();
  LittleFS.remove(QUEUE_FILE);LittleFS.rename(QUEUE_TEMP,QUEUE_FILE);
}
void connectWifi() {
  if(WiFi.status()==WL_CONNECTED || millis()-lastWifiAttempt<15000UL)return;
  lastWifiAttempt=millis();WiFi.mode(WIFI_STA);WiFi.begin(WIFI_SSID,WIFI_PASSWORD);
}
void receiveLoRa() {
  int size=LoRa.parsePacket();if(!size)return;
  String packet;while(LoRa.available())packet+=(char)LoRa.read();
  int rssi=LoRa.packetRssi();float snr=LoRa.packetSnr();
  if(!packet.startsWith("SB1|"))return;
  String f[7];int start=0;
  for(int i=0;i<7;i++){
    int split=packet.indexOf('|',start);
    if(split<0){f[i]=packet.substring(start);break;}
    f[i]=packet.substring(start,split);start=split+1;
  }
  if(f[0]!="SB1" || (f[1]!="BIN-01" && f[1]!="BIN-02"))return;
  uint32_t seq=(uint32_t)f[2].toInt();int fill=f[3].toInt();float d=f[4].toFloat();
  if(!seq || fill<0 || fill>100 || d<0 || d>10000)return;
  String json=makeJson(f[1],fill,d,rssi,snr,f[5],f[6]);
  // Persist first, then ACK: the bin retries if flash write fails.
  if(!appendQueue(json)){Serial.println("Queue full/write failed; no ACK");return;}
  LoRa.beginPacket();LoRa.print("ACK|"+f[1]+"|"+String(seq));LoRa.endPacket();
  Serial.printf("Queued %s #%lu fill=%d%% RSSI=%d SNR=%.1f\n",
    f[1].c_str(),(unsigned long)seq,fill,rssi,snr);
}
void setup() {
  Serial.begin(115200);delay(100);
  if(!LittleFS.begin()){Serial.println("LittleFS mount failed");while(true)delay(1000);}
  SPI.begin();LoRa.setPins(LORA_CS,LORA_RST,LORA_DIO0);
  if(!LoRa.begin(LORA_FREQUENCY)){Serial.println("LoRa init failed");while(true)delay(1000);}
  LoRa.setSpreadingFactor(7);LoRa.setSignalBandwidth(125E3);
  LoRa.setCodingRate4(5);LoRa.setSyncWord(0x34);LoRa.enableCrc();
  WiFi.mode(WIFI_STA);WiFi.begin(WIFI_SSID,WIFI_PASSWORD);
  Serial.println("SwacchConnect gateway ready");
}
void loop() {
  receiveLoRa();connectWifi();
  if(millis()-lastFlush>=3000UL){lastFlush=millis();flushQueue();}
  yield();
}
