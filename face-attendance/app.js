// ==========================================================================
// AuraGate AI App logic - Face Recognition & Attendance Tracker
// ==========================================================================

const CONFIG = {
    modelPath: './models',
    distanceThreshold: 0.55 // Lower is stricter, 0.5-0.6 is optimal
};

// State Variables
let db = {
    students: [],    // Array of { id, name, descriptor: Array }
    attendance: []   // Array of { id, name, timestamp, score, status }
};

let modelsLoaded = false;
let isEnrolling = false;
let activeFaceMatcher = null;
let recognitionLoopId = null;
let localStream = null;

// DOM Elements
const video = document.getElementById('webcam');
const canvas = document.getElementById('overlay');
const statusPulse = document.getElementById('status-pulse');
const statusText = document.getElementById('status-text');
const timeDisplay = document.getElementById('time-display');
const cameraFeedback = document.getElementById('camera-feedback');
const scanOverlay = document.querySelector('.scan-overlay');

// Stats Counters
const statEnrolled = document.getElementById('stat-enrolled');
const statPresent = document.getElementById('stat-present');
const statAbsent = document.getElementById('stat-absent');

// Form & Controls
const enrollmentForm = document.getElementById('enrollment-form');
const studentNameInput = document.getElementById('student-name');
const studentIdInput = document.getElementById('student-id');
const btnEnroll = document.getElementById('btn-enroll');
const cameraToggle = document.getElementById('camera-toggle');
const modeAttendanceCheckbox = document.getElementById('mode-attendance');
const btnExport = document.getElementById('btn-export');
const btnClear = document.getElementById('btn-clear');

// Logs Table
const logsTbody = document.getElementById('logs-tbody');
const logCountBadge = document.getElementById('log-count');

// Real-time Clock
function updateClock() {
    const now = new Date();
    timeDisplay.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
setInterval(updateClock, 1000);
updateClock();

// Load Local Database from SQLite Backend
async function loadDatabase() {
    try {
        const studentsResponse = await fetch('/api/students');
        db.students = await studentsResponse.json();
        
        const attendanceResponse = await fetch('/api/attendance');
        db.attendance = await attendanceResponse.json();
        
        updateFaceMatcher();
        updateStats();
        renderLogs();
    } catch (e) {
        console.error("Failed to load database from server:", e);
    }
}

// Update the AI Face Matcher with loaded/enrolled student biometric weights
function updateFaceMatcher() {
    if (db.students.length === 0) {
        activeFaceMatcher = null;
        return;
    }
    
    try {
        const labeledDescriptors = db.students.map(student => {
            // Convert Array back to Float32Array for face-api
            const descFloat32 = new Float32Array(student.descriptor);
            // Label formats as "Name|ID" so we can parse them out easily
            return new faceapi.LabeledFaceDescriptors(`${student.name}|${student.id}`, [descFloat32]);
        });
        
        activeFaceMatcher = new faceapi.FaceMatcher(labeledDescriptors, CONFIG.distanceThreshold);
    } catch (e) {
        console.error("Error creating FaceMatcher:", e);
    }
}

// Update stats panels
function updateStats() {
    const totalEnrolled = db.students.length;
    statEnrolled.textContent = totalEnrolled;
    
    // Get unique student IDs marked present today
    const todayStr = new Date().toDateString();
    const presents = new Set(
        db.attendance
            .filter(log => new Date(log.timestamp).toDateString() === todayStr)
            .map(log => log.id)
    );
    
    statPresent.textContent = presents.size;
    
    const absents = Math.max(0, totalEnrolled - presents.size);
    statAbsent.textContent = absents;
}

// Render Attendance Logs table
function renderLogs() {
    // Clear logs table
    logsTbody.innerHTML = '';
    
    // Sort log records so latest is on top
    const todayStr = new Date().toDateString();
    const todaysLogs = db.attendance
        .filter(log => new Date(log.timestamp).toDateString() === todayStr)
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        
    logCountBadge.textContent = `${todaysLogs.length} recorded`;
    
    if (todaysLogs.length === 0) {
        logsTbody.innerHTML = `
            <tr class="empty-row">
                <td colspan="5">No attendance logs captured today.</td>
            </tr>
        `;
        return;
    }
    
    todaysLogs.forEach(log => {
        const tr = document.createElement('tr');
        const timeStr = new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        
        // Match status color badge
        let statusBadge = `<span class="badge present">Present</span>`;
        if (log.status === 'Late') {
            statusBadge = `<span class="badge late">Late</span>`;
        }

        tr.innerHTML = `
            <td style="font-weight: 500;">${log.name}</td>
            <td style="color: var(--text-secondary); font-family: monospace;">${log.id}</td>
            <td>${timeStr}</td>
            <td style="color: var(--primary); font-weight: 600;">${(log.score * 100).toFixed(0)}%</td>
            <td>${statusBadge}</td>
        `;
        logsTbody.appendChild(tr);
    });
}

// Initialize Webcam stream
async function initWebcam() {
    showCameraFeedback("Initializing Camera Stream...");
    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                width: { ideal: 640 },
                height: { ideal: 360 },
                facingMode: 'user'
            },
            audio: false
        });
        localStream = stream;
        video.srcObject = stream;
        
        return new Promise((resolve) => {
            video.onloadedmetadata = () => {
                resolve(true);
            };
        });
    } catch (err) {
        console.error("Error accessing webcam:", err);
        showCameraFeedback("<span style='color: var(--red);'><i class='fa-solid fa-triangle-exclamation'></i> Camera Access Denied</span><br><small>Please allow webcam permissions and refresh the page.</small>", false);
        return false;
    }
}

// Stop Webcam stream
function stopWebcam() {
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
        localStream = null;
    }
    video.srcObject = null;
}

// Show/Hide webcam feedback text
function showCameraFeedback(text, showSpinner = true) {
    if (text === null) {
        cameraFeedback.classList.remove('show');
        return;
    }
    cameraFeedback.classList.add('show');
    cameraFeedback.querySelector('p').innerHTML = text;
    const loader = cameraFeedback.querySelector('.feedback-loader');
    if (showSpinner) {
        loader.style.display = 'block';
    } else {
        loader.style.display = 'none';
    }
}

// Load face-api AI models
async function loadModels() {
    statusText.textContent = "Loading AI Models...";
    try {
        // Load tiny face detector (lightweight, runs real-time)
        await faceapi.nets.tinyFaceDetector.loadFromUri(CONFIG.modelPath);
        // Load landmark model (finds eyes, nose, mouth landmarks)
        await faceapi.nets.faceLandmark68Net.loadFromUri(CONFIG.modelPath);
        // Load recognition model (converts face features into a numeric vector/descriptor)
        await faceapi.nets.faceRecognitionNet.loadFromUri(CONFIG.modelPath);
        
        modelsLoaded = true;
        statusPulse.className = "status-pulse ready";
        statusText.textContent = "AI Biometrics Loaded";
        btnEnroll.removeAttribute('disabled');
    } catch (e) {
        console.error("Error loading models:", e);
        statusText.textContent = "Error Loading Models";
        throw e;
    }
}

// Align canvas sizing with video
function alignCanvas() {
    const displaySize = { width: video.videoWidth, height: video.videoHeight };
    faceapi.matchDimensions(canvas, displaySize);
    return displaySize;
}

// Main Continuous Face Recognition & Attendance Loop
async function startRecognitionLoop() {
    if (recognitionLoopId || !localStream) return;
    
    const displaySize = alignCanvas();
    scanOverlay.classList.add('scanning');
    
    const runFrame = async () => {
        if (!modeAttendanceCheckbox.checked || isEnrolling) {
            // Stop scanning if mode toggled off or we're currently enrolling
            stopRecognitionLoop();
            return;
        }
        
        try {
            // Detect all faces, draw them, match them
            const detections = await faceapi
                .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 }))
                .withFaceLandmarks()
                .withFaceDescriptors();
                
            const resizedDetections = faceapi.resizeResults(detections, displaySize);
            
            // Clear canvas before drawing
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            
            resizedDetections.forEach(detection => {
                const { detection: det, descriptor } = detection;
                const box = det.box;
                
                let label = "Unknown";
                let color = "red";
                let matchScore = 0;
                
                if (activeFaceMatcher) {
                    const bestMatch = activeFaceMatcher.findBestMatch(descriptor);
                    
                    if (bestMatch.label !== 'unknown') {
                        // Parsed out from LabeledFaceDescriptors: "Name|ID"
                        const [studentName, studentId] = bestMatch.label.split('|');
                        matchScore = 1 - bestMatch.distance;
                        label = `${studentName} (${(matchScore * 100).toFixed(0)}%)`;
                        color = "#00ff66";
                        
                        // Mark attendance in database
                        recordAttendance(studentId, studentName, matchScore);
                    }
                } else {
                    label = "No Students Registered";
                    color = "#ff9f43";
                }
                
                // Draw custom box overlay (since face-api defaults look standard)
                ctx.strokeStyle = color;
                ctx.lineWidth = 3;
                ctx.shadowBlur = 10;
                ctx.shadowColor = color;
                ctx.strokeRect(box.x, box.y, box.width, box.height);
                
                // Draw name tag backdrop
                ctx.fillStyle = color;
                ctx.shadowBlur = 0; // Reset shadow for text
                ctx.fillRect(box.x, box.y - 30, box.width, 30);
                
                // Draw Name Tag text
                ctx.fillStyle = "#070913";
                ctx.font = "bold 13px 'Outfit', sans-serif";
                ctx.fillText(label, box.x + 8, box.y - 10);
                
                // Draw landmarks points
                const landmarks = detection.landmarks;
                const points = landmarks.positions;
                ctx.fillStyle = "rgba(0, 240, 255, 0.7)";
                points.forEach(point => {
                    ctx.beginPath();
                    ctx.arc(point.x, point.y, 2, 0, 2 * Math.PI);
                    ctx.fill();
                });
            });
            
        } catch (e) {
            console.error("Frame recognition error:", e);
        }
        
        // Loop frame
        recognitionLoopId = requestAnimationFrame(runFrame);
    };
    
    recognitionLoopId = requestAnimationFrame(runFrame);
}

function stopRecognitionLoop() {
    if (recognitionLoopId) {
        cancelAnimationFrame(recognitionLoopId);
        recognitionLoopId = null;
    }
    scanOverlay.classList.remove('scanning');
    
    // Clear canvas
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
}

// Record/mark attendance logic
async function recordAttendance(studentId, studentName, score) {
    const todayStr = new Date().toDateString();
    
    // Check if student is already marked present today
    const exists = db.attendance.some(log => 
        log.id === studentId && new Date(log.timestamp).toDateString() === todayStr
    );
    
    if (exists) return; // Already checked in
    
    // Set Status (e.g., mark late if checking in after a certain hour)
    const now = new Date();
    let status = 'Present';
    // Let's say school/class starts at 9:00 AM, but for demonstration:
    // If minutes are greater than 45, mark late.
    if (now.getMinutes() > 45) {
        // status = 'Late'; // Commented/optional feature toggle
    }
    
    const newLog = {
        id: studentId,
        name: studentName,
        timestamp: now.toISOString(),
        score: score,
        status: status
    };
    
    try {
        const res = await fetch('/api/attendance', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newLog)
        });
        const result = await res.json();
        if (result.status === 'success') {
            db.attendance.push(newLog);
            updateStats();
            renderLogs();
            playScanBeep(true);
        }
    } catch (e) {
        console.error("Failed to save attendance to database:", e);
    }
}

// Play UI synthesizer beep
function playScanBeep(success) {
    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(success ? 880 : 330, audioCtx.currentTime); // High pitch for success
        gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.15);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(audioCtx.currentTime + 0.15);
    } catch (e) {
        // Browser block sound before first interaction
    }
}

// Enroll New Student Face
async function enrollStudent(name, id) {
    isEnrolling = true;
    stopRecognitionLoop();
    
    statusPulse.className = "status-pulse busy";
    statusText.textContent = "Analyzing Face Biometrics...";
    showCameraFeedback("Aligning face. Scanning...", true);
    
    // Wait briefly for video stability
    await new Promise(r => setTimeout(r, 800));
    
    try {
        // High quality single face detection
        const detection = await faceapi
            .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.6 }))
            .withFaceLandmarks()
            .withFaceDescriptor();
            
        if (!detection) {
            playScanBeep(false);
            alert("No face detected! Please position your face directly in the camera frame with good lighting and try again.");
            showCameraFeedback(null);
            resetEnrollmentState();
            return;
        }
        
        // Face found!
        const descriptor = Array.from(detection.descriptor);
        
        // Check if student ID already exists
        const newStudent = { id, name, descriptor };
        try {
            const res = await fetch('/api/students', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newStudent)
            });
            const result = await res.json();
            
            if (result.status === 'success') {
                const index = db.students.findIndex(s => s.id === id);
                if (index !== -1) {
                    db.students[index].name = name;
                    db.students[index].descriptor = descriptor;
                    alert(`Biometric updated for student ID: ${id}`);
                } else {
                    db.students.push(newStudent);
                    alert(`Student ${name} successfully enrolled!`);
                }
                playScanBeep(true);
                updateFaceMatcher();
                updateStats();
            } else {
                alert(`Registration failed: ${result.message}`);
            }
        } catch (err) {
            console.error("API error during enrollment:", err);
            alert("Connection error: Failed to save to database server.");
        }
        
        // Reset form
        studentNameInput.value = '';
        studentIdInput.value = '';
        
    } catch (e) {
        console.error("Enrollment failed:", e);
        alert("Enrollment failed due to analytical error. Please try again.");
    }
    
    showCameraFeedback(null);
    resetEnrollmentState();
}

function resetEnrollmentState() {
    isEnrolling = false;
    statusPulse.className = "status-pulse ready";
    statusText.textContent = "AI Biometrics Active";
    
    // Resume recognition loop if attendance switch is checked
    if (modeAttendanceCheckbox.checked) {
        startRecognitionLoop();
    }
}

// Event Listeners
enrollmentForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = studentNameInput.value.trim();
    const id = studentIdInput.value.trim();
    if (name && id && modelsLoaded) {
        enrollStudent(name, id);
    }
});

cameraToggle.addEventListener('change', async () => {
    if (cameraToggle.checked) {
        showCameraFeedback("Initializing Camera Stream...");
        const camSuccess = await initWebcam();
        if (camSuccess) {
            showCameraFeedback(null);
            if (modelsLoaded && modeAttendanceCheckbox.checked && !isEnrolling) {
                startRecognitionLoop();
            }
        }
    } else {
        stopRecognitionLoop();
        stopWebcam();
        showCameraFeedback("<span style='color: var(--text-secondary);'><i class='fa-solid fa-camera-rotate'></i> Camera Off</span><br><small>Enable camera control switch to turn feed back on.</small>", false);
    }
});

modeAttendanceCheckbox.addEventListener('change', () => {
    if (modeAttendanceCheckbox.checked) {
        startRecognitionLoop();
    } else {
        stopRecognitionLoop();
    }
});

// Export Log to CSV
btnExport.addEventListener('click', () => {
    if (db.attendance.length === 0) {
        alert("No logs to export!");
        return;
    }
    
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Student Name,Roll/ID,Timestamp,Date,Time,Match Score,Status\n";
    
    db.attendance.forEach(log => {
        const dateObj = new Date(log.timestamp);
        const dateStr = dateObj.toLocaleDateString();
        const timeStr = dateObj.toLocaleTimeString();
        const cleanName = log.name.replace(/,/g, ''); // Remove commas to prevent CSV issues
        
        csvContent += `"${cleanName}","${log.id}","${log.timestamp}","${dateStr}","${timeStr}","${(log.score*100).toFixed(0)}%","${log.status}"\n`;
    });
    
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    
    const todayStr = new Date().toISOString().split('T')[0];
    link.setAttribute("download", `attendance_report_${todayStr}.csv`);
    document.body.appendChild(link);
    
    link.click();
    document.body.removeChild(link);
});

// Clear Local database
btnClear.addEventListener('click', async () => {
    if (confirm("WARNING: Are you sure you want to delete all registered students and attendance data? This action cannot be undone.")) {
        try {
            const res = await fetch('/api/reset', { method: 'POST' });
            const result = await res.json();
            if (result.status === 'success') {
                db.students = [];
                db.attendance = [];
                updateFaceMatcher();
                updateStats();
                renderLogs();
                alert("System Database fully reset.");
            }
        } catch (e) {
            console.error("Failed to reset database:", e);
        }
    }
});

// Video Play Trigger
video.addEventListener('play', () => {
    if (modelsLoaded && modeAttendanceCheckbox.checked) {
        startRecognitionLoop();
    }
});

// Start Up Sequence
async function startApp() {
    loadDatabase();
    
    // Step 1: Load AI models
    showCameraFeedback("Loading Biometric Models...");
    try {
        await loadModels();
    } catch (e) {
        showCameraFeedback("<span style='color: var(--red);'><i class='fa-solid fa-triangle-exclamation'></i> Model Load Error</span><br><small>Failed to load local models. Check if the server is running correctly.</small>", false);
        return;
    }
    
    // Step 2: Start Webcam
    showCameraFeedback("Accessing Webcam Feed...");
    const camSuccess = await initWebcam();
    if (camSuccess) {
        showCameraFeedback(null);
        if (modeAttendanceCheckbox.checked) {
            startRecognitionLoop();
        }
    } else {
        showCameraFeedback("<span style='color: var(--red);'><i class='fa-solid fa-triangle-exclamation'></i> Camera Access Denied</span><br><small>Please allow webcam permissions in your browser and refresh the page.</small>", false);
    }
}

// Run App on Load
window.addEventListener('DOMContentLoaded', startApp);
