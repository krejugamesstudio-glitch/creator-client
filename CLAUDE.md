# Creator Client: instrukcja dla AI

Launcher Minecraft Java (Electron) dla twórców + mod do gry `creatorbadges` (Fabric, Minecraft 26.2).
Repo jest **publiczne**. Właściciel pisze po polsku; odpowiadaj po polsku.

## Oszczędzanie limitów (zasady właściciela)
1. Nie pobieraj i nie buduj od nowa całego projektu. Repo już jest: tylko `git pull`. Czytaj tylko potrzebne pliki i fragmenty (grep, sed -n).
2. Bez zrzutów ekranu i testów w przeglądarce, chyba że właściciel poprosi albo zmiana jest duża i wizualna. Do małych zmian: sprawdź, że kod się buduje.
3. Podglądu (artefakt) nie aktualizuj, dopóki właściciel nie napisze „pokaż podgląd”.
4. Nie czekaj na build na GitHubie. Wyślij zmiany i napisz, że się buduje.
5. Wpis w „Co nowego”: jedno zdanie na kategorię.
6. Nie dopytuj o oczywiste rzeczy i nie proponuj funkcji, o które nie prosił.
7. Odpowiadaj krótko: co zmieniłeś i czego nie sprawdziłeś.
8. Duże zadanie: najpierw plan w 2–3 zdaniach i czekaj na „ok”.
9. Zmiany w modzie zbieraj w jednym czacie (budowanie moda w nowym środowisku pobiera Minecrafta).

## Bezpieczeństwo (zawsze)
- `resources/config.json` (klucze: Azure client ID, YouTube client ID/secret) **nigdy** nie trafia do repo. Workflow tworzy go z sekretu GitHuba `CONFIG_JSON`. Wzór: `resources/config.example.json`. Gdy potrzebny prawdziwy klucz, poproś właściciela; nie wpisuj kluczy do kodu.
- Przed każdym commitem: `git grep -nIE "GOCSPX|whsec_|sk_live" -- ':!CLAUDE.md'` musi nic nie wypisać.
- Nigdy nie proś o hasło do konta Microsoft ani o sekrety webhooków (Tebex/Stripe). Tokenów (Discord, Cloudflare) nie wklejaj do repo.
- Tylko konta premium (bez trybu offline/cracked). Nie używaj cudzych client ID. Bez fałszywych FPS. Nie sprzedawaj peleryn ani przewag w grze. Nie rozpowszechniaj kodu Flashback/OBS ani grafik Mojanga/Marketplace w plikach launchera.
- Właściciel ma mniej niż 18 lat: konta płatnicze (Stripe/Tebex/Cloudflare) zakłada rodzic/opiekun.
- Mody dodane ręcznie przez gracza nie są rozsyłane w kodach profili.

## Wydawanie wersji
- Wersja w `package.json`: przy każdej aktualizacji +0.0.1 (np. 0.15.42 → 0.15.43). Push na `main` z nową wersją = workflow `.github/workflows/release.yml` buduje i publikuje wydanie.
- Link do pobrania (nie zmienia się): https://github.com/krejugamesstudio-glitch/creator-client/releases/latest/download/Creator-Launcher-Setup.exe
- `profiles.serverUrl` (https://creator-profile-codes.kubaqbatek.workers.dev) musi zostać w konfiguracji.
- „Co nowego”: tablica `NEWS` na górze listy w `src/renderer/app.js` (`{ ver, date, cat, text: { pl, en } }`), kategorie w `NEWS_CATS` (cosmetics, look, game, social, shop, fixes).
- Inne AI też pracuje na tym repo: zawsze `git pull --rebase` przed zmianami.

## Czeka na następną większą aktualizację
- Gałąź `nastepna-aktualizacja`: linie „Monaszi dał/zmienił/cofnął karę” w rozmowie w zgłoszeniu (czerwone/zielone). Do tego: „zamknij ticket” napisane do Creo zamyka zgłoszenie, a gracz może usunąć zamknięte zgłoszenia ze swojej listy (administracja nadal je widzi). Kara od człowieka blokuje pisanie także w przejętym zgłoszeniu (po ostrzeżeniu od samego Creo gracz może odpisać po przejęciu), Creo karze za obchodzenie zasad także w zgłoszeniu (znacznik `[ATAK]`), a „Cofnij” wymaga drugiego kliknięcia. Gotowe i przetestowane na bazie testowej. Przed wdrożeniem serwera wykonaj w D1: `ALTER TABLE tickets ADD COLUMN hidden_user INTEGER NOT NULL DEFAULT 0`. Właściciel chce to wydać dopiero razem z następną większą aktualizacją: wtedy scal gałąź z `main`, wdróż serwer, popraw numer wersji we wpisie „Co nowego” i usuń tę sekcję.

## Budowanie
- Launcher: `npm ci` (raz), potem `npm run build:ui` (esbuild → `src/renderer/app.bundle.js`, nie commitujemy). `node --check src/main/main.js` do szybkiej kontroli.
- Mod (`mod/creatorbadges-26.2`, Java 25, nazwy Mojanga, bez Gradle przy samym budowaniu):
  1. raz na środowisko: `(cd mod/creatorbadges-26.2/classpath && JAVA_HOME=<jdk25> ./gradlew -q printClasspath > /tmp/cp26.txt)` (pierwszy raz pobiera Minecrafta, kilka minut);
  2. `cd mod/creatorbadges-26.2 && JDK25=<jdk25> CLASSPATH_FILE=/tmp/cp26.txt ./build.sh` → `resources/mods/creatorbadges-26.2.jar` (commitujemy, launcher go dołącza).
- Podgląd w przeglądarce (fałszywe dane): `python3 tools/preview/build-preview.py . /tmp/pv` po `npm run build:ui`. Artefakt podglądu: slug `151e7d3c-8c5c-4a7b-928e-6719b1fd3e07` (tytuł „Creator Client - podglad”); aktualizuj tylko zmienione pliki (app.bundle.js, styles.css, api-mock.js, index.html). Pliki `.gz` nie są obsługiwane, pomiń je.

## Gdzie co jest
- `src/main/main.js`: proces główny (ustawienia, logowanie, gra, most HTTP dla moda na 127.0.0.1, sklep/monety, kupowanie kosmetyków `buyCosmetic`, wizytówka `myCard`, znajomi). `src/main/preload.js`: API dla UI.
- `src/core/`: `updates.js` (aktualizacje launchera i blokada gry na starej wersji), `cosmetics.js` (serwer kosmetyków), `social.js` (znajomi, czat, wizytówki), `badwords.js` (filtr przekleństw), `shop.js` (monety), `cloudsync.js` (konto w chmurze: platformy, ustawienia, szafka i profile na każdym komputerze; łączy zmiany z dwóch komputerów; RAM, światy i mody dodane ręcznie zostają lokalnie; nowe ustawienie, które ma iść za kontem, dopisz tam do list na górze).
- `src/renderer/`: `app.js` (cały UI), `index.html`, `styles.css`, `i18n/pl.json` + `en.json`, `glitch-skin.js` + `glitch-fx.js` (Glitch), `midas-skin.js`.
- `mod/creatorbadges-26.2/src/com/creatorlauncher/badges/`: `Midas`, `Glitch` (+ shadery `res/.../shaders/core/glitch.*`), `WardrobeScreen`, `FriendsScreen`, `CardScreen`/`CardView`, `MenuButtons`, `LauncherLink` (most do launchera), `CreatorBadges` (komenda `/statrack poziom`). Teksty: `res/assets/creatorbadges/lang/pl_pl.json`, `en_us.json`.
- `server/cosmetics-worker/`: Cloudflare Worker `creator-cosmetics` (https://creator-cosmetics.creatorclient.workers.dev) + D1 `creator-cosmetics` (id `407ad887-c4e8-4eaa-afb7-22b7ba8a8f9f`): statracki, wizytówki, znajomi, czat, Creo. Logowanie: podpis Mojanga sprawdzany na serwerze (`src/core/mojang-proof.js` + `src/proof.js`), bo Mojang odrzuca zapytania z Cloudflare (403); nie wracać do `hasJoined`. Wdrożenie przez konektor Cloudflare (PUT skryptu jako multipart z wiązaniem D1 `DB`, `compatibility_date: 2026-12-01`).
- Creo w zgłoszeniach (`server/cosmetics-worker/src/consult.js`, tabela `ticket_orders`): administracja ma prywatny czat z Creo (raport, pytania, polecenia), a gracz widzi tylko `ticket_messages`. AI odpowiadające graczowi nigdy nie dostaje treści `ticket_orders`. Kary i bany z polecenia czekają na „Potwierdź”. „Przejmij” wycisza Creo, „Oddaj Creo” to cofa. Panel to osobna górna zakładka „Administracja” (`showView('staff')`, ten sam układ co Pomoc), widoczna tylko dla właściciela i osób z tabeli `staff`. Automatyczne ostrzeżenie od Creo zakłada zgłoszenie z tematem `warn`. Creo pisze z polskimi znakami, a serwer je usuwa (`ascii`, `finish`).
- `setup-app/`: mały instalator (C#), budowany w workflow.

## Ustalenia
- Teksty w UI launchera bez polskich znaków (w modzie mogą być). Czcionka UI: Minecraft Five Bold (OFL, licencja obok pliku) z cieniem.
- Grafiki do launchera/gry: używaj tych od właściciela, najwyżej lekko poprawionych, nie rysuj własnych zamienników.
- Rzadkości i ceny: Zwykły 100, Rzadki 250, Bardzo rzadki 500, Epicki 1000, Legendarny 2000. Glitch = legendarny, Midas = epicki, chibi = edycja limitowana (ma każdy). Kosmetyki kupuje się za monety (na razie monety lokalne, kody testowe działają tylko w trybie testowym).
- Każdy statrack liczy zabójstwa (graczy i mobów). Midas i Glitch mają po 10 poziomów.
- Wizytówka: opis i zaimki przechodzą przez filtr przekleństw (launcher i serwer).
