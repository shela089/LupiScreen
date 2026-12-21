# LupiScreen — Smart Title & Abstract Screening

Aplikasi web statis berbasis NLP & Active Learning (TF-IDF + Cosine Similarity) untuk **Title-and-Abstract Screening** dalam *Systematic Literature Review*, terinspirasi dari **Abstrackr** dengan antarmuka modern yang ringan, interaktif, dan mendukung **Dark Mode**.

100% berjalan di sisi browser (*client-side*) tanpa memerlukan backend atau proses build—siap langsung di-host di **GitHub Pages**.

---

## Fitur Utama

1. **Folder Proyek & Kategori Kata Kunci per Proyek (`projects.html`)**
   - Setiap file bibliografi yang diunggah dapat otomatis dibuatkan **folder proyek** tersendiri.
   - Setiap folder memiliki **Kategori Kata Kunci** dasar (AI & SLR, Klinis & Medis, EdTech, Pertanian & IoT, atau Kustom) beserta aturan Inklusi & Eksklusi yang bisa diatur per folder.
2. **Unggah Multi-Format & Deduplikasi Otomatis (`import.html`)**
   - Mendukung `.RIS`, `.CSV`/`.TSV`, `.BibTeX` (`.bib`), dan `.XML` (PubMed / Scopus / Web of Science / EndNote).
   - Deteksi & penghapusan duplikat otomatis berdasarkan normalisasi **DOI** dan *fuzzy title matching* (Token Jaccard + Levenshtein).
3. **Smart Keyword Scoring & Auto-Highlight (`screening.html`)**
   - Mendukung kata kunci dipisahkan koma (`,`), operator boolean (`AND`, `OR`, `NOT`), frasa (`"..."`), tanda kurung `( )`, wildcard (`*`), serta bobot prioritas (`1–5`).
   - Skor relevansi `0–100%` dihitung otomatis tanpa tereduksi oleh banyaknya aturan opsional lain, serta menyorot kata kunci inklusi (**hijau**) dan eksklusi (**merah**) langsung pada judul & abstrak.
4. **Active Learning TF-IDF & Mode Fokus (`screening.html`)**
   - Setiap keputusan manual (**Include** `I`, **Exclude** `E`, **Maybe** `M`) melatih model TF-IDF + Cosine Similarity di browser dan mengurutkan ulang sisa artikel paling relevan ke urutan teratas.
   - Tersedia **Daftar Kartu**, **Mode Fokus**, panel inspektor & catatan peneliti, serta pintasan keyboard (`I`, `E`, `M`, `U`, `←`, `→`, `F`, `H`, `D`, `/`).
5. **Dashboard Analitik & Diagram PRISMA (`analytics.html`, `prisma.html`)**
   - Grafik progres screening, histogram distribusi skor, *top keywords*, distribusi tahun publikasi, dan diagram alur **PRISMA** (dapat diunduh sebagai `.SVG`).
6. **Ekspor Multi-Format**
   - Ekspor hasil screening beserta status, skor, catatan, dan alasan eksklusi ke `.CSV`, `.XLSX` (Excel native), atau `.RIS`.

---

## Struktur Halaman & Berkas

```text
├── index.html          # Beranda & showcase fitur
├── projects.html       # Manajer folder proyek & kategori kata kunci
├── screening.html      # Workspace screening (3 kolom + Mode Fokus)
├── import.html         # Unggah file bibliografi & deduplikasi
├── analytics.html      # Dashboard analitik & grafik SVG
├── prisma.html         # Diagram alur PRISMA & ringkasan alasan eksklusi
├── css/
│   └── styles.css      # Stylesheet responsif (Light & Dark Mode)
├── js/
│   ├── sample-data.js  # 20 abstrak sampel + preset kategori kata kunci
│   ├── parsers.js      # Parser RIS, CSV, BibTeX, XML & deduplikasi
│   ├── engine.js       # Boolean parser, auto-highlight & TF-IDF Active Learning
│   ├── exporters.js    # Ekspor CSV, RIS, XLSX (pure JS), & SVG
│   ├── charts.js       # Grafik SVG & diagram PRISMA
│   └── app.js          # Controller multi-halaman & persistensi localStorage
├── assets/
│   └── mascot/         # Ikon & ilustrasi maskot Lupi
├── .nojekyll            # Memastikan GitHub Pages menyajikan seluruh aset tanpa Jekyll
└── .gitignore
```

---

## Cara Deploy ke GitHub Pages

1. Buat repository baru di GitHub (misalnya `lupiscreen`).
2. Unggah (*push*) seluruh isi folder ini ke branch `main`.
3. Buka **Settings → Pages** di repository GitHub Anda.
4. Pada bagian **Build and deployment**, pilih **Deploy from a branch**, lalu pilih branch `main` dan folder `/ (root)`.
5. Klik **Save** — aplikasi akan langsung online di `https://<username>.github.io/<nama-repo>/`.
