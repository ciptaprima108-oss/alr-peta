// Halaman Kondisi Jalan ALR: nilai kondisi jalan dari performa DT, filter rentang tanggal, per hari/minggu/bulan
(function () {
  const $ = (id) => document.getElementById(id);
  const WARNA = { LAYAK: "#2E7D32", KURANG: "#D98200", TIDAK: "#C8321F", KOSONG: "#DDE1DA" };
  const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const BIRU = "#2A2F2B";
  let KM = null,
  HARI = new Map(), JAM = {}, KL = {}, TELAT = 195, mode = "hari", grafik = {}, awalData, akhirData;

  const gelap = () => document.documentElement.getAttribute("data-tema") === "gelap";
  const WT = () => gelap() ? { tick: "#A9B8CA", grid: "rgba(255,255,255,.08)", leg: "#D3DCE7" } : { tick: "#64748b", grid: "#eef2f6", leg: "#334155" };
  function warnaTema() { WARNA.KOSONG = gelap() ? "#2A3646" : "#DDE1DA"; if (window.Chart) Chart.defaults.color = gelap() ? "#C9D4E2" : "#3E4541"; }
  if (window.Chart) { Chart.defaults.font.family = "Barlow, system-ui, sans-serif"; Chart.defaults.font.size = 14; Chart.defaults.color = "#3E4541"; }
  // ---------- util ----------
  const tgl = (s) => new Date(s + "T00:00:00");
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const tambah = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const fmt = (d) => `${d.getDate()} ${BULAN[d.getMonth()]}`;
  const fmtPanjang = (d) => `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
  const senin = (d) => tambah(d, -((d.getDay() + 6) % 7));
  const jamMenit = (m) => { if (m == null) return "-"; m = Math.round(m); const j = Math.floor(m / 60), s = m % 60; return j ? `${j} jam${s ? " " + s + " mnt" : ""}` : `${s} mnt`; };
  const r1 = (x) => Math.round(x * 10) / 10;   // jam tertahan 1 desimal (data GPS per menit sejak 25 Nov 2026)
  const rata = (a) => { const v = a.filter((x) => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const rataBobot = (a, w) => { let s = 0, n = 0; a.forEach((x, i) => { if (x != null && w[i]) { s += x * w[i]; n += w[i]; } }); return n ? s / n : rata(a); };
  const kodeStatus = (i) => i == null ? "KOSONG" : i >= (KL.batas_layak ?? 75) ? "LAYAK" : i >= (KL.batas_perhatian ?? 50) ? "KURANG" : "TIDAK";
  const NAMA = { LAYAK: "Kondisi baik", KURANG: "Perlu perhatian", TIDAK: "Perlu perbaikan", KOSONG: "Tidak ada data" };
  const JUDUL = { LAYAK: "Jalan ALR dalam kondisi baik", KURANG: "Jalan ALR perlu perhatian", TIDAK: "Jalan ALR perlu perbaikan", KOSONG: "Belum ada data jalan ALR" };
  const IKON = { LAYAK: "✅", KURANG: "⚠️", TIDAK: "⛔", KOSONG: "📭" };

  // ringkas sekumpulan hari (yang ada datanya) jadi satu angka per ukuran
  function ringkas(hari) {
    const a = hari.filter(Boolean);
    if (!a.length) return null;
    const nt = a.map((x) => x.n_trip), rit = nt.reduce((s, x) => s + (x || 0), 0), telat = a.reduce((s, x) => s + (x.n_lambat || 0), 0);
    const nilai = rata(a.map((x) => x.indeks));
    return { hariData: a.length, rit: rit || null, waktu: rataBobot(a.map((x) => x.median_menit), nt), pctTelat: rit ? telat / rit * 100 : null,
      kosong: rataBobot(a.map((x) => x.kosong_menit), nt), muatBsr: rataBobot(a.map((x) => x.muat_bsr_menit), nt),
      bongkar: rataBobot(a.map((x) => x.bongkar_107_menit), nt),
      speed: rata(a.map((x) => x.gps_speed)), berhenti: rata(a.map((x) => x.gps_pct_berhenti)), nilai: nilai == null ? null : Math.round(nilai), kode: kodeStatus(nilai) };
  }

  // ---------- rentang ----------
  function rentang() { return [tgl($("dari").value), tgl($("sampai").value)]; }
  // satu titik grafik otomatis mengikuti panjang rentang; bisa diganti lewat tombol di kartu grafik
  function modeOtomatis(dari, sampai) { const n = Math.round((sampai - dari) / 864e5) + 1; return n <= 45 ? "hari" : n <= 150 ? "minggu" : "bulan"; }
  function aturMode(m) { mode = m; document.querySelectorAll("[data-m]").forEach((x) => x.classList.toggle("aktif", x.dataset.m === m)); }
  function teksPeriode(label) {
    const [d, s] = rentang(), n = Math.round((s - d) / 864e5) + 1;
    $("periodeTeks").innerHTML = `<b>${label}</b>: ${n === 1 ? fmtPanjang(d) : `${fmtPanjang(d)} sampai ${fmtPanjang(s)}`}`;
  }
  function setRentang(dari, sampai, label) {
    if (dari < awalData) dari = awalData;
    $("dari").value = iso(dari); $("sampai").value = iso(sampai);
    aturMode(modeOtomatis(dari, sampai)); teksPeriode(label); gambar();
  }
  document.querySelectorAll("[data-p]").forEach((b) => b.onclick = () => {
    document.querySelectorAll("[data-p]").forEach((x) => x.classList.toggle("aktif", x === b));
    const p = b.dataset.p;
    setRentang(p === "semua" ? awalData : tambah(akhirData, -(+p - 1)), akhirData, b.textContent);
  });
  $("btnUbahTgl").onclick = () => {
    const t = $("tglSendiri"), buka = t.hidden; t.hidden = !buka;
    $("btnUbahTgl").setAttribute("aria-expanded", buka); $("btnUbahTgl").textContent = buka ? "Tutup" : "Pilih tanggal";
  };
  // tanggal "dari" tidak boleh sesudah "sampai" (dan sebaliknya); juga dijaga di dalam rentang data
  ["dari", "sampai"].forEach((id) => $(id).onchange = () => {
    const jepit = (d) => d < awalData ? awalData : d > akhirData ? akhirData : d;
    let d = tgl($("dari").value), s = tgl($("sampai").value);
    if (isNaN(d) || isNaN(s)) return;
    d = jepit(d); s = jepit(s);
    if (d > s) { if (id === "dari") s = d; else d = s; }
    document.querySelectorAll("[data-p]").forEach((x) => x.classList.remove("aktif"));
    setRentang(d, s, "Tanggal pilihan");
  });
  document.querySelectorAll("[data-m]").forEach((b) => b.onclick = () => { aturMode(b.dataset.m); gambar(); });

  // ---------- periode (hari/minggu/bulan), tanggal tanpa data tetap ditampilkan ----------
  function periode(dari, sampai) {
    const out = [], peta = new Map();
    for (let d = new Date(dari); d <= sampai; d = tambah(d, 1)) {
      const k = mode === "hari" ? iso(d) : mode === "minggu" ? iso(senin(d)) : iso(d).slice(0, 7);
      if (!peta.has(k)) {
        let label, judul;
        if (mode === "hari") { label = fmt(d); judul = d.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short", year: "numeric" }); }
        else if (mode === "minggu") { const s = senin(d); label = fmt(s); judul = `${fmt(s)} - ${fmtPanjang(tambah(s, 6))}`; }
        else { label = `${BULAN[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`; judul = `${BULAN[d.getMonth()]} ${d.getFullYear()}`; }
        peta.set(k, { label, judul, hari: [], tgl: [] }); out.push(peta.get(k));
      }
      peta.get(k).hari.push(HARI.get(iso(d)) || null); peta.get(k).tgl.push(iso(d));
    }
    return out.map((p) => ({ ...p, r: ringkas(p.hari) }));
  }

  function rentangKosong(dari, sampai) {
    const hasil = []; let mulai = null;
    for (let d = new Date(dari); d <= tambah(sampai, 1); d = tambah(d, 1)) {
      const kosong = d <= sampai && !HARI.has(iso(d));
      if (kosong && !mulai) mulai = new Date(d);
      if (!kosong && mulai) { const akhir = tambah(d, -1), n = Math.round((akhir - mulai) / 864e5) + 1; hasil.push(n === 1 ? `${fmt(mulai)}` : `${fmt(mulai)} - ${fmt(akhir)} (${n} hari)`); mulai = null; }
    }
    return hasil;
  }

  // ---------- grafik ----------
  function opsi(satuan, extra = {}) {
    return { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { title: (c) => c[0] && c[0].chart.$judul[c[0].dataIndex],
        label: (c) => c.dataset.label === "Target" ? ` Target: ${c.parsed.y} ${satuan}` : c.parsed.y == null ? " Tidak ada data" : ` ${c.dataset.label}: ${c.parsed.y} ${satuan}` } } },
      scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 14, color: WT().tick } },
        y: { beginAtZero: true, grid: { color: WT().grid }, border: { display: false }, ticks: { color: WT().tick }, ...extra } } };
  }
  function buat(id, data, o, judul) {
    grafik[id]?.destroy(); grafik[id] = new Chart($(id), { data, options: o }); grafik[id].$judul = judul;
    // grafik tanpa data sama sekali disembunyikan, biar tidak ada kotak kosong
    const ada = data.datasets.some((d) => d.label !== "Target" && d.data.some((v) => v != null && v !== 0));
    const kartu = $(id).closest(".kg"); if (kartu) kartu.hidden = !ada;
  }
  const target = (n, v) => ({ type: "line", label: "Target", data: Array(n).fill(v), borderColor: "#94a3b8", borderWidth: 1.5, borderDash: [6, 4], pointRadius: 0, pointHitRadius: 0 });
  const batang = (label, data, warna) => ({ type: "bar", label, data, backgroundColor: warna, borderRadius: 4, borderSkipped: "start", maxBarThickness: 32 });
  const garis = (label, data) => ({ type: "line", label, data, borderColor: BIRU, backgroundColor: BIRU, borderWidth: 2, pointRadius: 3, pointHoverRadius: 6, spanGaps: false, tension: 0.2 });
  const s1 = (x) => x == null ? null : Math.round(x * 10) / 10;

  function gambar() {
    let [dari, sampai] = rentang();
    if (isNaN(dari) || isNaN(sampai)) return;
    if (dari > sampai) [dari, sampai] = [sampai, dari];
    const P = periode(dari, sampai), L = P.map((p) => p.label), J = P.map((p) => p.judul), n = P.length;

    const o = opsi("", { max: 100 }), sehari = iso(dari) === iso(sampai);
    if (sehari) {
      // 1 hari = 24 batang, satu per jam (nilai dari kecepatan DT jalan & % berhenti di jam itu)
      const pj = new Map((JAM[iso(dari)] || []).map((x) => [x[0], x]));
      const LJ = Array.from({ length: 24 }, (_, j) => String(j).padStart(2, "0")), JJ = LJ.map((j) => `Jam ${j}.00 - ${j}.59`);
      const v = LJ.map((_, j) => pj.get(j)?.[1] ?? null);
      o.plugins.tooltip.callbacks.label = (c) => { const x = pj.get(c.dataIndex); return x && x[1] != null ? ` Nilai ${x[1]}, DT jalan ${x[2] ?? "-"} km/jam, berhenti ${Math.round(x[3])}%, ${x[5]} unit` : " Tidak ada data GPS di jam ini"; };
      o.scales.x.ticks.autoSkip = false; o.scales.x.ticks.callback = (val, i) => i % 3 === 0 ? LJ[i] : "";
      o.scales.x.title = { display: true, text: "Jam", color: WT().tick };
      buat("cNilai", { labels: LJ, datasets: [batang("Nilai", v.map((x) => x ?? 100), v.map((x) => WARNA[x == null ? "KOSONG" : kodeStatus(x)])), target(24, KL.batas_layak ?? 75)] }, o, JJ);
      $("cNilai").closest(".kg").hidden = false;
      if ($("titikKet")) $("titikKet").textContent = pj.size ? "Satu batang = 1 jam. Nilai per jam dihitung dari kecepatan DT dan lama berhenti." : "Belum ada data GPS per jam untuk tanggal ini.";
    } else {
      o.plugins.tooltip.callbacks.label = (c) => { const r = P[c.dataIndex].r; return r ? ` Nilai ${r.nilai}, ${NAMA[r.kode].toLowerCase()}` : " Tidak ada data (belum diupload)"; };
      buat("cNilai", { labels: L, datasets: [batang("Nilai", P.map((p) => p.r ? p.r.nilai : 100), P.map((p) => WARNA[p.r ? p.r.kode : "KOSONG"])),
        target(n, KL.batas_layak ?? 75)] }, o, J);
      if ($("titikKet")) $("titikKet").textContent = `Satu batang = 1 ${mode}.`;
    }
    const TAHAP = [["Kosongan 107 → BSR", "kosong", "#2a78d6"], ["Antre & muat di BSR", "muatBsr", "#eb6834"],
                   ["Muatan BSR → 107", "waktu", "#1baf7a"], ["Bongkar di 107", "bongkar", "#eda100"]];
    const adaTahap = TAHAP.filter(([, k]) => P.some((p) => p.r && p.r[k] != null));
    const oS = opsi("jam"); oS.scales.x.stacked = oS.scales.y.stacked = true;
    oS.plugins.legend = { display: true, position: "top", align: "start", labels: { boxWidth: 12, boxHeight: 12, color: WT().leg } };
    oS.plugins.tooltip.callbacks.label = (c) => c.parsed.y == null ? null : ` ${c.dataset.label}: ${jamMenit(c.parsed.y * 60)}`;
    oS.plugins.tooltip.callbacks.footer = (items) => { const t = items.reduce((s, i) => s + (i.parsed.y || 0), 0); return t ? `Total 1 rit: ${jamMenit(t * 60)}` : "Tidak ada data"; };
    buat("cSiklus", { labels: L, datasets: adaTahap.map(([nama, k, w]) => ({ type: "bar", label: nama, data: P.map((p) => p.r && p.r[k] != null ? s1(p.r[k] / 60) : null),
      backgroundColor: w, borderColor: "#ffffff", borderWidth: { top: 2 }, borderSkipped: false, maxBarThickness: 34 })) }, oS, J);
    const hilang = TAHAP.filter((t) => !adaTahap.includes(t)).map(([nama]) => nama.toLowerCase());
    $("infoSiklus").hidden = !hilang.length;
    $("infoSiklus").innerHTML = hilang.length ? `ℹ️ Waktu ${hilang.join(" dan ")} belum bisa dihitung: jam keluar/masuk di data trip belum terbaca.` : "";
    const oW = opsi("jam"); oW.plugins.legend = { display: true, position: "top", align: "start", labels: { boxWidth: 12, boxHeight: 12, color: WT().leg, filter: (i) => i.text !== "Target" } };
    oW.plugins.tooltip.callbacks.label = (c) => c.parsed.y == null ? null : c.dataset.label === "Target" ? ` Target muatan: ${jamMenit(c.parsed.y * 60)}` : ` ${c.dataset.label}: ${jamMenit(c.parsed.y * 60)}`;
    const wr = (lbl, k, w) => ({ ...garis(lbl, P.map((p) => p.r && p.r[k] != null ? s1(p.r[k] / 60) : null)), borderColor: w, backgroundColor: w });
    buat("cWaktu", { labels: L, datasets: [wr("Muatan BSR → 107", "waktu", "#1baf7a"), wr("Kosongan 107 → BSR", "kosong", "#2a78d6"), target(n, s1((KL.durasi_bagus_menit ?? 120) / 60))] }, oW, J);
    buat("cTelat", { labels: L, datasets: [batang("Rit telat", P.map((p) => p.r && s1(p.r.pctTelat)), BIRU)] }, opsi("%"), J);
    buat("cRit", { labels: L, datasets: [batang("Jumlah rit", P.map((p) => p.r && p.r.rit), BIRU)] }, opsi("rit"), J);
    buat("cSpeed", { labels: L, datasets: [garis("Kecepatan", P.map((p) => p.r && s1(p.r.speed))), target(n, KL.speed_bagus_kmh ?? 20)] }, opsi("km/jam"), J);

    const kosong = rentangKosong(dari, sampai);
    $("infoKosong").hidden = !kosong.length;
    $("infoKosong").innerHTML = kosong.length ? `📭 <b>Kenapa ada yang kosong?</b> Tanggal ini belum ada data yang diupload: ${kosong.join(", ")}.` : "";

    // ringkasan seluruh rentang + banding dengan rentang sebelumnya yang sama panjang
    const semua = [], sebelum = [], panjang = Math.round((sampai - dari) / 864e5) + 1;
    for (let d = new Date(dari); d <= sampai; d = tambah(d, 1)) semua.push(HARI.get(iso(d)));
    for (let d = tambah(dari, -panjang); d < dari; d = tambah(d, 1)) sebelum.push(HARI.get(iso(d)));
    status(ringkas(semua), ringkas(sebelum), dari, sampai, panjang);
    if (KM) perKm(dari, sampai);
    tabel(P);
  }

  // ---------- per kilometer ----------
  let ARAH = "semua", RENTANG = null;
  const NAMA_ARAH = { semua: "", muatan: " (arah muatan BSR → 107)", kosongan: " (arah kosongan 107 → BSR)" };
  const sumber = (a) => a === "semua" || !KM.arah ? KM.hari : KM.arah[a];
  function jumlah(src, dari, sampai) {
    const tot = KM.km.map(() => [0, 0, 0, 0, 0, new Set()]);
    for (let d = new Date(dari); d <= sampai; d = tambah(d, 1)) {
      const h = src[iso(d)]; if (!h) continue;
      for (const k in h) { const t = tot[k], v = h[k]; for (let i = 0; i < 5; i++) t[i] += v[i]; v[5].forEach((u) => t[5].add(u)); }
    }
    tot.forEach((t) => { t[1] = r1(t[1]); t[2] = r1(t[2]); });
    return tot;
  }
  document.querySelectorAll("[data-a]").forEach((b) => b.onclick = () => {
    ARAH = b.dataset.a;
    document.querySelectorAll("[data-a]").forEach((x) => x.classList.toggle("aktif", x === b));
    if (KM && RENTANG) perKm(...RENTANG);
  });

  function perKm(dari, sampai) {
    RENTANG = [dari, sampai];
    const daftar = KM.km, n = daftar.length, tot = jumlah(sumber(ARAH), dari, sampai);
    const totSemua = jumlah(KM.hari, dari, sampai);
    const totM = KM.arah ? jumlah(KM.arah.muatan, dari, sampai) : null, totK = KM.arah ? jumlah(KM.arah.kosongan, dari, sampai) : null;
    const semuaUrut = [...daftar].reverse();                     // BSR (KM 28-29) di kiri, 107 di kanan = arah muatan
    const urut = semuaUrut.filter((k) => !k.zona);                // zona antre/parkir tidak digambar di grafik (bukan masalah jalan)
    const zonaJam = {};
    semuaUrut.filter((k) => k.zona).forEach((k) => { const t = totSemua[k.km]; zonaJam[k.zona] = r1((zonaJam[k.zona] || 0) + t[1] + t[2]); });
    for (let d = new Date(dari); d <= sampai; d = tambah(d, 1)) { const z = KM.zona_hari?.[iso(d)]; if (z) for (const n in z) { const nm = n.replace(/ \(STA.*\)$/, ""); zonaJam[nm] = r1((zonaJam[nm] || 0) + z[n]); } }
    const L = urut.map((k) => String(k.km)), T = urut.map((k) => tot[k.km]);
    const speed = T.map((t) => t[4] ? s1(t[3] / t[4]) : null);
    const oA = opsi("jam"); oA.scales.x.stacked = oA.scales.y.stacked = true; oA.scales.x.title = { display: true, text: "KM (BSR di kiri, 107 di kanan)", color: WT().tick };
    oA.plugins.legend = { display: true, position: "top", align: "start", labels: { boxWidth: 12, boxHeight: 12, color: WT().leg } };
    oA.plugins.tooltip.callbacks.title = (c) => `${urut[c[0].dataIndex].label}${urut[c[0].dataIndex].zona ? " · " + urut[c[0].dataIndex].zona : ""}`;
    oA.plugins.tooltip.callbacks.footer = (c) => { const t = T[c[0].dataIndex]; return `${t[5].size} unit lewat · ${t[0]} titik GPS`; };
    buat("cKmStop", { labels: L, datasets: [
      { type: "bar", label: "Berhenti mesin hidup", data: T.map((t) => t[1]), backgroundColor: "#eb6834", borderColor: "#fff", borderWidth: { top: 2 }, borderSkipped: false },
      { type: "bar", label: "Berhenti mesin mati", data: T.map((t) => t[2]), backgroundColor: "#2a78d6", borderColor: "#fff", borderWidth: { top: 2 }, borderSkipped: false }] }, oA, L);
    const oB = opsi("km/jam"); oB.scales.x.title = { display: true, text: "KM (BSR di kiri, 107 di kanan)", color: WT().tick };
    oB.plugins.tooltip.callbacks.title = (c) => urut[c[0].dataIndex].label;
    oB.plugins.tooltip.callbacks.label = (c) => c.parsed.y == null ? " Tidak ada data" : ` Kecepatan ${c.parsed.y} km/jam · ${c.parsed.y <= 13 ? "lambat" : c.parsed.y <= 17 ? "agak pelan" : "lancar"}`;
    buat("cKmSpeed", { labels: L, datasets: [batang("Kecepatan", speed, speed.map((v) => v == null ? "#e5e7eb" : v <= 13 ? WARNA.TIDAK : v <= 17 ? WARNA.KURANG : WARNA.LAYAK)),
      target(n, KL.speed_bagus_kmh ?? 20)] }, oB, L);

    strip(semuaUrut, totM, totK, totSemua);
    document.querySelectorAll(".nArah").forEach((e) => e.textContent = NAMA_ARAH[ARAH]);
    // KM paling bermasalah (bukan zona antre/parkir)
    const skor = daftar.filter((k) => !k.zona).map((k) => { const t = totSemua[k.km]; return { k, jam: r1(t[1] + t[2]), hidup: r1(t[1]), sp: t[4] ? t[3] / t[4] : null, unit: t[5].size,
        m: totM ? r1(totM[k.km][1] + totM[k.km][2]) : null, ks: totK ? r1(totK[k.km][1] + totK[k.km][2]) : null }; })
      .filter((x) => x.jam > 0 || (x.sp != null && x.sp <= 13)).sort((a, b) => b.jam - a.jam).slice(0, 3);
    $("topKm").innerHTML = skor.length ? `<div class="top">${skor.map((x, i) => `<div class="it" data-km="${x.k.km}"><div class="rambu"><svg viewBox="0 0 38 34" aria-hidden="true"><path d="M19 2 36 32H2z" fill="#F2B705" stroke="#23282A" stroke-width="2.5" stroke-linejoin="round"/><path d="M19 12v9M19 25v1" stroke="#23282A" stroke-width="3.5" stroke-linecap="round"/></svg><b class="km">${x.k.label}</b></div>
        <b>${x.jam} jam</b> DT berhenti di KM ini, ${x.hidup} jam di antaranya mesin hidup.${x.m != null ? `<br>Arah muatan ${x.m} jam, arah kosongan ${x.ks} jam.` : ""}<br>Kecepatan ${x.sp != null ? Math.round(x.sp) + " km/jam" : "belum ada data"}, ${x.unit} unit lewat.<span class="rr-isi"></span></div>`).join("")}</div>`
      : `<p style="color:#C3C9C3;font-size:17px">Tidak ada KM bermasalah di rentang tanggal ini.</p>`;
    if (window.isiRR) window.isiRR();
    window.ALR_KM_DATA = { km: KM.km, totM, totK, totSemua, dari, sampai };
    window.dispatchEvent(new CustomEvent("alr:km", { detail: { top: skor.map((x) => x.k) } }));
    const zt = Object.entries(zonaJam).filter(([, v]) => v);
    if (zt.length) $("topKm").innerHTML += `<div class="kosong-info">Tidak dihitung karena bukan masalah jalan: ${zt.map(([z, v]) => `${z} ${v} jam`).join(", ")}.</div>`;

    // tabel warna KM x periode
    const P = periode(dari, sampai);
    const per = [];  // per periode: jam tertahan per km
    for (const p of P) {
      const a = Array(n).fill(null);
      p.tgl.forEach((t) => { const h = sumber(ARAH)[t]; if (!h) return; for (const k in h) a[k] = r1((a[k] || 0) + h[k][1] + h[k][2]); });
      per.push(a);
    }
    const maks = Math.max(1, ...per.flatMap((a) => urut.map((k) => a[k.km] || 0)));
    const warna = (v) => { if (!v) return "#F1F3EF"; const x = Math.min(1, v / Math.max(6, maks * 0.6)); return `rgba(200,50,31,${0.12 + 0.8 * x})`; };
    $("heat").innerHTML = `<table class="heat"><thead><tr><th></th>${P.map((p) => `<th>${p.label}</th>`).join("")}</tr></thead><tbody>` +
      semuaUrut.map((k) => `<tr><th>${k.label}${k.zona ? "*" : ""}</th>${per.map((a, i) => { const v = a[k.km];
        return `<td style="background:${k.zona ? (v ? "#DDE1DA" : "#F1F3EF") : warna(v)};color:${!k.zona && v && v / maks > 0.5 ? "#fff" : "#111"}" title="${k.label} · ${P[i].judul}: ${v ? v + " jam unit tertahan" : "tidak ada"}">${v || ""}</td>`; }).join("")}</tr>`).join("") + `</tbody></table>`;
  }

  // pita jalur BSR (kiri) -> 107 (kanan), dua lajur: atas muatan (BSR -> 107), bawah kosongan (107 -> BSR)
  // PITA "km" = kotak per 1 KM, "200" = kotak per 200 meter
  let PITA = "km", P200 = null, ARGS = null;
  const fmtSta = (v) => { let km = Math.floor(v + 1e-9), m = Math.round((v - km) * 1000); if (m === 1000) { km++; m = 0; } return `${km}+${String(m).padStart(3, "0")}`; };
  const muat200 = () => P200 || (P200 = fetch("data/per_200m.json", { cache: "no-cache" }).then((r) => r.ok ? r.json() : null).catch(() => null));
  function jumlah200(src, n, dari, sampai) {
    const tot = Array.from({ length: n }, () => [0, 0, 0, 0, 0]);
    if (src) for (let d = new Date(dari); d <= sampai; d = tambah(d, 1)) { const h = src[iso(d)]; if (h) for (const i in h) for (let j = 0; j < 5; j++) tot[i][j] += h[i][j]; }
    return tot;
  }
  window.ALR_setPita = (m) => {
    PITA = m;
    document.querySelectorAll("[data-pita]").forEach((x) => x.classList.contains("mi") || x.classList.toggle("aktif", x.dataset.pita === m));
    if (ARGS) strip(...ARGS);
  };
  document.querySelectorAll(".pita-mode [data-pita]").forEach((b) => b.onclick = () => window.ALR_setPita(b.dataset.pita));

  async function strip(urut, totM, totK, totSemua) {
    ARGS = [urut, totM, totK, totSemua];
    let units, LT;
    if (PITA === "200") {
      const d = await muat200();
      if (!d) { PITA = "km"; return strip(...ARGS); }
      if (PITA !== "200") return;
      const [dari, sampai] = RENTANG, n = d.seg.length;
      units = [...d.seg].reverse().map((sg) => ({ key: sg.i, km: Math.floor(sg.sta_awal + 1e-9), sta: sg.sta_awal, label: `STA ${fmtSta(sg.sta_awal)}`, zona: sg.zona, kiri: Math.round((sg.sta_awal + 0.2) * 10) / 10 }));
      LT = totM ? [{ tot: jumlah200(d.arah?.muatan, n, dari, sampai), nama: "muatan" }, { tot: jumlah200(d.arah?.kosongan, n, dari, sampai), nama: "kosongan" }] : [{ tot: jumlah200(d.hari, n, dari, sampai), nama: "semua" }];
    } else {
      units = urut.map((k) => ({ key: k.km, km: k.km, label: k.label, zona: k.zona, kiri: k.km + 1 }));
      LT = totM ? [{ tot: totM, nama: "muatan" }, { tot: totK, nama: "kosongan" }] : [{ tot: totSemua, nama: "semua" }];
    }
    const per200 = PITA === "200";
    const jamOf = (t, u) => u.zona ? 0 : r1(t[u.key][1] + t[u.key][2]);
    const maks = Math.max(per200 ? 3 : 6, ...LT.flatMap((l) => units.map((u) => jamOf(l.tot, u))));
    // tiga warna tegas: hijau sedikit berhenti, kuning sedang, merah lama
    const kelas = (u, j) => u.zona ? "z" : j >= maks * 0.6 ? "m" : j >= maks * 0.25 ? "k" : "h";
    const WK = { h: "#3FA34D", k: "#F2B705", m: "#E5341F" }, TK = { h: "#fff", k: "#23282A", m: "#fff" };
    const judul = (u, l, j) => `${u.label}, jalur ${l.nama}${u.zona ? ", " + u.zona + " (tidak dihitung)" : ": " + j + " jam DT berhenti"}`;
    const n = units.length, x0 = 50, w = per200 ? 40 : 900 / n, x1 = x0 + n * w, VB = x1 + 50, hgt = 42;
    const dua = LT.length > 1, yA = 66, gap = per200 ? 24 : 36, yB = yA + hgt + gap + 14;
    const laju = (t, u) => t[u.key][4] ? t[u.key][3] / t[u.key][4] : null;
    let g = `<defs><pattern id="arsir" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#454B4D"/><line x1="0" y1="0" x2="0" y2="7" stroke="#7A8183" stroke-width="2.5"/></pattern>
      <marker id="panah" markerWidth="10" markerHeight="10" refX="7" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#F2B705"/></marker></defs>`;
    const lajurY = dua ? [yA, yB] : [yA];
    LT.forEach((l, li) => units.forEach((u, i) => {
      const x = x0 + i * w, j = jamOf(l.tot, u), c = kelas(u, j), y = lajurY[li], cx = x + w / 2;
      g += `<rect class="kotak-km" data-km="${u.km}"${per200 ? ` data-sta="${u.sta}"` : ""} data-lajur="${l.nama}" x="${x + 1.5}" y="${y}" width="${w - 3}" height="${hgt}" rx="4" fill="${c === "z" ? "url(#arsir)" : WK[c]}"><title>${judul(u, l, j)}</title></rect>`;
      if (c === "z") return;
      g += `<text x="${cx}" y="${y + 22}" text-anchor="middle" font-size="${j >= 100 ? 15 : 17}" font-weight="700" fill="${TK[c]}" pointer-events="none">${j}</text>`;
      g += `<text x="${cx}" y="${y + 35}" text-anchor="middle" font-size="10" fill="${TK[c]}" pointer-events="none">jam</text>`;
      const v = laju(l.tot, u);
      if (v) g += `<text x="${cx}" y="${y + hgt + 13}" text-anchor="middle" font-size="10.5" fill="#AEB6AE" pointer-events="none">${Math.round(v)}km/j</text>` +
        (per200 ? "" : `<text x="${cx}" y="${y + hgt + 26}" text-anchor="middle" font-size="10.5" fill="#AEB6AE" pointer-events="none">${Math.max(1, Math.round(60 / v))} mnt</text>`);
    }));
    if (dua) g += `<line x1="${x0}" y1="${yB - 8}" x2="${x1}" y2="${yB - 8}" stroke="#F2B705" stroke-width="2.5" stroke-dasharray="12 8"/>`;
    units.forEach((u, i) => {
      const x = x0 + i * w, sta = u.kiri, bulat = Math.abs(sta - Math.round(sta)) < 1e-6;
      const besar = per200 ? bulat : (sta % 5 === 0 || i === 0);
      g += `<line x1="${x}" y1="${yA - 4}" x2="${x}" y2="${yA - (besar ? 12 : 7)}" stroke="#B8BFB7" stroke-width="1.5"/>`;
      if (besar) g += `<text x="${x}" y="${yA - 16}" text-anchor="${i === 0 ? "start" : "middle"}" font-size="14" fill="#D7DCD5">STA ${Math.round(sta)}</text>`;
    });
    g += `<text x="${x1}" y="${yA - 16}" text-anchor="end" font-size="14" fill="#D7DCD5">STA 0</text>`;
    const yAkhir = lajurY[lajurY.length - 1] + hgt + (per200 ? 18 : 30), ym = dua ? yB - 4 : yA + hgt / 2 + 7;
    g += `<text x="${x0 - 8}" y="${ym}" text-anchor="end" font-size="20" font-weight="700" fill="#F2B705">BSR</text><text x="${x1 + 8}" y="${ym}" font-size="20" font-weight="700" fill="#F2B705">107</text>`;
    g += `<text x="${x0}" y="20" font-size="17" font-weight="700" fill="#fff">${dua ? "JALUR MUATAN" : "SEMUA ARAH"}</text>` + (dua ? `<text x="${x0 + 118}" y="20" font-size="15" fill="#C3C9C3">BSR ke 107</text><line x1="${x0 + 195}" y1="15" x2="${x0 + 260}" y2="15" stroke="#F2B705" stroke-width="3" marker-end="url(#panah)"/>` : "");
    if (dua) g += `<line x1="${x0 + 65}" y1="${yAkhir + 14}" x2="${x0}" y2="${yAkhir + 14}" stroke="#F2B705" stroke-width="3" marker-end="url(#panah)"/><text x="${x0 + 80}" y="${yAkhir + 20}" font-size="17" font-weight="700" fill="#fff">JALUR KOSONGAN</text><text x="${x0 + 215}" y="${yAkhir + 20}" font-size="15" fill="#C3C9C3">107 ke BSR</text>`;
    const sv = $("strip");
    sv.setAttribute("viewBox", `0 0 ${VB} ${yAkhir + (dua ? 30 : 4)}`);
    sv.style.minWidth = per200 ? `${VB}px` : ""; sv.style.width = per200 ? `${VB}px` : "";
    sv.classList.toggle("per200", per200);
    sv.innerHTML = g;
    if ($("geserHint")) $("geserHint").textContent = per200 ? `Geser pita ke kiri. ${n} kotak, tiap kotak 200 meter, dari BSR sampai 107.` : "Geser pita ke kiri untuk melihat sampai 107";
    if ($("pitaHint")) $("pitaHint").innerHTML = per200 ? "Tiap kotak = 200 meter. Pencet kotak untuk rincian KM-nya. GPS tercatat per jam, jadi ini petunjuk titik yang paling sering dipakai berhenti." : "Pencet kotak untuk rincian. Pilih <b>Per 200 meter</b> untuk lihat titik berhenti lebih detail.";
    if (per200) { const gl = sv.parentElement, i0 = units.findIndex((u) => !u.zona); if (gl) requestAnimationFrame(() => gl.scrollLeft = Math.max(0, x0 + i0 * w - 70)); }
    // --- HP: daftar tegak, satu baris per KM (cadangan) ---
    if (!per200) {
      const sel = (u, l) => { const j = jamOf(l.tot, u), c = kelas(u, j);
        return `<span class="sel ${c}" title="${judul(u, l, j)}">${c === "z" ? "parkir" : j ? j + " jam" : "lancar"}</span>`; };
      $("stripHp").innerHTML = `<div class="sh-kepala"><span></span>${LT.map((l) => l.nama === "muatan" ? `<span>Jalur muatan<br><small>BSR ke 107 ↓</small></span>` : l.nama === "kosongan" ? `<span>Jalur kosongan<br><small>107 ke BSR ↑</small></span>` : `<span>Semua</span>`).join("")}</div>
        <div class="sh-ujung">BSR (STA 29)</div>
        ${units.map((u) => `<div class="sh-baris"><span class="sh-km">${u.label}</span>${LT.map((l) => sel(u, l)).join("")}</div>`).join("")}
        <div class="sh-ujung">107 (STA 0)</div>`;
    }
  }

  const ik = (n) => `<svg class="ik"><use href="#i-${n}"/></svg>`;
  function banding(a, b, satuan, naikBaik, f = (x) => s1(x)) {
    if (a == null || b == null) return `<span class="netral">belum ada pembanding</span>`;
    const d = a - b; if (Math.abs(d) < 0.05 * Math.max(1, Math.abs(b))) return `<span class="netral">sama seperti sebelumnya</span>`;
    const baik = naikBaik ? d > 0 : d < 0;
    return `<span class="${baik ? "baik" : "buruk"}">${ik(d > 0 ? "naik" : "turun")}${d > 0 ? "naik" : "turun"} ${f(Math.abs(d))}${satuan}</span> <span class="netral">(${baik ? "lebih baik" : "lebih buruk"})</span>`;
  }

  // meter setengah lingkaran 0-100
  function meter(nilai, warna) {
    const r = 80, cx = 100, cy = 96, sudut = Math.PI * (1 - Math.max(0, Math.min(100, nilai)) / 100);
    const x = cx + r * Math.cos(sudut), y = cy - r * Math.sin(sudut);
    return `<svg viewBox="0 0 200 118" role="img" aria-label="Nilai ${nilai} dari 100">
      <path d="M20 96 A80 80 0 0 1 180 96" fill="none" style="stroke:var(--garis)" stroke-width="18" stroke-linecap="round"/>
      <path d="M20 96 A80 80 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}" fill="none" stroke="${warna}" stroke-width="18" stroke-linecap="round"/>
      <text x="100" y="92" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="700" font-size="50" style="fill:var(--tinta)">${nilai}</text>
      <text x="100" y="113" text-anchor="middle" font-family="Barlow, sans-serif" font-size="13" style="fill:var(--pudar)">dari 100</text></svg>`;
  }
  // gambar: dump truck di jalan hauling dengan lampu rambu sesuai kondisi
  function adegan(kode) {
    const nyala = { LAYAK: 2, KURANG: 1, TIDAK: 0 }[kode] ?? -1, w = ["#E5341F", "#F2B705", "#3FA34D"];
    const lampu = w.map((c, i) => `<circle cx="318" cy="${46 + i * 30}" r="11" fill="${i === nyala ? c : "#4A5052"}"/>${i === nyala ? `<circle cx="318" cy="${46 + i * 30}" r="17" fill="${c}" opacity=".25"/>` : ""}`).join("");
    return `<svg viewBox="0 0 360 190" role="img" aria-label="Gambar dump truck di jalan ALR">
      <rect width="360" height="190" rx="14" fill="#E9F0F4"/>
      <path d="M0 120 L70 70 L120 96 L190 52 L260 100 L360 64 V190 H0z" fill="#C9D8C2"/>
      <path d="M0 132 L90 104 L170 118 L250 98 L360 112 V190 H0z" fill="#A9BF9F"/>
      <path d="M0 150 H360 V190 H0z" fill="#8C6A48"/>
      <path d="M0 146 H360 V178 H0z" fill="#3A3F41"/>
      <path d="M8 162 H352" stroke="#F2B705" stroke-width="3" stroke-dasharray="18 14"/>
      <g transform="translate(36 76)">
        <path d="M4 8 L118 0 L124 52 L10 56z" fill="#F2B705" stroke="#23282A" stroke-width="3" stroke-linejoin="round"/>
        <path d="M30 8 L46 54 M70 4 L84 52" stroke="#C99600" stroke-width="3"/>
        <path d="M126 22 H164 L184 44 V70 H126z" fill="#F2B705" stroke="#23282A" stroke-width="3" stroke-linejoin="round"/>
        <path d="M136 28 H160 L174 44 H136z" fill="#9FD0F0" stroke="#23282A" stroke-width="2.5" stroke-linejoin="round"/>
        <rect x="0" y="56" width="186" height="14" rx="3" fill="#23282A"/>
        ${[26, 62, 156].map((x) => `<circle cx="${x}" cy="74" r="15" fill="#23282A"/><circle cx="${x}" cy="74" r="6" fill="#9AA0A2"/>`).join("")}
      </g>
      <rect x="314" y="96" width="8" height="54" fill="#23282A"/>
      <rect x="300" y="28" width="36" height="96" rx="8" fill="#23282A"/>${lampu}</svg>`;
  }

  function status(r, prev, dari, sampai, panjang) {
    const el = $("status"), rentangTeks = `${fmtPanjang(dari)} - ${fmtPanjang(sampai)}`;
    if (!r) {
      el.className = "hero s-KOSONG";
      el.innerHTML = `<div><span class="rentang">${ik("kalender")}${rentangTeks}</span><h2>Belum ada data</h2><p>Tidak ada data DT untuk tanggal ini. Pilih rentang lain.</p></div>`;
      $("tiles").innerHTML = ""; return;
    }
    const kal = [];
    if (r.waktu != null) kal.push(`Rata-rata 1 rit BSR ke 107 butuh <b>${jamMenit(r.waktu)}</b> (target ${jamMenit(KL.durasi_bagus_menit ?? 120)}).`);
    if (r.pctTelat != null) kal.push(`Dari 10 rit, sekitar <b>${Math.round(r.pctTelat / 10)} rit telat</b>.`);
    if (r.speed != null) kal.push(`DT jalan rata-rata <b>${Math.round(r.speed)} km/jam</b>.`);
    let arah = "";
    if (prev && prev.nilai != null) arah = r.nilai > prev.nilai + 2 ? `<span class="banding baik">${ik("naik")}Lebih baik dari ${panjang} hari sebelumnya (nilai ${prev.nilai})</span>`
      : r.nilai < prev.nilai - 2 ? `<span class="banding buruk">${ik("turun")}Lebih buruk dari ${panjang} hari sebelumnya (nilai ${prev.nilai})</span>`
      : `<span class="banding netral">Sama seperti ${panjang} hari sebelumnya</span>`;
    el.className = `hero s-${r.kode}`;
    el.innerHTML = `<div><span class="rentang">${ik("kalender")}${rentangTeks}${r.hariData < panjang ? `, data ada ${r.hariData} dari ${panjang} hari` : ""}</span>
        <h2>${JUDUL[r.kode]}</h2><p>${kal.join(" ")}</p>${arah}</div>
      <div class="meter">${meter(r.nilai, WARNA[r.kode])}<div class="k">Nilai jalan</div></div>
      <div class="adegan">${adegan(r.kode)}</div>`;
    window.ALR_STATUS = { kode: r.kode, judul: JUDUL[r.kode], nilai: r.nilai, rentang: rentangTeks, kalimat: kal.join(" ") };
    window.dispatchEvent(new CustomEvent("alr:status", { detail: window.ALR_STATUS }));
    const t = (gb, warna, k, v, b) => `<div class="tile"><div class="gb" style="background:${warna[1]};color:${warna[0]}">${ik(gb)}</div><div class="k">${k}</div><div class="v">${v}</div><div class="b">${b}</div></div>`;
    const BIRU2 = ["#2a78d6", "#E2EEFB"], OR = ["#C2531F", "#FCE6DA"], HJ = ["#1B8A5E", "#DDF3EA"], KN = ["#9A6B00", "#FFF1C2"];
    $("tiles").innerHTML =
      t("truk", BIRU2, "Jumlah rit muatan", r.rit ?? "-", banding(r.rit, prev?.rit, " rit", true, Math.round)) +
      t("jam", HJ, "Waktu 1 rit muatan", jamMenit(r.waktu), banding(r.waktu, prev?.waktu, "", false, jamMenit)) +
      t("telat", OR, "Rit telat", r.pctTelat != null ? `${Math.round(r.pctTelat)}%` : "-", banding(r.pctTelat, prev?.pctTelat, "%", false, Math.round)) +
      t("speed", KN, "Kecepatan DT", r.speed != null ? `${Math.round(r.speed)} km/jam` : "-", banding(r.speed, prev?.speed, " km/jam", true, Math.round));
  }

  function tabel(P) {
    $("tabel").innerHTML = `<tr><th>${mode === "hari" ? "Tanggal" : mode === "minggu" ? "Minggu" : "Bulan"}</th><th>Kondisi</th><th>Nilai</th><th>Jumlah rit</th><th>Waktu 1 rit</th><th>Rit telat</th><th>Kecepatan DT</th></tr>` +
      [...P].reverse().map((p) => { const r = p.r;
        return r ? `<tr><td>${p.judul}</td><td><span class="pill p-${r.kode}">${NAMA[r.kode]}</span></td><td>${r.nilai}</td><td>${r.rit ?? "-"}</td>
          <td>${jamMenit(r.waktu)}</td><td>${r.pctTelat != null ? Math.round(r.pctTelat) + "%" : "-"}</td><td>${r.speed != null ? Math.round(r.speed) + " km/j" : "-"}</td></tr>`
          : `<tr><td>${p.judul}</td><td colspan="6" style="text-align:left;color:#94a3b8">tidak ada data</td></tr>`; }).join("");
  }

  // nilai jalan per hari untuk beranda: tiap hari ada kegiatan & perbaikan, jadi dinilai per hari
  function harian(d, km) {
    // "lengkap" = ada data GPS hari itu; hari tanpa GPS (nilai hanya dari data rit) tidak dipakai sebagai pembanding
    const hari = d.hari.map((h) => ({ tanggal: h.tanggal, r: ringkas([h]), lengkap: h.gps_speed != null && h.yakin !== "rendah",
      yakin: h.yakin, alasan: h.alasan || [], kurang: h.kurang || [], hujan: h.hujan_mm, hujanMalam: h.hujan_malam_mm })).filter((x) => x.r && x.r.nilai != null);
    let kmTop = null;
    if (km && km.hari) {
      const tg = Object.keys(km.hari).sort().pop(), h = km.hari[tg] || {};
      const daftar = km.km.filter((k) => !k.zona).map((k) => { const v = h[k.km]; return { label: k.label, km: k.km, jam: v ? r1(v[1] + v[2]) : 0 }; }).sort((a, b) => b.jam - a.jam);
      if (daftar.length && daftar[0].jam) kmTop = { ...daftar[0], tanggal: tg };
    }
    window.ALR_HARIAN = { hari: hari.slice(-14), kmTop, telat: TELAT };
    window.dispatchEvent(new CustomEvent("alr:harian", { detail: window.ALR_HARIAN }));
  }

  warnaTema();
  window.addEventListener("alr:tema", () => { warnaTema(); if (awalData) gambar(); });
  Promise.all([fetch("data/performa.json", { cache: "no-cache" }).then((r) => r.json()), fetch("data/per_km.json", { cache: "no-cache" }).then((r) => r.ok ? r.json() : null).catch(() => null)]).then(([d, km]) => {
    KM = km;
    KL = d.kelayakan || {}; TELAT = d.rit_lambat_menit || 195;
    document.querySelectorAll(".tTelat").forEach((e) => e.textContent = jamMenit(TELAT));
    d.hari.forEach((h) => HARI.set(h.tanggal, h)); JAM = d.jam || {};
    if (!d.hari.length) { $("status").innerHTML = `<div><h2>Belum ada data</h2><p>Upload data rit atau GPS dulu.</p></div>`; return; }
    awalData = tgl(d.hari[0].tanggal); akhirData = tgl(d.hari[d.hari.length - 1].tanggal);
    // data GPS per KM bisa lebih baru dari data rit: pakai tanggal paling akhir
    const kmAkhir = km && Object.keys(km.hari || {}).sort().pop();
    if (kmAkhir && tgl(kmAkhir) > akhirData) akhirData = tgl(kmAkhir);
    $("dari").min = $("sampai").min = iso(awalData); $("dari").max = $("sampai").max = iso(akhirData);
    $("catatan").innerHTML = `Tiap hari diberi nilai 0 sampai 100 dari kerja DT: makin cepat 1 rit, makin sedikit rit telat,
      makin kencang DT jalan, dan makin jarang DT berhenti di jalan, nilainya makin tinggi.
      Data tersedia ${fmtPanjang(awalData)} - ${fmtPanjang(akhirData)}. Pilihan "7 hari / 30 hari" dihitung mundur dari tanggal data terakhir.`;
    const hariIni = iso(new Date()) === iso(akhirData);
    if (!hariIni) $("pHariIni").textContent = "Hari terakhir";
    document.querySelector('[data-p="semua"]').click();
    harian(d, km);
  }).catch((e) => { $("status").innerHTML = `<div><h2>Gagal memuat data</h2><p>${e.message}. Coba muat ulang halaman.</p></div>`; });
})();
