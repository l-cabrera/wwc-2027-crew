/**
 * WWC 2027 Trip Crew — Google Apps Script API
 * --------------------------------------------
 * Paste this file into the spreadsheet's Apps Script editor
 * (Extensions → Apps Script). See README.md for the full setup.
 *
 * The web app speaks one protocol: POST a JSON body
 *   { action, code, member, ...payload }
 * and it answers
 *   { ok: true, data: <snapshot> }  or  { ok: false, error: "..." }
 *
 * Every successful call (reads and writes) returns the full snapshot of
 * the group's data, so the app always ends up in sync with the sheet.
 *
 * Who is who: viewing needs only the group code. Every change also needs the
 * person's PIN, kept in the PIN column of the Members tab (only sheet editors
 * can see it; it is never sent to the app). To reset someone's PIN, clear
 * their cell (they pick a new one next time) or type a new 4-digit PIN.
 *
 * Columns are found by their header text, not by position, so you can
 * reorder or add columns in the sheet without breaking anything — just
 * keep the header names below.
 */

// The group spreadsheet. Used when the script isn't attached to it directly
// (a standalone Apps Script project); harmless when it is.
const SPREADSHEET_ID = '1SCuVgO6lxlTJgM6S_GDlrnCGSgndm0e_Fuz7atu6nZ4';

let ss__ = null;
function ss_() {
  if (!ss__) ss__ = SpreadsheetApp.getActive() || SpreadsheetApp.openById(SPREADSHEET_ID);
  return ss__;
}

const TABS = {
  members: 'Members',
  matches: 'Match Schedule',
  rsvps: 'RSVP Log',
  cities: 'Cities & Hangouts',
  trips: 'Travel & Lodging',
  places: 'Places & Plans',
  photos: 'Photos',
  tickets: 'Ticket Purchases',
  extras: 'Extras',
  results: 'Results',
};

const RSVP_STATUSES = ['Going', 'Interested', 'Extra Ticket', 'Need Ticket', 'Skipping'];
const LODGING_STATUSES = ['Booked', 'Open to Joint Airbnb', 'Need Lodging', 'Staying w/ Friends'];
const LANDING_TIMES = ['Morning', 'Afternoon', 'Evening'];
const PLACE_CATEGORIES = ['Food & Drink', 'Nightlife', 'Sightseeing', 'Beach & Outdoors', 'Watch Party', 'Other'];

const MEMBER_HEADERS = ['Name', 'Color', 'Added', 'PIN', 'Photo', 'Email'];
const PHOTO_HEADERS = ['Name', 'Version', 'Photo', 'Updated'];

const PIN_MAX_TRIES = 5; // wrong PINs in a row before a name is locked…
const PIN_LOCK_SECONDS = 15 * 60; // …for this long

// Actions anyone with the group code may call. Every other action needs the
// member's PIN; these three handle PINs themselves.
const READ_ACTIONS = { bootstrap: true, photos: true };
const PIN_ACTIONS = { checkPin: true, claimPin: true, addMember: true };
const PLACE_HEADERS = ['ID', 'City', 'Title', 'Category', 'Date', 'Time', 'Link', 'Notes', 'Added By', 'Going', 'Created'];
// Ticket purchase numbers: crew buying the same match can enter them to try to sit together.
// Matches = comma-separated match numbers.
const TICKET_HEADERS = ['ID', 'Member Name', 'Purchase #', 'Seats', 'Matches', 'Notes', 'Updated'];
// Extras: one row per person per game (bracket, knockout, xi). Data is the picks as JSON.
const EXTRA_HEADERS = ['Member Name', 'Kind', 'Data', 'Progress', 'Updated'];
const EXTRA_KINDS = { bracket: true, knockout: true, xi: true };
// Real results, for scoring brackets. Filled in by hand or by a results service.
// Teams are 3-letter codes as in the app (BRA, USA…); PK Winner only when a knockout match went to penalties.
// For knockout matches, put Home and Away in as soon as they're known (the knockout bracket opens
// once all eight Round of 16 matches have both teams).
const RESULT_HEADERS = ['Match #', 'Home', 'Away', 'Home Goals', 'Away Goals', 'PK Winner', 'Updated'];
// Brackets lock at kickoff: the opening match, and the first Round of 16 match (Brazil time).
const LOCKS = { bracket: new Date('2027-06-24T16:00:00-03:00'), knockout: new Date('2027-07-10T16:00:00-03:00') };
const R16_MATCHES = [49, 50, 51, 52, 53, 54, 55, 56];
// Travel & Lodging also gets a "Plan" column: Planning (tentative) or Booked. Blank counts as Booked.

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

/** Health check only — never returns group data. */
function doGet() {
  return json_({ ok: true, service: 'wwc-trip-crew' });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'Bad request' });
  }

  const expected = PropertiesService.getScriptProperties().getProperty('GROUP_CODE');
  if (!expected) return json_({ ok: false, error: 'The group code has not been set up yet (GROUP_CODE script property).' });
  if (norm_(req.code) !== norm_(expected)) return json_({ ok: false, error: 'bad_code' });

  const action = ACTIONS[req.action];
  if (!action) return json_({ ok: false, error: 'Unknown action: ' + req.action });

  try {
    const data = withLock_(function () {
      if (req.action === 'photos') return action(req);
      let viewer = '';
      if (!READ_ACTIONS[req.action]) {
        const actor = clean_(req.member, 60);
        if (!actor) throw new Error('Pick your name first.');
        if (!PIN_ACTIONS[req.action]) checkPin_(actor, req.pin);
        action(req, actor);
        viewer = req.action === 'updateProfile' ? clean_(req.name, 60) : actor;
      } else if (req.member && req.pin && pinMatches_(req.member, req.pin)) {
        viewer = clean_(req.member, 60); // signed in: include their own hidden bracket picks
      }
      return snapshot_(viewer);
    });
    return json_({ ok: true, data: data });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

// ---------------------------------------------------------------------------
// Actions (writes). Each receives the request and the acting member's name.
// ---------------------------------------------------------------------------

const ACTIONS = {
  bootstrap: function () {},

  /** Photos for the given names: [{ name, v, url }]. Group code only. */
  photos: function (req) {
    if (!optionalTab_(TABS.photos)) return { photos: [] };
    const want = {};
    (req.names || []).forEach(function (n) { want[norm_(n)] = true; });
    const out = [];
    rows_(TABS.photos, 'Name', function (t, r) {
      const name = String(t.get(r, 'Name')).trim();
      if (name && want[norm_(name)]) out.push({ name: name, v: String(t.get(r, 'Version')), url: String(t.get(r, 'Photo')) });
      return null;
    });
    return { photos: out };
  },

  /** Sign in as an existing member: just verifies the PIN. */
  checkPin: function (req, actor) {
    checkPin_(actor, req.pin);
  },

  /** First sign-in for a member who has no PIN yet: sets it. */
  claimPin: function (req, actor) {
    const pin = validPin_(req.pin);
    const t = ensureTab_(TABS.members, MEMBER_HEADERS);
    const idx = t.findIndex(function (r) { return same_(t.get(r, 'Name'), actor); });
    if (idx >= 0 && pinOf_(t.get(t.values[idx], 'PIN'))) throw new Error('already_has_pin');
    if (idx >= 0) t.write(t.sheetRow(idx), { PIN: "'" + pin });
    else t.write(t.freeRow('Name', ['Name', 'Color']), { Name: actor, Color: '', Added: new Date(), PIN: "'" + pin });
  },

  /** A brand-new person joins with a color and a PIN. */
  addMember: function (req, actor) {
    const pin = validPin_(req.pin);
    const t = ensureTab_(TABS.members, MEMBER_HEADERS);
    if (t.findIndex(function (r) { return same_(t.get(r, 'Name'), actor); }) >= 0 || nameUsedAnywhere_(actor)) throw new Error('name_taken');
    t.write(t.freeRow('Name', ['Name', 'Color']), { Name: actor, Color: clean_(req.color, 20), Added: new Date(), PIN: "'" + pin });
  },

  /**
   * Change your name and/or optional email. A new name is written everywhere
   * the old one appears: Members, Photos, RSVPs, Travel, Places (Added By and
   * Going) and Ticket Purchases.
   */
  updateProfile: function (req, actor) {
    const name = String(req.name == null ? '' : req.name).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!name) throw new Error('Enter your name.');
    if (name.length > 40) throw new Error('Keep your name under 40 characters.');
    if (name.indexOf(',') >= 0) throw new Error('Names can’t have commas.');
    if (/^[=+\-@']/.test(name)) throw new Error('Start your name with a letter.');
    const email = String(req.email == null ? '' : req.email).trim();
    if (email && (email.length > 100 || !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email))) throw new Error('That email doesn’t look right.');

    const t = ensureTab_(TABS.members, MEMBER_HEADERS);
    if (!same_(name, actor)) {
      const taken = t.findIndex(function (r) { return same_(t.get(r, 'Name'), name); }) >= 0 || nameUsedAnywhere_(name);
      if (taken) throw new Error('Someone in the crew already goes by that name.');
    }
    const idx = t.findIndex(function (r) { return same_(t.get(r, 'Name'), actor); });
    if (idx < 0) throw new Error('pin_required');
    t.write(t.sheetRow(idx), { Name: name, Email: email });
    if (name === actor) return;

    renameIn_(TABS.photos, 'Name');
    renameIn_(TABS.rsvps, 'Member Name');
    renameIn_(TABS.trips, 'Member Name');
    renameIn_(TABS.places, 'ID', 'Added By');
    renameIn_(TABS.places, 'ID', 'Going', true);
    renameIn_(TABS.tickets, 'ID', 'Member Name');
    renameIn_(TABS.extras, 'Member Name');
    // A failed-PIN counter belongs to the person, not the old spelling.
    const cache = CacheService.getScriptCache();
    const fails = cache.get('pinfail:' + norm_(actor));
    if (fails) { cache.put('pinfail:' + norm_(name), fails, PIN_LOCK_SECONDS); cache.remove('pinfail:' + norm_(actor)); }

    /** Rewrites cells in column `col` of a tab (found by its `key` header) that name `actor`. */
    function renameIn_(tab, key, col, isList) {
      if (!optionalTab_(tab)) return;
      col = col || key;
      const tb = table_(tab, key);
      if (tb.cols[col] == null) return;
      tb.values.forEach(function (r, i) {
        const v = String(tb.get(r, col));
        if (isList) {
          const names = splitNames_(v);
          if (names.some(function (n) { return same_(n, actor); })) {
            tb.write(tb.sheetRow(i), (function (o) { o[col] = names.map(function (n) { return same_(n, actor) ? name : n; }).join(', '); return o; })({}));
          }
        } else if (same_(v, actor)) {
          tb.write(tb.sheetRow(i), (function (o) { o[col] = name; return o; })({}));
        }
      });
    }
  },

  /** Your bracket, knockout bracket or Dream XI. The app checks the picks; this checks the timing. */
  savePrediction: function (req, actor) {
    const kind = String(req.kind || '');
    if (!EXTRA_KINDS[kind]) throw new Error('Unknown game.');
    if (LOCKS[kind] && new Date() >= LOCKS[kind]) throw new Error('Picks are locked: the games have started.');
    if (kind === 'knockout' && !r16IsSet_()) throw new Error('The knockout bracket opens once the Round of 16 is set.');
    const data = JSON.stringify(req.data || {});
    if (data.length > 20000) throw new Error('That’s too much to save.');
    const t = ensureTab_(TABS.extras, EXTRA_HEADERS);
    const idx = t.findIndex(function (r) { return same_(t.get(r, 'Member Name'), actor) && t.get(r, 'Kind') === kind; });
    const row = idx >= 0 ? t.sheetRow(idx) : t.freeRow('Member Name', ['Member Name', 'Kind']);
    t.write(row, { 'Member Name': actor, Kind: kind, Data: data, Progress: clampInt_(req.progress, 0, 100), Updated: new Date() });
  },

  /** Save (or with an empty photo, remove) your profile photo. */
  setPhoto: function (req, actor) {
    const url = String(req.photo || '');
    if (url && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(url) || url.length > 48000)) throw new Error('That photo could not be saved. Try another one.');
    const v = url ? (/^[a-z0-9]{4,24}$/i.test(String(req.v || '')) ? String(req.v) : newId_()) : '';
    const photos = ensureTab_(TABS.photos, PHOTO_HEADERS);
    if (!photos.sh.isSheetHidden()) photos.sh.hideSheet();
    const pIdx = photos.findIndex(function (r) { return same_(photos.get(r, 'Name'), actor); });
    if (url) {
      const row = pIdx >= 0 ? photos.sheetRow(pIdx) : photos.freeRow('Name', ['Name', 'Photo']);
      photos.write(row, { Name: actor, Version: v, Photo: url, Updated: new Date() });
    } else if (pIdx >= 0) {
      photos.clear(photos.sheetRow(pIdx), PHOTO_HEADERS);
    }
    const t = ensureTab_(TABS.members, MEMBER_HEADERS);
    const idx = t.findIndex(function (r) { return same_(t.get(r, 'Name'), actor); });
    if (idx >= 0) t.write(t.sheetRow(idx), { Photo: v });
  },

  setRsvp: function (req, actor) {
    const match = Number(req.match);
    if (!match) throw new Error('Missing match number.');
    const status = clean_(req.status, 20);
    if (status && RSVP_STATUSES.indexOf(status) < 0) throw new Error('Unknown RSVP status: ' + status);

    const t = table_(TABS.rsvps, 'Member Name');
    const idx = t.findIndex(function (r) {
      return same_(t.get(r, 'Member Name'), actor) && Number(t.get(r, 'Match #')) === match;
    });
    const writable = ['Member Name', 'Match #', 'RSVP Status', 'Ticket Qty', 'Notes / Contact'];

    if (!status) { // remove RSVP
      if (idx >= 0) t.clear(t.sheetRow(idx), writable);
      return;
    }
    const row = idx >= 0 ? t.sheetRow(idx) : t.freeRow('Member Name', writable);
    t.write(row, {
      'Member Name': actor,
      'Match #': match,
      'RSVP Status': status,
      'Ticket Qty': clampInt_(req.qty, 1, 20),
      'Notes / Contact': clean_(req.notes, 300),
    });
    addMemberIfMissing_(actor);
  },

  saveTrip: function (req, actor) {
    const trip = req.trip || {};
    const city = clean_(trip.city, 40);
    if (!city) throw new Error('Pick a city.');
    const arrival = isoDate_(trip.arrival);
    const departure = isoDate_(trip.departure);
    if (arrival && departure && departure < arrival) throw new Error('Departure is before arrival.');
    const landing = LANDING_TIMES.indexOf(trip.landing) >= 0 ? trip.landing : '';
    const lodging = LODGING_STATUSES.indexOf(trip.lodging) >= 0 ? trip.lodging : '';
    const plan = trip.plan === 'Planning' ? 'Planning' : 'Booked';

    const t = table_(TABS.trips, 'Member Name');
    t.ensureColumn('ID');
    t.ensureColumn('Plan');
    const id = validId_(trip.id);
    const idx = t.findIndex(function (r) { return String(t.get(r, 'ID')) === id; });
    if (idx >= 0 && !same_(t.get(t.values[idx], 'Member Name'), actor)) throw new Error('You can only edit your own travel.');

    const writable = ['Member Name', 'Host City', 'Arrival Date', 'Landing Time', 'Departure Date',
      'Lodging Status', 'Hotel / Airbnb Name', 'Address / Neighborhood', 'Notes / Flight Info', 'ID', 'Plan'];
    const row = idx >= 0 ? t.sheetRow(idx) : t.freeRow('Member Name', writable);
    t.write(row, {
      'Member Name': actor,
      'Host City': city,
      'Arrival Date': arrival,
      'Landing Time': landing,
      'Departure Date': departure,
      'Lodging Status': lodging,
      'Hotel / Airbnb Name': clean_(trip.lodgingName, 120),
      'Address / Neighborhood': clean_(trip.address, 200),
      'Notes / Flight Info': clean_(trip.notes, 400),
      'ID': id,
      'Plan': plan,
    });
    addMemberIfMissing_(actor);
  },

  deleteTrip: function (req, actor) {
    const t = table_(TABS.trips, 'Member Name');
    t.ensureColumn('ID');
    const id = String(req.id || '');
    const idx = t.findIndex(function (r) { return String(t.get(r, 'ID')) === id; });
    if (idx < 0) return;
    if (!same_(t.get(t.values[idx], 'Member Name'), actor)) throw new Error('You can only delete your own travel.');
    t.clear(t.sheetRow(idx), ['Member Name', 'Host City', 'Arrival Date', 'Landing Time', 'Departure Date',
      'Lodging Status', 'Hotel / Airbnb Name', 'Address / Neighborhood', 'Notes / Flight Info', 'ID', 'Plan']);
  },

  saveTicket: function (req, actor) {
    const k = req.ticket || {};
    const number = String(k.number == null ? '' : k.number).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40);
    if (!number) throw new Error('Enter the purchase number.');
    const matches = String((k.matches || []).join(','))
      .split(',')
      .map(function (x) { return Math.round(Number(x)); })
      .filter(function (n, i, a) { return n > 0 && n < 1000 && a.indexOf(n) === i; })
      .sort(function (a, b) { return a - b; });
    const t = ensureTab_(TABS.tickets, TICKET_HEADERS);
    const id = validId_(k.id);
    const idx = t.findIndex(function (r) { return String(t.get(r, 'ID')) === id; });
    if (idx >= 0 && !same_(t.get(t.values[idx], 'Member Name'), actor)) throw new Error('You can only edit your own purchase numbers.');
    const row = idx >= 0 ? t.sheetRow(idx) : t.freeRow('ID', ['ID', 'Member Name']);
    t.write(row, {
      'ID': id,
      'Member Name': actor,
      'Purchase #': "'" + number, // always text, so long numbers and leading zeros survive
      'Seats': clampInt_(k.seats, 1, 20),
      'Matches': matches.join(', '),
      'Notes': clean_(k.notes, 200),
      'Updated': new Date(),
    });
    addMemberIfMissing_(actor);
  },

  deleteTicket: function (req, actor) {
    if (!optionalTab_(TABS.tickets)) return;
    const t = ensureTab_(TABS.tickets, TICKET_HEADERS);
    const id = String(req.id || '');
    const idx = t.findIndex(function (r) { return String(t.get(r, 'ID')) === id; });
    if (idx < 0) return;
    if (!same_(t.get(t.values[idx], 'Member Name'), actor)) throw new Error('You can only delete your own purchase numbers.');
    t.sh.deleteRow(t.sheetRow(idx));
  },

  savePlace: function (req, actor) {
    const p = req.place || {};
    const title = clean_(p.title, 120);
    const city = clean_(p.city, 40);
    if (!title || !city) throw new Error('A plan needs a city and a title.');
    const t = ensureTab_(TABS.places, PLACE_HEADERS);
    const id = validId_(p.id);
    const idx = t.findIndex(function (r) { return String(t.get(r, 'ID')) === id; });

    const fields = {
      'ID': id,
      'City': city,
      'Title': title,
      'Category': PLACE_CATEGORIES.indexOf(p.category) >= 0 ? p.category : 'Other',
      'Date': isoDate_(p.date),
      'Time': p.time && /^\d{1,2}:\d{2}$/.test(p.time) ? "'" + p.time : '',
      'Link': /^https?:\/\//i.test(p.link || '') ? clean_(p.link, 400) : '',
      'Notes': clean_(p.notes, 400),
    };
    if (idx >= 0) {
      if (!same_(t.get(t.values[idx], 'Added By'), actor)) throw new Error('Only the person who added a plan can edit it.');
      t.write(t.sheetRow(idx), fields);
    } else {
      fields['Added By'] = actor;
      fields['Going'] = actor;
      fields['Created'] = new Date();
      t.write(t.freeRow('ID', ['ID', 'Title']), fields);
    }
  },

  togglePlaceJoin: function (req, actor) {
    const t = ensureTab_(TABS.places, PLACE_HEADERS);
    const id = String(req.id || '');
    const idx = t.findIndex(function (r) { return String(t.get(r, 'ID')) === id; });
    if (idx < 0) throw new Error('That plan no longer exists.');
    let going = splitNames_(t.get(t.values[idx], 'Going')).filter(function (n) { return !same_(n, actor); });
    if (req.join) going.push(actor);
    t.write(t.sheetRow(idx), { 'Going': going.join(', ') });
  },

  deletePlace: function (req, actor) {
    const t = ensureTab_(TABS.places, PLACE_HEADERS);
    const id = String(req.id || '');
    const idx = t.findIndex(function (r) { return String(t.get(r, 'ID')) === id; });
    if (idx < 0) return;
    if (!same_(t.get(t.values[idx], 'Added By'), actor)) throw new Error('Only the person who added a plan can delete it.');
    t.sh.deleteRow(t.sheetRow(idx));
  },
};

// ---------------------------------------------------------------------------
// Snapshot (read everything the app needs in one go)
// ---------------------------------------------------------------------------

/** `viewer`: the signed-in person (PIN checked), who also gets their own hidden bracket picks. */
function snapshot_(viewer) {
  const tz = ss_().getSpreadsheetTimeZone();

  const matches = rows_(TABS.matches, 'Match #', function (t, r) {
    const id = Number(t.get(r, 'Match #'));
    if (!id) return null;
    return {
      id: id,
      date: fmtDate_(t.get(r, 'Date'), tz),
      stage: String(t.get(r, 'Stage / Group')),
      city: String(t.get(r, 'City')),
      stadium: String(t.get(r, 'Stadium')),
      matchup: String(t.get(r, 'Matchup')),
    };
  });

  const cities = rows_(TABS.cities, 'Host City', function (t, r) {
    const name = String(t.get(r, 'Host City')).trim();
    if (!name) return null;
    return {
      name: name,
      travelDates: String(t.get(r, 'Travel Dates')),
      lodgingStatus: String(t.get(r, 'Lodging Status')),
      accommodation: String(t.get(r, 'Accommodation Notes')),
      neighborhoods: String(t.get(r, 'Best Neighborhoods to Stay')),
      nightlife: String(t.get(r, 'Places to Party & Nightlife')),
      mustVisit: String(t.get(r, 'Must-Visit Between Games')),
    };
  });

  const rsvps = rows_(TABS.rsvps, 'Member Name', function (t, r) {
    const member = String(t.get(r, 'Member Name')).trim();
    const match = Number(t.get(r, 'Match #'));
    const status = String(t.get(r, 'RSVP Status')).trim();
    if (!member || !match || !status) return null;
    return { member: member, match: match, status: status, qty: Number(t.get(r, 'Ticket Qty')) || 1, notes: String(t.get(r, 'Notes / Contact')) };
  });

  const trips = tripsWithIds_(tz);

  const places = optionalTab_(TABS.places) ? rows_(TABS.places, 'ID', function (t, r) {
    const id = String(t.get(r, 'ID')).trim();
    const title = String(t.get(r, 'Title')).trim();
    if (!id || !title) return null;
    return {
      id: id,
      city: String(t.get(r, 'City')),
      title: title,
      category: String(t.get(r, 'Category')) || 'Other',
      date: fmtDate_(t.get(r, 'Date'), tz),
      time: fmtTime_(t.get(r, 'Time'), tz),
      link: String(t.get(r, 'Link')),
      notes: String(t.get(r, 'Notes')),
      addedBy: String(t.get(r, 'Added By')),
      going: splitNames_(t.get(r, 'Going')),
    };
  }) : [];

  const tickets = optionalTab_(TABS.tickets) ? rows_(TABS.tickets, 'ID', function (t, r) {
    const id = String(t.get(r, 'ID')).trim();
    const member = String(t.get(r, 'Member Name')).trim();
    const number = String(t.get(r, 'Purchase #')).trim();
    if (!id || !member || !number) return null;
    return {
      id: id,
      member: member,
      number: number,
      seats: Number(t.get(r, 'Seats')) || 1,
      matches: String(t.get(r, 'Matches')).split(/[,\s]+/).map(Number).filter(function (n) { return n > 0; }),
      notes: String(t.get(r, 'Notes')),
    };
  }) : [];

  // Members = the Members tab, plus anyone who appears in the data but was added by hand.
  const members = [];
  const seen = {};
  function addM(name, color, hasPin, photo, email) {
    name = String(name || '').trim();
    if (!name || seen[name.toLowerCase()]) return;
    seen[name.toLowerCase()] = true;
    members.push({ name: name, color: color || '', hasPin: !!hasPin, photo: photo || '', email: email || '' });
  }
  if (optionalTab_(TABS.members)) {
    rows_(TABS.members, 'Name', function (t, r) {
      addM(t.get(r, 'Name'), String(t.get(r, 'Color')), !!pinOf_(t.get(r, 'PIN')), String(t.get(r, 'Photo')), String(t.get(r, 'Email')).trim());
      return null;
    });
  }
  rsvps.forEach(function (r) { addM(r.member); });
  trips.forEach(function (r) { addM(r.member); });
  places.forEach(function (p) { addM(p.addedBy); p.going.forEach(function (n) { addM(n); }); });
  tickets.forEach(function (k) { addM(k.member); });

  const now = new Date();
  const extras = optionalTab_(TABS.extras) ? rows_(TABS.extras, 'Member Name', function (t, r) {
    const member = String(t.get(r, 'Member Name')).trim();
    const kind = String(t.get(r, 'Kind')).trim();
    if (!member || !EXTRA_KINDS[kind]) return null;
    const out = { member: member, kind: kind, progress: Number(t.get(r, 'Progress')) || 0 };
    // Brackets stay hidden until they lock, so nobody copies; your own always comes back to you.
    if (kind === 'xi' || (LOCKS[kind] && now >= LOCKS[kind]) || same_(member, viewer)) {
      try { out.data = JSON.parse(String(t.get(r, 'Data')) || '{}'); } catch (e) { out.data = {}; }
    }
    return out;
  }) : [];
  extras.forEach(function (x) { addM(x.member); });

  return { members: members, matches: matches, cities: cities, rsvps: rsvps, trips: trips, places: places, tickets: tickets, extras: extras, results: results_(), playoffs: playoffWinners_(), at: now.toISOString() };
}

/** The Results tab: [{ match, home, away, hg, ag, pk }]. Goals are '' until played. */
function results_() {
  if (!optionalTab_(TABS.results)) return [];
  return rows_(TABS.results, 'Match #', function (t, r) {
    const match = Number(t.get(r, 'Match #'));
    if (!match) return null;
    const goals = function (h) { const v = t.get(r, h); return v === '' || v == null ? '' : Number(v); };
    return {
      match: match,
      home: String(t.get(r, 'Home')).trim().toUpperCase(),
      away: String(t.get(r, 'Away')).trim().toUpperCase(),
      hg: goals('Home Goals'),
      ag: goals('Away Goals'),
      pk: String(t.get(r, 'PK Winner')).trim().toUpperCase(),
    };
  });
}

function r16IsSet_() {
  const res = results_();
  return R16_MATCHES.every(function (id) { return res.some(function (r) { return r.match === id && r.home && r.away; }); });
}

/** Reads trips; rows typed in by hand get an ID so the app can edit them. */
function tripsWithIds_(tz) {
  const t = table_(TABS.trips, 'Member Name');
  const idCol = t.ensureColumn('ID');
  const out = [];
  t.values.forEach(function (r, i) {
    const member = String(t.get(r, 'Member Name')).trim();
    const city = String(t.get(r, 'Host City')).trim();
    if (!member || !city) return;
    let id = String(r[idCol] || '').trim();
    if (!id) {
      id = newId_();
      t.sh.getRange(t.sheetRow(i), idCol + 1).setValue(id);
    }
    out.push({
      id: id,
      member: member,
      city: city,
      arrival: fmtDate_(t.get(r, 'Arrival Date'), tz),
      landing: String(t.get(r, 'Landing Time')),
      departure: fmtDate_(t.get(r, 'Departure Date'), tz),
      lodging: String(t.get(r, 'Lodging Status')),
      lodgingName: String(t.get(r, 'Hotel / Airbnb Name')),
      address: String(t.get(r, 'Address / Neighborhood')),
      notes: String(t.get(r, 'Notes / Flight Info')),
      plan: norm_(t.get(r, 'Plan')) === 'planning' ? 'Planning' : 'Booked',
    });
  });
  return out;
}

// ---------------------------------------------------------------------------
// One-time setup: run this once from the editor (Run ▶ setup).
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Results from ESPN
// ---------------------------------------------------------------------------
//
// syncResults() fills the Results tab from ESPN's public scoreboard (the same
// feed the home panel uses). Run installResultsTrigger() once and it runs every
// 15 minutes by itself; outside the play-off and tournament dates it does nothing.
//   • World Cup games are matched to our Match # by date + city.
//   • Teams are written as soon as ESPN knows them (handy for the knockouts);
//     scores only once a game is over, so the leaderboard never counts a live score.
//   • The three play-offs go in rows P1, P2, P3. Once one is decided, the app
//     shows the winner everywhere in place of "AUT/SLV".
// You can still type results by hand; the next sync only changes a cell if ESPN
// has a final result that is different.

const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
const ESPN_LEAGUES = {
  wwc: { slug: 'fifa.wwc', from: '2027-06-24', to: '2027-07-25' },
  playoffs: { slug: 'fifa.wwcq.ply', from: '2027-02-01', to: '2027-02-28' },
};
const PLAYOFF_PATHS = { P1: ['AUT', 'SLV'], P2: ['VEN', 'RSA'], P3: ['HAI', 'GHA'] };
const MATCH_TZ = 'America/Sao_Paulo'; // kickoff times in Brazil

/** Every 15 minutes (via the trigger): looks at yesterday and today. */
function syncResults() {
  const today = new Date();
  const days = [new Date(today.getTime() - 86400000), today];
  return syncDays_(days, false);
}

/** Run by hand to (re)load every game played so far, e.g. after clearing the tab. */
function syncAllResults() {
  const days = [];
  Object.keys(ESPN_LEAGUES).forEach(function (k) {
    const L = ESPN_LEAGUES[k];
    for (let d = new Date(L.from + 'T12:00:00Z'); d <= new Date(L.to + 'T12:00:00Z') && d <= new Date(); d = new Date(d.getTime() + 86400000)) days.push(d);
  });
  return syncDays_(days, true);
}

function installResultsTrigger() {
  removeResultsTrigger();
  ScriptApp.newTrigger('syncResults').timeBased().everyMinutes(15).create();
  Logger.log('Results will now sync from ESPN every 15 minutes.');
}

function removeResultsTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (tr) {
    if (tr.getHandlerFunction() === 'syncResults') ScriptApp.deleteTrigger(tr);
  });
}

/** A dry run you can do today: reads the play-offs' first phase (Nov 28 – Dec 5) and logs it. Writes nothing. */
function testEspn() {
  ['2026-11-28', '2026-12-01', '2026-12-05'].forEach(function (day) {
    espnGames_(ESPN_LEAGUES.playoffs.slug, day).forEach(function (g) {
      Logger.log('%s  %s %s–%s %s  %s', day, g.home, g.hg, g.ag, g.away, g.final ? 'final' : g.status);
    });
  });
  Logger.log('Play-off winners worked out from those games (none expected, wrong teams): %s',
    JSON.stringify(playoffWinners_(espnGames_(ESPN_LEAGUES.playoffs.slug, '2026-12-05'))));
}

function syncDays_(dates, all) {
  const want = {};
  dates.forEach(function (d) {
    const day = Utilities.formatDate(d, 'UTC', 'yyyy-MM-dd');
    Object.keys(ESPN_LEAGUES).forEach(function (k) {
      const L = ESPN_LEAGUES[k];
      // A day either side, since a late kickoff in Brazil is the next day in UTC.
      if (day >= shiftDay_(L.from, -1) && day <= shiftDay_(L.to, 1)) (want[k] = want[k] || {})[day] = true;
    });
  });
  if (!Object.keys(want).length) return 'Not a match day.';

  const games = { wwc: [], playoffs: [] };
  Object.keys(want).forEach(function (k) {
    Object.keys(want[k]).forEach(function (day) {
      games[k] = games[k].concat(espnGames_(ESPN_LEAGUES[k].slug, day));
    });
  });

  return withLock_(function () {
    const t = ensureTab_(TABS.results, RESULT_HEADERS);
    const rowOf = {};
    t.values.forEach(function (r, i) { const k = String(t.get(r, 'Match #')).trim().toUpperCase(); if (k) rowOf[k] = i; });
    let changed = 0;
    function put(key, obj) {
      let i = rowOf[key];
      if (i == null) {
        const sheetRow = t.freeRow('Match #', ['Match #']);
        i = sheetRow - t.headerRow - 1;
        t.write(sheetRow, { 'Match #': /^\d+$/.test(key) ? Number(key) : key });
        t.values[i][t.cols['Match #']] = key;
        rowOf[key] = i;
      }
      const diff = {};
      Object.keys(obj).forEach(function (h) {
        if (String(t.get(t.values[i], h)).trim().toUpperCase() !== String(obj[h]).toUpperCase()) diff[h] = obj[h];
      });
      if (Object.keys(diff).length) {
        diff['Updated'] = new Date();
        t.write(t.sheetRow(i), diff);
        Object.keys(diff).forEach(function (h) { t.values[i][t.cols[h]] = diff[h]; });
        changed++;
      }
    }

    const ids = scheduleIndex_();
    games.wwc.forEach(function (g) {
      const id = ids[g.day + '|' + fold_(g.city)];
      if (id) put(String(id), resultCells_(g));
    });
    games.playoffs.forEach(function (g) {
      const path = pathOf_(g.home, g.away);
      if (path) put(path, resultCells_(g));
    });
    const msg = (all ? 'Full sync: ' : '') + changed + ' row(s) updated from ' + (games.wwc.length + games.playoffs.length) + ' ESPN game(s).';
    Logger.log(msg);
    return msg;
  });
}

/** What a game writes: teams once known, the score only when it's over. */
function resultCells_(g) {
  const out = {};
  if (g.home) out['Home'] = g.home;
  if (g.away) out['Away'] = g.away;
  if (g.final) {
    out['Home Goals'] = g.hg;
    out['Away Goals'] = g.ag;
    out['PK Winner'] = g.pk;
  }
  return out;
}

/** Fetches one day of a league from ESPN and returns simple game objects. */
function espnGames_(league, day) {
  const url = ESPN_BASE + league + '/scoreboard?dates=' + day.replace(/-/g, '');
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { Accept: 'application/json' } });
  if (res.getResponseCode() !== 200) {
    Logger.log('ESPN %s %s answered %s', league, day, res.getResponseCode());
    return [];
  }
  const body = JSON.parse(res.getContentText());
  return (body.events || []).map(espnGame_).filter(function (g) { return g; });
}

/**
 * One ESPN event → { day (yyyy-MM-dd in Brazil), city, home, away, hg, ag, pk, final, status }.
 * Teams are ESPN's 3-letter codes, which match ours ('' while still TBD).
 */
function espnGame_(ev) {
  const c = ev && ev.competitions && ev.competitions[0];
  if (!c || !c.competitors || c.competitors.length !== 2) return null;
  const side = function (ha) { return c.competitors.filter(function (k) { return k.homeAway === ha; })[0] || {}; };
  const h = side('home'), a = side('away');
  const code = function (k) {
    const s = String((k.team && k.team.abbreviation) || '').trim().toUpperCase();
    return /^[A-Z]{3}$/.test(s) && s !== 'TBD' ? s : '';
  };
  const type = (ev.status && ev.status.type) || {};
  const final = type.completed === true || type.state === 'post';
  const hg = Number(h.score), ag = Number(a.score);
  let pk = '';
  if (final && hg === ag) {
    if (h.shootoutScore != null && a.shootoutScore != null && Number(h.shootoutScore) !== Number(a.shootoutScore)) {
      pk = Number(h.shootoutScore) > Number(a.shootoutScore) ? code(h) : code(a);
    } else if (h.winner === true || a.winner === true) {
      pk = h.winner === true ? code(h) : code(a);
    }
  }
  const kickoff = new Date(ev.date || c.date);
  return {
    id: String(ev.id || ''),
    day: Utilities.formatDate(kickoff, MATCH_TZ, 'yyyy-MM-dd'),
    city: String((c.venue && c.venue.address && c.venue.address.city) || ''),
    home: code(h), away: code(a),
    hg: final ? hg : '', ag: final ? ag : '',
    pk: pk,
    final: final && !isNaN(hg) && !isNaN(ag),
    status: String(type.shortDetail || type.name || ''),
  };
}

/** 'date|city' → Match # from the Match Schedule tab. */
function scheduleIndex_() {
  const tz = ss_().getSpreadsheetTimeZone();
  const out = {};
  rows_(TABS.matches, 'Match #', function (t, r) {
    const id = Number(t.get(r, 'Match #'));
    if (id) out[fmtDate_(t.get(r, 'Date'), tz) + '|' + fold_(t.get(r, 'City'))] = id;
    return null;
  });
  return out;
}

function pathOf_(x, y) {
  return Object.keys(PLAYOFF_PATHS).filter(function (p) {
    const t = PLAYOFF_PATHS[p];
    return (t[0] === x && t[1] === y) || (t[0] === y && t[1] === x);
  })[0] || '';
}

/** { P1: 'AUT', ... } for the play-offs that are decided, from the Results tab (or from games, for testEspn). */
function playoffWinners_(games) {
  const out = {};
  const rows = games ? games.filter(function (g) { return g.final; }).map(function (g) { return { key: pathOf_(g.home, g.away), home: g.home, away: g.away, hg: g.hg, ag: g.ag, pk: g.pk }; })
    : !optionalTab_(TABS.results) ? [] : rows_(TABS.results, 'Match #', function (t, r) {
      const key = String(t.get(r, 'Match #')).trim().toUpperCase();
      if (!PLAYOFF_PATHS[key]) return null;
      const g = function (h) { const v = t.get(r, h); return v === '' || v == null ? NaN : Number(v); };
      return { key: key, home: String(t.get(r, 'Home')).trim().toUpperCase(), away: String(t.get(r, 'Away')).trim().toUpperCase(),
        hg: g('Home Goals'), ag: g('Away Goals'), pk: String(t.get(r, 'PK Winner')).trim().toUpperCase() };
    });
  rows.forEach(function (r) {
    const teams = PLAYOFF_PATHS[r.key];
    if (!teams || isNaN(r.hg) || isNaN(r.ag)) return;
    const w = r.hg > r.ag ? r.home : r.hg < r.ag ? r.away : r.pk;
    if (teams.indexOf(w) >= 0) out[r.key] = w;
  });
  return out;
}

function shiftDay_(day, n) {
  return Utilities.formatDate(new Date(new Date(day + 'T12:00:00Z').getTime() + n * 86400000), 'UTC', 'yyyy-MM-dd');
}

/** Lower case without accents: 'Brasília' → 'brasilia'. */
function fold_(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
}

function setup() {
  const members = ensureTab_(TABS.members, MEMBER_HEADERS);
  // Keep PINs as text so a PIN like 0042 keeps its zeros.
  members.sh.getRange(1, members.cols['PIN'] + 1, members.sh.getMaxRows(), 1).setNumberFormat('@');
  const photos = ensureTab_(TABS.photos, PHOTO_HEADERS);
  if (!photos.sh.isSheetHidden()) photos.sh.hideSheet();
  const places = ensureTab_(TABS.places, PLACE_HEADERS);
  places.sh.getRange(1, places.cols['Time'] + 1, places.sh.getMaxRows(), 1).setNumberFormat('@');
  const trips = table_(TABS.trips, 'Member Name');
  trips.ensureColumn('ID');
  trips.ensureColumn('Plan');
  const tickets = ensureTab_(TABS.tickets, TICKET_HEADERS);
  tickets.sh.getRange(1, tickets.cols['Purchase #'] + 1, tickets.sh.getMaxRows(), 1).setNumberFormat('@');
  ensureTab_(TABS.extras, EXTRA_HEADERS);
  const results = ensureTab_(TABS.results, RESULT_HEADERS);
  if (results.values.length === 0) {
    // One row per knockout match, ready for the teams and scores.
    const rows = [];
    for (let id = 49; id <= 64; id++) rows.push([id, '', '', '', '', '', '']);
    results.sh.getRange(results.headerRow + 1, 1, rows.length, RESULT_HEADERS.length).setValues(rows);
  }

  // Seed Members with everyone already in the sheet.
  const snap = snapshot_();
  snap.members.forEach(function (m) { addMemberIfMissing_(m.name); });

  const code = PropertiesService.getScriptProperties().getProperty('GROUP_CODE');
  Logger.log(code
    ? 'Setup done. Group code is set.'
    : 'Setup done. NEXT: Project Settings → Script properties → add GROUP_CODE.');
}

// ---------------------------------------------------------------------------
// Sheet helpers
// ---------------------------------------------------------------------------

/**
 * Loads a tab as a table. The header row is the first row (of the top 15)
 * that contains "keyHeader", so tabs with a title block above the table work.
 */
function table_(name, keyHeader) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('Missing tab: ' + name);
  const lastRow = sh.getLastRow();
  const lastCol = Math.max(sh.getLastColumn(), 1);
  const top = sh.getRange(1, 1, Math.max(Math.min(15, lastRow), 1), lastCol).getValues();
  let hr = -1;
  for (let r = 0; r < top.length && hr < 0; r++) {
    if (top[r].some(function (v) { return String(v).trim() === keyHeader; })) hr = r;
  }
  if (hr < 0) throw new Error('Could not find the "' + keyHeader + '" header in ' + name);

  const headerRow = hr + 1;
  const cols = {};
  top[hr].forEach(function (v, i) { const k = String(v).trim(); if (k && !(k in cols)) cols[k] = i; });
  const n = Math.max(0, lastRow - headerRow);
  const values = n ? sh.getRange(headerRow + 1, 1, n, lastCol).getValues() : [];

  const t = {
    sh: sh, headerRow: headerRow, cols: cols, values: values, lastCol: lastCol,
    get: function (row, h) { const c = cols[h]; return c == null || row == null ? '' : (row[c] == null ? '' : row[c]); },
    sheetRow: function (i) { return headerRow + 1 + i; },
    findIndex: function (pred) { for (let i = 0; i < values.length; i++) if (pred(values[i])) return i; return -1; },
    /** First row where all "mustBeEmpty" columns are blank, else a new row at the end. */
    freeRow: function (keyHdr, mustBeEmpty) {
      for (let i = 0; i < values.length; i++) {
        const empty = mustBeEmpty.every(function (h) { return cols[h] == null || String(values[i][cols[h]]).trim() === ''; });
        if (empty) { values[i][cols[keyHdr]] = '__reserved__'; return t.sheetRow(i); }
      }
      values.push(new Array(t.lastCol).fill(''));
      values[values.length - 1][cols[keyHdr]] = '__reserved__';
      return t.sheetRow(values.length - 1);
    },
    write: function (sheetRow, obj) {
      Object.keys(obj).forEach(function (h) {
        if (cols[h] == null) throw new Error('Missing column "' + h + '" in ' + name);
        sh.getRange(sheetRow, cols[h] + 1).setValue(obj[h]);
      });
    },
    clear: function (sheetRow, headers) {
      headers.forEach(function (h) { if (cols[h] != null) sh.getRange(sheetRow, cols[h] + 1).clearContent(); });
    },
    /** Adds a header cell to the right of the table if it is missing. Returns its 0-based column. */
    ensureColumn: function (h) {
      if (cols[h] != null) return cols[h];
      const used = Object.keys(cols).map(function (k) { return cols[k]; });
      const c = Math.max.apply(null, used.concat([-1])) + 1;
      sh.getRange(headerRow, c + 1).setValue(h).setFontWeight('bold');
      cols[h] = c;
      if (c + 1 > t.lastCol) { values.forEach(function (r) { while (r.length < c + 1) r.push(''); }); t.lastCol = c + 1; }
      return c;
    },
  };
  return t;
}

function rows_(name, keyHeader, mapFn) {
  const t = table_(name, keyHeader);
  const out = [];
  t.values.forEach(function (r) { const v = mapFn(t, r); if (v) out.push(v); });
  return out;
}

function optionalTab_(name) {
  return !!ss_().getSheetByName(name);
}

/** Creates a tab with headers if it does not exist, then returns it as a table. */
function ensureTab_(name, headers) {
  const ss = ss_();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  const t = table_(name, headers[0]);
  headers.forEach(function (h) { t.ensureColumn(h); });
  return t;
}

// ---------------------------------------------------------------------------
// PINs
// ---------------------------------------------------------------------------

/** The stored PIN as a 4+ digit string ('' if none). Survives a cell turning 0042 into 42. */
function pinOf_(v) {
  const s = String(v == null ? '' : v).trim();
  return /^\d+$/.test(s) ? (s.length < 4 ? ('0000' + s).slice(-4) : s) : s;
}

function validPin_(pin) {
  pin = String(pin || '').trim();
  if (!/^\d{4}$/.test(pin)) throw new Error('Pick a 4-digit PIN.');
  return pin;
}

/** True if `pin` is this member's PIN. Quiet: doesn't count misses (used for read-only refreshes). */
function pinMatches_(name, pin) {
  if (!optionalTab_(TABS.members)) return false;
  const t = table_(TABS.members, 'Name');
  const idx = t.findIndex(function (r) { return same_(t.get(r, 'Name'), name); });
  const stored = idx >= 0 ? pinOf_(t.get(t.values[idx], 'PIN')) : '';
  return !!stored && String(pin || '').trim() === stored;
}

/** Throws unless `pin` is this member's PIN. Locks the name after too many misses. */
function checkPin_(actor, pin) {
  const t = ensureTab_(TABS.members, MEMBER_HEADERS);
  const idx = t.findIndex(function (r) { return same_(t.get(r, 'Name'), actor); });
  const stored = idx >= 0 ? pinOf_(t.get(t.values[idx], 'PIN')) : '';
  if (!stored) throw new Error('pin_required');

  const cache = CacheService.getScriptCache();
  const key = 'pinfail:' + norm_(actor);
  const fails = Number(cache.get(key) || 0);
  if (fails >= PIN_MAX_TRIES) throw new Error('locked');
  if (String(pin || '').trim() !== stored) {
    cache.put(key, String(fails + 1), PIN_LOCK_SECONDS);
    throw new Error(fails + 1 >= PIN_MAX_TRIES ? 'locked' : 'bad_pin');
  }
  if (fails) cache.remove(key);
}

/** True if the name already appears in RSVPs, travel or plans (typed in by hand). */
function nameInData_(name) {
  const snap = { rsvps: 'Member Name', trips: 'Member Name' };
  for (const k in snap) {
    const t = table_(TABS[k], snap[k]);
    if (t.findIndex(function (r) { return same_(t.get(r, snap[k]), name); }) >= 0) return true;
  }
  return false;
}

/** True if the name appears anywhere a member's name is stored (other than the Members tab). */
function nameUsedAnywhere_(name) {
  if (nameInData_(name)) return true;
  const spots = [[TABS.places, 'ID', 'Added By'], [TABS.places, 'ID', 'Going', true], [TABS.tickets, 'ID', 'Member Name']];
  return spots.some(function (s) {
    if (!optionalTab_(s[0])) return false;
    const t = table_(s[0], s[1]);
    return t.findIndex(function (r) {
      const v = t.get(r, s[2]);
      return s[3] ? splitNames_(v).some(function (n) { return same_(n, name); }) : same_(v, name);
    }) >= 0;
  });
}

function addMemberIfMissing_(name) {
  const t = ensureTab_(TABS.members, MEMBER_HEADERS);
  if (t.findIndex(function (r) { return same_(t.get(r, 'Name'), name); }) >= 0) return;
  t.write(t.freeRow('Name', ['Name', 'Color']), { Name: name, Color: '', Added: new Date() });
}

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function norm_(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
function same_(a, b) { return norm_(a) !== '' && norm_(a) === norm_(b); }

/** Trims, caps length and stops text from being read as a formula. */
function clean_(s, max) {
  s = String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max || 200);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function clampInt_(v, lo, hi) {
  const n = Math.round(Number(v));
  return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
}

function isoDate_(s) {
  s = String(s || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function fmtDate_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  return isoDate_(v);
}

function fmtTime_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, 'HH:mm');
  const s = String(v || '').trim();
  return /^\d{1,2}:\d{2}$/.test(s) ? s : '';
}

function splitNames_(s) {
  return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
}

function validId_(id) {
  id = String(id || '');
  return /^[a-z0-9-]{6,40}$/i.test(id) ? id : newId_();
}

function newId_() {
  return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
