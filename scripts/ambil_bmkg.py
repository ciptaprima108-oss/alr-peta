"""Prakiraan cuaca BMKG 3 hari (per 3 jam) untuk desa dekat jalan ALR -> docs/data/bmkg.json.

BMKG menolak permintaan langsung dari browser, jadi diambil di sini lalu dibaca docs/hujan3hari.js.
Kalau gagal, file lama dibiarkan dan proses lain tetap jalan (selalu exit 0).
Sumber: BMKG, https://data.bmkg.go.id/prakiraan-cuaca (wajib cantumkan BMKG di tampilan).
"""
import json, os, sys, urllib.request
from datetime import datetime, timedelta, timezone

DESA = "16.04.23.2002"      # Gunung Kembang, Merapi Timur, Lahat
URL = "https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=" + DESA
TUJUAN = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs", "data", "bmkg.json")


def main():
    try:
        r = urllib.request.Request(URL, headers={"User-Agent": "alr-peta/1.0", "Accept": "application/json"})
        with urllib.request.urlopen(r, timeout=30) as f:
            d = json.load(f)
        jam = [{"waktu": c["local_datetime"][:16], "teks": c["weather_desc"]} for h in d["data"][0]["cuaca"] for c in h]
        if not jam:
            raise ValueError("data kosong")
        hasil = {"sumber": "BMKG", "desa": d["lokasi"]["desa"],
                 "dibuat": datetime.now(timezone(timedelta(hours=7))).isoformat(timespec="minutes"), "jam": jam}
        with open(TUJUAN, "w", encoding="utf-8") as f:
            json.dump(hasil, f, ensure_ascii=False)
        print("BMKG:", hasil["desa"], len(jam), "jam")
    except Exception as e:
        print("BMKG gagal, pakai data lama:", e, file=sys.stderr)


if __name__ == "__main__":
    main()
