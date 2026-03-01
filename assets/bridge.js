const socket = io();

// Store our exact system states here so they survive tab changes
let systemArmed = false;
let latestSentryState = {
    state: "clear",
    top_label: "AWAITING DATA",
    confidence: 0
};

// ==========================================
// 1. HARDWARE TOGGLE & STATUS WIRING
// ==========================================
socket.emit("get_init", {});

socket.on("status_update", (data) => {
    console.log("Received update from Python:", data);
    systemArmed = data.armed;
    updateUI();
});

document.addEventListener("click", (e) => {
    const targetBtn = e.target.closest("button");
    if (targetBtn && /arm|disarm|activate/i.test(targetBtn.textContent)) {
        e.preventDefault();
        socket.emit("btn_click", { armed: !systemArmed });
    }
});

document.addEventListener("change", (e) => {
    const targetToggle = e.target;
    if (targetToggle.tagName.toLowerCase() === "input" && targetToggle.type === "checkbox") {
        socket.emit("btn_click", { armed: targetToggle.checked });
    }
});

// ==========================================
// 2. SENTRY AI STATUS CACHING
// ==========================================
socket.on("sentry_status", (rawMessage) => {
    latestSentryState = JSON.parse(rawMessage);
    updateSentryUI();
});

function updateSentryUI() {
    const stateText = document.getElementById("sentry-state-text");
    const detailsText = document.getElementById("sentry-details-text");

    if (!stateText || !detailsText) return;

    const data = latestSentryState;

    if (data.state === "blackout") {
        stateText.textContent = "LENS OBSCURED";
        stateText.style.color = "#ef4444"; 
    } else if (data.state === "waiting") {
        stateText.textContent = "SUBJECT DETECTED";
        stateText.style.color = "#f59e0b"; 
    } else {
        stateText.textContent = "SYSTEM SECURE";
        stateText.style.color = "#10b981"; 
    }

    const percentage = Math.round(data.confidence * 100);
    detailsText.textContent = `${data.top_label.toUpperCase()} (${percentage}%)`;
}

// ==========================================
// 3. THE REACT ENFORCER LOOP (Anti-Bug System)
// ==========================================
function updateUI() {
    // Enforce Button States (WITH THE COOL SHIELD)
    const buttons = document.querySelectorAll("button");
    buttons.forEach(btn => {
        if (/arm|disarm|activate/i.test(btn.textContent)) {
            const desiredText = systemArmed ? "Disarm System" : "Arm System";
            const desiredBg = systemArmed ? "#dc2626" : "#16a34a"; 
            
            const shieldIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; margin-right:6px; vertical-align:-3px;"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>`;
            
            if (!btn.innerHTML.includes(desiredText)) {
                btn.innerHTML = `${shieldIcon} ${desiredText}`;
                btn.style.backgroundColor = desiredBg;
                btn.style.color = "white";
                btn.style.display = "flex";
                btn.style.alignItems = "center";
                btn.style.justifyContent = "center";
            }
        }
    });

    const toggles = document.querySelectorAll("input[type='checkbox']");
    toggles.forEach(toggle => {
        if (toggle.checked !== systemArmed) {
            toggle.checked = systemArmed;
        }
    });
}

// The loop runs every 250ms
setInterval(() => {
    updateUI();

    const existingCamera = document.getElementById("sentry-camera");
    const elements = Array.from(document.querySelectorAll("h2, h3, h4, p, div, span"));
    const targetHeader = elements.find(el => el.textContent.trim() === "Last Sentry Capture" && el.children.length === 0);

    if (targetHeader && !existingCamera) {
        const container = targetHeader.parentElement;

        Array.from(container.childNodes).forEach(child => {
            if (child !== targetHeader) {
                container.removeChild(child);
            }
        });

        // Inject the camera UI with raw, lag-free performance
        const cameraBox = document.createElement("div");
        cameraBox.style.cssText = "display: flex; flex-direction: column; gap: 12px; margin-top: 16px;";
        cameraBox.innerHTML = `
            <div style="width: 100%; aspect-ratio: 4/3; min-height: 350px; background-color: #111827; border-radius: 8px; position: relative; border: 1px solid #374151; overflow: hidden;">
                <iframe id="sentry-camera" scrolling="no" style="width: 100%; height: 100%; border: none; pointer-events: none;"></iframe>
            </div>
            
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; background-color: rgba(31, 41, 55, 0.5); border-radius: 8px; border: 1px solid #374151;">
                <div style="text-align: left;">
                    <p style="margin: 0; font-size: 11px; color: #9ca3af; text-transform: uppercase; font-weight: 600; letter-spacing: 0.05em;">Vision Status</p>
                    <h3 id="sentry-state-text" style="margin: 4px 0 0 0; color: #10b981; font-size: 16px; font-weight: 600;">SYSTEM SECURE</h3>
                </div>
                <div style="text-align: right;">
                    <p style="margin: 0; font-size: 11px; color: #9ca3af; text-transform: uppercase; font-weight: 600; letter-spacing: 0.05em;">Current Match</p>
                    <p id="sentry-details-text" style="margin: 4px 0 0 0; font-size: 14px; color: #e5e7eb; font-weight: 500;">AWAITING DATA...</p>
                </div>
            </div>
        `;
        container.appendChild(cameraBox);
        document.getElementById('sentry-camera').src = `http://${window.location.hostname}:4912/embed`;

        updateSentryUI();
    }
}, 250);

// ==========================================
// 4. INTRUDER EVIDENCE CAPTURE (Silent Save)
// ==========================================
socket.on("alarm_triggered", (data) => {
    if (data.alert) {
        console.log("🚨 Movement detected! Starting 1-second timer...");
        
        setTimeout(() => {
            console.log("📸 SNAP! Capturing evidence silently...");
            captureEvidence(); 
        }, 1000); 
    }
});

function captureEvidence() {
    const streamUrl = `http://${window.location.hostname}:4912/stream`;
    
    const hiddenImg = new Image();
    hiddenImg.crossOrigin = "anonymous";
    hiddenImg.src = streamUrl + "?t=" + new Date().getTime(); 
    
    hiddenImg.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = hiddenImg.naturalWidth || 640;
        canvas.height = hiddenImg.naturalHeight || 480;
        
        const ctx = canvas.getContext('2d');
        ctx.drawImage(hiddenImg, 0, 0, canvas.width, canvas.height);
        
        const snapshotDataUrl = canvas.toDataURL('image/jpeg', 0.9);
        
        // SAVE TO BROWSER MEMORY INSTEAD OF SHOWING ON MAIN PAGE
        localStorage.setItem("sentry_latest_snapshot", snapshotDataUrl);
        
        console.log("✅ Evidence saved to background memory for the History page!");
    };

    hiddenImg.onerror = () => {
        console.error("Browser blocked silent image capture.");
    };
}