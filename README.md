# Bilancio

App (PWA) per controllare il bilancio mensile, **da stipendio a stipendio**: entrate, uscite, buoni pasto e analisi dettagliate. Funziona offline, si installa sulla schermata Home del telefono e salva i dati **solo sul dispositivo**, senza account.

## Funzioni

- **Saldo del periodo** aggiornato subito, con quanto puoi spendere al giorno fino al prossimo stipendio.
- **IN / OUT**: aggiungi entrate e uscite con importo, categoria, data e nota. Ogni movimento si può modificare o eliminare.
- **Stipendio**, in due modalità a scelta:
  - *Lo inserisco io quando arriva* (predefinita): con il pulsante "💼 È arrivato lo stipendio?" scegli il giorno di arrivo dal calendario e l'importo (viene proposto l'ultimo). Il nuovo periodo inizia quel giorno e il precedente si chiude il giorno prima. La fine del periodo in corso è stimata a un mese e, se lo stipendio tarda, l'app lo segnala. Se registri una data sbagliata puoi correggerla, oppure eliminare lo stipendio e annullare il nuovo periodo.
  - *Giorno fisso, in automatico*: lo stipendio viene aggiunto da solo ogni mese, modificabile di volta in volta, con eventuali mensilità extra (tredicesima, quattordicesima).
- **Buoni pasto**:
  - contatore separato dal saldo in euro;
  - spese pagate in tutto o in parte con i buoni;
  - numero fisso, da confermare o variabile ogni mese;
  - buoni avanzati riportati al mese dopo (facoltativo);
  - correzione manuale del residuo.
- **Servizi pluri-mensili**: una spesa (es. assicurazione 600 € l'anno) si può dividere su N mesi: la prima rata subito, poi una a ogni nuovo periodo.
- **Categorie personalizzabili**: nome, emoji, colore e budget mensile facoltativo, con avvisi all'80% e al 100%.
- **Analisi**, per periodo singolo oppure 3, 6, 12 mesi o tutto lo storico:
  - entrate, uscite, risparmio netto e tasso di risparmio;
  - uscite per categoria (grafico a ciambella e classifica, con il dettaglio di ogni categoria);
  - entrate per tipo;
  - andamento del saldo rispetto al ritmo ideale;
  - confronto tra periodi;
  - budget;
  - variazioni rispetto alla tua media;
  - spese per giorno della settimana;
  - statistiche (spesa media giornaliera, spesa più alta, giorno più costoso, previsione a fine periodo);
  - riepilogo dei buoni pasto;
  - elenco dei servizi divisi su più mesi.
- **Impostazioni per ogni utente**: nome, valuta, stipendio, giorno di accredito, buoni pasto, riporto dell'avanzo, categorie.
- **Backup**: esporta e ripristina i dati con un file JSON, oppure esporta i movimenti in CSV (Excel / Fogli Google).

## Struttura

```
index.html             pagina dell'app
css/style.css          stile (tema scuro, verde e beige)
js/app.js              logica, dati e schermate
js/charts.js           grafici SVG (nessuna libreria esterna)
sw.js                  service worker (funzionamento offline)
manifest.webmanifest   dati per l'installazione come app
icons/                 icone
```

Non serve nessuna compilazione: sono file statici.

## Provarla sul computer

```bash
python3 -m http.server 8000
# poi apri http://localhost:8000
```

## Metterla online e installarla sul telefono

L'app deve essere servita in **HTTPS** per poter essere installata. Basta un qualsiasi hosting di file statici gratuito, per esempio:

- **Netlify**: trascina la cartella del progetto su https://app.netlify.com/drop.
- **Cloudflare Pages** o **Vercel**: collega il repository GitHub (funziona anche se è privato).
- **GitHub Pages**: Settings → Pages → scegli il branch. Con un account gratuito richiede che il repository sia pubblico.

Poi, dal telefono:

- **iPhone (Safari)**: apri il link → pulsante Condividi → "Aggiungi alla schermata Home".
- **Android (Chrome)**: apri il link → menu ⋮ → "Installa app" / "Aggiungi a schermata Home".

Ogni persona che apre il link ha il proprio bilancio, separato e salvato solo sul proprio telefono.

## Aggiornamenti

Quando modifichi i file, cambia il nome della cache in `sw.js` (es. `bilancio-v2`): così i telefoni scaricano la nuova versione.
