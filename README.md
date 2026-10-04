# Gantt Project — Manajemen & Penjadwalan Proyek

Aplikasi web sederhana untuk **manajemen dan penjadwalan proyek** berdasarkan konsep
**Gantt Project** (tugas Sistem Informasi — Pertemuan 6).

Aplikasi berjalan **100% lokal di Windows** tanpa server dan tanpa instalasi apa pun:
cukup klik dua kali file `index.html`.

---

## Cara Menjalankan

1. Pastikan komputer memiliki browser (Chrome / Edge / Firefox).
2. Buka folder aplikasi, **klik dua kali `index.html`**.
3. Aplikasi terbuka dan langsung menampilkan **data contoh proyek**.

> Tidak perlu `npm`, `python`, XAMPP, atau koneksi internet.
> Data tersimpan otomatis di `localStorage` browser, jadi tetap ada setelah browser ditutup.

---

## Fitur

| No | Fitur | Keterangan |
|----|-------|------------|
| 1 | **CRUD tugas** | Tambah, edit (nama, durasi, progress, penanggung jawab), hapus tugas & sub-tugas |
| 2 | **Struktur WBS** | Tugas induk ↔ sub-tugas, penomoran WBS otomatis (1, 1.1, 1.1.1), bisa dilipat |
| 3 | **Diagram Gantt** | Batang horizontal per tugas di atas sumbu waktu (bulan + hari), weekend ter-highlight |
| 4 | **Dependency (Finish-to-Start)** | Pilih tugas yang harus selesai lebih dulu; digambar sebagai garis berpanah |
| 5 | **Penjadwalan otomatis** | Tanggal mulai/selesai dihitung ulang otomatis saat durasi/dependency/tanggal diubah |
| 6 | **Milestone** | Tugas berdurasi 0 ditampilkan sebagai belah ketupat oranye |
| 7 | **Zoom timeline** | 5 level (6–32 px/hari) |
| 8 | **Penyimpanan otomatis** | localStorage + **Ekspor/Impor JSON** untuk backup atau pengumpulan tugas |
| 9 | **Indikator keterlambatan** | Batang merah bila tugas belum 100% tetapi sudah lewat tanggal selesainya |
| 10 | **Jalur kritis** *(opsional)* | Centang "Jalur Kritis" untuk menyorot task dengan slack = 0 |
| 11 | **Penanda hari ini** | Garis merah putus-putus pada posisi tanggal hari ini |
| 12 | **Statistik proyek** | Jumlah tugas, rata-rata progress, durasi, rentang tanggal |

**Interaksi:** edit langsung di tabel (klik sel), geser batang untuk memindahkan jadwal,
tarik tepi kanan batang untuk mengubah durasi, tombol **+** pada baris untuk sub-tugas,
tombol **Dep** untuk dependensi.

---

## Struktur Aplikasi

```
gantt-project/
├── index.html          # Halaman utama: toolbar, tabel WBS, area Gantt, modal
├── css/
│   └── style.css       # Gaya layout sticky (tabel kiri | timeline kanan), batang, modal
├── js/
│   ├── store.js        # Model data + localStorage + ekspor/impor JSON + data contoh
│   ├── scheduler.js    # Penjadwalan: topological sort, forward pass, jalur kritis
│   ├── table.js        # Render & edit tabel WBS (flatten pohon, event delegation)
│   ├── gantt.js        # Render timeline, batang, garis dependency, drag & zoom
│   └── app.js          # Controller: toolbar, modal, statistik, koordinasi modul
└── README.md
```

---

## Konsep yang Diterapkan (sesuai materi)

1. **Work Breakdown Structure (WBS)** — proyek dipecah menjadi tugas dan sub-tugas
   hingga pekerjaan tingkat lapangan.
2. **Diagram Gantt** — representasi grafis jadwal: sumbu horizontal = waktu,
   tiap tugas = batang; panjang batang = durasi;isi batang = progress.
3. **Dependency / Hubungan Tugas** — pola *Finish-to-Start*: tugas B mulai setelah
   tugas A selesai (`start_B ≥ finish_A + 1 hari`).
4. **Penjadwalan otomatis (scheduling)** — tanggal dihitung dengan *forward pass*:
   `start = max(tanggal manual/awal proyek, semua(finish dependency + 1))`.
5. **Jalur kritis (critical path)** — *backward pass*: `latestFinish = min(latestStart penerus − 1)`,
   slack = latest start − earliest start; **slack ≤ 0 → jalur kritis** (ditandai merah).
6. **Ringkasan (summary)** — tugas induk tidak dijadwalkan sendiri; tanggal, durasi, dan
   progress-nya **dirangkum dari sub-tugas** (tanggal = min mulai … max selesai,
   progress = rata-rata berbobot durasi).

## Alur Penjadwalan

```
dependensi  ──►  topological sort (Kahn)
                      │
              forward pass: hitung start/finish tiap tugas
                      │
              agregasi tugas induk (dari anak-anak)
                      │
              backward pass: latest start → slack → jalur kritis
                      │
              render tabel + diagram Gantt + garis dependency
```

Setiap perubahan (edit, drag, hapus, impor) → `Store.commit()` → hitung ulang jadwal → render ulang → simpan ke localStorage.

## Ekspor / Impor

- **Ekspor JSON** mengunduh file `proyek-gantt.json` (berisi seluruh tugas & struktur).
- **Impor JSON** membaca kembali file tersebut (dengan validasi format & sanitasi field).
