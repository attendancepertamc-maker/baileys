# WhatsApp SaaS Portal

Portal MVP multi-tenant menggunakan Node.js, Express, EJS, MySQL, dan Baileys. Setiap akun memiliki satu sesi WhatsApp. MVP mendukung pairing QR dan pengiriman pesan manual satu penerima setiap kali; tidak ada broadcast, bulk messaging, atau billing.

## Persyaratan

- Node.js 20 atau lebih baru
- MySQL 8 atau kompatibel dengan InnoDB
- Nomor WhatsApp yang dapat dipasangkan

## Menjalankan lokal

1. Buat database dan tabel:

   ```sh
   mysql -u root -p < database/schema.sql
   ```

2. Salin `.env.example` menjadi `.env`, lalu isi kredensial MySQL. Atur `SESSION_SECRET` ke string acak sekurangnya 32 karakter dan `AUTH_ENCRYPTION_KEY` ke 64 digit heksadesimal acak (32 byte). Contoh untuk menghasilkan kunci enkripsi:

   ```sh
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

3. Instal dependensi dan jalankan aplikasi:

   ```sh
   npm install
   npm start
   ```

   Untuk pengembangan gunakan `npm run dev`. Buka `http://localhost:3000`.

4. Daftarkan workspace, pilih **Hubungkan**, lalu pindai QR dengan WhatsApp di ponsel. Masukkan nomor penerima dengan kode negara dan isi pesan untuk mengirim secara manual.

## Keamanan dan operasional

- Password disimpan sebagai bcrypt hash; cookie sesi HttpOnly/SameSite dan semua mutasi memakai token CSRF.
- Kredensial WhatsApp dienkripsi menggunakan AES-256-GCM sebelum disimpan di MySQL. Jaga `AUTH_ENCRYPTION_KEY` tetap rahasia dan konsisten di semua restart. Kehilangan kunci tersebut membuat sesi tersimpan tidak dapat dibuka kembali.
- Setiap akses status, sesi, dan riwayat pesan dibatasi ke tenant pada sesi login. Gunakan HTTPS di production agar cookie secure dapat aktif.
- Proses ini dirancang untuk satu instance aplikasi. Jangan menjalankan beberapa worker/replica sebelum menambahkan koordinasi koneksi dan sesi lintas instance.
- Baileys adalah library tidak resmi dan tidak berafiliasi dengan WhatsApp/Meta. Penggunaan dapat melanggar ketentuan layanan atau menyebabkan nomor dibatasi. Jangan mengirim pesan yang tidak diminta; patuhi persetujuan penerima dan aturan setempat. Pertimbangkan WhatsApp Business Platform resmi untuk kebutuhan produksi.

Jalankan pengujian kecil dengan `npm test`.
