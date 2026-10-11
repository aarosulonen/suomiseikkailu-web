# Suomi-seikkailun reverse engineering

Tässä kuvataan, miten omalta pelilevyltä tehty ISO on muutettu selainprototyypin käyttämäksi dataksi ja mitä pelin toiminnasta on päätelty palautetun koodin perusteella. Työ ei palauta alkuperäistä Director-projektia tai kehittäjien kirjoittamaa lähdekoodia sellaisenaan. Aineiston omatoimiset hankinta- ja käynnistysvaiheet ovat [READMEssä](README.md).

## 1. ISOsta Director-tiedostoiksi

`tools/extract_iso.py` lukee `SUOMI.iso`-levykuvan ISO 9660 -hakemistoa ilman levyn liittämistä. Se poimii juuresta Windows-version `.CST`, `.CXT`, `.DIR` ja `.DXR` -tiedostot `disc/`-hakemistoon ja kirjaa tiedostojen koot sekä SHA-256-tiivisteet `disc/manifest.json`-tiedostoon. Skripti on tehty tämän levyn rakennetta varten: se ei käy mielivaltaisen ISO-levyn kaikkia alihakemistoja läpi.

Directorin `.DXR` ja `.CXT` ovat suojattuja julkaisutiedostoja. Pelkkä tiedostojen kopiointi levyltä ei siten anna suoraan luettavaa Lingo-koodia tai selaimelle sopivia kuvia.

## 2. Director-rakenteen ja Lingon palautus

[ProjectorRays](https://github.com/ProjectorRays/ProjectorRays) 0.2.0 ajetaan jokaiselle `disc/`-tiedostolle. `decompile` tuottaa muokattavan `.dir`- tai `.cst`-tiedoston, purettujen resurssien `chunks/`-hakemiston sekä `--dump-scripts`-valinnalla luettavia `.ls`- ja `.lasm`-esityksiä. Jokainen lähtötiedosto kirjoitetaan omaan `recovered/<nimi>/`-hakemistoonsa; tämä rakenne on tärkeä seuraavalle vientiskriptille. `--dump-chunks` tarvitaan muun muassa palettitiedostoa `recovered/MAIN/MAIN/chunks/CLUT-106.bin` varten.

Palautettu Lingo on dekompiloitua koodia. Alkuperäiset kommentit, osa nimistä ja kehitysvaiheen rakenne eivät ole palautettavissa, eikä pelin Director-aikajanan käyttäytyminen näy kokonaan pelkistä skripteistä. `tools/collect_lingo.py` kopioi viennissä saadut ei-tyhjät `.ls`-tiedostot versionhallittuun `lingo/`-hakemistoon ja tekee `lingo/manifest.json`-luettelon. Keskeisiä tutkimuskohteita olivat:

- `lingo/MAIN/MAIN/9_h_map.ls`: karttapäivitys, matkustus ja Professorin liike.
- `lingo/MAIN/MAIN/10_h_interactivity.ls`: kaupunkinäkymän vuorovaikutus.
- `lingo/MAIN/MAIN/11_h_dialogs.ls`: keskustelut, vihjeet ja lipunosto.
- `lingo/MAIN/MAIN/12_h_events.ls`: tapahtumat, faksit ja tutkain.
- `lingo/MAIN/MAIN/3_f_initialization.ls` ja `4_f_settings.ls`: alustus ja asetukset.

Koodista tulkittu pelisilmukka ja pelaajan muistojen pohjalta tehdyt tarkennukset on eroteltu [GAMEPLAY.md](GAMEPLAY.md)-tiedostossa.

## 3. Kuvat, äänet, tekstit ja cast-jäsenet

`tools/export_assets.py` käyttää [Director Cast Ripperin](https://github.com/n0samu/DirectorCastRipper) D12-versiota `recovered/`-hakemiston muokattaviin tiedostoihin. Se vie aineiston `assets/exported/<kirjasto>/`-hakemistoihin ja kirjoittaa yhteenvedon `assets/exported/summary.json`-tiedostoon. Tuotoksia ovat esimerkiksi BMP-kuvat, WAV-äänet, TXT-kentät, `.ls`-skriptit ja `Members.csv`-taulukot. CSV kertoo cast-jäsenen numeron, nimen, tyypin ja rekisteröintipisteen, joita tarvitaan esimerkiksi spritejen asemointiin.

Alkuperäiset bittikartat ovat 8-bittisiä palettikuvia. Cast Ripperin BMP-indeksien järjestys on käänteinen pelin `CLUT`-palettiin nähden. `tools/recolor_bitmaps.py` lukee kyseisen paletin, kääntää indeksijärjestyksen ja kirjoittaa BMP:istä PNG:t. Kaupungin hahmoille, animaatioruuduille ja valituille käyttöliittymäkuville se poistaa reunaan liittyvän valkoisen tai ruutukuvioisen taustan läpinäkyvyydeksi. Tämä on käytännön tulkinta Directorin spritejen piirtotavasta, ei yleinen ratkaisu kaikille cast-jäsenille. Osa kuvista vaatii edelleen tapauskohtaista käsittelyä, ja kahdeksasta luetteloidusta bittikartasta ei saatu vientikelpoista kuvadataa.

`tools/build_catalog.py` yhdistää `Members.csv`-rivit vietyihin PNG-, WAV-, TXT- ja `.ls`-tiedostoihin. Tuloksena on versionhallittu `asset-catalog.json`, josta löytyvät kirjaston nimi, jäsenen numero, tyyppi, nimi, rekisteröintipiste ja käytettävissä olevat tiedostopolut. Mahdollisten WAV-tiedostojen kesto luetaan myös luetteloon.

## 4. Director-datasta selaimen pelidataksi

`tools/build_web_data.py` koostaa `asset-catalog.json`-luettelon viittaamista tekstikentistä ja medioista `web/game-data.json`-tiedoston. Se tulkitsee `MAIN`-kirjaston `scr_twn`-kentästä kaupungit ja kaupunkihahmot, `scr_mov`-kentästä reitit, `scr_possible_all`-kentästä mahdollisuustietoja ja `settings_1`–`settings_12`-kentistä aloitustilanteet. `DLG_OBJ`-kirjaston kentistä se jäsentää keskustelusivut, vastausvaihtoehtojen ehdot ja vaikutukset. Cast-luettelosta se lisää kuvan ja äänen polut sekä spritejen rekisteröintipisteet ja mitat.

Koostimessa on myös yksi aineistosta havaittu tapauskohtainen korjaus: Turun myyjän Helsingin-lipun puhutun määränpään ja hinnan mukainen reitti kirjataan pelidataan, koska palautettu kenttä toistaa edellisen Vaasan-lipun maksun ja reitin. Tämä korjaus on [build_web_data.py](tools/build_web_data.py)-tiedostossa näkyvänä koodina; muutkin havainnot on syytä tarkistaa alkuperäisestä aineistosta ja pelin käyttäytymisestä.

`web/app.js`, `web/index.html` ja `web/style.css` ovat selainta varten kirjoitettu uudelleentoteutus. JavaScript tulkitsee koostettua pelidataa, piirtää kartan ja näkymät, käsittelee pelaajan valinnat sekä toistaa `assets/exported/`-hakemiston mediaa. Se ei suorita Lingo-koodia tai Directorin aikajanaa. Siksi reittien, tapahtumien, animaatioiden ja hahmojen käyttäytymisen vastaavuus on arvioitu lähdekoodiksi palautettujen skriptien, cast-aineiston, kuvakaappausten ja pelimuistojen perusteella. Prototyypissä on yhä keskeneräisiä yksityiskohtia.

## Tuotokset ja toistettavuus

Gitiin kuuluvat tutkimusta helpottavat `lingo/`, `asset-catalog.json` ja `web/game-data.json` sekä selainkoodi ja purkuskriptit. `.gitignore` jättää alkuperäisen ISO-tiedoston, `disc/`- ja `recovered/`-välivaiheet, `assets/`-median sekä ladatut ulkoiset ohjelmat kloonaajan omaan ympäristöön. Dokumentoitu purkuketju on tarkoitettu saman pelilevyn oman, laillisesti hankitun kopion käsittelyyn. Tiedostomäärät ja yksittäiset tulokset voivat poiketa, jos työkalujen versiot tai lähtöaineisto muuttuvat.
