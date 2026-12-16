# Werkhof: Software für einen Haustechnik-Betrieb

Ein Betrieb mit fünf Technikerinnen und Technikern repariert und wartet Heizungen, Sanitäranlagen und Elektrik. Die Anwendung führt einen Auftrag vom Anruf bis zur bezahlten Rechnung. Die ganze Oberfläche ist deutsch, alle Beträge sind in Euro.

**Rollen:** Disposition, Technik, Lager, Buchhaltung, Inhaberin. Alle benutzen dieselbe Anwendung, eine Anmeldung gibt es nicht.

**Weg eines Auftrags:** neu → geplant → in Arbeit → erledigt → abgerechnet. Bis zum Abschluss kann er storniert werden.

## Überblick

**US-01 Tagesüberblick.** Als Inhaberin möchte ich beim Start sehen, wie der Betrieb läuft, damit ich Probleme sofort erkenne.

- Vier Kennzahlen: offene Aufträge, Einsätze heute, überfälliger Betrag, Umsatz des Monats mit Veränderung zum Vormonat
- Umsatz und Materialkosten der letzten sechs Monate als Diagramm, dazu die Aufträge nach Status
- Die Einsätze von heute und die Artikel unter Mindestbestand

**US-02 Vom Überblick zur Ursache.** Als Inhaberin möchte ich aus dem Überblick direkt dorthin springen, wo ich handeln kann.

- Ein Klick auf einen Einsatz von heute öffnet den Auftrag
- Von den überfälligen Beträgen führt ein Weg zu den Rechnungen, die dann schon auf „überfällig“ gefiltert sind

## Aufträge

**US-03 Aufträge finden.** Als Disponent möchte ich Aufträge nach Status, Priorität und Suchtext eingrenzen, damit ich am Telefon schnell Auskunft geben kann.

- Die drei Filter wirken zusammen und lassen sich mit einem Klick zurücksetzen
- Gibt es keine Treffer, steht dort ein Hinweis
- Ein Klick auf eine Zeile öffnet den Auftrag

**US-04 Auftrag in drei Schritten anlegen.** Als Disponent möchte ich während des Anrufs einen Auftrag anlegen.

- Schritt 1 Kunde, Schritt 2 Problem (Titel, Beschreibung, Priorität, Wunschtermin), Schritt 3 Zusammenfassung zum Prüfen
- Einen neuen Kunden lege ich in Schritt 1 an, ohne den Ablauf zu verlassen. Danach ist er ausgewählt
- Ohne Kunde oder Titel lässt sich der Auftrag nicht anlegen
- Nach dem Anlegen öffnet sich die Auftragsliste mit dem neuen Auftrag und eine Erfolgsmeldung erscheint

**US-05 Auftrag ansehen.** Als Technikerin möchte ich alles zu einem Auftrag auf einem Bildschirm sehen.

- Stammdaten, Material, Arbeitszeit und der Verlauf sind getrennte Ansichten
- Die Summen für Arbeit, Material und netto sind immer sichtbar
- Der Kundenname führt zum Kunden
- Es werden nur Aktionen angeboten, die im aktuellen Status möglich sind

**US-06 Auftrag ändern oder stornieren.** Als Disponent möchte ich Titel, Beschreibung, Priorität und Wunschtermin ändern oder den Auftrag stornieren.

- Beim Bearbeiten sind die Felder vorausgefüllt
- Eine Stornierung verlangt einen Grund, der danach im Verlauf steht

## Planung

**US-07 Auftrag einplanen.** Als Disponent möchte ich einem Auftrag Person, Tag und Uhrzeit geben.

- Zur Auswahl stehen nur Personen, die nicht abwesend sind
- Ist die Person zu der Zeit schon verplant, erscheint die Meldung des Servers und der Dialog bleibt mit meinen Eingaben offen

**US-08 Wochenplan.** Als Disponent möchte ich eine Woche nach Tagen sehen und vor- und zurückblättern.

- Jeder Tag zeigt seine Einsätze mit Uhrzeit, Person und Kunde, ein leerer Tag zeigt „frei“
- Ein Klick auf einen Einsatz öffnet den Auftrag. Zurück führt wieder zu derselben Woche

**US-09 Auftragsboard.** Als Disponent möchte ich Aufträge auf einem Board von Spalte zu Spalte ziehen.

- Spalten: neu, geplant, in Arbeit, erledigt
- Erlaubt der Server einen Wechsel nicht, erscheint seine Meldung und die Karte liegt wieder in ihrer alten Spalte

## Ausführung

**US-10 Material buchen.** Als Technikerin möchte ich verbrauchtes Material auf den Auftrag buchen.

- Artikel suchen, Menge angeben; der Bestand sinkt und die Summen steigen sofort
- Reicht der Bestand nicht, erscheint die Meldung des Servers
- Eine falsche Buchung kann ich nach einer Rückfrage entfernen

**US-11 Arbeitszeit erfassen.** Als Technikerin möchte ich Stunden mit einer Notiz erfassen, zwischen 0,25 und 12 Stunden.

**US-12 Auftrag abschließen.** Als Technikerin möchte ich den Auftrag mit einem Bericht und der Zufriedenheit des Kunden (1 bis 5 Sterne) abschließen.

- Das geht nur im Status „in Arbeit“, und der Bericht ist Pflicht
- Fehlt die Arbeitszeit, lehnt der Server ab und ich sehe warum

## Kunden

**US-13 Kundenakte.** Als Disponent möchte ich zu einem Kunden die Kontaktdaten, seinen Umsatz, seine Aufträge und seine Rechnungen sehen und von dort Auftrag oder Rechnung öffnen.

**US-14 Kunden pflegen.** Als Disponent möchte ich Kunden anlegen, ändern und löschen.

- Name und E-Mail sind Pflicht, die E-Mail wird geprüft
- Löschen fragt nach. Hat der Kunde offene Aufträge, lehnt der Server ab und ich sehe warum

## Lager

**US-15 Bestand prüfen.** Als Lageristin möchte ich alle Artikel mit Bestand, Mindestbestand und Preis sehen, auf Artikel unter Mindestbestand eingrenzen und den Gesamtwert des Lagers kennen.

**US-16 Wareneingang und neue Artikel.** Als Lageristin möchte ich direkt aus der Liste einen Wareneingang für einen Artikel buchen und neue Artikel anlegen.

## Rechnungen

**US-17 Rechnung erstellen.** Als Buchhalter möchte ich aus einem erledigten Auftrag eine Rechnung machen.

- Ich gebe Rabatt in Prozent und Zahlungsziel in Tagen an. Das Zahlungsziel ist aus den Einstellungen vorbelegt
- Netto, Rabatt, Mehrwertsteuer und Gesamtbetrag rechnen sofort mit, schon vor dem Erstellen
- Danach sehe ich die Rechnung

**US-18 Zahlungen verfolgen.** Als Buchhalter möchte ich Rechnungen nach Status filtern, öffnen und als bezahlt markieren. Über der Liste steht die Summe der angezeigten Rechnungen.

**US-19 Sammelmahnung.** Als Buchhalter möchte ich mehrere überfällige Rechnungen auswählen und auf einmal mahnen. Ich sehe vorher, wie viele es sind, und danach die neue Mahnstufe.

## Team und Einstellungen

**US-20 Team.** Als Disponent möchte ich die Auslastung aller Personen in dieser Woche vergleichen und jemanden abwesend melden oder zurückmelden.

**US-21 Einstellungen.** Als Inhaberin möchte ich Firmenname, Stundensatz, Mehrwertsteuer, Zahlungsziel und Benachrichtigungen ändern. Neue Rechnungen und Summen rechnen danach mit den neuen Werten.

## Für alle

**US-22 Rückmeldung und Navigation.**

- Jede gelungene Änderung zeigt kurz eine Erfolgsmeldung, jede abgelehnte den Grund
- Zurück führt dorthin, woher ich kam, und die Filter sind noch gesetzt
- Nach einer Änderung stimmen die Zahlen auf allen Bildschirmen, ohne neu zu laden
