# Suomi-seikkailu selaimessa

Pelattava JavaScript-prototyyppi Macromedia Director 6:lla tehdystä Suomi-seikkailusta. `web/` sisältää selainkoodin ja koostetun pelidatan. Alkuperäisestä pelistä puretut kuvat ja äänet ladataan paikallisesti `assets/exported/`-hakemistosta.

## Käynnistys puhtaasta kloonista (Windows / PowerShell)

Tarvitset Python 3.9:n tai uudemman, selaimen sekä **laillisesti omalta pelilevyltäsi tehdyn ISO-levykuvan** nimellä `SUOMI.iso` projektin juuressa (oma levy, oma ISO tjsp. :D). ISO ja siitä purettu peliaineisto eivät tule Git-kloonin mukana. Python-skriptit käyttävät vain vakiokirjastoa; `npm install` tai `pip install` ei ole tarpeen.

Lataa lisäksi [ProjectorRays 0.2.0](https://github.com/ProjectorRays/ProjectorRays/releases) Windowsille projektin juureen nimellä `projectorrays-0.2.0.exe`. Pura [Director Cast Ripperin D12-versio](https://github.com/n0samu/DirectorCastRipper/releases) kansioon `tools/DirectorCastRipper_D12/` niin, että tiedosto `tools/DirectorCastRipper_D12/DirectorCastRipper.exe` löytyy. Nämä ulkoiset ohjelmat eivät sisälly klooniin.

Aja seuraavat komennot **projektin juuresta** PowerShellissä. Ensimmäinen skripti poimii ISOsta Windows-version Director-tiedostot. ProjectorRays palauttaa niistä muokattavat tiedostot ja palettidatan, Cast Ripper vie media-aineiston ja viimeinen skripti korjaa kuvien värit sekä tarvittavan läpinäkyvyyden.

```powershell
python .\tools\extract_iso.py

Get-ChildItem .\disc -File | Where-Object { $_.Extension -in @('.CST', '.CXT', '.DIR', '.DXR') } | ForEach-Object {
    $target = Join-Path .\recovered $_.BaseName
    New-Item -ItemType Directory -Force $target | Out-Null
    & .\projectorrays-0.2.0.exe decompile $_.FullName -o $target --dump-scripts --dump-chunks
    if ($LASTEXITCODE -ne 0) { throw "ProjectorRays epäonnistui: $($_.Name)" }
}

python .\tools\export_assets.py
python .\tools\recolor_bitmaps.py
```

Varmista, että `assets/exported/summary.json`-tiedoston vientiriveillä on `"exit_code": 0`, `assets/exported/MAIN/` sisältää kuvia ja `recovered/MAIN/MAIN/chunks/CLUT-106.bin` löytyy. Käynnistä sitten paikallinen palvelin samasta juurihakemistosta:

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

Avaa selaimessa <http://127.0.0.1:8765/web/>. Pysäytä palvelin PowerShellissä `Ctrl+C`:llä. Pelitilanne tallentuu selaimeen. Jos Python-komento ei löydy Windowsissa, kokeile samoja komentoja korvaamalla `python` komennolla `py -3`.

`asset-catalog.json`, `lingo/` ja `web/game-data.json` sisältyvät klooniin, joten niitä ei tarvitse luoda uudelleen tavallista käynnistystä varten. Jos muutat purkua tai pelidatan koostamista, aja järjestyksessä `python .\tools\build_catalog.py`, `python .\tools\collect_lingo.py` ja `python .\tools\build_web_data.py`. Viimeinen komento kirjoittaa `web/game-data.json`-tiedoston uudelleen.

## Mitä `.gitignore` jättää kloonaajan vastuulle?

| Ohitettu polku | Mitä sille tehdään? |
| --- | --- |
| `*.iso` | Tuo oma, laillisesti hankitusta pelilevystä tehty `SUOMI.iso` projektin juureen. |
| `disc/`, `recovered/`, `assets/` | Syntyvät yllä olevasta purku- ja vientiketjusta. Selain tarvitsee erityisesti `assets/exported/`-sisällön. |
| `projectorrays-0.2.0.exe` | Lataa erikseen yllä olevasta ProjectorRays-julkaisusta. |
| `tools/DirectorCastRipper_D12/` | Pura D12-julkaisu tähän kansioon. |
| `tools/DirectorCastRipper_D10/`, `DirectorCastRipper_D10.zip`, `DirectorCastRipper_D12.zip`, `cast-ripper-release.json` | Paikallisia vaihtoehtoisia työkaluja, latauspaketteja tai latauksen metadataa. Niitä ei tarvita yllä olevaan D12-käynnistykseen. |

Pelkkä `web/`-kansion kopio tai pelkkä klooni voi avata käyttöliittymän, mutta alkuperäiset kuvat ja äänet puuttuvat ilman omaa `assets/exported/`-hakemistoa. Älä lisää omaa ISOa tai purettuja pelitiedostoja Git-committeihin.

## Projekti ja aineisto

| Aineisto | Määrä | Sijainti |
| --- | ---: | --- |
| Palautettuja Lingo-skriptejä | 66, yhteensä 3 699 riviä | `lingo/` |
| PNG-kuvia | 900 | `assets/exported/` |
| WAV-ääniä | 953 | `assets/exported/` |
| UTF-8-tekstitiedostoja | 537 | `assets/exported/` |
| Luettelo pelin cast-jäsenistä | 2 478 | `asset-catalog.json` |

Prototyyppi käyttää 41 kaupunkia, 227 karttareittiä, 147 keskustelua ja 12 aloitustilannetta. Kolmea etsivää voi ohjata kartalla, kaupunkilaisilta voi kysyä vihjeitä ja ostaa lippuja, ja Professori liikkuu kaupunkien välillä. Kaupunkien ja keskustelujen asettelua on verrattu [alkuperäisen pelin kuvakaappauksiin](https://videonauhanaikaa.blogspot.com/2020/02/suomi-seikkailu.html). Alun ja lopun uutislähetykset, kaupunkien animaatiot sekä osa äänistä käyttävät omasta ISOsta purettua aineistoa. Debug-valikosta Professorin voi näyttää kartalla jatkuvasti.

Tämä on edelleen prototyyppi: Directorin aikajanan tarkka ulkoasu, kaikki animaatiot ja erikoisvihjeet sekä faksien tarkka esitystapa ovat kesken. Purun vaiheet, käytetyt tiedostot ja tulkinnan rajat on selitetty dokumentissa [REVERSE_ENGINEERING.md](REVERSE_ENGINEERING.md). Pelin kulun kuvaus on tiedostossa [GAMEPLAY.md](GAMEPLAY.md).
