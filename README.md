# Styrkelogg

En enkel app for styrketrening hjemme, laget for iPhone.

Det er en **web-app** (PWA): den åpnes i Safari, kan legges på hjemskjermen med
eget ikon, virker uten nett, og lagrer alle data bare på selve telefonen.

## Hva appen gjør

- **Økter:** logg dato, tid (minutter), hva du trente, en vurdering fra 1 til 10 av
  hvordan økta var, og en kommentar. Trykk på en økt for å endre eller slette den.
  Øverst ser du antall økter og minutter denne uka, denne måneden og totalt.
- **Utvikling:** grafer over antall økter og snittvurderingen per uke (siste 3 mnd)
  eller per måned (6 / 12 mnd). Trykk på en søyle eller et punkt for detaljer, eller
  åpne «Vis som tabell».
- **Intervaller:** lag program med øvelser (repetisjoner eller tid), pause etter hver
  øvelse, antall runder og pause mellom runder. **▶ Start** kjører en timer med nedtelling,
  pip de siste 3 sekundene og farge for jobb/pause. På repetisjonsøvelser trykker du
  «Ferdig». Når programmet er ferdig, kan du lagre økta med tiden ferdig utfylt.
- **Backup:** lag en sikkerhetskopi (`.json`) og lagre den i Filer / iCloud Drive,
  og les den inn igjen senere, også på en ny telefon.

> Pip-lyden følger ringe-/lydløsbryteren på iPhone. Skjermen holdes påslått
> mens timeren går (der telefonen støtter det).

## Slik får du appen på iPhonen

1. På github.com: **Settings → Pages**. Velg **Deploy from a branch**, branch **`main`**
   og mappen **`/docs`**, og trykk **Save**.
2. Etter et par minutter står adressen øverst på samme side
   (typisk `https://<brukernavn>.github.io/Styrkelogg/`).
3. Åpne adressen i **Safari** → **Del** → **Legg til på Hjem-skjerm**.

> Merk: GitHub Pages fra et **privat** repo krever et betalt GitHub-abonnement.
> Med gratis konto må repoet være offentlig for at Pages skal virke.

## Prøve appen på PC-en

```bash
cd docs
python3 -m http.server 8000
```

Åpne <http://localhost:8000>.

## Automatiske tester

```bash
node --test tests/*.test.js
```

Testene sjekker datalaget og intervalltimeren, og kjøres også automatisk på
GitHub ved hver endring (`.github/workflows/test.yml`).

## Hvordan appen er bygd

```
docs/                    ← alt som publiseres (GitHub Pages bruker denne mappen)
├── index.html           ← oppsettet av skjermen
├── styles.css           ← utseende
├── store.js             ← datalaget: lagrer og henter data i telefonens localStorage
├── app.js               ← det som skjer når du trykker på ting
├── sw.js                ← service worker: gjør at appen virker uten nett
├── manifest.webmanifest ← navn, ikon og farger på hjemskjermen
└── icons/               ← app-ikoner
tests/styrke.test.js     ← automatiske tester
```

**Når du endrer en fil i `docs/`:** øk versjonsnummeret i `CACHE_NAME`
øverst i `sw.js`, så henter telefonen den nye versjonen.

## Historikk

Appen ble først laget i mappen `docs/styrke/` i repoet `Sykkellogg`, og flyttet
hit uendret i desember 2026.
