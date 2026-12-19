/**
 * dataLayer Live View
 * Version: 0.93
 * A lightweight DevTools script for real-time monitoring and debugging of dataLayer pushes.
 *
 * @author  dgizdevans
 * @license MIT
 * @see     https://github.com/dgizdevans/datalayer-live-view
 */
(() => {
  // ==================== CONFIG (editable) ====================

  const DL_NAME = 'dataLayer';
  const SHOW_GTAG = true;    // false — hide gtag() calls
  const SHOW_SOURCE = false; // true — show the source of each push
  const FRAMES = 3;          // number of stack lines shown when SHOW_SOURCE = true
  const PAUSE_ON_UNLOAD = false; // true — last resort: pauses before unload (also on reload), DevTools jumps to Sources
  
  const COLORS = {           // bg — background color, fg — text color
    event: { bg: 'green',   fg: 'white' },
    gtm:   { bg: '#dbdbdb', fg: 'white' },
    gtag:  { bg: '#9e9e9e', fg: 'white' },
    data:  { bg: '#ffd54f', fg: 'black' },
    pii:   { bg: '#ff9800', fg: 'black' }   // entry that contains PII
  };

  // ---------- PII check ----------

  const PII_MODE = 'none';   // 'none' — off | 'light' — value patterns | 'full' — value + key patterns

  const PII_PATTERNS = {     // value formats, searched anywhere inside string values ('light' and 'full')
    email: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,   // name@domain.tld
    phone: /\+?\d(?:[\s().-]?\d){6,14}/,               // 7–15 digits, optional leading +, separators: space ( ) . -
    card:  /\b\d(?:[\s-]?\d){12,18}\b/,                // payment card: 13–19 digits, separators: space -; confirmed by Luhn check
    iban:  /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]){11,30}\b/i  // bank account (IBAN): country code + 2 check digits + 11–30 characters
  };

  const PII_KEY_PATTERNS = { // key-name patterns, matched against each key name ('full' only)
    email:       /e-?mail/i,                                                // email, customer_email, customerBillingEmail, emailAddress
    phone:       /phone|mobile/i,                                           // phone_number, customer_phone, phoneNumber
    first_name:  /first_?name/i,                                            // first_name, firstName, customerBillingFirstName
    last_name:   /last_?name|surname/i,                                     // last_name, lastName, customerBillingLastName
    full_name:   /full_?name/i,                                             // full_name, fullName
    address:     /address|street/i,                                         // address, customer_address_1, customerBillingAddress1, street
    city:        /city/i,                                                   // city, customer_city, customerBillingCity
    postcode:    /post_?code|postal|zip/i,                                  // postal_code, postcode, customer_zip, customerBillingPostcode
    birthdate:   /birth_?date|date_?of_?birth/i,                            // birthdate, birthDate, date_of_birth
    country:     /country/i,                                                // country, customer_country, customerBillingCountry
    card:        /card_?number|card_?num|cc_?number|cvv|cvc/i,              // card_number, cardNumber, cc_number, cvv, cvc
    bank:        /iban|bank_?account|account_?number/i,                     // iban, bank_account, accountNumber
    national_id: /ssn|social_?security|national_?id|personal_?code|tax_?id/i // ssn, social_security, national_id, personalCode, tax_id
  };

  // ==================== CORE (do not edit) ====================

  const UNLOAD_KEY = '__dlUnloadPause';
  if (window[UNLOAD_KEY]) window.removeEventListener('beforeunload', window[UNLOAD_KEY]);
  window[UNLOAD_KEY] = PAUSE_ON_UNLOAD ? () => { debugger; } : null;
  if (window[UNLOAD_KEY]) window.addEventListener('beforeunload', window[UNLOAD_KEY]);

  const dl = window[DL_NAME];
  if (!dl || dl.__pushOvr) return;

  const BASE_STYLE = 'font-weight:bold;font-size:1.2em;padding:.1em 2em';
  const st = Object.fromEntries(
    Object.entries(COLORS).map(([k, c]) => [k, `color:${c.fg};background:${c.bg};${BASE_STYLE}`])
  );

  const clone = (v, path = new WeakSet()) => {
    if (typeof v === 'function') return '[function]';
    if (v === null || typeof v !== 'object') return v;
    if (v instanceof Element) {
      const cls = typeof v.className === 'string' && v.className.trim()
        ? '.' + v.className.trim().split(/\s+/).join('.') : '';
      return `<${v.tagName.toLowerCase()}${v.id ? '#' + v.id : ''}${cls}>`;
    }
    if (v instanceof Date) return new Date(v.getTime());
    if (path.has(v)) return '[circular]';
    path.add(v);
    if (v instanceof Map) {
      const m = new Map();
      v.forEach((val, key) => m.set(clone(key, path), clone(val, path)));
      path.delete(v);
      return m;
    }
    if (v instanceof Set) {
      const s = new Set();
      v.forEach(val => s.add(clone(val, path)));
      path.delete(v);
      return s;
    }
    const out = Array.isArray(v) ? [] : {};
    for (const k of Object.keys(v)) {
      try { out[k] = clone(v[k], path); } catch (e) { out[k] = '[unreadable]'; }
    }
    path.delete(v);
    return out;
  };

  const getSource = () =>
    (new Error().stack || '').split('\n')
      .map(l => l.trim())
      .filter(l => l.startsWith('at ') && !l.includes('datalayer-live-view.js'))
      .slice(0, FRAMES)
      .map(l => l.slice(3))
      .join('\n   ');

  // ---------- PII check ----------

  const PII_ON = PII_MODE === 'light' || PII_MODE === 'full';

  const luhn = (digits) => {
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
      let d = +digits[digits.length - 1 - i];
      if (i % 2) { d *= 2; if (d > 9) d -= 9; }
      sum += d;
    }
    return sum % 10 === 0;
  };

  // Decodes each run of %XX sequences on its own, so one malformed % (e.g. "50% off") does not block the rest.
  const urlDecode = (str) => str.replace(/(?:%[0-9A-F]{2})+/gi, m => {
    try { return decodeURIComponent(m); } catch (e) { return m; }
  });

  const patternMatch = (type, re, str) => {
    if (type !== 'card') return re.test(str);
    const all = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    for (const m of str.matchAll(all)) {
      const digits = m[0].replace(/\D/g, '');
      if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) return true;
    }
    return false;
  };

  // Checks the value as is and, if it contains %XX sequences, its URL-decoded form too.
  const valueMatch = (str) => {
    const decoded = urlDecode(str);
    const variants = decoded === str ? [str] : [str, decoded];
    return Object.entries(PII_PATTERNS).some(([type, re]) => re && variants.some(s => patternMatch(type, re, s)));
  };

  const keyMatch = (key) =>
    PII_MODE === 'full' && Object.values(PII_KEY_PATTERNS).some(re => re && re.test(key));

  // Walks a snapshot and returns [{ path, value }] for every value that looks like PII.
  // In 'full' mode a matching key also flags every value nested under it.
  const findPII = (v, path = '', keyHit = false, seen = new WeakSet(), out = []) => {
    if (v === null || v === undefined || v === '') return out;
    if (typeof v === 'object') {
      if (seen.has(v)) return out;
      seen.add(v);
      const entries = v instanceof Map ? [...v.entries()]
        : v instanceof Set ? [...v].map((x, i) => [i, x])
        : v instanceof Date ? []
        : Object.entries(v);
      for (const [k, x] of entries) {
        const p = Array.isArray(v) || v instanceof Set ? `${path}[${k}]` : path ? `${path}.${k}` : String(k);
        findPII(x, p, keyHit || keyMatch(String(k)), seen, out);
      }
      return out;
    }
    if (typeof v === 'boolean') return out;
    if (keyHit || (typeof v === 'string' && valueMatch(v))) out.push({ path: path || '(value)', value: v });
    return out;
  };

  const formatPII = (found) => {
    const w = Math.max(...found.map(f => f.path.length)) + 4;
    return '\n⚠ PII:\n' + found.map(f => `   ${f.path.padEnd(w)}${f.value}`).join('\n');
  };

  const print = (label, style, data, src) => {
    const found = PII_ON ? findPII(data) : [];
    const extra = (found.length ? formatPII(found) : '') + (src ? `\n↳ ${src}` : '');
    const args = found.length ? [`%cPII | ${label}`, st.pii, data] : [`%c${label}`, style, data];
    extra ? console.log(...args, extra) : console.log(...args);
  };

  const log = (entry, src) => {
    if (Object.prototype.toString.call(entry) === '[object Arguments]') {
      if (!SHOW_GTAG) return;
      const a = Array.from(entry);
      const sub = a[1] !== undefined && typeof a[1] !== 'object' ? ` | ${a[1]}` : '';
      return print(`GTAG ${a[0]}${sub}`, st.gtag, clone(a), src);
    }
    if (entry && typeof entry === 'object' && 'event' in entry) {
      const ev = String(entry.event);
      return print(`EVENT | ${ev}`, ev.startsWith('gtm.') ? st.gtm : st.event, clone(entry), src);
    }
    print('DATA', st.data, clone(entry), src);
  };

  console.groupCollapsed(`${DL_NAME}: ${dl.length} entries before interception`);
  dl.forEach(e => log(e));
  console.groupEnd();

  const orig = dl.push;
  dl.__pushOvr = orig;
  dl.push = function (...args) {
    const src = SHOW_SOURCE ? getSource() : '';
    args.forEach(e => log(e, src));
    return orig.apply(this, args);
  };

  const gtm = window.google_tag_manager || {};
  return Object.keys(gtm).filter(k => /^(GTM|G|AW|DC)-/.test(k)).join(' ');
})();
//# sourceURL=datalayer-live-view.js