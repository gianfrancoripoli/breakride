"""BreakRide diagram-as-code generator.

Run:  python make_diagrams.py
Writes five SVG files next to this script:
  dfd-context.svg, dfd-level0.svg, dfd-level1-4-seat-request.svg,
  dfd-level1-5-cancellations.svg, bpm-ride-to-settlement.svg

DFD notation: Gane & Sarson. BPM notation: BPMN (swimlanes, exclusive gateway,
boundary event for the exception path).
Store names must match the localStorage keys used in the app code.
"""
import html
import os
import textwrap

HERE = os.path.dirname(os.path.abspath(__file__))

FONT = "Segoe UI, Helvetica, Arial, sans-serif"
INK, MUTED, LINE = "#1f2937", "#6b7280", "#374151"
ENT_FILL, ENT_STROKE, ENT_SHADOW = "#fef3c7", "#92400e", "#d6b77a"
PROC_FILL, PROC_STROKE = "#dbeafe", "#1e40af"
STORE_FILL, STORE_STROKE = "#dcfce7", "#166534"
MANUAL_FILL, MANUAL_STROKE = "#ffffff", "#6b7280"


def esc(s):
    return html.escape(s, quote=True)


class SVG:
    def __init__(self):
        self.back, self.parts = [], []

    def add(self, s, back=False):
        (self.back if back else self.parts).append(s)

    def text(self, x, y, s, size=12, anchor="middle", weight="normal",
             fill=INK, halo=False, mono=False, italic=False):
        fam = "Consolas, Menlo, monospace" if mono else FONT
        extra = ' paint-order="stroke" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"' if halo else ""
        style = ' font-style="italic"' if italic else ""
        self.add(f'<text x="{x:.1f}" y="{y:.1f}" font-family="{fam}" font-size="{size}" '
                 f'text-anchor="{anchor}" font-weight="{weight}" fill="{fill}"{style}{extra}>{esc(s)}</text>')

    def line(self, pts, arrow=True, dash=None, color=LINE, width=1.4):
        d = "M " + " L ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
        mk = ' marker-end="url(#arrow)"' if arrow else ""
        da = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{width}"{da}{mk}/>')

    def render(self, path, w, h):
        head = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
                '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9.5" refY="5" markerWidth="9" '
                'markerHeight="9" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#374151"/>'
                '</marker></defs>'
                f'<rect width="{w}" height="{h}" fill="#ffffff"/>')
        with open(path, "w", encoding="utf-8") as f:
            f.write(head + "".join(self.back) + "".join(self.parts) + "</svg>")
        print("wrote", os.path.basename(path))


# ---------------------------------------------------------------- DFD shapes

def draw_entity(svg, x, y, w, h, name, dup):
    svg.add(f'<rect x="{x+4}" y="{y+4}" width="{w}" height="{h}" fill="{ENT_SHADOW}"/>')
    svg.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{ENT_FILL}" stroke="{ENT_STROKE}" stroke-width="1.6"/>')
    if dup:
        svg.add(f'<line x1="{x+w-16}" y1="{y+h}" x2="{x+w}" y2="{y+h-16}" stroke="{ENT_STROKE}" stroke-width="1.6"/>')
    svg.text(x + w / 2, y + h / 2 + 5, name, size=14, weight="600")


def draw_store(svg, x, y, w, h, sid, key, dup):
    svg.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{STORE_FILL}"/>')
    svg.add(f'<path d="M {x+w},{y} H {x} V {y+h} H {x+w}" fill="none" stroke="{STORE_STROKE}" stroke-width="1.6"/>')
    svg.add(f'<line x1="{x+42}" y1="{y}" x2="{x+42}" y2="{y+h}" stroke="{STORE_STROKE}" stroke-width="1.6"/>')
    if dup:
        svg.add(f'<line x1="{x+9}" y1="{y}" x2="{x+9}" y2="{y+h}" stroke="{STORE_STROKE}" stroke-width="1.6"/>')
    svg.text(x + 26 if dup else x + 21, y + h / 2 + 5, sid, size=13, weight="700", fill=STORE_STROKE)
    svg.text(x + 54, y + h / 2 + 5, key, size=14, anchor="start", mono=True, weight="600")


def draw_process(svg, x, y, w, h, pid, name, brs):
    svg.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{PROC_FILL}" stroke="{PROC_STROKE}" stroke-width="1.8"/>')
    svg.add(f'<line x1="{x}" y1="{y+26}" x2="{x+w}" y2="{y+26}" stroke="{PROC_STROKE}" stroke-width="1.2"/>')
    svg.text(x + w / 2, y + 18, pid, size=13, weight="700", fill=PROC_STROKE)
    lines = textwrap.wrap(name, 22)
    body_top, body_bot = y + 26, y + h - (22 if brs else 0)
    cy = (body_top + body_bot) / 2
    for i, ln in enumerate(lines):
        svg.text(x + w / 2, cy + 5 + (i - (len(lines) - 1) / 2) * 17, ln, size=14, weight="600")
    if brs:
        svg.text(x + w / 2, y + h - 9, "Enforces " + ", ".join(brs), size=11, fill=PROC_STROKE, italic=True)


# ---------------------------------------------------------------- DFD layout

LANE = 24
ITEM_GAP = 14
COLS = dict(EX=30, EW=150, PX=420, PW=220, SX=870, SW=190)
WIDTH = 1090


def item_h(n):
    return max(50, LANE * n + 22)


def stack_h(items):
    return sum(item_h(len(it[-1])) for it in items) + ITEM_GAP * max(0, len(items) - 1)


def flow(svg, x1, x2, y, label):
    svg.line([(x1, y), (x2, y)])
    svg.text((x1 + x2) / 2, y - 5, label, size=11.5, halo=True)


def place(svg, items, side, y0, ph, seen):
    c = COLS
    col_x, col_w = (c["EX"], c["EW"]) if side == "L" else (c["SX"], c["SW"])
    y = y0 + (ph - stack_h(items)) / 2
    for it in items:
        flows = it[-1]
        h = item_h(len(flows))
        key = it[:-1]
        dup = key in seen
        seen.add(key)
        if it[0] == "E":
            draw_entity(svg, col_x, y, col_w, h, it[1], dup)
        else:
            draw_store(svg, col_x, y, col_w, h, it[1], it[2], dup)
        first = y + h / 2 - LANE * (len(flows) - 1) / 2
        for i, (label, d) in enumerate(flows):
            ly = first + LANE * i
            if side == "L":
                near, far = c["EX"] + c["EW"] + 4, c["PX"]      # item edge (past shadow), process edge
            else:
                near, far = c["SX"], c["PX"] + c["PW"]
            # d == "in": data flows from item into the process
            if d == "in":
                flow(svg, near, far, ly, label)
            else:
                flow(svg, far, near, ly, label)
        y += h + ITEM_GAP


def build_dfd(fname, title, subtitle, rows, links=(), boundary=None, gap=40):
    svg, seen = SVG(), set()
    c = COLS
    svg.text(30, 36, title, size=21, anchor="start", weight="700")
    svg.text(30, 58, subtitle, size=12.5, anchor="start", fill=MUTED)
    y = 96 if boundary else 84
    tops, bots = [], []
    for r in rows:
        ph = max(stack_h(r["left"]), stack_h(r["right"]), r.get("min_h", 90))
        draw_process(svg, c["PX"], y, c["PW"], ph, r["id"], r["name"], r.get("brs", []))
        place(svg, r["left"], "L", y, ph, seen)
        place(svg, r["right"], "R", y, ph, seen)
        tops.append(y)
        bots.append(y + ph)
        y += ph + gap
    cx = c["PX"] + c["PW"] / 2
    for i, j, label in links:
        svg.line([(cx, bots[i]), (cx, tops[j])])
        svg.text(cx + 8, (bots[i] + tops[j]) / 2 + 4, label, size=11.5, anchor="start", halo=True)
    if boundary:
        bx, bw = c["PX"] - 24, c["PW"] + 48
        by, bh = tops[0] - 34, bots[-1] - tops[0] + 50
        svg.add(f'<rect x="{bx}" y="{by}" width="{bw}" height="{bh}" rx="16" fill="#f8fafc" '
                f'stroke="{PROC_STROKE}" stroke-width="1.4" stroke-dasharray="7 5"/>', back=True)
        svg.text(bx + bw / 2, by + 20, boundary, size=12.5, weight="700", fill=PROC_STROKE)
    y += 4
    legend(svg, y)
    svg.render(os.path.join(HERE, fname), WIDTH, y + 62)


def legend(svg, y):
    svg.add(f'<line x1="30" y1="{y-10}" x2="{WIDTH-30}" y2="{y-10}" stroke="#e5e7eb"/>')
    draw_entity(svg, 30, y + 4, 28, 20, "", False)
    svg.text(66, y + 19, "External entity", size=11.5, anchor="start")
    svg.add(f'<rect x="170" y="{y+4}" width="28" height="20" rx="5" fill="{PROC_FILL}" stroke="{PROC_STROKE}" stroke-width="1.4"/>')
    svg.text(206, y + 19, "Process", size=11.5, anchor="start")
    svg.add(f'<path d="M 300,{y+4} H 274 V {y+24} H 300" fill="{STORE_FILL}" stroke="{STORE_STROKE}" stroke-width="1.4"/>')
    svg.text(308, y + 19, "Data store (name = localStorage key)", size=11.5, anchor="start")
    svg.line([(530, y + 14), (570, y + 14)])
    svg.text(578, y + 19, "Data flow", size=11.5, anchor="start")
    svg.text(30, y + 46, "Gane & Sarson notation. To avoid crossing lines, entities and stores appear more than once; "
             "repeats are marked with a corner slash (entity) or an extra bar (store). Diagram-as-code: make_diagrams.py.",
             size=11, anchor="start", fill=MUTED)


E = lambda name, flows: ("E", name, flows)
S = lambda sid, key, flows: ("S", sid, key, flows)

D1 = lambda flows: S("D1", "members", flows)
D2 = lambda flows: S("D2", "rides", flows)
D3 = lambda flows: S("D3", "bookings", flows)
D4 = lambda flows: S("D4", "breaks", flows)


def context():
    rows = [dict(
        id="0", name="BreakRide Carpool System", min_h=90,
        left=[
            E("Driver", [("ride offer", "in"), ("cost share estimate", "out"), ("booking decision", "in"),
                         ("seat request list", "out"), ("cancellation notice", "in"),
                         ("departure confirmation", "in"), ("settlement summary", "out")]),
            E("Coordinator", [("break settings", "in"), ("report request", "in"), ("break report", "out")]),
        ],
        right=[
            E("Rider", [("search criteria", "in"), ("matching ride list", "out"), ("cost share estimate", "out"),
                        ("seat request", "in"), ("booking status", "out"), ("cancellation notice", "in")]),
        ])]
    build_dfd("dfd-context.svg", "Context Diagram: BreakRide",
              "One process for the whole system, every external entity, and every data flow that crosses the "
              "system boundary. No data stores.", rows)


def level0():
    rows = [
        dict(id="1.0", name="Maintain Break Settings", brs=["BR-06"],
             left=[E("Coordinator", [("break settings", "in")])],
             right=[D4([("break record", "out")])]),
        dict(id="2.0", name="Post Ride", brs=["BR-01", "BR-06", "BR-07"],
             left=[E("Driver", [("ride offer", "in"), ("cost share estimate", "out")])],
             right=[D1([("member standing", "in")]), D4([("break info", "in")]), D2([("ride record", "out")])]),
        dict(id="3.0", name="Search Rides and Estimate Share", brs=["BR-02"],
             left=[E("Rider", [("search criteria", "in"), ("matching ride list", "out"),
                               ("cost share estimate", "out")])],
             right=[D2([("open rides", "in")]), D4([("fuel price", "in")])]),
        dict(id="4.0", name="Process Seat Request", brs=["BR-01", "BR-03", "BR-04", "BR-05"],
             left=[E("Rider", [("seat request", "in"), ("booking status", "out")]),
                   E("Driver", [("booking decision", "in"), ("seat request list", "out")])],
             right=[D1([("member standing", "in")]),
                    D2([("ride details", "in"), ("seat count update", "out")]),
                    D3([("active bookings", "in"), ("booking record", "out")])]),
        dict(id="5.0", name="Handle Cancellations", brs=["BR-05"],
             left=[E("Rider", [("cancellation notice", "in"), ("booking status", "out")]),
                   E("Driver", [("cancellation notice", "in")])],
             right=[D1([("member strikes", "in"), ("strike update", "out")]),
                    D2([("ride details", "in"), ("ride status update", "out")]),
                    D3([("affected bookings", "in"), ("cancelled bookings", "out")])]),
        dict(id="6.0", name="Settle Departed Ride", brs=["BR-02"],
             left=[E("Driver", [("departure confirmation", "in"), ("settlement summary", "out")])],
             right=[D2([("ride details", "in"), ("departed status", "out")]),
                    D3([("confirmed bookings", "in"), ("final shares", "out")]),
                    D4([("fuel price", "in")])]),
        dict(id="7.0", name="Produce Break Report",
             left=[E("Coordinator", [("report request", "in"), ("break report", "out")])],
             right=[D1([("member strikes", "in")]), D2([("ride data", "in")]), D3([("booking data", "in")])]),
    ]
    build_dfd("dfd-level0.svg", "Level-0 DFD: BreakRide",
              "Seven numbered processes, four data stores. Balances with the context diagram: "
              "every boundary flow appears here with the same name.", rows)


def level1_seat_request():
    rows = [
        dict(id="4.1", name="Check Member Standing", brs=["BR-05"],
             left=[E("Rider", [("seat request", "in"), ("booking status", "out")])],
             right=[D1([("member standing", "in")])]),
        dict(id="4.2", name="Check Booking Window and Limit", brs=["BR-01", "BR-03", "BR-04"],
             left=[E("Rider", [("booking status", "out")])],
             right=[D2([("ride details", "in")]), D3([("active bookings", "in")])]),
        dict(id="4.3", name="Record Seat Request",
             left=[E("Driver", [("seat request list", "out")])],
             right=[D3([("booking record", "out")])]),
        dict(id="4.4", name="Record Driver Decision",
             left=[E("Driver", [("booking decision", "in")])],
             right=[D3([("active bookings", "in"), ("booking record", "out")])]),
        dict(id="4.5", name="Update Seats and Ride Status", brs=["BR-01"],
             left=[E("Rider", [("booking status", "out")])],
             right=[D2([("ride details", "in"), ("seat count update", "out")])]),
    ]
    links = [(0, 1, "eligible request"), (1, 2, "valid request"), (3, 4, "decision result")]
    build_dfd("dfd-level1-4-seat-request.svg", "Level-1 DFD: 4.0 Process Seat Request",
              "Exploded because 4.0 enforces the most business rules (BR-01, BR-03, BR-04, BR-05). "
              "Balances with 4.0 on the Level-0 diagram.",
              rows, links=links, boundary="4.0 Process Seat Request", gap=52)


def level1_cancellations():
    rows = [
        dict(id="5.1", name="Identify Cancellation Type",
             left=[E("Rider", [("cancellation notice", "in")]), E("Driver", [("cancellation notice", "in")])],
             right=[D2([("ride details", "in")]), D3([("affected bookings", "in")])]),
        dict(id="5.2", name="Apply Late-Cancel Strike", brs=["BR-05"],
             left=[],
             right=[D1([("member strikes", "in"), ("strike update", "out")])]),
        dict(id="5.3", name="Release Seats and Update Bookings",
             left=[E("Rider", [("booking status", "out")])],
             right=[D2([("ride status update", "out")]), D3([("cancelled bookings", "out")])]),
    ]
    links = [(0, 1, "cancellation details"), (1, 2, "checked cancellation")]
    build_dfd("dfd-level1-5-cancellations.svg", "Level-1 DFD: 5.0 Handle Cancellations",
              "Covers both a rider cancelling a seat and a driver cancelling a whole ride (the BPM exception path). "
              "Balances with 5.0 on the Level-0 diagram.",
              rows, links=links, boundary="5.0 Handle Cancellations", gap=52)


# ---------------------------------------------------------------- BPM

TW, TH = 140, 76


def task(svg, cx, cy, name, ref=None):
    x, y = cx - TW / 2, cy - TH / 2
    fill, stroke = (PROC_FILL, PROC_STROKE) if ref else (MANUAL_FILL, MANUAL_STROKE)
    svg.add(f'<rect x="{x}" y="{y}" width="{TW}" height="{TH}" rx="10" fill="{fill}" stroke="{stroke}" stroke-width="1.6"/>')
    lines = textwrap.wrap(name, 19)
    for i, ln in enumerate(lines):
        svg.text(cx, cy - 6 + 4 + (i - (len(lines) - 1) / 2) * 14, ln, size=12.5, weight="600")
    tag = f"SYSTEM-SUPPORTED · DFD {ref}" if ref else "MANUAL"
    svg.text(cx, y + TH - 7, tag, size=9.5, weight="700", fill=stroke)


def event(svg, cx, cy, kind, label_lines=()):
    if kind == "start":
        svg.add(f'<circle cx="{cx}" cy="{cy}" r="17" fill="#f0fdf4" stroke="#166534" stroke-width="1.8"/>')
    elif kind == "end":
        svg.add(f'<circle cx="{cx}" cy="{cy}" r="17" fill="#fef2f2" stroke="#991b1b" stroke-width="4"/>')
    elif kind == "boundary":
        svg.add(f'<circle cx="{cx}" cy="{cy}" r="13" fill="#fff7ed" stroke="#c2410c" stroke-width="1.6"/>')
        svg.add(f'<circle cx="{cx}" cy="{cy}" r="9.5" fill="none" stroke="#c2410c" stroke-width="1.2"/>')
        svg.add(f'<path d="M {cx-4},{cy-4} L {cx+4},{cy+4} M {cx+4},{cy-4} L {cx-4},{cy+4}" '
                f'stroke="#c2410c" stroke-width="2"/>')
    for i, ln in enumerate(label_lines):
        svg.text(cx, cy + 34 + i * 14, ln, size=11.5, fill=INK)


def gateway(svg, cx, cy, label):
    r = 26
    svg.add(f'<path d="M {cx},{cy-r} L {cx+r},{cy} L {cx},{cy+r} L {cx-r},{cy} Z" fill="#fefce8" '
            f'stroke="#a16207" stroke-width="1.8"/>')
    svg.add(f'<path d="M {cx-8},{cy-8} L {cx+8},{cy+8} M {cx+8},{cy-8} L {cx-8},{cy+8}" stroke="#a16207" stroke-width="2.4"/>')
    svg.text(cx, cy - r - 8, label, size=12, weight="700", fill="#a16207")


def bpm():
    W, H = 1770, 600
    svg = SVG()
    svg.text(30, 34, "BPM: One Ride, From Posting to Settlement", size=21, anchor="start", weight="700")
    svg.text(30, 54, "BPMN swimlanes. Blue tasks are system-supported and map to a DFD process; white tasks are "
             "manual and stay outside the software on purpose.", size=12.5, anchor="start", fill=MUTED)
    # lanes
    x0, x1 = 20, W - 20
    lanes = [("Driver", 70, 330), ("Rider", 330, 510)]
    for name, top, bot in lanes:
        svg.add(f'<rect x="{x0}" y="{top}" width="{x1-x0}" height="{bot-top}" fill="#ffffff" stroke="#9ca3af" stroke-width="1.2"/>', back=True)
        svg.add(f'<rect x="{x0}" y="{top}" width="40" height="{bot-top}" fill="#f3f4f6" stroke="#9ca3af" stroke-width="1.2"/>', back=True)
        cy = (top + bot) / 2
        svg.add(f'<text x="{x0+25}" y="{cy}" font-family="{FONT}" font-size="15" font-weight="700" fill="{INK}" '
                f'text-anchor="middle" transform="rotate(-90 {x0+25} {cy})">{name}</text>')

    D, R, X = 140, 420, 270          # driver row y, rider row y, exception row y
    half = TH / 2
    # nodes
    event(svg, 110, D, "start", ["Driver decides to", "drive home for break"])
    task(svg, 250, D, "Post the ride", "2.0")
    task(svg, 420, R, "Search rides and compare cost shares", "3.0")
    task(svg, 590, R, "Request a seat", "4.0")
    task(svg, 760, D, "Review request and record decision", "4.0")
    gateway(svg, 900, D, "Rider accepted?")
    task(svg, 1050, D, "Agree on pickup spot and wait for departure")
    task(svg, 1220, D, "Drive the trip")
    task(svg, 1390, D, "Mark ride departed; final shares recorded", "6.0")
    task(svg, 1560, R, "Pay the driver back outside the system")
    event(svg, 1700, R, "end", ["Fuel cost shared,", "trip complete"])
    # exception path
    BX = 1050 + 46                   # boundary event sits on the bottom-right of task 5
    task(svg, BX, X, "Cancel ride (strike if under 24 h)", "5.0")
    event(svg, 1250, X, "end", ["Ride cancelled; riders", "notified to search again"])
    event(svg, BX, D + half, "boundary")

    # sequence flows
    svg.line([(127, D), (250 - TW / 2, D)])
    svg.line([(250, D + half), (250, R), (420 - TW / 2, R)])
    svg.line([(420 + TW / 2, R), (590 - TW / 2, R)])
    svg.line([(590 + TW / 2, R), (760, R), (760, D + half)])
    svg.line([(760 + TW / 2, D), (874, D)])
    svg.line([(926, D), (1050 - TW / 2, D)])
    svg.text(953, D - 7, "Yes", size=12, weight="700", fill="#166534", halo=True)
    svg.line([(900, D + 26), (900, 488), (420, 488), (420, R + half)])
    svg.text(908, D + 52, "No", size=12, weight="700", fill="#991b1b", anchor="start", halo=True)
    svg.text(660, 482, "Declined: rider searches again", size=11.5, halo=True)
    svg.line([(1050 + TW / 2, D), (1220 - TW / 2, D)])
    svg.line([(1220 + TW / 2, D), (1390 - TW / 2, D)])
    svg.line([(1390, D + half), (1390, R), (1560 - TW / 2, R)])
    svg.line([(1560 + TW / 2, R), (1683, R)])
    # exception flows
    svg.line([(BX, D + half + 13), (BX, X - half)], color="#c2410c")
    svg.text(BX + 12, D + half + 36, "Exception: driver cancels before departure", size=11.5,
             anchor="start", fill="#c2410c", weight="600", halo=True)
    svg.line([(BX + TW / 2, X), (1233, X)], color="#c2410c")

    # legend
    ly = 538
    svg.add(f'<rect x="30" y="{ly}" width="36" height="22" rx="5" fill="{PROC_FILL}" stroke="{PROC_STROKE}" stroke-width="1.4"/>')
    svg.text(74, ly + 15, "System-supported task (maps to the DFD process shown)", size=11.5, anchor="start")
    svg.add(f'<rect x="420" y="{ly}" width="36" height="22" rx="5" fill="#fff" stroke="{MANUAL_STROKE}" stroke-width="1.4"/>')
    svg.text(464, ly + 15, "Manual task", size=11.5, anchor="start")
    svg.add(f'<path d="M 585,{ly} L 596,{ly+11} L 585,{ly+22} L 574,{ly+11} Z" fill="#fefce8" stroke="#a16207" stroke-width="1.4"/>')
    svg.text(604, ly + 15, "Exclusive gateway (decision)", size=11.5, anchor="start")
    svg.add(f'<circle cx="810" cy="{ly+11}" r="10" fill="#fff7ed" stroke="#c2410c" stroke-width="1.4"/>')
    svg.text(826, ly + 15, "Boundary event (exception path)", size=11.5, anchor="start")
    svg.add(f'<circle cx="1050" cy="{ly+11}" r="10" fill="#f0fdf4" stroke="#166534" stroke-width="1.6"/>')
    svg.text(1066, ly + 15, "Start", size=11.5, anchor="start")
    svg.add(f'<circle cx="1130" cy="{ly+11}" r="10" fill="#fef2f2" stroke="#991b1b" stroke-width="3.4"/>')
    svg.text(1146, ly + 15, "End", size=11.5, anchor="start")
    svg.text(30, ly + 48, "Payment (task 8) stays manual by design: the prototype records who owes what but never "
             "processes money (constraint C-02). Diagram-as-code: make_diagrams.py.", size=11, anchor="start", fill=MUTED)
    svg.render(os.path.join(HERE, "bpm-ride-to-settlement.svg"), W, H)


if __name__ == "__main__":
    context()
    level0()
    level1_seat_request()
    level1_cancellations()
    bpm()
