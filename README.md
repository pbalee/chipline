# ChipLine

CNC-programszerkesztő és szerszámpálya-szimulátor esztergákhoz (egy vagy két revolver, M5xx szinkron), 5 tengelyes marógépekhez és esztergamaró központokhoz. Az [Eszterga CNC Editor](https://github.com/pbalee/Eszterga) újragondolt utódja: a számoló rész onnan jön, a felület új.

> **FIGYELMEZTETÉS: a szimuláció kizárólag tájékoztató jellegű.** Nem garantálja a program tényleges gépi végrehajtásának helyességét vagy biztonságosságát, és nem helyettesíti a gépgyártói dokumentációt, az ütközésvizsgálatot és a szakmai ellenőrzést.

Jelenlegi verzió: **0.2.0** · Készítő: **pbalee** · Licenc: MIT

## Letöltés

Minden feltöltés után a GitHub újrafordítja. A linkek állandók, mindig a legfrissebbet adják:

| Platform | Fájl |
|---|---|
| Arch Linux | [ChipLine-Arch.pacman](https://github.com/pbalee/chipline/releases/download/legujabb/ChipLine-Arch.pacman) |
| Más Linux | [ChipLine-Linux.AppImage](https://github.com/pbalee/chipline/releases/download/legujabb/ChipLine-Linux.AppImage) |
| Windows 10/11, egy fájl | [ChipLine-Windows.exe](https://github.com/pbalee/chipline/releases/download/legujabb/ChipLine-Windows.exe) |
| Windows WebView2 nélkül | [ChipLine-Windows-kompatibilis.zip](https://github.com/pbalee/chipline/releases/download/legujabb/ChipLine-Windows-kompatibilis.zip) |
| Android | [ChipLine-Android.apk](https://github.com/pbalee/chipline/releases/download/legujabb/ChipLine-Android.apk) (a repó `apk/` mappájában is) |
| Böngészőben | [pbalee.github.io/chipline](https://pbalee.github.io/chipline/) |

A webes változathoz egyszer be kell kapcsolni a repóban: Settings → Pages → Branch: `gh-pages`. Hogy az új APK frissítésként települjön, az `ANDROID_SIGNING` titkot ebben a repóban is fel kell venni (Settings → Secrets and variables → Actions).

A ChipLine a régi program mellett is használható. Ugyanazt a `CNC-Editor` adatmappát használja a programokhoz, a saját beállításai a `chipline.json` fájlban vannak. Első indításkor átveszi a régi program gépeit, referenciapontjait és makróit.

## A felület

- **Gépválasztó** a fejlécben: a gépből jön az üzemmód, a revolverek száma és a nézet.
- **Menüsor**, és ugyanaz **keresővel** (Ctrl+K): elég beírni, mit szeretnél. Telefonon a menü gomb a teljes listát nyitja.
- **Kártyák**: a köztük lévő rés húzható, dupla kattintásra visszaáll az alapméret.
- **Lejátszócsík**: a szerszámok időarányosan, két revolvernél két sávban, a várakozásokkal és a szinkronkódokkal.
- **Alsó panel**: mondat adatai, szerszámok, makrók, alprogramok, jelzések. Az aktív fülre kattintva összecsukódik.
- **Két revolver**: a rajz összevonva vagy külön, külön mozgathatóan (*Külön / Összevonás* gomb). A kódok a rajz alatt, a két oldalán vagy egyetlen kártyán, Bal / Jobb váltóval (Nézet menü).
- **Összehasonlítás**: egymás mellett szerkeszthetően, vagy egy oszlopban, csak az eltérésekkel.
- **Stílus és színek** (Nézet menü): ChipLine, GNOME-os, KDE-s vagy Windows 11-es forma, sötét és világos változatban; ettől függetlenül kész színvilágok, minden szín külön is átírható, és saját színvilágként elmenthető.
- **Számológép** és vágósebesség-számoló egy ablakban (Eszközök menü).
- **Telefonon saját CNC-billentyűzet**: egy sorra koppintva a műveletei jönnek elő, másodszorra az írás.
- **Nyersdarab**: a gép beállításaiban, vagy a program fejlécében egy megjegyzéssel: `(NYERS D60 X 105)`, furattal és homlok Z-vel: `(NYERS D304 X 62 FURAT D100 Z62)`.

### Mozdulatok

| Mozdulat | Mit csinál |
|---|---|
| Húzás | mozgatás |
| Görgő, két ujj széthúzása | nagyítás |
| Jobb gombbal húzás, két ujjal húzás | térbeli forgatás |
| Shift + jobb gombbal húzás | forgatás a síkban |
| Kattintás a pályán | kijelöli a sort a kódban |
| Dupla kattintás a pályán | a szimuláció és a kód is odaugrik |
| Dupla kattintás máshol a rajzon | illesztés |
| Jobb klikk, hosszú nyomás | menü |
| Dupla kattintás a kódban | a szimuláció odaugrik |

Billentyűk: F5 lejátszás, F10 / Shift+F10 következő / előző mondat, F9 sor kiértékelése, Ctrl+K kereső, Ctrl+G ugrás sorra vagy N számra. A teljes lista a Súgó menüben.

## Mit tud a számoló rész?

G0–G3, G28, G50, G53–G59, G96/G97, G98/G99, G10, alprogramok (M98, G65), makrók (`#`, IF, WHILE, GOTO), esztergaciklusok (G70–G76, G90/G92/G94), két revolver szinkronnal, marós fúróciklusok, B/C tengelyes esztergamarás, Sinumerik programok, program beolvasása fényképről. Részletesen: [HOGYAN-MUKODIK.md](HOGYAN-MUKODIK.md).

Nem szimulált többek között: G41/G42 sugárkorrekció (a programozott kontúr látszik), döntött sík és TCP (G68.2, G43.4), esztergamarón a G83–G89 és a G7.1. Anyagleválasztás csak esztergán, egyszerűsítve látszik, ütközést csak a gyorsjárat és a nyersdarab között vizsgál.

## Fejlesztés

```bash
npm install
npm test           # önellenőrzés
npm run build      # src -> www
npm start          # asztali változat (Electron)
npm run dist:linux # AppImage + pacman
npm run dist:win   # Windows (Tauri)
```

```
src/cnc/            számoló rész: értelmezők, ciklusok, makrók, idővonal, nyersdarab
src/app.js          programok, fülek, mentés, lejátszás, alprogramok, beállítások
src/ui/shell.js     a felület kerete: menü, kereső, elrendezés, lejátszócsík, panel, kocka, színek
src/ui/simview.js   eszterga rajza · src/ui/millview.js  maró és esztergamaró rajza
src/ui/keypad.js    CNC-billentyűzet · src/ui/calculator.js  számológép
src/ui/themes.js    színvilágok · src/app.css  megjelenés
src/platform/       fájlkezelés: böngésző, Electron, Tauri, Android
```

Külső komponensek és licencek: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Független fejlesztésű termék, nem áll kapcsolatban a benne említett vezérlő- és gépgyártókkal.
