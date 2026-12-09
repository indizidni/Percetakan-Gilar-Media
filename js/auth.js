/**
 * ============================================
 *  AUTH.JS — Customer Authentication & Account Management
 *  Connected to Node.js Backend & JSON Database (/api/...)
 * ============================================
 */
'use strict';

const Auth = (() => {
    function init() {
        setupAuthForms();
        updateNavbarUserBadge();
    }

    // ─── Register Customer Account (Saved to data/users.json) ───
    async function registerCustomer(formData) {
        try {
            const response = await fetch('/api/register', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(formData)
            });

            const result = await response.json();
            if (result.success && result.user) {
                Security.setActiveSession(result.user);
                updateNavbarUserBadge();
                UI.showToast('Registrasi Berhasil! 🎉', result.message, 'success');
                return { success: true, user: result.user };
            } else {
                UI.showToast('Gagal Daftar', result.message || 'Terjadi kesalahan sistem', 'error');
                return { success: false, message: result.message };
            }
        } catch (err) {
            console.error('Register API Error:', err);
            UI.showToast('Kesalahan Jaringan', 'Tidak dapat terhubung ke server database', 'error');
            return { success: false, message: err.message };
        }
    }

    // ─── Login Customer Account (Verified against data/users.json) ───
    async function loginCustomer(identifier, password) {
        try {
            const response = await fetch('/api/login', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ identifier, password })
            });

            const result = await response.json();
            if (result.success && result.user) {
                Security.setActiveSession(result.user);
                updateNavbarUserBadge();
                UI.showToast('Login Berhasil! 👋', result.message, 'success');
                return { success: true, user: result.user };
            } else {
                UI.showToast('Login Gagal', result.message || 'Username atau password salah', 'error');
                return { success: false, message: result.message };
            }
        } catch (err) {
            console.error('Login API Error:', err);
            UI.showToast('Kesalahan Jaringan', 'Tidak dapat terhubung ke server database', 'error');
            return { success: false, message: err.message };
        }
    }

    // ─── Logout ───
    function logout() {
        Security.clearSession();
        updateNavbarUserBadge();
        UI.showToast('Berhasil Keluar', 'Anda telah keluar dari akun pelanggan', 'info');
    }

    // ─── Update Navbar User Display ───
    function updateNavbarUserBadge() {
        const session = Security.getActiveSession();
        const container = document.getElementById('user-nav-action-area');
        if (!container) return;

        if (session && session.role === Security.ROLES.CUSTOMER) {
            container.innerHTML = `
                <div class="user-profile-chip" style="display:flex; align-items:center; gap:0.6rem; background:var(--bg-card); border:1px solid var(--border-color); padding:0.35rem 0.85rem; border-radius:var(--radius-full);">
                    <div style="width:28px; height:28px; border-radius:50%; background:var(--gradient-primary); color:white; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:0.75rem;">
                        ${(session.name || 'P')[0].toUpperCase()}
                    </div>
                    <div style="line-height:1.2;">
                        <strong style="font-size:0.85rem; display:block;">${Security.sanitizeHTML(session.name)}</strong>
                        <small style="font-size:0.72rem; color:var(--text-tertiary);">${Security.sanitizeHTML(session.phone || 'Pelanggan')}</small>
                    </div>
                    <button type="button" id="btn-delete-my-account" title="Hapus Akun Saya" style="color:var(--text-tertiary); margin-left:0.25rem; font-size:0.82rem; cursor:pointer; padding:2px;">
                        <i class="fas fa-user-times"></i>
                    </button>
                    <button type="button" id="btn-do-logout" title="Keluar Akun" style="color:var(--danger); margin-left:0.15rem; font-size:0.88rem; cursor:pointer; padding:2px;">
                        <i class="fas fa-sign-out-alt"></i>
                    </button>
                </div>
            `;

            const deleteAccBtn = document.getElementById('btn-delete-my-account');
            if (deleteAccBtn) {
                deleteAccBtn.addEventListener('click', async (e) => {
                    e.stopPropagation();
                    if (session.id === 'USR-CUST-DEMO' || session.userId === 'USR-CUST-DEMO') {
                        UI.showToast('Akun Demo', 'Akun pelanggan demo bawaan tidak perlu dihapus — cukup klik tombol Keluar.', 'info');
                        return;
                    }
                    const sure = confirm(
                        `Apakah Anda yakin ingin menghapus akun "${session.name}" secara permanen?\n\n` +
                        `Setelah dihapus, akun ini tidak bisa digunakan login lagi.`
                    );
                    if (!sure) return;

                    const pass = prompt('Masukkan kata sandi akun Anda untuk konfirmasi penghapusan:');
                    if (!pass) return;

                    try {
                        const res = await fetch('/api/users/delete-self', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ userId: session.id || session.userId, password: pass })
                        });
                        const data = await res.json();
                        if (data.success) {
                            Security.clearSession();
                            updateNavbarUserBadge();
                            UI.showToast('Akun Dihapus 🗑️', data.message, 'success');
                        } else {
                            UI.showToast('Gagal Hapus Akun', data.message || 'Kata sandi tidak sesuai', 'error');
                        }
                    } catch (err) {
                        UI.showToast('Kesalahan Jaringan', 'Gagal menghubungi server database', 'error');
                    }
                });
            }

            const logoutBtn = document.getElementById('btn-do-logout');
            if (logoutBtn) {
                logoutBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    logout();
                });
            }
        } else {
            container.innerHTML = `
                <button type="button" class="btn btn-outline btn-sm" id="btn-open-login-modal">
                    <i class="fas fa-user-circle"></i> Masuk / Daftar Akun
                </button>
            `;

            const loginBtn = document.getElementById('btn-open-login-modal');
            if (loginBtn) {
                loginBtn.addEventListener('click', () => {
                    UI.openModal('customer-auth-modal');
                });
            }
        }
    }

    function switchAuthTab(target) {
        document.querySelectorAll('.auth-tab-btn').forEach(b => {
            b.classList.toggle('active', b.getAttribute('data-auth-tab') === target);
        });
        document.querySelectorAll('.auth-pane').forEach(p => {
            p.classList.toggle('active', p.id === `auth-pane-${target}`);
        });
    }

    // ─── Setup Register & Login Forms ───
    function setupAuthForms() {
        // Tab Switcher inside Modal
        document.querySelectorAll('.auth-tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const target = btn.getAttribute('data-auth-tab');
                switchAuthTab(target);
            });
        });

        // Tab Switcher links (e.g. Masuk di sini / Daftar Akun Baru)
        document.querySelectorAll('[data-switch-auth-tab]').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const target = link.getAttribute('data-switch-auth-tab');
                switchAuthTab(target);
            });
        });

        // Register Form
        const regForm = document.getElementById('customer-register-form');
        if (regForm) {
            const regNameInput = document.getElementById('reg-name');
            const regPhoneInput = document.getElementById('reg-phone');
            const regPassInput = document.getElementById('reg-password');
            const regAddrInput = document.getElementById('reg-address');

            const clearFieldError = (inputEl, errorId) => {
                if (inputEl) inputEl.classList.remove('error');
                const errEl = document.getElementById(errorId);
                if (errEl) errEl.textContent = '';
            };

            // Filter input Nomor WhatsApp: hanya izinkan angka (dan tanda + di awal)
            if (regPhoneInput) {
                regPhoneInput.addEventListener('input', () => {
                    let val = regPhoneInput.value;
                    const hasPlus = val.startsWith('+');
                    val = val.replace(/[^0-9]/g, '');
                    regPhoneInput.value = (hasPlus ? '+' : '') + val;
                    clearFieldError(regPhoneInput, 'reg-phone-error');
                });
            }
            if (regNameInput) regNameInput.addEventListener('input', () => clearFieldError(regNameInput, 'reg-name-error'));
            if (regPassInput) regPassInput.addEventListener('input', () => clearFieldError(regPassInput, 'reg-password-error'));
            if (regAddrInput) regAddrInput.addEventListener('input', () => clearFieldError(regAddrInput, 'reg-address-error'));

            regForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const name = regNameInput ? regNameInput.value.trim() : '';
                const phone = regPhoneInput ? regPhoneInput.value.trim() : '';
                const email = document.getElementById('reg-email').value.trim();
                const address = regAddrInput ? regAddrInput.value.trim() : '';
                const password = regPassInput ? regPassInput.value : '';

                let isValid = true;
                let firstErrorMsg = '';

                clearFieldError(regNameInput, 'reg-name-error');
                clearFieldError(regPhoneInput, 'reg-phone-error');
                clearFieldError(regPassInput, 'reg-password-error');
                clearFieldError(regAddrInput, 'reg-address-error');

                if (!name || name.length < 2) {
                    const errEl = document.getElementById('reg-name-error');
                    if (errEl) errEl.textContent = 'Nama lengkap pemesan wajib diisi.';
                    if (regNameInput) regNameInput.classList.add('error');
                    if (!firstErrorMsg) firstErrorMsg = 'Nama lengkap pemesan wajib diisi!';
                    isValid = false;
                }

                if (!phone || !Security.isValidPhone(phone)) {
                    const errEl = document.getElementById('reg-phone-error');
                    const msg = 'Nomor WhatsApp tidak valid! Wajib diawali 08 dan terdiri dari 10–14 angka.';
                    if (errEl) errEl.textContent = msg;
                    if (regPhoneInput) regPhoneInput.classList.add('error');
                    if (!firstErrorMsg) firstErrorMsg = msg;
                    isValid = false;
                }

                if (!password || password.length < 6) {
                    const errEl = document.getElementById('reg-password-error');
                    const msg = 'Kata sandi akun wajib minimal 6 karakter!';
                    if (errEl) errEl.textContent = msg;
                    if (regPassInput) regPassInput.classList.add('error');
                    if (!firstErrorMsg) firstErrorMsg = msg;
                    isValid = false;
                }

                if (!isValid) {
                    UI.showToast('Data Belum Valid', firstErrorMsg, 'warning');
                    return;
                }

                const submitBtn = regForm.querySelector('button[type="submit"]');
                submitBtn.disabled = true;
                submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Menyimpan Akun...';

                const res = await registerCustomer({ name, phone, email, address, password });
                submitBtn.disabled = false;
                submitBtn.innerHTML = '<i class="fas fa-user-plus"></i> Buat Akun & Lanjutkan Belanja';

                if (res.success) {
                    UI.closeModal('customer-auth-modal');
                    regForm.reset();
                    // If there was a pending order action, trigger it
                    if (typeof CustomerModule !== 'undefined' && CustomerModule.pendingProductId) {
                        CustomerModule.openServiceCalculatorModal(CustomerModule.pendingProductId);
                        CustomerModule.pendingProductId = null;
                    }
                }
            });
        }

        // 1-Klik Masuk Akun Pelanggan Demo (Untuk Uji Coba Cepat & Sidang)
        const quickDemoBtn = document.getElementById('btn-quick-customer-demo');
        if (quickDemoBtn) {
            quickDemoBtn.addEventListener('click', () => {
                const demoUser = {
                    id: 'USR-CUST-DEMO',
                    userId: 'USR-CUST-DEMO',
                    role: 'customer',
                    username: 'budi_demo',
                    name: 'Budi Pratama (Demo Pelanggan)',
                    email: 'budi.pratama@gmail.com',
                    phone: '081234567890',
                    address: 'Jl. Merdeka No. 45, Kota Solusindo'
                };
                Security.setActiveSession(demoUser);
                updateNavbarUserBadge();
                UI.closeModal('customer-auth-modal');
                UI.showToast('Login Demo Berhasil ⚡', 'Masuk sebagai Budi Pratama (Akun Demo)', 'success');
                const checkoutBtn = document.getElementById('checkout-btn');
                if (checkoutBtn) checkoutBtn.click();
            });
        }

        // Login Form
        const logForm = document.getElementById('customer-login-form');
        if (logForm) {
            logForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const identifier = document.getElementById('log-identifier').value.trim();
                const password = document.getElementById('log-password').value;

                if (!identifier || !password) {
                    UI.showToast('Peringatan', 'Masukkan nomor WhatsApp/Email dan kata sandi!', 'warning');
                    return;
                }

                const submitBtn = logForm.querySelector('button[type="submit"]');
                submitBtn.disabled = true;
                submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Memverifikasi...';

                const res = await loginCustomer(identifier, password);
                submitBtn.disabled = false;
                submitBtn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Masuk Akun';

                if (res.success) {
                    UI.closeModal('customer-auth-modal');
                    logForm.reset();
                    if (typeof CustomerModule !== 'undefined' && CustomerModule.pendingProductId) {
                        CustomerModule.openServiceCalculatorModal(CustomerModule.pendingProductId);
                        CustomerModule.pendingProductId = null;
                    }
                }
            });
        }

        // Toggle Show/Hide Password (ikon mata 👁️)
        document.querySelectorAll('.btn-toggle-pass').forEach(btn => {
            btn.addEventListener('click', () => {
                const targetId = btn.getAttribute('data-target');
                const input = document.getElementById(targetId);
                const icon = btn.querySelector('i');
                if (!input) return;
                if (input.type === 'password') {
                    input.type = 'text';
                    if (icon) icon.className = 'fas fa-eye-slash';
                } else {
                    input.type = 'password';
                    if (icon) icon.className = 'fas fa-eye';
                }
            });
        });

        // Forgot Password — Step 1: Request 6-Digit Reset Code via Store WhatsApp
        const reqResetWaBtn = document.getElementById('btn-request-reset-wa');
        if (reqResetWaBtn) {
            reqResetWaBtn.addEventListener('click', () => {
                const idInput = document.getElementById('reset-identifier');
                const identifier = idInput ? idInput.value.trim() : '';
                if (!identifier) {
                    UI.showToast('Isi Nomor WA Dulu', 'Masukkan Nomor WhatsApp atau Email akun Anda terlebih dahulu.', 'warning');
                    if (idInput) idInput.focus();
                    return;
                }
                const profile = Security.safeGetStorage('dm_store_profile') || {
                    storeName: 'PERCETAKAN GILAR MEDIA',
                    whatsapp: '0812-3456-7890'
                };
                let storeWa = String(profile.whatsapp || '081234567890').replace(/[^0-9]/g, '');
                if (storeWa.startsWith('0')) storeWa = '62' + storeWa.slice(1);
                const msg = encodeURIComponent(
                    `Halo Admin *${profile.storeName || 'PERCETAKAN GILAR MEDIA'}* 👋\n` +
                    `Saya lupa kata sandi akun pelanggan saya:\n` +
                    `• No. WA / Email : ${identifier}\n\n` +
                    `Mohon bantu buatkan *Kode Reset 6-Digit* dari Master Admin ya. Terima kasih! 🙏`
                );
                window.open(`https://wa.me/${storeWa}?text=${msg}`, '_blank', 'noopener,noreferrer');
            });
        }

        // Forgot Password — Step 2: Confirm Reset with 6-Digit Code
        const resetCodeInput = document.getElementById('reset-code');
        if (resetCodeInput) {
            resetCodeInput.addEventListener('input', () => {
                resetCodeInput.value = resetCodeInput.value.replace(/[^0-9]/g, '').slice(0, 6);
            });
        }

        const forgotForm = document.getElementById('customer-forgot-form');
        if (forgotForm) {
            forgotForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const identifier = (document.getElementById('reset-identifier') || {}).value.trim();
                const resetCode = (document.getElementById('reset-code') || {}).value.trim();
                const newPassword = (document.getElementById('reset-new-password') || {}).value;

                if (!identifier) {
                    UI.showToast('Data Kurang', 'Masukkan Nomor WA atau Email akun terdaftar!', 'warning');
                    return;
                }
                if (!/^\d{6}$/.test(resetCode)) {
                    UI.showToast('Kode Tidak Valid', 'Masukkan Kode Reset 6 angka yang dikirim oleh Admin!', 'warning');
                    return;
                }
                if (!newPassword || newPassword.length < 6) {
                    UI.showToast('Kata Sandi Pendek', 'Kata sandi baru wajib minimal 6 karakter!', 'warning');
                    return;
                }

                const btn = document.getElementById('btn-submit-reset-pass');
                if (btn) {
                    btn.disabled = true;
                    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Memproses Reset...';
                }

                try {
                    const res = await fetch('/api/password-reset/confirm', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ identifier, resetCode, newPassword })
                    });
                    const data = await res.json();
                    if (data.success) {
                        UI.showToast('Kata Sandi Diperbarui! 🔑', data.message, 'success');
                        forgotForm.reset();
                        switchAuthTab('login');
                        const logId = document.getElementById('log-identifier');
                        if (logId) logId.value = identifier;
                    } else {
                        UI.showToast('Reset Gagal', data.message || 'Periksa kembali kode reset Anda', 'error');
                    }
                } catch (err) {
                    UI.showToast('Kesalahan Jaringan', 'Gagal menghubungi server database', 'error');
                } finally {
                    if (btn) {
                        btn.disabled = false;
                        btn.innerHTML = '<i class="fas fa-check-circle"></i> 2. Simpan Kata Sandi Baru';
                    }
                }
            });
        }
    }

    document.addEventListener('DOMContentLoaded', init);

    return Object.freeze({
        init,
        registerCustomer,
        loginCustomer,
        logout,
        updateNavbarUserBadge,
        switchTab: switchAuthTab
    });
})();
