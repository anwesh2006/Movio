// Runs only inside the bundled Android page. Native Back follows the same visible controls as a tap.
window.movioBack = () => {
  const back = document.querySelector('button[data-action="close-filters"]')
    || document.querySelector('button[data-action="back"]');
  if (back) { back.click(); return true; }
  const home = document.querySelector('nav button[data-id="discover"]');
  if (home && home.getAttribute('aria-current') !== 'page') { home.click(); return true; }
  return false;
};
document.addEventListener('movio:export', e => {
  e.preventDefault();
  window.prompt('movio:save-backup', e.detail);
});
// Older embedded WebViews cannot safely unpack deflated Letterboxd ZIPs.
(async () => {
  try {
    new DecompressionStream('deflate-raw');
    if (typeof structuredClone !== 'function' || !Array.prototype.at) throw Error();
    await import('./app.mjs');
  } catch {
    document.getElementById('main').textContent = 'Movio could not start. Update Android System WebView or Chrome, then reopen the app.';
  }
})();
