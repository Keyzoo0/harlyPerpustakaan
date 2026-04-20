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
const auth = firebase.auth();
const db = firebase.firestore();

// State
let currentUser = null;
let users = [];
let logs = [];
let editingUserId = null;
let eventSource = null;

// Charts
let yearChart = null;
let monthChart = null;

// Navigation
function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(screen => {
        screen.classList.remove('active');
    });
    document.getElementById(screenId).classList.add('active');
}

function showSection(sectionId) {
    document.querySelectorAll('.section').forEach(section => {
        section.classList.remove('active');
    });
    document.getElementById(sectionId).classList.add('active');

    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.remove('active');
    });

    if (sectionId === 'usersSection') {
        document.getElementById('navUsers').classList.add('active');
    } else {
        document.getElementById('navAnalytics').classList.add('active');
        loadAnalytics();
    }
}

// Auth
document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;

    try {
        await auth.signInWithEmailAndPassword(email, password);
        showScreen('dashboardScreen');
        loadUsers();
    } catch (error) {
        const errorDiv = document.getElementById('loginError');
        errorDiv.textContent = error.message;
        errorDiv.classList.remove('hidden');
    }
});

document.getElementById('logoutBtn').addEventListener('click', () => {
    auth.signOut();
    showScreen('loginScreen');
    closeEventSource();
});

auth.onAuthStateChanged((user) => {
    if (user) {
        currentUser = user;
        showScreen('dashboardScreen');
        loadUsers();
    } else {
        currentUser = null;
        showScreen('loginScreen');
        closeEventSource();
    }
});

// Navigation
document.getElementById('navUsers').addEventListener('click', () => showSection('usersSection'));
document.getElementById('navAnalytics').addEventListener('click', () => showSection('analyticsSection'));

// Modals
function openModal(modalId) {
    document.getElementById(modalId).classList.remove('hidden');
}

function closeModal(modalId) {
    document.getElementById(modalId).classList.add('hidden');
}

document.querySelectorAll('.modal-close').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.target.closest('.modal').classList.add('hidden');
    });
});

// Load Users
async function loadUsers() {
    try {
        const snapshot = await db.collection('users').get();
        users = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }));
        renderUsersTable();
    } catch (error) {
        console.error('Error loading users:', error);
    }
}

// Render Users Table
function renderUsersTable() {
    const tbody = document.querySelector('#usersTable tbody');
    tbody.innerHTML = '';

    if (users.length === 0) {
        document.getElementById('noUsers').classList.remove('hidden');
        document.getElementById('usersTable').classList.add('hidden');
        return;
    }

    document.getElementById('noUsers').classList.add('hidden');
    document.getElementById('usersTable').classList.remove('hidden');

    users.forEach(user => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${user.uid}</td>
            <td>${user.nama}</td>
            <td>${user.no_hp || '-'}</td>
            <td>${user.alamat || '-'}</td>
            <td><span class="role-badge">${user.role}</span></td>
            <td>
                <button class="action-btn edit-btn" data-id="${user.id}">✏️</button>
                <button class="action-btn delete-btn" data-id="${user.id}">🗑️</button>
            </td>
        `;
        tbody.appendChild(row);
    });

    // Add event listeners
    document.querySelectorAll('.edit-btn').forEach(btn => {
        btn.addEventListener('click', () => editUser(btn.dataset.id));
    });

    document.querySelectorAll('.delete-btn').forEach(btn => {
        btn.addEventListener('click', () => confirmDelete(btn.dataset.id));
    });
}

// Add User
document.getElementById('addUserBtn').addEventListener('click', () => {
    document.getElementById('addUserForm').reset();
    openModal('addUserModal');
});

document.getElementById('addUserForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    const nama = document.getElementById('newUserName').value;
    const no_hp = document.getElementById('newUserPhone').value;
    const role = document.getElementById('newUserRole').value;
    const alamat = document.getElementById('newUserAddress').value;

    closeModal('addUserModal');
    openModal('scanCardModal');

    await startAdminScanMode();

    // Store user data
    window.newUserData = { nama, no_hp, role, alamat };
});

// Admin Scan Mode
async function startAdminScanMode() {
    try {
        await fetch('/api/mode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'mode=admin'
        });

        showScanState('scanPending');

        if (!eventSource) {
            eventSource = new EventSource('/events');
        }

        eventSource.addEventListener('rfid', async (event) => {
            const data = JSON.parse(event.data);

            if (data.mode === 'admin' && data.uid) {
                closeEventSource();
                await handleAdminCardScan(data.uid);
            }
        });

        eventSource.onerror = (error) => {
            console.error('EventSource error:', error);
        };
    } catch (error) {
        console.error('Error starting admin scan mode:', error);
    }
}

function closeEventSource() {
    if (eventSource) {
        eventSource.close();
        eventSource = null;
    }
}

async function handleAdminCardScan(uid) {
    try {
        // Check if card exists
        const query = db.collection('users').where('uid', '==', uid);
        const snapshot = await query.get();

        if (snapshot.empty) {
            // Card not found - register
            await registerCard(uid);
        } else {
            // Card already exists
            showScanState('scanError');
            document.getElementById('duplicateUID').textContent = uid;
        }
    } catch (error) {
        console.error('Error checking card:', error);
        showScanState('scanError');
    }
}

async function registerCard(uid) {
    try {
        const userData = window.newUserData;
        userData.uid = uid;
        userData.created_at = firebase.firestore.FieldValue.serverTimestamp();

        await db.collection('users').add(userData);

        showScanState('scanSuccess');
        document.getElementById('scannedUID').textContent = uid;

        await loadUsers();
    } catch (error) {
        console.error('Error registering card:', error);
        showScanState('scanError');
    }
}

function showScanState(stateId) {
    ['scanPending', 'scanSuccess', 'scanError', 'changePending', 'changeSuccess', 'changeError'].forEach(id => {
        const element = document.getElementById(id);
        if (element) {
            element.classList.remove('active');
        }
    });

    const element = document.getElementById(stateId);
    if (element) {
        element.classList.add('active');
    }
}

// Scan Card Modal Buttons
document.getElementById('scanAnotherBtn').addEventListener('click', startAdminScanMode);
document.getElementById('scanCancelBtn').addEventListener('click', () => {
    closeModal('scanCardModal');
    loadUsers();
});
document.getElementById('scanDoneBtn').addEventListener('click', () => {
    closeModal('scanCardModal');
    loadUsers();
});

// Edit User
async function editUser(userId) {
    const user = users.find(u => u.id === userId);
    if (!user) return;

    editingUserId = userId;

    document.getElementById('editUserId').value = user.id;
    document.getElementById('editUserName').value = user.nama;
    document.getElementById('editUserPhone').value = user.no_hp || '';
    document.getElementById('editUserRole').value = user.role;
    document.getElementById('editUserAddress').value = user.alamat || '';
    document.getElementById('editUserUID').value = user.uid;

    openModal('editUserModal');
}

document.getElementById('editUserForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    const nama = document.getElementById('editUserName').value;
    const no_hp = document.getElementById('editUserPhone').value;
    const role = document.getElementById('editUserRole').value;
    const alamat = document.getElementById('editUserAddress').value;

    try {
        await db.collection('users').doc(editingUserId).update({
            nama,
            no_hp,
            role,
            alamat
        });

        closeModal('editUserModal');
        await loadUsers();
    } catch (error) {
        console.error('Error updating user:', error);
        alert('Gagal mengupdate user');
    }
});

// Change Card
document.getElementById('changeCardBtn').addEventListener('click', async () => {
    closeModal('editUserModal');
    openModal('changeCardModal');

    await startAdminChangeCardMode();
});

async function startAdminChangeCardMode() {
    try {
        await fetch('/api/mode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'mode=admin'
        });

        showScanState('changePending');

        if (!eventSource) {
            eventSource = new EventSource('/events');
        }

        eventSource.addEventListener('rfid', async (event) => {
            const data = JSON.parse(event.data);

            if (data.mode === 'admin' && data.uid) {
                closeEventSource();
                await handleChangeCard(data.uid);
            }
        });

        eventSource.onerror = (error) => {
            console.error('EventSource error:', error);
        };
    } catch (error) {
        console.error('Error starting admin scan mode:', error);
    }
}

async function handleChangeCard(uid) {
    try {
        // Check if card exists (except the one being edited)
        const query = db.collection('users').where('uid', '==', uid);
        const snapshot = await query.get();

        const isOwnCard = snapshot.docs.some(doc => doc.id === editingUserId);

        if (snapshot.empty || isOwnCard) {
            // Card not found or it's the user's own card - update
            await db.collection('users').doc(editingUserId).update({ uid });

            showScanState('changeSuccess');
            document.getElementById('newCardUID').textContent = uid;

            await loadUsers();
        } else {
            // Card already exists
            showScanState('changeError');
        }
    } catch (error) {
        console.error('Error changing card:', error);
        showScanState('changeError');
    }
}

document.getElementById('changeRetryBtn').addEventListener('click', startAdminChangeCardMode);
document.getElementById('changeCancelBtn').addEventListener('click', () => {
    closeModal('changeCardModal');
    editUser(editingUserId);
});
document.getElementById('changeDoneBtn').addEventListener('click', () => {
    closeModal('changeCardModal');
    editUser(editingUserId);
});

// Delete User
function confirmDelete(userId) {
    const user = users.find(u => u.id === userId);
    if (!user) return;

    document.getElementById('deleteUserName').textContent = user.nama;
    window.deleteUserId = userId;

    openModal('deleteModal');
}

document.getElementById('confirmDeleteBtn').addEventListener('click', async () => {
    try {
        await db.collection('users').doc(window.deleteUserId).delete();
        closeModal('deleteModal');
        await loadUsers();
    } catch (error) {
        console.error('Error deleting user:', error);
        alert('Gagal menghapus user');
    }
});

document.getElementById('cancelDeleteBtn').addEventListener('click', () => {
    closeModal('deleteModal');
});

// Analytics
async function loadAnalytics() {
    try {
        // Load logs
        const logsSnapshot = await db.collection('logs')
            .orderBy('timestamp', 'desc')
            .get();

        logs = logsSnapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }));

        // Calculate stats
        const totalVisitors = logs.length;
        const mahasiswaCount = logs.filter(l => l.role === 'mahasiswa').length;
        const dosenCount = logs.filter(l => l.role === 'dosen').length;
        const pengunjungCount = logs.filter(l => l.role === 'pengunjung').length;

        document.getElementById('totalVisitors').textContent = totalVisitors;
        document.getElementById('totalMahasiswa').textContent = mahasiswaCount;
        document.getElementById('totalDosen').textContent = dosenCount;
        document.getElementById('totalPengunjung').textContent = pengunjungCount;

        // Render charts
        renderCharts();
    } catch (error) {
        console.error('Error loading analytics:', error);
    }
}

function renderCharts() {
    // Year chart data (last 12 months)
    const yearData = processChartData('year');
    renderYearChart(yearData);

    // Month chart data (current month by day)
    const monthData = processChartData('month');
    renderMonthChart(monthData);
}

function processChartData(period) {
    const now = new Date();
    const data = [];

    if (period === 'year') {
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

        for (let i = 0; i < 12; i++) {
            const monthDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const monthLogs = logs.filter(log => {
                if (!log.timestamp) return false;
                const logDate = log.timestamp.toDate();
                return logDate.getMonth() === monthDate.getMonth() &&
                       logDate.getFullYear() === monthDate.getFullYear();
            });

            data.unshift({
                label: months[monthDate.getMonth()],
                mahasiswa: monthLogs.filter(l => l.role === 'mahasiswa').length,
                dosen: monthLogs.filter(l => l.role === 'dosen').length,
                pengunjung: monthLogs.filter(l => l.role === 'pengunjung').length,
                total: monthLogs.length
            });
        }
    } else if (period === 'month') {
        const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

        for (let i = 1; i <= daysInMonth; i++) {
            const dayLogs = logs.filter(log => {
                if (!log.timestamp) return false;
                const logDate = log.timestamp.toDate();
                return logDate.getDate() === i &&
                       logDate.getMonth() === now.getMonth() &&
                       logDate.getFullYear() === now.getFullYear();
            });

            data.push({
                label: i.toString(),
                mahasiswa: dayLogs.filter(l => l.role === 'mahasiswa').length,
                dosen: dayLogs.filter(l => l.role === 'dosen').length,
                pengunjung: dayLogs.filter(l => l.role === 'pengunjung').length,
                total: dayLogs.length
            });
        }
    }

    return data;
}

function renderYearChart(data) {
    const ctx = document.getElementById('yearChart').getContext('2d');

    if (yearChart) {
        yearChart.destroy();
    }

    yearChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: data.map(d => d.label),
            datasets: [
                {
                    label: 'Mahasiswa',
                    data: data.map(d => d.mahasiswa),
                    borderColor: '#667eea',
                    backgroundColor: 'rgba(102,126,234,0.1)',
                    fill: true
                },
                {
                    label: 'Dosen',
                    data: data.map(d => d.dosen),
                    borderColor: '#38c172',
                    backgroundColor: 'rgba(56,193,114,0.1)',
                    fill: true
                },
                {
                    label: 'Pengunjung',
                    data: data.map(d => d.pengunjung),
                    borderColor: '#f39c12',
                    backgroundColor: 'rgba(243,156,18,0.1)',
                    fill: true
                }
            ]
        },
        options: {
            responsive: true,
            plugins: {
                legend: {
                    position: 'top'
                }
            },
            scales: {
                y: {
                    beginAtZero: true
                }
            }
        }
    });
}

function renderMonthChart(data) {
    const ctx = document.getElementById('monthChart').getContext('2d');

    if (monthChart) {
        monthChart.destroy();
    }

    monthChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: data.map(d => d.label),
            datasets: [
                {
                    label: 'Mahasiswa',
                    data: data.map(d => d.mahasiswa),
                    backgroundColor: '#667eea'
                },
                {
                    label: 'Dosen',
                    data: data.map(d => d.dosen),
                    backgroundColor: '#38c172'
                },
                {
                    label: 'Pengunjung',
                    data: data.map(d => d.pengunjung),
                    backgroundColor: '#f39c12'
                }
            ]
        },
        options: {
            responsive: true,
            plugins: {
                legend: {
                    position: 'top'
                }
            },
            scales: {
                y: {
                    beginAtZero: true
                }
            }
        }
    });
}

// Check Logs
document.getElementById('checkLogsBtn').addEventListener('click', async () => {
    const dateStart = document.getElementById('dateStart').value;
    const dateEnd = document.getElementById('dateEnd').value;

    if (!dateStart || !dateEnd) {
        alert('Pilih tanggal awal dan akhir');
        return;
    }

    const startDate = new Date(dateStart);
    const endDate = new Date(dateEnd);
    endDate.setHours(23, 59, 59); // Include entire end day

    try {
        const query = db.collection('logs')
            .where('timestamp', '>=', startDate)
            .where('timestamp', '<=', endDate)
            .orderBy('timestamp', 'desc');

        const snapshot = await query.get();

        const filteredLogs = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }));

        renderLogsTable(filteredLogs);
    } catch (error) {
        console.error('Error loading logs:', error);
        alert('Gagal memuat log');
    }
});

function renderLogsTable(logsData) {
    const tbody = document.querySelector('#logsTable tbody');
    tbody.innerHTML = '';

    if (logsData.length === 0) {
        document.getElementById('noLogs').classList.remove('hidden');
        document.getElementById('logsTable').classList.add('hidden');
        return;
    }

    document.getElementById('noLogs').classList.add('hidden');
    document.getElementById('logsTable').classList.remove('hidden');

    logsData.forEach(log => {
        const row = document.createElement('tr');
        const timestamp = log.timestamp ? log.timestamp.toDate().toLocaleString('id-ID') : '-';

        row.innerHTML = `
            <td>${log.uid}</td>
            <td>${log.nama}</td>
            <td>${log.role}</td>
            <td>${log.keperluan}</td>
            <td>${timestamp}</td>
        `;
        tbody.appendChild(row);
    });
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    showScreen('loginScreen');
});
