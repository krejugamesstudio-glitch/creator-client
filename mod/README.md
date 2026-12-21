# Mod w grze (creatorbadges)

Kod moda, ktory launcher dokleja do kazdego profilu 26.2 (`resources/mods/creatorbadges-26.2.jar`):
plakietki przy nickach, guziki Szafka, Znajomi, Wizytowka i Ustawienia w menu glownym i w menu pauzy, szafka, sklep, chibi, statracki (Midas, Glitch),
znajomi z czatem i wizytowki graczy.

- `creatorbadges-26.2/src` – kod Java, `creatorbadges-26.2/res` – tekstury, teksty (pl_pl, en_us), `fabric.mod.json`.
- `creatorbadges-26.2/build.sh` – buduje jar (opis w pliku). Po zmianie: zbuduj, podbij wersje launchera, wyslij na `main`.

Mod rozmawia z launcherem przez maly serwer na 127.0.0.1 (port i token w `config/creatorlauncher/launcher.json`):
`/wallet`, `/gift`, `/cosmetics` (zwierzak, statrack, nick chibi, zabojstwa statrackow), `/kill` (dawniej `/midas`), `/settings` (plakietka), `/open`,
`/social/friends`, `/social/messages`, `/social/send`, `/social/add`, `/social/accept`, `/social/remove`, `/social/card` (znajomi, czat, wizytowki: launcher trzyma logowanie do serwera).
Statracki innych graczy (zloto Midasa, Glitch) mod czyta z serwera kosmetykow (`server/cosmetics-worker`, `/api/statrack`).

Wersja 1.21.1 (`creatorbadges-1.21.1.jar`) to starszy mod bez nowego menu.
