'use strict';
/* =============================================================================
   BreakRide prototype: screens, navigation and role selector.
   Business rules live in rules.js.
   ============================================================================= */

const ROUTES = {
  home: { title: 'Home', role: null },
  find: { title: 'Find a ride', role: 'Rider' },
  trips: { title: 'My trips', role: 'Rider' },
  drive: { title: 'My rides', role: 'Driver' },
  coord: { title: 'Coordinator', role: 'Coordinator' },
  how: { title: 'How this system works', role: null },
};
const ROLE_HOME = { Rider: 'find', Driver: 'drive', Coordinator: 'coord' };

/* UI state lives in sessionStorage so localStorage holds only the four data stores. */
const ui = {
  role: sessionStorage.getItem('ui.role') || 'Rider',
  acting: {
    Driver: sessionStorage.getItem('ui.as.Driver') || 'M01',
    Rider: sessionStorage.getItem('ui.as.Rider') || 'M13',
  },
  flash: null, carryFlash: null, drafts: {}, editBreakId: '', reportBreak: '',
  search: { breakId: '', destination: '', from: '', to: '', maxShare: '', minSeats: '', showFull: false },
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function me() {
  let m = getMember(ui.acting[ui.role]);
  if (!m) { m = db.all('members')[0]; ui.acting[ui.role] = m.memberId; }
  return m;
}
function setRole(role) {
  ui.role = role; sessionStorage.setItem('ui.role', role);
}
function setActing(role, id) {
  ui.acting[role] = id; sessionStorage.setItem('ui.as.' + role, id);
}
function currentRoute() {
  const r = location.hash.replace(/^#\/?/, '') || 'home';
  return ROUTES[r] ? r : 'home';
}
function go(route) {
  if (currentRoute() === route && location.hash) { render(); return; }
  ui.carryFlash = ui.flash;
  location.hash = '#/' + route;
}

/* ---------- shared bits ---------- */
const footer = ids => `<p class="req-footer">Requirements on this screen: ${ids}</p>`;
const statusBadge = s => `<span class="status s-${s.toLowerCase().replace(/\s+/g, '-')}">${esc(s)}</span>`;
function standing(m) {
  return `Acting as <b>${esc(m.displayName)}</b> · ${m.strikes} of ${MAX_STRIKES} strikes · ${statusBadge(m.status)}`;
}
function flashHtml() {
  if (!ui.flash) return '';
  const f = ui.flash;
  const label = f.type === 'err' ? (f.rule ? `Rejected by ${f.rule}` : 'Input check') : f.type === 'ok' ? 'Done' : 'Scenario';
  return `<div id="flash" class="flash flash-${f.type}" role="alert"><strong>${esc(label)}:</strong> ${esc(f.text)}
    <button class="flash-x" data-act="dismiss" aria-label="Dismiss message">×</button></div>`;
}
function attempt(fn) {
  try {
    ui.flash = { type: 'ok', text: fn() };
  } catch (err) {
    if (err instanceof RuleError) ui.flash = { type: 'err', rule: err.rule, text: err.message };
    else { console.error(err); ui.flash = { type: 'err', text: 'Unexpected error: ' + err.message }; }
  }
  render();
  const el = document.getElementById('flash');
  if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function formValues(f) {
  const o = Object.fromEntries(new FormData(f));
  f.querySelectorAll('input[type=checkbox]').forEach(c => { o[c.name] = c.checked; });
  return o;
}
const sel = (a, b) => (a === b ? 'selected' : '');

/* ---------- chrome: role selector + nav ---------- */
function renderChrome(route) {
  document.getElementById('roleSelect').value = ui.role;
  const wrap = document.getElementById('actingWrap'), actSel = document.getElementById('actingSelect');
  if (ui.role === 'Coordinator') {
    wrap.hidden = true;
  } else {
    wrap.hidden = false;
    const cur = me().memberId;
    actSel.innerHTML = db.all('members').map(m =>
      `<option value="${m.memberId}" ${sel(m.memberId, cur)}>${esc(m.displayName)}${m.status === 'Suspended' ? ' (suspended)' : ''}</option>`).join('');
  }
  document.getElementById('nav').innerHTML = Object.entries(ROUTES).map(([key, r]) => {
    const locked = r.role && r.role !== ui.role;
    return `<a href="#/${key}" class="${locked ? 'locked' : ''}" ${key === route ? 'aria-current="page"' : ''}>${esc(r.title)}${locked ? ` <small>(${r.role} role)</small>` : ''}</a>`;
  }).join('');
}

/* ---------- views ---------- */
const VIEWS = {};

VIEWS.home = () => {
  const roleCard = (role, who, items) => `
    <article class="card role-card ${ui.role === role ? 'is-current' : ''}">
      <h2>${role}</h2><p class="muted">${who}</p>
      <ul>${items.map(i => `<li>${i}</li>`).join('')}</ul>
      <button class="btn ${ui.role === role ? '' : 'btn-primary'}" data-act="useRole" data-role="${role}" data-go="${ROLE_HOME[role]}">
        ${ui.role === role ? 'Open ' + ROUTES[ROLE_HOME[role]].title : 'Use BreakRide as ' + role}</button>
    </article>`;
  const scen = (role, member, goTo, title, note) => `
    <li><span>${title}</span>
      <button class="btn btn-small" data-act="scenario" data-role="${role}" data-member="${member}" data-go="${goTo}" data-note="${esc(note)}">Set it up</button></li>`;
  const counts = STORES.map(k => `${db.all(k).length} ${k}`).join(' · ');
  return `
  <section class="hero">
    <h1>Get home for break. Share the gas.</h1>
    <p>BreakRide connects Florida State students who drive home for academic breaks with students who need a seat.
    Everyone in the car, the driver included, pays an equal share of the fuel. Nobody profits, and no money moves through the system.</p>
  </section>
  <section class="grid3">
    ${roleCard('Rider', 'A student who needs a seat home.', ['Search open rides by break, destination, date, price and seats', 'See your fuel share before you ask', 'Request a seat and follow its status', 'Cancel a booking (late cancels earn a strike)'])}
    ${roleCard('Driver', 'A student driving home with empty seats.', ['Post a ride and preview the fuel split', 'Accept or decline seat requests', 'Cancel a ride', 'Mark the ride departed and record final shares'])}
    ${roleCard('Coordinator', 'Student Government staff who run the board.', ['Set break dates and the regional fuel price', 'See the break report', 'Watch strikes and suspensions', 'Reset the demo data'])}
  </section>
  <section class="card">
    <h2>Demo scenarios</h2>
    <p class="muted">Each button picks the right role and student and opens the right screen. Follow the message at the top.</p>
    <ol class="scenarios">
      ${scen('Rider', 'M13', 'find', 'Request a seat and see your share (FR-02, FR-03, FR-04)', 'Acting as Alex P. Search for "Fort Myers" and request a seat on Maya R.\'s Winter Break ride.')}
      ${scen('Driver', 'M01', 'drive', 'Accept a request and watch everyone\'s share drop (FR-05, BR-02)', 'Acting as Maya R. Accept Jordan K.\'s request on the Fort Myers ride.')}
      ${scen('Driver', 'M07', 'drive', 'Try to accept a rider on a full ride (BR-01)', 'Acting as Aisha B. Her Orlando ride is full. Try to accept Jamie F.\'s request.')}
      ${scen('Rider', 'M13', 'find', 'Request a ride that leaves in under 48 hours (BR-03)', 'Acting as Alex P. Request a seat on the Atlanta ride that leaves in under 48 hours.')}
      ${scen('Rider', 'M04', 'find', 'Book a second ride in the same break (BR-04)', 'Acting as Priya S. She already has a Winter Break seat. Request any other Winter Break ride.')}
      ${scen('Rider', 'M12', 'find', 'Request a seat while suspended (BR-05)', 'Acting as Morgan D., who is suspended. Request any seat.')}
      ${scen('Rider', 'M11', 'trips', 'Cancel late and get suspended (FR-06, BR-05)', 'Acting as Riley C. (1 strike). Cancel the Atlanta seat that leaves in under 24 hours.')}
      ${scen('Driver', 'M03', 'drive', 'Mark a ride departed and record the final split (FR-07)', 'Acting as Luis A. Mark his Fall Break ride to Miami as departed.')}
      ${scen('Driver', 'M02', 'drive', 'Post a ride that breaks the rules (FR-01, BR-01, BR-06, BR-07)', 'Acting as Devon T. Try 7 seats, a date outside the break, or leave the license box unchecked.')}
      ${scen('Coordinator', '', 'coord', 'Change the fuel price and read the break report (FR-08, FR-09)', 'Set Winter Break fuel to $3.60 and see every share change. Try $12 to see the input check.')}
    </ol>
  </section>
  <section class="card">
    <h2>Demo data</h2>
    <p>Stored in this browser: ${counts}. All people and trips are synthetic.</p>
    <button class="btn btn-danger" data-act="reset">Reset demo data</button>
    <p class="hint">Dates are rebuilt relative to today, so every scenario keeps working.</p>
  </section>
  ${footer('FR-11 reset demo data · role selector in the header')}`;
};

/* ----- Rider: Find a ride ----- */
VIEWS.find = () => {
  const s = ui.search;
  return `
  <div class="page-head"><h1>Find a ride</h1><p>${standing(me())}</p></div>
  <form class="card" data-live="search" data-form="search" novalidate>
    <div class="fields">
      <label>Break<select name="breakId"><option value="">Any break</option>
        ${db.all('breaks').map(b => `<option value="${b.breakId}" ${sel(s.breakId, b.breakId)}>${esc(b.name)}</option>`).join('')}</select></label>
      <label>Destination contains<input name="destination" value="${esc(s.destination)}" placeholder="e.g. Miami"></label>
      <label>Leaving from<input type="date" name="from" value="${esc(s.from)}"></label>
      <label>Leaving by<input type="date" name="to" value="${esc(s.to)}"></label>
      <label>Max share ($)<input type="number" name="maxShare" min="0" step="0.5" value="${esc(s.maxShare)}"></label>
      <label>Min seats open<input type="number" name="minSeats" min="0" max="6" value="${esc(s.minSeats)}"></label>
      <label class="check"><input type="checkbox" name="showFull" ${s.showFull ? 'checked' : ''}> Include full rides</label>
    </div>
    <p id="searchError" class="field-error" role="alert"></p>
  </form>
  <div id="results">${resultsHtml()}</div>
  ${footer('FR-02 search and filter · FR-03 cost share · FR-04 request a seat · FR-10 rule errors')}`;
};
function resultsHtml() {
  const list = searchRides(ui.search);
  if (!list.length) return '<p class="empty card">No rides match these filters.</p>';
  return `<p class="muted">${list.length} ride${list.length > 1 ? 's' : ''} found.</p>` + list.map(resultCard).join('');
}
function resultCard(r) {
  const driver = getMember(r.driverId), br = getBreak(r.breakId), cost = rideCost(r);
  const left = r.seatsOffered - r.seatsTaken, own = r.driverId === me().memberId;
  return `
  <article class="card ride">
    <header class="ride-head"><h2>${esc(r.destination)}</h2>${statusBadge(r.status)}</header>
    <p class="meta">${esc(br.name)} · Leaves ${fmtDT(r.departAt)} (${relTime(r.departAt)}) · Driver ${esc(driver.displayName)} · ${r.rideId}</p>
    <div class="facts">
      <div><span>Seats open</span><b>${left} of ${r.seatsOffered}</b></div>
      <div><span>Trip fuel cost</span><b>${money(cost)}</b><small>${r.distanceMiles} mi ÷ ${r.mpg} MPG × ${money(br.fuelPrice)}</small></div>
      <div><span>Share now</span><b>${money(shareOf(cost, r.seatsTaken))}</b><small>${r.seatsTaken + 1} in the car</small></div>
      <div class="hl"><span>Your share if you join</span><b>${money(shareOf(cost, r.seatsTaken + 1))}</b><small>${r.seatsTaken + 2} in the car</small></div>
    </div>
    <div class="actions">
      ${hoursUntil(r.departAt) < CUTOFF_HOURS ? '<span class="tag tag-warn">Requests closed (BR-03)</span>' : ''}
      ${own ? '<span class="tag">This is your ride</span>'
        : `<button class="btn btn-primary" data-act="request" data-ride="${r.rideId}">Request a seat</button>`}
    </div>
  </article>`;
}

/* ----- Rider: My trips ----- */
VIEWS.trips = () => {
  const m = me(), rides = db.all('rides');
  const mine = db.all('bookings').filter(b => b.riderId === m.memberId)
    .map(b => ({ b, r: rides.find(x => x.rideId === b.rideId) }))
    .sort((x, y) => (ACTIVE.includes(y.b.status) - ACTIVE.includes(x.b.status)) || (new Date(x.r.departAt) - new Date(y.r.departAt)));
  return `
  <div class="page-head"><h1>My trips</h1><p>${standing(m)}</p></div>
  ${mine.length ? mine.map(tripCard).join('') : '<p class="empty card">No bookings yet. Use <a href="#/find">Find a ride</a> to request a seat.</p>'}
  ${footer('FR-06 cancel a booking · FR-03 cost share · FR-10 rule errors')}`;
};
function tripCard({ b, r }) {
  const driver = getMember(r.driverId), br = getBreak(r.breakId), cost = rideCost(r), h = hoursUntil(r.departAt);
  let share;
  if (b.status === BK.DONE) share = `<b>${money(b.shareFinal)}</b><small>final, pay the driver directly</small>`;
  else if (b.status === BK.CONF) share = `<b>${money(shareOf(cost, r.seatsTaken))}</b><small>current share, ${r.seatsTaken + 1} in the car</small>`;
  else if (b.status === BK.REQ) share = `<b>${money(shareOf(cost, r.seatsTaken + 1))}</b><small>if accepted</small>`;
  else share = '<b>$0.00</b><small>nothing owed</small>';
  const canCancel = ACTIVE.includes(b.status) && [RS.OPEN, RS.FULL].includes(r.status) && h > 0;
  const late = b.status === BK.CONF && h > 0 && h < LATE_HOURS;
  return `
  <article class="card ride">
    <header class="ride-head"><h2>${esc(r.destination)}</h2>${statusBadge(b.status)}</header>
    <p class="meta">${esc(br.name)} · Leaves ${fmtDT(r.departAt)} (${relTime(r.departAt)}) · Driver ${esc(driver.displayName)} · Ride ${r.rideId} · Booking ${b.bookingId}</p>
    <div class="facts">
      <div><span>Ride status</span><b>${esc(r.status)}</b><small>${r.seatsTaken} of ${r.seatsOffered} seats taken</small></div>
      <div class="hl"><span>Your fuel share</span>${share}</div>
    </div>
    ${canCancel ? `<div class="actions">
      ${late ? '<span class="tag tag-warn">Leaves in under 24 h: cancelling adds a strike (BR-05)</span>' : ''}
      <button class="btn btn-danger" data-act="cancelBooking" data-booking="${b.bookingId}" data-late="${late ? 1 : 0}">Cancel booking</button>
    </div>` : ''}
  </article>`;
}

/* ----- Driver: My rides ----- */
function defaultPost() {
  const today = ymd(new Date());
  const br = db.all('breaks').find(b => b.endDate >= today) || db.all('breaks')[0];
  let dep = atDay(3, 9);
  if (br && (ymd(dep) < br.startDate || ymd(dep) > br.endDate)) dep = new Date(br.startDate + 'T09:00');
  return { breakId: br ? br.breakId : '', destination: '', departAt: toLocalInput(dep), seatsOffered: '3', distanceMiles: '', mpg: '30', attested: false };
}
function estimateHtml(v) {
  const br = getBreak(v.breakId), dist = Number(v.distanceMiles), mpg = Number(v.mpg);
  if (!br || !(dist > 0) || !(mpg > 0)) return '<p class="muted">Enter the distance and MPG to preview the fuel split (FR-03).</p>';
  const cost = fuelCost({ distanceMiles: dist, mpg }, br.fuelPrice);
  const seats = Math.min(Math.max(Number(v.seatsOffered) || 1, 1), MAX_SEATS);
  const rows = Array.from({ length: seats + 1 }, (_, n) => `<tr><td>${n} rider${n === 1 ? '' : 's'}</td><td>${n + 1}</td><td>${money(shareOf(cost, n))}</td></tr>`).join('');
  return `<p><b>Trip fuel cost ${money(cost)}</b> <span class="muted">(${dist} mi ÷ ${mpg} MPG × ${money(br.fuelPrice)}/gal, ${esc(br.name)} price)</span></p>
    <table class="mini"><thead><tr><th>Riders</th><th>People in car</th><th>Each pays (BR-02)</th></tr></thead><tbody>${rows}</tbody></table>`;
}
VIEWS.drive = () => {
  const m = me(), v = ui.drafts.post || defaultPost();
  const order = { Open: 0, Full: 0, Departed: 1, Cancelled: 2 };
  const mine = db.all('rides').filter(r => r.driverId === m.memberId)
    .sort((a, b) => (order[a.status] - order[b.status]) || (new Date(a.departAt) - new Date(b.departAt)));
  return `
  <div class="page-head"><h1>My rides</h1><p>${standing(m)}</p></div>
  <div class="split">
    <section>
      <h2 class="section-title">Your rides</h2>
      ${mine.length ? mine.map(driverRideCard).join('') : '<p class="empty card">You have not posted any rides yet.</p>'}
    </section>
    <section>
      <h2 class="section-title">Post a ride</h2>
      <form class="card" data-form="post" data-live="post" novalidate>
        <div class="fields fields-2">
          <label>Break<select name="breakId">${db.all('breaks').map(b =>
            `<option value="${b.breakId}" ${sel(v.breakId, b.breakId)}>${esc(b.name)} (${fmtDate(b.startDate)} to ${fmtDate(b.endDate)})</option>`).join('')}</select></label>
          <label>Destination city<input name="destination" value="${esc(v.destination)}" placeholder="e.g. Tampa, FL"></label>
          <label>Departure<input type="datetime-local" name="departAt" value="${esc(v.departAt)}"></label>
          <label>Seats offered (max ${MAX_SEATS})<input type="number" name="seatsOffered" value="${esc(v.seatsOffered)}"></label>
          <label>One-way distance (miles)<input type="number" name="distanceMiles" value="${esc(v.distanceMiles)}"></label>
          <label>Vehicle MPG<input type="number" name="mpg" value="${esc(v.mpg)}"></label>
        </div>
        <label class="check"><input type="checkbox" name="attested" ${v.attested ? 'checked' : ''}> I hold a valid driver's license and car insurance (BR-07)</label>
        <div id="estimate" class="estimate">${estimateHtml(v)}</div>
        <button class="btn btn-primary" type="submit">Post ride</button>
      </form>
    </section>
  </div>
  ${footer('FR-01 post a ride · FR-03 cost share · FR-05 accept or decline · FR-06 cancel a ride · FR-07 mark departed · FR-10 rule errors')}`;
};
function driverRideCard(r) {
  const br = getBreak(r.breakId), cost = rideCost(r);
  const bookings = db.all('bookings').filter(b => b.rideId === r.rideId);
  const activeRide = [RS.OPEN, RS.FULL].includes(r.status);
  const rows = bookings.map(b => {
    const rider = getMember(b.riderId);
    const share = b.status === BK.DONE ? money(b.shareFinal) : b.status === BK.CONF ? money(shareOf(cost, r.seatsTaken))
      : b.status === BK.REQ ? money(shareOf(cost, r.seatsTaken + 1)) + ' if accepted' : '–';
    const act = b.status === BK.REQ && activeRide
      ? `<button class="btn btn-small btn-primary" data-act="decide" data-booking="${b.bookingId}" data-accept="1">Accept</button>
         <button class="btn btn-small" data-act="decide" data-booking="${b.bookingId}" data-accept="0">Decline</button>` : '';
    return `<tr><td>${esc(rider.displayName)}</td><td>${statusBadge(b.status)}</td><td>${share}</td><td class="nowrap">${act}</td></tr>`;
  }).join('');
  const done = bookings.filter(b => b.status === BK.DONE);
  const settlement = r.status === RS.DEPARTED ? `
    <div class="settle"><h3>Settlement summary</h3>
      <p>Fuel cost ${money(cost)} split among ${done.length + 1} people: <b>${money(done[0] ? done[0].shareFinal : cost)} each</b>, including you.</p>
      ${done.length ? `<ul>${done.map(b => `<li>${esc(getMember(b.riderId).displayName)} owes you ${money(b.shareFinal)}</li>`).join('')}</ul>` : ''}
      <p class="hint">Recorded only. Riders pay you back outside the system (constraint C-02).</p></div>` : '';
  const late = activeRide && hoursUntil(r.departAt) > 0 && hoursUntil(r.departAt) < LATE_HOURS;
  return `
  <article class="card ride">
    <header class="ride-head"><h2>${esc(r.destination)}</h2>${statusBadge(r.status)}</header>
    <p class="meta">${esc(br.name)} · Leaves ${fmtDT(r.departAt)} (${relTime(r.departAt)}) · ${r.rideId}</p>
    <div class="facts">
      <div><span>Seats taken</span><b>${r.seatsTaken} of ${r.seatsOffered}</b></div>
      <div><span>Trip fuel cost</span><b>${money(cost)}</b><small>${r.distanceMiles} mi ÷ ${r.mpg} MPG × ${money(br.fuelPrice)}</small></div>
      <div class="hl"><span>Each share now</span><b>${money(shareOf(cost, r.seatsTaken))}</b><small>${r.seatsTaken + 1} in the car</small></div>
    </div>
    ${bookings.length ? `<table class="mini"><thead><tr><th>Rider</th><th>Status</th><th>Share</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
      : '<p class="muted">No seat requests yet.</p>'}
    ${settlement}
    ${activeRide ? `<div class="actions">
      ${late ? '<span class="tag tag-warn">Leaves in under 24 h: cancelling adds a strike (BR-05)</span>' : ''}
      <button class="btn" data-act="settle" data-ride="${r.rideId}">Mark departed</button>
      <button class="btn btn-danger" data-act="cancelRide" data-ride="${r.rideId}" data-late="${late ? 1 : 0}">Cancel ride</button>
    </div>` : ''}
  </article>`;
}

/* ----- Coordinator ----- */
VIEWS.coord = () => {
  const breaks = db.all('breaks'), rides = db.all('rides');
  const editing = breaks.find(b => b.breakId === ui.editBreakId);
  const v = ui.drafts.brk || (editing ? { ...editing } : { breakId: '', name: '', startDate: '', endDate: '', fuelPrice: '' });
  if (!ui.reportBreak || !getBreak(ui.reportBreak)) ui.reportBreak = (breaks.find(b => b.endDate >= ymd(new Date())) || breaks[0] || {}).breakId || '';
  const members = db.all('members').filter(m => m.strikes > 0).sort((a, b) => b.strikes - a.strikes);
  return `
  <div class="page-head"><h1>Coordinator</h1><p>Student Government transportation coordinator</p></div>
  <div class="split">
    <section>
      <h2 class="section-title">Break report</h2>
      <form class="card" data-live="report" novalidate>
        <label>Break<select name="breakId">${breaks.map(b => `<option value="${b.breakId}" ${sel(ui.reportBreak, b.breakId)}>${esc(b.name)}</option>`).join('')}</select></label>
        <div id="reportBody">${reportHtml(ui.reportBreak)}</div>
      </form>
      <h2 class="section-title">Strikes and suspensions</h2>
      <div class="card">
        ${members.length ? `<table class="mini"><thead><tr><th>Student</th><th>Strikes</th><th>Status</th></tr></thead><tbody>
          ${members.map(m => `<tr><td>${esc(m.displayName)}</td><td>${m.strikes} of ${MAX_STRIKES}</td><td>${statusBadge(m.status)}</td></tr>`).join('')}</tbody></table>`
          : '<p class="muted">No strikes this semester.</p>'}
        <p class="hint">BR-05: a cancellation less than 24 hours before departure earns a strike. Two strikes suspend the student for the semester.</p>
      </div>
    </section>
    <section>
      <h2 class="section-title">Break settings</h2>
      <div class="card">
        <table class="mini"><thead><tr><th>Break</th><th>Dates</th><th>Fuel</th><th>Rides</th><th></th></tr></thead><tbody>
        ${breaks.map(b => `<tr><td>${esc(b.name)}</td><td>${fmtDate(b.startDate)} to ${fmtDate(b.endDate)}</td><td>${money(b.fuelPrice)}</td>
          <td>${rides.filter(r => r.breakId === b.breakId).length}</td>
          <td><button class="btn btn-small" data-act="editBreak" data-id="${b.breakId}">Edit</button></td></tr>`).join('')}
        </tbody></table>
      </div>
      <form class="card" data-form="brk" novalidate>
        <h3>${v.breakId ? 'Edit ' + esc(editing ? editing.name : 'break') : 'Add a break'}</h3>
        <input type="hidden" name="breakId" value="${esc(v.breakId)}">
        <div class="fields fields-2">
          <label>Name<input name="name" value="${esc(v.name)}" placeholder="e.g. Summer Break"></label>
          <label>Fuel price ($ per gallon)<input type="number" step="0.01" name="fuelPrice" value="${esc(v.fuelPrice)}"></label>
          <label>Start date<input type="date" name="startDate" value="${esc(v.startDate)}"></label>
          <label>End date<input type="date" name="endDate" value="${esc(v.endDate)}"></label>
        </div>
        <div class="actions">
          <button class="btn btn-primary" type="submit">Save break</button>
          ${v.breakId ? '<button class="btn" type="button" data-act="newBreak">Add a new break instead</button>' : ''}
        </div>
      </form>
      <div class="card">
        <h3>Demo data</h3>
        <button class="btn btn-danger" data-act="reset">Reset demo data</button>
      </div>
    </section>
  </div>
  ${footer('FR-08 break report · FR-09 break settings and fuel price · FR-10 rule errors · FR-11 reset demo data')}`;
};
function reportHtml(breakId) {
  if (!breakId) return '<p class="muted">No breaks yet.</p>';
  const r = breakReport(breakId);
  const tile = (label, value, note = '') => `<div><span>${label}</span><b>${value}</b>${note ? `<small>${note}</small>` : ''}</div>`;
  return `
    <div class="facts facts-wide">
      ${tile('Rides posted', r.posted, r.byStatus.filter(([, n]) => n).map(([s, n]) => `${n} ${s.toLowerCase()}`).join(', ') || 'none')}
      ${tile('Seats filled', `${r.filled} of ${r.offered}`, `${r.fillRate}% of seats offered`)}
      ${tile('Fuel shared by riders', money(r.settledTotal), `${r.settledCount} settled seat${r.settledCount === 1 ? '' : 's'}`)}
      ${tile('Average rider share', money(r.avgShare), 'settled rides')}
      ${tile('Confirmed, not yet departed', r.confirmedCount, `${money(r.projected)} in projected shares`)}
      ${tile('Cancelled bookings', r.cancelledBookings)}
    </div>
    ${r.rides.length ? `<table class="mini"><thead><tr><th>Ride</th><th>Driver</th><th>Destination</th><th>Status</th><th>Seats</th><th>Fuel cost</th></tr></thead><tbody>
      ${r.rides.map(x => `<tr><td>${x.rideId}</td><td>${esc(getMember(x.driverId).displayName)}</td><td>${esc(x.destination)}</td>
        <td>${statusBadge(x.status)}</td><td>${x.seatsTaken}/${x.seatsOffered}</td><td>${money(rideCost(x))}</td></tr>`).join('')}
    </tbody></table>` : '<p class="muted">No rides posted for this break.</p>'}`;
}

function lockedView(route, need) {
  return `<section class="card locked-view"><h1>${ROUTES[route].title}</h1>
    <p>This screen is for the <b>${need}</b> role. You are using BreakRide as <b>${esc(ui.role)}</b>.</p>
    <button class="btn btn-primary" data-act="useRole" data-role="${need}" data-go="${route}">Switch to ${need}</button></section>`;
}

/* ---------- render ---------- */
function render() {
  ensureData();
  const route = currentRoute();
  renderChrome(route);
  const app = document.getElementById('app'), how = document.getElementById('how');
  document.title = `${ROUTES[route].title} · BreakRide (prototype)`;
  if (route === 'how') { app.hidden = true; how.hidden = false; return; }
  how.hidden = true; app.hidden = false;
  const need = ROUTES[route].role;
  app.innerHTML = flashHtml() + (need && need !== ui.role ? lockedView(route, need) : VIEWS[route]());
}

/* ---------- events ---------- */
const ACT = {
  dismiss() { ui.flash = null; render(); },
  useRole(d) { setRole(d.role); ui.flash = null; go(d.go); },
  scenario(d) {
    setRole(d.role);
    if (d.member) setActing(d.role, d.member);
    ui.search = { breakId: '', destination: '', from: '', to: '', maxShare: '', minSeats: '', showFull: false };
    ui.flash = { type: 'info', text: d.note };
    go(d.go);
  },
  request(d) { attempt(() => requestSeat(me().memberId, d.ride)); },
  decide(d) { attempt(() => decideBooking(me().memberId, d.booking, d.accept === '1')); },
  cancelBooking(d) {
    const msg = d.late === '1'
      ? 'This ride leaves in under 24 hours. Cancelling now adds a strike (BR-05), and 2 strikes suspend you for the semester. Cancel anyway?'
      : 'Cancel this booking?';
    if (confirm(msg)) attempt(() => cancelBooking(me().memberId, d.booking));
  },
  cancelRide(d) {
    const msg = d.late === '1'
      ? 'This ride leaves in under 24 hours. Cancelling now adds a strike (BR-05) and cancels every rider\'s booking. Cancel anyway?'
      : 'Cancel this ride? Every rider\'s booking will be set to "Ride cancelled".';
    if (confirm(msg)) attempt(() => cancelRide(me().memberId, d.ride));
  },
  settle(d) { attempt(() => settleRide(me().memberId, d.ride)); },
  editBreak(d) { ui.editBreakId = d.id; ui.drafts.brk = null; ui.flash = null; render(); },
  newBreak() { ui.editBreakId = ''; ui.drafts.brk = null; render(); },
  reset() {
    if (!confirm('Reset all demo data? Every change made in this browser is replaced with the original synthetic records.')) return;
    seedDemoData();
    ui.drafts = {}; ui.editBreakId = '';
    ui.flash = { type: 'ok', text: 'Demo data reset to the original synthetic records (FR-11).' };
    render();
  },
};
const FORMS = {
  post(f) {
    const v = formValues(f); ui.drafts.post = v;
    attempt(() => { const msg = postRide(me().memberId, v); ui.drafts.post = null; return msg; });
  },
  brk(f) {
    const v = formValues(f); ui.drafts.brk = v;
    attempt(() => { const msg = saveBreak(v); ui.drafts.brk = null; ui.editBreakId = ''; return msg; });
  },
  search(f) { LIVE.search(f); },
};
const LIVE = {
  search(f) {
    const v = formValues(f), err = validateSearch(v);
    f.querySelector('#searchError').textContent = err ? 'Input check: ' + err : '';
    if (err) return;
    ui.search = v;
    document.getElementById('results').innerHTML = resultsHtml();
  },
  post(f) {
    ui.drafts.post = formValues(f);
    document.getElementById('estimate').innerHTML = estimateHtml(ui.drafts.post);
  },
  report(f) {
    ui.reportBreak = f.breakId.value;
    document.getElementById('reportBody').innerHTML = reportHtml(ui.reportBreak);
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || !ACT[el.dataset.act]) return;
  e.preventDefault();
  ACT[el.dataset.act](el.dataset);
});
document.addEventListener('submit', e => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  FORMS[f.dataset.form](f);
});
['input', 'change'].forEach(type => document.addEventListener(type, e => {
  const f = e.target.closest('form[data-live]');
  if (f && LIVE[f.dataset.live]) LIVE[f.dataset.live](f);
}));
document.getElementById('roleSelect').addEventListener('change', e => { setRole(e.target.value); ui.flash = null; render(); });
document.getElementById('actingSelect').addEventListener('change', e => { setActing(ui.role, e.target.value); ui.flash = null; render(); });
window.addEventListener('hashchange', () => { ui.flash = ui.carryFlash; ui.carryFlash = null; render(); window.scrollTo(0, 0); });

render();
