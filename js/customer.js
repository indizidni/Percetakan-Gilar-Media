/**
 * ============================================
 *  CUSTOMER.JS — POV Pelanggan (Digital Media)
 *  Fitur: Katalog Cetak Digital, Live Kalkulator Meteran Banner,
 *  Upload Desain, Pendaftaran/Login Sebelum Beli, Order Tracking Real-Time
 * ============================================
 */
'use strict';

const CustomerModule = (() => {
    let currentFilter = 'all';
    let searchQuery = '';
    let pendingProductId = null;
    let liveProducts = [];

    let liveCategories = null;

    async function init() {
        setupThemeToggle();
        setupFilterEvents();
        setupSearchEvents();
        setupOrderTracker();
        setupHeroBentoWidgets();
        await fetchLiveProducts();
        await syncCategoriesFromServer();
        render();
    }

    async function syncCategoriesFromServer() {
        try {
            const res = await fetch('/api/categories');
            const data = await res.json();
            if (data.success && Array.isArray(data.categories) && data.categories.length > 0) {
                liveCategories = [
                    { id: 'all', name: 'Semua Layanan', icon: 'fas fa-print' },
                    ...data.categories
                ];
            }
        } catch (e) {
            // fallback
        }
    }

    async function fetchLiveProducts() {
        try {
            const res = await fetch('/api/products');
            const data = await res.json();
            if (data.success && Array.isArray(data.products) && data.products.length > 0) {
                liveProducts = data.products;
                liveProducts.forEach(p => {
                    if (typeof PrintingPrices !== 'undefined') {
                        PrintingPrices[p.id] = {
                            pricePerUnit: p.pricePerUnit || 0,
                            originalPrice: p.originalPrice || 0,
                            unit: p.unit || 'pcs',
                            minOrder: p.minOrder || 1,
                            finishingPrices: p.finishingPrices || {}
                        };
                    }
                });
            } else {
                liveProducts = PrintingProducts;
            }
        } catch (err) {
            console.warn('Using offline static products:', err);
            liveProducts = PrintingProducts;
        }
    }

    function render() {
        renderCategories();
        renderProducts();
        updateCustomerCartBadge();
    }

    // ─── Render Categories ───
    function renderCategories() {
        const grid = document.getElementById('cust-categories-grid');
        if (!grid) return;

        const allProds = liveProducts.length > 0 ? liveProducts : PrintingProducts;
        const categoriesToList = liveCategories || PrintingCategories;

        grid.innerHTML = categoriesToList.map(cat => {
            const count = cat.id === 'all' 
                ? allProds.length 
                : allProds.filter(p => (p.category || '').toLowerCase() === cat.id.toLowerCase()).length;

            return `
                <div class="category-chip ${cat.id === currentFilter ? 'active' : ''}" data-cat-filter="${cat.id}">
                    <i class="${cat.icon}"></i>
                    <span>${cat.name}</span>
                    <span class="cat-count-badge">${count}</span>
                </div>
            `;
        }).join('');

        grid.querySelectorAll('.category-chip').forEach(card => {
            card.addEventListener('click', () => {
                currentFilter = card.getAttribute('data-cat-filter');
                grid.querySelectorAll('.category-chip').forEach(c => c.classList.remove('active'));
                card.classList.add('active');
                renderProducts();
            });
        });
    }

    // ─── Render Products / Services ───
    function renderProducts() {
        const grid = document.getElementById('cust-products-grid');
        if (!grid) return;

        let filtered = liveProducts.length > 0 ? [...liveProducts] : [...PrintingProducts];
        if (currentFilter !== 'all') {
            filtered = filtered.filter(p => p.category === currentFilter);
        }

        if (searchQuery) {
            const q = searchQuery.toLowerCase();
            filtered = filtered.filter(p =>
                (p.name || '').toLowerCase().includes(q) ||
                (p.description || '').toLowerCase().includes(q) ||
                (p.category || '').toLowerCase().includes(q)
            );
        }

        if (filtered.length === 0) {
            grid.innerHTML = `
                <div class="empty-state-card" style="grid-column: 1 / -1; text-align: center; padding: 4rem 1rem; background: var(--bg-card); border-radius: var(--radius-xl); border: 1px solid var(--border-color);">
                    <i class="fas fa-search" style="font-size: 3rem; color: var(--text-tertiary); margin-bottom: 1rem; opacity: 0.6;"></i>
                    <h3 style="font-size: 1.2rem; font-weight: 700;">Layanan percetakan tidak ditemukan</h3>
                    <p style="color: var(--text-secondary); font-size: 0.9rem; margin-top: 0.25rem;">Coba gunakan kata kunci lain seperti spanduk, stiker, brosur, atau kaos.</p>
                </div>
            `;
            return;
        }

        const categoriesToList = liveCategories || PrintingCategories;
        grid.innerHTML = filtered.map(product => {
            const priceInfo = (typeof PrintingPrices !== 'undefined' && PrintingPrices[product.id]) 
                ? PrintingPrices[product.id] 
                : { pricePerUnit: product.pricePerUnit || 0, unit: product.unit || 'pcs' };
            const img = product.imageUrl || (typeof PrintingImages !== 'undefined' ? PrintingImages[product.id] || PrintingImages['default'] : 'https://images.unsplash.com/photo-1563986768609-322da13575f3?w=600&h=450&fit=crop');
            const catObj = categoriesToList.find(c => c.id.toLowerCase() === (product.category || '').toLowerCase());
            const catLabel = catObj ? catObj.name : (product.category || 'Layanan Cetak');

            return `
                <div class="printing-card" data-product-id="${product.id}">
                    <div class="printing-card-img">
                        <img src="${img}" alt="${Security.sanitizeHTML(product.name)}" loading="lazy">
                    </div>
                    <div class="printing-card-body">
                        <div class="card-top-meta">
                            <span class="printing-category-label">${Security.sanitizeHTML(catLabel)}</span>
                            <span class="printing-time-inline"><i class="far fa-clock"></i> ${Security.sanitizeHTML(product.productionTime || '1 - 2 Jam')}</span>
                        </div>
                        <h3 class="printing-title">${Security.sanitizeHTML(product.name)}</h3>
                        <p class="printing-desc">${Security.sanitizeHTML(product.description || '')}</p>
                        
                        <div class="printing-price-row">
                            <div class="price-stack">
                                <div class="price-val-wrap">
                                    <span class="printing-unit-price">${formatRupiah(priceInfo.pricePerUnit)}</span>
                                    <small class="printing-unit-label">/ ${Security.sanitizeHTML(priceInfo.unit || 'pcs')}</small>
                                </div>
                            </div>
                            <button type="button" class="btn btn-primary btn-sm btn-order-service" data-id="${product.id}">
                                Pesan Cetak
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        // Attach Order click event (card & button) -> Must check login first
        grid.querySelectorAll('.printing-card').forEach(card => {
            card.addEventListener('click', () => {
                const id = card.getAttribute('data-product-id');
                if (id) handleCustomerOrderClick(id);
            });
        });
        grid.querySelectorAll('.btn-order-service').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = btn.getAttribute('data-id');
                handleCustomerOrderClick(id);
            });
        });
    }

    // ─── Check Login Requirement Before Buying / Ordering ───
    function handleCustomerOrderClick(productId) {
        if (!Security.isCustomerLoggedIn()) {
            pendingProductId = productId;
            UI.showToast('Akun Diperlukan 🔒', 'Silakan Masuk atau Buat Akun Baru terlebih dahulu untuk memesan cetak.', 'info');
            UI.openModal('customer-auth-modal');
            return;
        }

        openServiceCalculatorModal(productId);
    }

    // ─── Helper: Kompres Foto & Baca File Desain Langsung via Website ───
    function readAndOptimizeDesignFile(file) {
        return new Promise((resolve, reject) => {
            if (!file) {
                reject(new Error('File tidak valid'));
                return;
            }
            const isImage = file.type && file.type.startsWith('image/') && !/tiff?$/i.test(file.type);
            if (!isImage && file.size > 2.2 * 1024 * 1024) {
                reject(new Error('Ukuran file PDF/TIFF/ZIP maksimal 2.2 MB agar langsung tersimpan di website. Untuk file foto gunakan JPG/PNG/WEBP (otomatis dikompresi).'));
                return;
            }
            if (isImage && file.size > 20 * 1024 * 1024) {
                reject(new Error('Ukuran foto terlalu besar (maksimal 20 MB).'));
                return;
            }

            const reader = new FileReader();
            reader.onerror = () => reject(new Error('Gagal membaca file dari perangkat Anda.'));
            reader.onload = () => {
                const rawUrl = reader.result;
                if (!isImage) {
                    resolve({ fileName: file.name, fileType: file.type || 'application/octet-stream', fileData: rawUrl, sizeBytes: file.size });
                    return;
                }
                const imgEl = new Image();
                imgEl.onerror = () => resolve({ fileName: file.name, fileType: file.type || 'image/jpeg', fileData: rawUrl, sizeBytes: file.size });
                imgEl.onload = () => {
                    const maxDim = 1600;
                    let w = imgEl.naturalWidth || imgEl.width;
                    let h = imgEl.naturalHeight || imgEl.height;
                    if (w <= maxDim && h <= maxDim && file.size <= 350 * 1024) {
                        resolve({ fileName: file.name, fileType: file.type || 'image/jpeg', fileData: rawUrl, sizeBytes: file.size });
                        return;
                    }
                    if (w > maxDim || h > maxDim) {
                        const scale = Math.min(maxDim / w, maxDim / h);
                        w = Math.max(1, Math.round(w * scale));
                        h = Math.max(1, Math.round(h * scale));
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(imgEl, 0, 0, w, h);
                    const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
                    let dataUrl = canvas.toDataURL(outMime, 0.85);
                    if (outMime === 'image/png' && dataUrl.length > 750 * 1024) {
                        dataUrl = canvas.toDataURL('image/jpeg', 0.85);
                    }
                    resolve({ fileName: file.name, fileType: outMime, fileData: dataUrl, sizeBytes: Math.round(dataUrl.length * 0.75) });
                };
                imgEl.src = rawUrl;
            };
            reader.readAsDataURL(file);
        });
    }

    function openUploadedFileInTab(fileName, dataUrl) {
        if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
            UI.showToast('Berkas Tidak Tersedia', 'File belum memiliki lampiran data.', 'warning');
            return;
        }
        try {
            const parts = dataUrl.split(',');
            const mimeMatch = parts[0].match(/:(.*?);/);
            const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
            const bstr = atob(parts[1]);
            const u8 = new Uint8Array(bstr.length);
            for (let i = 0; i < bstr.length; i++) u8[i] = bstr.charCodeAt(i);
            const blobUrl = URL.createObjectURL(new Blob([u8], { type: mime }));
            if (mime.startsWith('image/') || mime === 'application/pdf') {
                window.open(blobUrl, '_blank', 'noopener,noreferrer');
            } else {
                const a = document.createElement('a');
                a.href = blobUrl;
                a.download = fileName || 'file-desain-gilar-media';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            }
        } catch (e) {
            UI.showToast('Gagal Membuka File', e.message, 'error');
        }
    }

    // ─── Calculator & Order Modal (With Live Area / Meter Calc) ───
    function openServiceCalculatorModal(productId) {
        const allProds = liveProducts.length > 0 ? liveProducts : PrintingProducts;
        const product = allProds.find(p => p.id === productId);
        if (!product) return;

        const priceInfo = (typeof PrintingPrices !== 'undefined' && PrintingPrices[productId])
            ? PrintingPrices[productId]
            : { 
                pricePerUnit: product.pricePerUnit || 0, 
                unit: product.unit || 'pcs', 
                minOrder: product.minOrder || 1, 
                finishingPrices: product.finishingPrices || {} 
            };

        const modal = document.getElementById('service-calc-modal');
        const container = document.getElementById('service-calc-content');
        if (!modal || !container) return;

        const img = product.imageUrl || (typeof PrintingImages !== 'undefined' ? PrintingImages[productId] || PrintingImages['default'] : 'https://images.unsplash.com/photo-1563986768609-322da13575f3?w=600&h=450&fit=crop');
        const session = Security.getActiveSession() || {};
        const finishingOpts = (product.finishingOptions && product.finishingOptions.length > 0)
            ? product.finishingOptions
            : [{ id: 'standar', label: 'Standar Hasil Cetak' }];

        const minQty = priceInfo.minOrder || 1;
        const unitLabel = priceInfo.unit || 'pcs';
        const isFileOptional = String(product.category || '').toLowerCase() === 'jasa';
        const defaultOptIdx = Math.max(0, finishingOpts.findIndex(f => ((priceInfo.finishingPrices && priceInfo.finishingPrices[f.id]) || 0) === 0));

        container.innerHTML = `
            <div class="calc-modal-grid">
                <div class="calc-preview-col">
                    <div class="calc-img-wrap">
                        <img src="${img}" alt="${Security.sanitizeHTML(product.name)}" class="calc-main-img">
                        <span class="calc-price-tag">${formatRupiah(priceInfo.pricePerUnit)} / ${Security.sanitizeHTML(unitLabel)}</span>
                    </div>
                    <div class="calc-preview-body">
                        <h3 class="calc-product-title">${Security.sanitizeHTML(product.name)}</h3>
                        <p class="calc-product-desc">${Security.sanitizeHTML(product.description || '')}</p>
                        <div class="calc-meta-list">
                            <div class="calc-meta-item">
                                <i class="fas fa-stopwatch"></i>
                                <span>Waktu Cetak: <strong>${Security.sanitizeHTML(product.productionTime || '1 - 2 Jam')}</strong></span>
                            </div>
                            <div class="calc-meta-item">
                                <i class="fas fa-tags"></i>
                                <span>Minimal Pesan: <strong>${minQty} ${Security.sanitizeHTML(unitLabel)}</strong></span>
                            </div>
                            <div class="calc-meta-item calc-meta-user">
                                <i class="fas fa-user-check"></i>
                                <span>Pemesan: <strong>${Security.sanitizeHTML(session.name || 'Pelanggan')}</strong></span>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="calc-form-col">
                    <form id="printing-custom-form">
                        <!-- Step 1: Jumlah Qty -->
                        <div class="calc-field-block">
                            <label class="calc-step-label" for="calc-qty">
                                <span class="calc-step-num">1</span>
                                Jumlah Pesanan (${Security.sanitizeHTML(unitLabel)})
                            </label>
                            <div class="calc-qty-stepper">
                                <button type="button" class="calc-qty-btn" id="calc-qty-minus" aria-label="Kurangi jumlah"><i class="fas fa-minus"></i></button>
                                <input type="number" id="calc-qty" value="${minQty}" min="${minQty}" max="5000">
                                <button type="button" class="calc-qty-btn" id="calc-qty-plus" aria-label="Tambah jumlah"><i class="fas fa-plus"></i></button>
                                <span class="calc-qty-unit">${Security.sanitizeHTML(unitLabel)}</span>
                            </div>
                        </div>

                        <!-- Step 2: Model / Hasil Cetak (Pilihan Simpel, Otomatis Terpilih Standar) -->
                        <div class="calc-field-block">
                            <label class="calc-step-label">
                                <span class="calc-step-num">2</span>
                                Model / Hasil Cetak
                                <span class="calc-optional-badge">Otomatis Standar</span>
                            </label>
                            <p class="calc-step-hint">Opsi standar sudah dipilih otomatis. Klik pilihan lain hanya jika Anda butuh hasil khusus.</p>
                            <div class="calc-option-list" id="calc-finishing-list">
                                ${finishingOpts.map((f, idx) => {
                                    const extra = (priceInfo.finishingPrices && priceInfo.finishingPrices[f.id]) || 0;
                                    const isDefault = idx === defaultOptIdx;
                                    const tagText = extra > 0
                                        ? `+${formatRupiah(extra)}`
                                        : (extra < 0 ? `Hemat ${formatRupiah(Math.abs(extra))}` : 'Termasuk');
                                    const tagClass = extra > 0 ? 'is-extra' : 'is-free';
                                    return `
                                        <label class="calc-option-card ${isDefault ? 'active' : ''}">
                                            <span class="calc-option-main">
                                                <input type="radio" name="calc_finishing" value="${Security.sanitizeHTML(f.id)}" data-extra="${extra}" data-label="${Security.sanitizeHTML(f.label)}" ${isDefault ? 'checked' : ''}>
                                                <span class="calc-option-name">${Security.sanitizeHTML(f.label)}</span>
                                            </span>
                                            <span class="calc-option-tag ${tagClass}">${tagText}</span>
                                        </label>
                                    `;
                                }).join('')}
                            </div>
                        </div>

                        <!-- Step 3: Upload File Foto / Desain (Langsung via Website) -->
                        <div class="calc-field-block">
                            <label class="calc-step-label">
                                <span class="calc-step-num">3</span>
                                Upload File Foto / Desain
                                ${isFileOptional
                                    ? '<span class="calc-optional-badge">Opsional untuk Jasa</span>'
                                    : '<span class="calc-required-badge">Wajib via Website</span>'}
                            </label>
                            <div class="upload-dropzone" id="upload-dropzone">
                                <div class="upload-dropzone-icon"><i class="fas fa-cloud-upload-alt"></i></div>
                                <div class="upload-dropzone-text">
                                    <strong id="upload-label">Klik untuk pilih file foto / desain dari HP atau PC</strong>
                                    <span id="upload-sublabel">Foto (JPG, PNG, WEBP) atau PDF, TIFF, ZIP — Dikirim langsung via Website</span>
                                </div>
                                <input type="file" id="calc-file" accept=".jpg,.jpeg,.png,.webp,.pdf,.tiff,.tif,.zip" style="display:none;">
                            </div>
                            <div id="calc-upload-preview" class="calc-upload-preview" style="display:none;"></div>
                        </div>

                        <!-- Step 4: Catatan Khusus Cetak -->
                        <div class="calc-field-block">
                            <label class="calc-step-label" for="calc-notes">
                                <span class="calc-step-num">4</span>
                                Catatan untuk Operator
                                <span class="calc-optional-badge">Opsional</span>
                            </label>
                            <input type="text" id="calc-notes" class="calc-input" placeholder="Contoh: Warna merah dibuat pekat & ring sudut diperkuat">
                        </div>

                        <!-- Rincian Biaya & Tombol Aksi -->
                        <div class="calc-subtotal-box">
                            <div class="calc-subtotal-info">
                                <span class="calc-subtotal-caption">Estimasi Total Biaya</span>
                                <h2 id="calc-total-preview">Rp 0</h2>
                                <small id="calc-breakdown-text"></small>
                            </div>
                            <button type="submit" class="btn btn-primary btn-lg calc-submit-btn">
                                <i class="fas fa-cart-plus"></i> Masukkan Pesanan
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        `;

        function getSelectedFinishing() {
            const checked = container.querySelector('input[name="calc_finishing"]:checked');
            if (!checked) return { label: 'Standar Hasil Cetak', extra: 0 };
            return {
                label: checked.getAttribute('data-label') || 'Standar',
                extra: parseInt(checked.getAttribute('data-extra') || '0', 10) || 0
            };
        }

        function calculateLiveTotal() {
            const qtyInput = document.getElementById('calc-qty');
            const totalPreview = document.getElementById('calc-total-preview');
            const breakdownEl = document.getElementById('calc-breakdown-text');

            const qty = Math.max(minQty, parseInt(qtyInput ? qtyInput.value : minQty, 10) || minQty);
            const selectedOpt = getSelectedFinishing();

            const unitCost = Math.max(0, priceInfo.pricePerUnit + selectedOpt.extra);
            const total = unitCost * qty;

            if (totalPreview) totalPreview.textContent = formatRupiah(total);
            if (breakdownEl) {
                breakdownEl.textContent = `${formatRupiah(unitCost)} × ${qty} ${unitLabel} (${selectedOpt.label})`;
            }
            return total;
        }

        const qtyEl = document.getElementById('calc-qty');
        const btnMinus = document.getElementById('calc-qty-minus');
        const btnPlus = document.getElementById('calc-qty-plus');
        if (btnMinus && qtyEl) {
            btnMinus.addEventListener('click', () => {
                const cur = parseInt(qtyEl.value, 10) || minQty;
                qtyEl.value = Math.max(minQty, cur - 1);
                calculateLiveTotal();
            });
        }
        if (btnPlus && qtyEl) {
            btnPlus.addEventListener('click', () => {
                const cur = parseInt(qtyEl.value, 10) || minQty;
                qtyEl.value = Math.min(5000, cur + 1);
                calculateLiveTotal();
            });
        }

        if (qtyEl) {
            qtyEl.addEventListener('input', calculateLiveTotal);
            qtyEl.addEventListener('change', calculateLiveTotal);
        }

        container.querySelectorAll('input[name="calc_finishing"]').forEach(radio => {
            radio.addEventListener('change', () => {
                container.querySelectorAll('.calc-option-card').forEach(card => card.classList.remove('active'));
                const parentCard = radio.closest('.calc-option-card');
                if (parentCard) parentCard.classList.add('active');
                calculateLiveTotal();
            });
        });

        calculateLiveTotal();

        const dropzone = document.getElementById('upload-dropzone');
        const fileInput = document.getElementById('calc-file');
        const uploadLabel = document.getElementById('upload-label');
        const uploadPreviewBox = document.getElementById('calc-upload-preview');
        let uploadedFile = null;

        function clearUploadedFile() {
            uploadedFile = null;
            if (fileInput) fileInput.value = '';
            if (dropzone) {
                dropzone.classList.remove('has-file');
                dropzone.classList.remove('is-error');
            }
            if (uploadLabel) uploadLabel.textContent = 'Klik untuk pilih file foto / desain dari HP atau PC';
            if (uploadPreviewBox) {
                uploadPreviewBox.style.display = 'none';
                uploadPreviewBox.innerHTML = '';
            }
        }

        if (dropzone && fileInput) {
            dropzone.addEventListener('click', () => fileInput.click());
            fileInput.addEventListener('change', async () => {
                if (!fileInput.files || fileInput.files.length === 0) return;
                const rawFile = fileInput.files[0];
                dropzone.classList.remove('is-error');
                uploadLabel.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Memproses file untuk pengiriman website...`;
                try {
                    uploadedFile = await readAndOptimizeDesignFile(rawFile);
                    dropzone.classList.add('has-file');
                    const sizeKB = Math.max(1, Math.round((uploadedFile.sizeBytes || rawFile.size) / 1024));
                    const sizeText = sizeKB >= 1024 ? `${(sizeKB / 1024).toFixed(2)} MB` : `${sizeKB} KB`;
                    uploadLabel.innerHTML = `<i class="fas fa-check-circle" style="color:var(--success)"></i> ${Security.sanitizeHTML(uploadedFile.fileName)} (${sizeText})`;

                    if (uploadPreviewBox) {
                        const isImgPreview = uploadedFile.fileData && uploadedFile.fileData.startsWith('data:image/');
                        uploadPreviewBox.innerHTML = `
                            ${isImgPreview
                                ? `<img src="${uploadedFile.fileData}" alt="Pratinjau Foto" class="calc-upload-thumb">`
                                : `<div class="calc-upload-file-icon"><i class="fas fa-file-alt"></i></div>`}
                            <div class="calc-upload-meta">
                                <strong>${Security.sanitizeHTML(uploadedFile.fileName)}</strong>
                                <small><i class="fas fa-globe"></i> Siap dikirim via Website (${sizeText})</small>
                            </div>
                            <button type="button" class="btn btn-sm btn-outline" id="btn-clear-calc-file" title="Hapus / ganti file" style="color:#ef4444; border-color:rgba(239,68,68,0.4); padding:0.3rem 0.55rem;">
                                <i class="fas fa-times"></i>
                            </button>
                        `;
                        uploadPreviewBox.style.display = 'flex';
                        const clearBtn = document.getElementById('btn-clear-calc-file');
                        if (clearBtn) {
                            clearBtn.addEventListener('click', (ev) => {
                                ev.stopPropagation();
                                clearUploadedFile();
                            });
                        }
                    }
                } catch (err) {
                    clearUploadedFile();
                    dropzone.classList.add('is-error');
                    UI.showToast('File Tidak Dapat Diproses', err.message, 'error');
                }
            });
        }

        const form = document.getElementById('printing-custom-form');
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            if (!isFileOptional && (!uploadedFile || !uploadedFile.fileData)) {
                if (dropzone) dropzone.classList.add('is-error');
                UI.showToast('File Foto / Desain Wajib Diunggah 📄', 'Pengiriman file foto dan desain hanya dilakukan melalui website ini. Silakan pilih file terlebih dahulu.', 'warning');
                return;
            }

            const total = calculateLiveTotal();
            const qty = parseInt(document.getElementById('calc-qty').value, 10) || 1;
            const notes = document.getElementById('calc-notes').value;
            const finishingLabel = getSelectedFinishing().label;
            const fileName = uploadedFile ? uploadedFile.fileName : 'Tanpa File (Layanan Jasa)';
            const fileData = uploadedFile ? uploadedFile.fileData : null;
            const fileType = uploadedFile ? uploadedFile.fileType : null;

            const specs = `${finishingLabel} (×${qty} ${priceInfo.unit || 'pcs'})`;

            addCustomerCartItem({
                productId: product.id,
                name: product.name,
                specs,
                quantity: qty,
                price: total,
                fileName,
                fileType,
                fileData,
                notes: notes || '-'
            });

            UI.closeModal('service-calc-modal');
            UI.showToast('Pesanan Ditambahkan 🛒', `${product.name} masuk ke keranjang belanja`, 'success');
            setTimeout(() => {
                if (typeof UI !== 'undefined' && UI.openCart) {
                    UI.openCart();
                }
            }, 300);
        });

        UI.openModal('service-calc-modal');
    }

    // ─── Customer Cart Management ───
    function getCustomerCart() {
        return Security.safeGetStorage('dm_cust_cart') || [];
    }

    function saveCustomerCart(items) {
        Security.safeSetStorage('dm_cust_cart', items);
        updateCustomerCartBadge();
    }

    function addCustomerCartItem(item) {
        const cart = getCustomerCart();
        cart.push({
            id: 'ITM-' + Date.now().toString(36),
            ...item
        });
        saveCustomerCart(cart);
    }

    function removeCustomerCartItem(itemId) {
        const cart = getCustomerCart().filter(i => i.id !== itemId);
        saveCustomerCart(cart);
        renderCustomerCartDrawer();
    }

    function updateCustomerCartBadge() {
        const count = getCustomerCart().length;
        const badges = document.querySelectorAll('.cust-cart-count');
        badges.forEach(b => b.textContent = count);
    }

    function renderCustomerCartDrawer() {
        const container = document.getElementById('cust-cart-items');
        const totalEl = document.getElementById('cust-cart-total');
        if (!container) return;

        const cart = getCustomerCart();
        if (cart.length === 0) {
            container.innerHTML = `
                <div style="text-align: center; padding: 4rem 1.5rem; color: var(--text-tertiary);">
                    <i class="fas fa-shopping-basket" style="font-size: 3.5rem; margin-bottom: 1rem; opacity: 0.4;"></i>
                    <p style="font-weight:700; font-size:1.1rem; color:var(--text-secondary);">Keranjang pesanan masih kosong</p>
                    <span style="font-size:0.85rem;">Pilih layanan cetak pada katalog di atas untuk mulai order.</span>
                </div>
            `;
            if (totalEl) totalEl.textContent = 'Rp 0';
            return;
        }

        let total = 0;
        container.innerHTML = cart.map(item => {
            total += item.price;
            return `
                <div class="cart-item-card">
                    <div class="cart-item-header">
                        <strong>${Security.sanitizeHTML(item.name)}</strong>
                        <button type="button" class="btn-remove-item" data-cart-id="${item.id}" aria-label="Hapus item">
                            <i class="fas fa-trash-alt"></i>
                        </button>
                    </div>
                    <small class="cart-item-specs">${Security.sanitizeHTML(item.specs)}</small>
                    <div class="cart-item-file" style="display:flex; align-items:center; gap:0.5rem;">
                        ${(item.fileData && item.fileData.startsWith('data:image/'))
                            ? `<img src="${item.fileData}" alt="File" style="width:30px; height:30px; object-fit:cover; border-radius:4px; border:1px solid var(--border-color); flex-shrink:0;">`
                            : `<i class="fas fa-file-invoice" style="color:var(--accent-start)"></i>`}
                        <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">Website: ${Security.sanitizeHTML(item.fileName)}</span>
                    </div>
                    <div class="cart-item-subtotal">
                        <span>Biaya:</span>
                        <strong>${formatRupiah(item.price)}</strong>
                    </div>
                </div>
            `;
        }).join('');

        if (totalEl) totalEl.textContent = formatRupiah(total);

        container.querySelectorAll('.btn-remove-item').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-cart-id');
                removeCustomerCartItem(id);
            });
        });
    }

    // ─── Setup Search & Filter ───
    function setupSearchEvents() {
        const input = document.getElementById('cust-search-input');
        if (!input) return;

        input.addEventListener('input', () => {
            searchQuery = Security.sanitizeInput(input.value);
            renderProducts();
        });
    }

    function setupFilterEvents() {
        // Events attached dynamically in renderCategories
    }

    // ─── Setup Hero Bento Widgets ───
    function setupHeroBentoWidgets() {
        const lenInput = document.getElementById('hero-slider-len');
        const widInput = document.getElementById('hero-slider-wid');
        const lenVal = document.getElementById('hero-slider-len-val');
        const widVal = document.getElementById('hero-slider-wid-val');
        const areaEl = document.getElementById('hero-calc-area');
        const priceEl = document.getElementById('hero-calc-price');
        const orderBtn = document.getElementById('btn-hero-calc-order');
        const preflightBox = document.getElementById('hero-preflight-box');

        function updateHeroCalc() {
            if (!lenInput || !widInput) return;
            const len = parseFloat(lenInput.value) || 3;
            const wid = parseFloat(widInput.value) || 1;
            const area = (len * wid);
            if (lenVal) lenVal.textContent = len.toFixed(1) + ' m';
            if (widVal) widVal.textContent = wid.toFixed(1) + ' m';
            if (areaEl) areaEl.textContent = area.toFixed(2);
            const estimatedPrice = Math.round(area * 20000);
            if (priceEl) priceEl.textContent = formatRupiah(estimatedPrice);
        }

        if (lenInput && widInput) {
            lenInput.addEventListener('input', updateHeroCalc);
            widInput.addEventListener('input', updateHeroCalc);
            updateHeroCalc();
        }

        if (orderBtn) {
            orderBtn.addEventListener('click', () => {
                handleCustomerOrderClick('banner-flexi-standar');
            });
        }

        const quickTrackForm = document.getElementById('hero-quick-track-form');
        const quickTrackInput = document.getElementById('hero-tracker-input');
        if (quickTrackForm && quickTrackInput) {
            quickTrackForm.addEventListener('submit', (e) => {
                e.preventDefault();
                const val = Security.sanitizeInput(quickTrackInput.value).trim();
                const mainInput = document.getElementById('tracker-order-id');
                const mainBtn = document.getElementById('btn-track-order');
                const trackSec = document.getElementById('order-tracking-section');
                if (!val) {
                    if (trackSec) trackSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    if (mainInput) mainInput.focus();
                    UI.showToast('Masukkan ID Pesanan', 'Ketik nomor pesanan Anda untuk melacak proses cetak.', 'info');
                    return;
                }
                if (mainInput) mainInput.value = val;
                if (mainBtn) mainBtn.click();
                if (trackSec) trackSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
        }

        if (preflightBox) {
            preflightBox.addEventListener('click', () => {
                UI.showToast('Upload File via Website 📂', 'Pilih layanan cetak di katalog lalu unggah file foto atau desain Anda langsung melalui form pemesanan di website.', 'info');
            });
        }
    }

    // ─── Theme Toggle (Handled centrally by UI.setupThemeToggle in js/ui.js) ───
    function setupThemeToggle() {
        // Delegated to js/ui.js to prevent duplicate click listeners cancelling each other
    }

    // ─── Setup Order Tracking via Server API ───
    // ─── Helper Generator Struk m-BCA Demo untuk Tracking & Customer ───
    function generateBankReceiptCanvas(orderId, amount, paymentMethod) {
        const canvas = document.createElement('canvas');
        const width = 380;
        const height = 515;
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);

        const headerH = 95;
        const grad = ctx.createLinearGradient(0, 0, width, headerH);
        grad.addColorStop(0, '#005baa');
        grad.addColorStop(1, '#003e7e');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, headerH);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 22px "Segoe UI", Arial, sans-serif';
        ctx.fillText('BCA', 22, 38);

        ctx.font = '600 13px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = '#93c5fd';
        ctx.fillText('mobile', 70, 38);

        ctx.textAlign = 'right';
        ctx.font = 'bold 15px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('m-Transfer', width - 22, 38);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(32, 70, 9, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px Arial, sans-serif';
        ctx.fillText('✓', 28, 74);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 13px "Segoe UI", Arial, sans-serif';
        ctx.fillText('TRANSAKSI BERHASIL', 48, 74);

        const rows = [
            { label: 'TANGGAL & WAKTU', val: new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'medium' }) },
            { label: 'NO. REFERENSI', val: 'TRX-' + (Date.now().toString().slice(-8)) + '-' + Math.floor(1000 + Math.random() * 9000) },
            { label: 'BANK TUJUAN', val: 'BCA (014) - KCU JAKARTA' },
            { label: 'REKENING TUJUAN', val: '889-1029-3847' },
            { label: 'NAMA PENERIMA', val: 'PERCETAKAN GILAR MEDIA' },
            { label: 'NOMINAL TRANSFER', val: 'Rp ' + Number(amount || 0).toLocaleString('id-ID'), highlight: true },
            { label: 'BERITA / NO. PESANAN', val: orderId || 'DM-ONL-SAMPLE' },
            { label: 'JENIS TRANSAKSI', val: (paymentMethod || '').toLowerCase() === 'qris' ? 'QRIS Digital Auto Settlement' : 'Transfer Antar Rekening BCA' }
        ];

        let curY = headerH + 34;
        rows.forEach(r => {
            ctx.textAlign = 'left';
            ctx.font = '600 10.5px "Segoe UI", Arial, sans-serif';
            ctx.fillStyle = '#64748b';
            ctx.fillText(r.label, 24, curY);

            ctx.textAlign = 'right';
            if (r.highlight) {
                ctx.font = 'bold 15px "Segoe UI", Arial, sans-serif';
                ctx.fillStyle = '#0f172a';
            } else {
                ctx.font = '700 11.5px "Segoe UI", Arial, sans-serif';
                ctx.fillStyle = '#1e293b';
            }
            ctx.fillText(r.val, width - 24, curY);

            curY += 34;

            ctx.strokeStyle = '#f1f5f9';
            ctx.beginPath();
            ctx.moveTo(24, curY - 14);
            ctx.lineTo(width - 24, curY - 14);
            ctx.stroke();
        });

        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(20, curY + 6, width - 40, 68);
        ctx.strokeStyle = '#cbd5e1';
        ctx.strokeRect(20, curY + 6, width - 40, 68);

        ctx.textAlign = 'center';
        ctx.font = 'bold 11px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = '#047857';
        ctx.fillText('🔒 RESI SAH ELEKTRONIK BANK CENTRAL ASIA', width / 2, curY + 28);

        ctx.font = '10px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = '#64748b';
        ctx.fillText('Simpan struk ini sebagai bukti pembayaran percetakan Anda.', width / 2, curY + 44);
        ctx.fillText('Percetakan Gilar Media Payment System', width / 2, curY + 58);

        return canvas.toDataURL('image/jpeg', 0.92);
    }

    // ─── Pelacakan Status Pesanan & Validasi Finansial ───
    function setupOrderTracker() {
        const trackerInput = document.getElementById('tracker-order-id');
        const trackerBtn = document.getElementById('btn-track-order');
        const trackerResult = document.getElementById('tracker-result-box');

        if (!trackerBtn) return;

        trackerBtn.addEventListener('click', async () => {
            const orderId = Security.sanitizeInput(trackerInput.value).trim().toUpperCase();
            if (!orderId) {
                UI.showToast('Input Kosong', 'Masukkan nomor ID pesanan cetak Anda', 'warning');
                return;
            }

            trackerResult.innerHTML = `<div style="text-align:center; padding:1.5rem;"><i class="fas fa-spinner fa-spin" style="font-size:2rem; color:var(--accent-start)"></i><p style="margin-top:0.5rem;">Mencari data pesanan di database...</p></div>`;

            try {
                const [res, profileRes] = await Promise.all([
                    fetch('/api/orders'),
                    fetch('/api/store-profile').catch(() => null)
                ]);
                const data = await res.json();
                let storeProfile = Security.safeGetStorage('dm_store_profile') || {
                    storeName: 'PERCETAKAN GILAR MEDIA',
                    tagline: 'Solusi Percetakan Digital Modern',
                    address: 'Jl. Percetakan Utama No. 88, Jakarta',
                    phone: '(021) 555-8899',
                    whatsapp: '0812-3456-7890'
                };
                if (profileRes && profileRes.ok) {
                    const pData = await profileRes.json();
                    if (pData.success && pData.profile) {
                        storeProfile = { ...storeProfile, ...pData.profile };
                        Security.safeSetStorage('dm_store_profile', storeProfile);
                    }
                }
                const orders = data.orders || [];
                const found = orders.find(o => o.id === orderId);

                if (!found) {
                    trackerResult.innerHTML = `
                        <div class="alert alert-error">
                            <i class="fas fa-times-circle"></i>
                            <span>Pesanan dengan ID <strong>${Security.sanitizeHTML(orderId)}</strong> tidak ditemukan di database. Pastikan nomor order sesuai yang tercantum di nota.</span>
                        </div>
                    `;
                    return;
                }

                const stages = [
                    { id: 'Verifikasi Desain', icon: 'fas fa-file-check' },
                    { id: 'Antrian Mesin Cetak', icon: 'fas fa-list-ol' },
                    { id: 'Proses Printing', icon: 'fas fa-print' },
                    { id: 'Finishing & QC', icon: 'fas fa-cut' },
                    { id: 'Siap Diambil / Dikirim', icon: 'fas fa-box-check' },
                    { id: 'Selesai (Sudah Diambil)', icon: 'fas fa-handshake' }
                ];

                let currentIdx = stages.findIndex(s => s.id === found.status);
                if (currentIdx === -1 && found.status === 'Antrian Mesin') currentIdx = 1;
                if (currentIdx === -1 && found.status === 'Selesai') currentIdx = 5;
                if (currentIdx === -1) currentIdx = 2;

                const pStatus = found.paymentStatus || (found.paymentType === 'dp' ? 'dp_dibayar' : (found.channel === 'offline' ? 'lunas' : 'belum_bayar'));
                const total = found.total || 0;
                const amountPaid = found.amountPaid !== undefined ? found.amountPaid : (pStatus === 'dp_dibayar' ? Math.round(total * 0.5) : (pStatus === 'lunas' ? total : 0));
                const remainingBalance = found.remainingBalance !== undefined ? found.remainingBalance : (total - amountPaid);

                // Badge Pembayaran
                let payBadge = '';
                if (pStatus === 'lunas') {
                    payBadge = '<span class="badge" style="background:rgba(16,185,129,0.18); color:#10b981; border:1px solid #10b981; font-weight:800; font-size:0.8rem;"><i class="fas fa-check-circle"></i> LUNAS (100%)</span>';
                } else if (pStatus === 'dp_dibayar') {
                    payBadge = '<span class="badge" style="background:rgba(245,158,11,0.18); color:#f59e0b; border:1px solid #f59e0b; font-weight:800; font-size:0.8rem;"><i class="fas fa-hourglass-half"></i> DP 50% DITERIMA</span>';
                } else if (pStatus === 'menunggu_verifikasi') {
                    payBadge = '<span class="badge" style="background:rgba(245,158,11,0.2); color:#f59e0b; border:1px solid #f59e0b; font-weight:800; font-size:0.8rem;"><i class="fas fa-clock fa-spin"></i> MENUNGGU VERIFIKASI TOKO</span>';
                } else {
                    payBadge = '<span class="badge" style="background:rgba(239,68,68,0.18); color:#ef4444; border:1px solid #ef4444; font-weight:800; font-size:0.8rem;"><i class="fas fa-times-circle"></i> BELUM BAYAR</span>';
                }

                // Kotak Aksi Finansial (Pelunasan atau Unggah Bukti)
                let actionBoxHTML = '';
                if (pStatus === 'dp_dibayar' && remainingBalance > 0) {
                    actionBoxHTML = `
                        <div style="margin-top:1rem; padding:0.85rem; background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.3); border-radius:var(--radius-md); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem;">
                            <div style="font-size:0.82rem; color:var(--text-secondary);">
                                <strong style="color:#f59e0b;"><i class="fas fa-coins"></i> Pelunasan Sisa DP 50%</strong>
                                <div>Sisa tagihan sebesar <strong style="color:#ef4444;">${formatRupiah(remainingBalance)}</strong> dapat dilunasi sekarang atau saat pengambilan di toko.</div>
                            </div>
                            <button type="button" class="btn btn-warning btn-sm" id="btn-tracker-settle" style="font-weight:800; font-size:0.85rem;">
                                <i class="fas fa-credit-card"></i> Lunasi Sisa Tagihan Sekarang
                            </button>
                        </div>
                    `;
                } else if (pStatus === 'menunggu_verifikasi') {
                    actionBoxHTML = `
                        <div style="margin-top:1rem; padding:0.85rem; background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.3); border-radius:var(--radius-md); display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.75rem;">
                            <div style="font-size:0.82rem; color:var(--text-secondary); display:flex; align-items:center; gap:0.5rem;">
                                <i class="fas fa-hourglass-half fa-spin" style="color:#f59e0b; font-size:1.3rem;"></i>
                                <div>
                                    <strong style="color:#f59e0b;">Bukti Pembayaran Terkirim</strong>
                                    <div>Struk sedang diverifikasi oleh admin toko sebelum dikirim ke mesin cetak.</div>
                                </div>
                            </div>
                            ${found.paymentProof && found.paymentProof.image ? `
                                <button type="button" class="btn btn-outline btn-sm" id="btn-tracker-view-proof" style="font-size:0.78rem;">
                                    <i class="fas fa-image"></i> Lihat Bukti Terlampir
                                </button>
                            ` : ''}
                        </div>
                    `;
                } else if (pStatus === 'belum_bayar') {
                    actionBoxHTML = `
                        <div style="margin-top:1rem; padding:0.85rem; background:rgba(239,68,68,0.08); border:1px solid rgba(239,68,68,0.3); border-radius:var(--radius-md);">
                            <div style="font-size:0.82rem; color:var(--text-secondary); margin-bottom:0.6rem;">
                                <strong style="color:#ef4444;"><i class="fas fa-exclamation-triangle"></i> Menunggu Konfirmasi Bukti Pembayaran</strong>
                                <div>Silakan lakukan transfer atau scan QRIS, lalu kirim bukti agar pesanan segera dicetak.</div>
                            </div>
                            <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
                                <button type="button" class="btn btn-outline btn-sm" id="btn-tracker-sim-proof" style="color:#818cf8; border-color:#6366f1; font-weight:800; font-size:0.8rem;">
                                    <i class="fas fa-bolt"></i> ⚡ Pasang Contoh Struk & Konfirmasi (Demo Sidang)
                                </button>
                            </div>
                        </div>
                    `;
                } else {
                    actionBoxHTML = `
                        <div style="margin-top:1rem; padding:0.75rem 1rem; background:rgba(16,185,129,0.08); border:1px solid rgba(16,185,129,0.3); border-radius:var(--radius-md); display:flex; align-items:center; gap:0.5rem; font-size:0.84rem; color:#10b981;">
                            <i class="fas fa-check-circle" style="font-size:1.1rem;"></i>
                            <span>Pembayaran pesanan ini telah <strong>LUNAS 100%</strong>. Terima kasih telah mencetak di Percetakan Gilar Media!</span>
                        </div>
                    `;
                }

                const custName = found.customer && found.customer.name ? found.customer.name : 'Pelanggan';
                const custPhone = found.customer && found.customer.phone ? found.customer.phone : '-';
                const custAddress = found.customer && found.customer.address ? found.customer.address : '-';
                let storeWaClean = String(storeProfile.whatsapp || '081234567890').replace(/[^0-9]/g, '');
                if (storeWaClean.startsWith('0')) storeWaClean = '62' + storeWaClean.slice(1);
                const trackerWaMsg = encodeURIComponent(
                    `Halo *${storeProfile.storeName || 'Percetakan Gilar Media'}*, saya *${custName}* ingin menanyakan / konfirmasi pesanan dengan No. Order *${found.id}* (Status saat ini: ${found.status}). Terima kasih!`
                );
                const trackerWaUrl = `https://wa.me/${storeWaClean}?text=${trackerWaMsg}`;

                trackerResult.innerHTML = `
                    <div class="tracker-card">
                        <!-- Kop Toko Dinamis -->
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.75rem; padding-bottom:0.85rem; margin-bottom:0.95rem; border-bottom:1px dashed var(--border-color);">
                            <div>
                                <div style="font-size:0.92rem; font-weight:800; color:var(--text-primary); display:flex; align-items:center; gap:0.45rem;">
                                    <i class="fas fa-print" style="color:var(--accent-start);"></i> ${Security.sanitizeHTML(storeProfile.storeName)}
                                </div>
                                <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:3px; line-height:1.45;">
                                    <i class="fas fa-map-marker-alt" style="color:var(--accent-start);"></i> ${Security.sanitizeHTML(storeProfile.address)}<br>
                                    <i class="fab fa-whatsapp" style="color:#10b981;"></i> WA: ${Security.sanitizeHTML(storeProfile.whatsapp)}${storeProfile.phone ? ` &nbsp;|&nbsp; <i class="fas fa-phone-alt"></i> ${Security.sanitizeHTML(storeProfile.phone)}` : ''}
                                </div>
                            </div>
                            <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
                                <a href="${trackerWaUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-sm" style="background:linear-gradient(135deg,#25D366,#128C7E); color:#ffffff; font-weight:700; font-size:0.8rem; border:none; display:inline-flex; align-items:center; gap:0.4rem;">
                                    <i class="fab fa-whatsapp"></i> Chat WA Toko
                                </a>
                                <button type="button" class="btn btn-outline btn-sm" id="btn-tracker-print-nota" style="font-weight:700; font-size:0.8rem;">
                                    <i class="fas fa-print"></i> Cetak / Simpan Nota
                                </button>
                            </div>
                        </div>

                        <div class="tracker-card-header">
                            <div>
                                <strong style="font-size:1.15rem; color:var(--accent-start); font-family:var(--font-mono);">${found.id}</strong> — <span class="badge ${found.channel === 'online' ? 'badge-new' : 'badge-hot'}">${(found.channel || 'OFFLINE').toUpperCase()}</span>
                                <p style="font-size:0.8rem; color:var(--text-tertiary); margin-top:2px;">Waktu Pemesanan: ${new Date(found.createdAt).toLocaleString('id-ID')}</p>
                            </div>
                            <span class="badge badge-new" style="font-size:0.88rem; padding:0.4rem 0.95rem;">
                                <i class="fas ${found.status === 'Selesai (Sudah Diambil)' ? 'fa-check-double' : 'fa-circle-notch fa-spin'}"></i> ${Security.sanitizeHTML(found.status)}
                            </span>
                        </div>
                        
                        <!-- Progress Stepper -->
                        <div class="tracker-stepper">
                            ${stages.map((st, i) => `
                                <div class="tracker-step ${i <= currentIdx ? 'done' : ''} ${i === currentIdx ? 'active' : ''}">
                                    <div class="tracker-icon"><i class="${st.icon}"></i></div>
                                    <span>${st.id}</span>
                                </div>
                            `).join('')}
                        </div>

                        <!-- Data Pemesan, Alamat & Rincian Cetak -->
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:0.85rem; margin-top:0.5rem;">
                            <div style="background:var(--bg-tertiary); border:1px solid var(--border-color); padding:1rem; border-radius:0.65rem; font-size:0.85rem; line-height:1.6;">
                                <div style="font-size:0.74rem; font-weight:800; letter-spacing:0.5px; color:var(--accent-start); text-transform:uppercase; margin-bottom:0.45rem;">
                                    <i class="fas fa-user"></i> Data Pemesan & Alamat
                                </div>
                                <p style="margin:0.2rem 0;"><strong>Nama:</strong> ${Security.sanitizeHTML(custName)}</p>
                                <p style="margin:0.2rem 0;"><strong>WhatsApp:</strong> ${Security.sanitizeHTML(custPhone)}</p>
                                <p style="margin:0.2rem 0;"><strong>Alamat:</strong> ${Security.sanitizeHTML(custAddress)}</p>
                                <p style="margin:0.2rem 0;"><strong>Pengambilan:</strong> ${Security.sanitizeHTML(found.deliveryMethod || 'Ambil di Toko')}</p>
                            </div>
                            <div style="background:var(--bg-tertiary); border:1px solid var(--border-color); padding:1rem; border-radius:0.65rem; font-size:0.85rem; line-height:1.6;">
                                <div style="font-size:0.74rem; font-weight:800; letter-spacing:0.5px; color:#f59e0b; text-transform:uppercase; margin-bottom:0.45rem;">
                                    <i class="fas fa-layer-group"></i> Rincian Item Cetak
                                </div>
                                <ul style="margin:0; padding-left:1.1rem; display:flex; flex-direction:column; gap:0.35rem;">
                                    ${(found.items || []).map((it, idx) => `
                                        <li>
                                            <strong>${Security.sanitizeHTML(it.name)}</strong> — <span style="color:var(--text-secondary);">${Security.sanitizeHTML(it.specs || '-')}</span>
                                            ${it.fileName ? `<div style="font-size:0.76rem; color:var(--accent-start); margin-top:2px; display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap;"><span><i class="fas fa-paperclip"></i> ${Security.sanitizeHTML(it.fileName)}</span>${it.fileData ? `<button type="button" class="btn btn-outline btn-sm btn-tracker-view-item-file" data-item-idx="${idx}" style="font-size:0.7rem; padding:1px 7px;">Lihat File</button>` : ''}</div>` : ''}
                                        </li>
                                    `).join('')}
                                </ul>
                            </div>
                        </div>

                        <!-- Kartu Status Pembayaran & Tagihan Terpadu -->
                        <div style="background:var(--bg-secondary); border:1.5px solid var(--border-color); border-radius:var(--radius-lg); padding:1.25rem; margin-top:1.25rem;">
                            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.85rem; padding-bottom:0.6rem; border-bottom:1px solid var(--border-color);">
                                <div style="font-weight:800; font-size:0.95rem; color:var(--text-primary); display:flex; align-items:center; gap:0.45rem;">
                                    <i class="fas fa-wallet" style="color:var(--accent-start);"></i> Status Pembayaran & Tagihan
                                </div>
                                ${payBadge}
                            </div>

                            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:0.75rem; font-size:0.85rem;">
                                <div>
                                    <span style="color:var(--text-secondary); font-size:0.78rem;">Total Transaksi:</span>
                                    <div style="font-weight:800; font-size:1.05rem; color:var(--text-primary); font-family:var(--font-mono);">${formatRupiah(total)}</div>
                                </div>
                                <div>
                                    <span style="color:var(--text-secondary); font-size:0.78rem;">Uang Masuk (Terbayar):</span>
                                    <div style="font-weight:800; font-size:1.05rem; color:#10b981; font-family:var(--font-mono);">${formatRupiah(amountPaid)}</div>
                                </div>
                                <div>
                                    <span style="color:var(--text-secondary); font-size:0.78rem;">Sisa Tagihan (Piutang):</span>
                                    <div style="font-weight:800; font-size:1.05rem; color:${remainingBalance > 0 ? '#ef4444' : '#10b981'}; font-family:var(--font-mono);">${formatRupiah(remainingBalance)}</div>
                                </div>
                            </div>

                            ${actionBoxHTML}
                        </div>
                    </div>
                `;

                // Wire Cetak / Simpan Nota Pelanggan
                const printNotaBtn = document.getElementById('btn-tracker-print-nota');
                if (printNotaBtn) {
                    printNotaBtn.addEventListener('click', () => {
                        const win = window.open('', '_blank', 'width=820,height=900');
                        if (!win) {
                            UI.showToast('Pop-up Diblokir', 'Izinkan pop-up browser untuk mencetak nota.', 'warning');
                            return;
                        }
                        const itemsRows = (found.items || []).map((it, idx) => {
                            const qty = it.quantity || 1;
                            const unitPrice = it.price ? Math.round(it.price / qty) : 0;
                            return `
                                <tr>
                                    <td style="text-align:center;">${idx + 1}</td>
                                    <td><strong>${Security.sanitizeHTML(it.name)}</strong><br><small style="color:#475569;">${Security.sanitizeHTML(it.specs || '-')}</small></td>
                                    <td style="text-align:center;">${qty}</td>
                                    <td style="text-align:right;">${formatRupiah(unitPrice)}</td>
                                    <td style="text-align:right; font-weight:700;">${formatRupiah(it.price || 0)}</td>
                                </tr>
                            `;
                        }).join('');

                        const statusLabel = pStatus === 'lunas' ? 'LUNAS (100%)' : (pStatus === 'dp_dibayar' ? 'DP 50% DITERIMA' : 'BELUM BAYAR');
                        const statusColor = pStatus === 'lunas' ? '#16a34a' : (pStatus === 'dp_dibayar' ? '#d97706' : '#dc2626');

                        win.document.write(`
                            <!DOCTYPE html>
                            <html lang="id">
                            <head>
                                <meta charset="UTF-8">
                                <title>Nota Pesanan ${Security.sanitizeHTML(found.id)} — ${Security.sanitizeHTML(storeProfile.storeName)}</title>
                                <style>
                                    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #f8fafc; }
                                    .sheet { max-width: 740px; margin: 0 auto; background: #fff; padding: 28px 32px; border: 1px solid #e2e8f0; border-radius: 10px; }
                                    .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 18px; gap: 16px; }
                                    .brand h2 { margin: 0 0 4px 0; font-size: 20px; }
                                    .brand p { margin: 2px 0; font-size: 12px; color: #475569; line-height: 1.45; }
                                    .doc-title { text-align: right; }
                                    .doc-title h1 { margin: 0; font-size: 20px; color: #4f46e5; }
                                    .doc-title p { margin: 3px 0 0 0; font-size: 12px; color: #475569; }
                                    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; margin-bottom: 18px; font-size: 12.5px; }
                                    .meta h4 { margin: 0 0 8px 0; font-size: 11px; color: #4f46e5; letter-spacing: 0.5px; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
                                    .row { display: grid; grid-template-columns: 92px 1fr; gap: 6px; padding: 2px 0; }
                                    .row span:first-child { color: #64748b; }
                                    table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 12.5px; }
                                    th { background: #f1f5f9; text-align: left; padding: 9px 10px; border-bottom: 2px solid #cbd5e1; }
                                    td { padding: 9px 10px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
                                    .totals { margin-left: auto; width: 290px; font-size: 13px; }
                                    .t-row { display: flex; justify-content: space-between; padding: 5px 0; }
                                    .t-grand { border-top: 2px solid #0f172a; border-bottom: 2px solid #0f172a; font-weight: 800; font-size: 15px; margin: 4px 0; padding: 7px 0; }
                                    .stamp { display: inline-block; padding: 5px 14px; border: 2px solid ${statusColor}; color: ${statusColor}; font-weight: 800; border-radius: 5px; font-size: 13px; margin-top: 10px; }
                                    .foot { margin-top: 22px; padding-top: 10px; border-top: 1px dashed #cbd5e1; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
                                    @media print { body { background: #fff; padding: 0; } .sheet { border: none; padding: 0; } .no-print { display: none; } }
                                </style>
                            </head>
                            <body>
                                <div class="sheet">
                                    <div class="head">
                                        <div class="brand">
                                            <h2>${Security.sanitizeHTML(storeProfile.storeName)}</h2>
                                            <p>${Security.sanitizeHTML(storeProfile.tagline || 'Solusi Percetakan Digital Modern')}</p>
                                            <p>${Security.sanitizeHTML(storeProfile.address)}</p>
                                            <p>WhatsApp: ${Security.sanitizeHTML(storeProfile.whatsapp)}${storeProfile.phone ? ` | Telp: ${Security.sanitizeHTML(storeProfile.phone)}` : ''}</p>
                                        </div>
                                        <div class="doc-title">
                                            <h1>NOTA PESANAN</h1>
                                            <p><strong>${Security.sanitizeHTML(found.id)}</strong></p>
                                            <p>${new Date(found.createdAt).toLocaleString('id-ID')}</p>
                                        </div>
                                    </div>
                                    <div class="meta">
                                        <div>
                                            <h4>Data Pelanggan</h4>
                                            <div class="row"><span>Nama</span><strong>${Security.sanitizeHTML(custName)}</strong></div>
                                            <div class="row"><span>WhatsApp</span><span>${Security.sanitizeHTML(custPhone)}</span></div>
                                            <div class="row"><span>Alamat</span><span>${Security.sanitizeHTML(custAddress)}</span></div>
                                            <div class="row"><span>Pengambilan</span><span>${Security.sanitizeHTML(found.deliveryMethod || 'Ambil di Toko')}</span></div>
                                        </div>
                                        <div>
                                            <h4>Status Pesanan</h4>
                                            <div class="row"><span>Saluran</span><strong>${found.channel === 'online' ? 'Toko Online Web' : 'Kasir Toko Offline'}</strong></div>
                                            <div class="row"><span>Produksi</span><strong>${Security.sanitizeHTML(found.status)}</strong></div>
                                            <div class="row"><span>Pembayaran</span><strong style="color:${statusColor};">${statusLabel}</strong></div>
                                        </div>
                                    </div>
                                    <table>
                                        <thead>
                                            <tr>
                                                <th style="width:36px; text-align:center;">No</th>
                                                <th>Item Layanan & Spesifikasi</th>
                                                <th style="width:55px; text-align:center;">Qty</th>
                                                <th style="width:110px; text-align:right;">Harga</th>
                                                <th style="width:120px; text-align:right;">Subtotal</th>
                                            </tr>
                                        </thead>
                                        <tbody>${itemsRows}</tbody>
                                    </table>
                                    <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:16px;">
                                        <div><span class="stamp">${statusLabel}</span></div>
                                        <div class="totals">
                                            <div class="t-row t-grand"><span>TOTAL TAGIHAN</span><span>${formatRupiah(total)}</span></div>
                                            <div class="t-row"><span>Terbayar</span><strong style="color:#16a34a;">${formatRupiah(amountPaid)}</strong></div>
                                            <div class="t-row"><span>Sisa Tagihan</span><strong style="color:${remainingBalance > 0 ? '#dc2626' : '#16a34a'};">${formatRupiah(remainingBalance)}</strong></div>
                                        </div>
                                    </div>
                                    <div class="foot">
                                        <span>Simpan nota ini sebagai bukti sah pengambilan pesanan cetak.</span>
                                        <span>${Security.sanitizeHTML(storeProfile.storeName)}</span>
                                    </div>
                                    <div class="no-print" style="text-align:right; margin-top:18px;">
                                        <button onclick="window.print()" style="padding:10px 18px; background:#4f46e5; color:#fff; border:none; border-radius:6px; font-weight:700; cursor:pointer;">Cetak / Simpan PDF</button>
                                    </div>
                                </div>
                            </body>
                            </html>
                        `);
                        win.document.close();
                    });
                }

                // Wire Pelunasan DP dari Tracker
                const settleBtn = document.getElementById('btn-tracker-settle');
                if (settleBtn) {
                    settleBtn.addEventListener('click', async () => {
                        if (!confirm(`Konfirmasi pelunasan sisa tagihan sebesar ${formatRupiah(remainingBalance)} untuk pesanan ${found.id} via QRIS / Transfer?`)) {
                            return;
                        }
                        settleBtn.disabled = true;
                        settleBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Memproses Pelunasan...';
                        try {
                            const pRes = await fetch('/api/orders/settle-payment', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ orderId: found.id, paymentMethod: 'qris' })
                            });
                            const pData = await pRes.json();
                            if (pData.success) {
                                UI.showToast('Pelunasan Berhasil 🎉', `Pesanan ${found.id} telah LUNAS 100%!`, 'success');
                                trackerBtn.click();
                            } else {
                                UI.showToast('Gagal Pelunasan', pData.message, 'error');
                                settleBtn.disabled = false;
                            }
                        } catch (err) {
                            UI.showToast('Kesalahan Jaringan', err.message, 'error');
                            settleBtn.disabled = false;
                        }
                    });
                }

                // Wire Demo Sim Bukti Bayar dari Tracker
                const simProofBtn = document.getElementById('btn-tracker-sim-proof');
                if (simProofBtn) {
                    simProofBtn.addEventListener('click', async () => {
                        simProofBtn.disabled = true;
                        simProofBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Mengirim Struk Contoh...';
                        const proofUrl = generateBankReceiptCanvas(found.id, found.amountPaid || found.total, found.paymentMethod);
                        try {
                            const uRes = await fetch('/api/orders/upload-payment-proof', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    orderId: found.id,
                                    proofImage: proofUrl,
                                    note: 'Struk contoh dikirim via Pelacakan Pesanan'
                                })
                            });
                            const uData = await uRes.json();
                            if (uData.success) {
                                UI.showToast('Struk Terkirim ⚡', 'Bukti bayar m-BCA berhasil dikirim! Menunggu ACC toko.', 'success');
                                trackerBtn.click();
                            } else {
                                UI.showToast('Gagal', uData.message, 'error');
                                simProofBtn.disabled = false;
                            }
                        } catch (err) {
                            UI.showToast('Kesalahan Jaringan', err.message, 'error');
                            simProofBtn.disabled = false;
                        }
                    });
                }

                // Wire Lihat Bukti Struk Terlampir
                const viewProofBtn = document.getElementById('btn-tracker-view-proof');
                if (viewProofBtn && found.paymentProof && found.paymentProof.image) {
                    viewProofBtn.addEventListener('click', () => {
                        openUploadedFileInTab(`bukti-bayar-${found.id}.jpg`, found.paymentProof.image);
                    });
                }

                // Wire Lihat File Foto / Desain per Item
                trackerResult.querySelectorAll('.btn-tracker-view-item-file').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const idx = parseInt(btn.getAttribute('data-item-idx'), 10);
                        const item = (found.items || [])[idx];
                        if (item && item.fileData) {
                            openUploadedFileInTab(item.fileName, item.fileData);
                        }
                    });
                });

            } catch (err) {
                trackerResult.innerHTML = `<div class="alert alert-error">Gagal mengambil data dari server: ${err.message}</div>`;
            }
        });
    }

    document.addEventListener('DOMContentLoaded', init);

    return {
        init,
        render,
        getCustomerCart,
        renderCustomerCartDrawer,
        openServiceCalculatorModal,
        get pendingProductId() { return pendingProductId; },
        set pendingProductId(val) { pendingProductId = val; }
    };
})();
