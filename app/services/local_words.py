"""Tagalog, Waray and Cebuano words that visitors use, for the keyword search in retrieval.py.

To teach AGILA a new word, add it here. Hyphens split words, so "mag-enroll" is "mag" + "enroll".
TODO(team): have a native speaker of each language check these lists.
"""

# Words that carry no search value: question words, particles, pronouns and "go"/"find"/"get" verbs.
LOCAL_STOPWORDS = set(
    """
    ano anong sino sinong saan saang san nasaan nasan asan paano pano papaano paanong alin aling
    ang ng nang sa si sina ni mga na nga pa ba po opo ko ako akin mo ka ikaw kami kita tayo natin namin
    nyo niyo inyo kayo siya niya nila ito iyon yung yun yong ung dito doon diyan dyan
    may meron mayroon pwede puwede gusto kailangan para at o kung lang kasi daw din rin
    pumunta punta pupunta papunta makapunta hanapin mahanap makita makikita matatagpuan
    kumuha kukuha kukunin makuha makukuha makakuha pagkuha kunin kuha mag pag nag magpa pagpa
    gusali silid kwarto kuwarto opisina tanggapan lugar banda magkano ilan
    paaralan eskwelahan unibersidad kampus tulong salamat

    hain diin ngain hino hin hit han ha an iton ini hini hiton adto didto didi dinhi ngadto
    makadto kadto pakadto paonan unanhon ngan akon imo aton amon mayda waray tagpira karuyag
    kinahanglan makakadto mabiling biling bilngon

    asa unsa unsay unsang unsaon giunsa kinsa kinsay ug og kay kini kana diri naa aduna ani
    moadto muadto paadto pila tagpila mahimo mukuha mokuha makakuha pangitaon dapit nahimutang
    bilding eskuylahan buhatan akong imong atong among
    """.split()
)

# "What time", "open" and "closed".
LOCAL_HOURS_WORDS = set(
    """
    oras orasa kailan kelan bukas nagbubukas magbubukas magbukas sarado nagsasara magsasara magsara
    kakanus kanus abli moabli nagabli abrido abre maabre naabre sirado sira masira
    mosira magsira nagsira
    """.split()
)

# Local word -> the English word the campus records use.
LOCAL_WORDS = {
    local: english
    for english, words in {
        "library": "aklatan librarya biblioteka",
        "book": "libro aklat",
        "borrow": "hiram humiram manghiram pahiram hulam manghulam mahulam",
        "canteen": "kantina karinderya pagkain kain kumain kakain kaon mangaon mokaon karaon pagkaon",
        "cashier": "kahera kahero kasyer kasera",
        "payment": "bayad magbayad bayaran babayaran nagbabayad bayran bayaranan mobayad mubayad "
                   "mabayad pagbayad pagbabayad",
        "tuition": "matrikula",
        "registrar": "rehistro rehistrar",
        "enrollment": "magenroll enrol pagpapatala magpatala",
        "clinic": "klinika tambalan",
        "medical": "gamot tambal bulong sakit masakit doktor nars",
        "faculty": "guro teacher teachers maestro maestra magtutudlo magturutdo",
        "head": "puno pinuno pangulo",
        "director": "direktor",
        "old": "luma lumang karaan",
        "guard": "gwardya guwardiya guwardya sekyu",
        "stage": "entablado",
        "laboratory": "laboratoryo",
        "research": "pananaliksik",
        "business": "negosyo",
        "scholarship": "iskolar iskolarship",
        "student": "estudyante",
        "grades": "grado marka",
        "sports": "palakasan isports",
        "dance": "sayaw",
        "science": "agham",
    }.items()
    for local in words.split()
}
