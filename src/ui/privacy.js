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
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:1300',
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'padding:20px',
    'background:rgba(28,22,16,0.48)',
    'backdrop-filter:blur(4px)',
    'opacity:1',
    'pointer-events:auto',
  ].join(';');

  const card = document.createElement('div');
  card.style.cssText = [
    'background:#fbf6ec',
    'color:#2e241b',
    'border-radius:18px',
    'padding:22px 24px',
    'max-width:480px',
    'width:100%',
    'max-height:82vh',
    'overflow-y:auto',
    'box-shadow:0 18px 48px rgba(0,0,0,0.24)',
    'font-family:inherit',
    'line-height:1.5',
  ].join(';');

  const title = document.createElement('h2');
  title.textContent = 'Privacy Policy';
  title.style.cssText = 'margin:0 0 12px;font-size:20px;font-weight:600;';

  const body = document.createElement('div');
  body.style.cssText = 'font-size:14px;opacity:0.9;display:flex;flex-direction:column;gap:10px;';
  body.innerHTML = [
    '<p style="margin:0"><strong>Local-only storage:</strong> Your notes and photos are stored strictly on your device (IndexedDB on the web; SQLite and the app’s private data directory on iOS and Android). Memory Jar has no servers, no accounts, no analytics, no ads, and no tracking.</p>',
    '<p style="margin:0"><strong>Daily reminder (optional, mobile):</strong> Reminders are scheduled locally on your device. They never contain any note text or personal content.</p>',
    '<p style="margin:0"><strong>App lock (optional, mobile):</strong> Face ID, Touch ID, fingerprint, or device passcode protects access to the screen and hides content in the app switcher. This is a screen lock only, <em>not</em> disk encryption.</p>',
    '<p style="margin:0"><strong>Backups &amp; sharing:</strong> Exports are created only when you tap Export/Backup. Sharing on mobile uses your device’s native share sheet to a destination you choose.</p>',
  ].join('');

  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;justify-content:flex-end;margin-top:18px;';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mj-btn mj-btn-primary';
  closeBtn.style.minHeight = '44px';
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
