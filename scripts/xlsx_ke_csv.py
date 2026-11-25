"""Ubah export xlsx sheet "data ban" jadi log.csv (tab LOG TRACKSOLID) + RITASE_GPS.csv (tab RITASE GPS).
GPS ALR RAPAT -> rapat.csv (GPS per menit, kolom diganti ke waktu,unit,lat,lon,speed,acc,titik_asli,area).
Pakai: python xlsx_ke_csv.py databan.xlsx folder_keluar"""
import sys, csv, os, openpyxl
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
wb = openpyxl.load_workbook(src, read_only=True, data_only=True)
for tab, nama in (("LOG TRACKSOLID", "log.csv"), ("RITASE GPS", "RITASE_GPS.csv"), ("GPS ALR RAPAT", "rapat.csv")):
    if tab not in wb.sheetnames: print(tab, "tidak ada, dilewati"); continue
    ws = wb[tab]
    with open(os.path.join(out, nama), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        for i, r in enumerate(ws.iter_rows(values_only=True)):
            if r is None or all(v is None for v in r): continue
            if nama == "rapat.csv":
                r = ("waktu", "unit", "lat", "lon", "speed", "acc", "titik_asli", "area") if i == 0 else tuple(r[:8]) + (None,) * (8 - len(r[:8]))
            w.writerow(["" if v is None else v for v in r])
    print(tab, "->", nama)
