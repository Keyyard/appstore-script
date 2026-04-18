/* Appstore Submission Localization Helper – content script
 * Copies Promotional Text, Description, Keywords, Support URL,
 * Marketing URL, and What's New from the primary language to all
 * other localized languages in App Store Connect submissions.
 */
(function () {
  'use strict';

  if (window.__ascLocHelper) return;
  window.__ascLocHelper = true;

  // ─── Fields we can copy ───────────────────────────────────────────────────
  const FIELDS = [
    { id: 'promotionalText', label: 'Promotional Text' },
    { id: 'description',     label: 'Description'      },
    { id: 'keywords',        label: 'Keywords'          },
    { id: 'supportUrl',      label: 'Support URL'       },
    { id: 'marketingUrl',    label: 'Marketing URL'     },
    { id: 'whatsNew',        label: "What's New"        },
  ];

  // ─── Utilities ────────────────────────────────────────────────────────────
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /**
   * Set a value on a React-controlled input/textarea.
   * React intercepts the native setter, so we must bypass it via the
   * prototype's own property descriptor, then fire the events React listens to.
   */
  function setReactValue(el, value) {
    const proto  = el.tagName === 'TEXTAREA'
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, value);
    else        el.value = value;
    el.dispatchEvent(new Event('input',  { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // ─── Language dropdown helpers ────────────────────────────────────────────

  /** Returns the language-switcher button, or null if not on a relevant page */
  function getLangBtn() {
    // The button has aria-haspopup="menu" and its text is a language name.
    // There should only be one such button in the localization section.
    return document.querySelector('button[aria-haspopup="menu"]');
  }

  /**
   * Opens the language dropdown and returns an array of language descriptors.
   * Leaves the dropdown OPEN – caller must close it.
   */
  async function openDropdown() {
    const btn = getLangBtn();
    if (!btn) return null;
    btn.click();
    await sleep(400);
    const menu = document.querySelector('[role="menu"]');
    if (!menu) return null;
    return Array.from(menu.querySelectorAll('button[role="menuitem"]')).map(b => {
      const label = b.getAttribute('aria-label') || '';
      return {
        el:            b,
        text:          b.textContent.trim(),
        isPrimary:     label.includes('Primary'),
        isNotLocalized: label.startsWith('Add '),
      };
    });
  }

  async function closeDropdown() {
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    );
    await sleep(200);
  }

  /**
   * Opens the dropdown, clicks the language matching `text`, then waits for
   * the form to re-render with that language's values.
   */
  async function selectLanguage(text) {
    const langs = await openDropdown();
    if (!langs) return false;
    const target = langs.find(l => l.text === text);
    if (!target) { await closeDropdown(); return false; }
    target.el.click();
    await sleep(700); // React re-renders the form fields after switching
    return true;
  }

  /** Read current values for the given field ids */
  function readValues(fieldIds) {
    const out = {};
    for (const id of fieldIds) {
      const el = document.getElementById(id);
      if (el) out[id] = el.value;
    }
    return out;
  }

  // ─── Panel HTML (rendered inside Shadow DOM) ──────────────────────────────
  const PANEL_CSS = `
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    #fab {
      position: fixed; bottom: 24px; right: 24px; z-index: 2147483647;
      width: 50px; height: 50px; border-radius: 50%;
      background: #0071e3; border: none; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 4px 18px rgba(0,113,227,.5);
      color: #fff; transition: transform .15s, box-shadow .15s;
    }
    #fab:hover { transform: scale(1.1); box-shadow: 0 6px 24px rgba(0,113,227,.6); }
    #fab svg   { pointer-events: none; }

    #panel {
      position: fixed; bottom: 86px; right: 24px; z-index: 2147483646;
      width: 308px;
      background: #fff; border-radius: 18px;
      box-shadow: 0 8px 36px rgba(0,0,0,.16), 0 1px 4px rgba(0,0,0,.06);
      border: 1px solid rgba(0,0,0,.07);
      padding: 20px 20px 18px;
      display: none; flex-direction: column; gap: 14px;
      font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif;
      font-size: 13px; color: #1d1d1f;
    }
    #panel.open { display: flex; }

    .hdr { display: flex; align-items: center; justify-content: space-between; }
    .title { font-size: 14px; font-weight: 600; letter-spacing: -.01em; }
    .x {
      background: none; border: none; cursor: pointer;
      color: #6e6e73; font-size: 19px; line-height: 1;
      width: 26px; height: 26px; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      transition: background .12s;
    }
    .x:hover { background: #f2f2f7; }

    .status {
      font-size: 12px; color: #6e6e73;
      background: #f5f5f7; border-radius: 9px;
      padding: 9px 11px; line-height: 1.55; min-height: 38px;
    }
    .status.err { color: #c0392b; background: #fff2f0; }
    .status.ok  { color: #1a7f37; background: #f0fff5; }

    .lang-box {
      font-size: 12px; color: #3c3c43; line-height: 1.8;
      background: #f5f5f7; border-radius: 9px; padding: 9px 11px;
    }
    .badge {
      display: inline-block; border-radius: 5px;
      padding: 1px 7px; font-size: 11px; font-weight: 500;
      background: #e8f0fe; color: #0071e3; margin: 1px 2px 1px 0;
    }
    .badge.p { background: #0071e3; color: #fff; }

    .sec-label {
      font-size: 11px; font-weight: 600; color: #6e6e73;
      text-transform: uppercase; letter-spacing: .05em; margin-bottom: 7px;
    }
    .fields { display: flex; flex-direction: column; gap: 5px; }
    .frow   { display: flex; align-items: center; gap: 8px; }
    .frow label { flex: 1; cursor: pointer; font-size: 12.5px; }
    .frow input[type=checkbox] {
      width: 15px; height: 15px; accent-color: #0071e3; cursor: pointer; flex-shrink: 0;
    }

    .prog-wrap { height: 4px; background: #e5e5ea; border-radius: 2px; overflow: hidden; display: none; }
    .prog-wrap.on { display: block; }
    .prog-bar   { height: 100%; background: #0071e3; border-radius: 2px; transition: width .3s ease; width: 0; }

    .go-btn {
      padding: 10px 0; border-radius: 11px; border: none; cursor: pointer;
      font-size: 13px; font-weight: 600;
      background: #0071e3; color: #fff;
      transition: background .12s, opacity .12s;
      letter-spacing: -.01em;
    }
    .go-btn:hover:not(:disabled) { background: #0077ed; }
    .go-btn:disabled { opacity: .45; cursor: not-allowed; }
  `;

  function buildPanel() {
    const fieldRows = FIELDS.map(f => `
      <div class="frow">
        <input type="checkbox" id="c_${f.id}" checked>
        <label for="c_${f.id}">${f.label}</label>
      </div>`).join('');

    return `
      <style>${PANEL_CSS}</style>

      <button id="fab" title="Appstore Submission Localization Helper">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
             stroke="currentColor" stroke-width="2.2"
             stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <line x1="2" y1="12" x2="22" y2="12"/>
          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10
                   15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
        </svg>
      </button>

      <div id="panel">
        <div class="hdr">
          <span class="title">Localization Copy</span>
          <button class="x" id="xBtn" title="Close">&#x2715;</button>
        </div>

        <div class="status" id="status">Opening panel… scanning page.</div>

        <div class="lang-box" id="langBox" style="display:none"></div>

        <div>
          <div class="sec-label">Fields to copy</div>
          <div class="fields">${fieldRows}</div>
        </div>

        <div class="prog-wrap" id="progWrap">
          <div class="prog-bar" id="progBar"></div>
        </div>

        <button class="go-btn" id="goBtn" disabled>
          Copy Primary → All Languages
        </button>
      </div>
    `;
  }

  // ─── Scan page, populate UI ───────────────────────────────────────────────
  async function scan(shadow) {
    const status  = shadow.getElementById('status');
    const langBox = shadow.getElementById('langBox');
    const goBtn   = shadow.getElementById('goBtn');

    status.className = 'status';
    status.textContent = 'Scanning…';
    langBox.style.display = 'none';
    goBtn.disabled = true;

    if (!getLangBtn()) {
      status.textContent =
        'No language switcher found.\nNavigate to a version submission page first.';
      return null;
    }

    const langs = await openDropdown();
    await closeDropdown();

    if (!langs) {
      status.textContent = 'Could not open language menu.';
      return null;
    }

    const localized = langs.filter(l => !l.isNotLocalized);
    const primary   = localized.find(l => l.isPrimary);
    const targets   = localized.filter(l => !l.isPrimary);
    const present   = FIELDS.filter(f => document.getElementById(f.id));

    if (!primary) {
      status.textContent = 'Primary language not detected.';
      return null;
    }
    if (targets.length === 0) {
      status.textContent =
        'No other localized languages found.\nAdd languages first in App Store Connect.';
      return null;
    }

    langBox.style.display = '';
    langBox.innerHTML =
      `From: <span class="badge p">${primary.text}</span><br>` +
      `To: ${targets.map(l => `<span class="badge">${l.text}</span>`).join('')}`;

    const fieldNames = present.map(f => f.label).join(', ');
    status.textContent =
      `${present.length} field${present.length !== 1 ? 's' : ''} detected · ` +
      `${targets.length} target language${targets.length !== 1 ? 's' : ''}\n${fieldNames}`;

    goBtn.disabled = false;
    return { primary, targets };
  }

  // ─── Copy operation ───────────────────────────────────────────────────────
  async function runCopy(shadow, scanResult) {
    const status   = shadow.getElementById('status');
    const goBtn    = shadow.getElementById('goBtn');
    const progWrap = shadow.getElementById('progWrap');
    const progBar  = shadow.getElementById('progBar');

    const selectedIds = FIELDS
      .filter(f => shadow.getElementById(`c_${f.id}`)?.checked)
      .map(f => f.id);

    if (selectedIds.length === 0) {
      status.className = 'status err';
      status.textContent = 'Select at least one field.';
      return;
    }

    goBtn.disabled = true;
    progWrap.classList.add('on');
    status.className = 'status';
    progBar.style.width = '0';

    const { primary, targets } = scanResult;

    try {
      // 1. Switch to primary language and read values
      status.textContent = `Reading values from "${primary.text}"…`;
      await selectLanguage(primary.text);
      const values = readValues(selectedIds);

      const nonEmpty = Object.entries(values).filter(([, v]) => v?.trim());
      if (nonEmpty.length === 0) {
        throw new Error(
          `"${primary.text}" fields are all empty. Fill them in first.`
        );
      }

      // 2. Copy to each target language
      for (let i = 0; i < targets.length; i++) {
        const lang = targets[i];
        const pct  = Math.round(((i + 1) / targets.length) * 100);

        status.textContent =
          `Copying to "${lang.text}" (${i + 1} / ${targets.length})…`;
        progBar.style.width = `${pct}%`;

        const switched = await selectLanguage(lang.text);
        if (!switched) {
          console.warn('[ASC Helper] Could not switch to', lang.text);
          continue;
        }

        for (const [id, val] of nonEmpty) {
          const el = document.getElementById(id);
          if (el) {
            setReactValue(el, val);
            await sleep(40);
          }
        }
        await sleep(250);
      }

      // 3. Return to primary
      await selectLanguage(primary.text);

      progBar.style.width = '100%';
      status.className = 'status ok';
      status.textContent =
        `Done! ${nonEmpty.length} field${nonEmpty.length !== 1 ? 's' : ''} ` +
        `copied to ${targets.length} language${targets.length !== 1 ? 's' : ''}.\n` +
        `\u2191 Click Save to save your changes.`;

    } catch (err) {
      status.className = 'status err';
      status.textContent = err.message;
      console.error('[ASC Helper]', err);
    } finally {
      goBtn.disabled = false;
      setTimeout(() => {
        progWrap.classList.remove('on');
        progBar.style.width = '0';
      }, 3000);
    }
  }

  // ─── Init ────────────────────────────────────────────────────────────────
  function init() {
    if (!location.hostname.includes('appstoreconnect.apple.com')) return;

    const host   = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = buildPanel();
    document.body.appendChild(host);

    let scanResult = null;
    let isOpen     = false;

    const fab    = shadow.getElementById('fab');
    const panel  = shadow.getElementById('panel');
    const xBtn   = shadow.getElementById('xBtn');
    const goBtn  = shadow.getElementById('goBtn');

    fab.addEventListener('click', async () => {
      isOpen = !isOpen;
      panel.classList.toggle('open', isOpen);
      if (isOpen) {
        goBtn.disabled = true;
        scanResult = await scan(shadow);
      }
    });

    xBtn.addEventListener('click', () => {
      isOpen = false;
      panel.classList.remove('open');
    });

    goBtn.addEventListener('click', () => {
      if (scanResult) runCopy(shadow, scanResult);
    });

    // Re-scan when URL changes (SPA navigation)
    let lastHref = location.href;
    new MutationObserver(() => {
      if (location.href !== lastHref) {
        lastHref = location.href;
        scanResult = null;
        if (isOpen) {
          isOpen = false;
          panel.classList.remove('open');
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
