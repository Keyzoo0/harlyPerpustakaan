// Global State
let users = [];
let logs = [];
let editingUserId = null;
let eventSource = null;

// Charts
let yearChart = null;
let monthChart = null;

// Firebase
let db = null;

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

// Helper Functions
function showSection(sectionId) {
    document.querySelectorAll('.section').forEach(section => {
        section.classList.add('hidden');
    });
    document.getElementById(sectionId)?.classList.remove('hidden');

    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.remove('active', 'bg-gradient-to-r', 'from-primary', 'to-secondary', 'text-white');
        btn.classList.add('text-slate-400', 'hover:bg-slate-700', 'hover:text-white');
    });

    const navUsers = document.getElementById('navUsers');
    const navAnalytics = document.getElementById('navAnalytics');

    if (sectionId === 'usersSection') {
        navUsers?.classList.add('active', 'bg-gradient-to-r', 'from-primary', 'to-secondary', 'text-white');
        navUsers?.classList.remove('text-slate-400', 'hover:bg-slate-700', 'hover:text-white');
    } else {
        navAnalytics?.classList.add('active', 'bg-gradient-to-r', 'from-primary', 'to-secondary', 'text-white');
        navAnalytics?.classList.remove('text-slate-400', 'hover:bg-slate-700', 'hover:text-white');
        loadAnalytics();
    }
}

function openModal(modalId) {
    document.getElementById(modalId)?.classList.remove('hidden');
}

function closeModal(modalId) {
    document.getElementById(modalId)?.classList.add('hidden');
}

function getRoleBadgeClass(role) {
    switch(role) {
        case 'mahasiswa': return 'bg-success/20 text-success';
        case 'dosen': return 'bg-warning/20 text-warning';
        case 'pengunjung': return 'bg-secondary/20 text-secondary';
        default: return 'bg-slate-700 text-slate-300';
    }
}

function showScanState(stateId) {
    document.querySelectorAll('.scan-state').forEach(el => {
        el.classList.add('hidden');
    });
    document.getElementById(stateId)?.classList.remove('hidden');
}

function closeEventSource() {
    if (eventSource) {
        eventSource.close();
        eventSource = null;
    }
}

// Firebase Functions
async function loadUsers() {
    if (!db) return;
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

function setupUsersSync() {
    if (!db) return;
    db.collection('users').onSnapshot((snapshot) => {
        console.log('Users updated from Firestore');
        users = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }));
        renderUsersTable();
    }, (error) => {
        console.error('Users sync error:', error);
    });
}

// Table Rendering
function renderUsersTable() {
    const tbody = document.querySelector('#usersTable tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (users.length === 0) {
        document.getElementById('noUsers')?.classList.remove('hidden');
        document.getElementById('usersTable')?.classList.add('hidden');
        return;
    }

    document.getElementById('noUsers')?.classList.add('hidden');
    document.getElementById('usersTable')?.classList.remove('hidden');

    users.forEach(user => {
        const row = document.createElement('tr');
        row.className = 'border-b border-slate-700/50 hover:bg-slate-700/30 transition-colors';
        const displayName = user.nama_panggilan || user.nama;
        row.innerHTML = `
            <td class="px-6 py-4 text-white font-medium">${displayName}</td>
            <td class="px-6 py-4">
                <span class="px-3 py-1 rounded-full text-xs font-semibold ${getRoleBadgeClass(user.role)}">${user.role}</span>
            </td>
            <td class="px-6 py-4 text-slate-400">${user.no_hp || '-'}</td>
            <td class="px-6 py-4 text-slate-400">${user.alamat || '-'}</td>
            <td class="px-6 py-4">
                <div class="flex gap-2">
                    <button class="info-btn p-2 bg-info/20 text-info rounded-lg hover:bg-info/30 transition-colors" data-id="${user.id}">
                        <i class="fas fa-eye"></i>
                    </button>
                    <button class="edit-btn p-2 bg-warning/20 text-warning rounded-lg hover:bg-warning/30 transition-colors" data-id="${user.id}">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="delete-btn p-2 bg-danger/20 text-danger rounded-lg hover:bg-danger/30 transition-colors" data-id="${user.id}">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(row);
    });

    // Re-attach event listeners
    document.querySelectorAll('.info-btn').forEach(btn => {
        btn.addEventListener('click', () => showUserInfo(btn.dataset.id));
    });
    document.querySelectorAll('.edit-btn').forEach(btn => {
        btn.addEventListener('click', () => editUser(btn.dataset.id));
    });
    document.querySelectorAll('.delete-btn').forEach(btn => {
        btn.addEventListener('click', () => confirmDelete(btn.dataset.id));
    });
}

function showUserInfo(userId) {
    const user = users.find(u => u.id === userId);
    if (!user) return;

    document.getElementById('infoUserUID').textContent = user.uid || '-';
    document.getElementById('infoUserNama').textContent = user.nama || '-';
    document.getElementById('infoUserNickname').textContent = user.nama_panggilan || '-';
    document.getElementById('infoUserRole').textContent = user.role || '-';
    document.getElementById('infoUserPhone').textContent = user.no_hp || '-';
    document.getElementById('infoUserAddress').textContent = user.alamat || '-';

    const mahasiswaFields = document.querySelectorAll('#infoUserModal .mahasiswa-only');
    mahasiswaFields.forEach(el => {
        el.classList.toggle('hidden', user.role !== 'mahasiswa');
    });

    if (user.role === 'mahasiswa') {
        document.getElementById('infoUserNIM').textContent = user.nim || '-';
        document.getElementById('infoUserProdi').textContent = user.prodi || '-';
        document.getElementById('infoUserFakultas').textContent = user.fakultas || '-';
    }

    openModal('infoUserModal');
}

// Scan Functions
async function startAdminScanMode() {
    try {
        console.log('[SCAN] Starting admin scan mode...');

        const response = await fetch('/api/request', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'type=admin'
        });

        if (!response.ok) {
            throw new Error('API request failed: ' + response.status);
        }

        console.log('[SCAN] API request successful');
        showScanState('scanPending');

        // Close existing connection
        closeEventSource();

        // Create new EventSource connection
        console.log('[SCAN] Connecting to EventSource...');
        eventSource = new EventSource('/events');

        eventSource.addEventListener('open', () => {
            console.log('[SCAN] EventSource connected');
        });

        eventSource.addEventListener('message', (event) => {
            console.log('[SCAN] EventSource message:', event.data);
        });

        eventSource.addEventListener('rfid', async (event) => {
            console.log('[SCAN] RFID event received:', event.data);
            try {
                const data = JSON.parse(event.data);

                if (data.uid) {
                    console.log('[SCAN] Admin card detected:', data.uid);
                    closeEventSource();
                    await handleAdminCardScan(data.uid);
                }
            } catch (parseError) {
                console.error('[SCAN] Error parsing RFID data:', parseError);
            }
        });

        eventSource.onerror = (error) => {
            console.error('[SCAN] EventSource error:', error);
            console.log('[SCAN] EventSource readyState:', eventSource.readyState);

            // Try to reconnect if connection lost
            if (eventSource.readyState === EventSource.CLOSED) {
                console.log('[SCAN] Connection closed, attempting to reconnect...');
                closeEventSource();
                // Optional: auto-retry
                setTimeout(() => startAdminScanMode(), 2000);
            }
        };
    } catch (error) {
        console.error('[SCAN] Error starting admin scan mode:', error);
        alert('Gagal memulai mode scan. Pastikan ESP32 terhubung.');
        showScanState('scanPending');
    }
}

async function handleAdminCardScan(uid) {
    if (!db) return;
    try {
        const query = db.collection('users').where('uid', '==', uid);
        const snapshot = await query.get();

        if (snapshot.empty) {
            await registerCard(uid);
        } else {
            showScanState('scanError');
            document.getElementById('duplicateUID').textContent = uid;
        }
    } catch (error) {
        console.error('Error checking card:', error);
        showScanState('scanError');
    }
}

async function registerCard(uid) {
    if (!db) return;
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

// Edit Functions
async function editUser(userId) {
    const user = users.find(u => u.id === userId);
    if (!user) return;

    editingUserId = userId;

    document.getElementById('editUserId').value = user.id;
    document.getElementById('editUserName').value = user.nama || '';
    document.getElementById('editUserNickname').value = user.nama_panggilan || '';
    document.getElementById('editUserPhone').value = user.no_hp || '';
    document.getElementById('editUserRole').value = user.role || '';
    document.getElementById('editUserAddress').value = user.alamat || '';
    document.getElementById('editUserUID').textContent = user.uid || '-';

    const mahasiswaFields = document.getElementById('editMahasiswaFields');
    if (user.role === 'mahasiswa') {
        document.getElementById('editUserNIM').value = user.nim || '';
        document.getElementById('editUserProdi').value = user.prodi || '';
        document.getElementById('editUserFakultas').value = user.fakultas || '';
        if (mahasiswaFields) mahasiswaFields.classList.remove('hidden');
    } else {
        if (mahasiswaFields) mahasiswaFields.classList.add('hidden');
    }

    openModal('editUserModal');
}

// Change Card Functions
async function startAdminChangeCardMode() {
    try {
        console.log('[CHANGE] Starting change card mode...');

        const response = await fetch('/api/request', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'type=admin'
        });

        if (!response.ok) {
            throw new Error('API request failed: ' + response.status);
        }

        console.log('[CHANGE] API request successful');
        showScanState('changePending');

        // Close existing connection
        closeEventSource();

        // Create new EventSource connection
        console.log('[CHANGE] Connecting to EventSource...');
        eventSource = new EventSource('/events');

        eventSource.addEventListener('open', () => {
            console.log('[CHANGE] EventSource connected');
        });

        eventSource.addEventListener('rfid', async (event) => {
            console.log('[CHANGE] RFID event received:', event.data);
            try {
                const data = JSON.parse(event.data);

                if (data.uid) {
                    console.log('[CHANGE] New card detected:', data.uid);
                    closeEventSource();
                    await handleChangeCard(data.uid);
                }
            } catch (parseError) {
                console.error('[CHANGE] Error parsing RFID data:', parseError);
            }
        });

        eventSource.onerror = (error) => {
            console.error('[CHANGE] EventSource error:', error);
            console.log('[CHANGE] EventSource readyState:', eventSource.readyState);

            if (eventSource.readyState === EventSource.CLOSED) {
                console.log('[CHANGE] Connection closed');
                closeEventSource();
            }
        };
    } catch (error) {
        console.error('[CHANGE] Error starting change card mode:', error);
        alert('Gagal memulai mode ganti kartu. Pastikan ESP32 terhubung.');
        showScanState('changePending');
    }
}

async function handleChangeCard(uid) {
    if (!db) return;
    try {
        const query = db.collection('users').where('uid', '==', uid);
        const snapshot = await query.get();

        const isOwnCard = snapshot.docs.some(doc => doc.id === editingUserId);

        if (snapshot.empty || isOwnCard) {
            await db.collection('users').doc(editingUserId).update({ uid });

            showScanState('changeSuccess');
            document.getElementById('newCardUID').textContent = uid;

            await loadUsers();
        } else {
            showScanState('changeError');
        }
    } catch (error) {
        console.error('Error changing card:', error);
        showScanState('changeError');
    }
}

// Delete Functions
function confirmDelete(userId) {
    const user = users.find(u => u.id === userId);
    if (!user) return;

    document.getElementById('deleteUserName').textContent = user.nama;
    window.deleteUserId = userId;

    openModal('deleteModal');
}

// Analytics Functions
async function loadAnalytics() {
    if (!db || typeof Chart === 'undefined') return;

    try {
        const now = new Date();

        const logsSnapshot = await db.collection('logs').get();
        const allLogs = logsSnapshot.docs.map(doc => {
            const data = doc.data();
            data._createdAt = data.timestamp ? data.timestamp.toDate() : new Date();
            return data;
        });

        const totalVisitors = allLogs.length;

        const roleCounts = { mahasiswa: 0, dosen: 0, pengunjung: 0 };
        allLogs.forEach(log => {
            if (log.role === 'mahasiswa') roleCounts.mahasiswa++;
            else if (log.role === 'dosen') roleCounts.dosen++;
            else if (log.role === 'pengunjung') roleCounts.pengunjung++;
        });

        document.getElementById('totalVisitors').textContent = totalVisitors;
        document.getElementById('totalMahasiswa').textContent = roleCounts.mahasiswa;
        document.getElementById('totalDosen').textContent = roleCounts.dosen;
        document.getElementById('totalPengunjung').textContent = roleCounts.pengunjung;

        const yearData = Array(12).fill(0);
        const monthData = Array(31).fill(0);

        allLogs.forEach(log => {
            if (log.timestamp) {
                const date = log.timestamp.toDate();
                yearData[date.getMonth()]++;
                monthData[date.getDate() - 1]++;
            }
        });

        if (yearChart) yearChart.destroy();
        if (monthChart) monthChart.destroy();

        const yearCtx = document.getElementById('yearChart');
        const monthCtx = document.getElementById('monthChart');

        if (yearCtx) {
            yearChart = new Chart(yearCtx, {
                type: 'bar',
                data: {
                    labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
                    datasets: [{
                        label: 'Pengunjung',
                        data: yearData,
                        backgroundColor: 'rgba(251, 191, 36, 0.5)',
                        borderColor: 'rgb(251, 191, 36)',
                        borderWidth: 1
                    }]
                },
                options: {
                    responsive: true,
                    plugins: { legend: { display: false } },
                    scales: {
                        y: { beginAtZero: true, ticks: { color: '#94a3b8' } },
                        x: { ticks: { color: '#94a3b8' } }
                    }
                }
            });
        }

        if (monthCtx) {
            const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
            monthChart = new Chart(monthCtx, {
                type: 'line',
                data: {
                    labels: Array.from({length: daysInMonth},(_, i) => i + 1),
                    datasets: [{
                        label: 'Pengunjung',
                        data: monthData.slice(0, daysInMonth),
                        borderColor: 'rgb(34, 197, 94)',
                        backgroundColor: 'rgba(34, 197, 94, 0.1)',
                        fill: true,
                        tension: 0.4
                    }]
                },
                options: {
                    responsive: true,
                    plugins: { legend: { display: false } },
                    scales: {
                        y: { beginAtZero: true, ticks: { color: '#94a3b8' } },
                        x: { ticks: { color: '#94a3b8' } }
                    }
                }
            });
        }
    } catch (error) {
        console.error('Error loading analytics:', error);
    }
}

function renderLogsTable(logsData) {
    const tbody = document.querySelector('#logsTable tbody');
    if (!tbody) return;

    tbody.innerHTML = '';

    if (logsData.length === 0) {
        document.getElementById('noLogs')?.classList.remove('hidden');
        document.getElementById('logsTable')?.classList.add('hidden');
        return;
    }

    document.getElementById('noLogs')?.classList.add('hidden');
    document.getElementById('logsTable')?.classList.remove('hidden');

    logsData.forEach(log => {
        const row = document.createElement('tr');
        row.className = 'border-b border-slate-700/50 hover:bg-slate-700/30 transition-colors';
        const timestamp = log.timestamp ? log.timestamp.toDate().toLocaleString('id-ID') : '-';

        row.innerHTML = `
            <td class="px-4 py-3 text-slate-300 font-mono text-sm">${log.uid}</td>
            <td class="px-4 py-3 text-white font-medium">${log.nama}</td>
            <td class="px-4 py-3">
                <span class="px-2 py-1 rounded-full text-xs font-semibold ${getRoleBadgeClass(log.role)}">${log.role}</span>
            </td>
            <td class="px-4 py-3 text-slate-400">${log.keperluan}</td>
            <td class="px-4 py-3 text-slate-400 text-sm">${timestamp}</td>
        `;
        tbody.appendChild(row);
    });
}

// Initialize Application
document.addEventListener('DOMContentLoaded', async () => {
    try {
    // Initialize Firebase
    if (typeof firebase !== 'undefined') {
        try {
            // Reuse existing app if already initialized (prevents "app already exists" error)
            if (firebase.apps.length === 0) {
                firebase.initializeApp(firebaseConfig);
            }
            db = firebase.firestore();
        } catch (error) {
            console.error('[INIT] Firebase initialization error:', error);
        }
    } else {
        console.error('[INIT] Firebase SDK not loaded!');
    }

    showSection('usersSection');
    loadUsers();
    setupUsersSync();

    // Navigation
    document.getElementById('navUsers')?.addEventListener('click', () => showSection('usersSection'));
    document.getElementById('navAnalytics')?.addEventListener('click', () => showSection('analyticsSection'));

    // Modal Close Buttons
    document.querySelectorAll('.modal-close').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.target.closest('.modal')?.classList.add('hidden');
        });
    });

    // Add User Button
    const addUserBtn = document.getElementById('addUserBtn');
    const addUserForm = document.getElementById('addUserForm');

    if (addUserBtn) {
        addUserBtn.addEventListener('click', () => {
            if (addUserForm) addUserForm.reset();
            openModal('addUserModal');
        });
    }

    // Add User Form
    if (addUserForm) {
        addUserForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const nama = document.getElementById('newUserName').value;
            const nama_panggilan = document.getElementById('newUserNickname').value.trim();
            const no_hp = document.getElementById('newUserPhone').value;
            const role = document.getElementById('newUserRole').value;
            const alamat = document.getElementById('newUserAddress').value;

            if (nama_panggilan && nama_panggilan.split(/\s+/).length > 1) {
                alert('Nama panggilan maksimal 1 kata (tanpa spasi)');
                return;
            }

            const nim = document.getElementById('newUserNIM')?.value || '';
            const prodi = document.getElementById('newUserProdi')?.value || '';
            const fakultas = document.getElementById('newUserFakultas')?.value || '';

            closeModal('addUserModal');
            openModal('scanCardModal');

            window.newUserData = { nama, nama_panggilan, no_hp, role, alamat, nim, prodi, fakultas };
            await startAdminScanMode();
        });

        const newUserRole = document.getElementById('newUserRole');
        if (newUserRole) {
            newUserRole.addEventListener('change', (e) => {
                const mahasiswaFields = document.getElementById('mahasiswaFields');
                if (mahasiswaFields) {
                    mahasiswaFields.classList.toggle('hidden', e.target.value !== 'mahasiswa');
                }
            });
        }
    }

    // Scan Card Modal Buttons
    document.getElementById('scanAnotherBtn')?.addEventListener('click', startAdminScanMode);
    document.getElementById('scanCancelBtn')?.addEventListener('click', () => {
        closeModal('scanCardModal');
        loadUsers();
    });
    document.getElementById('scanDoneBtn')?.addEventListener('click', () => {
        closeModal('scanCardModal');
        loadUsers();
    });

    // Edit User Form
    const editUserForm = document.getElementById('editUserForm');
    if (editUserForm) {
        editUserForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const nama = document.getElementById('editUserName').value;
            const nama_panggilan = document.getElementById('editUserNickname').value.trim();
            const no_hp = document.getElementById('editUserPhone').value;
            const role = document.getElementById('editUserRole').value;
            const alamat = document.getElementById('editUserAddress').value;

            if (nama_panggilan && nama_panggilan.split(/\s+/).length > 1) {
                alert('Nama panggilan maksimal 1 kata (tanpa spasi)');
                return;
            }

            const nim = document.getElementById('editUserNIM')?.value || '';
            const prodi = document.getElementById('editUserProdi')?.value || '';
            const fakultas = document.getElementById('editUserFakultas')?.value || '';

            try {
                await db.collection('users').doc(editingUserId).update({
                    nama, nama_panggilan, no_hp, role, alamat, nim, prodi, fakultas
                });

                closeModal('editUserModal');
                await loadUsers();
            } catch (error) {
                console.error('Error updating user:', error);
                alert('Gagal mengupdate user');
            }
        });

        const editUserRole = document.getElementById('editUserRole');
        if (editUserRole) {
            editUserRole.addEventListener('change', (e) => {
                const mahasiswaFields = document.getElementById('editMahasiswaFields');
                if (mahasiswaFields) {
                    mahasiswaFields.classList.toggle('hidden', e.target.value !== 'mahasiswa');
                }
            });
        }
    }

    // Change Card Button
    document.getElementById('changeCardBtn')?.addEventListener('click', async () => {
        closeModal('editUserModal');
        openModal('changeCardModal');
        await startAdminChangeCardMode();
    });

    // Change Card Modal Buttons
    document.getElementById('changeRetryBtn')?.addEventListener('click', startAdminChangeCardMode);
    document.getElementById('changeCancelBtn')?.addEventListener('click', () => {
        closeModal('changeCardModal');
        if (editingUserId) editUser(editingUserId);
    });
    document.getElementById('changeDoneBtn')?.addEventListener('click', () => {
        closeModal('changeCardModal');
        if (editingUserId) editUser(editingUserId);
    });

    // Delete Modal Buttons
    document.getElementById('confirmDeleteBtn')?.addEventListener('click', async () => {
        try {
            await db.collection('users').doc(window.deleteUserId).delete();
            closeModal('deleteModal');
            await loadUsers();
        } catch (error) {
            console.error('Error deleting user:', error);
            alert('Gagal menghapus user');
        }
    });

    document.getElementById('cancelDeleteBtn')?.addEventListener('click', () => {
        closeModal('deleteModal');
    });

    // Cancel Edit Button
    document.getElementById('cancelEditBtn')?.addEventListener('click', () => {
        closeModal('editUserModal');
    });

    // Check Logs Button
    document.getElementById('checkLogsBtn')?.addEventListener('click', async () => {
        const dateStart = document.getElementById('dateStart').value;
        const dateEnd = document.getElementById('dateEnd').value;

        if (!dateStart || !dateEnd) {
            alert('Pilih tanggal awal dan akhir');
            return;
        }

        const startDate = new Date(dateStart);
        const endDate = new Date(dateEnd);
        endDate.setHours(23, 59, 59);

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

    console.log('[INIT] All event listeners attached');
    } catch(e) {
        console.error('[INIT] Error:', e);
        alert('Error: ' + e.message);
    }
});
