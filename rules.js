'use strict';
/* =============================================================================
   BreakRide prototype: data layer and business rules.
   Synthetic data only. No login, no server, no payments.

   Browser storage (localStorage). These keys are the DFD data stores:
     D1 members   D2 rides   D3 bookings   D4 breaks
   ============================================================================= */

/* ---------- business-rule parameters ---------- */
const HOUR = 36e5, DAY = 24 * HOUR;
const MAX_SEATS = 6;            // BR-01
const CUTOFF_HOURS = 48;        // BR-03
const LATE_HOURS = 24;          // BR-05
const MAX_STRIKES = 2;          // BR-05
const FUEL_MIN = 1.5, FUEL_MAX = 9;   // FR-09 input check

const RS = { OPEN: 'Open', FULL: 'Full', DEPARTED: 'Departed', CANCELLED: 'Cancelled' };
const BK = { REQ: 'Requested', CONF: 'Confirmed', DECL: 'Declined', CANC: 'Cancelled', RIDE_CANC: 'Ride cancelled', DONE: 'Completed' };
const ACTIVE = [BK.REQ, BK.CONF];
const STORES = ['members', 'rides', 'bookings', 'breaks'];

/* ---------- storage ---------- */
const db = {
  read(key) {
    try { const v = JSON.parse(localStorage.getItem(key)); return Array.isArray(v) ? v : null; }
    catch (e) { return null; }
  },
  all(key) { return this.read(key) || []; },
  write(key, rows) { localStorage.setItem(key, JSON.stringify(rows)); },
};
const getMember = id => db.all('members').find(m => m.memberId === id);
const getRide = id => db.all('rides').find(r => r.rideId === id);
const getBreak = id => db.all('breaks').find(b => b.breakId === id);

function ensureData() {
  if (STORES.some(k => db.read(k) === null)) seedDemoData();
}

/* ---------- helpers ---------- */
const pad = n => String(n).padStart(2, '0');
const ymd = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const toLocalInput = d => { d = new Date(d); return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
function atDay(offset, hour = 9) {
  const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset); d.setHours(hour); return d;
}
const hoursUntil = iso => (new Date(iso).getTime() - Date.now()) / HOUR;
const money = x => '$' + Number(x).toFixed(2);
const ceil2 = x => Math.ceil(x * 100 - 1e-6) / 100;
function nextId(rows, field, prefix, floor) {
  const max = rows.reduce((m, r) => Math.max(m, Number(String(r[field]).replace(/\D/g, '')) || 0), floor);
  return prefix + (max + 1);
}
function fmtDT(iso) {
  return new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function fmtDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
function relTime(iso) {
  const h = hoursUntil(iso), a = Math.abs(h);
  const txt = a < 48 ? `${Math.round(a)} h` : `${Math.round(a / 24)} days`;
  return h >= 0 ? `in ${txt}` : `${txt} ago`;
}

/* ---------- BR-02: equal fuel split, driver included (FR-03) ---------- */
// Trip cost is rounded to the cent first; each share is that cost split evenly and rounded up to the cent.
const fuelCost = (ride, price) => Math.round(ride.distanceMiles / ride.mpg * price * 100) / 100;
const rideCost = ride => fuelCost(ride, getBreak(ride.breakId).fuelPrice);
const shareOf = (cost, riders) => ceil2(cost / (riders + 1));       // riders + 1 driver

function refreshEstimates(ride, bookings) {
  const cost = rideCost(ride);
  for (const b of bookings) {
    if (b.rideId !== ride.rideId) continue;
    if (b.status === BK.CONF) b.shareEstimate = shareOf(cost, ride.seatsTaken);
    if (b.status === BK.REQ) b.shareEstimate = shareOf(cost, ride.seatsTaken + 1);
  }
}

/* ---------- rule errors (FR-10) ---------- */
class RuleError extends Error {
  constructor(rule, message) { super(message); this.rule = rule; }
}
const fail = (rule, msg) => { throw new RuleError(rule, msg); };
const check = (ok, rule, msg) => { if (!ok) fail(rule, msg); };

function addStrike(memberId) {                                        // BR-05
  const members = db.all('members');
  const m = members.find(x => x.memberId === memberId);
  m.strikes += 1;
  if (m.strikes >= MAX_STRIKES) m.status = 'Suspended';
  db.write('members', members);
  return m.status === 'Suspended'
    ? ` Late cancellation: ${m.displayName} now has ${m.strikes} strikes and is suspended for the rest of the semester (BR-05).`
    : ` Late cancellation: ${m.displayName} received strike ${m.strikes} of ${MAX_STRIKES} (BR-05).`;
}

/* ---------- FR-01 Post a ride (DFD 2.0) ---------- */
function postRide(driverId, v) {
  const m = getMember(driverId);
  if (m.status !== 'Active') fail('BR-05', `${m.displayName} is suspended after ${m.strikes} late cancellations and cannot post rides this semester.`);
  const destination = (v.destination || '').trim();
  check(destination.length >= 2 && destination.length <= 40, null, 'Enter a destination city (2 to 40 characters).');
  const seats = Number(v.seatsOffered);
  check(v.seatsOffered !== '' && Number.isInteger(seats) && seats >= 1, null, 'Seats offered must be a whole number of at least 1.');
  check(seats <= MAX_SEATS, 'BR-01', `A ride may offer at most ${MAX_SEATS} seats. You entered ${seats}.`);
  const dist = Number(v.distanceMiles), mpg = Number(v.mpg);
  check(v.distanceMiles !== '' && dist >= 10 && dist <= 3000, null, 'One-way distance must be between 10 and 3,000 miles.');
  check(v.mpg !== '' && mpg >= 5 && mpg <= 150, null, 'Vehicle MPG must be between 5 and 150.');
  const br = getBreak(v.breakId);
  check(br, null, 'Choose the break this trip is for.');
  check(v.departAt, null, 'Choose a departure date and time.');
  const dep = new Date(v.departAt);
  check(!isNaN(dep.getTime()) && dep.getTime() > Date.now(), null, 'Departure must be a valid date and time in the future.');
  const day = ymd(dep);
  if (day < br.startDate || day > br.endDate) {
    fail('BR-06', `${fmtDate(day)} is outside ${br.name} (${fmtDate(br.startDate)} to ${fmtDate(br.endDate)}). Rides must depart inside an official break window.`);
  }
  check(v.attested === true, 'BR-07', 'Confirm that you hold a valid driver\'s license and insurance before posting.');

  const rides = db.all('rides');
  const ride = {
    rideId: nextId(rides, 'rideId', 'R-', 1000), driverId, breakId: br.breakId, destination,
    departAt: dep.toISOString(), seatsOffered: seats, seatsTaken: 0,
    distanceMiles: dist, mpg, attested: true, status: RS.OPEN,
  };
  rides.push(ride);
  db.write('rides', rides);
  return `Ride ${ride.rideId} to ${destination} posted for ${br.name}. Trip fuel cost ${money(rideCost(ride))}.`;
}

/* ---------- FR-04 Request a seat (DFD 4.1 to 4.3) ---------- */
function requestSeat(riderId, rideId) {
  const m = getMember(riderId), r = getRide(rideId);
  check(r, null, 'That ride no longer exists.');
  check(r.driverId !== riderId, null, 'You cannot request a seat on your own ride.');
  // 4.1 Check member standing
  if (m.status !== 'Active') fail('BR-05', `${m.displayName} is suspended after ${m.strikes} late cancellations and cannot request seats this semester.`);
  check([RS.OPEN, RS.FULL].includes(r.status), null, `This ride is ${r.status.toLowerCase()}.`);
  // 4.2 Check booking window and limit
  const h = hoursUntil(r.departAt);
  if (h < CUTOFF_HOURS) fail('BR-03', `Seat requests close ${CUTOFF_HOURS} hours before departure. This ride leaves in ${Math.max(0, Math.floor(h))} hours.`);
  const br = getBreak(r.breakId);
  const inBreak = new Set(db.all('rides').filter(x => x.breakId === r.breakId).map(x => x.rideId));
  const bookings = db.all('bookings');
  const existing = bookings.find(b => b.riderId === riderId && ACTIVE.includes(b.status) && inBreak.has(b.rideId));
  if (existing) {
    const er = getRide(existing.rideId);
    fail('BR-04', `${m.displayName} already has an active booking for ${br.name} (${existing.status.toLowerCase()} on ${er.destination}, ${er.rideId}). Only one active booking is allowed per break.`);
  }
  if (r.seatsTaken >= r.seatsOffered) fail('BR-01', `All ${r.seatsOffered} seats on this ride are taken.`);
  // 4.3 Record seat request
  const b = {
    bookingId: nextId(bookings, 'bookingId', 'K-', 5000), rideId, riderId, status: BK.REQ,
    requestedAt: new Date().toISOString(), shareEstimate: shareOf(rideCost(r), r.seatsTaken + 1), shareFinal: null,
  };
  bookings.push(b);
  db.write('bookings', bookings);
  return `Seat requested on ${r.destination} (${r.rideId}). If ${getMember(r.driverId).displayName} accepts, your share is about ${money(b.shareEstimate)}.`;
}

/* ---------- FR-05 Accept or decline (DFD 4.4, 4.5) ---------- */
function decideBooking(driverId, bookingId, accept) {
  const bookings = db.all('bookings'), rides = db.all('rides');
  const b = bookings.find(x => x.bookingId === bookingId);
  check(b, null, 'That request no longer exists.');
  const r = rides.find(x => x.rideId === b.rideId);
  check(r.driverId === driverId, null, 'Only the driver of this ride can decide on its requests.');
  check(b.status === BK.REQ, null, `This request is already ${b.status.toLowerCase()}.`);
  check([RS.OPEN, RS.FULL].includes(r.status), null, `This ride is ${r.status.toLowerCase()}.`);
  const rider = getMember(b.riderId);
  if (!accept) {
    b.status = BK.DECL;
    db.write('bookings', bookings);
    return `Declined ${rider.displayName}'s request.`;
  }
  if (r.seatsTaken >= r.seatsOffered) fail('BR-01', `All ${r.seatsOffered} seats are already taken. Decline this request, or a confirmed rider must cancel first.`);
  b.status = BK.CONF;
  r.seatsTaken += 1;
  if (r.seatsTaken >= r.seatsOffered) r.status = RS.FULL;
  refreshEstimates(r, bookings);
  db.write('rides', rides);
  db.write('bookings', bookings);
  return `Accepted ${rider.displayName} (${r.seatsTaken} of ${r.seatsOffered} seats taken${r.status === RS.FULL ? '; the ride is now Full' : ''}). Each share is now ${money(shareOf(rideCost(r), r.seatsTaken))}.`;
}

/* ---------- FR-06 Cancellations (DFD 5.1 to 5.3) ---------- */
function cancelBooking(riderId, bookingId) {
  const bookings = db.all('bookings'), rides = db.all('rides');
  const b = bookings.find(x => x.bookingId === bookingId);
  check(b && b.riderId === riderId, null, 'That booking does not belong to this student.');
  check(ACTIVE.includes(b.status), null, `This booking is already ${b.status.toLowerCase()}.`);
  const r = rides.find(x => x.rideId === b.rideId);
  check([RS.OPEN, RS.FULL].includes(r.status) && hoursUntil(r.departAt) > 0, null, 'This ride has already left, so the booking can no longer be cancelled.');
  const late = b.status === BK.CONF && hoursUntil(r.departAt) < LATE_HOURS;
  if (b.status === BK.CONF) {
    r.seatsTaken -= 1;
    if (r.status === RS.FULL) r.status = RS.OPEN;
  }
  b.status = BK.CANC;
  refreshEstimates(r, bookings);
  db.write('rides', rides);
  db.write('bookings', bookings);
  return `Booking on ${r.destination} (${r.rideId}) cancelled; the seat is open again.` + (late ? addStrike(riderId) : '');
}

function cancelRide(driverId, rideId) {
  const bookings = db.all('bookings'), rides = db.all('rides');
  const r = rides.find(x => x.rideId === rideId);
  check(r && r.driverId === driverId, null, 'Only the driver can cancel this ride.');
  check([RS.OPEN, RS.FULL].includes(r.status), null, `This ride is already ${r.status.toLowerCase()}.`);
  check(hoursUntil(r.departAt) > 0, null, 'The departure time has passed. Mark the ride departed instead.');
  const late = hoursUntil(r.departAt) < LATE_HOURS;
  let affected = 0;
  for (const b of bookings) {
    if (b.rideId === rideId && ACTIVE.includes(b.status)) { b.status = BK.RIDE_CANC; affected += 1; }
  }
  r.status = RS.CANCELLED;
  r.seatsTaken = 0;
  db.write('rides', rides);
  db.write('bookings', bookings);
  return `Ride ${rideId} cancelled. ${affected} rider booking(s) set to "Ride cancelled"; those riders can search again.` + (late ? addStrike(driverId) : '');
}

/* ---------- FR-07 Mark departed and settle (DFD 6.0) ---------- */
function settleRide(driverId, rideId) {
  const bookings = db.all('bookings'), rides = db.all('rides');
  const r = rides.find(x => x.rideId === rideId);
  check(r && r.driverId === driverId, null, 'Only the driver can mark this ride departed.');
  check([RS.OPEN, RS.FULL].includes(r.status), null, `This ride is already ${r.status.toLowerCase()}.`);
  check(hoursUntil(r.departAt) <= 0, null, `A ride can be marked departed only after its departure time (${fmtDT(r.departAt)}).`);
  const cost = rideCost(r), share = shareOf(cost, r.seatsTaken);
  for (const b of bookings) {
    if (b.rideId !== rideId) continue;
    if (b.status === BK.CONF) { b.status = BK.DONE; b.shareFinal = share; b.shareEstimate = share; }
    else if (b.status === BK.REQ) { b.status = BK.DECL; }
  }
  r.status = RS.DEPARTED;
  db.write('rides', rides);
  db.write('bookings', bookings);
  return `Ride ${rideId} marked Departed. Fuel cost ${money(cost)} split among ${r.seatsTaken + 1} people: ${money(share)} each. Amounts are recorded only; riders pay the driver outside the system.`;
}

/* ---------- FR-09 Break settings (DFD 1.0) ---------- */
function saveBreak(v) {
  const name = (v.name || '').trim();
  check(name.length >= 3 && name.length <= 30, null, 'Break name must be 3 to 30 characters.');
  const re = /^\d{4}-\d{2}-\d{2}$/;
  check(re.test(v.startDate || '') && re.test(v.endDate || ''), null, 'Enter both a start date and an end date.');
  check(v.endDate >= v.startDate, null, 'The end date must be on or after the start date.');
  const price = Number(v.fuelPrice);
  check(v.fuelPrice !== '' && price >= FUEL_MIN && price <= FUEL_MAX, null, `Fuel price must be between ${money(FUEL_MIN)} and ${money(FUEL_MAX)} per gallon. You entered ${v.fuelPrice === '' ? 'nothing' : money(price)}.`);
  const breaks = db.all('breaks');
  let b;
  if (v.breakId) {
    b = breaks.find(x => x.breakId === v.breakId);
    check(b, null, 'That break no longer exists.');
    const outside = db.all('rides').filter(r => r.breakId === b.breakId && [RS.OPEN, RS.FULL].includes(r.status)
      && (ymd(r.departAt) < v.startDate || ymd(r.departAt) > v.endDate));
    if (outside.length) {
      fail('BR-06', `${outside.length} active ride(s) would fall outside the new dates (${outside.map(r => r.rideId).join(', ')}). Every ride must depart inside its break window.`);
    }
    Object.assign(b, { name, startDate: v.startDate, endDate: v.endDate, fuelPrice: Math.round(price * 100) / 100 });
  } else {
    b = { breakId: nextId(breaks, 'breakId', 'BRK-', 0), name, startDate: v.startDate, endDate: v.endDate, fuelPrice: Math.round(price * 100) / 100 };
    breaks.push(b);
  }
  db.write('breaks', breaks);
  const bookings = db.all('bookings');
  db.all('rides').filter(r => r.breakId === b.breakId).forEach(r => refreshEstimates(r, bookings));
  db.write('bookings', bookings);
  return `Saved ${name}: ${fmtDate(b.startDate)} to ${fmtDate(b.endDate)}, fuel ${money(b.fuelPrice)}/gal. Cost shares for its rides now use this price.`;
}

/* ---------- FR-02 Search ---------- */
function validateSearch(s) {
  if (s.from && s.to && s.from > s.to) return '"Leaving from" must be on or before "Leaving by".';
  if (s.maxShare !== '' && !(Number(s.maxShare) >= 0)) return 'Max share must be a number of $0 or more.';
  if (s.minSeats !== '' && !(Number.isInteger(Number(s.minSeats)) && Number(s.minSeats) >= 0 && Number(s.minSeats) <= MAX_SEATS)) {
    return `Min seats open must be a whole number from 0 to ${MAX_SEATS}.`;
  }
  return '';
}
function searchRides(s) {
  const q = (s.destination || '').trim().toLowerCase();
  return db.all('rides').filter(r =>
    (r.status === RS.OPEN || (s.showFull && r.status === RS.FULL)) &&
    hoursUntil(r.departAt) > 0 &&
    (!s.breakId || r.breakId === s.breakId) &&
    (!q || r.destination.toLowerCase().includes(q)) &&
    (!s.from || ymd(r.departAt) >= s.from) &&
    (!s.to || ymd(r.departAt) <= s.to) &&
    (s.minSeats === '' || r.seatsOffered - r.seatsTaken >= Number(s.minSeats)) &&
    (s.maxShare === '' || shareOf(rideCost(r), r.seatsTaken + 1) <= Number(s.maxShare))
  ).sort((a, b) => new Date(a.departAt) - new Date(b.departAt));
}

/* ---------- FR-08 Break report (DFD 7.0) ---------- */
function breakReport(breakId) {
  const rides = db.all('rides').filter(r => r.breakId === breakId);
  const ids = new Set(rides.map(r => r.rideId));
  const bookings = db.all('bookings').filter(b => ids.has(b.rideId));
  const live = rides.filter(r => r.status !== RS.CANCELLED);
  const offered = live.reduce((a, r) => a + r.seatsOffered, 0);
  const filled = live.reduce((a, r) => a + r.seatsTaken, 0);
  const settled = bookings.filter(b => b.status === BK.DONE);
  const settledTotal = settled.reduce((a, b) => a + b.shareFinal, 0);
  const confirmed = bookings.filter(b => b.status === BK.CONF);
  const projected = confirmed.reduce((a, b) => {
    const r = rides.find(x => x.rideId === b.rideId);
    return a + shareOf(rideCost(r), r.seatsTaken);
  }, 0);
  const byStatus = Object.values(RS).map(s => [s, rides.filter(r => r.status === s).length]);
  return {
    rides, posted: rides.length, byStatus, offered, filled,
    fillRate: offered ? Math.round(filled / offered * 100) : 0,
    settledCount: settled.length, settledTotal, avgShare: settled.length ? settledTotal / settled.length : 0,
    confirmedCount: confirmed.length, projected,
    cancelledBookings: bookings.filter(b => b.status === BK.CANC || b.status === BK.RIDE_CANC).length,
  };
}

/* ---------- FR-11 Seed / reset demo data (all synthetic) ---------- */
function seedDemoData() {
  const members = [
    ['M01', 'Maya R.'], ['M02', 'Devon T.'], ['M03', 'Luis A.'], ['M04', 'Priya S.'], ['M05', 'Jordan K.'],
    ['M06', 'Sam W.'], ['M07', 'Aisha B.'], ['M08', 'Chris L.'], ['M09', 'Taylor N.'], ['M10', 'Ben O.'],
    ['M11', 'Riley C.', 1], ['M12', 'Morgan D.', 2], ['M13', 'Alex P.'], ['M14', 'Jamie F.'], ['M15', 'Casey H.'],
  ].map(([memberId, displayName, strikes = 0]) => ({
    memberId, displayName, strikes, status: strikes >= MAX_STRIKES ? 'Suspended' : 'Active',
  }));

  // Dates are relative to today so every demo scenario keeps working whenever the page is opened.
  const breaks = [
    { breakId: 'BRK-1', name: 'Fall Break', startDate: ymd(atDay(-12)), endDate: ymd(atDay(-6)), fuelPrice: 3.10 },
    { breakId: 'BRK-2', name: 'Winter Break', startDate: ymd(atDay(0)), endDate: ymd(atDay(21)), fuelPrice: 3.20 },
    { breakId: 'BRK-3', name: 'Spring Break', startDate: ymd(atDay(95)), endDate: ymd(atDay(103)), fuelPrice: 3.35 },
  ];
  const soon = new Date(Math.ceil((Date.now() + 20 * HOUR) / HOUR) * HOUR);   // under 24 h away
  const mk = (rideId, driverId, breakId, destination, dep, seatsOffered, distanceMiles, mpg) => ({
    rideId, driverId, breakId, destination, departAt: dep.toISOString(), seatsOffered, seatsTaken: 0,
    distanceMiles, mpg, attested: true, status: RS.OPEN,
  });
  const rides = [
    mk('R-0901', 'M02', 'BRK-1', 'Atlanta, GA', atDay(-11, 9), 3, 270, 28),
    mk('R-0902', 'M03', 'BRK-1', 'Miami, FL', atDay(-10, 8), 2, 480, 34),
    mk('R-1001', 'M01', 'BRK-2', 'Fort Myers, FL', atDay(4, 9), 3, 380, 30),
    mk('R-1002', 'M02', 'BRK-2', 'Atlanta, GA', soon, 3, 270, 28),
    mk('R-1003', 'M03', 'BRK-2', 'Miami, FL', atDay(6, 8), 4, 480, 34),
    mk('R-1004', 'M07', 'BRK-2', 'Orlando, FL', atDay(5, 14), 2, 260, 25),
    mk('R-1005', 'M10', 'BRK-2', 'Birmingham, AL', atDay(8, 10), 3, 300, 32),
    mk('R-1006', 'M01', 'BRK-3', 'Fort Myers, FL', atDay(96, 9), 3, 380, 30),
  ];
  const bookings = [];
  const book = (rideId, riderId, status, daysAgo) => bookings.push({
    bookingId: 'K-' + (5001 + bookings.length), rideId, riderId, status,
    requestedAt: new Date(Date.now() - daysAgo * DAY).toISOString(), shareEstimate: null, shareFinal: null,
  });
  book('R-0901', 'M04', BK.DONE, 20); book('R-0901', 'M05', BK.DONE, 20);
  book('R-0902', 'M06', BK.CONF, 18); book('R-0902', 'M08', BK.CONF, 18);
  book('R-1001', 'M04', BK.CONF, 3); book('R-1001', 'M05', BK.REQ, 1);
  book('R-1002', 'M06', BK.CONF, 4); book('R-1002', 'M11', BK.CONF, 4);
  book('R-1004', 'M08', BK.CONF, 5); book('R-1004', 'M09', BK.CONF, 5); book('R-1004', 'M14', BK.REQ, 6);

  for (const r of rides) {
    r.seatsTaken = bookings.filter(b => b.rideId === r.rideId && (b.status === BK.CONF || b.status === BK.DONE)).length;
    if (r.seatsTaken >= r.seatsOffered) r.status = RS.FULL;
  }
  rides.find(r => r.rideId === 'R-0901').status = RS.DEPARTED;
  for (const b of bookings) {
    const r = rides.find(x => x.rideId === b.rideId);
    const cost = fuelCost(r, breaks.find(x => x.breakId === r.breakId).fuelPrice);
    b.shareEstimate = shareOf(cost, b.status === BK.REQ ? r.seatsTaken + 1 : r.seatsTaken);
    if (b.status === BK.DONE) b.shareFinal = b.shareEstimate;
  }
  db.write('members', members);
  db.write('breaks', breaks);
  db.write('rides', rides);
  db.write('bookings', bookings);
}
