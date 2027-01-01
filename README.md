<p align="center"><img src="docs/icon.png" width="96" alt=""></p>
<h1 align="center">LemonNC</h1>
<p align="center">CNC-programszerkesztő és szerszámpálya-szimulátor esztergához, marógéphez és esztergamaróhoz.<br>Androidra, Linuxra és Windowsra, internet nélkül is működik.</p>
<p align="center"><a href="https://github.com/pbalee/chipline/releases/download/legujabb/LemonNC-Android.apk"><img src="docs/letoltes-android.svg" width="360" alt="Letöltés Androidra (APK)"></a></p>
<p align="center">Verzió: <b>0.79.0</b>, készítő: <b>pbalee</b>, licenc: <a href="LICENSE">MIT</a></p>

![Eszterga térbeli nézetben, mellette a program, alatta a mondat adatai és a lejátszócsík](docs/kepek/eszterga.png)

> **FIGYELMEZTETÉS: a szimuláció kizárólag tájékoztató jellegű.** Nem garantálja a program tényleges gépi végrehajtásának helyességét vagy biztonságosságát, és nem helyettesíti a gépgyártói dokumentációt, az ütközésvizsgálatot és a szakmai ellenőrzést.

**[Használati útmutató képekkel](docs/UTMUTATO.md)** ([PDF](docs/LemonNC-utmutato.pdf)). A programban is megvan: *Súgó → Használati útmutató*. A változások listája: [VALTOZASOK.md](VALTOZASOK.md).

## Letöltés

A linkek állandók, mindig a legfrissebb változatot adják.

| Hova | Fájl | Indítás |
|---|---|---|
| **Android 8 vagy újabb** | [LemonNC-Android.apk](https://github.com/pbalee/chipline/releases/download/legujabb/LemonNC-Android.apk) | lásd lent |
| Arch Linux | [LemonNC-Arch.pacman](https://github.com/pbalee/chipline/releases/download/legujabb/LemonNC-Arch.pacman) | `sudo pacman -U LemonNC-Arch.pacman` (a régi `chipline` csomag cseréjére válaszolj igennel) |
| Más Linux | [LemonNC-Linux.AppImage](https://github.com/pbalee/chipline/releases/download/legujabb/LemonNC-Linux.AppImage) | `chmod +x LemonNC-Linux.AppImage`, majd indítható |
| Windows 10/11 | [LemonNC-Windows.exe](https://github.com/pbalee/chipline/releases/download/legujabb/LemonNC-Windows.exe) | egy fájl, telepítés nélkül indul |
| Windows WebView2 nélkül | [LemonNC-Windows-kompatibilis.zip](https://github.com/pbalee/chipline/releases/download/legujabb/LemonNC-Windows-kompatibilis.zip) | kicsomagolás után indul |
| **Böngészőben** | **[pbalee.github.io/Eszterga](https://pbalee.github.io/Eszterga/)** | telepítés nélkül, telefonon is |

A **böngészős változatban** is minden a saját gépeden fut, a programjaid nem kerülnek fel sehová. Chrome-ban és Edge-ben a megnyitott fájlt a helyére menti, Firefoxban és Safariban a mentés letöltésként érkezik.

### Telepítés Androidra

1. Nyisd meg ezt az oldalt a telefonon, és koppints a sárga **Letöltés Androidra** gombra.
2. Nyisd meg a letöltött `LemonNC-Android.apk` fájlt.
3. Ha a telefon kéri, engedélyezd a böngészőnek az ismeretlen forrásból származó appok telepítését.

Ha a gomb nem működne, nyisd meg a [legújabb kiadást](https://github.com/pbalee/chipline/releases/tag/legujabb), és az **Assets** listában koppints a `LemonNC-Android.apk` fájlra.

A LemonNC (0.74.0-ig ChipLine) az [Eszterga CNC Editor](https://github.com/pbalee/Eszterga) újragondolt utódja: a számoló rész onnan jön, a felület új. A régi program mellett is használható. Ugyanazt a `CNC-Editor` adatmappát használja a programokhoz, a saját beállításai a `chipline.json` fájlban vannak. Első indításkor átveszi a régi program gépeit, referenciapontjait és makróit.

## Képek

**Telefonon**, saját CNC-billentyűzettel és számológéppel:

![Telefonos nézet, CNC-billentyűzet és számológép](docs/kepek/telefon.png)

**Két revolver** szinkronkódokkal és várakozásokkal:

![Két revolveres eszterga, bal és jobb program](docs/kepek/ket-revolver.png)

**Esztergamaró** B és C tengellyel:

![Esztergamaró térbeli nézetben](docs/kepek/esztergamaro.png)

**Választható stílusok**: GNOME-os, KDE-s, Windows 11-es, és három Windows XP-s (Luna kék, Luna ezüst, klasszikus):

![Hat stílus egymás mellett](docs/kepek/stilusok.png)

## A felület

- **Közös fülsor legfelül**: minden nyitott program egy sorban van, eszterga és maró vegyesen, minden nézetben látszik. Kattintásra a gép, a rajz, a szerszámok és a nyersdarab együtt vált. Két revolvernél az összetartozó bal és jobb program egy fül.
- **Útvonal a kód fölött**: mindig látszik, melyik mappából, melyik gépről való a program, az azonos nevű füleken is. Dupla kattintásra a mappa a vágólapra kerül, Windowson és Linuxon egy ikon a fájlkezelőben nyitja meg.
- **Gépválasztó** a fejlécben: a gépből jön az üzemmód, a revolverek száma és a nézet. A gép a programhoz tartozik: választáskor csak az elöl lévő program gépe változik. Megnyitáskor a program felismeri, hogy eszterga- vagy maróprogram.
- **Menüsor** hat menüvel, telefonon ugyanez a ☰ gombbal. **Kereső** (Ctrl+K): elég beírni, mit szeretnél. Külön **Program mentése** (csak a G-kód) és **Projekt mentése** (minden egy fájlban).
- **Programok szétválogatása** (Fájl menü): a gépről egyetlen fájlba kimentett összes program O-számonként külön, kiterjesztés nélküli fájlba kerül az eredeti mellé. Előbb listát mutat, a meglévő, eltérő fájlt csak kérésre írja felül, és szól, ha a kimentés vége hiányozhat.
- **Program fényképről** (Fájl menü): papírról vagy a gép képernyőjéről olvas be programot, a készüléken, internet nélkül. A két hasábos képernyőt magától szétszedi, több képnél az átfedő sorokat egyszer veszi be, a bizonytalan sorokat sárgával jelöli.
- **Legutóbbi fájlok** (Fájl menü): az utolsó 12 megnyitott vagy elmentett program, névvel és mappával. Csak az adott gépen tárolódik.
- **Elrendezés**: a program a rajz mellett vagy alatt, minden üzemmódban; a gombján jobb klikkre a nézetek. A nézetkocka lapjai síkbeli, a sarkai térbeli nézetet adnak.
- **Minden visszaállítása** (Beállítások, Adatmappa fül): tiszta lap, mint az első indításkor. A programfájlok megmaradnak, az előző állapot egy gombbal visszatölthető.
- **Beállítólap** (Fájl menü): nyomtatható lap a darab méretezhető skiccével, a nyersdarab és a kész darab különbségével, az alapanyaggal, a lapkák beállított állásával és a szerszámlistával. A méreteket te rakod fel, és kézzel át is írhatod. Nagy darabnál elég a fele, a nyersdarab elrejthető, a vonalak vastagsága és színe állítható.
- **Projektfájl** (Fájl menü): egy teljesen beállított megmunkálás egyetlen `.cncproj` fájlban, programokkal, alprogramokkal, makrókkal, szerszámokkal, nyersdarabbal. A Ctrl+S mindig a projektet menti, ugyanabba a fájlba (csak a programot a Ctrl+Shift+S), bezáráskor a géplistából is eltűnik. A *Főprogram behívása* egy külön beállított alprogram fölé teszi a főprogramot, a beállításokkal együtt; a *Termékek a projektben* alatt több termék is lehet, mindegyik saját nyersdarabbal és szerszámozással, a kiválasztó makró váltja őket.
- **Kipattintható alsó panel**: a makrók, a szerszámtábla és a többi fül külön, húzható és méretezhető ablakban vagy teljes képernyőn.
- **Kártyák**: a köztük lévő rés húzható, dupla kattintásra visszaáll az alapméret.
- **Lejátszócsík**: a szerszámok időarányosan, két revolvernél két sávban, a várakozásokkal és a szinkronkódokkal.
- **Nyersdarab** (Program menü, nem kötelező): esztergán rúd, cső vagy rajzolt alak, marón tégla, henger (furattal), fekvő rúd vagy rajzolt forgástest, a méret a pályából is felvehető. **STEP fájlból** (.stp, .step) is felvehető: a program megkeresi a forgástengelyt, és a metszetből szerkeszthető kontúrt csinál. A rajzolt alakhoz fotó, műszaki rajz vagy PDF lapja tehető a háttérbe, ami kiegyenesíthető, két ismert pontból méretre állítható és körberajzolható. A programhoz tartozik, de a gép alapértelmezettje is lehet. Kész alakhoz is adhatók pontok, és több különálló test is rajzolható. A rajzolt alak sarokrádiusszal, letöréssel, `.alak` fájlba menthető, megfordítható; átvehető egy másik megnyitott program kész darabja is. A nyersen maradt és a megmunkált felület más színű.
- **Kész darab modellje** (STEP fájlból): kattintással beforgatható (hengerre kattintva Z tengelyre kerül, újra kattintva átfordul, aztán homlok és C nulla), a kontúrja a tervezőasztalra kerül, ahonnan nagyolás és simítás készül rá. **Marón** a testen kattintasz a furatokra és a falakra, ebből fúrás és kontúrmarás lesz. A megmunkált darab mindkettőn **összehasonlítható** vele: színek mutatják, hol jó, hol maradt anyag és hol mart bele, mm-ben.
- **Megmunkált darab marón**: téglatest, henger, X irányban fekvő rúd (osztófejhez, A tengellyel) vagy esztergált alak, amiből a szerszámtábla szerinti szerszámok döntött asztallal is anyagot vesznek le (fúrás, marás, letörés és furatmarás körinterpolációval, alakos maró). Gyorsjárat az anyagba: figyelmeztet. Program nélkül is látszik, így STEP-ből vett esztergált darabra is tervezhetsz furatokat.
- **Metszet marón**: a mart darab az XZ, YZ vagy XY sík mentén elmetszhető, a sík eltolható, elforgatható, és a furatok közepére ugrik; negyed kivágás is van.
- **Alakos szerszám** marón: a rajzolt vagy táblázatban megadott profil szerint vesz le anyagot, oldalra marva, fúrva és visszafelé húzva is (T-horony, lépcsős furat, hátoldali sorjázás). Ha a szerszámot másik H-val hívja a program, a két hossz különbségét is figyelembe veszi.
- **Nyersdarab felülnézetben rajzolva** (maró): bármilyen zárt alak lyukakkal és lekerekítésekkel, megadott magassággal.
- **Áttetsző darab** (Nézet menü, jobb klikk): a térbeli rajzon a belső furatok és falak is látszanak. Az **élek megjelenítése** feketével kihúzza a sarkokat és a furatok peremét.
- **Forgatás a kurzor alatti pont körül**: ahol megfogod a darabot, az a pont marad egy helyben.
- **Tizedesvessző és tizedespont** is jó minden számmezőben, és **képletet** is beírhatsz: `5-2`, `8*2,2`, `(120-35)/2`.
- **Döntött asztal** (Döntés gomb): a furatok a darabon a helyükön látszanak, vagy a gép valós mozgása, dőlő asztallal. Az A tengely forgáspontját a program a döntött furatokból és a darab alakjából meg is keresi.
- **Alsó panel**: mondat adatai, szerszámok, makrók, szerszámtábla, alprogramok, jelzések. Az aktív fülre kattintva összecsukódik. A fülek alul maradnak, a panel fölöttük nyílik; a Bezárás gombbal, telefonon lefelé húzva is záródik.
- **Metszet**: a nyersdarab térben egészben, félnézet–félmetszetben vagy teljes metszetben, hogy a belsejében is látszódjon a pálya.
- **Két revolver**: a rajz két oldalon, **egy oldalra tükrözve** (a két pálya külön színnel, ugyanazon a félen) vagy külön rajzon. A kódok a rajz alatt, a két oldalán (húzással állítható szélességgel) vagy egyetlen kártyán, Bal / Jobb váltóval: a felső sáv elrendezés gombja vagy a Nézet menü.
- **Alprogramok egymás mellett**: két revolvernél a bal és a jobb oldal azonos számú alprogramja együtt nyílik meg, és bármelyik oldalon másik választható. Így a szinkronkódjaik együtt vizsgálhatók.
- **Pálya szerkesztése a rajzon** (Ctrl+E): vonalak és sarkok kijelölése kattintással vagy AutoCAD-szerű kerettel, húzás, eltolás számmal több tengelyen egyszerre, forgatás, méretezés, törlés, lekerekítés, letörés. A kód követi a rajzot, és csak akkor íródik át, ha az ellenőrzés szerint pontosan a kívánt pálya jön ki. **Offset** ugyanitt: kijelölt szakasz vagy zárt kontúr nagyítása, kicsinyítése adott távolsággal, az eredeti átírásával vagy megtartásával, több fogásban is.
- **Kontúr eltolása** (Szerkesztés menü): a kontúr elejét és végét be is írhatod sorszámmal vagy N számmal, vagy kijelölheted a rajzon, illetve a kódban. **Másolással** az eredeti is megmarad: egy vagy több eltolt példány kerül elé vagy utána, köztük kiállással. Simító kontúrból nagyoló fogások is készíthetők: *Másolás*, *Helye: Elé (nagyolás)*; a legjobban eltolt fogással kezd, a végén jön az eredeti. Esztergán az X eltolás átmérőben (Ø) vagy sugárban (R) is megadható.
- **Buborék**: a futó mondat adatai a szerszám mellett vagy lent, a Mondat fülön látszanak, vagy kikapcsolhatók.
- **A megnyitott fájl figyelése**: ha a lemezen vagy a pendrive-on megváltozik, szól, megmutatja az eltérést, és egy gombbal frissít.
- **Megállás-próba** (Program menü): végigpróbálja a makró számlálókhoz (például lapkacsere) kötött `#3000` riasztásokat, és megmutatja, hogy ha az egyik oldal kiáll, a másik vár vagy tovább dolgozik. A makrótáblázat nem változik.
- **Összehasonlítás**: egymás mellett szerkeszthetően, vagy egy oszlopban, csak az eltérésekkel.
- **Stílus és színek** (Nézet menü): LemonNC, Windows klasszikus, GNOME-os, KDE-s vagy Windows 11-es forma, sötét és világos változatban, akár a rendszer beállításához igazodva; ettől függetlenül kész színvilágok (köztük Windows XP, a hozzá illő gombokkal és buborékokkal), minden szín külön is átírható, és saját színvilágként elmenthető.
- **Számológép** és vágósebesség-számoló egy ablakban (Eszközök menü).
- **Telefonon nézetválasztó** a felső sávban: rajz, egy vagy két program, bármilyen párosításban. Állóban a két program a rajz alatt, fektetve a két oldalán van.
- **Telefonon saját fájltallózó**: a megadott mappákban lapoz, oldalanként megjegyzi, hol jártál, és egy érintéssel bezárható. A telefon tallózója is elérhető belőle.
- **Telefonon saját billentyűzet**: a kódhoz CNC-billentyűzet (egy sorra koppintva a műveletei jönnek elő, másodszorra az írás), a számmezőkhöz számbillentyűzet, ami nem takarja ki az ablakot.
- **Szerszámpálya elrejtése** (Nézet menü, jobb klikk): csak a darab látszik.
- **Szerszámtábla esztergán** (alsó fül vagy Program menü): szerszámonként megadható a rajzolt lapka alakja (rombusz, háromszög, négyzet, kör, beszúró, fúró), mérete, csúcssugara, állásszöge és a szár. A programozott pont az elméleti csúcs. A beszúró dönthető is. Ha van nyersdarab, az anyagleválasztás is a megadott lapkát követi. A szár ütközését a program nem figyeli.
- **Szerszámok a program megjegyzéséből**: a szerszámhívás sorában lévő zárójeles szöveg lesz a szerszám neve, és ebből jön marón az átmérő és a csúcs alakja, esztergán a lapka alakja (például `T0101 (CNMG 120408)`). Amit beírsz, az az erősebb.
- **Szerszámnév átírása a programban is**: a táblázatban átírt név a szerszámhívás zárójeles szövegét is cseréli.
- **Külön korrekciók esztergán**: a T0404 és a T0405 külön alakot és helyzetet kaphat, például egy beszúró két bemért sarkához.
- **Alakos esztergalapka**: a körvonala pontokkal rajzolható, sarokrádiusszal; az anyagleválasztás és a kész kontúr a homorú részeket is követi.
- **Tervezőasztal** (Eszközök menü): önálló rajzlap felülnézetben vagy esztergált darabhoz Z–X síkban, átmérőben. Pontos ugrás végpontra, metszésre, érintőre; levágás, lekerekítés, párhuzamos, tükrözés, sokszorozás; távolság- és szögmérés; több háttérkép papírrajz átrajzolásához.
- **Méretek, amelyekhez a rajz igazodik**: a szám átírható, a méretek tartják egymást, az elemek lakattal rögzíthetők, az összeérő pontok együtt mozdulnak. Egy gombbal az összes méret felrakható.
- **A rajz mentése**: saját `.rajz` formátumban, DXF-ben, méretarányos PDF-ben (céglogóval is) és a projektfájlban.
- **Megmunkálás a rajzból**: marón fúrás pontokra és körökre, kontúrmarás kívül, belül vagy a vonalon; esztergán nagyolás G71 / G72 ciklussal és G70 simítással, vagy csak simítás G41 / G42-vel vagy a csúcssugárral átszámolva. Ha a rajz változik, egy gombbal frissül a programban.
- **Gravírozás marón**: rajzolt vonal, szöveg, DXF vagy kétszínű képből készült vonal a darab felülnézetén, ebből programrész szerszámcserével, több fogással.
- **Szöveg gravírozása**: körvonallal, kitöltve vagy egyetlen vonallal, több sorban, köríven vagy rajzolt görbén is; beépített kézírásos betűkkel, bármelyik telepített betűtípussal vagy betűfájllal. Utólag is átírható.
- **Domborzat és árnyalat**: fényképből változó mélységű vonalak, magasságképből vagy STL-ből domborzat, állítható mélységgel, több fogással. A szimuláció több százezer soros programot is elbír.
- **Beállítólap marón**: méretezhető rajzok választható nézetekben és metszetekkel.
- **Beállítólap**: bármelyik szerszám levehető a lapról, a program nem változik.
- **Szerszámozás programonként**: a szerszámtábla a programhoz és a géphez tartozik, magától megjegyzi. Átvehető másik programból, névvel menthető, és megadható a gép alapja, amiből az új programok indulnak.
- **G41/G42 sugárkorrekció**: a programozott kontúr mellett látszik a szerszám tényleges, sugárral eltolt útja, marón és esztergán is, és a szerszám ezen halad. A sugár a szerszámtáblából jön (marón a programban lévő D szám szerinti sor átmérőjének fele vagy a D sugár, D nélkül a szerszám saját sora, esztergán a lapka csúcssugara). Szól, ha a szerszám nem fér el egy belső sarokban vagy ívben.
- **Ablakok**: gépen minden ablak a fejlécénél fogva odébb húzható, a fejlécre dupla kattintás visszateszi a helyére. Telefonon a rendszer Vissza gombja előbb a nyitott menüt vagy ablakot zárja be.
- **Adatdobozok a rajzon**: a futó és a rákattintott mondat adatai a szerszám mellett vagy rögzítve, a rajz szélén jelennek meg. A rögzített doboz odébb húzható, dupla kattintásra visszakerül a helyére. Kikapcsolt buboréknál a rákattintott mondat adatai is rögzítve látszanak.
- **Kész kontúr** esztergán (Nézet menü): mutatja, milyen kontúrt ad a programozott út a beállított lapka alakjával. Nem anyagleválasztás: minden fogás a sajátját mutatja. Alapból ki van kapcsolva; ahhoz a szerszámhoz látszik, amelyiknek a lapkája meg van adva a Szerszámtáblában.
- **Betűméret** a szerkesztőben: Ctrl + görgő.
- **Mérés célkereszttel**: egérrel vékony szálkereszt jelenik meg a kéz helyett, és kattintás előtt látszik, melyik pontra ugrik (végpont, nullpont, ívközép vagy a pálya egy pontja), a koordinátájával és az első ponttól mért távolsággal. Shifttel nem ugrik pontra, görgővel nagyítható, Esc: vége. Ugyanez a célkereszt jelenik meg a kontúr eltolásánál is, ott a kijelölendő elem emelkedik ki a sorával együtt. Sima nézetben az egér alatti pályaszakasz halványan kiemelkedik.
- **Nyersdarab a program fejlécében**, megjegyzéssel: `(NYERS D60 X 105)`, furattal és homlok Z-vel: `(NYERS D304 X 62 FURAT D100 Z62)`.

### Mozdulatok

| Mozdulat | Mit csinál |
|---|---|
| Húzás | mozgatás |
| Görgő, két ujj széthúzása | nagyítás |
| Jobb gombbal húzás, két ujjal húzás | térbeli forgatás |
| Shift + jobb gombbal húzás | forgatás a síkban |
| dupla kattintás a görgővel | illesztés |
| *Nézet → Egér a rajzokon* | átállítva a jobb gomb mozgat, a lenyomott görgő forgat |
| Kattintás a pályán | kijelöli a sort a kódban |
| Dupla kattintás a pályán | a szimuláció és a kód is odaugrik |
| Dupla kattintás máshol a rajzon | illesztés |
| Jobb klikk, hosszú nyomás | menü (a fülön és a programkártya felső sávjában; az aktív fülre kattintva is megnyílik) |
| Dupla kattintás a kódban | a szimuláció odaugrik |

Billentyűk: F5 vagy szóköz lejátszás és megállítás (a szóköz akkor, ha nem a kódban áll a kurzor), Shift+F5 vissza a program elejére, F10 / Shift+F10 következő / előző mondat, F9 sor kiértékelése, Ctrl+K kereső, Ctrl+G ugrás sorra vagy N számra. A teljes lista a Súgó menüben.

## Mit tud a számoló rész?

G0–G3, G28, G50, G53–G59, G96/G97, G98/G99, G10, alprogramok (M98, G65), makrók (`#`, IF, WHILE, GOTO), esztergaciklusok (G70–G76, G90/G92/G94), két revolver szinkronnal, marós fúróciklusok, B/C tengelyes esztergamarás, Sinumerik programok, program beolvasása fényképről. Részletesen: [HOGYAN-MUKODIK.md](HOGYAN-MUKODIK.md).

Nem szimulált többek között: döntött sík és TCP (G68.2, G43.4), esztergamarón a G83–G89 és a G7.1. Az anyagleválasztás esztergán és marón látszik, esztergamarón nem. Ütközést csak a gyorsjárat és a nyersdarab között vizsgál.

## Fejlesztés

Az útmutató szövege a `docs/UTMUTATO.md` fájlban van, a képei a `docs/utmutato` mappában; a fordítás ebből készíti a programban megnyíló változatot is.

```bash
npm install
npm test           # önellenőrzés
npm run build      # src -> www
npm start          # asztali változat (Electron)
npm run dist:linux # AppImage + pacman
npm run dist:win   # Windows (Tauri)
```

Minden feltöltés után a GitHub Actions újrafordít minden változatot, és frissíti a letöltéseket.

- **Aláírás:** hogy az új APK frissítésként települjön, az `ANDROID_SIGNING` titkot ebben a repóban is fel kell venni (Settings → Secrets and variables → Actions).
- **APK:** release típusú, tehát nem hibakereshető, kódtömörítés nélkül.
- **Webes változat:** a `gh-pages` ágon készül el. A [pbalee.github.io/Eszterga](https://pbalee.github.io/Eszterga/) címre az Eszterga repó `web.yml` feladata veszi át, naponta.

```
src/cnc/            számoló rész: értelmezők, ciklusok, makrók, idővonal, nyersdarab
src/app.js          programok, fülek, mentés, lejátszás, alprogramok, beállítások
src/ui/shell.js     a felület kerete: menü, kereső, elrendezés, lejátszócsík, panel, kocka, színek
src/ui/simview.js   eszterga rajza · src/ui/millview.js  maró és esztergamaró rajza
src/ui/blankedit.js nyersdarab rajzolója · src/ui/blankimg.js  háttérkép a körberajzoláshoz
src/ui/stepimport.js, src/ui/meshview.js, src/cnc/step3d.js  STEP test beforgatása · src/ui/model.js, src/cnc/model.js  kész darab, összehasonlítás · src/ui/millmodel.js, src/cnc/feat3d.js, src/ui/meshstore.js  ugyanez marón · src/ui/pdfpick.js  PDF lapja a háttérbe
src/ui/revolve.js   esztergált darab térben · src/ui/solid.js  mart darab (WebGL2)
src/cnc/pathedit.js, src/ui/pathedit.js  a pálya szerkesztése a rajzon
src/cnc/offset.js                        a kontúr offsetje (párhuzamos kontúr)
src/cnc/findpivot.js  döntött asztal forgáspontjának keresése
src/cnc/splitprog.js, src/ui/splitfile.js  egy fájlba kimentett programok szétválogatása
src/ui/ocr.js, src/cnc/paddle.js, ocrmerge.js, ocrfix.js  program fényképről
src/ui/diskwatch.js  a megnyitott fájlok figyelése · src/ui/appfile.js  a program saját fájljai
src/ui/toollist.js  beállítólap, szerszámlista · src/ui/sketch.js  a lap méretezett skicce
src/ui/desk.js      tervezőasztal · src/cnc/geom2d.js  síkgeometria · src/cnc/dims.js  méretek
src/cnc/constrain.js  egymást tartó méretek, lakat · src/cnc/drawio.js  .rajz, DXF, PDF
src/cnc/machining.js, src/cnc/turning.js  fúrás, kontúrmarás, nagyolás és simítás a rajzból
src/ui/engrave.js, src/cnc/engrave.js  gravírozás · src/cnc/imgtrace.js, relief.js  kép, domborzat
src/ui/fonts.js     betűtípusok · src/ui/millsketch.js  beállítólap marón
src/ui/project.js   projektfájl · src/ui/tooling.js  szerszámozás programonként
src/ui/keypad.js    CNC-billentyűzet · src/ui/calculator.js  számológép
src/ui/themes.js    színvilágok · src/app.css  megjelenés
src/platform/       fájlkezelés: böngésző, Electron, Tauri, Android
```

## Licenc

A LemonNC saját kódja MIT-licencű (Copyright (c) 2026-2027 pbalee), lásd a [LICENSE](LICENSE) fájlt. A program „ahogy van” (AS IS) kerül átadásra, mindennemű garancia nélkül.

A külső komponensek teljes licencszövege:

- [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md): minden, ami a programba kerül (szerkesztő, szövegfelismerő, betűtípusok, keretrendszerek)
- [THIRD-PARTY-WINDOWS.md](THIRD-PARTY-WINDOWS.md): a Windows-változat Rust-csomagjai
- [THIRD-PARTY-ANDROID.md](THIRD-PARTY-ANDROID.md): az APK könyvtárai

| Komponens | Mire | Licenc |
|---|---|---|
| CodeMirror 6 és függőségei | kódszerkesztő | MIT |
| Electron (Chromium, Node.js) | Linux és kompatibilis Windows-változat | MIT (Chromium: BSD és mások) |
| Tauri és függőségei | Windows-változat | MIT / Apache 2.0 (néhány: MPL-2.0, Unicode-3.0, BSD, Zlib) |
| Capacitor, AndroidX, Apache Cordova | Android-változat | MIT / Apache 2.0 |
| PDF.js (benne core-js és OpenJPEG) | PDF lapja a háttérbe | Apache 2.0 (MIT, BSD-2-Clause) |
| occt-import-js, Open CASCADE Technology | STEP fájlok beolvasása, külön, cserélhető fájlokban (`step-occt.*`) | LGPL 2.1, az Open CASCADE kivételével |
| PaddleOCR modellek (PP-OCRv3 és a RapidOCR kiadásából PP-OCRv6, latin betűkre szűkítve), Tesseract | program fényképről | Apache 2.0 |
| ONNX Runtime Web | a felismerő futtatása | MIT |
| Emscripten, musl, libc++ | a WebAssembly-részek futtatókönyvtárai | MIT, Apache 2.0 az LLVM kivétellel |
| Barlow, Inter, JetBrains Mono | a felület betűi | SIL OFL 1.1 |
| Caveat, Dancing Script, Great Vibes | kézírásos betűk a gravírozáshoz és a tervezőasztalhoz | SIL OFL 1.1 |

### A témák eredete

A témák **csak színértékeket** tartalmaznak (háttér, betű, kiemelés), saját kódként újra megadva – más projektből forráskód nem került át. A szabad palettákon alapuló témák eredete:

| Téma | Eredeti paletta | Licenc |
|---|---|---|
| Dracula | draculatheme.com (Zeno Rocha) | MIT |
| Nord | nordtheme.com (Arctic Ice Studio / Sven Greb) | MIT |
| Solarized világos / sötét | ethanschoonover.com/solarized (Ethan Schoonover) | MIT |
| Gruvbox | github.com/morhetz/gruvbox (Pavel Pertsev) | MIT/X11 |
| Catppuccin Latte / Mocha | catppuccin.com | MIT |
| Tokyo Night | github.com/enkia/tokyo-night-vscode-theme | MIT |
| One Dark | az Atom szerkesztő One Dark témája (GitHub) | MIT |
| Monokai | Wimer Hazenberg színsémája | színséma – csak a színek |
| VS Code | a Visual Studio Code „Dark+” témája (Microsoft) | MIT (a VS Code nyílt forrású része) |
| Notepad++ | a Notepad++ alapértelmezett színezése | csak a színek |

A GNOME-os, KDE-s, Windows 11-es és Windows XP-s stílus, valamint a vezérlők és programok nevét viselő színvilágok (pl. Fanuc, Mazatrol, Siemens Sinumerik, Heidenhain, Okuma OSP, Haas, EdgeCAM, Notepad++, VS Code) csak hangulatukban idézik az eredetit: logót, képernyőképet, gyári grafikát nem tartalmaznak. Az ikon és az indítókép saját rajz, ugyanez az MIT-licenc vonatkozik rájuk.

### Függetlenség

A LemonNC független fejlesztésű termék. Nem áll kapcsolatban, partnerségben vagy jóváhagyási viszonyban a benne megnevezett vezérlő-, gép- és szoftvergyártókkal. A nevek és védjegyek a jogtulajdonosaikéi, itt csak a programformátumot vagy egy színvilág hangulatát jelölik. A mellékelt példaprogramok kitaláltak.

### Adatkezelés

A program nem küld adatot sehová: nincs benne statisztika, reklám vagy fiók. A programok és a beállítások a saját gépeden maradnak. Androidon csak a kiválasztott fájlokat és mappákat éri el, és a felhős mentés ki van kapcsolva. Az INTERNET engedélyt a Capacitor keret hozza magával, a program nem használja.
