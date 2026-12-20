# Creator Client

Launcher Minecraft (Fabric, tylko konta premium) dla twórców.

**Pobierz:** najnowszy instalator jest w zakładce [Releases](https://github.com/krejugamesstudio-glitch/creator-client/releases/latest) (`Creator-Launcher-Setup-….exe`). Zainstalowany launcher sam się aktualizuje.

## Wydanie nowej wersji
1. Podbij `version` w `package.json` (np. `0.15.24`).
2. Wyślij zmiany i tag z tą wersją: `git tag v0.15.24 && git push && git push --tags`.
3. GitHub Actions zbuduje instalator i opublikuje go w Releases. Launchery u graczy pobiorą go same.

Klucze (`resources/config.json`) nie są w repozytorium: workflow bierze je z sekretu `CONFIG_JSON` (Settings → Secrets and variables → Actions).
