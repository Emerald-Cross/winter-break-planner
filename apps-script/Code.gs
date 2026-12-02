/** Winter Break planner — paste into a Google Sheet's Extensions > Apps Script.
 * Run setup() once from the editor, then deploy as a web app executing as you.
 * Public: GET ?action=state. POST JSON (text/plain): actions below.
 * Response identity: frontend generates crypto.randomUUID() twice, joins them,
 * and retains that token in localStorage. Never publish or log the token.
 * POST {action:'me',token} -> {response}
 * POST {action:'response',token,...formFields} -> {saved:true}
 * POST {action:'suggestions',category,label} -> {label}
 * All replies: {ok:true,...result} or {ok:false,error:message}.
 * Opening the deployment URL serves the planner from Index.html.
 */
const DEFAULTS = {
  chat: ['WhatsApp', 'GroupMe', 'Instagram', 'Text'],
  activities: ['Car camping', 'backpacking', 'sledding / skiing / boarding',
    'Target shooting', 'Airsoft war', 'trail biking', 'fishing', 'peak bagging'],
  places: ['Blue hole', 'hot springs', 'hoodoos / tent rocks', 'white sands', 'valles caldera', 'baldy'],
  contributions: ['Grill / griddle / gas', 'Firewood / pallets', 'Vehicle', 'Food',
    "Airsoft guns / bb's", 'Ammunition', 'Binary / exploding targets', 'Extra bike',
    'Snow sport equipment', 'Land / a cabin', 'Power station or generator',
    'Projector', 'Camping stuff', 'Fishing stuff']
};
const RESPONSE_HEADERS = ['Token hash', 'Response JSON', 'Updated UTC'];
const SUGGESTION_HEADERS = ['Category', 'Label JSON', 'Normalized JSON'];

// Run manually from the editor while this script is bound to your Google Sheet.
function setup() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!sheet) throw new Error('Open a Google Sheet, then Extensions > Apps Script.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const props = PropertiesService.getScriptProperties();
    const existing = props.getProperty('SPREADSHEET_ID');
    if (existing && existing !== sheet.getId()) {
      throw new Error('This script is already configured for another spreadsheet.');
    }
    ensureSheet_(sheet, 'Responses', RESPONSE_HEADERS);
    ensureSheet_(sheet, 'Suggestions', SUGGESTION_HEADERS);
    props.setProperty('SPREADSHEET_ID', sheet.getId());
    SpreadsheetApp.flush();
    console.log('Setup complete. Deploy as a web app. Keep the spreadsheet private.');
  } finally { lock.releaseLock(); }
}

function doGet(e) {
  if (!(e && e.parameter && e.parameter.action)) {
    return HtmlService.createHtmlOutputFromFile('Index')
      .setTitle('dad lore trip winter break 2026')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  return reply_(() => {
    const action = (e && e.parameter && e.parameter.action) || 'state';
    if (action !== 'state') throw new Error('Unknown read action.');
    return state_(database_());
  });
}

// The hosted page uses the same validation and persistence as HTTP clients.
function plannerRequest(body) {
  if (body && body.action === 'state') {
    return JSON.stringify(state_(database_()));
  }
  const reply = doPost({postData: {contents: JSON.stringify(body)}});
  return reply.getContent();
}

function doPost(e) {
  return reply_(() => {
    const raw = e && e.postData && e.postData.contents;
    if (!raw || raw.length > 20000) throw new Error('Missing or oversized request.');
    let body;
    try { body = JSON.parse(raw); } catch (_) { throw new Error('Invalid JSON.'); }
    if (!body || Array.isArray(body) || typeof body !== 'object') throw new Error('Invalid request.');
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) throw new Error('Busy saving another response. Please try again.');
    try {
      const db = database_();
      if (body.action === 'me') {
        const hash = tokenHash_(body.token);
        const row = rows_(db.responses).find(r => r[0] === hash);
        return {response: row ? JSON.parse(row[1]) : null};
      }
      if (body.action === 'suggestions') return addSuggestion_(db, body);
      if (body.action === 'response') return saveResponse_(db, body);
      throw new Error('Unknown action.');
    } finally { lock.releaseLock(); }
  });
}

function reply_(fn) {
  let result;
  try { result = Object.assign({ok: true}, fn()); }
  catch (error) {
    console.error(error && error.stack ? error.stack : String(error));
    // Only expose our validation errors, not Google's internal diagnostics.
    result = {ok: false, error: error && error.name === 'Error'
      ? error.message : 'Could not complete the request. Please try again.'};
  }
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureSheet_(book, name, headers) {
  const sheet = book.getSheetByName(name) || book.insertSheet(name);
  if (!sheet.getLastRow()) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  } else {
    const actual = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
    if (headers.some((value, i) => actual[i] !== value)) {
      throw new Error('Unexpected headers in ' + name + '. Use a new Sheet or restore the headers.');
    }
  }
  return sheet;
}

function database_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('Run setup() in the Apps Script editor first.');
  const book = SpreadsheetApp.openById(id);
  const responses = book.getSheetByName('Responses');
  const suggestions = book.getSheetByName('Suggestions');
  if (!responses || !suggestions) throw new Error('Missing data tabs. Run setup() again.');
  return {responses: responses, suggestions: suggestions};
}

function rows_(sheet) {
  const n = sheet.getLastRow() - 1;
  return n > 0 ? sheet.getRange(2, 1, n, 3).getValues() : [];
}

function options_(db) {
  const options = JSON.parse(JSON.stringify(DEFAULTS));
  rows_(db.suggestions).forEach(row => {
    if (Object.prototype.hasOwnProperty.call(options, row[0])) {
      options[row[0]].push(JSON.parse(row[1]));
    }
  });
  return options;
}

function state_(db) {
  const options = options_(db);
  const responses = rows_(db.responses).map(row => JSON.parse(row[1]));
  const counts = {};
  Object.keys(options).forEach(category => {
    counts[category] = Object.create(null);
    options[category].forEach(label => {
      counts[category][label] = responses.filter(r => category === 'chat'
        ? r.chat === label : r[category].indexOf(label) !== -1).length;
    });
  });
  return {options: options, people: responses.map(r => ({firstName: r.firstName, dates: r.dates, maybeDates: r.maybeDates || []})),
    counts: counts, total: responses.length};
}

function clean_(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function addSuggestion_(db, body) {
  const category = body.category;
  const label = clean_(body.label, 100).replace(/\s+/g, ' ');
  if (typeof category !== 'string' || !Object.prototype.hasOwnProperty.call(DEFAULTS, category) || !label) {
    throw new Error('Choose a question and enter a suggestion.');
  }
  const options = options_(db)[category];
  const existing = options.find(o => o.toLowerCase() === label.toLowerCase());
  if (existing) return {label: existing};
  if (options.length - DEFAULTS[category].length >= 100) throw new Error('This question has reached its suggestion limit.');
  // JSON string encoding prevents spreadsheet formula execution for user text.
  db.suggestions.appendRow([category, JSON.stringify(label), JSON.stringify(label.toLowerCase())]);
  SpreadsheetApp.flush();
  return {label: label};
}

function tokenHash_(token) {
  if (typeof token !== 'string' || !/^[a-zA-Z0-9_-]{40,160}$/.test(token)) {
    throw new Error('Missing or invalid browser token.');
  }
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token, Utilities.Charset.UTF_8)
    .map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}

function allowedDate_(date) {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
    && date >= '2026-12-18' && date <= '2027-01-05'
    && date !== '2026-12-24' && date !== '2026-12-25'
    && !isNaN(Date.parse(date + 'T12:00:00Z'))
    && new Date(date + 'T12:00:00Z').toISOString().slice(0, 10) === date;
}

function saveResponse_(db, body) {
  const hash = tokenHash_(body.token);
  const options = options_(db);
  const r = {
    firstName: clean_(body.firstName, 60), lastName: clean_(body.lastName, 80),
    phone: clean_(body.phone, 40), groupChat: clean_(body.groupChat, 160),
    chat: clean_(body.chat, 100), invite: clean_(body.invite, 1000)
  };
  if (!r.firstName) throw new Error('Please enter your first name.');
  if (['', 'Yes', 'no'].indexOf(r.groupChat) === -1) throw new Error('Invalid group chat choice.');
  if (r.chat && options.chat.indexOf(r.chat) === -1) throw new Error('Choose a listed chat option.');
  if (!Array.isArray(body.dates) || body.dates.some(d => !allowedDate_(d))) {
    throw new Error('Choose available calendar dates.');
  }
  r.dates = Array.from(new Set(body.dates));
  const maybe = body.maybeDates === undefined ? [] : body.maybeDates;
  if (!Array.isArray(maybe) || maybe.some(d => !allowedDate_(d))) throw new Error('Choose valid maybe dates.');
  r.maybeDates = Array.from(new Set(maybe)).filter(d => !r.dates.includes(d));
  ['activities', 'places', 'contributions'].forEach(category => {
    if (!Array.isArray(body[category]) || body[category].some(o => options[category].indexOf(o) === -1)) {
      throw new Error('Choose listed options for ' + category + '.');
    }
    r[category] = Array.from(new Set(body[category]));
  });
  const rows = rows_(db.responses);
  const index = rows.findIndex(row => row[0] === hash);
  const values = [hash, JSON.stringify(r), new Date().toISOString()];
  if (index === -1) db.responses.appendRow(values);
  else db.responses.getRange(index + 2, 1, 1, 3).setValues([values]);
  SpreadsheetApp.flush();
  return {saved: true};
}
