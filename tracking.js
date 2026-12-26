// Google Ads tracking for every page. Paste the values from Google Ads between the quotes.
// An empty slot means that piece stays off.
window.SJR_TRACKING = {
  googleTagId: 'AW-16865062891',   // Google tag ID,                looks like  AW-1234567890
  formLabel:   'SAFYCNCr7e0bEOvf8ek-',   // "Quote form" label,           looks like  AbC-D_efG-h12
  callLabel:   'oXGXCNb8v9UdEOvf8ek-',   // "Calls from website" label,   looks like  XyZ-1_abC-d34
  metaPixelId: ''    // Facebook/Instagram pixel ID,  looks like  123456789012345
};
(function (t) {
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { dataLayer.push(arguments); };
  if (!/^(AW|GT|G)-[A-Z0-9]+$/i.test(t.googleTagId)) return;
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + t.googleTagId;
  document.head.appendChild(s);
  gtag('js', new Date());
  gtag('config', t.googleTagId);
  // Shows ad visitors a Google forwarding number, so calls from ads are counted.
  if (t.callLabel) gtag('config', t.googleTagId + '/' + t.callLabel, { phone_conversion_number: '509-251-6096' });
})(window.SJR_TRACKING);
// Google only swaps the number where it is written out. This gives buttons like "Call now" the same
// forwarding number, so those calls are counted too. Text (sms) links always keep the real number.
document.addEventListener('click', function (e) {
  var a = e.target.closest && e.target.closest('a[href^="tel:"]');
  if (!a) return;
  var swapped = Array.from(document.querySelectorAll('a[href^="tel:"]')).find(function (x) {
    return x.getAttribute('href').replace(/\D/g, '').slice(-10) !== '5092516096';
  });
  if (swapped) a.href = swapped.href;
}, true);
// Facebook and Instagram ads. Stays off until metaPixelId is filled in above.
(function (id) {
  if (!/^\d{10,20}$/.test(id)) return;
  var n = window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
  window._fbq = n; n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
  var s = document.createElement('script');
  s.async = true; s.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.appendChild(s);
  fbq('init', id); fbq('track', 'PageView');
})(window.SJR_TRACKING.metaPixelId);
