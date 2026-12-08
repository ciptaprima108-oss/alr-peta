// Layar Pelapor: untuk orang lapangan (checker CH GPE / WHL, operator, mandor RM, patroli) yang tidak punya No. ID.
// Hanya 4 tombol besar. Form, kamera, cap foto (No. laporan, jam, GPS, STA, nama), dan antrean offline memakai lapor.js.
// Dibuka dari tombol "Saya pelapor lapangan" di layar masuk, atau link ...alr-peta/?pelapor
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const baca = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const tulis = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const klik = () => window.ALR_klik?.();
  const jam = (t) => new Date(t).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(/\./g, ":");
  const TIM = ["CH GPE", "WHL", "RM", "Patroli", "Logistik", "Lainnya"];
  // RM tidak ikut lapor inspeksi / kejadian: RM hanya mengerjakan setelah laporan disetujui atasan
  const TOMBOL_RM = ["rm", "logistik"];
  const TOMBOL = [
    ["inspeksi", "Jalan rusak", "Lubang, licin, longsor, unit selip", "#D62828", "inspeksi"],
    ["logistik", "Minta material", "Batu, sirtu, solar, gorong-gorong", "#E08A00", "logistik"],
    ["rm", "Pekerjaan RM", "Foto sebelum & sesudah dikerjakan", "#1F8A4C", "rm"],
    ["lainnya", "Hujan / lainnya", "Hujan, banjir, insiden, unit mogok", "#4F6D8F", "hujan"],
  ];

  const el = document.createElement("div");
  el.className = "pelapor"; el.id = "layarPelapor"; el.hidden = true;
  document.body.appendChild(el);

  const saya = () => baca("alr_pelapor", null);
  function pasangNama(p) {
    tulis("alr_lapor_nama", p.nama);
    ["inspeksi", "logistik", "lainnya"].forEach((j) => tulis("alr_lapor_tim_" + j, p.tim));
  }

  function gambarIsi() {
    const p = saya();
    if (!p) return gambarDaftar();
    const riwayat = baca("alr_lapor_saya", []).slice(0, 5), antre = baca("alr_antrean", []).length, rm = p.tim === "RM";
    const peran = rm ? "rm" : p.tim === "Logistik" ? "logistik" : "inspeksi";
    el.innerHTML = `<div class="pl-atas"><img src="ikon/logo_alr.png" alt="ALR"><div><b>Lapor Lapangan ALR</b><span>Halo, ${esc(p.nama)} (${esc(p.tim)})</span></div>
        <button type="button" class="pl-ganti" id="plGanti">Ganti</button></div>
      <div class="pl-badan">
        ${bagianAlur(peran)}
        <p class="pl-tanya">${rm ? "Lapor lainnya" : "Mau lapor apa?"}</p>
        <div class="pl-tombol">${TOMBOL.filter(([j]) => !rm || TOMBOL_RM.includes(j)).map(([j, t, k, w, ik]) => `<button type="button" class="pl-b" style="--w:${w}" data-pl="${j}"><span class="pl-gb">${window.ALR_ikon3d?.(ik) || ""}</span><span><b>${t}</b><small>${k}</small></span></button>`).join("")}</div>
        <div class="pl-info"><span>📷</span><p>Foto langsung dari kamera. <b>No. laporan, jam, tanggal, lokasi GPS, dan STA</b> dicap otomatis di foto.</p></div>
        ${antre ? `<div class="pl-info kuning"><span>📶</span><p><b>${antre} laporan menunggu sinyal.</b> Aman di HP ini, terkirim otomatis begitu ada sinyal.</p></div>` : ""}
        ${riwayat.length ? `<h3 class="pl-sub">Laporan saya</h3><div class="pl-riwayat">${riwayat.map((r) => `<div><b>${esc(r.no || "-")}</b><span>${esc(String(r.judul || "").replace(/^\[[A-Z ]+\]\s*/, ""))}</span><small>${jam(r.waktu)}</small><em class="pl-st ${r.status === "di HP" ? "tunggu" : "ok"}">${r.status === "di HP" ? "⏳ Menunggu sinyal" : "✔ Terkirim"}</em></div>`).join("")}</div>` : ""}
        <button type="button" class="pl-masuk" id="plMasuk">Masuk sebagai pengguna ALR (No. ID + PIN)</button>
      </div>`;
  }
  function gambarDaftar() {
    const p = saya() || {};
    el.innerHTML = `<div class="pl-atas"><img src="ikon/logo_alr.png" alt="ALR"><div><b>Lapor Lapangan ALR</b><span>Isi sekali saja, tersimpan di HP ini</span></div></div>
      <form class="pl-badan" id="plForm" novalidate>
        <label class="pl-lbl">Nama kamu<input id="plNama" class="pl-input" autocomplete="name" placeholder="contoh: Andi" value="${esc(p.nama || "")}"></label>
        <div class="pl-lbl">Tim kamu</div>
        <div class="pl-tim">${TIM.map((t) => `<button type="button" data-tim="${t}" class="${(p.tim || "") === t || (t === "Lainnya" && p.tim && !TIM.includes(p.tim)) ? "aktif" : ""}">${t}</button>`).join("")}</div>
        <input id="plTimLain" class="pl-input" placeholder="Tulis nama tim" value="${esc(p.tim && !TIM.includes(p.tim) ? p.tim : "")}" ${p.tim && !TIM.includes(p.tim) ? "" : "hidden"}>
        <p class="pl-salah" id="plSalah"></p>
        <button type="submit" class="pl-simpan">Simpan & mulai lapor</button>
        <button type="button" class="pl-masuk" id="plMasuk">Masuk sebagai pengguna ALR (No. ID + PIN)</button>
      </form>`;
    setTimeout(() => !p.nama && $("plNama")?.focus(), 80);
  }

  // tombol alur dipakai di layar pelapor dan di kartu "Tugas saya" di Beranda
  function aksiAlur(e) {
    const kr = e.target.closest("[data-kerja]");
    if (kr) { klik(); window.ALR_lapor?.("rm", { trigger: kr.dataset.kerja, sta: kr.dataset.sta }); return; }
    const mt = e.target.closest("[data-minta]");
    if (mt) { klik(); tulis("alr_lapor_tim_logistik", "RM"); window.ALR_lapor?.("logistik", { trigger: mt.dataset.minta, sta: mt.dataset.sta }); return; }
    const kc = e.target.closest("[data-cek]");
    if (kc) { klik(); window.ALR_lapor?.("inspeksi", { trigger: kc.dataset.cek, sta: kc.dataset.sta }); return; }
    const ki = e.target.closest("[data-kirim]");
    if (ki) { klik(); tulis("alr_lapor_tim_logistik", "Logistik"); window.ALR_lapor?.("logistik", { permintaan: ki.dataset.kirim, status: "Dikirim" }); return; }
    const vl = e.target.closest("[data-valid]");
    if (vl) { klik(); kirimValidasi(+vl.dataset.valid, "valid", "", vl); return; }
    const ul = e.target.closest("[data-ulang]");
    if (ul) { klik(); const k = ul.closest(".pl-temuan"); let f = k.querySelector(".pl-ulang-isi");
      if (!f) { f = document.createElement("div"); f.className = "pl-ulang-isi"; f.innerHTML = `<textarea class="pl-input" rows="2" placeholder="Apa yang belum beres? contoh: masih ada lubang di sisi kiri"></textarea><button type="button" class="pl-ta merah" data-ulang-kirim="${ul.dataset.ulang}">Kirim, kembalikan ke RM</button>`; k.appendChild(f); }
      f.hidden = false; f.querySelector("textarea").focus(); return; }
    const uk = e.target.closest("[data-ulang-kirim]");
    if (uk) { klik(); const c = uk.parentNode.querySelector("textarea").value.trim(); if (!c) { uk.parentNode.querySelector("textarea").focus(); return; }
      uk.parentNode.hidden = true; kirimValidasi(+uk.dataset.ulangKirim, "ulang", c, uk); return; }
    const lf = e.target.closest("[data-lihat-foto]");
    if (lf) { klik(); const v = document.createElement("div"); v.className = "lp-penampil"; v.innerHTML = `<img src="${esc(lf.dataset.lihatFoto)}" alt="Foto"><button type="button" aria-label="Tutup">×</button>`;
      v.onclick = () => { v.classList.remove("tampil"); setTimeout(() => v.remove(), 250); }; document.body.appendChild(v); requestAnimationFrame(() => v.classList.add("tampil")); return true; }
    return !!(kr || mt || kc || ki || vl || ul || uk);
  }
  el.addEventListener("click", (e) => {
    if (aksiAlur(e)) return;
    const b = e.target.closest("[data-pl]");
    if (b) { klik(); window.ALR_lapor?.(b.dataset.pl); return; }
    const t = e.target.closest("[data-tim]");
    if (t) { klik(); el.querySelectorAll("[data-tim]").forEach((x) => x.classList.toggle("aktif", x === t)); $("plTimLain").hidden = t.dataset.tim !== "Lainnya"; return; }
    if (e.target.closest("#plGanti")) { klik(); gambarDaftar(); return; }
    if (e.target.closest("#plMasuk")) { klik(); el.hidden = true; window.ALR_keluarPelapor?.(); }
  });
  async function kirimValidasi(nomor, hasil, catatan, tombol) {
    const p = el.hidden ? pengguna() : saya(); tombol.disabled = true;
    const ok = await window.ALR_alur.validasi(nomor, hasil, catatan, { nama: p?.nama || "Tim inspeksi", tim: p?.tim || "" }).catch(() => false);
    window.ALR_toast?.(hasil === "valid" ? "ALR: Temuan divalidasi" : "ALR: Dikembalikan ke RM", ok ? `#${nomor} terkirim.` : `#${nomor} disimpan di HP, terkirim begitu ada sinyal.`);
    if (el.hidden) gambarTugas(); else gambarIsi();
  }
  el.addEventListener("submit", (e) => {
    e.preventDefault();
    const nama = $("plNama").value.trim(), pilih = el.querySelector("[data-tim].aktif")?.dataset.tim;
    const tim = pilih === "Lainnya" ? $("plTimLain").value.trim() : pilih;
    if (nama.length < 2) { $("plSalah").textContent = "Isi nama kamu dulu."; return $("plNama").focus(); }
    if (!tim) { $("plSalah").textContent = "Pilih tim kamu."; return; }
    klik(); const p = { nama, tim }; tulis("alr_pelapor", p); pasangNama(p); gambarIsi();
  });

  // ---------- alur temuan: tugas sesuai tim (lihat alur.js) ----------
  const A = () => window.ALR_alur;
  const URUT_RM = { dikirim: 0, ulang: 1, rm: 2, diterima: 3, kerja: 4, minta: 5 };
  const chip = (s) => { const x = A()?.TAHAP[s]; return x ? `<span class="pl-tahap t-${x.w}">${esc(x.t)}</span>` : ""; };
  // garis tahap: di mana temuan ini sekarang
  const LANGKAH = ["Dilaporkan", "RM kerja", "RM selesai", "Divalidasi"];
  const POSISI = { cek: 0, rm: 1, ulang: 1, kerja: 1, minta: 1, dikirim: 1, diterima: 1, validasi: 3 };
  const garis = (s) => { const p = POSISI[s] ?? 0; return `<ol class="pl-garis">${LANGKAH.map((t, n) => `<li class="${n < p ? "sudah" : n === p ? "kini" : ""}"><i></i><span>${t}</span></li>`).join("")}</ol>`; };
  function kartuTemuan(t, tombol) {
    return `<div class="pl-temuan" data-n="${t.nomor ?? ""}">
      <div class="pl-t-isi">${t.foto ? `<button type="button" class="pl-t-foto" data-lihat-foto="${esc(t.foto)}"><img src="${esc(t.foto)}" loading="lazy" alt="Foto" onerror="this.parentNode.remove()"></button>` : `<span class="pl-t-foto kosong">${t.trig ? "🚨" : "📷"}</span>`}
        <div>${chip(t.s)}<b>${esc(t.judul)}</b><span>${esc(t.isi)}${t.tingkat ? " · " + esc(t.tingkat) : ""}</span>
        <small>${t.pelapor ? esc(t.pelapor) + ", " : ""}${jam(t.waktu)}${t.nomor ? " · #" + t.nomor : ""}${t.x?.oleh || t.x?.pelapor ? ` · terakhir: ${esc(t.x.oleh || t.x.pelapor)}` : ""}${t.x?.proses ? " · sedang dikirim" : ""}</small>
        ${t.s === "ulang" && t.x?.catatan ? `<em>Catatan inspeksi: ${esc(t.x.catatan)}</em>` : ""}</div></div>
      ${garis(t.s)}${tombol ? `<div class="pl-t-aksi">${tombol}</div>` : ""}</div>`;
  }
  // laporan sudah masuk (Supabase) tapi nomor tiketnya belum ada: tombol menyusul
  const MENYUSUL = `<p class="pl-menyusul">⏳ Baru masuk. Tombolnya muncul begitu nomor tiket ada, biasanya 1 sampai 3 menit.</p>`;
  const tb = (kelas, data, teks) => `<button type="button" class="pl-ta ${kelas}" ${data}>${teks}</button>`;
  function bagianAlur(peran) {
    if (!A()) return "";
    const semua = A().temuan(), judul = (t, n) => `<h3 class="pl-sub">${t}${n ? ` <b class="pl-jml">${n}</b>` : ""}</h3>`;
    const kosong = (t) => `<div class="pl-info"><span>✅</span><p>${t}</p></div>`;
    if (peran === "rm") {
      const tugas = semua.filter((t) => t.s in URUT_RM).sort((a, b) => URUT_RM[a.s] - URUT_RM[b.s] || new Date(b.waktu) - new Date(a.waktu));
      return judul("Tugas RM", tugas.filter((t) => t.s !== "minta").length) + (tugas.length ? `<div class="pl-tugas2">${tugas.map((t) => t.menyusul ? kartuTemuan(t, MENYUSUL) : kartuTemuan(t,
        tb("hijau", `data-kerja="${t.nomor}" data-sta="${t.sta ?? ""}"`, "🛠️ Lapor kerja / selesai") + (t.s === "minta" ? "" : tb("kuning", `data-minta="${t.nomor}" data-sta="${t.sta ?? ""}"`, "📦 Minta material")))).join("")}</div>`
        : kosong("Belum ada temuan dari tim inspeksi. Temuan baru langsung muncul di sini."));
    }
    if (peran === "logistik") {
      const minta = A().permintaan();
      return judul("Permintaan material", minta.length) + (minta.length ? `<div class="pl-tugas2">${minta.map(({ nomor, d, i, menyusul }) => `<div class="pl-temuan" data-n="${nomor ?? ""}">
          <div class="pl-t-isi"><span class="pl-t-foto kosong">📦</span><div><span class="pl-tahap t-kuning">Diminta${d.kapan ? ", " + esc(d.kapan.toLowerCase()) : ""}</span>
          <b>${esc(String(d.jumlah ?? "").replace(".", ","))} ${esc(d.satuan || "")} ${esc(d.barang || "")}</b><span>${d.sta != null ? "Ke STA " + esc(window.ALR_fmtSta ? window.ALR_fmtSta(d.sta) : d.sta) : ""}${d.catatan ? ". " + esc(d.catatan) : ""}</span>
          <small>${esc(d.pelapor || "")}${d.tim ? " (" + esc(d.tim) + ")" : ""}, ${jam(d.waktu || i.created_at)}${nomor ? " · #" + nomor : ""}</small></div></div>
          ${menyusul ? MENYUSUL : `<div class="pl-t-aksi">${tb("biru", `data-kirim="${nomor}"`, "🚚 Jawab: barang dikirim")}</div>`}</div>`).join("")}</div>`
        : kosong("Tidak ada permintaan material yang menunggu."));
    }
    const val = semua.filter((t) => t.s === "validasi"), cek = semua.filter((t) => t.s === "cek"), jalan = semua.filter((t) => t.s !== "validasi" && t.s !== "cek");
    return judul("Perlu validasi", val.length) + (val.length ? `<div class="pl-tugas2">${val.map((t) => kartuTemuan(t,
        tb("hijau", `data-valid="${t.nomor}"`, "✅ Valid, sudah beres") + tb("merah", `data-ulang="${t.nomor}"`, "↩️ Belum beres"))).join("")}</div>` : kosong("Belum ada pekerjaan RM yang perlu divalidasi.")) +
      (cek.length ? `<details class="pl-jalan"><summary>🚨 Trigger GPS perlu dicek (${cek.length})</summary><div class="pl-tugas2">${cek.map((t) => kartuTemuan(t, tb("merah", `data-cek="${t.nomor}" data-sta="${t.sta ?? ""}"`, "🔍 Cek & lapor"))).join("")}</div></details>` : "") +
      (jalan.length ? `<details class="pl-jalan"><summary>Temuan sedang diproses (${jalan.length})</summary><div class="pl-tugas2">${jalan.map((t) => kartuTemuan(t, "")).join("")}</div></details>` : "");
  }

  // pemberitahuan: bunyi + toast kalau ada tugas baru untuk tim saya
  // hanya tahap yang berarti "bola ada di kamu sekarang"
  const BUNYI = { rm: { rm: "Temuan baru untuk RM", ulang: "Dikembalikan inspeksi: belum beres", dikirim: "Material dikirim Logistik" }, inspeksi: { validasi: "RM selesai, perlu validasi" } };
  function tugasBunyi(peran) {
    if (!A()) return [];
    if (peran === "logistik") return A().permintaan().map((p) => ({ k: "p:" + (p.d?.rid ? "r:" + p.d.rid : p.nomor), judul: "Permintaan material baru",
      isi: `${String(p.d.jumlah ?? "").replace(".", ",")} ${p.d.satuan || ""} ${p.d.barang || ""}${p.d.sta != null ? " ke STA " + (window.ALR_fmtSta ? window.ALR_fmtSta(p.d.sta) : p.d.sta) : ""}`.replace(/\s+/g, " ").trim() }));
    const b = BUNYI[peran] || {};
    return A().temuan().filter((t) => b[t.s]).map((t) => ({ k: t.kunci + ":" + t.s, judul: b[t.s], isi: `${t.judul}${t.isi ? ", " + t.isi : ""}` }));
  }
  const kunciTugas = (peran) => tugasBunyi(peran).map((x) => x.k);
  function cekBaru() {
    let peran;
    if (!el.hidden) { const p = saya(); if (!p) return; peran = p.tim === "RM" ? "rm" : p.tim === "Logistik" ? "logistik" : "inspeksi"; }
    else { const u = pengguna(); if (!u || u.peran === "pantau") return; peran = u.peran; }
    const kunci = "alr_alur_bunyi_" + peran;
    const semua = tugasBunyi(peran), k = semua.map((x) => x.k), lama = baca(kunci, null), baru = lama ? semua.filter((x) => !lama.includes(x.k)) : [];
    tulis(kunci, [...new Set([...(lama || []), ...k])].slice(-300));
    if (!baru.length) return;
    // masuk lonceng + Kotak masuk + notifikasi HP (lewat aplikasi.js)
    if (window.ALR_periksa) return window.ALR_periksa(baru.map((x) => ({ kunci: "tugas-" + peran + "-" + x.k, layar: "tugas", judul: "ALR: " + x.judul, isi: x.isi })));
    const teks = { rm: "Ada tugas baru untuk RM", logistik: "Ada permintaan material", inspeksi: "Ada pekerjaan RM yang perlu divalidasi" }[peran];
    window.ALR_toast?.(`ALR: ${teks}`, `${baru.length} baru`); window.ALR_umumkan?.(`ALR, ${teks.toLowerCase()}`);
  }
  window.addEventListener("alr:alur", () => {
    if (!el.hidden) { if (saya() && !el.querySelector(".pl-ulang-isi:not([hidden])")) { gambarIsi(); cekBaru(); } }
    else if (!kotak.querySelector(".pl-ulang-isi:not([hidden])")) { gambarTugas(); cekBaru(); }
  });

  // ---------- "Tugas saya" di Beranda aplikasi utama: isi sesuai peran orang yang masuk ----------
  // Road Maintenance = RM, Logistik = Logistik, Pimpinan/PJO = pantau alur, divisi lain (CH, Safety, ...) = tim inspeksi.
  // Developer (uji coba) bisa pindah peran: RM / Logistik / Inspeksi / Pimpinan.
  const PERAN_NAMA = { rm: "RM", logistik: "Logistik", inspeksi: "Inspeksi", pantau: "Pimpinan" };
  function pengguna() {
    const id = baca("alr_saya", ""), u = (window.ALR_PENGGUNA || []).find((x) => x.id === id);
    if (!u) return null;
    const dv = u.divisi || "", uji = dv === "Developer";
    const peran = uji ? baca("alr_peran_uji", "rm") : dv === "Road Maintenance" ? "rm" : dv === "Logistik" ? "logistik" : ["Pimpinan", "PJO"].includes(dv) ? "pantau" : "inspeksi";
    return { nama: u.nama, tim: uji ? PERAN_NAMA[peran] : dv, peran, uji };
  }
  const kotak = document.createElement("section");
  kotak.className = "blok tugas-saya"; kotak.id = "tugasSaya"; kotak.hidden = true;
  (document.querySelector("#beranda .isi-beranda") || document.body).prepend(kotak);
  function gambarTugas() {
    const u = pengguna();
    if (!u || document.body.classList.contains("mode-pelapor") || !A()) { kotak.hidden = true; if (!u) aturMenu(null); return; }
    const pilih = u.uji ? `<div class="ts-peran"><span>Uji coba sebagai:</span>${Object.entries(PERAN_NAMA).map(([k, t]) => `<button type="button" data-peran-uji="${k}" class="${u.peran === k ? "aktif" : ""}">${t}</button>`).join("")}</div>` : "";
    let isi;
    if (u.peran === "pantau") {
      const semua = A().temuan(), hit = (f) => semua.filter(f).length, T = A().TAHAP;
      const baris = [[hit((t) => t.s === "cek"), "trigger GPS menunggu dicek tim inspeksi", "merah"], [hit((t) => T[t.s]?.siapa === "rm"), "temuan sedang di RM", "biru"],
        [hit((t) => t.s === "minta"), "temuan menunggu material dari Logistik", "kuning"], [hit((t) => t.s === "validasi"), "pekerjaan RM menunggu validasi inspeksi", "hijau"]].filter(([n]) => n);
      isi = `<h3 class="pl-sub">Alur temuan jalan</h3>${baris.length ? `<ul class="ts-kalimat">${baris.map(([n, t, w]) => `<li class="t-${w}"><b>${n}</b> ${t}</li>`).join("")}</ul>` : `<div class="pl-info"><span>✅</span><p>Tidak ada temuan yang masih jalan.</p></div>`}
        <button type="button" class="ts-buka" data-buka="keputusan">Lihat semua temuan</button>`;
    } else isi = bagianAlur(u.peran);
    const st = STATUS_DATA.gagal ? `⚠️ Data terbaru belum bisa diambil (${esc(STATUS_DATA.gagal)}), tampil data ${STATUS_DATA.t ? "jam " + jamSaja(STATUS_DATA.t) : "lama"}` : STATUS_DATA.t ? `Data diperbarui jam ${jamSaja(STATUS_DATA.t)}${STATUS_DATA.simpanan ? " (simpanan HP)" : ""}` : "Memuat data...";
    kotak.innerHTML = `<div class="ki-kepala"><b>Tugas saya · ${esc(PERAN_NAMA[u.peran])}</b><small>${esc(u.nama)}</small></div>${pilih}<div class="ts-isi">${isi}</div>
      <p class="ts-status">${st} · <button type="button" class="ts-segar" data-segar>Segarkan</button></p>`;
    kotak.hidden = false;
    aturMenu(u.peran);
  }
  // menu dan tombol lapor di Beranda mengikuti peran; "Tampilkan semua menu" membuka sisanya
  const MENU = { rm: ["trigger", "km", "km200", "hujan", "laporan"], logistik: ["laporan", "km", "hujan"], inspeksi: ["trigger", "km", "km200", "hujan", "grafik", "laporan"] };
  const LAPOR = { rm: ["rm", "logistik"], logistik: ["logistik"], inspeksi: ["inspeksi", "lainnya"] };
  let menuSemua = false;
  function aturMenu(peran) {
    const menu = $("menu"); if (!menu) return;
    const boleh = MENU[peran], lap = LAPOR[peran];
    let ada = false;
    menu.querySelectorAll(".mi").forEach((b) => { const k = b.dataset.buka + (b.dataset.pita || ""); const h = !!boleh && !menuSemua && !boleh.includes(k); b.hidden = h; ada = ada || h || (!!boleh && menuSemua && !boleh.includes(k)); });
    document.querySelectorAll(".lapor-cepat [data-lapor], .lap-buat [data-lapor]").forEach((b) => { b.hidden = !!lap && !menuSemua && !lap.includes(b.dataset.lapor); });
    let t = $("menuSemua");
    if (!t) { t = document.createElement("button"); t.type = "button"; t.id = "menuSemua"; t.className = "menu-semua"; menu.after(t);
      t.addEventListener("click", () => { klik(); menuSemua = !menuSemua; aturMenu(pengguna()?.peran); }); }
    t.hidden = !boleh; t.textContent = menuSemua ? "Tampilkan menu saya saja" : "Tampilkan semua menu";
  }
  const STATUS_DATA = { t: 0, simpanan: false, gagal: "" };
  const jamSaja = (t) => new Date(t).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" }).replace(/\./g, ":");
  window.addEventListener("alr:tiket", (e) => { STATUS_DATA.simpanan = !!e.detail.simpanan; STATUS_DATA.t = e.detail.simpanan || Date.now(); if (!e.detail.simpanan) STATUS_DATA.gagal = ""; if (!kotak.querySelector(".pl-ulang-isi:not([hidden])")) gambarTugas(); });
  window.addEventListener("alr:tiket-gagal", (e) => { STATUS_DATA.gagal = e.detail?.pesan || "sinyal"; gambarTugas(); });
  kotak.addEventListener("click", (e) => {
    if (e.target.closest("[data-segar]")) { klik(); e.target.closest("[data-segar]").textContent = "Memuat..."; segarkan(true); return; }
    const pu = e.target.closest("[data-peran-uji]");
    if (pu) { klik(); tulis("alr_peran_uji", pu.dataset.peranUji); tulis("alr_alur_bunyi_" + pu.dataset.peranUji, null); gambarTugas(); segarkan(true); return; }
    const bk = e.target.closest("[data-buka]");
    if (bk) { klik(); window.ALR_buka?.(bk.dataset.buka); return; }
    aksiAlur(e);
  });
  // ambil daftar tiket terbaru saat aplikasi dibuka lagi / ganti peran (selain tiap 2 menit)
  let terakhirMuat = 0;
  function segarkan(paksa) { if (!paksa && Date.now() - terakhirMuat < 30000) return; terakhirMuat = Date.now(); window.ALR_muatTiket?.(); }
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && segarkan());
  window.addEventListener("pageshow", () => segarkan());
  window.addEventListener("alr:pengguna", gambarTugas);
  window.addEventListener("alr:pelapor", gambarTugas);
  window.addEventListener("alr:lapor-saya", gambarTugas);

  function tampil() {
    if (!document.body.classList.contains("mode-pelapor")) { el.hidden = true; return; }
    const p = saya(); if (p) pasangNama(p);
    gambarIsi(); el.hidden = false;
  }
  window.addEventListener("alr:pelapor", tampil);
  window.addEventListener("alr:lapor-saya", () => !el.hidden && saya() && gambarIsi());
  window.addEventListener("alr:layar", (e) => { if (!e.detail.aktif && !el.hidden && saya()) gambarIsi(); });
  tampil();
})();
