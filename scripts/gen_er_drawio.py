"""Generate a draw.io ER diagram of the GAP database from the live schema.

Usage (from the repo root):
    python scripts/gen_er_drawio.py
    python scripts/gen_er_drawio.py --db gap_dev1163 --user root --out SQL/diagram/gap_dev1163-er.drawio

Reads information_schema through the mysql client, so the DB must be running.
Solid lines are foreign keys declared in the DB; dashed lines are relations
inferred from column names (the `inferred` list below). When a table is added,
put it in one of the `groups`, or the script stops and names it.
"""
import argparse, datetime, html, os, subprocess, sys
from collections import OrderedDict

ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
ap.add_argument("--db", default="gap_dev1163")
ap.add_argument("--user", default="root")
ap.add_argument("--password", default=os.environ.get("MYSQL_PWD", ""),
                help="defaults to the MYSQL_PWD environment variable")
ap.add_argument("--host", default="127.0.0.1")
ap.add_argument("--port", default="3306")
ap.add_argument("--mysql", default=r"C:\laragon\bin\mysql\mariadb-10.4.32-winx64\bin\mysql.exe",
                help="path to the mysql client")
ap.add_argument("--out", default=None, help="default: SQL/diagram/<db>-er.drawio")
args = ap.parse_args()
out_path = args.out or os.path.join(os.path.dirname(__file__), "..", "SQL", "diagram", f"{args.db}-er.drawio")


def query(sql):
    env = dict(os.environ, MYSQL_PWD=args.password)
    res = subprocess.run(
        [args.mysql, "-h", args.host, "-P", args.port, "-u", args.user, "-N", "-B",
         "--default-character-set=utf8mb4", "-e", sql],
        capture_output=True, text=True, encoding="utf-8", env=env)
    if res.returncode:
        sys.exit(f"mysql failed: {res.stderr.strip()}")
    return [line.split("\t") for line in res.stdout.splitlines() if line]


tables = OrderedDict()
for t, c, typ, key, nullable in query(
        "SELECT table_name, column_name, column_type, column_key, is_nullable "
        f"FROM information_schema.columns WHERE table_schema='{args.db}' "
        "ORDER BY table_name, ordinal_position"):
    tables.setdefault(t, []).append((c, typ, key, nullable))
if not tables:
    sys.exit(f"no tables found in database {args.db}")

declared = [tuple(r) for r in query(
    "SELECT table_name, column_name, referenced_table_name, referenced_column_name "
    f"FROM information_schema.key_column_usage WHERE table_schema='{args.db}' "
    "AND referenced_table_name IS NOT NULL")]

# Relationships inferred from column names (no FK constraint in the DB).
inferred = [
    ("acc_farmer", "id_table_doctor", "acc_doctor", "id_table_doctor"),
    ("housefarm", "uid_line", "acc_farmer", "uid_line"),
    ("message_user", "uid_line_farmer", "acc_farmer", "uid_line"),
    ("notify_doctor", "id_table_farmer", "acc_farmer", "id_table"),
    ("because_delete", "id_table_doctor", "acc_doctor", "id_table_doctor"),
    ("because_delete", "id_admin", "admin", "id"),
    ("because_status", "id_table_doctor", "acc_doctor", "id_table_doctor"),
    ("because_status", "id_admin", "admin", "id"),
    ("formplant", "id_farm_house", "housefarm", "id_farm_house"),
    ("formchemical", "id_plant", "formplant", "id"),
    ("formchemical", "pest_id", "pests", "pest_id"),
    ("formfertilizer", "id_plant", "formplant", "id"),
    ("ecph", "id_formplant", "formplant", "id"),
    ("editform", "id_form", "formplant", "id"),
    ("editform", "id_doctor_edit", "acc_doctor", "id_table_doctor"),
    ("editform", "id_admin", "admin", "id"),
    ("detailedit", "id_edit", "editform", "id_edit"),
    ("record_edit", "id_report_detail", "report_detail", "id"),
    ("pest_chemical", "pest_id", "pests", "pest_id"),
    ("pest_chemical", "plant_id", "plant_list", "id"),
    ("schedules", "plant_id", "plant_list", "id"),
    ("schedules", "station_id", "station_list", "id_station"),
    ("schedules_history", "greenhouse_id", "housefarm", "id_farm_house"),
    ("schedule_tracking", "schedule_id", "schedules", "id"),
    ("schedule_tracking", "formplant_id", "formplant", "id"),
    ("schedule_tracking", "formfertilizer_id", "formfertilizer", "id"),
    ("schedule_tracking", "formchemical_id", "formchemical", "id"),
    ("weather_greenhouse", "device_id", "sensor_weather_greenhouse", "device_id"),
    ("weather_station", "device_id", "sensor_weather_station", "device_id"),
    ("pump_log", "device_id", "sensor_pump_greenhouse", "device_id"),
    ("pump_schedule", "device_id", "sensor_pump_greenhouse", "device_id"),
]
for t in ("check_form_detail", "check_plant_detail", "report_detail", "success_detail"):
    inferred += [
        (t, "id_plant", "formplant", "id"),
        (t, "id_table_doctor", "acc_doctor", "id_table_doctor"),
        (t, "id_admin", "admin", "id"),
    ]

groups = [
    ("บัญชีผู้ใช้และการเข้าระบบ (Accounts & Auth)", "#dae8fc", "#6c8ebf",
     ["admin", "acc_doctor", "acc_farmer", "account_type", "user_access_logs", "sessions", "statistic"]),
    ("โรงเรือนและแปลงปลูก (Farm & Plots)", "#d5e8d4", "#82b366",
     ["housefarm", "formplant", "formchemical", "formfertilizer", "ecph"]),
    ("ตรวจแปลง รายงาน และการแก้ไข (Inspection & Reports)", "#fff2cc", "#d6b656",
     ["check_form_detail", "check_plant_detail", "report_detail", "success_detail", "record_edit",
      "editform", "detailedit", "because_delete", "because_status"]),
    ("ข้อมูลหลัก (Master data)", "#e1d5e7", "#9673a6",
     ["plant_list", "varieties", "pests", "pest_chemical", "chemical_list", "fertilizer_list", "source_list"]),
    ("ตารางงาน/แจ้งเตือนการดูแล (Schedules)", "#f8cecc", "#b85450",
     ["schedules", "schedules_detail_disease", "schedules_detail_fertilizer", "schedules_history", "schedule_tracking"]),
    ("IoT: สถานีอากาศ เซนเซอร์ และปั๊ม", "#d0f0f0", "#3d9a9a",
     ["station_list", "sensor_weather_station", "weather_station", "sensor_weather_greenhouse",
      "weather_greenhouse", "sensor_pump_greenhouse", "pump_log", "pump_schedule"]),
    ("แจ้งเตือนและ log (Notifications & Logs)", "#f5f5f5", "#666666",
     ["notify_doctor", "notify_type", "message_user", "log_admin", "log_data", "log_group", "schema_migrations"]),
]

grouped = [t for g in groups for t in g[3]]
missing = [t for t in tables if t not in grouped]
extra = [t for t in grouped if t not in tables]
if missing or extra:
    sys.exit(f"group mismatch: missing={missing} extra={extra}")

rels = [(r, True) for r in declared] + [(r, False) for r in inferred]
for (t, c, rt, rc), _ in rels:
    for tt, cc in ((t, c), (rt, rc)):
        if not any(col[0] == cc for col in tables.get(tt, [])):
            sys.exit(f"bad relation column {tt}.{cc}")
fk_cols = {(t, c) for (t, c, _, _), _ in rels}

W, HEAD, ROW, GAP, PAD, GHEAD = 270, 30, 22, 40, 30, 40
cells = []
ids = {}

def esc(s):
    return html.escape(s, quote=True)

def table_height(t):
    return HEAD + ROW * len(tables[t])

# Lay groups out in rows; each group places its tables in columns (shortest column first).
NCOLS = {0: 3, 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3}
layout = []
for gi, (name, fill, stroke, tlist) in enumerate(groups):
    ncol = NCOLS[gi]
    colh = [0] * ncol
    pos = {}
    for t in tlist:
        k = colh.index(min(colh))
        pos[t] = (k, colh[k])
        colh[k] += table_height(t) + GAP
    gw = PAD * 2 + ncol * W + (ncol - 1) * GAP
    gh = GHEAD + PAD + max(colh) - GAP + PAD
    layout.append((gw, gh, pos))

MAXW = 3400
x = y = 0
rowh = 0
gpos = []
for gw, gh, _ in layout:
    if x and x + gw > MAXW:
        x, y, rowh = 0, y + rowh + 120, 0
    gpos.append((x, y))
    x += gw + 120
    rowh = max(rowh, gh)

for gi, (name, fill, stroke, tlist) in enumerate(groups):
    gw, gh, pos = layout[gi]
    gx, gy = gpos[gi]
    gid = f"g{gi}"
    cells.append(
        f'<mxCell id="{gid}" value="{esc(name)}" style="rounded=1;arcSize=2;whiteSpace=wrap;html=1;'
        f'fillColor={fill};strokeColor={stroke};opacity=45;verticalAlign=top;align=left;spacingLeft=14;'
        f'spacingTop=6;fontSize=18;fontStyle=1;container=0;" vertex="1" parent="1">'
        f'<mxGeometry x="{gx}" y="{gy}" width="{gw}" height="{gh}" as="geometry"/></mxCell>')
    for t in tlist:
        k, oy = pos[t]
        tx = gx + PAD + k * (W + GAP)
        ty = gy + GHEAD + PAD + oy
        tid = f"t_{t}"
        cells.append(
            f'<mxCell id="{tid}" value="{esc(t)}" style="swimlane;fontStyle=1;childLayout=stackLayout;horizontal=1;'
            f'startSize={HEAD};horizontalStack=0;resizeParent=1;resizeParentMax=0;resizeLast=0;collapsible=1;'
            f'marginBottom=0;html=1;fillColor={fill};strokeColor={stroke};swimlaneFillColor=#ffffff;fontSize=13;" '
            f'vertex="1" parent="1"><mxGeometry x="{tx}" y="{ty}" width="{W}" height="{table_height(t)}" as="geometry"/></mxCell>')
        for i, (c, typ, key, nullable) in enumerate(tables[t]):
            cid = f"c_{t}__{c}"
            ids[(t, c)] = cid
            tags = []
            if key == "PRI":
                tags.append("PK")
            if (t, c) in fk_cols:
                tags.append("FK")
            if key == "UNI":
                tags.append("UQ")
            tag = ",".join(tags)
            label = f"{tag:<6}{c}"
            null = "" if nullable == "NO" else "  NULL"
            value = (f"<b>{esc(label)}</b>" if key == "PRI" else esc(label))
            value += f'&nbsp;&nbsp;<span style="color:#888888">{esc(typ)}{null}</span>'
            # html=1 labels need the markup escaped once more inside the XML attribute
            cells.append(
                f'<mxCell id="{cid}" value="{esc(value)}" style="text;html=1;strokeColor=none;fillColor=none;'
                f'align=left;verticalAlign=middle;spacingLeft=6;spacingRight=6;overflow=hidden;rotatable=0;'
                f'points=[[0,0.5],[1,0.5]];portConstraint=eastwest;fontFamily=Consolas;fontSize=11;'
                f'{"fontColor=#1a5fb4;" if "FK" in tags and "PK" not in tags else ""}" vertex="1" parent="{tid}">'
                f'<mxGeometry y="{HEAD + i * ROW}" width="{W}" height="{ROW}" as="geometry"/></mxCell>')

for n, ((t, c, rt, rc), is_decl) in enumerate(rels):
    dash = "" if is_decl else "dashed=1;dashPattern=6 4;"
    color = "#333333" if is_decl else "#7a7a7a"
    cells.append(
        f'<mxCell id="e{n}" style="edgeStyle=entityRelationEdgeStyle;html=1;endArrow=ERmandOne;startArrow=ERmany;'
        f'endFill=0;startFill=0;strokeColor={color};strokeWidth=1.2;{dash}" edge="1" parent="1" '
        f'source="{ids[(t, c)]}" target="{ids[(rt, rc)]}"><mxGeometry relative="1" as="geometry"/></mxCell>')

# Legend
lx, ly = 0, max(gy + layout[i][1] for i, (gx, gy) in enumerate(gpos)) + 80
legend = ("<b>คำอธิบาย</b><br>"
          "เส้นทึบ = Foreign key ที่ประกาศไว้จริงในฐานข้อมูล<br>"
          "เส้นประ = ความสัมพันธ์ที่อนุมานจากชื่อคอลัมน์ (ไม่มี constraint)<br>"
          "PK = Primary key &nbsp; FK = อ้างอิงตารางอื่น &nbsp; UQ = Unique &nbsp; NULL = เว้นว่างได้<br>"
          "ปลายเส้น: กิ่ง (many) อยู่ฝั่งตารางลูก, ขีดคู่ (one) อยู่ฝั่งตารางแม่<br>"
          f"ที่มา: ฐานข้อมูล {esc(args.db)} ({len(tables)} ตาราง) วันที่ {datetime.date.today().isoformat()}")
cells.append(
    f'<mxCell id="legend" value="{esc(legend)}" style="rounded=1;whiteSpace=wrap;html=1;align=left;'
    f'verticalAlign=top;spacing=12;fillColor=#ffffff;strokeColor=#999999;fontSize=13;" vertex="1" parent="1">'
    f'<mxGeometry x="{lx}" y="{ly}" width="620" height="150" as="geometry"/></mxCell>')

xml = ('<mxfile host="app.diagrams.net"><diagram id="gap-er" name="GAP ER Diagram">'
       '<mxGraphModel grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" '
       'page="0" pageScale="1" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>'
       + "".join(cells) + "</root></mxGraphModel></diagram></mxfile>")
out_path = os.path.normpath(out_path)
os.makedirs(os.path.dirname(out_path), exist_ok=True)
open(out_path, "w", encoding="utf-8").write(xml)
print(f"{len(tables)} tables, {len(declared)} declared + {len(inferred)} inferred relations -> {out_path}")
