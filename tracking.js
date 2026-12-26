// Google Ads tracking for every page. Paste the values from Google Ads between the quotes.
// An empty slot means that piece stays off.
window.SJR_TRACKING = {
  googleTagId: '',   // Google tag ID,                looks like  AW-1234567890
  formLabel:   '',   // "Quote form" label,           looks like  AbC-D_efG-h12
  callLabel:   ''    // "Calls from website" label,   looks like  XyZ-1_abC-d34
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
