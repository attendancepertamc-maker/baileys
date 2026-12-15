# WhatsApp SaaS Portal

Portal MVP multi-tenant menggunakan Node.js, Express, EJS, MySQL, dan Baileys. Setiap akun memiliki satu sesi WhatsApp. MVP mendukung pairing QR dan pengiriman pesan manual satu penerima setiap kali; tidak ada broadcast, bulk messaging, atau billing.

## Persyaratan

- Node.js 20 atau lebih baru
- MySQL 8 atau kompatibel dengan InnoDB
- Nomor WhatsApp yang dapat dipasangkan

## Menjalankan lokal

1. Salin `.env.example` menjadi `.env`, lalu isi kredensial MySQL. Pengguna MySQL perlu izin membuat database jika database `DB_NAME` belum ada serta membuat tabel. Atur `SESSION_SECRET` ke string acak sekurangnya 32 karakter dan `AUTH_ENCRYPTION_KEY` ke 64 digit heksadesimal acak (32 byte). Contoh untuk menghasilkan kunci enkripsi:

   ```sh
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

2. Instal dependensi dan jalankan aplikasi. Database dan tabel akan dibuat otomatis saat startup:

   ```sh
   npm install
   npm start
   ```

   Untuk pengembangan gunakan `npm run dev`. Buka `http://localhost:3000`.

4. Daftarkan workspace, pilih **Hubungkan**, lalu pindai QR dengan WhatsApp di ponsel. Masukkan nomor penerima dengan kode negara dan isi pesan untuk mengirim secara manual.

## API integrasi

Di dashboard, buat API key terpisah untuk setiap aplikasi dan beri label yang mudah dikenali. Key penuh hanya ditampilkan sekali; simpan di secret manager aplikasi pemanggil. Key dapat dicabut satu per satu dari dashboard. Database hanya menyimpan hash key.

Gunakan `POST /api/messages` pada **host WA Portal** dengan Bearer key. Jika aplikasi pemanggil berjalan di mesin yang sama dengan portal lokal, gunakan `http://localhost:3000/api/messages`. Jika aplikasi pemanggil berjalan di mesin/server lain, deploy portal ke server Node.js yang dapat dijangkau melalui HTTPS dan gunakan URL portal tersebut. Jangan gunakan `localhost` atau domain aplikasi pemanggil kecuali WA Portal memang berjalan/proxy di alamat itu. Setiap key dibatasi 5 request per menit; satu request hanya mengirim ke satu penerima.

```sh
curl --request POST "$WA_PORTAL_URL/api/messages" \
  --header "Authorization: Bearer $WA_PORTAL_API_KEY" \
  --header "Content-Type: application/json" \
  --data '{"recipient":"+628123456789","body":"Pesan dari aplikasi terintegrasi"}'
```

Respons sukses:

```json
{"status":"sent","messageId":123}
```

Request yang tidak valid menghasilkan `400`, key hilang/tidak valid/dicabut `401`, batas tercapai `429`, dan WhatsApp yang tidak siap/gagal `503`. Jika pengiriman berhasil tetapi pencatatan riwayat gagal, respons `503` berisi `status: "sent_unrecorded"`; periksa WhatsApp sebelum mencoba lagi agar pesan tidak terkirim ganda. API produksi hanya menerima HTTPS. Jangan masukkan key ke source code, URL, atau log.

## Keamanan dan operasional

- Password disimpan sebagai bcrypt hash; cookie sesi HttpOnly/SameSite dan semua mutasi memakai token CSRF.
- Kredensial WhatsApp dienkripsi menggunakan AES-256-GCM sebelum disimpan di MySQL. Jaga `AUTH_ENCRYPTION_KEY` tetap rahasia dan konsisten di semua restart. Kehilangan kunci tersebut membuat sesi tersimpan tidak dapat dibuka kembali.
- Jika WhatsApp menolak sesi tersimpan dengan status 401, aplikasi menghapus sesi tersebut; pilih **Hubungkan** lagi untuk meminta QR baru.
- Relasi tenant antar tabel menggunakan kolom ID dan indeks serta dikelola oleh aplikasi; skema MySQL tidak memakai foreign key.
- Setiap akses status, sesi, dan riwayat pesan dibatasi ke tenant pada sesi login. Gunakan HTTPS di production agar cookie secure dapat aktif.
- Proses ini dirancang untuk satu instance aplikasi. Jangan menjalankan beberapa worker/replica sebelum menambahkan koordinasi koneksi dan sesi lintas instance.
- Baileys adalah library tidak resmi dan tidak berafiliasi dengan WhatsApp/Meta. Penggunaan dapat melanggar ketentuan layanan atau menyebabkan nomor dibatasi. Jangan mengirim pesan yang tidak diminta; patuhi persetujuan penerima dan aturan setempat. Pertimbangkan WhatsApp Business Platform resmi untuk kebutuhan produksi.

Jalankan pengujian kecil dengan `npm test`.
