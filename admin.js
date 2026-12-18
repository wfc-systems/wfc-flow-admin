/* Flow Admin: the page where the admin makes the staff accounts, looks after the company Claude connection and changes the admin code.
   It only talks to the company inbox (the Google script). The inbox checks the admin code on every call, so nothing on this page is a lock by itself:
   a wrong code gets "no" from the inbox, whatever this page shows. The code is kept for this browser tab only (closing the tab forgets it). */
(function () {
  'use strict';
  const INBOX = 'https://script.google.com/macros/s/AKfycbxMR5cSfFwSgI4D0SWcdwzyle9ardosITFVmX5c3fn0a22eW9XnqrXURVs1VFPHWNcF/exec';
  const USER_SITE = 'https://wfc-systems.github.io/wfc-claim-builder/';
  const app = document.getElementById('app');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- state ---------- */
  const KEEP = 'flow-admin-code';
  let code = ''; try { code = sessionStorage.getItem(KEEP) || ''; } catch (e) { /* no storage: asks again after a refresh */ }
  const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';                    // no look-alike letters: a password can be read out over the phone
  const gen = () => { const b = new Uint32Array(12); crypto.getRandomValues(b); const s = Array.from(b, (x) => ALPHA[x % ALPHA.length]).join(''); return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`; };
  const S = { status: null, accounts: null, note: null, busy: '', made: null, form: { name: '', email: '', pw: gen(), free: false }, claude: { key: '', limit: null }, newCode: '', again: '' };
  const say = (sec, text, bad) => { S.note = text ? { sec, text, bad: !!bad } : null; };
  const noteHtml = (sec) => (S.note && S.note.sec === sec ? `<p class="msg ${S.note.bad ? 'bad' : 'ok'}" role="status">${esc(S.note.text)}</p>` : '');

  /* ---------- the inbox ---------- */
  const fail = (m, c) => { const e = new Error(m); e.code = c; return e; };
  async function call(action, extra) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 60000);
    let res;
    try {
      // text/plain keeps this a "simple" request: a Google web app does not answer a pre-flight
      res = await fetch(INBOX, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action, code }, extra)), signal: ctl.signal, redirect: 'follow' });
    } catch (e) { throw fail(e && e.name === 'AbortError' ? 'The inbox took too long to answer. Try again.' : "Couldn't reach the inbox. Check the internet and try again."); }
    finally { clearTimeout(timer); }
    let j = null; try { j = await res.json(); } catch (e) { /* not JSON */ }
    if (!j) throw fail(`The inbox gave an answer this page does not understand (HTTP ${res.status}).`);
    if (!j.ok) throw fail(j.error || 'The inbox said no.', j.code);
    return j;
  }
  async function work(key, fn) {
    if (S.busy) return;
    S.busy = key; render();
    try { await fn(); } catch (e) { say(sectionOf(key), String((e && e.message) || e), true); }
    S.busy = ''; render();
  }
  const sectionOf = (key) => (/^(add|reset|toggle|remove|pm|kind)/.test(key) ? 'people' : /^(claude|limit)/.test(key) ? 'claude' : 'code');

  /* ---------- the sign-in ---------- */
  const MARK = '<span class="mark" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M11 23V9h11M11 16h8"/></svg></span>';
  function gate() {
    app.innerHTML = `<div class="gate"><form class="gate-card" id="gateForm" novalidate>${MARK}
      <h1>Flow Admin</h1><p class="sub">Enter the admin code to look after the staff accounts.</p>
      <label class="f">Admin code<input type="password" id="gCode" autocomplete="current-password" spellcheck="false" autofocus></label>
      <button class="btn primary" type="submit"${S.busy ? ' disabled' : ''}>${S.busy ? 'Checking…' : 'Unlock'}</button>
      <div id="gMsg">${noteHtml('gate')}</div></form></div>`;
  }

  /* ---------- the page ---------- */
  const initials = (a) => (a.name || a.email || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  function peopleHtml() {
    const row = (a) => `<li class="person${a.status === 'off' ? ' off' : ''}">
      <span class="av" aria-hidden="true">${esc(initials(a))}</span>
      <div class="who"><b>${esc(a.name || a.email)}${a.free ? '<span class="chip free">Freelancer</span>' : ''}${a.status === 'off' ? '<span class="chip off">Turned off</span>' : ''}</b><span>${esc(a.email)}</span></div>
      <div class="acts">${a.free ? '' : `<label class="pmtick"><input type="checkbox" data-a="pm" data-e="${esc(a.email)}"${a.pm !== false ? ' checked' : ''}${S.busy ? ' disabled' : ''}> Can edit projects</label>`}
        <button class="link" type="button" data-a="kind" data-e="${esc(a.email)}" data-s="${a.free ? 'wfc' : 'free'}"${S.busy ? ' disabled' : ''}>${a.free ? 'Change to WFC staff' : 'Change to freelancer'}</button>
        <button class="link" type="button" data-a="reset" data-e="${esc(a.email)}"${S.busy ? ' disabled' : ''}>New password</button>
        <button class="link" type="button" data-a="toggle" data-e="${esc(a.email)}" data-s="${a.status === 'off' ? 'active' : 'off'}"${S.busy ? ' disabled' : ''}>${a.status === 'off' ? 'Turn on' : 'Turn off'}</button>
        <button class="link bad" type="button" data-a="remove" data-e="${esc(a.email)}"${S.busy ? ' disabled' : ''}>Remove</button></div></li>`;
    const all = S.accounts || [], staff = all.filter((a) => !a.free), free = all.filter((a) => a.free), list = (title, l, none) => `<h3>${title} <span class="count">${l.length}</span></h3><ul class="people">${l.map(row).join('') || `<li class="none">${none}</li>`}</ul>`;
    const made = S.made ? `<div class="made"><b>${esc(S.made.title)}</b><pre id="madeText">${esc(S.made.text)}</pre>
      <button class="btn primary" type="button" data-a="copy">Copy these details</button><small>Send this to them now. The password is not shown again. They can change it after signing in.</small></div>` : '';
    return `<section class="card" aria-labelledby="hPeople"><h2 id="hPeople">Accounts</h2>
      <p class="lead">Each person signs in to Flow with the email and password you set here. You can turn someone off at any time and they are signed out on every device. "Can edit projects" lets WFC staff add projects and choose who is on them; without it they only see the projects they are on. A freelancer sees only the To-do list, Projects and Appointments, and only the projects you put them on.</p>
      ${list('WFC staff', staff, 'No accounts yet. Add the first person below.')}${list('Freelancers', free, 'No freelancers yet.')}
      <h3>Add a person</h3>
      <div class="kind" role="radiogroup" aria-label="Type of account"><label><input type="radio" name="aKind" value="wfc"${S.form.free ? '' : ' checked'}><span><b>WFC staff</b><small>Everything in Flow</small></span></label>
        <label><input type="radio" name="aKind" value="free"${S.form.free ? ' checked' : ''}><span><b>Freelancer</b><small>To-do list, Projects and Appointments only</small></span></label></div>
      <div class="add">
        <label class="f">Name<input type="text" id="aName" autocomplete="off" value="${esc(S.form.name)}" placeholder="e.g. Sarah Lim"></label>
        <label class="f">Email<input type="email" id="aEmail" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(S.form.email)}" placeholder="sarah@company.com"></label>
        <label class="f wide">First password<span class="pw"><input type="text" id="aPw" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(S.form.pw)}"><button class="btn ghost" type="button" data-a="genpw">Make another</button></span></label>
      </div>
      <div class="row"><button class="btn primary" type="button" data-a="add"${S.busy ? ' disabled' : ''}>${S.busy === 'add' ? 'Creating…' : 'Create account'}</button></div>
      ${noteHtml('people')}${made}</section>`;
  }
  function claudeHtml() {
    const c = (S.status && S.status.claude) || {};
    const line = c.set
      ? `<span class="pill on">Connected</span><span>Key ending ${esc(c.last4 || '····')}${c.model ? ' · ' + esc(c.model) : ''}${c.limit ? ' · used today ' + esc(c.usedToday || 0) + ' of ' + esc(c.limit) : ''}</span>`
      : '<span class="pill off">No key set</span><span>Receipt photos are read on each phone only.</span>';
    return `<section class="card" aria-labelledby="hClaude"><h2 id="hClaude">Company Claude connection</h2>
      <p class="lead">One key for everyone. It stays inside the inbox: phones and computers never see it.</p>
      <div class="line">${line}</div>
      <div class="two" style="margin-top:16px">
        <div><label class="f">New key<input type="password" id="kKey" autocomplete="off" spellcheck="false" value="${esc(S.claude.key)}" placeholder="Paste the key here"></label>
          <div class="row"><button class="btn primary" type="button" data-a="setkey"${S.busy ? ' disabled' : ''}>${S.busy === 'claude' ? 'Testing…' : 'Save and test'}</button></div></div>
        <div><label class="f">Calls a day for the whole team<input type="text" id="kLimit" inputmode="numeric" value="${esc(S.claude.limit != null ? S.claude.limit : (c.limit || ''))}" placeholder="e.g. 300"></label>
          <div class="row"><button class="btn ghost" type="button" data-a="setlimit"${S.busy ? ' disabled' : ''}>Save limit</button></div></div>
      </div>${noteHtml('claude')}</section>`;
  }
  function codeHtml() {
    return `<section class="card" aria-labelledby="hCode"><h2 id="hCode">Admin code</h2>
      <p class="lead">The code that opens this page. Use a long phrase that only you know, at least 10 characters. Changing it signs this page in again with the new one.</p>
      <div class="two"><label class="f">New admin code<input type="password" id="cNew" autocomplete="new-password" spellcheck="false" value="${esc(S.newCode)}"></label>
        <label class="f">Type it again<input type="password" id="cAgain" autocomplete="new-password" spellcheck="false" value="${esc(S.again)}"></label></div>
      <div class="row"><button class="btn ghost" type="button" data-a="setcode"${S.busy ? ' disabled' : ''}>${S.busy === 'code' ? 'Saving…' : 'Change admin code'}</button></div>${noteHtml('code')}</section>`;
  }
  function dash() {
    app.innerHTML = `<header class="top"><div class="top-in">${MARK}<div class="brand"><b>Flow Admin</b><span>WFC Systems</span></div><span class="grow"></span>
      <button class="btn ghost" type="button" data-a="lock">Lock</button></div></header>
      <div class="wrap">${peopleHtml()}${claudeHtml()}${codeHtml()}<p class="foot">The page your staff use: <a href="${esc(USER_SITE)}" target="_blank" rel="noopener">${esc(USER_SITE.replace('https://', ''))}</a></p></div>`;
  }
  const render = () => { if (S.status) dash(); else gate(); };

  /* ---------- what the buttons do ---------- */
  const val = (id) => { const el = document.getElementById(id); return el ? el.value : null; };
  function grab() {          // keep what was typed, so a redraw never wipes a field
    if (val('aName') != null) S.form = { name: val('aName'), email: val('aEmail'), pw: val('aPw'), free: !!document.querySelector('[name=aKind][value=free]:checked') };
    if (val('kKey') != null) S.claude = { key: val('kKey'), limit: val('kLimit') };
    if (val('cNew') != null) { S.newCode = val('cNew'); S.again = val('cAgain'); }
  }
  const credentials = (email, pw) => `Flow sign-in\nWebsite: ${USER_SITE}\nEmail: ${email}\nPassword: ${pw}\n\nAfter you sign in you can change the password: open Me, choose Edit profile, then Password.`;
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (x) { /* not allowed */ } t.remove(); return ok;
    }
  }
  const ACT = {
    async unlock() {
      const c = (val('gCode') || '').trim(); if (!c) { say('gate', 'Enter the admin code.', true); return render(); }
      code = c; S.busy = 'gate'; say('gate', ''); render();
      try { await load(); try { sessionStorage.setItem(KEEP, code); } catch (e) { /* no storage */ } }
      catch (e) { code = ''; S.status = null; say('gate', String((e && e.message) || e), true); }
      S.busy = ''; render();
    },
    lock() { code = ''; S.status = null; S.accounts = null; S.made = null; S.note = null; try { sessionStorage.removeItem(KEEP); } catch (e) { /* no storage */ } render(); },
    genpw() { grab(); S.form.pw = gen(); render(); },
    add() {
      grab(); const f = { name: S.form.name.trim(), email: S.form.email.trim().toLowerCase(), pw: S.form.pw, free: S.form.free };
      return work('add', async () => {
        S.accounts = (await call('adminCreateAccount', { name: f.name, email: f.email, password: f.pw, free: f.free })).accounts;
        S.made = { title: `${f.free ? 'Freelancer account' : 'Account'} ready for ${f.name}`, text: credentials(f.email, f.pw) }; say('people', '');
        S.form = { name: '', email: '', pw: gen(), free: false };
      });
    },
    reset(el) {
      grab(); const email = el.dataset.e, pw = gen();
      if (!confirm(`Make a new password for ${email}? They will be signed out on every device.`)) return;
      return work('reset', async () => { S.accounts = (await call('adminResetPassword', { email, password: pw })).accounts; S.made = { title: `New password for ${email}`, text: credentials(email, pw) }; say('people', ''); });
    },
    toggle(el) {
      grab(); const email = el.dataset.e, to = el.dataset.s;
      return work('toggle', async () => { S.accounts = (await call('adminSetAccount', { email, status: to })).accounts; S.made = null; say('people', `${email} is ${to === 'off' ? 'turned off and signed out everywhere' : 'turned on again'}.`); });
    },
    pm(el) {          // Can edit projects in Flow (Project management > Projects). Every account starts ticked; the box shows what the inbox answers
      grab(); const email = el.dataset.e, to = !el.hasAttribute('checked');
      return work('pm', async () => { S.accounts = (await call('adminSetAccount', { email, pm: to })).accounts; S.made = null; say('people', `${email} ${to ? 'can now edit projects' : 'can now only see the projects they are on'}.`); });
    },
    kind(el) {          // WFC staff or freelancer; Flow shows the right app at its next start
      grab(); const email = el.dataset.e, free = el.dataset.s === 'free';
      if (!confirm(free ? `Change ${email} to a freelancer? They will only see the To-do list, Projects and Appointments.` : `Change ${email} to WFC staff? They will see everything in Flow.`)) return;
      return work('kind', async () => { S.accounts = (await call('adminSetAccount', { email, free })).accounts; S.made = null; say('people', `${email} is ${free ? 'a freelancer' : 'WFC staff'} now. Their Flow changes the next time they open it.`); });
    },
    remove(el) {
      grab(); const email = el.dataset.e;
      if (!confirm(`Remove the account for ${email}? They can no longer sign in. Their saved data stays in the Drive folder.`)) return;
      return work('remove', async () => { S.accounts = (await call('adminSetAccount', { email, status: 'removed' })).accounts; S.made = null; say('people', `${email} was removed.`); });
    },
    async copy(el) {
      const ok = await copyText((document.getElementById('madeText') || {}).textContent || '');
      const old = el.textContent; el.textContent = ok ? 'Copied' : 'Select the text and copy it'; setTimeout(() => { el.textContent = old; }, 2000);
    },
    setkey() {
      grab(); const key = S.claude.key.trim(); if (!key) { say('claude', 'Paste the key first.', true); return render(); }
      return work('claude', async () => { S.status = Object.assign({}, S.status, await call('adminSetClaudeKey', { key })); S.claude.key = ''; say('claude', 'Saved. The company connection is working.'); });
    },
    setlimit() {
      grab(); const n = Number(String(S.claude.limit).replace(/\D/g, '')); if (!(n > 0)) { say('claude', 'Enter a number of calls a day.', true); return render(); }
      return work('limit', async () => { S.status = Object.assign({}, S.status, await call('adminSetLimit', { limit: n })); S.claude.limit = null; say('claude', 'Limit saved.'); });
    },
    setcode() {
      grab();
      if (S.newCode.length < 10) { say('code', 'Use at least 10 characters.', true); return render(); }
      if (S.newCode !== S.again) { say('code', 'The two codes are not the same.', true); return render(); }
      const next = S.newCode;
      return work('code', async () => { await call('adminChangeCode', { newCode: next }); code = next; try { sessionStorage.setItem(KEEP, code); } catch (e) { /* no storage */ } S.newCode = S.again = ''; say('code', 'The admin code was changed. Use the new one next time.'); });
    },
  };
  async function load() {
    S.status = await call('adminStatus');
    S.accounts = (await call('adminAccounts')).accounts;
  }

  app.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && ACT[b.dataset.a]) { e.preventDefault(); ACT[b.dataset.a](b); } });
  app.addEventListener('submit', (e) => { if (e.target.id === 'gateForm') { e.preventDefault(); ACT.unlock(); } });

  /* ---------- start: a code kept for this tab signs straight in ---------- */
  if (code) { S.busy = 'gate'; gate(); load().then(() => { S.busy = ''; render(); }, () => { code = ''; S.status = null; S.busy = ''; try { sessionStorage.removeItem(KEEP); } catch (e) { /* no storage */ } render(); }); }
  else gate();
})();
