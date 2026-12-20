# Creator Client

Launcher Minecraft (Fabric, tylko konta premium) dla twórców.

**Pobierz:** https://github.com/krejugamesstudio-glitch/creator-client/releases/latest/download/Creator-Launcher-Setup.exe (link od razu pobiera najnowszy instalator). Zainstalowany launcher sam się aktualizuje.

## Wydanie nowej wersji
1. Podbij `version` w `package.json` (np. `0.15.24`).
2. Wyślij zmiany na gałąź `main`.
3. GitHub Actions zauważy nową wersję, zbuduje instalator i opublikuje go w Releases (tag `v0.15.24`). Launchery u graczy pobiorą go same.

## Instalator
`Creator-Launcher-Setup.exe` (link wyżej) to mały instalator z folderu `setup-app/` (C#, budowany przez `setup-app/build.ps1` kompilatorem wbudowanym w Windows). Pobiera z najnowszego wydania właściwy plik `Creator-Launcher-Installer.exe` (NSIS z electron-builder), sprawdza jego SHA-512 z `latest.yml` i instaluje go po cichu. Ten sam plik NSIS pobiera auto-aktualizacja launchera.

Czcionka instalatora: Minecraft Five Bold, autor AngelloENF2 (https://fontstruct.com/fontstructions/show/2314376), licencja SIL Open Font License 1.1 – zob. `setup-app/FONT-LICENSE.txt` i `setup-app/FONT-README.txt` (są też dołączone do instalatora). `setup-app/minecraft-five-bold.ttf` to ta sama czcionka przekonwertowana z OTF do TTF.

Klucze (`resources/config.json`) nie są w repozytorium: workflow bierze je z sekretu `CONFIG_JSON` (Settings → Secrets and variables → Actions).
