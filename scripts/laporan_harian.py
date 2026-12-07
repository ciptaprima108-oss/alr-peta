"""Laporan harian jalan ALR (PDF + JPG) untuk 1 tanggal, hari tambang 06:00 - 06:00 besok.

Input :
  --gps  CSV GPS per jam (kolom unit/No Lambung, waktu/Waktu Catat, lat, lon/Lng, speed, acc)
         bawaan: semua file data/gps/*.csv (+ live_tracksolid.csv kalau ada)
  --rit  CSV ritase (tab RITASE GPS: No Lambung, Rute, Berangkat (Selesai Muat), Tiba (Bongkar), ...)
         bawaan: data/rit/ritase_gps.csv kalau ada
  --laporan  JSON laporan lapangan (opsional, daftar {judul, waktu, tim})
Output: laporan/Laporan_Harian_ALR_<tgl>.pdf + halaman JPG (hal1 = ringkasan, cocok buat WA)

Pakai: python scripts/laporan_harian.py --tgl 2026-11-24
"""
import argparse, glob, json, os, sys
import numpy as np, pandas as pd
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt, matplotlib.dates as md
import matplotlib.patches
from matplotlib.backends.backend_pdf import PdfPages

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hitung_trigger as ht  # baca_jalur, proyeksi, rapikan_kolom, CFG

STA_BSR = 29
JUDUL = "LAPORAN HARIAN JALAN ALR"  # mode --sore: "LAPORAN SORE JALAN ALR"
SORE = False
BULAN = "Jan Feb Mar Apr Mei Jun Jul Agu Sep Okt Nov Des".split()
HARI = "Senin Selasa Rabu Kamis Jumat Sabtu Minggu".split()
MERAH, ORANYE, HIJAU, ABU, GELAP = "#dc2828", "#f59e0b", "#16a046", "#9ca3af", "#1e293b"
plt.rcParams.update({"font.family": "DejaVu Sans"})


def tgl_id(t, hari=True):
    s = f"{t.day} {BULAN[t.month - 1]} {t.year}"
    return f"{HARI[t.weekday()]}, {s}" if hari else s


def wr(v):
    return MERAH if v <= 13 else ORANYE if v <= 17 else HIJAU


def baca_gps(paths):
    fs = paths or sorted(glob.glob(ht.P("data", "gps", "*.csv")))
    out = []
    for f in fs:
        try:
            df = pd.read_csv(f, sep=None, engine="python")
            df = df.rename(columns={"No Lambung": "unit", "Waktu Catat": "waktu", "Lng": "lon", "Speed (km/h)": "speed", "ACC": "acc"})
            out.append(ht.rapikan_kolom(df))
        except Exception as e:
            print("  lewati", f, e)
    return pd.concat(out).drop_duplicates(["unit", "waktu"]) if out else pd.DataFrame()


def baca_rit(path):
    if not path or not os.path.exists(path):
        return pd.DataFrame(columns=["unit", "b", "t", "durasi", "muat"])
    r = pd.read_csv(path)
    r = r[r["Rute"].astype(str).str.replace(" ", "").str.upper() == "BSR-107"]
    r = pd.DataFrame({"unit": r["No Lambung"].astype(str).str.strip(),
                      "b": pd.to_datetime(r["Berangkat (Selesai Muat)"], errors="coerce"),
                      "t": pd.to_datetime(r["Tiba (Bongkar)"], errors="coerce"),
                      "muat": pd.to_numeric(r.get("Lama di Lokasi Muat (menit)"), errors="coerce")})
    r["durasi"] = (r.t - r.b).dt.total_seconds() / 60
    return r.dropna(subset=["b", "t"])


RAPAT_G = None  # GPS per menit (sudah ada kolom sta), dipakai untuk kecepatan ruas bila tersedia


def ruas_speed(g, lebar=3):
    if RAPAT_G is not None and len(RAPAT_G): g = RAPAT_G[RAPAT_G.area == ""]  # per menit, di luar geofence BSR/107/POOL
    jalan = g[(g.speed > 3) & (g.sta >= 0.5)]  # STA 0-0,5 = area 107 / luar jalur (titik nempel ke STA 0), tidak dihitung
    out = []
    for a in range(0, STA_BSR, lebar):
        b = min(a + lebar, STA_BSR); x = jalan[(jalan.sta >= a) & (jalan.sta < b)]
        out.append((b, a, float(x.speed.median()) if len(x) >= 4 else None, len(x)))  # min 4 titik GPS supaya tidak asal
    return out


def berhenti(g):
    d = g[(g.speed <= 3) & (g.sta >= 0.5)].copy()  # STA 0-0,5 = area 107 (parkir), tidak dihitung
    d["seg"] = np.floor(d.sta).clip(0, STA_BSR - 1).astype(int)
    on = d[d.acc].groupby("seg").size().reindex(range(STA_BSR), fill_value=0)
    off = d[~d.acc].groupby("seg").size().reindex(range(STA_BSR), fill_value=0)
    return d, on, off


def jam_dari(x):
    """'jam 08.08-16.08' dari kolom waktu (titik GPS per jam)."""
    a, b = x.waktu.min(), x.waktu.max()
    if a == b: return f"jam {a:%H.%M}"
    return f"jam {a:%H.%M}-{b:%H.%M}" if a.date() == b.date() else f"{a:%d/%m %H.%M} - {b:%d/%m %H.%M}"


# Titik masalah langganan dari catatan kendala grup WA 2-31 Okt 2026 (KM di grup ~ STA).
RIWAYAT_WA = {8: "blokade", 9: "amblas dekat pipa", 10: "amblas dekat pipa", 14: "gorong-gorong", 15: "gorong-gorong"}


def riwayat(seg):
    r = RIWAYAT_WA.get(int(seg)) or RIWAYAT_WA.get(int(seg) + 1)
    return f" Titik langganan WA Okt: {r}." if r else ""


MULAI = None
WA = None  # rekap grup WA (DataFrame) bila --wa ada
BSR = None  # ringkasan pintu BSR dari GPS per menit (tab GPS ALR RAPAT), diisi main()


def baca_rapat(path, mulai, akhir):
    """Tab GPS ALR RAPAT (1 titik/menit) -> DataFrame unit,waktu,lat,lon,speed,acc,area."""
    if not path or not os.path.exists(path): return None
    g = pd.read_csv(path, dtype={"area": str, "unit": str})
    g.columns = [c.lower() for c in g.columns]
    g["waktu"] = pd.to_datetime(g.waktu)
    g["acc"] = g.acc.astype(str).str.upper().eq("ON")
    g["area"] = g.area.fillna("").astype(str).str.replace(r"\.0$", "", regex=True).str.upper()
    g = g.drop_duplicates(["unit", "waktu"]).sort_values(["unit", "waktu"])
    g = g[(g.waktu >= mulai) & (g.waktu < akhir)].reset_index(drop=True)
    return g if len(g) else None


def ringkas_bsr(gr_df):
    """Masuk/keluar geofence BSR WHL (STA ~26,2-26,7) per unit + DT paling ramai per 15 menit."""
    import hitung_gps_rapat as gr
    k = gr.kunjungan_area(gr_df, "BSR")
    if k is None or k.empty: return None
    utuh = k[~k.masuk_terpotong & ~k.keluar_terpotong]
    ant = gr.antrean_bsr(gr_df)
    pun = max(a[1] for a in ant) if ant else 0
    jam_pun = [a[0].replace(":", ".") for a in ant if a[1] == pun]
    return dict(n=len(k), unit=k.unit.nunique(), med=int(utuh.menit_di_dalam.median()) if len(utuh) else None,
                lama=int(utuh.menit_di_dalam.max()) if len(utuh) else None,
                a=k.masuk.min(), b=k.keluar.max(), puncak=pun, jam_puncak=jam_pun, mulai_data=gr_df.waktu.min())


def temuan(g, d, on, off, ruas, rit, batas_lambat):
    out = []
    # 1. tempat berhenti mesin hidup terbanyak (di luar zona antrean/parkir)
    jalan = d[d.acc & ~d.sta.apply(lambda s: bool(ht.zona_bukan_jalan(s)))]
    if len(jalan):
        top = jalan.groupby("seg").agg(n=("unit", "size"), u=("unit", lambda x: sorted(set(x)))).sort_values("n", ascending=False).head(3)
        for seg, x in top.iterrows():
            if x.n < 2: continue
            out.append((MERAH, f"STA {seg}-{seg + 1}: DT diam mesin hidup ±{x.n} jam unit, {jam_dari(jalan[jalan.seg == seg])}.",
                        "Unit " + ", ".join(u.replace("WHL ", "") for u in x.u) + ". Antre, tertahan, atau jalan jelek." + riwayat(seg)))
    # 2. antrean BSR / Stockpile Utara
    q = d[d.acc & (d.sta >= 26.2)]
    if BSR:
        b = BSR
        out.append((ORANYE, f"Pintu BSR: {b['n']}x DT masuk, " + (f"jam {b['a']:%H.%M}-{b['b']:%H.%M}" if b['a'].date() == b['b'].date() else f"{b['a']:%d/%m %H.%M} - {b['b']:%d/%m %H.%M}")
                    + (f" (GPS per menit baru ada mulai {b['mulai_data']:%H.%M})." if b["mulai_data"] > MULAI + pd.Timedelta(minutes=30) else "."),
                    (f"Biasanya {b['med']} mnt di dalam (antre + muat), paling lama {b['lama']} mnt. " if b["med"] else "")
                    + f"Paling ramai {b['puncak']} DT, jam {', '.join(b['jam_puncak'][:3])}. GPS per menit."))
    elif len(q):
        out.append((ORANYE, f"STA {q.sta.min():.1f}".replace(".", ",") + (f"-{q.sta.max():.1f}".replace(".", ",") if q.sta.max() - q.sta.min() >= 0.2 else "")
                    + f" (Stockpile Utara/BSR): {q.unit.nunique()} unit diam mesin hidup, {jam_dari(q)}.",
                    "Unit " + ", ".join(sorted({u.replace("WHL ", "") for u in q.unit})) + ". Antre atau muat."))
    # 3. ruas paling pelan & lancar
    ok = [r for r in ruas if r[2] is not None]
    if ok:
        p = min(ok, key=lambda r: r[2]); l = [r for r in ok if r[2] > 17]
        if p[2] <= 17: out.append((wr(p[2]), f"STA {p[0]}-{p[1]}: ruas paling pelan, {p[2]:.0f} km/jam.", f"Median {p[3]} titik GPS" + (" per menit" if RAPAT_G is not None else "") + " unit yang sedang jalan."))
        if l:
            out.append((HIJAU, "Ruas lancar (> 17 km/jam): " + ", ".join(f"STA {a}-{b}" for a, b, _, _ in l) + ".", ""))
    # 4. rit lambat
    lam = rit[rit.durasi > batas_lambat]
    if len(lam):
        s = ", ".join(f"{x.unit.replace('WHL ', '')} ({x.durasi / 60:.1f} jam)" for _, x in lam.sort_values("durasi", ascending=False).iterrows())
        out.append((MERAH, f"{len(lam)} rit muatan lambat (> {batas_lambat / 60:.1f} jam).", s + "."))
    # 5. parkir malam (mesin mati) di badan jalan
    pk = d[~d.acc & ~d.sta.apply(lambda s: bool(ht.zona_bukan_jalan(s)))]
    if len(pk):
        top = pk.groupby("seg").unit.agg(lambda x: sorted(set(x))).loc[lambda s: s.str.len() > 0]
        top = sorted(top.items(), key=lambda kv: -len(pk[pk.seg == kv[0]]))[:2]
        for seg, u in top:
            n = len(pk[pk.seg == seg])
            if n >= 3:
                out.append((ABU, f"STA {seg}-{seg + 1}: parkir mesin mati di badan jalan, {jam_dari(pk[pk.seg == seg])}.", "Unit: " + ", ".join(x.replace("WHL ", "") for x in u) + "." + riwayat(seg)))
    return out


TIM_WARNA = {"RM": "#dc2626", "LOGISTIK": "#ea580c", "RM + LOGISTIK": "#dc2626", "DISPATCH": "#2563eb", "PENGAWAS": "#7c3aed", "SEMUA": "#16a34a"}


def plan_kartu(g, rit, tem, trigger, batas_lambat, hj=None):
    """Plan briefing dalam bentuk kartu: (tim, judul pendek, isi). Dari data GPS, rit, hujan & trigger; tanpa angka material karangan."""
    out = []
    d, on, off = berhenti(g)
    if hj and hj["total"].max() >= 2:
        nm = {"107": "107 (STA 0-9)", "tengah": "Tengah (10-19)", "bsr": "BSR (20-29)"}
        sek = [nm.get(a, b) for a, b, _, _ in SEKSI if hj["total"][a] >= 2]
        out.append(("RM + LOGISTIK", "Cek jalan habis hujan",
                    f"Hujan {hj['total'].max():.0f} mm di {', '.join(sek)}. Cek genangan, drainase & jalan licin. Siapkan batu krokos."))
    jalan = d[d.acc & ~d.sta.apply(lambda s: bool(ht.zona_bukan_jalan(s)))] if len(d) else d
    if len(jalan):
        top = jalan.groupby("seg").size().sort_values(ascending=False).head(3)
        top = top[top >= 2]
        if len(top):
            out.append(("RM", "Cek & perbaiki " + ", ".join(f"STA {k}-{k + 1}" for k in top.index),
                        "DT diam mesin hidup " + ", ".join(f"±{n} jam unit di STA {k}-{k + 1} ({jam_dari(jalan[jalan.seg == k])})" for k, n in top.items()) + "."))
    ok = [r for r in ruas_speed(g) if r[2] is not None and r[2] <= 13]
    if ok:
        out.append(("RM", "Cek ruas pelan " + ", ".join(f"STA {min(a, b)}-{max(a, b)}" for a, b, _, _ in ok[:3]),
                    "Kecepatan cuma " + ", ".join(f"{v:.0f} km/jam" for _, _, v, _ in ok[:3]) + ". Cek permukaan, genangan & tanjakan."))
    pk = d[~d.acc & ~d.sta.apply(lambda s: bool(ht.zona_bukan_jalan(s)))] if len(d) else d
    if len(pk):
        u = sorted(set(pk.unit))
        out.append(("DISPATCH", "Pindahkan unit parkir di badan jalan",
                    "Unit " + ", ".join(x.replace("WHL ", "") for x in u[:8]) + f" ({jam_dari(pk)}). Pindah ke area parkir sebelum operasi."))
    q = d[d.acc & (d.sta >= 26.2)] if len(d) else d
    if BSR and BSR["med"] and BSR["med"] >= 30:
        out.append(("DISPATCH", "Atur antrean pintu BSR", f"DT biasanya {BSR['med']} mnt di BSR, paling ramai {BSR['puncak']} DT jam {', '.join(BSR['jam_puncak'][:2])}. Koordinasi jadwal muat."))
    elif not BSR and len(q) >= 3:
        out.append(("DISPATCH", "Atur antrean Stockpile Utara/BSR", f"{q.unit.nunique()} unit diam mesin hidup di STA {q.sta.min():.1f}".replace(".", ",") + f", {jam_dari(q)}. Koordinasi jadwal muat."))
    lam = rit[rit.durasi > batas_lambat]
    if len(lam):
        out.append(("PENGAWAS", f"Cek {len(lam)} rit lambat", "Tanya driver/unit " + ", ".join(sorted({x.replace('WHL ', '') for x in lam.unit})[:6]) + ": kenapa lama?"))
    if trigger:
        out.append(("RM", f"Tutup {len(trigger)} trigger jalan", "Masih terbuka di aplikasi ALR. Tindak lanjut lalu tutup di aplikasi."))
    if not out:
        out.append(("SEMUA", "Jalan normal", "Tidak ada titik masalah menonjol. Lanjut perawatan rutin."))
    return out


def halaman_plan(pdf, tgl, g, rit, tem, trigger, batas_lambat, hj, hal):
    """1 halaman khusus plan briefing: teks besar, per tim, kotak centang. Sore = plan besok pagi, pagi = plan hari ini."""
    import textwrap
    kartu = plan_kartu(g, rit, tem, trigger, batas_lambat, hj)[:6]
    fig = plt.figure(figsize=(8.27, 11.69), dpi=150)
    fig.patches.append(plt.Rectangle((0, 0.885), 1, 0.115, transform=fig.transFigure, color="#1d4ed8"))
    besok = tgl + pd.Timedelta(days=1)
    fig.text(0.06, 0.968, JUDUL, fontsize=12, color="#facc15", fontweight="bold", va="top")
    fig.text(0.06, 0.945, "PLAN BESOK PAGI" if SORE else "PLAN HARI INI", fontsize=30, color="white", fontweight="bold", va="top")
    fig.text(0.06, 0.9, f"Untuk briefing {tgl_id(besok)}  ·  dari data {'hari ini' if SORE else 'kemarin'} ({tgl_id(tgl, False)})", fontsize=11, color="#dbeafe", va="top")
    n = len(kartu); top = 0.86; tinggi = min(0.14, (top - 0.1) / max(n, 1)) ; gap = 0.012
    for i, (tim, judul, isi) in enumerate(kartu):
        y1 = top - i * tinggi; y0 = y1 - tinggi + gap; c = TIM_WARNA.get(tim, "#334155")
        fig.patches.append(matplotlib.patches.FancyBboxPatch((0.05, y0), 0.9, tinggi - gap, boxstyle="round,pad=0,rounding_size=0.012",
                           transform=fig.transFigure, fc="white", ec="#cbd5e1", lw=1.2))
        fig.patches.append(plt.Rectangle((0.05, y0), 0.012, tinggi - gap, transform=fig.transFigure, color=c))
        cy = y1 - 0.035
        fig.patches.append(plt.Circle((0.1, cy), 0.022, transform=fig.transFigure, color=c))
        fig.text(0.1, cy, str(i + 1), fontsize=20, color="white", fontweight="bold", ha="center", va="center")
        fig.text(0.145, y1 - 0.014, f" {tim} ", fontsize=9.5, color="white", fontweight="bold", va="top",
                 bbox=dict(boxstyle="round,pad=0.3", fc=c, ec="none"))
        fig.text(0.145, y1 - 0.04, judul, fontsize=17 if len(judul) <= 38 else max(12, 17 * 38 / len(judul)), fontweight="bold", color="#0f172a", va="top")
        baris = textwrap.wrap(isi, 66); kecil = len(baris) > 2
        if kecil: baris = textwrap.wrap(isi, 72)[:3]
        for k, w in enumerate(baris):
            fig.text(0.145, y1 - 0.07 - k * (0.016 if kecil else 0.018), w, fontsize=10 if kecil else 11.5, color="#334155", va="top")
        fig.patches.append(plt.Rectangle((0.855, cy - 0.012), 0.024, 0.017, transform=fig.transFigure, fc="white", ec="#64748b", lw=1.5))
        fig.text(0.867, cy - 0.022, "Selesai", fontsize=8, color="#64748b", ha="center", va="top")
    fig.text(0.06, 0.06, "PIC & jam selesai ditulis saat briefing.  RM = Road Maintenance · DISPATCH = pengatur unit · PENGAWAS = pengawas lapangan.",
             fontsize=8.5, color="#475569")
    fig.text(0.06, 0.04, "Dibuat otomatis dari GPS TrackSolid, ritase, data hujan & trigger aplikasi ALR. Detail tiap temuan di halaman Keterangan.", fontsize=8, color="#64748b")
    fig.text(0.94, 0.025, f"Hal. {hal}", fontsize=8, color="#666", ha="right"); pdf.savefig(fig); return fig


def plan_besok(g, rit, tem, trigger, batas_lambat, hj=None):
    """Plan briefing besok pagi dari data hari ini: prioritas STA buat RM, unit yg perlu dicek, antrean. Tanpa angka material karangan."""
    out = []
    d, on, off = berhenti(g)
    jalan = d[d.acc & ~d.sta.apply(lambda s: bool(ht.zona_bukan_jalan(s)))] if len(d) else d
    if len(jalan):
        top = jalan.groupby("seg").size().sort_values(ascending=False).head(3)
        top = top[top >= 2]
        if len(top):
            out.append("RM: prioritas cek & perbaiki jalan di " + ", ".join(f"STA {k}-{k + 1} ({n} jam unit tertahan)" for k, n in top.items())
                       + ". Logistik siapkan material (batu krokos/solar alat) sesuai hasil cek RM.")
    ok = [r for r in ruas_speed(g) if r[2] is not None and r[2] <= 13]
    if ok:
        out.append("Ruas pelan (<= 13 km/jam): " + ", ".join(f"STA {b}-{a} ({v:.0f} km/jam)" for a, b, v, _ in ok[:4]) + ". Cek permukaan, genangan, tanjakan.")
    pk = d[~d.acc & ~d.sta.apply(lambda s: bool(ht.zona_bukan_jalan(s)))] if len(d) else d
    if len(pk):
        u = sorted(set(pk.unit))
        out.append("Unit parkir mesin mati di badan jalan: " + ", ".join(x.replace("WHL ", "") for x in u[:8]) + ". Pastikan pindah ke area parkir sebelum operasi pagi.")
    q = d[d.acc & (d.sta >= 26.2)] if len(d) else d
    if len(q) >= 3:
        out.append(f"Antrean STA 26-29 / pintu BSR {len(q)} jam unit: koordinasi jadwal muat dengan BSR.")
    lam = rit[rit.durasi > batas_lambat]
    if len(lam):
        out.append(f"{len(lam)} rit lambat hari ini: cek driver/unit " + ", ".join(sorted({x.replace('WHL ', '') for x in lam.unit})[:6]) + ".")
    if hj and hj["total"].max() >= 2:
        sek = [b for a, b, _, _ in SEKSI if hj["total"][a] >= 2]
        out.insert(0, f"Habis hujan ({hj['total'].max():.0f} mm): cek genangan, drainase & jalan licin di " + ", ".join(sek) + ". Siapkan batu krokos untuk titik becek.")
    if trigger:
        out.append(f"{len(trigger)} trigger jalan masih terbuka: tindak lanjut di aplikasi ALR.")
    if not out:
        out.append("Tidak ada titik masalah menonjol hari ini. Jalan normal, lanjut perawatan rutin.")
    return out


SEKSI = (("107", "Section 107 (STA 0-9)", 0, 10), ("tengah", "Section Tengah (STA 10-19)", 10, 20), ("bsr", "Section BSR (STA 20-29)", 20, 29.5))


def baca_hujan(path, mulai, akhir):
    """Hujan per jam (mm) 3 section dari JSON {t0, sec:{107,tengah,bsr:[mm/jam]}} (Open-Meteo, diambil Apps Script/peramban).
    Hasil DataFrame index jam [mulai, akhir), kolom 107/tengah/bsr. None kalau file gak ada / gak nyambung periodenya."""
    if not path or not os.path.exists(path): return None
    js = json.load(open(path)); t0 = pd.Timestamp(js["t0"])
    df = pd.DataFrame({k: pd.Series(v, index=[t0 + pd.Timedelta(hours=i) for i in range(len(v))]) for k, v in js["sec"].items()})
    df = df[(df.index >= mulai) & (df.index < akhir)]
    return df if len(df) else None


def seksi_sta(sta):
    return "107" if sta < 10 else "tengah" if sta < 20 else "bsr"


def analisa_hujan(h, g):
    """Ringkas hujan + kaitannya ke kecepatan & berhenti: GPS yang jamnya hujan (>= 0,5 mm di section titik itu) vs kering."""
    if h is None: return None
    tot = h.sum(); basah = h.max(axis=1) >= 0.5
    jam = list(h.index[basah])
    out = dict(total=tot, jam=jam, maks=h.max(axis=1).max(), jam_maks=h.max(axis=1).idxmax() if h.values.max() > 0 else None,
               seksi_maks=tot.idxmax() if tot.max() > 0 else None)
    if len(g):
        x = g.copy(); x["jam"] = x.waktu.dt.floor("h"); x["sek"] = x.sta.apply(seksi_sta)
        x["mm"] = [float(h.at[j, s]) if j in h.index else 0.0 for j, s in zip(x.jam, x.sek)]
        x["hujan"] = x.mm >= 0.5
        jl = x[x.speed > 3]
        out["n_hujan"] = int(jl.hujan.sum())
        out["v_hujan"] = float(jl[jl.hujan].speed.mean()) if jl.hujan.sum() >= 10 else None  # GPS per jam: < 10 titik belum layak dibandingkan
        out["v_kering"] = float(jl[~jl.hujan].speed.mean()) if (~jl.hujan).sum() >= 3 else None
        st = x[(x.speed <= 3) & x.acc & ~x.sta.apply(lambda q: bool(ht.zona_bukan_jalan(q)))]
        out["henti_hujan"] = int(st.hujan.sum())
    return out


def rentang_jam(jam):
    """[jam...] -> '15.00-18.00, 21.00-22.00' (jam berurutan digabung)."""
    if not jam: return "-"
    grup, a, b = [], jam[0], jam[0]
    for j in jam[1:]:
        if j - b <= pd.Timedelta(hours=1): b = j
        else: grup.append((a, b)); a = b = j
    grup.append((a, b))
    return ", ".join(f"{x:%H}.00-{(y + pd.Timedelta(hours=1)):%H}.00" for x, y in grup)


def gambar_hujan(fig, rect, h):
    """Pita hujan per jam x 3 section (biru makin tua = makin deras)."""
    from matplotlib.colors import ListedColormap, BoundaryNorm
    ax = fig.add_axes(rect)
    cm = ListedColormap(["#f3f4f6", "#bfdbfe", "#60a5fa", "#2563eb", "#1e3a8a"]); nm = BoundaryNorm([0, 0.5, 1, 2.5, 5, 999], 5)
    data = np.array([h["bsr"].values, h["tengah"].values, h["107"].values])
    ax.imshow(data, aspect="auto", cmap=cm, norm=nm, interpolation="nearest")
    ax.set_yticks([0, 1, 2]); ax.set_yticklabels(["BSR 20-29", "Tengah 10-19", "107 0-9"], fontsize=7.5)
    xt = list(range(0, len(h), 2)); ax.set_xticks(xt); ax.set_xticklabels([f"{h.index[i]:%H}" for i in xt], fontsize=7)
    for i in range(data.shape[0]):
        for k in range(data.shape[1]):
            if data[i, k] >= 0.5: ax.text(k, i, f"{data[i, k]:.0f}" if data[i, k] >= 1 else "<1", ha="center", va="center", fontsize=6, color="white" if data[i, k] >= 2.5 else "#1e3a8a")
    ax.tick_params(length=0); [sp.set_visible(False) for sp in ax.spines.values()]
    fig.text(0.07, rect[1] - 0.028, "Angka = mm hujan per jam (WIB)", fontsize=7, va="center", color="#555")
    for k, (c, l) in enumerate([("#bfdbfe", "gerimis < 1 mm/jam"), ("#60a5fa", "1-2,5"), ("#2563eb", "2,5-5"), ("#1e3a8a", "> 5 (deras)")]):
        fig.patches.append(plt.Rectangle((0.32 + k * 0.17, rect[1] - 0.032), 0.02, 0.008, transform=fig.transFigure, color=c))
        fig.text(0.345 + k * 0.17, rect[1] - 0.028, l, fontsize=7, va="center")


def baca_wa(path, mulai, akhir):
    """Rekap grup WA (rekap_wa_<tgl>.csv dari laptop Nata: waktu_wib, grup, lokasi, kategori, ringkasan). Tanpa nama/nomor."""
    if not path or not os.path.exists(path): return None
    try: w = pd.read_csv(path, dtype=str, on_bad_lines="skip", engine="python").fillna("")
    except Exception: return None
    if "waktu_wib" not in w: return None
    w["waktu"] = pd.to_datetime(w.waktu_wib, errors="coerce")
    w = w[(w.waktu >= mulai) & (w.waktu < akhir)].sort_values("waktu")
    pr = {"jalan": 0, "cuaca": 1, "hujan": 1, "antrean": 2, "antrian": 2}
    w["p"] = w.kategori.str.lower().map(lambda k: min([v for a, v in pr.items() if a in k] or [9]))
    return w


def halaman_ringkasan(pdf, tgl, g, rit, tem, laporan, trigger, batas_lambat, mulai, akhir, hujan=None, hj=None):
    fig = plt.figure(figsize=(8.27, 11.69), dpi=150)
    fig.patches.append(plt.Rectangle((0, 0.87), 1, 0.13, transform=fig.transFigure, color=GELAP, zorder=0))
    fig.text(0.06, 0.965, JUDUL + " - KETERANGAN", fontsize=13, color="#facc15", fontweight="bold", va="top")
    fig.text(0.06, 0.94, tgl_id(tgl), fontsize=24, color="white", fontweight="bold", va="top")
    fig.text(0.06, 0.895, "Kecepatan, titik berhenti & ritase unit WHL  (BSR STA 29  >  107 STA 0)", fontsize=11, color="#e5e7eb", va="top")
    fig.text(0.06, 0.855, f"Periode {mulai:%d/%m %H:%M} - {akhir:%d/%m %H:%M} WIB" + (f" (GPS terakhir {g.waktu.max():%H.%M})" if len(g) else "") + ". Sumber: GPS TrackSolid (1 titik/jam" + (" + per menit" if RAPAT_G is not None and len(RAPAT_G) else "") + "), Ritase GPS, aplikasi ALR, catatan grup WA. "
             f"Dibuat otomatis {pd.Timestamp.now(tz='Asia/Jakarta'):%d/%m %H:%M}.", fontsize=7.5, color="#555", va="top", wrap=True)
    normal = rit[rit.durasi <= batas_lambat]
    kotak = [(str(g.unit.nunique()), "unit lewat ALR"), (str(len(rit)), "rit muatan"),
             (f"{normal.durasi.median():.0f} mnt" if len(normal) else "-", "median rit normal"),
             (f"{(rit.durasi > batas_lambat).sum()} rit", f"lambat > {batas_lambat / 60:.1f} jam")]
    for i, (v, t) in enumerate(kotak):
        x = 0.06 + i * 0.225; c = MERAH if i == 3 and v != "0 rit" else GELAP
        fig.patches.append(matplotlib.patches.FancyBboxPatch((x, 0.74), 0.2, 0.085, boxstyle="round,pad=0,rounding_size=0.01",
                           transform=fig.transFigure, fc="white", ec=c, lw=2))
        fig.text(x + 0.1, 0.795, v, fontsize=20, fontweight="bold", color=c, ha="center", va="center")
        fig.text(x + 0.1, 0.755, t, fontsize=9, color="#444", ha="center", va="center")
    y = 0.71
    fig.text(0.06, y, "Temuan hari ini", fontsize=15, fontweight="bold", va="top"); y -= 0.04
    import textwrap
    for c, t, s in tem[:(4 if hujan is not None else 7)]:
        fig.patches.append(plt.Circle((0.07, y - 0.007), 0.007, transform=fig.transFigure, color=c))
        for ln in textwrap.wrap(t, 80):
            fig.text(0.09, y, ln, fontsize=10.5, fontweight="bold", va="top"); y -= 0.02
        for ln in textwrap.wrap(s, 100):
            fig.text(0.09, y, ln, fontsize=9, color="#444", va="top"); y -= 0.017
        y -= 0.01
    if hujan is not None:
        t = hj["total"]; ada = t.max() >= 0.5
        fig.text(0.06, y, "Hujan di jalan ALR" + (f"  -  {t.max():.0f} mm (terbanyak {dict((a, b) for a, b, _, _ in SEKSI)[hj['seksi_maks']]})" if ada else "  -  tidak hujan"),
                 fontsize=13, fontweight="bold", va="top", color="#1d4ed8"); y -= 0.026
        if ada:
            ln = f"Jam hujan: {rentang_jam(hj['jam'])}. Terderas {hj['maks']:.1f} mm/jam jam {hj['jam_maks']:%H}.00. "
            if hj.get("v_hujan") and hj.get("v_kering"):
                ln += f"Kecepatan DT saat hujan {hj['v_hujan']:.0f} km/jam vs kering {hj['v_kering']:.0f} km/jam. "
            if hj.get("henti_hujan"): ln += f"{hj['henti_hujan']} jam unit berhenti mesin hidup saat hujan."
            for w in textwrap.wrap(ln, 105): fig.text(0.07, y, w, fontsize=9, va="top"); y -= 0.017
        gambar_hujan(fig, [0.2, y - 0.058, 0.74, 0.055], hujan); y -= 0.105
    y -= 0.005
    fig.text(0.06, y, f"Trigger jalan dari GPS ({len(trigger)})", fontsize=13, fontweight="bold", va="top"); y -= 0.03
    for t in trigger[:8]:
        u = ", ".join(x.replace("WHL ", "") for x in t.get("unit", [])) or "-"
        fig.text(0.07, y, f"• {t['judul'].replace('[TRIGGER] ', '')}  (unit: {u})", fontsize=9, va="top"); y -= 0.019
    if not trigger:
        fig.text(0.07, y, "• Tidak ada trigger merah.", fontsize=9, va="top"); y -= 0.019
    y -= 0.01
    fig.text(0.06, y, ("Plan besok pagi" if SORE else "Plan hari ini") + " ada di Hal. 3 (halaman khusus plan).", fontsize=11, fontweight="bold", va="top", color="#1d4ed8"); y -= 0.035
    ada_ruang = y > 0.11
    if ada_ruang: fig.text(0.06, y, f"Laporan lapangan masuk dari aplikasi ({len(laporan)})", fontsize=13, fontweight="bold", va="top"); y -= 0.03
    for l in laporan[:6]:
        fig.text(0.07, y, f"• {l.get('waktu', '')}  {l.get('judul', '')}  {l.get('tim', '')}", fontsize=9, va="top"); y -= 0.019
    if not laporan and ada_ruang:
        fig.text(0.07, y, "• Belum ada laporan lapangan (CH GPE / WHL) di tanggal ini.", fontsize=9, color="#b45309", va="top"); y -= 0.019
    if WA is not None and y > 0.1:
        y -= 0.012
        fig.text(0.06, y, f"Catatan grup WA ({len(WA)})", fontsize=13, fontweight="bold", va="top"); y -= 0.03
        if WA.empty:
            fig.text(0.07, y, "• Tidak ada catatan jalan/cuaca/antrean di grup.", fontsize=9, color="#666", va="top"); y -= 0.019
        for _, r in WA.sort_values(["p", "waktu"]).head(int(min(6, (y - 0.06) / 0.019))).sort_values("waktu").iterrows():
            t = f"• {r.waktu:%H.%M}  {r.lokasi or '-'}  [{r.kategori}]  {r.ringkasan}"
            fig.text(0.07, y, t[:105] + ("..." if len(t) > 105 else ""), fontsize=9, va="top"); y -= 0.019
    fig.text(0.06, 0.035, "Catatan: GPS 1 titik per jam, posisi STA bisa meleset ±1 km. Hal. 1 = skema STA, Hal. 3 = plan, Hal. 4 = titik berhenti per STA.",
             fontsize=7.5, color="#666")
    fig.text(0.94, 0.035, "Hal. 2", fontsize=8, color="#666", ha="right")
    pdf.savefig(fig); return fig


def halaman_peta(pdf, tgl, g, hal):
    """Skema STA berwarna di atas garis jalan (data/jalur_sta.csv): warna per 1 KM = kecepatan unit yang jalan,
    bintang = kotak 200 m yang paling lama dipakai berhenti (di luar zona parkir/antrean)."""
    j = ht.baca_jalur()
    at = lambda s: (float(np.interp(s, j.sta, j.lat)), float(np.interp(s, j.sta, j.lon)))
    fig = plt.figure(figsize=(8.27, 11.69), dpi=150)
    fig.text(0.06, 0.975, JUDUL + (" (06.00 - sore)" if SORE else ""), fontsize=10, fontweight="bold", color="#b45309")
    fig.text(0.06, 0.955, f"Skema STA Jalan ALR - {tgl_id(tgl)}", fontsize=16, fontweight="bold")
    fig.text(0.06, 0.937, "Warna = kecepatan rata-rata unit WHL yang jalan per 1 KM. Bintang = titik paling lama unit berhenti. STA 0 = 107, STA 29 = BSR.", fontsize=7.5, color="#555")
    ax = fig.add_axes([0.02, 0.3, 0.96, 0.635]); ax.set_aspect("equal", adjustable="datalim"); ax.axis("off")
    ax.plot(j.lon, j.lat, color="#374151", lw=11, solid_capstyle="round", zorder=1)
    km_v = {}
    for k in range(STA_BSR):
        x = g[(g.speed > 3) & (g.sta >= k) & (g.sta < k + 1)]
        v = float(x.speed.mean()) if len(x) else None; km_v[k] = v
        pts = [at(q) for q in np.linspace(k, k + 1, 12)]
        ax.plot([q[1] for q in pts], [q[0] for q in pts], color=wr(v) if v else "#d1d5db", lw=7, solid_capstyle="butt", zorder=2)
    for s_ in range(0, STA_BSR + 1):
        la, lo = at(s_); big = s_ % 5 == 0
        ax.plot(lo, la, "o", ms=7 if big else 3.5, color="#111" if big else "white", mec="#111", mew=0.8, zorder=3)
        if s_ in (0, STA_BSR): continue
        ax.text(lo + 0.0025, la + 0.0012, f"STA {s_}" if big else str(s_), fontsize=8 if big else 6, fontweight="bold" if big else "normal", zorder=4)
    d = g[(g.speed <= 3)].copy(); d["c"] = np.floor(d.sta / 0.2 + 1e-9).astype(int)
    d = d[~d.sta.apply(lambda q: bool(ht.zona_bukan_jalan(q)))]
    top = d.groupby("c").agg(n=("unit", "size"), u=("unit", lambda x: sorted(set(x)))).sort_values("n", ascending=False).head(5)
    # bintang: kotak 200 m berdekatan (<= 0,6 km) digabung jadi 1 label pendek di samping bintang (gaya draft 22 Nov)
    top = top[top.n >= 2].sort_index()
    grup = []
    for c, x in top.iterrows():
        if grup and c * 0.2 - grup[-1][-1][0] * 0.2 <= 0.6: grup[-1].append((c, x))
        else: grup.append([(c, x)])
    from matplotlib.lines import Line2D
    for gi, gr in enumerate(grup):
        n = sum(int(x.n) for _, x in gr); unit = sorted({u for _, x in gr for u in x.u})
        for c, x in gr:
            la, lo = at(c * 0.2 + 0.1); ax.plot(lo, la, "*", ms=16, color="#facc15", mec="#111", mew=1, zorder=6)
        s0, s1 = gr[0][0] * 0.2, gr[-1][0] * 0.2
        sta = f"STA {s0:.1f}".replace(".", ",") + (f"-{s1:.1f}".replace(".", ",") if s1 > s0 else "")
        lab = f"{sta}\n{n} jam berhenti\nunit " + ", ".join(u.replace("WHL ", "") for u in unit[:3])
        la, lo = at((s0 + s1) / 2 + 0.1)
        # label didorong tegak lurus jalan, sisi kiri/kanan selang-seling biar gak numpuk
        sm = (s0 + s1) / 2 + 0.1; a0, a1 = at(sm - 0.4), at(sm + 0.4)
        vx, vy = a1[1] - a0[1], a1[0] - a0[0]; nx, ny = -vy, vx; nn = (nx * nx + ny * ny) ** 0.5 or 1
        tanda = 1 if gi % 2 == 0 else -1; nx, ny = tanda * nx / nn, tanda * ny / nn
        ax.annotate(lab, (lo, la), xytext=(nx * 34, ny * 34), textcoords="offset points", fontsize=6.5, color=MERAH,
                    fontweight="bold", ha="left" if nx > 0 else "right", va="center", zorder=7, linespacing=1.15,
                    bbox=dict(fc="white", ec=MERAH, lw=0.8, boxstyle="round,pad=0.25"), arrowprops=dict(arrowstyle="-", color=MERAH, lw=0.7))
    for nm, s_ in (("BSR", STA_BSR), ("107", 0)):
        la, lo = at(s_); ax.plot(lo, la, "s", ms=15, color="#111", zorder=5); ax.text(lo, la - 0.006, nm, fontsize=12, fontweight="bold", ha="center", va="top")
    dx = (j.lon.max() - j.lon.min()); dy = (j.lat.max() - j.lat.min())
    xa, xb = j.lon.min() - dx * 0.22, j.lon.max() + dx * 0.1; ya, yb = j.lat.min() - dy * 0.07, j.lat.max() + dy * 0.04
    rasio = (0.96 * 8.27) / (0.635 * 11.69)  # lebar/tinggi kotak peta (inci)
    if (xb - xa) / (yb - ya) < rasio: w = (yb - ya) * rasio; xa, xb = (xa + xb) / 2 - w / 2, (xa + xb) / 2 + w / 2
    else: h = (xb - xa) / rasio; ya, yb = (ya + yb) / 2 - h / 2, (ya + yb) / 2 + h / 2
    ax.set_xlim(xa, xb); ax.set_ylim(ya, yb)
    leg = [Line2D([0], [0], color=c, lw=7, label=l) for c, l in [(HIJAU, "Lancar (> 17 km/jam)"), (ORANYE, "Agak pelan (14-17)"),
           (MERAH, "Pelan / jelek (<= 13)"), ("#d1d5db", "Data kurang")]]
    leg.append(Line2D([0], [0], marker="*", ms=13, color="none", mfc="#facc15", mec="#111", label="Titik paling lama berhenti"))
    ax.legend(handles=leg, loc="lower right", frameon=False, fontsize=8.5, handlelength=2.6, labelspacing=0.9, borderaxespad=0.5)
    pita_km(fig, [0.03, 0.05, 0.94, 0.24], g)
    fig.text(0.94, 0.025, f"Hal. {hal}", fontsize=8, color="#666", ha="right"); pdf.savefig(fig); return fig


def arah_gps(g):
    """Sama dengan hitung_performa.arah_gps: STA turun = muatan (BSR -> 107), STA naik = kosongan."""
    g = g.sort_values(["unit", "waktu"]).copy(); u = g.groupby("unit")
    dn = u.sta.shift(-1) - g.sta; jam = (u.waktu.shift(-1) - g.waktu).dt.total_seconds() / 3600
    gerak = pd.Series(np.where(jam <= 3, np.where(dn <= -0.3, "m", np.where(dn >= 0.3, "k", None)), None), index=g.index)
    g["arah"] = gerak.groupby(g.unit).bfill(limit=24).groupby(g.unit).ffill(limit=24)
    return g


def pita_km(fig, rect, g):
    """Pita per 1 KM persis aplikasi (docs/grafik.js mode "Per 1 KM"): lajur atas = muatan (BSR > 107), bawah = kosongan,
    garis kuning putus-putus di tengah, angka = jam DT berhenti, bawah = km/jam, arsir = zona antre/parkir.
    Warna: hijau < 25% maks, kuning >= 25%, merah >= 60% (maks = jam terbanyak, minimal 6)."""
    from matplotlib.patches import FancyBboxPatch
    BG, TX, ABU2 = "none", "#0F172A", "#475569"  # latar hitam dihapus (permintaan 25 Nov), teks jadi gelap
    WK = {"h": "#3FA34D", "k": "#F2B705", "m": "#E5341F"}; TK = {"h": "white", "k": "#23282A", "m": "white"}
    n = STA_BSR
    g = arah_gps(g) if len(g) else g.assign(arah=[])
    g = g.assign(c=np.clip(np.floor(g.sta + 1e-9).astype(int), 0, n - 1) if len(g) else [])
    # KM dianggap zona kalau sebagian besar KM itu zona antre/parkir (sama dengan per_km.json aplikasi)
    zona = [sum(bool(ht.zona_bukan_jalan(k + q / 10 + 0.05)) for q in range(10)) >= 6 for k in range(n)]
    lajur = {}
    for k in ("m", "k"):
        x = g[(g.arah == k) & ~g.sta.apply(lambda q: bool(ht.zona_bukan_jalan(q)))]  # titik di zona parkir/antrean tidak dihitung
        lajur[k] = (x[x.speed <= 3].groupby("c").size().reindex(range(n), fill_value=0),
                    x[x.speed > 3].groupby("c").speed.mean().reindex(range(n)))
    maks = max([6] + [int(lajur[k][0][i]) for k in lajur for i in range(n) if not zona[i]])
    kelas = lambda j: "m" if j >= maks * 0.6 else "k" if j >= maks * 0.25 else "h"
    fig.patches.append(FancyBboxPatch((rect[0], rect[1]), rect[2], rect[3], boxstyle="round,pad=0,rounding_size=0.012",
                                      transform=fig.transFigure, fc="none", ec="none", zorder=-1))
    ax = fig.add_axes(rect); ax.set_facecolor("none"); ax.axis("off")
    ax.set_xlim(-2.2, n + 2.2); ax.set_ylim(-8.6, 2.4)
    ax.text(-1.9, 1.75, "Jalan per KM (jam DT berhenti)", fontsize=9.5, fontweight="bold", color=TX, va="center")
    ax.text(n + 1.9, 1.75, "BSR  >  107", fontsize=8, color="#B45309", fontweight="bold", ha="right", va="center")
    for c, km in enumerate(range(n - 1, -1, -1)):
        sta = km + 1
        if sta % 5 == 0 or sta == STA_BSR:
            ax.text(c, 0.55, f"STA {sta}", fontsize=5.5, color=TX, ha="center", fontweight="bold")
            ax.plot([c, c], [0.0, 0.4], color=TX, lw=0.9)
        else:
            ax.plot([c, c], [0.1, 0.3], color="#94A3B8", lw=0.5)
    ax.text(n, 0.55, "STA 0", fontsize=5.5, color=TX, ha="center", fontweight="bold"); ax.plot([n, n], [0.0, 0.4], color=TX, lw=0.9)
    for li, (k, nama) in enumerate((("m", "MUATAN"), ("k", "KOSONGAN"))):
        yb = -2.2 - li * 4.3
        ax.text(-0.35, yb + 1.0, nama, fontsize=5, color=ABU2, ha="right", va="center", rotation=90)
        jm, sp = lajur[k]
        for c, km in enumerate(range(n - 1, -1, -1)):
            x = c + 0.06; w = 0.88
            if zona[km]:
                ax.add_patch(FancyBboxPatch((x, yb), w, 2.0, boxstyle="round,pad=0,rounding_size=0.12", fc="#454B4D", ec="#7A8183",
                                            lw=0, hatch="////", zorder=2))
                continue
            j = int(jm[km]); kl = kelas(j)
            ax.add_patch(FancyBboxPatch((x, yb), w, 2.0, boxstyle="round,pad=0,rounding_size=0.12", fc=WK[kl], ec="none", zorder=2))
            ax.text(x + w / 2, yb + 1.25, str(j), fontsize=8.5 if j < 100 else 6.5, fontweight="bold", color=TK[kl], ha="center", va="center", zorder=3)
            ax.text(x + w / 2, yb + 0.45, "jam", fontsize=4.5, color=TK[kl], ha="center", va="center", zorder=3)
            v = sp[km]
            if v == v: ax.text(x + w / 2, yb - 0.45, f"{v:.0f}", fontsize=5, color=ABU2, ha="center", va="center")
        if li == 0:
            ax.plot([0, n], [yb - 1.05, yb - 1.05], color="#F2B705", lw=1.3, ls=(0, (4, 3)))
    for k, (c, l) in enumerate([("#3FA34D", "Hijau: sedikit berhenti"), ("#F2B705", "Kuning: cukup lama"), ("#E5341F", "Merah: paling lama"), ("#454B4D", "Arsir: zona antre / parkir")]):
        ax.add_patch(plt.Rectangle((-1.5 + k * 8.2, -8.3), 0.9, 0.55, color=c, clip_on=False))
        ax.text(-0.4 + k * 8.2, -8.02, l, fontsize=6, color=TX, va="center")
    plt.rcParams["hatch.color"] = "#7A8183"


def halaman_berhenti(pdf, tgl, on, off, hal):
    """Titik berhenti per STA (1 KM): jam unit berhenti, merah = mesin hidup, abu = mesin mati. Area parkir 107 tidak dihitung."""
    fig = plt.figure(figsize=(8.27, 11.69), dpi=150)
    fig.text(0.06, 0.96, f"Titik berhenti per STA - {tgl_id(tgl, False)}", fontsize=16, fontweight="bold")
    fig.text(0.06, 0.94, "1 titik GPS diam = ±1 jam unit berhenti. Merah = mesin hidup (antre/tertahan), abu = mesin mati (parkir). Parkir 107 tidak dihitung.",
             fontsize=7.5, color="#555")
    ax = fig.add_axes([0.09, 0.45, 0.86, 0.46]); x = np.arange(STA_BSR) + 0.5
    ax.bar(x, on, 0.8, color=MERAH, label="Berhenti, mesin HIDUP (antre/tertahan)")
    ax.bar(x, off, 0.8, bottom=on, color=ABU, label="Parkir, mesin MATI (menginap/istirahat)")
    for xi, a, b in zip(x, on, off):
        if a + b: ax.text(xi, a + b + 0.3, str(a + b), ha="center", fontsize=9, fontweight="bold")
    ax.set_xlim(STA_BSR, 0); ax.set_xticks(range(0, STA_BSR + 1)); ax.tick_params(labelsize=7.5)
    ax.set_xlabel("STA (km)    BSR = STA 29  >>>  107 = STA 0", fontsize=10); ax.set_ylabel("Jam unit berhenti", fontsize=10)
    ax.spines[["top", "right"]].set_visible(False); ax.legend(frameon=False, fontsize=9.5, loc="upper center")
    ax.set_ylim(0, max(1, (on + off).max()) * 1.3)
    # tabel 5 STA terlama
    tot = (on + off).sort_values(ascending=False)
    tot = tot[tot > 0].head(6)
    y = 0.37
    fig.text(0.06, y, "STA paling lama dipakai berhenti", fontsize=13, fontweight="bold"); y -= 0.035
    for seg, n in tot.items():
        fig.text(0.08, y, f"STA {seg}-{seg + 1}", fontsize=11, fontweight="bold")
        fig.text(0.25, y, f"{n} jam   (mesin hidup {on[seg]} jam, mesin mati {off[seg]} jam)", fontsize=10.5)
        y -= 0.03
    fig.text(0.06, 0.06, "Mesin hidup lama = antre / tertahan / jalan jelek.\nMesin mati lama di badan jalan = unit parkir menginap, perlu dicek kenapa.",
             fontsize=8.5, color="#b45309", fontweight="bold")
    fig.text(0.94, 0.025, f"Hal. {hal}", fontsize=8, color="#666", ha="right"); pdf.savefig(fig); return fig


def halaman_rit(pdf, tgl, rit, batas_lambat, mulai, akhir):
    fig = plt.figure(figsize=(8.27, 11.69), dpi=150)
    fig.text(0.06, 0.96, f"Rit muatan BSR > 107 per unit ({tgl_id(tgl, False)})", fontsize=16, fontweight="bold")
    fig.text(0.06, 0.94, "Batang = jam berangkat dari BSR sampai tiba di 107. Hijau = normal, merah = lambat.", fontsize=8.5, color="#555")
    ax = fig.add_axes([0.13, 0.2, 0.82, 0.7])
    units = sorted(rit.unit.unique(), reverse=True); y = {u: i for i, u in enumerate(units)}
    for _, x in rit.iterrows():
        lam = x.durasi > batas_lambat; c = MERAH if lam else HIJAU
        ax.barh(y[x.unit], x.t - x.b, left=x.b, height=0.55, color=c)
        ax.text(x.t + pd.Timedelta(minutes=10), y[x.unit], f"{x.durasi / 60:.1f} jam" if lam else f"{x.durasi:.0f} mnt", va="center", fontsize=7.5, fontweight="bold", color=c)
    ax.axvspan(mulai + pd.Timedelta(hours=12), akhir, color="#f3f4f6", zorder=0)
    ax.set_yticks(range(len(units))); ax.set_yticklabels(units, fontsize=8)
    ax.xaxis.set_major_formatter(md.DateFormatter("%d/%m\n%H:%M")); ax.xaxis.set_major_locator(md.HourLocator(interval=3)); ax.tick_params(axis="x", labelsize=7)
    kanan = max(akhir, rit.t.max() + pd.Timedelta(hours=1)) if len(rit) else akhir
    ax.set_xlim(mulai, kanan); ax.grid(axis="x", color="#e5e7eb"); ax.set_axisbelow(True); ax.spines[["top", "right"]].set_visible(False)
    n = rit[rit.durasi <= batas_lambat]
    if len(rit):
        fig.text(0.06, 0.13, f"Rit normal: {len(n)} rit, median {n.durasi.median():.0f} menit ({n.durasi.min():.0f}-{n.durasi.max():.0f})." if len(n) else "Tidak ada rit normal.", fontsize=10, fontweight="bold")
        fig.text(0.06, 0.105, f"Rit lambat (> {batas_lambat:.0f} menit): {len(rit) - len(n)} rit.  Waktu di lokasi muat (median): {rit.muat.median():.0f} menit.", fontsize=9.5)
    else:
        fig.text(0.06, 0.13, "Tidak ada rit muatan BSR > 107 di tanggal ini.", fontsize=10, fontweight="bold")
    fig.text(0.94, 0.035, "Hal. 4", fontsize=8, color="#666", ha="right"); pdf.savefig(fig); return fig


def teks_wa(tgl, g, rit, tem, kartu, batas_lambat, mulai, akhir):
    """Ringkasan WA yang ikut terkirim bersama PDF ke Fanza. Gaya sesuai contoh user 26 Nov (lega, emoji, pemisah)."""
    import re
    garis = "━━━━━━━━━━━━━━━"
    ujung = g.waktu.max() if len(g) else akhir
    sampai = min(ujung, akhir)
    L = [f"🛣 *{'LAPORAN SORE' if SORE else 'LAPORAN HARIAN'} JALAN ALR*", f"📅 _{tgl_id(tgl)}_",
         f"🕕 _{mulai:%H.%M} - {sampai:%H.%M} WIB_" + ("" if SORE or sampai.date() == mulai.date() else f" _({sampai:%d/%m})_"), "", garis, ""]
    lam = rit[rit.durasi > batas_lambat]; nor = rit[rit.durasi <= batas_lambat]
    L += [f"🚛 *{g.unit.nunique()} unit* lewat ALR", "", f"📦 *{len(rit)} rit* muatan BSR ➡ 107", ""]
    if len(nor): L += [f"⏱ Median rit *{nor.durasi.median():.0f} menit*", ""]
    L += [(f"⚠️ *{len(lam)}* rit lambat (" + ", ".join(sorted({u.replace('WHL ', '') for u in lam.unit})) + ")") if len(lam) else "✅ *0* rit lambat", "", garis, ""]
    hujan = [x for x in tem if x[0] == "#2563eb"]
    if hujan:
        m = re.match(r"Hujan (\S+) mm, jam (.*?)\.?$", hujan[0][1])
        L += ["🌧 *HUJAN*", ""] + ([f"±{m.group(1)} mm, jam *{m.group(2).replace('-', ' - ')}*"] if m else [hujan[0][1]]) + ["_(perkiraan)_", "", garis, ""]
    jam_ikon = "🕛 🕐 🕑 🕒 🕓 🕔 🕕 🕖 🕗 🕘 🕙 🕚".split()
    tm = [x for x in tem if x[0] in (MERAH, ORANYE, ABU) and "rit muatan lambat" not in x[1]]
    if tm:
        L += ["📍 *TEMUAN*", ""]
        for c, t, d in tm:
            ik = {MERAH: "🔴", ORANYE: "🟠", ABU: "⚪"}[c]
            m = re.match(r"(.*?):\s*(.*?)(?:,\s*((?:jam |\d\d/\d\d ).*?))?\.?$", t)
            lok, isi, jam = (m.group(1), m.group(2), m.group(3)) if m else (t.rstrip("."), "", None)
            L.append(f"{ik} *{lok}*")
            if isi: L.append(isi[0].upper() + isi[1:])
            if jam:
                j = jam.replace("jam ", "")
                try: ji = jam_ikon[int(re.search(r"(\d\d)\.\d\d", j).group(1)) % 12]
                except Exception: ji = "🕒"
                L.append(f"{ji} {j.replace('-', ' - ') if ' - ' not in j else j}")
            un = re.search(r"Unit:? ([0-9, ]+)\.", d)
            if un: L.append(f"🚚 {un.group(1).strip()}")
            lg = re.search(r"Titik langganan WA Okt: ([^.]+)", d)
            if lg: L.append(f"📌 Titik langganan: {lg.group(1)}")
            if lok.startswith("Pintu BSR") and BSR:
                if BSR["med"]: L.append(f"⏳ Biasanya *{BSR['med']} mnt* di dalam (antre + muat)")
                L.append(f"🚦 Paling ramai *{BSR['puncak']} DT*, jam {', '.join(BSR['jam_puncak'][:2])}")
            L.append("")
        L += [garis, ""]
    L += [f"📋 *{'PLAN BESOK PAGI' if SORE else 'PLAN HARI INI'}*", ""]
    angka = "1⃣ 2⃣ 3⃣ 4⃣ 5⃣ 6⃣".split()
    for i, (tim, judul, isi) in enumerate(kartu[:6]):
        L += [f"{angka[i]} {judul} _({tim})_", ""]
    L += [garis, "", "📄 _Detail di PDF_"]
    return "\n".join(L)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tgl", required=True); ap.add_argument("--gps", nargs="*"); ap.add_argument("--rit", default=ht.P("data", "rit", "ritase_gps.csv"))
    ap.add_argument("--laporan"); ap.add_argument("--trigger", default=ht.P("docs", "data", "ringkasan.json")); ap.add_argument("--out", default=ht.P("laporan"))
    ap.add_argument("--hujan"); ap.add_argument("--sore", action="store_true"); ap.add_argument("--sampai", default="17")
    ap.add_argument("--wa", help="rekap_wa_<tgl>.csv dari laptop Nata (opsional)")
    ap.add_argument("--rapat", help="CSV tab GPS ALR RAPAT (GPS per menit), opsional")
    a = ap.parse_args()
    tgl = pd.Timestamp(a.tgl); mulai = tgl + pd.Timedelta(hours=6); akhir = mulai + pd.Timedelta(days=1)
    global JUDUL, SORE
    if a.sore:  # laporan sore: hari ini 06.00 s/d jam --sampai (bawaan 17.00) + plan besok pagi
        SORE = True; JUDUL = "LAPORAN SORE JALAN ALR"; akhir = tgl + pd.Timedelta(hours=float(a.sampai))
    batas = ht.CFG.get("kelayakan", {}).get("rit_lambat_menit", 195)
    jalur = ht.baca_jalur()
    g = baca_gps(a.gps); g = g[(g.waktu >= mulai) & (g.waktu < akhir)]
    g = ht.proyeksi(g, jalur) if len(g) else g.assign(sta=[])
    rit = baca_rit(a.rit); rit = rit[(rit.b >= mulai) & (rit.b < akhir)]
    d, on, off = berhenti(g); ruas = ruas_speed(g)
    laporan = json.load(open(a.laporan)) if a.laporan and os.path.exists(a.laporan) else []
    trigger = []
    if a.trigger and os.path.exists(a.trigger):
        rk = json.load(open(a.trigger))
        if str(rk.get("data_dari", ""))[:10] == a.tgl: trigger = rk.get("trigger", [])
    global BSR, MULAI, WA
    MULAI = mulai
    WA = baca_wa(a.wa, mulai, akhir)
    rp = baca_rapat(a.rapat, mulai, akhir)
    BSR = ringkas_bsr(rp) if rp is not None else None
    global RAPAT_G
    RAPAT_G = ht.proyeksi(rp, jalur) if rp is not None else None
    ruas = ruas_speed(g)
    tem = temuan(g, d, on, off, ruas, rit, batas)
    hujan = baca_hujan(a.hujan, mulai, akhir); hj = analisa_hujan(hujan, g)
    if hj and RAPAT_G is not None and len(RAPAT_G):  # banding kecepatan hujan vs kering pakai GPS per menit (lebih rapat)
        r = RAPAT_G[(RAPAT_G.area == "") & (RAPAT_G.speed > 3) & (RAPAT_G.sta >= 0.5)].copy()
        r["mm"] = [float(hujan.at[j, sk]) if j in hujan.index else 0.0 for j, sk in zip(r.waktu.dt.floor("h"), r.sta.apply(seksi_sta))]
        b, k = r[r.mm >= 0.5], r[r.mm < 0.5]
        hj["v_hujan"] = float(b.speed.median()) if len(b) >= 60 else None
        hj["v_kering"] = float(k.speed.median()) if len(k) >= 60 else None
    if hj and hj["total"].max() >= 0.5:
        sl = (f"Saat hujan {hj['v_hujan']:.0f} km/jam vs kering {hj['v_kering']:.0f} km/jam." if hj.get("v_hujan") and hj.get("v_kering")
              else "Perkiraan model cuaca. Titik GPS saat hujan terlalu sedikit untuk banding kecepatan.")
        tem.insert(0, ("#2563eb", f"Hujan {hj['total'].max():.0f} mm, jam {rentang_jam(hj['jam'])}.", sl))
    os.makedirs(a.out, exist_ok=True)
    nama = f"Laporan_{'Sore' if SORE else 'Harian'}_ALR_{tgl.day:02d}{BULAN[tgl.month - 1]}{tgl.year}"
    pdfp = os.path.join(a.out, nama + ".pdf")
    with PdfPages(pdfp) as pdf:
        f_peta = halaman_peta(pdf, tgl, g, 1)
        f_ket = halaman_ringkasan(pdf, tgl, g, rit, tem, laporan, trigger, batas, mulai, akhir, hujan, hj)
        f_plan = halaman_plan(pdf, tgl, g, rit, tem, trigger, batas, hj, 3)
        f_brh = halaman_berhenti(pdf, tgl, on, off, 4)
        figs = [f_peta, f_ket, f_plan, f_brh]  # rit per unit (halaman_rit) tidak dipakai lagi (permintaan 25 Nov)
    for i, f in enumerate(figs, 1):
        f.savefig(os.path.join(a.out, f"{nama}_hal{i}.jpg"), dpi=130, pil_kwargs={"quality": 90})
    with open(os.path.join(a.out, nama + "_wa.txt"), "w", encoding="utf-8") as fw:
        fw.write(teks_wa(tgl, g, rit, tem, plan_kartu(g, rit, tem, trigger, batas, hj), batas, mulai, akhir))
    print(pdfp, f"{g.unit.nunique()} unit, {len(g)} titik, {len(rit)} rit, {len(tem)} temuan")
    for c, t, s in tem: print(" -", t, "|", s)


if __name__ == "__main__":
    main()
