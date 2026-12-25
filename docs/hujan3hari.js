// Hujan 3 hari ke depan di jalan ALR (panel Hujan), per hari tambang 06.00 - 06.00 WIB.
//   - mm   : nilai tengah 5 model cuaca (Open-Meteo), per section. BMKG tidak membagikan angka mm.
//   - jam  : prakiraan BMKG per 3 jam, dari data/bmkg.json (diisi scripts/ambil_bmkg.py)
// Kalau salah satu sumber gagal, sumber lain tetap tampil.
(function () {
  const el = document.getElementById("hujan3");
  if (!el) return;
  const SECTION = [["BSR", 25], ["Tengah", 15], ["107", 5]];      // KM tengah tiap section
  const MODEL = ["ecmwf_ifs025", "icon_global", "ukmo_global_deterministic_10km", "gfs_global", "jma_gsm"];
  const BASI_JAM = 12;                                             // data BMKG lebih tua dari ini tidak ditampilkan
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // "2026-12-26T05:00" (WIB) digeser jam -> tanggal hari tambang
  const geser = (t, jam) => new Date(Date.parse(t.slice(0, 16).replace(" ", "T") + ":00Z") + jam * 3600000).toISOString().slice(0, 10);
  const tengah = (a) => { const v = [...a].sort((x, y) => x - y), n = v.length; return n ? (n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2) : null; };
  const namaHari = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });

  async function ambilMm() {
    const titik = await (await fetch("data/km_cuaca.json")).json();
    const pt = SECTION.map(([, km]) => titik.find((t) => t.km === km) || titik[0]);
    const q = new URLSearchParams({ latitude: pt.map((t) => t.lat).join(","), longitude: pt.map((t) => t.lon).join(","),
      hourly: "precipitation", models: MODEL.join(","), forecast_days: "5", timezone: "Asia/Jakarta" });
    const r = await fetch("https://api.open-meteo.com/v1/forecast?" + q);
    if (!r.ok) throw new Error("open-meteo " + r.status);
    const j = await r.json();
    return j.map((x) => {
      const hari = {};
      MODEL.forEach((m) => {
        const v = x.hourly["precipitation_" + m] || [], n = {}, mm = {};
        x.hourly.time.forEach((t, i) => { if (v[i] == null) return; const d = geser(t, -7); n[d] = (n[d] || 0) + 1; mm[d] = (mm[d] || 0) + v[i]; });   // nilai = hujan 1 jam sebelumnya
        Object.keys(mm).forEach((d) => { if (n[d] === 24) (hari[d] = hari[d] || []).push(mm[d]); });   // model yang jamnya tidak lengkap tidak dipakai
      });
      return hari;
    });
  }
  async function ambilBmkg() {
    const r = await fetch("data/bmkg.json?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("bmkg " + r.status);
    const j = await r.json(), hari = {};
    if (Date.now() - Date.parse(j.dibuat) > BASI_JAM * 3600000) throw new Error("bmkg data lama " + j.dibuat);
    j.jam.forEach((c) => {
      const d = geser(c.waktu, -6);
      (hari[d] = hari[d] || []).push({ jam: c.waktu.slice(11, 13), teks: c.teks });
    });
    return hari;
  }
  function teksBmkg(h) {
    if (!h) return "belum ada";
    const basah = h.filter((c) => /hujan|petir/i.test(c.teks)), kel = {};
    basah.forEach((c) => (kel[c.teks] = kel[c.teks] || []).push(c.jam + ".00"));
    return basah.length ? Object.entries(kel).map(([t, j]) => `${esc(t.toLowerCase())} jam ${j.join(", ")}`).join("; ") : "tidak ada hujan";
  }
  async function segarkan() {
    const [m, b] = await Promise.allSettled([ambilMm(), ambilBmkg()]);
    if (m.status === "rejected") console.warn("hujan 3 hari model", m.reason);
    if (b.status === "rejected") console.warn("hujan 3 hari bmkg", b.reason);
    const mm = m.status === "fulfilled" ? m.value : null, bm = b.status === "fulfilled" ? b.value : null;
    if (!mm && !bm) { el.innerHTML = '<p class="kecil">Ramalan 3 hari belum bisa dimuat. Cek sinyal internet, nanti dicoba lagi otomatis.</p>'; return; }
    const besok = Date.now() + 7 * 3600000 - 6 * 3600000;            // awal: hari tambang berikutnya yang masih utuh
    const hari = [1, 2, 3].map((i) => new Date(besok + i * 86400000).toISOString().slice(0, 10));
    window.ALR_HUJAN3 = hari.map((d) => { const v = SECTION.map((_, i) => mm?.[i]?.[d] || []).filter((x) => x.length >= 3).map(tengah); return { d, mm: v.length ? Math.max(...v) : null, basah: (bm?.[d] || []).filter((c) => /hujan|petir/i.test(c.teks)).map((c) => c.jam) }; });
    window.dispatchEvent(new CustomEvent("alr:hujan3"));
    el.innerHTML = hari.map((d) => {
      const sec = SECTION.map(([n], i) => ({ n, v: mm?.[i]?.[d] || [] })).filter((s) => s.v.length >= 3);
      const top = sec.length ? sec.reduce((a, c) => (tengah(c.v) > tengah(a.v) ? c : a)) : null;
      return `<div class="h3"><b class="h3-hari">${namaHari(d)}</b>
        ${top ? `<strong>± ${Math.round(tengah(top.v))} mm</strong><span>paling basah di Section ${top.n}</span><small>${top.v.length} model: ${Math.round(Math.min(...top.v))} sampai ${Math.round(Math.max(...top.v))} mm</small>` : "<span>Angka mm belum ada</span>"}
        <p><b>BMKG:</b> ${bm ? teksBmkg(bm[d]) : "belum termuat"}</p></div>`;
    }).join("");
  }
  segarkan();
  setInterval(segarkan, 60 * 60000);
})();
