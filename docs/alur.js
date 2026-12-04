// Alur temuan jalan ALR (26 Nov 2026, dari pengguna):
//   Tim inspeksi lapor  ->  masuk ke RM  ->  RM cek & kerja (butuh material: minta ke Logistik)
//   ->  Logistik jawab "Dikirim"  ->  balik ke RM  ->  RM lapor "Selesai"  ->  balik ke tim inspeksi  ->  inspeksi validasi.
//   Valid = temuan ditutup. Belum beres = kembali ke RM.
// Trigger GPS (jalan merah) lebih dulu dicek tim inspeksi; setelah dicek ikut alur yang sama.
// Tahap tiap temuan dibaca dari data <!-- alr {...} --> di komentar tiket (tahap:true), jadi semua HP melihat hal yang sama.
// Sejak 30 Nov 2026 tahap juga dibaca dari Supabase (tabel laporan, dicek tiap 20 detik): tombol yang dipencet di satu HP
// langsung terlihat di HP lain, tidak menunggu tiket GitHub (1-5 menit). Laporan inspeksi / permintaan material yang
// belum jadi tiket sudah tampil (tanda "nomor tiket menyusul"), tombolnya muncul begitu nomor tiket ada.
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
    cek: { t: "Trigger GPS, perlu dicek", w: "merah", siapa: "inspeksi" },
    rm: { t: "Baru, menunggu RM", w: "merah", siapa: "rm" },
    ulang: { t: "Dikembalikan: belum beres", w: "merah", siapa: "rm" },
    kerja: { t: "Sedang dikerjakan RM", w: "biru", siapa: "rm" },
    minta: { t: "Menunggu material dari Logistik", w: "kuning", siapa: "logistik" },
    dikirim: { t: "Material dikirim Logistik", w: "biru", siapa: "rm" },
    diterima: { t: "Material sudah sampai", w: "biru", siapa: "rm" },
    validasi: { t: "Selesai dikerjakan, tunggu validasi", w: "hijau", siapa: "inspeksi" },
    valid: { t: "Sudah divalidasi", w: "hijau", siapa: "" },
  };

  // baris Supabase -> kejadian alur untuk temuan nomor n (sama bentuknya dengan data di komentar tiket)
  function evDb(n) {
    if (n == null) return [];
    return DB.filter((r) => r.trigger_no === n).map((r) => {
      const d = r.data || {}, dasar = { waktu: r.waktu, pelapor: r.pelapor || d.pelapor, tim: r.tim || d.tim, tahap: true, db: true };
      if (d.jenis === "validasi") return { ...dasar, jenis: "validasi", hasil: d.hasil, oleh: d.oleh, catatan: d.catatan || "" };
      if (r.jenis === "inspeksi") return d.tutup_trigger ? { ...dasar, jenis: "validasi", hasil: "valid", oleh: dasar.pelapor } : { ...dasar, jenis: "inspeksi" };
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
      else if (e.jenis === "validasi") s = e.hasil === "valid" ? "valid" : "ulang";
      else continue;
      x = e;
    }
    return { s, x };
  }

  // semua temuan yang masih buka, masing-masing dengan tahapnya
  function temuan() {
    const buka = (i) => i.state === "open", out = [], lokal = baca(PROSES, {});
    const trigBuka = new Set(TRIG.filter(buka).map((i) => i.number));
    const buat = (i, anak, awal, trig) => {
      const ev = data(i).filter((e) => e.tahap || e.jenis === "validasi");
      anak.forEach((a) => ev.push(...data(a).filter((e) => e.jenis === "validasi")));
      ev.push(...evDb(i.number));
      ev.sort((a, b) => new Date(a.waktu || 0) - new Date(b.waktu || 0));
      let { s, x } = tahapDari(ev, awal);
      const l = lokal[i.number];
      if (l && (!x || new Date(l.waktu) > new Date(x.waktu || 0))) { s = l.s; x = { ...l, proses: true }; }
      const d = trig ? (anak[0] && d0(anak[0])) || {} : d0(i) || {};
      const sta = d.sta ?? i._lok?.sta ?? null;
      const minta = LAP.filter((p) => buka(p) && jenis(p) === "logistik" && d0(p)?.trigger === i.number);
      return { i, nomor: i.number, kunci: !trig && d.rid ? "r:" + d.rid : "#" + i.number, ikut: anak.map((a) => a.number), trig, s, x, d, sta, minta,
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
    for (const i of LAP.filter((x) => buka(x) && jenis(x) === "inspeksi" && !trigBuka.has(d0(x)?.trigger))) out.push(buat(i, [], "rm", false));
    // laporan inspeksi yang sudah masuk Supabase tapi belum jadi tiket: langsung tampil di RM
    const ada = ridTiket();
    for (const r of DB.filter((r) => r.jenis === "inspeksi" && r.data?.jenis !== "validasi" && r.trigger_no == null && r.rid && !ada.has(r.rid) && masihBaru(r))) {
      const d = r.data || {};
      out.push({ i: null, nomor: null, kunci: "r:" + r.rid, menyusul: true, ikut: [], trig: false, s: "rm", x: null, d, sta: r.sta ?? d.sta ?? null, minta: [],
        judul: `Jalan rusak${(r.sta ?? d.sta) != null ? " · STA " + fmtSta(r.sta ?? d.sta) : ""}`, isi: (d.kendala || []).join(", ") || String(r.judul || "").replace(/^\[[A-Z ]+\]\s*/, ""),
        pelapor: r.pelapor ? `${r.pelapor}${r.tim ? " (" + r.tim + ")" : ""}` : "", tingkat: d.tingkat || "", foto: null, waktu: r.waktu });
    }
    return out.filter((t) => t.s !== "valid");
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

  const tandai = (kunci, s) => { const p = baca(PROSES, {}); p[kunci] = { s, waktu: new Date().toISOString() }; tulis(PROSES, p); window.dispatchEvent(new CustomEvent("alr:alur")); };

  // tim inspeksi: Valid (tutup temuan) / Belum beres (kembali ke RM)
  async function validasi(nomor, hasil, catatan, siapa) {
    const t = temuan().find((x) => x.nomor === nomor); if (!t) throw new Error("temuan tidak ada");
    const waktu = new Date().toISOString(), valid = hasil === "valid";
    const rid = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const d = { v: 1, rid, temuan: nomor, jenis: "validasi", hasil, oleh: siapa.nama, tim: siapa.tim, waktu, catatan: catatan || "", tahap: true };
    const bersih = (s) => String(s || "").replace(/[<>*]/g, "");
    const isi = `<!-- alr ${JSON.stringify(d).replace(/--/g, "\\u002d\\u002d")} -->\n**${valid ? "✅ Divalidasi: temuan sudah beres" : "↩️ Belum beres, dikembalikan ke RM"}** oleh ${bersih(siapa.nama)}${siapa.tim ? " (" + bersih(siapa.tim) + ")" : ""}, ${WIB(waktu)}${catatan ? `\n\n**Catatan:** ${bersih(catatan)}` : ""}\n\n_Dari aplikasi ALR_`;
    const paket = { versi: 1, rid, foto: [], komentar: [t.nomor, ...t.ikut].slice(0, 3).map((n) => ({ nomor: n, isi, tutup: valid })) };
    tandai(nomor, valid ? "valid" : "ulang");
    try { await window.ALR_kirimPaket(paket); return true; }
    catch { window.ALR_antre?.(paket, `Validasi #${nomor}: ${valid ? "sudah beres" : "belum beres"}`); return false; }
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

  window.ALR_alur = { temuan, permintaan, validasi, tandai, TAHAP, segarDb };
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
