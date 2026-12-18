// Tester for datalaget og intervalltimeren i Styrkelogg. Kjør med:  node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const { createStore, buildSteps, estimateSeconds, ValidationError, STORAGE_KEY } = require("../docs/store.js");

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

function setup() {
  const storage = memoryStorage();
  return { storage, store: createStore(storage) };
}

test("nytt lager har ingen økter, men to eksempelprogram", () => {
  const { store } = setup();
  assert.deepEqual(store.listSessions(), []);
  assert.equal(store.listPrograms().length, 2);
});

test("legge til, endre, slette og sortere økter", () => {
  const { store } = setup();
  const a = store.addSession({ date: "2026-12-01", minutes: 30, program: "Helkropp", comment: "Tungt i dag" });
  store.addSession({ date: "2026-12-10", minutes: "25", comment: "" });
  assert.deepEqual(store.listSessions().map((s) => s.date), ["2026-12-10", "2026-12-01"]);
  assert.equal(store.listSessions()[0].minutes, 25);

  store.updateSession(a.id, { date: "2026-12-02", minutes: 35, comment: "Bedre enn ventet" });
  const upd = store.listSessions().find((s) => s.id === a.id);
  assert.equal(upd.comment, "Bedre enn ventet");
  assert.equal(upd.program, "");

  store.deleteSession(a.id);
  assert.equal(store.listSessions().length, 1);
  assert.throws(() => store.deleteSession(a.id), /finnes ikke/);
});

test("ugyldige økter avvises", () => {
  const { store } = setup();
  assert.throws(() => store.addSession({ date: "2026-02-30", minutes: 10 }), /kalenderdato/);
  assert.throws(() => store.addSession({ date: "14.12.2026", minutes: 10 }), /formatet/);
  assert.throws(() => store.addSession({ date: "2026-12-01", minutes: 0 }), ValidationError);
  assert.throws(() => store.addSession({ date: "2026-12-01", minutes: 2.5 }), /helt tall/);
  assert.throws(() => store.addSession({ date: "2026-12-01", minutes: "" }), /helt tall/);
});

test("statistikk for uke, måned og totalt", () => {
  const { store } = setup();
  store.addSession({ date: "2026-12-14", minutes: 30 }); // mandag
  store.addSession({ date: "2026-12-13", minutes: 20 }); // søndag uka før
  store.addSession({ date: "2026-11-30", minutes: 40 }); // forrige måned
  const s = store.stats("2026-12-16");
  assert.equal(s.total, 3);
  assert.equal(s.total_minutes, 90);
  assert.equal(s.week, 1);
  assert.equal(s.week_minutes, 30);
  assert.equal(s.month, 2);
  assert.equal(s.month_minutes, 50);
});

test("program: legge til, validere og endre", () => {
  const { store } = setup();
  const p = store.addProgram({
    name: "Bein",
    rounds: "2",
    round_rest: 90,
    exercises: [{ name: "Knebøy", mode: "reps", value: "12", rest: "45" }],
  });
  assert.equal(store.getProgram(p.id).exercises[0].value, 12);
  assert.throws(() => store.addProgram({ name: "Tom", rounds: 1, exercises: [] }), /minst én/);
  assert.throws(
    () => store.addProgram({ name: "X", rounds: 1, exercises: [{ name: "", mode: "tid", value: 10 }] }),
    /Øvelse 1: navn/
  );
  store.updateProgram(p.id, { ...p, rounds: 4 });
  assert.equal(store.getProgram(p.id).rounds, 4);
  store.deleteProgram(p.id);
  assert.throws(() => store.getProgram(p.id), /finnes ikke/);
});

test("intervalltimeren: steg, pauser og pause mellom runder", () => {
  const program = {
    rounds: 2,
    round_rest: 60,
    exercises: [
      { name: "A", mode: "reps", value: 10, rest: 30 },
      { name: "B", mode: "tid", value: 40, rest: 20 },
    ],
  };
  const steps = buildSteps(program);
  assert.deepEqual(
    steps.map((s) => (s.kind === "work" ? s.name : `pause ${s.seconds}`)),
    ["A", "pause 30", "B", "pause 60", "A", "pause 30", "B"]
  );
  assert.equal(steps[3].between_rounds, true);
  assert.equal(steps[3].next.name, "A");
  assert.equal(estimateSeconds(program), 30 + 30 + 40 + 60 + 30 + 30 + 40);
});

test("uten pause mellom runder brukes øvelsens egen pause, og 0 gir ingen pause", () => {
  const steps = buildSteps({ rounds: 2, round_rest: 0, exercises: [{ name: "A", mode: "tid", value: 20, rest: 0 }] });
  assert.deepEqual(steps.map((s) => s.kind), ["work", "work"]);
  const steps2 = buildSteps({ rounds: 2, round_rest: 0, exercises: [{ name: "A", mode: "tid", value: 20, rest: 10 }] });
  assert.deepEqual(steps2.map((s) => s.kind), ["work", "rest", "work"]);
});

test("data overlever omstart, og sikkerhetskopi kan leses inn igjen", () => {
  const { storage, store } = setup();
  store.addSession({ date: "2026-12-01", minutes: 30, comment: "Hei" });
  assert.equal(createStore(storage).listSessions().length, 1);

  const json = store.exportJson();
  const other = createStore(memoryStorage());
  assert.deepEqual(other.importJson(json), { sessions: 1, programs: 2 });
  assert.equal(other.listSessions()[0].comment, "Hei");
  // nye id-er kolliderer ikke med de innleste
  const s = other.addSession({ date: "2026-12-02", minutes: 10 });
  assert.equal(new Set(other.listSessions().map((x) => x.id)).size, 2);
  assert.ok(s.id > 2);

  assert.throws(() => other.importJson("{}"), /ikke en sikkerhetskopi/);
  assert.throws(() => other.importJson("tull"), /JSON/);
  assert.notEqual(STORAGE_KEY, "sykkellogg.v1");
});

test("vurdering 1–10 er valgfri og valideres", () => {
  const { store } = setup();
  const a = store.addSession({ date: "2026-12-01", minutes: 30, rating: "8" });
  const b = store.addSession({ date: "2026-12-02", minutes: 30, rating: "" });
  assert.equal(store.listSessions().find((s) => s.id === a.id).rating, 8);
  assert.equal(store.listSessions().find((s) => s.id === b.id).rating, null);
  assert.throws(() => store.addSession({ date: "2026-12-01", minutes: 30, rating: 11 }), /Vurdering/);
  assert.throws(() => store.addSession({ date: "2026-12-01", minutes: 30, rating: 0 }), /Vurdering/);
  assert.throws(() => store.addSession({ date: "2026-12-01", minutes: 30, rating: 7.5 }), /Vurdering/);
});

test("gamle data uten vurdering kan fortsatt leses inn", () => {
  const { store } = setup();
  const old = { app: "styrkelogg", nextId: 2, programs: [], sessions: [{ id: 1, date: "2026-12-01", minutes: 20, program: "", comment: "" }] };
  store.importJson(JSON.stringify(old));
  assert.equal(store.listSessions()[0].rating, null);
});

test("ukenummer og utvikling per uke", () => {
  const { isoWeek } = require("../docs/store.js");
  assert.equal(isoWeek("2026-12-14"), 51);
  assert.equal(isoWeek("2027-01-01"), 53); // 2026 har 53 uker
  assert.equal(isoWeek("2026-01-01"), 1);

  const { store } = setup();
  store.addSession({ date: "2026-12-14", minutes: 30, rating: 6 });
  store.addSession({ date: "2026-12-16", minutes: 20, rating: 9 });
  store.addSession({ date: "2026-12-16", minutes: 20 }); // uten vurdering
  store.addSession({ date: "2026-12-08", minutes: 40, rating: 5 });
  store.addSession({ date: "2026-12-20", minutes: 40, rating: 1 }); // i framtida: telles ikke
  const w = store.buckets("2026-12-16", "week", 3);
  assert.deepEqual(w.map((b) => b.label), ["Uke 49", "Uke 50", "Uke 51"]);
  assert.deepEqual(w.map((b) => b.count), [0, 1, 3]);
  assert.equal(w[0].rating, null);
  assert.equal(w[2].rating, 7.5);
  assert.equal(w[2].rated, 2);
  assert.equal(w[2].minutes, 70);
});

test("utvikling per måned over årsskiftet", () => {
  const { store } = setup();
  store.addSession({ date: "2026-11-30", minutes: 30, rating: 4 });
  store.addSession({ date: "2027-01-02", minutes: 30, rating: 8 });
  const m = store.buckets("2027-01-15", "month", 4);
  assert.deepEqual(m.map((b) => b.start), ["2026-10-01", "2026-11-01", "2026-12-01", "2027-01-01"]);
  assert.deepEqual(m.map((b) => b.count), [0, 1, 0, 1]);
  assert.equal(m[1].end, "2026-11-30");
  assert.equal(store.avgRating("2026-11-01", "2027-01-15"), 6);
});

test("tid på øvelser kan skrives som sekunder eller min:sek", () => {
  const { parseDuration, fmtDuration } = require("../docs/store.js");
  assert.equal(parseDuration("45"), 45);
  assert.equal(parseDuration("1:00"), 60);
  assert.equal(parseDuration("1:30"), 90);
  assert.equal(parseDuration(75), 75);
  assert.ok(Number.isNaN(parseDuration("")));
  assert.equal(fmtDuration(45), "45 s");
  assert.equal(fmtDuration(60), "1 min");
  assert.equal(fmtDuration(90), "1 min 30 s");

  const { store } = setup();
  const p = store.addProgram({ name: "Push", rounds: 1, exercises: [
    { name: "Push-ups", mode: "reps", value: 15, rest: 30 },
    { name: "Push-ups", mode: "tid", value: "1:00", rest: 0 },
  ] });
  assert.equal(store.getProgram(p.id).exercises[1].value, 60);
});

test("øvelsesregisteret: Løft og NHS, bare hjemmeutstyr, gyldige øvelser", () => {
  const Exercises = require("../docs/exercises.js");
  assert.deepEqual(Object.keys(Exercises.sources).sort(), ["loft", "nhs"]);
  const all = Exercises.categories.flatMap((c) => c.exercises);
  assert.ok(all.length > 300, `bare ${all.length} øvelser`);
  assert.ok(all.filter((e) => e.src === "nhs").length === 20);
  for (const c of Exercises.categories) {
    assert.ok(c.key && c.label && c.exercises.length > 0, c.key);
    for (const e of c.exercises) {
      const ok = e.src === "nhs"
        ? /^https:\/\/www\.nhs\.uk\/live-well\/exercise\//.test(e.url)
        : /^https:\/\/loftapp\.no\/styrkeovelser\/[a-z0-9-]+$/.test(e.url);
      assert.ok(ok, `${e.name}: ${e.url}`);
      assert.ok(e.equipment.length && e.equipment.every((x) => Exercises.equipment.includes(x)), e.name);
      assert.ok(e.steps ? e.steps.length > 0 : e.how, e.name);
      assert.ok(!/tøyning|stretch/i.test(e.name), `tøyning: ${e.name}`);
    }
    // Alle øvelsene i kategorien skal kunne lagres som et program.
    const { store } = setup();
    store.addProgram({ name: c.label, rounds: 1, exercises: c.exercises.slice(0, 40).map((e) => ({ ...e, rest: 30 })) });
  }
  // Mange varianter av situps/crunch.
  assert.ok(all.filter((e) => /sit-?up|crunch/i.test(e.name)).length >= 15);
});
