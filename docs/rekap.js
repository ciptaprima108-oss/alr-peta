// Laporan Jalan ALR: satu laporan siap kirim yang disusun sendiri dari isian tim lapangan (Wicak dan tim).
// Halaman digambar langsung di kanvas (A4 tegak, 1240 x 1754) supaya hasil di layar, JPG, dan PDF persis sama dan bisa dibuat tanpa sinyal.
// Hal 1: kesimpulan, gambar jalan STA 0-29, 3 titik yang didahulukan, kejadian di rentang itu. Hal berikutnya: semua titik, lalu yang sudah beres.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = $("rekapIsi"); if (!el) return;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const klik = () => window.ALR_klik?.(), toast = (a, b) => window.ALR_toast?.(a, b), A = () => window.ALR_alur;
  const fmtSta = (s) => window.ALR_fmtSta ? window.ALR_fmtSta(s) : String(s), koma = (v) => String(v).replace(".", ",");
  const TZ = { timeZone: "Asia/Jakarta" }, HARI = 864e5, STA_MAX = 29;
  const tglIso = (d) => new Date(d).toLocaleDateString("en-CA", TZ);
  const tgl = (d, o) => new Date(d).toLocaleDateString("id-ID", { ...TZ, day: "numeric", month: "long", year: "numeric", ...o });
  const jam = (d) => new Date(d).toLocaleTimeString("id-ID", { ...TZ, hour: "2-digit", minute: "2-digit" }).replace(":", ".") + " WIB";
  const W = 1240, H = 1754, M = 60;
  const C = { tinta: "#10203A", pudar: "#55637A", garis: "#D8DFEA", muda: "#F1F5FB", biru: "#0B4EA2", tua: "#072F66", merah: "#D61F2C", kuning: "#B86E00", kerja: "#1565C0", hijau: "#1F8A4C", aspal: "#3A4149" };
  const WARNA = (g) => g.k === "b" ? C.kerja : g.k === "c" ? C.kuning : g.k === "d" ? C.hijau : C.merah;
  const KET = (g) => g.k === "b" ? "Sedang dikerjakan" : g.k === "c" ? "Butuh material" : g.k === "d" ? "Sudah beres" : "Belum dikerjakan";
  const PERIODE = { 1: "Hari ini", 7: "7 hari", 30: "30 hari" };
  let P = 1, LAP = [], adaData = false, HAL = [], BERKAS = null, giliran = 0, tampil = false;

  // ---------- data ----------
  function susun() {
    const kini = Date.now(), awal = new Date(tglIso(kini - (P - 1) * HARI) + "T00:00:00+07:00").getTime(), masuk = (w) => new Date(w).getTime() >= awal;
    // hanya temuan yang benar-benar dilaporkan orang; peringatan GPS yang belum dicek tidak dihitung sebagai jalan rusak
    const semua = A().temuan(true).filter((t) => !t.normal && t.s !== "cek" && t.d?.kendala);
    const buka = A().titik(semua.filter((t) => t.s !== "valid")), beres = A().titik(semua.filter((t) => t.s === "valid" && masuk(t.terakhir)));
    const baru = A().titik(semua.filter((t) => masuk(t.waktu)));
    const kerja = LAP.map((i) => i._d).filter((d) => d && ["rm", "logistik", "lainnya"].includes(d.jenis) && masuk(d.waktu)).sort((a, b) => new Date(b.waktu) - new Date(a.waktu));
    const ubah = new Set(semua.flatMap((t) => t.ev).filter((e) => e.jenis === "update" && masuk(e.waktu)).map((e) => e.oleh));
    semua.filter((t) => masuk(t.waktu)).forEach((t) => t.d.pelapor && ubah.add(t.d.pelapor));
    const pelapor = [...new Set([...ubah].filter(Boolean).map((n) => n.trim().replace(/^./, (c) => c.toUpperCase())))];
    return { kini, awal, buka, beres, baru, kerja, pelapor };
  }
  const rentang = (D) => P === 1 ? tgl(D.kini, { weekday: "long" }) : `${tgl(D.awal, { year: undefined })} sampai ${tgl(D.kini)}`;
  const lama = (h) => h <= 0 ? "Diperbarui hari ini" : h === 1 ? "Diperbarui kemarin" : `${h} hari belum diperbarui`;
  const waktuKata = () => P === 1 ? "hari ini" : `dalam ${P} hari`;
  function kesimpulan(D) {
    const n = D.buka.length, berat = D.buka.filter((g) => g.parah === 2).length, minta = D.buka.filter((g) => g.k === "c").length, kerja = D.buka.filter((g) => g.k === "b").length;
    const besar = !n ? "Tidak ada jalan rusak yang terbuka" : `${n} titik jalan perlu diperbaiki`;
    const a = [berat && `${berat} titik berat`, kerja && `${kerja} sedang dikerjakan`, minta && `${minta} butuh material`].filter(Boolean);
    const b = [D.baru.length && `${D.baru.length} titik baru dilaporkan`, D.beres.length && `${D.beres.length} titik beres`].filter(Boolean);
    const gabung = (x) => x.length > 1 ? x.slice(0, -1).join(", ") + " dan " + x[x.length - 1] : x[0], kata = waktuKata();
    return { besar, kalimat: [n ? (a.length ? `${gabung(a)}.` : "Belum ada yang dikerjakan.") : "", b.length ? `${kata[0].toUpperCase() + kata.slice(1)}: ${gabung(b)}.` : `Tidak ada laporan baru ${kata}.`].filter(Boolean).join(" ") };
  }
  const uraiKerja = (d) => {
    const lok = d.sta1 != null ? `STA ${fmtSta(d.sta1)}${d.sta2 != null ? " sampai " + fmtSta(d.sta2) : ""}` : d.sta != null ? `STA ${fmtSta(d.sta)}` : "";
    if (d.jenis === "logistik") return { ik: "Material", t: `${koma(d.jumlah)} ${d.satuan} ${d.barang} ${String(d.status || "").toLowerCase()}`, lok };
    if (d.jenis === "lainnya") return { ik: "Kejadian", t: (d.kategori || []).join(", "), lok };
    return { ik: "Perbaikan", t: `${(d.kegiatan || []).join(", ")}${d.alat?.length ? " pakai " + d.alat.join(", ") : ""}`, lok };
  };

  // ---------- alat gambar ----------
  const J = (px, w = 700) => `${w} ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`, B = (px, w = 500) => `${w} ${px}px Barlow, Arial, sans-serif`;
  function kotak(g, x, y, w, h, r, isi) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fillStyle = isi; g.fill(); }
  function tulis(g, t, x, y, font, warna, lebar, maks = 1, jarak) {     // bungkus kata; mengembalikan y sesudah teks
    g.font = font; g.fillStyle = warna; g.textBaseline = "alphabetic";
    const px = +font.match(/(\d+)px/)[1], lh = jarak || Math.round(px * 1.24), kata = String(t).split(/\s+/), baris = []; let b = "";
    for (const k of kata) { const c = b ? b + " " + k : k; if (g.measureText(c).width > lebar && b) { baris.push(b); b = k; } else b = c; }
    if (b) baris.push(b);
    const pakai = baris.slice(0, maks);
    if (baris.length > maks || g.measureText(pakai[pakai.length - 1] || "").width > lebar) { let z = pakai[maks - 1] ?? pakai[pakai.length - 1]; while (z && g.measureText(z + "…").width > lebar) z = z.slice(0, -1); pakai[pakai.length - 1] = z.trimEnd().replace(/[.,]$/, "") + "…"; }
    pakai.forEach((s, i) => g.fillText(s, x, y + px * 0.8 + i * lh));
    return y + pakai.length * lh;
  }
  const FOTO = new Map();
  const ambilFoto = (u) => FOTO.get(u) || (FOTO.set(u, new Promise((ok) => { if (!u) return ok(null); const im = new Image(), t = setTimeout(() => { FOTO.delete(u); ok(null); }, 9000); im.crossOrigin = "anonymous"; im.onload = () => { clearTimeout(t); ok(im); }; im.onerror = () => { clearTimeout(t); FOTO.delete(u); ok(null); }; im.src = u; })), FOTO.get(u));
  function foto(g, im, x, y, w, h, r = 14) {
    kotak(g, x, y, w, h, r, C.muda);
    if (!im) { g.textAlign = "center"; g.font = B(22); g.fillStyle = C.pudar; g.fillText("Tidak ada foto", x + w / 2, y + h / 2 + 8); g.textAlign = "left"; return; }
    // potong bagian atas-tengah: cap (jam, GPS) ada di bawah foto dan sudah tertulis di laporan
    const tinggi = im.naturalHeight * 0.82, sk = Math.max(w / im.naturalWidth, h / tinggi), sw = w / sk, sh = h / sk;
    g.save(); g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.clip();
    g.drawImage(im, (im.naturalWidth - sw) / 2, Math.max(0, (tinggi - sh) / 2), sw, sh, x, y, w, h); g.restore();
  }
  function bulat(g, x, y, r, warna, teks) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = warna; g.fill(); g.lineWidth = 3; g.strokeStyle = "#fff"; g.stroke(); g.font = J(Math.round(r * 1.25)); g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText(teks, x, y + r * 0.44); g.textAlign = "left"; }
  function halaman(D, judul, logo) {
    const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
    g.fillStyle = C.tua; g.fillRect(0, 0, W, 150); g.fillStyle = C.merah; g.fillRect(0, 150, W / 2, 8); g.fillStyle = C.garis; g.fillRect(W / 2, 150, W / 2, 8);
    g.beginPath(); g.arc(M + 48, 75, 50, 0, 7); g.fillStyle = "#fff"; g.fill();
    if (logo) { const s = Math.min(78 / logo.naturalWidth, 78 / logo.naturalHeight); g.drawImage(logo, M + 48 - logo.naturalWidth * s / 2, 75 - logo.naturalHeight * s / 2, logo.naturalWidth * s, logo.naturalHeight * s); }
    tulis(g, judul, M + 122, 26, J(56), "#fff", 960); tulis(g, rentang(D), M + 122, 92, B(29), "#D6E4F7", 960);
    return { c, g };
  }
  // gambar jalan: aspal dari 107 (STA 0) ke BSR (STA 29), bagian yang rusak diwarnai, nomor sama dengan daftar titik
  function jalan(g, D, y) {
    const x0 = M + 14, x1 = W - M - 14, X = (s) => x0 + (Math.min(STA_MAX, Math.max(0, s)) / STA_MAX) * (x1 - x0), tebal = 46, yj = y + 150;
    kotak(g, x0 - 14, yj, x1 - x0 + 28, tebal, 10, C.aspal);
    [...D.buka].reverse().forEach((t) => { const a = X(t.dari), b = Math.max(a + 9, X(t.sampai)); g.fillStyle = WARNA(t); g.fillRect(a - 2, yj, b - a + 4, tebal); });
    g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 3; g.setLineDash([16, 14]); g.beginPath(); g.moveTo(x0, yj + tebal / 2); g.lineTo(x1, yj + tebal / 2); g.stroke(); g.setLineDash([]);
    const tingkat = [], bul = [];
    D.buka.map((t, i) => ({ x: (X(t.dari) + X(t.sampai)) / 2, t, i })).sort((a, b) => a.x - b.x).forEach((p) => {
      let l = tingkat.findIndex((v) => p.x - v >= 40); if (l < 0) { if (tingkat.length < 3) l = tingkat.length; else l = tingkat.indexOf(Math.min(...tingkat)); } tingkat[l] = p.x;
      const cy = yj - 28 - l * 42; g.strokeStyle = WARNA(p.t); g.lineWidth = 3; g.beginPath(); g.moveTo(p.x, cy); g.lineTo(p.x, yj); g.stroke(); p.cy = cy; bul.push(() => bulat(g, p.x, cy, 19, WARNA(p.t), p.i + 1)); }); bul.forEach((f) => f());   // nomor digambar terakhir supaya tidak tercoret garis
    g.textAlign = "center";
    for (let s = 0; s <= STA_MAX; s++) { const besar = s % 5 === 0 || s === STA_MAX; g.fillStyle = C.garis; g.fillRect(X(s) - 1, yj + tebal + 4, 2, besar ? 16 : 8); if (besar) { g.font = B(24, 600); g.fillStyle = C.tinta; g.fillText(s, X(s), yj + tebal + 48); } }
    g.textAlign = "left"; g.font = B(24); g.fillStyle = C.pudar; g.fillText("STA 0, arah 107", x0 - 14, yj + tebal + 84);
    g.textAlign = "right"; g.fillText("STA 29, BSR", x1 + 14, yj + tebal + 84); g.textAlign = "left";
    const leg = [["Belum dikerjakan", C.merah], ["Butuh material", C.kuning], ["Sedang dikerjakan", C.kerja]]; g.font = B(24);
    let lx = W / 2 - (leg.reduce((n, [t]) => n + g.measureText(t).width + 58, -28)) / 2;
    leg.forEach(([t, w]) => { kotak(g, lx, yj + tebal + 66, 20, 20, 5, w); g.fillStyle = C.tinta; g.font = B(24); g.fillText(t, lx + 30, yj + tebal + 84); lx += g.measureText(t).width + 58; });
    return yj + tebal + 118;
  }
  const nomorHal = (hal, D) => hal.forEach(({ g }, i) => { g.fillStyle = C.garis; g.fillRect(M, H - 70, W - M * 2, 2); g.font = B(22); g.fillStyle = C.pudar; g.textAlign = "left";
    g.fillText(`Dibuat dari aplikasi ALR, ${tgl(D.kini, { month: "short" })} ${jam(D.kini)}${D.pelapor.length ? ". Dilaporkan oleh " + D.pelapor.slice(0, 4).join(", ") : ""}`, M, H - 32); g.textAlign = "right"; g.fillText(`${i + 1} dari ${hal.length}`, W - M, H - 32); g.textAlign = "left"; });

  async function gambar(D) {
    await Promise.all([J(40), B(24), B(24, 600), B(24, 700)].map((f) => document.fonts?.load(f).catch(() => {})));
    const logo = await ambilFoto("ikon/logo_alr.png"), K = kesimpulan(D), hal = [];
    // ---- halaman 1 ----
    let h = halaman(D, "Laporan Jalan ALR", logo), g = h.g, y = 196; hal.push(h);
    y = tulis(g, K.besar, M, y, J(82), D.buka.length ? C.tinta : C.hijau, W - M * 2, 2, 84) + 6;
    y = tulis(g, K.kalimat, M, y, B(32), C.pudar, W - M * 2, 3, 42) + 10;
    if (D.buka.length) {
      y = jalan(g, D, y) + 26;
      tulis(g, "Dahulukan yang ini", M, y, J(44), C.tinta, W - M * 2); y += 62;
      const giatAda = D.kerja.length + D.beres.length, top = D.buka.slice(0, giatAda ? 3 : 6), lb = (W - M * 2 - 40) / 3, gbr = await Promise.all(top.map((t) => ambilFoto(t.foto[0])));
      top.forEach((t, i) => {
        const x = M + (i % 3) * (lb + 20); if (i === 3) y += 490; foto(g, gbr[i], x, y, lb, 270); bulat(g, x + 34, y + 34, 25, WARNA(t), i + 1);
        let yy = tulis(g, t.lokasi, x, y + 290, J(34), C.tinta, lb, 1) + 2;
        yy = tulis(g, t.kendala.slice(0, 3).join(", ") || "Jalan rusak", x, yy, B(26), C.tinta, lb, 2, 33) + 4;
        if (t.butuh) yy = tulis(g, `Butuh ${t.butuh}`, x, yy, B(26, 700), C.kuning, lb, 1) + 2;
        yy = tulis(g, `${KET(t)}${t.parah === 2 ? ", berat" : ""}`, x, yy, B(26, 700), WARNA(t), lb, 1);
        tulis(g, lama(t.umur), x, yy, B(24), C.pudar, lb, 1);
      });
      y += 270 + 260;
    } else y += 30;
    const giat = D.kerja.map(uraiKerja).concat(D.beres.map((t) => ({ ik: "Beres", t: t.kendala.join(", ") || "Jalan rusak", lok: t.lokasi })));
    if (giat.length) {
      tulis(g, `Yang dikerjakan ${waktuKata()}`, M, y, J(44), C.tinta, W - M * 2); y += 62;
      const muat = Math.floor((H - 100 - y) / 46), pakai = giat.length > muat ? giat.slice(0, muat - 1) : giat;
      pakai.forEach((k) => { tulis(g, k.ik, M, y, B(26, 700), k.ik === "Beres" ? C.hijau : C.biru, 140); tulis(g, `${k.lok ? k.lok + ": " : ""}${k.t}`, M + 150, y, B(26), C.tinta, W - M * 2 - 150); y += 46; });
      if (pakai.length < giat.length) tulis(g, `dan ${giat.length - pakai.length} lainnya`, M + 150, y, B(26), C.pudar, 600);
    }
    // ---- daftar semua titik ----
    const TINGGI = 204, PER = 7;
    const daftar = async (L, judul, nomor) => {
      for (let k = 0; k < L.length; k += PER) {
        const bagian = L.slice(k, k + PER), hh = halaman(D, judul, logo), q = hh.g; hal.push(hh);
        const F = await Promise.all(bagian.map((t) => Promise.all([ambilFoto(t.foto[0]), nomor ? null : ambilFoto(t.foto.length > 1 ? t.foto[t.foto.length - 1] : null)])));
        bagian.forEach((t, i) => {
          const yy = 184 + i * TINGGI, dua = !nomor && F[i][1], tx = M + (dua ? 500 : 268); if (i) { q.fillStyle = C.garis; q.fillRect(M, yy - 10, W - M * 2, 2); }
          foto(q, F[i][0], M, yy + 2, 236, 180); if (dua) foto(q, F[i][1], M + 248, yy + 2, 236, 180);
          if (nomor) bulat(q, M + 30, yy + 32, 23, WARNA(t), k + i + 1);
          const lbr = W - M - tx; let z = tulis(q, t.lokasi, tx, yy + 2, J(38), C.tinta, lbr - 290);
          q.textAlign = "right"; q.font = B(25, 700); q.fillStyle = WARNA(t); q.fillText(KET(t), W - M, yy + 32); q.textAlign = "left";
          z = tulis(q, `${t.kendala.join(", ") || "Jalan rusak"}. ${t.tingkat}`, tx, z + 2, B(27), C.tinta, lbr, t.catatan.length || t.butuh ? 1 : 2, 34);
          if (t.butuh) z = tulis(q, `Butuh ${t.butuh}`, tx, z, B(26, 700), C.kuning, lbr, 1);
          if (t.catatan[0]) z = tulis(q, t.catatan[0], tx, z, B(25), C.pudar, lbr, t.butuh ? 1 : 2, 32);
          tulis(q, `${nomor ? lama(t.umur) : "Beres " + tgl(t.terakhir, { month: "short", year: undefined })}${t.pelapor.length ? ", dilaporkan " + t.pelapor.join(" dan ") : ""}`, tx, yy + 154, B(23), C.pudar, lbr, 1);
        });
      }
    };
    await daftar(D.buka, "Semua titik yang perlu diperbaiki", true);
    await daftar(D.beres, "Sudah beres", false);
    nomorHal(hal, D);
    return hal.map((x) => x.c);
  }

  function teksWa(D) {
    const K = kesimpulan(D), ik = (g) => g.k === "b" ? "🚜" : g.k === "c" ? "🪨" : "🔴", b = [`*LAPORAN JALAN ALR*`, `_${rentang(D)}, ${jam(D.kini)}_`, "", `*${K.besar}*`, K.kalimat, ""];
    D.buka.slice(0, 5).forEach((t, i) => b.push(`${ik(t)} *${t.lokasi}*`, `${t.kendala.slice(0, 3).join(", ") || "Jalan rusak"}`, `${t.butuh ? "Butuh " + t.butuh : KET(t)}, ${lama(t.umur).toLowerCase()}`, ""));
    if (D.buka.length > 5) b.push(`${D.buka.length - 5} titik lain ada di gambar.`, "");
    D.beres.forEach((t) => b.push(`✅ ${t.lokasi} sudah beres`)); if (D.beres.length) b.push("");
    if (D.pelapor.length) b.push(`Dilaporkan oleh ${D.pelapor.join(", ")}`);
    return b.join("\n").trim();
  }

  // ---------- layar ----------
  const nama = (ext, n) => `Laporan Jalan ALR ${tglIso(Date.now())}${P > 1 ? " " + P + " hari" : ""}${n ? " hal " + n : ""}.${ext}`;
  const unduh = (blob, n) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = n; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000); };
  const bingkai = (isi, siap) => `<div class="rj-periode" role="group" aria-label="Rentang laporan">${Object.entries(PERIODE).map(([k, t]) => `<button type="button" data-rj="${k}" aria-pressed="${+k === P}">${t}</button>`).join("")}</div>
    <div class="rj-aksi"><button type="button" class="rj-utama" data-rj-aksi="bagi" ${siap ? "" : "disabled"}><svg class="ik"><use href="#i-kirim"/></svg>Kirim ke WhatsApp</button>
      <button type="button" data-rj-aksi="teks" ${siap ? "" : "disabled"}>Salin teks</button><button type="button" data-rj-aksi="pdf" ${siap ? "" : "disabled"}>Simpan PDF</button><button type="button" data-rj-aksi="jpg" ${siap ? "" : "disabled"}>Simpan gambar</button></div>${isi}`;
  let DATA = null;
  async function buat() {
    const no = ++giliran;
    if (!adaData || !A()) { el.innerHTML = bingkai(`<p class="rj-tunggu">Memuat data jalan...</p>`, false); return; }
    BERKAS = null; const D = susun(), K = kesimpulan(D);
    el.innerHTML = bingkai(`<p class="rj-tunggu"><b>${esc(K.besar)}.</b> Menyusun gambar laporan...</p>`, false);
    try {
      const c = await gambar(D), blob = await Promise.all(c.map((x) => new Promise((ok, no) => x.toBlob((b) => b ? ok(b) : no(new Error("kanvas")), "image/jpeg", 0.88))));
      if (no !== giliran) return;
      HAL.forEach((u) => URL.revokeObjectURL(u)); HAL = blob.map((b) => URL.createObjectURL(b)); BERKAS = blob; DATA = D;
      el.innerHTML = bingkai(`<div class="rj-hal">${HAL.map((u, i) => `<button type="button" data-lihat-foto="${u}"><img src="${u}" width="${W}" height="${H}" alt="Halaman ${i + 1}. ${i ? "" : esc(K.besar + ". " + K.kalimat)}"></button>`).join("")}</div>`, true);
    } catch (e) { if (no === giliran) el.innerHTML = bingkai(`<p class="rj-tunggu">Gambar laporan belum bisa dibuat di HP ini. Tutup aplikasi lain, lalu buka lagi layar ini.</p>`, false); console.warn("ALR rekap:", e); }
  }
  async function salin(t) { try { await navigator.clipboard.writeText(t); return true; } catch { const a = document.createElement("textarea"); a.value = t; document.body.appendChild(a); a.select(); const ok = document.execCommand("copy"); a.remove(); return ok; } }
  const muatJs = (u) => new Promise((ok, no) => { if (window.jspdf) return ok(); const s = document.createElement("script"); s.src = u; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  el.addEventListener("click", async (e) => {
    const p = e.target.closest("[data-rj]"); if (p) { klik(); P = +p.dataset.rj; buat(); return; }
    const b = e.target.closest("[data-rj-aksi]"); if (!b || !BERKAS) return; klik();
    const files = BERKAS.map((x, i) => new File([x], nama("jpg", i + 1), { type: "image/jpeg" })), aksi = b.dataset.rjAksi;
    if (aksi === "bagi") {
      // berkas sudah siap, jadi menu bagikan langsung terbuka (iPhone menolak kalau menunggu lama setelah dipencet)
      if (navigator.canShare?.({ files })) { try { await navigator.share({ files }); } catch (x) { if (x.name !== "AbortError") toast("ALR: Belum terkirim", "Pakai Simpan gambar, lalu kirim dari galeri."); } return; }
      files.forEach((f) => unduh(f, f.name)); toast("ALR: Gambar disimpan", "Kirim dari galeri atau folder unduhan ke WhatsApp."); return;
    }
    if (aksi === "teks") { const ok = await salin(teksWa(DATA)); toast(ok ? "ALR: Teks disalin" : "ALR: Teks gagal disalin", ok ? "Tinggal tempel di WhatsApp." : "Coba sekali lagi."); return; }
    if (aksi === "jpg") { files.forEach((f, i) => setTimeout(() => unduh(f, f.name), i * 350)); toast("ALR: Gambar disimpan", `${files.length} halaman.`); return; }
    b.disabled = true;
    try {
      await muatJs("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
      const pdf = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
      for (let i = 0; i < BERKAS.length; i++) { if (i) pdf.addPage(); pdf.addImage(new Uint8Array(await BERKAS[i].arrayBuffer()), "JPEG", 0, 0, 210, 297); }
      unduh(pdf.output("blob"), nama("pdf")); toast("ALR: PDF disimpan", `${BERKAS.length} halaman.`);
    } catch { toast("ALR: PDF gagal dibuat", "Cek sinyal, atau pakai Simpan gambar."); } finally { b.disabled = false; }
  });
  window.addEventListener("alr:layar", (e) => { const t = e.detail.aktif === "rekap"; if (t && !tampil) { tampil = true; buat(); } else if (!t) tampil = false; });
  window.addEventListener("alr:tiket", (e) => { LAP = e.detail.lap || []; const awal = !adaData; adaData = true; if (tampil && awal) setTimeout(buat, 50); });
  window.addEventListener("alr:tiket-gagal", () => { if (tampil && !adaData) el.innerHTML = bingkai(`<p class="rj-tunggu">Data belum bisa dimuat. Cek sinyal, lalu buka lagi layar ini.</p>`, false); });
  window.ALR_rekap = { teks: () => teksWa(susun()) };
})();
