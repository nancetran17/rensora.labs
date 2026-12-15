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
const names = [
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
  station = (n) => "ABC"[Math.floor((n - 1) / 8)],
  owner = (n) => (n === 6 ? 0 : n === 4 ? 1 : Math.floor((n - 1) / 4)),
  roomName = (n) => "Room " + num(n),
  bedId = (n) => "5W-" + num(n),
  patientId = (n) => "P-0" + num(n),
  acuity = (n) =>
    [2, 3, 2, 4, 1, 3, 2, 2, 3, 2, 4, 2, 1, 3, 2, 3, 2, 2, 4, 1, 3, 2][n - 1],
  dialog = $("dialog");
let page = "Floor",
  panel = "",
  layer = "All areas",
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
  playing,
  toastTimer;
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
  question = "";
  hits = [];
  layer = "All areas";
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
function view(a, n = 0) {
  question = "";
  hits = [];
  panel = a;
  room = a === "room" ? n : 0;
  if (a === "staff") nurse = n;
  zoom = 1;
  render();
}
function askBar() {
  let qs =
    page === "Simulate"
      ? [float, sick, ed]
      : room
        ? ["Who is assigned?", "Show room activity", attention]
        : [
            "Where is P-006?",
            "Who has 5W-12?",
            "What’s next for RN B?",
            "Uncovered beds",
            attention,
            sick,
          ];
  return (
    '<form onsubmit="event.preventDefault();ask(this.q.value)">' +
    icon("activity") +
    '<input name="q" autocomplete="off" aria-label="Ask Rensora" value="' +
    esc(question) +
    '" placeholder="' +
    (page === "Simulate"
      ? "Ask another what-if…"
      : room
        ? "Ask about " + roomName(room) + "…"
        : "Ask about this floor…") +
    '"><button aria-label="Ask">' +
    icon("arrow-right") +
    '</button><div id="suggest">' +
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
function coords(n) {
  if (n === 6) return [16, 82];
  if (n === 9) return [81, 43];
  let i = [
    1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
    24,
  ].indexOf(n);
  return i < 12
    ? [8 + i * 6.1, 64 - i * 4.5]
    : [35 + (i - 12) * 5.7, 79 - (i - 12) * 4.3];
}
function map(content, r = false) {
  return (
    '<div class="map ' +
    (r ? "room" : "") +
    '" style="transform:scale(' +
    zoom +
    ')">' +
    content +
    "</div>"
  );
}
function floor() {
  if (room > 22)
    return map(
      spot(...coords(room), "ok") +
        pin(
          ...coords(room),
          roomName(room) + " · Ready",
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
      let [x, y] = coords(n);
      let on = hits.includes(n);
      return (
        (on ? spot(x, y, "ask") : "") +
        '<button class="hit' +
        (on ? " match" : "") +
        '" title="' +
        roomName(n) +
        '" aria-label="' +
        roomName(n) +
        (on ? " · matches your question" : "") +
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
  if (!day && !done)
    html +=
      spot(16, 82, "red") +
      pin(16, 82, "06 · 45m overdue", "view('room',6)", "hot");
  if (!day && !booked)
    html +=
      spot(81, 44) + pin(81, 44, "09 · Transport", "view('room',9)", "warm");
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
  return day
    ? discharges.find((d) => d[0] === n)?.[1] || ""
    : n === 6 && !done
      ? "Pain reassessment"
      : n === 9 && !booked
        ? "Transport not booked"
        : "";
}
function task(n) {
  let title = issue(n);
  if (!title) return "";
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
          ? b(contact ? "View message" : "Contact Kim", "message()", "green") +
            b("Task log", "historyLog(6)")
          : b("Book transport", "book()") +
            b("Order log", "historyLog(9)", "bare"),
    ) +
    "</section>"
  );
}
function book() {
  booked = true;
  render();
  toast("Demo transport booked · Room 09");
}
function message() {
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
    day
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
    .concat([[day ? "7:00 AM" : "7:00 PM", names[owner(n)] + " assigned"]])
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
      (i === 3 ? "Float RN" : "RN") +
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
  return rooms.filter((n) => owner(n) === i && n <= 22);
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
      p("5 West · As of " + clock(shift)) +
      answer +
      b("Ask another question", "$('input[name=q]').focus()", "link")
    );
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
        (nurse === 3 ? "Float RN" : "RN") +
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
      tag("Station " + station(room)) +
      (room > 22
        ? h("Vacant · Ready")
        : sub(
            "Occupied · Patient " +
              patientId(room) +
              " · Acuity " +
              acuity(room),
          ) +
          (out === owner(room)
            ? '<div class="label redtext">Uncovered · ' +
              names[out] +
              " called out</div>"
            : b(
                "Assigned to " + names[owner(room)] + ", RN →",
                "view('staff'," + owner(room) + ")",
                "link",
              ))) +
      task(room) +
      (room === 6 && contact && !done && !day
        ? b("Confirm completion", "done=true;render()")
        : "") +
      sub("Recent activity") +
      events(room)
    );
  if (page === "Team")
    return (
      h("Care team") +
      p("5 West · 6 nurses on shift") +
      names.map((_, i) => staff(i)).join("") +
      (!day && moved < 0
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
  let items = rooms.filter(issue);
  return (
    h(
      (day ? "Discharge rush" : "Needs attention") +
        ' <span class="count">' +
        items.length +
        "</span>",
    ) +
    (day
      ? p("Six orders signed · Two patients ready") +
        b("Compare transport coverage", "simulation('transport')", "green") +
        items.map(roomLink).join("")
      : items.map(task).join("") || p("All open items resolved.")) +
    (!day && !decline && moved < 0
      ? b(
          icon("users") + "Review incoming admissions" + icon("chevron-right"),
          "move()",
          "full",
        )
      : moved >= 0
        ? staff(moved)
        : "") +
    '<section class="summary">' +
    sub("Floor summary") +
    row("Occupied beds", "<b>22 / 24</b>") +
    row("Nurses on shift", "<b>" + (out < 0 ? 6 : 5) + "</b>") +
    row(
      "<small>Synthetic demo</small>",
      b("Reset shift", "location.reload()", "link"),
    ) +
    "</section>"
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
  let items = rooms.filter(issue);
  if (n && n <= 24) {
    hits = [n];
    answer = bedCard(n) + sub("Recent activity") + events(n);
  }
  else if (/help kim|take.*admit|available nurse|can help/.test(q))
    answer =
      sub("Review float coverage") +
      staff(3) +
      (!day && moved < 0 ? b("Review proposal", "move()", "green") : "");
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
    if (/overdue|late/.test(q)) items = items.filter((n) => n === 6 && !day);
    hits = items;
    answer = h(items.length + " open items") + items.map(task).join("");
  } else if (/staff|nurse|team/.test(q)) return go("Team");
  else if (/beds|occup|capacity/.test(q))
    answer = h("2 beds available") + roomLink(23) + roomLink(24);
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
  return n > 22 || out === owner(n) ? -1 : owner(n);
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
    (n > 22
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
    if (pat && (n < 1 || n > 22))
      return show(
        '<section class="card">' +
          h(esc(pat[0].toUpperCase()) + " isn’t on 5 West") +
          p("Patients on this floor are P-001 to P-022, one per occupied room.") +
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
    let beds = rooms.filter((n) => n <= 22 && cover(n) < 0);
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
      group("<h1>5 West / Med–Surg</h1>" + tag("Forecast")) +
      '</div><div class="stage">' +
      projected(0) +
      "</div></div><aside>" +
      h(clock(minute) + " forecast") +
      p("Night shift · Current staffing") +
      sub("3 ED arrivals at 11 PM") +
      p(
        "Explore how the admissions queue changes with an additional nurse at Station C.",
      ) +
      metrics(0) +
      b("Compare plans →", "page='Simulate';render()", "green wide") +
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
function toggleDay() {
  moved = -1;
  decline = false;
  day = !day;
  shift = day ? 670 : 1240;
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
      ["Census / capacity", "22 / 24"],
      ["Beds ready now", () => (day ? discharges.filter((d) => d[1] === "Ready").length : 2)],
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
function render() {
  dialog.close();
  if (setup) {
    $("header").innerHTML =
      '<div class="brand"><span class="logo">' +
      icon("activity") +
      "</span>Rensora Labs</div>" +
      tag("Setup · step " + (setup.step + 1) + " of 3");
    $("main").innerHTML = onboarding();
    lucide.createIcons();
    return;
  }
  $("header").innerHTML =
    '<div class="brand"><span class="logo">' +
    icon("activity") +
    "</span>Rensora Labs</div><nav>" +
    ["Floor", "Predict", "Simulate", "Team", "Handoff"]
      .map((v, i) =>
        b(
          icon(
            [
              "layers",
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
          clock(shift) +
          icon("chevron-down"),
        "toggleDay()",
        "bare time",
      ) +
        '<button class="avatar" aria-label="Profile: ' +
        (profile ? profile.persona : "Set up") +
        ' (change setup)" onclick="startSetup()">' +
        (profile ? profile.persona.split(" ").map((w) => w[0]).join("") : "NK") +
        "</button>",
    );
  $("main").innerHTML = ["Simulate", "Predict"].includes(page)
    ? simulationUI()
    : '<div class="layout"><div class="canvas"><div class="asktop">' +
      askBar() +
      '</div><div class="tools">' +
      group(
        (room ? b(icon("arrow-left"), "go('Floor')", "bare") : "") +
          "<h1>5 West / " +
          (room ? roomName(room) : "Med–Surg") +
          "</h1>" +
          tag(panel === "draft" ? "Preview" : '<i class="dot"></i> Demo'),
      ) +
      (room || panel === "draft"
        ? ""
        : '<div class="tabs">' +
          ["All areas", "Staff", "Equipment", "Alerts"]
            .map((v, i) =>
              b(
                icon(["layout-grid", "users", "monitor", "bell"][i]) + v,
                "layer='" + v + "';panel='';page='Floor';render()",
                v === layer ? "on" : "",
              ),
            )
            .join("") +
          "</div>") +
      pinned() +
      '</div><div class="stage">' +
      floor() +
      '</div><div class="bottom"><div class="zoom">' +
      b(icon("plus"), "zoom=Math.min(1.6,zoom+.2);render()") +
      b(icon("minus"), "zoom=Math.max(.6,zoom-.2);render()") +
      b(icon("maximize"), "zoom=1;render()") +
      "</div></div></div><aside>" +
      sidebar() +
      "</aside></div>";
  lucide.createIcons();
}
render();
