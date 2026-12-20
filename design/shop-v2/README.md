# Sklep v2 - zatwierdzony projekt (16.12.2026)

Do wdrozenia w launcherze przy nastepnej aktualizacji sklepu.
Projekt na zywo: https://claude.ai/artifact/HY9QHVJyuKVeYSNkoDo61M

## Uklad (okno 1060 x 500)
- Gora: Saldo (ikonka dolara BEZ cienia, napis 28 px, liczba 32 px zolta) + X.
- Lewo: SKARBIEC (330 px szer., zlota karta, bez zoltego swiecenia), wstazka NAJLEPSZA OFERTA, -38%,
  4500 monet = 3500 + 1000 BONUS, obracajace sie promienie, grafika podskakuje,
  "Ponad 2x wiecej monet niz Beczka!", przekreslone 159,99 PLN (duze), guzik 99,00 PLN.
- Prawo, 3 wysokie karty 218 px: nazwa duza (32 px, 2 linie) na gorze, pod nia ilosc,
  grafika na srodku, guzik na dole:
  - DARMOWY PREZENT (zielona) - "Codzienna nagroda", 25 monet co 6 h, guzik ODBIERZ (zielony),
    prezenty rozrzucone w tle (krycie 17%), prezent podskakuje.
  - MALY PAKIECIK (niebieska) - 400 monet, 19,99 PLN, zolta wstazka BESTSELLER.
  - BECZKA FORSY (fioletowa) - 2000 monet, 79,99 PLN.
- Dol pod kartami: pasek KOD PROMOCYJNY + pole + UZYJ.

## Styl
- Wszystkie napisy na kartach: biala czcionka Creator Pixel (CPW) + cien tekstu 3px 3px rgba(0,0,0,.4);
  nazwy lekko grubsze. Guziki z cena: biale tlo, czarna czcionka (CPB).
- Grafiki: cien drop-shadow 7px 7px rgba(45,45,45,.6). Ramki/guziki: cien 4px 4px rgba(128,128,128,.25).
- Bialy polysk: jeden wspolny przelot przez wszystkie karty, 8.5 s, liniowo.
- Najechanie myszka: karta powieksza sie (scale 1.04).
- Podskakuja tylko prezent i Skarbiec.
- Po odebraniu prezentu: karta szara, prezent szary, "Nastepny za" + licznik 6 h na bialym guziku.

## Pliki
- sklep-4-oferty.html, darmowy-prezent-przed-po.html - projekt (obrazki jako /_blob/... z artefaktu)
- generator.py - skrypt, ktory generuje oba pliki
- img/ - grafiki bez cieni (skarbiec, maly-pakiecik, beczka-forsy, prezent, prezenty-tlo, dollar)
- fonts/ - Creator Pixel White i Black
