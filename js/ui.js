/**
 * ============================================
 *  UI.JS — Global User Interface Controller
 *  Handles: Dark/Light Mode, Drawer, Modals, Toasts
 * ============================================
 */
'use strict';

const UI = (() => {
    function init() {
        setupThemeToggle();
        setupNavbarScroll();
        setupCartSidebar();
        setupModalClose();
        setupBackToTop();
        setupAuthModalTrigger();
        loadStoreProfile();
    }

    // ─── Dynamic Store Profile (Footer Synced with Master Admin) ───
    function applyStoreProfile(profile) {
        if (!profile) return;
        const setText = (id, value) => {
            const el = document.getElementById(id);
            if (el && value !== undefined && value !== null) {
                el.textContent = value;
            }
        };

        setText('footer-store-name', profile.storeName);
        setText('footer-store-desc', profile.description);
        setText('footer-store-address', profile.address);
        setText('footer-store-whatsapp', profile.whatsapp);
        setText('footer-hours-weekday', profile.hoursWeekday);
        setText('footer-hours-weekend', profile.hoursWeekend);
        setText('footer-online-status', profile.onlineStatus);

        const waLink = document.getElementById('footer-whatsapp-link');
        if (waLink && profile.whatsapp) {
            let cleanWa = String(profile.whatsapp).replace(/[^0-9]/g, '');
            if (cleanWa.startsWith('0')) cleanWa = '62' + cleanWa.slice(1);
            const greet = encodeURIComponent(`Halo ${profile.storeName || 'Percetakan Gilar Media'}, saya ingin konsultasi / memesan cetak digital.`);
            waLink.href = `https://wa.me/${cleanWa}?text=${greet}`;
        }

        const phoneRow = document.getElementById('footer-phone-row');
        if (profile.phone && profile.phone.trim()) {
            setText('footer-store-phone', profile.phone);
            if (phoneRow) phoneRow.style.display = '';
        } else if (phoneRow) {
            phoneRow.style.display = 'none';
        }

        const servicesContainer = document.getElementById('footer-featured-services');
        if (servicesContainer && Array.isArray(profile.featuredServices) && profile.featuredServices.length > 0) {
            servicesContainer.innerHTML = profile.featuredServices
                .map(item => `<span><i class="fas fa-check" style="color:var(--accent-start);"></i> ${Security.sanitizeHTML(item)}</span>`)
                .join('');
        }

        const copyrightEl = document.getElementById('footer-copyright');
        if (copyrightEl && profile.storeName) {
            const year = Security.sanitizeHTML(profile.copyrightYear || '2026');
            const name = Security.sanitizeHTML(profile.storeName);
            const tagline = Security.sanitizeHTML(profile.tagline || 'Solusi Percetakan Digital Modern');
            copyrightEl.innerHTML = `&copy; ${year} <strong>${name}</strong> — ${tagline}.`;
        }
    }

    async function loadStoreProfile() {
        if (!document.getElementById('footer-store-name')) return;
        // Render cached local profile immediately if available, then refresh from server
        const cached = Security.safeGetStorage('dm_store_profile');
        if (cached) applyStoreProfile(cached);

        try {
            const res = await fetch('/api/store-profile');
            const data = await res.json();
            if (data.success && data.profile) {
                Security.safeSetStorage('dm_store_profile', data.profile);
                applyStoreProfile(data.profile);
            }
        } catch (err) {
            console.warn('Load store profile warning:', err.message);
        }
    }

    // ─── Theme Toggle (Dark / Light Mode) ───
    function applyTheme(theme) {
        const activeTheme = theme === 'light' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', activeTheme);
        if (document.body) {
            document.body.classList.toggle('light-mode', activeTheme === 'light');
        }
        const toggle = document.getElementById('theme-toggle');
        if (toggle) {
            const icon = toggle.querySelector('i');
            if (icon) {
                icon.className = activeTheme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
            }
            toggle.setAttribute('title', activeTheme === 'dark' ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap');
            toggle.setAttribute('aria-label', activeTheme === 'dark' ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap');
        }
    }

    function setupThemeToggle() {
        const isStorefront = Boolean(document.getElementById('panel-customer'));
        const storageKey = isStorefront ? 'dm_theme_storefront' : 'dm_theme';
        const saved = Security.safeGetStorage(storageKey);
        const initialTheme = isStorefront
            ? (saved === 'dark' ? 'dark' : 'light')
            : (saved === 'light' ? 'light' : 'dark');
        applyTheme(initialTheme);

        const toggle = document.getElementById('theme-toggle');
        if (!toggle) return;

        toggle.addEventListener('click', () => {
            const current = document.documentElement.getAttribute('data-theme');
            const nextTheme = current === 'light' ? 'dark' : 'light';
            applyTheme(nextTheme);
            Security.safeSetStorage(storageKey, nextTheme);
        });
    }

    // ─── Navbar Scroll Effect ───
    function setupNavbarScroll() {
        const navbar = document.getElementById('navbar');
        if (!navbar) return;

        window.addEventListener('scroll', () => {
            navbar.classList.toggle('scrolled', window.scrollY > 40);
        });
    }

    // ─── Cart Sidebar ───
    function setupCartSidebar() {
        const cartToggle = document.getElementById('cart-toggle');
        const cartClose = document.getElementById('cart-close');
        const cartOverlay = document.getElementById('cart-overlay');

        if (cartToggle) {
            cartToggle.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                openCart();
            });
        }
        if (cartClose) {
            cartClose.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                closeCart();
            });
        }
        if (cartOverlay) {
            cartOverlay.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                closeCart();
            });
        }

        // Global delegation fallback so any cart button or child icon always triggers openCart
        document.addEventListener('click', (e) => {
            const btn = e.target.closest('#cart-toggle, [data-open-cart]');
            if (btn) {
                e.preventDefault();
                e.stopPropagation();
                openCart();
            }
        });
    }

    function openCart() {
        const sidebar = document.getElementById('cart-sidebar');
        const overlay = document.getElementById('cart-overlay');
        if (typeof CustomerModule !== 'undefined') {
            CustomerModule.renderCustomerCartDrawer();
        }
        if (sidebar) sidebar.classList.add('open');
        if (overlay) overlay.classList.add('active');
        document.body.style.overflow = 'hidden';
    }

    function closeCart() {
        const sidebar = document.getElementById('cart-sidebar');
        const overlay = document.getElementById('cart-overlay');
        if (sidebar) sidebar.classList.remove('open');
        if (overlay) overlay.classList.remove('active');
        document.body.style.overflow = '';
    }

    // ─── Modals Management ───
    function openModal(modalId) {
        const modal = document.getElementById(modalId);
        if (!modal) return;
        modal.classList.add('active');
        document.body.style.overflow = 'hidden';
    }

    function closeModal(modalId) {
        const modal = document.getElementById(modalId);
        if (!modal) return;
        modal.classList.remove('active');
        const anyActive = document.querySelector('.modal-overlay.active');
        if (!anyActive) {
            document.body.style.overflow = '';
        }
    }

    function setupModalClose() {
        document.querySelectorAll('.modal-overlay').forEach(overlay => {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) {
                    overlay.classList.remove('active');
                    document.body.style.overflow = '';
                }
            });
        });

        document.querySelectorAll('.modal-close, [data-modal-close]').forEach(btn => {
            btn.addEventListener('click', () => {
                const modal = btn.closest('.modal-overlay');
                if (modal) {
                    modal.classList.remove('active');
                    document.body.style.overflow = '';
                }
            });
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));
                closeCart();
                document.body.style.overflow = '';
            }
        });
    }

    function setupAuthModalTrigger() {
        const btn = document.getElementById('btn-open-login-modal');
        if (btn) {
            btn.addEventListener('click', () => {
                const target = document.getElementById('customer-auth-modal') ? 'customer-auth-modal' : 'auth-modal';
                openModal(target);
            });
        }
    }

    // ─── Back to Top ───
    function setupBackToTop() {
        const btn = document.getElementById('back-to-top');
        if (!btn) return;

        window.addEventListener('scroll', () => {
            btn.classList.toggle('visible', window.scrollY > 400);
        });

        btn.addEventListener('click', () => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    // ─── Toast Notifications ───
    function showToast(title, message, type = 'info') {
        const container = document.getElementById('toast-container');
        if (!container) return;

        const icons = {
            success: 'fas fa-check-circle',
            error: 'fas fa-exclamation-circle',
            warning: 'fas fa-exclamation-triangle',
            info: 'fas fa-info-circle'
        };

        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.innerHTML = `
            <div class="toast-icon"><i class="${icons[type] || icons.info}"></i></div>
            <div class="toast-content">
                <div class="toast-title">${Security.sanitizeHTML(title)}</div>
                <div class="toast-message">${Security.sanitizeHTML(message)}</div>
            </div>
            <button class="toast-close" type="button"><i class="fas fa-times"></i></button>
        `;

        container.appendChild(toast);

        toast.querySelector('.toast-close').addEventListener('click', () => {
            removeToast(toast);
        });

        setTimeout(() => removeToast(toast), 4000);
    }

    function removeToast(toast) {
        if (!toast || !toast.parentElement) return;
        toast.classList.add('removing');
        setTimeout(() => {
            if (toast.parentElement) toast.remove();
        }, 300);
    }

    document.addEventListener('DOMContentLoaded', init);

    return Object.freeze({
        openCart,
        closeCart,
        openModal,
        closeModal,
        showToast
    });
})();
