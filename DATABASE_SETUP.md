# Menyiapkan Database MySQL

1. Buat database MySQL melalui panel hosting/phpMyAdmin.
2. Pilih database tersebut, lalu impor file `schema.sql`.
3. Salin `config.sample.php` menjadi `config.php`.
4. Isi `DB_HOST`, `DB_NAME`, `DB_USER`, dan `DB_PASS` sesuai informasi database dari hosting.
5. Pastikan `config.php` tidak diunggah ke repository publik. File tersebut sudah tercantum di `.gitignore`.
6. Buka aplikasi melalui `index.php` (bukan `index.html`). Endpoint `api.php` akan membaca dan menyimpan data proyek.

## Pengujian
- Buka `api.php`: respons GET yang normal berupa JSON dengan properti `ok` dan `state`.
- Tambah atau ubah tugas dari aplikasi, lalu periksa tabel `project_state` di phpMyAdmin.
- Muat ulang halaman. Data seharusnya dibaca kembali dari database.
- Ekspor/Impor JSON tetap tersedia sebagai fitur cadangan.

Jika database belum dikonfigurasi, aplikasi tetap dapat dibuka dan memakai penyimpanan lokal browser. Fitur penyimpanan lintas perangkat baru aktif setelah langkah konfigurasi selesai.
