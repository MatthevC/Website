// Kolejność kryteriów i limity ról są zgodne z zapisanymi tablicami scores.
// Role: Główny, Transmisji, Discorda, Koordynator Eventów.
window.bonusTasks = [
  ["Discord", "Integracja nowych członków społeczności", [4, 3, 5, 3], ["Powitanie nowych osób i pokazanie im najważniejszych kanałów.", "Zapraszanie nowych członków do rozmów i gier, żeby nie czuli się pomijani; pomoc w odnalezieniu się na serwerze."]],
  ["Discord", "Samodzielność i zaangażowanie moderatorskie", [4, 1, 5, 3], ["Samodzielne zauważanie spraw wymagających interwencji i podejmowanie odpowiednich działań.", "Realizowanie obowiązków bez ciągłych przypomnień i przekazywanie innym moderatorom informacji o podjętych działaniach."]],
  ["Discord", "Zachęcanie widzów do dołączenia i aktywnego udziału w Discordzie", [4, 3, 5, 4], ["Zaproszenie widza z Twitcha na Discorda i wyjaśnienie, co może tam znaleźć.", "Przekazanie poprawnego linku oraz zachęcanie do udziału w życiu społeczności bez nachalnego spamu."]],
  ["Discord", "Zachęcanie do rozmów i grania na kanałach głosowych, np. Global Voice", [3, 3, 4, 4], ["Zaproszenie osób na Global Voice i zainicjowanie wspólnej gry lub rozmowy.", "Pomoc w dobraniu osób do wspólnej rozgrywki, gdy ktoś szuka ekipy."]],
  ["Discord", "Pilnowanie porządku na Discordzie", [4, 1, 5, 3], ["Reagowanie na spam, obraźliwe treści i łamanie regulaminu.", "Przenoszenie rozmów na właściwe kanały i stosowanie odpowiednich działań moderacyjnych."]],
  ["Discord", "Reagowanie na konflikty i sytuacje sporne na Discordzie", [4, 1, 5, 3], ["Przerwanie narastającej wymiany nieprzyjemnych wiadomości i spokojne wyjaśnienie sytuacji.", "W razie potrzeby wyciszenie uczestników i poinformowanie administracji o poważniejszym konflikcie."]],
  ["Transmisja", "Obecność i gotowość do pomocy podczas transmisji", [4, 5, 2, 3], ["Obecność na transmisjach i gotowość do reakcji na zgłoszenia Matta lub widzów.", "Informowanie zespołu o niedostępności, gdy potrzebne jest zastępstwo."]],
  ["Transmisja", "Pomoc widzom na Twitchu", [4, 5, 2, 3], ["Wyjaśnianie widzom zasad transmisji, działania komend i sposobu dołączenia do lobby.", "Pomoc w rozwiązaniu problemów z nagrodami lub poinformowanie odpowiedniej osoby."]],
  ["Transmisja", "Wyszukiwanie i przygotowywanie wartościowych klipów", [3, 5, 2, 2], ["Tworzenie lub wyszukiwanie klipów z zabawnych, ciekawych i ważnych momentów transmisji.", "Przesyłanie użytecznych klipów z krótkim kontekstem i unikanie duplikatów."]],
  ["Transmisja", "Pilnowanie porządku na czacie Twitcha", [3, 4, 2, 2], ["Reagowanie na spam, obrażanie widzów i inne naruszenia zasad czatu.", "Stosowanie odpowiednich ostrzeżeń, usuwania wiadomości i blokad zgodnie z regulaminem."]],
  ["Transmisja", "Ugaszanie kłótni i drażliwych tematów na Twitchu", [3, 4, 2, 2], ["Spokojne przerwanie kłótni na czacie i niedopuszczanie do dalszego nakręcania sytuacji.", "W razie potrzeby wyciszenie uczestników i poinformowanie Matta o problemie."]],
  ["Transmisja", "Obsługa Dixpera", [3, 4, 2, 2], ["Pomoc widzom w korzystaniu z Dixpera i wyjaśnianie zasad skrzynek lub efektów.", "Zgłaszanie błędów i sprawdzanie, czy aktywowane efekty działają prawidłowo."]],
  ["Transmisja", "Obsługa Stream Bounty", [3, 4, 2, 3], ["Wyjaśnianie zasad Stream Bounty (Bingo) i pomoc widzom podczas zabawy.", "Sprawdzanie zgłoszeń, informowanie o postępach i zgłaszanie nieprawidłowości."]],
  ["Transmisja", "Obsługa Sound Alertów", [3, 4, 2, 2], ["Informowanie widzów, jak korzystać z Sound Alertów i jakie obowiązują zasady.", "Zgłaszanie awarii lub problemów z dźwiękiem i pomoc w ich obsłudze."]],
  ["Transmisja", "Obsługa nagród", [3, 4, 4, 3], ["Obsługa zgłoszeń nagród kanału oraz wyjaśnianie widzom ich działania.", "Sprawdzanie, czy nagroda została prawidłowo zrealizowana, i zgłaszanie braków."]],
  ["Transmisja", "Podtrzymywanie rozmowy na czacie", [3, 5, 3, 2], ["Rozpoczynanie naturalnych rozmów i odpowiadanie widzom na czacie.", "Włączanie mniej aktywnych widzów do rozmowy bez sztucznego nabijania wiadomości."]],
  ["Transmisja", "Zachęcanie widzów do tworzenia klipów", [3, 4, 3, 3], ["Zachęcanie widzów do tworzenia klipów po ciekawych momentach.", "Wyjaśnianie, jak utworzyć klip, i proszenie o przesłanie wartościowych fragmentów."]],
  ["Ogólne", "Zgłaszanie konkretnych pomysłów i udział w ich wdrażaniu", [4, 4, 4, 4], ["Zgłaszanie konkretnych propozycji z wyjaśnieniem, jaki problem rozwiązują.", "Pomoc w przygotowaniu i przetestowaniu zaakceptowanego pomysłu."]],
  ["Ogólne", "Pomoc innym moderatorom", [4, 4, 4, 4], ["Wspieranie moderatorów w sytuacjach, których nie mogą samodzielnie obsłużyć.", "Dzielenie się wiedzą, przejęcie zadania w razie potrzeby i sprawna współpraca."]],
  ["Ogólne", "Sprowadzanie nowych widzów na transmisje", [3, 4, 3, 3], ["Polecanie transmisji osobom, które faktycznie mogą być nią zainteresowane.", "Zapraszanie nowych graczy lub znajomych w naturalny sposób, bez spamu."]],
  ["Ogólne", "Pomoc w integracji społeczności poza transmisją", [3, 3, 5, 4], ["Inicjowanie wspólnych aktywności łączących osoby z różnych grup społeczności.", "Pomoc w organizacji spotkań i nawiązywaniu relacji poza samą transmisją."]],
  ["Ogólne", "Testowanie funkcji i botów oraz zgłaszanie błędów technicznych", [3, 4, 5, 3], ["Sprawdzanie nowych funkcji bota, kolejki lobby lub panelu przed ich użyciem.", "Przekazanie opisu błędu wraz z krokami odtworzenia i ewentualnym zrzutem ekranu."]],
  ["Ogólne", "Zachęcanie do udziału w ankietach", [3, 4, 4, 3], ["Informowanie widzów o aktualnej ankiecie i wyjaśnianie jej celu.", "Zachęcanie do głosowania bez sugerowania odpowiedzi i bez spamu."]],
  ["Ogólne", "Przekazywanie streamerowi ważnych informacji zwrotnych", [4, 3, 4, 4], ["Przekazanie Mattowi konkretnego problemu, opinii widzów lub sugestii.", "Podanie kontekstu sytuacji i możliwego rozwiązania zamiast samego narzekania."]],
  ["Eventy", "Przygotowanie eventu: pomysł, ogłoszenie, serwer i modyfikacje", [3, 1, 2, 6], ["Przygotowanie pomysłu, zasad, terminu, ogłoszenia i potrzebnych ustawień eventu.", "Sprawdzenie serwera, modyfikacji i narzędzi przed rozpoczęciem spotkania."]],
  ["Eventy", "Zorganizowanie pierwszych uczestników, aby event mógł się odbyć", [2, 1, 2, 6], ["Zebranie minimalnej liczby uczestników i potwierdzanie ich dostępności.", "Przygotowanie planu zastępstwa, gdy ktoś zrezygnuje przed rozpoczęciem."]],
  ["Eventy", "Pilnowanie porządku na evencie i zapobieganie toksycznej atmosferze", [3, 2, 2, 6], ["Pilnowanie zasad, uczciwości rozgrywki i dobrej atmosfery podczas eventu.", "Reagowanie na toksyczne zachowania i pomaganie w rozwiązywaniu sporów organizacyjnych."]],
  ["Bonus", "Bonus za samodzielne życie i aktywność społeczności Discord", [10, 10, 10, 10], ["Użytkownicy sami spotykają się na kanałach głosowych, rozmawiają i grają, kiedy Matta nie ma.", "Obecność moderatorów również liczy się do aktywności, ale ich udział nie jest warunkiem. Bonus jest taki sam dla każdego moderatora."]]
];

// Schemat 3 dotyczy wyłącznie Koordynatora eventów.
// Zachowujemy schemat 2 dla pozostałych stanowisk oraz dawnych wyników.
// Indeks wspólnego bonusu (27) pozostaje stały w każdym schemacie.
(()=>{
  const legacy=window.bonusTasks;
  const limits=[3,3,3,3,3,3, 2,2,1,2,2,1,1,1,2,2,1, 3,4,2,3,2,2,4, 10,10,10,10];
  const coordinator=legacy.map(([category,title,max,examples],i)=>[
    category,title,max.map((n,r)=>r===3?limits[i]:n),examples
  ]);
  coordinator[24]=["Eventy","Inicjatywa i tworzenie pomysłów na eventy",[0,0,0,10],[
    "Samodzielne wymyślanie nowych eventów, gier lub formatów zabaw dla społeczności.",
    "Przygotowanie konkretnych zasad i przedstawienie Mattowi własnej propozycji do uzgodnienia."
  ]];
  coordinator[25]=["Eventy","Pozyskiwanie i przygotowanie uczestników",[0,0,0,10],[
    "Promowanie eventu, zebranie pierwszych uczestników i potwierdzanie ich dostępności.",
    "Wyjaśnianie zasad oraz pomoc techniczna w przygotowaniu gry, modyfikacji i narzędzi."
  ]];
  coordinator[26]=["Eventy","Organizacja i współprowadzenie eventów",[0,0,0,10],[
    "Samodzielne przygotowanie uzgodnionego eventu i współpraca z Mattem przy jego prowadzeniu.",
    "Koordynowanie przebiegu, uczestników oraz rozwiązywanie problemów organizacyjnych i technicznych."
  ]];
  coordinator.push(["Eventy","Pilnowanie porządku i dobrej atmosfery",[0,0,0,5],[
    "Pilnowanie zasad, uczciwości rozgrywki i dbanie, aby uczestnicy czuli się komfortowo.",
    "Spokojne reagowanie na spory i toksyczne zachowania, zapobieganie eskalacji konfliktów."
  ]]);
  const versionForRole=role=>role===3?3:2;
  const forRole=(role,version=versionForRole(role))=>role===3&&version===3?coordinator:legacy;
  window.MattBonusCriteria={forRole,versionForRole,sharedIndex:27};
})();
