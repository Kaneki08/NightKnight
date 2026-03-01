from arduino.app_utils import App, Bridge
from arduino.app_bricks.web_ui import WebUI
from arduino.app_bricks.video_imageclassification import VideoImageClassification
import threading
import time
from datetime import datetime, UTC
import json
from collections import deque

app = App
ui = WebUI()

# ==========================================
# 1. SENTRY AI VISION LOGIC
# ==========================================
stream = VideoImageClassification(confidence=0.5, debounce_sec=0.2)

LABEL_WAITING = "Waiting in front"
LABEL_BLACKOUT = "Blackout"
LABEL_UNKNOWN = "unknown"

TH_WAITING = 0.75
TH_BLACKOUT = 0.90

HISTORY = 8
hist_waiting = deque(maxlen=HISTORY)
hist_blackout = deque(maxlen=HISTORY)
hist_unknown = deque(maxlen=HISTORY)

K_WAITING = 3
K_BLACKOUT = 2
cnt_waiting = 0
cnt_blackout = 0

STATE_CLEAR = "clear"
STATE_WAITING = "waiting"
STATE_BLACKOUT = "blackout"
current_state = None

def now_iso():
    return datetime.now(UTC).isoformat()

def avg(dq):
    return sum(dq) / len(dq) if dq else 0.0

def set_state(state, conf, top_label):
    global current_state
    if state == current_state:
        return
    current_state = state

    print(f"👁️ AI VISION UPDATE: {state.upper()} ({top_label} at {conf:.2f})")

    ui.send_message("sentry_status", message=json.dumps({
        "state": state,
        "confidence": float(conf),
        "top_label": top_label,
        "timestamp": now_iso()
    }))

def handle_all(classifications: dict):
    global cnt_waiting, cnt_blackout

    if not classifications:
        return

    c_waiting = float(classifications.get(LABEL_WAITING, 0.0))
    c_blackout = float(classifications.get(LABEL_BLACKOUT, 0.0))
    c_unknown = float(classifications.get(LABEL_UNKNOWN, 0.0))

    top_label = max(classifications, key=classifications.get)
    top_conf = float(classifications[top_label])

    hist_waiting.append(c_waiting)
    hist_blackout.append(c_blackout)
    hist_unknown.append(c_unknown)

    s_waiting = avg(hist_waiting)
    s_blackout = avg(hist_blackout)
    s_unknown = avg(hist_unknown)

    if s_blackout >= TH_BLACKOUT:
        cnt_blackout += 1
        cnt_waiting = 0
    elif s_waiting >= TH_WAITING:
        cnt_waiting += 1
        cnt_blackout = 0
    else:
        cnt_waiting = 0
        cnt_blackout = 0

    if cnt_blackout >= K_BLACKOUT:
        set_state(STATE_BLACKOUT, s_blackout, top_label)
        return

    if cnt_waiting >= K_WAITING:
        set_state(STATE_WAITING, s_waiting, top_label)
        return

    set_state(STATE_CLEAR, max(s_unknown, top_conf), top_label)

stream.on_detect_all(handle_all)

# ==========================================
# 2. HARDWARE MODULINO LOGIC
# ==========================================
is_armed = False

def toggle_system(sid, data):
    global is_armed
    
    if isinstance(data, dict) and "armed" in data:
        is_armed = bool(data["armed"])
    elif isinstance(data, bool):
        is_armed = data
    else:
        is_armed = not is_armed 
        
    print(f"PYTHON: System is now -> {'ARMED' if is_armed else 'DISARMED'}")
    
    try:
        Bridge.call("set_armed", 1 if is_armed else 0)
    except Exception as e:
        print(f"Bridge error: {e}")
        
    ui.send_message("status_update", {"armed": is_armed})

def handle_init(sid, data):
    ui.send_message("status_update", {"armed": is_armed})

ui.on_message("btn_click", toggle_system)
ui.on_message("get_init", handle_init)

def monitor_lock():
    print("PYTHON: Link to Modulino active. Waiting for armed state...")
    while True:
        time.sleep(0.2) 
        if is_armed:
            try:
                if Bridge.call("check_alarm"):
                    print("🚨 INTRUDER ALERT: TAMPERING DETECTED! 🚨")
                    ui.send_message("alarm_triggered", {"alert": True})
            except Exception:
                pass

threading.Thread(target=monitor_lock, daemon=True).start()

if __name__ == "__main__":
    app.run()