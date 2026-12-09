"""One-time seed for weapons/weapons.json (Daily War Update weapons library).
After seeding, weapons.json is the source of truth: edit it directly, then run
validate_weapons.py and build_weapons.py. Re-running this script overwrites weapons.json
(use --force), so don't do that after hand edits."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
WU = os.path.abspath(os.path.join(HERE, '..', '..'))
ACC = '2026-12-09'   # date we accessed / checked the source

# ---- source registry: key -> (name, url, date, claimant_group, claimant)
S = {
 'csis_shahed': ('CSIS Missile Threat: Shahed-131 and -136', 'https://missilethreat.csis.org/missile/shahed-131-and-136/', '2026-06-02', 'independent', 'CSIS Missile Defense Project'),
 'csis_238': ('CSIS Missile Threat: Shahed-238', 'https://missilethreat.csis.org/missile/shahed-238/', '2026-06-02', 'independent', 'CSIS Missile Defense Project'),
 'csis_iskander': ('CSIS Missile Threat: Iskander (SS-26)', 'https://missilethreat.csis.org/missile/ss-26-2/', '2024-04-23', 'independent', 'CSIS Missile Defense Project'),
 'csis_9m729': ('CSIS Missile Threat: 9M729 (SSC-8)', 'https://missilethreat.csis.org/missile/ssc-8-novator-9m729/', '2024-04-23', 'independent', 'CSIS Missile Defense Project'),
 'csis_kh101': ('CSIS Missile Threat: Kh-101 / Kh-102', 'https://missilethreat.csis.org/missile/kh-101-kh-102/', '2024-04-23', 'independent', 'CSIS Missile Defense Project'),
 'csis_kalibr': ('CSIS Missile Threat: Kalibr (SS-N-30A)', 'https://missilethreat.csis.org/missile/ss-n-30a/', '2024-04-23', 'independent', 'CSIS Missile Defense Project'),
 'csis_kinzhal': ('CSIS Missile Threat: Kh-47M2 Kinzhal', 'https://missilethreat.csis.org/missile/kinzhal/', '2024-04-23', 'independent', 'CSIS Missile Defense Project'),
 'csis_oreshnik': ('CSIS Missile Threat: Oreshnik', 'https://missilethreat.csis.org/missile/oreshnik/', '2026-01-12', 'independent', 'CSIS Missile Defense Project'),
 'csis_s400': ('CSIS Missile Threat: S-400 Triumf', 'https://missilethreat.csis.org/defsys/s-400-triumf/', '2021-07-06', 'independent', 'CSIS Missile Defense Project'),
 'csis_atacms': ('CSIS Missile Threat: ATACMS', 'https://missilethreat.csis.org/missile/atacms/', '2024-04-23', 'independent', 'CSIS Missile Defense Project'),
 'csis_emad': ('CSIS Missile Threat: Ghadr-1 / Emad', 'https://missilethreat.csis.org/missile/emad/', '2024-04-23', 'independent', 'CSIS Missile Defense Project'),
 'csis_irondome': ('CSIS Missile Threat: Iron Dome', 'https://missilethreat.csis.org/defsys/iron-dome/', '2021-07-13', 'independent', 'CSIS Missile Defense Project'),
 'csis_sling': ("CSIS Missile Threat: David's Sling", 'https://missilethreat.csis.org/defsys/davids-sling/', '2021-07-13', 'independent', 'CSIS Missile Defense Project'),
 'csis_arrow2': ('CSIS Missile Threat: Arrow 2', 'https://missilethreat.csis.org/defsys/arrow-2/', '2021-07-23', 'independent', 'CSIS Missile Defense Project'),
 'csis_arrow3': ('CSIS Missile Threat: Arrow 3', 'https://missilethreat.csis.org/defsys/arrow-3/', '2026-10-13', 'independent', 'CSIS Missile Defense Project'),
 'csis_thaad': ('CSIS Missile Threat: THAAD', 'https://missilethreat.csis.org/system/thaad/', ACC, 'independent', 'CSIS Missile Defense Project'),
 'csis_sampt': ('CSIS Missile Threat: SAMP/T', 'https://missilethreat.csis.org/defsys/samp-t/', '2021-07-15', 'independent', 'CSIS Missile Defense Project'),
 'gur_geran4': ('Defence Intelligence of Ukraine, War&Sanctions: Geran-4 UAV (October 2026)', 'https://war-sanctions.gur.gov.ua/en/page-geran-4-2', ACC, 'ukraine_official', 'Defence Intelligence of Ukraine (HUR)'),
 'gur_geran5': ('Defence Intelligence of Ukraine, War&Sanctions: Geran-5 K5-K', 'https://war-sanctions.gur.gov.ua/en/page-geran-5-k5k', ACC, 'ukraine_official', 'Defence Intelligence of Ukraine (HUR)'),
 'gur_gerbera': ('Defence Intelligence of Ukraine, War&Sanctions: Gerbera-2 UAV', 'https://war-sanctions.gur.gov.ua/en/page-gerbera-2', ACC, 'ukraine_official', 'Defence Intelligence of Ukraine (HUR)'),
 'gur_iskk': ('Defence Intelligence of Ukraine, War&Sanctions: 9M727 (Iskander-K)', 'https://war-sanctions.gur.gov.ua/en/page-iskander-k', ACC, 'ukraine_official', 'Defence Intelligence of Ukraine (HUR)'),
 'gur_lancet': ('Defence Intelligence of Ukraine, War&Sanctions: Lancet (Izdeliye-51)', 'https://war-sanctions.gur.gov.ua/en/page-lancet', ACC, 'ukraine_official', 'Defence Intelligence of Ukraine (HUR)'),
 'gur_geran3': ('Defence Intelligence of Ukraine, War&Sanctions: Geran-3 UAV', 'https://war-sanctions.gur.gov.ua/en/page-geran-3', ACC, 'ukraine_official', 'Defence Intelligence of Ukraine (HUR)'),
 'gur_molniya': ('Defence Intelligence of Ukraine, War&Sanctions: Molniya', 'https://war-sanctions.gur.gov.ua/en/page-molniya', ACC, 'ukraine_official', 'Defence Intelligence of Ukraine (HUR)'),
 'gur_umpk': ('Defence Intelligence of Ukraine, War&Sanctions: FAB-500T with UMPK-PD', 'https://war-sanctions.gur.gov.ua/en/page-umpk-pd', ACC, 'ukraine_official', 'Defence Intelligence of Ukraine (HUR)'),
 'ki_shahed90': ('Kyiv Independent: Shahed drones more dangerous after modifications (HUR)', 'https://kyivindependent.com/russian-shahed-drones-more-dangerous-after-modifications-military-intelligence-reports/', '2025-01-30', 'ukraine_official', 'Defence Intelligence of Ukraine (HUR), via Kyiv Independent'),
 'kremlin_2018': ('Kremlin: Presidential Address to the Federal Assembly, 1 Mar 2018', 'http://en.kremlin.ru/events/president/news/56957', '2018-03-01', 'russia_official', 'President Putin'),
 'kremlin_zircon': ('Kremlin: Frigate Admiral Gorshkov started combat duty, 4 Jan 2023', 'http://en.kremlin.ru/events/president/news/70325', '2023-01-04', 'russia_official', 'Defence Minister Shoigu'),
 'kremlin_oreshnik': ('Kremlin: Statement by the President, 21 Nov 2024', 'http://en.kremlin.ru/events/president/news/75614', '2024-11-21', 'russia_official', 'President Putin'),
 'roe_s400': ('Rosoboronexport: S-400 Triumph', 'https://www.roe.ru/production/protivovozdushnaya-oborona/zenitnye-raketnye-kompleksy-i-ustanovki/zenitnye-raketnye-sistemy-dalnego-deystviya/s-400/', ACC, 'russia_official', 'Rosoboronexport (state arms exporter)'),
 'zala_lancet': ('ZALA Aero (Kalashnikov): ZALA Lancet presented', 'https://zala-aero.com/en/news/kalashnikov-presented-vysokotochnyj-udarnyj-bespilotnyj-kompleks-zala-lancet/', ACC, 'russia_official', 'ZALA Aero / Kalashnikov (Rostec, manufacturer)'),
 'ki_kh32': ('Kyiv Independent: Russia steps up attacks with Kh-32 missiles', 'https://kyivindependent.com/ukraine-intercepts-nine-kh-32-missiles-what-do-we-know-about-them/', ACC, 'independent', 'Kyiv Independent (citing Ukrainian Air Force and analysts)'),
 'ki_kh69': ('Kyiv Independent: ISW says Russia deploying new Kh-69 cruise missile', 'https://kyivindependent.com/isw-russia-deploying-new-kh-69-cruise-missile-in-escalating-attacks-on-ukraine/', '2024-04-12', 'independent', 'ISW, via Kyiv Independent'),
 'censor_kab': ('Censor.NET: Ihnat on countering KAB glide bombs', 'https://censor.net/en/news/3451884/f16_will_be_best_way_to_counter_russian_guided_bombs_air_force', '2023-11-01', 'ukraine_official', 'Ukrainian Air Force spokesman Yurii Ihnat'),
 'lm_himars': ('Lockheed Martin: HIMARS', 'https://www.lockheedmartin.com/en-us/products/himars.html', ACC, 'western_official', 'Lockheed Martin (manufacturer)'),
 'lm_atacms': ('Lockheed Martin: ATACMS', 'https://www.lockheedmartin.com/en-us/products/army-tactical-missile-system.html', ACC, 'western_official', 'Lockheed Martin (manufacturer)'),
 'lm_pac3': ('Lockheed Martin: PAC-3 MSE fast facts', 'https://www.lockheedmartin.com/content/dam/lockheed-martin/mfc/documents/business-area-landing/26-01176-IAMD-PAC-3-MSE-Fast-Facts.pdf', ACC, 'western_official', 'Lockheed Martin (manufacturer)'),
 'diehl_irist': ('Diehl Defence: IRIS-T SLM', 'https://new.diehl.com/defence/en/products/air-defence-systems/iris-t-slm', ACC, 'western_official', 'Diehl Defence (manufacturer)'),
 'kongsberg_amraam': ('Kongsberg: Raytheon family of missiles for NASAMS', 'https://www.kongsberg.com/what-we-do/defence-and-security/integrated-air-and-missile-defence/raytheon-missiles/', ACC, 'western_official', 'Kongsberg (manufacturer)'),
 'mbda_sampt': ('MBDA: ASTER SAMP/T NG datasheet', 'https://www.mbda-systems.com/sites/mbda/files/2024-08/2023%20ASTER%20SAMPT%20NG%20datasheet_0.pdf', '2024-08-01', 'western_official', 'MBDA (manufacturer)'),
 'mbda_storm': ('MBDA: Storm Shadow data sheet (2016)', 'https://sldinfo.com/wp-content/uploads/2016/09/Storm-Shadow-Data-Sheet_Layout-1-1.pdf', '2016-09-01', 'western_official', 'MBDA (manufacturer)'),
 'mesko_piorun': ('MESKO: PIORUN MANPADS', 'https://www.mesko.com.pl/en/product/piorun-manpads', ACC, 'western_official', 'MESKO (Polish state-owned manufacturer)'),
 'usaf_f16': ('U.S. Air Force fact sheet: F-16 Fighting Falcon', 'https://www.af.mil/About-Us/Fact-Sheets/Display/Article/104505/f-16-fighting-falcon/', ACC, 'western_official', 'U.S. Air Force'),
 'rafael_dome': ('Rafael: Iron Dome', 'https://www.rafael.co.il/system/iron-dome/', ACC, 'israel_official', 'Rafael (Israeli state-owned manufacturer)'),
 'rafael_sling': ("Rafael: David's Sling", 'https://www.rafael.co.il/system/medium-long-range-defense-davids-sling/', ACC, 'israel_official', 'Rafael (Israeli state-owned manufacturer)'),
 'firepoint_fp5': ('Fire Point: UAV system FP-5 Flamingo', 'https://firepoint.technology/en/uav-system-fp-5flamingo/', ACC, 'ukraine_official', 'Fire Point (Ukrainian manufacturer)'),
 'janes_fp5': ("Janes: Eurosatory 2026, Fire Point's FP-1, FP-2, FP-5", 'https://www.janes.com/defence-intelligence-insights/defence-news/defence/eurosatory-2026-fire-points-fp-1-fp-2-fp-5-uavs-used-in-near-daily-strikes-on-russia', '2026-06-19', 'ukraine_official', 'Fire Point specification documents, via Janes'),
 'gs_fp5': ('GlobalSecurity.org: FP-5 Flamingo', 'https://www.globalsecurity.org/military/world/ukraine/fp-5-flamingo.htm', ACC, 'independent', 'GlobalSecurity.org'),
 'mil_neptune': ('Militarnyi: "Long Neptune" has reached range of 1000 km', 'https://militarnyi.com/en/news/long-neptune-has-reached-range-of-1000-km/', '2025-03-15', 'ukraine_official', 'President Zelensky, via Militarnyi'),
 'dw_liutyi': ('Drone Warfare: An-196 Liutyi research note', 'https://drone-warfare.com/research/an-196-liutyi/', ACC, 'independent', 'Drone Warfare (analyst site, citing Ukroboronprom)'),
 'def_sting': ("The Defender: Wild Hornets' Sting interceptor hits 315 km/h", 'https://thedefender.media/en/2025/08/dyki-shershni-showcased-sting-315-km-god/', '2025-08-01', 'ukraine_milblogger', 'Wild Hornets (volunteer developer), via The Defender'),
 'mil_magura': ('Militarnyi: MAGURA V5 marine drone developed in Ukraine', 'https://militarnyi.com/en/news/magura-v5-marine-drone-developed-in-ukraine/', '2023-09-01', 'ukraine_official', 'Developer specifications (Ukraine), via Militarnyi'),
 'janes_seababy': ('Janes: Ukraine unveils new generation of Sea Baby USVs', 'https://www.janes.com/defence-intelligence-insights/defence-news/sea/ukraine-unveils-new-generation-of-sea-baby-usvs', '2025-10-30', 'ukraine_official', 'Security Service of Ukraine (SBU), via Janes'),
 'mod_fibre': ('Ukraine MoD: fibre-optic drones Khyzhak REBOFF', 'https://mod.gov.ua/en/news/resistant-to-enemy-ew-ukrainian-fiber-optic-controlled-drones-khyzhak-reboff', ACC, 'ukraine_official', 'Ministry of Defence of Ukraine'),
 'www1_fibre': ('WWW1.ru: fibre-optic drone "Knyaz Vandal" versions up to 42 km', 'https://www1.ru/en/news/2026/08/15/428247-optovolokonnyi-dron-kniaz-vandal-polucil-versii-s-dalnostiu-do-42-km-lineika-modifikacii-rassiriaetsia.html', '2026-08-15', 'russia_milblogger', 'Russian developer claims, via WWW1.ru'),
 'irna_fattah': ('IRNA: IRGC unveils home-grown hypersonic missile (GlobalSecurity mirror)', 'https://www.globalsecurity.org/wmd/library/news/iran/2023/iran-230606-irna01.htm', '2023-06-06', 'iran_official', 'IRGC / IRNA'),
 'stimson_fattah': ("Stimson Center: Iran's claims of developing a hypersonic missile raise doubts", 'https://www.stimson.org/2023/irans-claims-of-developing-a-hypersonic-missile-raise-doubts/', '2023-06-15', 'independent', 'Robert Czulda, Stimson Center'),
 'xinhua_ks': ('Xinhua: Iran unveils ballistic missile with range of 1,450 km', 'https://english.news.cn/20220209/60b9b27d66254ec38a6ef2bc3f8e5962/c.html', '2022-02-09', 'iran_official', 'IRGC, via Xinhua'),
 'saba_p2': ('Saba: Armed Forces disclosed specifications of "Palestine 2"', 'https://www.saba.ye/en/news3372733.htm', '2024-09-16', 'houthi_official', 'Houthi military media (Saba)'),
 'inn_p2': ("Israel National News: IDF disputes Houthi claims missile was hypersonic", 'https://www.israelnationalnews.com/news/396272', '2024-09-16', 'israel_official', 'Israel Defense Forces, via Israel National News'),
 'alma_p2': ('Alma Center: "Palestine 2" missile launched by the Houthis', 'https://israel-alma.org/palestine-2-missile-launched-by-the-houthis-towards-israel-september-15/', '2024-09-18', 'independent', 'Alma Research and Education Center (Israel)'),
 'sgs_samad': ('Science & Global Security: Flight performance analysis of the Samad attack drones', 'https://scienceandglobalsecurity.org/archive/sgs28voskuijl.pdf', ACC, 'independent', 'M. Voskuijl, Science & Global Security'),
}

def sp(value, unit, src, conf='medium', note=None):
    name, url, date, grp, who = S[src]
    d = {'value': value, 'unit': unit, 'claimant_group': grp, 'claimant': who, 'source_name': name, 'url': url, 'date': date, 'accessed': ACC, 'confidence': conf}
    if note: d['note'] = note
    return d

def W(id, name, family, category, users, origin, first_use, summary, aliases, specs, theaters, countermeasures=None, variants=None, sources_extra=None, image=True, notes=None):
    return dict(id=id, name=name, aliases=aliases, family=family, category=category, users=users, origin=origin,
                first_combat_use=first_use, theaters=theaters, specs=specs, variants=variants or [], countermeasures=countermeasures or [],
                summary=summary, notable_uses=notes or [], images=[] if not image else None, last_updated=ACC)

RU = [{'side': 'russia', 'label': 'Russia'}]
UA = [{'side': 'ukraine', 'label': 'Ukraine'}]
IR = [{'side': 'iran', 'label': 'Iran'}]
HO = [{'side': 'houthis', 'label': 'Houthis (Ansar Allah)'}]
IL = [{'side': 'israel', 'label': 'Israel'}]
US = [{'side': 'us_nato', 'label': 'US / NATO'}]
UKR, ME, EU = 'ukraine', 'middle_east', 'europe'

E = []
# ---------------- Shahed / Geran family
E.append(W('shahed-136', 'Shahed-136 / Geran-2', 'Shahed / Geran one-way attack drones', 'drone',
  RU + IR + HO, 'Iran (Shahed Aviation Industries); licence-built in Russia as Geran-2 (Alabuga, Tatarstan)', '2022 (Ukraine, September 2022)',
  "A delta-wing, piston-engined one-way attack drone designed in Iran and mass-produced in Russia as the Geran-2. Russia launches dozens to hundreds a night against Ukrainian cities and energy sites, often mixed with decoys and missiles. Ukraine's Air Force usually reports them as 'Shahed-type' drones.",
  ['Shahed-136', 'Shahed 136', 'Shahed-type drones', 'Shahed-type drone', 'Shahed-type', 'Shaheds', 'Shahed', 'Geran-2', 'Geran 2', 'Герань-2', 'Шахед', 'Шахеди', 'шахед', 'Shahid-136'],
  {'range': [sp('1,000–2,500', 'km', 'csis_shahed', 'medium'), sp('about 650', 'km', 'ki_shahed90', 'medium', 'HUR: range of the heavier-warhead version, early 2025')],
   'payload': [sp('20–50', 'kg', 'csis_shahed'), sp('90', 'kg', 'ki_shahed90', 'medium', 'HUR: upgraded warhead on newer Geran-2, up from about 50 kg')],
   'speed': [sp('180', 'km/h', 'csis_shahed')],
   'length': [sp('3.3–3.5', 'm', 'csis_shahed')], 'wingspan': [sp('2.5–3', 'm', 'csis_shahed')], 'weight': [sp('200', 'kg', 'csis_shahed')]},
  [UKR, ME], ['Mobile fire groups with machine guns', 'Interceptor drones (e.g. Sting)', 'Electronic warfare / GNSS jamming', 'Short-range air defence (Gepard, IRIS-T, NASAMS)', 'Helicopters and fighter aircraft'],
  [{'name': 'Shahed-131 / Geran-1', 'note': 'smaller predecessor (CSIS)'}, {'name': 'Geran-2 with R-60 or Verba missile', 'note': 'HUR says some Geran-2s carry an air-to-air missile or MANPADS'}, {'name': 'Geran-3 / Shahed-238', 'note': 'jet-powered successor, see its own brief'}]))
E.append(W('shahed-238', 'Shahed-238 / Geran-3 (jet)', 'Shahed / Geran one-way attack drones', 'drone',
  RU + IR, 'Iran (Shahed Aviation Industries); Russian-made as Geran-3', '2025 (Ukraine)',
  "A jet-powered development of the Shahed-136 with a turbojet in place of the piston engine, which makes it much faster and harder for mobile fire groups to catch. Ukrainian officials have described some recent night attacks as made up entirely of jet-powered Shahed-type drones.",
  ['Shahed-238', 'Shahed 238', 'Geran-3', 'Geran 3', 'Герань-3', 'jet-powered Shahed', 'jet Shahed'],
  {'speed': [sp('300–600', 'km/h', 'csis_238')], 'payload': [sp('50–90', 'kg', 'csis_238')], 'weight': [sp('250–370', 'kg', 'csis_238')],
   'length': [sp('3.5', 'm', 'csis_238')], 'wingspan': [sp('3', 'm', 'csis_238')],
   'guidance': [sp('Satellite navigation with SADRA inertial unit and Kometa anti-jam receiver; Telefly JT80 turbojet', '', 'gur_geran3', 'medium', 'HUR component analysis of recovered drones')]},
  [UKR], ['Fighter aircraft and helicopters', 'Interceptor drones (harder because of speed)', 'Surface-to-air missiles'], image=False))
E.append(W('geran-4', 'Geran-4', 'Shahed / Geran one-way attack drones', 'drone', RU, 'Russia', '2026 (Ukraine, per HUR)',
  "A Russian jet-powered strike drone that Ukraine's military intelligence documented in October 2026. HUR lists a heavier 90 kg warhead option and a range of about 770 km.",
  ['Geran-4', 'Geran 4', 'Герань-4'],
  {'range': [sp('770', 'km', 'gur_geran4')], 'payload': [sp('90', 'kg', 'gur_geran4', 'medium', 'warhead types listed: TBBCH-50, ZBBCH-50 + OFBCH-2, TBBCH-90')],
   'speed': [sp('450 max / 320 cruise', 'km/h', 'gur_geran4')], 'length': [sp('3.6', 'm', 'gur_geran4')], 'wingspan': [sp('3.05', 'm', 'gur_geran4')], 'weight': [sp('up to 450', 'kg', 'gur_geran4')]},
  [UKR], ['Fighter aircraft', 'Surface-to-air missiles', 'Interceptor drones'], image=False))
E.append(W('geran-5', 'Geran-5 (K5-K)', 'Shahed / Geran one-way attack drones', 'cruise missile', RU, 'Russia', '2026 (Ukraine)',
  "A jet-powered Russian strike weapon that Ukraine's military intelligence classes as a small cruise missile. Ukrainian prosecutors and Russian milbloggers have both attributed specific strikes in December 2026 to it, and Ukraine's Defence Ministry claimed an AI-guided interceptor drone downed one head-on.",
  ['Geran-5', 'Geran 5', 'Герань-5', 'K5-K'],
  {'range': [sp('1,000', 'km', 'gur_geran5')], 'payload': [sp('90', 'kg', 'gur_geran5', 'medium', 'TBBCH-90 thermobaric warhead')],
   'speed': [sp('more than 450 (cruise)', 'km/h', 'gur_geran5')], 'length': [sp('4', 'm', 'gur_geran5')], 'wingspan': [sp('3', 'm', 'gur_geran5')],
   'guidance': [sp('SADRA inertial navigation, dual-range camera, TRD-200 turbojet', '', 'gur_geran5')]},
  [UKR], ['Fighter aircraft', 'Surface-to-air missiles', 'Interceptor drones'], image=False))
E.append(W('gerbera', 'Gerbera (decoy drone)', 'Shahed / Geran one-way attack drones', 'drone', RU, 'Russia', '2024 (Ukraine)',
  "A cheap foam-and-plywood drone shaped like a Shahed. Russia launches it mainly as a decoy to saturate Ukrainian air defences and reveal their positions; some carry a small warhead or a camera.",
  ['Gerbera', 'Gerberas', 'Gerbera-2', 'Гербера', 'decoy drones', 'decoy drone'],
  {'range': [sp('1,200', 'km', 'gur_gerbera', 'medium', 'Gerbera-2')], 'payload': [sp('up to 25', 'kg', 'gur_gerbera', 'medium', 'OFZBCH-10 warhead on armed versions')],
   'speed': [sp('up to 200 max / 180 cruise', 'km/h', 'gur_gerbera')], 'length': [sp('2.6', 'm', 'gur_gerbera')], 'wingspan': [sp('3', 'm', 'gur_gerbera')]},
  [UKR, EU], ['Machine guns and mobile fire groups', 'Electronic warfare', 'Interceptor drones'],
  [{'name': 'Parodiya / other decoys', 'note': 'other decoy types are reported but not covered here'}]))
E.append(W('lancet', 'Lancet (ZALA Lancet / Izdeliye-51)', 'Loitering munitions', 'drone', RU, 'Russia (ZALA Aero, Kalashnikov Group, Rostec)', '2020 (Syria); 2022 (Ukraine)',
  "A small electric loitering munition used by Russian forces to hunt artillery, air-defence systems and vehicles close behind the front line. The maker and Ukrainian intelligence give different warhead weights.",
  ['Lancet', 'Lancets', 'ZALA Lancet', 'Izdeliye-51', 'Ланцет'],
  {'range': [sp('up to 40', 'km', 'zala_lancet', 'medium', 'manufacturer: radius of up to 40 km')],
   'weight': [sp('12 (max take-off)', 'kg', 'zala_lancet')],
   'payload': [sp('5', 'kg', 'gur_lancet', 'medium', 'HUR: warhead weight')], 'speed': [sp('80', 'km/h', 'gur_lancet', 'low', 'HUR figure; likely cruise speed')],
   'guidance': [sp('Coordinate, optoelectronic and combined; TV link for terminal control', '', 'zala_lancet')]},
  [UKR], ['Electronic warfare', 'Nets and cages over vehicles', 'Decoys']))
E.append(W('molniya', 'Molniya', 'FPV and short-range strike drones', 'drone', RU, 'Russia', '2025 (Ukraine)',
  "A cheap, fixed-wing Russian strike drone flown like an FPV, used to hit targets tens of kilometres behind the front. Ukraine's military intelligence has catalogued its parts. Specifications vary between versions and have not been officially published.",
  ['Molniya', 'Molniya-2', 'Молния', 'Блискавка'],
  {'guidance': [sp('Operator-flown (FPV-style); components catalogued from recovered drones', '', 'gur_molniya', 'medium')]},
  [UKR], ['Electronic warfare', 'Interceptor drones', 'Small-arms fire'], image=False))
E.append(W('fpv-fibre-optic', 'Fibre-optic FPV drones', 'FPV and short-range strike drones', 'drone', RU + UA, 'Russia and Ukraine (many makers)', '2024 (Ukraine; Kursk Oblast)',
  "First-person-view attack drones that trail a thin optical fibre instead of using a radio link, so jamming can't cut them off. Both sides now use them; the length of the fibre spool sets the range.",
  ['fibre-optic FPV', 'fiber-optic FPV', 'fibre-optic drones', 'fiber-optic drones', 'fibre-optic drone', 'fiber-optic drone', 'FPV drones', 'FPV drone', 'FPV', 'оптоволоконный дрон'],
  {'range': [sp('up to 42', 'km', 'www1_fibre', 'low', 'Russian developer claim for longest Knyaz Vandal version'), sp('tens of km (spool length)', '', 'mod_fibre', 'medium', 'Ukrainian MoD on Khyzhak REBOFF fibre-optic drones')],
   'guidance': [sp('Wire-guided by optical fibre; immune to radio jamming', '', 'mod_fibre')]},
  [UKR], ['Shotguns and small arms', 'Nets over roads', 'Hitting the operator or the fibre']))
# ---------------- Russian missiles
E.append(W('iskander-m', 'Iskander-M (9M723)', 'Iskander', 'ballistic missile', RU, 'Russia (KBM)', '2008 (Georgia, reported); 2022 (Ukraine)',
  "A road-mobile short-range ballistic missile with a manoeuvring flight path. Russia fires it at Ukrainian cities, airfields and air-defence sites; Ukraine reports some North Korean-made KN-23 missiles alongside it. The S-400's 48N6 missile is sometimes counted with it in Ukrainian Air Force reports.",
  ['Iskander-M', 'Iskander M', '9M723', 'Iskander', 'Iskanders', 'Искандер-М', 'Іскандер-М', 'Iskander missiles'],
  {'range': [sp('400–500', 'km', 'csis_iskander')], 'payload': [sp('480–700', 'kg', 'csis_iskander')], 'length': [sp('7.3', 'm', 'csis_iskander')],
   'weight': [sp('3,800–4,020', 'kg', 'csis_iskander')], 'launch_platform': [sp('9P78-1 road-mobile launcher (two missiles)', '', 'csis_iskander', 'high')]},
  [UKR], ['Patriot PAC-3', 'SAMP/T', 'Decoys and dispersal of targets']))
E.append(W('iskander-k', 'Iskander-K (9M727 / 9M728 cruise missile)', 'Iskander', 'cruise missile', RU, 'Russia (Novator)', '2022 (Ukraine)',
  "The cruise-missile option for the Iskander launcher. It flies low and slow compared with the ballistic Iskander-M. The related, longer 9M729 caused the collapse of the INF Treaty.",
  ['Iskander-K', 'Iskander K', '9M727', '9M728', 'Искандер-К', 'Іскандер-К'],
  {'range': [sp('500', 'km', 'gur_iskk', 'medium', 'HUR: 9M727'), sp('2,500', 'km', 'csis_9m729', 'low', 'CSIS: the longer 9M729 (SSC-8) variant')],
   'payload': [sp('450', 'kg', 'gur_iskk')], 'speed': [sp('800–900 (cruise)', 'km/h', 'gur_iskk')], 'length': [sp('6.02', 'm', 'gur_iskk')], 'weight': [sp('up to 1,500', 'kg', 'gur_iskk')],
   'guidance': [sp('Inertial plus SN-99 satellite navigation; flies at 50–150 m', '', 'gur_iskk')]},
  [UKR], ['Fighter aircraft', 'Patriot, NASAMS, IRIS-T', 'Mobile fire groups (low altitude)']))
E.append(W('kh-101', 'Kh-101', 'Raduga air-launched cruise missiles', 'cruise missile', RU, 'Russia (MKB Raduga)', '2015 (Syria); 2022 (Ukraine)',
  "Russia's main long-range air-launched cruise missile, fired from Tu-95MS and Tu-160 strategic bombers. In late November 2026 three Kh-101s came down in south-eastern Poland, which led to the NATO debate on shooting down missiles over Ukraine.",
  ['Kh-101', 'Kh 101', 'Х-101', 'Х-101', 'X-101'],
  {'range': [sp('2,500–2,800', 'km', 'csis_kh101')], 'payload': [sp('450', 'kg', 'csis_kh101')], 'length': [sp('7.45', 'm', 'csis_kh101')],
   'launch_platform': [sp('Tu-160, Tu-95MS, Tu-22M3/5', '', 'csis_kh101', 'high')],
   'guidance': [sp('Satellite navigation (SN-99), Otblesk-U opto-electronic guidance; TRDD-50A turbofan', '', S and 'csis_kh101', 'medium')]},
  [UKR, EU], ['Fighter aircraft', 'Patriot, NASAMS, IRIS-T', 'Mobile fire groups']))
E[-1]['specs']['guidance'] = [sp('Satellite navigation (SN-99) and Otblesk-U opto-electronic guidance; TRDD-50A turbofan', '', 'csis_kh101', 'medium', 'components per HUR War&Sanctions page for Kh-101')]
E[-1]['specs']['guidance'][0].update(source_name='Defence Intelligence of Ukraine, War&Sanctions: Kh-101', url='https://war-sanctions.gur.gov.ua/en/page-kh-101', claimant_group='ukraine_official', claimant='Defence Intelligence of Ukraine (HUR)', date=ACC)
E.append(W('kh-22-kh-32', 'Kh-22 / Kh-32', 'Raduga air-launched cruise missiles', 'cruise missile', RU, 'Soviet Union / Russia (MKB Raduga)', '2022 (Ukraine)',
  "A heavy, fast Soviet-era anti-ship missile launched from Tu-22M3 bombers and now used against ground targets; the Kh-32 is the modernised version. Its high, steep dive makes it hard to intercept.",
  ['Kh-22', 'Kh-32', 'Kh-22/32', 'Х-22', 'Х-32'],
  {'range': [sp('up to 1,000', 'km', 'ki_kh32', 'medium', 'Kh-32; reporting citing Ukrainian Air Force and analysts')], 'speed': [sp('about Mach 4', '', 'ki_kh32', 'medium')],
   'launch_platform': [sp('Tu-22M3 bomber', '', 'ki_kh32', 'high')]},
  [UKR], ['Patriot', 'SAMP/T']))
E.append(W('kh-59-kh-69', 'Kh-59 / Kh-69', 'Raduga air-launched cruise missiles', 'cruise missile', RU, 'Russia (MKB Raduga)', '2022 (Ukraine)',
  "Tactical air-launched cruise missiles fired by Su-34 and Su-35 jets. The newer Kh-69 has a longer range than its predecessor.",
  ['Kh-59', 'Kh-59M2', 'Kh-69', 'Х-59', 'Х-69'],
  {'range': [sp('launched from about 400', 'km', 'ki_kh69', 'medium', 'ISW: Kh-69 launches from roughly 400 km from targets')],
   'launch_platform': [sp('Su-34, Su-35', '', 'ki_kh69', 'high')]},
  [UKR], ['Patriot, NASAMS, IRIS-T', 'Fighter aircraft']))
E.append(W('kalibr', 'Kalibr (3M-14)', 'Kalibr', 'cruise missile', RU, 'Russia (Novator)', '2015 (Syria); 2022 (Ukraine)',
  "A sea-launched land-attack cruise missile fired from Black Sea Fleet ships and submarines and from the Caspian Sea.",
  ['Kalibr', 'Kalibrs', '3M-14', 'Калибр', 'Калібр'],
  {'range': [sp('1,500–2,500', 'km', 'csis_kalibr')], 'payload': [sp('450', 'kg', 'csis_kalibr')], 'length': [sp('6.2', 'm', 'csis_kalibr')],
   'launch_platform': [sp('Surface ships and submarines', '', 'csis_kalibr', 'high')]},
  [UKR], ['Fighter aircraft', 'Patriot, NASAMS, IRIS-T', 'Strikes on launch ships']))
E.append(W('kinzhal', 'Kh-47M2 Kinzhal', 'Air-launched ballistic missiles', 'ballistic missile', RU, 'Russia', '2022 (Ukraine, March 2022)',
  "An air-launched ballistic missile carried by modified MiG-31K jets and described by Russia as hypersonic. Russia says it can't be intercepted; Ukraine says Patriot batteries have shot it down since May 2023.",
  ['Kinzhal', 'Kh-47M2', 'Кинжал', 'Кинджал'],
  {'range': [sp('over 2,000', 'km', 'kremlin_2018', 'low', 'Putin, March 2018'), sp('1,500–2,000', 'km', 'csis_kinzhal')],
   'speed': [sp('Mach 10 ("10 times faster than the speed of sound")', '', 'kremlin_2018', 'low'), sp('accelerates to Mach 4, may reach Mach 10', '', 'csis_kinzhal')],
   'payload': [sp('480', 'kg', 'csis_kinzhal')], 'length': [sp('8.0', 'm', 'csis_kinzhal')],
   'launch_platform': [sp('Modified MiG-31 (MiG-31K)', '', 'csis_kinzhal', 'high')]},
  [UKR], ['Patriot PAC-3 (claimed intercepts)', 'Tracking MiG-31K take-offs for warnings']))
E.append(W('zircon', '3M22 Zircon (Tsirkon)', 'Hypersonic cruise missiles', 'cruise missile', RU, 'Russia (NPO Mashinostroyeniya)', '2024 (Ukraine, February 2024 per Ukrainian officials)',
  "A ship- and ground-launched missile Russia calls hypersonic. Ukraine's Air Force has listed it among ballistic and cruise missiles fired in combined attacks, including the attack into December 9, 2026.",
  ['Zircon', 'Tsirkon', '3M22', 'Циркон'],
  {'range': [sp('over 1,000', 'km', 'kremlin_zircon', 'low')], 'speed': [sp('exceeds Mach 9', '', 'kremlin_zircon', 'low')],
   'launch_platform': [sp('Frigates such as Admiral Gorshkov; coastal launchers', '', 'kremlin_zircon', 'medium')]},
  [UKR], ['Patriot (Ukrainian claims)'], image=True))
E.append(W('oreshnik', 'Oreshnik', 'Intermediate-range ballistic missiles', 'ballistic missile', RU, 'Russia', '2024 (Ukraine, Dnipro, 21 Nov 2024)',
  "An intermediate-range ballistic missile with multiple warheads that Russia first fired at Dnipro in November 2024. Analysts link it to the RS-26 Rubezh design.",
  ['Oreshnik', 'Орешник', 'Орєшнік'],
  {'speed': [sp('Mach 10 (2.5–3 km/s)', '', 'kremlin_oreshnik', 'low')], 'range': [sp('3,500–5,470', 'km', 'csis_oreshnik', 'medium')],
   'payload': [sp('single warhead or MIRV', '', 'csis_oreshnik')]},
  [UKR, EU], ['No interceptor publicly credited'], image=False))
E.append(W('kab-umpk', 'KAB / UMPK glide bombs', 'Guided and glide bombs', 'glide bomb', RU, 'Russia (Tactical Missiles Corporation and others)', '2023 (Ukraine)',
  "Unguided Soviet-era FAB bombs fitted with a UMPK kit of pop-out wings and satellite guidance, released from Su-34 and Su-35 jets outside the range of most Ukrainian air defences. They are among Russia's most-used weapons against front-line towns.",
  ['glide bombs', 'glide bomb', 'guided aerial bombs', 'guided bombs', 'KAB', 'KABs', 'UMPK', 'FAB-500', 'FAB-1500', 'FAB-3000', 'КАБ', 'УМПК'],
  {'range': [sp('up to about 70', 'km', 'censor_kab', 'medium')],
   'guidance': [sp('Kometa jam-resistant satellite navigation plus inertial unit', '', 'gur_umpk', 'medium', 'UMPK-PD extended-range kit')],
   'launch_platform': [sp('Su-34, Su-35', '', 'censor_kab', 'high')]},
  [UKR], ['F-16 and other fighters to push carriers back', 'Long-range strikes on airfields', 'Patriot against carrier aircraft']))
E.append(W('s-400', 'S-400 Triumf', 'S-300 / S-400', 'air defense', RU, 'Russia (Almaz-Antey)', '2022 (Ukraine)',
  "Russia's main long-range air-defence system. Its missiles are also fired at ground targets in Ukraine, which Ukraine's Air Force lists with Iskander ballistic missiles.",
  ['S-400', 'S 400', 'С-400', 'Triumf', 'Triumph'],
  {'range': [sp('250–400 (60 ABM)', 'km', 'csis_s400'), sp('380 aerodynamic / 60 ballistic', 'km', 'roe_s400', 'medium', 'state exporter')],
   'payload': [sp('143 kg HE-fragmentation (48N6)', '', 'csis_s400')]},
  [UKR], ['Long-range drones and ATACMS strikes', 'Anti-radiation missiles']))
E.append(W('mig-31k', 'MiG-31K (Kinzhal carrier)', 'Combat aircraft', 'aircraft', RU, 'Soviet Union / Russia (Mikoyan)', '2022 (Ukraine, as Kinzhal carrier)',
  "A modified MiG-31 interceptor that carries the Kinzhal missile. Its take-offs from Russian or Belarusian airfields trigger nationwide air-raid alerts in Ukraine.",
  ['MiG-31K', 'MiG-31', 'МиГ-31'],
  {'launch_platform': [sp('Carries one Kh-47M2 Kinzhal', '', 'csis_kinzhal', 'high')]},
  [UKR], ['Strikes on airfields']))
# ---------------- Ukraine / Western systems
E.append(W('patriot', 'Patriot (PAC-2 / PAC-3 MSE)', 'Long-range air defence', 'air defense', UA + US + IL, 'United States (Raytheon system; Lockheed Martin PAC-3 MSE)', '1991 (Gulf War); 2023 (Ukraine)',
  "The US-made long-range air- and missile-defence system that is Ukraine's main defence against ballistic missiles. Supplies of PAC-3 interceptors are a recurring issue in the reports; Sweden's first Patriot mission abroad now protects NATO's Rzeszów hub in Poland.",
  ['Patriot', 'Patriots', 'PAC-3', 'PAC-3 MSE', 'PAC-2', 'MIM-104'],
  {'guidance': [sp('Hit-to-kill; two-pulse solid rocket motor increases altitude and range (no figures published)', '', 'lm_pac3', 'medium')]},
  [UKR, EU, ME], [], notes=[]))
E.append(W('iris-t-slm', 'IRIS-T SLM', 'Medium-range air defence', 'air defense', UA + [{'side': 'us_nato', 'label': 'Germany and other NATO states'}], 'Germany (Diehl Defence)', '2022 (Ukraine)',
  "A German medium-range air-defence system that Ukraine uses against cruise missiles and drones. Germany said in December 2026 it would rush more missiles to Ukraine from its own stocks.",
  ['IRIS-T', 'IRIS-T SLM', 'IRIS T'],
  {'range': [sp('40', 'km', 'diehl_irist')], 'altitude': [sp('20', 'km', 'diehl_irist')]},
  [UKR, EU], []))
E.append(W('nasams', 'NASAMS', 'Medium-range air defence', 'air defense', UA + US, 'Norway / United States (Kongsberg, RTX)', '2022 (Ukraine)',
  "A Norwegian-American medium-range system that fires AIM-120 AMRAAM missiles from ground launchers. It protects Kyiv and other cities against cruise missiles and drones.",
  ['NASAMS'],
  {'range': [sp('AMRAAM-ER: +50% range, +70% altitude vs AMRAAM C7 (no absolute figures)', '', 'kongsberg_amraam', 'medium')]},
  [UKR], []))
E.append(W('samp-t', 'SAMP/T (incl. SAMP/T NG)', 'Long-range air defence', 'air defense', UA + US, 'France / Italy (Eurosam: MBDA and Thales)', '2023 (Ukraine)',
  "A Franco-Italian long-range air-defence system firing Aster 30 missiles, used by Ukraine against ballistic and cruise missiles. An EU loan in December 2026 covers the new-generation SAMP/T NG.",
  ['SAMP/T', 'SAMP/T NG', 'SAMP-T', 'Aster 30', 'Mamba'],
  {'range': [sp('class 150 (Aster 30 B1NT)', 'km', 'mbda_sampt', 'medium')], 'speed': [sp('up to Mach 4.5 (Aster 30)', '', 'csis_sampt')]},
  [UKR, EU], []))
E.append(W('piorun', 'Piorun', 'Short-range air defence', 'air defense', UA + US, 'Poland (MESKO)', '2022 (Ukraine)',
  "A Polish shoulder-fired anti-aircraft missile (MANPADS) used by Ukraine against helicopters, drones and cruise missiles.",
  ['Piorun', 'Piorun MANPADS'],
  {'range': [sp('0.4–6.5', 'km', 'mesko_piorun')], 'altitude': [sp('0.01–4', 'km', 'mesko_piorun')]},
  [UKR, EU], []))
E.append(W('f-16', 'F-16 Fighting Falcon', 'Combat aircraft', 'aircraft', UA + US, 'United States (General Dynamics / Lockheed Martin)', '1981 (Israel, Operation Opera); 2024 (Ukraine)',
  "A US-designed multi-role fighter donated to Ukraine by European countries. Ukraine uses it mainly to shoot down cruise missiles and drones; President Zelensky has asked partners to use their own aircraft to intercept missiles over western Ukraine.",
  ['F-16', 'F-16s', 'F-16 Fighting Falcon', 'Fighting Falcon'],
  {'speed': [sp('1,500 mph (Mach 2 at altitude)', '', 'usaf_f16', 'high')], 'range': [sp('more than 2,002 (ferry)', 'miles', 'usaf_f16', 'high')]},
  [UKR, ME, EU], []))
E.append(W('storm-shadow', 'Storm Shadow / SCALP-EG', 'Long-range strike missiles', 'cruise missile', UA + US, 'UK / France (MBDA)', '2003 (Iraq); 2023 (Ukraine)',
  "An Anglo-French air-launched stealthy cruise missile, carried by Ukraine's Su-24 bombers, used against headquarters, ships and depots in occupied territory and Russia.",
  ['Storm Shadow', 'Storm Shadows', 'SCALP', 'SCALP-EG'],
  {'range': [sp('in excess of 250', 'km', 'mbda_storm', 'medium', 'export figure')]},
  [UKR], []))
E.append(W('atacms', 'ATACMS', 'Long-range strike missiles', 'ballistic missile', UA + US, 'United States (Lockheed Martin)', '1991 (Gulf War); 2023 (Ukraine)',
  "A US short-range ballistic missile fired from HIMARS and M270 launchers. Russia named ATACMS strikes in November 2024 as the reason for its first Oreshnik launch.",
  ['ATACMS', 'MGM-140'],
  {'range': [sp('300 (max)', 'km', 'lm_atacms', 'high'), sp('165 (Block 1) / 300 (Block 1A)', 'km', 'csis_atacms')], 'payload': [sp('160–560 kg; or 300–950 submunitions', '', 'csis_atacms')],
   'launch_platform': [sp('HIMARS (one missile) or M270 (two)', '', 'lm_himars', 'high')]},
  [UKR], []))
E.append(W('himars', 'HIMARS (M142)', 'Rocket artillery', 'artillery/rocket', UA + US, 'United States (Lockheed Martin)', '2022 (Ukraine)',
  "A US wheeled rocket launcher that fires six GMLRS guided rockets or one ATACMS missile.",
  ['HIMARS', 'M142', 'GMLRS'],
  {'range': [sp('GMLRS beyond 70; ATACMS up to 300', 'km', 'lm_himars', 'high')]},
  [UKR], []))
E.append(W('neptune', 'R-360 Neptune / Long Neptune', 'Neptune', 'cruise missile', UA, 'Ukraine (Luch Design Bureau)', '2022 (Ukraine; cruiser Moskva, April 2022)',
  "A Ukrainian cruise missile developed from the Soviet Kh-35, credited with sinking the cruiser Moskva in 2022. The extended-range 'Long Neptune' is used for land attack inside Russia.",
  ['Neptune', 'Neptunes', 'R-360', 'Long Neptune', 'Нептун'],
  {'range': [sp('1,000 (Long Neptune)', 'km', 'mil_neptune', 'medium')]},
  [UKR], ['Russian air defence (Russia regularly claims Neptune shoot-downs)']))
E.append(W('flamingo', 'FP-5 Flamingo', 'Fire Point long-range weapons', 'cruise missile', UA, 'Ukraine (Fire Point)', '2025 (Ukraine)',
  "A large Ukrainian ground-launched cruise missile with a very heavy warhead, used for strikes deep inside Russia. The maker's own public figures have changed over time.",
  ['Flamingo', 'FP-5', 'Фламінго'],
  {'range': [sp('up to 3,000', 'km', 'firepoint_fp5', 'low', 'manufacturer claim, not independently verified')],
   'payload': [sp('1,200', 'kg', 'firepoint_fp5', 'low', 'current manufacturer page'), sp('nearly 1,150', 'kg', 'janes_fp5', 'low', 'June 2026 spec documents')],
   'speed': [sp('950 max / 850–900 cruise', 'km/h', 'firepoint_fp5', 'low')], 'wingspan': [sp('7', 'm', 'firepoint_fp5'), sp('approx. 6', 'm', 'gs_fp5', 'low')],
   'weight': [sp('6,000 (max take-off)', 'kg', 'firepoint_fp5')]},
  [UKR], ['Russian air defence']))
E.append(W('liutyi', 'An-196 Liutyi', 'Ukrainian long-range strike drones', 'drone', UA, 'Ukraine (Antonov / Ukroboronprom)', '2024 (Russia)',
  "A Ukrainian long-range one-way attack drone used against refineries and military sites in Russia. Published range figures vary widely.",
  ['Liutyi', 'Lyutyi', 'An-196', 'Лютий'],
  {'range': [sp('1,000 (design), later conditionally 1,200; 2,000 in other reporting', 'km', 'dw_liutyi', 'low')], 'payload': [sp('about 75', 'kg', 'dw_liutyi', 'low')]},
  [UKR], ['Russian air defence and electronic warfare']))
E.append(W('sting', 'Sting interceptor drone', 'Interceptor drones', 'drone', UA, 'Ukraine (Wild Hornets)', '2025 (Ukraine)',
  "A cheap Ukrainian FPV-style interceptor drone built to ram Shahed and Gerbera drones. Interceptor drones are now a major part of Ukraine's defence against Shaheds.",
  ['Sting', 'interceptor drones', 'interceptor drone', 'drone interceptors'],
  {'speed': [sp('315', 'km/h', 'def_sting', 'medium', 'developer test flight')]},
  [UKR], []))
E.append(W('magura', 'Magura V5 / V7', 'Ukrainian naval drones', 'naval drone', UA, 'Ukraine (Defence Intelligence of Ukraine / developers)', '2023 (Black Sea)',
  "Ukrainian uncrewed attack boats used by military intelligence against Russian ships in the Black Sea; the V7 version has carried missiles to shoot at aircraft.",
  ['Magura', 'Magura V5', 'Magura V7', 'Магура'],
  {'payload': [sp('320', 'kg', 'mil_magura')], 'speed': [sp('42 (burst)', 'knots', 'mil_magura')], 'range': [sp('about 833 (450 nmi)', 'km', 'mil_magura', 'medium')]},
  [UKR], ['Helicopters and small arms', 'Booms and barriers in harbours'], image=False))
E.append(W('sea-baby', 'Sea Baby', 'Ukrainian naval drones', 'naval drone', UA, 'Ukraine (Security Service of Ukraine, SBU)', '2023 (Black Sea; Crimean Bridge)',
  "The SBU's uncrewed surface vessel, used against Russian warships and the Crimean Bridge. Russia has accused Ukraine of launching naval drones far from the Black Sea, which Ukraine and Albania deny.",
  ['Sea Baby', 'naval drones', 'naval drone', 'sea drones', 'sea drone', 'морський дрон'],
  {'range': [sp('1,500 (new generation; earlier 1,000)', 'km', 'janes_seababy')], 'payload': [sp('up to 2,000 (earlier 850)', 'kg', 'janes_seababy')]},
  [UKR, EU], ['Helicopters and small arms', 'Booms and barriers in harbours']))
E.append(W('grad', 'BM-21 Grad', 'Rocket artillery', 'artillery/rocket', RU + UA, 'Soviet Union', '1969 (Sino-Soviet border clashes)',
  "A Soviet-era 122 mm truck-mounted multiple rocket launcher used by both sides, mentioned in reports of shelling of front-line towns. Ukraine's SBU has also mounted a 10-tube Grad launcher on a Sea Baby naval drone.",
  ['Grad', 'BM-21', 'Град'],
  {'launch_platform': [sp('Truck-mounted 40-tube launcher; 10-tube launcher on Sea Baby naval drone', '', 'janes_seababy', 'medium')]},
  [UKR], ['Counter-battery fire', 'Drones']))
# ---------------- Middle East
E.append(W('fattah', 'Fattah-1', 'Iranian solid-fuel ballistic missiles', 'ballistic missile', IR, 'Iran (IRGC Aerospace Force)', '2024 (Israel, October 2024, per Iran)',
  "An Iranian medium-range ballistic missile that the IRGC calls hypersonic. Analysts say it appears to be a manoeuvring re-entry vehicle rather than a true hypersonic glide vehicle.",
  ['Fattah', 'Fattah-1', 'Fattah-2', 'فتاح'],
  {'range': [sp('1,400', 'km', 'irna_fattah', 'low')], 'speed': [sp('Mach 13–15 before impact', '', 'irna_fattah', 'low'), sp('high terminal speed not exceptional for ballistic missiles; manoeuvre capability unproven', '', 'stimson_fattah', 'medium')]},
  [ME], ['Arrow 3', 'THAAD', 'SM-3']))
E.append(W('kheibar-shekan', 'Kheibar Shekan', 'Iranian solid-fuel ballistic missiles', 'ballistic missile', IR + HO, 'Iran (IRGC)', '2024 (Israel, per Iran)',
  "An Iranian solid-fuel medium-range ballistic missile unveiled in 2022. Israeli analysts say the Houthi 'Palestine-2' appears to be a version of it.",
  ['Kheibar Shekan', 'Khaibar Shekan', 'Kheybar Shekan', 'Khaibar Shekan', 'خیبرشکن'],
  {'range': [sp('1,450', 'km', 'xinhua_ks', 'low', 'IRGC claim at unveiling'), sp('1,450 declared; 500 kg warhead', '', 'alma_p2', 'medium')]},
  [ME], ['Arrow 2/3', 'THAAD', "David's Sling"]))
E.append(W('emad', 'Emad', 'Iranian liquid-fuel ballistic missiles', 'ballistic missile', IR, 'Iran', '2024 (Israel, per reports)',
  "An Iranian liquid-fuel medium-range ballistic missile developed from the Shahab-3 / Ghadr line, with a manoeuvrable re-entry vehicle.",
  ['Emad', 'عماد'],
  {'range': [sp('1,700', 'km', 'csis_emad')], 'payload': [sp('750', 'kg', 'csis_emad')], 'length': [sp('16–16.5', 'm', 'csis_emad')]},
  [ME], ['Arrow 2/3', 'THAAD']))
E.append(W('palestine-2', 'Palestine-2 (Houthi missile)', 'Houthi ballistic missiles', 'ballistic missile', HO, 'Yemen (Houthis); analysts link it to Iran\'s Kheibar Shekan', '2024 (Israel, September 2024)',
  "A ballistic missile the Houthis call hypersonic and have fired at Israel. The IDF disputed the hypersonic claim, and Israeli analysts say it appears to be an Iranian Kheibar Shekan variant.",
  ['Palestine-2', 'Palestine 2', 'Falastin-2', 'فلسطين 2'],
  {'range': [sp('up to 2,150', 'km', 'saba_p2', 'low')], 'speed': [sp('up to Mach 16', '', 'saba_p2', 'low'), sp('did not break the speed of sound at any point (IDF, per report)', '', 'inn_p2', 'medium', 'IDF statement about the 15 Sep 2024 launch')]},
  [ME], ['Arrow 2/3', 'THAAD'], image=False))
E.append(W('samad', 'Samad drones', 'Houthi long-range drones', 'drone', HO, 'Yemen (Houthis); Iranian-linked design', '2018 (Saudi Arabia / UAE)',
  "A family of Houthi long-range one-way attack drones used against Saudi Arabia, the UAE and Israel.",
  ['Samad', 'Samad-3', 'Samad-2', 'صماد'],
  {'range': [sp('median model estimate 1,831–2,101 (Samad-3)', 'km', 'sgs_samad', 'medium')]},
  [ME], ['Saudi and Israeli air defence', 'Fighter aircraft'], image=False))
E.append(W('iron-dome', 'Iron Dome', 'Israeli layered air defence', 'air defense', IL, 'Israel (Rafael; with RTX)', '2011 (Gaza rockets)',
  "Israel's short-range system against rockets, mortars and drones, the lowest layer of its missile defence.",
  ['Iron Dome', 'Tamir'],
  {'range': [sp('4–70', 'km', 'rafael_dome', 'medium'), sp('up to 70', 'km', 'csis_irondome')], 'unit_cost': [sp('about $100 million per battery (2012/13)', 'USD', 'csis_irondome', 'medium')]},
  [ME], []))
E.append(W('davids-sling', "David's Sling", 'Israeli layered air defence', 'air defense', IL, 'Israel / United States (Rafael, RTX)', '2023 (Israel)',
  "Israel's middle-tier system against heavy rockets, cruise missiles and some ballistic missiles, between Iron Dome and Arrow.",
  ["David's Sling", 'Davids Sling', 'Stunner'],
  {'range': [sp('40–300', 'km', 'rafael_sling', 'medium'), sp('40–300; up to Mach 7.5', '', 'csis_sling')]},
  [ME], []))
E.append(W('arrow', 'Arrow 2 / Arrow 3', 'Israeli layered air defence', 'air defense', IL, 'Israel / United States (IAI, Boeing)', '2017 (Arrow 2, Syria); 2023 (Arrow 3, Red Sea)',
  "Israel's upper-tier ballistic-missile defence. Arrow 3 intercepts outside the atmosphere and has been used against Houthi and Iranian ballistic missiles.",
  ['Arrow 3', 'Arrow 2', 'Arrow-3', 'Arrow-2', 'Arrow interceptor'],
  {'range': [sp('Arrow 2: 100 (intercept), altitude 50', 'km', 'csis_arrow2'), sp('Arrow 3: flyout up to 2,400 (estimate)', 'km', 'csis_arrow3', 'medium')], 'speed': [sp('Arrow 2: up to Mach 9', '', 'csis_arrow2')]},
  [ME], []))
E.append(W('thaad', 'THAAD', 'US missile defence', 'air defense', US + IL, 'United States (Lockheed Martin)', '2024 (Israel, US-operated)',
  "A US system that intercepts ballistic missiles in their final phase, inside or just outside the atmosphere. The US has deployed THAAD batteries to Israel.",
  ['THAAD'],
  {'range': [sp('about 200', 'km', 'csis_thaad', 'medium')]},
  [ME], []))

# ---- de-dupe aliases inside entries; drop the image placeholder; set images later from credits
for e in E:
    seen=set(); al=[]
    for a in e['aliases']:
        k=a.lower()
        if k not in seen: seen.add(k); al.append(a)
    e['aliases']=al
    e['_want_image']= e.pop('images') is None
if __name__ == '__main__':
    credits=json.load(open(sys.argv[1]))
    out=[]
    for e in E:
        want=e.pop('_want_image')
        e['images']=[]
        if want and e['id'] in credits:
            c=credits[e['id']]
            e['images']=[{'src': f"img/{e['id']}.webp", 'thumb': f"img/{e['id']}-480.webp", 'width': c['width'], 'height': c['height'],
               'license': c['license'], 'license_url': c['license_url'], 'credit': c['credit'], 'source_url': c['source_url'],
               'caption': c['description'][:200] or e['name'], 'host': 'Wikimedia Commons'}]
        out.append(e)
    doc={'schema_version': 1, 'as_of': ACC, 'title': 'Daily War Update - Weapons & Capabilities library',
         'note': 'Every spec is a reported claim, attributed to its claimant and source. Values from different claimants are kept side by side.',
         'entries': out}
    p=os.path.join(WU,'weapons','weapons.json')
    if os.path.exists(p) and '--force' not in sys.argv: sys.exit('weapons.json exists; use --force')
    json.dump(doc, open(p,'w'), indent=1, ensure_ascii=False)
    print(len(out),'entries ->',p)
