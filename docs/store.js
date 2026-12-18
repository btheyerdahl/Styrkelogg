// store.js — datalaget i Styrkelogg.
//
// Alt lagres på selve telefonen (i nettleserens «localStorage») som én
// JSON-tekst under nøkkelen STORAGE_KEY. Ingen server trengs.
//
// Filen virker både i nettleseren (som `window.Store`) og i Node.js
// (der testene i tests/ bruker den via require).

(function (root) {
  "use strict";

  const STORAGE_KEY = "styrkelogg.v1";
  const DATA_VERSION = 1;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const SECONDS_PER_REP = 3; // brukes bare til å anslå hvor lang en økt blir

  class ValidationError extends Error {}

  function examplePrograms() {
    return [
      {
        id: 1,
        name: "Helkropp (eksempel)",
        rounds: 3,
        round_rest: 60,
        exercises: [
          { name: "Knebøy", mode: "reps", value: 15, rest: 30 },
          { name: "Armhevinger", mode: "reps", value: 10, rest: 30 },
          { name: "Utfall", mode: "reps", value: 12, rest: 30 },
          { name: "Planke", mode: "tid", value: 40, rest: 20 },
        ],
      },
      {
        id: 2,
        name: "Tabata 4 min",
        rounds: 8,
        round_rest: 10,
        exercises: [{ name: "Burpees", mode: "tid", value: 20, rest: 10 }],
      },
    ];
  }

  function emptyData() {
    return { version: DATA_VERSION, nextId: 3, sessions: [], programs: examplePrograms() };
  }

  // ---- Validering -------------------------------------------------------

  function cleanStr(value, field, { required = true, maxLen = 200 } = {}) {
    if (value === undefined || value === null || (typeof value === "string" && !value.trim())) {
      if (required) throw new ValidationError(`${field} er påkrevd`);
      return "";
    }
    if (typeof value !== "string") throw new ValidationError(`${field} må være tekst`);
    const v = value.trim();
    if (v.length > maxLen) throw new ValidationError(`${field} er for lang (maks ${maxLen} tegn)`);
    return v;
  }

  function cleanInt(value, field, min, max) {
    const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    if (typeof n !== "number" || !Number.isFinite(n) || !Number.isInteger(n)) {
      throw new ValidationError(`${field} må være et helt tall`);
    }
    if (n < min || n > max) throw new ValidationError(`${field} må være mellom ${min} og ${max}`);
    return n;
  }

  function cleanDate(value) {
    if (typeof value !== "string" || !DATE_RE.test(value)) {
      throw new ValidationError("dato må være på formatet ÅÅÅÅ-MM-DD");
    }
    const [y, m, d] = value.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
      throw new ValidationError("dato er ikke en gyldig kalenderdato");
    }
    return value;
  }

  function cleanSession(input) {
    return {
      date: cleanDate(input.date),
      minutes: cleanInt(input.minutes, "Tid (minutter)", 1, 600),
      program: cleanStr(input.program, "Øvelser/program", { required: false, maxLen: 80 }),
      comment: cleanStr(input.comment, "Kommentar", { required: false, maxLen: 2000 }),
      rating: cleanRating(input.rating),
    };
  }

  // Vurdering av økta, 1–10. Valgfri: tom gir null.
  function cleanRating(value) {
    if (value === undefined || value === null || value === "") return null;
    return cleanInt(value, "Vurdering", 1, 10);
  }

  // Tid til en øvelse: tall (sekunder) eller tekst som "45", "1:00" eller "1:30".
  function parseDuration(value) {
    if (typeof value === "number") return value;
    const v = String(value ?? "").trim();
    const m = /^(\d+):([0-5]?\d)$/.exec(v);
    if (m) return Number(m[1]) * 60 + Number(m[2]);
    return v === "" ? NaN : Number(v);
  }

  // Viser sekunder som "45 s", "1 min" eller "1 min 30 s".
  function fmtDuration(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    if (!m) return `${s} s`;
    return s ? `${m} min ${s} s` : `${m} min`;
  }

  function cleanExercise(input, i) {
    const label = `Øvelse ${i + 1}`;
    const mode = input.mode === "tid" ? "tid" : input.mode === "reps" ? "reps" : null;
    if (!mode) throw new ValidationError(`${label}: velg repetisjoner eller tid`);
    return {
      name: cleanStr(input.name, `${label}: navn`, { maxLen: 100 }),
      mode,
      value:
        mode === "tid"
          ? cleanInt(parseDuration(input.value), `${label}: tid (sekunder)`, 1, 3600)
          : cleanInt(input.value, `${label}: repetisjoner`, 1, 1000),
      rest: cleanInt(input.rest ?? 0, `${label}: pause`, 0, 3600),
    };
  }

  function cleanProgram(input) {
    if (!Array.isArray(input.exercises) || input.exercises.length === 0) {
      throw new ValidationError("Legg til minst én øvelse");
    }
    if (input.exercises.length > 40) throw new ValidationError("Maks 40 øvelser");
    return {
      name: cleanStr(input.name, "Navn", { maxLen: 60 }),
      rounds: cleanInt(input.rounds, "Runder", 1, 50),
      round_rest: cleanInt(input.round_rest ?? 0, "Pause mellom runder", 0, 3600),
      exercises: input.exercises.map(cleanExercise),
    };
  }

  // ---- Intervalltimeren -------------------------------------------------

  // Gjør et program om til en liste med steg som timeren går gjennom:
  //   { kind: "work", name, mode, value, round, rounds }
  //   { kind: "rest", seconds, round, rounds, next }   (next = neste øvelse)
  // Siste øvelse i en runde får «pause mellom runder» (om satt) i stedet for
  // sin vanlige pause. Etter aller siste øvelse er det ingen pause.
  function buildSteps(program) {
    const steps = [];
    const ex = program.exercises;
    for (let r = 1; r <= program.rounds; r++) {
      ex.forEach((e, i) => {
        steps.push({ kind: "work", name: e.name, mode: e.mode, value: e.value, round: r, rounds: program.rounds });
        const lastInRound = i === ex.length - 1;
        const lastOfAll = lastInRound && r === program.rounds;
        if (lastOfAll) return;
        const seconds = lastInRound && program.round_rest > 0 ? program.round_rest : e.rest;
        if (seconds > 0) {
          const next = lastInRound ? ex[0] : ex[i + 1];
          steps.push({
            kind: "rest",
            seconds,
            round: r,
            rounds: program.rounds,
            between_rounds: lastInRound,
            next: { name: next.name, mode: next.mode, value: next.value },
          });
        }
      });
    }
    return steps;
  }

  // Anslått varighet i sekunder (repetisjoner regnes som 3 sekunder hver).
  function estimateSeconds(program) {
    return buildSteps(program).reduce((sum, s) => {
      if (s.kind === "rest") return sum + s.seconds;
      return sum + (s.mode === "tid" ? s.value : s.value * SECONDS_PER_REP);
    }, 0);
  }

  // ---- Statistikk -------------------------------------------------------

  function mondayOf(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const dow = (dt.getUTCDay() + 6) % 7; // mandag = 0
    dt.setUTCDate(dt.getUTCDate() - dow);
    return dt.toISOString().slice(0, 10);
  }

  function stats(sessions, todayIso) {
    const week = mondayOf(todayIso);
    const month = todayIso.slice(0, 7);
    const s = { total: 0, total_minutes: 0, week: 0, week_minutes: 0, month: 0, month_minutes: 0 };
    for (const x of sessions) {
      s.total++;
      s.total_minutes += x.minutes;
      if (x.date.slice(0, 7) === month && x.date <= todayIso) {
        s.month++;
        s.month_minutes += x.minutes;
      }
      if (x.date >= week && x.date <= todayIso) {
        s.week++;
        s.week_minutes += x.minutes;
      }
    }
    return s;
  }

  // ---- Utvikling over tid -----------------------------------------------

  function addDays(iso, n) {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return dt.toISOString().slice(0, 10);
  }

  // ISO-ukenummer (uke 1 er uka med årets første torsdag).
  function isoWeek(iso) {
    const thursday = addDays(mondayOf(iso), 3);
    const jan1 = thursday.slice(0, 4) + "-01-01";
    const days = (Date.parse(thursday) - Date.parse(jan1)) / 86400000;
    return Math.floor(days / 7) + 1;
  }

  const MONTH_SHORT = ["jan", "feb", "mar", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "des"];

  // Deler øktene inn i de siste `count` ukene eller månedene (eldst først),
  // med antall økter, minutter og snittvurdering for hver periode.
  function buckets(sessions, todayIso, unit, count) {
    const out = [];
    if (unit === "week") {
      const thisMonday = mondayOf(todayIso);
      for (let i = count - 1; i >= 0; i--) {
        const start = addDays(thisMonday, -7 * i);
        out.push({ start, end: addDays(start, 6), label: `Uke ${isoWeek(start)}`, short: String(isoWeek(start)) });
      }
    } else {
      let y = Number(todayIso.slice(0, 4));
      let m = Number(todayIso.slice(5, 7)) - (count - 1);
      while (m < 1) { m += 12; y--; }
      for (let i = 0; i < count; i++) {
        const mm = String(m).padStart(2, "0");
        const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
        out.push({ start: `${y}-${mm}-01`, end: `${y}-${mm}-${last}`, label: `${MONTH_SHORT[m - 1]} ${y}`, short: MONTH_SHORT[m - 1] });
        if (++m > 12) { m = 1; y++; }
      }
    }
    for (const b of out) {
      const inside = sessions.filter((s) => s.date >= b.start && s.date <= b.end && s.date <= todayIso);
      const rated = inside.filter((s) => s.rating != null);
      b.count = inside.length;
      b.minutes = inside.reduce((n, s) => n + s.minutes, 0);
      b.rated = rated.length;
      b.rating = rated.length ? rated.reduce((n, s) => n + s.rating, 0) / rated.length : null;
    }
    return out;
  }

  // Snittvurdering for økter fra og med `fromIso` til og med `toIso` (null om ingen).
  function avgRating(sessions, fromIso, toIso) {
    const r = sessions.filter((s) => s.rating != null && s.date >= fromIso && s.date <= toIso);
    return r.length ? r.reduce((n, s) => n + s.rating, 0) / r.length : null;
  }

  function byNewest(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return b.id - a.id;
  }

  // ---- Lageret ----------------------------------------------------------

  function createStore(storage) {
    function load() {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return emptyData();
      try {
        return normalize(JSON.parse(raw));
      } catch {
        return emptyData();
      }
    }

    function save(data) {
      storage.setItem(STORAGE_KEY, JSON.stringify(data));
    }

    function mutate(fn) {
      const data = load();
      const result = fn(data);
      save(data);
      return result;
    }

    function find(list, id, what) {
      const item = list.find((x) => x.id === Number(id));
      if (!item) throw new ValidationError(`${what} finnes ikke`);
      return item;
    }

    return {
      listSessions() {
        return load().sessions.slice().sort(byNewest);
      },
      addSession(input) {
        const clean = cleanSession(input);
        return mutate((data) => {
          const s = { id: data.nextId++, ...clean };
          data.sessions.push(s);
          return s;
        });
      },
      updateSession(id, input) {
        const clean = cleanSession(input);
        return mutate((data) => Object.assign(find(data.sessions, id, "Økten"), clean));
      },
      deleteSession(id) {
        mutate((data) => {
          find(data.sessions, id, "Økten");
          data.sessions = data.sessions.filter((s) => s.id !== Number(id));
        });
      },
      stats(todayIso) {
        return stats(load().sessions, todayIso);
      },
      buckets(todayIso, unit, count) {
        return buckets(load().sessions, todayIso, unit, count);
      },
      avgRating(fromIso, toIso) {
        return avgRating(load().sessions, fromIso, toIso);
      },

      listPrograms() {
        return load().programs.slice().sort((a, b) => a.name.localeCompare(b.name, "nb"));
      },
      getProgram(id) {
        return find(load().programs, id, "Programmet");
      },
      addProgram(input) {
        const clean = cleanProgram(input);
        return mutate((data) => {
          const p = { id: data.nextId++, ...clean };
          data.programs.push(p);
          return p;
        });
      },
      updateProgram(id, input) {
        const clean = cleanProgram(input);
        return mutate((data) => Object.assign(find(data.programs, id, "Programmet"), clean));
      },
      deleteProgram(id) {
        mutate((data) => {
          find(data.programs, id, "Programmet");
          data.programs = data.programs.filter((p) => p.id !== Number(id));
        });
      },

      exportJson() {
        const exported_at = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
        return JSON.stringify({ app: "styrkelogg", exported_at, ...load() }, null, 2);
      },
      importJson(text) {
        let raw;
        try {
          raw = JSON.parse(text);
        } catch {
          throw new ValidationError("Filen er ikke gyldig JSON");
        }
        if (!raw || raw.app !== "styrkelogg") {
          throw new ValidationError("Dette er ikke en sikkerhetskopi fra Styrkelogg");
        }
        const data = normalize(raw);
        save(data);
        return { sessions: data.sessions.length, programs: data.programs.length };
      },
    };
  }

  // Sjekker og rydder data som leses inn (fra lageret eller en sikkerhetskopi).
  function normalize(raw) {
    if (!raw || typeof raw !== "object") throw new ValidationError("Ugyldige data");
    const sessions = [];
    const programs = [];
    let maxId = 0;
    for (const s of Array.isArray(raw.sessions) ? raw.sessions : []) {
      const id = Number(s && s.id);
      if (!Number.isInteger(id) || id < 1) throw new ValidationError("Ugyldig økt i dataene");
      sessions.push({ id, ...cleanSession(s) });
      maxId = Math.max(maxId, id);
    }
    for (const p of Array.isArray(raw.programs) ? raw.programs : []) {
      const id = Number(p && p.id);
      if (!Number.isInteger(id) || id < 1) throw new ValidationError("Ugyldig program i dataene");
      programs.push({ id, ...cleanProgram(p) });
      maxId = Math.max(maxId, id);
    }
    const nextId = Math.max(Number(raw.nextId) || 1, maxId + 1);
    return { version: DATA_VERSION, nextId, sessions, programs };
  }

  const api = { createStore, parseDuration, fmtDuration, buildSteps, estimateSeconds, stats, mondayOf, addDays, isoWeek, buckets, avgRating, ValidationError, STORAGE_KEY };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.Store = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
