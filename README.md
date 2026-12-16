# WhatsApp SaaS Portal

Portal MVP multi-tenant menggunakan Node.js, Express, EJS, MySQL, dan Baileys. Setiap akun memiliki satu sesi WhatsApp. MVP mendukung pairing QR, pengiriman pesan manual satu penerima setiap kali, dan automasi balasan menu bertingkat; tidak ada broadcast, bulk messaging, atau billing.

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

   Untuk pengembangan gunakan `npm run dev`. Buka `http://localhost:3100`.

4. Daftarkan workspace, pilih **Hubungkan**, lalu pindai QR dengan WhatsApp di ponsel. Masukkan nomor penerima dengan kode negara dan isi pesan untuk mengirim secara manual.

## Automasi balasan

Bagian **Balas otomatis bertingkat** di dashboard mengatur satu menu otomatis untuk setiap workspace. Admin dapat memilih pemicu berupa keyword (dicocokkan sebagai bagian dari pesan tanpa membedakan kapital) atau setiap pesan teks chat pribadi. Pengirim memilih cabang dengan nomor pilihan atau label yang cocok persis. Pilihan dapat membuka submenu hingga maksimal tiga tingkat atau mengirim balasan akhir; input yang tidak cocok menerima fallback yang dikonfigurasi.

Posisi menu disimpan per pengirim dan workspace, kedaluwarsa setelah lima menit tanpa aktivitas, dan diperpanjang oleh pesan berikutnya selama alur berlangsung. Jawaban akhir mengakhiri sesi. Pesan grup, pesan dari akun sendiri, status/broadcast, dan pesan non-teks tidak diproses.

## API integrasi

Di dashboard, buat API key terpisah untuk setiap aplikasi dan beri label yang mudah dikenali. Key penuh hanya ditampilkan sekali; simpan di secret manager aplikasi pemanggil. Key dapat dicabut satu per satu dari dashboard. Database hanya menyimpan hash key.

Gunakan `POST /api/messages` pada **host WA Portal** dengan Bearer key. Jika aplikasi pemanggil berjalan di mesin yang sama dengan portal lokal, gunakan `http://localhost:3100/api/messages`. Jika aplikasi pemanggil berjalan di mesin/server lain, deploy portal ke server Node.js yang dapat dijangkau melalui HTTPS dan gunakan URL portal tersebut. Jangan gunakan `localhost` atau domain aplikasi pemanggil kecuali WA Portal memang berjalan/proxy di alamat itu. Setiap key dibatasi 5 request per menit; satu request hanya mengirim ke satu penerima.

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

## Deploy ke GCP Compute Engine via GitHub Actions

Workflow `.github/workflows/deploy-gcp.yml` menjalankan `npm test` sebelum deploy setiap push ke branch `main` (atau saat dijalankan manual dari branch `main`). Workflow mengirim file aplikasi ke VM dengan SSH, menjalankan `npm ci --omit=dev`, lalu memulai atau me-reload proses PM2 bernama `whatsapp-saas-portal`. File `.env` tidak pernah dikirim dari GitHub.

### Persiapan VM

- Siapkan VM Compute Engine dengan Node.js 20+, npm, `rsync`, dan PM2. Gunakan SSH user deploy non-root yang dapat menulis ke direktori aplikasi; pastikan Node.js/npm/PM2 tersedia pada login shell user tersebut.
- Buat direktori aplikasi dan isi file `.env` langsung di VM. Atur kredensial MySQL, `SESSION_SECRET`, `AUTH_ENCRYPTION_KEY`, dan `APP_URL` di sana.
- Pastikan VM dapat mengakses MySQL dan port aplikasi tersedia melalui reverse proxy HTTPS.
- Konfigurasikan PM2 startup sekali untuk SSH user yang sama agar proses dipulihkan setelah reboot (`pm2 startup`, lalu jalankan perintah yang dicetak dan `pm2 save`).
- Buat key khusus deploy, misalnya dengan `ssh-keygen -t ed25519 -C github-actions-deploy`. Saat diminta passphrase, tekan Enter dua kali agar workflow non-interaktif dapat menggunakannya. Tambahkan file `.pub` ke authorized keys melalui SSH user/OS Login GCP.
- Batasi akses firewall SSH ke sumber runner yang Anda gunakan; jangan membuka port 22 ke seluruh internet hanya untuk workflow. GitHub-hosted runner memakai rentang IP yang berubah, jadi pertimbangkan runner dengan IP statis atau self-hosted runner.
- Jangan pernah memasukkan private key ke repository. Simpan hanya sebagai GitHub Secret dan verifikasi fingerprint host VM sebelum menambahkan host key ke `GCP_SSH_KNOWN_HOSTS`.

### GitHub Actions variables dan secrets

Di **Settings → Secrets and variables → Actions** pada repository, tambahkan:

| Nama | Jenis | Isi |
| --- | --- | --- |
| `GCP_SSH_HOST` | Variable | IP publik atau hostname VM |
| `GCP_SSH_USER` | Variable | SSH user pada VM |
| `GCP_SSH_KNOWN_HOSTS` | Variable | Baris host key VM untuk `known_hosts`; verifikasi fingerprint melalui GCP sebelum menyimpannya |
| `GCP_APP_DIR` | Variable | Path absolut direktori aplikasi, misalnya `/home/deploy/whatsapp-saas-portal` |
| `GCP_SSH_PRIVATE_KEY` | Secret | Private key SSH yang pasangannya ada di `authorized_keys` VM |

Workflow menggunakan strict host-key checking; jangan menonaktifkannya. Setelah konfigurasi selesai, push ke `main`. Untuk mengirim pesan dari aplikasi lain, gunakan `https://<domain-portal>/api/messages`; domain tersebut harus diarahkan ke VM WA Portal, bukan hanya ke aplikasi pemanggil.
