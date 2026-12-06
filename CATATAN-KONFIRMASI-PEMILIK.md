# Catatan Konfirmasi Proses Bisnis — Percetakan Gilar Media

Dokumen ini berisi daftar pertanyaan untuk dikonfirmasi kepada **Pemilik Usaha Percetakan Gilar Media** agar alur website (Pelanggan, Kasir POS, dan Master Admin) 100% sesuai dengan operasional nyata di toko.

---

## 1. Alur Antrian Produksi (Pelanggan Online vs Datang Langsung)
- [x] **Aturan Antrian Mesin (Dikonfirmasi Pemilik)**: Bersifat **fleksibel tergantung konsumen**.
  - **Sudah Diterapkan (Priority-FIFO Hybrid Queue)**: Kasir POS memiliki pilihan 1-klik **`Antrian Mesin`** (ikut antrian gabungan FIFO bersama pesanan online) atau **`Langsung Cetak`** (jalur `⚡ PRIORITAS` bagi konsumen yang menunggu di tempat).
- [ ] **Tahapan Status Produksi**: Apakah urutan tahapan berikut sudah sesuai dengan proses kerja di workshop?
  1. `Verifikasi Desain` *(pesanan online masuk)*
  2. `Antrian Mesin` *(sudah ACC bayar / siap masuk antrian cetak)*
  3. `Proses Printing` *(sedang dicetak di mesin)*
  4. `Finishing & QC` *(potong, laminasi, mata ayam, cek kualitas)*
  5. `Siap Diambil / Dikirim` *(barang selesai, menunggu diambil)*
  6. `Selesai (Sudah Diambil)` *(sudah diserahkan ke pelanggan)*

---

## 2. Hak Akses Perubahan Status Produksi (Master Admin vs Kasir)
- [ ] Di halaman **Master Admin** (tabel *Riwayat Semua Transaksi*), kolom **Status Produksi** sebaiknya:
  - **Opsi A (Pantauan Saja / Read-Only)**: Hanya Kasir/Operator mesin yang mengubah status produksi; Pemilik cukup memantau.
  - **Opsi B (Bisa Diubah Admin Juga)**: Pemilik/Master Admin juga diberi dropdown untuk mengubah status produksi langsung dari Dashboard Admin.

---

## 3. Aturan Pembayaran, DP & Pelunasan
- [ ] **Minimal Order DP 50%**: Saat ini di website, opsi bayar DP 50% aktif untuk pesanan minimal **Rp 100.000**. Apakah nominal ini sudah sesuai kebijakan Percetakan Gilar Media?
- [ ] **Pelunasan Sebelum Diambil**: Saat ini sistem menahan status `Sudah Diambil` jika masih ada sisa DP/belum lunas. Apakah memang wajib lunas sebelum barang boleh dibawa pulang?
- [ ] **DP untuk Pelanggan Offline**: Apakah pelanggan datang langsung di kasir selalu bayar lunas 100%, atau kadang boleh bayar DP juga?

---

## 4. Data Resmi Toko (Pengganti Data Demo)
Data berikut bisa langsung dimasukkan lewat menu **Master Admin** (`Profil & Info Toko` & `Pengaturan Rekening & QRIS`) maupun dijadikan data bawaan permanen:
- [ ] **Alamat Lengkap Workshop**: `................................................`
- [ ] **No. Telepon Toko**: `................................................`
- [ ] **No. WhatsApp Resmi Admin/Toko**: `................................................`
- [ ] **Jam Operasional (Senin–Sabtu & Minggu)**: `................................................`
- [ ] **Daftar Layanan Unggulan & Harga Resmi**: *(cek apakah daftar produk & harga di website sudah cocok)*
- [ ] **Rekening Bank & Gambar QRIS Resmi Toko**: *(opsional jika ingin dipakai operasional nyata)*

---

## Catatan Rencana Pembaruan Setelah Konfirmasi
- Menyesuaikan status awal pesanan offline kasir (`Antrian Mesin` vs `Proses Printing`) sesuai jawaban pemilik.
- Menambahkan tab filter **`Antrian Mesin`** di Portal Kasir jika memakai sistem antrian gabungan (FIFO).
- Merapikan tampilan badge warna kolom **`STATUS PRODUKSI`** di Master Admin (+ dropdown edit jika disetujui pemilik).

