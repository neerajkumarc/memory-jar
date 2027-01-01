/**
 * Warm-styled Privacy Policy modal matching Memory Jar's actual behavior.
 */

let overlay = null;

function ensureModal() {
  if (overlay) return overlay;
  overlay = document.createElement('div');
  overlay.className = 'mj-privacy-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Privacy Policy');

  const card = document.createElement('div');
  card.className = 'mj-privacy-card';

  const title = document.createElement('h2');
  title.className = 'mj-privacy-title';
  title.textContent = 'Privacy Policy';

  const body = document.createElement('div');
  body.className = 'mj-privacy-body';
  body.innerHTML = [
    '<p><strong>Local-only storage:</strong> Your notes and photos are stored strictly on your device (IndexedDB on the web; SQLite and the app’s private data directory on iOS and Android). Memory Jar has no servers, no accounts, no analytics, no ads, and no tracking.</p>',
    '<p><strong>Daily reminder (optional, mobile):</strong> Reminders are scheduled locally on your device. They never contain any note text or personal content.</p>',
    '<p><strong>App lock (optional, mobile):</strong> Face ID, Touch ID, fingerprint, or device passcode protects access to the screen and hides content in the app switcher. This is a screen lock only, <em>not</em> disk encryption.</p>',
    '<p><strong>Backups &amp; sharing:</strong> Exports are created only when you tap Export/Backup. Sharing on mobile uses your device’s native share sheet to a destination you choose.</p>',
  ].join('');

  const actions = document.createElement('div');
  actions.className = 'mj-privacy-actions';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mj-btn mj-btn-primary';
  closeBtn.textContent = 'Close';
  closeBtn.addEventListener('click', () => closePrivacyPolicy());

  actions.appendChild(closeBtn);
  card.append(title, body, actions);
  overlay.appendChild(card);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closePrivacyPolicy();
  });

  return overlay;
}

export function openPrivacyPolicy() {
  const el = ensureModal();
  if (!el.isConnected) document.body.appendChild(el);
}

export function closePrivacyPolicy() {
  if (overlay?.isConnected) overlay.remove();
}

export function isPrivacyPolicyOpen() {
  return Boolean(overlay?.isConnected);
}
