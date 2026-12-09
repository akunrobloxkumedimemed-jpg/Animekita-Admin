# Animekita Admin Portal & Mobile APK

Portal manajemen terpadu resmi untuk ekosistem **Animekita Anime Streaming**, mencakup operasional keuangan, gamifikasi, moderasi komunitas, CMS konten, sistem pembaruan APK, dan integrasi donasi Saweria.

Dibangun menggunakan **Expo SDK 54 (Expo Router v6)** dan **React Native Web**, mendukung deployment multi-platform: **Web Dashboard (Vercel)** dan **Android APK (GitHub Actions & GitHub Releases)**.

---

## Fitur & Modul Utama

1. **Finance & Top Up (`/admin/finance`)**:
   - Verifikasi manual & otomatis transaksi top-up Dylan Crystal (Approve, Reject, Reverse).
   - Filter metode pembayaran (QRIS, VA, E-Wallet, Pulsa).
   - Export laporan keuangan & riwayat mutasi saldo.

2. **Paket Dylan Crystal (`/admin/finance`)**:
   - Atur nominal bonus crystal, harga rupiah, dan status ketersediaan paket.

3. **User Management (`/admin/users`)**:
   - Monitoring akun pengguna, email, role (Admin, Mod, User).
   - Fitur banned / suspend, reset saldo, dan riwayat aktivitas user.

4. **Inventory & Border Avatar (`/admin/borders`)**:
   - Manajemen efek bingkai avatar profil anime (Mythic, Legends, Epic, Rare).
   - Atur animasi kilau kristal dan syarat level/pembelian.

5. **Gacha & Crystal Store (`/admin/gacha`)**:
   - Atur banner gacha aktif, deskripsi banner, dan kalkulator simulator drop rate.
   - Distribusi hadiah massal ke mailbox seluruh pemain.

6. **Gamification & EXP (`/admin/gamification`)**:
   - Kalibrasi EXP per tonton anime, per komentar komunitas, dan bonus login harian.
   - Leaderboard top sultan & top level komunitas.

7. **Community & Chat Moderation (`/admin/community`)**:
   - Moderasi komentar episode dan feed anime real-time.
   - Filter sensor kata terlarang (Profanity Blacklist) otomatis.
   - Animekita Control Chat interaktif dengan navigasi list/chat thread di mobile.

8. **Anime CMS & Streaming Server (`/admin/cms`)**:
   - Pengelolaan metadata anime, episode, cover visual, dan multi-server streaming (Drive, HLS, Direct MP4).

9. **System, APK Update & Broadcast (`/admin/system`)**:
   - Pengaturan Maintenance Mode dan status darurat server.
   - Manajemen Force Update APK Android & Changelog rilis.
   - Broadcast notifikasi massal ke seluruh aplikasi penonton.

10. **Customer Support & Saweria (`/admin/support`)**:
    - Konfigurasi tautan resmi Saweria Animekita, banner hero GIF, dan daftar poin manfaat (perks).
    - Live Preview mockup kartu donasi pengguna.
    - Sistem tiket kendala pelanggan & CS chat balasan langsung.

---

## Tech Stack

- **Framework**: Expo SDK 54 / Expo Router v6
- **Language**: TypeScript (strict: true)
- **UI Engine**: React Native Web & Vanilla CSS (Silver Liquid Glass Dark Theme)
- **Database & Auth**: Supabase PostgreSQL + Realtime Subscription
- **Icons**: Material Community Icons via `@expo/vector-icons`
- **Package Manager**: Bun / NPM

---

## Cara Menjalankan Secara Lokal

### Menggunakan Script Cepat (Rekomendasi)
```powershell
# Jalankan via PowerShell di folder project:
.\run.ps1
```
*Script akan otomatis memeriksa port 8082, memulai server, dan membuka browser ke http://localhost:8082.*

### Menjalankan Manual
```bash
# 1. Pastikan dependencies terinstal:
bun install
# atau
npm install

# 2. Jalankan server pengembang:
bun run dev
# atau
npx expo start --web --port 8082
```

### Validasi Typecheck TypeScript
```bash
bun run check
# atau
npm run check
```

---

## Panduan Deploy ke Vercel (Web Dashboard)

Project ini sudah dilengkapi konfigurasi `vercel.json` untuk Single Page Application (SPA) routing dan build otomatis Expo Router.

### Langkah Deploy:
1. Hubungkan repository GitHub Anda ke Vercel.
2. Buka dashboard Vercel dan klik **Add New Project**.
3. Import repository GitHub Anda.
4. Pengaturan Build & Output:
   - **Framework Preset**: `Other`
   - **Build Command**: `npx expo export -p web` (atau `bun run build`)
   - **Output Directory**: `dist`
5. Tambahkan **Environment Variables** di Vercel:
   - `EXPO_PUBLIC_SUPABASE_URL` : URL project Supabase Anda
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY` : Anon public key Supabase Anda
   - `EXPO_PUBLIC_API_BASE_URL` : URL backend API Anda (contoh: https://api.aniraku.tech)
   - `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` : Google OAuth Client ID Anda
6. Klik **Deploy**. Vercel akan otomatis meng-export aplikasi web dan memberikan URL live domain HTTPS.

---

## Panduan Build Android APK Otomatis via GitHub Actions

Project ini menyertakan workflow otomatis di `.github/workflows/build-apk.yml`.

### Cara Kerja:
- Setiap kali Anda melakukan `git push` ke branch `main` atau `master`, GitHub Actions akan otomatis:
  1. Menyiapkan environment Java JDK 17 dan Android SDK.
  2. Melakukan prebuild native Android (`npx expo prebuild`).
  3. Meng-compile APK Android melalui Gradle.
  4. Mempublikasikan file APK langsung ke halaman **GitHub Releases**.

### Cara Mengunduh APK Langsung (GitHub Releases):
1. Buka halaman **Releases** di repository GitHub:
   https://github.com/nuenimegrup-png/Nuenime-Dashboard/releases
2. Buka rilis terbaru (Latest).
3. Klik file **`Animekita-Admin.apk`** pada bagian Assets untuk langsung mengunduh dan menginstall di perangkat Android.

### Menjalankan Build APK Secara Manual:
1. Masuk ke tab **Actions** di GitHub.
2. Pilih workflow **Build Android APK** di sidebar kiri.
3. Klik tombol **Run workflow** -> Pilih branch `main` -> Klik tombol hijau **Run workflow**.

---

## Langkah Eksekusi Push ke GitHub

Ikuti langkah-langkah berikut di terminal jika ingin melakukan update atau commit manual:

```powershell
# 1. Masuk ke direktori project
cd D:\admin-animekita

# 2. Tambahkan perubahan file project
git add .

# 3. Buat commit
git commit -m "update: documentation and project files"

# 4. Push ke GitHub
git push origin main
```

## Pasang Web sebagai Aplikasi (PWA)

Portal web bisa dipasang seperti aplikasi: buka web di Chrome/Edge lalu tekan tombol
**Download / Pasang Aplikasi** di sidebar (atau menu ⋮ → *Instal aplikasi*). Di iPhone: Safari → Bagikan → *Tambah ke Layar Utama*.
File terkait: `public/manifest.json`, `public/sw.js`, `public/icons/*`, `lib/pwa.ts`.
