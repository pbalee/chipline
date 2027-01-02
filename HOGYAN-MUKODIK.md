# Hogyan működik a LemonNC?

Ez a leírás azt mutatja be, mi történik a program belsejében: hogyan lesz egy NC programból kirajzolt pálya, idő és technológiai adat. A használatról a [README](README.md) szól.

Érvényes a **0.81.0**-s verzióra.

---

## Röviden

A program lényege egy **„virtuális vezérlő”**: ugyanazt csinálja, mint a gép vezérlője – soronként olvassa a programot, számolja a makrókat, nyilvántartja a modális állapotot –, csak a motorok mozgatása helyett **vonalakat rajzol** és **időt számol**.

A CNC-s rész (értelmező, makrószámolás, kinematika, ciklusok, rajzolás) teljesen saját kód, ebben a projektben készült – kb. 5200 sor JavaScript (a felülettel együtt kb. 15000). Kész CNC-értelmezőt vagy szimulációs könyvtárat nem használ.

```
 NC program (szöveg)
        │
        ▼
 1. Sorok felbontása ........... parse.js     „G1 X25. F0.2” → G=1, X=25, F=0.2
        │
        ▼
 2. Kifejezések ................ expr.js      #510=[#501+1]*COS[30]
        │
        ▼
 3. Virtuális vezérlő .......... interp.js    (eszterga)
                                 lathecycles.js  esztergaciklusok (G70–G76, G90/G92/G94)
                                 mill.js      (maró, esztergamaró)
        │   modális állapot, változók, ugrások, alprogramok, ciklusok
        ▼
 4. Mozgás-szakaszok ........... honnan → hová, típus, ív, idő
        │
        ▼
 5. Idővonal ................... timeline.js  két csatorna, szinkronkódok
                                 stock.js     nyersdarab: anyagleválasztás, gyorsjárat az anyagba
                                 checks.js    határértékek (G96 korlát, gyanús F, ref. pont)
        │
        ▼
 6. Rajzolás ................... simview.js (2D), millview.js (3D)
```

---

## 1. Sorok felbontása (`src/cnc/parse.js`)

Minden sort **betű–érték párokra** bont:

```
N100 G1 X25.368 Z-38.392 F0.2 (SIMITAS)
 →  N=100 · G=1 · X=25.368 · Z=-38.392 · F=0.2 · megjegyzés: „SIMITAS”
```

- A megjegyzéseket – az egymásba ágyazottakat is, pl. `(KES ( R0.8))` – külön teszi.
- Felismeri a programszámot: `O1234`, `:1234`, Mazak-módra `<O0071.G>`.
- Az értékek lehetnek kifejezések is (`X[#500+2.]`) – ezeket a 2. lépés számolja ki, amikor a sor sorra kerül.
- A makró-utasításokat (`#1=…`, `IF […] GOTO`, `IF […] THEN`, `WHILE […] DO1`, `END1`, `GOTO`) külön utasításként jelöli.

Ez a lépés még nem számol semmit, csak „mondatokra” bontja a programot.

## 2. Makró-kifejezések (`src/cnc/expr.js`)

Egy kis, saját **kifejezés-értelmező** (számológép), ami a Fanuc Custom Macro B szabályai szerint számol:

- műveleti sorrend: először a zárójelek és a függvények, aztán `*` `/` `MOD`, aztán `+` `-`, aztán az összehasonlítások (`EQ` `NE` `GT` `GE` `LT` `LE`), végül a logikai `AND`, majd `OR` `XOR` – így az `IF [#1 GT 5 AND #2 EQ 0]` a várt módon működik;
- függvények: `SIN COS TAN ATAN ASIN ACOS SQRT ABS ROUND FIX FUP LN EXP BIN BCD`…;
- változó a változóban: `#[#1+100]`;
- előjeles zárójeles érték a címek után: `Z-[#110+2]`;
- **üres** változó (`#0`, értékadás nélküli `#`) külön kezelve, ahogy a vezérlőn: számolásban 0-nak számít (üres + 5 = 5), de az `EQ` / `NE` összehasonlításban az üres nem azonos a 0-val – és a program jelzi, ha egy változót érték nélkül olvas.

A kifejezést előbb egy kis fává alakítja (pl. `[#501+1]*COS[30]` → szorzás(összeadás(#501, 1), COS(30))), majd ezt a fát értékeli ki. Ugyanezt a fát használja az **fx** ablak is: onnan tudja megmutatni a részeredményeket belülről kifelé.

## 3. A virtuális vezérlő (`src/cnc/interp.js`, `src/cnc/mill.js`)

Ez a program szíve. Soronként végrehajtja a programot, és pontosan azt tartja nyilván, amit egy valódi vezérlő:

| Mit tart nyilván | Példa |
|---|---|
| **Modális állapot** | G0/G1/G2/G3, modális esztergaciklus (G90/G92/G94), G90/G91, G17/G18/G19, G54…, G94/G95, G96/G97, F, S, aktív szerszám, G68 forgatás, G12.1 polár mód, marómód / esztergamód, X átmérő vagy sugár (G10.9) |
| **Változótábla** | lokális `#1–#33` (alprogramonként saját), közös `#100…`, tartós `#500…`, rendszerváltozók (`#4001…` modális adatok, `#5001…` / `#5021…` pozíciók, nullpontok `#5221…`, szerszámtábla `#60000+T`…) |
| **Pozíció** | a szerszámcsúcs gépkoordinátában (X Y Z, A/B/C) |
| **Hol tart** | melyik sornál, és alprogram-hívásnál a visszatérési pont (hívási verem) |

### Ugrások és ciklusok

A `GOTO`, a `WHILE` és az `IF` csak azt állítja át, **honnan olvassa a következő sort** – mint a vezérlő:

- `GOTO n`: előre keres a jelenlegi helytől, ha nincs, a program elejétől (Fanuc szerint);
- `WHILE […] DO1 … END1`: az `END1`-nél visszaugrik a `WHILE`-ra, amíg a feltétel igaz;
- végtelen ciklus ellen lépésszám-korlát véd (néhány százezer végrehajtott mondat után figyelmeztetéssel megáll).

### Alprogramok

- `M98 P2000` / `G65 P2000 A… B…`: a vezérlő **felírja, hová kell visszatérnie**, és az alprogram első sorára ugrik; `M99`-nél visszatér. `M98 P30002` = háromszor az O0002.
- `G65` a paramétereket a lokális változókba teszi (A→#1, B→#2, …, X→#24…), és az alprogram saját lokális változókat kap.
- Az alprogramot a program **előre megkeresi**: ugyanebben a fájlban → a főprogram mappájában → a gép könyvtárában → a megadott alprogram-mappákban → a kézzel betöltöttek között – az alprogramokból hívottakat is. A változóval hívott alprogramot (`M98 P#501`) csak a futás közben lehet tudni: ha a szimuláció ilyet nem talál, a program megkeresi és még egyszer lefuttatja a szimulációt. Egy mappán belül előbb a fájlnév (pontos név, majd a név eleje bármilyen kiterjesztéssel), végül a fájlok tartalma (O-szám a fájl elején) alapján.
- Minden végrehajtott mondatnál feljegyzi, **melyik programban és melyik sorában** jár (és a hívó sort a főprogramban). Ebből tudja a lejátszás, hogy a főprogramban a hívó sort emelje ki, és a kódpanel alján megmutassa a futó alprogramot a futó sorral.

### Mozgásból szakasz

Minden mozgó mondatból egy vagy több **szakasz** lesz:

- honnan → hová (gépkoordinátában), típus: gyorsjárat, előtolás, ív, referenciapont;
- ívnél a középpont, a sugár és a szög (az `R` vagy az `I J K` alapján, a munkasíkban);
- **idő** = út / előtolás. `G95`-nél az előtolás mm/ford × fordulat; `G96`-nál a fordulat az **aktuális átmérőn** számolva (n = Vc·1000 / (π·D)), a `G50` / `G92 S` korláttal; a gyorsjárat és a szerszámcsere ideje a gép beállításaiból.

### Esztergaciklusok (`src/cnc/lathecycles.js`)

A ciklusok pályáját egy közös modul számolja; az esztergán (`interp.js`) és az esztergamarón (`mill.js`) ugyanazt használják. A modul csak geometriát ad vissza („gyorsjárat ide, előtolás oda”), az időt és a rajzot az értelmező számolja belőle.

A `G71` (hossz-nagyolás) és `G72` (homlok-nagyolás) ciklusoknál a program:

1. kiolvassa a P…Q mondatok kontúrját (egyenesek, ívek pontokra bontva),
2. hozzáadja a ráhagyást (U, W),
3. kiszámolja a fogásokat a megadott mélységgel: minden szinten megkeresi, hol van még anyag a kontúr és a kezdőpont között (zsebben több szakasz is lehet), a kezdőpontból gyorsjárattal a fogásra, előtolással a kontúrig, 45°-os visszahúzás (R), majd gyorsjárattal vissza,
   **Zsebes kontúrnál (II. típus)** a Fanuc leírása szerint a kezdőponthoz legközelebbi zsebet teljesen kinagyolja, csak utána megy a következőre: a zsebbe előtolással, a kontúr mentén megy le és jön ki, két zseb között pedig gyorsjárattal a már lemunkált szint fölött (R visszahúzással) halad át. Ha a P mondatban nincs X és Z is (I. típus), a program jelzi, hogy a vezérlő így nem nagyolná a zsebet,
4. végül a ráhagyással végigmegy a kontúron, és visszaáll a kezdőpontba.

A ciklus után a végrehajtás a Q mondat utáni sorral folytatódik (a kontúr mondatai nem futnak le még egyszer).

- `G73`: a kontúr többször, az első fogásnál a teljes eltolással (U, W az első mondatban), fogásonként egyre közelebb, végül a ráhagyással.
- `G70`: a P…Q kontúr úgy, ahogy programozva van (az ottani F-ekkel), majd vissza a kezdőpontba.
- `G74` / `G75`: csipegetés Z-ben (homlok, fúrás) illetve X-ben (beszúrás), minden fogás után R visszahúzással, a másik tengely mentén eltolva. A P és Q tizedespont nélkül mikron.
- `G76`: menetvágás; az n-edik fogás mélysége Δd·√n (legalább a megadott legkisebb fogás), a menetmélységig, utána a simító fogások. A fogásokon az előtolás = menetemelkedés fordulatonként.
- `G90` / `G94` / `G92`: egyfogásos, modális ciklusok – a következő csak X-et (vagy Z-t) tartalmazó mondat ugyanazt a ciklust ismétli más méretre, amíg G0/G1/G2/G3 nem jön.

A `G33` menetvágás (esztergamarón) egyenes, a fordulathoz kötött előtolással.

### Esztergamaró: tengelyek és forgatások

- **X átmérőben** (vagy `G10.9 X0` után sugárban) – belül mindig sugárban számol.
- **B** a marófej döntése: B0 = vízszintes, a főorsó felé; B90 = függőleges; B180 = az ellenorsó felé. Ebből számolja a szerszám tengelyét (a rajzon a szerszám ennek megfelelően dől).
- **C** az orsó elfordulása. A **munkadarab nézet** a pályát −C-vel visszaforgatja, így a palástra és a homlokra mart elemek a darabon a helyükön látszanak.
- **G68 X Y Z I J K R**: koordináta-forgatás tetszőleges tengely körül (Rodrigues-képlettel). Ezért kerül a B90-es palástmarás vagy a B180-as ellenorsós gravírozás a helyére.
- **G12.1 polárinterpoláció**: a homloksíkban megadott egyenes / ív (X és C mint két lineáris tengely) gépi X sugárra és C szögre bontva.
- **Fő- és ellenorsó** (M901 / M902): az ellenorsós műveleteket a munkadarab nézet tükrözi (Z), és a darab hosszával eltolja – a hosszt a leszúrásból magától kiszámolja.
- **Két csatorna**: a `G109 L1` (felső fej) és a `G109 L2` (alsó revolver) rész külön, saját vezérlővel fut; az alsó revolver pályája a forgástengely alatt látszik.

### Marógép (5 tengely, A/C)

A pozíciót **gépkoordinátában** követi, a nullpontok (`G54…`, `G54.1 P…`, `G10 L2 / L20`) a változótáblából jönnek. A munkadarab nézet az A és a C elforgatást a beállított forgásponton át visszaforgatja. A `#3000` riasztás megállítja a programot, és kiírja az üzenetet.

## 4. Figyelmeztetések

Ami nem egyértelmű vagy nem szimulált, azt a program **nem hagyja szó nélkül**: a kódban pirossal / sárgán aláhúzza, és a „⚠ figyelmeztetés” listába teszi. Például: érték nélkül olvasott változó, hiányzó alprogram, R-rel megadott ív, ami nem jön ki, nem szimulált ciklus (pl. G83–G89 fúróciklusok), eltérő nullpont a két oldal között, szinkronkód pár nélkül.

**Határértékek** (`src/cnc/checks.js`): a lefutott pályán a program megnézi, hogy G96 alatt van-e fordulatkorlát (G50 S) – ha nincs, és a szerszám kis átmérőre megy, kiszámolja, mekkora lenne ott a fordulat; hogy az előtolás illik-e a módhoz (fordulatonként 2 mm fölött, percenként 5 mm alatt gyanús); és hogy esztergán a szerszám nem megy-e a G28 referenciaponton túlra (ott a gép mozgástartományának a vége).

**Anyagleválasztás és gyorsjárat a nyersdarabba** (`src/cnc/stock.js`, esztergán, ha van megadva nyersdarab): a darab keresztmetszetét a program egy finom rácsra bontja (sugár × Z). A két revolver mondatait az idővonal szerinti sorrendben veszi. Ha a szerszám lapkája meg van adva, a lapka körvonalával választ le (lásd [Esztergaszerszám alakja](#esztergaszerszám-alakja-srccnclathetooljs)). Ha nincs, minden előtolásos pontban a mozgásra merőleges két irányba „benéz” (10 mm-en): amerre kevesebb az anyag, ott a szabad oldal, ahonnan a szerszám jön – arrafelé egy 10 mm-es sávot leválaszt. Ha mindkét oldalon tömör anyag van (fúrás, beszúrás), csak a csúcs helyét veszi el. Az egymás melletti fogások így együtt lefedik a leforgácsolt részt, és a kép követi a kontúrt. Egy G0 szakasz akkor hiba, ha legalább 1 mm-re az anyagban halad (a felület menti mozgás nem az). Ismert lapkánál a lapka 1 mm-rel beljebb húzott körvonala számít, nem az elméleti csúcs: kör- és lekerekített lapkánál a csúcs a lapkán kívül van, ezért téves jelzést adna.

## 5. Idővonal (`src/cnc/timeline.js`)

Két csatornánál (bal és jobb revolver, vagy felső fej és alsó revolver) mindkettőnek **saját órája** van. A program addig lépteti őket, amíg mindkettő egy **szinkronkódhoz** (esztergán M500–M599, esztergamarón M950–M999) nem ér; ott a gyorsabbik **megvárja** a másikat, és együtt mennek tovább. Így áll elő a közös idő, és ezért látszik a csúszkán, hogy egy adott pillanatban melyik szerszám hol jár.

A lejátszás ezután csak annyi: egy adott időpontra kikeresi (bináris kereséssel), melyik mondat aktív, és azon a szakaszon belül hol tart a szerszám.

## 6. Rajzolás (`src/ui/simview.js`, `src/ui/millview.js`)

- **Eszterga (2D)**: vízszintes nézetben (egy revolver) Z jobbra, X felfelé; függőlegesben a bal revolver a bal oldalon (tükrözve), a jobb a jobbon, Z felfelé. Egyetlen leképezés (`P(oldal, r, z)`) és annak megfordítása (`toWorld`) dönti el, hol jelenik meg egy pont – a mérés, a kijelölés és a nagyítás is ezen megy át. Az ívek pontokra bontva, a vonalstílus a mozgás típusa szerint (G0 piros szaggatott, G1 zöld, G28/G53 szürke pontozott).
- **Eszterga nézet forgatása**: a pont képernyőre vetítése egy 2×2-es mátrix (`M`): az alap a függőleges vagy a vízszintes kép, erre jön a gépnél megjegyzett forgatás (tetszőleges szög, Shift + jobb egérgombos húzással). A jobb egérgombos húzás ezen felül térben billent (`m.viewTilt` = [függőleges, vízszintes tengely körüli szög]): a megmunkálás síkját és a rá merőleges Y irányt a képernyő terében elfordítja, és merőlegesen vetít. Ez a sík pontjaira továbbra is egy 2×2-es (most már nem ortogonális) leképezés, ezért a pálya, a mérés és a nyersdarab rajza változatlan kóddal megy, a visszaszámolás pedig a mátrix inverzével. A térbeli pontokhoz (a nyersdarab forgástestének gyűrűi és alkotói, a kontúr két alkotója) a 2×3-as `M3` mátrix tartozik. A mérés és a kijelölés ennek a megfordításával (a mátrix transzponáltjával) számol vissza, az illesztés pedig a pálya befoglaló téglalapjának elforgatott sarkaiból.
- **Nézetek**: a rajz sarkában lévő kocka lapjai, a 3D gomb és a Nézet menü. Esztergán a nevezetes nézetek (`LATHE_VIEWS`) egyszerre állítják a kép irányát (`orient`, `viewRot`), és nullázzák a szabad forgatást; a térbeli nézetben az álló eszterga áll, a fekvő fekszik. Marón és esztergamarón a 3D nézet irányát gépenként megjegyzi (`viewPreset`). Egyrevolveres gépen (`isSingle()`) a feliratok nem mondanak bal / jobb oldalt.
- **Nyersdarab** (`src/cnc/blank.js`, `src/ui/blankedit.js`): a programhoz tartozik, ha nincs neki saját, a gép alapértelmezettje, esztergán végül a program `(NYERS …)` megjegyzése érvényes. Egyszerű fajták (rúd, cső, tégla, henger) mérettel; a rajzolt alak egy forgástest fél metszete zárt hurkokkal, sarokrádiusszal és letöréssel, olvasható szövegként `.alak` fájlba menthető.
- **Háttérkép a nyersdarab rajzolójában** (`src/ui/blankimg.js`): a kép helyét egy 2×3-as mátrix adja meg a rajz (Z, sugár) koordinátáiban, ezért nagyításkor és mozgatáskor a pontokkal együtt megy. Az *Egyenesbe* a két megjelölt pont irányát a legközelebbi tengelyhez forgatja, a *Méretre* a mért és a beírt távolság arányával nagyít, a *Helyére* eltol. A kép csak a memóriában él, fájlba nem kerül. Ugyanezt használja az alakos maró és az alakos lapka rajzolója (`toolImage`). Az alakos maró profilja a korábban választott szerszám alakjából indul (`startProfile`). Az egyélű (J) szerszámnál a profil mögötti `J` jelzi, hogy álló főorsóval nem vág: ilyenkor csak az egyoldalas test ütközését nézi (`singleBody`), az él irányát az oldalra kiállásból veszi (`sideDirs`). A főorsó állapotát minden mondat `run` mezője mutatja.
- **PDF a háttérben** (`src/ui/pdfpick.js`, `src/pdfmain.js`): a PDF.js külön fájlban van (`www/pdf.js`), és csak PDF megnyitásakor töltődik be. A kiválasztott lapból kép lesz; a lap mérete és a lépték megadja, hány mm egy képpont, ezért rögtön valódi méretben kerül a rajz alá.
- **Nyersdarab STEP fájlból** (`src/ui/stepimport.js`, `src/stepworker.js`, `src/cnc/step3d.js`): a fájlt az Open CASCADE WebAssembly-változata olvassa be háttérszálon, és háromszögekre bontott testeket ad. A tengelyt a szomszédos lapok közös körei adják: mindegyik körnek van középpontja és síkja, és az a tengely nyer, amelyik körül a legnagyobb felület forog. A fél síkkal elmetszett háromszögekből zárt kontúr áll össze; forgásfelületnél a húr helyett a valódi sugárral számol, ezért a méretek pontosak. A pontsorból végül szerkeszthető sarkok és rádiuszok lesznek. A `build.mjs` az Open CASCADE csomagjában két függvényt kicserél, mert azok szövegből futtatnának kódot, amit a program biztonsági szabálya tilt.
- **Kész darab és összehasonlítás** (`src/ui/model.js`, `src/cnc/model.js`, `src/ui/meshview.js`): a test térben, WebGL-lel látszik, a kattintás azt a lapot keresi meg, amelyikre a kurzor mutat. A lap határoló köreiből jön a tengelye, a normálisából a homlok vagy a lapolás iránya; ezekből áll össze a beforgatott rendszer. A kiválasztott szögben vett metszet pontsorába a program egyeneseket és íveket illeszt, így kerül a tervezőasztalra. Az összehasonlítás a modell kontúrján sűrűn vett pontokban megméri, milyen messze van onnan a megmaradt anyag felülete, és hogy a pont az anyagon belül vagy kívül van-e.
- **Kész darab marón** (`src/ui/millmodel.js`, `src/cnc/feat3d.js`, `src/ui/meshstore.js`): a furatokat a függőleges hengerfelületekből ismeri fel, a fenék kúpjával és a lépcsővel együtt. A falak kontúrja egy vízszintes metszet, amelyre egyenesek és ívek illeszkednek. Az összehasonlítás a test felületét apró háromszögekre bontja, és mindegyik közepén megméri, mennyi anyag maradt fölötte, vagy milyen messze van a legközelebbi megmaradt anyag. A háromszögháló a készülék adattárában és a projektfájlban marad meg.
- **Esztergált darab térben és metszetben** (`src/cnc/surface.js`, `src/ui/revolve.js`): a rács határvonalát a program a szerszámok pontos felületére igazítja, és ezt forgatja körbe a grafikus kártya. A metszet síkja a szerszámpálya síkja, ezért a pálya a metszetlapon fut.
- **A forgáspont keresése** (`src/cnc/findpivot.js`): a döntött fúrások első mozgásait összegyűjti (döntésenként és nullpontonként egyet), és azt a Z helyet és A irányt keresi, amelynél mindegyik furat tengelye a program Z0-jánál lép a darabba, kívülről. A C tengelyt a nullponton átmenőnek, az A-t vele metszőnek veszi. Több jó megoldásnál választani kell. Ha a kész darab modellje is be van töltve, előbb ebből számol (`findPivotModel`): a modellben megkeresi a döntött szerszámmal egyirányú, azonos sugarú furatokat, és azt a helyet adja, ahol a program furatai ezekbe esnek; két különböző döntésből az Y hely is kijön. Ha a program beírja a nullpontokat, a hely gépkoordinátában kerül a beállításba (`pivotAbs`), így más G54-nél is érvényes.
- **Metszet marón** (`src/ui/millcut.js`, `clip` a `solid.js` árnyalójában): legfeljebb két félteret vesz el. A látósugárnak az elvett részbe eső szakasza ugyanúgy számít, mint egy szerszámnyom, ezért a vágás pontos, és a furatok, zsebek a metszetben is helyesek.
- **Felülnézetben rajzolt nyersdarab** (`kind: 'plan'`): X–Y kontúrok, felső Z és magasság. A rajzoló, az offset és az ellenőrzés közös a forgástesttel (az X messze eltolva kerül a sugár helyére); a kép függőleges falakból és két lapból áll.
- **Mart darab** (`src/cnc/millstock.js`, `src/ui/solid.js`): a szerszám nyomai pontos alakok (csonkakúp, hasáb, ék) a munkadarab koordinátáiban, bármilyen döntésben. A képet képpontonként számolja: a látósugár hol éri el az első megmaradt anyagot. A kép csempékre van osztva, egy képpont csak a rá eső nyomokat nézi, ezért sok ezer nyomnál is gyors. Teljes körinterpolációnál a nyom forgástest a kör tengelye körül. Döntés közbeni forgácsolásnál és ferde (rámpás) menetnél fokos vagy alakos maróval egymást átfedő helyzetekből áll, ott közelítő. Ha a grafikus egység nem használható, a forgástest kevés lapból álló egyszerűbb képet kap (`drawSoft` a `millview.js`-ben), kikapcsolt testábrázolásnál a körvonalát. Alámetszett alakos szerszám (valahol a szár felé vékonyodik) tengelyirányú útja: a két véghelyzet és a profil minden szakaszának legnagyobb sugara végigtolva (`plunge`), így felfelé is vág. A T és a H szám szerinti hossz különbsége (`dz`) a szerszámot és a nyomát tolja el. Áttetszőnél ugyanez a kód a sugár minden belépését és kilépését összegzi, elölről hátra; az élben álló felület sűrűbb. Az élekhez a kép mellé a felület iránya, száma és mélysége is elkészül, és egy második menet ott húz vonalat, ahol ezek ugranak; esztergán a profil sarkainak körei a vonalak.
- **Számmezők** (`src/ui/decimal.js`): a böngésző számmezőit szövegmezővé alakítja, és a vesszőt beíráskor pontra cseréli, még a többi figyelő előtt.
- **Marás, esztergamarás (3D)**: a pontokat néhány **forgatási képlet** (balra-jobbra fordítás, döntés, 90°-os elforgatás) a képernyő síkjára vetíti – ennyi az egész „3D-motor”. A nézetgombok csak ezeket a szögeket állítják be. A szerszám teste a szerszámtábla szerinti átmérővel, hosszal és csúcs alakkal rajzolódik: a test körgyűrűinek vetületét a program egy burkoló sokszöggel köti össze.
- **Anyag (eszterga, ha be van kapcsolva a nyersdarab)**: a nyersdarab keresztmetszete egy finom rács; minden cellához feljegyzi, mikor választotta le a szerszám. Rajzoláskor csak összehasonlítja a cellák idejét a lejátszás idejével, és soronként összevont téglalapokkal festi meg, ami még megvan – ezért a lejátszás közben is gyors.
- A pálya, a szerszám és a feliratok a böngészőmotor beépített 2D rajzolójával (canvas) készülnek. A megmunkált darab térbeli képét és metszetét saját WebGL2-kód rajzolja a grafikus kártyán (`revolve.js`, `solid.js`). Kész 3D-motort egyik sem használ, ezért gyors és kicsi a program.

## 7. A felület többi része

- **Szerkesztő**: a [CodeMirror 6](https://codemirror.net) szövegszerkesztőre épül (sorszámok, keresés, visszavonás). A G/M kódok színezése, a szinkron- és hibasorok jelölése, a futó sor kiemelése saját kiegészítés.
- **Makró táblázat, szerszámtábla, fx ablak, összehasonlítás**: saját kód. Az összehasonlítás a „leghosszabb közös részsorozat” (LCS) módszerrel párosítja a sorokat, mint a `diff` programok.
- **Méretezés a nyersdarabon**: `pointGap` és `setPointGap` (`src/cnc/blank.js`); a mozduló ponttal együtt mennek a vele egy síkon vagy egy hengeren fekvő szomszédai. A méretvonalakat a `drawDim` rajzolja (`src/ui/toolprofile.js`), ugyanaz, mint az alakos marónál.
- **A felületek színe**: a körvonal minden pontja jelzi, milyen az innen induló szakasz: `p[2]` nyers, `p[3]` ez a program munkálta meg (`src/cnc/surface.js`), különben a nyersdarab már megmunkált felülete. A `freshOn()` dönti el, hogy a friss felület külön színt kapjon-e; marón a nyomok felülete a friss (`src/ui/solid.js`).
- **Témák** (`src/ui/themes.js`): egy téma csak színek listája (CSS-változók), amit a program a felületre és a rajzra is alkalmaz. A Windows XP témák ezen felül a felület formáját is átállítják (lásd lent). A szerkesztő fejlécének gombjai rajzolt (SVG) ikonok, amelyek a téma betűszínét veszik fel – így sötét témán is látszanak, és minden rendszeren egyformák. Telefonon a ritkább gombok egy „⋯” menübe kerülnek.
- **Szerszámlista és beállítólap** (`src/ui/toollist.js`): a lefutott pályát szerszámonként (egymás utáni, azonos T-jű mondatok) összesíti az idővonal idejeivel. Az alapanyag sorát a `src/cnc/blanktext.js` írja: a beírt név és a beállított nyersdarab fajtája, mérete. A beállítólap egy egyszerű HTML lap; Androidon a kész lapot a natív bővítmény adja át a rendszer nyomtatóablakának, máshol nyomtatáskor a program minden mást elrejt (nyomtatási stíluslap), a szimuláció képét a rajzvászonból veszi.
- **Simítás a Z–X rajzból** (`src/cnc/turning.js`): a rajz vízszintes tengelye a Z, a függőleges a sugár. A csúcssugár közepének pályája a sugárral eltolt kontúr; G41 / G42 nélkül ebből az elméleti csúcs (`noseOf`) eltolásával lesz a program. A rá- és leállás a teljes keresztmetszethez van ellenőrizve. A rajz a `settings.deskT`-ben mentődik.
- **Megmunkálás a rajzból** (`src/cnc/machining.js`): az elemek `op` listája mondja meg, melyik megmunkáláshoz tartoznak. A programrészt `(RAJZ n FURAS)` és `(RAJZ n FURAS VEGE)` megjegyzés határolja; az utoljára beírt szöveg ujjlenyomatából látszik, hogy a rajz változott-e vagy kézzel írták át. A kontúr pályája a sugárral és a ráhagyással eltolt vonal, negyedkör rá- és leállással; ha az ív nem fér el, kisebb lesz.
- **Kényszerek** (`src/cnc/constrain.js`): saját megoldó, legkisebb négyzetekkel (Levenberg–Marquardt), a végén a kemény feltételekre vetítve. Kemény: a nem tájékoztató méretek, a lakat, a nullponton álló pont, a vízszintes és függőleges egyenes, az érintő csatlakozás, az összeérő pontok. Puha: a ferde egyenesek hossza és szöge, az ívek sugara. A `dims.js` várt eredményéből indul, így a legkevesebb mozdul. Legfeljebb 420 változóig számol; nagyobb rajznál csak az átírt méret érvényesül.
- **Méretek és rajzfájlok** (`src/cnc/dims.js`, `src/cnc/drawio.js`): a méret nem sorszámra hivatkozik, hanem ahhoz a ponthoz tartozik, amelyiken áll (végpont, középpont, vonal, lekerekített sarok éles metszése). Átíráskor a mozdított ponttal együtt megy minden, ami hozzá kapcsolódik; csak a mozgással párhuzamos egyenesek nyúlnak. A .rajz (JSON), a DXF (R12) és a PDF is csak ASCII jeleket tartalmaz, a PDF szövege egyvonalas betűkkel, vonalként kerül a lapra.
- **Tervezőasztal** (`src/cnc/geom2d.js`, `src/ui/desk.js`): az alakzatok ugyanazok, mint a gravírozásnál (vonallánc domborulattal), kiegészülve ponttal (`pt`) és végtelen segédegyenessel (`xl`). A vágási hely „szakasz + hely a szakaszon” alakú szám, így az egyenes, az ív, a kör és a lánc ugyanazzal a kóddal vágható. A lekerekítés középpontja a két eltolt vonal metszése. A rajz a beállításokban mentődik (`settings.desk`, legfeljebb 20 000 pont).
- **Görbék és szöveg görbén** (`src/cnc/engrave.js`): a görbe centripetális Catmull–Rom, a megadott pontokból (`q`) számolt vonal (`p`) egyenesekre és ívekre illesztve, 0,006 mm-en belül. A görbén lévő szöveg magában hordja a vonalát (`cv`); minden sor a vonal eltolt másán halad, ívhossz szerint, a betűk egyenként fordulnak vagy a vonallal hajlanak.
- **Betűtípusok a gravírozáshoz** (`src/ui/fonts.js`): a nevek listája az Electron-változatban a rendszer betűkezelőjétől (`fc-list`), máshol a böngészőmotortól jön. A sort a rendszer rajzolja ki nagyban egy vászonra, a körvonalát a képből vonallá alakító számítás adja, 0,02 mm körüli felbontással; így betűolvasó könyvtár nem kell. A programba csak a kész vonal kerül, betűfájl nem. A csomagolt kézírásos betűk (Caveat, Dancing Script, Great Vibes) SIL Open Font License alatt vannak. A kitöltés vízszintes sorokból áll a körvonalakon belül, az egymás alatti sorok összefűzve; az egyvonalas mód a betűt vékonyítja.
- **Domborzat és sűrű pálya** (`src/cnc/relief.js`): a képből vagy STL-ből mélységkép lesz, domborzatnál a szerszám alakjával megemelve, hogy ne vágjon alá, aztán soronként pálya, 0,01 mm-en belül egyszerűsítve. Ha egy szerszám 1500-nál több szakaszt forgácsol függőleges tengellyel, az anyagleválasztás külön nyomok helyett egy magasságmezőbe kerül (legfeljebb 1000 × 1000 rács), amit a kártya sugárkövetéssel rajzol; visszatekeréshez mentett állapotokat használ. A mező finomsága a rács, ezért a rajza közelítő.
- **Gravírozás** (`src/cnc/engrave.js`): az alakzatok pontokból és domborulatból állnak (mint a DXF vonallánca), ezért a körív végig körív marad. Az egymáshoz érő vonalakat összefűzi, a legközelebbi vonallal folytatja. A betűk saját, egyvonalas rajzok. A képből készülő vonal (`src/cnc/imgtrace.js`) képponton belüli körvonal vagy vékonyított középvonal; az egyszerűsítés mindig a leghosszabb egyenest vagy ívet keresi, amely a megadott eltérésen belül marad. Külső könyvtár egyikhez sem kell.
- **Marós rajz a beállítólapon** (`src/ui/millsketch.js`): a nézet vagy metszet képe a testet rajzoló kártyáról jön, vonalas módban (fehér felület, fekete él, vonalkázott metszet). A kattintás a kép élképpontjaira ugrik, és a helyet egyre nagyobb nagyítású, kicsi képekből pontosítja, így a mért érték század alatt pontos. A köröket a szerszámnyomokból és az ívekből ismeri. A méretek közös alakúak az esztergás skiccel.
- **A beállítólap skicce** (`src/ui/sketch.js`): SVG rajz, ugyanaz a függvény adja a szerkesztőt, a nyomtatást és a mentett HTML-t. A méretek a darab saját koordinátáiban vannak tárolva (előjeles sugár és Z), nem a képernyőhöz kötve, a méretvonal pedig sosem lóg le a papírról. A fél darabos ábrázolás csak a leképezést és a kirajzolást változtatja (`layout`, `fold`), a tárolt méreteket nem; más nagyításnál a `relay` tartja meg a méretvonalak papíron mért távolságát. A kattintás a legközelebbi sarokra vagy élre ugrik; átmérőnél az állandó átmérőjű, hossznál az állandó Z-jű szakasz az erősebb. Programonként tárolódik, mint a szerszámozás; idegen projektfájlból csak a szabályos adat marad meg.
- **Sinumerik** (`src/cnc/sinumerik.js`): nem külön értelmező, hanem fordító. Ha a programban Sinumerik-kulcsszó van, a `parseProgram` soronként átírja a saját (Fanuc / Macro B alapú) alakra: az R-paraméterekből #20000+n változó lesz, a kifejezések zárójeléből szögletes zárójel, a `==`-ből EQ, a címkékből és az IF / ELSE / ENDIF, REPEAT, LOOP szerkezetekből N-számos GOTO, a WHILE / FOR-ból WHILE … DO / END, a TRANS / ATRANS-ból G52 (helyi eltolás), a ROT / AROT-ból G68, a CYCLE81–89-ből G81–G89 (MCALL esetén K0-val – csak megjegyzi, a következő pozíciók fúrnak). A sorok száma nem változik; ha egy sorból több mondat lesz, azok ugyanahhoz a sorhoz tartoznak, így a kiemelés, a hibák és a lejátszás a helyes sorra mutat.
- **Fúróciklusok marón** (`mill.js`): minden furatnál gyorsjárat a pozícióra, majd az R síkra, előtolással a Z-ig (G83: csipegetve, minden fogás után vissza az R-re; G73: csak egy kicsit vissza), várakozás (P), vissza G98-nál a kezdő, G99-nél az R magasságra. A G52 eltolást a munkadarab-koordináta számolja (gép − nullpont − helyi eltolás).
- **Program fényképről** (`src/ui/ocr.js`, `src/cnc/paddle.js`, `src/cnc/ocrmerge.js`, `src/cnc/ocrfix.js`): a PaddleOCR két neurális hálója dolgozik ONNX formában, az ONNX Runtime WebAssembly-változatával, szálak nélkül. Az első (PP-OCRv3) megkeresi a szövegdarabokat; ha a kép ferde, a program kiegyenesíti. **Hasábok**: ahol sok sor ugyanott kezdődik, és szinte semmi nem nyúlik át rajta, ott új hasáb van; ha a jobb oldalon csak megjegyzések állnak, azok a sorok végére kerülnek. A második háló (PP-OCRv6 small, a kínai jelek nélkül, 12 MB) soronként olvas. A képernyőről készült fotó csíkozása ellen a sormagassághoz mért enyhe simítás kell; ha az olvasat nem elég biztos, a program más simítással is elolvassa, és a többség nyer. Az eltérő olvasat a sor alatt látszik. A `cleanOcr` levágja a vezérlő képernyőjének keretét (fejléc, riasztások, gombok), elhagyja a sorvégi `;` jeleket, összefűzi a képernyőn megtört mondatokat, és helyrehozza a makrómondatok tévesztéseit. Az `overlap` kihagyja, ami a következő kép elején ismétlődik.
- **Tartalék: a Tesseract** WebAssembly-változata, a készüléken fut, de csak akkor, ha a neurális felismerő nem indul el. A program a képet elforgatja, szürkévé alakítja, és helyi (adaptív) küszöbbel fekete-fehérré teszi (egyenetlen megvilágítás, sötét képernyő ellen). A felismerő csak a G-kódban előforduló jeleket figyeli (nagybetűk, számjegyek, írásjelek). Utána a G-kód szabályai szerint javít (betű után álló O → 0, cím nélküli szám → betű stb.). Egy kép sorait együtt nézi: a sor eleji szám csak akkor szerkesztő-sorszám, ha a szomszédos sorokéval sorban következik; Sinumerik programnál a DEF-ben megadott nevekhez hasonlító szavakat (a jellegzetes tévesztéseket – 2↔Z, 0↔O, 5↔S – kisebb súllyal számoló szerkesztési távolság alapján, legfeljebb egy eltéréssel) a pontos névre javítja, és a bizonytalan sorokat (a felismerő saját magabiztossága, illetve a tippelt javítás) sárgán jelzi. A felismerő fájljai (motor, angol nyelvi modell) csak az első használatkor töltődnek be; a motor a háttérszál elejére kerül, így ez Windowson, Linuxon és Androidon is internet nélkül működik.
- **A nyitott fájlok figyelése** (`src/ui/diskwatch.js`): a program 3 másodpercenként (Androidon 8), és amikor visszatérsz az ablakára, újraolvassa a látható programok fájlját, és az ujjlenyomatukat összeveti a legutóbb ismerttel; az ablakra visszatéréskor minden fület megnéz. Csak akkor szól, ha két egymás utáni olvasás egyezik, így másolás közben, félkész fájlnál nem. Kihúzott pendrive-nál csendben vár. Az ismert ujjlenyomat a munkamenettel mentődik, ezért nem mentett módosításnál újraindítás után is kiderül, ha a fájl közben változott.
- **Üzemmód-felismerés** (`src/cnc/guessmode.js`): megnyitáskor a program jellegzetes kódokat keres (marás: G43, M6, Y tengely, G54.1/G68, fúróciklus G17-ben; eszterga: G96, G50 S, G70–G76, T0101-féle hívás, U/W). Csak egyértelmű esetben szól – esztergamarón mindkét fajta előfordul, ott nem kérdez. Fényképről beolvasott programnál is szól.
- **Közös fülek** (`src/ui/tabs.js`): oldalanként (bal, jobb) külön lista van, az összetartozó bal és jobb programot egy közös azonosító (`pair`) jelöli, a fülsor ebből áll össze (`units`). A `showUnit` jelenít meg egy fület: mindkét oldalra a saját programját vagy üres lapot tesz, és ha kell, a fül gépére (`machineId`) vált. A munkamenet a sorrendet, a párokat és az elöl lévő fület is megőrzi.
- **Alprogramok egymás mellett** (`openSubForEdit`, `loadBeside`, `sideSubs` az `src/app.js`-ben): az alprogram füle megjegyzi, melyik főprogrampárból nyílt (`subOf`), ebből tudja a másik oldal, melyik alprogramokat ajánlja fel. Ez a munkamenettel együtt mentődik.
- **A mappa megnyitása** (`showInFolder` a `src/platform/`-ban): Windowson az Intéző, Linuxon az alapértelmezett fájlkezelő. Linuxon a megnyitó ablak szűrő nélkül indul, mert a `*.*` szűrő elrejtené a kiterjesztés nélküli programokat.
- **Szerszámok a megjegyzésekből** (`src/cnc/toolnames.js`): számolás előtt végigmegy a program és az alprogramok sorain, és minden szerszámhoz szöveget keres: előbb a hívás sorában, aztán a felsorolásban (`(T10 …)`), végül a hívás fölötti megjegyzésben. A szövegből számolt átmérő és alak nem kerül a mentett szerszámtáblába, csak a hiányzó adatokat pótolja, ezért követi a program módosítását.
- **Szerszámnév vissza a programba** (`renameTool` a `src/cnc/toolnames.js`-ben): ugyanaz a sorfelismerés keresi meg a cserélendő zárójeleket, mint ami a neveket olvassa; csak az azonos szövegűeket írja át, a műveletet leíró megjegyzések maradnak.
- **Külön korrekció** (`toolKey`, `defAt` a `src/cnc/lathetool.js`-ben): a T0405 kulcsa 405; ha ehhez nincs megadva alak, a 4-es szerszámé érvényes.
- **Rajzolt lapka** (`src/ui/insertdraw.js`): zárt sokszög a programozott ponthoz képest, a sarkok ívvel lekerekítve (`roundPoly`). A kész kontúrnál a homorú sokszöget domború darabokra bontja, és ahol a lapka megáll vagy irányt vált, ott a teljes élét otthagyja.
- **Projektfájl** (`src/ui/project.js`): a `.cncproj` egy szöveges JSON fájl a programokkal, alprogramokkal, makrókkal, szerszámozással, nyersdarabbal és a gép beállításával. A programok mellé csak az eredeti mappájuk utolsó négy tagja kerül (`from`), a teljes útvonal nem. Megnyitva belül külön gép tartja, a meglévőkhöz nem nyúl, és az utolsó fülével együtt megszűnik (`dropProject`). A változást a tartalom ellenőrző összege jelzi (`projSig`), a mentés a megnyitott fájlba megy vissza; az idegen fájl szövegeiből a jelölőnyelvi jeleket kiszűri. A LemonNC és az Eszterga CNC Editor közös formátuma.
- **Programok szétválogatása** (`src/cnc/splitprog.js`, `src/ui/splitfile.js`): új program a sor eleji O-számnál, `:szám` vagy `<NÉV>` sornál kezdődik; a `%` lezárja. A soros átvitel vezérlőkaraktereit kihagyja, a kétszer szereplő szám `_2` végződést kap. Minden kimentett fájl `%` jellel kezdődik és végződik, hogy a vezérlő visszaolvashassa. Mentés előtt összeveti a mappában lévőkkel: azonosat nem ír újra, eltérőt csak kérésre, az eredeti fájlt soha.
- **Mondatszámok** (`src/cnc/renumber.js`): soronként cseréli az N-t, és egy régi→új táblázattal átírja a hivatkozásokat (GOTO, G70–G73 P/Q, M99 P) – a zárójeles megjegyzésekhez nem nyúl.
- **Betöltési szabály** (CSP, az `src/index.html` elején): csak a program saját fájljai futhatnak, beágyazott parancs és külső webcím nem. Így egy idegen program- vagy projektfájl szövege akkor sem tud kódot futtatni, ha hibásan kerülne a felületre. A `blob:` és a WebAssembly a fényképes és a STEP-beolvasáshoz, az `ipc:` a Windows-változathoz kell. A `tauri.conf.json` `csp` mezője szándékosan üres: a szabály egy helyen van, és minden változatra érvényes.
- **Minden visszaállítása** (`src/ui/reset.js`): előbb egy fájlba menti a beállítást, a munkamenetet és a legutóbbi fájlokat, utána az alapbeállítást írja ki, és újraindítja a felületet. Ha a mentés nem sikerül, nem változtat semmit.
- **Fájlkezelés** (`src/platform/`): ugyanaz a program három „platform-réteggel” fut:
  - **Windows**: [Tauri](https://tauri.app) – egy kis Rust program, ami a Windows beépített böngészőmotorjában (WebView2) jeleníti meg a felületet, és a fájlokat közvetlenül olvassa és írja (bájthűen, ISO-8859-1 kódolással);
  - **Linux**: [Electron](https://www.electronjs.org) – a fájlokat közvetlenül olvassa és írja (bájthűen, ISO-8859-1 kódolással, hogy az ékezetes megjegyzések ne sérüljenek);
  - **Android**: [Capacitor](https://capacitorjs.com) + egy saját Java bővítmény (`CncFsPlugin.java`), ami az Android tárhely-hozzáférési rendszerén (SAF) keresztül éri el a memóriakártyát és a pendrive-ot. Egy tallózott fájl mappáját a program úgy találja meg, hogy a fájl azonosítóját (pl. `primary:CNC/PELDA/BAL/O0001`) egy korábban engedélyezett felsőbb mappához viszonyítja;
  - **böngésző**: a tesztekhez.

## Miért ilyen kicsi?

A program maga szöveg és matematika: a lefordított kód kb. **1,7 MB**. A két szövegfelismerő (fényképes beolvasás: Tesseract kb. 8 MB, a neurális PaddleOCR a futtatókörnyezetével kb. 26 MB) ezen felül van, ahogy a STEP-beolvasó (kb. 8 MB) és a PDF.js (kb. 2 MB) is, de csak akkor töltődik be, ha használod.

| Csomag | Méret | Mi van benne a program mellett |
|---|---|---|
| Android APK | ~31 MB | az Android-keret – a telefon **beépített** böngészőmotorja futtatja; ~24 MB ebből a két szövegfelismerő, a STEP- és a PDF-beolvasó |
| Windows | ~29 MB | a Windows **beépített** böngészőmotorja (WebView2) futtatja – nem kell magával vinnie; ~24 MB ebből a két szövegfelismerő, a STEP- és a PDF-beolvasó |
| Linux | ~114–147 MB | egy **teljes Chromium böngészőmotor** (Electron) |
| Windows kompatibilis | ~178 MB | ugyanaz az Electron, WebView2 nélküli gépekre |

## Mit használ készen, és mit nem?

| Saját (ebben a projektben készült) | Kész, nyílt forrású |
|---|---|
| sorfelbontó, makró-kifejezés értelmező | **CodeMirror 6** – a szerkesztő mező (MIT) |
| eszterga és maró / esztergamaró „virtuális vezérlő” | **Electron** – Linux asztali keret (MIT, Chromium: BSD és mások); **Tauri** – Windows keret (MIT / Apache 2.0) |
| esztergaciklusok, G68, polárinterpoláció, kinematika | **Capacitor** – Android keret (MIT) |
| idővonal, szinkron | **AndroidX DocumentFile** – Android fájlelérés (Apache 2.0) |
| 2D / 3D rajzolás, mérés, szerszámtest | **esbuild, electron-builder, Tauri CLI** – csak a fordításhoz (MIT) |
| makró táblázat, szerszámtábla, összehasonlítás, témák, alprogram-kezelés | **PaddleOCR** modellek (Apache 2.0) az **ONNX Runtime**-mal (MIT), tartaléknak **Tesseract** (Apache 2.0) – program fényképről |
| nyersdarab és anyagleválasztás, gyorsjárat-ellenőrzés, határérték-figyelmeztetések | **Open CASCADE** (occt-import-js, LGPL 2.1) – STEP fájlok; **PDF.js** (Apache 2.0) – PDF lapja a háttérbe |
| szerszámlista, ciklusidő, beállítólap, N-újraszámozás, forgácsolási számoló | |
| a fényképről felismert sorok rendezése és javítása, programok szétválogatása, fájlfigyelés | |
| tervezőasztal, síkgeometria, kényszermegoldó, DXF és PDF írása, gravírozás, kép vonallá alakítása | **Barlow, Inter, JetBrains Mono, Caveat, Dancing Script, Great Vibes** – betűtípusok (OFL 1.1) |

## Ellenőrzés

A `test/run.mjs` önellenőrzés minden fordítás előtt lefut, és ismert eredményekhez méri a szimulációt: szinkronidők, ívközéppontok, makróciklusok, osztókör, `#3000` riasztás, G96 fordulat és idő, polár hatlap, C osztás, B tengely, G68 forgatás, G71/G72 nagyolás (gyorsjárat soha nem megy az anyagba), esztergaciklusok (G70–G76, G90/G94), nyersdarab-ellenőrzés, N-újraszámozás, határérték-figyelmeztetések, ellenorsó, két csatorna szinkronja. Ha bármelyik eltér, a GitHub nem készít új letöltést.

## Korlátok

A szimuláció a **dokumentált** Fanuc / Mazak EIA szabályokat és a valós programokon szerzett tapasztalatot követi, nem a gyári vezérlőszoftvert. Gépi paraméterektől függő apróságokban (pl. egyes ciklusok pontos útja, alapértelmezett módok) eltérhet a valódi géptől. Az anyagleválasztás a szerszámtáblában megadott alakkal számol, enélkül becsül, ütközést csak a gyorsjárat és a nyersdarab között vizsgál. A nem szimulált funkciók listája a [README-ben](README.md#mit-tud-a-számoló-rész).

## A térbeli esztergált darab rajza

`src/ui/revolve.js`. A körvonal pontjait a képernyőn látható pontosságig ritkítja (`light`), telefonon legfeljebb 260 szakaszra, és körben is csak annyi pontot rajzol, amennyi a nagyításhoz kell. Ha semmi nem változott, a kész képet használja újra. Ha a grafikus egység kiesik (`webglcontextlost`), rövid várakozás után újraindul, ismétlődésnél könnyebb rajzzal; addig egyszerűbb, kevés lapból álló kép látszik.

## Kapcsolók

Minden jelölőnégyzet az `src/app.css` végén kap csúszókapcsoló formát, a működésük a böngésző szokásos jelölőnégyzete. A menükben a `TOGGLES` lista (`src/ui/shell.js`) mondja meg, mi kapcsoló; a többi megjelölt pont egymást kizáró választás, azokat pötty jelöli.

## A rajzvászon telefonon

`src/ui/ctx2d.js`. Érintőképernyős eszközön a vászon `willReadFrequently` jelzéssel készül, így a processzor rajzol rá. Egyes telefonok megjelenítője a gyorsított vásznon a friss kép helyett régit vagy fehéret mutatott. Az `onScreen` a vonalak képernyőre eső részét adja: nagyításnál a kilógó szaggatott vonalak több ezer vonalkára esnének szét.

## Pálya szerkesztése a rajzon

`src/cnc/pathedit.js` (számolás) és `src/ui/pathedit.js` (kijelölés, húzás, kezelősáv). A lépések:

1. `model`: a lefutott mondatok kezdő- és végpontja, íve, és hogy a sor szerkeszthető-e.
2. `plan`: a művelet után hol legyenek a végpontok. A nem érintett pontok maradnak, a gyorsjárati ráállás és kiállás a mozdított tengelyen együtt megy. A megnyúló ív megtartja a sugarát.
3. `rewrite`: soronként átírja a szavakat. Abszolút értéknél az eltérés adódik hozzá (makrókifejezésnél `[… + d]`), növekményesnél (U, W, G91) az új lépés kerül be. Ha egy mondat eddig örökölte a koordinátát, a G kódot vagy az előtolást, és ez megváltozna, bekerül a hiányzó szó.
4. `verify`: az új programot lefuttatja, és mondatonként összeveti a tervvel (típus, végpont, ív, előtolás). Eltérésnél a szöveg nem változik.

A kijelölés halmozódik: a kattintás hozzávesz vagy elvesz (`picking`), a mellényomás nem változtat rajta. Kikapcsolt kapcsolónál rögzített; művelet közben a program maga rögzíti (`auto`), és utána visszaengedi. Érintőképernyőn nincs keret: az ujjal húzást a nézet kapja meg, hacsak nem rögzített, kijelölt elemről indul. Ujjnál a találati távolság nagyobb, és a vonal elsőbbséget élvez a sarokkal szemben.

A kijelölés sorokra szól, így a többször lefutó sor minden futása együtt mozog; ha a futások más-más értéket kívánnának, a művelet hibaüzenettel leáll.

### Offset

A geometria a `src/cnc/offset.js`-ben van (`offsetEls`): minden egyenes és ív párhuzamosa, a sarkokban a metszéspontjuk. Ha külső sarokban nem metszik egymást, összekötő ív kerül közéjük; a belső sarokban megforduló elem kimarad. Végül ellenőrzi, hogy az új kontúr minden pontja legalább a megadott távolságra van az eredetitől. A `pathedit.js` `plan()` függvénye igazítja hozzá a rá- és kiállást, a `planCopies()` írja a másolatokat. Mindkettő után újra lefut a program, és csak akkor marad meg a változás, ha pontosan a tervezett pálya jön ki.

## Kontúr eltolás

`src/cnc/contouroff.js` (`offsetContour`) szövegszinten dolgozik, a sorok többi részéhez (megjegyzések, szóközök, N számok) nem nyúl. A kijelölt kontúr első eleme előtti mozgó mondattól az utolsó elemig minden mondat **végpontja** ugyanannyival tolódik: abszolút címnél az érték nő, növekményesnél (U / W, marón G91) csak a belépő mondat kap eltolást, a tartomány utáni első mozgó mondat pedig visszaigazít (abszolút értéknél magától, növekményesnél az eltolás negatívjával, hiányzó címnél a program beírja az eredeti abszolút értéket). Mivel a tartományon belül a kezdő- és végpontok együtt mozdulnak, az I / J / K és R ívek változatlanul érvényesek. Beállító mondatok (G4, G10, G28, G50, G52, G65, esztergán G70–G76) nem tolódnak; marón a fúróciklusoknak csak az X / Y helye. A teszt a lefordított pályán ellenőrzi, hogy a végpontok pontosan az eltolással mozdulnak.

## Felület: elválasztók és témák

- **Segédrács** (`src/ui/grid.js`): a rács síkjának pontjait a nézet saját vetítése rajzolja (esztergán a `W2S`, marón a `proj`), így minden nézetben, elforgatva és térben is a pályához illeszkedik. A vonalszín sugárirányú átmenet (a középen 12 / 28 % fedés, a szélen 0), ettől halványul el a kép széle felé. Automatikus osztásnál az a legkisebb 1–2–5-ös lépés, amelyik legalább 32 képpont.

- **Húzható elválasztók**: a munkaterület (`#ws`) rács, az oszlopszélességek CSS változókból jönnek (`--wL`, `--wR`). A szerkesztők szélén egy-egy vékony, abszolút pozíciós csík ül; húzáskor a szélességet a rács tényleges pixelméretére számolja vissza (a felület-nagyítást kiegyenlítve), és a beállításokba menti elrendezésenként külön (egy szerkesztő, két revolver, két revolver szimuláció nélkül). Telefonos szélességen (820 px alatt) a csíkok nem jelennek meg.
- **Menük**: a `commands()` (`src/ui/shell.js`) egyetlen listája adja a menüsort, a telefon ☰ menüjét és a keresőt. `m` a menü, `g` a helyben kinyíló csoport, `h` a cím, `sep` az elválasztás, `on` a mostani állapot; a `menuItems()` rakja össze belőle a menüt.
- **Rendszer szerint**: a `STYLES` lista (`src/ui/themes.js`) minden stílushoz ad egy sötét és egy világos színvilágot. Ha a beállításokban `sys: true` van, az `applyThemeCss` a `prefers-color-scheme` alapján választ közülük, és menet közben is követi a változást. Egy konkrét színvilág választása kikapcsolja. Alapból kikapcsolt, az alapkinézet a sötét LemonNC. A `styleUpgrade` a 0.47.0-ban beállított alapértelmezést egyszer visszaállítja erre. A klasszikus forma színei CSS-változók (`--xf`, `--xw`, `--xg`, `--xl`, `--xd1`, `--xd2`), a sötét változat ezeket írja át (`body[data-dk]`).
- **Windows XP témák**: a `themes.js`-ben a `winxp`, `winxpezust` és `winklasszik` `ui: 'xp'` jelölést kap, ettől a `body` `data-ui="xp"` és `data-xp` (`kek`, `ezust`, `klasszik`) értéket vesz fel, és az `app.css` végén lévő szabályok adják a formát. A felhasználó választott stílusa (`uiStyle`) közben megmarad. A rajz buborékait a `bubble()` (`src/ui/infobox.js`) rajzolja; ezekben a témákban csücsökkel és árnyékkal.


## Riasztás (#3000) és Megállás-próba

- `#3000=n (üzenet)`: az adott oldal kiáll, a program többi része nem fut le. Két revolvernél ilyenkor a szinkron szigorú: a másik oldal a következő szinkronkódig megy, és ott marad. Ha előtte forgácsol, azt a szimuláció pirosan kiírja.
- A **Megállás-próba** megkeresi azokat a feltételeket (`IF[#n EQ/GE/GT … ]GOTO` vagy `THEN`), amelyek `#3000`-hez vezetnek, a változót a határ elé állítja, és lefuttatja mindkét oldalt: külön-külön és egyszerre is.
- Külön jelzi, ha a két oldal eltérő szinkronkódnál áll meg, ha újraindítás után azonnal megint riasztás jönne, és ha egy számlálót az adott típusnál növel, de nem vizsgál (vagy fordítva).
- Ha a program egy makróváltozó értéke szerint választ típust, a típusok az ablak tetején választhatók.
- Korlát: a vezérlő viselkedése riasztáskor és eltérő szinkronkódnál paraméterfüggő. A PLC által kezelt M kódok hatását a program nem ismeri.

## Kontúr másolása (`src/cnc/contourcopy.js`)

- Az eredeti sorok változatlanul maradnak. A másolatok az eredeti után vagy elé kerülnek, a k. másolat a megadott eltolás k-szorosával. Elé helyezve a legtávolabbi az első, így ráhagyásos nagyoláshoz is jó.
- Minden másolat előtt kiállás van a megadott értékre, majd ráállás az eltolt kezdőpontra. Üresen hagyva a kontúr és a másolatok fölé 2 mm-rel (furatnál alá, marásnál Z-ben 5 mm-rel fölé) áll ki.
- A másolatból kimaradnak az N számok, a szinkronkódok és a megállító M kódok. Az első mozgás G kódja és az előtolás kiírva szerepel.
- Nem másolható, ha a tartományban szerszámváltás, makró utasítás, alprogram-hívás, ciklus, G28 / G50 / G53–G59 vagy G91 van: ezt az ablak kiírja.
- A kiállás csak a kontúrt ismeri, a befogót és a munkadarab többi részét nem, ezért a beillesztés után a szimulációban ellenőrizd.

## Esztergaszerszám alakja (`src/cnc/lathetool.js`)

- A programozott pont az **elméleti csúcs**: az X és a Z irányú érintő metszéspontja. A csúcssugár középpontja ettől sugárnyira van mindkét irányban, középen álló szerszámnál csak a test irányában. Középen álló rombusz, háromszög és négyzet lapkánál a bemérési pont átállítható az elméleti csúcsra, az egyik vagy a másik oldalról.
- Az állásszög a főél és a tokmány felé mutató előtolás szöge. Üresen hagyva a lapkához szokásos érték.
- A lapka és a szár valódi mm-ben, a nagyítással együtt változik. Az **anyagleválasztás** a lapka körvonalával történik; ahol nincs megadva lapka, ott a korábbi becslés marad. A szár nem választ le anyagot, és az ütközését a program nem vizsgálja.
- **Döntött beszúró**: a penge a megadott szöggel elfordul, utána az elméleti csúcs (az X és a Z irányú érintők metszéspontja) kerül vissza a programozott pontra.
- **Sugárkorrekció** (`src/cnc/comp.js`): a G41 a haladási irány bal, a G42 a jobb oldalára tol. Bekapcsoláskor a mondat végén a szerszám a következő elem kezdőpontjára merőlegesen áll (Fanuc „A” típus), G40-nél innen megy a programozott pontra. Külső saroknál a meghosszabbított egyenesek, belsőnél az eltolt elemek metszéspontja számít; ha nincs ilyen, vagy a belső ív sugara kisebb a szerszáménál, hibát jelez. Esztergán a sugár középpontját tolja el, és az elméleti csúcs útját rajzolja. A nagyoló ciklusokban nincs korrekció, a G70 a kontúrban lévő G41/G42-t követi. Az idő és a kijelzett koordináta a programozott pályáé marad. Marón a sugarat a D szám választja ki: D7-nél a szerszámtábla 7. sora számít, D0-nál nincs eltolás. Ha a szerszámhoz nem írtak D-t, a saját sora érvényes; szerszámcsere után a korábbi D nem öröklődik (a valódi vezérlőn igen). Sinumeriken a D a szerszám éle, ott mindig a szerszám sora számít.
- **Kész kontúr** (`src/cnc/finish.js`): minden előtoló szakasznál a lapka körvonalának az anyag felé eső érintőpontja adja a felületet, a sarkokban a lapka íve. Minden fogás (gyorsjárattól gyorsjáratig) külön számít, csak a saját hurkai maradnak ki; más fogás nem vesz el belőle. Az anyag oldalát a lapka testének iránya adja; ahol a lapka a saját hossza irányában halad, ott a szomszédos szakaszé, magában álló beszúrásnál mindkét fal látszik. A G71–G73 nagyolás, a menetvágó ciklus, a szár, a fúró és a lapka nélküli szerszám nem számít bele; marón nem használható.
- Az adatok a programhoz tartoznak, gépenként külön (`src/ui/tooling.js`, a beállításokban `tooling`, a fájl helye szerint). Amíg egy programnak nincs sajátja, a gép alapja érvényes (`latheTools`, marón `tools`); az első módosítás ennek másolatából készít sajátot.
