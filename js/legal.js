import { BETREIBER as B } from './config.js?v=3';

// VORLAGEN – vor dem öffentlichen Start ausfüllen und von einer Fachperson
// (z. B. WKO-Gründerservice, Anwalt) prüfen lassen. Keine Rechtsberatung.

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function renderImpressum() {
  return `<article class="text">
    <h1>Impressum</h1>
    <p>Informationen gemäß § 5 E-Commerce-Gesetz und Offenlegung gemäß § 25 Mediengesetz.</p>
    <p><b>${esc(B.name)}</b><br>${esc(B.adresse)}<br>E-Mail: ${esc(B.email)}</p>
    <p>Unternehmensgegenstand: Betrieb einer Online-Plattform zur Vermittlung von Baumaterial-Resten<br>
      Gewerbe: ${esc(B.gewerbe)}<br>Gewerbebehörde: ${esc(B.behoerde)}<br>
      Mitglied der Wirtschaftskammer Österreich</p>
    <p>Grundlegende Richtung: Information über und Vermittlung von gebrauchtem und übrig gebliebenem Baumaterial.</p>
    <h2>Kontaktstelle nach dem Digital Services Act</h2>
    <p>Für Behörden und Nutzer: ${esc(B.email)} (Deutsch oder Englisch). Rechtswidrige Inserate kannst du direkt
      über „Inserat melden“ beim jeweiligen Inserat melden.</p>
    <h2>Online-Streitbeilegung</h2>
    <p>Verbraucher können sich bei Streitigkeiten an die Schlichtungsstellen in Österreich wenden, z. B. die
      Internet Ombudsstelle (ombudsstelle.at).</p>
  </article>`;
}

export function renderDatenschutz() {
  return `<article class="text">
    <h1>Datenschutzerklärung</h1>
    <p>Wir speichern nur, was der Nachkauf-Finder zum Funktionieren braucht. Hier steht, welche Daten das sind,
      wofür wir sie verwenden und welche Rechte du hast.</p>

    <h2>1. Verantwortlich</h2>
    <p>${esc(B.name)}, ${esc(B.adresse)}, ${esc(B.email)}</p>

    <h2>2. Welche Daten wir verarbeiten</h2>
    <table class="daten">
      <tr><th>Daten</th><th>Zweck</th><th>Rechtsgrundlage (DSGVO)</th></tr>
      <tr><td>E-Mail, Passwort (nur verschlüsselt gespeichert), Anzeigename</td><td>Nutzerkonto</td><td>Vertrag, Art. 6 Abs. 1 lit. b</td></tr>
      <tr><td>Inserate mit Fotos und Abhol-Postleitzahl</td><td>Veröffentlichung deines Angebots</td><td>Vertrag, Art. 6 Abs. 1 lit. b</td></tr>
      <tr><td>Suchaufträge mit Postleitzahl</td><td>Benachrichtigung bei passenden Inseraten</td><td>Vertrag, Art. 6 Abs. 1 lit. b</td></tr>
      <tr><td>Chatnachrichten</td><td>Kontakt zwischen Käufer und Verkäufer</td><td>Vertrag, Art. 6 Abs. 1 lit. b</td></tr>
      <tr><td>Meldungen von Inseraten</td><td>Entfernung rechtswidriger Inhalte (Digital Services Act)</td><td>Rechtliche Pflicht, Art. 6 Abs. 1 lit. c</td></tr>
      <tr><td>Technische Zugriffsdaten (z. B. IP-Adresse) beim Hoster</td><td>Sicherheit und Betrieb</td><td>Berechtigtes Interesse, Art. 6 Abs. 1 lit. f</td></tr>
    </table>
    <p>Wir speichern keine genaue Adresse und keinen Standort. Beim Hochladen von Fotos entfernt die Website
      Standort- und Kameradaten (EXIF) bereits in deinem Browser.</p>

    <h2>3. Was öffentlich sichtbar ist</h2>
    <p>Inserate (inklusive Fotos und Postleitzahl) und dein Anzeigename sind für alle sichtbar. E-Mail-Adresse,
      Suchaufträge und Nachrichten sieht niemand außer dir (Nachrichten: du und dein Chatpartner).</p>

    <h2>4. Dienstleister</h2>
    <ul>
      <li><b>Supabase</b> (Datenbank, Anmeldung, Fotospeicher), Server in Frankfurt am Main (EU). Auftragsverarbeitungsvertrag liegt vor.</li>
      <li><b>GitHub Pages</b> (Bereitstellung der Website), GitHub Inc., USA. Beim Aufruf werden technische Zugriffsdaten verarbeitet.
        Grundlage für die Übermittlung: EU-US Data Privacy Framework bzw. Standardvertragsklauseln.</li>
      <li><b>Anthropic</b> (KI-Erkennung von Fotos, nur wenn du die Erkennung startest), Anthropic PBC, USA. Das Foto wird zur Auswertung
        übermittelt und nicht zum Training verwendet. Grundlage: Standardvertragsklauseln.</li>
    </ul>

    <h2>5. Cookies und lokaler Speicher</h2>
    <p>Wir verwenden keine Tracking- oder Werbe-Cookies. Im Speicher deines Browsers liegen nur deine Anmeldung und
      die zuletzt verwendete Postleitzahl. Das ist für die Funktion nötig (§ 165 Abs. 3 TKG 2021).</p>

    <h2>6. Wie lange wir speichern</h2>
    <p>Solange dein Konto besteht. Wenn du dein Konto löschst, werden alle Daten, Inserate, Fotos, Suchaufträge
      und Nachrichten sofort gelöscht. Meldungen zu Inseraten löschen wir, sobald sie bearbeitet und nicht mehr nötig sind.</p>

    <h2>7. Deine Rechte</h2>
    <p>Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit und Widerspruch.
      Datenexport und Kontolöschung findest du direkt unter <a href="#/konto">Konto</a>. Für alles andere schreib an ${esc(B.email)}.
      Du kannst dich außerdem bei der österreichischen Datenschutzbehörde beschweren (dsb.gv.at).</p>
  </article>`;
}

export function renderAgb() {
  return `<article class="text">
    <h1>Nutzungsbedingungen</h1>
    <h2>1. Was der Nachkauf-Finder ist</h2>
    <p>Der Nachkauf-Finder ist eine Plattform, auf der Nutzer Baumaterial-Reste anbieten und suchen. Kaufverträge
      kommen ausschließlich zwischen Käufer und Verkäufer zustande. Wir sind nicht Vertragspartner, wickeln keine
      Zahlungen ab und übernehmen keine Lieferung.</p>
    <h2>2. Wer mitmachen darf</h2>
    <p>Du musst mindestens 18 Jahre alt sein. Pro Person ein Konto. Unternehmen müssen beim Inserat „Unternehmen“ wählen.</p>
    <h2>3. Was nicht erlaubt ist</h2>
    <ul>
      <li>Material mit verbotenen oder gefährlichen Stoffen, insbesondere asbesthaltige Produkte</li>
      <li>Gestohlenes Material oder Material, über das du nicht verfügen darfst</li>
      <li>Falsche Angaben zu Produkt, Menge oder Zustand</li>
      <li>Werbung ohne konkretes Angebot, Spam, Belästigung im Chat</li>
    </ul>
    <h2>4. Inserate und Moderation</h2>
    <p>Wir können Inserate, die gegen diese Regeln oder gegen Gesetze verstoßen, entfernen und Konten sperren. Über
      eine Entfernung informieren wir dich mit Begründung. Du kannst dagegen per E-Mail Einspruch erheben.</p>
    <h2>5. Haftung</h2>
    <p>Für Inhalte der Inserate sind die jeweiligen Nutzer verantwortlich. Wir haften nicht für Qualität, Menge oder
      Mängel des angebotenen Materials. Unsere Haftung für leichte Fahrlässigkeit ist ausgeschlossen, soweit gesetzlich zulässig;
      die Haftung für Personenschäden bleibt unberührt.</p>
    <h2>6. Kosten</h2>
    <p>Die Nutzung ist derzeit kostenlos. Über kostenpflichtige Zusatzfunktionen informieren wir vorher.</p>
    <h2>7. Kündigung</h2>
    <p>Du kannst dein Konto jederzeit unter <a href="#/konto">Konto</a> löschen.</p>
    <h2>8. Recht</h2>
    <p>Es gilt österreichisches Recht. Zwingende Verbraucherschutzvorschriften deines Wohnsitzstaates bleiben unberührt.</p>
  </article>`;
}
