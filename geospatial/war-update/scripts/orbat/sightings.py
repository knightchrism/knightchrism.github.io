#!/usr/bin/env python3
"""Task-organization (order of battle) SIGHTINGS for the Daily War Update - pilot.

Each row is one dated claim that a unit was operating in a place or direction, from a
page that was opened and read. Edit this file, then run:
    python3 scripts/orbat/validate_orbat.py && python3 scripts/orbat/build_orbat.py
Rules (enforced by validate_orbat.py):
  * unit must exist in UNITS; source in SOURCES; group is one of the 11 claimant groups
    (the claimant, not the outlet that relays it); grade A-D:
      A geolocated footage by a named geolocator   B both sides / independent confirmation
      C a single official claim (incl. the unit's own channel)   D a single unverified report
  * place = settlement name as reported (geocoded by build to a SECTOR only; never shown
    on the map) with optional `near` to disambiguate; or `direction` when the source
    names only a direction.
  * Battalions are never units here: mention them in the parent brigade's note.
  * Settlement names appear only in `note` (reported text) and are never plotted.
"""

# --- Sources (only pages that were opened) -------------------------------------------
SOURCES = {
  "MZ1122": dict(publisher="Tverezo (Kostiantyn Mashovets)", title="News from the fronts. 11/22/2026 (Dobropillia direction)", date="2026-11-22", url="https://tverezo.net/news-from-the-fronts-11-22-2026/", claimant="Kostiantyn Mashovets (Ukrainian military observer)"),
  "MZ1130": dict(publisher="Tverezo (Kostiantyn Mashovets)", title="News from the fronts. 30.11.2026 (Huliaipole direction, as of 29.11)", date="2026-12-01", url="https://tverezo.net/news-from-the-fronts-30-11-2026/", claimant="Kostiantyn Mashovets (Ukrainian military observer)"),
  "ISW1208": dict(publisher="Institute for the Study of War (text)", title="Russian Offensive Campaign Assessment, December 8, 2026", date="2026-12-08", url="https://understandingwar.org/research/russia-ukraine/russian-offensive-campaign-assessment-december-8-2026/", claimant="ISW relaying the Russian MoD"),
  "ISW1203": dict(publisher="Institute for the Study of War (text)", title="Russian Offensive Campaign Assessment, December 3, 2026", date="2026-12-03", url="https://understandingwar.org/research/russia-ukraine/russian-offensive-campaign-assessment-december-3-2026/", claimant="ISW relaying the Ukrainian 7th Corps spokesperson"),
  "ISW1112": dict(publisher="Institute for the Study of War (text)", title="Russian Offensive Campaign Assessment, November 12, 2026", date="2026-11-12", url="https://understandingwar.org/research/russia-ukraine/russian-offensive-campaign-assessment-november-12-2026/", claimant="ISW relaying the Ukrainian 7th Corps"),
  "ISW1110": dict(publisher="Institute for the Study of War (text)", title="Russian Offensive Campaign Assessment, November 10, 2026", date="2026-11-10", url="https://understandingwar.org/research/russia-ukraine/russian-offensive-campaign-assessment-november-10-2026/", claimant="ISW order-of-battle note (\"reportedly\")"),
  "SUS1204": dict(publisher="Suspilne", title="Commander of the 1st Separate Assault Regiment on how Dobropillia was cleared", date="2026-12-04", url="https://suspilne.media/donbas/1461245-namagalisa-ne-rizikuvati-osobovim-skladom-komandir-1-osp-rozpoviv-ak-sili-oboroni-zacistili-dobropilla/", claimant="Dmytro Filatov, commander of the Ukrainian 1st Separate Assault Regiment"),
  "GS1207": dict(publisher="Armed Forces of Ukraine (General Staff)", title="514 drones shot down and the clearing of Dobropillia. Gratitude to Defence Forces units", date="2026-12-07", url="https://www.zsu.gov.ua/en/news/514-drones-shot-down-and-the-clearing-of-dobropillia-gratitude-to-defence-forces-units", claimant="General Staff of the Armed Forces of Ukraine"),
  "NV1207": dict(publisher="NV", title="Azov destroyed columns of Russian equipment preparing to enter Dobropillia - General Staff", date="2026-12-07", url="https://nv.ua/ukr/ukraine/events/dobropillya-azov-zachishchaye-misto-vid-rosiyan-i-znishchiv-koloni-tehniki-50665964.html", claimant="General Staff of the Armed Forces of Ukraine (via NV)"),
  "VV1110": dict(publisher="Skhidnyi Variant", title="On the Pokrovsk direction the enemy attempts motorized assaults", date="2026-11-10", url="https://v-variant.com.ua/na-pokrovskomu-napriamku-vorogh-robit-sprobi-sprobi-motorizovanikh-shturmi/", claimant="Vasyl Pereverziev, officer of the Ukrainian 12th Azov Brigade (on Suspilne)"),
  "NV0923": dict(publisher="NV (quoting DeepState's Roman Pohorilyi)", title="Fighting near Huliaipole, Orikhiv and Dobropillia - DeepState on the situation", date="2026-09-23", url="https://nv.ua/ukr/ukraine/events/boji-v-rayoni-gulyaypolya-orihova-ta-dobropillya-u-deepstate-rozpovili-pro-situaciyu-50643653.html", claimant="DeepState (Ukrainian monitoring project) - text statement"),
  "MIL0926": dict(publisher="Militarnyi", title="The 7th Corps of the Air Assault Forces has entered the Huliaipole direction", date="2026-09-26", url="https://militarnyi.com/uk/news/7-j-korpus-dshv-zajshov-na-gulyajpilskyj-napryamok/", claimant="Ukrainian 7th Rapid Reaction Corps (Air Assault Forces)"),
  "UP1110": dict(publisher="Ukrainska Pravda", title="Interview: 7th Air Assault Corps commander Yevhen Lasiichuk", date="2026-11-10", url="https://www.pravda.com.ua/articles/2026/11/10/8061990/", claimant="Yevhen Lasiichuk, commander of the Ukrainian 7th Corps"),
  "RIAM1206": dict(publisher="RIA-Pivden", title="Zaporizhzhia honours troops of ten brigades and regiments holding the Huliaipole direction", date="2026-12-06", url="https://ria-m.tv/ua/news/419973/u-zaporijji-nagorodili-viyskovih-desyati-brigad-i-polkiv-yaki-trimayut-oboronu-na-gulyaypilskomu-napryamku.html", claimant="Zaporizhzhia City Council (awards)"),
  "TV24_1208": dict(publisher="24 Kanal", title="Kamikaze ground robots drove Russian infantry out of a dugout in Zaporizhzhia region", date="2026-12-08", url="https://24tv.ua/nrk-gulyaypilskomu-napryamku-roboti-vibili-rosiyan-iz-blindazha_n3222346", claimant="Ukrainian 7th Rapid Reaction Corps (via 24 Kanal)"),
  "VD1117": dict(publisher="Voennoe Delo", title="Important line taken: what changed after the capture of Zalivnoye", date="2026-11-17", url="https://voennoedelo.com/posts/id91940-vazhnyj-rubezh-vzjat-chto-izmenilos-posle-osvobozhdenija-zalivnogo", claimant="Russian MoD (via Voennoe Delo); war correspondent Aleksandr Kots"),
  "VD1209": dict(publisher="Voennoe Delo", title="Russian forces claim two villages on the way to Zaporizhzhia (Blakitnoye, Odarovka)", date="2026-12-09", url="https://voennoedelo.com/posts/id92910-nastuplenie-nabiraet-oboroty-vs-rossii-osvobodili-dva-sela-na-puti-k-zaporozhju", claimant="Russian MoD (via Voennoe Delo)"),
}

# --- Units ---------------------------------------------------------------------------
# id: name, side, echelon, type (symbol), parent (default chain used for the roll-up), aliases
# echelons: regiment brigade division corps army group   (battalions are never units)
# types: mot mech armor art sp_art rocket airassault naval uav sof inf combat
UNITS = {
  # Russia - Tsentr (Center) Group of Forces
  "ru-tsentr":   dict(name="Tsentr (Center) Group of Forces", side="ru", echelon="group", type="combat", parent=None, aliases=["GoF Center", "Центр"]),
  "ru-2caa":     dict(name="2nd Guards Combined Arms Army", side="ru", echelon="army", type="combat", parent="ru-tsentr", aliases=["2nd CAA", "2 ОА"]),
  "ru-27mrd":    dict(name="27th Guards Motorized Rifle Division", side="ru", echelon="division", type="mot", parent="ru-2caa", aliases=["27th MRD"]),
  "ru-433mrr":   dict(name="433rd Guards Motorized Rifle Regiment", side="ru", echelon="regiment", type="mot", parent="ru-27mrd", aliases=["433rd MRR"]),
  "ru-506mrr":   dict(name="506th Guards Motorized Rifle Regiment", side="ru", echelon="regiment", type="mot", parent="ru-27mrd", aliases=["506th MRR"]),
  "ru-589mrr":   dict(name="589th Guards Motorized Rifle Regiment", side="ru", echelon="regiment", type="mot", parent="ru-27mrd", aliases=["589th MRR"]),
  "ru-268spar":  dict(name="268th Guards Self-Propelled Artillery Regiment", side="ru", echelon="regiment", type="sp_art", parent="ru-27mrd", aliases=["268th SPAR"]),
  "ru-15smrb":   dict(name="15th Guards Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-2caa", aliases=["15th SMRB"]),
  "ru-1437mrr":  dict(name="1437th Motorized Rifle Regiment", side="ru", echelon="regiment", type="mot", parent="ru-15smrb", aliases=["1437th MRR"]),
  "ru-30smrb":   dict(name="30th Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-2caa", aliases=["30th SMRB"]),
  "ru-385ab":    dict(name="385th Guards Artillery Brigade", side="ru", echelon="brigade", type="art", parent="ru-2caa", aliases=["385th AB"]),
  "ru-41caa":    dict(name="41st Combined Arms Army", side="ru", echelon="army", type="combat", parent="ru-tsentr", aliases=["41st CAA"]),
  "ru-35smrb":   dict(name="35th Guards Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-41caa", aliases=["35th SMRB"]),
  "ru-55smrb":   dict(name="55th Separate Motorized Rifle Brigade (Mountain)", side="ru", echelon="brigade", type="mot", parent="ru-41caa", aliases=["55th SMRB"]),
  "ru-74smrb":   dict(name="74th Guards Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-41caa", aliases=["74th SMRB"]),
  "ru-120ab":    dict(name="120th Guards Artillery Brigade", side="ru", echelon="brigade", type="art", parent="ru-41caa", aliases=["120th AB"]),
  "ru-51caa":    dict(name="51st Guards Combined Arms Army", side="ru", echelon="army", type="combat", parent="ru-tsentr", aliases=["51st CAA"]),
  "ru-1smrb":    dict(name="1st Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-51caa", aliases=["1st SMRB"]),
  "ru-5smrb":    dict(name="5th Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-51caa", aliases=["5th SMRB"]),
  "ru-9smrb":    dict(name="9th Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-51caa", aliases=["9th SMRB"]),
  "ru-110smrb":  dict(name="110th Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-51caa", aliases=["110th SMRB"]),
  "ru-114smrb":  dict(name="114th Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-51caa", aliases=["114th SMRB"]),
  "ru-132smrb":  dict(name="132nd Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-51caa", aliases=["132nd SMRB"]),
  "ru-14ab":     dict(name="14th Artillery Brigade", side="ru", echelon="brigade", type="art", parent="ru-51caa", aliases=["14th AB"]),
  "ru-5cmdtr":   dict(name="5th Separate Commandant's Regiment", side="ru", echelon="regiment", type="inf", parent="ru-51caa", aliases=[]),
  "ru-90td":     dict(name="90th Guards Tank Division", side="ru", echelon="division", type="armor", parent="ru-tsentr", aliases=["90th TD"]),
  "ru-228mrr":   dict(name="228th Motorized Rifle Regiment", side="ru", echelon="regiment", type="mot", parent="ru-90td", aliases=["228th MRR"]),
  "ru-239tr":    dict(name="239th Guards Tank Regiment", side="ru", echelon="regiment", type="armor", parent="ru-90td", aliases=["239th TR"]),
  "ru-61nib":    dict(name="61st Separate Naval Infantry Brigade", side="ru", echelon="brigade", type="naval", parent="ru-tsentr", aliases=["61st OMBRM"]),
  "ru-177nir":   dict(name="177th Separate Naval Infantry Regiment", side="ru", echelon="regiment", type="naval", parent="ru-tsentr", aliases=["177th OMR"]),
  # Russia - Vostok (East) Group of Forces
  "ru-vostok":   dict(name="Vostok (East) Group of Forces", side="ru", echelon="group", type="combat", parent=None, aliases=["GoF East", "Восток"]),
  "ru-5caa":     dict(name="5th Combined Arms Army", side="ru", echelon="army", type="combat", parent="ru-vostok", aliases=["5th CAA"]),
  "ru-127mrd":   dict(name="127th Motorized Rifle Division", side="ru", echelon="division", type="mot", parent="ru-5caa", aliases=["127th MRD"]),
  "ru-114mrr":   dict(name="114th Guards Motorized Rifle Regiment", side="ru", echelon="regiment", type="mot", parent="ru-127mrd", aliases=["114th MRR"]),
  "ru-143mrr":   dict(name="143rd Motorized Rifle Regiment", side="ru", echelon="regiment", type="mot", parent="ru-127mrd", aliases=["143rd MRR"]),
  "ru-394mrr":   dict(name="394th Guards Motorized Rifle Regiment", side="ru", echelon="regiment", type="mot", parent="ru-127mrd", aliases=["394th MRR"]),
  "ru-218tr":    dict(name="218th Tank Regiment", side="ru", echelon="regiment", type="armor", parent="ru-127mrd", aliases=["218th TR"]),
  "ru-872spar":  dict(name="872nd Self-Propelled Artillery Regiment", side="ru", echelon="regiment", type="sp_art", parent="ru-127mrd", aliases=["872nd SPAR"]),
  "ru-57smrb":   dict(name="57th Guards Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-5caa", aliases=["57th SMRB"]),
  "ru-60smrb":   dict(name="60th Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-5caa", aliases=["60th SMRB"]),
  "ru-305ab":    dict(name="305th Artillery Brigade", side="ru", echelon="brigade", type="art", parent="ru-5caa", aliases=["305th AB"]),
  "ru-35caa":    dict(name="35th Combined Arms Army", side="ru", echelon="army", type="combat", parent="ru-vostok", aliases=["35th CAA"]),
  "ru-38smrb":   dict(name="38th Guards Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-35caa", aliases=["38th SMRB"]),
  "ru-64smrb":   dict(name="64th Guards Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-35caa", aliases=["64th SMRB"]),
  "ru-69scb":    dict(name="69th Separate Covering Brigade", side="ru", echelon="brigade", type="mot", parent="ru-35caa", aliases=["69th SCB"]),
  "ru-165ab":    dict(name="165th Artillery Brigade", side="ru", echelon="brigade", type="art", parent="ru-35caa", aliases=["165th AB"]),
  "ru-1198mrr":  dict(name="1198th Motorized Rifle Regiment", side="ru", echelon="regiment", type="mot", parent="ru-35caa", aliases=["1198th MRR"]),
  "ru-29caa":    dict(name="29th Combined Arms Army", side="ru", echelon="army", type="combat", parent="ru-vostok", aliases=["29th CAA"]),
  "ru-36smrb":   dict(name="36th Guards Separate Motorized Rifle Brigade", side="ru", echelon="brigade", type="mot", parent="ru-29caa", aliases=["36th SMRB"]),
  "ru-14sof":    dict(name="14th Separate Special Purpose (Spetsnaz) Brigade", side="ru", echelon="brigade", type="sof", parent="ru-vostok", aliases=["14th SSPB"]),
  "ru-338rab":   dict(name="338th Guards Rocket Artillery Brigade", side="ru", echelon="brigade", type="rocket", parent="ru-vostok", aliases=["338th RAB"]),
  "ru-76aad":    dict(name="76th Guards Air Assault Division (VDV)", side="ru", echelon="division", type="airassault", parent="ru-vostok", aliases=["76th AAD"]),
  "ru-104aar":   dict(name="104th Guards Air Assault Regiment", side="ru", echelon="regiment", type="airassault", parent="ru-76aad", aliases=["104th AAR"]),
  "ru-234aar":   dict(name="234th Guards Air Assault Regiment", side="ru", echelon="regiment", type="airassault", parent="ru-76aad", aliases=["234th AAR"]),
  "ru-40nib":    dict(name="40th Separate Naval Infantry Brigade", side="ru", echelon="brigade", type="naval", parent="ru-vostok", aliases=["40th SMB"]),
  "ru-50usb":    dict(name="50th Separate Unmanned Systems Brigade \"Varyag\"", side="ru", echelon="brigade", type="uav", parent="ru-vostok", aliases=["50th USB"]),
  "ru-120nid":   dict(name="120th Naval Infantry Division", side="ru", echelon="division", type="naval", parent="ru-vostok", aliases=["120th Marine Division"]),
  # Ukraine - Pokrovsk / Dobropillia
  "ua-azov-grp": dict(name="\"Azov\" Group of Forces", side="ua", echelon="group", type="combat", parent=None, aliases=["угруповання Азов"]),
  "ua-1ngu":     dict(name="1st Corps of the National Guard \"Azov\"", side="ua", echelon="corps", type="combat", parent="ua-azov-grp", aliases=["1st NGU Corps"]),
  "ua-12azov":   dict(name="12th Special Purpose Brigade \"Azov\" (NGU)", side="ua", echelon="brigade", type="inf", parent="ua-1ngu", aliases=["12th Azov Brigade"]),
  "ua-1osp":     dict(name="1st Separate Assault Regiment (named after Dmytro Kotsiubailo)", side="ua", echelon="regiment", type="inf", parent="ua-azov-grp", aliases=["1st OShP", "1 ОШП"]),
  "ua-425osp":   dict(name="425th Separate Assault Regiment \"Skela\"", side="ua", echelon="regiment", type="inf", parent="ua-azov-grp", aliases=["Skela"]),
  "ua-25osp":    dict(name="25th Assault Regiment", side="ua", echelon="regiment", type="inf", parent="ua-azov-grp", aliases=[]),
  # Ukraine - Huliaipole
  "ua-south-grp": dict(name="\"South\" Group of Forces", side="ua", echelon="group", type="combat", parent=None, aliases=["ОСУВ Південь"]),
  "ua-7rrc":     dict(name="7th Rapid Reaction Corps (Air Assault Forces)", side="ua", echelon="corps", type="airassault", parent="ua-south-grp", aliases=["7th Corps DShV", "7 корпус ДШВ"]),
  "ua-5oshbr":   dict(name="5th Separate Assault Kyiv Brigade", side="ua", echelon="brigade", type="inf", parent="ua-7rrc", aliases=["5th Assault Brigade"]),
  "ua-92oshbr":  dict(name="92nd Separate Assault Brigade (named after Ivan Sirko)", side="ua", echelon="brigade", type="inf", parent="ua-7rrc", aliases=["92nd Assault Brigade"]),
  "ua-225osp":   dict(name="225th Separate Assault Regiment", side="ua", echelon="regiment", type="inf", parent="ua-7rrc", aliases=["225th OShP"]),
  "ua-154ombr":  dict(name="154th Separate Mechanized Brigade", side="ua", echelon="brigade", type="mech", parent="ua-7rrc", aliases=["154th OMBr"]),
  "ua-31ombr":   dict(name="31st Separate Mechanized Brigade", side="ua", echelon="brigade", type="mech", parent="ua-south-grp", aliases=["31st Mech"]),
  "ua-82odshbr": dict(name="82nd Separate Air Assault Brigade", side="ua", echelon="brigade", type="airassault", parent="ua-south-grp", aliases=["82nd ODShBr"]),
  "ua-33ombr":   dict(name="33rd Separate Mechanized Brigade", side="ua", echelon="brigade", type="mech", parent="ua-south-grp", aliases=["33rd Brigade"]),
  "ua-102obrtro": dict(name="102nd Separate Territorial Defence Brigade", side="ua", echelon="brigade", type="inf", parent="ua-south-grp", aliases=["102nd TDF"]),
  "ua-108obrtro": dict(name="108th Separate Territorial Defence Brigade", side="ua", echelon="brigade", type="inf", parent="ua-south-grp", aliases=["108th TDF"]),
}

# --- Sightings -----------------------------------------------------------------------
# (id, unit, place|None, near|None, direction|None, date, group, source, grade, claimed_parent|None, note)
S = [
  # RU, Pokrovsk / Dobropillia - Mashovets 22 Nov (list for the Dobropillia direction)
  *[("mz22-" + u, u, None, None, "pokrovsk", "2026-11-22", "ukraine_milblogger", "MZ1122", "D", p,
     "Mashovets lists it among forces of the Tsentr group in the Dobropillia direction (\"approximately\"); fighting reported along the Matiasheve-Svitle line and toward Dorozhnie-Novyi Donbas and Nove Shakhove-Vilne.")
    for u, p in [("ru-433mrr", "ru-27mrd"), ("ru-506mrr", "ru-27mrd"), ("ru-589mrr", "ru-27mrd"), ("ru-268spar", "ru-27mrd"),
                 ("ru-15smrb", "ru-2caa"), ("ru-30smrb", "ru-2caa"), ("ru-385ab", "ru-2caa"),
                 ("ru-1smrb", "ru-51caa"), ("ru-5smrb", "ru-51caa"), ("ru-9smrb", "ru-51caa"), ("ru-110smrb", "ru-51caa"),
                 ("ru-114smrb", "ru-51caa"), ("ru-132smrb", "ru-51caa"), ("ru-14ab", "ru-51caa")]],
  *[("mz22-" + u, u, None, None, "pokrovsk", "2026-11-22", "ukraine_milblogger", "MZ1122", "D", "ru-41caa",
     "Mashovets: the 41st CAA mainly operates west and northwest of Pokrovsk; part of its forces was evidently regrouped to the right flank of the Tsentr group toward the Dobropillia-Kramatorsk road.")
    for u in ["ru-35smrb", "ru-55smrb", "ru-74smrb", "ru-120ab"]],
  ("mz22-ru-228mrr", "ru-228mrr", None, None, "pokrovsk", "2026-11-22", "ukraine_milblogger", "MZ1122", "D", "ru-90td",
   "Mashovets: \"may be\" separate units of the 90th Tank Division on the Tsentr right flank toward Druzhkivka - probably one battalion each from the 228th MRR and 239th TR."),
  ("mz22-ru-239tr", "ru-239tr", None, None, "pokrovsk", "2026-11-22", "ukraine_milblogger", "MZ1122", "D", "ru-90td",
   "Mashovets: probably one battalion of the 239th TR, toward Druzhkivka (right flank of the Tsentr group)."),
  ("mz22-ru-61nib", "ru-61nib", "Dobropillia", "Bilytske", None, "2026-11-22", "ukraine_milblogger", "MZ1122", "D", None,
   "Mashovets: separate units \"from the 61st Separate Naval Infantry Brigade OR the 177th Separate Naval Infantry Regiment\" in the Dobropillia area (either/or)."),
  ("mz22-ru-177nir", "ru-177nir", "Dobropillia", "Bilytske", None, "2026-11-22", "ukraine_milblogger", "MZ1122", "D", None,
   "Mashovets: the 177th regiment is the alternative to the 61st brigade in the same sentence (either/or), Dobropillia area."),
  ("isw1208-1437", "ru-1437mrr", "Petrivske", "Dobropillia", None, "2026-12-08", "russia_official", "ISW1208", "C", "ru-15smrb",
   "Russian MoD claim relayed by ISW: elements of the 1437th MRR (15th SMRB, 2nd CAA) seized Petrivske (southwest of Dobropillia). Unconfirmed."),
  ("isw1110-5cmdt", "ru-5cmdtr", "Bilytske", None, None, "2026-11-10", "independent", "ISW1110", "D", "ru-51caa",
   "ISW order-of-battle note: elements of the 5th Separate Commandant's Regiment (\"reportedly\" of the 51st CAA) reportedly operating near Bilytske (southeast of Dobropillia)."),
  # UA, Pokrovsk / Dobropillia
  ("sus1204-1osp", "ua-1osp", "Dobropillia", "Bilytske", None, "2026-12-04", "ukraine_official", "SUS1204", "C", "ua-azov-grp",
   "Regiment commander Dmytro Filatov: the 1st OShP was regrouped from the Zaporizhzhia to the Dobropillia direction and, with the 425th \"Skela\" and 25th assault regiments, cleared Dobropillia; National Guard units held the defence. Says the main Russian effort used brigade reconnaissance battalions and naval infantry."),
  ("sus1204-425", "ua-425osp", "Dobropillia", "Bilytske", None, "2026-12-04", "ukraine_official", "SUS1204", "C", None,
   "Named by the 1st OShP commander among the units that carried out the search-and-strike clearing of Dobropillia."),
  ("sus1204-25", "ua-25osp", "Dobropillia", "Bilytske", None, "2026-12-04", "ukraine_official", "SUS1204", "C", None,
   "Named by the 1st OShP commander among the units that cleared Dobropillia."),
  ("sus1204-1ngu", "ua-1ngu", "Dobropillia", "Bilytske", None, "2026-12-02", "ukraine_official", "SUS1204", "C", "ua-azov-grp",
   "Suspilne: on 2 Dec the commander of the 1st NGU Corps \"Azov\", Denys Prokopenko, reported to the President the full clearing of Dobropillia."),
  ("gs1207-1osp", "ua-1osp", "Dobropillia", "Bilytske", None, "2026-12-07", "ukraine_official", "GS1207", "C", "ua-azov-grp",
   "General Staff weekly commendation: in the \"Azov\" Group of Forces, on the Pokrovsk axis, the 1st Separate Assault Regiment is taking part in clearing Dobropillia; operation under the command of the Azov grouping."),
  ("nv1207-1osp", "ua-1osp", "Dobropillia", "Bilytske", None, "2026-12-07", "ukraine_official", "NV1207", "C", "ua-azov-grp",
   "NV relaying the same General Staff commendation (1st OShP of the Azov grouping clearing Dobropillia)."),
  ("vv1110-12", "ua-12azov", "Myrne", "Dobropillia", None, "2026-11-10", "ukraine_official", "VV1110", "C", "ua-1ngu",
   "Officer of the 12th Azov Brigade describes the Pokrovsk sector: Russian forces trying to advance toward Myrne near Dobropillia by infiltration and light vehicles."),
  ("nv0923-12", "ua-12azov", "Dobropillia", "Bilytske", None, "2026-09-23", "ukraine_milblogger", "NV0923", "D", "ua-1ngu",
   "DeepState's Pohorilyi: the situation near Dobropillia was stabilised by the 12th brigade and the Skela regiment, now under the Azov corps."),
  ("nv0923-425", "ua-425osp", "Dobropillia", "Bilytske", None, "2026-09-23", "ukraine_milblogger", "NV0923", "D", "ua-1ngu",
   "DeepState's Pohorilyi: Skela regiment, with the 12th brigade, stabilised the area near Dobropillia, \"now under the Azov corps\"."),
  # RU, Huliaipole - Mashovets 30 Nov (as of 29 Nov)
  *[("mz30-" + u, u, None, None, "huliaipole", "2026-11-29", "ukraine_milblogger", "MZ1130", "D", p, n)
    for u, p, n in [
      ("ru-114mrr", "ru-127mrd", "Mashovets lists the 127th MRD (114th, 143rd, 394th MRR, 218th TR, 872nd SPAR) with the 5th CAA's main forces in the Huliaipole direction."),
      ("ru-143mrr", "ru-127mrd", "Listed with the 127th MRD, 5th CAA, Huliaipole direction."),
      ("ru-394mrr", "ru-127mrd", "Listed with the 127th MRD, 5th CAA, Huliaipole direction."),
      ("ru-218tr", "ru-127mrd", "Listed with the 127th MRD, 5th CAA, Huliaipole direction."),
      ("ru-872spar", "ru-127mrd", "Listed with the 127th MRD, 5th CAA, Huliaipole direction."),
      ("ru-57smrb", "ru-5caa", "Listed with the 5th CAA's main forces, Huliaipole direction."),
      ("ru-60smrb", "ru-5caa", "Listed with the 5th CAA's main forces, Huliaipole direction."),
      ("ru-305ab", "ru-5caa", "Listed with the 5th CAA, Huliaipole direction."),
      ("ru-38smrb", "ru-35caa", "Listed with the 35th CAA's main forces; Mashovets adds that part of the 38th brigade was \"possibly\" returned from the Oleksandrivka direction in November."),
      ("ru-64smrb", "ru-35caa", "Listed with the 35th CAA's main forces, Huliaipole direction."),
      ("ru-69scb", "ru-35caa", "Listed with the 35th CAA; Mashovets says it was returned from the Oleksandrivka direction in November."),
      ("ru-165ab", "ru-35caa", "Listed with the 35th CAA, Huliaipole direction."),
      ("ru-14sof", "ru-vostok", "Eastern Military District asset; \"likely\" operating in the 5th and 35th CAA sectors with most of its forces."),
      ("ru-338rab", "ru-vostok", "Eastern Military District asset; \"likely\" operating in favour of the 5th and 35th CAAs."),
      ("ru-104aar", "ru-76aad", "Reinforcement: the 76th Air Assault Division \"likely\" operates with 1-2 consolidated tactical groups, \"likely\" its 104th and/or 234th regiments."),
      ("ru-234aar", "ru-76aad", "Reinforcement: \"likely\" the 104th and/or 234th regiment of the 76th Air Assault Division."),
      ("ru-40nib", None, "Reinforcement with main forces, \"likely\" in the 35th CAA sector; Mashovets lists a naval infantry battalion, an air assault battalion, a reconnaissance battalion and a self-propelled artillery battalion."),
      ("ru-50usb", "ru-vostok", "Reinforcement from the Supreme Command reserve: \"likely\" operating in the 5th and 35th CAA sectors with part of its forces."),
      ("ru-120nid", "ru-vostok", "Mashovets: parts and units of the 120th Naval Infantry Division were introduced into battle (wording does not fix the direction; listed in the Huliaipole review)."),
    ]],
  ("vd1117-36", "ru-36smrb", "Zalyvne", None, None, "2026-11-17", "russia_official", "VD1117", "C", "ru-29caa",
   "Russian MoD claim: Zalivnoye (Zaporizhzhia region, right bank of the Verkhnia Tersa) taken by the 36th SMRB of the 29th Army, Vostok group. Unconfirmed by Ukraine."),
  ("vd1209-38", "ru-38smrb", "Blakytne", "Odarivka", None, "2026-12-09", "russia_official", "VD1209", "C", "ru-35caa",
   "Russian MoD claim: Blakitnoye taken by the 38th SMRB of the 35th Army."),
  ("vd1209-1198", "ru-1198mrr", "Odarivka", "Blakytne", None, "2026-12-09", "russia_official", "VD1209", "C", "ru-35caa",
   "Russian MoD claim: Odarovka taken by assault units of the 1198th MRR of the 35th Army."),
  # UA, Huliaipole
  ("mil0926-7", "ua-7rrc", None, None, "huliaipole", "2026-09-26", "ukraine_official", "MIL0926", "C", "ua-south-grp",
   "The 7th Rapid Reaction Corps of the Air Assault Forces began operating on the Huliaipole direction."),
  ("mil0926-5", "ua-5oshbr", None, None, "huliaipole", "2026-09-26", "ukraine_official", "MIL0926", "C", "ua-7rrc",
   "Named among units under the 7th Corps' operational control on the Huliaipole direction."),
  ("mil0926-92", "ua-92oshbr", None, None, "huliaipole", "2026-09-26", "ukraine_official", "MIL0926", "C", "ua-7rrc",
   "Named among units under the 7th Corps' operational control on the Huliaipole direction."),
  ("mil0926-225", "ua-225osp", None, None, "huliaipole", "2026-09-26", "ukraine_official", "MIL0926", "C", "ua-7rrc",
   "Named among units under the 7th Corps' operational control on the Huliaipole direction."),
  ("up1110-7", "ua-7rrc", None, None, "huliaipole", "2026-11-10", "ukraine_official", "UP1110", "C", "ua-south-grp",
   "Corps commander Lasiichuk: the corps HQ has been on the Huliaipole direction for several months, commanding brigades that are not its own."),
  ("up1110-5", "ua-5oshbr", None, None, "huliaipole", "2026-11-10", "ukraine_official", "UP1110", "C", "ua-7rrc",
   "Lasiichuk: \"my assault component is the 5th and 92nd assault brigades and the 225th regiment\"."),
  ("up1110-92", "ua-92oshbr", None, None, "huliaipole", "2026-11-10", "ukraine_official", "UP1110", "C", "ua-7rrc",
   "Lasiichuk names the 92nd assault brigade in the corps' assault component."),
  ("up1110-225", "ua-225osp", None, None, "huliaipole", "2026-11-10", "ukraine_official", "UP1110", "C", "ua-7rrc",
   "Lasiichuk names the 225th regiment (the interviewer calls it the 225th assault battalion before the corps arrived; now a regiment)."),
  ("nv0923-225", "ua-225osp", "Huliaipole", None, None, "2026-09-23", "ukraine_milblogger", "NV0923", "D", "ua-7rrc",
   "DeepState's Pohorilyi: units of the 225th are stabilising the situation near Huliaipole under the 7th Corps."),
  ("nv0923-102", "ua-102obrtro", "Huliaipole", None, None, "2026-09-23", "ukraine_milblogger", "NV0923", "D", None,
   "DeepState's Pohorilyi describes problems in the sectors of the 102nd and 108th territorial defence brigades near Huliaipole."),
  ("nv0923-108", "ua-108obrtro", "Huliaipole", None, None, "2026-09-23", "ukraine_milblogger", "NV0923", "D", None,
   "DeepState's Pohorilyi: the 108th TDF brigade's sector near Huliaipole (problems reported)."),
  ("nv0923-33", "ua-33ombr", "Huliaipole", None, None, "2026-09-23", "ukraine_milblogger", "NV0923", "D", None,
   "DeepState's Pohorilyi mentions the 33rd brigade near Huliaipole."),
  ("isw1112-7", "ua-7rrc", "Huliaipole", None, None, "2026-11-12", "ukraine_official", "ISW1112", "C", None,
   "ISW: the Ukrainian 7th Corps reported striking a Russian drone launch site in occupied Huliaipole."),
  ("isw1203-7", "ua-7rrc", None, None, "huliaipole", "2026-12-03", "ukraine_official", "ISW1203", "C", None,
   "ISW: 7th Rapid Reaction Corps spokesperson Col. Volodymyr Polevyi on Russian losses in a recent mechanized assault in the Hulyaipole direction."),
  ("riam1206-7", "ua-7rrc", None, None, "huliaipole", "2026-12-06", "ukraine_official", "RIAM1206", "C", None,
   "Zaporizhzhia city awards troops of ten brigades and regiments that hold the Huliaipole direction under the command of the 7th Air Assault Corps (units not named)."),
  ("tv24-5", "ua-5oshbr", None, None, "huliaipole", "2026-12-08", "ukraine_official", "TV24_1208", "C", "ua-7rrc",
   "7th Corps: two kamikaze ground robots of the 5th Assault Brigade struck a Russian dugout on the Huliaipole direction."),
  ("tv24-154", "ua-154ombr", None, None, "huliaipole", "2026-12-08", "ukraine_official", "TV24_1208", "C", "ua-7rrc",
   "7th Corps: drone operators of the 154th Mechanized Brigade provided overhead video of the same operation."),
  ("vd1117-31", "ua-31ombr", "Zalyvne", None, None, "2026-11-17", "russia_official", "VD1117", "C", None,
   "Russian MoD claim: the Ukrainian 31st Mechanized Brigade defended Zalivnoye and lost more than a platoon (Russian loss claims, unverified)."),
  ("vd1117-82", "ua-82odshbr", "Tersianka", "Zalyvne", None, "2026-11-17", "russia_milblogger", "VD1117", "D", None,
   "War correspondent Aleksandr Kots (cited by Voennoe Delo): the Ukrainian 82nd Air Assault Brigade faced Russian forces near Tersianka."),
]

KEYS = ("id", "unit", "place", "near", "direction", "date", "group", "source", "grade", "claimed_parent", "note")
SIGHTINGS = [dict(zip(KEYS, r)) for r in S]
