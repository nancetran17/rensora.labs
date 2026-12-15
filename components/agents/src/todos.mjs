// To-dos from messages (contract v1.1). Deterministic, plain text rules: no AI calls.
//   - A message that asks a nurse to do something -> one `todo` task for that nurse (status suggested).
//   - A later capture/message from the same nurse that matches an open to-do (same patient or bed,
//     matching action words, and says it happened) -> the same task re-emitted with status done + evidence.
//   - Only `todo` tasks are ever closed here; clinical suggestions always wait for a human.

const DEFAULT_SHIFT_START = 19 * 60; // night shift starts 7 PM (minutes after midnight)
const SHIFT_LENGTH = 720;

const CHANNEL = {
  self: { src: 'note to self', ev: 'Note to self' },
  email: { src: 'email', ev: 'Email' },
  sms: { src: 'text', ev: 'Text' },
  chat: { src: 'chat', ev: 'Chat' },
  voice: { src: 'voice note', ev: 'Voice capture' },
  video: { src: 'video note', ev: 'Video capture' },
  ehr: { src: 'EHR', ev: 'EHR' },
};

// No action needed: FYIs, thanks, acknowledgements.
const NO_ACTION = /^\s*(fyi|f\.y\.i|thanks|thank you|thx|ty|ok(ay)?|got it|noted|sounds good|will do|great|np|no problem)\b|\b(fyi|no action (is )?needed|no need to|just letting you know|for your info(rmation)?)\b/i;
// Asking someone to do something.
const ASK = /\b(please|pls|plz|can you|could you|would you|need(s|ed)? to|needs?|must|remember to|remind me|don'?t forget|make sure|due|by \d|before|asap|stat|to-?do|reminder)\b|\b(draw|give|hang|start|stop|hold|recheck|check|call|page|notify|send|collect|obtain|update|document|chart|change|flush|remove|replace|reassess|ambulate|turn|reposition|educate|order|follow up|pick up|bring|swap|titrate|discontinue|dc|administer|repeat|get)\b/i;
// Says the work happened.
const DONE = /\b(done|did|drawn|drew|given|gave|sent|hung|started|stopped|held|rechecked|checked|called|paged|notified|collected|obtained|updated|documented|charted|changed|flushed|removed|replaced|reassessed|ambulated|turned|repositioned|educated|ordered|completed?|finished|taken care of|took care|picked up|brought|swapped|administered|repeated|got it done|all set)\b/i;

// Map irregular / past forms to a shared root so "trough drawn" matches "draw trough".
const ROOT = {
  drawn: 'draw', drew: 'draw', given: 'give', gave: 'give', sent: 'send', hung: 'hang', held: 'hold',
  did: 'do', done: 'do', took: 'take', taken: 'take', brought: 'bring', got: 'get', spoke: 'speak', ran: 'run',
};
const STOP = new Set(('a an the and or of for to by at on in with from is are be been was were it this that ' +
  'please pls plz can could would you your me my i we need needs needed must should will just also ' +
  'due before asap stat now soon today tonight am pm hour hours min mins minutes thanks thank hi hey ' +
  'pt patient bed room rm reminder remind remember make sure dont don\'t forget all set done complete completed finished ' +
  'up out off back then when after').split(/\s+/));

const clock = (m) => {
  const d = ((m % 1440) + 1440) % 1440;
  const h = Math.floor(d / 60), mm = d % 60;
  return `${h % 12 || 12}${mm ? ':' + String(mm).padStart(2, '0') : ''} ${h >= 12 ? 'PM' : 'AM'}`;
};
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

function root(w) {
  if (ROOT[w]) return ROOT[w];
  for (const suf of ['ing', 'ed', 'es', 's']) {
    if (w.length > suf.length + 3 && w.endsWith(suf)) return w.slice(0, -suf.length);
  }
  return w;
}
function words(text) {
  return (text.toLowerCase().match(/[a-z][a-z'-]+/g) || [])
    .filter((w) => !STOP.has(w) && !/^5w$/.test(w))
    .map(root)
    .filter((w) => w.length >= 3);
}
// "vanc" ~ "vancomycin", "draw" ~ "drawing"
const same = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));
const overlap = (a, b) => a.filter((x) => b.some((y) => same(x, y))).length;
// Verbs alone are too weak ("blood cultures drawn" is not "draw vanc trough"): a match needs a shared object word.
const VERBS = new Set(('draw give send hang start stop hold check recheck call page notify collect obtain update ' +
  'document chart change flush remove replace reassess ambulate turn reposition educate order get do take bring ' +
  'swap titrate administer repeat pick follow complete finish').split(' '));
const objects = (ws) => ws.filter((w) => !VERBS.has(w));

// Clock or relative time in the text -> minute since shift start.
const TIME_RE = /\b(?:by|due|at|before|until|no later than)\s+(?:(\d{1,2})(?::?(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?|(noon|midnight))(?![\d-])/i;
const IN_RE = /\b(?:in|within)\s+(\d{1,3})\s*(min(?:ute)?s?|h(?:ou)?rs?|hours?)\b/i;

function parseDue(text, now, shiftStart) {
  const rel = text.match(IN_RE);
  if (rel) return { dueT: now + Number(rel[1]) * (/^h/i.test(rel[2]) ? 60 : 1), phrase: rel[0] };
  const m = text.match(TIME_RE);
  if (!m) return null;
  let mod;
  if (m[4]) mod = /noon/i.test(m[4]) ? 720 : 0;
  else {
    let h = Number(m[1]);
    const min = m[2] ? Number(m[2]) : 0;
    if (h > 23 || min > 59) return null;
    const ap = m[3] ? m[3][0].toLowerCase() : null;
    if (ap === 'p' && h < 12) h += 12;
    if (ap === 'a' && h === 12) h = 0;
    if (!ap && !m[2] && h <= 12) {
      // bare "by 4": pick the next 4 o'clock (AM or PM) at or after now
      const a = (h % 12) * 60, b = a + 720;
      const ta = (a - shiftStart + 1440) % 1440, tb = (b - shiftStart + 1440) % 1440;
      mod = [[ta, a], [tb, b]].filter(([t]) => t >= now).sort((x, y) => x[0] - y[0])[0]?.[1] ?? a;
    } else mod = h * 60 + min;
  }
  let dueT = (mod - shiftStart + 1440) % 1440;
  if (dueT < now && now - dueT > 60) dueT += 1440; // clearly tomorrow, not "already late"
  return { dueT, phrase: m[0] };
}

function priorityOf(text) {
  if (/\b(stat|asap|right away|immediately|now|urgent(ly)?|emergen)/i.test(text)) return 'stat';
  if (/\b(soon|within the hour|next hour|important|critical)\b/i.test(text)) return 'urgent';
  if (/\b(when you (get a|have a) (chance|minute)|whenever|no rush|end of shift|before you leave|eventually)\b/i.test(text)) return 'low';
  return 'routine';
}
const DUE_BY_PRIORITY = { stat: 15, urgent: 60, routine: 120 };

// Turn the message into a short imperative: strip greetings, asks, sign-offs, and the time phrase.
function actionPhrase(text, duePhrase) {
  let s = text.replace(/\s+/g, ' ').trim();
  if (duePhrase) s = s.replace(duePhrase, ' ');
  s = s
    .replace(/^(hi|hey|hello)\b[^,.!:]*[,.!:]\s*/i, '')
    .replace(/^(reminder|to-?do|todo|note)\s*[:\-]\s*/i, '')
    .replace(/^(please|pls|plz)\s+/i, '')
    .replace(/^(can|could|would) you( please)?\s+/i, '')
    .replace(/^(remember|remind me|don'?t forget) to\s+/i, '')
    .replace(/^(you )?need to\s+/i, '')
    .replace(/[,.]?\s*(thanks|thank you|thx|ty)[!.]*\s*$/i, '')
    .replace(/\b(please|pls|plz)\b\s*/gi, '')
    .replace(/[,;]?\s*\b(when you (get a|have a) (chance|minute)|whenever you can|no rush)\b/gi, '')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/[\s,.!?;:-]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

export function createTodos({ floor, assignee, shiftStart = DEFAULT_SHIFT_START }) {
  const nurses = Object.fromEntries((floor.nurses || []).map((x) => [x.id, x]));
  const roomToBed = {}, bedPatient = {};
  for (const b of floor.beds || []) { roomToBed[b.room] = b.id; if (b.patientId) bedPatient[b.id] = b.patientId; }
  const open = new Map(); // taskId -> { task, words }

  function where(e) {
    const text = e.payload?.text || '';
    let bedId = e.bedId || (text.match(/\b5W-\d{2}\b/i) || [])[0]?.toUpperCase() || null;
    if (!bedId) {
      const room = (text.match(/\b\d{3}\b/g) || []).find((r) => roomToBed[r]); // "room 503" or just "503"
      if (room) bedId = roomToBed[room];
    }
    const patientId = e.patientId || (bedId && bedPatient[bedId]) || null;
    return { bedId, patientId };
  }

  function sourceLabel(e) {
    const { channel, from } = e.payload;
    const ch = CHANNEL[channel]?.src || channel;
    if (channel === 'self' || !from || from === e.nurseId) return channel === 'self' ? ch : `your ${ch}`;
    const who = nurses[from]?.alias || from;
    return `${/^[A-Z][a-z]+$/.test(who) ? who.toLowerCase() : who} ${ch}`;
  }

  function fromOwner(e) {
    const { channel, from } = e.payload;
    return channel === 'self' || channel === 'voice' || channel === 'video' || (from && from === e.nurseId);
  }

  function close(e, text) {
    const nurseId = e.nurseId || null;
    const loc = where(e);
    const mw = words(text);
    const hits = [];
    for (const [id, o] of open) {
      const t = o.task;
      if (nurseId && t.assigneeId && t.assigneeId !== nurseId) continue;
      if (e.payload.re === id) { hits.push(o); continue; }
      const sameSpot = (loc.patientId && loc.patientId === t.patientId) || (loc.bedId && loc.bedId === t.bedId);
      const spotless = !t.bedId && !t.patientId;
      if (!sameSpot && !spotless) continue;
      const need = sameSpot ? 1 : 2; // no bed to anchor on -> ask for more matching words
      const things = objects(o.words);
      if (things.length ? overlap(things, objects(mw)) >= 1 && overlap(o.words, mw) >= need : overlap(o.words, mw) >= need) hits.push(o);
    }
    const ev = CHANNEL[e.payload.channel]?.ev || 'Message';
    const evidence = `${ev} ${clock(shiftStart + e.t)}: ${clip(text.replace(/\s+/g, ' ').trim(), 90)}`;
    return hits.map((o) => {
      open.delete(o.task.id);
      return { ...o.task, status: 'done', evidence };
    });
  }

  function onMessage(e, makeId) {
    const p = e.payload || {};
    const text = typeof p.text === 'string' ? p.text.trim() : '';
    if (!text) return [];

    // 1) Proof that an open to-do got done (only from the nurse themselves, or an explicit `re`).
    if (DONE.test(text) && (fromOwner(e) || (p.re && open.has(p.re)))) {
      const done = close(e, text);
      if (done.length) return done;
      if (!/\?|\b(please|pls|can you|could you|need to|remind me)\b/i.test(text)) return []; // a report, not a request
    }

    // 2) A request -> a new to-do.
    if (NO_ACTION.test(text) || !ASK.test(text)) return [];
    const { bedId, patientId } = where(e);
    const nurseId = e.nurseId || (bedId && assignee[bedId]) || null;
    const due = parseDue(text, e.t, shiftStart);
    let priority = priorityOf(text);
    let dueT;
    if (due) {
      dueT = due.dueT;
      if (priority === 'routine' || priority === 'low') priority = dueT - e.t <= 30 ? 'urgent' : 'routine';
    } else {
      dueT = priority === 'low' ? Math.max(e.t, SHIFT_LENGTH) : e.t + DUE_BY_PRIORITY[priority];
    }
    let action = actionPhrase(text, due?.phrase) || 'Follow up on message';
    if (bedId && !action.toUpperCase().includes(bedId)) action += ` for ${bedId}`;
    action = clip(action, 80);
    const when = due ? ` by ${clock(shiftStart + dueT)}` : '';
    const reason = `${action}${when}, ${sourceLabel(e)}`;
    const task = {
      id: makeId(), t: e.t, kind: 'todo', priority, bedId: bedId ?? null, patientId: patientId ?? null,
      assigneeId: nurseId, reason, source: 'agent', agent: 'message-todos', status: 'suggested',
      dueT, channel: CHANNEL[p.channel] ? p.channel : 'floor', sourceEventId: e.id,
    };
    open.set(task.id, { task, words: words(action) });
    return [task];
  }

  function onEvent(e) {
    switch (e.type) {
      case 'admit': {
        const pid = e.patientId || e.payload?.patient?.id;
        if (e.bedId && pid) bedPatient[e.bedId] = pid;
        break;
      }
      case 'discharge':
        if (e.bedId) delete bedPatient[e.bedId];
        break;
      case 'nurse_arrive':
        if (e.payload?.nurse?.id) nurses[e.payload.nurse.id] = e.payload.nurse;
        break;
      case 'task_action': {
        const { taskId, action } = e.payload || {};
        const o = open.get(taskId);
        if (!o) break;
        if (action === 'done' || action === 'decline') open.delete(taskId);
        else if (action === 'reassign' && e.nurseId) o.task = { ...o.task, assigneeId: e.nurseId };
        else if (action === 'approve') o.task = { ...o.task, status: 'approved' };
        break;
      }
    }
  }

  return { onMessage, onEvent };
}
