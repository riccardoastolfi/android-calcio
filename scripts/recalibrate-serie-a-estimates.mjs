/**
 * Rebuild the `estimated` block of the bundled Serie A 2026/27 dataset with
 * the `heuristic-v2` method.
 *
 * - Current ability: curated ratings for the notable players of each club
 *   (project estimates, based on public career status at the snapshot) plus a
 *   deterministic club-tier / age / noise formula for the rest of the squad.
 * - Visible attributes: derived from current ability with role emphasis
 *   (mirrors `ROLE_WEIGHTS` in `src/engine/attributes.ts`), age effects and a
 *   clear separation between goalkeeper and outfield attributes.
 * - Hidden potential: age-based bonus over current ability.
 *
 * The script updates the JSON files and the CSV copies so both stay identical.
 *
 * Usage: node scripts/recalibrate-serie-a-estimates.mjs
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DATA_DIR = path.join(ROOT, "src/data/serie-a-2026-27");
const CSV_DIR = path.join(ROOT, "data/serie-a-2026-27");
const METHOD = "heuristic-v2";

/**
 * Curated current ability (1-20) for notable players, keyed by player id
 * suffix (the player id without the `<clubId>-` prefix). Values are project
 * estimates, not official ratings.
 */
const CURATED = {
  inter: {
    "lautaro-martinez": 17,
    "marcus-thuram": 16,
    "nicolo-barella": 16,
    "federico-dimarco": 16,
    "hakan-calhanoglu": 16,
    "alessandro-bastoni": 16,
    "ivan-provedel": 15,
    "josep-martinez": 14,
    "raffaele-di-gennaro": 9,
    "luis-henrique": 14,
    "john-stones": 14,
    "manuel-akanji": 15,
    "yann-aurel-bisseck": 14,
    "djed-spence": 14,
    "curtis-jones": 15,
    "aleksandar-stankovic": 13,
    "benjamin-pavard": 13,
    "carlos-augusto": 14,
    "piotr-zielinski": 13,
    "petar-sucic": 13,
    "andy-diouf": 13,
    "henrikh-mkhitaryan": 12,
    "ange-yoan-bonny": 13,
    "pio-esposito": 14,
  },
  napoli: {
    "scott-mctominay": 16,
    "kevin-de-bruyne": 16,
    "alessandro-buongiorno": 15,
    "sam-beukema": 15,
    "rafa-marin": 13,
    "mathias-olivera": 14,
    "giovanni-di-lorenzo": 15,
    "vanja-milinkovic-savic": 15,
    "alex-meret": 14,
    "nikita-contini": 10,
    "stanislav-lobotka": 15,
    "andre-frank-zambo-anguissa": 16,
    "billy-gilmour": 14,
    "david-neres": 15,
    "noa-lang": 14,
    "matteo-politano": 13,
    "rasmus-hjlund": 14,
    "giovane": 13,
    "benoit-badiashile": 14,
    "amir-rrahmani": 14,
    "costantino-favasuli": 12,
    "antonio-vergara": 12,
    "leonardo-spinazzola": 12,
    "luca-marianucci": 12,
    "alisson-santos": 12,
  },
  juventus: {
    "kenan-yldz": 16,
    bremer: 16,
    "federico-gatti": 15,
    "teun-koopmeiners": 14,
    "douglas-luiz": 14,
    "nico-gonzalez": 14,
    "nick-woltemade": 15,
    "randal-kolo-muani": 15,
    "khephren-thuram": 15,
    "andrea-cambiaso": 15,
    "kamil-grabara": 14,
    "guglielmo-vicario": 14,
    "pierre-kalulu": 14,
    "jhon-lucumi": 13,
    "zeki-celik": 13,
    "daniele-rugani": 12,
    "lloyd-kelly": 12,
    "manuel-locatelli": 13,
    "weston-mckennie": 14,
    "pape-matar-sarr": 12,
    "francisco-conceicao": 14,
    "edon-zhegrova": 13,
    "jeremie-boga": 12,
    "arkadiusz-milik": 12,
    "jeff-ekhator": 13,
    "justin-oboavwoduo": 12,
    "kerim-alajbegovic": 13,
    "augusto-owusu": 11,
    "carlo-pinsoglio": 9,
    neto: 10,
    "juan-cabal": 13,
  },
  milan: {
    "christian-pulisic": 16,
    "mike-maignan": 16,
    "luka-modric": 14,
    "adrien-rabiot": 15,
    "ardon-jashari": 15,
    "koni-de-winter": 15,
    "strahinja-pavlovic": 15,
    "matteo-gabbia": 14,
    "goncalo-ramos": 15,
    "samuel-chukwueze": 14,
    "ruben-loftus-cheek": 14,
    "alexis-saelemaekers": 14,
    "yunus-musah": 13,
    "fikayo-tomori": 14,
    "pervis-estupinan": 15,
    "filippo-terracciano": 12,
    "davide-bartesaghi": 12,
    "lorenzo-torriani": 12,
    "pietro-terracciano": 9,
    "sankhoun-diawara": 12,
    "mario-gila": 14,
    "omari-hutchinson": 13,
    "christian-comotto": 12,
    "francesco-camarda": 11,
    "alphadjo-cisse": 11,
    "diego-moreira": 12,
    "valeri-vladimirov": 11,
  },
  roma: {
    "pierluigi-gollini": 9,
    "mile-svilar": 15,
    "devis-vasquez": 10,
    "evan-ndicka": 14,
    "gianluca-mancini": 14,
    "mario-hermoso": 13,
    "leonardo-balerdi": 14,
    "konstantinos-koulierakis": 13,
    "daniele-ghilardi": 12,
    wesley: 15,
    "emanuele-lulli": 13,
    "devyne-rensch": 12,
    "nahuel-molina": 12,
    "bryan-cristante": 14,
    "marten-de-roon": 13,
    "manu-kone": 14,
    "lorenzo-pellegrini": 14,
    "niccolo-pisilli": 12,
    "alessandro-di-nunzio": 12,
    "donyell-malen": 15,
    "paulo-dybala": 15,
    "matias-soule": 15,
    "santiago-castro": 14,
    "rodrigo-mora": 13,
    "antonio-arena": 11,
    "giorgio-de-marzi": 9,
  },
  atalanta: {
    "marco-carnesecchi": 16,
    "gianluca-scamacca": 15,
    "isak-hien": 15,
    "charles-de-ketelaere": 15,
    ederson: 15,
    "kamaldeen-sulemana": 14,
    "franck-kessie": 14,
    "mario-pasalic": 13,
    "davide-zappacosta": 12,
    "sead-kolasinac": 12,
    "nikola-krstovic": 14,
    "lazar-samardzic": 14,
    "giacomo-raspadori": 14,
    "gianluca-gaetano": 13,
    "thomas-kristensen": 13,
    "odilon-kossounou": 14,
    "giorgio-scalvini": 14,
    "raoul-bellanova": 14,
    "jonathan-rowe": 13,
    "nicola-zalewski": 13,
    "eljif-elmas": 12,
    "marco-sportiello": 9,
    "thomas-pompei": 10,
  },
  lazio: {
    "gustav-isaksen": 15,
    "christos-mandas": 14,
    "mattia-zaccagni": 15,
    "luca-pellegrini": 13,
    "diogo-leite": 14,
    "josip-sutalo": 13,
    "danilo-cataldi": 13,
    "andrea-pinamonti": 13,
    "davide-frattesi": 14,
    "nicolo-rovella": 14,
    "nuno-tavares": 14,
    "kenneth-taylor": 13,
    "tijjani-noslin": 12,
    "matteo-cancellieri": 12,
    "albert-gumundsson": 12,
    "oliver-provstgaard": 12,
    "adam-marusic": 11,
    "manuel-lazzari": 11,
    "danilho-doekhi": 12,
    "romano-floriani-mussolini": 12,
    "ricardo-bordon": 11,
    "filipe-bordon": 10,
    "mohamed-fares": 11,
    "alfonso-pedraza": 11,
    "fisayo-dele-bashiru": 12,
    "federico-serra": 11,
    "reda-belahyane": 10,
    "bruno-galassi": 10,
    "adrian-przyborek": 9,
    "davide-renzetti": 9,
    "edoardo-motta": 8,
    "alessio-furlanetto": 12,
  },
  bologna: {
    "emil-holm": 14,
    "arthur-theate": 14,
    "juan-miranda": 13,
    "oussama-el-azzouzi": 13,
    "roberto-piccoli": 14,
    "torbjrn-heggem": 12,
    "nicolo-casale": 13,
    "nadir-zortea": 12,
    "tommaso-pobega": 13,
    "samuel-mbangula": 13,
    "jay-enem": 12,
    "nicolo-cambiaghi": 12,
    "ukasz-skorupski": 12,
    "eivind-helland": 11,
    "nikola-moro": 12,
    "mikel-amondarain": 11,
    "lewis-ferguson": 13,
    "jens-odgaard": 13,
    "riccardo-orsolini": 14,
    "martin-vitik": 13,
    "artem-dovbyk": 13,
    "federico-bernardeschi": 10,
    "matteo-darmian": 10,
    "lorenzo-de-silvestri": 8,
    "rahim-alhassane": 13,
    "massimo-pessina": 9,
    "ukko-happonen": 9,
    "marco-libra": 9,
  },
  fiorentina: {
    "david-de-gea": 13,
    "oliver-christensen": 13,
    "marco-brescianini": 14,
    "riccardo-sottil": 13,
    dodo: 14,
    beto: 12,
    "radu-dragusin": 12,
    "luca-ranieri": 12,
    "joao-mario": 11,
    "fabiano-parisi": 12,
    "cher-ndour": 12,
    "nicolo-fagioli": 13,
    "pedro-goncalves": 12,
    "wilfried-gnonto": 13,
    "luca-lezzerini": 9,
    "marin-pongracic": 12,
    "alex-jimenez": 11,
    "victor-valdepenas": 11,
    "arthur-atta": 11,
    "christ-inao-oulai": 10,
    "alieu-njie": 10,
    "franco-mastantuono": 13,
    "mateo-pellegrino": 11,
    viery: 10,
  },
  torino: {
    "che-adams": 14,
    "nikola-vlasic": 13,
    "nathan-patterson": 12,
    "ardian-ismajli": 12,
    "eray-comert": 12,
    "ricardo-rodriguez": 11,
    "daniel-braganca": 12,
    "saul-coco": 12,
    "kian-fitz-jim": 11,
    "cesare-casadei": 12,
    "zakaria-aboukhlal": 12,
    "rolando-mandragora": 11,
    "gaetano-oristanio": 11,
    "gvidas-gineitis": 11,
    "emirhan-ilkhan": 11,
    "pietro-pellegri": 11,
    "pietro-comuzzo": 9,
    "sandro-kulenovic": 10,
    "giovanni-simeone": 11,
    "cristiano-biraghi": 9,
    "rafik-belghali": 9,
    "niccolo-fortini": 9,
    "alessio-cacciamani": 8,
    "duvan-zapata": 8,
    "lucas-perri": 13,
    "franco-israel": 11,
    "diego-mascardi": 9,
    "lapo-siviero": 9,
    "manuel-carrascosa": 10,
    "andrea-luongo": 10,
    "zalan-kugyela": 10,
  },
  udinese: {
    "bartosz-mrozek": 12,
    "nicolo-zaniolo": 14,
    "mergim-vojvoda": 12,
    "enzo-ebosse": 12,
    "keinan-davis": 13,
    "hassane-kamara": 11,
    "vakoun-bayo": 12,
    "jakub-piotrowski": 12,
    "oumar-solet": 13,
    "giorgi-chakvetadze": 12,
    "unai-gomez": 12,
    "sandi-lovric": 10,
    "david-alaba": 11,
    "idrissa-gueye": 11,
    "jesper-karlstrom": 10,
    "juan-david-arizala": 10,
    "jurgen-ekkelenkamp": 10,
    "lennon-miller": 11,
    "maduka-okoye": 12,
    "giulio-vinciati": 10,
    "lazar-jovanovic": 10,
    "oier-zarraga": 10,
    "christian-kabasele": 8,
    "alessandro-zanoli": 11,
    "daniele-padelli": 7,
    "nicolo-bertola": 10,
    "james-abankwah": 9,
    "matteo-palma": 9,
  },
  genoa: {
    "leo-stigard": 13,
    "johan-vasquez": 13,
    "stephan-el-shaarawy": 11,
    "kingsley-ehizibue": 11,
    "tommaso-baldanzi": 13,
    "hamed-traore": 13,
    "justin-bijlow": 11,
    "alex-amorim": 11,
    "cody-drameh": 11,
    "milutin-osmajic": 10,
    "alessandro-marcandalli": 11,
    "david-puczka": 10,
    "morten-frendrup": 13,
    "mikael-egill-ellertsson": 11,
    "djibril-sow": 11,
    "mario-mitaj": 12,
    vitinha: 12,
    "junior-messias": 9,
    "stefano-sabelli": 9,
    "lorenzo-colombo": 11,
    "sebastian-otoa": 10,
    "samuel-wiafe": 9,
    "franz-stolz": 10,
    "ethan-meichtry": 9,
    "elias-havel": 9,
    "daniele-sommariva": 9,
    "lorenzo-venturino": 9,
    "joi-nuredini": 8,
  },
  cagliari: {
    "yerry-mina": 13,
    "demi-akarakiri": 10,
    "michel-adopo": 11,
    "alessandro-deiola": 11,
    "mattia-felici": 11,
    "m-bala-nzola": 11,
    "roberto-gagliardini": 11,
    "ivan-sulev": 11,
    "adam-obert": 11,
    "yanis-massolin": 11,
    "elia-caprile": 12,
    "ze-pedro": 11,
    "riyad-idrissi": 11,
    "alessandro-romano": 10,
    "kevin-carlos": 11,
    "alen-sherri": 9,
    "juan-rodriguez": 10,
    "yael-trepy": 10,
    "riccardo-ciervo": 10,
    "boris-radunovic": 9,
    "giuseppe-aurelio": 10,
    "sebastiano-di-paolo": 10,
    "joseph-liteta": 10,
    "alieu-fadera": 10,
    "daniel-maldini": 11,
    "harry-winks": 11,
    "jacopo-fazzini": 10,
    "raphael-kofler": 9,
    "paul-mendy": 9,
    "nicola-grandu": 8,
  },
  como: {
    "nico-paz": 16,
    "moise-kean": 15,
    "martin-baturina": 14,
    "anastasios-douvikas": 14,
    "robert-sanchez": 13,
    "jean-butez": 12,
    "trevoh-chalobah": 14,
    "maxence-caqueret": 14,
    "samuele-ricci": 15,
    "yan-couto": 14,
    "kaiki-bruno": 12,
    "alberto-dossena": 12,
    "marc-oliver-kempf": 11,
    "ivan-smolcic": 12,
    "willy-kambwala": 12,
    "edoardo-goldaniga": 10,
    "jacobo-ramon": 11,
    "alex-valle": 11,
    "maximo-perrone": 12,
    "lucas-da-cunha": 12,
    "luis-milla": 10,
    "assane-diao": 13,
    "jesus-rodriguez": 11,
    "jayden-addai": 10,
    "adrian-lahdo": 10,
    "mattia-liberali": 10,
    "mauro-vigorito": 8,
  },
  parma: {
    "hans-nicolussi-caviglia": 13,
    "emanuele-valeri": 12,
    "el-bilal-toure": 14,
    "simone-ghidotti": 12,
    "abdoulaye-ndiaye": 11,
    "vincent-sierro": 12,
    "lautaro-valenti": 11,
    "ousmane-diallo": 12,
    "adrian-bernabe": 12,
    "pontus-almqvist": 12,
    "enrico-delprato": 11,
    "mandela-keita": 12,
    "nesta-elphege": 11,
    "franco-carboni": 12,
    "christian-ordonez": 12,
    "diego-carlos": 9,
    "mariano-troilo": 11,
    "abdou-konate": 12,
    "alessandro-mazzocchi": 10,
    "david-romero": 11,
    "giovanni-daffara": 10,
    "benjamin-cremaschi": 10,
    "matija-frigan": 9,
    "sascha-britschgi": 9,
    "edoardo-corvi": 10,
    "dominik-drobnic": 9,
    "giovanni-fabbian": 11,
    "thomas-de-martis": 8,
    "simone-lontani": 8,
  },
  lecce: {
    "olaf-gorter": 11,
    "marco-bleve": 11,
    "ali-dembele": 11,
    "kialonda-gaspar": 11,
    "medon-berisha": 11,
    "christian-lupo": 9,
    "omri-gandelman": 12,
    "gaby-jean": 11,
    "antonino-gallo": 12,
    "lassana-coulibaly": 11,
    "wladimiro-falcone": 11,
    "hjalte-lrke": 11,
    "mohamed-kaba": 11,
    "niko-kovac": 11,
    "joel-monteiro": 11,
    "corrie-ndaba": 10,
    "jamil-siebert": 11,
    "amar-fatah": 10,
    "nikola-stulic": 11,
    "youssef-maleh": 11,
    "paco-esteban": 10,
    "divine-onyemachi": 10,
    "alexandru-borbei": 9,
    "marlon-ubani": 9,
    "santiago-pierotti": 11,
    "willem-geubbels": 11,
    "oumar-ngom": 11,
    "sadik-fofana": 10,
    "konan-n-dri": 9,
    "danilo-veiga": 10,
    "ivan-ilic": 10,
    "elijah-scott": 9,
    "plamen-penev": 8,
    "tiago-gabriel": 8,
  },
  sassuolo: {
    "domenico-berardi": 14,
    "fali-cande": 12,
    "duje-caleta-car": 12,
    "nicholas-pierini": 12,
    "daniel-boloca": 12,
    "gabriel-kulla": 11,
    "laurs-skjellerup": 11,
    "ignace-van-der-brempt": 12,
    "jay-idzes": 12,
    "rafael-obrador": 11,
    "simone-cinquegrano": 11,
    "stefano-turati": 12,
    "sebastiano-esposito": 11,
    "josh-doig": 12,
    "sebastian-walukiewicz": 12,
    "cristian-volpato": 12,
    "andrea-ghion": 11,
    "giacomo-satalino": 9,
    "fedde-leysen": 11,
    "benjamin-dominguez": 11,
    "cas-odenthal": 11,
    "kristian-thorstvedt": 12,
    "armand-lauriente": 11,
    "arijanet-muric": 11,
    "darryl-bakola": 11,
    "ibrahim-sulemana": 11,
    "kieron-bowie": 11,
    "edoardo-pieragnolo": 10,
    "vasilije-adzic": 11,
    "nemanja-matic": 8,
    "ismael-kone": 12,
    "luca-lipani": 9,
  },
  frosinone: {
    "tomas-bobcek": 12,
    "giorgio-cittadini": 11,
    "antonio-raimondo": 12,
    "kevin-akpoguma": 11,
    "anouar-el-azzouzi": 11,
    "francesco-gelli": 11,
    "romano-schmid": 11,
    "daniel-birligea": 11,
    "giacomo-calo": 10,
    "giorgi-k-vernadze": 11,
    "anthony-oyono": 10,
    "alessio-zerbin": 11,
    "florian-grillitsch": 11,
    "luis-hasa": 11,
    "aleksa-terzic": 10,
    "gabriele-bracaglia": 10,
    "enzo-tchato": 10,
    "ben-lhassine-kone": 9,
    "wisdom-amey": 9,
    "fares-ghedjemis": 10,
    "lorenzo-palmisani": 9,
    "ilario-monterisi": 10,
    "seydou-fini": 9,
    "patrizio-masini": 10,
    "omar-fayed": 9,
    "gabriele-calvani": 8,
    "matteo-pisseri": 8,
    "matteo-cichella": 8,
    "sebastiano-desplanches": 8,
  },
  monza: {
    "andrea-carboni": 12,
    "valentin-antov": 11,
    "ricardo-mangas": 11,
    "keita-balde": 12,
    "exequiel-zeballos": 11,
    "andrea-colpani": 12,
    "noel-tornqvist": 10,
    "lorenzo-lucchesi": 11,
    "patrick-cutrone": 11,
    "omari-forson": 11,
    "samuele-birindelli": 11,
    "demba-thiam": 10,
    "patrick-ciurria": 11,
    "idrissa-toure": 10,
    "dany-mota": 12,
    "saba-goglichidze": 11,
    "jan-ziokowski": 10,
    "manga-foe-ondoa": 9,
    "gustavo-varela": 11,
    "cyril-ngonge": 11,
    "leonardo-colombo": 9,
    "adam-bakoune": 9,
    "matteo-pessina": 11,
    "aljaz-strajnar": 9,
    "jay-robinson": 9,
    "kevin-martins": 9,
    "mathis-mout": 9,
    "michael-folorunsho": 11,
    "yvan-maye": 9,
    "ebenezer-akinsanmiro": 10,
    "eddy-kouadio": 9,
  },
  venezia: {
    "albion-rrahmani": 12,
    "john-yeboah": 11,
    "toma-basic": 11,
    "lion-lauberbach": 10,
    "matteo-dagasso": 11,
    "lorenzo-berardi": 10,
    "simone-panada": 11,
    "filip-stankovic": 11,
    "ridgeciano-haps": 10,
    "gianluca-busio": 11,
    "andrea-adorante": 10,
    "thierry-correia": 10,
    "armel-bella-kotchap": 11,
    "antoine-hainaut": 10,
    "simon-sohm": 11,
    "richie-sagrado": 10,
    "orir-johann-helgason": 10,
    "alessio-pozzi": 9,
    "alfred-duncan": 9,
    "akor-adams": 11,
    "kike-perez": 11,
    "lorenzo-montipo": 9,
    "matias-moreno": 10,
    "joel-schingtienne": 10,
    "bartol-franjic": 9,
    "lamine-fanne": 9,
    "juan-jesus": 7,
    "rufai-mohammed": 9,
    "marin-sverko": 9,
    "kornel-lisman": 9,
    "pasquale-mazzocchi": 8,
    "toni-fernandez": 9,
    "ale-gomes": 8,
    "matteo-grandi": 7,
    "redouane-halhal": 8,
  },
};

const ATTRIBUTE_KEYS = [
  "finishing",
  "passing",
  "firstTouch",
  "dribbling",
  "crossing",
  "tackling",
  "marking",
  "heading",
  "technique",
  "setPieces",
  "pace",
  "acceleration",
  "stamina",
  "strength",
  "agility",
  "balance",
  "jumping",
  "decisions",
  "concentration",
  "vision",
  "positioning",
  "flair",
  "determination",
  "teamwork",
  "aggression",
  "composure",
  "leadership",
  "reflexes",
  "handling",
  "gkPositioning",
  "rushingOut",
  "oneOnOne",
  "distribution",
];

const GOALKEEPER_ONLY_KEYS = new Set([
  "reflexes",
  "handling",
  "gkPositioning",
  "rushingOut",
  "oneOnOne",
  "distribution",
]);

// Mirrors ROLE_WEIGHTS in src/engine/attributes.ts.
const ROLE_WEIGHTS = {
  GK: { reflexes: 22, handling: 18, gkPositioning: 18, oneOnOne: 10, rushingOut: 8, distribution: 8, composure: 6, concentration: 6, jumping: 4 },
  CB: { marking: 18, tackling: 16, positioning: 15, heading: 10, strength: 10, concentration: 9, jumping: 7, composure: 6, pace: 5, decisions: 4 },
  RB: { tackling: 13, marking: 11, pace: 12, acceleration: 8, stamina: 10, positioning: 8, crossing: 9, teamwork: 6, decisions: 7, dribbling: 5, agility: 5, strength: 6 },
  LB: { tackling: 13, marking: 11, pace: 12, acceleration: 8, stamina: 10, positioning: 8, crossing: 9, teamwork: 6, decisions: 7, dribbling: 5, agility: 5, strength: 6 },
  RWB: { tackling: 11, marking: 8, pace: 13, acceleration: 8, stamina: 13, positioning: 7, crossing: 13, teamwork: 6, decisions: 6, dribbling: 8, agility: 4, strength: 3 },
  LWB: { tackling: 11, marking: 8, pace: 13, acceleration: 8, stamina: 13, positioning: 7, crossing: 13, teamwork: 6, decisions: 6, dribbling: 8, agility: 4, strength: 3 },
  DM: { tackling: 15, positioning: 13, marking: 10, passing: 12, decisions: 10, concentration: 8, stamina: 8, strength: 7, teamwork: 7, composure: 5, vision: 5 },
  CM: { passing: 16, vision: 11, firstTouch: 9, technique: 9, decisions: 9, stamina: 9, teamwork: 8, positioning: 7, dribbling: 6, composure: 6 },
  AM: { vision: 14, passing: 12, technique: 11, firstTouch: 10, flair: 10, dribbling: 9, decisions: 8, finishing: 8, composure: 7, positioning: 6, setPieces: 5 },
  RM: { pace: 12, acceleration: 9, crossing: 12, stamina: 11, dribbling: 10, passing: 9, teamwork: 8, firstTouch: 7, decisions: 6, positioning: 6, tackling: 5, agility: 5 },
  LM: { pace: 12, acceleration: 9, crossing: 12, stamina: 11, dribbling: 10, passing: 9, teamwork: 8, firstTouch: 7, decisions: 6, positioning: 6, tackling: 5, agility: 5 },
  RW: { pace: 14, acceleration: 11, dribbling: 16, crossing: 9, finishing: 10, firstTouch: 8, flair: 8, technique: 6, agility: 7, decisions: 5, composure: 6 },
  LW: { pace: 14, acceleration: 11, dribbling: 16, crossing: 9, finishing: 10, firstTouch: 8, flair: 8, technique: 6, agility: 7, decisions: 5, composure: 6 },
  ST: { finishing: 20, composure: 12, positioning: 12, firstTouch: 9, heading: 9, pace: 9, strength: 8, dribbling: 7, technique: 5, decisions: 5, jumping: 4 },
};

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function ageAtSnapshot(birthDate, referenceDate) {
  if (!birthDate) return 25;
  const [year, month, day] = birthDate.split("-").map(Number);
  if (!year || !month || !day) return 25;
  const reference = new Date(`${referenceDate}T00:00:00Z`);
  let age = reference.getUTCFullYear() - year;
  const refMonth = reference.getUTCMonth() + 1;
  const refDay = reference.getUTCDate();
  if (refMonth < month || (refMonth === month && refDay < day)) age -= 1;
  return age;
}

function ageAbilityAdjustment(age) {
  if (age <= 19) return -2;
  if (age <= 21) return -1.3;
  if (age <= 23) return -0.7;
  if (age <= 26) return 0;
  if (age <= 29) return 0.2;
  if (age <= 32) return -0.2;
  if (age <= 34) return -0.9;
  return -1.8;
}

function defaultAbility(club, player, snapshotDate) {
  const age = ageAtSnapshot(player.documented.birthDate, snapshotDate);
  const base = 6.5 + club.estimated.reputation * 0.32;
  const noise = (((hashString(`${player.id}:ability-v2`) % 17) / 10) - 0.8);
  return clamp(Math.round(base + ageAbilityAdjustment(age) + noise), 6, 17);
}

function potentialBonus(age, playerId) {
  const hash = hashString(`${playerId}:potential-v2`);
  if (age <= 20) return 4 + (hash % 3);
  if (age <= 23) return 2 + (hash % 3);
  if (age <= 27) return hash % 3;
  return 0;
}

function buildAttributes(playerId, ability, role, age) {
  const weights = ROLE_WEIGHTS[role] ?? {};
  const attributes = {};
  for (const key of ATTRIBUTE_KEYS) {
    const idHash = hashString(`${playerId}:${key}:v2`);
    const offset = (idHash % 3) - 1;
    if (role === "GK") {
      if (GOALKEEPER_ONLY_KEYS.has(key)) {
        const emphasis = key === "distribution" || key === "reflexes" ? 1 : 0;
        attributes[key] = clamp(Math.round(ability + emphasis - 1 + offset), 6, 20);
      } else {
        attributes[key] = clamp(Math.round(ability * 0.55) + offset, 1, 12);
      }
      continue;
    }
    if (GOALKEEPER_ONLY_KEYS.has(key)) {
      attributes[key] = clamp(2 + (idHash % 3), 1, 6);
      continue;
    }
    const weight = weights[key] ?? 0;
    if (weight > 0) {
      const emphasis = Math.min(3, Math.ceil(weight / 6));
      attributes[key] = clamp(Math.round(ability + emphasis - 2 + offset), 1, 20);
    } else {
      attributes[key] = clamp(Math.round(ability - 1 + offset), 1, 20);
    }
  }
  if (role !== "GK") {
    const physicalLoss = age >= 36 ? 3 : age >= 33 ? 2 : age >= 30 ? 1 : 0;
    for (const key of ["pace", "acceleration", "stamina", "agility"]) {
      attributes[key] = clamp(attributes[key] - physicalLoss, 1, 20);
    }
  }
  return attributes;
}

function snakeCase(value) {
  return value.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

function csvField(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(rows) {
  return rows.map((row) => row.map(csvField).join(",")).join("\n") + "\n";
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "manifest.json"), "utf8"));
  const snapshotDate = manifest.snapshotDate ?? "2026-12-18";
  const clubs = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "clubs.json"), "utf8"));
  const players = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "players.json"), "utf8"));
  const clubById = new Map(clubs.map((club) => [club.id, club]));

  for (const player of players) {
    const club = clubById.get(player.clubId);
    if (!club) throw new Error(`Unknown club for ${player.id}`);
    const prefix = `${club.id}-`;
    const slug = player.id.startsWith(prefix) ? player.id.slice(prefix.length) : player.id;
    const curated = CURATED[club.id]?.[slug];
    const ability = curated ?? defaultAbility(club, player, snapshotDate);
    const age = ageAtSnapshot(player.documented.birthDate, snapshotDate);
    const role = player.estimated.role;
    const attributes = buildAttributes(player.id, ability, role, age);
    const potential = clamp(ability + potentialBonus(age, player.id), ability, 20);
    player.estimated = {
      role,
      alternateRoles: player.estimated.alternateRoles,
      currentAbility: ability,
      attributes,
      hidden: { ...player.estimated.hidden, potential },
      method: METHOD,
    };
  }

  for (const club of clubs) {
    const squad = players.filter((player) => player.clubId === club.id);
    const mean =
      squad.reduce((sum, player) => sum + player.estimated.currentAbility, 0) / Math.max(1, squad.length);
    club.estimated = {
      reputation: club.estimated.reputation,
      squadStrength: Math.round(mean * 10) / 10,
      method: METHOD,
    };
  }

  manifest.notes = (manifest.notes ?? []).map((note) =>
    typeof note === "string" ? note.replaceAll("heuristic-v1", METHOD) : note,
  );

  fs.writeFileSync(path.join(DATA_DIR, "players.json"), JSON.stringify(players, null, 2) + "\n");
  fs.writeFileSync(path.join(DATA_DIR, "clubs.json"), JSON.stringify(clubs, null, 2) + "\n");
  fs.writeFileSync(path.join(DATA_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

  // Regenerate the CSV copies from the JSON records.
  const clubHeader = [
    "id", "name", "official_name", "abbreviation", "country_code", "city", "region", "stadium",
    "stadium_capacity", "founded_year", "primary_color", "secondary_color", "manager", "league_id",
    "season", "previous_competition_id", "previous_position", "previous_promoted", "est_reputation",
    "est_squad_strength", "est_method", "source_ids",
  ];
  const clubRows = [clubHeader];
  for (const club of clubs) {
    const d = club.documented;
    const e = club.estimated;
    clubRows.push([
      club.id, d.name, d.officialName, d.abbreviation, d.countryCode, d.city, d.region, d.stadium,
      d.stadiumCapacity, d.foundedYear, d.primaryColor, d.secondaryColor, d.manager, d.leagueId,
      d.season, d.previousSeason.competitionId, d.previousSeason.position,
      d.previousSeason.promoted ? "True" : "False", e.reputation, e.squadStrength, e.method,
      club.sourceIds.join(";"),
    ]);
  }
  fs.writeFileSync(path.join(CSV_DIR, "clubs.csv"), toCsv(clubRows));

  const playerHeader = [
    "id", "club_id", "name", "birth_date", "nationality_code", "positions", "position_group",
    "shirt_number", "foot", "est_role", "est_alternate_roles", "est_current_ability",
    ...ATTRIBUTE_KEYS.map((key) => `est_${snakeCase(key)}`),
    "est_hidden_professionalism", "est_hidden_consistency", "est_hidden_ambition",
    "est_hidden_adaptability", "est_hidden_injury_proneness", "est_hidden_pressure_handling",
    "est_hidden_potential", "est_method", "source_ids",
  ];
  const playerRows = [playerHeader];
  for (const player of players) {
    const d = player.documented;
    const e = player.estimated;
    playerRows.push([
      player.id, player.clubId, d.name, d.birthDate ?? "", d.nationalityCode, d.positions.join(";"),
      d.positionGroup, d.shirtNumber ?? "", d.foot ?? "", e.role, e.alternateRoles.join(";"),
      e.currentAbility,
      ...ATTRIBUTE_KEYS.map((key) => e.attributes[key]),
      e.hidden.professionalism, e.hidden.consistency, e.hidden.ambition, e.hidden.adaptability,
      e.hidden.injuryProneness, e.hidden.pressureHandling, e.hidden.potential, e.method,
      player.sourceIds.join(";"),
    ]);
  }
  fs.writeFileSync(path.join(CSV_DIR, "players.csv"), toCsv(playerRows));

  const top = [...players]
    .sort((a, b) => b.estimated.currentAbility - a.estimated.currentAbility)
    .slice(0, 25)
    .map((player) => `${player.documented.name} ${player.estimated.currentAbility}`);
  console.log("Top 25 Serie A:");
  console.log(top.join(" | "));
  console.log("Club strength:");
  for (const club of [...clubs].sort((a, b) => b.estimated.squadStrength - a.estimated.squadStrength)) {
    console.log(`${club.documented.name}: ${club.estimated.squadStrength} (rep ${club.estimated.reputation})`);
  }
  const curatedCount = players.filter((player) => {
    const prefix = `${player.clubId}-`;
    const slug = player.id.startsWith(prefix) ? player.id.slice(prefix.length) : player.id;
    return CURATED[player.clubId]?.[slug] !== undefined;
  }).length;
  console.log(`Updated ${players.length} players (${curatedCount} curated), ${clubs.length} clubs.`);
}

main();
