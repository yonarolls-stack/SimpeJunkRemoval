// The photo quote form: shrinks photos on the phone, checks the fields and sends the request to /api/quote.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var MAX_PHOTOS = 4, MAX_TOTAL = 3200000; // characters of base64; keeps the request under Vercel's 4.5 MB limit
  var photos = [], busy = 0, sending = false, openedAt = Date.now();
  var form = $('quote-form'), send = $('send'), alertBox = $('form-alert');

  // Ads can link to ?job=hottub etc. so the headline and form match what was searched.
  var params = new URLSearchParams(location.search);
  var titles = { furniture: 'Furniture removal', cleanout: 'Garage & estate cleanouts', hottub: 'Hot tub removal', shed: 'Shed & deck removal' };
  var job = params.get('job');
  if (Object.prototype.hasOwnProperty.call(titles, job)) { if ($('job-title')) $('job-title').textContent = titles[job]; $('job').value = job; }

  // Ad click details travel with the lead, so a booked job can be matched to its ad later.
  var ad = {};
  ['gclid', 'gbraid', 'wbraid', 'utm_source', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid'].forEach(function (k) {
    if (params.get(k)) ad[k] = params.get(k).slice(0, 300);
  });

  function loadImage(file) {
    return new Promise(function (ok, fail) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); ok(img); };
      img.onerror = function () { URL.revokeObjectURL(url); fail(new Error('unreadable')); };
      img.src = url;
    });
  }
  // Shrinks each photo on the phone. This also strips the GPS location stored in it.
  function shrink(img) {
    var out, sizes = [[1400, .72], [1100, .62], [800, .55]];
    for (var i = 0; i < sizes.length; i++) {
      var scale = Math.min(1, sizes[i][0] / Math.max(img.naturalWidth, img.naturalHeight));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      var x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(img, 0, 0, c.width, c.height);
      out = c.toDataURL('image/jpeg', sizes[i][1]);
      if (out.length <= MAX_TOTAL / MAX_PHOTOS) return out;
    }
    throw new Error('too big');
  }
  function drawThumbs() {
    $('thumbs').textContent = '';
    photos.forEach(function (p, i) {
      var li = document.createElement('li'), im = document.createElement('img'), b = document.createElement('button');
      im.src = p; im.alt = 'Photo ' + (i + 1);
      b.type = 'button'; b.textContent = '\u00d7'; b.setAttribute('aria-label', 'Remove photo ' + (i + 1));
      b.onclick = function () { photos.splice(i, 1); drawThumbs(); $('photos').focus(); };
      li.append(im, b); $('thumbs').append(li);
    });
  }
  async function addFiles(list) {
    var files = Array.from(list), bad = 0, extra = 0;
    busy++; $('photos-err').textContent = '';
    for (var i = 0; i < files.length; i++) {
      if (photos.length >= MAX_PHOTOS) { extra = files.length - i; break; }
      try {
        var data = shrink(await loadImage(files[i]));
        if (photos.length < MAX_PHOTOS) photos.push(data); else extra++;
      } catch (e) { bad++; }
    }
    busy--; drawThumbs();
    var msg = [];
    if (bad) msg.push((bad === 1 ? "One photo couldn't be opened." : bad + " photos couldn't be opened.") + ' You can still send the form and text the photo to 509-251-6096.');
    if (extra) msg.push('We kept the first ' + MAX_PHOTOS + ' photos.');
    $('photos-err').textContent = msg.join(' ');
  }
  $('photos').addEventListener('change', function () {
    // The button at the top of the page opens this same picker, so bring the form into view.
    if (this.files.length) $('quote').scrollIntoView({ block: 'start' });
    addFiles(this.files); this.value = '';
  });
  ['dragover', 'dragleave', 'drop'].forEach(function (n) {
    $('drop').addEventListener(n, function (e) {
      e.preventDefault(); this.classList.toggle('over', n === 'dragover');
      if (n === 'drop') addFiles(e.dataTransfer.files);
    });
  });

  function setErr(id, msg) {
    $(id + '-err').textContent = msg;
    if (msg) $(id).setAttribute('aria-invalid', 'true'); else $(id).removeAttribute('aria-invalid');
    return !msg;
  }
  var checks = {
    name: function () { return setErr('name', $('name').value.trim() ? '' : 'Enter your name.'); },
    phone: function () {
      var d = $('phone').value.replace(/\D/g, '');
      return setErr('phone', d.length === 10 || (d.length === 11 && d[0] === '1') ? '' : 'Enter a 10-digit phone number.');
    }
  };
  ['name', 'phone'].forEach(function (id) {
    $(id).addEventListener('input', function () { if (this.getAttribute('aria-invalid')) checks[id](); });
  });
  function fail(msg) { alertBox.textContent = msg; alertBox.hidden = false; }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (sending) return;
    alertBox.hidden = true;
    var okName = checks.name(), okPhone = checks.phone();
    if (!okName || !okPhone) { $(okName ? 'phone' : 'name').focus(); return; }
    if (busy) { fail('Your photos are still loading. Try again in a moment.'); return; }

    sending = true; send.disabled = true; send.textContent = 'Sending...';
    var stop = new AbortController(), timer = setTimeout(function () { stop.abort(); }, 45000);
    try {
      var r = await fetch('/api/quote', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: stop.signal,
        body: JSON.stringify({
          name: $('name').value.trim(), phone: $('phone').value.trim(), town: $('town').value, job: $('job').value,
          details: $('details').value.trim(), photos: photos, ad: ad, website: $('website').value, ms: Date.now() - openedAt
        })
      });
      var data = await r.json().catch(function () { return {}; });
      if (!r.ok || data.ok !== true) throw new Error('not sent');
      form.hidden = true; $('done').hidden = false; $('done').focus();
      // Counted only after the lead has really been delivered.
      var t = window.SJR_TRACKING;
      if (t.googleTagId && t.formLabel) gtag('event', 'conversion', { send_to: t.googleTagId + '/' + t.formLabel, transaction_id: data.id });
      if (window.fbq) fbq('track', 'Lead', {}, { eventID: data.id });
    } catch (err) {
      fail("Your request didn't go through. Please call or text us at 509-251-6096, or try sending it again.");
    } finally {
      clearTimeout(timer); sending = false; send.disabled = false; send.textContent = 'Send for my price';
    }
  });
})();
