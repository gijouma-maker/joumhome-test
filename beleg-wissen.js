/* Beleg-Wissen für die eigene KI (Erfahrung von Claude, 10.12.2026).
   Geht bei jedem Kassenbon/jeder Rechnung mit in die Anfrage – kurz gehalten, weil jedes Wort auf dem Laptop Rechenzeit kostet.
   Gleiche Datei in JoumHome und WN (team/beleg-wissen.js). */
window.BELEG_TIPPS = `
So liest du deutsche Kassenbons und Rechnungen richtig:
AUFBAU: Oben Händler (Name, Adresse, oft Filialnummer). Dann Artikelzeilen, dann SUMME/ZU ZAHLEN, dann Zahlung (BAR, EC-KARTE, GIROCARD, VISA, MASTERCARD), GEGEBEN, RÜCKGELD, dann MwSt-Tabelle und TSE-Daten (Signatur, Transaktion, Seriennummer).
- Der Gesamtbetrag ist „SUMME“, „ZU ZAHLEN“, „GESAMT“ oder „Total“ – nicht „Zwischensumme“, nicht „Gegeben“, nicht „Rückgeld“. Bei Kartenzahlung steht derselbe Betrag oft noch einmal beim Kartenbeleg unten.
- MwSt-Tabelle: Buchstaben A/B oder 1/2 hinter den Preisen. Meist A = 19 %, B = 7 % (steht in der Tabelle). Die MwSt ist im Preis enthalten („enthaltene MwSt“, „Steuer“, „USt“).
ARTIKELZEILEN:
- „2 x 3,99“ oder „2 Stk x 3,99“ in einer eigenen Zeile gehört zum Artikel darunter/darüber; der Zeilenpreis ist 7,98.
- Gewicht: „0,512 kg x 2,99 €/kg“ → Preis steht rechts.
- Pfand („Pfand“, „Leergut“, „PF“) zum Getränk rechnen; Leergut-Bon = negativer Betrag.
- Rabatt, „Preisvorteil“, „Coupon“, „Aktion“, „Kundenkarte“, „PAYBACK“-Abzug = negativer Betrag beim Artikel darüber.
- Lange Zahlen (EAN 13 Ziffern, Artikelnummer, Bonnummer, Kassennummer, Uhrzeit) sind KEINE Preise.
- Preise haben immer genau 2 Nachkommastellen mit Komma: 12,99. Ein Minus kann hinter der Zahl stehen: 2,00-.
BAUMARKT-ABKÜRZUNGEN (OBI, Hornbach, Bauhaus, toom, Hagebau, Globus): SILIK=Silikon, DUEB/DÜB=Dübel, SCHR/SPAX=Schrauben, LM/LED-LM=Leuchtmittel, ABDECKFOL=Abdeckfolie, MALERVL=Malervlies, KREPP=Kreppband, PU-SCHAUM=Bauschaum, FLIESENKL=Fliesenkleber, SPACHT=Spachtel, WANDF/DISP=Wandfarbe, ACRYL=Acryl, KABELB=Kabelbinder, VERL=Verlängerung, MÜLLS=Müllsäcke.
DROGERIE/SUPERMARKT (dm, Rossmann, Aldi, Lidl, Rewe, Edeka, Kaufland): Reinigungsmittel, Müllbeutel, Glühbirnen, Batterien = für die Wohnung; Lebensmittel, Getränke, Süßes, Kosmetik, Zigaretten = privat.
TANKSTELLE: Liter × Preis/Liter = Betrag; Kraftstoffart (Super E10, Diesel) als Artikel.
RECHNUNGEN (Handwerker, Firmen): Netto + MwSt = Brutto; Betrag ist BRUTTO („Rechnungsbetrag“, „Gesamtbetrag“, „zu zahlen“). Datum = Rechnungsdatum (nicht Leistungs- oder Fälligkeitsdatum). Skonto nicht abziehen. „Abschlagsrechnung“ = Teilbetrag.
DATUM: TT.MM.JJ oder TT.MM.JJJJ, oft neben der Uhrzeit. JJ 00–49 = 20JJ. Das Datum liegt nie in der Zukunft.
KONTROLLE vor der Antwort: Summe der Positionen = Gesamtbetrag (± Pfand/Rabatt). MwSt ist höchstens 19/119 des Betrags. Unsicher? Lieber null als raten.
NIEDERLANDE (falls Bon niederländisch): TOTAAL = Summe, BTW = MwSt (21 % hoog, 9 % laag), PIN = Kartenzahlung.`;
