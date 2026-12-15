const $ = (s) => document.querySelector(s),
  icon = (n) => '<i data-lucide="' + n + '"></i>',
  b = (t, a, c = "") =>
    '<button class="' + c + '" onclick="' + a + '">' + t + "</button>",
  row = (a, c, k = "") => '<div class="row ' + k + '">' + a + c + "</div>",
  group = (t) => '<div class="group">' + t + "</div>",
  p = (t) => "<p>" + t + "</p>",
  h = (t) => "<h2>" + t + "</h2>",
  sub = (t) => "<h3>" + t + "</h3>",
  tag = (t) => '<span class="tag">' + t + "</span>",
  stat = (t, v) => row(t, "<b>" + v + "</b>", "stat"),
  esc = (t) =>
    t
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;"),
  num = (n) => String(n).padStart(2, "0"),
  clock = (m) =>
    (Math.floor(m / 60) % 12 || 12) +
    ":" +
    num(m % 60) +
    (m % 1440 >= 720 ? " PM" : " AM");
let names = [
    "Kim Lee",
    "Alex Lin",
    "Maya Patel",
    "Ray Chen",
    "Sam Park",
    "Jo Diaz",
  ],
  stations = ["A", "A", "B", "B", "C", "C"],
  pts = [
    [27, 61],
    [21, 55],
    [53, 45],
    [46, 46],
    [75, 30],
    [81, 23],
  ],
  rooms = Array.from({ length: 24 }, (_, i) => i + 1),
  station = (n) =>
    live?.beds[n]?.station || "ABC"[Math.floor((n - 1) / 8)],
  owner = (n) =>
    live
      ? (live.owner[n] ?? 0)
      : n === 6
        ? 0
        : n === 4
          ? 1
          : Math.floor((n - 1) / 4),
  vacant = (n) => (live ? !live.patients[n] : n > 22),
  roleOf = (i) => (live ? live.roles[i] : i === 3 ? "Float RN" : "RN"),
  roomName = (n) => "Room " + num(n),
  bedId = (n) => "5W-" + num(n),
  patientId = (n) => (live ? live.patients[n]?.id || "" : "P-0" + num(n)),
  acuity = (n) =>
    live
      ? live.patients[n]?.acuity || 0
      : [2, 3, 2, 4, 1, 3, 2, 2, 3, 2, 4, 2, 1, 3, 2, 3, 2, 2, 4, 1, 3, 2][n - 1],
  dialog = $("dialog");
// Shift data from the real pipeline (simulation -> twin + agents). null = the built-in sample shift.
let live = null;
const contacted = new Set(),
  resolved = new Set(),
  rank = { stat: 0, urgent: 1, routine: 2, low: 3 },
  kinds = {
    rapid_assessment: "Rapid assessment",
    answer_call_light: "Call light",
    give_med: "Medication due",
    bed_turnover: "Bed turnover",
    admit_prep: "Admission prep",
    discharge_prep: "Discharge prep",
    rebalance_assignment: "Rebalance assignment",
    fall_check: "Fall check",
    other: "Follow-up",
  },
  kindName = (t) => kinds[t.kind] || "Follow-up",
  bedNo = (id) => Number(String(id || "").match(/(\d+)$/)?.[1]) || 0,
  txt = (v) => esc(String(v ?? ""));
// Turns /api/shift (or /data/night.json) into what the screen needs. Returns null if the data is unusable.
function adapt(d) {
  let f = d && d.floor;
  if (
    !f ||
    !Array.isArray(f.beds) ||
    !Array.isArray(f.patients) ||
    !Array.isArray(f.nurses) ||
    !f.beds.length ||
    !f.nurses.length
  )
    return null;
  let beds = {},
    patients = {},
    owner = {},
    alerts = {},
    log = {},
    load = [],
    byId = {};
  for (let x of f.beds) {
    let n = bedNo(x && x.id);
    if (n >= 1 && n <= 24) beds[n] = x;
  }
  for (let x of f.patients) if (x && x.id) byId[x.id] = x;
  for (let n in beds) {
    let x = beds[n],
      pt = x.status === "occupied" && byId[x.patientId];
    if (pt && pt.status !== "discharged") patients[n] = pt;
  }
  let nurses = f.nurses.filter((x) => x && x.id),
    idx = Object.fromEntries(nurses.map((x, i) => [x.id, i])),
    tasks = (Array.isArray(d.tasks) ? d.tasks : []).filter(
      (t) => t && beds[bedNo(t.bedId)],
    ),
    give = (n, i) => {
      if (!(n in owner) && i != null) {
        owner[n] = i;
        load[i] = (load[i] || 0) + 1;
      }
    };
  // Assignments: the roster first, then whoever the agents send that bed's work to, then balance by station.
  nurses.forEach((x, i) =>
    (x.assignedBedIds || []).forEach((id) => beds[bedNo(id)] && give(bedNo(id), i)),
  );
  for (let t of tasks) give(bedNo(t.bedId), idx[t.assigneeId]);
  let rns = nurses
    .map((x, i) => i)
    .filter((i) => nurses[i].role === "bedside");
  if (!rns.length) rns = nurses.map((x, i) => i);
  for (let n of rooms)
    if (beds[n] && !(n in owner)) {
      let pool = rns.filter((i) => nurses[i].station === beds[n].station);
      give(
        n,
        (pool.length ? pool : rns).reduce((a, i) =>
          (load[i] || 0) < (load[a] || 0) ? i : a,
        ),
      );
    }
  for (let t of tasks) {
    let n = bedNo(t.bedId);
    (log[n] = log[n] || []).push(t);
    if (!(rank[t.priority] <= 1)) continue;
    let a = alerts[n];
    if (
      !a ||
      rank[t.priority] < rank[a.priority] ||
      (t.priority === a.priority && Number(t.t) >= Number(a.t))
    )
      alerts[n] = { ...t, count: (a ? a.count : 0) + 1 };
    else a.count++;
  }
  for (let n in log) log[n].sort((a, b) => b.t - a.t);
  let acuity = (n) => patients[n]?.acuity || 0,
    start = d.scenario === "day" ? 420 : 1140,
    spots = {
      A: [[27, 61], [21, 55], [33, 66], [15, 50]],
      B: [[53, 45], [46, 46], [59, 41], [40, 50]],
      C: [[75, 30], [81, 23], [69, 35], [87, 19]],
    },
    seen = { A: 0, B: 0, C: 0 },
    st = (x) => (spots[x.station] ? x.station : "B");
  return {
    beds,
    patients,
    owner,
    alerts,
    log,
    start,
    seed: d.seed,
    shift: start + Math.round(Number(f.t) || 0),
    // urgent first: stat before urgent, then sicker patients, then the newest alert
    order: Object.keys(alerts)
      .map(Number)
      .sort(
        (a, b) =>
          rank[alerts[a].priority] - rank[alerts[b].priority] ||
          acuity(b) - acuity(a) ||
          alerts[b].t - alerts[a].t,
      ),
    names: nurses.map((x) =>
      txt(
        String(x.alias || x.id).replace(/^(charge nurse|nurse|rn|tech)\s+/i, ""),
      ),
    ),
    roles: nurses.map((x) =>
      x.role === "charge" ? "Charge RN" : x.role === "tech" ? "Tech" : "RN",
    ),
    stations: nurses.map(st),
    pts: nurses.map((x) => spots[st(x)][seen[st(x)]++ % 4]),
    rn: rns,
  };
}
function attentionList() {
  return live && !day
    ? live.order.filter((n) => !resolved.has(n) && acts[n] !== "done" && Number(live.alerts[n].t) <= viewT() - live.start)
    : rooms.filter(issue);
}
function bedState(n) {
  let s = live?.beds[n]?.status;
  return s === "dirty" ? "Needs cleaning" : s === "blocked" ? "Blocked" : "Ready";
}
function patientInfo(n) {
  let pt = live.patients[n];
  return (
    sub("Occupied · " + txt(pt.alias)) +
    p(txt(pt.id) + " · " + txt(pt.age) + " y · " + txt(pt.diagnosis)) +
    stat("Acuity", txt(pt.acuity) + " of 5")
  );
}
async function getJSON(u) {
  let r = await fetch(u, { signal: AbortSignal.timeout?.(4000) });
  if (!r.ok) throw new Error(u + " " + r.status);
  return r.json();
}
async function loadShift() {
  for (let u of ["/api/shift?scenario=night", "/data/night.json"])
    try {
      let l = adapt(await getJSON(u));
      if (l) return l;
    } catch {}
  return null;
}
let page = "Floor",
  panel = "",
  layer = "All areas",
  zone = "",
  room = 0,
  nurse = 0,
  zoom = 1,
  question = "",
  answer = "",
  contact = false,
  booked = false,
  done = false,
  moved = -1,
  decline = false,
  ack = false,
  day = false,
  shift = 1240,
  mode = "sick",
  minute = 660,
  extra = false,
  start = 600,
  absent = 2,
  pair = "B and C",
  census = 22,
  hits = [],
  out = -1,
  tv = null,
  playing,
  toastTimer,
  acts = {},
  actionLog = [];
const sick = "What if two nurses call in sick tomorrow?",
  float = "What if we bring in a float nurse at 10 AM?",
  attention = "What needs my attention right now?",
  ed = "What if the ED sends 3 more at 11 PM?";
function toast(s) {
  $("#toast").textContent = s;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#toast").textContent = ""), 3000);
}
function modal(title, body) {
  dialog.innerHTML =
    row(h(title), b(icon("x"), "dialog.close()", "bare")) + "<br>" + body;
  dialog.showModal();
  lucide.createIcons();
}
function go(v) {
  clearInterval(playing);
  playing = null;
  page = v;
  panel = "";
  room = 0;
  zoom = 1;
  panX = panY = rotZ = tilt = 0;
  question = "";
  hits = [];
  tv = null;
  layer = "All areas";
  zone = "";
  if (v === "Predict") {
    mode = "ed";
    minute = 1380;
  }
  if (v === "Simulate") {
    mode = "sick";
    minute = 660;
    extra = true;
  }
  render();
}
// Live room camera tile (simulated feed: the room render, graded and slowly drifting like video)
function roomCam(n) {
  let sec = String(new Date().getSeconds()).padStart(2, "0"),
    t = clock(viewT()).replace(/ ?([AP]M)/, ":" + sec + " $1");
  return (
    '<figure class="roomcam' + (tv == null ? "" : " replay") + '"><div class="feed" style="animation-delay:-' + ((Date.now() / 1000) % 36).toFixed(2) + 's"></div><i class="scan"></i>' +
    '<figcaption><span><b class="rec" style="animation-delay:-' + ((Date.now() / 1000) % 1.4).toFixed(2) + 's"></b>CAM ' + num(n) + (tv == null ? " · LIVE" : " · REPLAY") + "</span><span>" + t + "</span></figcaption>" +
    '<i class="cb tl"></i><i class="cb tr"></i><i class="cb bl"></i><i class="cb br"></i></figure>'
  );
}
function view(a, n = 0) {
  question = "";
  hits = [];
  panel = a;
  room = a === "room" ? n : 0;
  if (a === "staff") nurse = n;
  zoom = 1;
  panX = panY = rotZ = tilt = 0;
  render();
}
const floorQs = () => [
  "Where is P-006?",
  "Who has 5W-12?",
  "What’s next for RN B?",
  "Uncovered beds",
  attention,
  sick,
];
// On the floor the ask box opens the chat column instead of a pop-over,
// so nothing on the floor gets covered.
function openChat() {
  panel = "answer";
  question = "";
  answer = "";
  render();
  $(".chatask input")?.focus();
}
function askBar() {
  let qs =
    page === "Simulate"
      ? [float, sick, ed]
      : room
        ? []
        : floorQs();
  return (
    '<form onsubmit="event.preventDefault();ask(this.q.value)">' +
    '<input name="q" autocomplete="off" aria-label="Ask Rensora"' +
    (onFloor() && !room && !chatting() ? ' onfocus="openChat()"' : "") +
    ' value="' +
    (chatting() ? "" : esc(question)) +
    '" placeholder="' +
    (chatting()
      ? "Ask a follow-up…"
      : page === "Simulate"
      ? "Ask another what-if…"
      : room
        ? "Ask about " + roomName(room) + "…"
        : "Ask the floor anything…") +
    '"><button aria-label="Ask">' +
    icon("arrow-right") +
    '</button>' + (qs.length ? '<div id="suggest">' : "<div hidden>") +
    qs
      .map(
        (q) =>
          '<button type="button" onpointerdown="event.preventDefault()" onclick="ask(this.innerText)">' +
          q +
          "</button>",
      )
      .join("") +
    "</div></form>"
  );
}
function pin(x, y, t, a, c = "", stem) {
  return (
    '<button style="--x:' +
    x +
    "%;--y:" +
    y +
    "%;" +
    (stem ? "--stem:" + stem + "px" : "") +
    '" class="pin ' +
    c +
    '" onclick="' +
    a +
    '">' +
    t +
    "</button>"
  );
}
function spot(x, y, c = "") {
  return (
    '<div class="spot ' + c + '" style="--x:' + x + "%;--y:" + y + '%"></div>'
  );
}
// Room slots on the illustrated floor, numbered left to right so each station is one block:
// Station A = rooms 1-8 (west), B = 9-16 (middle), C = 17-24 (east).
const SLOTS = [
  ...Array.from({ length: 12 }, (_, i) => [8 + i * 6.1, 64 - i * 4.5]),
  ...Array.from({ length: 10 }, (_, i) => [35 + i * 5.7, 79 - i * 4.3]),
  [16, 82],
  [81, 43],
].sort((a, b) => a[0] - b[0] || b[1] - a[1]);
function coords(n) {
  return SLOTS[n - 1] || SLOTS[0];
}
function map(content, r = false) {
  return (
    '<div class="map ' +
    (r ? "room" : "") +
    (!r && !room && (layer !== "All areas" || zone) ? " lay" + (layer !== "All areas" ? " lay-" + layer.split(" ").pop().toLowerCase() : "") : "") +
    '" style="transform:' + mapTransform() + ";--iz:" + Math.max(1 / (zoom * turnFit()), 0.55) + ";--rz:" + rotZ + "deg" +
    '">' +
    content +
    "</div>"
  );
}
function floor() {
  if (room && vacant(room))
    return map(
      spot(...coords(room), "ok") +
        pin(
          ...coords(room),
          roomName(room) + " · " + bedState(room),
          "historyLog(room)",
          "green",
        ),
    );
  if (room)
    return map(
      [
        [26, 52, "IV pump"],
        [56, 40, "Monitor"],
        [61, 76, "Bed " + num(room)],
      ]
        .map(([x, y, t]) => pin(x, y, t, "device('" + t + "')"))
        .join(""),
      true,
    );
  let html = rooms
    .map((n) => {
      let [x, y] = coords(n),
        on = hits.includes(n),
        pt = live?.patients[n],
        label =
          roomName(n) +
          (live
            ? pt
              ? " · " + txt(pt.alias) + " · acuity " + txt(pt.acuity)
              : " · Vacant"
            : "") +
          (on ? " · matches your question" : "");
      return (
        (on ? spot(x, y, "ask") : "") +
        '<button class="hit' +
        (on ? " match" : "") +
        '" title="' +
        label +
        '" aria-label="' +
        label +
        '" style="--x:' +
        x +
        "%;--y:" +
        y +
        "%\" onclick=\"view('room'," +
        n +
        ')">' +
        num(n) +
        "</button>"
      );
    })
    .join("");
  if (page === "Floor" && !["draft", "staff", "move"].includes(panel)) return map(html + picture());
  if (panel === "draft")
    return map(
      html +
        ["A", "B", "C"]
          .map((s, i) =>
            pair.includes(s)
              ? spot(30 + i * 23, 62 - i * 16) +
                pin(30 + i * 23, 62 - i * 16, s + " · −1 RN", "edit()", "warm")
              : "",
          )
          .join(""),
    );
  if (
    layer === "Staff" ||
    panel === "staff" ||
    panel === "move" ||
    page === "Team"
  )
    return map(
      html +
        names
          .map((name, i) => {
            let [x, y] = i === moved ? [71, 36] : pts[i];
            return pin(
              x,
              y,
              name.split(" ")[0],
              "view('staff'," + i + ")",
              i === moved || (i === nurse && panel === "staff") ? "green" : "",
              i % 2 ? 52 : 14,
            );
          })
          .join(""),
    );
  if (layer === "Equipment")
    return map(
      html +
        [
          [42, 56, "IV pump"],
          [70, 34, "Monitor"],
          [62, 65, "Supply cart"],
        ]
          .map(([x, y, t]) => pin(x, y, t, "device('" + t + "')"))
          .join(""),
    );
  if (layer === "All areas")
    html += [
      [30, 62],
      [55, 45],
      [76, 30],
    ]
      .map(([x, y], i) => pin(x, y, "Station " + "ABC"[i], "team(" + i + ")"))
      .join("");
  if (!day && moved >= 0)
    html += pin(
      69,
      40,
      names[moved].split(" ")[0] + " · C",
      "view('staff'," + moved + ")",
      "green",
      12,
    );
  if (live && !day)
    html += attentionList()
      .slice(0, 4)
      .map((n) => {
        let hot = live.alerts[n].priority === "stat";
        return (
          spot(...coords(n), hot ? "red" : "") +
          pin(
            ...coords(n),
            num(n) + " · " + issue(n),
            "view('room'," + n + ")",
            hot ? "hot" : "warm",
          )
        );
      })
      .join("");
  if (!live && !day && !done)
    html +=
      spot(...coords(6), "red") +
      pin(...coords(6), "06 · 45m overdue", "view('room',6)", "hot");
  if (!live && !day && !booked)
    html +=
      spot(...coords(9)) + pin(...coords(9), "09 · Transport", "view('room',9)", "warm");
  if (day)
    html += discharges
      .map(([n, t]) =>
        pin(
          ...coords(n),
          num(n) + " · " + t,
          "view('room'," + n + ")",
          t === "Ready" ? "green" : "warm",
          14,
        ),
      )
      .join("");
  return map(html);
}
function device(t) {
  modal(
    t,
    p(
      room
        ? roomName(room) + " · Station " + station(room)
        : "5 West · Equipment",
    ) +
      stat("Status", room ? "In use" : "Available") +
      stat("Last checked", clock(shift - 5)) +
      p("Synthetic equipment record"),
  );
}
const discharges = [
  [2, "Ready"],
  [6, "Transport"],
  [9, "Ride"],
  [14, "Pharmacy"],
  [17, "Ready"],
  [21, "Transport"],
];
function issue(n) {
  if (live && !day)
    return live.alerts[n] && !resolved.has(n) && acts[n] !== "done" ? kindName(live.alerts[n]) : "";
  let t = day
    ? discharges.find((d) => d[0] === n)?.[1] || ""
    : n === 6 && !done
      ? "Pain reassessment"
      : n === 9 && !booked
        ? "Transport not booked"
        : "";
  return acts[n] === "done" ? "" : t;
}
// Human review of agent suggestions. Names match the coming task_action event:
// action is one of approve, decline, done.
const past = { approve: "approved", decline: "declined", done: "marked done" };
function taskAction(n, action) {
  let title = issue(n);
  if (!title) return;
  acts[n] = action === "approve" ? "approved" : action === "decline" ? "declined" : "done";
  actionLog.unshift({
    type: "task_action",
    action,
    task_id: "5W-" + num(n),
    title,
    by: profile ? profile.persona : "Charge RN",
    at: clock(shift),
  });
  render();
  toast(title + " · " + roomName(n) + " " + past[action]);
}
function actionLogPanel() {
  return (
    '<section class="log" aria-labelledby="log-h"><h3 id="log-h">Action log</h3><ol aria-live="polite">' +
    (actionLog
      .map(
        (e) =>
          "<li><small>" +
          e.at +
          "</small> " +
          esc(e.by) +
          " " +
          past[e.action] +
          ": " +
          esc(e.title.toLowerCase()) +
          " " +
          e.task_id +
          "</li>",
      )
      .join("") || '<li class="empty">No actions yet. Approve or decline a suggestion to log it.</li>') +
    "</ol></section>"
  );
}
function task(n) {
  let title = issue(n);
  if (!title) return "";
  if (live && !day) {
    let a = live.alerts[n],
      o = owner(n),
      hot = a.priority === "stat",
      pt = live.patients[n];
    return (
      '<section><div class="label ' +
      (hot ? "redtext" : "amber") +
      '">' +
      roomName(n) +
      " · " +
      (hot ? "STAT" : "Urgent") +
      (a.count > 1 ? " · " + a.count + " alerts" : "") +
      "</div>" +
      row(
        sub(title),
        b(icon("arrow-up-right"), "view('room'," + n + ")", "bare"),
      ) +
      p(
        txt(a.reason) +
          "<br>" +
          (pt ? txt(pt.alias) + " · acuity " + txt(pt.acuity) + " · " : "") +
          clock(live.start + Number(a.t)) +
          " · " +
          names[o] +
          ", " +
          roleOf(o),
      ) +
      group(
        b(
          contacted.has(n) ? "View message" : "Contact " + names[o],
          "message(" + n + ")",
        ) + b("Task log", "historyLog(" + n + ")", "bare"),
      ) +
      review(n) +
      "</section>"
    );
  }
  return (
    '<section><div class="label ' +
    (n === 6 && !day ? "redtext" : "amber") +
    '">' +
    roomName(n) +
    " · " +
    (day ? "Discharge" : n === 6 ? "45 min overdue" : "Pending") +
    "</div>" +
    row(
      sub(title),
      b(icon("arrow-up-right"), "view('room'," + n + ")", "bare"),
    ) +
    p(
      day
        ? "Order signed at 11:00 AM"
        : n === 6
          ? "Due 7:55 PM · Kim Lee, RN"
          : "Discharge order signed at 8:20 PM",
    ) +
    group(
      day
        ? b("View order", "historyLog(" + n + ")")
        : n === 6
          ? b(contact ? "View message" : "Contact Kim", "message()") +
            b("Task log", "historyLog(6)", "bare")
          : b("Book transport", "book()") +
            b("Order log", "historyLog(9)", "bare"),
    ) +
    (day ? "" : review(n)) +
    "</section>"
  );
}
function review(n) {
  let s = acts[n],
    what = esc(issue(n) + " " + roomName(n));
  return s === "approved"
    ? '<div class="group review">' +
        tag("Approved") +
        '<button class="green" aria-label="Done: ' + what + '" onclick="taskAction(' + n + ",'done')\">" +
        icon("check-check") + "Done</button></div>"
    : s === "declined"
      ? '<div class="group review">' + tag("Declined") + "</div>"
      : '<div class="group review" role="group" aria-label="Review suggestion">' +
        '<button class="green" aria-label="Approve: ' + what + '" onclick="taskAction(' + n + ",'approve')\">" +
        "Approve</button>" +
        '<button class="bare" aria-label="Decline: ' + what + '" onclick="taskAction(' + n + ",'decline')\">" +
        "Not now</button></div>";
}
function book() {
  booked = true;
  render();
  toast("Demo transport booked · Room 09");
}
function message(n = 6) {
  if (live && !day) {
    let o = owner(n),
      a = live.alerts[n];
    return modal(
      names[o] + ", " + roleOf(o),
      p(roomName(n) + " · " + (a ? kindName(a) : "Follow-up")) +
        '<div class="note">Can you check on ' +
        roomName(n) +
        "?" +
        (a ? " " + txt(a.reason) + "." : "") +
        "</div><br>" +
        (contacted.has(n)
          ? p("Sent in simulation") +
            b(
              "Confirm completion",
              "resolved.add(" + n + ");dialog.close();render();toast('Marked done in demo')",
              "wide",
            )
          : b(
              "Send demo message",
              "contacted.add(" + n + ");dialog.close();render();toast('Demo message sent')",
              "green wide",
            )),
    );
  }
  modal(
    "Kim Lee, RN",
    p("Room 06 · Pain reassessment") +
      '<div class="note">Can you confirm the status of the reassessment due at 7:55 PM?</div><br>' +
      (contact
        ? p("Sent in simulation · 8:40 PM")
        : b(
            "Send demo message",
            "contact=true;dialog.close();render();toast('Demo message sent')",
            "green wide",
          )),
  );
}
function events(n) {
  return (
    live && !day
      ? [
          ...(resolved.has(n) ? [["Demo", "Marked done"]] : []),
          ...(contacted.has(n) ? [["Demo", names[owner(n)] + " contacted"]] : []),
          ...(live.log[n] || [])
            .slice(0, 6)
            .map((t) => [
              clock(live.start + Number(t.t)),
              kindName(t) + " · " + txt(t.reason),
            ]),
        ]
      : day
      ? issue(n)
        ? [["11:00 AM", "Discharge order signed"]]
        : []
      : n === 6
        ? [
            ...(done ? [["8:40 PM", "Completion confirmed"]] : []),
            ...(contact ? [["8:40 PM", "Kim contacted"]] : []),
            ["7:55 PM", "Reassessment due"],
            ["7:25 PM", "Reassessment scheduled"],
          ]
        : n === 9
          ? [
              ...(booked ? [["8:40 PM", "Transport booked"]] : []),
              ["8:20 PM", "Discharge order signed"],
            ]
          : []
  )
    .concat([
      [
        day ? "7:00 AM" : live ? clock(live.start) : "7:00 PM",
        names[owner(n)] + " assigned",
      ],
    ])
    .map(([t, v]) => stat("<small>" + t + "</small>", v))
    .join("");
}
function historyLog(n) {
  modal(roomName(n) + " · Activity", events(n));
}
function staff(i) {
  return b(
    "<span>" +
      names[i] +
      "<br><small>Station " +
      (moved === i ? "C" : stations[i]) +
      " · " +
      roleOf(i) +
      (out === i ? " · Called out" : "") +
      "</small></span>" +
      icon("chevron-right"),
    "view('staff'," + i + ")",
    "list full",
  );
}
function team(i) {
  modal(
    "Station " + "ABC"[i],
    names
      .map((_, j) =>
        (moved === j ? "C" : stations[j]) === "ABC"[i] ? staff(j) : "",
      )
      .join("") +
      p("Assigned rooms") +
      group(
        rooms
          .filter((n) => station(n) === "ABC"[i])
          .map((n) => b(num(n), "view('room'," + n + ")"))
          .join(""),
      ),
  );
}
function roster(i) {
  return rooms.filter((n) => owner(n) === i && !vacant(n));
}
function back(title) {
  return row(h(title), b(icon("x"), "go('Floor')", "bare"));
}
function move() {
  panel = "move";
  nurse = 3;
  render();
}
function approve() {
  moved = nurse;
  ack = false;
  panel = "staff";
  render();
  toast("Demo assignment sent to " + names[nurse]);
}
function sidebar() {
  if (panel === "draft")
    return (
      back("Ask Rensora") +
      tag("Simulation draft") +
      h("6 scheduled → " + (6 - absent) + " available") +
      p("Tomorrow’s day shift · 7 AM – 7 PM") +
      fields() +
      b("Compare shifts →", "compare()", "green wide") +
      p(
        "Both plans use the same arrivals and discharges. The live roster stays unchanged.",
      )
    );
  if (panel === "answer")
    return (
      back("Ask Rensora") +
      (question
        ? '<div class="chat"><div class="you">' + esc(question) + '</div><div class="rensora"><small>5 West · as of ' + clock(shift) + "</small>" +
          answer +
          "</div></div>"
        : '<div class="chat"><div class="try"><small>Try asking</small>' +
          floorQs().map((q) => '<button class="bare" onclick="ask(this.innerText)">' + q + "</button>").join("") +
          "</div></div>") +
      '<div class="chatask">' + askBar() + "</div>"
    );
  if (panel === "sources") return sourcesPanel();
  if (panel === "move")
    return (
      back("Staffing proposal") +
      tag("Station C · 9:10 PM") +
      h("2 ED admissions") +
      p(
        "Rooms 23 and 24 are ready. Move an RN to Station C to receive both arrivals.",
      ) +
      select(
        "Suggested nurse",
        names.map((v, i) => [i, v + " · Station " + stations[i]]),
        nurse,
        "nurse=+this.value;render()",
      ) +
      p(
        names[nurse] +
          " would move from Station " +
          stations[nurse] +
          " to Station C. Existing assignments stay in place.",
      ) +
      b("Approve move", "approve()", "green wide") +
      b("Decline", "decline=true;go('Floor')")
    );
  if (panel === "staff")
    return (
      back(names[nurse]) +
      tag(
        roleOf(nurse) +
          " · Station " +
          (moved === nurse ? "C" : stations[nurse]),
      ) +
      (moved === nurse
        ? '<div class="note">Move to Station C for two ED arrivals in rooms 23 and 24 at 9:10 PM.</div>' +
          (ack
            ? "Acknowledged"
            : b("Acknowledge as nurse", "ack=true;render()", "green"))
        : "") +
      sub("Assigned rooms") +
      roster(nurse)
        .map((n) => roomLink(n))
        .join("") +
      b("All staff", "go('Team')")
    );
  if (room)
    return (
      back(roomName(room)) +
      roomCam(room) +
      tag("Station " + station(room)) +
      (vacant(room)
        ? h("Vacant · " + bedState(room))
        : (live ? patientInfo(room) : sub("Occupied · Patient " + patientId(room) + " · Acuity " + acuity(room))) +
          (out === owner(room)
            ? '<div class="label redtext">Uncovered · ' + names[out] + " called out</div>"
            : b(
                "Assigned to " + names[owner(room)] + ", " + roleOf(owner(room)) + " →",
                "view('staff'," + owner(room) + ")",
                "link",
              ))) +
      task(room) +
      (room === 6 && contact && !done && !day && !live
        ? b("Confirm completion", "done=true;render()")
        : "") +
      (live && !day && issue(room) && contacted.has(room)
        ? b("Confirm completion", "resolved.add(room);render()")
        : "") +
      sub("Recent activity") +
      events(room)
    );
  if (page === "Team")
    return (
      h("Care team") +
      p("5 West · " + names.length + " staff on shift") +
      names.map((_, i) => staff(i)).join("") +
      (!day && moved < 0 && !live
        ? b("Review staffing proposal", "move()", "green wide")
        : "")
    );
  if (page === "Handoff")
    return (
      h("Shift handoff") +
      select(
        "Outgoing nurse",
        names.map((x, i) => [i, x]),
        nurse,
        "nurse=+this.value;render()",
      ) +
      sub("Pending tasks") +
      (roster(nurse).filter(issue).map(roomLink).join("") ||
        p("No open alerts for this assignment.")) +
      sub("Patient activity") +
      roster(nurse)
        .map(
          (n) =>
            "<details><summary>" +
            roomName(n) +
            " · View log ↓</summary>" +
            events(n) +
            "</details>",
        )
        .join("") +
      b("Copy handoff", "copyReport()", "green")
    );
  let items = attentionList(),
    occupied = live ? Object.keys(live.patients).length : 22,
    total = live ? Object.keys(live.beds).length : 24,
    open = day ? items : items.filter((n) => !acts[n]),
    working = day ? [] : items.filter((n) => acts[n] === "approved");
  return (
    (page === "Floor"
      ? row(
          h((day ? "Discharge rush" : "Needs attention") + ' <span class="count">' + open.length + "</span>"),
          b(icon("x"), "layer='All areas';render()", "bare"),
        )
      : h(
          (day ? "Discharge rush" : "Needs attention") +
            ' <span class="count">' +
            open.length +
            "</span>",
        )) +
    (day
      ? p("Six orders signed · Two patients ready") +
        b("Compare transport coverage", "simulation('transport')", "green") +
        items.map(roomLink).join("")
      : open.map(task).join("") || p("All open items resolved.")) +
    (working.length
      ? h('In progress <span class="count">' + working.length + "</span>") +
        working.map(task).join("")
      : "") +
    (page === "Floor"
      ? ""
      : (!day && !decline && moved < 0 && !live
      ? b(
          icon("users") + "Review incoming admissions" + icon("chevron-right"),
          "move()",
          "full",
        )
      : moved >= 0
        ? staff(moved)
        : "") +
    (day ? "" : actionLogPanel()) +
    '<section class="summary">' +
    sub("Floor summary") +
    row("Occupied beds", "<b>" + occupied + " / " + total + "</b>") +
    row(live ? "Staff on shift" : "Nurses on shift", "<b>" + (names.length - (out < 0 ? 0 : 1)) + "</b>") +
    row(
      "<small>" +
        (live ? "Synthetic shift data · seed " + txt(live.seed) : "Synthetic demo") +
        "</small>",
      b("Reset shift", "location.reload()", "link"),
    ) +
    "</section>")
  );
}
function roomLink(n) {
  return b(
    roomName(n) + " · " + (issue(n) || "No alerts") + icon("chevron-right"),
    "view('room'," + n + ")",
    "full list",
  );
}
async function copyReport() {
  let t =
    names[nurse] +
    " · Demo handoff\n" +
    roster(nurse)
      .map(
        (n) =>
          roomName(n) +
          " · " +
          (issue(n) || "No alerts") +
          " · " +
          events(n).replace(/<[^>]+>/g, " "),
      )
      .join("\n");
  try {
    await navigator.clipboard.writeText(t);
    toast("Handoff copied");
  } catch {
    modal("Handoff", '<pre style="white-space:pre-wrap">' + t + "</pre>");
  }
}
function select(label, opts, v, a) {
  return (
    '<label class="field">' +
    label +
    '<select onchange="' +
    a +
    '">' +
    opts
      .map(
        ([k, t]) =>
          '<option value="' +
          k +
          '" ' +
          (k == v ? "selected" : "") +
          ">" +
          t +
          "</option>",
      )
      .join("") +
    "</select></label>"
  );
}
function fields() {
  return (
    '<div class="stack">' +
    select(
      "Nurses absent",
      [
        [1, 1],
        [2, 2],
        [3, 3],
      ],
      absent,
      "absent=+this.value;pair=absent===3?'A, B and C':absent===1?'C':'B and C';refresh()",
    ) +
    select(
      "Absent from",
      (absent === 2
        ? ["B and C", "A and C", "A and B"]
        : absent === 1
          ? ["A", "B", "C"]
          : ["A, B and C"]
      ).map((x) => [x, x]),
      pair,
      "pair=this.value;refresh()",
    ) +
    select(
      "Starting census",
      [18, 20, 22, 24].map((x) => [x, x + " patients"]),
      census,
      "census=+this.value;refresh()",
    ) +
    select(
      "Additional comparison",
      [
        [0, "No replacement"],
        [1, "Add a float RN"],
      ],
      +extra,
      "extra=!!+this.value;refresh()",
    ) +
    (extra
      ? select(
          "Float starts",
          Array.from({ length: 24 }, (_, i) => [
            420 + i * 30,
            clock(420 + i * 30),
          ]),
          start,
          "start=+this.value;refresh()",
        )
      : "") +
    "</div>"
  );
}
function refresh() {
  if (dialog.open) edit();
  else render();
}
function edit() {
  modal(
    "Scenario assumptions",
    fields() +
      "<br>" +
      b("Update comparison", "dialog.close();compare()", "green wide"),
  );
}
function compare() {
  page = "Simulate";
  mode = "sick";
  panel = "";
  room = 0;
  question = "";
  zoom = 1;
  panX = panY = rotZ = tilt = 0;
  render();
}
function simulation(m) {
  go("Simulate");
  mode = m;
  minute = m === "ed" ? 1380 : 720;
  render();
}
function ask(raw) {
  let q = raw.trim().toLowerCase().replaceAll("’", "'");
  if (!q) {
    $("input[name=q]").focus();
    return;
  }
  clearInterval(playing);
  playing = null;
  if (lookup(q, raw)) return render();
  if (/float|bring in|extra nurse/.test(q)) {
    if (mode === "ed" && page === "Simulate") return simulation("ed");
    let match = q.match(/(\d{1,2})(?::(\d\d))?\s*(am|pm)?/);
    if (match) {
      let t =
        ((+match[1] % 12) +
          (match[3] === "pm" || +match[1] >= 12 || +match[1] < 7 ? 12 : 0)) *
          60 +
        Number(match[2] || 0);
      start = Math.min(1110, Math.max(420, Math.round(t / 30) * 30));
    }
    extra = true;
    if (page !== "Simulate" || mode !== "sick") minute = 660;
    return compare();
  }
  if (/sick|call out|callout|absent|short.staff/.test(q)) {
    go("Floor");
    mode = "sick";
    minute = 660;
    extra = false;
    absent = /one nurse|1 nurse/.test(q)
      ? 1
      : /three nurse|3 nurse/.test(q)
        ? 3
        : 2;
    pair = absent === 2 ? "B and C" : absent === 1 ? "C" : "A, B and C";
    panel = "draft";
    question = raw;
    return render();
  }
  if (/transport aide|add.*transport/.test(q)) return simulation("transport");
  if (/what if.*(ed |admi|arrival)|3 more|three more/.test(q))
    return simulation("ed");
  if (/next hour|about to|predict|forecast/.test(q)) return go("Predict");
  let n = Number(q.match(/room\s*(\d+)/)?.[1] || room),
    i = names.findIndex((x) => q.includes(x.split(" ")[0].toLowerCase()));
  go("Floor");
  panel = "answer";
  question = raw;
  let items = attentionList();
  if (n && n <= 24) {
    hits = [n];
    answer = bedCard(n) + sub("Recent activity") + events(n);
  }
  else if (/help kim|take.*admit|available nurse|can help/.test(q))
    answer =
      (live
        ? sub("Lightest assignment") +
          staff(
            live.rn.reduce((a, i) =>
              roster(i).length < roster(a).length ? i : a,
            ),
          )
        : sub("Review float coverage") +
          staff(3) +
          (!day && moved < 0 ? b("Review proposal", "move()", "green") : ""));
  else if (i >= 0) {
    hits = roster(i);
    answer = staff(i) + roster(i).map(roomLink).join("");
  }
  else if (/pump|equipment|device/.test(q)) {
    layer = "Equipment";
    answer =
      h("Equipment locations") +
      p("Select a device on the map for its status.");
  } else if (
    /attention|behind|late|overdue|block|discharge|waiting|pending|happening|priorit|transport/.test(
      q,
    )
  ) {
    if (/overdue|late/.test(q))
      items = items.filter((n) =>
        live && !day ? live.alerts[n].priority === "stat" : n === 6 && !day,
      );
    hits = items;
    answer = h(items.length + " open items") + items.map(task).join("");
  } else if (/staff|nurse|team/.test(q)) return go("Team");
  else if (/beds|occup|capacity/.test(q)) {
    let open = rooms.filter(vacant);
    answer =
      h(open.length + (open.length === 1 ? " bed" : " beds") + " available") +
      open.map(roomLink).join("");
  }
  else answer = hint();
  render();
}
// ---- Ask the floor: answers from the floor and task data below, no AI service ----
const RANK = { stat: 0, urgent: 1, routine: 2, low: 3 },
  // [room, priority, minutes from now, what] · synthetic routine work
  rounds = [
    [11, "urgent", 10, "Blood glucose check before insulin"],
    [3, "routine", 20, "Scheduled meds due"],
    [13, "routine", 25, "Wound dressing change"],
    [15, "routine", 35, "IV antibiotic due"],
    [22, "routine", 40, "Vitals due"],
    [18, "routine", 50, "Scheduled meds due"],
    [20, "low", 45, "Fall-risk check"],
    [2, "low", 55, "Hourly rounding"],
    [7, "low", 60, "Hourly rounding"],
  ];
// Nurse covering a bed right now, or -1 when their nurse called out
function cover(n) {
  return vacant(n) || out === owner(n) ? -1 : owner(n);
}
function nurseStation(i) {
  return moved === i ? "C" : stations[i];
}
// Open tasks on the floor, urgent first, then by due time
function openTasks() {
  let list = rounds.map(([n, pr, d, what]) => ({ n, pr, due: shift + d, what }));
  if (day)
    discharges.forEach(([n, t]) =>
      list.push({
        n,
        pr: t === "Ready" ? "urgent" : "routine",
        due: shift + 30,
        what: "Discharge · " + t,
      }),
    );
  else {
    if (!done)
      list.push({ n: 6, pr: "urgent", due: shift - 45, what: "Pain reassessment" });
    if (!booked)
      list.push({ n: 9, pr: "routine", due: shift + 20, what: "Book discharge transport" });
  }
  return list.sort((a, c) => RANK[a.pr] - RANK[c.pr] || a.due - c.due);
}
function taskLine(t, showNurse = true) {
  let r = cover(t.n),
    late = t.due < shift;
  return b(
    '<span class="pri ' +
      t.pr +
      '">' +
      t.pr +
      "</span><span>" +
      roomName(t.n) +
      " · " +
      t.what +
      "<br><small>" +
      (late ? '<b class="redtext">' + (shift - t.due) + " min overdue</b>" : "Due " + clock(t.due)) +
      (showNurse ? " · " + (r < 0 ? "No nurse" : names[r]) : "") +
      "</small></span>" +
      icon("chevron-right"),
    "view('room'," + t.n + ")",
    "list full task",
  );
}
function bedCard(n) {
  let r = cover(n),
    mine = openTasks().filter((t) => t.n === n);
  return (
    '<section class="card"><div class="label">' +
    bedId(n) +
    " · " +
    roomName(n) +
    " · Station " +
    station(n) +
    "</div>" +
    (vacant(n)
      ? sub("Vacant · Ready for admit")
      : sub("Patient " + patientId(n)) +
        stat("Acuity", acuity(n) + " of 5" + (acuity(n) >= 4 ? " · high" : "")) +
        stat(
          "Nurse",
          r < 0
            ? '<span class="redtext">Uncovered · ' + names[owner(n)] + " called out</span>"
            : names[r] + ", RN",
        ) +
        stat("Open tasks", mine.length)) +
    mine.map((t) => taskLine(t, false)).join("") +
    b("Open " + roomName(n) + " →", "view('room'," + n + ")", "link") +
    "</section>"
  );
}
// Nurses named in a question: by first or last name, or "RN B" / "station B"
function nursesIn(q) {
  let byName = names
    .map((x, i) => (x.toLowerCase().split(" ").some((w) => new RegExp("\\b" + w + "\\b").test(q)) ? i : -1))
    .filter((i) => i >= 0);
  if (byName.length) return byName;
  let s = q.match(/\b(?:rn|rns|nurse|nurses|station)\s+([abc])\b/)?.[1];
  return s ? names.map((_, i) => i).filter((i) => nurseStation(i) === s.toUpperCase()) : [];
}
function hint() {
  return (
    '<section class="card">' +
    h("I can’t answer that one yet") +
    p("Ask the floor about beds, patients, nurses and open work. Try:") +
    [
      "Where is P-006?",
      "Who has 5W-12?",
      "What’s next?",
      "What’s next for RN B?",
      "Uncovered beds",
      attention,
    ]
      .map((x) => b(x, "ask(this.innerText)", "list full"))
      .join("") +
    "</section>"
  );
}
function callOut(i) {
  out = i;
  ask("uncovered");
  toast(i < 0 ? "Call-out undone" : "Demo call-out · " + names[i]);
}
// Handles the Ask-the-floor questions. Returns true when it answered.
function lookup(q, raw) {
  let pat = q.match(/\bp-?\s*(\d{1,4})\b/),
    bed = q.match(/\b5\s*w-?\s*(\d{1,2})\b|\bbed\s*(\d{1,2})\b/),
    who = nursesIn(q),
    show = (a, list = []) => {
      go("Floor");
      panel = "answer";
      question = raw;
      answer = a;
      hits = list;
      return true;
    };
  if (who.length === 1 && !/what if/.test(q) && /called out|calls out|calling out|out sick|went home/.test(q))
    return callOut(who[0]), true;
  if (pat || bed) {
    let n = pat ? +pat[1] : +(bed[1] || bed[2]);
    if (pat && live) n = +(rooms.find((r) => bedNo(live.patients[r]?.id) === n) || 0);
    if (pat && (n < 1 || (!live && n > 22)))
      return show(
        '<section class="card">' +
          h(esc(pat[0].toUpperCase()) + " isn’t on 5 West") +
          p(live ? "Nobody with that ID is in a bed right now." : "Patients on this floor are P-001 to P-022, one per occupied room.") +
          "</section>",
      );
    if (n < 1 || n > 24)
      return show(
        '<section class="card">' +
          h("5 West has beds 5W-01 to 5W-24") +
          p("Try a bed in that range, like 5W-12.") +
          "</section>",
      );
    return show(bedCard(n), [n]);
  }
  if (/uncover|no nurse|without a nurse|unassigned|not covered|need(s)? a nurse/.test(q)) {
    let beds = rooms.filter((n) => !vacant(n) && cover(n) < 0);
    return show(
      '<section class="card">' +
        (beds.length
          ? h(beds.length + " beds with no nurse") +
            p(names[out] + " called out. These patients need a new nurse:") +
            beds
              .map((n) =>
                b(
                  "<span>" +
                    bedId(n) +
                    " · " +
                    patientId(n) +
                    "<br><small>Acuity " +
                    acuity(n) +
                    " · " +
                    ((k) => (k ? k + " open task" + (k > 1 ? "s" : "") : "No open tasks"))(
                      openTasks().filter((t) => t.n === n).length,
                    ) +
                    "</small></span>" +
                    icon("chevron-right"),
                  "view('room'," + n + ")",
                  "list full",
                ),
              )
              .join("") +
            b("Undo demo call-out", "callOut(-1)", "link")
          : h("Every occupied bed has a nurse") +
            p("Nobody has called out this shift. Try a demo sick call to see uncovered beds:") +
            group(
              names
                .map((x, i) => b(x.split(" ")[0] + " calls out", "callOut(" + i + ")"))
                .join(""),
            )) +
        "</section>",
      beds,
    );
  }
  if (/what('?s| is)? next|whats next|next up|to ?do|open tasks|my tasks|work (list|queue)/.test(q)) {
    let named = who.length ? who : null,
      list = openTasks().filter((t) => !named || named.includes(owner(t.n)));
    let title = named
      ? named.map((i) => names[i]).join(" & ")
      : "5 West";
    return show(
      '<section class="card">' +
        h("Next for " + title + ' <span class="count">' + list.length + "</span>") +
        (named && named.some((i) => i === out)
          ? '<div class="note">' + names[out] + " called out. Their beds show as uncovered.</div>"
          : "") +
        p(named ? "Open tasks, urgent first" : "All open tasks on the floor, urgent first") +
        (list.map((t) => taskLine(t, !named || named.length > 1 || named.includes(out))).join("") ||
          p("Nothing open. All caught up.")) +
        "</section>",
      [...new Set(list.map((t) => t.n))],
    );
  }
  return false;
}
function forecast(i) {
  if (mode === "transport") {
    let t = Math.max(0, minute - 660),
      beds = Math.min(6, Math.floor(t / (i ? 15 : 30)));
    return [6 - beds, beds, Math.max(0, Math.round((6 - beds) * 5))];
  }
  if (mode === "ed") {
    let rush = minute >= 1380 && minute < 1440;
    return [
      rush ? (i ? 2 : 5) : minute < 1350 ? 1 : 2,
      rush ? (i ? 4 : 6) : 4,
      rush && !i ? Math.max(0, 2 - Math.floor((minute - 1380) / 20)) : 0,
    ];
  }
  let elapsed = (minute - 420) / 60,
    missing = i ? absent : 0,
    relief = i === 2 && minute >= start,
    worked = relief ? (minute - start) / 60 : 0;
  let base = Math.round((Math.min(2, elapsed / 2) * census) / 22),
    pressure = Math.max(
      0,
      (Math.min(elapsed, 5) * missing * 0.625 * census) / 22 -
        Math.min(4, worked * 4) -
        Math.max(0, elapsed - 5) * 0.4,
    );
  return [
    base + Math.round(pressure),
    Math.ceil(census / (6 - missing + Number(relief))),
    Math.max(0, Math.round(Math.min(1, elapsed / 4) + Math.ceil(pressure * 0.4))),
  ];
}
function metrics(i) {
  return (
    mode === "transport"
      ? ["Pending discharges", "Beds opened", "Estimated wait (min)"]
      : [
          "Overdue tasks",
          "Peak patients per RN",
          mode === "ed" ? "Waiting for admission" : "Waiting for discharge",
        ]
  )
    .map((t, j) => stat(t, forecast(i)[j]))
    .join("");
}
function projected(i) {
  let [late, load, wait] = forecast(i),
    x =
      mode === "sick" && pair.endsWith("B")
        ? 55
        : mode === "sick" && pair === "A"
          ? 30
          : 76,
    y = x === 30 ? 62 : x === 55 ? 45 : 30,
    s = x === 30 ? "A" : x === 55 ? "B" : "C",
    ok =
      mode === "sick"
        ? i === 2 && minute >= start
        : i && minute >= (mode === "ed" ? 1350 : 660),
    warn = mode === "sick" ? late > 2 : wait > 0;
  return map(
    (warn || ok ? spot(x, y, ok ? "ok" : "") : "") +
      pin(
        x,
        y,
        mode === "transport"
          ? load + " beds open"
          : ok
            ? "RN added · " + s
            : warn
              ? mode === "sick"
                ? late + " overdue"
                : wait + " waiting"
              : "Station " + s,
        "explain(" + i + ")",
        ok ? "green" : warn ? "warm" : "",
      ),
  );
}
function explain(i) {
  modal(
    "Scenario details",
    p(titles()[i] + " · " + clock(minute)) +
      metrics(i) +
      p(
        "Illustrative estimates using simplified staffing and demand assumptions. No clinical or scheduling decisions are made.",
      ),
  );
}
function titles() {
  return mode === "sick"
    ? [
        "Scheduled · 6 RNs",
        absent + " absent · " + (6 - absent) + " RNs",
        "Float from " + clock(start),
      ]
    : mode === "ed"
      ? ["Current staffing", "Add one RN at 10:30 PM"]
      : ["Current transport", "Extra aide from 11 AM"];
}
function range() {
  return mode === "ed"
    ? [1290, 1470]
    : mode === "transport"
      ? [660, 780]
      : [420, 1140];
}
function timeline() {
  let [lo, hi] = range();
  return (
    '<div class="timeline">' +
    row(
      group(
        b(icon(playing ? "pause" : "play"), "play()", "bare") +
          "<b>" +
          clock(minute) +
          "</b>",
      ),
      "<small>Illustrative simulation · " +
        (mode === "sick" ? "Tomorrow" : "Today") +
        "</small>",
    ) +
    '<input aria-label="Shift timeline" type=range min="' +
    lo +
    '" max="' +
    hi +
    '" step="5" value="' +
    minute +
    '" oninput="minute=+this.value;update()">' +
    row(...["", ""]).replace(
      "</div>",
      Array.from(
        { length: 7 },
        (_, i) =>
          "<small>" +
          clock(lo + ((hi - lo) * i) / 6).replace(":00", "") +
          "</small>",
      ).join("") + "</div>",
    ) +
    "</div>"
  );
}
function update() {
  let fresh = document.createElement("main");
  fresh.innerHTML = simulationUI();
  for (let sel of [".plans", ".note", ".pred", ".timeline b"]) {
    let next = fresh.querySelector(sel);
    if (next) $(sel).replaceWith(next);
  }
  $("input[type=range]").value = minute;
  lucide.createIcons();
}
function play() {
  if (playing) {
    clearInterval(playing);
    playing = null;
  } else {
    if (minute === range()[1]) minute = range()[0];
    playing = setInterval(() => {
      minute += 5;
      if (minute >= range()[1]) {
        minute = range()[1];
        clearInterval(playing);
        playing = null;
        render();
        return;
      }
      update();
    }, 240);
  }
  render();
}
function simulationUI() {
  if (page === "Predict")
    return (
      '<div class="layout pred"><div class="canvas"><div class="tools">' +
      group("<h1>5 West / Med-Surg</h1>" + tag("Forecast")) +
      '</div><div class="stage">' +
      projected(0) +
      "</div></div><aside>" +
      h(clock(minute) + " forecast") +
      p("Night shift · Current staffing") +
      sub("3 ED arrivals at 11 PM") +
      p(
        "See how the admissions queue moves with one more nurse at Station C.",
      ) +
      metrics(0) +
      b("Compare plans", "page='Simulate';render()", "green wide") +
      "</aside></div>" +
      timeline()
    );
  let count = mode === "sick" && extra ? 3 : 2;
  return (
    '<div class="sim">' +
    row(
      "<h1>" +
        (mode === "ed"
          ? "3 ED arrivals at 11 PM"
          : mode === "transport"
            ? "Discharge rush · 6 orders"
            : extra
              ? "What if we bring in a float nurse at " +
                clock(start).replace(":00", "") +
                "?"
              : "What if " +
                absent +
                " " +
                (absent === 1 ? "nurse calls" : "nurses call") +
                " in sick tomorrow?") +
        "</h1>",
      mode === "sick"
        ? b("Edit scenario", "edit()")
        : b("Review plan B", "explain(1)"),
    ) +
    '<div class="note">' +
    (mode === "sick"
      ? extra
        ? minute < start
          ? "The float nurse hasn’t started yet. Plans B and C have identical coverage."
          : "At " +
            clock(minute) +
            ", adding a float nurse changes overdue tasks from " +
            forecast(1)[0] +
            " to " +
            forecast(2)[0] +
            "."
        : "At " +
          clock(minute) +
          ", the staffing gap adds " +
          (forecast(1)[0] - forecast(0)[0]) +
          " overdue tasks."
      : mode === "ed"
        ? "Compare admission queues with the same three arrivals."
        : "One additional transport aide opens " +
          (forecast(1)[1] - forecast(0)[1]) +
          " more beds by " +
          clock(minute) +
          ".") +
    '</div><div class="plans">' +
    titles()
      .slice(0, count)
      .map(
        (t, i) =>
          '<div class="plan">' +
          sub("ABC"[i] + "　" + t) +
          projected(i) +
          metrics(i) +
          "</div>",
      )
      .join("") +
    "</div>" +
    timeline() +
    askBar() +
    "</div>"
  );
}
let nightT = null;
function toggleDay() {
  if (!day && liveT != null) nightT = liveT;
  moved = -1;
  decline = false;
  day = !day;
  shift = day ? 670 : live ? live.shift : 1240;
  // the live feed jumps to the other shift: day joins the late-morning discharge rush, night rejoins its stream
  if (liveT != null) {
    liveT = day ? 600 : nightT ?? liveT;
    if (!day) nightT = null;
  }
  go("Floor");
}
const personas = [
    ["Nurse Manager", "Runs the unit: staffing, flow, quality", "clipboard-list"],
    ["Bedside Nurse", "Cares for 4–5 patients each shift", "stethoscope"],
    ["Ops Admin", "Beds, transfers and throughput across floors", "building-2"],
  ],
  sources = {
    "Nurse Manager": [
      ["Staffing & scheduling", "Rosters, call-ins, float pool", "calendar-days"],
      ["EHR census (ADT)", "Admits, discharges, transfers", "database"],
      ["Quality dashboard", "Falls, CLABSI, pressure injuries", "shield-check"],
      ["Huddle notes", "Shared doc or notes app", "notebook-pen"],
    ],
    "Bedside Nurse": [
      ["EHR assignments", "Your patients and their orders", "database"],
      ["eMAR", "Med times and overdue doses", "pill"],
      ["Nurse call & devices", "Call lights, pumps, monitors", "bell-ring"],
      ["Personal notes", "Handoff notes and reminders", "notebook-pen"],
    ],
    "Ops Admin": [
      ["Bed management", "Bed status and cleaning queue", "bed-double"],
      ["EHR census (ADT)", "Admits, discharges, transfers", "database"],
      ["ED tracking board", "Boarders and pending admits", "ambulance"],
      ["Ops notes", "Shared doc or notes app", "notebook-pen"],
    ],
  },
  metricsBy = {
    "Nurse Manager": [
      ["Nurse-to-patient ratio", "1:4"],
      ["Open shifts tomorrow", "2"],
      ["Overtime hours (week)", "31"],
      ["Overdue reassessments", () => (day || done ? 0 : 1)],
      ["Falls this month", "0"],
      ["Discharges before noon", () => (day ? "2 of 6" : "38%")],
    ],
    "Bedside Nurse": [
      ["My overdue tasks", () => (day || done ? 0 : 1)],
      ["Meds due next hour", "4"],
      ["Patients assigned", "4"],
      ["Unanswered call lights", "0"],
      ["Fall-risk patients", "2"],
      ["Pending discharges", () => (day ? discharges.length : 1)],
    ],
    "Ops Admin": [
      [
        "Census / capacity",
        () =>
          live
            ? Object.keys(live.patients).length + " / " + Object.keys(live.beds).length
            : "22 / 24",
      ],
      [
        "Beds ready now",
        () =>
          day
            ? discharges.filter((d) => d[1] === "Ready").length
            : live
              ? rooms.filter((n) => vacant(n) && bedState(n) === "Ready").length
              : 2,
      ],
      ["ED boarders", "3"],
      ["Avg. discharge time", "1:40 PM"],
      ["Transfers pending", "1"],
      ["Bed turnaround", "52 min"],
    ],
  };
const val = (m) => (typeof m[1] === "function" ? m[1]() : m[1]);
let profile = JSON.parse(localStorage.getItem("rensora-profile") || "null"),
  setup = profile
    ? null
    : { step: 0, persona: "", linked: [], notes: "", picks: [] };
function startSetup() {
  setup = profile
    ? { step: 0, ...JSON.parse(JSON.stringify(profile)) }
    : { step: 0, persona: "", linked: [], notes: "", picks: [] };
  render();
}
function setPersona(i) {
  if (setup.persona !== personas[i][0]) {
    setup.linked = [];
    setup.picks = [];
  }
  setup.persona = personas[i][0];
  render();
}
function link(i) {
  let k = sources[setup.persona][i][0];
  setup.linked = setup.linked.includes(k)
    ? setup.linked.filter((v) => v !== k)
    : [...setup.linked, k];
  render();
}
function pick(i) {
  let k = metricsBy[setup.persona][i][0];
  if (setup.picks.includes(k)) setup.picks = setup.picks.filter((v) => v !== k);
  else if (setup.picks.length < 3) setup.picks = [...setup.picks, k];
  else return toast("Pick up to three. Remove one to swap it.");
  render();
}
function stepTo(n) {
  if (n === 3) {
    profile = {
      persona: setup.persona,
      linked: setup.linked,
      notes: setup.notes,
      picks: setup.picks,
    };
    localStorage.setItem("rensora-profile", JSON.stringify(profile));
    setup = null;
    render();
    return toast("You’re set up as " + profile.persona + ".");
  }
  setup.step = n;
  render();
  $(".onboard h1").focus();
}
function choice(i, on, title, text, ic, a, role) {
  return (
    '<button class="choice' +
    (on ? " on" : "") +
    '" role="' +
    role +
    '" aria-checked="' +
    on +
    '" onclick="' +
    a +
    "(" +
    i +
    ')"><span class="avatar">' +
    icon(ic) +
    "</span><span><b>" +
    title +
    "</b><small>" +
    text +
    "</small></span>" +
    icon(on ? "circle-check" : role === "radio" ? "circle" : "plus") +
    "</button>"
  );
}
function onboarding() {
  let s = setup,
    steps = ["Your role", "Connect data", "Your numbers"],
    body,
    ok;
  if (s.step === 0) {
    ok = !!s.persona;
    body =
      p("We’ll tailor the floor, alerts and questions to how you work.") +
      '<div class="choices" role="radiogroup" aria-label="Persona">' +
      personas
        .map((v, i) =>
          choice(i, s.persona === v[0], v[0], v[1], v[2], "setPersona", "radio"),
        )
        .join("") +
      "</div>";
  } else if (s.step === 1) {
    ok = true;
    body =
      p(
        "Link the sources you already use. This demo only simulates the connection; no real systems are contacted.",
      ) +
      '<div class="choices">' +
      sources[s.persona]
        .map((v, i) =>
          choice(
            i,
            s.linked.includes(v[0]),
            v[0],
            s.linked.includes(v[0]) ? "Connected · synthetic data" : v[1],
            v[2],
            "link",
            "checkbox",
          ),
        )
        .join("") +
      '</div><label class="field">Anything else we should know? (optional)<textarea rows="2" placeholder="e.g. huddle at 7:15, Station C is short on pumps" oninput="setup.notes=this.value">' +
      esc(s.notes) +
      "</textarea></label>";
  } else {
    ok = s.picks.length > 0;
    body =
      p(
        "Pick up to three. They stay pinned at the top of your floor view. <b>" +
          s.picks.length +
          " of 3</b> chosen.",
      ) +
      '<div class="choices grid" aria-label="Metrics">' +
      metricsBy[s.persona]
        .map((v, i) => {
          let n = s.picks.indexOf(v[0]) + 1;
          return (
            '<button class="choice' +
            (n ? " on" : "") +
            '" role="checkbox" aria-checked="' +
            !!n +
            '" onclick="pick(' +
            i +
            ')"' +
            (!n && s.picks.length === 3 ? ' aria-disabled="true"' : "") +
            '><span><b>' +
            v[0] +
            "</b><small>Now: " +
            val(v) +
            '</small></span><span class="rank">' +
            (n || "") +
            "</span></button>"
          );
        })
        .join("") +
      "</div>";
  }
  return (
    '<section class="onboard" aria-labelledby="ob-title"><ol class="steps">' +
    steps
      .map(
        (v, i) =>
          '<li class="' +
          (i < s.step ? "done" : i === s.step ? "on" : "") +
          '"' +
          (i === s.step ? ' aria-current="step"' : "") +
          "><span>" +
          (i < s.step ? icon("check") : i + 1) +
          "</span>" +
          v +
          "</li>",
      )
      .join("") +
    '</ol><h1 id="ob-title" tabindex="-1">' +
    [
      "Who are you on 5 West?",
      "Connect your data and notes",
      "What numbers matter most?",
    ][s.step] +
    "</h1>" +
    body +
    '<div class="row">' +
    (s.step
      ? b(icon("arrow-left") + "Back", "stepTo(" + (s.step - 1) + ")", "bare")
      : profile
        ? b("Cancel", "setup=null;render()", "bare")
        : "<span></span>") +
    group(
      (s.step === 1 ? b("Skip for now", "stepTo(2)", "bare") : "") +
        '<button class="green" onclick="stepTo(' +
        (s.step + 1) +
        ')"' +
        (ok ? "" : " disabled") +
        ">" +
        (s.step === 2 ? "Open my floor" : "Continue") +
        icon("arrow-right") +
        "</button>",
    ) +
    "</div></section>"
  );
}
function pinned() {
  if (!profile || room || panel === "draft") return "";
  let all = metricsBy[profile.persona];
  return (
    '<div class="pinned" aria-label="Your numbers">' +
    profile.picks
      .map((k) => {
        let m = all.find((v) => v[0] === k);
        return m ? "<div><small>" + m[0] + "</small><b>" + val(m) + "</b></div>" : "";
      })
      .join("") +
    '<button class="bare" aria-label="Change your numbers" onclick="startSetup()">' +
    icon("settings-2") +
    "</button></div>"
  );
}
// Profile → Connections (demo). Never asks for or stores a password; state lives in localStorage.
const conns = [
    { id: "gmail", name: "Gmail", ch: "email", ic: "mail", idp: "Google", field: "Email address", ph: "kim.lee.demo@gmail.com",
      reads: ["Subject, sender and text of messages in your inbox", "Read only: we never send, delete or archive mail"] },
    { id: "outlook", name: "Outlook", ch: "email", ic: "inbox", idp: "Microsoft", field: "Work email", ph: "k.lee@5west-demo.org",
      reads: ["Subject, sender and text of messages in your inbox", "Your calendar for this shift (huddles, meetings)", "Read only: we never send or delete mail"] },
    { id: "epic", name: "Epic", ch: "ehr", ic: "database", idp: "Epic (demo sandbox)", field: "Epic user ID", ph: "KLEE01",
      reads: ["In Basket messages addressed to you", "Orders and results for patients assigned to you this shift", "Read only: nothing is written back to the chart"] },
    { id: "cerner", name: "Cerner", ch: "ehr", ic: "hospital", idp: "Cerner (demo sandbox)", field: "Cerner username", ph: "klee",
      reads: ["Message Center items addressed to you", "Orders and results for patients assigned to you this shift", "Read only: nothing is written back to the chart"] },
    { id: "audio", name: "Ambient audio capture", ch: "voice", ic: "mic", idp: "Capture app (demo)", field: "Badge or device ID", ph: "BADGE-0417",
      reads: ["Short text transcripts of what you say to the device (e.g. “pain meds given”)", "Only while capture is switched on; raw audio is never stored", "Used to suggest and close to-dos, always with the quote as proof"] },
    { id: "texting", name: "Hospital texting", ch: "sms", ic: "message-square-text", idp: "Secure texting (demo)", field: "Work phone or extension", ph: "x4417",
      reads: ["Secure messages sent to you or your unit group", "Your on-call and availability status", "Read only: we never send texts for you"] },
  ],
  channels = {
    floor: ["Floor", "layers"],
    self: ["My notes", "notebook-pen"],
    ehr: ["EHR", "database"],
    email: ["Email", "mail"],
    sms: ["Texting", "message-square-text"],
    voice: ["Audio", "mic"],
  },
  // Synthetic to-dos. [channel, priority, title, detail, from, evidence?]
  todos = [
    ["floor", "urgent", "Reassess pain, Room 06", "Overdue since 1:50 AM after PRN dose", "Rensora floor agent"],
    ["ehr", "urgent", "Acknowledge critical potassium, Room 12", "K+ 3.0 mmol/L resulted 2:02 AM", "EHR result"],
    ["sms", "urgent", "Pick up heparin drip for Room 09", "Ready at pharmacy window, needed by 2:30 AM", "Pharmacy · secure text"],
    ["ehr", "routine", "Co-sign insulin order, Room 14", "Sliding scale changed by night resident", "EHR In Basket"],
    ["voice", "routine", "Document PRN dose, Room 06", "Hydromorphone 0.5 mg IV", "Said at bedside", "Captured 1:38 AM: “pain meds given to six”"],
    ["voice", "routine", "Call family back, Room 03", "Daughter asked for an update after rounds", "Said at bedside"],
    ["sms", "routine", "Answer charge nurse: take next admit?", "ED holding a bed for 5 West", "Charge RN · secure text"],
    ["email", "routine", "Confirm Thursday shift swap", "Staffing office needs a yes by 9 AM", "Staffing office · email"],
    ["self", "routine", "Restock pumps at Station C", "Two IV pumps out for cleaning", "Note to self"],
    ["email", "low", "Finish fall-prevention module", "Due Friday", "Nurse educator · email"],
  ];
let linkedConns = JSON.parse(localStorage.getItem("rensora-connections") || "{}"),
  cx = null,
  todoDone = [];
const isOn = (id) => !!linkedConns[id],
  chOn = (ch) => !conns.some((c) => c.ch === ch) || conns.some((c) => c.ch === ch && isOn(c.id)),
  connOf = (id) => conns.find((c) => c.id === id),
  demoNote = '<p class="demo">' + icon("info") + "<span><b>Demo connections, synthetic data.</b> No real account is contacted and we never ask for a password.</span></p>";
function saveConns() {
  localStorage.setItem("rensora-connections", JSON.stringify(linkedConns));
}
function profilePanel() {
  cx = null;
  let who = profile ? profile.persona : "Not set up yet";
  modal(
    "Profile",
    '<div class="me"><span class="avatar">' +
      (profile ? profile.persona.split(" ").map((w) => w[0]).join("") : "NK") +
      "</span><span><b>" + who + "</b><small>5 West · Med-Surg</small></span>" +
      b(icon("settings-2") + "Change setup", "startSetup()", "bare") +
      "</div>" +
      sub("Connections") +
      demoNote +
      '<ul class="conns" aria-label="Connections">' +
      conns
        .map((c) => {
          let on = linkedConns[c.id];
          return (
            '<li><span class="avatar">' + icon(c.ic) + "</span><span><b>" + c.name + "</b><small>" +
            (on ? '<i class="dot"></i>Connected as ' + esc(on.acct) : "Not connected") +
            "</small></span>" +
            (on
              ? '<button class="bare" onclick="disconnect(\'' + c.id + '\')" aria-label="Disconnect ' + c.name + '">Disconnect</button>'
              : '<button onclick="connect(\'' + c.id + '\')" aria-label="Connect ' + c.name + '">Connect</button>') +
            "</li>"
          );
        })
        .join("") +
      "</ul>",
  );
}
function connect(id) {
  cx = { id, step: 1, acct: "" };
  connStep();
}
function connStep() {
  let c = connOf(cx.id),
    head = '<div class="idp">' + icon(c.ic) + "<span>Sign in with <b>" + c.idp + "</b></span></div>";
  if (cx.step === 1) {
    modal(
      "Connect " + c.name,
      head + demoNote +
        '<label class="field">' + c.field +
        '<input id="acct" autocomplete="off" spellcheck="false" placeholder="' + c.ph +
        '" value="' + esc(cx.acct) + '" oninput="cx.acct=this.value" onkeydown="if(event.key===\'Enter\')connNext()"></label>' +
        '<p class="hint">' + icon("lock") + "Demo sign-in: there is no password step. Any made-up " + c.field.toLowerCase() + " works.</p>" +
        row(b("Back", "profilePanel()", "bare"), b("Continue" + icon("arrow-right"), "connNext()", "green")),
    );
    $("#acct").focus();
  } else if (cx.step === 2) {
    modal(
      "Allow access?",
      head +
        p("<b>Rensora Labs (demo)</b> would like to read the following for <b>" + esc(cx.acct) + "</b>:") +
        '<ul class="perms">' + c.reads.map((r) => "<li>" + icon("check") + r + "</li>").join("") + "</ul>" +
        '<p class="hint">' + icon("eye") + "Items from " + c.name + " will appear in your To-Do list. Disconnect any time from your profile.</p>" +
        row(b("Cancel", "profilePanel()", "bare"), b("Allow", "connAllow()", "green")),
    );
  } else {
    modal("Connecting…", head + '<p class="hint" role="status">' + icon("loader") + "Signing in to " + c.idp + " (simulated)…</p>");
  }
}
function connNext() {
  cx.acct = (cx.acct || "").trim() || connOf(cx.id).ph;
  cx.step = 2;
  connStep();
}
function connAllow() {
  let id = cx.id;
  cx.step = 3;
  connStep();
  setTimeout(() => {
    linkedConns[id] = { acct: cx ? cx.acct : connOf(id).ph, at: new Date().toISOString() };
    saveConns();
    render();
    profilePanel();
    toast(connOf(id).name + " connected (demo). Its items now show in To-Do.");
  }, 700);
}
function disconnect(id) {
  delete linkedConns[id];
  saveConns();
  render();
  profilePanel();
  toast(connOf(id).name + " disconnected. Its items are hidden from To-Do.");
}
// Connected Sky look (raked sand) is the only look. Tokens live in tokens.css.
const theme = "sand";
localStorage.removeItem("rensora-theme");
document.body.dataset.theme = theme;
const brand = () =>
  theme
    ? '<div class="brand" title="Rensora Labs · Connected Sky"><img class="enso" src="brand/rensora-mark' + (day || setup ? "" : "-light") + '.svg" alt="" /><span class="word">Rensora</span></div>'
    : '<div class="brand"><span class="logo">' + icon("activity") + "</span>Rensora Labs</div>";
function render() {
  dialog.close();
  document.body.classList.toggle("night", !day && !setup);
  if (setup) {
    $("header").innerHTML =
      brand() +
      tag("Setup · step " + (setup.step + 1) + " of 3");
    $("main").innerHTML = onboarding();
    lucide.createIcons();
    return;
  }
  $("header").innerHTML =
    brand() + "<nav>" +
    ["Floor", "To-Do", "Predict", "Simulate", "Team", "Handoff"]
      .map((v, i) =>
        b(
          icon(
            [
              "layers",
              "list-todo",
              "chart-no-axes-combined",
              "git-fork",
              "users",
              "clipboard-list",
            ][i],
          ) + v,
          "go('" + v + "')",
          page === v ? "on" : "",
        ),
      )
      .join("") +
    "</nav>" +
    group(
      b(
        icon(day ? "sun" : "moon") +
          (day ? "Day" : "Night") +
          " shift · " +
          '<span data-clock>' + clock(Math.floor(viewT())) + "</span>" +
          icon("chevron-down"),
        "toggleDay()",
        "bare time",
      ) +
        '<button class="avatar" aria-haspopup="dialog" aria-label="Profile and connections' +
        (profile ? ": " + profile.persona : "") +
        '" onclick="profilePanel()">' +
        (profile ? profile.persona.split(" ").map((w) => w[0]).join("") : "NK") +
        "</button>",
    );
  $("main").innerHTML = page === "To-Do"
    ? todoView()
    : ["Simulate", "Predict"].includes(page)
    ? simulationUI()
    : '<div class="layout' + (onFloor() && !sideOpen() ? " full" : "") + (onFloor() && !room ? " floorview" : "") + (chatting() ? " chatleft" : "") + (viewMoved() ? " moved" : "") + '"><div class="canvas"><div class="asktop">' +
      (onFloor() && !room && panel !== "draft" ? hero() : "") +
      (chatting() ? "" : askBar()) +
      '</div><div class="tools">' +
      (onFloor() && !room && panel !== "draft" ? "" : group(
        (room ? b(icon("arrow-left"), "go('Floor')", "bare") : "") +
          "<h1>5 West / " +
          (room ? roomName(room) : "Med-Surg") +
          "</h1>" +
          (onFloor()
            ? liveBadge()
            : tag(
                panel === "draft"
                  ? "Preview"
                  : '<i class="dot"></i> ' + (live && !day ? "Shift data" : "Demo"),
              )),
      )) +
      (room || panel === "draft"
        ? ""
        : '<div class="tabs">' +
          ["All areas", "Staff", "Equipment", "Needs Attention"]
            .map((v, i) =>
              b(
                '<i class="chip c' + i + '"></i>' + ["All", "Staff", "Equipment", "Attention"][i] +
                  (i === 3 && attentionList().length ? "<b>" + attentionList().length + "</b>" : ""),
                "layer='" + v + "';panel='';page='Floor';render()",
                v === layer ? "on" : "",
              ),
            )
            .join("") +
          "</div>" +
          (onFloor() ? '<div class="zones">' +
            ["", "A", "B", "C"].map((z) => '<button class="' + (z === zone ? "on" : "") + '" onclick="zone=\'' + z + '\';render()">' + (z ? '<i class="chip z' + z + '"></i>Station ' + z : "All rooms") + "</button>").join("") +
            "</div>" : "")) +
      (onFloor() ? "" : pinned()) +
      "</div>" + (onFloor() && !room ? '<div class="srctop">' + feedStrip() + "</div>" : "") +
      '<div class="stage">' +
      floor() +
      (onFloor() && !room ? '<div class="feedline" aria-live="polite"></div><div class="dial" role="slider" aria-label="Turn the floor" title="Drag around to turn the floor · double-click to straighten" style="--rz:' + rotZ + 'deg"><i></i></div>' : "") +
      '</div><div class="bottom">' +
      (onFloor() && !room ? timelineBar() : "") +
      (onFloor() && !room
        ? ""
        : '<div class="zoom">' +
          b(icon("plus"), "zoom=Math.min(1.6,zoom+.2);render()") +
          b(icon("minus"), "zoom=Math.max(.6,zoom-.2);render()") +
          b(icon("maximize"), "zoom=1;panX=panY=rotZ=tilt=0;render()") +
          "</div>") +
      (onFloor() && room ? feedStrip() : "") +
      "</div></div>" +
      (onFloor() && !sideOpen() ? "" : "<aside>" + sidebar() + "</aside>") +
      "</div>";
  lucide.createIcons();
  centerFilters();
  requestAnimationFrame(centerFilters);
  watchCenter();
}
// The filters sit exactly halfway between the building/floor picker and the sources pill.
function centerFilters() {
  let t = document.querySelector(".floorview:not(.chatleft) .tools"),
    a = document.querySelector(".floorview .hero .picker"),
    z = document.querySelector(".floorview .srctop .sources"),
    c = document.querySelector(".floorview .canvas");
  if (!t || !a || !z || !c || innerWidth < 761) { if (t) t.style.left = t.style.width = t.style.translate = ""; let s0 = document.querySelector(".floorview .srctop"); if (s0) s0.style.right = s0.style.width = s0.style.justifyContent = ""; return; }
  let st = z.closest(".srctop"), tr = document.querySelector(".floorview .timeline .track");
  if (st && tr) { st.style.width = "auto"; st.style.justifyContent = "flex-end"; st.style.right = c.getBoundingClientRect().right - tr.getBoundingClientRect().right + "px"; }
  let mid = (a.getBoundingClientRect().right + z.getBoundingClientRect().left) / 2 - c.getBoundingClientRect().left;
  let tb = t.querySelector(".tabs");
  if (!tb) return;
  t.style.width = "max-content"; t.style.translate = "0 0"; t.style.alignItems = "center";
  t.style.left = mid - tb.offsetWidth / 2 - tb.offsetLeft + "px";
}
addEventListener("resize", centerFilters);
// re-center whenever the picker, filters or sources change width (fonts loading, labels changing)
const centerRO = typeof ResizeObserver === "function" ? new ResizeObserver(() => centerFilters()) : null;
function watchCenter() {
  if (!centerRO) return;
  centerRO.disconnect();
  document.querySelectorAll(".floorview .hero .picker, .floorview .tabs, .floorview .srctop .sources, .floorview .timeline .track").forEach((el) => centerRO.observe(el));
}
document.fonts?.ready.then(centerFilters);
// Show the real shift when it's reachable; otherwise (or after 3 s) keep the built-in sample so the demo never breaks.
Promise.race([loadShift(), new Promise((r) => setTimeout(r, 3000, null))])
  .then((l) => {
    if (!l) return;
    live = l;
    names = l.names;
    stations = l.stations;
    pts = l.pts;
    shift = l.shift;
  })
  .catch(() => {})
  .finally(() => {
    startStream();
    render();
  });
// ---- To-Do view (ticket #43) ----
// Tasks follow contract v1.1: kind "todo" (or floor tasks for this nurse), channel, status, dueT, evidence.
// The pipeline can hand tasks in via window.rensoraTasks; until it does, a synthetic sample keeps the view full.
const todoIcons = {
    self: ["sticky-note", "Note to self"],
    email: ["mail", "Email"],
    sms: ["message-square", "Text"],
    chat: ["message-circle", "Chat"],
    voice: ["mic", "Voice"],
    video: ["video", "Video"],
    ehr: ["database", "EHR"],
    floor: ["layers", "Floor"],
  },
  todoStart = () => (day ? 420 : 1140),
  todoNow = () => (shift - todoStart() + 1440) % 1440;
let todoNurse = 0,
  todoAdding = false,
  todoOpenDone = false,
  todoSeq = 0,
  todoList = null;
function todoSample() {
  let out = [],
    add = (i, channel, reason, dueT, extra = {}) =>
      out.push({
        id: "todo-" + i + "-" + out.length,
        t: 0,
        kind: channel === "floor" ? "other" : "todo",
        priority: "routine",
        bedId: null,
        patientId: null,
        assigneeId: "n" + i,
        reason,
        source: channel === "floor" ? "agent" : "human",
        status: "approved",
        dueT,
        channel,
        evidence: null,
        ...extra,
      });
  names.forEach((_, i) => {
    let mine = rooms.filter((n) => owner(n) === i),
      [r1, r2, r3] = mine;
    add(i, "ehr", "Reassess pain in " + roomName(r1), 40);
    add(i, "floor", "Answer call light in " + roomName(r2 || r1), 15);
    add(i, "voice", "Recheck vitals in " + roomName(r3 || r1), 90, {
      status: "done",
      evidence: { how: "voice capture", t: 85 },
    });
    add(i, "sms", "Call pharmacy about " + roomName(r1) + " IV antibiotic", 120);
    add(i, "email", "Finish skills checklist before the next shift", 690);
    add(i, "chat", "Swap break time with " + names[(i + 1) % names.length], 300);
    add(i, "video", "Join family call for " + roomName(r2 || r1), 210);
    add(i, "self", "Restock gloves in the med room", 60, {
      status: "done",
      evidence: { how: "by hand", t: 55 },
    });
    if (i === 0)
      add(i, "floor", "Overdue reassessment in Room 06", 0, { priority: "urgent" });
  });
  return out;
}
function todoTasks() {
  if (!todoList) {
    let fed = (window.rensoraTasks || []).filter(
      (t) => t.kind === "todo" || t.channel,
    );
    todoList = fed.length ? fed.map((t) => ({ ...t })) : todoSample();
  }
  let id = "n" + todoNurse;
  return todoList.filter((t) => t.assigneeId === id && t.status !== "declined" && chOn(t.channel || "floor"));
}
function todoEvidence(t) {
  let e = t.evidence;
  if (!e) return "Done";
  if (typeof e === "string") return esc(e);
  let at = e.t == null ? "" : " " + clock(todoStart() + e.t);
  return e.how === "by hand"
    ? "Checked by hand" + at
    : "Auto-checked: " + esc(e.how || "") + at;
}
function todoRow(t) {
  let doneNow = t.status === "done",
    [ic, label] = todoIcons[t.channel] || todoIcons.floor,
    late = !doneNow && t.dueT != null && t.dueT < todoNow();
  return (
    '<li class="todo' +
    (doneNow ? " done" : "") +
    (late ? " late" : "") +
    '" data-task-id="' +
    esc(t.id) +
    '"><label><input type="checkbox"' +
    (doneNow ? " checked" : "") +
    " onchange=\"todoToggle('" +
    esc(t.id) +
    "')\" /><span>" +
    esc(t.reason) +
    (doneNow ? "<small>" + todoEvidence(t) + "</small>" : "") +
    '</span></label><span class="src" title="' +
    label +
    '" aria-label="From: ' +
    label +
    '">' +
    icon(ic) +
    "</span><time>" +
    (t.dueT == null ? "" : (late ? "Late · " : "") + clock(todoStart() + t.dueT)) +
    "</time></li>"
  );
}
function todoToggle(id) {
  let t = todoList.find((x) => x.id === id);
  if (!t) return;
  if (t.status === "done") {
    t.status = "approved";
    t.evidence = null;
    toast("Moved back to your list");
  } else {
    t.status = "done";
    t.evidence = { how: "by hand", t: todoNow() };
    toast("Marked done");
  }
  render();
}
function todoAdd(e) {
  e.preventDefault();
  let f = e.target,
    text = f.text.value.trim();
  if (!text) return;
  let [hh, mm] = (f.due.value || "").split(":").map(Number),
    dueT = isNaN(hh) ? null : (hh * 60 + mm - todoStart() + 1440) % 1440;
  todoList.push({
    id: "todo-self-" + ++todoSeq,
    t: todoNow(),
    kind: "todo",
    priority: "routine",
    bedId: null,
    patientId: null,
    assigneeId: "n" + todoNurse,
    reason: text,
    source: "human",
    status: "approved",
    dueT,
    channel: "self",
    evidence: null,
  });
  todoAdding = false;
  toast("Added to your list");
  render();
}
function todoView() {
  let all = todoTasks(),
    due = (t) => (t.dueT == null ? Infinity : t.dueT),
    open = all.filter((t) => t.status !== "done").sort((a, b) => due(a) - due(b)),
    closed = all.filter((t) => t.status === "done").sort((a, b) => due(a) - due(b)),
    soon = (todoNow() + 60) % 1440,
    hm = (m) => num(Math.floor(((todoStart() + m) % 1440) / 60)) + ":" + num((todoStart() + m) % 60);
  return (
    (open.length || todoAdding ? "" : zeroScene()) +
    '<section class="todos' + (open.length || todoAdding ? "" : " clear") + '" aria-labelledby="todo-title"><div class="row"><h1 id="todo-title">To-Do</h1>' +
    '<label class="group"><span class="sr">Nurse</span><select aria-label="Nurse" onchange="todoNurse=+this.value;todoAdding=false;render()">' +
    names
      .map(
        (n, i) =>
          '<option value="' + i + '"' + (i === todoNurse ? " selected" : "") + ">" + n + "</option>",
      )
      .join("") +
    "</select></label></div>" +
    '<div class="row"><p>' +
    open.length +
    " to do · due soonest first</p>" +
    b(icon("plus") + "Add", "todoAdding=!todoAdding;render()", "add") +
    "</div>" +
    (todoAdding
      ? '<form class="todo-add" onsubmit="todoAdd(event)"><input name="text" aria-label="New note-to-self" placeholder="Note to self…" required autofocus />' +
        '<input name="due" type="time" aria-label="Due time" value="' +
        hm(soon) +
        '" /><button>Add</button></form>'
      : "") +
    '<ul class="todo-list" aria-live="polite">' +
    (open.length ? open.map(todoRow).join("") : "") +
    "</ul>" +
    '<details class="todo-done"' +
    (todoOpenDone ? " open" : "") +
    ' ontoggle="todoOpenDone=this.open"><summary>' +
    icon("chevron-down") +
    "Done (" +
    closed.length +
    ")</summary><ul class=\"todo-list\">" +
    closed.map(todoRow).join("") +
    "</ul></details>" +
    todoHiddenNote() +
    "</section>"
  );
}
// To-Do zero: when the list is empty the page opens onto a quiet landscape, the reward for a cleared list.
// Painted in code (no photos): layered ridges, mist, grain. Night is an indigo lake with one vermilion canoe;
// day is warm sand hills with a vermilion sun and one walker on the ridge.
function zeroScene() {
  let W = 1600, H = 900, seed = todoNurse * 7 + (day ? 3 : 11),
    rnd = (i) => { let x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x); },
    ridge = (base, amp, k, wav) => {
      let p = "M0 " + H + " L0 " + base;
      for (let x = 0; x <= W; x += 20) {
        let y = base - amp * (0.55 * Math.sin(x / wav + k) + 0.3 * Math.sin(x / (wav * 0.37) + k * 2.1) + 0.15 * Math.sin(x / (wav * 0.13) + k * 3.7));
        p += " L" + x + " " + y.toFixed(1);
      }
      return p + " L" + W + " " + (H + 60) + " L0 " + (H + 60) + " Z";
    },
    night = !day,
    sky = night ? ["#0c1322", "#16223d", "#2a3a5e"] : ["#efe2cc", "#e9d3b0", "#f3ebdd"],
    layers = night
      ? [["#2b3c63", 430, 70, 230], ["#22325a", 480, 80, 170], ["#1a2849", 530, 60, 260], ["#131f3a", 575, 40, 140]]
      : [["#dcc7a6", 440, 70, 230], ["#cdb08a", 500, 75, 170], ["#bc9670", 560, 55, 260], ["#a07a56", 640, 35, 140]],
    stars = night
      ? Array.from({ length: 60 }, (_, i) => '<circle cx="' + (rnd(i) * W).toFixed(0) + '" cy="' + (rnd(i + 99) * 360).toFixed(0) + '" r="' + (rnd(i + 7) * 1.3 + 0.3).toFixed(2) + '" fill="#fff" opacity="' + (rnd(i + 3) * 0.6 + 0.2).toFixed(2) + '"/>').join("")
      : "",
    body = night
      ? '<circle cx="1180" cy="190" r="160" fill="url(#glow)"/><circle cx="1180" cy="190" r="30" fill="#f3ead8" opacity=".92"/>'
      : '<circle cx="1120" cy="260" r="220" fill="url(#glow)"/><circle cx="1120" cy="260" r="44" fill="#c4553a"/>',
    water = night
      ? '<rect x="0" y="610" width="' + W + '" height="290" fill="url(#lake)"/>' +
        '<g opacity=".5">' + Array.from({ length: 14 }, (_, i) => '<rect x="' + (200 + rnd(i + 40) * 1200).toFixed(0) + '" y="' + (630 + i * 18) + '" width="' + (40 + rnd(i + 60) * 180).toFixed(0) + '" height="1.2" fill="#8fa3c8" opacity=".35"/>').join("") + "</g>" +
        Array.from({ length: 9 }, (_, i) => '<rect x="' + (1180 - 14 - rnd(i + 80) * 26).toFixed(0) + '" y="' + (628 + i * 15) + '" width="' + (28 + rnd(i + 90) * 30).toFixed(0) + '" height="2" rx="1" fill="#f3ead8" opacity="' + (0.35 - i * 0.03).toFixed(2) + '"/>').join("") +
        '<g transform="translate(760 700)"><path d="M-34 0 Q0 10 34 0 L28 6 Q0 13 -28 6 Z" fill="#d65a3e"/><path d="M-2 -1 L1 -16 L4 -1 Z" fill="#0c1322"/><circle cx="1" cy="-18" r="3" fill="#0c1322"/>' +
        '<path d="M34 3 Q90 6 170 3" stroke="#8fa3c8" stroke-width="1" fill="none" opacity=".45"/></g>'
      : '<rect x="0" y="690" width="' + W + '" height="260" fill="url(#field)"/>' +
        Array.from({ length: 16 }, (_, i) => '<path d="M0 ' + (705 + i * 13) + ' Q800 ' + (695 + i * 13) + " " + W + " " + (708 + i * 13) + '" stroke="#7d5c40" stroke-width=".8" fill="none" opacity="' + (0.08 + i * 0.012).toFixed(3) + '"/>').join("") +
        '<g transform="translate(905 ' + (545 - 60 * (0.55 * Math.sin(905 / 260 + 3) + 0.3 * Math.sin(905 / 96.2 + 6.3) + 0.15 * Math.sin(905 / 33.8 + 11.1)) - 2).toFixed(0) + ')"><rect x="-2" y="-14" width="4" height="12" rx="2" fill="#3a2c22"/><circle cy="-17" r="3" fill="#3a2c22"/><rect x="-3" y="-12" width="6" height="7" rx="2" fill="#c4553a"/></g>';
  return (
    '<div class="zero" aria-hidden="true"><svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="xMidYMid slice">' +
    '<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + sky[0] + '"/><stop offset=".55" stop-color="' + sky[1] + '"/><stop offset="1" stop-color="' + sky[2] + '"/></linearGradient>' +
    '<radialGradient id="glow"><stop offset="0" stop-color="' + (night ? "#f3ead8" : "#c4553a") + '" stop-opacity="' + (night ? ".16" : ".14") + '"/><stop offset="1" stop-color="' + (night ? "#f3ead8" : "#c4553a") + '" stop-opacity="0"/></radialGradient>' +
    '<linearGradient id="field" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfb18c"/><stop offset="1" stop-color="#b8966f"/></linearGradient>' +
    '<linearGradient id="lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2b4d"/><stop offset="1" stop-color="#0c1322"/></linearGradient>' +
    '<linearGradient id="mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + sky[2] + '" stop-opacity="0"/><stop offset="1" stop-color="' + sky[2] + '" stop-opacity=".55"/></linearGradient>' +
    '<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .09 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>' +
    '<filter id="soft"><feTurbulence type="fractalNoise" baseFrequency=".012 .04" numOctaves="3" seed="' + seed + '"/><feDisplacementMap in="SourceGraphic" scale="14"/></filter></defs>' +
    '<rect width="' + W + '" height="' + H + '" fill="url(#sky)"/>' + stars + body +
    layers.map(([c, base, amp, wav], i) => '<path filter="url(#soft)" d="' + ridge(base, amp, rnd(i + 20) * 6, wav) + '" fill="' + c + '"/>' + '<rect x="0" y="' + (base - 10) + '" width="' + W + '" height="' + (H - base) + '" fill="url(#mist)" opacity="' + (0.5 - i * 0.12).toFixed(2) + '"/>').join("") +
    water +
    '<rect width="' + W + '" height="' + H + '" filter="url(#grain)" fill="#fff"/>' +
    '</svg><div class="zero-words"><h2>All clear.</h2><p>' + esc(names[todoNurse].split(" ")[0]) + "’s list is done" + (day ? ". Enjoy the quiet." : " for now. Take a breath.") + "</p></div></div>"
  );
}
// Channels with no connected source are hidden from To-Do; say so, with a way to connect.
function todoHiddenNote() {
  let off = [...new Set((todoList || []).filter((t) => t.assigneeId === "n" + todoNurse && !chOn(t.channel || "floor")).map((t) => t.channel))];
  return off.length
    ? '<div class="hidden-note">' + icon("unplug") + "<span>" +
        off.map((c) => (todoIcons[c] || todoIcons.floor)[1]).join(", ") +
        " items appear once a source is connected.</span>" + b("Connect sources", "profilePanel()") + "</div>"
    : "";
}

// ---- Floor tab: one clean, live picture of the whole floor ----
// Synthetic feeds stand in for room + hallway cameras, inventory, EHR and audio. Nothing real is connected.
const onFloor = () => page === "Floor",
  sideOpen = () => !!(panel || room || layer === "Needs Attention"),
  shiftStart = () => (day ? 420 : live ? live.start : 1140),
  viewT = () => (tv == null ? (liveT == null ? shift : liveT) : tv),
  liveEdge = () => (liveT == null ? shift : liveT),
  feedClock = () => (tv == null ? "Live · " + clock(Math.floor(viewT())) : "Replay · " + clock(Math.floor(tv))),
  feeds = [
    ["cctv", "Room cams"],
    ["video", "Hallway cams"],
    ["package", "Inventory"],
    ["database", "EHR"],
    ["mic", "Audio"],
  ];
function feedStrip() {
  let on = allFeeds();
  return (
    '<button class="sources" aria-label="Data sources: ' + on.map((f) => f[1]).join(", ") + '" onclick="panel=panel===\'sources\'?\'\':\'sources\';render()">' +
    '<i class="dot"></i>' + on.length + " sources live</button>"
  );
}
// Sources that feed the floor picture. The five built-ins are simulated; extra ones are a demo (stored in this browser).
const moreFeeds = [
    ["bell-ring", "Nurse call", "Call lights and bed-exit alarms"],
    ["radio", "Badge location", "Where staff are, from RTLS badges"],
    ["bed", "Bed sensors", "Occupancy, rails and weight"],
    ["pill", "Med cabinet", "Pulls and overrides from the dispensing cabinet"],
    ["watch", "Wearables", "Continuous vitals from patch monitors"],
    ["calendar-clock", "Staffing schedule", "Who is on, breaks and floats"],
  ],
  feedNotes = {
    "Room cams": "Who enters each room and when",
    "Hallway cams": "Staff and equipment moving between rooms",
    Inventory: "Pumps, monitors and carts by location",
    EHR: "Orders, tasks, vitals and notes",
    Audio: "Call bells and spoken requests at the station",
  };
let addedFeeds = JSON.parse(localStorage.getItem("rensora-sources") || "[]");
const allFeeds = () => feeds.concat(moreFeeds.filter((f) => addedFeeds.includes(f[1]))),
  saveFeeds = () => localStorage.setItem("rensora-sources", JSON.stringify(addedFeeds));
function addFeed(name) {
  addedFeeds = addedFeeds.includes(name) ? addedFeeds.filter((n) => n !== name) : [...addedFeeds, name];
  saveFeeds();
  render();
  toast(addedFeeds.includes(name) ? name + " added. Its events now show on the floor (demo)." : name + " removed.");
}
function sourcesPanel() {
  let row = ([ic, name, note], extra) =>
    '<li class="src">' + icon(ic) + "<div><b>" + name + "</b><small>" + (note || feedNotes[name] || "") + "</small></div>" +
    (extra
      ? b(addedFeeds.includes(name) ? "Remove" : "Add", "addFeed('" + name + "')", addedFeeds.includes(name) ? "bare" : "")
      : '<span class="live-dot" title="Live (simulated)"></span>') + "</li>";
  let off = moreFeeds.filter((f) => !addedFeeds.includes(f[1]));
  return (
    back("Sources") +
    p("Everything you see on the floor is built from these feeds. All are simulated in this demo.") +
    '<ul class="srcs">' + feeds.map((f) => row(f, false)).join("") +
    moreFeeds.filter((f) => addedFeeds.includes(f[1])).map((f) => row(f, true)).join("") + "</ul>" +
    (off.length ? sub("Add a source") + '<ul class="srcs">' + off.map((f) => row(f, true)).join("") + "</ul>" : "")
  );
}
const chatting = () => onFloor() && !room && panel === "answer";
// The one sentence at the top of the floor: how is my floor right now?
function hero() {
  let n = attentionList().length,
    words = ["Nothing", "One thing", "Two things", "Three things", "Four things", "Five things", "Six things"],
    w = words[n] || n + " things",
    filled = rooms.filter((r) => !vacant(r)).length,
    on = names.filter((_, i) => i !== out).length,
    line =
      n === 0
        ? "A calm floor. <br>Nothing needs you."
        : n === 1
          ? "A calm floor. <br><em>One thing</em> needs you."
          : "<em>" + w + "</em> need you" + (day ? "." : " <br>tonight."),
    when = tv == null ? "Live" : "Replay · " + clock(Math.floor(tv));
  // red only when something is urgent; routine work (like discharges) reads in ochre
  if (!attentionList().some((r) => (day ? false : live ? live.alerts[r]?.priority === "stat" : r === 6)))
    line = line.replace("<em>", '<em class="calm">');
  return (
    '<div class="hero"><div class="eyebrow">' + (tv == null ? '<i class="pulse"></i>' : "") +
    placePicker() + (tv == null ? "" : '<span class="when">' + when + "</span>") + "</div></div>"
  );
}
// Pick the building, then the floor to see. Only 5 West is wired to the simulation in this demo.
const buildings = [
  { name: "West Tower", floors: [["3", "ICU"], ["4", "Step-down"], ["5", "Med-Surg", true], ["6", "Oncology"]] },
  { name: "East Tower", floors: [["2", "Labor & Delivery"], ["3", "Pediatrics"], ["4", "Med-Surg"]] },
  { name: "North Pavilion", floors: [["1", "Emergency"], ["2", "Surgery"]] },
];
let picker = null, pickB = 0;
function placePicker() {
  let menu = "";
  if (picker === "b")
    menu = '<div class="pickmenu" role="menu">' + buildings.map((x, i) =>
      '<button role="menuitem" class="' + (i === pickB ? "on" : "") + '" onclick="event.stopPropagation();pickB=' + i + ';picker=\'f\';render()">' +
      "<span>" + x.name + "</span>" + (i === pickB ? icon("check") : "") + "</button>").join("") + "</div>";
  if (picker === "f")
    menu = '<div class="pickmenu" role="menu"><div class="pickhead">' + buildings[pickB].name + "</div>" + buildings[pickB].floors.map((f) =>
      '<button role="menuitem" class="' + (f[2] ? "on" : "off") + '" onclick="event.stopPropagation();pickFloor(' + !!f[2] + ')">' +
      "<span><b>" + f[0] + "</b>" + f[1] + "</span>" + (f[2] ? icon("check") : "<small>Not connected</small>") + "</button>").join("") + "</div>";
  let fl = pickB === 0 ? "Floor 5 · Med-Surg" : "Pick a floor";
  let bm = picker === "b" ? menu : "", fm = picker === "f" ? menu : "";
  return '<span class="picker">' +
    '<span class="pickwrap"><button class="pick" aria-haspopup="menu" aria-expanded="' + (picker === "b") + '" onclick="event.stopPropagation();picker=picker===\'b\'?null:\'b\';render()">' + buildings[pickB].name + icon("chevron-down") + "</button>" + bm + "</span>" + '<span class="slash">/</span>' +
    '<span class="pickwrap"><button class="pick" aria-haspopup="menu" aria-expanded="' + (picker === "f") + '" onclick="event.stopPropagation();picker=picker===\'f\'?null:\'f\';render()">' + fl + icon("chevron-down") + "</button>" + fm + "</span>" +
    "</span>";
}
function pickFloor(ok) {
  picker = null;
  if (!ok) { pickB = 0; toast("Only Floor 5 Med-Surg is connected in this demo"); }
  render();
}
document.addEventListener("click", (e) => { if (picker && !e.target.closest?.(".picker")) { picker = null; if (pickB !== 0) pickB = 0; render(); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && picker) { picker = null; pickB = 0; render(); } });
// What happened / is scheduled during the shift, for the timeline under the map.
function marks() {
  let start = shiftStart(),
    out = [];
  if (live)
    for (let n in live.log)
      for (let t of live.log[n])
        if (t.kind === "rapid_assessment" || t.kind === "give_med" || t.kind === "bed_turnover")
          out.push({ at: start + Number(t.t), n: +n, k: t.kind === "rapid_assessment" ? "hot" : t.kind === "give_med" ? "med" : "bed", what: kindName(t) });
  if (!live && !day)
    out.push({ at: 1195, n: 6, k: "hot", what: "Pain reassessment" }, { at: 1220, n: 9, k: "bed", what: "Transport" });
  if (day) discharges.forEach(([n, t], i) => out.push({ at: 480 + i * 45, n, k: "bed", what: "Discharge · " + t }));
  return out.filter((m) => m.at >= start && m.at <= start + 720);
}
function timelineBar() {
  let start = shiftStart(),
    pct = (m) => (((m - start) / 720) * 100).toFixed(2) + "%",
    seen = new Set();
  return (
    '<div class="timeline"><div class="track">' +
    marks()
      .filter((m) => {
        let key = m.k + Math.round((m.at - start) / 6);
        return seen.has(key) ? false : seen.add(key);
      })
      .map((m) => '<i class="' + m.k + '" style="left:' + pct(m.at) + '" title="' + clock(m.at) + " · " + roomName(m.n) + " · " + esc(m.what) + '"></i>')
      .join("") +
    '<b class="now" style="left:' + pct(liveEdge()) + '" title="Live"></b>' +
    '<input type="range" aria-label="Scrub through the shift" min="' + start + '" max="' + (start + 720) +
    '" step="1" value="' + Math.floor(viewT()) + '" onchange="scrub(+this.value)"></div>' +
    '<div class="ticks"><span>' + clock(start) + "</span><span>" +
    (tv == null ? "" : b("Back to live", "tv=null;render()", "link")) +
    "</span><span>" + clock(start + 720) + "</span></div></div>"
  );
}
// Where each nurse is at the viewed minute: mostly in their rooms, sometimes at their station.
// Each nurse loops: walk (first ~4 min of a 15-min block), then stays in a room or at their station.
function waypoint(i, k) {
  let mine = roster(i);
  return !mine.length || k % 3 === 0 ? { at: pts[i], room: 0 } : { at: coords(mine[k % mine.length]), room: mine[k % mine.length] };
}
function whereIs(i, t = viewT()) {
  let u = t + i * 7,
    k = Math.floor(u / 15),
    p = (u % 15) / 4,
    a = waypoint(i, k - 1).at,
    z = waypoint(i, k).at;
  if (p >= 1) return z;
  let e = p * p * (3 - 2 * p);
  return [a[0] + (z[0] - a[0]) * e, a[1] + (z[1] - a[1]) * e];
}
function gearList() {
  let occ = rooms.filter((n) => !vacant(n)),
    sick = occ.filter((n) => acuity(n) >= 4).concat(occ).slice(0, 4),
    t = Math.floor(viewT() / 30),
    hall = [[38, 58], [64, 40], [50, 50]];
  return [
    ...sick.map((n, i) => ["IV pump " + (i + 1), "droplet", coords(n), n]),
    ["Portable monitor", "monitor", coords(attentionList()[0] || occ[t % occ.length]), attentionList()[0] || 0],
    ["Wheelchair 1", "accessibility", hall[t % 3], 0],
    ["Wheelchair 2", "accessibility", coords(occ[(t * 5) % occ.length]), 0],
    ["Crash cart", "heart-pulse", [57, 47], 0],
    ["Supply cart", "package", hall[(t + 1) % 3], 0],
  ];
}
function picture() {
  let all = layer === "All areas",
    html = "";
  if (zone) html += rooms.filter((n) => station(n) === zone).map((n) => spot(...coords(n), "zone z" + zone)).join("");
  // room state tint: needs attention (red/amber), being cleaned (blue), empty and ready (green)
  if (all || layer === "Needs Attention")
    for (let n of rooms) {
      if (live && vacant(n)) html += spot(...coords(n), bedState(n) === "Needs cleaning" ? "clean" : "ok faint");
    }
  if (layer === "Equipment")
    html += gearList()
      .map(([name, ic, [x, y]], i) =>
        '<button class="gear" data-gear="' + i + '" style="--x:' + (x + 1.6) + "%;--y:" + (y + 2.5) + '%" title="' + name + '" aria-label="' + name + '" onclick="device(\'' + name + "')\">" + icon(ic) + "</button>",
      )
      .join("");
  if (all || layer === "Staff")
    html += names
      .map((name, i) => {
        if (i === out) return "";
        let [x, y] = whereIs(i);
        return (
          '<button class="who' + (layer === "Staff" ? " big" : "") + '" data-who="' + i + '" style="--x:' + (x - 1.4) + "%;--y:" + (y - 1) + '%" aria-label="' + esc(name) + ", " + roleOf(i) +
          '" onclick="view(\'staff\',' + i + ')"><i></i><span>' + esc(name.split(" ")[0]) + "</span></button>"
        );
      })
      .join("");
  if (all || layer === "Needs Attention")
    html += attentionList()
      .slice(0, layer === "Needs Attention" ? 12 : 4)
      .map((n) => {
        let hot = day ? false : live ? live.alerts[n]?.priority === "stat" : n === 6;
        return spot(...coords(n), hot ? "red" : "") + pin(...coords(n), num(n) + " · " + issue(n), "view('room'," + n + ")", (hot ? "hot" : "warm") + (fresh.has(n) ? " fresh" : ""));
      })
      .join("");
  return html;
}

// ---- Live stream: the synthetic shift plays like a live feed (1 shift minute per second) ----
let liveT = null,
  fresh = new Set(),
  lastKey = "",
  lastStops = {};
const SPEED = 1,
  TICK = 250;
function startStream() {
  let start = shiftStart(),
    first = live ? Math.min(...Object.values(live.alerts).map((a) => Number(a.t))) : 0;
  // join the stream a few minutes before the first thing worth seeing happens
  liveT = live && isFinite(first) ? start + Math.max(0, first - 6) : shift - 10;
  shift = Math.floor(liveT);
  lastKey = streamKey();
  setInterval(tick, TICK);
}
function liveBadge() {
  return tv == null
    ? '<span class="live-badge"><i></i>LIVE</span>'
    : '<span class="live-badge replay">' + icon("history") + "REPLAY</span>";
}
function scrub(v) {
  tv = v >= liveEdge() - 1 ? null : v;
  fresh.clear();
  lastKey = streamKey();
  render();
}
function streamKey() {
  return attentionList().join() + "|" + layer + "|" + (tv == null);
}
function caption(text) {
  let el = document.querySelector(".feedline");
  if (!el) return;
  el.textContent = text;
  el.classList.remove("show");
  void el.offsetWidth;
  el.classList.add("show");
}
function tick() {
  let step = (SPEED * TICK) / 1000,
    start = shiftStart(),
    end = live && !day ? live.shift : start + 720;
  liveT += step;
  if (liveT > end) liveT = start; // the synthetic feed loops back to the start of the shift
  if (tv != null) {
    tv += step;
    if (tv >= liveT) tv = null;
  }
  shift = Math.floor(viewT());
  if (setup || page !== "Floor" || room) return;
  let busy = document.activeElement && document.activeElement.matches("input, select, textarea"),
    key = streamKey();
  if (key !== lastKey && !busy) {
    let now = attentionList();
    fresh = new Set(now.filter((n) => !lastKey.split("|")[0].split(",").includes(String(n))));
    if (fresh.size && tv == null) caption("New · " + roomName([...fresh][0]) + " · " + issue([...fresh][0]));
    lastKey = key;
    return render();
  }
  // light updates: clock, people walking, camera captions
  document.querySelectorAll("[data-clock]").forEach((el) => (el.textContent = clock(Math.floor(viewT()))));
  let fc = document.querySelector("[data-feedclock]");
  if (fc) fc.textContent = feedClock();
  let r = document.querySelector(".timeline input");
  if (r && document.activeElement !== r) r.value = Math.floor(viewT());
  let nowMark = document.querySelector(".timeline .now");
  if (nowMark) nowMark.style.left = (((liveEdge() - start) / 720) * 100).toFixed(2) + "%";
  let gear = gearList();
  document.querySelectorAll("[data-gear]").forEach((el) => {
    let [x, y] = gear[+el.dataset.gear][2];
    el.style.setProperty("--x", x + 1.6 + "%");
    el.style.setProperty("--y", y + 2.5 + "%");
  });
  document.querySelectorAll("[data-who]").forEach((el) => {
    let i = +el.dataset.who,
      [x, y] = whereIs(i);
    el.style.setProperty("--x", x - 1.4 + "%");
    el.style.setProperty("--y", y - 1 + "%");
    // a camera "sees" the nurse arrive somewhere new
    let u = viewT() + i * 7,
      k = Math.floor(u / 15),
      stop = waypoint(i, k);
    if ((u % 15) / 4 >= 1 && lastStops[i] !== k) {
      if (lastStops[i] != null && tv == null && (k + i) % 2 === 0)
        caption(stop.room ? "Room cam · " + names[i].split(" ")[0] + " entered " + roomName(stop.room) : "Hallway cam · " + names[i].split(" ")[0] + " back at Station " + (stations[i] || ""));
      lastStops[i] = k;
    }
  });
}

// ---- Look around the floor: drag to move it, scroll or pinch to zoom, double-click to reset ----
let panX = 0,
  panY = 0,
  rotZ = 0, // twist, degrees
  tilt = 0, // lean back, degrees
  drag = null;
const TMAX = 55;
function mapTransform() {
  return "translate(" + panX + "px," + panY + "px) perspective(1600px) rotateX(" + tilt + "deg) rotateZ(" + rotZ + "deg) scale(" + zoom * turnFit() + ")";
}
// shrink the floor while it's turned so the whole floor stays in view
function turnFit() {
  let m = document.querySelector(".stage .map"),
    k = m ? m.offsetWidth / Math.max(1, m.offsetHeight) : 1.78,
    t = (rotZ * Math.PI) / 180,
    c = Math.abs(Math.cos(t)),
    sn = Math.abs(Math.sin(t));
  return Math.min(1, 1 / (c + sn / k), 1 / (c + sn * k));
}
const viewMoved = () => !!(panX || panY || rotZ || tilt || zoom !== 1);
const ZMIN = 0.6,
  ZMAX = 3;
function placeMap() {
  let m = document.querySelector(".stage .map");
  if (m) { m.style.transform = mapTransform(); m.style.setProperty("--iz", Math.max(1 / (zoom * turnFit()), 0.55)); m.style.setProperty("--rz", rotZ + "deg"); }
  document.querySelector(".layout")?.classList.toggle("moved", viewMoved());
  document.querySelector(".dial")?.style.setProperty("--rz", rotZ + "deg");
}
document.addEventListener("pointerdown", (e) => {
  let st = e.target.closest(".stage");
  if (!st || (e.button !== 0 && e.button !== 2) || e.target.closest("button, a, input, .dial")) return;
  // plain drag moves the floor; right-drag (or Shift/Option + drag) twists and tilts it
  let twist = e.button === 2 || e.shiftKey || e.altKey;
  drag = { x: e.clientX, y: e.clientY, px: panX, py: panY, rz: rotZ, t: tilt, twist, moved: false, id: e.pointerId };
});
document.addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  let dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  drag.moved = true;
  document.body.classList.add("panning");
  if (drag.twist) {
    rotZ = drag.rz + dx * 0.35;
    tilt = Math.min(TMAX, Math.max(0, drag.t - dy * 0.25));
  } else {
    panX = drag.px + dx;
    panY = drag.py + dy;
  }
  placeMap();
});
document.addEventListener("contextmenu", (e) => { if (e.target.closest(".stage")) e.preventDefault(); });
// Safari trackpad: two-finger rotate twists, pinch zooms
let gest = null;
document.addEventListener("gesturestart", (e) => { if (!e.target.closest?.(".stage, .canvas")) return; e.preventDefault(); gest = { rz: rotZ, z: zoom }; });
document.addEventListener("gesturechange", (e) => {
  if (!gest) return;
  e.preventDefault();
  rotZ = gest.rz + e.rotation;
  zoom = Math.min(ZMAX, Math.max(ZMIN, gest.z * e.scale));
  placeMap();
});
document.addEventListener("gestureend", () => (gest = null));
// keys: ← → twist, ↑ ↓ tilt, 0 resets (when not typing)
document.addEventListener("keydown", (e) => {
  if (!document.querySelector(".stage .map") || e.target.closest?.("input, textarea, select")) return;
  let k = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
  if (e.key === "0") { rotZ = tilt = panX = panY = 0; zoom = 1; }
  else if (k) { rotZ += k[0]; tilt = Math.min(TMAX, Math.max(0, tilt + k[1])); }
  else return;
  e.preventDefault();
  let m = document.querySelector(".stage .map");
  if (m) { m.style.transition = "transform var(--slow) var(--ease)"; placeMap(); setTimeout(() => (m.style.transition = ""), 400); }
});
document.addEventListener("pointerup", () => {
  if (drag && drag.moved) setTimeout(() => document.body.classList.remove("panning"), 0);
  drag = null;
});
// a drag shouldn't also count as a click on a room or a person
document.addEventListener("click", (e) => { if (document.body.classList.contains("panning")) { e.stopPropagation(); e.preventDefault(); } }, true);
document.addEventListener(
  "wheel",
  (e) => {
    let st = e.target.closest(".stage, .canvas");
    if (!st || !document.querySelector(".stage .map") || e.target.closest("aside, form, .tools, .bottom")) return;
    e.preventDefault();
    // trackpad: two-finger swipe sideways twists the floor (pinch still zooms)
    if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      rotZ -= e.deltaX * 0.25;
      placeMap();
      return;
    }
    let m = document.querySelector(".stage .map"),
      r = m.getBoundingClientRect(),
      cx = e.clientX - (r.left + r.width / 2),
      cy = e.clientY - (r.top + r.height / 2),
      z = Math.min(ZMAX, Math.max(ZMIN, zoom * Math.exp(-e.deltaY * 0.0015))),
      k = z / zoom;
    // keep the point under the cursor still while zooming
    panX -= cx * (k - 1);
    panY -= cy * (k - 1);
    zoom = z;
    placeMap();
  },
  { passive: false },
);
document.addEventListener("dblclick", (e) => {
  if (!e.target.closest(".stage") || e.target.closest("button")) return;
  zoom = 1;
  panX = panY = rotZ = tilt = 0;
  let m = document.querySelector(".stage .map");
  if (m) { m.style.transition = "transform var(--slow) var(--ease)"; placeMap(); setTimeout(() => (m.style.transition = ""), 400); }
});
// Esc closes the chat column
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && typeof chatting === "function" && chatting()) go("Floor");
});

// Turn dial: grab the knob and turn it like a dial (for browsers that don't pass the trackpad rotate gesture)
let dialDrag = null;
const dialAngle = (el, e) => {
  let r = el.getBoundingClientRect();
  return (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI;
};
document.addEventListener("pointerdown", (e) => {
  let d = e.target.closest(".dial");
  if (!d) return;
  e.preventDefault();
  d.setPointerCapture?.(e.pointerId);
  dialDrag = { el: d, a: dialAngle(d, e), rz: rotZ };
  d.classList.add("turning");
});
document.addEventListener("pointermove", (e) => {
  if (!dialDrag) return;
  let a = dialAngle(dialDrag.el, e),
    da = a - dialDrag.a;
  if (da > 180) da -= 360;
  if (da < -180) da += 360;
  dialDrag.a = a;
  dialDrag.rz += da;
  rotZ = dialDrag.rz;
  placeMap();
});
document.addEventListener("pointerup", () => {
  if (dialDrag) dialDrag.el.classList.remove("turning");
  dialDrag = null;
});
document.addEventListener("dblclick", (e) => {
  if (!e.target.closest(".dial")) return;
  rotZ = 0;
  let m = document.querySelector(".stage .map");
  if (m) { m.style.transition = "transform var(--slow) var(--ease)"; placeMap(); setTimeout(() => (m.style.transition = ""), 400); }
});
