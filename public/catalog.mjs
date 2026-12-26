// Small hand-curated development catalog, not a TMDB dump. Story descriptions are original.
const rows = [
["Arrival",2016,116,"en","Denis Villeneuve","Sci-fi|Drama|Mystery","Atmospheric|Slow-burn|Philosophical|Clever","A linguist tries to understand the visitors who have appeared above Earth."],
["Interstellar",2014,169,"en","Christopher Nolan","Sci-fi|Adventure|Drama","Epic|Philosophical|Emotional","An engineer joins a mission beyond the solar system to find a possible future for humanity."],
["Blade Runner 2049",2017,164,"en","Denis Villeneuve","Sci-fi|Mystery|Drama","Atmospheric|Slow-burn|Philosophical","An investigator uncovers a secret that challenges the place of artificial people in society."],
["Ex Machina",2014,108,"en","Alex Garland","Sci-fi|Thriller|Drama","Clever|Atmospheric|Slow-burn","A programmer is invited to evaluate an unusually advanced artificial intelligence."],
["Coherence",2013,89,"en","James Ward Byrkit","Sci-fi|Thriller|Mystery","Clever|Tense|Atmospheric","An evening among friends takes a strange turn when a comet passes overhead."],
["Moon",2009,97,"en","Duncan Jones","Sci-fi|Drama|Mystery","Slow-burn|Philosophical|Atmospheric","A lone worker near the end of a lunar assignment starts questioning his situation."],
["The Prestige",2006,130,"en","Christopher Nolan","Mystery|Thriller|Drama","Clever|Tense|Atmospheric","Two rival illusionists become consumed by their pursuit of the perfect trick."],
["Memento",2000,113,"en","Christopher Nolan","Mystery|Thriller","Clever|Tense|Dark","A man with impaired short-term memory tries to piece together what happened to his wife."],
["12 Angry Men",1957,96,"en","Sidney Lumet","Drama","Clever|Dialogue-led|Tense","Twelve jurors debate the evidence in a case where a life hangs in the balance."],
["12 Angry Men",1997,117,"en","William Friedkin","Drama","Clever|Dialogue-led|Tense","A later adaptation follows a divided jury as it weighs a murder charge."],
["Knives Out",2019,130,"en","Rian Johnson","Mystery|Comedy|Crime","Clever|Witty|Tense","A detective interviews a wealthy family following the death of its patriarch."],
["The Grand Budapest Hotel",2014,99,"en","Wes Anderson","Comedy|Adventure","Witty|Stylized|Light","The escapades of a hotel concierge and his young colleague unfold in a fictional European state."],
["Paddington 2",2017,103,"en","Paul King","Comedy|Family|Adventure","Warm|Light|Comforting","A polite bear and his adoptive family must put things right after a treasured book disappears."],
["Chef",2014,114,"en","Jon Favreau","Comedy|Drama","Warm|Comforting|Light","A cook rebuilds his relationship with food and family through a food-truck trip."],
["About Time",2013,123,"en","Richard Curtis","Romance|Comedy|Drama","Warm|Emotional|Philosophical","A young man discovers a family gift that changes how he approaches ordinary life."],
["The Truman Show",1998,103,"en","Peter Weir","Comedy|Drama|Sci-fi","Clever|Philosophical|Witty","A seemingly ordinary man starts noticing the cracks in his carefully constructed routine."],
["Aftersun",2022,102,"en","Charlotte Wells","Drama","Emotional|Slow-burn|Character study","A woman returns to memories of a holiday she shared with her father."],
["Past Lives",2023,106,"ko","Celine Song","Drama|Romance","Emotional|Slow-burn|Character study","Two childhood friends reconnect as adults and reconsider the lives they might have led.","패스트 라이브즈"],
["Drive",2011,100,"en","Nicolas Winding Refn","Crime|Thriller|Drama","Atmospheric|Slow-burn|Dark","A stunt driver and occasional getaway driver becomes involved in his neighbors' troubles."],
["Decision to Leave",2022,138,"ko","Park Chan-wook","Mystery|Romance|Thriller","Atmospheric|Slow-burn|Clever","A detective becomes increasingly fascinated by a woman connected to his investigation.","헤어질 결심"],
["Parasite",2019,132,"ko","Bong Joon-ho","Thriller|Drama|Comedy","Clever|Dark|Tense","A struggling family finds an opportunity in the household of a very wealthy family.","기생충"],
["Train to Busan",2016,118,"ko","Yeon Sang-ho","Horror|Thriller|Action","Fast-paced|Tense|Emotional","Passengers on a high-speed train fight to stay safe during a spreading disaster.","부산행"],
["Spirited Away",2001,125,"ja","Hayao Miyazaki","Animation|Fantasy|Adventure","Warm|Atmospheric|Philosophical","A girl enters a strange spirit world and must find a way to reunite with her family.","千と千尋の神隠し"],
["My Neighbor Totoro",1988,86,"ja","Hayao Miyazaki","Animation|Fantasy|Family","Warm|Light|Comforting","Two sisters discover unexpected companions after moving into a rural home.","となりのトトロ"],
["Perfect Days",2023,124,"ja","Wim Wenders","Drama","Slow-burn|Comforting|Philosophical","An orderly life spent maintaining Tokyo's public facilities reveals small moments of beauty.","PERFECT DAYS"],
["Portrait of a Lady on Fire",2019,122,"fr","Céline Sciamma","Romance|Drama","Atmospheric|Slow-burn|Emotional","A painter and her subject navigate an intense encounter on a remote coastline.","Portrait de la jeune fille en feu"],
["Amélie",2001,122,"fr","Jean-Pierre Jeunet","Comedy|Romance","Warm|Witty|Stylized","A shy Parisian woman resolves to bring a bit of unexpected joy to other people's lives.","Le Fabuleux Destin d'Amélie Poulain"],
["The Zone of Interest",2023,105,"de","Jonathan Glazer","Drama|History","Dark|Slow-burn|Atmospheric","An outwardly ordinary domestic routine unfolds beside a horrifying historical reality."],
["In the Mood for Love",2000,98,"zh","Wong Kar-wai","Romance|Drama","Atmospheric|Slow-burn|Emotional","Two neighbors in 1960s Hong Kong grow closer as they confront loneliness and restraint.","花樣年華"],
["Yi Yi",2000,173,"zh","Edward Yang","Drama","Character study|Philosophical|Slow-burn","Members of a Taipei family navigate changes in work, relationships and childhood.","一一"],
["Andhadhun",2018,139,"hi","Sriram Raghavan","Thriller|Crime|Comedy","Clever|Dark|Witty","A pianist becomes entangled in a criminal situation after an unexpected encounter.","अंधाधुन"],
["A Wednesday!",2008,104,"hi","Neeraj Pandey","Thriller|Crime","Tense|Dialogue-led|Clever","Mumbai's police commissioner receives a threatening call that tests his response to a crisis.","अ वेडनेसडे"],
["Kahaani",2012,122,"hi","Sujoy Ghosh","Mystery|Thriller","Atmospheric|Clever|Tense","A pregnant woman arrives in Kolkata and follows clues about her missing husband.","कहानी"],
["Badla",2019,118,"hi","Sujoy Ghosh","Thriller|Mystery|Crime","Clever|Dialogue-led|Tense","A lawyer and a businesswoman examine competing accounts of a mysterious death.","बदला"],
["3 Idiots",2009,170,"hi","Rajkumar Hirani","Comedy|Drama","Warm|Emotional|Witty","Three engineering students pursue their own ideas of success and friendship.","३ इडियट्स"],
["Piku",2015,123,"hi","Shoojit Sircar","Comedy|Drama","Warm|Dialogue-led|Character study","A working woman travels with her outspoken father, examining their complicated affection.","पीकू"],
["Drishyam",2013,160,"ml","Jeethu Joseph","Thriller|Crime|Drama","Clever|Tense|Slow-burn","A family's ordinary life is overturned when they come under police scrutiny.","ദൃശ്യം"],
["Drishyam",2015,163,"hi","Nishikant Kamat","Thriller|Crime|Drama","Clever|Tense|Slow-burn","A father tries to protect his family as investigators investigate a disappearance.","दृश्यम्"],
["Kumbalangi Nights",2019,135,"ml","Madhu C. Narayanan","Drama|Romance","Warm|Character study|Emotional","Four brothers in a coastal village find new ways to understand home and kinship.","കുമ്പളങ്ങി നൈറ്റ്സ്"],
["96",2018,158,"ta","C. Prem Kumar","Romance|Drama","Emotional|Slow-burn|Character study","Former classmates reunite and revisit a formative relationship.","96"],
["Vikram",2022,175,"ta","Lokesh Kanagaraj","Action|Thriller","Fast-paced|Tense|Dark","An investigation into a string of killings draws several forces into a larger conflict.","விக்ரம்"],
["The Farewell",2019,100,"en","Lulu Wang","Drama|Comedy","Warm|Emotional|Character study","A family gathers under a pretext while navigating what to tell their elderly grandmother."],
["Everything Everywhere All at Once",2022,139,"en","Daniel Kwan and Daniel Scheinert","Action|Comedy|Sci-fi","Epic|Fast-paced|Emotional","A laundromat owner confronts bewildering alternative lives and a strained family relationship."],
["The Invisible Guest",2016,106,"es","Oriol Paulo","Thriller|Mystery","Clever|Tense|Dialogue-led","A businessman and an attorney prepare his defense by examining a series of events.","Contratiempo"],
["The Secret in Their Eyes",2009,129,"es","Juan José Campanella","Crime|Mystery|Drama","Clever|Emotional|Slow-burn","A former investigator revisits an old case that still shapes his personal life.","El secreto de sus ojos"]
];
export const films = rows.map(([title,year,runtime,language,director,genres,traits,description,alias])=>({id:title.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/-$/,"")+"-"+year,title,year,runtime,language,director,genres:genres.split("|"),traits:traits.split("|"),description,aliases:alias?[alias]:[],source:"Hand-curated starter catalog"}));
export const genres = [...new Set(films.flatMap(f=>f.genres))].sort();
export const traits = [...new Set(films.flatMap(f=>f.traits))].sort();
export const languages = {en:"English",hi:"Hindi",ko:"Korean",ja:"Japanese",fr:"French",de:"German",zh:"Chinese",ml:"Malayalam",ta:"Tamil",es:"Spanish"};
export const countries = {IN:"India",US:"United States",GB:"United Kingdom",CA:"Canada",AU:"Australia",JP:"Japan",KR:"South Korea",FR:"France",DE:"Germany",ES:"Spain"};
export const fmtRuntime = n=>Number.isFinite(n)?(Math.floor(n/60)?Math.floor(n/60)+"h ":"")+n%60+"m":"Runtime unknown";
