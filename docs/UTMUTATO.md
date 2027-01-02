# LemonNC útmutató

Rövid bemutató arról, mit hogyan lehet megcsinálni a LemonNC-ben. A képeken kitalált programok és darabok vannak; a legtöbb kép az *Acél* színvilággal készült, az alapértelmezett *Citrom* sötétkék és sárga.

> A szimuláció tájékoztató jellegű. Nem helyettesíti a gépen végzett ellenőrzést, a száraz futást és az ütközésvizsgálatot.

## 1. Az első öt perc

1. Fent, a **gépválasztóban** válaszd ki a gépet: sima eszterga, két revolveres eszterga, maró vagy esztergamaró. Nyolcnál több gépnél a lista tetején kereső van: írd be a nevének egy részét, és Enter. Ebből tudja a program, hogyan olvassa a kódot, és milyen állásban rajzoljon.
2. Nyiss meg egy programot: **Fájl → Megnyitás**, vagy húzd a fájlt az ablakba. Ha csak nézelődnél: **Fájl → Példaprogram megnyitása**; a kiválasztott géphez illő példát kapsz. Amit egyszer már megnyitottál, a **Fájl → Legutóbbi fájlok** alatt névvel és mappával megtalálod.
3. Nyomd meg a **lejátszás** gombot (F5 vagy szóköz).
4. Kattints a rajzon egy vonalra: a kódban a hozzá tartozó sor lesz kijelölve. Dupla kattintásra a szimuláció is odaugrik.

Felül a **menüsor** hat menüje: Fájl, Szerkesztés, Nézet, Program, Eszközök, Súgó. Telefonon ugyanezt a hat menüt a **☰** nyitja, a nevükre koppintva nyílnak ki. A **Nézet** menüben az összetartozó választások (nézet iránya, elrendezés, metszet, buborék) egy-egy sorba vannak összefogva; a sor végén látszik, mi van most beállítva, rányomva kinyílik.

Ha nem találsz valamit, nyomd meg a **Keresés** gombot (**Ctrl+K**, telefonon a nagyító), és rögtön írhatod is, mit szeretnél: „metszet”, „újraszámozás”, „N200”. A találat mellett látszik, melyik menüben van.

![A LemonNC felülete](utmutato/felulet.webp)

Balra a program, mellette a rajz, alatta a futó mondat adatai, legalul a lejátszócsík a szerszámokkal. A kártyák közötti rés húzható, így mindennek akkora helyet adsz, amekkorát szeretnél.

**Ha a megnyitott fájl közben megváltozik** (például pendrive-ról rámásoltad a vezérlőről hozott újabb változatot), a kód fölött egy sáv szól:

- **Eltérések**: megmutatja, miben más a lemezen lévő.
- **Frissítés**: betölti az új változatot. A Visszavonással a korábbi visszahozható.
- **Marad a mostani**: nem nyúl hozzá, és ugyanemiatt többet nem szól.

![A megnyitott fájl megváltozott](utmutato/megvaltozott.webp)

Alprogramnál is szól. Ha mentenél, de a lemezen újabb változat van, előbb rákérdez, így azt véletlenül sem írod felül. Kézzel bármikor újratöltheted a **Fájl → Újratöltés a lemezről** ponttal vagy a program menüjéből. A figyelés ugyanott kapcsolható ki.

## 2. Mozgás a rajzon

| Mit szeretnél? | Egérrel | Telefonon |
|---|---|---|
| Odébb húzni | húzás | húzás egy ujjal |
| Nagyítani | görgő | két ujj széthúzása |
| Térben forgatni | jobb gombbal húzás | két ujjal húzás |
| Mindent látni | dupla kattintás az üres részen | dupla koppintás |
| Menüt nyitni | jobb klikk | hosszú nyomás |

**Másik gombbal forgatnál?** *Nézet → Egér a rajzokon* vagy *Beállítások → Megjelenés → Egér a rajzokon*: a **jobb gomb mozgat**, és a **lenyomott görgővel** húzva forgat. Minden rajzra érvényes, marón és esztergán is.

**Mi körül forog?** A kurzor alatti pont körül: ahol a darabon lenyomod a forgató gombot, az a pont egy helyben marad, kis pötty jelzi. Ha ott nincs darab, a pálya mélységében lévő pont. **Dupla kattintás a görgővel:** illesztés, mint az *Illesztés* gomb, bármelyik gomb forgat is.

**Áttetsző darab:** *Nézet → Mi látsszon a rajzon → Áttetsző darab*, vagy jobb klikk a rajzon. A térbeli képen a belső furatok, falak is látszanak, marón és esztergán, metszettel együtt is. A rajz fölötti *Áttetsző* gombbal kapcsolod vissza tömörre. Ha kész darab is be van töltve, a gomb mindig ott van: **áttetszőn** a kész darab átlátszik a nyersdarabon, **tömören** csak az látszik belőle, ami kilóg, vagy amit a program már kimunkált. Esztergán a metszetlapon a kontúrja tömör darabnál is látszik.

**Élek megjelenítése:** ugyanitt. A térbeli rajzon a darab sarkai, a furatok pereme és a körvonala feketével látszik; áttetsző darabnál a furatoké belül is. A lekerekítésekre nem húz vonalat.

**Nullpontok elrejtése:** ugyanitt és a jobb klikkes menüben. A nullpont jele, tengelyei és felirata tűnik el; nullponttól mérésnél mindig látszik.

A **3D** gomb térbeli nézetre vált és vissza. A **kocka** lapjaira kattintva a nevezetes nézetek jönnek elő, a **sarkaira** kattintva térbeli nézet, abból a sarokból nézve.

A felső sáv **osztott téglalap** gombja:

- **kattintás:** a program a rajz mellett vagy alatt legyen, csak a rajz, vagy csak a program
- **jobb klikk** (telefonon hosszú nyomás), a **3D** gombon is: nézetek. A *Vízszintes eszterga*, a *Függőleges eszterga* és a *Maró felülnézet* minden gépnél választható. Ez csak a rajz irányát változtatja, a program értelmezését nem.

A pálya színei: a gyorsjárat szaggatott, az előtolás folytonos. A **vastag piros** vonal azt jelenti, hogy a gyorsjárat a még meglévő anyagba menne.

## 3. Mérés

A rajz fölött a **Mérés** gombbal két pont távolságát vagy egy pont nullponttól mért helyét kapod meg. A célkereszt magától a végpontokra, ívközepekre és a nullpontra ugrik. Ha szabadon akarsz mérni, tartsd nyomva a **Shift** billentyűt. Kilépés: **Esc** vagy **Mérés vége**.

![Két pont távolsága](utmutato/meres.webp)

## 4. A program szerkesztése

### Több program: a fülek

Minden nyitott program egy közös sorban van, legfelül, akkor is, ha az egyik esztergára, a másik marógépre való. A fülre kattintva a gép, a rajz, a szerszámok és a nyersdarab együtt vált át. A sor a *Csak a rajz* nézetben is látszik.

![Eszterga- és maróprogram egymás mellett nyitva, a két revolver egy fülön](utmutato/fulek.webp)

- **Két revolver, egy fül.** Nyisd meg az egyik oldal programját, aztán a másik kártyán a **Megnyitás** gombbal a párját. Innentől együtt váltanak és együtt záródnak be, a kódjuk egymás mellett marad.
- **A fül menüjében** (kattintás az aktív fülre) a pár szétválasztható, a két oldal felcserélhető, és csak az egyik is bezárható. Két külön fülön lévő bal és jobb program az *Egy fülre ezzel* ponttal kapcsolható össze.
- **A gép a programhoz tartozik.** Ha fent másik gépet választasz, csak az elöl lévő program gépe változik, és ezt a mentett programnál legközelebb is tudja. Ha a program láthatóan nem arra a gépre való, rákérdez, és üres lapot is ajánl.
- **Megnyitáskor** a program a tartalmából felismeri, hogy eszterga- vagy maróprogram, és a legutóbb használt ilyen gépedet választja. Ha nem egyértelmű, a mostani gépen nyílik meg.
- **Azonos nevű programoknál** a fülön az is látszik, amiben a helyük eltér, például a gép mappája. A kód fölött mindkét oldalon ott a teljes útvonal, projektből nyitva a projekt neve és az eredeti mappa vége. Összehasonlításkor is ez áll a két program fölött.
- **A kód fölötti útvonal**: ha nem fér ki, az eleje rövidül. **Dupla kattintás** rajta: a mappa útvonala kijelölve a vágólapra kerül. Windowson és Linuxon mellette a **mappa ikon** a fájlkezelőben nyitja meg a helyét.
- **Sok fülnél** a sor húzható vagy görgethető, a végén lévő nyíl pedig listában mutatja mindet a megnevezésükkel. A **+** új programot nyit meg.

### Szerkesztés

- **Program mentése:** Ctrl+Shift+S, vagy jobb fent a **Mentés** gomb listájából. Csak a programot írja ki, G-kódként, ahogy a gépre kerül.
- **Projekt mentése:** Ctrl+S. A szerszámokkal, alprogramokkal, makrókkal és nyersdarabbal együtt, egyetlen fájlba, lásd a 15. fejezetet. Mindkettő a **Fájl** menüben is ott van. A jobb felső **Mentés** gomb gépen és telefonon is ugyanazt a listát nyitja: program, program másként, projekt. Ha csak a projektet mented, a program saját G-kód fájlja nem változik; erről az üzenet is szól.
- Módosított program bezárásakor menteni is lehet, az Enter mentés nélkül zár be. A nem mentett programot a fülön pont jelzi, és kilépés után is megmarad.
- **Visszavonás:** Ctrl+Z. A program műveleteinél is működik, például a kontúr eltolásánál.
- **A program menüje:** jobb klikk vagy hosszú nyomás a fülre, vagy kattintás az aktív fülre. Két revolvernél az egyes programoké a kártyájuk fejlécében lévő három pont.
- **Mondatszámok:** *Szerkesztés → Mondatszámok újraszámozása vagy törlése*. A GOTO és a P/Q hivatkozásokat is átírja.
- **Két változat összevetése:** *Program → Összehasonlítás másik programmal*. Egymás mellett látod az eltéréseket.

**Egy fájlba kimentett programok szétválogatása.** Ha a gép az összes programot egyetlen fájlba mentette (például `ALL-PROG.TXT`), a program O-számonként külön fájlba teszi őket.

1. *Fájl → Programok szétválogatása egy fájlból*, majd válaszd ki a fájlt. A telefonod vagy a böngésző ilyenkor a célmappát is kérheti.
2. A listában látod a talált programokat: a számuk, a nevük, hány sorosak, és van-e már ilyen a mappában. Amelyik nem kell, azt kapcsold ki.
3. **Szétválogatás**. A fájlok kiterjesztés nélkül, az eredeti mellé kerülnek, és `%` jellel kezdődnek és végződnek, így a gépre visszatölthetők.

![Programok szétválogatása](utmutato/szetvalogatas.webp)

- Az eredeti fájl mindig megmarad.
- Ami már megvan, és **azonos**, azt nem írja újra. Ami megvan, de **eltér**, azt csak akkor írja felül, ha *A már meglévő, eltérő fájlok felülírása* be van kapcsolva. Ezzel egy javított programot is lecserélhetsz a régire, ezért előbb nézd meg, melyik a jó.
- Ha egy szám kétszer szerepel, a második `_2` végződést kap.
- Ha a fájl végéről hiányzik a `%`, a program figyelmeztet: a kimentés félbeszakadhatott, és az utolsó program hiányos lehet.

**Program fényképről.** *Fájl → Program beolvasása fényképről*: papírról vagy a gép képernyőjéről olvas be programot, internet nélkül. Ha marós programot olvasol be esztergán, vagy fordítva, a megfelelő gépen nyílik meg.

1. Válassz egy vagy több képet. A két hasábos képernyőt nem kell szétvágni, és ami két képen átfed, az csak egyszer kerül be.
2. Várj, amíg dolgozik. Egy sűrű, két hasábos képernyőfotó számítógépen nagyjából fél perc, telefonon több.
3. Nézd át a sorokat a kép mellett. A **sárga** sor bizonytalan, de a többit is olvasd át: egy rossz tizedesjegy a gépen veszélyes.
4. **Megnyitás új programként** vagy **Beszúrás a kurzorhoz**.

![Fényképről felismert program a kép mellett](utmutato/fenykep.webp)

## 5. A pálya szerkesztése a rajzon

Kapcsold be a rajz fölött a **Szerkesztés** gombbal, vagy **Ctrl+E**. Amit a rajzon elmozdítasz vagy törölsz, az a programban is átíródik.

![Egy vonal húzása: kékkel az új pálya](utmutato/palyaszerkesztes.webp)

**Kijelölés**

- **Kijelölés kapcsoló** (gépen a **K** billentyű is): bekapcsolva minden kattintás vagy koppintás **hozzávesz** egy elemet, a már kijelöltet pedig **leveszi**. Ha mellényomsz, az eddigi kijelölés megmarad. Ha kész vagy, kapcsold ki: a kijelölés rögzül, a rajzot szabadon mozgathatod, nagyíthatod.
- Vonalakat vagy sarkokat jelölhetsz ki, egyszerre csak az egyik fajtát.
- **Az összes megszüntetése:** a sávban a darabszám melletti **✕** (például **3 sor ✕**), gépen az **Esc** is.
- Forgatás, méretezés, offset és szám beírása közben a kijelölés magától rögzül, utána visszaáll.
- Húzz keretet üres helyről. **Balról jobbra** (kék) azt jelöli ki, ami teljesen benne van, **jobbról balra** (zöld, szaggatott) azt is, amit csak érint.
- **Telefonon** szerkesztés közben a rajzé az egész hely, a kód a **Kész** után jön vissza. Az ujjal húzás a rajzot mozgatja; a kijelölt részt akkor húzhatod arrébb, ha a **Kijelölés** már ki van kapcsolva.
- A gyorsjárat alapból kimarad a keretből, a sávban lévő kapcsolóval bekapcsolható.

**Mozgatás**

- **Húzással:** a kék vonal előre mutatja az eredményt. Más pontok közelében rájuk ugrik (zöld kör), Shift mellett csak egy tengelyen mozdul.
- **Számmal:** nyomd meg az **X**, **Y** vagy **Z** billentyűt, és írd be, mennyivel kerüljön arrébb. Több tengelyt is megadhatsz egymás után, akár húzás közben. Az **Enter** hajtja végre. Esztergán az X átmérőben értendő.

**További műveletek**

- **Delete:** törli a kijelölt sorokat. Ha a sorban más is van (például S vagy M kód), az megmarad.
- **Lekerekítés, Letörés:** kattints egy sarokra, és add meg a méretet. Több sarok egyszerre is mehet: jelöld ki a vonalakat, amelyek közé kell.
- **Az eszközök ikonjai a rajz fölött** vannak, mindig ugyanabban a sorrendben: eltolás, offset, forgatás, méretezés, lekerekítés, letörés, törlés. Ami halvány, ahhoz előbb ki kell jelölni valamit. A számokat a rajz alatti sávban adod meg.
- **Dupla kattintás** egy vonalon: az egész összefüggő kontúr kijelölése.
- **Offset:** nagyobb vagy kisebb kontúr, lásd lent.
- **Forgatás, Méretezés:** a megadott középpont körül. A méretezés arányosan nagyít; ha minden oldalon ugyanannyi ráhagyás kell, az offsetet használd.
- **Ctrl+Z:** visszavonás. **Esc:** mégse, majd kilépés.

A kijelölt rész szomszédai a helyükön maradnak, és a mozgatott véghez igazodnak. A ráállás és a kiállás együtt megy a kontúrral. A program minden lépés után újraszámolja a pályát, és ha nem pontosan a kívánt mozgás jönne ki, **nem nyúl a kódhoz**, hanem kiírja, miért.

Nem húzható a ciklusok pályája (G71, G81 és társai), a külön fájlban lévő alprogram és a G68-cal elforgatott rész. Ezeket a kódban kell átírni. Ha egy sor ciklusban többször lefut, a módosítás minden futására érvényes.

**Offset: nagyobb vagy kisebb kontúr**

Az offset minden elemet a rá merőleges irányban, ugyanannyival tol el. Az ívek sugara is változik, a sarkok élesek maradnak.

1. Nyomd meg az **Offset** ikont (vagy az **O** billentyűt), és kattints a kontúr **első**, majd **utolsó** elemére. **Dupla kattintással** az egész összefüggő kontúr kijelölődik.
2. Írd be a távolságot. A rajzon mindkét irány látszik.
3. Ha az eredeti is kell, kapcsold be a **Másolat** jelölőt: megadhatod, hány fogás legyen, és hogy az eredeti elé vagy után kerüljenek. A fogások közé kiállás és ráállás is kerül. Bekapcsolás nélkül a program az eredetit írja át.
4. Válassz irányt a **+** vagy a **−** gombbal: a **+** nagyobb kontúr, esztergán az anyagtól el; a **−** kisebb, esztergán az anyag felé. A rajzon a megfelelő vonalra is kattinthatsz. Enterre a beírt szám előjele dönt.

![Zárt kontúr offsetje, mindkét irány előnézete](utmutato/offset.webp)

![Három nagyoló fogás a simító kontúrból](utmutato/offset-eszterga.webp)

Jó tudni:

- **Esztergán** a távolság a felületre merőleges: 0,5 mm offset átmérőben 1 mm.
- Ha egy rövid elem vagy kis belső ív már nem fér el, kimarad, a szomszédai érnek össze. Ha az egész nem fér el, a program kiírja a legnagyobb lehetséges értéket.
- Zárt kontúrnál a rá- és a kiállás változatlan alakkal megy a kontúrral.
- **G41 / G42** alatt a vezérlő is eltol, a kettő összeadódik. Erre figyelmeztet, és ott csak az átírás működik.
- Hurokban vagy alprogramban többször lefutó kontúrnál is csak az átírás működik.
- A másolatok lejátszása után ellenőrizd a kiállást, főleg ha szorító vagy váll van a közelben.

## 6. Szerszámok

Alul, a **Szerszámtábla** fülön adod meg, milyen szerszám van a programban.

**A nagy részét a program magától kitölti** a szerszámhívás sorában lévő zárójeles szövegből:

| A programban | A táblába kerül |
|---|---|
| `T1 M6 (MARO D16)` | név, átmérő 16 |
| `T2 M6 (FURO 8.5)` | név, átmérő 8.5, fúró csúcs |
| `T3 M6 (LETORO D16 90 FOK)` | név, átmérő 16, letörő 90° |
| `T0101 (CNMG 120408)` | név, 80°-os rombusz, R0.8 |
| `T0202 (35 ROMBUSZ R0.4)` | név, 35°-os rombusz, R0.4 |
| `T0303 (BESZURO 3MM)` | név, 3 mm-es beszúró |

Esztergán így már csak a lapka **helyzetét** kell megnézned. Marón a kitalált adat dőlt betűs. Amit te írsz be, az az erősebb, és ha kitörlöd, visszajön a program szövege. Ha a szöveg nem egyértelmű (például `FURO 12/7.5`), az átmérő üres marad. A szerszámhívás fölötti sorban és a program elején, `(T10 FURO D25)` formában felsorolt neveket is megtalálja.

![A szerszámok neve, átmérője és alakja a program megjegyzéséből](utmutato/szerszamnev.webp)

**A név átírása a programot is átírja.** Ha a táblázatban más nevet adsz meg, a szerszámhívás sorában a zárójeles szöveg cserélődik, minden olyan sorban, ahol ugyanez a név állt. Ha a hívás mellett nem volt megjegyzés, odakerül. A vezérlő miatt a név ékezet nélküli nagybetűs lesz. A kódban Ctrl+Z-vel visszavonható. Ha a szerszámot egy alprogram hívja, a név csak a táblában változik.

**Esztergán** a *Táblázat* nézetben egyszerre látod és írod minden szerszám nevét, alakját, méretét és helyzetét. Az *Egyenként* nézetben a szár, a döntés és a bemérési pont is állítható, nagy rajzzal.

**Külön korrekció, például T0405.** A 4-es szerszám az 5-ös korrekcióval. Ha a program egy szerszámot több korrekcióval hív, mindegyik külön sort kap. Eleinte ugyanaz az alakjuk, amit átírsz, csak arra a hívásra vonatkozik. Így adható meg például egy beszúró, amelyiknek a bal és a jobb sarka is be van mérve: a T0404 helyzete *a tokmány felé dolgozik*, a T0405-é *a tokmánytól el*.

**Alakos lapka rajzolása esztergán.** Az *Alak* listában válaszd az **Alakos, rajzolt** pontot, és rajzold meg a lapka körvonalát.

- Kattintás: új pont a legközelebbi oldalon. A pontok húzhatók, a számok a jobb oldali táblázatban is beírhatók. Az **R** a sarok lekerekítése.
- A **kereszt a programozott pont** (X0 Z0). A **Bemérés ide** gomb a kijelölt pontot teszi azzá.
- A **Méretezés** gombbal két pont távolsága írható be, a **Tükrözés** megfordítja a lapkát.
- **Háttérkép:** a lapka fényképe vagy rajza a rács mögé tehető és körberajzolható, ugyanúgy, mint az alakos marónál (12. fejezet).
- A méretek valódi mm-ben vannak, az X is, nem átmérőben.

A nyersdarabból pontosan ilyen alak válik le, a homorú rész is megmarad a darabon. G41/G42-höz a rajzolt lapkának nincs csúcssugara, azzal ne használd.

![Alakos esztergalapka rajzolása](utmutato/lapkarajz.webp)

- **Esztergán** a lapka alakját, élhosszát, csúcssugarát és állását. A rajz mutatja, hol van a programozott pont.
- **Marón** az átmérőt, a hosszt és a csúcs alakját (lapos, gömb, sarokrádiuszos, fúró, letörő, alakos).

![Szerszámtábla esztergán](utmutato/szerszamtabla.webp)

**Középen álló késnél** (rombusz, háromszög, négyzet) a *Bemérési pont Z-ben* mezővel választod ki, mihez van bemérve: a csúcssugár közepéhez (ez az alap), vagy az elméleti csúcshoz a tokmány felől vagy a szabad oldalról. A rajzon a kereszt mutatja.

**A szerszámozás a programhoz tartozik.** Amit beállítasz, azt a program megjegyzi, gépenként külön, így ugyanazon a T számon másik programnál más szerszám lehet. Új program a *gép alapjából* indul, az első módosítástól lesz sajátja. A táblázat fölött látod, melyik érvényes. Az **Átvétel, mentés…** gombbal:

- átveheted egy másik program szerszámozását,
- névvel elmentheted a mostanit, hogy máskor is betölthesd,
- a mostanit megteheted a gép alapjának, vagy üres táblával kezdhetsz.

Ezekből számol az anyagleválasztás, a G41/G42 pálya és a *Nézet → Mi látsszon a rajzon → Kész kontúr*. 

## 7. Nyersdarab

*Program → Nyersdarab*. Nem kötelező, de ha megadod, látod, hogyan fogy az anyag, és a program szól, ha gyorsjárat menne bele.

1. Válaszd ki a fajtáját: esztergán **rúd**, **cső** vagy **rajzolt alak**, marón **tégla**, **henger**, **fekvő rúd** vagy **rajzolt alak**.
2. A program a pályából kitölti a méreteket. Írd át, ami nem jó.
3. **Kész**. A nyersdarab ehhez a programhoz tartozik. Ha a gép minden programjánál ezt szeretnéd, kapcsold be: *Ez legyen a gép alapértelmezettje is*.

![Rajzolt nyersdarab](utmutato/nyersdarab.webp)

**Alakos előgyártmány rajzolása:**

1. *Rajzolt alak*, majd kattints sorban a **fél metszet** sarkaira. Elég nagyjából.
2. Az első pontra kattintva bezárul az alak.
3. A táblázatban írd be a pontos méreteket, a **Sarok** oszlopban a rádiuszt (R) vagy a letörést (C).
4. Amit nem tudtál pontosan megmérni, azt jelöld a **?** oszlopban.
5. A **Mentés** gomb `.alak` fájlba teszi, amit később bármelyik programhoz megnyithatsz.

**Kész alak folytatása:** a STEP-ből vett, megnyitott vagy korábban rajzolt alakot is továbbrajzolhatod. A rúdból, csőből és hengerből is rajzolható alak lesz, ha átváltasz a *Rajzolt alak* fülre.

- **Pontok hozzáadása**: amíg be van kapcsolva, minden kattintás új pontot tesz a legközelebbi vonalba. A pontok közben is húzhatók. Még egy nyomás kikapcsolja.
- **Új test**: külön testet rajzolsz ugyanebbe a nyersdarabba, akár a darabtól elválva. Az első pontra kattintva zárul be. Ha a meglévő alakon **belül** rajzolod, üreg lesz belőle. Két test vonala nem keresztezheti egymást.
- **Átrajzolás**: ha a meglévő alakból csak néhány rész kell. Az alak halvány, szaggatott sablon lesz, és arra rajzolod az újat. A sablon sarkaira ráugrik, a rádiuszt és a letörést is átveszi. További részhez nyomd meg az *Új test* gombot. A **Kész** után csak az marad meg, amit rajzoltál, a sablon eltűnik. A *Sablon elvetése* gomb hamarabb is leveszi.
- **Test törlése**: a *Kontúr* listában kiválasztott testet veszi ki.

![Átrajzolás: a régi alak szaggatott sablon, rajta két új test](utmutato/atrajzolas.webp)

**Kész darab a rajzon:** ha be van töltve a [kész darab modellje](#7b-kész-darab-modell), a kontúrja kékkel megjelenik a nyersdarab rajzán, így a ráhagyással együtt körberajzolhatod. A rajz alján a *Kész darab* kapcsolóval vehető le és tehető vissza, a program megjegyzi.

- Ha a modell egyik sarkának közelébe kattintasz, az új pont pontosan oda ugrik, lekerekített saroknál a rádiuszt is átveszi.
- Rúdnál, csőnél, téglánál és hengernél is látszik, így rögtön kiderül, belefér-e a darab.
- Marón felülnézetben a test élei látszanak. A *Rajzolt forgástest* fajtánál a darab legnagyobb átmérője magasságonként.

![A kész darab körberajzolása a nyersdarabhoz](utmutato/nyersdarab-kesz-darab.webp)

**Rádiusz és letörés:** ne az ív két végét jelöld meg, hanem egyetlen pontot, az **éles sarkot**, ahol a két vonal lekerekítés nélkül találkozna. A sugarat ennek a pontnak a *Sarok* oszlopába írd, az ívet a program rajzolja meg. Három gyakori eset:

| Mit szeretnél? | Hova tedd a pontot? | Sarok |
|---|---|---|
| Lekerekített él (Ø40, homlok Z0, R3) | Ø40 Z0 | R 3 |
| Belső rádiusz vállnál (Ø40-ről Ø60-ra Z-25-nél, R5) | Ø40 Z-25 (a Ø60 Z-25 pont éles marad) | R 5 |
| Félgömb a rúd végén (Ø20) | Ø20 Z0, előtte Ø0 Z0 | R 10, az átmérő fele |

**Előgyártmány STEP fájlból** (*STEP fájlból* gomb): ha a tervezőtől kaptál `.stp` vagy `.step` testet, nem kell rajzolni.

1. *STEP fájlból*, majd válaszd ki a fájlt. Be is húzhatod az ablakba.
2. Forgasd be a testet kattintással: tengely, homlok, C nulla. A lépések ugyanazok, mint a kész darabnál, lásd [Kész darab](#7b-kész-darab-modell).
3. Az utolsó lépésben a metszetet látod. Itt is áttehető a Z0: kattints arra a felületre vagy sarokra.
4. Ha több test van benne, kapcsold ki, ami nem a darab, például a készüléket.
5. **Átvétel**. A kontúr pontjai a rajzolóba kerülnek, a sarokrádiuszokkal együtt, és mind átírható. A nullpont utólag is áthelyezhető: jelölj ki egy pontot, és nyomd meg a *Pont a Z0-ra* gombot. Ha a fájl a kész darab, az *Egész alak vastagítása* mezővel adhatsz rá ráhagyást.

![Nyersdarab STEP fájlból](utmutato/step.webp)

Ami nem teljesen forgástest (szögletes talp, furatkör, keresztfurat), abból a legteltebb metszet lesz körbeforgatva; a szöge állítható. Marón a STEP test befoglaló méretéből tégla is lehet.

**Körberajzolás fotó, rajz vagy PDF alapján** (*Háttérkép* gomb): a kép halványan a rács mögé kerül, és arra rakhatod a pontokat.

1. *Háttérkép*, majd válaszd ki a képet vagy a PDF-et. A vágólapról **Ctrl+V**-vel is beillesztheted, vagy behúzhatod az ablakba.
2. **Egyenesbe**: kattints egy vízszintes vagy függőleges él két végére, *Alkalmaz*. A ferde fotó beáll.
3. **Méretre**: kattints két pontra, aminek ismered a távolságát, írd be mm-ben, *Alkalmaz*. Minél távolabb van a két pont, annál pontosabb.
4. **Helyére**: kattints egy ismert pontra, például a homlok és a középvonal metszésére, és írd be az Ø-t és a Z-t.
5. *Vissza a rajzoláshoz*, és rakd körbe a pontokat. A pontos méreteket utána a táblázatban írd át. Ha a rajz nem méretarányos, a kép csak a pontok felrakásához jó, a méretekhez a rajz számait használd.

![Körberajzolás háttérkép alapján](utmutato/hatterkep.webp)

A kép kézzel is húzható, a sarkainál méretezhető, a felső körnél forgatható; telefonon két ujjal. Az **Erősség** a halványságot állítja, a **Negatív** fehér lapra készült rajznál kíméli a szemet. A *Kép igazítása* gombbal bármikor visszaválthatsz.

A ferdén készült fotó torzít, ezért szemből és távolabbról fényképezz. **PDF-nél** a program megkérdezi, melyik lap kell, és mi a rajz léptéke; a lap ezután valódi méretben kerül a háttérbe, csak a helyére kell tenni. Szkennelt vagy kicsinyítve nyomtatott lapnál a *Méretre* gombbal ellenőrizd. A kép csak a program bezárásáig marad meg, az alakkal és a projekttel nem mentődik.

**Marón, felülnézetben rajzolva:** a *Rajzolt felülnézet* fajtánál bármilyen zárt alakot rajzolhatsz X–Y síkban, akár szívet is; a *Felső Z* és a *Magasság* adja a vastagságát.

![Felülnézetben rajzolt nyersdarab](utmutato/nyersdarab-felul.webp)

- Kattints sorban a sarkokra, az elsőre visszakattintva zárul be. Az íveket a sarkok **R** értéke adja.
- Az *Új kontúr* a meglévőn belül rajzolva lyuk, mellette külön darab.
- Ugyanazok az eszközök vannak meg, mint a forgástestnél: rács, *Méretezés*, *Kijelölés*, offset, *Háttérkép* körberajzoláshoz, mentés `.alak` fájlba. A *Tükrözés* X irányban fordítja meg.
- Ha előbb téglát vagy hengert adtál meg, abból indul a rajz.
- A mostani forgástest-rajzoló marón *Rajzolt forgástest* néven van.

**Második felfogás:** a *Rajzolt alak* alatt az *Átvétel előző megmunkálásból* listában válaszd ki az első oldal programját (legyen nyitva egy másik fülön), majd nyomd meg a **Megfordítás** gombot. Elmentett alaknál ugyanez: nyisd meg a fájlt, és **Megfordítás**.

**A helyére tolás:** megfordítás után a darab teteje a Z0-n van. Az **Eltolás Z-ben** mezőbe írt értékkel az egész alak elmozdul, a szerkeszthető pontokkal és a táblázat Z értékeivel együtt. Ha tudod, melyik felület a nullpont, még egyszerűbb: jelöld ki egy pontját, és nyomd meg a **Pont a Z0-ra** gombot.

**Méretezés a rajzolt nyersdarabon:** nyomd meg a **Méretezés** gombot, válaszd ki az első (A), majd a második pontot (B), és írd be alul a távolságot. A **Hossz** a Z irányú távolság, a **Sugárban** a falvastagság vagy a váll magassága. A B pont mozdul, a vele egy vonalban lévő szomszédaival együtt, így az oldalak egyenesek maradnak. Ha inkább az A mozduljon, nyomd meg a **Másik mozogjon** gombot. A végén nyomd meg újra a *Méretezés* gombot.

**Telefonon** a rajzé a legtöbb hely. Az eszközök sora oldalra húzható. A kijelölt pont átmérője, Z értéke és sarka a rajz alatt rögtön átírható. A **Pontok táblázata** és a **Fájl, eltolás, offset** gomb nyitja és csukja a többit.

**Több pont egyszerre:** nyomd meg a **Kijelölés** gombot (**K**), és kattints vagy koppints sorban a pontokra; egérrel keretet is húzhatsz. A gomb nélkül: **Ctrl + kattintás** egy-egy pontra, **Shift + húzás** a kerethez, **Ctrl+A** mindre. A táblázat sorain is működik, ott a Shift + kattintás tartományt jelöl.

- Bármelyik kijelölt pontot húzod, a többi vele megy.
- A megjelenő sávban számmal is megadható: **Ø eltolás**, **Z eltolás**, közös **Sarok** (R vagy C), **Törlés**.
- **Esc** vagy a **✕** megszünteti a kijelölést.

**Teljes képernyő:** gépen az ablak jobb felső gombjával vagy az **F** billentyűvel a rajzoló kitölti a képernyőt. Az állását megjegyzi.

**Offset a rajzolt nyersdarabon:** a ponttáblázat alatt írd be a távolságot, és nyomd meg a **+** (nagyobb) vagy a **−** (kisebb) gombot. Az egész alakra vagy egy szakaszra is mehet: utóbbinál jelöld ki az első pontot, és írd be az utolsó pont sorszámát. A lekerekítések sugara és a letörések mérete is igazodik, a tengelyen fekvő oldal marad.

## 7/B. Kész darab (modell)

Ha megvan a kész darab STEP fájlja (`.stp`, `.step`), a program tudja, mit kell kapnod a végén. A kontúrjából, furataiból programot készíthetsz, és megnézheted, mennyire egyezik vele a megmunkált darab. Esztergán és marón is működik, esztergamaró gépen még nem.

**Betöltés:** húzd be a fájlt az ablakba, és válaszd a *Kész darab* gombot, vagy *Program → Kész darab (modell)*. Az előgyártmány ettől külön van, a kettő egyszerre is bent lehet.

### Esztergán

**Beforgatás**, kattintással. Húzással forgatsz, görgővel nagyítasz. Minden lépést jobb klikk vagy a *Tovább* gomb nyugtáz, telefonon a *Tovább*.

1. **Forgástengely:** a program magától felismeri. Ha másik kell, kattints egy hengeres felületre, és a tengelye a Z tengelyre kerül. **Ha ugyanarra a hengerre újra rákattintasz, a darab átfordul**, így választod ki, melyik vége legyen a megmunkálás felé. A Z+ nyíl mutatja, merről jön a szerszám.
2. **Homlok, Z0:** kattints arra a homlokra, ahol a Z0 legyen. Ha nem kattintasz, az első homlok az.
3. **C nulla:** kattints egy furatra, zsebre vagy lapolásra, és az a C0 irányba (X+) fordul. Újabb kattintásra 90 fokkal továbbmegy, és a szög be is írható. Sima forgástestnél ez a lépés kimarad.
4. **Metszet:** esztergán a darab egy síkban vett metszete számít. Ha a darab nem teljesen forgástest, itt állíthatod a szögét, a C0-tól mérve.

![A kész darab beforgatása](utmutato/modell-beforgatas.webp)

**Mit lehet vele kezdeni** (*Program → Kész darab*):

- **Kontúr a tervezőasztalra:** a metszet valódi egyenesekkel és ívekkel kerül a lapra. Ha a lap üres, a tervezőasztal megnyitásakor magától felkerül. Ha már van rajta rajz, a lap fölötti *Kész darab* gombbal teheted rá. *Megmunkálás → Új nagyolás* vagy *Új simítás*, és mehet a programba.
- **Nyersdarab a modell köré:** rúd, 2 mm ráhagyással az átmérőn, 1 mm-rel a homlokon és 10 mm-rel hátul.
- **Összehasonlítás:** a program végére áll, és a modell kontúrját kiszínezi.

| Szín | Jelentés |
|---|---|
| zöld | tűrésen belül jó |
| kék | legfeljebb 1 mm anyag maradt rajta |
| szürke | több mint 1 mm anyag van rajta, általában még nincs megmunkálva |
| piros | belemarás: a darab kisebb lett a modellnél |
| lila | a nyersdarab már eleve kisebb volt |

A számra kattintva a legnagyobb eltéréshez ugrik, a kontúrra mutatva pedig látod az ottani eltérést. A *Tűrés* átírható. Lejátszás közben is követi a megmunkálást.

![Összehasonlítás a modellel](utmutato/modell-osszehasonlitas.webp)

**Jó tudni:**

- A szimulált darabot méri, nem a valódit: a kopást, a kihajlást és a bemérés hibáját nem látja.
- Akkor pontos, ha a Szerszámtáblában minden késnek megvan a lapkája. Ha valamelyiké hiányzik, a tábla szól.
- Belső sarokban a lapka csúcssugara miatt mindig marad egy kevés anyag, ez kéken látszik.
- A modell metszete a programmal és a projektfájllal együtt mentődik, maga a STEP fájl nem.

### Marón

**Beforgatás** kattintással, négy lépésben. Mindegyiket jobb klikk vagy a *Tovább* nyugtázza:

1. **Felső oldal:** kattints arra a lapra, amelyik felfelé nézzen, ahonnan a szerszám jön. Ha ugyanarra újra rákattintasz, a darab átfordul.
2. **Z0:** kattints arra a lapra, ahol a Z0 legyen. Ha nem kattintasz, a legfelső lap az.
3. **X irány:** kattints arra az oldalra, amelyik az X+ felé nézzen. Újabb kattintásra 90 fokkal továbbmegy, a szög be is írható.
4. **X0 Y0:** kattints egy furatra, és a közepe lesz a nullpont. Vagy két oldalra: az egyik az X0, a másik az Y0.

**Megmunkálás a testről** (*Program → Kész darab*, *Megmunkálás* fül, vagy a tervezőasztalon a *Kész darab* gomb):

1. Ha nincs még nyersdarab, *Nyersdarab a modell köré*: tégla, körben 2 mm, felül 1 mm ráhagyással.
2. Kattints a testen arra, amit meg kell munkálni: egy furatra, a darab oldalára vagy egy zseb falára. Újabb kattintás leveszi. *Az összes függőleges furat* egyszerre kijelöli mindet, a több egyforma furat egy sorba kerül.
3. Furatnál válaszd ki, hogy *Fúrás* vagy *Kontúrmarás belül* legyen.
4. **Tovább a tervezőasztalra:** a vonalak és a megmunkálások készen kerülnek oda. Nézd át a szerszámot, a fordulatot, az előtolást és a fogásmélységet, aztán *Mind beszúrása*.

![Furatok és falak kijelölése a testen](utmutato/modell-maro.webp)

Minden megmunkálás a nyersdarab tetejétől indul, akkor is, ha a furat egy süllyesztés alján kezdődik. Az átmenő furat 1 mm-rel a darab alá ér, fúrónál a csúcsa ezen felül: nézd meg, van-e alatta hely. A külső kontúr pontosan a darab aljáig megy.

**Összehasonlítás** fül: a program végén megmaradó darabot hasonlítja a modellhez, a színek ugyanazok, mint esztergán. Mutass egy felületre, és látod az ott mért eltérést. A számra kattintva odafordul a legnagyobbhoz. A *Tűrés* itt 0,1 mm-ről indul.

![Összehasonlítás marón: két furat rossz helyre került](utmutato/modell-maro-osszehasonlitas.webp)

**Mire nem jó még:**

- Csak függőleges furatot és falat lehet róla felvenni. Ferde furathoz és szabad felülethez nem készül program, az összehasonlítás viszont azokat is méri.
- A zseb falát járja körbe, a közepét nem üríti ki. Nagyobb zsebnél ott anyag marad, ezt az összehasonlítás is mutatja.
- A felső él letörését külön kell megírni.
- 1 mm-nél több megmaradt anyagnál már csak a szürke szín látszik, pontos szám nem.

## 8. Nézd meg belülről

Ha van nyersdarab, a rajz fölött megjelenik a **Metszet** gomb. Térben választhatsz egész darabot, félnézet-félmetszetet vagy teljes metszetet.

![Teljes metszet](utmutato/metszet.webp)

**Marón** ugyanez a gomb síkkal metszi el a térbeli darabot:

1. **Metszet**, majd válassz síkot: *elöl (XZ)*, *oldalt (YZ)*, *felül (XY)*, vagy *negyed kivágva*.
2. A rajz alatti sávban a **csúszkával** eltolod a síkot, vagy beírod a helyét (például Y 12,5).
3. A **Szög** a Z tengely körül forgatja el a síkot. A nevezetes szögeknél (45, 90…) a csúszka megfogja, bármilyen más szög beírható.
4. **Köv. furat**: a sík a következő furat közepén megy át. Forgástestnél, például egy tárcsánál a furat szögébe fordul, így a döntött furat is hosszában látszik.
5. **Másik fele**: a darab túlsó oldalát vágja le. **Szembe**: merőlegesen nézel a metszetre. **Metszet ki** (telefonon ✕): újra az egész darab.

Lejátszás közben is működik, így látod, meddig ér be a szerszám. A metszett felület vonalkázott.

![Döntött furatok metszete marón](utmutato/metszet-maron.webp)

Rajzolt alaknál és marón a narancs felület nyersen maradt, a kékesszürkét már megmunkálta a szerszám. Ha a nyersdarab előző megmunkálásból való, a **zöld** felület az, amit ez a program munkál meg, a kékesszürke az előző felfogásból jött. A színek átírhatók: *Nézet → A darab és a kés színe*. Ha csak a kész darabot néznéd: jobb klikk a rajzon, **Szerszámpálya elrejtése**, aztán ugorj a program végére. Ugyanitt a **Nyersdarab elrejtése** fordítva: csak a pálya marad. Ilyenkor a buborék és a szinkronjelölők sem látszanak, a *Kész kontúr* viszont igen, ha be van kapcsolva; a rajz fölötti **Pálya rejtve** gombbal minden visszajön.

## 9. Két revolver

- A két program egyszerre fut, és a szinkronkódoknál bevárják egymást. A lejátszócsíkon látod, melyik mennyit vár.
- A rajz fölötti gombbal (**Két oldalon**) választod ki, hogy a két pálya két oldalon, **egy oldalra tükrözve** vagy külön rajzon legyen.
- A felső sáv **osztott téglalap** gombjával a két program a rajz **két oldalára** vagy alá kerül. A kártyák közötti rést húzva állítod a szélességüket, dupla kattintásra visszaáll.
- **Alprogramok egymás mellett**: az *Alprogramok* fülön egy alprogramra kattintva a másik oldal azonos számú alprogramja is megnyílik mellé. Ha a másik oldalon nincs ilyen, az üres kártya **Alprogram…** gombja sorolja fel, amit az az oldal hív. Más számút is mellé tehetsz: kártya **⋯** gombja → *Itt inkább*. Így látszik például, mit csinál a jobb oldal, amíg a bal a lapkacsere-programban van.
- *Program → Megállás-próba* megmutatja, mi történik, ha az egyik oldal lapkacsere miatt kiáll.

![A két oldal azonos számú alprogramja egy fülön, a jobb oldalon másik választható](utmutato/alprogramok.webp)

![Egy oldalra tükrözve, félmetszetben](utmutato/tukrozve.webp)

Tükrözve a bal és a jobb pálya külön színű, és egy metszeten látod, hol dolgozik a két kés.

## 10. Kontúr eltolása, nagyolás simítóból

*Szerkesztés → Kontúr eltolása*. Ráhagyáshoz vagy ahhoz, hogy a simító kontúrból nagyoló fogásokat készíts.

1. Add meg a kontúr **elejét** és **végét** sorszámmal vagy N számmal, vagy jelöld ki a rajzon.
2. Írd be az eltolást, például X **2** mm. Átmérőben (Ø) vagy sugárban (R) is megadhatod.
3. Nagyoláshoz kapcsold be a **Másolás** kapcsolót, állítsd be a darabszámot, és válaszd az **Elé (nagyolás)** gombot.
4. A rajzon narancs a kijelölt kontúr, szaggatott az új helye. Ha jó, illeszd be. Ctrl+Z visszavonja.

![Két nagyoló fogás a simító kontúrból](utmutato/kontur.webp)

## 11. Makrók

Alul, a **Makrók** fülön minden változót látsz, amit a program használ.

- A **Kezdőérték** oszlopba írod be, amit a gépen is be kell állítani. A szimuláció azonnal ezzel számol.
- Az **Aktuális** oszlop a lejátszás pillanatnyi helyén érvényes érték.
- **Piros sor:** a program olyan változót olvas, aminek nincs értéke.
- **Következő darab:** a számlálók léptetése, így kipróbálhatod, mi történik például a 20. darabnál.
- Egy sor képleteit az **F9** számolja ki.

Ha lent kevés a hely, a panel fejlécén a **Kipattintás** gombbal külön ablakba kerül: a fejlécénél húzható, a szélén és a sarkán méretezhető. A mellette lévő gomb **teljes képernyőre** teszi (telefonon is), a **Vissza alulra** visszarakja. Ez a szerszámtáblára és a többi fülre is igaz.

![Makrótáblázat](utmutato/makro.webp)

## 12. Marás

1. Válassz marógépet, és nyisd meg a programot.
2. A **Szerszámtábla** fülön ellenőrizd az átmérőket és a csúcs alakját.
3. *Program → Nyersdarab*: tégla vagy henger, furattal is. Esztergált darabot is megnyithatsz `.alak` vagy STEP fájlból, a tégla mérete is felvehető STEP testről.
4. Lejátszás közben látszik a levett anyag, döntött asztallal is.

![Mart lap zsebbel, furatokkal, letöréssel](utmutato/maras.webp)

**Furatok egy esztergált darabra:**

1. *Program → Nyersdarab → Rajzolt alak → STEP fájlból*. Az *Alak* listában maradjon a *Forgástest a metszetből*. Az `.alak` fájl vagy egy megnyitott esztergaprogram kész darabja is jó.
2. Kattints arra a felületre, ahol a marógépen a Z0 lesz, majd **Átvétel** és **Kész**. A darab tengelye a nullponton megy át, Z irányban áll, és program nélkül is rögtön látszik.
3. Nyisd meg vagy írd meg a fúróprogramot, és a **Szerszámtáblában** add meg a fúró átmérőjét. A furatok lejátszás közben jelennek meg.

![Esztergált darab marógépen, furatokkal](utmutato/karima.webp)

Ha csak szaggatott körvonal látszik, kapcsold be: *Nézet → Mi látsszon a rajzon → Megmunkált darab testként*. Ha semmi, nézd meg, nincs-e bekapcsolva a *Nyersdarab elrejtése*. Esztergamaró gépnél rúd vagy cső adható meg, STEP még nem.

**Alakos szerszám:** olyan alakot vág, amilyet megadsz, legyen az T-horonymaró, lépcsős fúró vagy visszahúzva sorjázó.

1. **Szerszámtábla**, a szerszám sorában a *Csúcs alak* legyen **Alakos**, majd **Profil…**. A rajz az addigi szerszámból indul: ha például Ø8-as fúró volt, a fúró csúcsa és átmérője már ott van, csak a többit kell hozzárajzolni.
2. **Rajzold meg:** *Új rajz*, kattints a szerszám aljának szélére, aztán haladj felfelé a szár felé. Elég az egyik oldal, a másikat a program tükrözi. Új pont bárhova kattintással, a pontok húzhatók, a Delete törli a kijelöltet.
3. A pontos méreteket a táblázatban írd be: minden pontnál az ott mért átmérő és a magasság a szerszám aljától. A rádiuszt több ponttal közelítsd. Vízszintes vállnál ugyanaz a magasság kétszer szerepel, két átmérővel. T-maró például: Ø30 / 0, Ø30 / 7, Ø12 / 7, Ø12 / 40.

![A szerszám profiljának rajzolása](utmutato/profil.webp)

**Fénykép vagy rajz alapján:** nyomd meg a **Háttérkép** gombot, vagy illeszd be a képet **Ctrl+V**-vel. PDF is lehet. A kép a rács mögé kerül.

1. **Egyenesbe:** a szerszám egyik egyenes oldalának két pontja, így a ferde fotó is függőleges lesz.
2. **Méretre:** két pont, aminek ismered a távolságát, például a szár két széle.
3. **Helyére:** kattints a tengelyvonalon arra a magasságra, ahol a szerszám be van mérve, és hagyd a Ø 0, Magasság 0 értéket.
4. **Vissza a rajzoláshoz**, és rakd a pontokat a kép szélére.

A fotót szemből, minél messzebbről készítsd, mert közelről torzít. A pontos átmérőket a táblázatban írd be. A kép csak a program bezárásáig marad meg, fájlba nem kerül.

![Lépcsős fúró körberajzolása fénykép alapján](utmutato/profil-foto.webp)

**Ha nem a csúcsa van bemérve:** a 0 magasság a bemérési pont, vagyis a program Z-je, a rajzon szaggatott vonal jelzi. Ami lejjebb van nála, annak a magassága **mínusz**: például egy vállánál bemért lépcsős fúró csúcsa −40. Rajzolhatsz a vonal alá is, vagy jelöld ki a megfelelő pontot, és nyomd meg a **Bemérés ide** gombot.

**Két hosszkorrekció egy szerszámhoz** (például H7 a csúcshoz, H47 a vállhoz): a profil nulla pontja az legyen, amit a szerszám **saját száma** mér (T7-nél a H7). A szerszámtáblában töltsd ki a *Hossz* oszlopot a T7 és a T47 sorban is. A kettő különbségét a program a H47-tel hívott mozgásoknál figyelembe veszi, akkor is, ha menet közben vált a H-k között. Csak a különbség számít, a pontos teljes hossz nem. Ha valamelyik hiányzik, jelzi.

**Egyélű szerszám (J szerszám, hátrasüllyesztő):** álló főorsóval, oldalra tolva megy át a furaton, alul kiáll középre, aztán forogva, visszafelé süllyeszt.

1. Rajzold meg a profilt úgy, ahogy **forgás közben** vág: a fej a teljes átmérőjével, a nyak, fölötte a váll.
2. Kapcsold be alatta az **Egyélű szerszám (J)** kapcsolót.

- **Álló főorsóval** (M5, M19, M150 vagy szerszámcsere után) nem választ le anyagot. Ha a géped más M-kóddal áll meg vagy pozicionál, írd át: *Beállítások → Gép → Álló főorsó M-kódjai*. A rajzon is csak az egyik oldala látszik, és ha így a darabba érne, a sor piros jelzést kap.
- **Forgás közben** (M3, M4) a megrajzolt profil dolgozik, felfelé is.
- **Átfér ezen: Ø** – üresen a tengelytől az élig mért távolság. Ha a szerszám a tengelyen túl is kinyúlik, írd be a legkisebb furatot, amin átmegy.
- **Az él iránya állva** – magától az oldalra kiállásból derül ki. Ha másképp áll, válaszd ki.
- Ha a programban nincs M3 vagy M4 a szerszámhoz, a program figyelmeztet, hogy nem vág vele.

![Egyélű szerszám: átmegy a furaton, forogva süllyeszt, a furat ép marad](utmutato/egyelu.webp)

**Méretezés két pont között:** nyomd meg a **Méretezés** gombot, válaszd ki az első (A), majd a második pontot (B), és írd be alul a távolságot.

- **Függőleges**: a két pont magasságkülönbsége. A fölső pont és minden fölötte lévő együtt mozdul, így a többi rész alakja megmarad.
- **Vízszintes**: a két pont valódi távolsága oldalirányban, nem átmérőben. A B pont mozdul, a vele egy átmérőn lévő szomszédaival együtt. A **Másik mozogjon** gomb felcseréli a kettőt.
- A második pontot a tükrözött oldalon is kiválaszthatod, így a teljes szélesség is megadható.

Új méréshez kattints egy másik pontra, a végén nyomd meg újra a *Méretezés* gombot.

![Két pont távolsága függőlegesen és vízszintesen](utmutato/profil-meret.webp)

![T-horony és lépcsős furatok alakos szerszámmal](utmutato/alakos.webp)

A szerszám a tengelye körül forgatva számít, ezért a **vágó átmérőt** add meg, egyélű szerszámnál is azt, amekkorát forgás közben vág. Ami a szár felé vékonyodik, az **felfelé húzva is vág**. Ilyen szerszámnál a gyorsjárati figyelmeztetés csak a nyakat nézi, mert a fej gyakran álló orsóval, oldalra tolva megy be a furatba.

**Külön hosszkorrekció (például T7 mellett H47):** a program akkor számol vele, ha a T7 és a H47 sorában is megadod a *Hossz* értékét a gép szerszámtáblájából. A két hossz különbségével kerül lejjebb vagy feljebb a szerszám és a levett anyag. A pálya vonala a programban írt Z-n marad.

**Döntött asztal (A és C tengely):** ha a programban döntött megmunkálás van, a rajz fölött megjelenik a **Döntés** gomb.

- *Döntés beleszámolva*: a darab áll, és minden furat azon a helyen látszik, ahova a darabon kerül.
- *Valós mozgás a gépen*: az asztal a darabbal együtt dől, a szerszám végig függőleges, ahogy a gépen.
- *A program számai*: a koordináták a programban beírt nullpontokhoz képest.

![Döntött asztallal fúrt karima](utmutato/dontes.webp)

Ehhez a programnak tudnia kell, hol van az **A tengely forgáspontja**. Ha a furatok a levegőben vagy a darab mellett jelennek meg, ez hiányzik:

1. Add meg a darabot (*Program → Nyersdarab*), például STEP fájlból, a program szerinti Z0-val.
2. **Döntés → Forgáspont megkeresése a darabból**. A program megkeresi azt a helyet, ahol minden döntött furat a darab felületén kezdődik, és az A irányát is ellenőrzi.
3. **Beállítás**. Gépenként egyszer kell; ha a program G10-zel beírja a nullpontokat, a gép többi programjánál is jó.

**Pontosabb a kész darabbal:** ha a kész darab STEP fájlja is be van töltve (*Program → Kész darab*), a program a modell furataihoz igazítja a forgáspontot. Ehhez a Szerszámtáblában a döntve dolgozó szerszámok átmérője is kell.

Modell nélkül, két különböző döntésnél általában egyetlen jó hely van. Egyetlen döntésnél több hely is szóba jöhet, ott nézd meg, jó helyre kerültek-e a furatok. Ez csak a rajzot állítja, a program számaihoz nem nyúl.

**Honnan vedd a forgáspontot?** A gép vezérlőjéből, gépkoordinátában. Csak nézd meg, ne írd át:

| Vezérlő | Paraméter | Mi ez? | Hova írd? |
|---|---|---|---|
| Fanuc (30i, 31i, 32i) | 19701 | a forgóasztal helye Y-ban | *A forgáspont Y* |
| Fanuc | 19702 | a forgóasztal helye Z-ben | *Z* |
| Fanuc | 19700 | a forgóasztal helye X-ben | nem kell beírni, a G54 X értékéhez kell közel lennie |
| Fanuc | 19703, 19704, 19705 | a két forgótengely eltérése egymáshoz képest | nem kell beírni; a 19704 legyen 0 közelében |
| Mazak | S12, Y és Z | az asztal döntési tengelye | *A forgáspont Y* és *Z* |
| Mazak | S5, X és Y | a C tengely közepe | nem kell beírni, ellenőrzésre jó |

1. *Beállítások → Gép*, a **Munkadarab nézet** résznél. **Nem a G28 sorba**, az a referenciapont.
2. *A forgáspont megadása*: **Gépkoordinátában**.
3. Írd be az Y és a Z értéket, általában mindkettő mínuszos.
4. Ha a furatok a darab másik oldalán vagy a levegőben vannak, kapcsold át *A forgásirány megfordítása* beállítást.

A Mazak régebbi vezérlőin ezek a számok 0,0001 mm-ben állnak: 3150000 = 315 mm. A paraméterek neve vezérlőnként eltérhet, ha nem találod, a gépkönyv segít.

**Osztófej az A tengelyen (3 tengelyes gép, C nélkül):** ehhez is a *Maró Fanuc* gép kell, a C egyszerűen nem mozog.

1. *Program → Nyersdarab → Fekvő rúd*: átmérő, furat, és hogy X-ben mettől meddig tart.
2. Ha a forgástengely nem a nullponton megy át, add meg a gépnél: *Beállítások → Gép → A forgáspont* Y és Z. Például ha a tengely 100 mm-rel a Z0 fölött van, a Z értéke 100. A fekvő rúd magától erre a tengelyre kerül.
3. Ha a furatok a kerületen fordított sorrendben jönnek, a gép beállításaiban kapcsold be: *A forgásirány megfordítása*.

A radiális furatok, a hengerpaláston körbemart és a spirális hornyok is a rúdon látszanak. A palástinterpoláció (G7.1) nincs benne.

A *Nézet* menüben választhatsz, hogy a koordináták a munkadarabhoz, a programhoz (G54…) vagy a géphez tartozzanak.

## 13. Telefonon

![Telefonon: két program, nézetválasztó, számbillentyűzet](utmutato/telefon.webp)

- **☰** nyitja a menüt, alul ott a Beállítások és a Kilépés.
- A felső sáv **osztott téglalap** gombjával választod ki, mi látszódjon: rajz, egy vagy két program.
- **Megnyitás:** a program saját tallózója nyílik. Egyszer add meg a mappát, amelyikben a programjaid vannak, utána mindig ott folytatod, ahol legutóbb jártál (a bal és a jobb oldal külön jegyzi meg). A *Mégse* vagy a telefon Vissza gombja azonnal bezárja. Ha máshonnan nyitnál meg valamit, ott a *A telefon tallózója* gomb.
- A kódban egy sorra koppintva a sor műveletei jönnek elő. Ugyanoda még egyszer koppintva, vagy az **Írás** gombbal írni kezdesz, a saját CNC-billentyűzettel.
- Számmezőknél a saját **számbillentyűzet** jön fel. A nyilak a következő mezőre visznek, a *Telefoné* gomb előhozza a telefon billentyűzetét.
- Fektetve a két program a rajz két oldalára kerül.

## 14. Beállítólap méretezett skiccel

**Fájl → Beállítólap, szerszámlista nyomtatása**. Felül a darab skicce van, mellette a programban használt lapkák beállított állása a programozott ponttal (a piros vagy fehér kereszt), a szerszám számával és a program zárójeles megjegyzésével. Alul a szerszámlista. Két revolvernél a bal revolver lapkái és táblázata bal oldalon, a jobbé jobb oldalon vannak.

**Szerszám levétele a lapról:** a lapka kártyáján vagy a lista sorában lévő **×** gombbal. Csak a lapról tűnik el, a program és a szerszámtábla nem változik, és a ciklusidőbe továbbra is beleszámít. A **Vissza mindet** gomb visszateszi őket.

![Beállítólap méretezett skiccel](utmutato/beallitolap.webp)

A skicc a kész darab metszete. A szaggatott barna vonal a nyersdarab, a halvány narancs az, amit a program leválaszt. Vastag vonal jelöli a megmunkált felületet. Nyersdarab nélkül csak a kész kontúr látszik.

1. **Fő méretek**: egy kattintás, és rákerül a legnagyobb átmérő, a teljes hossz, és ha eltér, a nyers méret is.
2. **Átmérő**: kattints egy vonalra vagy sarokra.
3. **Vízszintes**: kattints két pontra, és csak a köztük lévő vízszintes távolság kerül ki, akkor is, ha nem egy magasságban vannak.
4. **Függőleges**: ugyanez függőlegesen. Így mérhető a hossz, a falvastagság vagy a ráhagyás is.
5. **Rádiusz** egy lekerekítésre, **Felirat** bárhova, nyíllal.

A méret magától a legközelebbi sarokra vagy élre ugrik. Egérrel a méret a mutatót követi, a következő kattintással teszed le, az Esc elveti. Később is húzható. Ha rákattintasz, alatta **átírhatod**: a kézzel írt szöveg kerül a lapra (például `Ø44 h6`), üresen hagyva újra a mért érték. A Delete billentyű törli, a Ctrl+Z visszavonja. Görgővel vagy két ujjal nagyíthatsz.

A mért érték az, amit a megadott lapka a programozott úttal ténylegesen otthagy. Sugárkorrekció nélkül ezért egy R3-as ív belső saroknál R3.4 is lehet. Ha egy szerszámnak nincs lapkája a szerszámtáblában, a rajz pontatlanabb, erre a program figyelmeztet.

Az **Alapanyag neve** mezőbe beírhatod az anyagot, például `42CrMo4`. Nem kötelező. A fajtát és a méretet a program a nyersdarab beállításából teszi mellé: `42CrMo4, hasáb, 100 × 60 × 30 mm`, rúdnál az átmérő és a hossz, rajzolt alaknál `alakos előgyártmány` és a legnagyobb mérete. A mező alatt látszik, mi kerül a lapra. A korábban beírt anyagokat felajánlja, a név a programmal együtt megmarad.

A **Megjegyzés a lapra** mezőbe írt szöveg bekeretezve kerül a lapra. Ha üres, kézzel írható sorok maradnak. Választható a skicc nagysága, a fekvő vagy álló lap, és a szerszámpálya képe is rátehető.

**Nagy darabnál** az *Ábrázolás* listában válaszd a *csak a fél darab, nagyobban* pontot: a tengely egyik oldala kétszer akkorában látszik, az átmérők vonala ilyenkor túlnyúlik a tengelyen, de a teljes átmérőt írja. A *félnézet, félmetszet* az egyik oldalon kívülről mutatja a darabot. A **Nyersdarab** kapcsolóval a nyers alak és a barna méretei elrejthetők. A **Vonalak és betűk** gomb alatt a vonalak vastagsága, színe és a betűméret állítható; a következő új lap is ezekkel indul.

**Kész darab és nyersdarab a rajzon:** a rajz alatti kapcsolókkal mindkettő külön be- és kikapcsolható. A *Nyersdarab* a barna, szaggatott körvonal. A *Kész darab (modell)* csak akkor látszik, ha be van töltve a STEP modell: a vonala kék, és méretezni is lehet rá. Marón nézetenként állítható, metszeten a modell metszete látszik.

Telefonon a *Beállítólap nyomtatása* az Android nyomtatóablakát nyitja meg. Ott választhatsz nyomtatót, vagy a *Mentés PDF-ként* ponttal fájlt készíthetsz belőle. A *Beállítólap mentése (HTML)* gépen is megnyitható fájlt ad.

A méretek a programhoz tartoznak: újraindítás után is megvannak, és a projektfájlba is bekerülnek. Ha a programban módosítod a kontúrt, nézd át őket, mert ott maradnak, ahova tetted.

### Marógép: nézetek és metszetek

![Marós beállítólap nézetekkel és metszetekkel](utmutato/beallitolap-maro.webp)

Marón a megadott nyersdarabból és a programból készül a rajz, ezért előbb add meg a nyersdarabot. Egy lapra több rajz is tehető, mindegyik külön méretezhető. Induláskor egy felülnézet és egy középen átmenő metszet van rajta.

- **+ Nézet vagy metszet**: felül-, alul-, elöl-, hátul- és oldalnézet, 3D nézet, illetve metszet X vagy Y irányban, vízszintesen, vagy ferdén, a darab közepén át. A fülön lévő **×** leveszi a lapról.
- **A metszet helye** számmal vagy csúszkával állítható, a **Következő furat** gomb furatról furatra viszi. A metszeteket betű jelöli, a helyük és a nézés iránya a többi nézeten is látszik.
- **Vízszintes** és **Függőleges**: kattints két vonalra, sarokra, furatközépre vagy a nullpontra. A méretre kattintva **Ø jellel** is írható, például metszett furatnál.
- **Átmérő** és **Rádiusz**: kattints a kör vagy az ív vonalára.
- **Fő méretek**: a befoglaló méretek és az azonos furatok átmérője darabszámmal, például `4 × Ø8.5`.
- Rajzonként választható a szélesség (fél vagy egész lap), a magasság, a nyersdarab szaggatott körvonala, a nullpont jele és az árnyékolás.
- 3D nézetre felirat tehető, méret nem.

A rajzhoz grafikus gyorsítás (WebGL) kell. Ha nincs, a lapra a szerszámpálya képe kerül.

## 14/B. Gravírozás

**Program → Gravírozás** (marógépen). Először kiválasztod, mit szeretnél, utána csak az látszik, ami ahhoz kell. A felső füleken bármikor átválthatsz, a kész részek a rajzon maradnak.

![A gravírozás kezdőlapja](utmutato/gravir-indul.webp)

### Szöveg

![Többsoros szöveg telepített betűtípussal](utmutato/gravirozas.webp)

- Írd be jobb oldalt a szöveget, több sorban is. A **betűtípus** gombra kattintva kereshetsz a gépre telepített betűk között, mindegyik a saját alakjával látszik. Ott van a *Betűfájl megnyitása* is (TTF, OTF, WOFF).
- **F** félkövér, **D** dőlt, mellette az igazítás: balra, középre, jobbra. A betűmagasság a nagybetűk magassága; csúszkával vagy számmal állítható. Van sortáv, betűköz és szög is.
- **Kézírásos betűk** a programban: Caveat, Dancing Script és Great Vibes. Ezek minden gépen és telefonon ugyanúgy megvannak.
- **Szövegdoboz**: a sarkait húzva a doboz mérete változik, a szöveg ehhez **tördelődik**, a betű mérete marad. Ha a szöveg nem fér bele, a keret piros. A *Betű a dobozhoz* a legnagyobb beleférő betűt állítja be, a *Doboz a szöveghez* leveszi a tördelést. Megadott magasságnál a szöveg fent, középen vagy lent állhat.
- **A szöveg alakja**: *Köríven, felül* vagy *alul*, ekkor a kör átmérője és közepe megadható; vagy *Rajzolt vonalon vagy görbén*, ekkor rákattintasz arra a vonalra, körre vagy görbére, amelyre kerüljön. Állítható a *Távolság a vonaltól* és az *Eltolás a vonalon*, a *Másik oldalára* gomb átfordítja. A betűk alapból csak fordulnak; *A betűk hajoljanak a vonallal* kapcsolóval a vonalat követve hajlanak is, ez összekötött kézíráshoz való. *A vonal is legyen gravírozva*: a vonalat is kimarja. A *Leválasztás a vonalról* külön elemmé teszi őket. A szöveg alatti görbe pontjai húzhatók, a szöveg követi.

![Szöveg köríven és görbén](utmutato/gravir-iv.webp)

- Később is módosítható: kattints a szövegre, vagy dupla kattintással rögtön írhatsz bele. A doboz húzható. *Vízszintesen középre* és *Függőlegesen középre*: a darab közepéhez igazít.
- **Gravírozás módja**: *Körvonal*; *Kitöltve*, ekkor a betűk belsejét is kimarja sűrű vonalakkal, a sorköz a szerszám vonalához igazodik, de átírható; *Egy vonal, a betűk közepén*, ez kézíráshoz a legszebb és a leggyorsabb. Az *Egyvonalas (beépített)* betű eleve egyetlen vonal, csak nagybetűs.
- Ha a betűtípus egy másik gépen nincs meg, a program szól, és nem készít hibás pályát.
- Böngészőben a betűk listájához egyszer engedélyt kérhet. Telefonon és egyes böngészőkben csak az ismertebb betűk választhatók, ott a betűfájl a jó út.

### Rajz és DXF

- **Vonal**: kattints pontról pontra, vagy írd be a *Hossz* és *Szög* értékét. Az első pontra kattintva zárul, Enter vagy dupla kattintás befejezi. **Téglalap**, **Kör**: két kattintás.
- **Görbe**: kattints sorban pontokra, a görbe simán átmegy rajtuk. Az elsőre kattintva zárul, Enter vagy dupla kattintás befejezi. A pontjai később is húzhatók, törölhetők, és új is tehető melléjük.
- **Szabadkézi**: nyomd le és rajzolj, elengedéskor sima, pontokkal szerkeszthető görbe lesz belőle. Ha a végét a kezdeténél engeded el, bezárul. Telefonon ujjal is megy, két ujjal nagyíthatsz.
- A kattintás a rácsra, a rajz pontjaira, a nullpontra és a **darab éleire** ugrik.
- **Kijelölés**: a kijelölt elem húzható, méretezhető, forgatható, tükrözhető, másolható. Egy vonal pontjai külön is húzhatók. Egy szakaszra újra rákattintva a hossza, a szöge és az **ív sugara** írható be.
- **Méretezés**: kattints két pontra, írd be a valódi távolságukat, és az egész rajz arányosan méreteződik, vagy csak a második pont mozdul.
- **DXF megnyitása**: egyenes, ív, kör, vonallánc, ellipszis, spline, szöveg és blokk olvasható. A kikapcsolt rétegek és a kitöltések kimaradnak. A DWG zárt formátum, azt a rajzprogramból DXF-ként mentsd el.
- **Háttérkép**: fénykép, rajz vagy PDF a rajz mögé, körberajzoláshoz. Az *Egyenesbe*, *Méretre* és *Helyére* gombokkal áll pontosan a helyére.

### Logó képből

![Logó képből](utmutato/gravir-kep.webp)

1. Nyiss meg egy kétszínű képet. A darab közepére kerül, a vonalak rögtön látszanak.
2. A *Mi számít sötétnek* csúszkával állítsd be, amíg jól kirajzolódik. *A sötét foltok széle* a körvonalat adja, *a vonalak közepe* egyetlen vonalat, például tollrajznál.
3. **Vonalak átvétele a rajzra** után ugyanúgy szerkeszthető, mint a rajzolt vonal. Egyenesekből és valódi körívekből áll.

A *További beállítások* alatt az *Eltérhet* mező szabja meg, mennyire egyszerűsítsen.

### Fénykép és domborzat

![Árnyalatos fénykép](utmutato/arnyalat.webp)

- **Fénykép**: sűrű párhuzamos vonalak hegyes tűvel. A sötét részen mélyebb, ezért szélesebb a vonal, a világoson alig ér a darabhoz.
- **Domborzat** (érme, dísz): szürke magasságképből vagy **STL testből**. Ami világos vagy magas, az marad magasan. A program a szerszám alakjával számol, így nem mar a kívánt felület alá. Gömbvégű maró való hozzá. A *Fogás* mezővel több lépésben mélyít, az utolsó kör simít.
- **Mélység** és **Simítás**: csúszkával vagy számmal. A mélység húzása közben az előnézet rögtön változik, elengedéskor számol pontosan. A simítás a zajos képen segít.
- **Törlés**: a fenti piros *Fénykép törlése* gombbal, vagy a *Rajz és szöveg* fülön rákattintva és a Delete billentyűvel. A Ctrl+Z visszahozza. Ha már a programban van, utána nyomd meg *A meglévő cseréje* gombot.
- **Kép cseréje**: a *Másik kép* gombbal az új kép a régi helyére és méretében kerül, ugyanazokkal a beállításokkal.
- A kép mérete és helye jobb oldalt számmal állítható, vagy egérrel a *Kép igazítása egérrel* gombbal.
- **Sorköz** (a bekeretezett mező): ettől függ leginkább a felület szépsége és a program hossza. Magától a szerszámhoz és a mélységhez igazodik, amíg át nem írod.
- *További beállítások*: a sorok iránya, a tónus és a fordított mélység.
- Egy közönséges fényképből domborzat is készülhet, de a fény és az árnyék nem valódi magasság, ezért torz lesz. Arcképhez a *Fénykép* vagy egy STL a jó út.

![STL-ből készült domborzat a szimulációban](utmutato/domborzat.webp)

**Mekkora lehet?** Az ablak kiírja a sorok számát, a fájl méretét és a várható időt. 60 ezer sor fölött figyelmeztet, 300 ezer a határ. A szimuláció 280 ezer soros programmal is kipróbált, de ekkora programnál a megnyitás több másodperc, és telefonon már nem ajánlott. A gépnél a vezérlő memóriája a szűkebb határ: hosszú programot kártyáról vagy DNC-vel kell futtatni. A sok rövid mondat miatt az előtolás is eshet, ha a vezérlő nem olvas elég gyorsan előre.

### Megmunkálás és beszúrás

Alapból a szerszámtáblában lévő szerszámok közül választ, üres táblánál egy új Ø3 gömbvégű marót ajánl. Választhatsz másikat, vagy adj meg egy *Új gravírozó tűt* (csúcsszög, hegy átmérője) vagy *Új gömbvégű marót*. A program kiírja a várható vonalszélességet. A *Fogás* több lépésben mélyít, 0-nál egyben. A *Szerszámcserével* kapcsoló nélkül csak a pálya kerül a programba.

- **Beszúrás a kurzorhoz**: a mostani programba kerül. Ha a kurzor még az első soron áll, a program vége elé.
- **Új program**: külön fülön, ugyanazzal a nyersdarabbal és szerszámtáblával.
- **Törlés a programból**: kiveszi a programból a korábbi gravírozást, a rajza az ablakban megmarad.
- **A meglévő cseréje**: ha a programban már van gravírozás, az újjal cseréli.

A rajz a programmal együtt megmarad, a projektbe is bekerül, így később folytathatod. A nagyon nagy rajz (6000 pont fölött) és a domborzat beállítása csak az alkalmazás bezárásáig él, a kész programrész megmarad. A mélység a megadott felső Z-től számít, sík felületre. **Gép előtt nézd meg a szimulációban.**

## 14/C. Tervezőasztal

**Eszközök → Tervezőasztal**: önálló rajzlap, amely a teljes ablakot elfoglalja. Nem kell hozzá program, és nem módosítja a megnyitott programot. A rajz magától mentődik, legközelebb ott folytathatod. A *Vissza a programhoz* gombbal zárod be.

![Tervezőasztal](utmutato/tervezoasztal.webp)

**Rajzolás**
- Két eszköztár van: balra a rajzolás és a mérés, jobbra a módosítás. Válassz eszközt, és kattints a lapra. Alul mindig ott a következő lépés.
- **Az eszköztárak áthelyezhetők**: fogd meg a felső, pontozott sorukat, és húzd a rajz másik oldalára, fölé vagy alá. Ha csak rákattintasz, gombokkal választhatsz helyet. A program megjegyzi. Telefonon minden eszköz egy görgethető sorban van felül.
- **Beírható méret**: rajzolás közben a lap alján megadható a hossz és a szög az előző ponttól, a kör átmérője, a téglalap szélessége és magassága, vagy az X és Y. Elég elkezdeni gépelni.
- *Egyenes* és *Görbe*: több pont egymás után; az elsőre kattintva zárul, Enter, jobb gomb vagy dupla kattintás befejezi.
- *Segédegyenes*: végtelen szerkesztővonal. A *Segédvonal* kapcsolóval bármelyik új elem szerkesztővonal lesz: ugrani lehet rá, megmunkálásra nem kerül.
- A beírt hossz a kurzor irányában él: írd be a számot, mutass az irányba, és Enter vagy kattintás.
- *Érintő*: kattints egy körre azon az oldalán, ahol az egyenes érintse, majd a másik körre vagy egy pontra.
- Shift: 15 fokonként áll be az irány. *Célkereszt*: teljes szélességű vízszintes és függőleges vonal a kurzornál.

**Ugrás**: az egér a közeli végpontra, felezőre, középpontra, körnegyedre, metszéspontra, merőlegesre és érintőre ugrik, és kiírja, melyikre. A nullpontot kiemelt jel mutatja, ha onnan indulsz. Az *Ugrás…* gomb alatt egyenként kikapcsolhatók.

**Módosítás**
- *Levágás*: a kattintott darab eltűnik a két szomszédos metszésig; előtte pirossal látszik, mi fog. *Meghosszabbítás*: a vonal vége a következő vonalig nyúlik. *Kettévágás*, *Sarokba* (két vonal összeér).
- *Lekerekítés*, *Letörés*: kattints egy sarokra vagy két vonalra. A sugár, illetve a méret jobb oldalt írható.
- *Párhuzamos*: kattints a vonalra, majd arra az oldalra, ahova kerüljön.
- *Mozgatás*, *Forgatás*, *Nagyítás*, *Tükrözés*, *Sokszorozás sorban* és *körben*: előbb jelöld ki az elemeket. A szög és a szorzó be is írható, a másolatok előre látszanak.
- A kijelölt elem adatai jobb oldalt átírhatók: hossz, szög, átmérő, sugár, középpont, a pontok helye. A pontok húzhatók is.

**Méretek a rajzon** (*Méret* eszköz)
- Kattints egy vonalra: a hossza. Körre vagy ívre: átmérő, sugár. Két elemre egymás után: a távolságuk vagy a szögük. Végül kattints oda, ahova a szám kerüljön.
- **A szám átírására a rajz igazodik**: kattints a számra, írd be az újat, Enter. A másodiknak megadott oldal mozdul, a hozzá kapcsolódó vonalakkal és lekerekítésekkel együtt; *A másik vége mozduljon* kapcsolóval megfordítható. Ami a nullponton áll, az a helyén marad.
- **A méretek tartják egymást**: ha az egyiket átírod, a többi megmarad, és ami hozzájuk tartozik, velük mozdul. Húzni is csak addig lehet, amíg a méretek engedik. Ha az új érték ellentmond egy másiknak, a program kiírja, melyiknek.
- **Egyetlen pont** is méretezhető a nullponttól, a görbék (spline) pontjai is: kattints a pontra, majd oldalra húzva a magassága, föl-le húzva a távolsága lesz a méret. Esztergált darabnál oldalra húzva átmérő, föl-le húzva Z hossz. A görbére bárhol kattinthatsz, a legközelebbi pontját fogja meg, és átíráskor csak az a pont mozdul.
- **Minden méret egyszerre**: jelöld ki az elemet, és nyomd meg a *Méretek felrakása* gombot. Ami a többi méretből már következik, azt kihagyja. A felül lévő *Méretek* kapcsoló elrejti és visszahozza a méreteket, a PDF is ehhez igazodik.
- A *Méret* eszközzel felrakott méret mindig a rajzon marad; a *Távolság* és a *Szög* csak mér.
- *Csak tájékoztató*: az ilyen méret zárójelbe kerül, nem tart semmit, csak mutatja az értékét. Láncméretnél az egyik legyen ilyen.
- **Lakat** (*Lakat* eszköz): a lakatolt elem nem mozdul, bármit méretezel. A nullponton álló pont magától is a helyén marad.
- **Egybeesés**: egy végpontot vagy középpontot egy másik pontra tesz. Az összeérő pontok ezután húzáskor is együtt mennek; Alt billentyűvel húzva elválnak.
- Mérésből is lehet méret: a *Távolság* vagy a *Szög* után nyomd meg a *Maradjon a rajzon* gombot, és a szám onnantól átírható.

![Méretek felrakása egy tengelyre](utmutato/tervezo-osszes-meret.webp)

![Lakat és egymást tartó méretek](utmutato/tervezo-lakat.webp)
- A szám húzható, és szöveg is írható utána, például H7 vagy ±0,1. Ha a rajzot mozgatod vagy átalakítod, a méretek követik.

![Méretek a tervezőasztalon](utmutato/tervezo-meret.webp)

**Mentés és megnyitás** (*Fájl…* gomb)
- *Mentés*: saját formátum (.rajz), később ugyanitt, a program *Megnyitás* menüjéből is tovább szerkeszthető.
- *DXF mentése*: más rajzprogramokhoz. A segédvonalak és a méretek külön rétegre kerülnek (SEGED, MERET), a szöveg vonalakként megy át.
- *PDF készítése*: méretarányos lap kerettel és szövegmezővel, A4, A3 vagy A2 méretben. Céglogó vagy más kép is tehető rá, a szövegmezőbe vagy a lap felső sarkába; a program megjegyzi. Nyomtatásnál a „tényleges méret” beállítást válaszd.
- *Kerüljön a projektfájlba is*: a rajz a projekttel együtt mentődik és nyílik meg.

**Mérés**: *Távolság* (X és Y irányban is), *Szög* két egyenes között, *Elem adatai* (hossz, terület, sugár).

**Háttérkép**: fénykép vagy rajz a lap alá, méretre állítva kirajzolható. Több kép is lehet: *Új kép hozzáadása*. A *Háttérkép* gomb melletti lenyíló lista betöltési sorrendben, névvel mutatja őket: amelyikre kattintasz, azzal dolgozol tovább, akkor is, ha egy másik kép takarja. Ugyanitt egyenként elrejtheted és törölheted őket, a visszavonás a törölt képet visszahozza. A kép csak a program bezárásáig marad meg, a rajz utána is. **DXF**: a *Fájl… → Megnyitás* gombbal, a pontok is bejönnek.

**Szöveg**: a *Szöveg* eszközzel bárhova írhatsz, választható betűtípussal és mérettel. A PDF-re is felkerül, és gravírozható is. *A szöveg alakja*: egyenes, köríven felül vagy alul, vagy bármilyen rajzolt vonalon, körön, görbén. Tükrözhető, forgatható, és közben szöveg marad, tehát átírható.

**Megmunkálás a rajzból** (marógépen, *Megmunkálás* gomb)
- *Új fúrás*: kattints a pontokra és körökre, vagy a felül lévő átmérő-gombokkal jelöld ki az összes egyformát. Ciklus: G81, G82, G73, G83, G84 (menet), G85.
- *Új kontúrmarás*: kattints a vonalra, és válaszd ki, hogy kívül, belül vagy a vonalon menjen a maró. Íven áll rá és le, több fogásban is mehet, ráhagyással is. A *Sugárkorrekcióval* kapcsolóval G41 / G42 kerül a programba, ekkor a D rekesz száma megegyezik a szerszámszámmal.
- *Gravírozás…*: a kijelölt elemek (vagy az egész rajz) átkerülnek a Gravírozás ablakba.
- A pálya a rajzon előre látszik. A *Beszúrás a programba* a program végére teszi; ha a szerszám még nincs a táblában, azt is felveszi.
- **Ha a rajz változik**, a lista jelzi, melyik megmunkálás avult el, és a *Program frissítése* gomb kicseréli a programban. Ha a programban kézzel átírtad azt a részt, előbb megkérdez.
- A fordulat és az előtolás kiinduló érték, mindig írd át a szerszámhoz és az anyaghoz. Belső kontúrnál a maró függőlegesen merül az anyagba. A kész programot ellenőrizd a szimulációban.

![Kontúrmarás a rajzból](utmutato/tervezo-megmunkalas.webp)

*Látszódjon a darabon*: a rajz a darab felső síkján is látszik.

### Esztergált darab: Z–X sík

Esztergán a tervezőasztal eleve a **Z–X síkban** nyílik: vízszintesen a Z, függőlegesen az X, középen a forgástengely. Az X mindenhol **átmérőben** olvasható és írható. A síkot a *Fájl…* gomb alatt válthatod; a két síknak külön rajza van.

- **Papírrajzról**: *Háttérkép*, válaszd ki a fotót, a beolvasott lapot vagy a PDF-et. Az *Egyenesbe*, *Méretre* és *Helyére* gombokkal állítsd be, és rajzold át. Még pontosabb, ha csak nagyjából rajzolod meg, aztán a *Méret* eszközzel beírod a rajzon szereplő számokat.
- **DXF-ből**: *Fájl… → Megnyitás*, majd a *Nullpont* eszközzel kattints arra a pontra, ahol a program nullpontja lesz (a tengelyen). Ha a darab függőlegesen áll, a *90°* gomb elfordítja.
- Átmérőt úgy méretezel, hogy a palást vonalára, majd a tengelyvonalra kattintasz.
- Elég a fél keresztmetszet. Ha a rajz a teljes darabot mutatja, a program a felső felét használja.

**Nagyolás és simítás ciklussal**: *Megmunkálás → Új nagyolás (G71, G72)*, és kattints a kontúr vonalaira.
- *Ciklus*: a **G71** hosszában, a **G72** homlokirányban szedi le az anyagot. A fogások a rajzon előre látszanak.
- *Nyers Ø* és *Anyag a homlok előtt*: ha meg van adva a nyersdarab, abból veszi át, különben a rajz legnagyobb átmérője. Furatnál a meglévő furat átmérőjét kell beírni. Ezekből számolja, honnan indul a ciklus; az indulópont a rajzon és a panelen is ott van.
- *Fogásmélység*: sugárban. *Ráhagyás átmérőben* és *hosszban*: ennyi marad a simításnak.
- *Utána simítás is (G70)*: ugyanazzal a késsel, vagy válassz külön *Simító kést*. Külön késnél a program G28-cal kiáll, M1-gyel megállítható, majd szerszámot vált. Ha a gépeden máshol van a váltási pont, írd át.
- A kontúr két mondatszámát (P és Q) úgy választja, hogy a programban máshol ne szerepeljen.
- **Mikor szól:** ha a kontúr visszafordul, és a ciklus nem tudja; ha zseb van benne, mert azt csak a zsebes (II. típusú) ciklust ismerő vezérlő nagyolja ki; ha a lapka oldala belemetszene; és ha a kontúr nem a homloknál kezdődik.

![Nagyolás és simítás a rajzból](utmutato/tervezo-nagyolas.webp)

**Csak simítás**: *Megmunkálás → Új simítás*, és kattints a kontúr vonalaira (a végeik érjenek össze).
- *Felület*: külső vagy furat. *Kezdőpont…* és *Végpont…*: a kontúr egy része is megmunkálható.
- *Sugárkorrekcióval*: G41 vagy G42 kerül a programba, a kontúr a rajz szerinti. Kikapcsolva a program a csúcssugárral számolja át a pályát, az elméleti csúcsra. **Vagy az egyik, vagy a másik**: ha a gépen is be van írva a sugár, és átszámolt pályát használsz, G41, G42 ne legyen bekapcsolva.
- A lapkát a Szerszámtáblából veszi, vagy újat választasz. A kezdő- és a végpontnál látszik, és szól, ha az oldala belemetszene a kontúrba, vagy a csúcssugár nagyobb egy belső ívnél.
- Csak simít: a nagyolást előtte el kell végezni, például a fenti ciklussal. A forgácsolási adatok kiinduló értékek, a kész programot nézd meg a szimulációban.

![Simítás a rajzból](utmutato/tervezo-eszterga.webp)

## 15. Teljes beállítás átadása egy fájlban

*Fájl → Projekt mentése*: egyetlen `.cncproj` fájlba kerül a program (két revolvernél mindkettő), az alprogramok, a makrók, a szerszámozás, a nyersdarab, a kész darab modellje és a gép beállítása a referenciaponttal együtt. Mentés előtt látod, mi kerül bele, és szól, ha hiányzik egy alprogram.

A kolléga *Fájl → Projekt megnyitása* menüponttal nyitja meg, vagy behúzza az ablakba. Az Eszterga CNC Editorban készült projektet is megnyitja.

- A nyitott projekt a saját fülén van, és a gépválasztó tetején, a *Nyitott projektek* között is látszik. A géplistát nem növeli: **bezáráskor eltűnik onnan**, mert minden benne van a fájljában. A saját gépeid, makróid és szerszámaid nem változnak.
- **Mentés:** a **Ctrl+S mindig a projektet menti**, vagyis a programot a szerszámokkal, makrókkal és nyersdarabbal együtt; az első mentésnél kér nevet és helyet, utána ugyanazt a fájlt frissíti. Csak a G-kódot a **Ctrl+Shift+S** menti. Másik néven vagy helyre: *Projekt mentése másként*. Ha csak a G-kód kell, *Program kimentése külön fájlba*. Az alprogramok a projektben maradnak, ott szerkeszthetők és menthetők.
- **Főprogram egy kész beállítás fölé:** ha az alprogramot külön állítottad be (szerszámok, nyersdarab), nyisd meg, és válaszd a *Főprogram behívása* pontot. A kiválasztott főprogram új projektként nyílik, az alprogrammal, a szerszámokkal és a nyersdarabbal együtt; az eredeti változatlan marad. Ha a főprogram makróból tudja, mit hívjon (`M98 P#120`), megkérdezi a makró értékét, ami később a *Makrók* fülön átírható. Ezután Ctrl+S-sel mentsd.
- **Több termék egy főprogram alatt:** *Fájl → Termékek a projektben*. Minden termékhez (alprogramhoz) saját nyersdarab és szerszámozás tartozik. A *Termék hozzáadása* gombbal a külön beállított projektfájlokat veheted be egymás után. Ha a kiválasztó makrót átírod (például `#120=21`), a főprogram a másik terméket hívja, és az a saját nyersdarabjával és szerszámaival jelenik meg; a lista *Behívás* gombja ugyanezt teszi. Amit közben a nyersdarabon vagy a szerszámokon módosítasz, a látható termékhez kerül. A makrók és a gép beállításai közösek.
- **Bezáráskor** szól, ha bármi változott benne, a makró vagy a szerszám is. A két oldal programja és az alprogramok együtt záródnak.
- **Sok gép, sok munka:** a felajánlott név a gép és a program neve, például *Eszterga 1 O1000*. Érdemes gépenként egy mappát tartani. A tallózó abból a mappából indul, ahol a nyitott program vagy projekt van, ha ilyen nincs, a legutóbb használtból.
- Ha egy régebbi változatból maradt projekt a listában, a gépválasztóban a *Régi projektek a listában* pontnál egyszerre törölhetők.

A fájlban a teljes program benne van, és az eredeti mappájának utolsó négy neve is, hogy később látszódjon, melyik gépé volt. Ezért csak annak küldd el, akire tartozik.

A korábban mentett projektekben a mappa még nincs benne: nyisd meg a programokat fájlból, és mentsd újra a projektet.

## 16. Beállítások átvitele másik gépre

Minden a **CNC-Editor** mappában van. A helyét a *Beállítások → Adatmappa* fülön látod. A `chipline.json` fájlban vannak a gépek, a szerszámtáblák, a makrók és a színek.

1. A másik gépen zárd be a LemonNC-t, és másold át az egész mappát.
2. Indítsd el, és a *Beállítások → Adatmappa* alatt azt a mappát válaszd, **amelyikben a CNC-Editor van**.

A külön kiválasztott alprogram-mappákat az új gépen újra meg kell adni. A rajzolt nyersdarabokat `.alak` fájlban vidd át.

## 17. Kinézet, színek

*Nézet → Stílus és színek*. Minden változás azonnal látszik.

- **Stílus**: LemonNC (ez az alapértelmezett), Windows klasszikus, GNOME-os, KDE-s vagy Windows 11-es forma.
- **Rendszer szerint, Sötét, Világos**: az elsőnél a program azt követi, amit a gépeden vagy a telefonodon beállítottál, menet közben is.
- Ha egy konkrét színvilágot választasz, az marad, amíg újra a **Rendszer szerint** gombot nem nyomod meg.
- **Színvilág**: kész összeállítások közül választhatsz, például a szemkímélő *Palakék*, a sötétkék *Éjfél* és *Azúr*, vagy a gépvezérlők hangulatát idézők.
- **A darab és a kés színei** (közvetlenül is: *Nézet → A darab és a kés színe*): a darab, a most megmunkált felület, a nyersen maradt felület, a lapka és a késszár. Egy kapcsolóval a most megmunkált felület rúdnál és csőnél is mindig külön színt kap.
- **Minden szín külön**: a kód, a rajz és a felület színei egyenként is átírhatók, a visszafordító nyíl visszaadja az eredetit.
- **Windows XP**: a *Retró* csoport *Luna kék*, *Luna ezüst* és *klasszikus* (szürke) színvilága a gombok, címsorok, fülek és buborékok formáját is átállítja. Másik színvilágra váltva a korábbi stílus jön vissza.
- **Mentés saját színvilágként**: névvel elteheted, és később egy kattintással visszaválthatsz rá.

![A Windows XP (Luna kék) színvilág](utmutato/xp.webp)

A betű méretét a kódban Ctrl és görgő, a felület nagyságát a *Beállítások → Megjelenés* állítja.

## 18. Tiszta lap: minden visszaállítása

*Beállítások → Adatmappa → Minden visszaállítása*: a program olyan lesz, mint az első indításkor. Alaphelyzetbe kerülnek a gépek, a referenciapontok, a makrók, a szerszámtáblák, a nyersdarabok, a színek és az elrendezés, és bezárulnak a megnyitott programok.

- **A programfájljaid megmaradnak**, és az adatmappa helye sem változik. A még el nem mentett programokat a kérdésnél név szerint kiírja.
- **Visszacsinálható:** előtte mentés készül a mostani állapotról (`chipline-visszaallitas-elott.json`). Ugyanott az *Előző állapot visszatöltése* gombbal hozod vissza, a megnyitott programokkal együtt.

A gépenkénti könyvtár a *CNC-Editor* mappában csak akkor jön létre, amikor először mentesz bele. A korábbi változatokból maradt üres mappákat nyugodtan törölheted.

## 19. Ha valami nem jó

| Mit látsz? | Mit tegyél? |
|---|---|
| A pálya rossz helyre megy, vagy hiányzik | Nézd meg alul a **jelzéseket** (például „2 jelzés”): ott van, mit nem értett a program, vagy mi hiányzik. |
| Hiányzó alprogram | **Alprogramok** fül: töltsd be, vagy add meg a mappáját. |
| Eszterga programot marónak nézett, vagy fordítva | *Program → Átvitel másik üzemmódba vagy oldalra*. |
| Nem fogy az anyag | Add meg a nyersdarabot és a szerszám átmérőjét vagy lapkáját. |
| Marón nem látszik az esztergált vagy STEP-ből vett darab | *Nézet* menü: a *Nyersdarab elrejtése* legyen ki-, a *Megmunkált darab testként* bekapcsolva. |
| A döntött furatok a darab mellett vannak | **Döntés → Forgáspont megkeresése a darabból**. |
| Lassú a rajz | *Beállítások → Megjelenés → A megmunkált darab rajza*: Gyors. |
| Elállítottad a nézetet | Dupla kattintás az üres részen, vagy a 3D gomb. |

**Tizedes:** a számmezőkbe ponttal és vesszővel is írhatsz, a program ponttá alakítja. A programszövegben csak a pont jó, ahogy a gépen is.

**Számolás a mezőkben:** bármelyik számmezőbe képletet is írhatsz, például `5-2`, `8*2,2` vagy `(120-35)/2`. A mező mellett rögtön látszik az eredmény, és Enterre, Tabra vagy a mezőt elhagyva az kerül be. Jó a `sqrt(2)` és a `sin(30)` is (fokban). Hibás képletnél a mező pirosan felvillan, és marad az előző érték. Telefonon a műveleti jelek a számbillentyűzet felső sorában vannak; a ± az előjelet váltja.

## Fontosabb billentyűk

| Billentyű | Mit csinál |
|---|---|
| F5 vagy szóköz | lejátszás, megállítás (szóköz: ha nem a kódba írsz) |
| Shift+F5 | vissza a program elejére |
| F10, Shift+F10 | következő, előző mondat |
| F9 | a sor kiértékelése |
| Ctrl+K | művelet keresése |
| Ctrl+G | ugrás sorra vagy N számra |
| Ctrl+E | a pálya szerkesztése a rajzon |
| Ctrl+S | a projekt mentése |
| Ctrl+Shift+S | csak a program (G-kód) mentése |
| Ctrl+O, Ctrl+N | megnyitás, új program |
| Ctrl+Z, Ctrl+Y | visszavonás, újra |
| Ctrl+Tab, Ctrl+W, Ctrl+Q | következő fül, a program bezárása, minden program bezárása |
| Ctrl+F | keresés és csere |
| Ctrl + görgő | betűméret a kódban |
