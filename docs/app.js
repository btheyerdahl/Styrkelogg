// app.js — det du ser og trykker på i Styrkelogg.
//
// Datalaget (store.js) lagrer og henter økter og intervallprogram.
// Denne filen tegner skjermen, viser skjemaene og kjører intervalltimeren.

const store = Store.createStore(window.localStorage);
const TABS = ["log", "progress", "programs", "backup"];

const state = {
  modalKind: null, // "session" eller "program"
  editingId: null,
  draft: null, // programmet som redigeres
  run: null, // intervalltimeren mens den går
  period: 3, // måneder som vises under «Utvikling»
};

const $ = (sel) => document.querySelector(sel);

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const WEEKDAYS = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const MONTHS = ["januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "desember"];

function fmtDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const wd = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  return `${wd[0].toUpperCase() + wd.slice(1)} ${d}. ${MONTHS[m - 1]}`;
}

function fmtMinutes(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} t ${m} min` : `${h} t`;
}

function fmtClock(sec) {
  sec = Math.max(0, Math.round(sec));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

function fmtWork(e) {
  return e.mode === "tid" ? Store.fmtDuration(e.value) : `${e.value} reps`;
}

let toastTimer = null;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

function switchTab(name) {
  for (const t of TABS) {
    $(`#tab-${t}`).classList.toggle("active", t === name);
    $(`#view-${t}`).hidden = t !== name;
  }
  if (name === "progress") renderProgress();
  window.scrollTo(0, 0);
}

// ---- Økter -------------------------------------------------------------

function renderStats() {
  const s = store.stats(todayIso());
  const box = (n, label, min) =>
    `<div class="stat"><b>${n}</b><span>${label}</span><small>${fmtMinutes(min)}</small></div>`;
  $("#stats").innerHTML =
    box(s.week, s.week === 1 ? "økt denne uka" : "økter denne uka", s.week_minutes) +
    box(s.month, "i " + MONTHS[new Date().getMonth()], s.month_minutes) +
    box(s.total, "totalt", s.total_minutes);
}

function renderSessions() {
  renderStats();
  const list = store.listSessions();
  const el = $("#session-list");
  if (!list.length) {
    el.innerHTML = `<div class="empty">Ingen økter ennå.<br>Trykk <b>+ Logg økt</b>, eller start et program under <b>Intervaller</b>.</div>`;
    return;
  }
  let html = "";
  let lastMonth = "";
  for (const s of list) {
    const month = s.date.slice(0, 7);
    if (month !== lastMonth) {
      const [y, m] = month.split("-").map(Number);
      html += `<div class="month">${MONTHS[m - 1]} ${y}</div>`;
      lastMonth = month;
    }
    html += `<button class="card session" type="button" data-id="${s.id}">
      <div class="session-head"><span class="session-date">${esc(fmtDate(s.date))}</span>
        <span class="session-min">${fmtMinutes(s.minutes)}${s.rating ? `<span class="session-rating" aria-label="Vurdering ${s.rating} av 10">${s.rating}/10</span>` : ""}</span></div>
      ${s.program ? `<div class="session-prog">${esc(s.program)}</div>` : ""}
      ${s.comment ? `<div class="session-comment">${esc(s.comment)}</div>` : ""}
    </button>`;
  }
  el.innerHTML = html;
}

function openSessionForm(id, preset = {}) {
  const s = id ? store.listSessions().find((x) => x.id === id) : null;
  const v = s || { date: todayIso(), minutes: "", program: "", comment: "", rating: null, ...preset };
  state.modalKind = "session";
  state.editingId = id;
  $("#modal-title").textContent = s ? "Endre økt" : preset.fromTimer ? "Bra jobba! Lagre økta" : "Logg økt";
  const programs = store.listPrograms();
  $("#modal-form").innerHTML = `
    <div class="grid2">
      <label class="field"><span>Dato</span><input name="date" type="date" value="${esc(v.date)}" required></label>
      <label class="field"><span>Tid (minutter)</span>
        <input name="minutes" type="number" inputmode="numeric" min="1" max="600" value="${esc(v.minutes)}" required></label>
    </div>
    <div class="quick field">${[10, 15, 20, 30, 45, 60]
      .map((m) => `<button type="button" class="btn small" data-min="${m}">${m}</button>`).join("")}</div>
    <label class="field"><span>Hva trente du? (valgfritt)</span>
      <input name="program" list="program-names" maxlength="80" value="${esc(v.program)}" placeholder="F.eks. Helkropp, bein, overkropp">
      <datalist id="program-names">${programs.map((p) => `<option value="${esc(p.name)}">`).join("")}</datalist></label>
    <div class="field"><span>Hvordan var økta? (1–10)</span>
      <input type="hidden" name="rating" value="${v.rating ?? ""}">
      <div class="rating" role="group" aria-label="Vurdering fra 1 til 10">${Array.from({ length: 10 }, (_, i) => i + 1)
        .map((n) => `<button type="button" data-rate="${n}" aria-pressed="${v.rating === n}"${v.rating === n ? ' class="on"' : ""}>${n}</button>`).join("")}</div>
      <div class="rating-ends"><span>1 = tung/dårlig</span><span>10 = knallbra</span></div></div>
    <label class="field"><span>Kommentar (valgfritt)</span>
      <textarea name="comment" maxlength="2000" placeholder="Hvordan gikk det? Vekter, form, hva du vil huske til neste gang …">${esc(v.comment)}</textarea></label>`;
  $("#modal-form").querySelectorAll("[data-min]").forEach((b) =>
    b.addEventListener("click", () => { $("#modal-form").minutes.value = b.dataset.min; }));
  $("#modal-form").querySelectorAll("[data-rate]").forEach((b) =>
    b.addEventListener("click", () => {
      const f = $("#modal-form");
      // Trykk på valgt tall igjen for å fjerne vurderingen.
      const val = f.rating.value === b.dataset.rate ? "" : b.dataset.rate;
      f.rating.value = val;
      f.querySelectorAll("[data-rate]").forEach((x) => {
        x.classList.toggle("on", x.dataset.rate === val);
        x.setAttribute("aria-pressed", x.dataset.rate === val);
      });
    }));
  $("#modal-delete").hidden = !s;
  showModal();
}

function saveSession() {
  const f = $("#modal-form");
  const input = { date: f.date.value, minutes: f.minutes.value, program: f.program.value, comment: f.comment.value, rating: f.rating.value };
  if (state.editingId) {
    store.updateSession(state.editingId, input);
    toast("Økt oppdatert");
  } else {
    store.addSession(input);
    toast("Økt lagret 💪");
  }
  switchTab("log");
}

// ---- Utvikling ---------------------------------------------------------
//
// To enkle grafer med hver sin akse: antall økter per periode (søyler) og
// snittvurderingen per periode (linje). Trykk på en søyle/et punkt for detaljer.

const fmtNum = (n, d = 1) => n.toLocaleString("nb-NO", { minimumFractionDigits: d, maximumFractionDigits: d });

function periodBuckets() {
  // 3 mnd vises per uke (13 uker), 6 og 12 mnd per måned.
  return state.period === 3
    ? store.buckets(todayIso(), "week", 13)
    : store.buckets(todayIso(), "month", state.period);
}

function renderProgress() {
  const today = todayIso();
  const b = periodBuckets();
  const unitWeek = state.period === 3;
  const from = b[0].start;
  const days = Math.round((Date.parse(today) - Date.parse(from)) / 86400000) + 1;
  const prevFrom = Store.addDays(from, -days);
  const prevTo = Store.addDays(from, -1);
  const total = b.reduce((n, x) => n + x.count, 0);
  // Snitt per uke regnes fra første økt, om den er nyere enn periodens start.
  const all = store.listSessions();
  const first = all.length ? all[all.length - 1].date : today;
  const since = first > from ? first : from;
  const activeDays = Math.round((Date.parse(today) - Date.parse(since)) / 86400000) + 1;
  const perWeek = total / Math.max(1, activeDays / 7);
  const avg = store.avgRating(from, today);
  const prevAvg = store.avgRating(prevFrom, prevTo);
  let delta = "";
  if (avg != null && prevAvg != null) {
    const d = avg - prevAvg;
    delta = Math.abs(d) < 0.05 ? "som før" : `${d > 0 ? "▲" : "▼"} ${fmtNum(Math.abs(d))} fra før`;
  }
  $("#progress-tiles").innerHTML = `
    <div class="stat"><b>${total}</b><span>økter</span><small>siste ${state.period} mnd</small></div>
    <div class="stat"><b>${fmtNum(perWeek)}</b><span>økter per uke</span><small>i snitt</small></div>
    <div class="stat"><b>${avg == null ? "–" : fmtNum(avg)}</b><span>snittvurdering</span>
      <small class="delta">${delta || "&nbsp;"}</small></div>`;

  $("#chart-count-title").textContent = unitWeek ? "Antall økter per uke" : "Antall økter per måned";
  drawBars($("#chart-count"), b);
  drawRating($("#chart-rating"), b);

  $("#progress-table").innerHTML = `<table>
    <thead><tr><th>${unitWeek ? "Uke" : "Måned"}</th><th>Økter</th><th>Tid</th><th>Vurdering</th></tr></thead>
    <tbody>${b.slice().reverse().map((x) => `<tr><td>${x.label}</td><td>${x.count}</td>
      <td>${x.minutes ? fmtMinutes(x.minutes) : "–"}</td><td>${x.rating == null ? "–" : fmtNum(x.rating)}</td></tr>`).join("")}</tbody>
  </table>`;
}

function tipText(x) {
  const r = x.rating == null ? "ingen vurdering" : `snitt ${fmtNum(x.rating)} (${x.rated} vurdert)`;
  return `<b>${x.label}</b><br>${x.count} ${x.count === 1 ? "økt" : "økter"}${x.minutes ? ` · ${fmtMinutes(x.minutes)}` : ""}<br>${r}`;
}

// Felles ramme: mål, akser og trykkflater. draw(ctx) tegner selve merkene.
function chartFrame(el, b, yMax, yTicks, draw) {
  const W = Math.max(280, el.clientWidth || 320);
  const H = 180;
  const pad = { l: 26, r: 6, t: 10, b: 22 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const slot = iw / b.length;
  const ctx = {
    slot,
    cx: (i) => pad.l + slot * (i + 0.5),
    y: (v) => pad.t + ih - (v / yMax) * ih,
    base: pad.t + ih,
  };
  const every = Math.ceil(b.length / Math.floor(iw / 34)); // unngå at etikettene krasjer
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${el.id === "chart-count" ? "Antall økter" : "Snittvurdering"} per periode">`;
  for (const t of yTicks) {
    svg += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${ctx.y(t)}" y2="${ctx.y(t)}"/>`;
    svg += `<text class="axis" x="${pad.l - 6}" y="${ctx.y(t) + 4}" text-anchor="end">${t}</text>`;
  }
  b.forEach((x, i) => {
    if ((b.length - 1 - i) % every === 0) {
      svg += `<text class="axis" x="${ctx.cx(i)}" y="${H - 6}" text-anchor="middle">${x.short}</text>`;
    }
  });
  svg += `<g class="sel-layer"></g>` + draw(ctx);
  b.forEach((x, i) => {
    svg += `<rect class="hit" data-i="${i}" x="${pad.l + slot * i}" y="${pad.t}" width="${slot}" height="${ih}"/>`;
  });
  svg += `</svg><div class="tip" hidden></div>`;
  el.innerHTML = svg;

  const tip = el.querySelector(".tip");
  const sel = el.querySelector(".sel-layer");
  const show = (i) => {
    const x = b[i];
    sel.innerHTML = `<rect class="sel" x="${pad.l + slot * i}" y="${pad.t}" width="${slot}" height="${ih}" rx="4"/>`;
    tip.innerHTML = tipText(x);
    tip.hidden = false;
    const scale = el.clientWidth / W;
    const left = ctx.cx(i) * scale - tip.offsetWidth / 2;
    tip.style.left = `${Math.max(0, Math.min(el.clientWidth - tip.offsetWidth, left))}px`;
    tip.style.top = `${-tip.offsetHeight - 4}px`;
  };
  const hide = () => { tip.hidden = true; sel.innerHTML = ""; };
  el.querySelectorAll(".hit").forEach((r) => {
    r.addEventListener("pointerenter", () => show(Number(r.dataset.i)));
    r.addEventListener("click", () => show(Number(r.dataset.i)));
  });
  el.querySelector("svg").addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") hide(); });
}

function niceTicks(max) {
  const step = max <= 5 ? 1 : max <= 10 ? 2 : Math.ceil(max / 5);
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks = [];
  for (let t = 0; t <= top; t += step) ticks.push(t);
  return { top, ticks };
}

function drawBars(el, b) {
  const max = Math.max(...b.map((x) => x.count));
  if (max === 0) {
    el.innerHTML = `<div class="chart-empty">Ingen økter i denne perioden ennå.</div>`;
    return;
  }
  const { top, ticks } = niceTicks(max);
  chartFrame(el, b, top, ticks, (c) => {
    const w = Math.min(28, c.slot * 0.6);
    return b.map((x, i) => {
      if (!x.count) return "";
      const y = c.y(x.count);
      const h = c.base - y;
      const r = Math.min(4, h, w / 2);
      const x0 = c.cx(i) - w / 2;
      // Søyle med avrundede hjørner bare i toppen.
      return `<path fill="var(--accent)" d="M${x0},${c.base} V${y + r} Q${x0},${y} ${x0 + r},${y} H${x0 + w - r} Q${x0 + w},${y} ${x0 + w},${y + r} V${c.base} Z"/>`;
    }).join("");
  });
}

function drawRating(el, b) {
  if (!b.some((x) => x.rating != null)) {
    el.innerHTML = `<div class="chart-empty">Ingen vurderte økter i denne perioden ennå.<br>Gi økta en karakter fra 1 til 10 når du lagrer den.</div>`;
    return;
  }
  chartFrame(el, b, 10, [0, 2, 4, 6, 8, 10], (c) => {
    // Linja går gjennom periodene med vurdering (hopper over tomme perioder).
    const pts = b.map((x, i) => (x.rating == null ? null : [c.cx(i), c.y(x.rating)])).filter(Boolean);
    const line = pts.length > 1
      ? `<polyline fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${pts.map((p) => p.join(",")).join(" ")}"/>`
      : "";
    const dots = pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="var(--accent)" stroke="#fff" stroke-width="2"/>`).join("");
    return line + dots;
  });
}

// ---- Intervallprogram --------------------------------------------------

function renderPrograms() {
  const list = store.listPrograms();
  const el = $("#program-list");
  if (!list.length) {
    el.innerHTML = `<div class="empty">Ingen program ennå. Lag et med øvelser, repetisjoner og pauser.</div>`;
    return;
  }
  el.innerHTML = list.map((p) => {
    const est = Math.max(1, Math.round(Store.estimateSeconds(p) / 60));
    const rounds = p.rounds === 1 ? "1 runde" : `${p.rounds} runder`;
    const ex = p.exercises.map((e) =>
      `<li><span>${esc(e.name)}</span><span class="muted">${fmtWork(e)}${e.rest ? ` · pause ${e.rest} s` : ""}</span></li>`).join("");
    return `<div class="card">
      <div class="prog-name">${esc(p.name)}</div>
      <div class="prog-meta">${rounds}${p.round_rest && p.rounds > 1 ? ` · ${p.round_rest} s pause mellom runder` : ""} · ca. ${est} min</div>
      <ul class="prog-ex">${ex}</ul>
      <div class="row-actions">
        <button class="btn primary" type="button" data-start="${p.id}">▶ Start</button>
        <button class="btn" type="button" data-edit="${p.id}">Endre</button>
      </div>
    </div>`;
  }).join("");
}

function openProgramForm(id) {
  const p = id ? store.getProgram(id) : null;
  state.modalKind = "program";
  state.editingId = id;
  state.draft = p
    ? JSON.parse(JSON.stringify(p))
    : { name: "", rounds: 3, round_rest: 60, exercises: [] };
  $("#modal-title").textContent = p ? "Endre program" : "Nytt intervallprogram";
  $("#modal-delete").hidden = !p;
  renderProgramForm();
  showModal();
}

function renderProgramForm(error) {
  const d = state.draft;
  const rows = d.exercises.map((e, i) => `
    <div class="ex-row" data-i="${i}">
      <div class="ex-row-head"><b>${i + 1}.</b>
        <input data-k="name" value="${esc(e.name)}" placeholder="Øvelse, f.eks. Knebøy" maxlength="100">
        <button type="button" class="btn small" data-pick="${i}">Velg</button>
        <button type="button" class="ex-remove" data-remove="${i}" aria-label="Fjern øvelse">×</button></div>
      <div class="ex-grid">
        <label>Type<select data-k="mode">
          <option value="reps"${e.mode === "reps" ? " selected" : ""}>Antall</option>
          <option value="tid"${e.mode === "tid" ? " selected" : ""}>På tid</option></select></label>
        ${e.mode === "tid"
          ? `<div class="dur"><span>Tid (min : sek)</span><div class="dur-inputs">
              <input data-k="min" type="number" inputmode="numeric" min="0" aria-label="Minutter" value="${esc(Math.floor((Number(e.value) || 0) / 60))}">
              <b>:</b>
              <input data-k="sec" type="number" inputmode="numeric" min="0" max="59" aria-label="Sekunder" value="${esc(String((Number(e.value) || 0) % 60).padStart(2, "0"))}">
            </div></div>`
          : `<label>Repetisjoner<input data-k="value" type="number" inputmode="numeric" min="1" value="${esc(e.value)}"></label>`}
        <label>Pause etter (s)<input data-k="rest" type="number" inputmode="numeric" min="0" value="${esc(e.rest)}"></label>
      </div>
    </div>`).join("");
  $("#modal-form").innerHTML = `
    <div class="estimate" id="estimate" aria-live="polite"></div>
    ${error ? `<p class="error">${esc(error)}</p>` : ""}
    <label class="field"><span>Navn</span><input name="name" value="${esc(d.name)}" maxlength="60" placeholder="F.eks. Overkropp"></label>
    <div class="grid2">
      <label class="field"><span>Runder</span><input name="rounds" type="number" inputmode="numeric" min="1" max="50" value="${esc(d.rounds)}"></label>
      <label class="field"><span>Pause mellom runder (s)</span><input name="round_rest" type="number" inputmode="numeric" min="0" value="${esc(d.round_rest)}"></label>
    </div>
    <p class="hint">Øvelsene kjøres i rekkefølge, og hele lista gjentas for hver runde.
      Velg <b>Antall</b> (f.eks. 15 push-ups – du trykker «Ferdig» når du er ferdig)
      eller <b>På tid</b> (f.eks. 1:00 med push-ups – timeren teller ned).</p>
    ${rows}
    <div class="add-ex">
      <button type="button" class="btn primary" id="btn-pick-ex">+ Velg øvelse fra registeret</button>
      <button type="button" class="btn" id="btn-add-ex">+ Egen øvelse</button>
    </div>`;
  const form = $("#modal-form");
  form.querySelector("#btn-add-ex").addEventListener("click", () => {
    syncDraft();
    const last = state.draft.exercises[state.draft.exercises.length - 1];
    state.draft.exercises.push({ name: "", mode: last ? last.mode : "reps", value: last ? last.value : 10, rest: last ? last.rest : 30 });
    renderProgramForm();
    const inputs = form.querySelectorAll('[data-k="name"]');
    inputs[inputs.length - 1].focus();
  });
  form.querySelector("#btn-pick-ex").addEventListener("click", () => {
    syncDraft();
    state.draft.exercises.push({ name: "", mode: "reps", value: 10, rest: 30 });
    openPicker(state.draft.exercises.length - 1, true);
  });
  form.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", () => {
    syncDraft();
    openPicker(Number(b.dataset.pick), false);
  }));
  form.querySelectorAll("[data-remove]").forEach((b) => b.addEventListener("click", () => {
    syncDraft();
    state.draft.exercises.splice(Number(b.dataset.remove), 1);
    renderProgramForm();
  }));
  form.querySelectorAll('[data-k="mode"]').forEach((sel) => sel.addEventListener("change", () => {
    syncDraft();
    // Gi et fornuftig utgangspunkt når typen byttes.
    const e = state.draft.exercises[Number(sel.closest(".ex-row").dataset.i)];
    e.value = e.mode === "tid" ? 60 : 10;
    renderProgramForm();
  }));
  // oninput (ikke addEventListener), så skjemaet ikke får en ny lytter hver gang det tegnes.
  form.oninput = () => {
    if (state.picker) return; // søkefeltet i øvelsesvelgeren
    syncDraft();
    updateEstimate();
  };
  updateEstimate();
}

// Estimert tid mens programmet bygges. Ufullstendige felt regnes som 0.
function updateEstimate() {
  const d = state.draft;
  const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
  const exercises = d.exercises
    .map((e) => ({ name: e.name, mode: e.mode, value: num(e.value), rest: num(e.rest) }))
    .filter((e) => e.value > 0);
  const rounds = Math.max(1, num(d.rounds));
  const el = $("#estimate");
  if (!el) return;
  if (!exercises.length) {
    el.innerHTML = `<b>Estimert tid: –</b><span>Legg inn minst én øvelse</span>`;
    return;
  }
  const program = { rounds, round_rest: num(d.round_rest), exercises };
  const sec = Store.estimateSeconds(program);
  const hasReps = exercises.some((e) => e.mode === "reps");
  const total = sec < 60 ? `${sec} s` : `${Math.round(sec / 60)} min`;
  el.innerHTML = `<b>Estimert tid: ca. ${total}</b>
    <span>${rounds} ${rounds === 1 ? "runde" : "runder"} × ${exercises.length} ${exercises.length === 1 ? "øvelse" : "øvelser"}
${hasReps ? " · hver rep regnes som ca. 3 s" : ""}</span>`;
}

// Les verdiene fra skjemaet inn i utkastet (før skjemaet tegnes på nytt).
function syncDraft() {
  const f = $("#modal-form");
  const d = state.draft;
  d.name = f.name.value;
  d.rounds = f.rounds.value;
  d.round_rest = f.round_rest.value || 0;
  f.querySelectorAll(".ex-row").forEach((row) => {
    const e = d.exercises[Number(row.dataset.i)];
    e.name = row.querySelector('[data-k="name"]').value;
    e.mode = row.querySelector('[data-k="mode"]').value;
    e.rest = row.querySelector('[data-k="rest"]').value || 0;
    const min = row.querySelector('[data-k="min"]');
    if (min) {
      const m = min.value === "" ? 0 : Number(min.value);
      const sec = row.querySelector('[data-k="sec"]').value;
      e.value = m * 60 + (sec === "" ? 0 : Number(sec));
    } else {
      e.value = row.querySelector('[data-k="value"]').value;
    }
  });
}

function saveProgram() {
  syncDraft();
  try {
    if (state.editingId) {
      store.updateProgram(state.editingId, state.draft);
      toast("Program oppdatert");
    } else {
      store.addProgram(state.draft);
      toast("Program lagret");
    }
  } catch (err) {
    renderProgramForm(err.message);
    $(".modal-card").scrollTop = 0;
    throw null; // hold skjemaet åpent; feilen vises øverst
  }
}

// ---- Øvelsesregisteret (exercises.js) ----------------------------------
//
// Velg kategori (muskelgruppe) og deretter øvelse, eller søk på tvers av alt.
// Utstyrsfilteret huskes. Valgt øvelse fyller inn navn, type og mengde.

const EQUIP_KEY = "styrkelogg.utstyr";
const EQUIP_LABEL = { Kroppsvekt: "Kroppsvekt", Manualer: "Manualer", Kettlebells: "Kettlebell", Strikk: "Strikk" };

function loadEquip() {
  try {
    const v = JSON.parse(localStorage.getItem(EQUIP_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}

// Alle øvelsene i én liste, med kategori og et søkefelt.
let exerciseIndex = null;
function allExercises() {
  if (!exerciseIndex) {
    exerciseIndex = window.Exercises.categories.flatMap((c) =>
      c.exercises.map((e, i) => ({
        ...e,
        id: `${c.key}:${i}`,
        cat: c.label,
        search: `${e.name} ${e.name_en || ""} ${(e.muscles || []).join(" ")}`.toLowerCase(),
      })));
  }
  return exerciseIndex;
}

function equipOk(e, equip) {
  return !equip.length || e.equipment.some((x) => equip.includes(x));
}

function openPicker(index, isNew) {
  state.picker = { index, isNew, category: null, query: "", equip: loadEquip() };
  renderPicker();
}

function closePicker(picked) {
  const p = state.picker;
  if (!picked && p.isNew) state.draft.exercises.splice(p.index, 1);
  state.picker = null;
  $("#modal-title").textContent = state.editingId ? "Endre program" : "Nytt intervallprogram";
  $(".modal-actions").hidden = false;
  renderProgramForm();
  const row = $(`.ex-row[data-i="${p.index}"]`);
  if (picked && row) row.scrollIntoView({ block: "center" });
}

// Tegner rammen (tilbake, søk, utstyr). Selve lista tegnes av renderPickerList,
// så tastaturet ikke lukkes mens du skriver i søkefeltet.
function renderPicker() {
  const p = state.picker;
  const reg = window.Exercises;
  const cat = p.category ? reg.categories.find((c) => c.key === p.category) : null;
  $(".modal-actions").hidden = true;
  $("#modal-title").textContent = cat ? cat.label : "Velg øvelse";
  const chips = reg.equipment.map((x) =>
    `<button type="button" class="chip${p.equip.includes(x) ? " on" : ""}" data-equip="${esc(x)}" aria-pressed="${p.equip.includes(x)}">${esc(EQUIP_LABEL[x] || x)}</button>`).join("");
  $("#modal-form").innerHTML = `
    <button type="button" class="back" id="picker-back">← ${cat ? "Alle muskelgrupper" : "Tilbake til programmet"}</button>
    <input type="search" id="picker-search" class="picker-search" placeholder="Søk${cat ? ` i ${esc(cat.label.toLowerCase())}` : " i alle øvelser"}, f.eks. «crunch»" value="${esc(p.query)}" autocomplete="off">
    <div class="chips" role="group" aria-label="Utstyr du har">${chips}</div>
    <div id="picker-list"></div>
    <p class="source">Kilder: <a href="${esc(reg.sources.loft.url)}" target="_blank" rel="noopener">Løft (loftapp.no)</a>
      og <a href="${esc(reg.sources.nhs.url)}" target="_blank" rel="noopener">NHS (nhs.uk)</a>.
      Bare øvelser med kroppsvekt, manualer, kettlebell eller strikk. Mengden er et utgangspunkt
      (NHS anbefaler 8–12 repetisjoner per sett) og kan endres.</p>`;
  $(".modal-card").scrollTop = 0;
  $("#picker-back").addEventListener("click", () => {
    if (cat) { p.category = null; p.query = ""; renderPicker(); } else closePicker(false);
  });
  $("#picker-search").addEventListener("input", (ev) => { p.query = ev.target.value; renderPickerList(); });
  $("#modal-form").querySelectorAll("[data-equip]").forEach((b) => b.addEventListener("click", () => {
    const x = b.dataset.equip;
    p.equip = p.equip.includes(x) ? p.equip.filter((y) => y !== x) : [...p.equip, x];
    localStorage.setItem(EQUIP_KEY, JSON.stringify(p.equip));
    b.classList.toggle("on");
    b.setAttribute("aria-pressed", p.equip.includes(x));
    renderPickerList();
  }));
  $("#picker-list").addEventListener("click", (ev) => {
    const catBtn = ev.target.closest("[data-cat]");
    if (catBtn) { p.category = catBtn.dataset.cat; p.query = ""; renderPicker(); return; }
    const exBtn = ev.target.closest("[data-ex]");
    if (exBtn) {
      const e = allExercises().find((x) => x.id === exBtn.dataset.ex);
      Object.assign(state.draft.exercises[p.index], { name: e.name, mode: e.mode, value: e.value });
      closePicker(true);
    }
  });
  renderPickerList();
}

function renderPickerList() {
  const p = state.picker;
  const reg = window.Exercises;
  const q = p.query.trim().toLowerCase();
  const el = $("#picker-list");
  if (!p.category && !q) {
    // Muskelgruppene, med antall øvelser for utstyret du har valgt.
    el.innerHTML = `<div class="pick-list">${reg.categories.map((c) => {
      const n = c.exercises.filter((e) => equipOk(e, p.equip)).length;
      return `<button type="button" class="pick-item" data-cat="${esc(c.key)}"${n ? "" : " disabled"}>
        <span><b>${esc(c.label)}</b><small>${esc(c.description)}</small></span>
        <span class="count">${n}</span></button>`;
    }).join("")}</div>`;
    return;
  }
  const catLabel = p.category ? reg.categories.find((c) => c.key === p.category).label : null;
  const list = allExercises().filter((e) =>
    (!catLabel || e.cat === catLabel) && equipOk(e, p.equip) && (!q || q.split(/\s+/).every((w) => e.search.includes(w))));
  if (q) {
    // Navn som begynner med søket først, så navn som inneholder det.
    const rank = (e) => (e.name.toLowerCase().startsWith(q) ? 0 : e.name.toLowerCase().includes(q) ? 1 : 2);
    list.sort((a, b) => rank(a) - rank(b));
  }
  if (!list.length) {
    el.innerHTML = `<div class="empty">Ingen øvelser passer${p.equip.length ? " med utstyret du har valgt" : ""}.</div>`;
    return;
  }
  el.innerHTML = `<p class="pick-count">${list.length} ${list.length === 1 ? "øvelse" : "øvelser"}</p>
    <div class="pick-list">${list.map((e) => {
      const src = reg.sources[e.src];
      const meta = [
        !p.category ? e.cat : null,
        // Muskelen vises bare når den sier noe mer enn kategorinavnet.
        (e.muscles || []).filter((m) => m !== e.cat).join(", ") || null,
        e.equipment.map((x) => EQUIP_LABEL[x] || x).join(", "),
        e.level,
        fmtWork(e),
      ].filter(Boolean).join(" · ");
      const how = e.steps
        ? `<ol>${e.steps.map((st) => `<li>${esc(st)}</li>`).join("")}</ol>`
        : `<p>${esc(e.how)}</p>`;
      return `<div class="pick-ex">
        <button type="button" class="pick-item" data-ex="${esc(e.id)}">
          <span><b>${esc(e.name)}</b><small>${esc(meta)}</small></span>
          <span class="tag tag-${esc(e.src)}">${esc(src.name)}</span><span class="plus" aria-hidden="true">+</span></button>
        <details class="how"><summary>Utførelse</summary>${how}
          <a href="${esc(e.url)}" target="_blank" rel="noopener">Se øvelsen på ${esc(src.short)} ↗</a></details>
      </div>`;
    }).join("")}</div>`;
}

// ---- Modal -------------------------------------------------------------

function showModal() {
  $("#modal").hidden = false;
  $(".modal-card").scrollTop = 0;
}

function closeModal() {
  $("#modal").hidden = true;
  $(".modal-actions").hidden = false;
  state.picker = null;
  state.modalKind = null;
  state.editingId = null;
  state.draft = null;
}

function onSave() {
  try {
    if (state.modalKind === "session") saveSession();
    else if (state.modalKind === "program") saveProgram();
    closeModal();
    renderAll();
  } catch (err) {
    if (err) toast(err.message || "Noe gikk galt");
  }
}

function onDelete() {
  const what = state.modalKind === "session" ? "denne økta" : "dette programmet";
  if (!confirm(`Slette ${what}?`)) return;
  if (state.modalKind === "session") store.deleteSession(state.editingId);
  else store.deleteProgram(state.editingId);
  toast("Slettet");
  closeModal();
  renderAll();
}

// ---- Intervalltimeren --------------------------------------------------
//
// Timeren regner ut fra klokka (ikke ved å telle sekunder), så den holder
// tiden riktig selv om telefonen henger litt eller appen er i bakgrunnen.

const PREP_SECONDS = 5;
let audio = null;

function beep(freq = 880, ms = 150, volume = 0.25) {
  try {
    if (!audio) return;
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = freq;
    o.type = "sine";
    g.gain.setValueAtTime(volume, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + ms / 1000);
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + ms / 1000);
  } catch { /* lyd er ikke viktig nok til å stoppe timeren */ }
}

function buzz(pattern) {
  if (navigator.vibrate) navigator.vibrate(pattern);
}

let wakeLock = null;
async function keepScreenOn(on) {
  try {
    if (on && "wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen");
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* ikke støttet: skjermen kan slukke */ }
}

const isTimed = (step) => step.kind !== "work" || step.mode === "tid";
const stepSeconds = (step) => (step.kind === "work" ? step.value : step.seconds);

function startProgram(id) {
  const program = store.getProgram(id);
  const steps = Store.buildSteps(program);
  const first = steps[0];
  steps.unshift({ kind: "prep", seconds: PREP_SECONDS, round: 1, rounds: program.rounds,
    next: { name: first.name, mode: first.mode, value: first.value } });
  // Lyd må startes fra et trykk (krav i Safari).
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
  } catch { audio = null; }
  state.run = { program, steps, idx: -1, endsAt: 0, paused: false, pausedLeft: 0,
    startedAt: null, pausedMs: 0, pauseStart: 0, lastBeep: null, timer: null };
  $("#timer").hidden = false;
  document.body.style.overflow = "hidden";
  keepScreenOn(true);
  goTo(0);
  state.run.timer = setInterval(tick, 200);
}

function enterStep(i, startAt) {
  const r = state.run;
  r.idx = i;
  r.lastBeep = null;
  const step = r.steps[i];
  if (step.kind !== "prep" && r.startedAt === null) r.startedAt = r.paused ? r.pauseStart : startAt;
  if (isTimed(step)) r.endsAt = startAt + stepSeconds(step) * 1000;
}

function goTo(i) {
  const r = state.run;
  if (i < 0) i = 0;
  if (i >= r.steps.length) return finishRun(true);
  enterStep(i, Date.now());
  if (r.paused) r.pausedLeft = isTimed(r.steps[i]) ? stepSeconds(r.steps[i]) * 1000 : 0;
  signalStep(r.steps[i]);
  renderTimer();
}

function signalStep(step) {
  if (step.kind === "work") { beep(1046, 450, 0.35); buzz([200]); }
  else if (step.kind === "rest") { beep(523, 350); buzz([100, 80, 100]); }
}

function tick() {
  const r = state.run;
  if (!r || r.paused) return;
  const now = Date.now();
  let step = r.steps[r.idx];
  let advanced = false;
  // Gå videre (kan hoppe flere steg om appen har ligget i bakgrunnen).
  while (isTimed(step) && now >= r.endsAt) {
    if (r.idx + 1 >= r.steps.length) return finishRun(true);
    const prevEnd = r.endsAt;
    enterStep(r.idx + 1, prevEnd);
    step = r.steps[r.idx];
    advanced = true;
  }
  if (advanced) signalStep(step);
  if (isTimed(step)) {
    const left = Math.ceil((r.endsAt - now) / 1000);
    if (left <= 3 && left >= 1 && r.lastBeep !== left) {
      r.lastBeep = left;
      beep(880, 120);
    }
  }
  renderTimer();
}

function elapsedMs() {
  const r = state.run;
  if (!r || r.startedAt === null) return 0;
  const now = r.paused ? r.pauseStart : Date.now();
  return Math.max(0, now - r.startedAt - r.pausedMs);
}

function renderTimer() {
  const r = state.run;
  if (!r) return;
  const step = r.steps[r.idx];
  const el = $("#timer");
  el.className = "timer " + (step.kind === "work" ? "work" : step.kind);
  $("#t-round").textContent = r.program.rounds > 1 ? `Runde ${step.round} av ${step.rounds}` : r.program.name;
  $("#t-elapsed").textContent = fmtClock(elapsedMs() / 1000);

  const left = isTimed(step)
    ? (r.paused ? r.pausedLeft : Math.max(0, r.endsAt - Date.now())) / 1000
    : 0;
  const next = step.next ? `${step.next.name} · ${fmtWork(step.next)}` : "";
  let label, name, big, nextText = "";
  if (step.kind === "prep") {
    label = "Gjør deg klar";
    name = step.next.name;
    big = Math.ceil(left);
    nextText = fmtWork(step.next);
  } else if (step.kind === "rest") {
    label = step.between_rounds ? "Pause mellom runder" : "Pause";
    name = "";
    big = fmtClock(Math.ceil(left));
    nextText = `Neste: ${next}`;
  } else {
    label = "Jobb";
    name = step.name;
    big = step.mode === "tid" ? fmtClock(Math.ceil(left)) : `${step.value}<small>reps</small>`;
    const after = r.steps[r.idx + 1];
    const upcoming = after && after.kind === "work" ? after : after && after.next ? { ...after.next } : null;
    nextText = upcoming ? `Neste: ${upcoming.name} · ${fmtWork(upcoming)}` : "Siste øvelse!";
  }
  $("#t-label").textContent = r.paused ? "Pause (stoppet)" : label;
  $("#t-name").textContent = name;
  $("#t-big").innerHTML = big;
  $("#t-next").textContent = nextText;
  $("#t-done").hidden = !(step.kind === "work" && step.mode === "reps");
  $("#t-pause").textContent = r.paused ? "Fortsett" : "Pause";

  const frac = isTimed(step) ? 1 - left / stepSeconds(step) : 0;
  $("#t-bar").style.width = `${Math.min(100, ((r.idx + frac) / r.steps.length) * 100)}%`;
}

function togglePause() {
  const r = state.run;
  if (!r) return;
  const now = Date.now();
  const step = r.steps[r.idx];
  if (!r.paused) {
    r.paused = true;
    r.pauseStart = now;
    r.pausedLeft = isTimed(step) ? Math.max(0, r.endsAt - now) : 0;
  } else {
    r.paused = false;
    if (r.startedAt !== null) r.pausedMs += now - r.pauseStart;
    if (isTimed(step)) r.endsAt = now + r.pausedLeft;
  }
  renderTimer();
}

function finishRun(completed) {
  const r = state.run;
  if (!r) return;
  const minutes = Math.max(1, Math.round(elapsedMs() / 60000));
  const started = r.startedAt !== null;
  clearInterval(r.timer);
  state.run = null;
  $("#timer").hidden = true;
  document.body.style.overflow = "";
  keepScreenOn(false);
  if (completed) { beep(784, 200); setTimeout(() => beep(1046, 500, 0.35), 220); buzz([200, 100, 200, 100, 400]); }
  if (!started) return;
  const comment = completed ? "" : "Avsluttet før slutt.";
  openSessionForm(null, { minutes, program: r.program.name, comment, fromTimer: true });
}

function stopRun() {
  const r = state.run;
  if (!r) return;
  if (!r.paused) togglePause();
  if (confirm("Avslutte økta? Du kan lagre den du har gjort.")) finishRun(false);
  else togglePause();
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && state.run) {
    keepScreenOn(true);
    if (audio) audio.resume();
    tick();
  }
});

// ---- Sikkerhetskopi ----------------------------------------------------

async function exportBackup() {
  const json = store.exportJson();
  const filename = `styrkelogg-${todayIso()}.json`;
  const file = new File([json], filename, { type: "application/json" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Styrkelogg sikkerhetskopi" });
      toast("Sikkerhetskopi delt");
    } catch (err) {
      if (err.name !== "AbortError") toast("Kunne ikke dele: " + err.message);
    }
    return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Sikkerhetskopi lastet ned");
}

async function importBackup(file) {
  if (!file) return;
  if (!confirm("Dette erstatter ALLE økter og program i appen med innholdet i filen. Fortsette?")) return;
  try {
    const result = store.importJson(await file.text());
    renderAll();
    toast(`Lest inn ${result.sessions} økter og ${result.programs} program`);
  } catch (err) {
    toast(err.message);
  }
}

// ---- Oppstart ----------------------------------------------------------

function renderAll() {
  renderSessions();
  renderPrograms();
  if (!$("#view-progress").hidden) renderProgress();
}

function init() {
  for (const t of TABS) $(`#tab-${t}`).addEventListener("click", () => switchTab(t));
  $("#btn-add-session").addEventListener("click", () => openSessionForm(null));
  $("#btn-add-program").addEventListener("click", () => openProgramForm(null));
  $("#session-list").addEventListener("click", (e) => {
    const card = e.target.closest("[data-id]");
    if (card) openSessionForm(Number(card.dataset.id));
  });
  $("#program-list").addEventListener("click", (e) => {
    const start = e.target.closest("[data-start]");
    const edit = e.target.closest("[data-edit]");
    if (start) startProgram(Number(start.dataset.start));
    if (edit) openProgramForm(Number(edit.dataset.edit));
  });
  $("#period").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-period]");
    if (!btn) return;
    state.period = Number(btn.dataset.period);
    $("#period").querySelectorAll("button").forEach((x) => x.classList.toggle("active", x === btn));
    renderProgress();
  });
  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (!$("#view-progress").hidden) renderProgress(); }, 150);
  });
  $("#modal-save").addEventListener("click", onSave);
  $("#modal-cancel").addEventListener("click", closeModal);
  $("#modal-delete").addEventListener("click", onDelete);
  $("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeModal(); });

  $("#t-pause").addEventListener("click", togglePause);
  $("#t-skip").addEventListener("click", () => state.run && goTo(state.run.idx + 1));
  $("#t-prev").addEventListener("click", () => state.run && goTo(state.run.idx - 1));
  $("#t-done").addEventListener("click", () => state.run && goTo(state.run.idx + 1));
  $("#t-stop").addEventListener("click", stopRun);

  $("#btn-export").addEventListener("click", exportBackup);
  $("#btn-import").addEventListener("click", () => $("#import-file").click());
  $("#import-file").addEventListener("change", (e) => {
    importBackup(e.target.files[0]);
    e.target.value = "";
  });

  renderAll();

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}

init();
