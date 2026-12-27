// Sends a quote request (with photos) to GoHighLevel.
// Needs two Vercel environment variables: GHL_TOKEN (a Private Integration token) and GHL_LOCATION_ID.
// Optional email copy through Resend: RESEND_API_KEY, QUOTE_TO_EMAIL and QUOTE_FROM_EMAIL.
const { createHash } = require('crypto');

const JOBS = {
  junk: 'General junk', furniture: 'Furniture or appliances', cleanout: 'Garage, house or estate cleanout',
  hottub: 'Hot tub', shed: 'Shed, deck or small structure', debris: 'Construction debris',
};
const AD_KEYS = ['gclid', 'gbraid', 'wbraid', 'utm_source', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid'];
const TOWNS = new Set(["Coeur d'Alene", 'Post Falls', 'Hayden', 'Rathdrum', 'Dalton Gardens', 'Spokane', 'Spokane Valley', 'Liberty Lake']);
const GHL_TAG = 'website quote'; // The alert workflow in GoHighLevel starts on this tag.
const MAX_PHOTOS = 4;
const MAX_TOTAL = 3400000;

// One clean line of text. Angle brackets go too, because CRM notes can hold HTML.
const line = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]+/g, ' ').trim().slice(0, max);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false }); }

  let b;
  try { b = req.body; } catch { b = null; }  // Vercel throws here on broken JSON
  if (!b || typeof b !== 'object' || Array.isArray(b)) return res.status(400).json({ ok: false });

  // Bots fill the hidden field. Refuse, so it is never counted as a lead.
  if (b.website) return res.status(400).json({ ok: false });

  const name = line(b.name, 80);
  let digits = String(b.phone || '').replace(/\D/g, '');
  if (digits.length === 11 && digits[0] === '1') digits = digits.slice(1);
  if (!name || digits.length !== 10) return res.status(400).json({ ok: false });

  const photos = Array.isArray(b.photos) ? b.photos : [];
  let total = 0;
  const attachments = [];
  for (const p of photos) {
    const m = typeof p === 'string' && /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(p);
    if (!m || !m[1].startsWith('/9j/')) return res.status(400).json({ ok: false });
    total += m[1].length;
    attachments.push({ filename: `photo-${attachments.length + 1}.jpg`, content: m[1] });
  }
  if (attachments.length > MAX_PHOTOS || total > MAX_TOTAL) return res.status(413).json({ ok: false });

  const { GHL_TOKEN, GHL_LOCATION_ID, RESEND_API_KEY, QUOTE_TO_EMAIL } = process.env;
  const useGhl = Boolean(GHL_TOKEN && GHL_LOCATION_ID);
  const useEmail = Boolean(RESEND_API_KEY && QUOTE_TO_EMAIL);
  if (!useGhl && !useEmail) {
    console.error('Quote form is not set up: add GHL_TOKEN and GHL_LOCATION_ID in Vercel.');
    return res.status(503).json({ ok: false });
  }

  const phone = `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  const job = Object.hasOwn(JOBS, b.job) ? JOBS[b.job] : 'Not given';
  const town = line(b.town, 40) || 'Not given';
  const details = String(b.details || '').replace(/[<>]/g, ' ').trim().slice(0, 1000);
  const ad = b.ad && typeof b.ad === 'object' ? b.ad : {};
  const adLines = AD_KEYS.filter((k) => ad[k]).map((k) => `${k}: ${line(ad[k], 300)}`);

  const paidBy = ad.gclid || ad.gbraid || ad.wbraid ? 'Google ad' : ad.fbclid ? 'Facebook or Instagram' : line(ad.utm_source, 60);
  const source = [paidBy || 'Website', line(ad.utm_campaign, 80), line(ad.utm_content, 80)].filter(Boolean).join(', ');

  const summary = (photoLines) => [
    'NEW QUOTE REQUEST. Call or text them now.', '',
    `Name: ${name}`, `Phone: ${phone}`, `Town: ${town}`, `Job: ${job}`, ...photoLines, '',
    'Notes:', details || 'None', '',
    adLines.length ? `From an ad:\n${adLines.join('\n')}` : 'No ad details on this one.',
  ].join('\n');

  const lead = { name, digits, town, job, details, source, summary, attachments };
  // The same request sent twice gets the same id, so Google counts it once.
  const id = createHash('sha256').update(JSON.stringify([summary([]), attachments])).digest('hex').slice(0, 32);

  const jobs = [];
  if (useGhl) jobs.push(sendToGhl(lead, GHL_TOKEN, GHL_LOCATION_ID));
  if (useEmail) jobs.push(sendEmail(lead, id));
  const results = await Promise.allSettled(jobs);
  for (const r of results) if (r.status === 'rejected') console.error(r.reason.message);

  // Tell the customer it worked only if at least one route really delivered it.
  if (!results.some((r) => r.status === 'fulfilled')) return res.status(502).json({ ok: false });
  return res.status(200).json({ ok: true, id });
};

async function ghl(token, method, path, body, ms) {
  const isForm = body instanceof FormData;
  let r;
  try {
    r = await fetch('https://services.leadconnectorhq.com' + path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`, Version: '2021-07-28', Accept: 'application/json',
        ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      },
      body: isForm ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(ms),
    });
  } catch (e) {
    throw new Error(`GoHighLevel did not answer (${method} ${path}): ${e.message}`);
  }
  const raw = await r.text();
  if (!r.ok) throw new Error(`GoHighLevel refused ${method} ${path}: ${r.status} ${raw.slice(0, 300)}`);
  try { return JSON.parse(raw); } catch { return {}; }
}

// Saves the contact, uploads the photos, fills the Quote boxes, adds a note, then adds the tag that starts the owners' alert.
// The tag goes last, so the boxes and note are filled in when the alert reads them.
async function sendToGhl({ name, digits, town, job, details, source, summary, attachments }, token, locationId) {
  const saved = await ghl(token, 'POST', '/contacts/upsert', {
    locationId, name, phone: `+1${digits}`, source: 'Website quote form',
    ...(TOWNS.has(town) ? { city: town } : {}),
  }, 8000);
  const contactId = saved.contact && saved.contact.id;
  if (!contactId) throw new Error('GoHighLevel saved no contact.');
  const contact = `/contacts/${encodeURIComponent(contactId)}`;

  // A photo that fails to upload must not lose the lead.
  const photoLines = await Promise.all(attachments.map(async (a, i) => {
    try {
      const f = new FormData();
      const fileName = `quote-${contactId}-${Date.now()}-${i + 1}.jpg`;
      f.append('file', new Blob([Buffer.from(a.content, 'base64')], { type: 'image/jpeg' }), fileName);
      f.append('name', fileName);
      const up = await ghl(token, 'POST', '/medias/upload-file', f, 12000);
      if (!up.url) throw new Error('GoHighLevel returned no photo link.');
      return `Photo ${i + 1}: ${up.url}`;
    } catch (e) {
      console.error(e.message);
      return `Photo ${i + 1}: did not upload. Ask them to text it.`;
    }
  }));
  if (!photoLines.length) photoLines.push('Photos: none');

  // The Quote boxes on the contact. Every box is sent each time, so a repeat customer never shows old answers.
  // The boxes and the note don't depend on each other. Name, phone and town are already saved,
  // so still alert the owners if either one fails.
  const customFields = Object.entries({
    quote_job: job, quote_town: town, quote_note: details || 'None',
    quote_photos: photoLines.map((l) => l.replace(/^Photos?( \d)?: /, '').replace(/^none$/, 'None')).join('\n'), quote_source: source,
  }).map(([key, fieldValue]) => ({ key, fieldValue }));
  const boxes = ghl(token, 'PUT', contact, { customFields }, 6000).catch((e) => console.error(e.message));

  try { await ghl(token, 'POST', `${contact}/notes`, { title: `Quote request: ${job}`, body: summary(photoLines) }, 6000); }
  catch (e) { console.error(e.message); }
  await boxes;

  // A repeat customer already has the tag, and adding it again would not start the alert.
  if (saved.new !== true) {
    try { await ghl(token, 'DELETE', `${contact}/tags`, { tags: [GHL_TAG] }, 5000); }
    catch (e) { console.error(e.message); }
  }
  const tagged = await ghl(token, 'POST', `${contact}/tags`, { tags: [GHL_TAG] }, 8000);
  if (Array.isArray(tagged.tagsAdded) && !tagged.tagsAdded.length) {
    throw new Error('GoHighLevel saved the lead, but the tag was already there, so no alert went out.');
  }
}

async function sendEmail({ name, town, job, summary, attachments }, id) {
  const { RESEND_API_KEY, QUOTE_TO_EMAIL, QUOTE_FROM_EMAIL } = process.env;
  let r;
  try {
    r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': id },
      body: JSON.stringify({
        from: QUOTE_FROM_EMAIL || 'Simple Junk Quotes <onboarding@resend.dev>',
        to: QUOTE_TO_EMAIL.split(',').map((s) => s.trim()).filter(Boolean),
        subject: `Quote request: ${name}, ${town} (${job})`,
        text: summary([`Photos: ${attachments.length}`]),
        attachments,
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) { throw new Error(`Could not reach Resend: ${e.message}`); }
  if (!r.ok) throw new Error(`Resend refused the email: ${r.status} ${(await r.text()).slice(0, 300)}`);
}
