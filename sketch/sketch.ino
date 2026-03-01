#include <Arduino_RouterBridge.h>
#include "Modulino.h"
#include <math.h>

ModulinoMovement movement;

// ------------------ SYSTEM STATE ------------------
bool armed = false;
bool alarmTriggeredFlag = false; 

// ------------------ BASELINES & THRESHOLDS ------------------
float baseA = 1.0f;
float baseAx = 0.0f, baseAy = 0.0f, baseAz = 1.0f;
float baseRoll = 0.0f, basePitch = 0.0f, baseYaw = 0.0f;
bool calibrated = false;

unsigned long lastTrigger = 0;
const unsigned long COOLDOWN_MS = 1500;
const float MOTION_THRESHOLD_G     = 0.20f;
const float ROTATION_THRESHOLD_DPS = 20.0f;
const float TILT_DEG_THRESHOLD     = 25.0f;

// ------------------ RGB LED SETTINGS ------------------
const int FLASH_COUNT = 18;
const int FLASH_ON_MS = 40;
const int FLASH_OFF_MS = 40;

void rgb_set_led34(int r, int g, int b) {
  // Modulino LEDs are active LOW
  digitalWrite(LED3_R, r ? LOW : HIGH);
  digitalWrite(LED3_G, g ? LOW : HIGH);
  digitalWrite(LED3_B, b ? LOW : HIGH);
  
  digitalWrite(LED4_R, r ? LOW : HIGH);
  digitalWrite(LED4_G, g ? LOW : HIGH);
  digitalWrite(LED4_B, b ? LOW : HIGH);
}

void rgb_init() {
  pinMode(LED3_R, OUTPUT); pinMode(LED3_G, OUTPUT); pinMode(LED3_B, OUTPUT);
  pinMode(LED4_R, OUTPUT); pinMode(LED4_G, OUTPUT); pinMode(LED4_B, OUTPUT);
  rgb_all_off();
}

void rgb_all_off() {
  digitalWrite(LED3_R, HIGH); digitalWrite(LED3_G, HIGH); digitalWrite(LED3_B, HIGH);
  digitalWrite(LED4_R, HIGH); digitalWrite(LED4_G, HIGH); digitalWrite(LED4_B, HIGH);
}

void rgb_flash_red_fast() {
  for (int i = 0; i < FLASH_COUNT; i++) {
    rgb_set_led34(1,0,0);
    delay(FLASH_ON_MS);
    rgb_all_off();
    delay(FLASH_OFF_MS);
  }
}

void rgb_arm_indicator(bool isArmed) {
  if (isArmed) {
    rgb_set_led34(0,1,0); // Green for Armed
  } else {
    rgb_set_led34(0,0,1); // Blue for Disarmed
  }
  delay(150);
  rgb_all_off();
}

// ------------------ SILENT CALIBRATION ------------------
void calibrateStill() {
  rgb_set_led34(1,1,0); // Solid YELLOW while calibrating!
  
  const int N = 50;
  float sumMag = 0.0f, sumX = 0.0f, sumY = 0.0f, sumZ = 0.0f;
  float sumRoll = 0.0f, sumPitch = 0.0f, sumYaw = 0.0f;

  for (int i = 0; i < N; i++) {
    movement.update();
    float x = movement.getX(), y = movement.getY(), z = movement.getZ();
    sumMag += sqrtf(x*x + y*y + z*z);
    sumX += x; sumY += y; sumZ += z;
    sumRoll += movement.getRoll(); sumPitch += movement.getPitch(); sumYaw += movement.getYaw();
    delay(20);
  }

  baseA = sumMag / N;
  float ax = sumX / N, ay = sumY / N, az = sumZ / N;
  float aavgMag = sqrtf(ax*ax + ay*ay + az*az);
  if (aavgMag > 1e-6) { baseAx = ax/aavgMag; baseAy = ay/aavgMag; baseAz = az/aavgMag; }
  baseRoll = sumRoll / N; basePitch = sumPitch / N; baseYaw = sumYaw / N;
  calibrated = true;
  
  rgb_all_off(); // Turn off yellow light when done
}

// ------------------ BRIDGE FUNCTIONS FOR PYTHON/JS ------------------
void set_armed_from_python(int state) {
  // If Frontend sends 1, it's ARMED. If 0, it's DISARMED.
  armed = (state == 1);
  rgb_arm_indicator(armed);
}

bool check_alarm_for_python() {
  bool temp = alarmTriggeredFlag;
  alarmTriggeredFlag = false; 
  return temp;
}

// ------------------ SETUP ------------------
void setup() {
  Bridge.begin();
  Bridge.provide("set_armed", set_armed_from_python);
  Bridge.provide("check_alarm", check_alarm_for_python);
  
  rgb_init();
  Modulino.begin();
  movement.begin();

  delay(1000); 
  calibrateStill();
}

// ------------------ LOOP ------------------
void loop() {
  Bridge.update(); 
  movement.update();

  float x = movement.getX(), y = movement.getY(), z = movement.getZ();
  float amag = sqrtf(x*x + y*y + z*z);
  float deltaA = fabsf(amag - baseA);

  float dRoll  = fabsf(movement.getRoll()  - baseRoll);
  float dPitch = fabsf(movement.getPitch() - basePitch);
  float dYaw   = fabsf(movement.getYaw()   - baseYaw);

  float ux = x / (amag + 1e-6), uy = y / (amag + 1e-6), uz = z / (amag + 1e-6);
  float dot = ux*baseAx + uy*baseAy + uz*baseAz;
  if (dot > 1.0f) dot = 1.0f; if (dot < -1.0f) dot = -1.0f;
  float tiltDeg = acosf(dot) * 57.2957795f;

  bool triggered = calibrated && (deltaA > MOTION_THRESHOLD_G || dRoll > ROTATION_THRESHOLD_DPS || dPitch > ROTATION_THRESHOLD_DPS || dYaw > ROTATION_THRESHOLD_DPS || tiltDeg > TILT_DEG_THRESHOLD);

  if (armed && triggered && (millis() - lastTrigger > COOLDOWN_MS)) {
    lastTrigger = millis();
    alarmTriggeredFlag = true; 
    rgb_flash_red_fast();
  }

  delay(50);
}