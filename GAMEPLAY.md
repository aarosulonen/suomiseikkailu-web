# Suomi-seikkailun pelin kulku

Tämä kuvaus yhdistää palautetusta Lingo-koodista näkyvän toiminnan ja pelaajan muistot. Sitä käytetään selainversion toteutuksen pohjana.

## Pelisilmukka

1. Peli valitsee yhden 12 rikostilanteesta, pelaaja valitsee kolmesta vaikeustasosta ja peli esittää uutisintuitron.
2. Pelaaja ohjaa kolmea etsivää Suomen kartalla. Jokaisella on oma sijainti ja matkakassa. Professori liikkuu samalla kartalla kaupunkien välillä.
3. Kun etsivä saapuu kaupunkiin, hän kommentoi saapumista äänellä, esimerkiksi kysyy, mitä seuraavaksi tehdään. Tavallinen saapuminen ei itsessään avaa kaupunkinäkymää; kierroksen alussa näkymä avataan automaattisesti. Koodissa `mapDetectiveMove` soittaa yhden kolmesta etsiväkohtaisesta `a{etsivä}_ready{1..3}`-äänestä.
4. Pelaaja voi avata kaupunkinäkymän napsauttamalla kartalla olevaa etsivää tai hänen sivupalkin kuvakettaan. Kaupunkinäkymän avauksessa etsivä puhuu erikseen: tavallisesti ääni on kaupunkikohtainen `a{etsivä}ti{kaupunki}`, ja kierroksen ensimmäisellä avauksella käytetään rikostilanteen mukaista `a{etsivä}gi{rikos}`-ääntä.
5. Kaupunkinäkymässä voi napsauttaa ihmisiä ja keskustella heidän kanssaan. Vastaukset voivat paljastaa, onko roisto käynyt kaupungissa, millä hän lähti ja mihin. Osa keskusteluvaihtoehdoista riippuu vihjeen iästä ja etsivän rahamäärästä. Samoissa keskusteluissa ostetaan matkalippuja valituille reiteille.
6. Osa kaupunkinäkymän muista klikattavista hahmoista tai esineistä antaa erillisiä ääni- ja kuvavihjeitä.
7. Professori välttelee etsiviä, jättää jälkiä ja voi tehdä uusia rikoksia. Poliisin faksit ja myöhemmin saatava tutka auttavat jäljityksessä.
8. Kierros päättyy etsivän tavoittaessa Professorin, aikarajan ylittyessä tai kaikkien etsivien jäädessä ilman mahdollista matkaa. Ilmainen kyyti pitää jäljityksen käynnissä. Voitossa lasketaan pisteet ajasta, rikosten määrästä ja vaikeustasosta.

## Varmistuksen tila

- Pelaajan muisto: kaupunkiin saapumisesta kuuluu etsivän puhe, jonka jälkeen kaupunkinäkymän voi avata ja ihmisiltä voi kysyä vihjeitä tai ostaa lippuja.
- Koodi vahvistaa saapumisäänen sekä erillisen kaupunkinäkymän aloituspuheen ja napsautettavat ihmiset.
- Tarkat spritejen sijainnit, vihje-esineiden tulkinta ja kaikkien keskustelujen ehdot täsmennetään toteutuksessa.

## Keskeiset lähteet

- `lingo/MAIN/MAIN/9_h_map.ls`: saapuminen, liikkuminen ja Professorin tekoäly.
- `lingo/MAIN/MAIN/10_h_interactivity.ls`: kaupunkinäkymä ja sen aloituspuhe.
- `lingo/MAIN/MAIN/11_h_dialogs.ls`: keskustelut, vihjeet ja lipunosto.
- `lingo/MAIN/MAIN/12_h_events.ls`: faksit, tutka, rikokset ja aikaraja.
