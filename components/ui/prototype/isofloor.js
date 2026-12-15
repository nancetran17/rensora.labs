// Isometric floor drawn in code (no picture), so the people on it can actually walk.
// Grid units: the floor is 48 wide (x, along the corridor) and 14 deep (y). Rooms 1-12 sit above the
// corridor (y 0-5), rooms 13-24 below it (y 9-14); the corridor runs y 5-9 with stations A, B and C.
// Everything is synthetic. app.js decides what goes on the floor; this file only knows how to draw it.
const ISO = { W: 48, D: 14, c: 0.866, s: 0.5, wall: 0.9, lane: 8.4, vb: [-2, -27, 58, 36] };
const isoP = (x, y, z = 0) => [(x + y) * ISO.c, (y - x) * ISO.s - z];
const isoPct = (x, y, z = 0) => {
  let [sx, sy] = isoP(x, y, z);
  return [((sx - ISO.vb[0]) / ISO.vb[2]) * 100, ((sy - ISO.vb[1]) / ISO.vb[3]) * 100];
};
const pts2 = (list) => list.map(([x, y, z]) => isoP(x, y, z).map((v) => v.toFixed(3)).join(",")).join(" ");
const isoRoom = (n) => {
  let top = n <= 12,
    x0 = ((top ? n : n - 12) - 1) * 4;
  return { top, x0, x1: x0 + 4, y0: top ? 0 : 9, y1: top ? 5 : 14 };
};
const isoBed = (n) => {
  let r = isoRoom(n);
  return [r.x0 + 2, r.top ? 2 : 12];
};
const isoDoor = (n) => {
  let r = isoRoom(n);
  return [r.x0 + 2, r.top ? 5 : 9];
};
const ISO_DESK = { A: 8, B: 24, C: 40 };
const isoRoomCenter = (n) => {
  let r = isoRoom(n);
  return [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
};

// A box (bed, desk, cart) as three visible faces.
function isoBox(x, y, w, d, h, fill, cls = "") {
  let top = [[x, y, h], [x + w, y, h], [x + w, y + d, h], [x, y + d, h]],
    front = [[x, y + d, 0], [x + w, y + d, 0], [x + w, y + d, h], [x, y + d, h]],
    side = [[x, y, 0], [x, y + d, 0], [x, y + d, h], [x, y, h]];
  return (
    '<g class="' + cls + '">' +
    '<polygon points="' + pts2(side) + '" fill="' + fill[2] + '"/>' +
    '<polygon points="' + pts2(front) + '" fill="' + fill[1] + '"/>' +
    '<polygon points="' + pts2(top) + '" fill="' + fill[0] + '"/>' +
    "</g>"
  );
}
// A wall from (x0,y0) to (x1,y1), extruded up.
function isoWall(x0, y0, x1, y1, h = ISO.wall) {
  let along = y0 === y1,
    face = [[x0, y0, 0], [x1, y1, 0], [x1, y1, h], [x0, y0, h]];
  return (
    '<polygon class="wall" points="' + pts2(face) + '" fill="' + (along ? "#e3e8e5" : "#d3dad6") + '"/>' +
    '<polyline points="' + pts2([[x0, y0, h], [x1, y1, h]]) + '" class="cap"/>'
  );
}

// state(n) -> "hot" | "warm" | "clean" | "ok" | "" ; extra(n) -> true when the room matches a question
function isoScene({ state, match, label, gear, people }) {
  let floorTiles = "",
    things = []; // [depth, svg]
  // slab and its edge
  floorTiles +=
    '<polygon points="' + pts2([[0, 14, 0], [48, 14, 0], [48, 14, -0.7], [0, 14, -0.7]]) + '" fill="#d9e0dc"/>' +
    '<polygon points="' + pts2([[0, 0, 0], [0, 14, 0], [0, 14, -0.7], [0, 0, -0.7]]) + '" fill="#c7d0cb"/>' +
    '<polygon points="' + pts2([[0, 0, 0], [48, 0, 0], [48, 14, 0], [0, 14, 0]]) + '" fill="#f6f8f7"/>' +
    '<polygon points="' + pts2([[0, 5, 0], [48, 5, 0], [48, 9, 0], [0, 9, 0]]) + '" fill="#e9eeeb"/>';
  for (let n = 1; n <= 24; n++) {
    let r = isoRoom(n),
      st = state(n);
    floorTiles +=
      '<polygon class="tile ' + st + (match(n) ? " match" : "") + '" data-room="' + n + '" points="' +
      pts2([[r.x0 + 0.05, r.y0 + 0.05, 0], [r.x1 - 0.05, r.y0 + 0.05, 0], [r.x1 - 0.05, r.y1 - 0.05, 0], [r.x0 + 0.05, r.y1 - 0.05, 0]]) +
      '" onclick="view(\'room\',' + n + ')"><title>' + label(n) + "</title></polygon>";
    let [lx, ly] = isoP(r.x0 + 0.7, r.top ? r.y0 + 0.9 : r.y1 - 0.5);
    floorTiles += '<text class="rno" x="' + lx.toFixed(2) + '" y="' + ly.toFixed(2) + '">' + String(n).padStart(2, "0") + "</text>";
    // bed with pillow, chair
    let [bx, by] = isoBed(n);
    things.push([by - bx, isoBox(bx - 1, by - 0.6, 2, 1.2, 0.35, ["#ffffff", "#e6ebe8", "#d6ddd9"]) +
      isoBox(r.top ? bx + 0.55 : bx - 0.95, by - 0.45, 0.4, 0.9, 0.45, ["#eef3f7", "#dbe3ea", "#cbd5de"])]);
    things.push([by - bx - 0.5, isoBox(r.x0 + 0.4, r.top ? r.y0 + 0.5 : r.y1 - 1.1, 0.6, 0.6, 0.7, ["#e8ecf0", "#d4dbe1", "#c2cbd3"])]);
    // walls: partition on the left, back wall, corridor wall with a door gap
    let dx = r.x0 + 2;
    things.push([r.y0 - r.x0 - 0.1, isoWall(r.x0, r.y0, r.x0, r.y1)]);
    if (r.top) {
      things.push([r.y0 - (r.x0 + 2) - 2, isoWall(r.x0, 0, r.x1, 0)]);
      things.push([5 - dx + 0.01, isoWall(r.x0, 5, dx - 0.8, 5) + isoWall(dx + 0.8, 5, r.x1, 5)]);
    } else {
      things.push([9 - dx + 0.01, isoWall(r.x0, 9, dx - 0.8, 9) + isoWall(dx + 0.8, 9, r.x1, 9)]);
      things.push([14 - dx + 0.3, isoWall(r.x0, 14, r.x1, 14, 0.25)]);
    }
  }
  things.push([0 - 48, isoWall(48, 0, 48, 5)], [9 - 48, isoWall(48, 9, 48, 14)], [7 - 48, isoWall(48, 5, 48, 9, 0.25)]);
  // nurse stations
  for (let [k, x] of Object.entries(ISO_DESK)) {
    things.push([7 - x, isoBox(x - 1.6, 6.5, 3.2, 1, 0.6, ["#f2f5f3", "#cfdcd5", "#bccbc3"]) +
      '<text class="desk" x="' + isoP(x + 0.2, 7.6, 0.8)[0].toFixed(2) + '" y="' + isoP(x + 0.2, 7.6, 0.8)[1].toFixed(2) + '">Station ' + k + "</text>"]);
  }
  things.sort((a, b) => a[0] - b[0]);
  return (
    '<svg class="isofloor" viewBox="' + ISO.vb.join(" ") + '" role="img" aria-label="5 West floor, live">' +
    floorTiles +
    things.map((t) => t[1]).join("") +
    '<g class="movers">' + gear + people + "</g>" +
    "</svg>"
  );
}

// A nurse figure. Its position is set with isoPlace so app.js can move it every tick.
function isoPerson(i, name, tone) {
  return (
    '<g class="fig" data-fig="' + i + '" onclick="view(\'staff\',' + i + ')" role="button" aria-label="' + name + '">' +
    '<ellipse class="shadow" cx="0" cy="0" rx="0.42" ry="0.2"/>' +
    '<g class="sz"><g class="body">' +
    '<rect class="leg l" x="-0.2" y="-0.62" width="0.17" height="0.62" rx="0.07"/>' +
    '<rect class="leg r" x="0.03" y="-0.62" width="0.17" height="0.62" rx="0.07"/>' +
    '<rect class="torso" x="-0.3" y="-1.38" width="0.6" height="0.82" rx="0.22"/>' +
    '<circle class="head" cx="0" cy="-1.62" r="0.24" fill="' + tone + '"/>' +
    '<path class="cap" d="M-0.24 -1.68 a0.24 0.24 0 0 1 0.48 0 z"/>' +
    "</g></g>" +
    '<text class="tag" x="0" y="-2.75">' + name + "</text>" +
    "</g>"
  );
}
function isoGear(i, kind, name) {
  let shapes = {
    pump: '<line x1="0" y1="0" x2="0" y2="-1.5" class="pole"/><rect x="-0.18" y="-1.15" width="0.36" height="0.42" rx="0.06" fill="#5b9bf0"/>',
    chair: '<circle cx="-0.18" cy="-0.22" r="0.22" class="wheel"/><circle cx="0.22" cy="-0.15" r="0.14" class="wheel"/><rect x="-0.3" y="-0.75" width="0.5" height="0.42" rx="0.08" fill="#7c8a99"/>',
    crash: isoBoxAt(0.7, 0.45, 0.75, ["#ff6b5b", "#e63d2c", "#c9301f"]),
    cart: isoBoxAt(0.7, 0.45, 0.6, ["#f4f7fa", "#d5dde5", "#c3cdd7"]),
    monitor: '<line x1="0" y1="0" x2="0" y2="-1.2" class="pole"/><rect x="-0.3" y="-1.5" width="0.6" height="0.42" rx="0.06" fill="#1d2f3f"/><polyline points="-0.22,-1.28 -0.08,-1.28 -0.03,-1.4 0.04,-1.18 0.09,-1.28 0.22,-1.28" class="beat"/>',
  };
  return '<g class="eq" data-eq="' + i + '" onclick="device(\'' + name + '\')" role="button" aria-label="' + name + '"><title>' + name + "</title>" + (shapes[kind] || shapes.cart) + "</g>";
}
function isoBoxAt(w, d, h, fill) {
  let o = (x, y, z) => {
    let [sx, sy] = isoP(x, y, z),
      [ox, oy] = isoP(w / 2, d / 2, 0);
    return (sx - ox).toFixed(3) + "," + (sy - oy).toFixed(3);
  };
  return (
    '<polygon points="' + [o(0, 0, 0), o(0, d, 0), o(0, d, h), o(0, 0, h)].join(" ") + '" fill="' + fill[2] + '"/>' +
    '<polygon points="' + [o(0, d, 0), o(w, d, 0), o(w, d, h), o(0, d, h)].join(" ") + '" fill="' + fill[1] + '"/>' +
    '<polygon points="' + [o(0, 0, h), o(w, 0, h), o(w, d, h), o(0, d, h)].join(" ") + '" fill="' + fill[0] + '"/>'
  );
}
// Move a figure or piece of equipment to grid (x, y); flip it to face where it's walking.
function isoPlace(el, x, y, moving, faceLeft) {
  let [sx, sy] = isoP(x, y);
  el.style.transform = "translate(" + sx.toFixed(3) + "px," + sy.toFixed(3) + "px)" + (faceLeft ? " scale(-1,1)" : "");
  el.classList.toggle("walk", !!moving);
  let tag = el.querySelector(".tag");
  if (tag) tag.style.transform = faceLeft ? "scale(-1,1)" : "";
}

// Walking: a nurse goes from where they are, out the door, along the corridor, and into the next place.
function isoPath(a, b) {
  let lane = (p) => (p.door ? [p.door[0], ISO.lane] : [p.at[0], ISO.lane]),
    out = [a.at];
  if (a.door) out.push(a.door);
  out.push(lane(a), lane(b));
  if (b.door) out.push(b.door);
  out.push(b.at);
  return out;
}
function isoAlong(path, d) {
  for (let i = 1; i < path.length; i++) {
    let [x0, y0] = path[i - 1],
      [x1, y1] = path[i],
      len = Math.hypot(x1 - x0, y1 - y0);
    if (d <= len) {
      let f = len ? d / len : 0;
      return { x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f, dx: x1 - x0, dy: y1 - y0, moving: true };
    }
    d -= len;
  }
  let [x, y] = path[path.length - 1];
  return { x, y, dx: 0, dy: 0, moving: false };
}
const isoLen = (path) => path.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);
