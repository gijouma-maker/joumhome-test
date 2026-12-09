# JoumHome auf dem eigenen Server

Damit läuft JoumHome ohne Claude-Konto: eigener Login für Vermieter, Verwaltung, Mieter und Handwerker, eine gemeinsame Datenbank mit Live-Abgleich, Fotos und PDFs auf dem eigenen Server und **eigene KI ohne Kosten pro Foto** (Belege, Bescheide, Bewerber-Prüfung, KI-Chat).

Der Server ist derselbe wie bei WN Entrümpelung. Beide Apps können auf **einem** Server laufen, jede mit eigener Domain, und teilen sich dieselbe eigene KI.

## Was Sie brauchen
- **Einen V-Server** mit Ubuntu 24.04, z. B. netcup in Nürnberg. Für die eigene KI am besten **8 GB RAM oder mehr**. Läuft WN auf demselben Server, reicht derselbe Server.
- **Eine Domain oder Subdomain** für JoumHome, z. B. `app.joumhome.de`, mit A-Record auf die IP des Servers.

## Auf dem eigenen Windows-Laptop (kostenlos, ohne gemieteten Server)
1. Windows-Taste → „PowerShell“ → Rechtsklick → **„Als Administrator ausführen“**.
2. Diese Zeile einfügen und Enter drücken:
   `irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/install-windows.ps1 | iex`
3. Das Skript installiert Node, Git, Ollama und Tailscale. Es lädt die eigene KI (Qwen3-VL + DeepSeek-OCR), holt JoumHome und WN und richtet den Autostart ein. Außerdem stellt es den Laptop so ein, dass er am Strom nicht schläft.
4. Wenn sich der Browser öffnet: bei Tailscale anmelden. Danach sind die Apps über eine feste `https://….ts.net`-Adresse von überall erreichbar.
5. Eigener Name je App (empfohlen, kostenlos): PowerShell als Administrator →
   `irm https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/eigene-namen-windows.ps1 | iex`
   und im Browser dreimal „Connect“. Danach: `https://joumhome.<tailnet>.ts.net/`, `https://wn.<tailnet>.ts.net/team/`, `https://joumlive.<tailnet>.ts.net/`. Die alten Adressen (`joum.…`, `:8443`, `:10000`) laufen zusätzlich weiter.
5. Neue Version holen: Doppelklick auf `C:\Joum\aktualisieren.cmd`.

## Installation
1. Per SSH auf den Server: `ssh root@IP-DES-SERVERS`
2. Diesen Befehl einfügen:
   `curl -fsSL https://raw.githubusercontent.com/gijouma-maker/joumhome-test/main/server/install.sh | bash`
3. Domain eingeben und bei der KI **1 = eigene KI** wählen. Ist die eigene KI schon da (z. B. von WN), wird sie mitbenutzt.
4. `https://IHRE-DOMAIN` öffnen und den **Vermieter-Zugang** anlegen.

## Mehrere Vermieter (Mandanten) und Master
- Jeder Vermieter hat **eigene, getrennte Daten**: Häuser, Mieter, Belege und Fotos. Der erste Vermieter (der Einrichter) behält die bisherigen Daten.
- **Master** ist ein eigener Zugang mit eigenem Benutzernamen und Passwort. Unter „Zugänge“ wählt der Haupt-Vermieter dafür die Rolle **Master**.
- Der Master sieht die Liste aller Vermieter, legt neue an (Name, Benutzername, Start-Passwort) und kann mit **„Ansehen“** in jeden hineinschauen. In der Leiste oben steht dann „Master · sieht: …“.
- Als normaler Vermieter sieht man nur die eigenen Daten. Mieter, Handwerker und Verwaltung legt jeder Vermieter selbst an.
- Datensicherungen dürfen nur der Haupt-Vermieter und der Master herunterladen.

## Zugänge
Unter **„Zugänge verwalten“** (Leiste ganz oben) legen Sie die Zugänge an:
- **Verwaltung:** Mitarbeiter, die alles bearbeiten dürfen.
- **Mieter / Handwerker:** Nach dem Anlegen in der App beim Mieter bzw. Handwerker auf **„Verbinden“** tippen und die Person suchen. Danach sieht der Mieter seine Wohnung, Nachrichten und Dokumente, der Handwerker seine Aufträge.
- **Gekündigt oder ausgezogen?** Auf **Sperren** tippen. Der Zugang ist sofort abgemeldet.

## Daten aus der Claude-Version übernehmen
1. In der Claude-Version: **Datensicherung → „Komplett-Sicherung (ZIP mit Fotos)“** bzw. **Umzug** herunterladen.
2. Auf dem eigenen Server in der App unter **Einstellungen → „Umzug importieren“** die ZIP-Datei auswählen.
3. Mieter und Handwerker bekommen neue Zugänge und werden in der App einmal neu **verbunden**.

## Eigene KI
- Die KI ist **Qwen3-VL** über **Ollama** und läuft auf dem Server. Fotos verlassen den Server nicht.
- **DeepSeek-OCR für Kassenbons (Open Source, kostenlos):** Bei der Installation mit „j“ einschalten oder später in `.env` `WN_OCR_MODELL=deepseek-ocr` eintragen und `ollama pull deepseek-ocr` ausführen. Dann liest DeepSeek-OCR zuerst den Text vom Beleg, und Qwen3-VL ordnet Betrag, Datum und Händler zu. Es läuft lokal; es wird **nicht** die DeepSeek-API in China benutzt.
- **Joum 4D Build** kann auf demselben Server laufen und nutzt dieselbe KI (`/api/j4d/raum-ideen`, `/api/j4d/grundriss`).
- Ohne Grafikkarte dauert ein Beleg etwa 1–2 Minuten (Schätzung). Mit einem Büro-PC mit Grafikkarte geht es in Sekunden. Dann in `/opt/jh/server/.env` `WN_OLLAMA_URL` auf den PC setzen, verbunden z. B. über Tailscale. WN und JoumHome können denselben PC nutzen.
- Auf Wunsch geht auch Claude über einen API-Schlüssel: `WN_KI=anthropic` und `ANTHROPIC_API_KEY=…` in `.env` eintragen. Das kostet pro Anfrage.

## Im Alltag
- **Neue Version:** Auf dem Server `jh-update` eingeben.
- **Datensicherung (mehrfach):**
  - Die Datenbank wird **3× täglich automatisch gesichert** (6, 14 und 22 Uhr), außerdem bei jedem Neustart und vor jeder Datenübernahme. Alle Sicherungen bleiben **30 Tage**, danach bleibt **eine Sicherung pro Tag für immer**. Belege, Fotos und Verträge werden **nie** automatisch gelöscht. Sicherungen liegen, in `/opt/jh/server/data/sicherung/`.
  - Gelöschte Fotos und PDFs landen im Papierkorb `sicherung/geloescht/` und bleiben dort **für immer** (außer man setzt `WN_PAPIERKORB_TAGE`).
  - Unter **„Zugänge verwalten → Datensicherung“** kann man jederzeit von Hand sichern und die neueste Sicherung herunterladen. Diese Datei ab und zu auf dem PC oder einem USB-Stick ablegen.
  - **Wichtig, eine zweite Kopie außerhalb des Servers:** Beim Hoster zusätzlich Speicherplatz buchen (z. B. eine Storage-Box), einbinden und in `.env` `WN_SICHERUNG_KOPIE=/mnt/backup` eintragen. Dann werden alle Sicherungen und Fotos automatisch dorthin kopiert. Zusätzlich die Snapshot- bzw. Backup-Funktion des Hosters einschalten. So sind die Daten auch sicher, wenn der Server ausfällt.
  - Uhrzeiten und Aufbewahrung lassen sich in `.env` ändern (`WN_SICHERUNG_ZEITEN=6,14,22`, `WN_SICHERUNG_TAGE=30`).
- **Spracheingabe und Vorlesen** laufen über den Browser (Chrome, Edge, iPhone-Safari).

## JoumLive auf demselben Laptop
- Läuft mit eigenem Zugang und eigenen Daten (Ordner `live/`, Daten in `C:\Joum\live-daten`). Die Windows-Einrichtung macht das automatisch, Adresse `https://joumlive.<tailnet>.ts.net/` (nach `eigene-namen-windows.ps1`), sonst `https://joum.<tailnet>.ts.net:10000/`.
- Der erste Zugang ist der **Master**. Danach unter „Zugänge“ jeden aus der Familie mit der Rolle **Familie** anlegen, mit eigenem Passwort.
- Räume, Lampen und Heizung gelten für den ganzen Haushalt. Ändert einer etwas, sehen es die anderen beim nächsten Öffnen.


## Automatische Updates
Der Server schaut alle 30 Minuten bei GitHub nach. Gibt es eine neue Version, holt er sie (`git pull`) und startet sich selbst neu (ein paar Sekunden). Die Apps am Handy merken das und laden von selbst neu – nicht mitten im Tippen. Daten (`data/`, `.env`) werden dabei nicht angefasst. Abschalten: `WN_AUTO_UPDATE=0` in der `.env`; Abstand: `WN_UPDATE_MINUTEN`. `C:\Joum\aktualisieren.cmd` geht weiterhin für ein sofortiges Update.


## KI-Lernen bei Belegen
- **Lern-Speicher:** Jede Korrektur am KI-Ergebnis wird gemerkt (Händlername, Kategorie, Datum, Betrag, privat/Wohnung) und beim nächsten Bon mitgegeben.
- **Beispiele:** Die letzten geprüften Bons desselben Geschäfts (erkannt über den QR-Code der Kasse oder den Händlernamen) bekommt die KI als „so ist es richtig“ mit.
- **Selbstkontrolle:** Passen die gelesenen Positionen nicht zur Summe, liest die KI den Bon ein zweites Mal.
- **Foto aufbereiten:** Die KI bekommt eine Fassung in Graustufen mit mehr Kontrast; das Original bleibt als Beleg gespeichert.
- **Zwei Schritte:** Mit `WN_OCR_MODELL=deepseek-ocr` liest DeepSeek-OCR zuerst den Text, danach ordnet Qwen3-VL ihn ein (empfohlen).
- **Trainingsdaten:** Doppelklick auf `trainingsdaten.cmd` schreibt alle geprüften Bons (Foto + richtiges Ergebnis) nach `data\training\<datum>\`. Ab ca. 300 Beispielen kann Qwen3-VL damit nachtrainiert werden (einmalig auf einem gemieteten GPU-Server in Deutschland, danach läuft das Modell wieder auf dem Lenovo).

## Optional: Google-Texterkennung für Belege (schneller, liest auch Handschrift)
- Nur für **Kassenbons und Rechnungen**. Mietverträge, Ausweise, Gehalt und Kontoauszüge bleiben immer bei der eigenen KI.
- Google liest nur den Text (EU-Endpunkt `eu-vision.googleapis.com`), die eigene KI ordnet ihn danach ein. Das spart pro Beleg die langsame Texterkennung auf dem Laptop.
- Kosten: Die ersten 1000 Bilder pro Monat sind bei Google gratis. Jede App hört bei **450 pro Monat** auf (JoumHome + WN zusammen 900) und nimmt dann wieder die eigene KI → es entstehen keine Kosten. Grenze ändern: `GOOGLE_VISION_LIMIT_MONAT=…`
- Einrichten: Google-Cloud-Konto → Projekt anlegen → „Cloud Vision API“ aktivieren → API-Schlüssel erstellen und auf „Cloud Vision API“ beschränken → in `C:\Joum\jh\server\.env` (und WN) eintragen: `GOOGLE_VISION_KEY=…` → Server neu starten. **Schlüssel nie in den Chat schreiben.**
- Ohne Schlüssel oder bei Fehlern liest wie bisher DeepSeek-OCR auf dem Lenovo.
