// exercises.js — øvelsesregisteret i Styrkelogg.
//
// Kilde: NHS (National Health Service, Storbritannias nasjonale helsetjeneste),
// sidene under https://www.nhs.uk/live-well/exercise/ (hentet desember 2026).
// Hver øvelse har NHS sitt engelske navn, lenke til siden den står på, en kort
// norsk oppsummering av NHS sin beskrivelse, og mengden NHS anbefaler.
// Der NHS ikke oppgir mengde for selve øvelsen, brukes NHS sitt generelle råd
// om 8–12 repetisjoner per sett (fra «How to improve your strength and flexibility»).
//
// Vil du legge til en øvelse, følg samme mønster: name, name_en, url, mode
// ("reps" eller "tid"), value (repetisjoner eller sekunder) og how.

(function (root) {
  "use strict";

  const NHS = "https://www.nhs.uk/live-well/exercise/";
  const STRENGTH = NHS + "strength-exercises/";
  const BALANCE = NHS + "balance-exercises/";
  const SITTING = NHS + "sitting-exercises/";
  const KNEE = NHS + "knee-exercises-for-runners/";
  const FLEX_PLAN = NHS + "strength-and-flex-exercise-plan-how-to-videos/";
  const GENERAL = NHS + "how-to-improve-strength-flexibility/";

  const Exercises = {
    source: {
      name: "NHS – Exercise (nhs.uk)",
      short: "nhs.uk",
      url: NHS,
      note: "Øvelsene er hentet fra NHS sine treningssider. Norske navn og oppsummeringer er oversatt. Mengden er NHS sin anbefaling, og du kan endre den.",
    },
    categories: [
      {
        key: "bein",
        label: "Bein og sete",
        description: "Lår, legger og setemuskler",
        exercises: [
          {
            name: "Knebøy", name_en: "Squats", url: KNEE, mode: "reps", value: 10,
            how: "Føttene i skulderbredde. Senk deg som om du skal sette deg, maks til 90° i knærne. Rett rygg, knærne ikke forbi tærne. NHS: 8–12 reps per sett.",
          },
          {
            name: "Utfall", name_en: "Lunges", url: KNEE, mode: "reps", value: 5,
            how: "Stå med ett bein foran og ett bak. Bøy knærne til fremste bein er nesten i 90°, press opp igjen. NHS: 3 sett à 5 reps per bein.",
          },
          {
            name: "Veggknebøy", name_en: "Wall squats", url: KNEE, mode: "reps", value: 10,
            how: "Stå en fot fra veggen og skli ned langs veggen ved å bøye knærne. Spenn lår og sete på vei opp. NHS: 8–12 reps per sett.",
          },
          {
            name: "Minikneebøy", name_en: "Mini-squats", url: STRENGTH, mode: "reps", value: 5,
            how: "Hold i en stolrygg, føttene i hoftebredde. Bøy knærne så langt det er behagelig, rett rygg. Klem setet på vei opp. NHS: 5 reps.",
          },
          {
            name: "Reis deg fra stol", name_en: "Sit-to-stand", url: STRENGTH, mode: "reps", value: 5,
            how: "Sitt ytterst på stolen, len deg litt fram. Reis deg sakte med beina, ikke armene, og sett deg sakte ned igjen. NHS: 5 reps – jo saktere, jo bedre.",
          },
          {
            name: "Tåhev", name_en: "Calf raises", url: STRENGTH, mode: "reps", value: 5,
            how: "Hold i en stolrygg og løft begge hælene så høyt det er behagelig, rolig og kontrollert. Tyngre: uten støtte. NHS: 5 reps.",
          },
          {
            name: "Sidelengs beinløft", name_en: "Sideways leg lift", url: STRENGTH, mode: "reps", value: 5,
            how: "Hold i en stolrygg. Løft ett bein ut til siden med rett rygg og hofter, uten å lene deg. Bytt bein. NHS: 5 per bein.",
          },
          {
            name: "Beinløft bakover", name_en: "Leg extension", url: STRENGTH, mode: "reps", value: 5,
            how: "Hold i en stolrygg. Løft ett strakt bein bakover uten å svaie i ryggen, hold opptil 5 sekunder. NHS: 5 per bein.",
          },
        ],
      },
      {
        key: "overkropp",
        label: "Overkropp og mage",
        description: "Bryst, armer og mage",
        exercises: [
          {
            name: "Armhevinger", name_en: "Push-ups", url: GENERAL, mode: "reps", value: 10,
            how: "NHS nevner armhevinger som eksempel på muskelstyrkende trening. NHS: 8–12 reps per sett, 2–3 sett.",
          },
          {
            name: "Armhevinger mot vegg", name_en: "Wall press-up", url: STRENGTH, mode: "reps", value: 10,
            how: "Stå en armlengde fra veggen, hendene flatt i brysthøyde. Bøy armene med albuene inntil kroppen og rett rygg, og press tilbake. NHS: 3 sett à 5–10 reps.",
          },
          {
            name: "Stående armhevinger", name_en: "Standing press-up", url: FLEX_PLAN, mode: "reps", value: 10,
            how: "Armhevinger stående mot vegg, vist i NHS sin video i Strength and Flex-planen. NHS: 8–12 reps per sett.",
          },
          {
            name: "Bicepscurl", name_en: "Biceps curls", url: STRENGTH, mode: "reps", value: 5,
            how: "Hold lette vekter (vannflasker går fint), armene inntil kroppen. Bøy armene til vekten når skulderen, senk sakte. Kan gjøres sittende. NHS: 3 sett à 5 per arm.",
          },
          {
            name: "Situps", name_en: "Sit-ups", url: GENERAL, mode: "reps", value: 10,
            how: "NHS nevner situps som eksempel på muskelstyrkende trening. NHS: 8–12 reps per sett, 2–3 sett.",
          },
        ],
      },
      {
        key: "balanse",
        label: "Balanse",
        description: "Stabilitet og kontroll – ha en vegg eller stol i nærheten",
        exercises: [
          {
            name: "Opptrinn", name_en: "Step-up", url: BALANCE, mode: "reps", value: 5,
            how: "Bruk et trinn, gjerne med rekkverk eller vegg som støtte. Gå opp med ett bein, sett det andre ved siden av, gå ned igjen. Rolig og kontrollert. NHS: opptil 5 per bein.",
          },
          {
            name: "Stå på ett bein", name_en: "One-leg stand", url: BALANCE, mode: "tid", value: 10,
            how: "Stå vendt mot veggen med fingertuppene mot den. Løft ett bein med hoftene i vater og hold 5–10 sekunder. NHS: 3 på hver side.",
          },
          {
            name: "Sidelengs gange", name_en: "Sideways walking", url: BALANCE, mode: "reps", value: 10,
            how: "Føttene samlet, lett bøyde knær. Gå sidelengs rolig og kontrollert uten å senke hoftene. NHS: 10 steg hver vei.",
          },
          {
            name: "Kryssgange", name_en: "Simple grapevine", url: BALANCE, mode: "reps", value: 5,
            how: "Gå sidelengs ved å krysse den ene foten over den andre. Jo kortere steg, jo mer balansetrening. NHS: 5 kryss-steg hver vei.",
          },
          {
            name: "Hæl-til-tå-gange", name_en: "Heel-to-toe walk", url: BALANCE, mode: "reps", value: 5,
            how: "Sett hælen rett foran tærne på den andre foten, og fortsett. Se rett fram, bruk veggen ved behov. NHS: minst 5 steg.",
          },
        ],
      },
      {
        key: "sittende",
        label: "På stol (sittende)",
        description: "Skånsomme øvelser du gjør sittende",
        exercises: [
          {
            name: "Hoftemarsj", name_en: "Hip marching", url: SITTING, mode: "reps", value: 5,
            how: "Sitt oppreist uten å lene deg mot stolryggen og hold i sidene av stolen. Løft ett kne så høyt det er behagelig, sett foten ned kontrollert. NHS: 5 per bein.",
          },
          {
            name: "Lårspenn", name_en: "Thigh contraction", url: KNEE, mode: "reps", value: 10,
            how: "Sitt rett, strekk og løft ett bein og spenn lårmuskelen over kneet i 5 sekunder. NHS: 10 ganger à 5 sekunder per bein.",
          },
        ],
      },
    ],
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = Exercises;
  } else {
    root.Exercises = Exercises;
  }
})(typeof window !== "undefined" ? window : globalThis);
