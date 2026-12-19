// Öffentliche Verbindungsdaten. Der Publishable Key darf im Browser stehen:
// Was Nutzer dürfen, regeln die Sicherheitsregeln (RLS) in der Datenbank.
export const SUPABASE_URL = 'https://goxwkyqhxgrcqqhjqhga.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_CFNXbJ6izmc8XLv6bJQRtw_DQNWYmqc';

export const KATEGORIEN = [
  'Fliesen & Naturstein',
  'Parkett & Laminat',
  'Vinyl & Teppich',
  'Farben & Lacke',
  'Tapeten',
  'Holz & Platten',
  'Dämmung & Trockenbau',
  'Sanitär',
  'Elektro & Licht',
  'Fenster & Türen',
  'Sonstiges',
];

export const UMKREIS = [
  { value: 'ort', label: 'Nur meine PLZ' },
  { value: 'region', label: 'Meine Region' },
  { value: 'bereich', label: 'Mein Bundesland-Bereich' },
  { value: 'alle', label: 'Ganz Österreich' },
];

// Für Impressum und Datenschutzerklärung. Vor dem Start ausfüllen!
export const BETREIBER = {
  name: 'Dominik Schriebl',
  adresse: '9400 Wolfsberg, Österreich',
  email: 'resterl.help@gmail.com',
  gewerbe: '',
  behoerde: '',
};
