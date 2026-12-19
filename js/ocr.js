// Kostenlose Foto-Erkennung direkt im Browser (keine KI, kein Server, keine Kosten).
// Liest Text auf Etiketten/Kartons (Tesseract) und bestimmt die Hauptfarbe des Fotos.

const BASIS = new URL('../vendor/ocr/', import.meta.url).href;

const HERSTELLER = [
  'Villeroy & Boch', 'Agrob Buchtal', 'Atlas Concorde', "Cotto d'Este", 'Ideal Standard', 'Farrow & Ball', 'Schöner Wohnen', 'Quick-Step',
  'Marazzi', 'Mirage', 'Florim', 'Ragno', 'Porcelanosa', 'Lasselsberger', 'Rako', 'Jasba', 'Steuler', 'Kermos', 'Cerdomus', 'Imola',
  'Haro', 'Parador', 'Egger', 'Kaindl', 'Meister', 'Pergo', 'Tarkett', 'Gerflor', 'Weitzer', 'Admonter', 'Scheucher', 'Wineo', 'Objectflor',
  'Alpina', 'Caparol', 'Brillux', 'Adler', 'Remmers', 'Osmo', 'Murexin', 'Synthesa', 'Capatect', 'Sto', 'Baumit', 'Knauf', 'Rigips',
  'Isover', 'Rockwool', 'Austrotherm', 'Weber', 'Mapei', 'Ardex', 'PCI', 'Kerakoll', 'Sopro', 'Schlüter',
  'Grohe', 'Hansgrohe', 'Geberit', 'Laufen', 'Duravit', 'Kaldewei', 'Keramag', 'Kludi', 'Hansa',
  'Osram', 'Philips', 'Busch-Jaeger', 'Gira', 'Jung', 'Hager', 'Schneider', 'Legrand',
  'Erfurt', 'Rasch', 'Marburg', 'A.S. Création', 'Internorm', 'Josko', 'Velux', 'Hörmann',
];

const KATEGORIE_WOERTER = [
  ['Fliesen & Naturstein', /fliese|feinsteinzeug|steingut|mosaik|naturstein|granit|marmor|porcelain|ceramic|keramik|gres|tile/i],
  ['Parkett & Laminat', /parkett|laminat|landhausdiele|diele|parquet|laminate/i],
  ['Vinyl & Teppich', /vinyl|designboden|lvt|spc|teppich|klick-?vinyl|pvc/i],
  ['Farben & Lacke', /farbe|lack|dispersion|lasur|grundierung|wandfarbe|acryl|paint|liter|\bltr\b/i],
  ['Tapeten', /tapete|vlies|raufaser|wallpaper/i],
  ['Holz & Platten', /osb|spanplatte|mdf|sperrholz|multiplex|leimholz|konstruktionsholz/i],
  ['Dämmung & Trockenbau', /dämm|daemm|mineralwolle|styropor|eps|xps|gipskarton|rigips|trockenbau|insulation/i],
  ['Sanitär', /armatur|waschtisch|wc|dusch|siphon|spülkasten|sanitär|mischbatterie/i],
  ['Elektro & Licht', /lampe|leuchte|led|steckdose|schalter|kabel|nym|watt|\b\d+\s?w\b/i],
  ['Fenster & Türen', /fenster|tür|zarge|türblatt|beschlag/i],
];

const KAT_WORT = {
  'Fliesen & Naturstein': 'Fliese', 'Parkett & Laminat': 'Parkett/Laminat', 'Vinyl & Teppich': 'Vinylboden', 'Farben & Lacke': 'Farbe',
  'Tapeten': 'Tapete', 'Holz & Platten': 'Platten', 'Dämmung & Trockenbau': 'Dämmung', 'Sanitär': 'Sanitär', 'Elektro & Licht': 'Elektro',
  'Fenster & Türen': 'Tür/Fenster', 'Sonstiges': 'Material',
};

const FARBEN = [
  ['weiß', [240, 240, 238]], ['cremeweiß', [238, 230, 214]], ['beige', [214, 198, 170]], ['sand', [196, 178, 145]],
  ['hellgrau', [190, 190, 190]], ['grau', [135, 137, 140]], ['anthrazit', [70, 72, 75]], ['schwarz', [28, 28, 30]],
  ['braun', [120, 82, 52]], ['eiche', [176, 132, 86]], ['terrakotta', [170, 92, 60]], ['rot', [180, 40, 40]],
  ['grün', [70, 120, 80]], ['blau', [60, 90, 150]], ['gelb', [220, 190, 60]],
];

let workerPromise = null;
async function holeWorker(fortschritt) {
  if (!workerPromise) {
    workerPromise = (async () => {
      const mod = await import(`${BASIS}tesseract.esm.min.js`);
      const createWorker = mod.createWorker || mod.default?.createWorker;
      return createWorker(['deu', 'eng'], 1, {
        workerPath: `${BASIS}worker.min.js`,
        corePath: `${BASIS}core/`,
        langPath: `${BASIS}lang/`,
        workerBlobURL: false,
        logger: (m) => { if (fortschritt && m.status) fortschritt(m.status, m.progress); },
      });
    })().catch((err) => { workerPromise = null; throw err; });
  }
  return workerPromise;
}

function hauptfarbe(canvas) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width; const h = canvas.height;
  const d = ctx.getImageData(Math.round(w * 0.2), Math.round(h * 0.2), Math.round(w * 0.6), Math.round(h * 0.6)).data;
  let r = 0; let g = 0; let b = 0; let n = 0;
  for (let i = 0; i < d.length; i += 16) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  const mittel = [r / n, g / n, b / n];
  let best = FARBEN[0][0]; let abstand = Infinity;
  for (const [name, c] of FARBEN) {
    const a = (c[0] - mittel[0]) ** 2 + (c[1] - mittel[1]) ** 2 + (c[2] - mittel[2]) ** 2;
    if (a < abstand) { abstand = a; best = name; }
  }
  return best;
}

function auswerten(text) {
  const t = text.replace(/[|_]/g, ' ').replace(/\s+/g, ' ').trim();
  const klein = t.toLowerCase();
  const norm = (x) => x.toLowerCase().replace(/&|\bund\b|\band\b/g, ' ').replace(/[^a-z0-9äöüß]+/g, ' ').trim();
  const woerter = norm(t).split(' ');
  const kompakt = woerter.join('');
  const hersteller = HERSTELLER.find((h) => {
    const n = norm(h).split(' ');
    if (n.length > 1) return kompakt.includes(n.join(''));
    return woerter.includes(n[0]);
  }) || '';
  let format = '';
  const m = t.match(/(\d{1,4}(?:[.,]\d)?)\s*[x×X*]\s*(\d{1,4}(?:[.,]\d)?)(?:\s*[x×X*]\s*(\d{1,3}(?:[.,]\d)?))?\s*(mm|cm|m)?/);
  if (m) format = `${m[1]} × ${m[2]}${m[3] ? ` × ${m[3]}` : ''}${m[4] ? ` ${m[4]}` : ''}`;
  const menge = (t.match(/\d+(?:[.,]\d+)?\s*(?:m²|m2|qm)\b/i) || t.match(/\d+(?:[.,]\d+)?\s*(?:l|ltr|liter)\b/i) || [''])[0].replace(/m2|qm/i, 'm²');
  let kategorie = (KATEGORIE_WOERTER.find(([, re]) => re.test(t)) || [])[0] || '';
  if (!kategorie && /\b(l|ltr|liter)\b/i.test(t)) kategorie = 'Farben & Lacke';
  return { hersteller, format, menge, kategorie, textGefunden: t.length > 3 };
}

export async function lokalErkennen(blob, fortschritt) {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width; canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close?.();
  const farbe = hauptfarbe(canvas);

  const worker = await holeWorker(fortschritt);
  const { data } = await worker.recognize(canvas);
  const e = auswerten(data.text || '');
  const kategorie = e.kategorie || 'Sonstiges';
  const teile = [e.hersteller, KAT_WORT[kategorie], e.format, farbe].filter(Boolean);
  const treffer = [e.hersteller, e.format, e.kategorie].filter(Boolean).length;
  return {
    title: teile.join(' ').slice(0, 120),
    category: kategorie,
    manufacturer: e.hersteller,
    series: '',
    color: farbe,
    dimensions: e.format,
    menge: e.menge,
    confidence: treffer >= 2 ? 'mittel' : 'niedrig',
    lokal: true,
  };
}
