// Layar Pelapor: untuk orang lapangan (Wicak dan tim: CH GPE, WHL, patroli) yang tidak punya No. ID.
// Hanya 4 tombol besar. Form, kamera, cap foto (No. laporan, jam, GPS, STA, nama), dan antrean offline memakai lapor.js.
// Dibuka dari tombol "Saya pelapor lapangan" di layar masuk, atau link ...alr-peta/?pelapor
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const baca = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const tulis = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const klik = () => window.ALR_klik?.();
  const jam = (t) => new Date(t).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(/\./g, ":");
  const TIM = ["CH GPE", "WHL", "Patroli", "Lainnya"];
  const TOMBOL = [
    ["inspeksi", "Jalan rusak", "Lubang, licin, longsor, unit selip", "#D62828", "inspeksi"],
    ["logistik", "Material", "Batu, sirtu, solar, gorong-gorong", "#B86E00", "logistik"],
    ["rm", "Perbaikan jalan", "Alat, HM, foto sebelum & sesudah", "#1F8A4C", "rm"],
    ["lainnya", "Hujan / lainnya", "Hujan, banjir, insiden, unit mogok", "#4F6D8F", "hujan"],
  ];

  const el = document.createElement("div");
  el.className = "pelapor"; el.id = "layarPelapor"; el.hidden = true;
  document.body.appendChild(el);

  const saya = () => baca("alr_pelapor", null);
  function pasangNama(p) {
    tulis("alr_lapor_nama", p.nama);
    ["inspeksi", "logistik", "rm", "lainnya"].forEach((j) => tulis("alr_lapor_tim_" + j, p.tim));
  }

  function gambarIsi() {
    const p = saya();
    if (!p) return gambarDaftar();
    const riwayat = baca("alr_lapor_saya", []).slice(0, 5), antre = baca("alr_antrean", []).length;
    el.innerHTML = `<div class="pl-atas"><img src="ikon/logo_alr.png" alt="ALR"><div><b>Lapor Lapangan ALR</b><span>Halo, ${esc(p.nama)} (${esc(p.tim)})</span></div>
        <button type="button" class="pl-ganti" id="plGanti">Ganti</button></div>
      <div class="pl-badan">
        <p class="pl-tanya">Mau lapor apa?</p>
        <div class="pl-tombol">${TOMBOL.map(([j, t, k, w, ik]) => `<button type="button" class="pl-b" style="--w:${w}" data-pl="${j}"><span class="pl-gb">${window.ALR_ikon3d?.(ik) || ""}</span><span><b>${t}</b><small>${k}</small></span></button>`).join("")}</div>
        ${bagianAlur("petugas")}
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
    const kc = e.target.closest("[data-cek]");
    if (kc) { klik(); window.ALR_lapor?.("inspeksi", { trigger: kc.dataset.cek, sta: kc.dataset.sta }); return true; }
    const nm = e.target.closest("[data-normal]");
    if (nm) { klik(); nm.disabled = true; kirimUbah([+nm.dataset.normal], { status: "Sudah beres", catatan: "Sudah dicek, jalan normal", judul: "Jalan normal" }); return true; }
    const pb = e.target.closest("[data-ubah]");
    if (pb) { klik(); bukaUbah(pb.closest(".pl-temuan")); return true; }
    const us = e.target.closest("[data-status]");
    if (us) { klik(); const f = us.closest(".pl-ubah"); f.dataset.pilih = us.dataset.status; f.querySelectorAll("[data-status]").forEach((x) => x.setAttribute("aria-pressed", x === us));
      f.querySelector(".pu-material").hidden = us.dataset.status !== "Butuh material"; f.querySelector(".pu-kirim").disabled = false; f.querySelector(".pu-kirim").textContent = `Kirim: ${us.dataset.status.toLowerCase()}`; f.querySelector(".pu-salah").textContent = ""; return true; }
    const ub = e.target.closest("[data-ubah-batal]");
    if (ub) { klik(); ub.closest(".pl-ubah").remove(); UBAH = null; window.ALR_gps?.henti(); gambarUlang(); return true; }
    const uk = e.target.closest(".pu-kirim");
    if (uk) { klik(); kirimPanel(uk.closest(".pl-ubah")); return true; }
    const sm = e.target.closest("[data-semua-titik]");
    if (sm) { klik(); SEMUA = !SEMUA; gambarUlang(); return true; }
    const dk = e.target.closest("[data-dekat]");
    if (dk) { klik(); urutDekat(dk); return true; }
    const rk = e.target.closest("[data-buka-rekap]");
    if (rk) { klik(); window.ALR_buka?.("rekap"); return true; }
    const lf = e.target.closest("[data-lihat-foto]");
    if (lf) { klik(); const v = document.createElement("div"); v.className = "lp-penampil"; v.innerHTML = `<img src="${esc(lf.dataset.lihatFoto)}" alt="Foto"><button type="button" aria-label="Tutup">×</button>`;
      v.onclick = () => { v.classList.remove("tampil"); setTimeout(() => v.remove(), 250); }; document.body.appendChild(v); requestAnimationFrame(() => v.classList.add("tampil")); return true; }
    return false;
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
  // ---------- perbarui temuan: satu panel di dalam kartunya ----------
  let UBAH = null, SEMUA = false, DEKAT = null;
  const gambarUlang = () => el.hidden ? gambarTugas() : gambarIsi();
  const orang = () => { const p = el.hidden ? pengguna() : saya(); return { nama: p?.nama || "Tim lapangan", tim: el.hidden && p?.uji ? "" : p?.tim || "" }; };
  function bukaUbah(kartu) {
    if (!kartu || kartu.querySelector(".pl-ubah")) return;
    document.querySelectorAll(".pl-ubah").forEach((x) => x.remove());
    UBAH = { nomor: kartu.dataset.n.split(",").map(Number), judul: kartu.dataset.lokasi, sta: +kartu.dataset.sta, foto: [] };
    window.ALR_gps?.mulai();
    const f = document.createElement("div"); f.className = "pl-ubah";
    f.innerHTML = `<p class="pu-tanya">Sekarang bagaimana?</p>
      <div class="pu-status">${[["Sedang dikerjakan", "🚜", "biru"], ["Butuh material", "🪨", "kuning"], ["Sudah beres", "✅", "hijau"], ["Masih sama", "👀", "abu"]].map(([t, i, w]) => `<button type="button" class="pu-${w}" data-status="${t}" aria-pressed="false"><span>${i}</span>${t}</button>`).join("")}</div>
      <input class="pl-input pu-material" placeholder="Butuh apa? contoh: 4 rit batu krokos" hidden>
      <div class="pu-foto"><label class="lp-kamera"><input type="file" accept="image/*" capture="environment" hidden><svg class="ik"><use href="#i-kamera"/></svg><span>Ambil foto</span></label><div class="lp-thumbs"></div></div>
      <textarea class="pl-input" rows="2" placeholder="Catatan, boleh kosong"></textarea>
      <p class="pu-salah" role="alert"></p>
      <button type="button" class="pl-ta hijau pu-kirim" disabled>Pilih dulu salah satu</button><button type="button" class="pu-batal" data-ubah-batal>Batal</button>`;
    kartu.querySelector(".pl-t-aksi")?.remove(); kartu.appendChild(f); f.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  document.addEventListener("change", async (e) => {
    const inp = e.target.closest?.(".pl-ubah input[type=file]"); if (!inp?.files?.[0] || !UBAH) return;
    const f = inp.closest(".pl-ubah"), file = inp.files[0], o = orang(), u = UBAH; inp.value = "";
    if (u.foto.length >= 3) return window.ALR_toast?.("ALR: Foto sudah penuh", "Paling banyak 3 foto.");
    try { u.foto.push(await window.ALR_capFoto(file, { kepala: `${u.judul} · ${f.dataset.pilih || "Perbarui temuan"}`, sta: u.sta, ...o })); }
    catch { return window.ALR_toast?.("ALR: Foto gagal dibaca", "Coba ambil foto lagi."); }
    f.querySelector(".lp-thumbs").innerHTML = u.foto.map((x) => `<div class="lp-th"><img src="${x.url}" alt="Foto"></div>`).join("");
    f.querySelector(".lp-kamera span").textContent = "Tambah foto"; f.querySelector(".pu-salah").textContent = "";
  });
  function kirimPanel(f) {
    const status = f.dataset.pilih, salah = f.querySelector(".pu-salah"), material = f.querySelector(".pu-material").value.trim();
    if (status === "Sudah beres" && !UBAH.foto.length) { salah.textContent = "Ambil foto hasilnya dulu, supaya ada bukti sudah beres."; return; }
    if (status === "Butuh material" && !material) { salah.textContent = "Tulis materialnya apa."; f.querySelector(".pu-material").focus(); return; }
    const u = UBAH; f.querySelector(".pu-kirim").disabled = true;
    kirimUbah(u.nomor, { status, catatan: f.querySelector("textarea").value.trim(), material: status === "Butuh material" ? material : "", judul: u.judul, foto: u.foto.map((x) => ({ b64: x.b64, ket: status })) });
  }
  async function kirimUbah(nomor, o) {
    const aman = await window.ALR_alur.perbarui(nomor, o, orang()).catch(() => false);
    UBAH = null; window.ALR_gps?.henti(); document.querySelectorAll(".pl-ubah").forEach((x) => x.remove());
    window.ALR_toast?.(aman ? `ALR: ${o.judul}` : "ALR: Belum tersimpan", !aman ? "HP menolak menyimpan. Jangan tutup aplikasi sampai terkirim." : navigator.onLine ? `${o.status}. Sedang dikirim.` : `${o.status}. Disimpan di HP, terkirim begitu ada sinyal.`);
    gambarUlang();
  }
  function urutDekat(tombol) {
    if (DEKAT != null) { DEKAT = null; window.ALR_gps?.henti(); return gambarUlang(); }
    tombol.textContent = "Mencari posisi..."; window.ALR_gps?.mulai();
    let n = 0; const cek = setInterval(() => { const g = window.ALR_gps?.kini();
      if (g?.sta != null) { clearInterval(cek); DEKAT = g.sta; window.ALR_gps.henti(); gambarUlang(); }
      else if (g?.luar || ++n > 20) { clearInterval(cek); window.ALR_gps?.henti(); window.ALR_toast?.("ALR: Posisi belum ketemu", g?.luar ? "HP kamu sedang di luar jalur ALR." : "Nyalakan lokasi HP, lalu coba lagi."); gambarUlang(); } }, 500);
  }
  // dari form lapor: "Perbarui temuan itu saja"
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-buka-titik]"); if (!b) return;
    klik(); SEMUA = true; UBAH = null; window.ALR_tutup?.();
    setTimeout(() => { gambarUlang(); const k = [...document.querySelectorAll(".pl-temuan[data-n]")].find((x) => x.offsetParent && x.dataset.n.split(",").includes(b.dataset.bukaTitik)); if (k) { bukaUbah(k); k.scrollIntoView({ behavior: "smooth", block: "start" }); } }, 420);
  });
  el.addEventListener("submit", (e) => {
    e.preventDefault();
    const nama = $("plNama").value.trim(), pilih = el.querySelector("[data-tim].aktif")?.dataset.tim;
    const tim = pilih === "Lainnya" ? $("plTimLain").value.trim() : pilih;
    if (nama.length < 2) { $("plSalah").textContent = "Isi nama kamu dulu."; return $("plNama").focus(); }
    if (!tim) { $("plSalah").textContent = "Pilih tim kamu."; return; }
    klik(); const p = { nama, tim }; tulis("alr_pelapor", p); pasangNama(p); gambarIsi();
  });

  // ---------- daftar titik yang masih terbuka (lihat alur.js) ----------
  const A = () => window.ALR_alur;
  const chip = (s) => { const x = A()?.TAHAP[s]; return x ? `<span class="pl-tahap t-${x.w}">${esc(x.t)}</span>` : ""; };
  const lamanya = (hari) => hari <= 0 ? "hari ini" : hari === 1 ? "kemarin" : `${hari} hari lalu`;
  const LAMA_HARI = 3;                    // titik yang tidak diperbarui selama ini ditandai
  const pendek = (t, n) => t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
  function kartuTitik(g, ubah) {
    const jarak = DEKAT != null ? Math.max(0, g.dari - DEKAT, DEKAT - g.sampai) : null;
    return `<div class="pl-temuan p-${g.parah}" data-n="${g.nomor.join(",")}" data-lokasi="${esc(g.lokasi)}" data-sta="${g.dari}">
      <div class="pl-t-isi">${g.foto[0] ? `<button type="button" class="pl-t-foto" data-lihat-foto="${esc(g.foto[0])}"><img src="${esc(g.foto[0])}" loading="lazy" alt="Foto ${esc(g.lokasi)}" onerror="this.parentNode.remove()"></button>` : `<span class="pl-t-foto kosong">📷</span>`}
        <div>${g.utama ? `<span class="pl-tahap t-merah">⭐ Diminta pimpinan</span>` : chip(g.s)}<b>${esc(g.lokasi)}</b><span>${esc(g.kendala.slice(0, 3).join(", ") || "Jalan rusak")}${g.parah === 2 ? ". Berat" : ""}</span>
        ${g.butuh && g.k === "c" ? `<span>Butuh ${esc(g.butuh)}</span>` : ""}
        <small class="${g.umur >= LAMA_HARI ? "lama" : ""}">${jarak != null ? `${jarak < 0.1 ? "Di dekat kamu" : String(Math.round(jarak * 10) / 10).replace(".", ",") + " km dari kamu"}. ` : ""}Terakhir diperbarui ${lamanya(g.umur)}${g.pelapor.length ? ", dilaporkan " + esc(g.pelapor.join(" dan ")) : ""}${g.x?.proses ? ". Sedang dikirim" : ""}</small></div></div>
      ${ubah ? (g.menyusul ? MENYUSUL : `<div class="pl-t-aksi"><button type="button" class="pl-ta biru" data-ubah>Perbarui</button></div>`) : ""}</div>`;
  }
  // laporan sudah masuk (Supabase) tapi nomor tiketnya belum ada: tombol menyusul
  const MENYUSUL = `<p class="pl-menyusul">⏳ Baru masuk. Tombol Perbarui muncul sekitar 1 sampai 3 menit lagi.</p>`;
  // satu kalimat, bukan deretan kotak angka
  function kalimat(T) {
    if (!T.length) return `Tidak ada jalan rusak yang masih terbuka.`;
    const n = (f) => T.filter(f).length, lama = n((g) => g.umur >= LAMA_HARI), bagian = [[n((g) => g.k === "b"), "sedang dikerjakan"], [n((g) => g.k === "c"), "butuh material"]].filter(([x]) => x).map(([x, t]) => `${x} ${t}`);
    return `<b>${T.length} titik jalan rusak</b> masih terbuka${bagian.length ? `, ${bagian.join(" dan ")}` : ", belum ada yang dikerjakan"}.${lama ? ` ${lama === T.length ? "Semuanya" : lama + " titik"} belum diperbarui lebih dari ${LAMA_HARI} hari.` : ""}`;
  }
  const titikBuka = () => A().titik(A().temuan().filter((t) => t.s !== "cek"));
  function bagianAlur(peran) {
    if (!A()) return "";
    const T = titikBuka(), ubah = peran === "petugas";
    if (DEKAT != null) T.sort((a, b) => Math.max(0, a.dari - DEKAT, DEKAT - a.sampai) - Math.max(0, b.dari - DEKAT, DEKAT - b.sampai));
    const tampil = SEMUA || UBAH ? T : T.slice(0, 3), cek = ubah ? A().temuan().filter((t) => t.s === "cek") : [];
    return `<p class="pl-kalimat">${kalimat(T)}</p>
      <button type="button" class="ts-buka" data-buka-rekap>Buka Laporan Jalan</button>
      ${T.length ? `<div class="pl-daftar-atas"><h3 class="pl-sub">${DEKAT != null ? "Paling dekat dari kamu" : "Yang perlu didahulukan"}</h3>${ubah ? `<button type="button" data-dekat>${DEKAT != null ? "Urut paling parah" : "Urut terdekat"}</button>` : ""}</div>
      <div class="pl-tugas2">${tampil.map((g) => kartuTitik(g, ubah)).join("")}</div>
      ${T.length > 3 ? `<button type="button" class="pl-lebih" data-semua-titik>${SEMUA ? "Tampilkan 3 teratas saja" : `Lihat semua ${T.length} titik`}</button>` : ""}` : ""}
      ${cek.length ? `<details class="pl-jalan"><summary>Truk melambat menurut GPS, belum dicek (${cek.length})</summary><div class="pl-tugas2">${cek.map((t) => `<div class="pl-temuan" data-n="${t.nomor}"><div class="pl-t-isi"><span class="pl-t-foto kosong">🚚</span><div><b>${esc(t.i._lok?.label || t.judul)}</b><span>${esc(pendek(t.isi, 110))}</span><small>${jam(t.waktu)}</small></div></div>
        <div class="pl-t-aksi"><button type="button" class="pl-ta merah" data-cek="${t.nomor}" data-sta="${t.sta ?? ""}">Ada kerusakan, lapor</button><button type="button" class="pl-ta" data-normal="${t.nomor}">Jalan normal</button></div></div>`).join("")}</div></details>` : ""}`;
  }

  // pengingat sekali sehari untuk tim lapangan: titik yang sudah lama tidak diperbarui (ide dari app WHL: temuan macet)
  let dataSegar = false;                  // jangan mengingatkan dari simpanan HP yang mungkin sudah usang
  function cekBaru() {
    if (!A() || !dataSegar) return;
    const petugas = el.hidden ? pengguna()?.peran === "petugas" : !!saya(); if (!petugas) return;
    const hari = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }); if (baca("alr_ingat_titik", "") === hari) return;
    const n = titikBuka().filter((g) => g.umur >= LAMA_HARI).length; if (!n) return;
    tulis("alr_ingat_titik", hari);
    window.ALR_periksa?.([{ kunci: "ingat-" + hari, layar: "tugas", judul: `ALR: ${n} titik belum diperbarui`, isi: `Sudah lebih dari ${LAMA_HARI} hari. Pencet Perbarui kalau sudah dikerjakan atau beres.` }]);
  }
  window.addEventListener("alr:alur", () => {
    if (!el.hidden) { if (saya() && !el.querySelector(".pl-ubah")) { gambarIsi(); cekBaru(); } }
    else if (!kotak.querySelector(".pl-ubah")) { gambarTugas(); cekBaru(); }
  });

  // ---------- "Tugas saya" di Beranda aplikasi utama: isi sesuai peran orang yang masuk ----------
  // petugas = Wicak dan tim (CH, Security, Safety, Engineering): mengisi dan memperbarui.
  // pantau = Pimpinan, PJO, Road Maintenance, Logistik: cukup melihat, tidak ada yang harus diisi.
  // Developer (uji coba) bisa pindah di antara keduanya.
  const PERAN_NAMA = { petugas: "Tim lapangan", pantau: "Pimpinan" };
  function pengguna() {
    const id = baca("alr_saya", ""), u = (window.ALR_PENGGUNA || []).find((x) => x.id === id);
    if (!u) return null;
    const dv = u.divisi || "", uji = dv === "Developer", ujiPeran = baca("alr_peran_uji", "petugas");
    const peran = uji ? (PERAN_NAMA[ujiPeran] ? ujiPeran : "petugas") : ["Pimpinan", "PJO", "Road Maintenance", "Logistik"].includes(dv) ? "pantau" : "petugas";
    return { nama: u.nama, tim: dv === "CH" ? "CH GPE" : uji ? PERAN_NAMA[peran] : dv, dv, peran, uji };
  }
  const aturan = (u) => !u ? null : u.peran === "petugas" ? "petugas" : ["Road Maintenance", "Logistik"].includes(u.dv) ? "lihat" : null;   // Pimpinan: semua menu
  const kotak = document.createElement("section");
  kotak.className = "blok tugas-saya"; kotak.id = "tugasSaya"; kotak.hidden = true;
  (document.querySelector("#beranda .isi-beranda") || document.body).prepend(kotak);
  function gambarTugas() {
    const u = pengguna();
    if (!u || document.body.classList.contains("mode-pelapor") || !A()) { kotak.hidden = true; if (!u) aturMenu(null); return; }
    const pilih = u.uji ? `<div class="ts-peran"><span>Lihat sebagai:</span>${Object.entries(PERAN_NAMA).map(([k, t]) => `<button type="button" data-peran-uji="${k}" class="${u.peran === k ? "aktif" : ""}">${t}</button>`).join("")}</div>` : "";
    const isi = bagianAlur(u.peran);
    const st = STATUS_DATA.gagal ? `⚠️ Belum tersambung ke data terbaru. Yang tampil data ${STATUS_DATA.t ? jamLengkap(STATUS_DATA.t) : "lama"}` : STATUS_DATA.t ? `Data diperbarui ${jamLengkap(STATUS_DATA.t)}${STATUS_DATA.simpanan ? " (simpanan HP)" : ""}` : "Memuat data...";
    kotak.innerHTML = `<div class="ki-kepala"><b>Kondisi jalan sekarang</b></div>${pilih}<div class="ts-isi">${isi}</div>
      <p class="ts-status">${st} · <button type="button" class="ts-segar" data-segar>Segarkan</button></p>`;
    kotak.hidden = false;
    aturMenu(aturan(u));
  }
  // menu dan tombol lapor di Beranda mengikuti peran; "Tampilkan semua menu" membuka sisanya
  const MENU = { petugas: ["trigger", "km", "km200", "hujan", "grafik", "laporan", "rekap", "kotak", "profil"], lihat: ["rekap", "km", "hujan", "laporan", "kotak", "profil"] };
  const LAPOR = { petugas: ["inspeksi", "logistik", "rm", "lainnya"], lihat: [] };
  let menuSemua = false;
  function aturMenu(peran) {
    const menu = $("menu"); if (!menu) return;
    const boleh = MENU[peran], lap = LAPOR[peran];
    let ada = false;
    menu.querySelectorAll(".mi").forEach((b) => { const k = b.dataset.buka + (b.dataset.pita || ""); const h = !!boleh && !menuSemua && !boleh.includes(k); b.hidden = h; ada = ada || h || (!!boleh && menuSemua && !boleh.includes(k)); });
    document.querySelectorAll(".lapor-cepat [data-lapor], .lap-buat [data-lapor]").forEach((b) => { b.hidden = !!lap && !menuSemua && !lap.includes(b.dataset.lapor); });
    let t = $("menuSemua");
    if (!t) { t = document.createElement("button"); t.type = "button"; t.id = "menuSemua"; t.className = "menu-semua"; menu.after(t);
      t.addEventListener("click", () => { klik(); menuSemua = !menuSemua; aturMenu(aturan(pengguna())); }); }
    t.hidden = !boleh; t.textContent = menuSemua ? "Tampilkan menu saya saja" : "Tampilkan semua menu";
  }
  const STATUS_DATA = { t: 0, simpanan: false, gagal: "" };
  const jamLengkap = (t) => new Date(t).toDateString() === new Date().toDateString() ? "jam " + jamSaja(t) : jam(t);
  const jamSaja = (t) => new Date(t).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" }).replace(/\./g, ":");
  window.addEventListener("alr:tiket", (e) => { if (!e.detail.simpanan) dataSegar = true; STATUS_DATA.simpanan = !!e.detail.simpanan; STATUS_DATA.t = e.detail.simpanan || Date.now(); if (!e.detail.simpanan) STATUS_DATA.gagal = ""; if (!kotak.querySelector(".pl-ubah")) gambarTugas(); });
  window.addEventListener("alr:tiket-gagal", (e) => { STATUS_DATA.gagal = e.detail?.pesan || "sinyal"; gambarTugas(); });
  kotak.addEventListener("click", (e) => {
    if (e.target.closest("[data-segar]")) { klik(); e.target.closest("[data-segar]").textContent = "Memuat..."; segarkan(true); return; }
    const pu = e.target.closest("[data-peran-uji]");
    if (pu) { klik(); tulis("alr_peran_uji", pu.dataset.peranUji); gambarTugas(); segarkan(true); return; }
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
