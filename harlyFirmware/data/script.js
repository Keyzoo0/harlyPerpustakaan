// Firebase Configuration
const firebaseConfig = {
    apiKey: "AIzaSyDhwDcb_bEtBruOWGrHoXDUTWjjAWuPvz8",
    authDomain: "harlydatabasae.firebaseapp.com",
    projectId: "harlydatabasae",
    storageBucket: "harlydatabasae.firebasestorage.app",
    messagingSenderId: "1070277665093",
    appId: "1:1070277665093:web:c2725b637dcc4d52adde2c",
    measurementId: "G-Q8YPWB50QM"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

// State management
let currentUser = null;
let currentCardUID = null;

// DOM Elements
const states = {
    initial: document.getElementById('initialState'),
    scanning: document.getElementById('scanningState'),
    processing: document.getElementById('processingState'),
    access: document.getElementById('accessState'),
    denied: document.getElementById('deniedState'),
    success: document.getElementById('successState')
};

// Show state function
function showState(stateName) {
    Object.values(states).forEach(state => state && state.classList.add('hidden'));
    if (states[stateName]) {
        states[stateName].classList.remove('hidden');
    }
}

// Initialize EventSource for RFID
let eventSource = null;

function connectEventSource() {
    if (eventSource) {
        eventSource.close();
    }

    eventSource = new EventSource('/events');

    eventSource.addEventListener('rfid', (event) => {
        const data = JSON.parse(event.data);
        console.log('RFID Event:', data);

        if (data.uid) {
            handleCardScan(data.uid);
        }
    });

    eventSource.onerror = (error) => {
        console.error('EventSource error:', error);
        setTimeout(() => connectEventSource(), 5000);
    };
}

// Handle card scan
async function handleCardScan(uid) {
    console.log('Card scanned:', uid);
    currentCardUID = uid;

    if (!states.scanning || !states.scanning.classList.contains('hidden') === false) {
        return;
    }

    if (eventSource) {
        eventSource.close();
    }

    showState('processing');

    try {
        const usersRef = db.collection('users');
        const query = usersRef.where('uid', '==', uid);
        const snapshot = await query.get();

        if (!snapshot.empty) {
            const userDoc = snapshot.docs[0];
            currentUser = userDoc.data();
            currentUser.id = userDoc.id;

            console.log('User found:', currentUser);
            showAccessGranted();
        } else {
            console.log('User not found');
            showAccessDenied();
        }
    } catch (error) {
        console.error('Error validating card:', error);
        showAccessDenied();
    }

    connectEventSource();
}

// Show access granted state
async function showAccessGranted() {
    const namaPanggilan = currentUser.nama_panggilan || currentUser.nama;
    document.getElementById('welcomeMessage').textContent = `Selamat Datang, ${namaPanggilan}!`;
    document.getElementById('userRole').textContent = currentUser.role;
    
    await updateLCD("Selamat Datang", namaPanggilan);
    
    showState('access');
}

// Show access denied state
function showAccessDenied() {
    showState('denied');
}

// Submit log
async function submitLog() {
    const keperluanInputs = document.getElementsByName('keperluan');
    let keperluan = null;

    for (const input of keperluanInputs) {
        if (input.checked) {
            if (input.value === 'custom') {
                const customInput = document.getElementById('customKeperluan');
                keperluan = customInput.value.trim();
            } else {
                keperluan = input.value;
            }
            break;
        }
    }

    if (!keperluan) {
        alert('Silahkan pilih keperluan');
        return;
    }

    if (keperluan.length > 50) {
        alert('Keperluan maksimal 50 karakter');
        return;
    }

    try {
        const namaPanggilan = currentUser.nama_panggilan || currentUser.nama;

        const logData = {
            uid: currentUser.uid,
            nama: currentUser.nama,
            nama_panggilan: currentUser.nama_panggilan || '',
            role: currentUser.role,
            keperluan: keperluan,
            timestamp: firebase.firestore.FieldValue.serverTimestamp()
        };

        await db.collection('logs').add(logData);
        console.log('Log added successfully');

        await updateLCD("Selamat datang", namaPanggilan);

        showState('success');
        currentUser = null;
        currentCardUID = null;
    } catch (error) {
        console.error('Error adding log:', error);
        alert('Gagal menyimpan log. Silahkan coba lagi.');
    }
}

// Update ESP32 LCD
async function updateLCD(line1, line2) {
    try {
        const response = await fetch('/api/lcd', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: `line1=${encodeURIComponent(line1)}&line2=${encodeURIComponent(line2)}`
        });

        if (response.ok) {
            console.log('LCD updated');
        } else {
            console.error('Failed to update LCD');
        }
    } catch (error) {
        console.error('Error updating LCD:', error);
    }
}

// Event Listeners
document.getElementById('scanBtn')?.addEventListener('click', () => {
    fetch('/api/request', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'type=user'
    }).then(() => {
        showState('scanning');
    }).catch(error => {
        console.error('Error requesting scan:', error);
    });
});

document.getElementById('retryBtn')?.addEventListener('click', () => {
    fetch('/api/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'type=cancel'
    }).catch(() => {});
    showState('initial');
});

document.getElementById('newScanBtn')?.addEventListener('click', () => {
    fetch('/api/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'type=user'
    }).then(() => showState('scanning')).catch(() => {});
});

document.getElementById('cancelBtn')?.addEventListener('click', () => {
    fetch('/api/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'type=cancel'
    }).catch(() => {});
    showState('initial');
    currentUser = null;
    currentCardUID = null;
});

document.getElementById('submitBtn')?.addEventListener('click', submitLog);

document.getElementsByName('keperluan').forEach(input => {
    input.addEventListener('change', (e) => {
        const customInput = document.getElementById('customInput');
        if (e.target.value === 'custom') {
            customInput?.classList.remove('hidden');
        } else {
            customInput?.classList.add('hidden');
        }
    });
});

// Auto-update from Firestore - real-time sync
db.collection('logs').orderBy('timestamp', 'desc').limit(1).onSnapshot((snapshot) => {
    console.log('Logs updated, checking if new entry...');
}, (error) => {
    console.error('Firestore listener error:', error);
});

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    connectEventSource();
    showState('initial');
});
