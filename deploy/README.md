# Server produksi SIGAP Bencana

Situs: **https://sigap-bencana.malaysiawest.cloudapp.azure.com**

## Susunan

- **Satu VM Azure** `Standard_B2ats_v2` (2 vCPU AMD, RAM 1 GB + swap 2 GB, disk Standard SSD 32 GB), Ubuntu 24.04, region Malaysia West zona 2, grup sumber daya `sigap-rg`.
- **Docker Compose** ([`compose.yaml`](compose.yaml)) menjalankan tiga container:
  - `db`: PostgreSQL 18 + PostGIS 3.6, sama dengan basis data lokal. Hanya bisa diakses dari VM itu sendiri.
  - `api`: server Express (`server/`) beserta penjadwal: gempa tiap 60 detik, gunung api tiap 30 menit, indikasi SIGAP tiap 12 jam. Migrasi dijalankan otomatis saat container mulai.
  - `web`: Caddy. Menyajikan hasil build Vite, meneruskan `/api` ke `api`, dan mengambil serta memperpanjang sertifikat HTTPS Let's Encrypt sendiri.
- **Firewall** (NSG `sigap-nsg`): port 80 dan 443 terbuka untuk umum, port 22 (SSH) hanya dari IP laptop pengelola.
- Perekam arsip tetap berjalan di GitHub Actions dan tidak bergantung pada server ini.

## Biaya

Langganan Azure for Students (kredit US$100, berlaku sampai 1 Okt 2027):
- **VM**: gratis 750 jam per bulan selama 12 bulan untuk ukuran B1s, B2pts v2, dan B2ats v2. Itu cukup untuk satu VM yang menyala 24 jam.
- **IP publik statis dan disk**: mungkin dipotong dari kredit, sekitar US$6–7 per bulan.

Pemakaian bisa dicek di Azure Portal → Cost Management. Kalau kredit habis, langganan dinonaktifkan; tidak ada tagihan ke kartu.

## Memperbarui server setelah ada commit baru

```powershell
ssh -i ~/.ssh/sigap_azure azureuser@sigap-bencana.malaysiawest.cloudapp.azure.com
```

Lalu di server:

```bash
cd /opt/sigap
git pull
docker compose -f deploy/compose.yaml up -d --build
```

Image dibangun ulang di VM, biasanya 1–3 menit. Data di basis data tidak berubah.

## Perawatan

| Perlu | Perintah (di `/opt/sigap` pada server) |
|---|---|
| Status container | `docker compose -f deploy/compose.yaml ps` |
| Log API | `docker compose -f deploy/compose.yaml logs -f --tail 100 api` |
| Galat 502 dari proxy dalam 3 jam terakhir | `docker compose -f deploy/compose.yaml logs --since 3h web 2>&1 \| grep -E 'status.:50[0-9]'` (isi `msg` menyebut sebabnya; "NO_ERROR (remote)" berarti browser yang membatalkan permintaannya) |
| Sambungan menganggur ke API masih dipakai ulang | `docker compose -f deploy/compose.yaml exec -T api node scripts/cek-sambungan.js` (±8 detik; lihat Catatan) |
| Asal dan lama satu jawaban "Kelas terhadap medan" | `curl -s -o /dev/null -D - "https://sigap-bencana.malaysiawest.cloudapp.azure.com/api/analisis-wilayah/13.71/medan?bahaya=longsor" \| grep -i server-timing` (bisa dari mana saja; artinya di Catatan) |
| Hitungan medan 24 jam terakhir, dengan lama tiap tahapnya | `docker compose -f deploy/compose.yaml logs --since 24h api 2>&1 \| grep 'Medan '` |
| Kesehatan sumber data | `curl -s https://sigap-bencana.malaysiawest.cloudapp.azure.com/api/health` (bisa dari mana saja) |
| Cadangan basis data sekarang juga | `bash deploy/backup-db.sh` (jadwal harian dan cara memulihkan: [Cadangan basis data](#cadangan-basis-data)) |
| Mulai ulang semua | `docker compose -f deploy/compose.yaml restart` |
| Daftar kunci API dan pemakaiannya hari ini | `docker compose -f deploy/compose.yaml exec api node scripts/kunci-api.js daftar` |
| Cabut satu kunci API | `docker compose -f deploy/compose.yaml exec api node scripts/kunci-api.js cabut <awalan>` |
| Ubah kuota harian satu kunci API | `docker compose -f deploy/compose.yaml exec api node scripts/kunci-api.js kuota <awalan> <jumlah per hari>` |

**SSH dari IP baru.** IP rumah atau kampus bisa berganti. Buka lagi aksesnya dari laptop:

```powershell
az network nsg rule update -g sigap-rg --nsg-name sigap-nsg -n default-allow-ssh --source-address-prefixes <IP-baru>/32
```

**Data riset dari server (RQ2).** `sync_logs` di server mencatat ketersediaan sumber sejak server ini berjalan (11 Nov 2026); log dari laptop sengaja tidak dibawa. Log server pertama (13–23 Okt 2026) tersimpan di cadangan `sigap-produksi-2026-10-23.dump`. Untuk menjalankan `research/09_kinerja_sistem.py` pada data server, buka tunnel SSH, lalu arahkan `DATABASE_URL` ke tunnel itu. Kata sandi ada di `/opt/sigap/deploy/.env` pada server.

```powershell
ssh -i ~/.ssh/sigap_azure -N -L 5434:127.0.0.1:5432 azureuser@sigap-bencana.malaysiawest.cloudapp.azure.com
# terminal lain:
$env:DATABASE_URL = "postgresql://sigap:<POSTGRES_PASSWORD>@localhost:5434/sigap"
research/.venv/Scripts/python research/09_kinerja_sistem.py
```

**Menghentikan atau menghapus.** `az vm deallocate -g sigap-rg -n sigap-vm` mematikan VM (IP dan disk tetap ditagih). `az group delete -n sigap-rg` menghapus semuanya, termasuk basis data server dan cadangannya di VM; ambil dulu salinan terbaru ke laptop (bagian berikut).

## Cadangan basis data

Log sinkronisasi (`sync_logs`), notifikasi, dan kunci API hanya ada di basis data server. [`backup-db.sh`](backup-db.sh) membuat salinannya (`pg_dump -Fc`), membacanya ulang sampai habis untuk memastikan utuh, lalu menyimpannya di `/opt/sigap/cadangan/`. Tujuh salinan terakhir dipertahankan, dan `sigap-terbaru.dump` selalu menunjuk yang terbaru.

**Jadwal.** Cron menjalankannya tiap hari pukul 19.10 UTC (02.10 WIB). Server yang dibuat dari `cloud-init.yaml` sudah punya jadwal itu. Server yang sudah berjalan sebelum skrip ini ada dipasangi sekali, dari PowerShell di laptop. Baris ini memasang `cron` bila belum ada, menulis jadwalnya, lalu langsung membuat salinan pertama:

```powershell
ssh -i "$HOME\.ssh\sigap_azure" azureuser@sigap-bencana.malaysiawest.cloudapp.azure.com "(dpkg -s cron >/dev/null 2>&1 || sudo apt-get install -y cron) && echo '10 19 * * * azureuser bash /opt/sigap/deploy/backup-db.sh 2>&1 | logger -t sigap-cadangan' | sudo tee /etc/cron.d/sigap-cadangan && bash /opt/sigap/deploy/backup-db.sh && ls -lh /opt/sigap/cadangan"
```

Hasil tiap malam tercatat di jurnal server: `journalctl -t sigap-cadangan -n 5`.

**Salin ke laptop.** Salinan di VM yang sama tidak menolong bila VM-nya hilang, jadi ambil yang terbaru sesekali, dan selalu sebelum VM dihapus. Dari root repo di laptop (berkas `*.dump` tidak ikut di-commit):

```powershell
scp -i "$HOME\.ssh\sigap_azure" azureuser@sigap-bencana.malaysiawest.cloudapp.azure.com:/opt/sigap/cadangan/sigap-terbaru.dump "sigap-produksi-$(Get-Date -Format yyyy-MM-dd).dump"
```

**Memulihkan.** Di server, dari `/opt/sigap`. `--simpan-log` mempertahankan log sinkronisasi di dalam salinan; tanpa itu `restore-db.sh` mengosongkannya, karena aslinya dipakai untuk salinan dari laptop.

```bash
docker compose -f deploy/compose.yaml down
docker volume rm sigap_pgdata
bash deploy/restore-db.sh cadangan/sigap-terbaru.dump --simpan-log
docker compose -f deploy/compose.yaml up -d --build
```

Volume `sigap_caddy_data` jangan ikut dihapus (sertifikat HTTPS).

## Notifikasi push

Supaya notifikasi tetap sampai walau tab SIGAP ditutup, server perlu sepasang kunci VAPID di `deploy/.env` (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`). Tanpa kunci itu push tidak aktif dan sisanya berjalan seperti biasa: `/api/push/key` menjawab 503 dan aplikasi web menonaktifkan pilihannya.

Kunci dibuat **sekali**. Baris berikut, dari PowerShell di laptop, memperbarui server, membuat kunci bila belum ada, lalu menjalankan ulang API (migrasi `013_push.sql` ikut dijalankan):

```powershell
ssh -i "$HOME\.ssh\sigap_azure" azureuser@sigap-bencana.malaysiawest.cloudapp.azure.com "cd /opt/sigap && git pull && docker compose -f deploy/compose.yaml build api && (grep -q '^VAPID_PUBLIC_KEY=' deploy/.env || (docker compose -f deploy/compose.yaml run --rm --no-deps api node scripts/kunci-push.js https://sigap-bencana.malaysiawest.cloudapp.azure.com > /tmp/vapid.env && grep -q '^VAPID_PUBLIC_KEY=' /tmp/vapid.env && grep -q '^VAPID_PRIVATE_KEY=' /tmp/vapid.env && (echo; cat /tmp/vapid.env) >> deploy/.env; rm -f /tmp/vapid.env)) && docker compose -f deploy/compose.yaml up -d --build && sleep 20 && curl -s -o /dev/null -w 'push: %{http_code}\n' https://sigap-bencana.malaysiawest.cloudapp.azure.com/api/push/key"
```

Baris terakhir keluarannya harus `push: 200`. Sesudah itu, di aplikasi: lonceng notifikasi → "Notifikasi saat SIGAP ditutup" → "Kirim notifikasi uji ke perangkat ini".

- **Jangan mengganti kunci** setelah ada pengguna yang berlangganan: langganan lama tidak bisa dipakai dengan kunci baru, dan tiap pengguna harus mematikan lalu menyalakan pilihannya lagi. Kunci ikut tersalin bila `deploy/.env` dicadangkan; `.env` tidak ikut di cadangan basis data.
- **Yang disimpan server** per langganan (tabel `push_subscriptions`): alamat layanan push browser dan dua kuncinya, pilihan "hanya sekitar lokasi saya", dan wilayah pengguna yang dibulatkan ke 0,1° bila ada. Baris dihapus saat pengguna mematikan pilihannya atau saat layanan push menyatakan alamatnya tidak berlaku. Paling banyak 2.000 langganan.
- **Data riset (RQ2).** `push_deliveries` mencatat tiap pesan: layanan push, status, lama sampai layanan push menjawab (`accepted_ms`), dan saat service worker melapor sudah menerima (`received_at`, jam server). `received_at − sent_at` adalah batas atas waktu sampai ke perangkat.
- Server hanya mengirim ke layanan push yang dikenal (Google FCM, Mozilla, Microsoft WNS, Apple), lewat HTTPS, tanpa mengikuti pengalihan.

## Asisten (Tanya SIGAP)

Asisten tanya-jawab memakai model Gemini dari Google, jadi server butuh satu kunci API di `deploy/.env` (`GEMINI_API_KEY`), atau kunci penyedia lain bila Google menolak alamat servernya (lihat di bawah). Tanpa kunci itu asisten tidak aktif dan sisanya berjalan seperti biasa: `GET /api/asisten` menjawab `{"aktif": false}` dan kolom "Tanya SIGAP" tidak tampil di aplikasi.

1. Buat kunci di <https://aistudio.google.com> (menu API key), dan catat batas kuota yang tampil di sana untuk model yang dipakai.
2. Masuk ke server, tambahkan satu baris `GEMINI_API_KEY=...` ke `/opt/sigap/deploy/.env` (misalnya dengan `nano`), lalu jalankan ulang dari `/opt/sigap`: `git pull && docker compose -f deploy/compose.yaml up -d --build`. Migrasi `014_asisten.sql` ikut dijalankan.
3. Periksa: `curl -s https://sigap-bencana.malaysiawest.cloudapp.azure.com/api/asisten` harus memuat `"aktif":true`. Satu pertanyaan sungguhan bisa dicoba dari server dengan `docker compose -f deploy/compose.yaml exec api node scripts/cek-asisten.js "Gempa terakhir di mana?"`.

- **Kunci adalah rahasia server.** Jangan dimasukkan ke commit, tangkapan layar, atau percakapan. Kunci yang bocor dicabut di AI Studio, lalu diganti di `deploy/.env`.
- **Pengaturan lain** (opsional, di `deploy/.env`): `ASISTEN_MODEL` (bawaan `gemini-3.5-flash-lite`; `gemini-3.8-flash` lebih besar tetapi pada kuota gratis butuh 9–14 detik per panggilan, diukur 12 Des 2026), `ASISTEN_PIKIR` (tingkat berpikir model, bawaan `LOW`; `bawaan` = tidak dikirim), dan `ASISTEN_BATAS_HARIAN` (pertanyaan per hari UTC untuk semua pengguna, bawaan 200; samakan dengan kuota kunci, karena satu pertanyaan memakai 1 sampai 4 panggilan model).
- **Batas lain di kode:** 30 pertanyaan per 10 menit per jaringan, 6 pertanyaan dijawab bersamaan, pertanyaan paling panjang 500 karakter, dan paling banyak 4 panggilan model per pertanyaan.
- **Yang dicatat server** (tabel `asisten_log`): waktu, model, versi petunjuk, status, jumlah putaran, nama alat yang dipanggil, pemakaian token, dan lama menjawab. Isi pertanyaan, isi jawaban, alamat IP, dan lokasi tidak disimpan.
- **Yang keluar dari server:** isi percakapan dikirim ke penyedia model (Gemini API, atau layanan di `ASISTEN_API_URL`) untuk disusun jawabannya. Pada kuota gratis, penyedia dapat memakainya untuk memperbaiki layanannya; aplikasi menuliskan hal itu, dengan nama penyedianya, di layar percakapan sebelum pengguna bertanya.

### Bila Google menolak alamat server

Gemini API memeriksa alamat jaringan pengirim. Dari sebagian alamat pusat data ia menjawab HTTP 400 `User location is not supported for the API use.`, walau negara servernya ada di daftar wilayah yang dilayani. Server SIGAP di Azure Malaysia West termasuk yang ditolak (12 Des 2026): kunci dan model yang sama berjalan dari laptop di Indonesia, sedangkan di server log `api` mencatat `Asisten: Gemini menolak permintaan (400): User location is not supported for the API use.` dan pengguna membaca "Asisten sedang tidak dapat dipakai". Yang ditolak adalah alamat servernya, bukan kuncinya. Laporan yang sama untuk VM Azure Malaysia West ada di forum pengembang Google sejak September 2026 (<https://discuss.ai.google.dev/t/gemini-api-rejects-azure-malaysiawest-ip-as-unsupported-location/184007>); di sana staf Google menjawab bahwa alamat itu terpetakan ke wilayah yang tidak dilayani dan menyarankan memakai alamat lain.

Karena itu asisten dapat memakai penyedia model lain yang menerima format chat completions OpenAI (`server/src/asisten/kompatibel-openai.js`), misalnya SEA-LION dari AI Singapore:

1. Periksa dari server bahwa layanannya terjangkau: `curl -s -o /dev/null -w '%{http_code}\n' -H 'Authorization: Bearer uji' https://api.sea-lion.ai/v1/models` harus menjawab `401` (kunci uji ditolak, jadi permintaannya sampai).
2. Buat kunci di penyedia itu (SEA-LION: <https://playground.sea-lion.ai>, masuk dengan akun Google).
3. Di `/opt/sigap/deploy/.env`, isi `ASISTEN_API_URL`, `ASISTEN_API_KEY`, `ASISTEN_API_NAMA`, `ASISTEN_MODEL`, dan `ASISTEN_PIKIR` (contoh di `deploy/.env.example`), lalu jalankan `docker compose -f deploy/compose.yaml up -d api`.
4. `GET /api/asisten` harus menyebut penyedia dan model itu. Satu pertanyaan sungguhan: `docker compose -f deploy/compose.yaml exec api node scripts/cek-asisten.js`.

- Petunjuk, alat, dan batas di kode sama untuk semua penyedia. Yang berbeda modelnya, jadi mutu jawaban tiap model harus diukur sendiri.
- Bila `ASISTEN_API_URL` diisi tetapi kunci atau modelnya kosong, asisten mati dan log `api` menyebut bagian yang kurang.
- `ASISTEN_PIKIR` untuk penyedia ini dikirim sebagai `reasoning_effort`, hanya bila diisi. `none` (atau `mati`) mematikan catatan berpikir model penalaran.
- Batas laju penyedia ikut membatasi asisten. SEA-LION mengizinkan 10 permintaan per menit per kunci (halaman dokumentasinya, 4 Jun 2026), sedangkan satu pertanyaan memakai 1 sampai 4 permintaan. Saat batas itu tercapai, pengguna membaca "Layanan AI sedang mencapai batas pemakaiannya".

Model SEA-LION yang dicoba dengan kunci uji coba pada 12 Des 2026, dari laptop. Yang diukur putaran pertama satu pertanyaan (petunjuk, sebelas alat, "Gempa terakhir di mana?"); kecuali baris pertama, tiap model diukur sekali atau dua kali, jadi angkanya hanya petunjuk kasar:

| `ASISTEN_MODEL` | Waktu per permintaan | Memanggil alat |
|---|---|---|
| `aisingapore/Qwen-SEA-LION-v5-397B-A17B-Plus-NVFP4` dengan `ASISTEN_PIKIR=none` | 1,3–3,4 detik (13 permintaan) | ya |
| model yang sama tanpa `ASISTEN_PIKIR` | ±3 detik | ya |
| `aisingapore/Qwen-SEA-LION-v4-32B-IT` | ±6 detik | ya |
| `aisingapore/Nemotron-SEA-LION-v4.8-120B-A12B` | ±9 detik | ya |
| `aisingapore/Qwen-SEA-LION-v4.5-27B-IT` | 3–14 detik | ya |
| `aisingapore/Qwen-SEA-LION-v5-27B` | ±18 detik | ya |
| `aisingapore/Gemma-SEA-LION-v4-27B-IT` | ±4 detik | **tidak**: menjawab dengan gempa karangan, jadi jangan dipakai |

Dengan baris pertama, enam pertanyaan coba dijawab dalam 2–6 detik per pertanyaan. Ketepatan jawabannya belum diukur (`research/PROTOKOL_ASISTEN.md`).

## Membangun server dari nol

Langkah ini dipakai pada 13 Okt 2026 dan diulang pada 11 Nov 2026. Prasyarat di laptop: Azure CLI (`winget install --exact --id Microsoft.AzureCLI`), `az login`, dan kunci SSH (`ssh-keygen -t ed25519 -f ~/.ssh/sigap_azure`).

1. **Pilih region.** Azure for Students hanya mengizinkan beberapa region per akun:

   ```powershell
   az policy assignment list --query "[].parameters.listOfAllowedLocations.value" -o tsv
   ```

   Untuk akun ini: centralindia, malaysiawest, indiasouthcentral, eastasia, koreacentral. Di malaysiawest, B2ats v2 diblokir di zona 1, jadi VM dibuat di zona 2.

2. **Buat VM.** Dari root repo. `deploy/cloud-init.yaml` memasang Docker, membuat swap, memasang jadwal cadangan harian, dan meng-clone repo ke `/opt/sigap`.

   ```powershell
   az group create -n sigap-rg -l malaysiawest
   az vm create -g sigap-rg -n sigap-vm -l malaysiawest --zone 2 --image Ubuntu2404 --size Standard_B2ats_v2 `
     --admin-username azureuser --ssh-key-values "$HOME\.ssh\sigap_azure.pub" `
     --public-ip-sku Standard --public-ip-address sigap-ip --public-ip-address-dns-name sigap-bencana --public-ip-address-allocation static `
     --storage-sku StandardSSD_LRS --os-disk-size-gb 32 --custom-data deploy/cloud-init.yaml --nsg sigap-nsg --nsg-rule SSH
   az network nsg rule update -g sigap-rg --nsg-name sigap-nsg -n default-allow-ssh --source-address-prefixes <IP-laptop>/32
   az network nsg rule create -g sigap-rg --nsg-name sigap-nsg -n allow-web --priority 1010 --direction Inbound --access Allow `
     --protocol '*' --source-address-prefixes Internet --destination-port-ranges 80 443
   ```

3. **Tunggu persiapan VM selesai, lalu isi `deploy/.env` di server:**

   ```bash
   cloud-init status --wait
   cd /opt/sigap
   umask 077
   printf "SITE_ADDRESS=sigap-bencana.malaysiawest.cloudapp.azure.com\nPOSTGRES_PASSWORD=%s\n" "$(openssl rand -hex 24)" > deploy/.env
   ```

   Kalau `cloud-init status` berakhir `error`, lihat `cloud-init status --long` dan `/var/log/cloud-init-output.log`, lalu pasang ulang paket yang gagal dengan `apt-get`.

4. **Pindahkan basis data dari laptop.** Batas wilayah, sesar, riwayat longsor, raster bahaya, dan titik pantau tidak perlu di-seed ulang dari BNPB (salinan ±7 MB). Di laptop, dari root repo, dengan Docker Desktop menyala:

   ```powershell
   docker compose exec db pg_dump -U sigap -d sigap -Fc -f /tmp/sigap.dump
   docker compose cp db:/tmp/sigap.dump sigap.dump
   scp -i ~/.ssh/sigap_azure sigap.dump azureuser@sigap-bencana.malaysiawest.cloudapp.azure.com:/opt/sigap/
   ```

5. **Pulihkan, lalu jalankan.** Di server:

   ```bash
   bash deploy/restore-db.sh sigap.dump && rm sigap.dump
   docker compose -f deploy/compose.yaml up -d --build
   ```

   `restore-db.sh` menolak bekerja bila basis data server sudah berisi tabel SIGAP. Bila pemulihan gagal di tengah jalan, hapus volume basis data (`docker compose -f deploy/compose.yaml down && docker volume rm sigap_pgdata`) lalu ulangi langkah 5. Volume `sigap_caddy_data` jangan dihapus: isinya sertifikat HTTPS, dan Let's Encrypt membatasi penerbitan ulang.

Indikasi SIGAP pertama dihitung otomatis ±7 menit setelah API menyala.

## Uji di laptop

Image produksi bisa dicoba tanpa HTTPS dan tanpa penjadwal, supaya tidak memakai kuota sumber data. Dari root repo:

```powershell
$env:SITE_ADDRESS=":80"; $env:HTTP_PORT="8080"; $env:HTTPS_PORT="8443"; $env:DB_PORT="5434"; $env:POSTGRES_PASSWORD="uji"; $env:SCHEDULER="off"
docker compose -p sigap-uji -f deploy/compose.yaml up -d --build   # buka http://localhost:8080
docker compose -p sigap-uji -f deploy/compose.yaml down -v
```

## Catatan

- **Sambungan antara Caddy dan API.** Caddy menyimpan sambungan yang sudah dipakai ke container `api` dan memakainya ulang, paling lama 2 menit (bawaannya; `Caddyfile` tidak mengaturnya). API menahan sambungan menganggur 130 detik (`server/src/lib/keep-alive.js`), sengaja lebih lama: pihak yang memakai ulang sambungan harus melepasnya lebih dulu. Sebelum 14 Des 2026 API memakai bawaan Node (5 detik, ditutup pada detik ke-6), dan permintaan yang diteruskan Caddy tepat pada saat itu dijawab 502 dengan `connection reset by peer` di log `web`: lima permintaan dari satu muatan halaman, enam detik sesudah muatan sebelumnya. Bila suatu saat `transport http { keepalive ... }` ditulis di `Caddyfile`, batas di API harus tetap di atasnya; `server/test/keep-alive.test.js` membaca `Caddyfile` dan gagal bila urutannya terbalik. Memeriksanya di server: `docker compose -f deploy/compose.yaml exec -T api node scripts/cek-sambungan.js` harus menulis "Keep-Alive: timeout=130" dan "5 dari 5 dijawab".
- **Pembaruan skema untuk CAP dan analisis wilayah.** Saat API mulai, migrasi 016 menyimpan referensi pembatalan dan penggantian peringatan selama 30 hari di `cap_revisions`. Referensi lama yang tidak pernah tersimpan hanya dapat dipulihkan dari pesan sumber. Migrasi 017 menambah `versi_peta`. Perubahan pada raster, batas wilayah, ringkasan bahaya, atau titik pantau memperbarui versi saat transaksi disimpan. Sidik baru membuat hasil medan dari versi 015 dihitung ulang sekali saat diminta. API memeriksa versi itu sebelum memakai hasil dari memori. Jalankan migrasi sebelum menguji API baru secara terpisah dari Compose.

- **Kelas terhadap medan: dihitung sekali, lalu disimpan.** Bagian ini membutuhkan ubin elevasi dari penyimpanan di Amerika Serikat. Terukur 15 Des 2026 dari laptop: basis data dan hitungannya 0,25–0,7 detik per kab/kota, sedangkan tiap ubin ±1 detik lewat sambungan baru, dan ±7% sambungan baru diputus saat jabat tangan. Di server ini pada hari yang sama, wilayah dengan 3–4 ubin pernah butuh 20 dan 34 detik, pas dengan dua dan tiga kali menunggu batas 8 detik dari jadwal lama; apa yang tersangkut di server (DNS, lihat butir berikutnya, atau sambungannya) belum terbukti. Sejak itu: (1) hasil tiap kab/kota disimpan di tabel `medan_kelas` (±2 KB per baris, migrasi 015), jadi hanya permintaan pertama untuk sebuah wilayah yang menghitung, juga setelah deploy; baris dihitung ulang sendiri bila raster kelas, batas wilayah, atau `server/src/risk/medan-kelas.js` berubah, dan tabelnya boleh dikosongkan kapan saja (`TRUNCATE medan_kelas`); (2) ubin yang belum dijawab setelah 2,5 detik ditemani percobaan cadangan, paling banyak 4 percobaan dan 15 detik per ubin (`server/src/risk/medan-ubin.js`); (3) tiap jawaban membawa header `Server-Timing`: `medan;desc="hitung"` diikuti `ubin` (mengambil elevasi) dan `lain` (basis data, hitungan, antre), `medan;desc="simpanan"` (dibaca dari tabel), atau `medan;desc="memori"`; tiap hitungan juga menulis satu baris `Medan <kode> dihitung …` di log API, termasuk jumlah percobaan yang dimulai, yang dibatalkan ketika percobaan lain berhasil, dan yang gagal beserta sebabnya. Dari laptop: `npm run medan -- --api <alamat>` di `e2e/`.
- Pada 11 Nov 2026, DNS bawaan Azure (168.63.129.16) di Malaysia West tidak menjawab domain Canonical (`archive.ubuntu.com` dan lainnya), sehingga Docker gagal dipasang. Karena itu `cloud-init.yaml` menambahkan 1.1.1.1 dan 8.8.8.8 sebagai DNS cadangan (`/etc/systemd/resolved.conf.d/10-sigap-dns.conf`).
- Firewall situs ESDM kadang memblokir IP tertentu. Pada 13 Okt 2026, layanan peta PVMBG menolak IP rumah pengembang (HTTP 403) tetapi menerima IP server ini.
- `/api/risk` dibatasi 120 permintaan per 10 menit dan `/api/geocode` 60 per menit untuk tiap IP pengunjung (`server/src/lib/rate-limit.js`), supaya kuota gratis Open-Meteo dan antrean Nominatim tidak habis oleh satu pengguna.
