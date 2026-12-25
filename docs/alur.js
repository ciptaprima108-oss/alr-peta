// Alur temuan jalan ALR (disederhanakan 25 Des 2026, dari pengguna: semua input oleh Wicak dan tim, RM dan Logistik tidak perlu buka aplikasi):
//   Belum dikerjakan  ->  Sedang dikerjakan / Butuh material  ->  Sudah beres (tiket ditutup).
// Setiap perubahan = satu kejadian "update" dari tim lapangan, dengan foto dan catatan. Kejadian lama (rm, logistik, validasi) tetap terbaca.
// Trigger GPS (truk melambat) dicek tim lapangan dulu; setelah dicek ikut alur yang sama.
// Tahap dibaca dari data <!-- alr {...} --> di komentar tiket (tahap:true) dan dari Supabase (tabel laporan, dicek tiap 20 detik).
// Laporan yang belum jadi tiket sudah tampil (tanda "nomor tiket menyusul"), tombolnya muncul begitu nomor tiket ada.
(function () {
  const baca = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const tulis = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const fmtSta = (s) => window.ALR_fmtSta ? window.ALR_fmtSta(s) : String(s);
  const WIB = (d) => new Date(d).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(/\./g, ":") + " WIB";
  const PROSES = "alr_alur_proses";        // tombol yang baru dipencet di HP ini (belum tercatat di tiket)
  let TRIG = [], LAP = [], DB = [];
  const BARU_JAM = 12;                     // laporan Supabase yang belum jadi tiket ditampilkan paling lama 12 jam

  const data = (i) => (window.ALR_bacaData ? window.ALR_bacaData(i._teks || i.body || "") : []);
  const d0 = (i) => i._d || data(i)[0] || null;
  const jenis = (i) => d0(i)?.jenis || (i.labels.some((l) => l.name === "logistik") ? "logistik" : i.labels.some((l) => l.name === "pekerjaan-rm") ? "rm" : "inspeksi");

  const TAHAP = {
    cek: { t: "Truk melambat, perlu dicek", w: "merah" },
    rm: { t: "Belum dikerjakan", w: "merah" },
    ulang: { t: "Belum beres", w: "merah" },
    kerja: { t: "Sedang dikerjakan", w: "biru" },
    minta: { t: "Butuh material", w: "kuning" },
    dikirim: { t: "Material dalam perjalanan", w: "biru" },
    diterima: { t: "Material sudah sampai", w: "biru" },
    validasi: { t: "Selesai dikerjakan, cek hasilnya", w: "biru" },
    valid: { t: "Sudah beres", w: "hijau" },
  };
  // pilihan tim lapangan saat memperbarui temuan
  const STATUS = { "Sedang dikerjakan": "kerja", "Butuh material": "minta", "Sudah beres": "valid", "Masih sama": null };
  const NORMAL = "Jalan normal (trigger palsu)";
  const normalSaja = (d) => Array.isArray(d?.kendala) && d.kendala.length === 1 && d.kendala[0] === NORMAL;

  // baris Supabase -> kejadian alur untuk temuan nomor n (sama bentuknya dengan data di komentar tiket)
  function evDb(n) {
    if (n == null) return [];
    return DB.filter((r) => r.trigger_no === n || r.data?.nomor?.includes?.(n)).map((r) => {
      const d = r.data || {}, dasar = { waktu: r.waktu, pelapor: r.pelapor || d.pelapor, tim: r.tim || d.tim, tahap: true, db: true };
      if (d.jenis === "validasi") return { ...dasar, jenis: "validasi", hasil: d.hasil, oleh: d.oleh, catatan: d.catatan || "" };
      if (d.jenis === "update") return { ...dasar, ...d, db: true };
      if (r.jenis === "inspeksi") return d.tutup_trigger ? { ...dasar, jenis: "validasi", hasil: "valid", oleh: dasar.pelapor } : { ...dasar, jenis: "inspeksi" };
      if (r.jenis === "rm" && d.tutup_trigger) return { ...dasar, jenis: "validasi", hasil: "valid", oleh: dasar.pelapor };
      if (r.jenis === "rm" || r.jenis === "logistik") return { ...dasar, jenis: r.jenis, status: r.status || d.status };
      return null;
    }).filter(Boolean);
  }
  const ridTiket = () => new Set([...TRIG, ...LAP].map((i) => d0(i)?.rid).filter(Boolean));
  const masihBaru = (r) => Date.now() - new Date(r.waktu) < BARU_JAM * 36e5;

  function tahapDari(ev, awal) {
    let s = awal, x = null;
    for (const e of ev) {
      if (e.jenis === "inspeksi" && s === "cek") s = "rm";
      else if (e.jenis === "logistik") s = e.status === "Permintaan" ? "minta" : e.status === "Dikirim" ? "dikirim" : "diterima";
      else if (e.jenis === "rm") s = e.status === "Selesai" ? "validasi" : "kerja";
      else if (e.jenis === "update") s = STATUS[e.status] || s;
      else if (e.jenis === "validasi") s = e.hasil === "valid" ? "valid" : "ulang";
      else continue;
      x = e;
    }
    return { s, x };
  }

  // ujung lokasi: isian "Sampai STA", atau dibaca dari catatan lama seperti "dari sta 2+200 s/d 2+800"
  function sta2Dari(d, sta) {
    if (sta == null) return null;
    let v = d?.sta2 ?? null;
    if (v == null) { const m = String(d?.catatan || "").match(/(\d{1,2})\+(\d{3})\s*(?:s\s*\/?\s*d|sampai|-)\s*(?:sta\s*)?(\d{1,2})\+(\d{3})/i); if (m && Math.abs(+m[1] + m[2] / 1000 - sta) <= 1) v = +m[3] + m[4] / 1000; }
    return v != null && v > sta && v - sta <= 5 ? v : null;
  }

  // temuan yang tempatnya berdekatan dan tahapnya sama digabung jadi satu titik, supaya daftarnya pendek dan sekali pencet beres semua
  const BERAT = (t) => t?.startsWith("Berat") ? 2 : t === "Ringan" ? 0 : 1;
  const HARI = 864e5;
  function titik(daftar) {
    const kel = (s) => ({ rm: "a", ulang: "a", kerja: "b", dikirim: "b", diterima: "b", validasi: "b", minta: "c", valid: "d" }[s] || s);
    const out = [];
    for (const t of [...daftar].filter((t) => t.sta != null).sort((a, b) => a.sta - b.sta)) {
      const ujung = t.sta2 ?? t.sta;
      const g = out.find((g) => g.k === kel(t.s) && g.menyusul === !!t.menyusul && t.sta - g.sampai <= 0.2001 && Math.max(ujung, g.sampai) - g.dari <= 1.0001);
      if (g) { g.isi.push(t); g.sampai = Math.max(g.sampai, ujung); } else out.push({ k: kel(t.s), menyusul: !!t.menyusul, dari: t.sta, sampai: ujung, isi: [t] });
    }
    return out.map((g) => {
      const L = g.isi, baru = [...L].sort((a, b) => new Date(b.waktu) - new Date(a.waktu)), hit = {};
      L.forEach((t) => (t.d.kendala || []).forEach((k) => k !== NORMAL && (hit[k] = (hit[k] || 0) + 1)));
      const akhir = [...L].sort((a, b) => new Date(b.terakhir) - new Date(a.terakhir))[0], parah = L.reduce((m, t) => Math.max(m, BERAT(t.tingkat)), 0);
      return { ...g, kunci: L.map((t) => t.kunci).join("|"), s: akhir.s, x: akhir.x, nomor: L.flatMap((t) => [t.nomor, ...t.ikut]).filter((n) => n != null),
        lokasi: "STA " + fmtSta(g.dari) + (g.sampai - g.dari > 0.05 ? " sampai " + fmtSta(g.sampai) : ""),
        kendala: Object.entries(hit).sort((a, b) => b[1] - a[1]).map(([k]) => k), parah, tingkat: ["Ringan", "Sedang", "Berat"][parah], utama: L.some((t) => t.utama),
        catatan: baru.map((t) => t.catatan).filter(Boolean), pelapor: [...new Set(L.map((t) => t.d.pelapor).filter(Boolean).map((n) => n.replace(/^./, (c) => c.toUpperCase())))],
        foto: baru.flatMap((t) => t.semuaFoto), waktu: L.map((t) => t.waktu).sort((a, b) => new Date(a) - new Date(b))[0], terakhir: akhir.terakhir,
        umur: Math.floor((Date.now() - new Date(akhir.terakhir)) / HARI), butuh: L.map((t) => t.ev.filter((e) => e.material).slice(-1)[0]?.material || (t.d.butuh ? `${String(t.d.butuh.jumlah || "").replace(".", ",")} ${t.d.butuh.jumlah ? t.d.butuh.satuan : ""} ${t.d.butuh.barang}`.replace(/\s+/g, " ").trim() : "")).filter(Boolean)[0] || "" };
    }).sort((a, b) => b.utama - a.utama || b.parah - a.parah || new Date(a.terakhir) - new Date(b.terakhir) || a.dari - b.dari);
  }

  // temuan yang masih buka, masing-masing dengan tahapnya. semua = true: termasuk yang sudah beres (untuk Laporan Jalan)
  function temuan(semua) {
    const buka = (i) => semua || i.state === "open", out = [], lokal = baca(PROSES, {});
    const trigBuka = new Set(TRIG.filter(buka).map((i) => i.number));
    const buat = (i, anak, awal, trig) => {
      const ev = data(i).filter((e) => e.tahap || e.jenis === "validasi" || e.jenis === "update");
      anak.forEach((a) => ev.push(...data(a).filter((e) => e.jenis === "validasi" || e.jenis === "update")));
      ev.push(...evDb(i.number));
      ev.sort((a, b) => new Date(a.waktu || 0) - new Date(b.waktu || 0));
      let { s, x } = tahapDari(ev, awal);
      const l = lokal[i.number];
      if (l && (!x || new Date(l.waktu) > new Date(x.waktu || 0))) { s = l.s; x = { ...l, proses: true }; }
      if (i.state === "closed") s = "valid";
      const d = trig ? (anak[0] && d0(anak[0])) || {} : d0(i) || {};
      if (normalSaja(d)) s = "valid";                     // sudah dicek dan jalannya normal: bukan kerusakan
      const utama = data(i).some((e) => e.jenis === "keputusan" && e.aksi === "utama");
      const sta = d.sta ?? i._lok?.sta ?? null;
      const minta = LAP.filter((p) => buka(p) && jenis(p) === "logistik" && d0(p)?.trigger === i.number);
      return { i, nomor: i.number, kunci: !trig && d.rid ? "r:" + d.rid : "#" + i.number, ikut: anak.map((a) => a.number), trig, s, x, d, sta, sta2: sta2Dari(d, sta), minta, utama, ev, normal: normalSaja(d), catatan: d.catatan || "", foto2: ev.filter((e) => e.foto?.length).slice(-1)[0]?.foto || [],
        semuaFoto: [...(i._gambar || []), ...anak.flatMap((a) => a._gambar || [])],
        judul: `${trig ? "Trigger GPS" : "Jalan rusak"}${sta != null ? " · STA " + fmtSta(sta) : ""}`,
        isi: (d.kendala || []).join(", ") || (trig ? (i.body || "").match(/\*\*Alasan:\*\*\s*([^\n]+)/)?.[1]?.trim() : "") || i.title.replace(/^\[[A-Z ]+\]\s*/, ""),
        pelapor: d.pelapor ? `${d.pelapor}${d.tim ? " (" + d.tim + ")" : ""}` : "", tingkat: d.tingkat || "",
        foto: i._gambar?.length ? i._gambar[i._gambar.length - 1] : anak.find((a) => a._gambar?.length)?._gambar[0] || null,
        waktu: d.waktu || i.created_at };
    };
    for (const t of TRIG.filter(buka)) {
      const anak = LAP.filter((x) => buka(x) && jenis(x) === "inspeksi" && d0(x)?.trigger === t.number);
      const dicek = anak.length || data(t).some((e) => e.jenis === "inspeksi");
      out.push(buat(t, anak, dicek ? "rm" : "cek", true));
    }
    for (const i of LAP.filter((x) => buka(x) && jenis(x) === "inspeksi" && !trigBuka.has(d0(x)?.trigger))) out.push(buat(i, [], d0(i)?.butuh ? "minta" : "rm", false));
    // laporan inspeksi yang sudah masuk Supabase tapi belum jadi tiket: langsung tampil di RM
    const ada = ridTiket();
    for (const r of DB.filter((r) => r.jenis === "inspeksi" && r.data?.jenis !== "validasi" && r.trigger_no == null && r.rid && !ada.has(r.rid) && masihBaru(r))) {
      const d = r.data || {};
      out.push({ i: null, nomor: null, kunci: "r:" + r.rid, menyusul: true, ikut: [], trig: false, s: d.butuh ? "minta" : normalSaja(d) ? "valid" : "rm", x: null, d, sta2: sta2Dari(d, r.sta ?? d.sta), catatan: d.catatan || "", semuaFoto: [], foto2: [], ev: [], sta: r.sta ?? d.sta ?? null, minta: [],
        judul: `Jalan rusak${(r.sta ?? d.sta) != null ? " · STA " + fmtSta(r.sta ?? d.sta) : ""}`, isi: (d.kendala || []).join(", ") || String(r.judul || "").replace(/^\[[A-Z ]+\]\s*/, ""),
        pelapor: r.pelapor ? `${r.pelapor}${r.tim ? " (" + r.tim + ")" : ""}` : "", tingkat: d.tingkat || "", foto: null, waktu: r.waktu });
    }
    out.forEach((t) => { t.terakhir = [t.waktu, t.x?.waktu].filter(Boolean).sort((a, b) => new Date(a) - new Date(b)).pop(); });
    return semua ? out : out.filter((t) => t.s !== "valid");
  }

  // permintaan material yang belum dijawab Logistik
  function permintaan() {
    return LAP.filter((i) => i.state === "open" && jenis(i) === "logistik").map((i) => {
      const all = data(i), d = all[0] || {}, up = all.slice(1).filter((x) => !x.tahap).pop();
      const l = baca(PROSES, {})["p" + i.number];
      // jawaban Logistik yang sudah di Supabase tapi belum tercatat di tiket
      const db = DB.filter((r) => r.jenis === "logistik" && +r.data?.permintaan === i.number && r.status !== "Permintaan").pop();
      const calon = [up && { s: up.status, w: up.waktu }, l && { s: l.s, w: l.waktu }, db && { s: db.status, w: db.waktu }].filter(Boolean).sort((a, b) => new Date(a.w) - new Date(b.w)).pop();
      return { i, nomor: i.number, d, status: calon?.s || d.status, up };
    }).filter((p) => p.status === "Permintaan").concat(
      // permintaan baru dari RM yang belum jadi tiket: Logistik sudah bisa lihat
      DB.filter((r) => r.jenis === "logistik" && r.status === "Permintaan" && r.rid && !ridTiket().has(r.rid) && masihBaru(r))
        .map((r) => ({ i: { created_at: r.waktu }, nomor: null, kunci: "r:" + r.rid, menyusul: true, d: r.data || {}, status: "Permintaan" })));
  }

  const tandai = (kunci, s, waktu) => { const p = baca(PROSES, {}); p[kunci] = { s, waktu: waktu || new Date().toISOString() }; tulis(PROSES, p); window.dispatchEvent(new CustomEvent("alr:alur")); };

  // tim lapangan memperbarui satu titik (bisa berisi beberapa tiket). o = { status, catatan, material, foto: [{b64, ket}] }
  // Selalu disimpan di HP dulu, lalu dikirim; tanpa sinyal pun tidak hilang. Mengembalikan true kalau tersimpan aman di HP.
  async function perbarui(nomor, o, siapa) {
    const waktu = new Date().toISOString(), beres = o.status === "Sudah beres", bersih = (s) => String(s || "").replace(/[<>*]/g, "");
    const tahapLama = {}; temuan().forEach((t) => [t.nomor, ...t.ikut].forEach((n) => { tahapLama[n] = t.s; }));
    let aman = true;
    for (let k = 0; k < nomor.length; k += 3) {                    // satu paket paling banyak 3 tiket
      const bagian = nomor.slice(k, k + 3), rid = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      const d = { v: 1, rid, jenis: "update", status: o.status, temuan: bagian[0], nomor: bagian, oleh: siapa.nama, pelapor: siapa.nama, tim: siapa.tim, waktu, catatan: o.catatan || "", material: o.material || "", tahap: true };
      const isi = `<!-- alr ${JSON.stringify(d).replace(/--/g, "\\u002d\\u002d")} -->\n**${bersih(o.status)}** oleh ${bersih(siapa.nama)}${siapa.tim ? " (" + bersih(siapa.tim) + ")" : ""}, ${WIB(waktu)}${o.material ? `\n\n**Butuh:** ${bersih(o.material)}` : ""}${o.catatan ? `\n\n**Catatan:** ${bersih(o.catatan)}` : ""}\n\n{{FOTO}}\n\n_Dari aplikasi ALR_`;
      const paket = { versi: 1, rid, foto: k ? [] : o.foto || [], komentar: bagian.map((n) => ({ nomor: n, isi: k && o.foto?.length ? isi.replace("{{FOTO}}", `Foto ada di #${nomor[0]}`) : isi, tutup: beres })) };
      aman = await window.ALR_antre(paket, `${o.status}: ${o.judul || "#" + bagian[0]}`) && aman;
    }
    for (const n of nomor) tandai(n, STATUS[o.status] || tahapLama[n] || "rm", waktu);
    return aman;
  }

  // ---------- Supabase: baca tahap terbaru tiap 20 detik selama aplikasi terbuka ----------
  let tandaDb = "", sedangDb = false;
  async function segarDb() {
    if (sedangDb || !window.ALR_db || document.visibilityState === "hidden" || !navigator.onLine) return;
    sedangDb = true;
    try {
      if (!(await window.ALR_db.aktif())) return;
      const sejak = new Date(Date.now() - 3 * 864e5).toISOString();
      const rows = await window.ALR_db.minta(`laporan?select=id,rid,jenis,judul,pelapor,tim,sta,status,trigger_no,tiket_no,waktu,data&waktu=gte.${sejak}&order=waktu.asc&limit=1000`) || [];
      const tanda = rows.length + ":" + (rows.length ? rows[rows.length - 1].id : 0);
      if (tanda === tandaDb) return;
      tandaDb = tanda; DB = rows; window.ALR_alurDb = { t: Date.now() };
      window.dispatchEvent(new CustomEvent("alr:alur"));
    } catch (e) { console.warn("ALR alur db:", e.message); }
    finally { sedangDb = false; }
  }
  setTimeout(segarDb, 1500);
  setInterval(segarDb, 20000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && segarDb());
  window.addEventListener("online", segarDb);

  window.ALR_alur = { temuan, titik, permintaan, perbarui, tandai, TAHAP, STATUS, segarDb };
  window.addEventListener("alr:tiket", (e) => {
    TRIG = e.detail.trig || []; LAP = e.detail.lap || [];
    // buang catatan lokal yang sudah tercatat di tiket (atau lebih dari 2 hari)
    const p = baca(PROSES, {}), semua = [...TRIG, ...LAP];
    for (const [k, v] of Object.entries(p)) {
      const i = semua.find((x) => "" + x.number === k.replace(/^p/, ""));
      const akhir = i && data(i).slice(-1)[0];
      if (!i || i.state === "closed" || (akhir && new Date(akhir.waktu || 0) >= new Date(v.waktu)) || Date.now() - new Date(v.waktu) > 2 * 864e5) delete p[k];
    }
    tulis(PROSES, p);
    window.dispatchEvent(new CustomEvent("alr:alur"));
  });
})();
