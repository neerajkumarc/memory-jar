/** @typedef {import('../core/contracts.js').Entry} Entry */

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const ICON_CHEVRON_LEFT = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`;
const ICON_CHEVRON_RIGHT = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`;

/**
 * Format local year/month/day to YYYY-MM-DD.
 * @param {number} year
 * @param {number} month 0-indexed
 * @param {number} day 1-indexed
 */
function toDateKey(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Create the calendar popover (desktop) / bottom sheet (phone).
 * @param {{
 *   root: HTMLElement,
 *   todayKey?: () => string,
 *   onSelectEntry?: (entry: Entry) => void,
 *   onOpenChange?: (open: boolean) => void,
 * }} opts
 */
export function createCalendar({ root, todayKey, onSelectEntry, onOpenChange }) {
  let isOpen = false;
  let viewYear = new Date().getFullYear();
  let viewMonth = new Date().getMonth();
  /** @type {Map<string, Entry>} */
  let entriesByDate = new Map();
  /** @type {number[]} */
  let availableYears = [];

  const backdrop = document.createElement('div');
  backdrop.className = 'mj-calendar-backdrop';
  backdrop.hidden = true;

  const panel = document.createElement('div');
  panel.className = 'mj-calendar';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', 'Calendar');
  panel.hidden = true;

  const handle = document.createElement('div');
  handle.className = 'mj-calendar-handle';
  handle.setAttribute('aria-hidden', 'true');

  const header = document.createElement('div');
  header.className = 'mj-calendar-header';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'mj-calendar-nav';
  prevBtn.setAttribute('aria-label', 'Previous month');
  prevBtn.innerHTML = ICON_CHEVRON_LEFT;

  const monthLabel = document.createElement('div');
  monthLabel.className = 'mj-calendar-month';

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'mj-calendar-nav';
  nextBtn.setAttribute('aria-label', 'Next month');
  nextBtn.innerHTML = ICON_CHEVRON_RIGHT;

  header.appendChild(prevBtn);
  header.appendChild(monthLabel);
  header.appendChild(nextBtn);

  const yearsRow = document.createElement('div');
  yearsRow.className = 'mj-calendar-years';
  yearsRow.setAttribute('aria-label', 'Jump to year');
  yearsRow.hidden = true;

  const weekdaysRow = document.createElement('div');
  weekdaysRow.className = 'mj-calendar-weekdays';
  for (const w of WEEKDAYS) {
    const cell = document.createElement('span');
    cell.textContent = w;
    weekdaysRow.appendChild(cell);
  }

  const grid = document.createElement('div');
  grid.className = 'mj-calendar-grid';

  const footer = document.createElement('div');
  footer.className = 'mj-calendar-footer';

  panel.appendChild(handle);
  panel.appendChild(header);
  panel.appendChild(yearsRow);
  panel.appendChild(weekdaysRow);
  panel.appendChild(grid);
  panel.appendChild(footer);

  root.appendChild(backdrop);
  root.appendChild(panel);

  function currentToday() {
    const key = todayKey?.();
    if (key && /^\d{4}-\d{2}-\d{2}$/.test(key)) return key;
    const now = new Date();
    return toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function preferredMonthForYear(year, todayYear, todayMonth) {
    if (year === todayYear && Number.isFinite(todayMonth)) {
      return todayMonth;
    }
    let latestMonth = -1;
    for (const key of entriesByDate.keys()) {
      const [ey, em] = key.split('-').map(Number);
      if (ey === year && Number.isFinite(em) && em - 1 > latestMonth) {
        latestMonth = em - 1;
      }
    }
    return latestMonth >= 0 ? latestMonth : 0;
  }

  function renderYears() {
    if (availableYears.length <= 1) {
      yearsRow.hidden = true;
      yearsRow.innerHTML = '';
      return;
    }
    yearsRow.hidden = false;
    yearsRow.innerHTML = '';

    const today = currentToday();
    const [ty, tm] = today.split('-').map(Number);

    for (const yr of availableYears) {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'mj-calendar-year-pill';
      const active = yr === viewYear;
      pill.classList.toggle('is-active', active);
      pill.setAttribute('aria-pressed', String(active));
      pill.textContent = String(yr);
      pill.addEventListener('click', () => {
        if (viewYear === yr) return;
        viewYear = yr;
        viewMonth = preferredMonthForYear(yr, ty, Number.isFinite(tm) ? tm - 1 : 0);
        render();
      });
      yearsRow.appendChild(pill);
    }
  }

  function render() {
    const monthDate = new Date(viewYear, viewMonth, 1);
    const monthName = monthDate.toLocaleDateString(undefined, { month: 'long' });
    monthLabel.textContent = `${monthName} ${viewYear}`;
    renderYears();

    const firstWeekday = monthDate.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const today = currentToday();

    grid.innerHTML = '';

    for (let i = 0; i < firstWeekday; i++) {
      const blank = document.createElement('span');
      blank.className = 'mj-calendar-day is-empty';
      blank.setAttribute('aria-hidden', 'true');
      grid.appendChild(blank);
    }

    let monthCount = 0;
    for (let day = 1; day <= daysInMonth; day++) {
      const key = toDateKey(viewYear, viewMonth, day);
      const entry = entriesByDate.get(key) ?? null;
      const isToday = key === today;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mj-calendar-day';
      if (isToday) btn.classList.add('is-today');
      if (entry) {
        btn.classList.add('has-note');
        monthCount += 1;
        btn.setAttribute('aria-label', `Open note from ${monthName} ${day}, ${viewYear}`);
        btn.addEventListener('click', () => {
          close();
          onSelectEntry?.(entry);
        });
      } else {
        btn.disabled = true;
        btn.setAttribute('aria-label', `${monthName} ${day}, ${viewYear}`);
      }

      const num = document.createElement('span');
      num.className = 'mj-calendar-day-num';
      num.textContent = String(day);
      btn.appendChild(num);

      if (entry) {
        const dot = document.createElement('span');
        dot.className = 'mj-calendar-dot';
        dot.setAttribute('aria-hidden', 'true');
        btn.appendChild(dot);
      }

      grid.appendChild(btn);
    }

    // Pad trailing blank cells so every month always renders 6 rows (constant sheet height)
    const filledCells = firstWeekday + daysInMonth;
    for (let i = filledCells; i < 42; i++) {
      const blank = document.createElement('span');
      blank.className = 'mj-calendar-day is-empty';
      blank.setAttribute('aria-hidden', 'true');
      grid.appendChild(blank);
    }

    if (monthCount === 0) {
      footer.textContent = `No notes in ${monthName}`;
    } else if (monthCount === 1) {
      footer.textContent = `1 note in ${monthName}`;
    } else {
      footer.textContent = `${monthCount} notes in ${monthName}`;
    }
  }

  function shiftMonth(delta) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
    render();
  }

  /**
   * @param {Entry[]} entries
   * @param {{ initialYear?: number }} [opts]
   */
  function open(entries, opts) {
    entriesByDate = new Map();
    const yearSet = new Set();
    const list = Array.isArray(entries) ? entries : [];
    for (const entry of list) {
      if (!entry?.dateKey) continue;
      // Keep the most recently sealed note if somehow multiple exist on the same date
      const existing = entriesByDate.get(entry.dateKey);
      if (!existing || (entry.sealedAt ?? 0) >= (existing.sealedAt ?? 0)) {
        entriesByDate.set(entry.dateKey, entry);
      }
      const [ey] = entry.dateKey.split('-').map(Number);
      if (Number.isFinite(ey)) yearSet.add(ey);
    }

    const today = currentToday();
    const [ty, tm] = today.split('-').map(Number);
    const todayYear = Number.isFinite(ty) ? ty : new Date().getFullYear();
    const todayMonth = Number.isFinite(tm) ? tm - 1 : new Date().getMonth();
    yearSet.add(todayYear);

    const reqYear = Number.isInteger(opts?.initialYear) ? Number(opts.initialYear) : null;
    if (reqYear !== null) {
      yearSet.add(reqYear);
      viewYear = reqYear;
      viewMonth = preferredMonthForYear(reqYear, todayYear, todayMonth);
    } else {
      viewYear = todayYear;
      viewMonth = todayMonth;
    }

    availableYears = Array.from(yearSet).sort((a, b) => b - a);

    render();
    isOpen = true;
    backdrop.hidden = false;
    panel.hidden = false;
    onOpenChange?.(true);
    requestAnimationFrame(() => {
      if (!isOpen) return;
      backdrop.classList.add('is-open');
      panel.classList.add('is-open');
    });
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    backdrop.classList.remove('is-open');
    panel.classList.remove('is-open');
    onOpenChange?.(false);
    window.setTimeout(() => {
      if (!isOpen) {
        backdrop.hidden = true;
        panel.hidden = true;
      }
    }, 240);
  }

  function toggle(entries, opts) {
    if (isOpen) close();
    else open(entries, opts);
  }

  function handleKeydown(e) {
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      close();
    }
  }

  prevBtn.addEventListener('click', () => shiftMonth(-1));
  nextBtn.addEventListener('click', () => shiftMonth(1));
  backdrop.addEventListener('click', close);
  document.addEventListener('keydown', handleKeydown);

  function dispose() {
    document.removeEventListener('keydown', handleKeydown);
    backdrop.remove();
    panel.remove();
  }

  return {
    open,
    close,
    toggle,
    isOpen: () => isOpen,
    dispose,
  };
}
