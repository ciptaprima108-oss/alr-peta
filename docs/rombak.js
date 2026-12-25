// Tampilan baru ALR (26 Des 2026): pita jalan 29 KM di Beranda, halaman Satu KM, layar Kerjaan, tombol Lapor di tengah.
// File ini hanya menampilkan. Keputusan, laporan, dan pembaruan tetap dikirim oleh keputusan.js, lapor.js, dan pelapor.js.
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const klik = () => window.ALR_klik?.();
  const angka = (v, d = 0) => v == null || isNaN(v) ? null : Number(v).toFixed(d).replace(".", ",");
  const ambil = (f) => fetch("data/" + f, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(f + " " + r.status); return r.json(); });
  const hariLalu = (w) => Math.max(0, Math.floor((Date.now() - new Date(w)) / 864e5));
  const umur = (n) => n <= 0 ? "hari ini" : n === 1 ? "kemarin" : n + " hari lalu";
  const BASI = 7;                              // hari: kerjaan lebih tua dari ini dipisah
  const N = 29;                                // KM 0 (107) sampai KM 28 (BSR)
  const STATUS = {
    merah: { t: "Pelan atau tertahan", p: 3 }, kuning: { t: "Agak pelan", p: 2 }, hijau: { t: "Lancar", p: 1 },
    abu: { t: "Zona antre atau parkir", p: 0 }, kosong: { t: "Belum ada data GPS", p: -1 },
  };

  let SEG = null, PK = null, GR = null, pilih = null, pilihSendiri = false, kmBuka = null;
  // Hanya Pimpinan dan PJO (atau Developer yang memilih "Lihat sebagai: Pimpinan") yang mendapat tombol keputusan, sama seperti aplikasi lama
  const baca = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  function bolehPutus() {
    const u = (window.ALR_PENGGUNA || []).find((x) => x.id === baca("alr_saya", "")); if (!u) return false;
    return ["Pimpinan", "PJO"].includes(u.divisi) || (u.divisi === "Developer" && baca("alr_peran_uji", "petugas") === "pantau");
  }
  const cumaLihat = () => ["Road Maintenance", "Logistik"].includes((window.ALR_PENGGUNA || []).find((x) => x.id === baca("alr_saya", ""))?.divisi);   // tidak mengisi laporan, sama seperti aplikasi lama
  const belumCek = () => { try { return window.ALR_alur?.temuan().filter((t) => t.s === "cek") || []; } catch { return []; } };
  let saring = "perlu", siapTiket = false, gagalTiket = "";

  // ---------- gabungan data satu KM ----------
  const segKm = (km) => (SEG || []).filter((p) => p.sta_awal >= km - 0.001 && p.sta_awal < km + 0.999);
  function statusKm(km) {
    const isi = segKm(km).map((p) => p.status), ada = isi.filter((s) => STATUS[s]?.p > 0);
    if (ada.length) return ada.sort((a, b) => STATUS[b].p - STATUS[a].p)[0];
    return isi.includes("abu") ? "abu" : "kosong";
  }
  // titik jalan rusak yang dilaporkan orang (trigger GPS yang belum dicek tidak ikut)
  const rusak = () => { const A = window.ALR_alur; try { return A ? A.titik(A.temuan().filter((t) => t.s !== "cek")) : []; } catch { return []; } };
  const diKm = (g, km) => g.dari < km + 1 && g.sampai >= km && !(g.sampai === km && g.dari < km);
  const staButir = (b) => b.d?.sta ?? b.i._lok?.sta ?? null;
  const butir = () => window.ALR_keputusan?.butir() || [];
  function lajuHarian(km, n = 7) {              // [[tanggal, km/jam | null, jam berhenti]]
    if (!PK) return [];
    return Object.keys(PK.hari).sort().slice(-n).map((t) => { const v = PK.hari[t][km]; return [t, v && v[4] ? v[3] / v[4] : null, v ? v[1] + v[2] : 0]; });
  }

  // ---------- Beranda: pita jalan ----------
  function gambarJalan() {
    const el = $("rbJalan"); if (!el || !SEG) return;
    const st = Array.from({ length: N }, (_, k) => statusKm(k)), R = rusak();
    const merah = st.map((s, k) => [s, k]).filter(([s]) => s === "merah").map(([, k]) => k);
    if (!pilihSendiri || pilih == null) pilih = merah.find((k) => R.some((g) => diKm(g, k))) ?? merah[0] ?? 14;   // bawaan: merah dan dilaporkan rusak
    const nData = st.filter((s) => STATUS[s].p > 0).length;
    const judul = !nData ? "Belum ada unit lewat 24 jam terakhir" : merah.length ? `${merah.length} KM pelan atau tertahan` : "Tidak ada KM yang tertahan";
    const kotak = [];
    for (let k = N - 1; k >= 0; k--) {
      const ada = R.some((g) => diKm(g, k));
      kotak.push(`<button type="button" class="rb-k s-${st[k]}${k === pilih ? " pilih" : ""}" data-rb-km="${k}" tabindex="${k === pilih ? 0 : -1}" aria-pressed="${k === pilih}" aria-label="KM ${k} sampai ${k + 1}, ${STATUS[st[k]].t}${ada ? ", ada laporan rusak" : ""}">${ada ? "<i></i>" : ""}</button>`);
    }
    const s = st[pilih], r = R.filter((g) => diKm(g, pilih)), laju = segKm(pilih).filter((p) => p.status === s && p.speed_median != null).map((p) => p.speed_median);
    const v = STATUS[s].p > 0 && laju.length ? Math.min(...laju) : null;
    el.innerHTML = `<h2 class="rb-judul">${judul}</h2>
      <p class="rb-sub">Data GPS 24 jam terakhir. Pencet kotak untuk pilih KM.</p>
      <div class="rb-pita" role="group" aria-label="29 KM jalan ALR, dari BSR ke 107">${kotak.join("")}</div>
      <div class="rb-ujung"><b>BSR</b><b>107</b></div>
      <div class="rb-ket"><span><i class="s-merah"></i>Pelan</span><span><i class="s-kuning"></i>Agak pelan</span><span><i class="s-hijau"></i>Lancar</span><span><i class="s-abu"></i>Antre, parkir</span><span><i class="s-kosong"></i>Belum ada data</span><span><i class="rb-titik"></i>Dilaporkan rusak</span></div>
      <div class="rb-pilih"><button type="button" class="rb-geser" data-rb-geser="1" aria-label="Geser ke arah BSR"${pilih >= N - 1 ? " disabled" : ""}><svg class="ik"><use href="#i-kiri"/></svg></button>
        <button type="button" class="rb-info" data-rb-buka="${pilih}"><b>KM ${pilih}–${pilih + 1}</b><span class="rb-st rt-${s}">${STATUS[s].t}${v != null ? `, ${angka(v)} km/jam` : ""}</span>
          <small>${r.length ? `${esc(r[0].kendala.slice(0, 2).join(", ") || "Dilaporkan rusak")}, ${umur(r[0].umur)}` : siapTiket ? "Tidak ada laporan rusak" : "Laporan belum termuat"}</small><em>Buka KM ini</em></button>
        <button type="button" class="rb-geser" data-rb-geser="-1" aria-label="Geser ke arah 107"${pilih <= 0 ? " disabled" : ""}><svg class="ik"><use href="#i-kanan"/></svg></button></div>`;
  }

  // ---------- Beranda: kerjaan ----------
  function gambarKerja() {
    const el = $("rbKerja"); if (!el) return;
    if (!siapTiket) { el.innerHTML = `<div class="ki-kepala"><b>Kerjaan</b></div><p class="kecil">${gagalTiket ? "Daftar kerjaan belum bisa dimuat. Cek sinyal, nanti dicoba lagi otomatis." : "Memuat daftar kerjaan..."}</p>`; return; }
    const perlu = butir().filter((b) => !b.kep), baru = perlu.filter((b) => hariLalu(b.waktu) <= BASI), R = rusak(), kerja = R.filter((g) => g.k === "b").length;
    const baris = (k, n, t, sub, w) => `<button type="button" class="rb-br" data-rb-kerja="${k}"><strong class="rt-${n ? w : "hijau"}">${n}</strong><span><b>${t}</b><small>${sub}</small></span><svg class="ik"><use href="#i-kanan"/></svg></button>`;
    const putus = bolehPutus(), C = putus ? [] : belumCek();
    el.innerHTML = `<div class="ki-kepala"><b>Kerjaan</b></div>`
      + (putus ? baris("perlu", perlu.length, "Menunggu keputusan", perlu.length ? `${baru.length} baru, ${perlu.length - baru.length} lebih dari ${BASI} hari` : "Semua sudah diputuskan", "merah")
        : baris("rusak", C.length, "Unit pelan, belum dicek", C.length ? "Dari GPS, perlu dilihat ke lokasi" : "Semua sudah dicek", "merah"))
      + baris("rusak", R.length, "Titik jalan rusak", R.length ? (kerja ? `${kerja} sedang dikerjakan` : "Belum ada yang dikerjakan") : "Tidak ada yang terbuka", "kuning");
    const b = $("nKerja"); if (b) { const n = putus ? baru.length : C.filter((t) => hariLalu(t.waktu) <= BASI).length; b.hidden = !n; b.textContent = n; }
  }

  // ---------- Beranda: hujan 3 hari ----------
  function gambarHujan() {
    const el = $("rbHari3"), H = window.ALR_HUJAN3; if (!el || !H) return;
    const hari = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("id-ID", { weekday: "short", day: "numeric", timeZone: "UTC" });
    el.innerHTML = H.map((h) => `<div><small>${hari(h.d)}</small><b>${h.mm == null ? "-" : "±" + Math.round(h.mm) + " mm"}</b><span>${h.basah.length ? "BMKG: jam " + h.basah.join(", ") : ""}</span></div>`).join("");
  }

  // ---------- layar Kerjaan ----------
  const NAMA = { trigger: "unit pelan", logistik: "minta material" };
  function kelompok(L, judul, awal, buka) {
    if (!L.length) return "";
    const G = new Map();
    L.forEach((b) => { const s = staButir(b), k = s == null ? -1 : Math.min(N - 1, Math.floor(s)); if (!G.has(k)) G.set(k, []); G.get(k).push(b); });
    const skor = (B) => Math.min(...B.map((x) => x.skor));
    const urut = [...G].sort((a, b) => skor(a[1]) - skor(b[1]) || b[1].length - a[1].length || b[0] - a[0]);
    return `<h3 class="rb-bagian">${judul} <span>${L.length}</span></h3>` + urut.map(([k, B]) => {
      const kunci = saring + awal + k, hit = {};
      B.forEach((b) => { const n = NAMA[b.jenis] || "laporan rusak"; hit[n] = (hit[n] || 0) + 1; });
      return `<details class="rb-km${B.some((b) => b.tingkat[1] === "merah") ? " berat" : ""}" data-kunci="${kunci}"${buka.has(kunci) ? " open" : ""}>
        <summary><b>${k < 0 ? "Lokasi belum jelas" : `KM ${k}–${k + 1}`}</b><span>${Object.entries(hit).map(([n, j]) => `${j} ${n}`).join(", ")}</span><small>${umur(Math.min(...B.map((b) => hariLalu(b.waktu))))}</small></summary>
        <div class="rb-isi">${k >= 0 ? `<button type="button" class="rb-tombol" data-rb-buka="${k}">Lihat kondisi KM ini</button>` : ""}${B.map((b) => window.ALR_keputusan.kartu(b)).join("")}</div></details>`;
    }).join("");
  }
  function gambarDaftar() {
    const el = $("rbDaftar"), tg = $("rbTugas"); if (!el) return;
    const semua = butir(), perlu = semua.filter((b) => !b.kep), sudah = semua.filter((b) => b.kep), putus = bolehPutus();
    if (!putus) saring = "rusak";
    $("rbSaring").hidden = !putus;
    $("rbSaring").innerHTML = [["perlu", "Perlu keputusan", perlu.length], ["rusak", "Titik rusak", rusak().length], ["sudah", "Sudah diputuskan", sudah.length]]
      .map(([k, t, n]) => `<button type="button" data-rb-saring="${k}" aria-pressed="${saring === k}">${t}${siapTiket ? ` <b>${n}</b>` : ""}</button>`).join("");
    el.hidden = saring === "rusak"; tg.hidden = saring !== "rusak";
    if (saring === "rusak") return;
    if (!siapTiket) {
      el.innerHTML = gagalTiket ? `<p class="rb-catat">Daftar belum bisa dimuat. Penyebab: ${esc(gagalTiket)}.</p><button type="button" class="rb-tombol" data-rb-ulang>Coba lagi</button>` : '<p class="kecil">Memuat...</p>';
      return;
    }
    if (el.querySelector("[data-yakin]")) return;                // sedang ditanya "Yakin tutup?", jangan digambar ulang
    const buka = new Set([...el.querySelectorAll("details[open]")].map((d) => d.dataset.kunci));
    const L = saring === "perlu" ? perlu : sudah, muda = L.filter((b) => hariLalu(b.waktu) <= BASI), tua = L.filter((b) => hariLalu(b.waktu) > BASI);
    el.innerHTML = !L.length ? `<div class="kp-kosong"><h3>${saring === "perlu" ? "Semua sudah diputuskan" : "Belum ada keputusan"}</h3></div>`
      : (saring === "perlu" && !muda.length ? `<p class="rb-catat">Tidak ada yang baru dalam ${BASI} hari ini. Yang di bawah sudah lama, cek apakah masih perlu atau bisa ditutup.</p>` : "")
        + kelompok(muda, `${BASI} hari terakhir`, "a", buka) + kelompok(tua, `Lebih dari ${BASI} hari`, "b", buka);
  }

  // ---------- halaman Satu KM ----------
  const tgl = (x) => new Date(x + "T00:00:00Z").toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
  const fakta = (a, b, c) => b == null ? "" : `<div class="rb-fk"><span>${a}</span><b>${b}</b>${c ? `<small>${c}</small>` : ""}</div>`;
  function gambarKm() {
    const el = $("rbKm"), km = kmBuka; if (!el || km == null) return;
    if (el.dataset.km === String(km) && el.querySelector("[data-yakin]")) return;
    const s = statusKm(km), info = PK?.km?.[km], H = lajuHarian(km, 7), henti = H.reduce((a, x) => a + x[2], 0), maks = Math.max(25, ...H.map((x) => x[1] || 0));
    // kecepatan per arah: hari terakhir yang ada datanya untuk KM ini
    const arah = (a) => { const t = Object.keys(GR?.hari || {}).sort().reverse().find((d) => GR.hari[d].per_km?.[a]?.[km]?.speed != null); return t ? [GR.hari[t].per_km[a][km].speed, t] : [null, null]; };
    const [vm, tm] = arah("muatan"), [vk, tk] = arah("kosongan");
    const rr = window.ALR_RR?.km?.find((x) => x.km === km), mu = window.ALR_RR?.asumsi?.mu_basah;
    const basah = rr?.mu_perlu != null && mu ? Math.max(0, Math.round((1 - rr.mu_perlu / mu) * 100)) : null;
    const R = rusak().filter((x) => diKm(x, km)), B = !bolehPutus() ? [] : butir().filter((b) => { const v = staButir(b); return !b.kep && v != null && Math.min(N - 1, Math.floor(v)) === km; });
    const ll = window.ALR_posisiSta?.(km + 0.5), pos = !ll ? null : Array.isArray(ll) ? ll : [ll.lat, ll.lng], sta = km + 0.5;
    $("lyrT-satukm").textContent = `KM ${km}–${km + 1}`;
    const isi = `<div class="rb-atas"><button type="button" class="rb-geser" data-rb-pindah="1" aria-label="KM berikutnya ke arah BSR"${km >= N - 1 ? " disabled" : ""}><svg class="ik"><use href="#i-kiri"/></svg></button>
        <div><strong class="rb-st rt-${s}">${STATUS[s].t}</strong><small>${info?.zona ? esc(info.zona) : "GPS 24 jam terakhir"}</small></div>
        <button type="button" class="rb-geser" data-rb-pindah="-1" aria-label="KM berikutnya ke arah 107"${km <= 0 ? " disabled" : ""}><svg class="ik"><use href="#i-kanan"/></svg></button></div>
      <div class="rb-aksi">${cumaLihat() ? "" : `<button type="button" class="rb-tombol utama" data-lapor="inspeksi" data-sta="${sta}"${pos ? ` data-ll="${pos.join(",")}"` : ""}>Lapor di KM ini</button>`}
        ${pos ? `<a class="rb-tombol" href="${esc(window.ALR_linkNav(pos[0], pos[1]))}" target="_blank" rel="noopener">Navigasi</a>` : ""}<button type="button" class="rb-tombol" data-rb-peta="${sta}">Lihat di peta</button></div>
      <section class="blok"><h3>Kecepatan unit</h3>
        ${fakta("Muatan ke 107", vm != null ? angka(vm) + " km/jam" : null, tm && tgl(tm))}${fakta("Kosongan ke BSR", vk != null ? angka(vk) + " km/jam" : null, tk && tgl(tk))}${H.length ? fakta("Total unit berhenti", angka(henti, 1) + " jam", "7 hari terakhir yang ada datanya, semua unit") : ""}
        ${H.length ? `<div class="rb-bat">${H.map(([d, v]) => `<div><b>${v == null ? "" : angka(v)}</b><i class="s-${v == null ? "kosong" : v <= 13 ? "merah" : v <= 17 ? "kuning" : "hijau"}" style="height:${v == null ? 5 : Math.max(6, Math.round(v / maks * 72))}px"></i><small>${tgl(d)}</small></div>`).join("")}</div>
        <p class="kecil">Rata-rata km/jam saat jalan. Kosong berarti tidak ada data hari itu.</p>` : '<p class="kecil">Data kecepatan belum termuat.</p>'}</section>
      <section class="blok"><h3>Jalan rusak di sini</h3>${R.length ? R.map((x) => `<article class="rb-rusak">${x.foto[0] ? `<button type="button" data-rb-foto="${esc(x.foto[0])}" class="rb-foto" aria-label="Lihat foto ${esc(x.lokasi)}"><img src="${esc(x.foto[0])}" alt="" loading="lazy" onerror="this.parentNode.remove()"></button>` : ""}
        <div><b>${esc(x.lokasi)}</b><span>${esc(x.kendala.join(", ") || "Dilaporkan rusak")}${x.tingkat ? `. ${esc(x.tingkat)}` : ""}</span><small>${esc(window.ALR_alur.TAHAP[x.s]?.t || "")}. Diperbarui ${umur(x.umur)}${x.pelapor.length ? `, dilaporkan ${esc(x.pelapor.join(" dan "))}` : ""}.</small></div></article>`).join("") : `<p class="kecil">${siapTiket ? "Tidak ada laporan rusak yang terbuka." : "Laporan belum termuat."}</p>`}</section>
      ${rr?.rr != null ? `<section class="blok"><h3>Risiko selip</h3>${fakta("Cengkeraman saat basah", basah != null ? basah + "%" : null, basah == null ? "" : basah === 0 ? "Ban bisa selip" : basah <= 40 ? "Tipis, hati-hati saat hujan" : "Aman")}${fakta("Hambatan jalan", angka(rr.rr, 1) + "%", rr.rr_kelas ? "Kelas " + esc(rr.rr_kelas) : "")}${fakta("Tanjakan arah muatan", rr.tanjakan_muatan != null ? angka(rr.tanjakan_muatan, 1) + "%" : null)}<p class="kecil">Perkiraan dari kecepatan dan tanjakan, bukan hasil ukur alat.</p></section>` : ""}
      ${B.length ? `<details class="blok rb-put"${el.querySelector(".rb-put[open]") && el.dataset.km === String(km) ? " open" : ""}><summary>Menunggu keputusan (${B.length})</summary>${B.map((b) => window.ALR_keputusan.kartu(b)).join("")}</details>` : ""}`;
    el.dataset.km = km; el.innerHTML = isi;
  }
  function bukaKm(km, pindah) {
    kmBuka = pilih = Math.max(0, Math.min(N - 1, km)); pilihSendiri = true;
    gambarKm(); gambarJalan();
    if (pindah) $("lyr-satukm").scrollTop = 0; else window.ALR_buka?.("satukm");
  }
  window.ALR_bukaKm = bukaKm;
  window.ALR_kerjaan = (s) => { saring = s; gambarDaftar(); };
  document.addEventListener("click", (e) => { if (e.target.closest("[data-peran-uji]")) setTimeout(() => { gambarKerja(); gambarDaftar(); }, 50); });

  // ---------- tombol Lapor ----------
  const sheet = document.createElement("div"); sheet.className = "rb-sheet"; sheet.hidden = true;
  const PILIHAN = [["inspeksi", "Jalan rusak", "Foto dan lokasi"], ["logistik", "Minta material", "Batu, sirtu, solar"], ["rm", "Perbaikan jalan", "Alat dan hasilnya"], ["lainnya", "Hujan atau lainnya", "Hujan, insiden, unit mogok"]];
  sheet.innerHTML = `<div class="rb-sheet-isi" role="dialog" aria-modal="true" aria-label="Mau lapor apa?"><h2>Mau lapor apa?</h2>
    ${PILIHAN.map(([j, t, k]) => `<button type="button" class="rb-pl" data-lapor="${j}"><span>${window.ALR_ikon3d?.(j === "lainnya" ? "hujan" : j) || ""}</span><div><b>${t}</b><small>${k}</small></div></button>`).join("")}
    <button type="button" class="rb-tombol" data-rb-batal>Batal</button></div>`;
  document.body.appendChild(sheet);
  const tutupSheet = (fokus) => { if (sheet.hidden) return; sheet.hidden = true; if (fokus) $("rbLapor")?.focus(); };
  $("rbLapor")?.addEventListener("click", () => { klik(); sheet.hidden = false; sheet.querySelector("button").focus(); });
  sheet.addEventListener("click", (e) => { if (e.target === sheet || e.target.closest("[data-rb-batal]")) tutupSheet(true); else if (e.target.closest("[data-lapor]")) tutupSheet(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") tutupSheet(true); });

  // ---------- semua ketukan ----------
  const pilihKm = (k) => { pilih = Math.max(0, Math.min(N - 1, k)); pilihSendiri = true; gambarJalan(); };
  document.addEventListener("click", (e) => {
    const q = (s) => e.target.closest(s); let b;
    if ((b = q("[data-rb-km]"))) { klik(); pilihKm(+b.dataset.rbKm); $("rbJalan").querySelector(".rb-k.pilih")?.focus({ preventScroll: true }); }
    else if ((b = q("[data-rb-geser]"))) { klik(); const d = b.dataset.rbGeser; pilihKm(pilih + +d); $("rbJalan").querySelector(`[data-rb-geser="${d}"]`)?.focus({ preventScroll: true }); }
    else if ((b = q("[data-rb-pindah]"))) { klik(); bukaKm(kmBuka + +b.dataset.rbPindah, true); }
    else if ((b = q("[data-rb-buka]"))) { klik(); bukaKm(+b.dataset.rbBuka); }
    else if ((b = q("[data-rb-kerja]"))) { klik(); saring = b.dataset.rbKerja; gambarDaftar(); window.ALR_buka?.("kerjaan"); }
    else if ((b = q("[data-rb-saring]"))) { klik(); saring = b.dataset.rbSaring; gambarDaftar(); }
    else if (q("[data-rb-ulang]")) { klik(); gagalTiket = ""; gambarDaftar(); window.ALR_muatTiket?.(); }
    else if ((b = q("[data-rb-peta]"))) { klik(); const s = +b.dataset.rbPeta; document.querySelector('#tabbar [data-tab="peta"]')?.click(); setTimeout(() => window.ALR_keSta?.(s, 15), 800); }
    else if ((b = q("[data-rb-foto]"))) {
      klik(); const v = document.createElement("div"); v.className = "lp-penampil";
      v.innerHTML = `<img src="${esc(b.dataset.rbFoto)}" alt="Foto jalan"><button type="button" aria-label="Tutup foto">✕</button>`;
      v.onclick = () => { v.classList.remove("tampil"); setTimeout(() => v.remove(), 250); };
      document.body.appendChild(v); requestAnimationFrame(() => v.classList.add("tampil"));
    }
  });
  $("rbJalan")?.addEventListener("keydown", (e) => {
    const d = { ArrowLeft: 1, ArrowRight: -1 }[e.key]; if (!d || !e.target.matches("[data-rb-km]")) return;
    e.preventDefault(); pilihKm(pilih + d); $("rbJalan").querySelector(".rb-k.pilih")?.focus();
  });

  // ---------- sambungkan ke data ----------
  const tugas = $("tugasSaya"); if (tugas) $("rbTugas")?.appendChild(tugas);     // kartu "Kondisi jalan sekarang" pindah ke Kerjaan > Titik rusak
  let antre = 0;
  const semua = () => { clearTimeout(antre); antre = setTimeout(() => { if ($("rbLapor")) $("rbLapor").hidden = cumaLihat(); gambarJalan(); gambarKerja(); gambarDaftar(); if (kmBuka != null && !$("lyr-satukm").hidden) gambarKm(); }, 60); };
  window.addEventListener("alr:tiket", () => { siapTiket = true; semua(); });
  window.addEventListener("alr:tiket-gagal", (e) => { gagalTiket = e.detail?.pesan || "sinyal"; semua(); });
  ["alr:alur", "alr:keputusan", "alr:rr", "alr:pengguna"].forEach((n) => window.addEventListener(n, semua));
  window.addEventListener("alr:hujan3", gambarHujan); gambarHujan();
  window.addEventListener("alr:layar", (e) => { if (e.detail.aktif === "kerjaan") gambarDaftar(); if (e.detail.aktif === "satukm" && kmBuka == null) { kmBuka = pilih ?? 14; gambarKm(); } });
  if (butir().length) siapTiket = true;
  gambarKerja(); gambarDaftar();
  async function muat() {
    const [a, b, c] = await Promise.allSettled([ambil("segmen.geojson"), ambil("per_km.json"), ambil("gps_rapat.json")]);
    if (a.status === "fulfilled") SEG = a.value.features.map((f) => f.properties);
    if (b.status === "fulfilled") PK = b.value;
    if (c.status === "fulfilled") GR = c.value;
    [a, b, c].forEach((x) => x.status === "rejected" && console.warn("ALR rombak:", x.reason));
    if (!SEG && $("rbJalan")) $("rbJalan").innerHTML = '<p class="kecil">Kondisi jalan belum bisa dimuat. Cek sinyal, nanti dicoba lagi otomatis.</p>';
    semua();
  }
  muat(); setInterval(() => document.visibilityState === "visible" && muat(), 10 * 60000);
})();
