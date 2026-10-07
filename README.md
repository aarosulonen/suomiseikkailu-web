# Suomi-seikkailun aineiston purku

`SUOMI.iso` sisältää Macromedia Director 6 -pelin Windows- ja Macintosh-versiot. Tässä kansiossa on purettu Windows-version Director-tiedostot, jotta peli voidaan toteuttaa uudelleen selaimelle.

## Tulos

| Aineisto | Määrä | Sijainti |
| --- | ---: | --- |
| Palautettuja Lingo-skriptejä | 66, yhteensä 3 699 riviä | `lingo/` |
| PNG-kuvia | 900 | `assets/exported/` |
| WAV-ääniä | 953 | `assets/exported/` |
| UTF-8-tekstitiedostoja | 537 | `assets/exported/` |
| Luettelo pelin cast-jäsenistä | 2 478 | `asset-catalog.json` |

Lingo on palautettu suojatuista DXR/CXT-tiedostoista. Se ei ole alkuperäinen kehitysvaiheen lähdekoodi: kommentit ja osa rakenteesta ovat hävinneet, ja JavaScript-versio tarvitsee Directorin aikajanan, tapahtumien, spritejen, palettien ja *ink*-piirtotapojen uudelleentoteutuksen. Pääpelin logiikka löytyy erityisesti tiedostoista `lingo/MAIN/MAIN/7_h_options.ls`, `9_h_map.ls`, `10_h_interactivity.ls`, `11_h_dialogs.ls` ja `12_h_events.ls`.

Kuvat ovat Directorin 8-bittisiä bittikarttoja. Viennissä syntyneiden BMP-tiedostojen väri-indeksit ovat käänteisessä järjestyksessä suhteessa pelin `CLUT`-palettiin. `tools/recolor_bitmaps.py` kääntää paletin järjestyksen PNG-versioihin ja tekee kaupungin hahmospritejen, puhujien animaatioruutujen ja käyttöliittymäkuvakkeiden valkoisesta tai ruutukuvioisesta taustasta läpinäkyvän. Muissa spriteissä Directorin piirtotapa saattaa edelleen vaatia erillistä käsittelyä. Kahdeksan luettelossa olevaa bittikarttaa jäi ilman vientikelpoista kuvadataa.

## Hakemistot

- `disc/`: ISOsta irrotetut Director-arkistot.
- `recovered/`: [ProjectorRaysin](https://github.com/ProjectorRays/ProjectorRays) tuottamat muokattavat Director-tiedostot, koodi ja raakaresurssit.
- `assets/exported/`: [Director Cast Ripperin](https://github.com/n0samu/DirectorCastRipper) viemät kuvat, äänet ja tekstit. Jokaisessa kirjastossa on myös `Members.csv`, jossa ovat jäsenen numero, nimi ja rekisteröintipiste.
- `lingo/`: uudelleentoteutusta varten koottu luettava pelikoodi.
- `asset-catalog.json`: kaikkien cast-jäsenten nimet, numerot, tyypit ja aineistopolut.

Suuret puretut tiedostot on jätetty Gitin ulkopuolelle, mutta ne ovat paikallisesti käytettävissä. Purku voidaan toistaa `tools/`-kansion skripteillä. Työkalujen ladatut Windows-binäärit ovat paikallisesti `tools/DirectorCastRipper_D12/` ja projektin juuressa `projectorrays-0.2.0.exe`.

## Selainprototyyppi

`web/` sisältää ensimmäisen pelattavan JavaScript-version. Se käyttää alkuperäisiä 41 kaupunkia, 227 karttareittiä, 147 keskustelua ja 12 aloitustilannetta. Pelaaja voi ohjata kolmea etsivää, puhua kaupunkilaisille, ostaa lippuja, seurata Professorin liikkeitä, käyttää myöhemmin avautuvaa tutkainta ja jatkaa selaimeen tallentunutta peliä. Kaupunkien ja keskustelujen asettelua on verrattu [alkuperäisen pelin kuvakaappauksiin](https://videonauhanaikaa.blogspot.com/2020/02/suomi-seikkailu.html). Etsivän saapuminen, kaupungin hahmojen reagointi osoittimeen ja puhuvien hahmojen suun liike käyttävät ISOsta purettuja animaatioruutuja.

Käynnistä projektin juuresta paikallinen palvelin:

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

Avaa sitten `http://127.0.0.1:8765/web/`. Peliaineiston voi muodostaa uudelleen komennolla `python tools/build_web_data.py`.

Tämä on prototyyppi: alkuperäisen Director-aikajanan ulkoasu ja animaatiot, uutisintro, kaikki erikoisvihjeet sekä faksien tarkka esitystapa ovat vielä kesken. Pelin kuvat ja äänet ladataan paikallisesti `assets/exported/`-hakemistosta, joten pelkkä `web/`-kansion kopio ei riitä.
