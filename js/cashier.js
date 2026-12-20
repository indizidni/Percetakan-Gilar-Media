/**
 * ============================================
 *  CASHIER.JS — POV Kasir & Operator Mesin (Digital Media)
 *  Fitur: POS Kasir Toko Offline, Kalkulator Kembalian Tunai,
 *  Cetak Struk Nota Kasir, & Manajemen Antrian Mesin Cetak
 * ============================================
 */
'use strict';

const CashierModule = (() => {
    let posCart = [];
    let cashierProducts = [];
    let cachedCashLedger = {
        initialFloat: 200000,
        logs: []
    };
    let cachedStoreProfile = null;
    let kasirPollIntervalId = null;
    let kasirKnownOrderIds = new Set();
    let kasirNotifInit = false;

    function getActiveStoreProfile() {
        const fallback = {
            storeName: 'PERCETAKAN GILAR MEDIA',
            tagline: 'Solusi Percetakan Digital Modern',
            address: 'Jl. Percetakan Utama No. 88, Jakarta',
            phone: '(021) 555-8899',
            whatsapp: '0812-3456-7890'
        };
        const stored = cachedStoreProfile || Security.safeGetStorage('dm_store_profile') || {};
        return { ...fallback, ...stored };
    }

    async function syncStoreProfile() {
        try {
            const res = await fetch('/api/store-profile');
            const data = await res.json();
            if (data.success && data.profile) {
                cachedStoreProfile = data.profile;
                Security.safeSetStorage('dm_store_profile', data.profile);
            }
        } catch (err) {
            console.warn('Sync store profile warning:', err.message);
        }
    }

    function init() {
        setupPOSEvents();
        setupQueueFilterEvents();
        setupCashManagementEvents();
    }

    async function render() {
        // Enforce RBAC Role Guard
        if (!Security.hasPermission(Security.ROLES.CASHIER) && !Security.hasPermission(Security.ROLES.ADMIN)) {
            UI.showToast('Akses Ditolak', 'Hanya Kasir / Operator yang memiliki akses ke modul ini.', 'error');
            return;
        }

        await syncStoreProfile();
        await syncCashLedger();
        await renderPOSCatalog();
        renderPOSCart();
        await renderJobQueue();
        renderRegisterSummary();
        startKasirLiveNotifications();
    }

    // ─── Notifikasi Otomatis Antrian & Pembayaran Masuk di Kasir (10 detik) ───
    function playKasirChime() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const now = ctx.currentTime;
            [784, 1046.5].forEach((freq, idx) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, now + idx * 0.12);
                gain.gain.setValueAtTime(0.13, now + idx * 0.12);
                gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.32);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now + idx * 0.12);
                osc.stop(now + idx * 0.12 + 0.34);
            });
        } catch (_) {}
    }

    function updateKasirNotifBadge(orders) {
        const list = Array.isArray(orders) ? orders : (Security.safeGetStorage('dm_all_orders') || []);
        const waitingCount = list.filter(o => o.status === 'Antrian Mesin' || o.status === 'Antrian Mesin Cetak' || o.paymentStatus === 'menunggu_verifikasi').length;
        const badge = document.getElementById('kasir-notif-badge');
        if (badge) {
            if (waitingCount > 0) {
                badge.textContent = waitingCount;
                badge.style.display = 'inline-flex';
            } else {
                badge.style.display = 'none';
            }
        }
        return waitingCount;
    }

    function startKasirLiveNotifications() {
        const existing = Security.safeGetStorage('dm_all_orders') || [];
        if (!kasirNotifInit) {
            existing.forEach(o => kasirKnownOrderIds.add(o.id));
            kasirNotifInit = true;
        }
        updateKasirNotifBadge(existing);

        const bellBtn = document.getElementById('btn-kasir-notif');
        if (bellBtn && !bellBtn.dataset.bound) {
            bellBtn.dataset.bound = '1';
            bellBtn.addEventListener('click', () => {
                const queueSec = document.getElementById('production-queue-section');
                if (queueSec) queueSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
        }

        if (kasirPollIntervalId) return;
        kasirPollIntervalId = setInterval(async () => {
            if (document.hidden) return;
            try {
                const res = await fetch('/api/orders');
                const data = await res.json();
                if (!data.success || !Array.isArray(data.orders)) return;

                const newlyArrived = data.orders.filter(o => !kasirKnownOrderIds.has(o.id));
                data.orders.forEach(o => kasirKnownOrderIds.add(o.id));

                Security.safeSetStorage('dm_all_orders', data.orders);
                updateKasirNotifBadge(data.orders);

                if (newlyArrived.length > 0) {
                    playKasirChime();
                    renderJobQueue();
                    renderRegisterSummary();
                    const first = newlyArrived[0];
                    UI.showToast(
                        '🔔 Pesanan Baru Masuk Antrian!',
                        `${first.id} dari ${(first.customer && first.customer.name) || 'Pelanggan'} siap dicek di Antrian Mesin.`,
                        'info'
                    );
                }
            } catch (_) {}
        }, 10000);
    }

    // ─── 1. POS Katalog Cetak Cepat ───
    async function renderPOSCatalog() {
        const grid = document.getElementById('pos-catalog-grid');
        if (!grid) return;

        try {
            const res = await fetch('/api/products');
            const data = await res.json();
            if (data.success && Array.isArray(data.products) && data.products.length > 0) {
                cashierProducts = data.products;
            } else {
                cashierProducts = PrintingProducts.map(p => ({
                    ...p,
                    pricePerUnit: (PrintingPrices[p.id] || {}).pricePerUnit || 20000,
                    unit: (PrintingPrices[p.id] || {}).unit || 'pcs',
                    imageUrl: PrintingImages[p.id] || PrintingImages['default']
                }));
            }
        } catch (err) {
            cashierProducts = PrintingProducts.map(p => ({
                ...p,
                pricePerUnit: (PrintingPrices[p.id] || {}).pricePerUnit || 20000,
                unit: (PrintingPrices[p.id] || {}).unit || 'pcs',
                imageUrl: PrintingImages[p.id] || PrintingImages['default']
            }));
        }

        grid.innerHTML = cashierProducts.map(p => {
            const priceVal = p.pricePerUnit || 0;
            const unitVal = p.unit || 'pcs';
            const img = p.imageUrl || PrintingImages[p.id] || PrintingImages['default'];
            return `
                <div class="pos-item-card" data-id="${p.id}">
                    <img src="${img}" alt="${Security.sanitizeHTML(p.name)}">
                    <div class="pos-item-info">
                        <strong>${Security.sanitizeHTML(p.name)}</strong>
                        <div class="pos-item-price">${formatRupiah(priceVal)} <small>/ ${Security.sanitizeHTML(unitVal)}</small></div>
                    </div>
                    <button type="button" class="btn btn-primary btn-sm btn-pos-add" data-id="${p.id}">
                        <i class="fas fa-plus"></i> Tambah
                    </button>
                </div>
            `;
        }).join('');

        grid.querySelectorAll('.btn-pos-add').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-id');
                addPOSItem(id);
            });
        });
    }

    function addPOSItem(productId) {
        const product = cashierProducts.find(p => p.id === productId) || PrintingProducts.find(p => p.id === productId);
        if (!product) return;

        const pricePerUnit = product.pricePerUnit || (PrintingPrices[productId] || {}).pricePerUnit || 20000;
        const unit = product.unit || (PrintingPrices[productId] || {}).unit || 'pcs';

        let qty = 1;
        let specs = `Standar 1 ${unit}`;
        let subtotal = pricePerUnit;

        if (product.type === 'meteran') {
            const len = prompt('Masukkan Panjang Banner (Meter):', '2');
            const wid = prompt('Masukkan Lebar/Tinggi Banner (Meter):', '1');
            if (!len || !wid) return;
            const area = Math.max(0.5, parseFloat(len) * parseFloat(wid));
            specs = `Ukuran ${len}m × ${wid}m (${area.toFixed(2)} m²) • Sudah Termasuk Finishing (Sepaket)`;
            subtotal = Math.round(area * pricePerUnit);
        }

        posCart.push({
            id: 'POS-' + Date.now().toString(36),
            productId,
            name: product.name,
            specs,
            quantity: qty,
            price: subtotal
        });

        renderPOSCart();
        UI.showToast('Item Ditambahkan', `${product.name} masuk kasir`, 'info');
    }

    function renderPOSCart() {
        const container = document.getElementById('pos-cart-table-body');
        const totalEl = document.getElementById('pos-total-amount');
        if (!container) return;

        if (posCart.length === 0) {
            container.innerHTML = `
                <tr>
                    <td colspan="4" style="text-align:center; padding: 2rem; color: var(--text-tertiary);">
                        Belum ada item cetak dipilih. Klik tombol Tambah pada katalog.
                    </td>
                </tr>
            `;
            if (totalEl) totalEl.textContent = 'Rp 0';
            calculatePOSChange();
            return;
        }

        let total = 0;
        container.innerHTML = posCart.map((item, idx) => {
            total += item.price;
            return `
                <tr>
                    <td>
                        <strong>${Security.sanitizeHTML(item.name)}</strong><br>
                        <small style="color:var(--text-secondary);">${Security.sanitizeHTML(item.specs)}</small>
                    </td>
                    <td>${item.quantity}</td>
                    <td><strong>${formatRupiah(item.price)}</strong></td>
                    <td>
                        <button type="button" class="btn btn-danger btn-sm btn-pos-del" data-index="${idx}">
                            <i class="fas fa-times"></i>
                        </button>
                    </td>
                </tr>
            `;
        }).join('');

        if (totalEl) totalEl.textContent = formatRupiah(total);

        container.querySelectorAll('.btn-pos-del').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.getAttribute('data-index'), 10);
                posCart.splice(idx, 1);
                renderPOSCart();
            });
        });

        calculatePOSChange();
    }

    function getPOSTotal() {
        return posCart.reduce((acc, it) => acc + it.price, 0);
    }

    function calculatePOSChange() {
        const cashInput = document.getElementById('pos-cash-received');
        const changeEl = document.getElementById('pos-cash-change');
        if (!cashInput || !changeEl) return;

        const total = getPOSTotal();
        const received = parseFloat(cashInput.value) || 0;
        const change = received - total;

        if (received >= total && total > 0) {
            changeEl.textContent = formatRupiah(change);
            changeEl.style.color = 'var(--success)';
        } else {
            changeEl.textContent = 'Rp 0';
            changeEl.style.color = 'var(--text-tertiary)';
        }
    }

    function setupPOSEvents() {
        const cashInput = document.getElementById('pos-cash-received');
        if (cashInput) {
            cashInput.addEventListener('input', calculatePOSChange);
        }

        // Quick-Cash Tender Pills
        document.querySelectorAll('.btn-quick-cash').forEach(btn => {
            btn.addEventListener('click', () => {
                const type = btn.getAttribute('data-cash');
                const total = getPOSTotal();
                if (cashInput) {
                    if (type === 'exact') {
                        cashInput.value = total;
                    } else {
                        cashInput.value = parseInt(type, 10);
                    }
                    calculatePOSChange();
                }
            });
        });

        const payBtn = document.getElementById('btn-pos-checkout');
        if (payBtn) {
            payBtn.addEventListener('click', processOfflineOrder);
        }

        const clearBtn = document.getElementById('btn-pos-clear');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                if (posCart.length > 0 && confirm('Kosongkan keranjang kasir?')) {
                    posCart = [];
                    renderPOSCart();
                }
            });
        }

        // Manual Custom Item Form Submit
        const manualForm = document.getElementById('pos-manual-item-form');
        if (manualForm) {
            manualForm.addEventListener('submit', (e) => {
                e.preventDefault();
                const nameInput = document.getElementById('pos-manual-name');
                const specsInput = document.getElementById('pos-manual-specs');
                const priceInput = document.getElementById('pos-manual-price');
                const qtyInput = document.getElementById('pos-manual-qty');

                const name = (nameInput ? nameInput.value : '').trim();
                const specs = (specsInput && specsInput.value ? specsInput.value : 'Custom Order Walk-In').trim();
                const price = parseInt(priceInput ? priceInput.value : 0, 10);
                const qty = parseInt(qtyInput ? qtyInput.value : 1, 10) || 1;

                if (!name || isNaN(price) || price <= 0) {
                    UI.showToast('Peringatan', 'Masukkan nama layanan dan harga satuan yang valid!', 'warning');
                    return;
                }

                posCart.push({
                    id: 'POS-MAN-' + Date.now().toString(36),
                    productId: 'manual-custom',
                    name,
                    specs,
                    quantity: qty,
                    price: price * qty
                });

                renderPOSCart();

                if (nameInput) nameInput.value = '';
                if (specsInput) specsInput.value = '';
                if (priceInput) priceInput.value = '';
                if (qtyInput) qtyInput.value = '1';

                UI.showToast('Item Manual Ditambahkan 🧾', `${name} (${qty}x) masuk ke nota kasir`, 'success');
            });
        }
    }

    // ─── 2. Proses Transaksi Kasir Offline ───
    async function processOfflineOrder() {
        if (posCart.length === 0) {
            UI.showToast('Keranjang Kosong', 'Pilih atau input item cetak terlebih dahulu', 'warning');
            return;
        }

        const customerName = Security.sanitizeInput(document.getElementById('pos-cust-name').value) || 'Pelanggan Walk-In';
        const customerPhone = Security.sanitizeInput(document.getElementById('pos-cust-phone').value) || '-';
        const custAddrInput = document.getElementById('pos-cust-address');
        const customerAddress = Security.sanitizeInput(custAddrInput ? custAddrInput.value : '') || 'Ambil di Toko';
        const paymentRadio = document.querySelector('input[name="pos_payment"]:checked');
        const paymentMethod = paymentRadio ? paymentRadio.value : 'tunai';
        const queueModeRadio = document.querySelector('input[name="pos_queue_mode"]:checked');
        const queueMode = queueModeRadio ? queueModeRadio.value : 'normal';
        const isPriority = queueMode === 'priority';
        const total = getPOSTotal();
        const cashReceived = parseFloat(document.getElementById('pos-cash-received').value) || total;

        if (paymentMethod === 'tunai' && cashReceived < total) {
            UI.showToast('Uang Kurang', 'Nominal uang tunai diterima kurang dari total belanja!', 'error');
            return;
        }

        const transactionId = Security.generateTransactionId('DM-POS');
        const session = Security.getActiveSession() || {};

        const orderRecord = {
            id: transactionId,
            channel: 'offline', // Toko Offline Kasir
            createdAt: new Date().toISOString(),
            cashierName: session.name || session.displayName || session.username || 'Kasir Toko',
            customer: {
                name: customerName,
                phone: customerPhone,
                address: customerAddress
            },
            deliveryMethod: 'Ambil di Toko',
            paymentMethod,
            paymentType: 'full',
            paymentStatus: 'lunas',
            amountPaid: total,
            remainingBalance: 0,
            cashReceived: paymentMethod === 'tunai' ? cashReceived : total,
            change: paymentMethod === 'tunai' ? Math.max(0, cashReceived - total) : 0,
            items: [...posCart],
            total,
            priority: isPriority ? 'priority' : 'normal',
            status: isPriority ? 'Proses Printing' : 'Antrian Mesin'
        };

        // Save order locally and sync to server API (data/orders.json)
        try {
            await fetch('/api/orders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(orderRecord)
            });
        } catch (e) {
            console.warn('Sync POS order to server failed, storing locally:', e);
        }

        const allOrders = Security.safeGetStorage('dm_all_orders') || [];
        allOrders.unshift(orderRecord);
        Security.safeSetStorage('dm_all_orders', allOrders);

        // Security Log
        Security.logAuditEvent('POS_ORDER_CREATED', `Offline transaction ${transactionId} by cashier ${session.username || 'kasir'}`);

        // Print receipt preview
        showThermalReceipt(orderRecord);

        // Reset POS
        posCart = [];
        renderPOSCart();
        renderRegisterSummary();
        const custNameEl = document.getElementById('pos-cust-name');
        const custPhoneEl = document.getElementById('pos-cust-phone');
        const custAddrEl = document.getElementById('pos-cust-address');
        const cashRecEl = document.getElementById('pos-cash-received');
        if (custNameEl) custNameEl.value = '';
        if (custPhoneEl) custPhoneEl.value = '';
        if (custAddrEl) custAddrEl.value = '';
        if (cashRecEl) cashRecEl.value = '';
        const normalModeRadio = document.querySelector('input[name="pos_queue_mode"][value="normal"]');
        if (normalModeRadio) normalModeRadio.checked = true;
        calculatePOSChange();

        // Update Job Queue
        renderJobQueue();
        renderRegisterSummary();

        UI.showToast('Transaksi Sukses!', `Nota ${transactionId} berhasil dicetak`, 'success');
    }

    // ─── 3. Cetak Struk Nota Kasir (Thermal Receipt View 80mm) ───
    function generateBarcodeSVG(code) {
        const safeCode = (code || 'DM-POS-0000').toUpperCase();
        let x = 6;
        let rects = '';
        for (let i = 0; i < safeCode.length; i++) {
            const charCode = safeCode.charCodeAt(i);
            const w1 = ((charCode % 3) * 0.8 + 1.2).toFixed(1);
            const gap1 = (((charCode >> 1) % 2) * 0.8 + 1.0).toFixed(1);
            const w2 = (((charCode >> 2) % 3) * 0.8 + 1.4).toFixed(1);
            const gap2 = (((charCode >> 3) % 2) * 0.8 + 1.1).toFixed(1);

            rects += `<rect x="${x}" y="0" width="${w1}" height="32" fill="#0f172a" />`;
            x += parseFloat(w1) + parseFloat(gap1);
            rects += `<rect x="${x.toFixed(1)}" y="0" width="${w2}" height="32" fill="#0f172a" />`;
            x += parseFloat(w2) + parseFloat(gap2);
        }
        const totalWidth = Math.max(220, Math.ceil(x + 6));
        return `
            <svg class="receipt-barcode-svg" viewBox="0 0 ${totalWidth} 32" width="210" height="30" xmlns="http://www.w3.org/2000/svg">
                ${rects}
            </svg>
        `;
    }

    function showThermalReceipt(order) {
        const modal = document.getElementById('receipt-modal');
        const container = document.getElementById('receipt-print-area');
        if (!modal || !container) return;

        const dateFormatted = new Date(order.createdAt).toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        }) + ', ' + new Date(order.createdAt).toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        }) + ' WIB';

        const subtotal = (order.items || []).reduce((sum, it) => sum + (it.price || 0), 0);
        const customerName = order.customer ? (order.customer.name || 'Pelanggan Walk-In') : 'Pelanggan Walk-In';
        const customerPhone = order.customer && order.customer.phone ? order.customer.phone : '-';
        const customerAddress = order.customer && order.customer.address ? order.customer.address : '-';
        const channelText = order.channel === 'online'
            ? `Toko Online Web (${order.deliveryMethod || 'Ambil di Toko'})`
            : `Outlet Kasir Walk-In (${order.deliveryMethod || 'Ambil di Toko'})`;
        const store = getActiveStoreProfile();
        const barcodeSVG = generateBarcodeSVG(order.id);

        container.innerHTML = `
            <div class="thermal-receipt">
                <!-- Header Kop Nota Kasir (Dinamis dari Pengaturan Profil Toko) -->
                <div class="receipt-header">
                    <div class="receipt-logo-mark">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="6 9 6 2 18 2 18 9"></polyline>
                            <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
                            <rect x="6" y="14" width="12" height="8"></rect>
                        </svg>
                    </div>
                    <div class="receipt-brand-title">${Security.sanitizeHTML(store.storeName)}</div>
                    <div class="receipt-brand-tagline">${Security.sanitizeHTML(store.tagline || 'Solusi Percetakan Digital Modern')}</div>
                    <div class="receipt-store-info">
                        ${Security.sanitizeHTML(store.address)}<br>
                        ${store.phone ? `Telp: ${Security.sanitizeHTML(store.phone)} | ` : ''}WA: ${Security.sanitizeHTML(store.whatsapp)}
                    </div>
                </div>

                <div class="receipt-cut-line">================================================</div>

                <!-- Metadata Transaksi Nota -->
                <div class="receipt-meta-table">
                    <div class="receipt-meta-row">
                        <span>NO. NOTA</span>
                        <strong>${Security.sanitizeHTML(order.id)}</strong>
                    </div>
                    <div class="receipt-meta-row">
                        <span>WAKTU</span>
                        <span>${dateFormatted}</span>
                    </div>
                    <div class="receipt-meta-row">
                        <span>KASIR</span>
                        <span>${Security.sanitizeHTML(order.cashierName || 'Kasir/Operator')}</span>
                    </div>
                    <div class="receipt-meta-row">
                        <span>PELANGGAN</span>
                        <strong>${Security.sanitizeHTML(customerName)}</strong>
                    </div>
                    <div class="receipt-meta-row">
                        <span>NO. WA / KONTAK</span>
                        <span>${Security.sanitizeHTML(customerPhone)}</span>
                    </div>
                    <div class="receipt-meta-row">
                        <span>ALAMAT</span>
                        <span>${Security.sanitizeHTML(customerAddress)}</span>
                    </div>
                    <div class="receipt-meta-row">
                        <span>SALURAN</span>
                        <span>${Security.sanitizeHTML(channelText)}</span>
                    </div>
                    ${order.priority === 'priority' ? `
                        <div class="receipt-meta-row">
                            <span>ANTRIAN</span>
                            <strong style="color:#d97706;">PRIORITAS (LANGSUNG CETAK)</strong>
                        </div>
                    ` : ''}
                </div>

                <div class="receipt-cut-line">------------------------------------------------</div>

                <!-- Rincian Item Pesanan -->
                <div class="receipt-items-container">
                    <div class="receipt-items-head">
                        <span>RINCIAN ITEM & SPESIFIKASI</span>
                        <span>SUBTOTAL</span>
                    </div>
                    ${(order.items || []).map((it, idx) => {
                        const qty = it.quantity || 1;
                        const unitPrice = it.price ? Math.round(it.price / qty) : 0;
                        return `
                            <div class="receipt-item-block">
                                <div class="receipt-item-name">${idx + 1}. ${Security.sanitizeHTML(it.name)}</div>
                                <div class="receipt-item-specs">${Security.sanitizeHTML(it.specs || 'Standar Percetakan')}</div>
                                <div class="receipt-item-price-calc">
                                    <span>${qty} × ${formatRupiah(unitPrice)}</span>
                                    <strong>${formatRupiah(it.price || 0)}</strong>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>

                <div class="receipt-cut-line">================================================</div>

                <!-- Ringkasan Finansial Pembayaran -->
                <div class="receipt-calc-box">
                    <div class="receipt-calc-row">
                        <span>Subtotal Item</span>
                        <span>${formatRupiah(subtotal)}</span>
                    </div>
                    <div class="receipt-calc-row">
                        <span>Diskon / Potongan</span>
                        <span>Rp 0</span>
                    </div>
                    <div class="receipt-calc-row total-highlight">
                        <span>TOTAL TAGIHAN</span>
                        <strong>${formatRupiah(order.total || subtotal)}</strong>
                    </div>
                    <div class="receipt-calc-row">
                        <span>Metode Pembayaran</span>
                        <strong>${(order.paymentMethod || 'tunai').toUpperCase()}</strong>
                    </div>
                    ${(order.remainingBalance && order.remainingBalance > 0) ? `
                        <div class="receipt-calc-row">
                            <span>Uang Muka (DP 50%)</span>
                            <span style="color:#16a34a; font-weight:700;">${formatRupiah(order.amountPaid || Math.round((order.total || subtotal) * 0.5))}</span>
                        </div>
                        <div class="receipt-calc-row" style="color:#dc2626; font-weight:800;">
                            <span>SISA TAGIHAN (BELUM LUNAS)</span>
                            <strong>${formatRupiah(order.remainingBalance)}</strong>
                        </div>
                    ` : `
                        ${order.paymentMethod === 'tunai' ? `
                            <div class="receipt-calc-row">
                                <span>Tunai Diterima</span>
                                <span>${formatRupiah(order.cashReceived || order.total || subtotal)}</span>
                            </div>
                            <div class="receipt-calc-row change-highlight">
                                <span>KEMBALIAN</span>
                                <strong>${formatRupiah(order.change || 0)}</strong>
                            </div>
                        ` : `
                            <div class="receipt-calc-row">
                                <span>Status Bayar</span>
                                <strong style="color:#16a34a;">LUNAS 100%</strong>
                            </div>
                        `}
                    `}
                </div>

                <div class="receipt-cut-line">------------------------------------------------</div>

                <!-- Stempel Status LUNAS / DP -->
                <div class="receipt-stamp-area">
                    ${(order.remainingBalance && order.remainingBalance > 0) ? `
                        <div class="receipt-stamp-badge" style="border-color:#f59e0b; color:#d97706; background:rgba(245,158,11,0.08);">
                            <i class="fas fa-hourglass-half"></i> UANG MUKA (DP 50%)
                        </div>
                    ` : `
                        <div class="receipt-stamp-badge"><i class="fas fa-check-circle"></i> LUNAS / PAID</div>
                    `}
                </div>

                <!-- Barcode SVG -->
                <div class="receipt-barcode-section">
                    ${barcodeSVG}
                    <span class="receipt-barcode-code">* ${Security.sanitizeHTML(order.id)} *</span>
                </div>

                <!-- Ketentuan Pengambilan & Legalitas Percetakan -->
                <div class="receipt-footer-notes">
                    <p><strong>KETENTUAN PENGAMBILAN BARANG:</strong></p>
                    <p>1. Wajib menunjukkan struk nota ini saat serah terima barang.</p>
                    <p>2. Periksa kembali ukuran, warna, dan kualitas hasil cetak.</p>
                    <p>3. Komplain cetak diterima maksimal 1x24 jam sejak barang diambil.</p>
                    <p>4. Pesanan tidak diambil lebih dari 30 hari di luar tanggung jawab toko.</p>
                    <p class="receipt-thankyou">-- TERIMA KASIH ATAS KUNJUNGAN ANDA --</p>
                    <p class="receipt-tag-sub">Bukti transaksi resmi ${Security.sanitizeHTML(store.storeName)} • WA: ${Security.sanitizeHTML(store.whatsapp)}</p>
                </div>
            </div>
        `;

        const printBtn = document.getElementById('btn-do-print-receipt');
        if (printBtn) {
            printBtn.onclick = () => {
                window.print();
            };
        }

        UI.openModal('receipt-modal');
    }

    // ─── 4. Antrian Mesin Cetak (Production Job Queue) ───
    let queueFilter = 'all';

    function setupQueueFilterEvents() {
        document.querySelectorAll('.queue-filter-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.queue-filter-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                queueFilter = btn.getAttribute('data-queue-filter');
                renderJobQueue();
            });
        });
    }

    function renderJobQueue() {
        const list = document.getElementById('job-queue-list');
        if (!list) return;

        const allOrders = Security.safeGetStorage('dm_all_orders') || [];

        let filtered = allOrders;
        if (queueFilter === 'Antrian Mesin') {
            filtered = allOrders.filter(o => o.status === 'Antrian Mesin' || o.status === 'Antrian Mesin Cetak');
        } else if (queueFilter !== 'all') {
            filtered = allOrders.filter(o => o.status === queueFilter);
        }

        // Urutkan: Pesanan Prioritas (yang belum diambil) di atas, diikuti urutan waktu
        filtered = [...filtered].sort((a, b) => {
            const aDone = a.status === 'Selesai (Sudah Diambil)' || a.status === 'Selesai';
            const bDone = b.status === 'Selesai (Sudah Diambil)' || b.status === 'Selesai';
            const aPri = a.priority === 'priority' && !aDone ? 1 : 0;
            const bPri = b.priority === 'priority' && !bDone ? 1 : 0;
            if (aPri !== bPri) return bPri - aPri;
            if (queueFilter === 'Antrian Mesin') {
                return new Date(a.createdAt || 0) - new Date(b.createdAt || 0); // FIFO: paling awal di atas
            }
            return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
        });

        if (filtered.length === 0) {
            list.innerHTML = `
                <div style="grid-column: 1 / -1; text-align: center; padding: 3rem; color: var(--text-tertiary); background: var(--bg-secondary); border: 1px dashed var(--border-color); border-radius: var(--radius-xl);">
                    <i class="fas fa-check-circle" style="font-size: 2.5rem; color: var(--success); margin-bottom: 0.75rem; display:block;"></i>
                    <p style="margin:0; font-weight:600;">Semua antrian cetak pada filter ini telah selesai diproses!</p>
                </div>
            `;
            return;
        }

        list.innerHTML = filtered.map(o => {
            const pStatus = o.paymentStatus || (o.paymentType === 'dp' ? 'dp_dibayar' : (o.channel === 'offline' ? 'lunas' : 'belum_bayar'));
            const total = o.total || 0;
            const amountPaid = o.amountPaid !== undefined ? o.amountPaid : (pStatus === 'dp_dibayar' ? Math.round(total * 0.5) : (pStatus === 'lunas' ? total : 0));
            const remainingBalance = o.remainingBalance !== undefined ? o.remainingBalance : (total - amountPaid);

            let payBadgeHtml = '';
            if (pStatus === 'lunas') {
                payBadgeHtml = '<span class="badge badge-success" style="font-size:0.74rem;"><i class="fas fa-check-circle"></i> LUNAS</span>';
            } else if (pStatus === 'dp_dibayar') {
                payBadgeHtml = `<span class="badge" style="background:rgba(217,119,6,0.14); color:#b45309; border:1px solid rgba(217,119,6,0.45); font-size:0.74rem;"><i class="fas fa-hourglass-half"></i> Sisa DP: ${formatRupiah(remainingBalance)}</span>`;
            } else if (pStatus === 'menunggu_verifikasi') {
                payBadgeHtml = '<span class="badge" style="background:rgba(217,119,6,0.16); color:#b45309; border:1px solid rgba(217,119,6,0.5); font-size:0.74rem;"><i class="fas fa-clock fa-spin"></i> Bukti Menunggu ACC</span>';
            } else {
                payBadgeHtml = '<span class="badge" style="background:rgba(220,38,38,0.12); color:#b91c1c; border:1px solid rgba(220,38,38,0.38); font-size:0.74rem;"><i class="fas fa-times-circle"></i> Belum Bayar</span>';
            }

            const isPickedUp = o.status === 'Selesai (Sudah Diambil)' || o.status === 'Selesai';
            const isReadyForPickup = o.status === 'Siap Diambil / Dikirim';
            const pickedUpTimeText = o.pickedUpAt
                ? new Date(o.pickedUpAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
                : '';

            // Format nomor WhatsApp pelanggan untuk notifikasi otomatis
            const rawCustPhone = (o.customer && o.customer.phone) ? String(o.customer.phone) : '';
            let cleanCustWa = rawCustPhone.replace(/[^0-9]/g, '');
            if (cleanCustWa.startsWith('0')) cleanCustWa = '62' + cleanCustWa.slice(1);
            const hasValidCustWa = cleanCustWa.length >= 10;
            const storeInfo = getActiveStoreProfile();
            const itemsSummaryWa = (o.items || []).map(it => `- ${it.name}${it.specs ? ` (${it.specs})` : ''}`).join('\n');
            const payNoteWa = remainingBalance > 0
                ? `Sisa pelunasan DP: *${formatRupiah(remainingBalance)}* (dibayar saat pengambilan)`
                : `Status Pembayaran: *LUNAS (100%)*`;
            const waNotifyUrl = hasValidCustWa
                ? `https://wa.me/${cleanCustWa}?text=${encodeURIComponent(
                    `Halo Kak *${(o.customer && o.customer.name) || 'Pelanggan'}* 👋\n` +
                    `Kabar baik! Pesanan cetak Anda di *${storeInfo.storeName}* sudah *SIAP DIAMBIL* 🎉\n\n` +
                    `• No. Nota : *${o.id}*\n` +
                    `• Rincian :\n${itemsSummaryWa}\n` +
                    `• ${payNoteWa}\n` +
                    `• Alamat Toko : ${storeInfo.address}\n\n` +
                    `Silakan datang ke workshop kami dengan menunjukkan No. Nota di atas. Terima kasih! 🙏`
                )}`
                : '';

            return `
            <div class="queue-card ${o.channel === 'online' ? 'channel-online' : 'channel-offline'} ${isPickedUp ? 'is-picked-up' : ''}">
                <div class="queue-header">
                    <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
                        <span class="badge ${o.channel === 'online' ? 'badge-new' : 'badge-hot'}">
                            ${o.channel === 'online' ? '<i class="fas fa-globe"></i> ONLINE WEB' : '<i class="fas fa-store"></i> TOKO OFFLINE'}
                        </span>
                        ${o.priority === 'priority' ? '<span class="badge badge-priority"><i class="fas fa-bolt"></i> PRIORITAS</span>' : ''}
                        <strong class="queue-id">${o.id}</strong>
                        ${payBadgeHtml}
                    </div>
                    <span class="queue-status-badge badge-status-${slugify(o.status)}">${o.status}</span>
                </div>

                <div class="queue-body">
                    <p><strong>Pelanggan:</strong> ${Security.sanitizeHTML(o.customer.name)} (${hasValidCustWa ? `<a href="https://wa.me/${cleanCustWa}?text=${encodeURIComponent(`Halo Kak ${(o.customer && o.customer.name) || ''}, kami dari ${storeInfo.storeName} terkait pesanan ${o.id}.`)}" target="_blank" rel="noopener noreferrer" style="color:#25D366; font-weight:700; text-decoration:none;"><i class="fab fa-whatsapp"></i> ${Security.sanitizeHTML(o.customer.phone)}</a>` : Security.sanitizeHTML(o.customer.phone || '-')})</p>
                    ${o.customer && o.customer.address ? `<p style="font-size:0.8rem; color:var(--text-tertiary);"><i class="fas fa-map-marker-alt" style="color:var(--accent-start); margin-right:4px;"></i> ${Security.sanitizeHTML(o.customer.address)}</p>` : ''}
                    <div class="queue-items-box">
                        <strong>Rincian Cetak:</strong>
                        <ul>
                            ${o.items.map((it, idx) => `
                                <li>
                                    ${Security.sanitizeHTML(it.name)} — <em>${Security.sanitizeHTML(it.specs || '-')}</em>
                                    ${it.fileName ? `<span style="color:var(--accent-start); font-weight:600;"> [File: ${Security.sanitizeHTML(it.fileName)}]</span>` : ''}
                                    ${it.fileData ? `
                                        <span style="display:inline-flex; gap:0.35rem; margin-left:0.35rem; vertical-align:middle;">
                                            <button type="button" class="btn btn-outline btn-sm btn-cashier-view-item-file" data-order-id="${o.id}" data-item-idx="${idx}" style="font-size:0.7rem; padding:1px 6px;"><i class="fas fa-eye"></i> Lihat</button>
                                            <button type="button" class="btn btn-outline btn-sm btn-cashier-dl-item-file" data-order-id="${o.id}" data-item-idx="${idx}" style="font-size:0.7rem; padding:1px 6px; color:var(--success); border-color:rgba(16,185,129,0.45);"><i class="fas fa-download"></i> Unduh</button>
                                        </span>
                                    ` : ''}
                                </li>
                            `).join('')}
                        </ul>
                    </div>
                </div>

                <div class="queue-actions">
                    <small style="color:var(--text-tertiary);"><i class="fas fa-clock"></i> ${new Date(o.createdAt).toLocaleTimeString('id-ID')}</small>
                    <div class="queue-action-buttons">
                        <button type="button" class="btn btn-outline btn-sm btn-reprint-receipt" data-id="${o.id}" title="Cetak Ulang Struk Kasir">
                            <i class="fas fa-receipt"></i> Struk
                        </button>
                        ${remainingBalance > 0 ? `
                            <button type="button" class="btn btn-warning btn-sm btn-cashier-settle-dp" data-id="${o.id}" data-rem="${remainingBalance}" title="Pelunasan Piutang DP Pelanggan Walk-In" style="font-weight:800; font-size:0.76rem;">
                                <i class="fas fa-coins"></i> Lunasi DP (${formatRupiah(remainingBalance)})
                            </button>
                        ` : ''}
                        ${(o.paymentProof && o.paymentProof.image) ? `
                            <button type="button" class="btn btn-outline btn-sm btn-cashier-view-proof" data-id="${o.id}" title="Lihat Struk Transfer Pelanggan" style="font-size:0.74rem;">
                                <i class="fas fa-image"></i> Struk Transfer
                            </button>
                        ` : ''}
                        ${isPickedUp ? `
                            <span class="queue-picked-pill">
                                <i class="fas fa-check-double"></i> Sudah Diambil${pickedUpTimeText ? ` • ${pickedUpTimeText}` : ''}
                            </span>
                        ` : isReadyForPickup ? `
                            ${hasValidCustWa ? `
                                <a href="${waNotifyUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-sm" title="Buka WhatsApp dengan pesan siap kirim bahwa pesanan sudah selesai" style="background:linear-gradient(135deg,#25D366,#128C7E); color:#ffffff; border:none; font-weight:800;">
                                    <i class="fab fa-whatsapp"></i> Kabari WA
                                </a>
                            ` : ''}
                            <button type="button" class="btn btn-success btn-sm btn-mark-picked-up" data-id="${o.id}" data-rem="${remainingBalance}" title="1-Klik konfirmasi pesanan sudah diserahkan ke pelanggan">
                                <i class="fas fa-handshake"></i> Tandai Sudah Diambil
                            </button>
                        ` : `
                            ${o.status !== 'Proses Printing' ? `
                                <button type="button" class="btn btn-outline btn-sm btn-update-status" data-id="${o.id}" data-next="Proses Printing">
                                    <i class="fas fa-play"></i> Mulai Cetak
                                </button>
                            ` : ''}
                            ${o.status !== 'Finishing & QC' ? `
                                <button type="button" class="btn btn-outline btn-sm btn-update-status" data-id="${o.id}" data-next="Finishing & QC">
                                    <i class="fas fa-cut"></i> Masuk Finishing
                                </button>
                            ` : ''}
                            <button type="button" class="btn btn-success btn-sm btn-update-status" data-id="${o.id}" data-next="Siap Diambil / Dikirim">
                                <i class="fas fa-check"></i> Selesai & Siap Ambil
                            </button>
                        `}
                    </div>
                </div>
            </div>
            `;
        }).join('');

        list.querySelectorAll('.btn-reprint-receipt').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-id');
                const allOrders = Security.safeGetStorage('dm_all_orders') || [];
                const order = allOrders.find(o => o.id === id);
                if (order) {
                    showThermalReceipt(order);
                }
            });
        });

        list.querySelectorAll('.btn-cashier-settle-dp').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = btn.getAttribute('data-id');
                const rem = Number(btn.getAttribute('data-rem') || 0);

                const choice = confirm(
                    `Pelunasan Sisa DP untuk Pesanan ${id}\n` +
                    `Sisa Tagihan: ${formatRupiah(rem)}\n\n` +
                    `Klik [OK] jika pelanggan membayar TUNAI (Uang masuk laci kasir).\n` +
                    `Klik [Cancel] untuk membatalkan.`
                );

                if (!choice) return;

                btn.disabled = true;
                btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Memproses...';

                try {
                    const res = await fetch('/api/orders/settle-payment', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            orderId: id,
                            paymentMethod: 'tunai',
                            cashierName: 'Rian (Kasir/Operator)'
                        })
                    });
                    const data = await res.json();

                    if (data.success) {
                        UI.showToast('Pelunasan Berhasil! 💵', data.message || `Pesanan ${id} telah LUNAS! Uang masuk kas laci.`, 'success');

                        await syncCashLedger();
                        const ordRes = await fetch('/api/orders');
                        const ordData = await ordRes.json();
                        if (ordData.success && Array.isArray(ordData.orders)) {
                            Security.safeSetStorage('dm_all_orders', ordData.orders);
                        }

                        renderJobQueue();
                        renderRegisterSummary();

                        if (data.order) {
                            showThermalReceipt(data.order);
                        }
                    } else {
                        UI.showToast('Gagal Pelunasan', data.message, 'error');
                        btn.disabled = false;
                        btn.innerHTML = `<i class="fas fa-coins"></i> Lunasi DP (${formatRupiah(rem)})`;
                    }
                } catch (err) {
                    console.error('Cashier settle error:', err);
                    UI.showToast('Kesalahan Jaringan', err.message, 'error');
                    btn.disabled = false;
                }
            });
        });

        function handleCashierItemFileAction(orderId, itemIdx, forceDownload) {
            const allOrders = Security.safeGetStorage('dm_all_orders') || [];
            const order = allOrders.find(o => o.id === orderId);
            const item = order && order.items ? order.items[itemIdx] : null;
            if (!item || !item.fileData || typeof item.fileData !== 'string' || !item.fileData.startsWith('data:')) {
                UI.showToast('Berkas Tidak Tersedia', 'File desain belum dilampirkan atau hanya berupa nama file.', 'warning');
                return;
            }
            try {
                const parts = item.fileData.split(',');
                const mimeMatch = parts[0].match(/:(.*?);/);
                const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
                const bstr = atob(parts[1]);
                const u8 = new Uint8Array(bstr.length);
                for (let i = 0; i < bstr.length; i++) u8[i] = bstr.charCodeAt(i);
                const blobUrl = URL.createObjectURL(new Blob([u8], { type: mime }));
                if (!forceDownload && (mime.startsWith('image/') || mime === 'application/pdf')) {
                    window.open(blobUrl, '_blank', 'noopener,noreferrer');
                } else {
                    const a = document.createElement('a');
                    a.href = blobUrl;
                    a.download = item.fileName || `desain-${orderId}`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                }
            } catch (e) {
                UI.showToast('Gagal Membuka File', e.message, 'error');
            }
        }

        list.querySelectorAll('.btn-cashier-view-item-file').forEach(btn => {
            btn.addEventListener('click', () => {
                handleCashierItemFileAction(btn.getAttribute('data-order-id'), parseInt(btn.getAttribute('data-item-idx'), 10), false);
            });
        });

        list.querySelectorAll('.btn-cashier-dl-item-file').forEach(btn => {
            btn.addEventListener('click', () => {
                handleCashierItemFileAction(btn.getAttribute('data-order-id'), parseInt(btn.getAttribute('data-item-idx'), 10), true);
            });
        });

        list.querySelectorAll('.btn-cashier-view-proof').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-id');
                const allOrders = Security.safeGetStorage('dm_all_orders') || [];
                const order = allOrders.find(o => o.id === id);
                if (order && order.paymentProof && order.paymentProof.image) {
                    const win = window.open('');
                    win.document.write(`<img src="${order.paymentProof.image}" style="max-width:100%; height:auto;" alt="Struk Transfer">`);
                }
            });
        });

        list.querySelectorAll('.btn-update-status').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-id');
                const nextStatus = btn.getAttribute('data-next');
                updateOrderStatus(id, nextStatus);
            });
        });

        list.querySelectorAll('.btn-mark-picked-up').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-id');
                const rem = Number(btn.getAttribute('data-rem') || 0);
                if (rem > 0) {
                    UI.showToast(
                        'Belum Lunas! ⚠️',
                        `Pesanan ${id} masih memiliki sisa tagihan ${formatRupiah(rem)}. Harap klik tombol "Lunasi DP" terlebih dahulu sebelum diserahkan ke pelanggan.`,
                        'warning'
                    );
                    return;
                }
                updateOrderStatus(id, 'Selesai (Sudah Diambil)');
            });
        });
    }

    async function updateOrderStatus(orderId, newStatus) {
        const allOrders = Security.safeGetStorage('dm_all_orders') || [];
        const order = allOrders.find(o => o.id === orderId);
        const session = Security.getActiveSession() || {};

        if (order) {
            order.status = newStatus;
            if (newStatus === 'Selesai (Sudah Diambil)') {
                order.pickedUpAt = new Date().toISOString();
                order.pickedUpBy = session.name || 'Kasir';
            }
            Security.safeSetStorage('dm_all_orders', allOrders);
            Security.logAuditEvent('ORDER_STATUS_UPDATED', `Order ${orderId} moved to status '${newStatus}'`);
            renderJobQueue();
        }

        try {
            const res = await fetch('/api/orders/update-status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    orderId,
                    newStatus,
                    operator: session.name || 'Rian (Kasir/Operator)'
                })
            });
            const data = await res.json();
            if (data.success && data.order) {
                const idx = allOrders.findIndex(o => o.id === orderId);
                if (idx !== -1) {
                    allOrders[idx] = data.order;
                    Security.safeSetStorage('dm_all_orders', allOrders);
                    renderJobQueue();
                }
            }
        } catch (err) {
            console.warn('Update status API warning:', err.message);
        }

        if (newStatus === 'Selesai (Sudah Diambil)') {
            UI.showToast('Serah Terima Selesai! ✅', `Pesanan ${orderId} ditandai sudah diambil pelanggan.`, 'success');
        } else {
            UI.showToast('Status Diperbarui', `${orderId} kini berstatus: ${newStatus}`, 'success');
        }
    }

    // ─── 5. Sinkronisasi & Manajemen Kas Laci (Modal Pemilik & Petty Cash) ───
    async function syncCashLedger() {
        try {
            const res = await fetch('/api/cash-ledger');
            const data = await res.json();
            if (data.success) {
                cachedCashLedger = {
                    initialFloat: data.initialFloat !== undefined ? data.initialFloat : 200000,
                    lastUpdated: data.lastUpdated,
                    updatedBy: data.updatedBy,
                    logs: Array.isArray(data.logs) ? data.logs : []
                };
                Security.safeSetStorage('dm_cash_ledger', cachedCashLedger);
            }
        } catch (err) {
            console.warn('Sync cash ledger warning, using local cache:', err.message);
            const local = Security.safeGetStorage('dm_cash_ledger');
            if (local) cachedCashLedger = local;
        }
    }

    function renderRegisterSummary() {
        const allOrders = Security.safeGetStorage('dm_all_orders') || [];
        const offlineOrders = allOrders.filter(o => o.channel === 'offline');

        const totalOfflineSales = offlineOrders.reduce((sum, o) => sum + (o.total || 0), 0);
        const cashSales = offlineOrders.filter(o => o.paymentMethod === 'tunai').reduce((sum, o) => sum + (o.amountPaid || o.total || 0), 0);
        const qrisCount = offlineOrders.filter(o => o.paymentMethod === 'qris').length;

        const initialFloat = cachedCashLedger.initialFloat !== undefined ? cachedCashLedger.initialFloat : 200000;
        const logs = cachedCashLedger.logs || [];
        const cashInManual = logs.filter(l => l.type === 'in').reduce((sum, l) => sum + (l.amount || 0), 0);
        const cashOutManual = logs.filter(l => l.type === 'out').reduce((sum, l) => sum + (l.amount || 0), 0);
        const netManual = cashInManual - cashOutManual;

        // Total Uang Fisik yang Wajib Ada di Laci
        const totalCashInDrawer = initialFloat + cashSales + cashInManual - cashOutManual;

        setElText('reg-initial-float', formatRupiah(initialFloat));
        setElText('reg-offline-sales', formatRupiah(totalOfflineSales));
        setElText('reg-trans-count', `${offlineOrders.length} Nota (${qrisCount} QRIS)`);
        setElText('reg-net-manual', (netManual >= 0 ? '+' : '') + formatRupiah(netManual));
        setElText('reg-manual-sub', `+${formatRupiah(cashInManual)} / -${formatRupiah(cashOutManual)}`);
        setElText('reg-cash-drawer', formatRupiah(totalCashInDrawer));
    }

    function setElText(id, text) {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
    }

    function setupCashManagementEvents() {
        // 1. Open Modals
        const btnIn = document.getElementById('btn-open-cash-in');
        if (btnIn) {
            btnIn.addEventListener('click', () => {
                const amtInput = document.getElementById('input-cash-in-amount');
                if (amtInput) amtInput.value = '';
                const notesInput = document.getElementById('input-cash-in-notes');
                if (notesInput) notesInput.value = '';
                UI.openModal('modal-cash-in');
            });
        }

        const btnOut = document.getElementById('btn-open-cash-out');
        if (btnOut) {
            btnOut.addEventListener('click', () => {
                const amtInput = document.getElementById('input-cash-out-amount');
                if (amtInput) amtInput.value = '';
                const notesInput = document.getElementById('input-cash-out-notes');
                if (notesInput) notesInput.value = '';
                UI.openModal('modal-cash-out');
            });
        }

        const btnHist = document.getElementById('btn-open-cash-history');
        if (btnHist) {
            btnHist.addEventListener('click', () => {
                renderCashHistoryModal();
                UI.openModal('modal-cash-history');
            });
        }

        const btnRecap = document.getElementById('btn-open-cashier-recap');
        if (btnRecap) {
            btnRecap.addEventListener('click', async () => {
                await syncCashLedger();
                try {
                    const ordRes = await fetch('/api/orders');
                    const ordData = await ordRes.json();
                    if (ordData.success && Array.isArray(ordData.orders)) {
                        Security.safeSetStorage('dm_all_orders', ordData.orders);
                    }
                } catch (_) {}
                renderCashierRecapModal();
                UI.openModal('modal-cashier-recap');
            });
        }

        const recapPeriodEl = document.getElementById('recap-period-filter');
        const recapChannelEl = document.getElementById('recap-channel-filter');
        if (recapPeriodEl) recapPeriodEl.addEventListener('change', renderCashierRecapModal);
        if (recapChannelEl) recapChannelEl.addEventListener('change', renderCashierRecapModal);

        const btnExportExcel = document.getElementById('btn-export-cashier-excel');
        if (btnExportExcel) {
            btnExportExcel.addEventListener('click', exportCashierRecapExcel);
        }

        const btnExportCsv = document.getElementById('btn-export-cashier-csv');
        if (btnExportCsv) {
            btnExportCsv.addEventListener('click', exportCashierRecapCSV);
        }

        const btnPrintRecap = document.getElementById('btn-print-cashier-recap');
        if (btnPrintRecap) {
            btnPrintRecap.addEventListener('click', printCashierRecapReport);
        }

        // 2. Quick tender pills for Modal In
        document.querySelectorAll('.btn-quick-cash-in').forEach(btn => {
            btn.addEventListener('click', () => {
                const amt = btn.getAttribute('data-amt');
                const input = document.getElementById('input-cash-in-amount');
                if (input) input.value = amt;
            });
        });

        // 3. Quick tender pills for Modal Out
        document.querySelectorAll('.btn-quick-cash-out').forEach(btn => {
            btn.addEventListener('click', () => {
                const amt = btn.getAttribute('data-amt');
                const input = document.getElementById('input-cash-out-amount');
                if (input) input.value = amt;
            });
        });

        // 4. Form Submit Kas Masuk
        const formIn = document.getElementById('form-cash-in');
        if (formIn) {
            formIn.addEventListener('submit', async (e) => {
                e.preventDefault();
                const amount = parseInt(document.getElementById('input-cash-in-amount').value, 10);
                const category = document.getElementById('select-cash-in-category').value;
                const notes = document.getElementById('input-cash-in-notes').value.trim();

                if (!amount || amount <= 0) {
                    UI.showToast('Nominal Salah', 'Masukkan nominal kas masuk yang valid.', 'error');
                    return;
                }

                const session = Security.getActiveSession() || {};
                const operator = session.name || session.username || 'Kasir Toko';

                try {
                    const res = await fetch('/api/cash-ledger/entry', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ type: 'in', category, amount, notes, operator })
                    });
                    const data = await res.json();
                    if (data.success) {
                        cachedCashLedger = {
                            initialFloat: data.initialFloat,
                            logs: data.logs || []
                        };
                        Security.safeSetStorage('dm_cash_ledger', cachedCashLedger);
                        Security.logAuditEvent('CASH_IN_RECORDED', `Kas masuk Rp ${amount} (${category}) dicatat oleh ${operator}`);
                        UI.closeModal('modal-cash-in');
                        UI.showToast('Kas Masuk Berhasil', `+${formatRupiah(amount)} ditambahkan ke laci kasir`, 'success');
                        renderRegisterSummary();
                    } else {
                        UI.showToast('Gagal Simpan', data.message || 'Terjadi kesalahan sistem', 'error');
                    }
                } catch (err) {
                    // Local fallback
                    const newEntry = {
                        id: 'CASH-' + Date.now().toString(36).toUpperCase(),
                        timestamp: new Date().toISOString(),
                        type: 'in',
                        category,
                        amount,
                        operator,
                        notes
                    };
                    if (!cachedCashLedger.logs) cachedCashLedger.logs = [];
                    cachedCashLedger.logs.unshift(newEntry);
                    Security.safeSetStorage('dm_cash_ledger', cachedCashLedger);
                    UI.closeModal('modal-cash-in');
                    UI.showToast('Kas Masuk Tersimpan', `+${formatRupiah(amount)} dicatat di laci`, 'success');
                    renderRegisterSummary();
                }
            });
        }

        // 5. Form Submit Kas Keluar
        const formOut = document.getElementById('form-cash-out');
        if (formOut) {
            formOut.addEventListener('submit', async (e) => {
                e.preventDefault();
                const amount = parseInt(document.getElementById('input-cash-out-amount').value, 10);
                const category = document.getElementById('select-cash-out-category').value;
                const notes = document.getElementById('input-cash-out-notes').value.trim();

                if (!amount || amount <= 0) {
                    UI.showToast('Nominal Salah', 'Masukkan nominal pengeluaran kas yang valid.', 'error');
                    return;
                }

                const session = Security.getActiveSession() || {};
                const operator = session.name || session.username || 'Kasir Toko';

                try {
                    const res = await fetch('/api/cash-ledger/entry', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ type: 'out', category, amount, notes, operator })
                    });
                    const data = await res.json();
                    if (data.success) {
                        cachedCashLedger = {
                            initialFloat: data.initialFloat,
                            logs: data.logs || []
                        };
                        Security.safeSetStorage('dm_cash_ledger', cachedCashLedger);
                        Security.logAuditEvent('CASH_OUT_RECORDED', `Kas keluar Rp ${amount} (${category}) dicatat oleh ${operator}`);
                        UI.closeModal('modal-cash-out');
                        UI.showToast('Pengeluaran Dicatat', `-${formatRupiah(amount)} dikeluarkan dari laci`, 'info');
                        renderRegisterSummary();
                    } else {
                        UI.showToast('Gagal Simpan', data.message || 'Terjadi kesalahan sistem', 'error');
                    }
                } catch (err) {
                    // Local fallback
                    const newEntry = {
                        id: 'CASH-' + Date.now().toString(36).toUpperCase(),
                        timestamp: new Date().toISOString(),
                        type: 'out',
                        category,
                        amount,
                        operator,
                        notes
                    };
                    if (!cachedCashLedger.logs) cachedCashLedger.logs = [];
                    cachedCashLedger.logs.unshift(newEntry);
                    Security.safeSetStorage('dm_cash_ledger', cachedCashLedger);
                    UI.closeModal('modal-cash-out');
                    UI.showToast('Pengeluaran Tersimpan', `-${formatRupiah(amount)} dicatat dari laci`, 'info');
                    renderRegisterSummary();
                }
            });
        }
    }

    function renderCashHistoryModal() {
        const allOrders = Security.safeGetStorage('dm_all_orders') || [];
        const offlineOrders = allOrders.filter(o => o.channel === 'offline');
        const cashSales = offlineOrders.filter(o => o.paymentMethod === 'tunai').reduce((sum, o) => sum + (o.amountPaid || o.total || 0), 0);

        const initialFloat = cachedCashLedger.initialFloat !== undefined ? cachedCashLedger.initialFloat : 200000;
        const logs = cachedCashLedger.logs || [];
        const cashInManual = logs.filter(l => l.type === 'in').reduce((sum, l) => sum + (l.amount || 0), 0);
        const cashOutManual = logs.filter(l => l.type === 'out').reduce((sum, l) => sum + (l.amount || 0), 0);
        const totalCashInDrawer = initialFloat + cashSales + cashInManual - cashOutManual;

        setElText('hist-modal-float', formatRupiah(initialFloat));
        setElText('hist-cash-sales', formatRupiah(cashSales));
        setElText('hist-cash-in-manual', '+' + formatRupiah(cashInManual));
        setElText('hist-cash-out-manual', '-' + formatRupiah(cashOutManual));
        setElText('hist-total-drawer', formatRupiah(totalCashInDrawer));

        const tbody = document.getElementById('cash-history-tbody');
        if (!tbody) return;

        if (logs.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align:center; padding:1.5rem; color:var(--text-tertiary);">
                        Belum ada mutasi kas masuk / keluar yang dicatat hari ini.
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = logs.map(l => {
            const isModal = l.type === 'modal_awal';
            const isIn = l.type === 'in';
            const badgeBg = isModal ? 'rgba(99,102,241,0.15)' : (isIn ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)');
            const badgeColor = isModal ? '#6366f1' : (isIn ? '#10b981' : '#ef4444');
            const sign = isModal ? '' : (isIn ? '+' : '-');

            return `
                <tr>
                    <td>
                        <small style="color:var(--text-tertiary);">${new Date(l.timestamp).toLocaleTimeString('id-ID', { hour:'2-digit', minute:'2-digit' })} WIB</small>
                    </td>
                    <td>
                        <span style="display:inline-block; font-size:0.72rem; font-weight:800; padding:2px 6px; border-radius:4px; background:${badgeBg}; color:${badgeColor}; margin-bottom:2px;">
                            ${isModal ? 'MODAL AWAL' : (isIn ? 'KAS MASUK' : 'KAS KELUAR')}
                        </span>
                        <div style="font-weight:700; color:var(--text-primary); font-size:0.78rem;">${Security.sanitizeHTML(l.category)}</div>
                    </td>
                    <td style="font-size:0.78rem; color:var(--text-secondary);">${Security.sanitizeHTML(l.notes || '-')}</td>
                    <td style="text-align:right; font-weight:800; font-family:var(--font-mono); color:${badgeColor};">
                        ${sign}${formatRupiah(l.amount)}
                    </td>
                    <td style="font-size:0.74rem; color:var(--text-tertiary);">${Security.sanitizeHTML(l.operator || 'Staf')}</td>
                </tr>
            `;
        }).join('');
    }

    // ─── 6. Rekap Kasir & Ekspor Excel (SpreadsheetML Multi-Sheet) / CSV / PDF ───
    function getCashierRecapDataset() {
        const periodEl = document.getElementById('recap-period-filter');
        const channelEl = document.getElementById('recap-channel-filter');
        const period = periodEl ? periodEl.value : 'all';
        const channel = channelEl ? channelEl.value : 'offline';

        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const startOfWeek = startOfToday - (6 * 24 * 60 * 60 * 1000);
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

        const isInPeriod = (isoDate) => {
            if (period === 'all') return true;
            const ts = new Date(isoDate || 0).getTime();
            if (isNaN(ts)) return false;
            if (period === 'today') return ts >= startOfToday;
            if (period === 'week') return ts >= startOfWeek;
            if (period === 'month') return ts >= startOfMonth;
            return true;
        };

        const allOrders = Security.safeGetStorage('dm_all_orders') || [];
        const orders = allOrders.filter(o => {
            if (channel === 'offline' && o.channel !== 'offline') return false;
            return isInPeriod(o.createdAt);
        });

        const initialFloat = cachedCashLedger.initialFloat !== undefined ? cachedCashLedger.initialFloat : 200000;
        const allLogs = cachedCashLedger.logs || [];
        const logs = allLogs.filter(l => isInPeriod(l.timestamp));

        const totalSales = orders.reduce((s, o) => s + (o.total || 0), 0);
        const totalPaid = orders.reduce((s, o) => {
            if (o.amountPaid !== undefined) return s + (o.amountPaid || 0);
            return s + (o.paymentStatus === 'belum_bayar' ? 0 : (o.total || 0));
        }, 0);
        const totalRemaining = orders.reduce((s, o) => s + (o.remainingBalance || 0), 0);

        const cashSales = orders
            .filter(o => (o.paymentMethod || '').toLowerCase() === 'tunai' || (o.paymentMethod || '').toLowerCase() === 'cod')
            .reduce((s, o) => s + (o.amountPaid !== undefined ? o.amountPaid : (o.total || 0)), 0);
        const nonCashSales = Math.max(0, totalPaid - cashSales);

        const cashInManual = logs.filter(l => l.type === 'in').reduce((s, l) => s + (l.amount || 0), 0);
        const cashOutManual = logs.filter(l => l.type === 'out').reduce((s, l) => s + (l.amount || 0), 0);
        const netManual = cashInManual - cashOutManual;
        const totalDrawer = initialFloat + cashSales + cashInManual - cashOutManual;

        const periodLabels = {
            all: 'Semua Waktu',
            today: `Hari Ini (${now.toLocaleDateString('id-ID')})`,
            week: '7 Hari Terakhir',
            month: `Bulan ${now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}`
        };

        return {
            period,
            periodLabel: periodLabels[period] || 'Semua Waktu',
            channel,
            channelLabel: channel === 'offline' ? 'Khusus Kasir Toko (Offline)' : 'Semua Saluran (Offline + Online)',
            orders,
            logs,
            initialFloat,
            totalSales,
            totalPaid,
            totalRemaining,
            cashSales,
            nonCashSales,
            cashInManual,
            cashOutManual,
            netManual,
            totalDrawer
        };
    }

    function renderCashierRecapModal() {
        const ds = getCashierRecapDataset();

        setElText('recap-meta-count', `${ds.orders.length} Transaksi • ${ds.logs.length} Mutasi Kas`);
        setElText('recap-kpi-float', formatRupiah(ds.initialFloat));
        setElText('recap-kpi-sales', formatRupiah(ds.totalSales));
        setElText('recap-kpi-sales-sub', `Tunai: ${formatRupiah(ds.cashSales)} | Non-Tunai: ${formatRupiah(ds.nonCashSales)}`);
        setElText('recap-kpi-manual', (ds.netManual >= 0 ? '+' : '') + formatRupiah(ds.netManual));
        setElText('recap-kpi-manual-sub', `+${formatRupiah(ds.cashInManual)} / -${formatRupiah(ds.cashOutManual)}`);
        setElText('recap-kpi-drawer', formatRupiah(ds.totalDrawer));

        const tbody = document.getElementById('recap-orders-tbody');
        if (!tbody) return;

        if (ds.orders.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" style="text-align:center; padding:1.75rem; color:var(--text-tertiary);">
                        Belum ada transaksi pada periode &amp; cakupan yang dipilih.
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = ds.orders.map(o => {
            const itemsSummary = (o.items || []).map(it => `${it.name}${it.specs ? ` (${it.specs})` : ''}`).join(', ');
            const paid = o.amountPaid !== undefined ? o.amountPaid : (o.total || 0);
            const dt = new Date(o.createdAt).toLocaleString('id-ID', {
                day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
            });
            return `
                <tr>
                    <td>
                        <strong style="font-family:var(--font-mono); color:var(--accent-start); font-size:0.76rem;">${Security.sanitizeHTML(o.id)}</strong>
                        <div style="font-size:0.7rem; color:var(--text-tertiary);">${dt}</div>
                    </td>
                    <td>
                        <strong>${Security.sanitizeHTML((o.customer && o.customer.name) || 'Pelanggan Walk-In')}</strong>
                        <div style="font-size:0.7rem; color:var(--text-tertiary);">${Security.sanitizeHTML((o.customer && o.customer.phone) || '-')}</div>
                    </td>
                    <td style="max-width:210px; line-height:1.35;">${Security.sanitizeHTML(itemsSummary || '-')}</td>
                    <td><span style="text-transform:uppercase; font-weight:700; font-size:0.72rem;">${Security.sanitizeHTML(o.paymentMethod || 'tunai')}</span></td>
                    <td style="text-align:right; font-family:var(--font-mono); font-weight:700;">${formatRupiah(o.total || 0)}</td>
                    <td style="text-align:right; font-family:var(--font-mono); font-weight:700; color:#10b981;">${formatRupiah(paid)}</td>
                    <td><span style="font-size:0.72rem; font-weight:700;">${Security.sanitizeHTML(o.status || '-')}</span></td>
                </tr>
            `;
        }).join('');
    }

    function escapeXml(val) {
        return String(val === undefined || val === null ? '' : val)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }

    function xmlCell(value, type = 'String', styleId = 'Default') {
        const safe = type === 'Number' ? (Number(value) || 0) : escapeXml(value);
        return `<Cell ss:StyleID="${styleId}"><Data ss:Type="${type}">${safe}</Data></Cell>`;
    }

    function triggerFileDownload(content, filename, mimeType) {
        const blob = new Blob(['\uFEFF' + content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function exportCashierRecapExcel() {
        const ds = getCashierRecapDataset();
        const store = getActiveStoreProfile();
        const session = Security.getActiveSession() || {};
        const now = new Date();
        const dateStamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;

        // Sheet 1: Ringkasan Kasir
        const sheet1Rows = [
            `<Row>${xmlCell(`REKAP LAPORAN KASIR — ${store.storeName}`, 'String', 'Title')}</Row>`,
            `<Row>${xmlCell(`${store.address} | WA: ${store.whatsapp}${store.phone ? ` | Telp: ${store.phone}` : ''}`, 'String', 'Subtitle')}</Row>`,
            `<Row></Row>`,
            `<Row>${xmlCell('Periode Rekap', 'String', 'Bold')}${xmlCell(ds.periodLabel, 'String', 'Default')}</Row>`,
            `<Row>${xmlCell('Cakupan Data', 'String', 'Bold')}${xmlCell(ds.channelLabel, 'String', 'Default')}</Row>`,
            `<Row>${xmlCell('Petugas Kasir', 'String', 'Bold')}${xmlCell(session.name || 'Kasir / Operator', 'String', 'Default')}</Row>`,
            `<Row>${xmlCell('Tanggal Ekspor', 'String', 'Bold')}${xmlCell(now.toLocaleString('id-ID'), 'String', 'Default')}</Row>`,
            `<Row></Row>`,
            `<Row>${xmlCell('KOMPONEN REKAPITULASI KAS', 'String', 'Header')}${xmlCell('NOMINAL (Rp)', 'String', 'Header')}${xmlCell('KETERANGAN', 'String', 'Header')}</Row>`,
            `<Row>${xmlCell('Modal Awal Uang Kembalian (Pemilik)', 'String', 'Default')}${xmlCell(ds.initialFloat, 'Number', 'Currency')}${xmlCell('Modal awal laci kasir', 'String', 'Default')}</Row>`,
            `<Row>${xmlCell('Total Omset Transaksi (Bruto)', 'String', 'Default')}${xmlCell(ds.totalSales, 'Number', 'Currency')}${xmlCell(`${ds.orders.length} nota transaksi`, 'String', 'Default')}</Row>`,
            `<Row>${xmlCell('Pemasukan Tunai (Masuk Laci)', 'String', 'Default')}${xmlCell(ds.cashSales, 'Number', 'Currency')}${xmlCell('Pembayaran tunai / COD', 'String', 'Default')}</Row>`,
            `<Row>${xmlCell('Pemasukan Non-Tunai (QRIS / Transfer / E-Wallet)', 'String', 'Default')}${xmlCell(ds.nonCashSales, 'Number', 'Currency')}${xmlCell('Masuk rekening / saldo merchant', 'String', 'Default')}</Row>`,
            `<Row>${xmlCell('Sisa Tagihan / Piutang DP', 'String', 'Default')}${xmlCell(ds.totalRemaining, 'Number', 'Currency')}${xmlCell('Belum dilunasi pelanggan', 'String', 'Default')}</Row>`,
            `<Row>${xmlCell('Kas Masuk Manual Tambahan', 'String', 'Default')}${xmlCell(ds.cashInManual, 'Number', 'Currency')}${xmlCell('Tambahan kas laci manual', 'String', 'Default')}</Row>`,
            `<Row>${xmlCell('Pengeluaran Kas Kecil Operasional', 'String', 'Default')}${xmlCell(-ds.cashOutManual, 'Number', 'Currency')}${xmlCell('Pengeluaran operasional dari laci', 'String', 'Default')}</Row>`,
            `<Row>${xmlCell('TOTAL UANG FISIK WAJIB DI LACI', 'String', 'TotalLabel')}${xmlCell(ds.totalDrawer, 'Number', 'TotalCurrency')}${xmlCell('Modal Awal + Tunai + Kas Masuk - Pengeluaran', 'String', 'TotalLabel')}</Row>`
        ].join('\n');

        // Sheet 2: Rincian Transaksi
        const txHeader = `<Row>
            ${xmlCell('No', 'String', 'Header')}
            ${xmlCell('Tanggal & Jam', 'String', 'Header')}
            ${xmlCell('No. Nota', 'String', 'Header')}
            ${xmlCell('Saluran', 'String', 'Header')}
            ${xmlCell('Nama Pelanggan', 'String', 'Header')}
            ${xmlCell('No. WhatsApp', 'String', 'Header')}
            ${xmlCell('Alamat Pelanggan', 'String', 'Header')}
            ${xmlCell('Rincian Item & Spesifikasi', 'String', 'Header')}
            ${xmlCell('Metode Bayar', 'String', 'Header')}
            ${xmlCell('Status Bayar', 'String', 'Header')}
            ${xmlCell('Total Tagihan (Rp)', 'String', 'Header')}
            ${xmlCell('Terbayar (Rp)', 'String', 'Header')}
            ${xmlCell('Sisa DP (Rp)', 'String', 'Header')}
            ${xmlCell('Status Produksi', 'String', 'Header')}
        </Row>`;

        const txRows = ds.orders.map((o, i) => {
            const itemsText = (o.items || []).map(it => `${it.name}${it.specs ? ` (${it.specs})` : ''}`).join('; ');
            const paid = o.amountPaid !== undefined ? o.amountPaid : (o.total || 0);
            const rem = o.remainingBalance || 0;
            return `<Row>
                ${xmlCell(i + 1, 'Number', 'Center')}
                ${xmlCell(new Date(o.createdAt).toLocaleString('id-ID'), 'String', 'Default')}
                ${xmlCell(o.id, 'String', 'Bold')}
                ${xmlCell(o.channel === 'online' ? 'Online Web' : 'Kasir Offline', 'String', 'Default')}
                ${xmlCell((o.customer && o.customer.name) || 'Pelanggan Walk-In', 'String', 'Default')}
                ${xmlCell((o.customer && o.customer.phone) || '-', 'String', 'Default')}
                ${xmlCell((o.customer && o.customer.address) || '-', 'String', 'Default')}
                ${xmlCell(itemsText || '-', 'String', 'Default')}
                ${xmlCell((o.paymentMethod || 'tunai').toUpperCase(), 'String', 'Center')}
                ${xmlCell((o.paymentStatus || 'lunas').toUpperCase(), 'String', 'Center')}
                ${xmlCell(o.total || 0, 'Number', 'Currency')}
                ${xmlCell(paid, 'Number', 'Currency')}
                ${xmlCell(rem, 'Number', 'Currency')}
                ${xmlCell(o.status || '-', 'String', 'Default')}
            </Row>`;
        }).join('\n');

        const txTotalRow = `<Row>
            ${xmlCell('', 'String', 'TotalLabel')}
            ${xmlCell('TOTAL KESELURUHAN', 'String', 'TotalLabel')}
            ${xmlCell(`${ds.orders.length} Nota`, 'String', 'TotalLabel')}
            ${xmlCell('', 'String', 'TotalLabel')}
            ${xmlCell('', 'String', 'TotalLabel')}
            ${xmlCell('', 'String', 'TotalLabel')}
            ${xmlCell('', 'String', 'TotalLabel')}
            ${xmlCell('', 'String', 'TotalLabel')}
            ${xmlCell('', 'String', 'TotalLabel')}
            ${xmlCell('', 'String', 'TotalLabel')}
            ${xmlCell(ds.totalSales, 'Number', 'TotalCurrency')}
            ${xmlCell(ds.totalPaid, 'Number', 'TotalCurrency')}
            ${xmlCell(ds.totalRemaining, 'Number', 'TotalCurrency')}
            ${xmlCell('', 'String', 'TotalLabel')}
        </Row>`;

        // Sheet 3: Mutasi Kas Laci
        const logHeader = `<Row>
            ${xmlCell('No', 'String', 'Header')}
            ${xmlCell('Waktu', 'String', 'Header')}
            ${xmlCell('Jenis Mutasi', 'String', 'Header')}
            ${xmlCell('Kategori', 'String', 'Header')}
            ${xmlCell('Keterangan', 'String', 'Header')}
            ${xmlCell('Nominal (Rp)', 'String', 'Header')}
            ${xmlCell('Operator', 'String', 'Header')}
        </Row>`;

        const logRows = ds.logs.map((l, i) => {
            const jenis = l.type === 'modal_awal' ? 'MODAL AWAL' : (l.type === 'in' ? 'KAS MASUK' : 'KAS KELUAR');
            const amt = l.type === 'out' ? -(Number(l.amount) || 0) : (Number(l.amount) || 0);
            return `<Row>
                ${xmlCell(i + 1, 'Number', 'Center')}
                ${xmlCell(new Date(l.timestamp).toLocaleString('id-ID'), 'String', 'Default')}
                ${xmlCell(jenis, 'String', 'Bold')}
                ${xmlCell(l.category || '-', 'String', 'Default')}
                ${xmlCell(l.notes || '-', 'String', 'Default')}
                ${xmlCell(amt, 'Number', 'Currency')}
                ${xmlCell(l.operator || 'Staf', 'String', 'Default')}
            </Row>`;
        }).join('\n');

        const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Alignment ss:Vertical="Center"/>
   <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#1E293B"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
   </Borders>
  </Style>
  <Style ss:ID="Title">
   <Font ss:FontName="Calibri" ss:Size="14" ss:Bold="1" ss:Color="#4F46E5"/>
  </Style>
  <Style ss:ID="Subtitle">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#475569"/>
  </Style>
  <Style ss:ID="Bold">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#0F172A"/>
   <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/></Borders>
  </Style>
  <Style ss:ID="Center">
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
   <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#1E293B"/>
   <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/></Borders>
  </Style>
  <Style ss:ID="Header">
   <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#4F46E5" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="Currency">
   <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
   <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#0F172A"/>
   <NumberFormat ss:Format="#,##0"/>
   <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/></Borders>
  </Style>
  <Style ss:ID="TotalLabel">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#065F46"/>
   <Interior ss:Color="#D1FAE5" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="TotalCurrency">
   <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#065F46"/>
   <Interior ss:Color="#D1FAE5" ss:Pattern="Solid"/>
   <NumberFormat ss:Format="#,##0"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="Ringkasan Kasir">
  <Table>
   <Column ss:Width="260"/>
   <Column ss:Width="140"/>
   <Column ss:Width="260"/>
   ${sheet1Rows}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Rincian Transaksi">
  <Table>
   <Column ss:Width="35"/>
   <Column ss:Width="125"/>
   <Column ss:Width="145"/>
   <Column ss:Width="95"/>
   <Column ss:Width="140"/>
   <Column ss:Width="110"/>
   <Column ss:Width="180"/>
   <Column ss:Width="240"/>
   <Column ss:Width="90"/>
   <Column ss:Width="95"/>
   <Column ss:Width="110"/>
   <Column ss:Width="110"/>
   <Column ss:Width="100"/>
   <Column ss:Width="140"/>
   ${txHeader}
   ${txRows}
   ${txTotalRow}
  </Table>
 </Worksheet>
 <Worksheet ss:Name="Mutasi Kas Laci">
  <Table>
   <Column ss:Width="35"/>
   <Column ss:Width="130"/>
   <Column ss:Width="95"/>
   <Column ss:Width="190"/>
   <Column ss:Width="240"/>
   <Column ss:Width="115"/>
   <Column ss:Width="140"/>
   ${logHeader}
   ${logRows}
  </Table>
 </Worksheet>
</Workbook>`;

        const filename = `Rekap_Kasir_GilarMedia_${dateStamp}.xls`;
        triggerFileDownload(workbookXml, filename, 'application/vnd.ms-excel;charset=utf-8');
        Security.logAuditEvent('CASHIER_RECAP_EXCEL_EXPORTED', `Ekspor Rekap Kasir Excel (${filename}) - ${ds.orders.length} transaksi`);
        UI.showToast('Excel Berhasil Diunduh! 📊', `File ${filename} siap dibuka di Microsoft Excel (3 Sheet lengkap).`, 'success');
    }

    function exportCashierRecapCSV() {
        const ds = getCashierRecapDataset();
        const now = new Date();
        const dateStamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;

        const csvEscape = (v) => `"${String(v === undefined || v === null ? '' : v).replace(/"/g, '""')}"`;
        const headers = ['No', 'Tanggal & Jam', 'No. Nota', 'Saluran', 'Pelanggan', 'No. WhatsApp', 'Alamat', 'Rincian Item', 'Metode Bayar', 'Status Bayar', 'Total Tagihan', 'Terbayar', 'Sisa DP', 'Status Produksi'];
        const rows = ds.orders.map((o, i) => {
            const itemsText = (o.items || []).map(it => `${it.name}${it.specs ? ` (${it.specs})` : ''}`).join('; ');
            const paid = o.amountPaid !== undefined ? o.amountPaid : (o.total || 0);
            return [
                i + 1,
                new Date(o.createdAt).toLocaleString('id-ID'),
                o.id,
                o.channel === 'online' ? 'Online Web' : 'Kasir Offline',
                (o.customer && o.customer.name) || 'Pelanggan Walk-In',
                (o.customer && o.customer.phone) || '-',
                (o.customer && o.customer.address) || '-',
                itemsText || '-',
                (o.paymentMethod || 'tunai').toUpperCase(),
                (o.paymentStatus || 'lunas').toUpperCase(),
                o.total || 0,
                paid,
                o.remainingBalance || 0,
                o.status || '-'
            ].map(csvEscape).join(',');
        });

        const csvContent = [headers.map(csvEscape).join(','), ...rows].join('\r\n');
        const filename = `Rekap_Kasir_GilarMedia_${dateStamp}.csv`;
        triggerFileDownload(csvContent, filename, 'text/csv;charset=utf-8');
        Security.logAuditEvent('CASHIER_RECAP_CSV_EXPORTED', `Ekspor Rekap Kasir CSV (${filename})`);
        UI.showToast('CSV Berhasil Diunduh! 📄', `File ${filename} siap dibuka di Excel / Google Sheets.`, 'success');
    }

    function printCashierRecapReport() {
        const ds = getCashierRecapDataset();
        const store = getActiveStoreProfile();
        const session = Security.getActiveSession() || {};
        const win = window.open('', '_blank', 'width=900,height=900');
        if (!win) {
            UI.showToast('Pop-up Diblokir', 'Izinkan pop-up browser untuk mencetak laporan rekap kasir.', 'warning');
            return;
        }

        const rowsHtml = ds.orders.length === 0
            ? '<tr><td colspan="7" style="text-align:center; padding:16px; color:#64748b;">Tidak ada transaksi pada periode ini.</td></tr>'
            : ds.orders.map((o, i) => {
                const itemsText = (o.items || []).map(it => `${Security.sanitizeHTML(it.name)}${it.specs ? ` (${Security.sanitizeHTML(it.specs)})` : ''}`).join(', ');
                const paid = o.amountPaid !== undefined ? o.amountPaid : (o.total || 0);
                return `
                    <tr>
                        <td style="text-align:center;">${i + 1}</td>
                        <td><strong>${Security.sanitizeHTML(o.id)}</strong><br><small style="color:#64748b;">${new Date(o.createdAt).toLocaleString('id-ID')}</small></td>
                        <td>${Security.sanitizeHTML((o.customer && o.customer.name) || 'Walk-In')}<br><small style="color:#64748b;">${Security.sanitizeHTML((o.customer && o.customer.phone) || '-')}</small></td>
                        <td>${itemsText}</td>
                        <td style="text-align:center;">${Security.sanitizeHTML((o.paymentMethod || 'tunai').toUpperCase())}</td>
                        <td style="text-align:right; font-weight:700;">${formatRupiah(o.total || 0)}</td>
                        <td style="text-align:right; font-weight:700; color:#15803d;">${formatRupiah(paid)}</td>
                    </tr>
                `;
            }).join('');

        win.document.write(`
            <!DOCTYPE html>
            <html lang="id">
            <head>
                <meta charset="UTF-8">
                <title>Rekap Kasir — ${Security.sanitizeHTML(store.storeName)}</title>
                <style>
                    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #f8fafc; }
                    .sheet { max-width: 820px; margin: 0 auto; background: #fff; padding: 28px 32px; border: 1px solid #e2e8f0; border-radius: 10px; }
                    .head { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; gap: 16px; }
                    .head h2 { margin: 0 0 4px 0; font-size: 19px; }
                    .head p { margin: 2px 0; font-size: 12px; color: #475569; }
                    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
                    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; background: #f8fafc; }
                    .kpi span { font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; display: block; }
                    .kpi strong { font-size: 15px; color: #0f172a; display: block; margin-top: 3px; }
                    table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-bottom: 18px; }
                    th { background: #f1f5f9; padding: 8px; text-align: left; border-bottom: 2px solid #cbd5e1; }
                    td { padding: 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
                    .sig { display: flex; justify-content: space-between; margin-top: 36px; text-align: center; font-size: 12px; }
                    .sig-line { margin-top: 52px; border-top: 1px solid #0f172a; padding-top: 4px; width: 190px; font-weight: 700; }
                    @media print { body { background: #fff; padding: 0; } .sheet { border: none; padding: 0; } .no-print { display: none; } }
                </style>
            </head>
            <body>
                <div class="sheet">
                    <div class="head">
                        <div>
                            <h2>${Security.sanitizeHTML(store.storeName)}</h2>
                            <p>${Security.sanitizeHTML(store.address)}</p>
                            <p>WA: ${Security.sanitizeHTML(store.whatsapp)}${store.phone ? ` | Telp: ${Security.sanitizeHTML(store.phone)}` : ''}</p>
                        </div>
                        <div style="text-align:right;">
                            <h2 style="color:#4f46e5;">REKAP LAPORAN KASIR</h2>
                            <p>Periode: <strong>${Security.sanitizeHTML(ds.periodLabel)}</strong></p>
                            <p>Cakupan: ${Security.sanitizeHTML(ds.channelLabel)}</p>
                            <p>Dicetak: ${new Date().toLocaleString('id-ID')}</p>
                        </div>
                    </div>
                    <div class="grid">
                        <div class="kpi"><span>Modal Awal</span><strong>${formatRupiah(ds.initialFloat)}</strong></div>
                        <div class="kpi"><span>Total Omset (${ds.orders.length} Nota)</span><strong>${formatRupiah(ds.totalSales)}</strong></div>
                        <div class="kpi"><span>Kas Masuk / Keluar</span><strong>${ds.netManual >= 0 ? '+' : ''}${formatRupiah(ds.netManual)}</strong></div>
                        <div class="kpi" style="background:#ecfdf5; border-color:#10b981;"><span style="color:#047857;">Total Fisik Laci</span><strong style="color:#047857;">${formatRupiah(ds.totalDrawer)}</strong></div>
                    </div>
                    <table>
                        <thead>
                            <tr>
                                <th style="width:30px; text-align:center;">No</th>
                                <th>No. Nota &amp; Waktu</th>
                                <th>Pelanggan</th>
                                <th>Rincian Item</th>
                                <th style="text-align:center;">Bayar</th>
                                <th style="text-align:right;">Total</th>
                                <th style="text-align:right;">Terbayar</th>
                            </tr>
                        </thead>
                        <tbody>${rowsHtml}</tbody>
                    </table>
                    <div class="sig">
                        <div><span>Disiapkan Oleh (Kasir),</span><div class="sig-line">${Security.sanitizeHTML(session.name || 'Kasir / Operator')}</div></div>
                        <div><span>Diperiksa Oleh (Pemilik),</span><div class="sig-line">Master Admin / Owner</div></div>
                    </div>
                    <div class="no-print" style="text-align:right; margin-top:20px;">
                        <button onclick="window.print()" style="padding:10px 18px; background:#4f46e5; color:#fff; border:none; border-radius:6px; font-weight:700; cursor:pointer;">Cetak / Simpan PDF</button>
                    </div>
                </div>
            </body>
            </html>
        `);
        win.document.close();
    }

    function slugify(text) {
        return (text || '').toLowerCase().replace(/[^a-z0-9]/g, '-');
    }

    document.addEventListener('DOMContentLoaded', init);

    return Object.freeze({
        init,
        render,
        showThermalReceipt
    });
})();

