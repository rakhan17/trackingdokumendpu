# Setup Firebase

## 1. Buka project
Firebase Console: https://console.firebase.google.com/
Pilih project `trackingdokumenpu`.

## 2. Konfigurasi Web App
Project settings (ikon gear) > General > Your apps > Web. Salin konfigurasi ke `.env.local` bila menjalankan aplikasi secara lokal. Jangan pernah memasukkan service-account private key ke frontend.

## 3. Aktifkan login
Authentication > Sign-in method > Email/Password > Enable.

## 4. Buat akun pengguna secara manual
Aplikasi menampilkan login **username dan password**, tetapi menggunakan Firebase Email/Password secara internal. Username dipetakan menjadi alamat email dengan format:

`<username>@trackingdokumenpu.firebaseapp.com`

Buat user melalui Authentication > Users > Add user dengan alamat email internal sesuai username yang akan digunakan. Buat password yang unik dan kuat, lalu berikan secara aman kepada pengguna. Jangan menaruh password, akun produksi, atau kredensial pengguna di repository, README, screenshot, atau dokumentasi.

Pengguna masuk ke aplikasi dengan username (tanpa domain) dan password yang ditetapkan administrator. Tidak ada fitur sign-up publik.

**Penting:** jika akun produksi pernah menggunakan password yang tercantum pada versi dokumentasi sebelumnya, segera ubah password akun tersebut melalui Firebase Authentication. Menghapusnya dari file tidak membatalkan password yang sudah terekspos.

## 5. Firestore
Build > Firestore Database. Jika database dibuat dalam Test Mode, rules bisa terbuka sementara. Sebelum memasukkan data nyata, buka Firestore > Rules, salin isi `firestore.rules`, lalu Publish.

Pastikan rules yang dipublikasikan benar-benar sesuai dengan kebutuhan akses organisasi. Rules pada repository saat ini mengizinkan semua user Firebase yang berhasil login membaca dan menulis koleksi `input_1` dan `input_2`; untuk data keuangan, gunakan allowlist UID atau mekanisme role yang sesuai.

## 6. Jalankan lokal
```bash
npm install
cp .env.example .env.local
npm run dev
```

## Catatan keamanan
Jangan pernah menggunakan password contoh/default untuk akun produksi. Jangan commit file `.env.local` atau service-account private key. Firebase Web API key pada konfigurasi client bukan service-account secret, tetapi tetap gunakan Firebase Security Rules untuk melindungi data.
