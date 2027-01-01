
// Compatibility for image URLs saved before assets/ migration.
// Retry only missing local pictures once, without affecting working images.
document.addEventListener('error', function mattRestoreLegacyPicture(event) {
  const img = event.target;
  if (!(img instanceof HTMLImageElement) || img.dataset.mattPictureRetried) return;
  let url;
  try { url = new URL(img.currentSrc || img.src, document.baseURI); } catch (_) { return; }
  if (url.origin !== location.origin) return;
  const match = url.pathname.match(/^(\/Website)?\/pictures\/(.+)$/i);
  if (!match) return;
  img.dataset.mattPictureRetried = '1';
  url.pathname = (match[1] || '') + '/assets/pictures/' + match[2];
  img.src = url.href;
}, true);
let tocScrollLock = false;
let tocUnlockTimer = null;
let tocScrollListenerReady = false;

// Po kliknięciu w boczną nawigację wybór użytkownika ma pierwszeństwo
// przed automatycznym scroll-spy. Zostaje aktywny do następnego ręcznego scrolla.
let tocPinnedByClick = false;

function clearTocPinnedByUser(){
  tocPinnedByClick = false;
}

if (!window.__mattTocManualScrollClearReady) {
  window.__mattTocManualScrollClearReady = true;
  window.addEventListener('wheel', clearTocPinnedByUser, { passive: true });
  window.addEventListener('touchstart', clearTocPinnedByUser, { passive: true });
  window.addEventListener('pointerdown', clearTocPinnedByUser, { passive: true });
}

function refreshTocScrollLock(duration = 1700) {
  tocScrollLock = true;
  clearTimeout(tocUnlockTimer);
  tocUnlockTimer = setTimeout(() => {
    tocScrollLock = false;
  }, duration);
}

function releaseTocScrollLock() {
  clearTimeout(tocUnlockTimer);
  tocScrollLock = false;
}

if (!tocScrollListenerReady) {
  tocScrollListenerReady = true;
  window.addEventListener('scrollend', () => {
    if (tocScrollLock) releaseTocScrollLock();
  }, { passive: true });
}

function highlightSidebarTarget(target) {
  if (!target) return;

  // Globalne zaznaczanie całych sekcji.
  // Nie podświetlamy samych nagłówków, tylko ich pełny blok zawartości.
  let visual = target;

  const headingOnly = target.matches('h1, h2, h3, h4, [data-section-title]');
  if (headingOnly) {
    visual =
      target.closest(
        '.section-block, .content-section, .discord-section, .info-card, .feature-block, .step-card, article, section, .block'
      ) || target.parentElement || target;
  }

  // Jeżeli targetem jest mały element tekstowy, szukamy większego kontenera.
  while (
    visual &&
    visual.parentElement &&
    visual.getBoundingClientRect().height < 80
  ) {
    const parent = visual.parentElement;
    if (parent.id === 'app' || parent.classList.contains('main-content')) break;
    visual = parent;
  }

  // Jedna globalna ramka dla wszystkich typów sekcji.
  // Używamy tych samych klas, aby VIP, moderator, Discord i zwykłe sekcje
  // zachowywały się identycznie.
  visual.classList.remove(
    'sidebar-nav-highlight',
    'rule-highlight',
    'section-highlight',
    'global-highlight'
  );

  void visual.offsetWidth;

  visual.classList.add(
    'sidebar-nav-highlight',
    'rule-highlight'
  );

  setTimeout(() => {
    visual.classList.remove(
      'sidebar-nav-highlight',
      'rule-highlight'
    );
  }, 6000);
}

function activateSidebarLink(links, link, sections, targetId, progress) {
  tocPinnedByClick = true;
  refreshTocScrollLock(2200);
  const target = document.getElementById(targetId);
  const activeIndex = sections.findIndex(section => section.id === targetId);
  links.forEach(item => item.classList.toggle('active', item === link));
  // Pasek postępu jest liczony płynnie przez globalny scroll-spy na podstawie
  // rzeczywistego położenia sekcji. Nie przestawiamy go już skokowo przy kliknięciu.
  link?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  const scrollTarget = targetId === 'moderator-benefits-section'
    ? document.querySelector('.moderator-benefits-block')
    : target;

  // Własne przewijanie z dużym odstępem od górnego menu.
  // scrollIntoView(block:center) powodował różne pozycje zależnie od wysokości sekcji.
  if (scrollTarget) {
    const headerOffset =
      targetId === 'emotes7tv-instruction-section' ? 90 :
      targetId === 'moderator-benefits-section' ? 330 :
      targetId === 'discord-join-hero' ? 80 :
      330;
    const top = scrollTarget.getBoundingClientRect().top + window.scrollY - headerOffset;
    window.scrollTo({
      top: Math.max(0, top),
      behavior: 'smooth'
    });
  }
  if (target) setTimeout(() => {
    if (targetId === 'moderator-benefits-section') {
      const block = document.querySelector('.moderator-benefits-block');
      if (block) {
        block.classList.remove('sidebar-nav-highlight-group');
        void block.offsetWidth;
        block.classList.add('sidebar-nav-highlight-group');
        setTimeout(() => block.classList.remove('sidebar-nav-highlight-group'), 6000);
      }
    } else {
      highlightSidebarTarget(target);
    }
  }, 260);
}

const app = document.getElementById("app");

const MODERATOR_TEAM = [
  {
    name: "Blackstaryolow",
    role: "MODERATOR GŁÓWNY",
    description: "Koordynuje pracę całej moderacji i czuwa nad tym, żeby zespół działał sprawnie. Wspiera pozostałych moderatorów, pomaga w trudniejszych sytuacjach i dba o dobrą atmosferę w społeczności.",
    twitch: "https://www.twitch.tv/blackstaryolow",
    discord: "blackstaryolow",
    image: "assets/pictures/moderators/blackstaryolow.webp"
  },
  {
    name: "xorzech112",
    role: "KOORDYNATOR EVENTÓW",
    description: "Odpowiada za organizacyjną stronę naszych eventów — pomaga przy przygotowaniach, pilnuje przebiegu wydarzeń i wspiera ekipę, żeby wszystko odbywało się zgodnie z planem.",
    twitch: "https://www.twitch.tv/xorzech112",
    discord: "orzech8933",
    image: "assets/pictures/moderators/xorzech112.webp"
  },
  {
    name: "x_aeriel",
    role: "OPIEKUNKA SPOŁECZNOŚCI",
    description: "Dba o kontakt ze społecznością i dobrą atmosferę wokół transmisji. Pomaga nowym osobom odnaleźć się w ekipie, wspiera rozmowy i pilnuje, żeby każdy czuł się u nas mile widziany.",
    twitch: "https://www.twitch.tv/x_aeriel",
    discord: "_.aeriel",
    image: "assets/pictures/moderators/x_aeriel.webp"
  },
  {
    name: "texturalorc",
    role: "STRAŻNIK DISCORDA",
    description: "Czuwa nad porządkiem na naszym Discordzie. Pilnuje przestrzegania zasad, reaguje na problemy i pomaga utrzymać serwer jako uporządkowane i przyjazne miejsce dla całej społeczności.",
    twitch: "https://www.twitch.tv/texturalorc",
    discord: "textural__",
    image: "assets/pictures/moderators/texturalorc.webp"
  }
];

const RECOMMENDED_STREAMERS = [
  {
    login: "farymvp",
    displayName: "FaryMVP",
    channelUrl: "https://www.twitch.tv/farymvp",
    clipSlug: "OddSmilingSquirrelWholeWheat-A_MEU3fIXmNVdOyC",
    clipUrl: "https://www.twitch.tv/sandynpc/clip/DaintyMoldyGooseHotPokket-zcD5cPmXsjknIPJz",
    tagline: "Energia, klimat i dobra zabawa — idealny wybór, kiedy szukasz twórcy do oglądania podczas mojej nieobecności.",
    description: "Jeśli lubisz luźną atmosferę, kontakt z widzami i ekipowy vibe, to FaryMVP zdecydowanie zasługuje na uwagę.",
    games: ["Dead by Daylight", "Euro Truck Simulator 2", "Among Us"]
  },
  {
    login: "sandynpc",
    displayName: "SandyNPC",
    channelUrl: "https://www.twitch.tv/sandynpc",
    clipSlug: "DaintyMoldyGooseHotPokket-zcD5cPmXsjknIPJz",
    clipUrl: "https://www.twitch.tv/sandynpc/clip/DaintyMoldyGooseHotPokket-zcD5cPmXsjknIPJz?range=30d",
    tagline: "Świetny kontakt z czatem i bardzo przyjemny klimat transmisji.",
    description: "SandyNPC to twórczyni, do której naprawdę warto zajrzeć — szczególnie jeśli cenisz pozytywną energię i regularne interakcje z widzami.",
    games: ["Dead by Daylight", "VALORANT", "Euro Truck Simulator 2", "League of Legends"]
  },
  {
    login: "blackstaryolow",
    displayName: "Blackstaryolow",
    channelUrl: "https://www.twitch.tv/blackstaryolow",
    clipSlug: "BoredTardyJalapenoPogChamp-Zd-CjuR4sruTx3vU",
    clipUrl: "https://www.twitch.tv/blackstaryolow/clip/BoredTardyJalapenoPogChamp-Zd-CjuR4sruTx3vU?range=all",
    tagline: "Dobra atmosfera, sprawdzony twórca i treści, które dobrze wpisują się w klimat naszej społeczności.",
    description: "Blackstaryolow to jedna z osób, które śmiało mogę polecić mojej społeczności — wbijaj, oglądaj i zostaw po sobie dobre słowo na czacie.",
    games: ["Dead by Daylight", "R.E.P.O.", "Mortal Kombat X", "Mortal Kombat 11"]
  },
  {
    login: "wazzzupek",
    displayName: "Wazzzupek",
    channelUrl: "https://www.twitch.tv/wazzzupek",
    clipSlug: "BlushingEsteemedChowderSwiftRage-iutMJCzKIAuQoU6E",
    clipUrl: "https://www.twitch.tv/wazzzupek/clip/BlushingEsteemedChowderSwiftRage-iutMJCzKIAuQoU6E?range=7d",
    tagline: "Twórca, którego warto mieć na radarze — szczególnie jeśli lubisz community vibe i regularne streamy.",
    description: "Gdy mnie nie ma na live, Wazzzupek to bardzo dobry kierunek — sprawdzony twórca, fajna energia i miejsce, gdzie po prostu dobrze się siedzi.",
    games: ["Counter-Strike 2", "Euro Truck Simulator 2", "Fortnite", "Teamfight Tactics"]
  }
];

const pages = {
  home: {
    title: "CENTRUM <span>SPOŁECZNOŚCI</span>",
    intro: "Wszystko, czego potrzebujesz jako widz, VIP, moderator lub członek naszej społeczności — w jednym miejscu.",
    body: `
      <div class="hero">
        <div class="container hero-grid">
          <section class="hero-main hero-main-image" aria-label="Witaj w Matt's World">
            <img src="assets/pictures/home/matts-world-hero.png" alt="Witaj w Matt's World — gry z widzami, Dead by Daylight i horror game">
          </section>
          <aside class="hero-side">
            <a class="side-card discord-card home-side-link" href="#/discord/join" data-cms-decor-id="home-discord" data-cms-decor-label="Start — kafelek NASZ DISCORD" data-cms-decor-default-mode="theme">
              <svg class="discord-watermark" viewBox="0 0 128 96" aria-hidden="true"><path fill="currentColor" d="M102.4 13.2A93.2 93.2 0 0 0 78.7 6l-3.4 7.1a86.2 86.2 0 0 0-22.6 0L49.3 6a93.6 93.6 0 0 0-23.8 7.3C10.4 36.1 6.2 58.5 8.3 80.6a94.8 94.8 0 0 0 29.2 14.7l7.1-9.7c-3.9-1.4-7.6-3.1-11.1-5.1l2.7-2.1c21.4 10 44.6 10 65.8 0l2.8 2.1c-3.5 2-7.2 3.7-11.1 5.1l7.1 9.7a94.8 94.8 0 0 0 29.2-14.7c2.4-25.6-4.1-47.8-17.6-67.4ZM42.8 68.1c-6.4 0-11.6-5.9-11.6-13.1s5.1-13.1 11.6-13.1 11.7 5.9 11.6 13.1c0 7.2-5.1 13.1-11.6 13.1Zm42.4 0c-6.4 0-11.6-5.9-11.6-13.1s5.1-13.1 11.6-13.1 11.7 5.9 11.6 13.1c0 7.2-5.1 13.1-11.6 13.1Z"/></svg>
              <h3>NASZ DISCORD</h3>
              <p>Dołącz do naszej społeczności, poznaj ludzi, korzystaj z kanałów i bądź na bieżąco z tym, co dzieje się w MATT'S WORLD.</p>
              <span class="red-link">JAK DOSTAĆ SIĘ NA DISCORD →</span>
            </a>
            <a class="side-card contact-home-card home-side-link" href="#/contact" data-cms-decor-id="home-contact" data-cms-decor-label="Start — kafelek WNIOSKI / KONTAKT" data-cms-decor-default-mode="theme">
              <svg class="contact-watermark" viewBox="0 0 128 96" aria-hidden="true"><path fill="currentColor" d="M12 20h104v56H12V20Zm8 8v4l44 28 44-28v-4l-44 28L20 28Zm0 16v22h88V44L64 72 20 44Z"/></svg>
              <div class="side-card-kicker">FORMULARZ SPOŁECZNOŚCI</div>
              <h3>WNIOSKI / KONTAKT</h3>
              <p>Napisz podanie o unbana, złóż skargę, wskaż z kim nie chcesz grać, zaproponuj zmiany lub współpracę albo wyślij inną wiadomość do ekipy.</p>
              <span class="red-link">PRZEJDŹ DO FORMULARZA →</span>
            </a>
          </aside>
        </div>
      </div>

      <div class="container content-wrap">
        <div class="section-heading" id="home-sections">
          <div>
            <h2>NAJWAŻNIEJSZE SEKCJE</h2>
          </div>
          <p>Wybierz interesującą Cię kategorię</p>
        </div>

        <div class="quick-grid">
          <a class="quick-card" href="#/viewer/commands">
            <div class="num">01 / DLA WIDZA</div>
            <h3>KOMENDY DLA WIDZA</h3>
            <p>Najważniejsze komendy, z których możesz korzystać podczas transmisji.</p>
          </a>
          <a class="quick-card" href="#/viewer/rewards">
            <div class="num">02 / DLA WIDZA</div>
            <h3>NAGRODY</h3>
            <p>Sprawdź dostępne nagrody i dowiedz się, jak możesz je zdobywać.</p>
          </a>
          <a class="quick-card" href="#/viewer/dixper">
            <div class="num">03 / DLA WIDZA</div>
            <h3>DIXPER</h3>
            <p>Informacje o interakcjach, akcjach i zabawie podczas streama.</p>
          </a>
          <a class="quick-card" href="#/viewer/bingo">
            <div class="num">04 / DLA WIDZA</div>
            <h3>BINGO</h3>
            <p>Sprawdź zasady Stream Bounty, sposób dołączenia do gry i informacje o rozgrywce Bingo.</p>
          </a>
          <a class="quick-card" href="#/viewer/emotes7tv">
            <div class="num">05 / DLA WIDZA</div>
            <h3>EMOTKI 7TV</h3>
            <p>Dowiedz się, jak włączyć i korzystać z emotek 7TV oraz BetterTTV podczas transmisji.</p>
          </a>
          <a class="quick-card" href="#/viewer/lobby">
            <div class="num">06 / DLA WIDZA</div>
            <h3>JAK DOŁĄCZYĆ DO LOBBY?</h3>
            <p>Sprawdź, jak zapisać się do kolejki i dołączyć do wspólnej gry podczas transmisji.</p>
          </a>
          <a class="quick-card" href="#/downloads">
            <div class="num">07 / PRZYDATNE PLIKI</div>
            <h3>DO POBRANIA</h3>
            <p>Presety ReShade i materiały zebrane w jednym, przejrzystym miejscu.</p>
          </a>
          <a class="quick-card" href="#/recommended">
            <div class="num">08 / SPOŁECZNOŚĆ</div>
            <h3>POLECANI STREAMERZY</h3>
            <p>Sprawdź twórców, których polecam oglądać podczas mojej nieobecności.</p>
          </a>
        </div>

        <div class="section-heading">
          <div><h2>CO NOWEGO?</h2></div>
          <a class="red-link" href="#/events">WSZYSTKIE EVENTY →</a>
        </div>

        <div id="home-events" class="home-event-slider"></div>
      </div>
    `
  },

  "rules/general": {
    title: "REGULAMIN <span>OGÓLNY</span>",
    body: generalRulesPage()
  },
  "rules/discord": {
    title: "REGULAMIN <span>DISCORD</span>",
    body: discordRulesPage()
  },
  "rules/events": {
    title: "REGULAMIN <span>EVENTÓW</span>",
    body: eventRulesPage()
  },
  "rules/game-picks": {
    title: "ZASADY WYBORU DO <span>WSPÓLNYCH GIER</span>",
    body: gamePickRulesPage()
  },
  "rules/twitch": {
    title: "REGULAMIN <span>TWITCH</span>",
    body: twitchRulesPage()
  },

  "viewer/commands": {
    title: "DLA WIDZA / <span>KOMENDY</span>",
    body: commandsPage()
  },
  "viewer/downloads": {
    title: "DLA WIDZA / <span>DO POBRANIA</span>",
    // Renderowane leniwie w render(), aby konfiguracja pobrań była już zainicjalizowana.
    body: ""
  },
  "viewer/emotes7tv": {
    title: "DLA WIDZA / <span>EMOTKI 7TV</span>",
    body: emotes7tvPage()
  },
  "vip/commands": {
    title: "DLA WIDZA / <span>KOMENDY</span>",
    body: commandsPage()
  },
  "moderator/commands": {
    title: "MODERACJA / <span>KOMENDY</span>",
    body: commandsPage()
  },

  "viewer/dixper": {
    title: "DLA WIDZA / <span>DIXPER</span>",
    body: dixperPage()
  },
  "viewer/bingo": {
    title: "DLA WIDZA / <span>BINGO - STREAM BOUNTY</span>",
    body: bingoPage()
  },
  "viewer/rewards": {
    title: "DLA WIDZA / <span>NAGRODY</span>",
    body: rewardsPage()
  },

  "viewer/lobby": { title: "DLA WIDZA / <span>JAK DOŁĄCZYĆ DO LOBBY?</span>", body: viewerLobbyPage() },
  "viewer/vip": {
    title: "DLA WIDZA / <span>VIP</span>",
    body: vipPage()
  },
  // Stare adresy VIP pozostają aktywne dla kompatybilności ze wcześniejszymi linkami.
  "vip": { title: "DLA WIDZA / <span>VIP</span>", body: vipPage() },
  "vip/how-to": { title: "DLA WIDZA / <span>VIP</span>", body: vipPage() },
  "vip/benefits": { title: "DLA WIDZA / <span>VIP</span>", body: vipPage() },

  "moderator/team": {
    title: "MODERACJA / <span>NASZA MODERACJA</span>",
    body: moderatorTeamPage()
  },
  "moderator/benefits": {
    title: "MODERACJA / <span>KORZYŚCI</span>",
    body: moderatorBenefitsPage()
  },

  // Stare adresy moderatora pozostają aktywne, ale prowadzą do nowych sekcji.
  "moderator/how-to": {
    title: "MODERACJA / <span>KORZYŚCI</span>",
    body: moderatorBenefitsPage()
  },
  "moderator/rules": {
    title: "MODERACJA / <span>NASZA MODERACJA</span>",
    body: moderatorTeamPage()
  },

  "discord/join": {
    title: "NASZ DISCORD / <span>DOŁĄCZ</span>",
    body: discordJoinPage()
  },
  "discord/channels": {
    title: "NASZ DISCORD / <span>OPIS KANAŁÓW</span>",
    body: discordChannelsPage()
  },

  recommended: {
    title: "SPOŁECZNOŚĆ / <span>POLECANI STREAMERZY</span>",
    body: recommendedStreamersPage()
  },

  downloads: {
    title: "PRZYDATNE / <span>DO POBRANIA</span>",
    // Renderowane leniwie w render(), aby konfiguracja pobrań była już zainicjalizowana.
    body: ""
  },

  partners: {
    title: "WSPÓŁPRACE",
    body: '<div class="container content-wrap partners-page"><div id="matt-partners-page"><div class="matt-partners-loading" role="status">Wczytywanie współprac…</div></div></div>'
  },

  contact: {
    title: "WNIOSKI / <span>KONTAKT</span>",
    body: contactPage()
  }
};


function getCommandFilterDefaults() {
  const route = window.MattRoute.hash.split("?")[0];

  // Każda podstrona komend ustawia własny widok filtrów.
  // Dzięki temu przejście MODERACJA/KOMENDY -> DLA WIDZA/KOMENDY
  // natychmiast wraca do filtrów widza i VIP-a.
  if (route === "#/moderator/commands") {
    return { viewer: false, vip: false, mod: true };
  }

  return { viewer: true, vip: true, mod: false };
}

const EVENT_ONGOING_DB_END = '9999-12-31T23:59:59.000Z';

function isEventDbOngoingEnd(value) {
  return String(value || '').startsWith('9999-12-31');
}

function isEventEnded(event) {
  if (!event || isEventOngoing(event) || !event.endDate) return false;

  // Automatyczne zakończenie: data ORAZ godzina zakończenia muszą minąć.
  // Przykład: 29.08.2026 21:00 -> event kończy się dopiero po 21:00.
  const now = new Date();
  const end = new Date(event.endDate);

  if (Number.isNaN(end.getTime())) return false;

  return now >= end;
}

function isEventOngoing(event) {
  return Boolean(event) && (event.ongoing === true || !event.endDate || isEventDbOngoingEnd(event.endDate));
}

function eventEndStatusHtml(event) {
  if (isEventOngoing(event)) return '<span class="event-ongoing-value"><b>∞</b> W TRAKCIE</span>';
  return `${formatDate(event.endDate)}<div class="event-time"><span>🕒</span> ${formatTime(event.endDate)}</div>`;
}

function generalRulesPage() {
  return `
    <div class="container content-wrap">
      <div class="page-panel rules-showcase">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <div class="rules-hero">
          <div class="rules-hero-badge">OGÓLNY</div>
          <h1>ZASADY, KTÓRE UTRZYMUJĄ <span>DOBRY KLIMAT</span></h1>
          <p>U nas stawiamy na dobrą atmosferę, szacunek i wspólną zabawę. Poniżej znajdziesz 5 najważniejszych zasad, które łatwo zapamiętać i jeszcze łatwiej stosować.</p>
        </div>

        <div class="rules-memory-strip">
          <div class="rules-memory-title">Zapamiętaj w skrócie:</div>
          <div class="rules-memory-tags">
            <span class="rule-scroll-link" data-target="general-rule-atmosphere">ATMOSFERA</span>
            <span class="rule-scroll-link" data-target="general-rule-lobby">LOBBY</span>
            <span class="rule-scroll-link" data-target="general-rule-private">PRYWATNE SPRAWY</span>
            <span class="rule-scroll-link" data-target="general-rule-calm">SPOKÓJ</span>
            <span class="rule-scroll-link" data-target="general-rule-twitch">REGULAMIN TWITCHA</span>
          </div>
        </div>

        <div class="rules-card-grid">
          <section class="rule-card" id="general-rule-atmosphere">
            <div class="rule-card-top"><div class="rule-card-number">01</div><div class="rule-card-icon" aria-hidden="true">🎮</div></div>
            <div class="rule-card-label">ATMOSFERA</div>
            <h2>Baw się dobrze i nie bądź dzbanem</h2>
            <p>Najważniejsza zasada naszej społeczności: bawimy się wspólnie i nie psujemy innym humoru. Szacunek, luz i pozytywna energia zawsze są mile widziane.</p>
          </section>

          <section class="rule-card" id="general-rule-lobby">
            <div class="rule-card-top"><div class="rule-card-number">02</div><div class="rule-card-icon" aria-hidden="true">🎙️</div></div>
            <div class="rule-card-label">LOBBY</div>
            <h2>Gramy tak, aby każdy dobrze się bawił</h2>
            <p>W lobby zachowujemy kulturę. Nie tolerujemy toxic zachowań, wyzwisk, negatywnej atmosfery ani jęczenia w stylu „nie chcę na to grać”. Gramy po to, żeby było przyjemnie wszystkim.</p>
          </section>

          <section class="rule-card" id="general-rule-private">
            <div class="rule-card-top"><div class="rule-card-number">03</div><div class="rule-card-icon" aria-hidden="true">🧩</div></div>
            <div class="rule-card-label">PRYWATNE SPRAWY</div>
            <h2>Prywatne dramy zostawcie dla siebie</h2>
            <p>Jeżeli macie między sobą konflikt, nie przenoście go na stream, Discord ani eventy. Wystarczy dać znać, że razem nie gracie, nie gadacie i nie ma tematu.</p>
          </section>

          <section class="rule-card" id="general-rule-calm">
            <div class="rule-card-top"><div class="rule-card-number">04</div><div class="rule-card-icon" aria-hidden="true">🕊️</div></div>
            <div class="rule-card-label">SPOKÓJ</div>
            <h2>Nie szukamy niepotrzebnych konfliktów</h2>
            <p>Omijamy tematy i zachowania, które najczęściej kończą się spięciami. Chcemy budować miejsce do odpoczynku i zabawy.</p>
          </section>

          <section class="rule-card" id="general-rule-twitch">
            <div class="rule-card-top"><div class="rule-card-number">05</div><div class="rule-card-icon" aria-hidden="true">📜</div></div>
            <div class="rule-card-label">REGULAMIN TWITCHA</div>
            <h2>Przestrzegamy regulaminu Twitcha</h2>
            <p>Jesteśmy częścią platformy Twitch, dlatego obowiązują nas także jej zasady. To podstawa bezpiecznego i spokojnego korzystania z transmisji.</p><a class="twitch-rules-button" href="#/rules/twitch">REGULAMIN TWITCHA <span>→</span></a>
          </section>
        </div>

        <div class="rules-summary-box">
          <h2>Krótko mówiąc</h2>
          <p>Tworzymy społeczność, w której liczy się dobra zabawa, wzajemny szacunek i brak niepotrzebnych konfliktów. Jeśli każdy trzyma się tych 5 zasad, wszystkim jest po prostu przyjemniej.</p>
        </div>
      </div>
    </div>
  `;
}

function discordRulesPage() {
  return `
    <div class="container content-wrap">
      <div class="page-panel rules-showcase discord-rules-page">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <div class="rules-hero">
          <div class="rules-hero-badge">DISCORD</div>
          <h1>JASNE ZASADY, <span>LEPSZA ATMOSFERA</span></h1>
          <p>Nasz Discord ma być miejscem wygodnym do rozmów, wspólnej gry i integracji społeczności. Poniżej znajdziesz zasady przedstawione w przejrzysty sposób — tak, aby dało się je szybko przeczytać i łatwo zapamiętać.</p>
        </div>

        <div class="rules-memory-strip">
          <div class="rules-memory-title">W skrócie najważniejsze:</div>
          <div class="rules-memory-tags">
            <a class="rule-scroll-link" data-target="discord-rule-twitch">ZASADY TWITCHA</a>
            <a class="rule-scroll-link" data-target="discord-rule-stream">🔴 STREAM ON</a>
            <a class="rule-scroll-link" data-target="discord-rule-mentions">NIE NADUŻYWAMY WZMIANEK RÓL</a>
            <a class="rule-scroll-link" data-target="discord-rule-spam">BEZ SPAMU I REKLAM</a>
            <a class="rule-scroll-link" data-target="discord-rule-materials">ODPOWIEDNIE KANAŁY</a>
            <a class="rule-scroll-link" data-target="discord-rule-games">🔎 SZUKAM-DO-GRY</a>
          </div>
        </div>

        <div class="rules-card-grid rules-card-grid-compact">
          <section class="rule-card" id="discord-rule-twitch">
            <div class="rule-card-top"><div class="rule-card-number">01</div><div class="rule-card-icon" aria-hidden="true">📺</div></div>
            <div class="rule-card-label">TWITCH</div>
            <h2>Przestrzegamy zasad Twitcha</h2>
            <p>Na profilach, kanałach tekstowych oraz na kanale głosowym <strong class="stream-pill-inline">🔴 STREAM ON</strong> przestrzegamy regulaminu Twitcha. Nie krytykujemy ani nie podważamy zasad platformy. Dodatkowo obowiązuje nas również regulamin główny społeczności, który określa podstawowe zasady zachowania i wzajemnego szacunku.</p><div class="twitch-rules-actions"><a class="twitch-rules-button" href="#/rules/general">REGULAMIN OGÓLNY <span>→</span></a><a class="twitch-rules-button" href="#/rules/twitch">REGULAMIN TWITCHA <span>→</span></a></div>
          </section>

          <section class="rule-card" id="discord-rule-stream">
            <div class="rule-card-top"><div class="rule-card-number">02</div><div class="rule-card-icon" aria-hidden="true">🎮</div></div>
            <div class="rule-card-label">🔴 STREAM ON</div>
            <h2>To miejsce dla Streamera i jego lobby</h2>
            <p><strong class="stream-pill-inline">🔴 STREAM ON</strong> jest przeznaczony dla aktualnej rozgrywki Streamera oraz jego lobby. Jeżeli nie bierzesz udziału w grze, wybierz inny kanał, aby nie przeszkadzać. Kanał może również służyć do transmisji osób trzecich, dlatego zachowujemy kulturę i nie zakłócamy rozgrywki.</p>
          </section>

          <section class="rule-card" id="discord-rule-mentions">
            <div class="rule-card-top"><div class="rule-card-number">03</div><div class="rule-card-icon" aria-hidden="true">📣</div></div>
            <div class="rule-card-label">WZMIANKI</div>
            <h2>Nie nadużywamy oznaczeń ról</h2>
            <p>Zakazane jest nadużywanie wzmianek ról oraz używanie <span class="mention-pill">@everyone</span> i <span class="mention-pill">@here</span>. Automod nakłada za takie działania automatyczną karę <strong>1 godziny t/o</strong>.</p>
          </section>

          <section class="rule-card" id="discord-rule-spam">
            <div class="rule-card-top"><div class="rule-card-number">04</div><div class="rule-card-icon" aria-hidden="true">🚫</div></div>
            <div class="rule-card-label">SPAM I REKLAMY</div>
            <h2>Dbamy o porządek na kanałach</h2>
            <p>Zabronione jest spamowanie wiadomościami oraz reklamowanie własnych kanałów, serwerów Discord i innych treści bez zgody administracji.</p>
          </section>

          <section class="rule-card" id="discord-rule-materials">
            <div class="rule-card-top"><div class="rule-card-number">05</div><div class="rule-card-icon" aria-hidden="true">🎬</div></div>
            <div class="rule-card-label">ODPOWIEDNIE KANAŁY</div>
            <h2>Każdy materiał trafia w odpowiednie miejsce</h2>
            <p>Materiały publikujemy zgodnie z ich przeznaczeniem. Kanał <span class="discord-channel-chip inline"><span class="channel-icon">🎥</span><span class="channel-name">wideo</span></span> służy do wrzucania waszych filmików, klipów, ciekawych nagrań i materiałów wideo. Klipy z transmisji Streamera oraz prywatne materiały powinny trafiać do odpowiednich miejsc. Spam lub niepasujące treści mogą zostać usunięte.</p>
            <a class="twitch-rules-button" href="#/discord/channels">OPIS NASZYCH KANAŁÓW <span>→</span></a>
          </section>

          <section class="rule-card" id="discord-rule-games">
            <div class="rule-card-top"><div class="rule-card-number">06</div><div class="rule-card-icon" aria-hidden="true">🤝</div></div>
            <div class="rule-card-label">WSPÓLNA GRA</div>
            <h2>Szukamy ekipy w odpowiedni sposób</h2>
            <p>Osoby chętne do wspólnej gry szukamy wyłącznie na kanale <span class="discord-channel-chip inline"><span class="channel-icon">🔎</span><span class="channel-name">szukam-do-gry</span></span>. Dzięki temu łatwiej znaleźć ekipę i utrzymać porządek na pozostałych kanałach.</p>
          </section>
        </div>

        <div class="rules-summary-box">
          <h2>Najważniejsza idea</h2>
          <p>Discord ma być miejscem wygodnym do rozmów, wspólnej gry i integracji społeczności. Szanujemy innych, dbamy o porządek i korzystamy z serwera tak, aby każdy czuł się tutaj dobrze.</p>
        </div>
        </div>
      </div>
    </div>
  `;
}


function discordChannelsPage() {
  return `
    <div class="container content-wrap discord-channels-page">
      <div class="page-panel discord-channels-panel">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <header class="discord-channels-hero">
          <span class="discord-channels-kicker">NASZ DISCORD / OPIS KANAŁÓW</span>
          <h1>GDZIE CO <span>ZNAJDZIESZ?</span></h1>
          <p>Krótka mapa serwera MATT'S WORLD. Sprawdź przeznaczenie kanału, zanim coś wyślesz — dzięki temu łatwiej utrzymać porządek i szybciej znaleźć to, czego szukasz.</p>
          <div class="discord-channels-tags" aria-label="Najważniejsze kategorie">
            <span class="rule-scroll-link discord-channel-jump" data-target="discord-role-twitch">⚙️ KONFIGURACJA</span>
            <span class="rule-scroll-link discord-channel-jump" data-target="discord-role-text">💬 TEKSTOWE</span>
            <span class="rule-scroll-link discord-channel-jump" data-target="discord-role-voice">🔊 GŁOSOWE</span>
            <span class="rule-scroll-link discord-channel-jump" data-target="discord-role-games">🎮 GRY</span>
          </div>
        </header>

        <section class="discord-channel-section" id="discord-role-twitch">
          <div class="discord-section-heading">
            <div>
              <span class="discord-section-number">01</span>
              <h2>TWITCH / KONFIGURACJA</h2>
            </div>
            <p>Najważniejsze informacje i ustawienia serwera.</p>
          </div>

          <div class="discord-channel-list">
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">🔧</span><strong>konfiguracja-tickets</strong></div>
              <p>Dostosuj Discord do swoich potrzeb i utwórz ticket, jeśli chcesz skontaktować się z Moderacją lub Streamerem.</p>
            </article>
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">📣</span><strong>ogłoszenia</strong></div>
              <p>Najważniejsze komunikaty i informacje dotyczące społeczności.</p>
            </article>
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">🔴</span><strong>live-alert</strong></div>
              <p>Powiadomienia o startujących transmisjach.</p>
            </article>
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">🚫</span><strong>regulamin</strong></div>
              <p>Zbiór zasad obowiązujących na naszym Discordzie.</p>
            </article>
          </div>
        </section>

        <section class="discord-channel-section" id="discord-role-text">
          <div class="discord-section-heading">
            <div>
              <span class="discord-section-number">02</span>
              <h2>TEXT CHANNELS</h2>
            </div>
            <p>Rozmowy, materiały społeczności i przydatne informacje.</p>
          </div>

          <div class="discord-channel-list">
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">💬</span><strong>ogólny</strong></div>
              <p>Główne miejsce do luźnych rozmów na każdy temat.</p>
            </article>
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">🔎</span><strong>szukam-do-gry</strong></div>
              <p>Szukasz ekipy do wspólnej gry? Napisz tutaj. Kanał możesz wyłączyć w konfiguracji, jeśli go nie potrzebujesz.</p>
            </article>
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">📷</span><strong>zdjęcia-grafika</strong></div>
              <p>Miejsce na zdjęcia i grafiki, którymi chcesz się pochwalić na dłużej. Zwykłe lub mało wyróżniające się materiały oraz wiadomości tekstowe mogą zostać usunięte po 24 godzinach.</p>
            </article>
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">🎨</span><strong>wasze-arcydzieła</strong></div>
              <p>Pochwal się własną twórczością — nie tylko grafiką. Projekty, rękodzieło, muzyka i inne kreatywne prace są mile widziane.</p>
            </article>
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">🤣</span><strong>memy</strong></div>
              <p>Ciekawe i zabawne memy znalezione w Internecie.</p>
            </article>
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">🎥</span><strong>wideo</strong></div>
              <p>Wasze klipy, materiały znajomych, klipy z Twitcha i inne ciekawe filmiki.</p>
            </article>
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">🎬</span><strong>matt-klip</strong></div>
              <p>Kanał przeznaczony wyłącznie na klipy z transmisji MatthevC.</p>
            </article>
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">💲</span><strong>promocje</strong></div>
              <p>Ciekawe promocje związane z grami, sprzętem komputerowym i szeroko pojętym IT.</p>
            </article>
          </div>
        </section>

        <section class="discord-channel-section" id="discord-role-voice">
          <div class="discord-section-heading">
            <div>
              <span class="discord-section-number">03</span>
              <h2>VOICE ROOM</h2>
            </div>
            <p>Kanały do rozmów, wspólnej gry i transmisji.</p>
          </div>

          <div class="discord-channel-list voice-list">
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">⌛</span><strong>POCZEKALNIA</strong></div>
              <p>Kanał oczekujący. Wejdź tutaj, jeśli chcesz zostać przeniesiony na <strong>STREAM ON</strong>.</p>
            </article>
            <article class="discord-channel-row featured">
              <div class="discord-channel-name"><span class="discord-channel-symbol">🔴</span><strong>STREAM ON</strong></div>
              <p>Kanał używany podczas transmisji. Prowadzącym nie zawsze musi być MatthevC — dlatego przed wejściem warto sprawdzić, kto aktualnie streamuje.</p>
            </article>
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">🎧</span><strong>Global Voice</strong></div>
              <p>Luźne rozmowy o wszystkim — bez konieczności grania w konkretną grę.</p>
            </article>
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">➕</span><strong>Add Voice</strong></div>
              <p>Tworzy prywatny kanał głosowy. Zwykle korzystają z niego składy podczas gry, więc osoby oglądające prywatną transmisję prosimy, aby nie przeszkadzały w trakcie rozgrywki. Na luźne rozmowy najlepiej poczekać do lobby. 😉</p>
            </article>
          </div>
        </section>

        <section class="discord-channel-section" id="discord-role-games">
          <div class="discord-section-heading">
            <div>
              <span class="discord-section-number">04</span>
              <h2>DEAD BY DAYLIGHT / INNE GRY</h2>
            </div>
            <p>Aktualności, kody i materiały pomocne podczas gry.</p>
          </div>

          <div class="discord-channel-list">
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">🛠️</span><strong>nowości</strong></div>
              <p>Nowe posty i aktualności z Instagrama lub X związane z Dead by Daylight.</p>
            </article>
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">🔑</span><strong>kodziki</strong></div>
              <p>Aktywne kody do Dead by Daylight, którymi warto podzielić się z innymi.</p>
            </article>
            <article class="discord-channel-row">
              <div class="discord-channel-name"><span class="discord-channel-symbol">📚</span><strong>poradnik</strong></div>
              <p>Przydatne strony, konfiguracje i poradniki, które mogą ułatwić grę lub pomóc w jej lepszym zrozumieniu.</p>
            </article>
          </div>
        </section>

      </div>
    </div>
  `;
}

function vipRulesRulesPage() {
  return `
    <div class="container content-wrap">
      <div class="page-panel rules-showcase vip-rules-page">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <div class="rules-hero">
          <div class="rules-hero-badge">VIP</div>
          <h1>VIP TO <span>WYRÓŻNIENIE I ZAUFANIE</span></h1>
          <p>Ranga VIP to nie tylko dodatkowe możliwości, ale też zaufanie, które budujemy wobec aktywnych i pozytywnych osób w naszej społeczności. Poniżej znajdziesz najważniejsze zasady związane z tą rangą.</p>
        </div>

        <div class="rules-memory-strip">
          <div class="rules-memory-title">VIP w skrócie:</div>
          <div class="rules-memory-tags">
            <span>AKTYWNOŚĆ</span>
            <span>ZAUFANIE</span>
            <span>7TV</span>
            <span>REGULARNA OBECNOŚĆ</span>
          </div>
        </div>

        <div class="channel-legend-box narrow">
          <div class="channel-legend-title">Najważniejsze miejsca dla VIP-ów</div>
          <div class="channel-legend-grid">
            <span class="discord-channel-chip voice"><span class="channel-icon">🔊</span><span class="channel-name">POCZEKALNIA</span></span>
            <span class="discord-channel-chip voice"><span class="channel-icon">🔴</span><span class="channel-name">STREAM ON</span></span>
            <span class="mention-pill">MatthevC</span>
          </div>
        </div>

        <div class="rules-card-grid">
          <section class="rule-card" id="event-rule-account">
            <div class="rule-card-top"><div class="rule-card-number">01</div><div class="rule-card-icon" aria-hidden="true">⭐</div></div>
            <div class="rule-card-label">PRZYZNANIE RANGI</div>
            <h2>VIP otrzymują osoby aktywne i pomocne</h2>
            <p>Ranga ta jest przyznawana osobom, które często bywają na transmisjach, aktywnie uczestniczą w społeczności, są pomocne i udzielają się również na Discordzie.</p>
          </section>

          <section class="rule-card" id="event-rule-reward">
            <div class="rule-card-top"><div class="rule-card-number">02</div><div class="rule-card-icon" aria-hidden="true">🔴</div></div>
            <div class="rule-card-label">DOSTĘP DO STREAM ON</div>
            <h2>VIP może wejść bez Poczekalni — ale z głową</h2>
            <p>VIP-y mogą wejść na <span class="discord-channel-chip inline voice"><span class="channel-icon">🔴</span><span class="channel-name">STREAM ON</span></span> bez przechodzenia przez <span class="discord-channel-chip inline voice"><span class="channel-icon">🔊</span><span class="channel-name">POCZEKALNIA</span></span>. To przywilej oparty na zaufaniu — nie wchodzimy tam z błahostkami ani bez zgody Streamera. Nagminne nadużywanie może skutkować utratą VIP-a.</p>
          </section>

          <section class="rule-card" id="event-rule-fair">
            <div class="rule-card-top"><div class="rule-card-number">03</div><div class="rule-card-icon" aria-hidden="true">😄</div></div>
            <div class="rule-card-label">EMOTKI 7TV</div>
            <h2>Możesz dostać możliwość dodawania emotek</h2>
            <p>Każdy VIP może uzyskać możliwość dodawania emotek 7TV. Jeśli chcesz mieć taką opcję, napisz do <span class="mention-pill">MatthevC</span>, a uprawnienie zostanie przypisane ręcznie.</p>
          </section>

          <section class="rule-card" id="event-rule-shipping">
            <div class="rule-card-top"><div class="rule-card-number">04</div><div class="rule-card-icon" aria-hidden="true">📅</div></div>
            <div class="rule-card-label">AKTYWNOŚĆ</div>
            <h2>Brak aktywności może oznaczać utratę rangi</h2>
            <p>Ranga VIP jest odbierana przy około trzech tygodniach nieobecności. Jeśli jednak ponownie wrócisz do częstej aktywności, istnieje możliwość przywrócenia rangi.</p>
          </section>
        </div>

        <div class="rules-summary-box">
          <h2>VIP to coś więcej niż plakietka</h2>
          <p>Ta ranga jest wyróżnieniem dla osób, które realnie budują klimat naszej społeczności. Dlatego zależy nam, aby korzystać z niej odpowiedzialnie i z szacunkiem do pozostałych osób.</p>
        </div>
      </div>
    </div>
  `;
}

function eventRulesPage() {
  return `
    <div class="container content-wrap">
      <div class="page-panel rules-showcase event-rules-page">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <div class="rules-hero">
          <div class="rules-hero-badge">EVENTY</div>
          <h1>GRAMY FAIR I <span>DBAMY O DOBRĄ ZABAWĘ</span></h1>
          <p>Eventy i rozdania mają być przyjemne dla całej społeczności. Dlatego zasady są proste: jedno konto, uczciwy udział, rozsądny kontakt po wygranej i odrobina cierpliwości.</p>
        </div>

        <div class="rules-memory-strip">
          <div class="rules-memory-title">5 rzeczy do zapamiętania:</div>
          <div class="rules-memory-tags">
            <a class="rule-scroll-link" data-target="event-rule-account">JEDNO KONTO</a>
            <a class="rule-scroll-link" data-target="event-rule-reward">14 DNI NA DANE</a>
            <a class="rule-scroll-link" data-target="event-rule-fair">GRAMY FAIR</a>
            <a class="rule-scroll-link" data-target="event-rule-shipping">DO 3 MIESIĘCY NA WYSYŁKĘ</a>
            <a class="rule-scroll-link" data-target="event-rule-consequences">ZASADY = UDZIAŁ</a>
          </div>
        </div>

        <div class="event-rules-timeline">
          <div class="event-rule-step">
            <span class="event-rule-step-icon">🏆</span>
            <div><strong>WYGRYWASZ</strong><small>Gratulacje!</small></div>
          </div>
          <span class="event-rule-arrow">→</span>
          <div class="event-rule-step">
            <span class="event-rule-step-icon">📩</span>
            <div><strong>14 DNI</strong><small>Na przesłanie danych</small></div>
          </div>
          <span class="event-rule-arrow">→</span>
          <div class="event-rule-step">
            <span class="event-rule-step-icon">📦</span>
            <div><strong>DO 3 MIESIĘCY</strong><small>Na wysyłkę nagrody</small></div>
          </div>
        </div>

        <div class="rules-card-grid">
          <section class="rule-card" id="event-rule-account">
            <div class="rule-card-top"><div class="rule-card-number">01</div><div class="rule-card-icon" aria-hidden="true">👤</div></div>
            <div class="rule-card-label">UCZCIWY UDZIAŁ</div>
            <h2>Jedna osoba = jedno konto</h2>
            <p>Zabronione jest tworzenie fikcyjnych kont oraz korzystanie z wielu kont w celu zwiększenia swoich szans. Wykrycie takiego działania przez bota może skutkować <strong>stałym wykluczeniem z przyszłych rozdań</strong>.</p>
          </section>

          <section class="rule-card" id="event-rule-reward">
            <div class="rule-card-top"><div class="rule-card-number">02</div><div class="rule-card-icon" aria-hidden="true">📦</div></div>
            <div class="rule-card-label">ODBIÓR NAGRODY</div>
            <h2>Masz 2 tygodnie na przesłanie danych</h2>
            <p>Jeżeli wygrasz fizyczną nagrodę, w ciągu <strong>14 dni</strong> prześlij w wiadomości prywatnej: numer paczkomatu, miejscowość oraz numer telefonu lub e-mail potrzebny do odbioru paczki. Brak kontaktu oznacza przekazanie nagrody na kolejne rozdanie.</p>
          </section>

          <section class="rule-card" id="event-rule-fair">
            <div class="rule-card-top"><div class="rule-card-number">03</div><div class="rule-card-icon" aria-hidden="true">🎲</div></div>
            <div class="rule-card-label">ZASADY KONKURSU</div>
            <h2>Nie wymuszamy zmian w trakcie zabawy</h2>
            <p>Jeżeli nie odpowiada Ci sposób przeprowadzenia konkretnego konkursu lub rozdania, po prostu nie bierz w nim udziału. Nie wymuszamy zmian i nie psujemy zabawy pozostałym osobom.</p>
          </section>

          <section class="rule-card" id="event-rule-shipping">
            <div class="rule-card-top"><div class="rule-card-number">04</div><div class="rule-card-icon" aria-hidden="true">🚚</div></div>
            <div class="rule-card-label">WYSYŁKA</div>
            <h2>Na wysyłkę przewidujemy do 3 miesięcy</h2>
            <p>Nagrody będą wysyłane w ciągu maksymalnie <strong>3 miesięcy</strong>. Prosimy o cierpliwość — uporczywe upominanie się i spamowanie w sprawie nagrody może skutkować <strong>rezygnacją z nagrody</strong>.</p>
          </section>

          <section class="rule-card event-rule-card-wide" id="event-rule-consequences">
            <div class="rule-card-top"><div class="rule-card-number">05</div><div class="rule-card-icon" aria-hidden="true">⚖️</div></div>
            <div class="rule-card-label">KONSEKWENCJE</div>
            <h2>Złamanie zasad = odsunięcie od najbliższego rozdania</h2>
            <p>Za złamanie regulaminu osoba zostaje odsunięta od najbliższego rozdania. Przy poważniejszych lub powtarzających się naruszeniach mogą obowiązywać także konsekwencje wskazane przy konkretnej zasadzie.</p>
          </section>
        </div>

        <div class="rules-summary-box event-rules-summary">
          <h2>Najprościej?</h2>
          <p>Nie kombinuj z kontami, pilnuj terminu po wygranej, daj organizatorom czas na wysyłkę i baw się zgodnie z zasadami. Dzięki temu eventy pozostają uczciwe i przyjemne dla wszystkich.</p>
        </div>
      </div>
    </div>
  `;
}

function gamePickRulesPage() {
  return `
    <div class="container content-wrap">
      <div class="page-panel rules-showcase game-picks-page">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <div class="rules-hero">
          <div class="rules-hero-badge">WYBÓR DO WSPÓLNYCH GIER</div>
          <h1>KTO MA <span>PIERWSZEŃSTWO DO GRY?</span></h1>
          <p>Żeby uniknąć nieporozumień i zachować porządek podczas wspólnych rozgrywek, obowiązuje poniższa kolejność wyboru osób do lobby. Im wyżej na liście, tym większy priorytet wejścia do wspólnej gry.</p>
        </div>

        <div class="rules-memory-strip">
          <div class="rules-memory-title">Najkrócej:</div>
          <div class="rules-memory-tags">
            <span class="rule-scroll-link" data-target="game-pick-order">JASNA KOLEJNOŚĆ</span>
            <span class="rule-scroll-link" data-target="game-pick-order">PRIORYTET ZA WSPARCIE</span>
            <span class="rule-scroll-link" data-target="game-pick-order">BEZ SPIN</span>
            <span class="rule-scroll-link" data-target="game-pick-order">CZYTELNE ZASADY</span>
          </div>
        </div>

        <div class="pick-order-board" id="game-pick-order">
          <div class="pick-order-intro">Kolejność wyboru osób do wspólnych gier</div>
          <div class="pick-order-list">
            <div class="pick-order-item priority-1"><div class="pick-order-rank">1</div><div class="pick-order-text"><strong>Osoba wykupująca wybór gry</strong><span>Najwyższy priorytet — jeśli ktoś wykupił wybór gry, jego miejsce jest rozpatrywane w pierwszej kolejności.</span></div></div>
            <div class="pick-order-item priority-2"><div class="pick-order-rank">2</div><div class="pick-order-text"><strong>Top donatorzy</strong><span>Osoby najmocniej wspierające kanał finansowo mają bardzo wysoki priorytet wejścia.</span></div></div>
            <div class="pick-order-item priority-3"><div class="pick-order-rank">3</div><div class="pick-order-text"><strong>First Subskrybenci</strong><span>Wysoka pozycja dla osób, które wspierają kanał jako subskrybenci w wyjątkowy sposób.</span></div></div>
            <div class="pick-order-item priority-4"><div class="pick-order-rank">4</div><div class="pick-order-text"><strong>Subskrybenci</strong><span>Stałe wsparcie kanału również przekłada się na wyższe pierwszeństwo przy wspólnych grach.</span></div></div>
            <div class="pick-order-item priority-5"><div class="pick-order-rank">5</div><div class="pick-order-text"><strong>VIP</strong><span>Aktywni i wyróżnieni członkowie społeczności także mają zwiększony priorytet.</span></div></div>
            <div class="pick-order-item priority-6"><div class="pick-order-rank">6</div><div class="pick-order-text"><strong>Osoby obserwujące ponad 3 miesiące</strong><span>Dłuższa obecność i lojalność wobec społeczności mają znaczenie przy doborze do gier.</span></div></div>
            <div class="pick-order-item priority-7"><div class="pick-order-rank">7</div><div class="pick-order-text"><strong>Osoby obserwujące</strong><span>Regularni widzowie nadal są mile widziani — po prostu znajdują się niżej w kolejności priorytetów.</span></div></div>
            <div class="pick-order-item priority-8"><div class="pick-order-rank">8</div><div class="pick-order-text"><strong>Koledzy kolegów</strong><span>Osoby spoza stałej społeczności również mogą dołączyć, ale są dobierane na samym końcu listy priorytetów.</span></div></div>
          </div>
        </div>

        <div class="rules-summary-box">
          <h2>Po co ta kolejność?</h2>
          <p>Ta lista pomaga uniknąć chaosu, niepotrzebnych dyskusji i poczucia niesprawiedliwości. Dzięki temu każdy wie, jak wygląda dobór do lobby i na jakiej zasadzie przyznawany jest priorytet.</p>
        </div>
      </div>
    </div>
  `;
}

function twitchRulesPage() {
  return `
    <div class="container content-wrap">
      <div class="page-panel rules-showcase twitch-rules-page twitch-rules-minimal">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <div class="rules-hero">
          <div class="rules-hero-badge">TWITCH</div>
          <h1>PROSTO: <span>SZANUJ INNYCH I ZASADY TWITCHA</span></h1>
          <p>Podczas transmisji obowiązują zasady naszej społeczności oraz oficjalny regulamin Twitcha. Poniżej znajdziesz najważniejsze zasady, których przestrzegamy.</p>
        </div>

        <div class="rules-card-grid twitch-minimal-grid">
          <section class="rule-card">
            <div class="rule-card-top"><div class="rule-card-number">01</div><div class="rule-card-icon" aria-hidden="true">📜</div></div>
            <div class="rule-card-label">ZASADY SPOŁECZNOŚCI</div>
            <h2>Przestrzegamy regulaminu ogólnego</h2>
            <p>Oprócz zasad Twitcha obowiązuje nas także regulamin ogólny MATT'S WORLD. Dbamy o dobrą atmosferę, wzajemny szacunek i odpowiednie zachowanie.</p>
          </section>

          <section class="rule-card">
            <div class="rule-card-top"><div class="rule-card-number">02</div><div class="rule-card-icon" aria-hidden="true">🛡️</div></div>
            <div class="rule-card-label">BEZPIECZEŃSTWO</div>
            <h2>Bez treści zakazanych i szkodliwych</h2>
            <p>Zakazane są m.in. nieodpowiednie treści 18+, spam, scam, ujawnianie cudzych danych oraz inne zachowania zabronione przez Twitch.</p>
          </section>

          <section class="rule-card">
            <div class="rule-card-top"><div class="rule-card-number">03</div><div class="rule-card-icon" aria-hidden="true">⚖️</div></div>
            <div class="rule-card-label">MODERACJA</div>
            <h2>Moderacja może reagować od razu</h2>
            <p>Łamanie zasad może skutkować usunięciem wiadomości, timeoutem lub banem — zależnie od sytuacji i skali naruszenia.</p>
          </section>
        </div>

        <section class="twitch-download-box">
          <div>
            <div class="rule-card-label">PLIK DO POBRANIA</div>
            <h2>Lista niedozwolonych słów i zwrotów</h2>
            <p>Jeśli potrzebujesz bardziej szczegółowej listy do moderacji, pobierz ją jako osobny plik. Jej treść nie jest wyświetlana na tej stronie.</p>
          </div>
          <a class="download-rules-btn" href="downloads/twitch-zakazane-slowa-i-zwroty.txt" download>POBIERZ LISTĘ ↓</a>
        </section>

        <section class="twitch-official-mini">
          <div>
            <div class="rule-card-label">OFICJALNE ZASADY</div>
            <h2>Pełne zasady znajdziesz na Twitchu</h2>
          </div>
          <div class="official-links-list compact">
            <a class="official-link-card" href="https://legal.twitch.com/en/legal/community-guidelines/" target="_blank" rel="noopener">
              <strong>Community Guidelines</strong>
              <span>Oficjalne zasady społeczności Twitcha</span>
            </a>
            <a class="official-link-card" href="https://legal.twitch.com/en/legal/terms-of-service/" target="_blank" rel="noopener">
              <strong>Terms of Service</strong>
              <span>Warunki korzystania z Twitcha</span>
            </a>
          </div>
        </section>
      </div>
    </div>
  `;
}

function rulesPage(title, subtitle) {
  return `
    <div class="container content-wrap">
      <div class="page-panel">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>
        <h1>${title}</h1>
        <p>${subtitle}</p>
        <div class="notice">To jest gotowe miejsce na właściwą treść regulaminu. W kolejnym kroku możemy wkleić Twój aktualny regulamin i odpowiednio go sformatować.</div>
        <h2>§ 1. POSTANOWIENIA OGÓLNE</h2>
        <p>1. Szanuj innych członków społeczności.<br>2. Stosuj się do zasad platformy Twitch oraz Discord.<br>3. Zakazane są działania mające na celu celowe utrudnianie działania społeczności.</p>
        <h2>§ 2. KULTURA WYPOWIEDZI</h2>
        <p>Wszelkie spory rozwiązujemy bez obrażania innych osób. Moderacja może reagować na zachowania szkodliwe dla społeczności.</p>
        <h2>§ 3. MODERACJA</h2>
        <p>Decyzje moderacji podejmowane są w celu utrzymania porządku. W przypadku pytań lub odwołań należy skontaktować się z odpowiednią osobą.</p>
      </div>
    </div>
  `;
}

function viewerLobbyPage() {
  const limits = [['Nowy widz',2],['Widz powyżej 7 dni',3],['Widz powyżej 30 dni',4],['Subskrybent',6],['VIP / Moderator',6],['VIP / Moderator + Subskrybent',10]];
  const example = (file, alt) => `<button class="lobby-guide-image" type="button" data-image-preview="assets/pictures/lobby-guide/${file}" data-image-alt="${alt}"><img src="assets/pictures/lobby-guide/${file}" alt="${alt}" loading="lazy"><small>↗ Powiększ przykład</small></button>`;
  return `<div class="container content-wrap lobby-guide"><div class="page-panel">
    <a class="back-link" href="#/">← WRÓĆ NA START</a>
    <div class="vip-hero"><div class="lobby-guide-icon" aria-hidden="true">🎮</div><div><h1>JAK DOŁĄCZYĆ DO <span>LOBBY?</span></h1><p>Chcesz zagrać ze mną na transmisji? Dołącz do kolejki — MATT LOBBY zajmie się resztą!</p></div></div>
    <section class="lobby-guide-section"><div class="vip-card-number">01 / WSPÓLNE GRY</div><h2>DOŁĄCZ W 3 KROKACH</h2>
    <div class="lobby-guide-steps"><article class="vip-card"><div class="vip-card-number">KROK 1</div><h3>Dołącz do kolejki</h3><p>Wpisz na czacie Twitch jedną z komend:</p><div class="lobby-guide-commands"><code>!jachcem</code><code>!jachce</code><code>!join</code></div></article><article class="vip-card"><div class="vip-card-number">KROK 2</div><h3>Sprawdź pozycję</h3><p>Bot doda Cię do kolejki. Swoje miejsce sprawdzisz komendą:</p><div class="lobby-guide-commands"><code>!pozycja</code><code>!checkQueue</code></div></article><article class="vip-card"><div class="vip-card-number">KROK 3</div><h3>Poczekaj na swoją kolej</h3><p>Po rozegraniu ustalonej liczby meczów bot zaprosi kolejne osoby. Bądź cierpliwy — miejsce się zwolni!</p></article></div>
    <div class="lobby-guide-example"><div><h3>Tak wygląda to na czacie</h3><p>Bot potwierdzi dołączenie do kolejki, a następnie poinformuje o aktualnym lobby.</p><a class="lobby-guide-link" href="#/viewer/commands">ZOBACZ WSZYSTKIE KOMENDY →</a></div>${example('chat.webp','Przykład dołączenia do kolejki i aktualnego lobby na czacie')}</div></section>
    <section class="lobby-guide-section"><div class="vip-card-number">02 / LIMITY</div><h2>ILE MECZÓW MOGĘ ZAGRAĆ?</h2><div class="lobby-guide-limits">${limits.map(([name,n])=>`<div class="vip-card lobby-guide-limit"><strong>${name}</strong><b>${n}</b><small>${n===2||n===3||n===4?'mecze':'meczów'}</small></div>`).join('')}</div><div class="notice vip-note"><strong>VIP i moderator są traktowani tak samo przez bota.</strong><br>Po wykorzystaniu limitu możesz ponownie wpisać <code>!jachcem</code> i poczekać na swoją kolej.</div></section>
    <section class="lobby-guide-section"><div class="vip-card-number">03 / KOMFORT GRY</div><h2>NIE CHCESZ GRAĆ Z KONKRETNĄ OSOBĄ?</h2><p>Nie każdy musi się ze sobą dogadywać. Dlatego MATT LOBBY obsługuje konflikty — po zatwierdzeniu zgłoszenia bot nie dobierze Was do jednego lobby.</p><div class="lobby-guide-example lobby-guide-conflict"><div><h3>Jak zgłosić konflikt?</h3><ol><li>Przejdź do WNIOSKI / KONTAKT.</li><li>Wybierz temat „Informacja — z kim nie chcę grać”.</li><li>Podaj nick gracza i opisz sprawę.</li><li>Poczekaj na kontakt ode mnie. Osobiście zweryfikuję zgłoszenie i potwierdzę, czy konflikt został dodany.</li></ol><a class="lobby-guide-link" href="#/contact">ZGŁOŚ KONFLIKT →</a></div>${example('contact.webp','Formularz zgłoszenia konfliktu w grze')}</div>
    <div class="notice vip-note"><strong>Kto ma pierwszeństwo?</strong><br>Liczy się kolejność dołączenia do kolejki. Jeśli osoby objęte konfliktem zapiszą się w tym samym lub bardzo zbliżonym czasie, pierwszeństwo ma osoba, która nie zgłaszała tego konfliktu.</div></section>
    <section class="lobby-guide-section"><div class="vip-card-number">04 / PRZYKŁADY</div><h2>CO JEŚLI ZOSTAŁO JEDNO WOLNE MIEJSCE?</h2><p>Osoba pierwsza w kolejce ma konflikt z graczem, który jest już w lobby.</p><div class="vip-section-grid"><article class="vip-card"><div class="vip-card-number">SYTUACJA A</div><h3>Nikt inny nie czeka</h3><div class="lobby-guide-flow"><span>Gracz w lobby</span><b>✕</b><span>Gracz w konflikcie</span></div><p>Bot nie połączy tych osób. Zagramy z losowym graczem, a osoba w kolejce poczeka.</p></article><article class="vip-card"><div class="vip-card-number">SYTUACJA B</div><h3>Ktoś jeszcze czeka</h3><div class="lobby-guide-flow"><span>Gracz w konflikcie czeka</span><b>→</b><span>Kolejny zgodny gracz wchodzi</span></div><p>Bot wybierze kolejną osobę bez konfliktu z lobby. Pominięty gracz poczeka na zakończenie meczów osoby, z którą ma konflikt.</p></article></div><p class="lobby-guide-foot">Ta zasada działa w obie strony — niezależnie od tego, kto zgłosił konflikt.</p></section>
    </div></div>`;
}

function vipPage() {
  return `
    <div class="container content-wrap vip-page">
      <div class="page-panel">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>
        <div class="vip-hero">
          <div class="vip-badge-media">
            <img class="vip-badge-image" src="assets/pictures/vip/twitch-vip-badge-custom.png" alt="Ikona VIP Twitch" loading="lazy">
          </div>
          <div>
            <h1>DLA WIDZA / <span>VIP</span></h1>
            <p>VIP-a u naszej społeczności nie kupujesz. To wyróżnienie dla osób, które są aktywną i pozytywną częścią MATT'S WORLD.</p>
          </div>
        </div>

        <div class="vip-section-grid">
          <section class="vip-card">
            <div class="vip-card-number">01</div>
            <h2 id="vip-get-section">JAK ZOSTAĆ VIPEM?</h2>
            <p>Aby otrzymać VIP-a, wystarczy że:</p>
            <ul>
              <li>Będziesz często wpadać na transmisje oraz będziesz aktywny na czacie.</li>
              <li>Chętnie zagrasz wraz z Mattem w jednym lobby.</li>
              <li>Jesteś aktywnym subskrybentem lub wspierasz nas w inny sposób, przekazując Bitsy, donate’y lub boostując nasz serwer Discord.</li>
              <li>Będziesz uczestniczyć w różnych eventach, np. CROSSOWE 2vs8.</li>
              <li>Będziesz aktywny na Discordzie MATT'S WORLD.</li>
              <li>Chętnie grasz z osobami w naszym community i nie jesteś osobą konfliktową.</li>
              <li>Bonusem będzie pomoc nowym widzom lub graczom w naszym community.</li>
            </ul>
          </section>

          <section class="vip-card vip-card-warning">
            <div class="vip-card-number">02</div>
            <h2 id="vip-lose-section">JAK MOGĘ STRACIĆ VIP-A?</h2>
            <ul>
              <li>Przez 3 tygodnie nie pojawisz się na naszych transmisjach.</li>
              <li>Zaczniesz konfliktować się z innymi osobami.</li>
              <li>Wyjdziesz z naszego Discorda lub dasz unfollow MatthevC.</li>
              <li>Przestaniesz być aktywny na Discordzie przez ponad 2 miesiące.</li>
              <li>Nagminnie będziesz wchodzić na kanał STREAM ON podczas transmisji bez wiedzy osoby transmitującej.</li>
              <li>Nagminnie będziesz łamać regulamin.</li>
            </ul>
          </section>
        </div>

        <div class="notice vip-note">
          <strong>Masz trudniejszą sytuację?</strong><br>
          Jeżeli zależy Ci na VIP-ie, ale przez jakiś czas nie możesz być aktywny, daj nam znać — nawet w wiadomości prywatnej. Zawsze możemy porozmawiać.
        </div>

        <section class="vip-benefits">
          <div class="vip-card-number">03</div>
          <h2 id="vip-benefits-section">JAKIE MOŻLIWOŚCI MA VIP?</h2>
          <div class="vip-benefit-list">
            <div class="vip-benefit"><span>01</span><p><strong>STREAM ON</strong><br>VIP może wejść sam na kanał STREAM ON, pomijając POCZEKALNIĘ.</p></div>
            <div class="vip-benefit"><span>02</span><p><strong>DODATKOWE KOMENDY</strong><br>VIP otrzymuje dostęp do dodatkowych komend na chacie.</p></div>
            <div class="vip-benefit"><span>03</span><p><strong>EMOTKI 7TV</strong><br>Dla chętnych VIP-ów możliwość dostępu do emotek 7TV na kanale MatthevC.</p></div>
            <div class="vip-benefit"><span>04</span><p><strong>DODATKOWE KANAŁY DISCORD</strong><br>VIP może otrzymać dostęp do dodatkowych kanałów, np. z polecanymi i przetestowanymi narzędziami online.</p></div>
            <div class="vip-benefit"><span>05</span><p><strong>PIERWSZEŃSTWO DO LOBBY</strong><br>VIP ma pierwszeństwo do lobby podczas wspólnych gier.</p></div>
          </div>
        </section>
      </div>
    </div>
  `;
}



function moderatorTeamPage() {
  const cards = MODERATOR_TEAM.map((moderator, index) => `
    <article class="moderator-card">
      <div class="moderator-photo-wrap">
        <img class="moderator-photo" src="${moderator.image}" alt="Tymczasowy portret moderatora ${moderator.name}" loading="lazy">
        <div class="moderator-photo-index">0${index + 1}</div>
      </div>
      <div class="moderator-card-body">
        <div class="moderator-name-row">
          <h2>${moderator.name}</h2>
          <span class="moderator-role">${moderator.role}</span>
        </div>
        <p>${moderator.description}</p>
        <div class="moderator-links">
          <a class="moderator-social moderator-twitch" href="${moderator.twitch}" target="_blank" rel="noopener">
            <span>TWITCH</span><strong>${moderator.name}</strong><b>↗</b>
          </a>
          <div class="moderator-social moderator-discord">
            <span>DISCORD</span><strong>${moderator.discord}</strong>
          </div>
        </div>
      </div>
    </article>
  `).join("");

  return `
    <div class="container content-wrap moderator-page">
      <div class="page-panel moderator-panel">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <section class="moderator-team-hero">
          <div class="moderator-kicker">MODERATORZY MATT'S WORLD</div>
          <h1>NASZA <span>MODERACJA</span></h1>
          <p>To osoby, które pomagają utrzymać dobrą atmosferę, reagują wtedy, gdy jest to potrzebne, i wspierają naszą społeczność zarówno podczas transmisji, jak i poza nią.</p>
        </section>

        <div class="moderator-grid">${cards}</div>

      </div>
    </div>
  `;
}

function moderatorBenefitsPage() {
  return `
    <div class="container content-wrap moderator-page">
      <div class="page-panel moderator-panel">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <section class="moderator-benefits-hero">
          <div class="moderator-kicker">DOŁĄCZ DO EKIPY</div>
          <h1>MODERACJA / <span>KORZYŚCI</span></h1>
          <p>Moderacja to przede wszystkim zaufanie i odpowiedzialność, ale chcemy też realnie doceniać osoby, które regularnie pomagają przy naszej społeczności.</p>
        </section>

        <section class="moderator-recruit-card">
          <div class="moderator-recruit-number">01</div>
          <div class="moderator-recruit-content">
            <span class="moderator-section-label">REKRUTACJA</span>
            <h2>JAK ZOSTAĆ MODERATOREM?</h2>
            <p>Jeżeli jesteś osobą mało konfliktową i lubisz przebywać u nas na transmisjach, wyślij zgłoszenie przez <strong>KONTAKT/WNIOSKI</strong> i napisz, w czym mógłbyś nas wesprzeć oraz dlaczego akurat chcesz być u nas Moderatorem.</p>
          </div>
          <a class="moderator-cta moderator-cta-solid" href="#/contact">WYŚLIJ ZGŁOSZENIE →</a>
        </section>

        <section class="moderator-benefits-block">
        <div class="moderator-benefits-heading">
          <div>
            <span class="moderator-section-label">CO OFERUJEMY</span>
            <h2>JAKIE SĄ KORZYŚCI Z BYCIA MODERATOREM U NAS?</h2>
          </div>
          <p>Najbardziej aktywne osoby chcemy nagradzać nie tylko rangą, ale też konkretnymi benefitami i wspólnym czasem.</p>
        </div>

        <div class="moderator-benefits-grid">
          <article class="moderator-benefit-card">
            <span class="moderator-benefit-number">01</span>
            <div>
              <h3>BONY, BILETY I ATRAKCJE</h3>
              <p>Dla aktywnych moderatorów na Discordzie i Twitchu przewidujemy bony do różnych sklepów, np. Empik czy Sizeer, bilety do kin lub inne atrakcje.</p>
            </div>
          </article>

          <article class="moderator-benefit-card">
            <span class="moderator-benefit-number">02</span>
            <div>
              <h3>SPOTKANIA IRL</h3>
              <p>W ciągu roku organizujemy przynajmniej dwa spotkania IRL dla Moderacji, wraz z możliwością nocowanki dla chętnych.</p>
            </div>
          </article>

          <article class="moderator-benefit-card">
            <span class="moderator-benefit-number">03</span>
            <div>
              <h3>TWITCH — PORADNIKI I UDOGODNIENIA</h3>
              <p>Udostępniamy zestaw poradników pomagających rozpocząć własną przygodę z Twitchem oraz rozwiązania i udogodnienia, które możesz zobaczyć na transmisjach MatthevC.</p>
            </div>
          </article>

          <article class="moderator-benefit-card">
            <span class="moderator-benefit-number">04</span>
            <div>
              <h3>POMOC TECHNICZNA IT</h3>
              <p>Możesz liczyć na pomoc techniczną z szeroko pojętego IT — od prostych usterek, przez składanie PC, aż po wsparcie przy pisaniu oprogramowania.</p>
            </div>
          </article>
        </div>
        </section>

        <section class="moderator-benefits-bottom">
          <div>
            <span class="moderator-section-label">WAŻNE</span>
            <h2>LICZY SIĘ AKTYWNOŚĆ I ZAUFANIE</h2>
            <p>Korzyści traktujemy jako podziękowanie dla osób, które faktycznie angażują się w życie społeczności. Szczegóły i zasady poszczególnych benefitów możemy później doprecyzować.</p>
          </div>
          <a class="moderator-ghost-link" href="#/moderator/team">POZNAJ NASZĄ MODERACJĘ →</a>
        </section>
      </div>
    </div>
  `;
}


function emotes7tvPage() {
  const steps = [
    ["01","ZAINSTALUJ ROZSZERZENIE","Zacznij od BetterTTV — to najwygodniejsza opcja.",`Wejdź na <a href="https://betterttv.com/" target="_blank" rel="noopener"><strong>BetterTTV ↗</strong></a> i dodaj rozszerzenie do swojej przeglądarki. BetterTTV obsługuje również 7TV i FrankerFaceZ — masz więc trzy systemy w jednym miejscu.`,"assets/pictures/emotes7tv/step-0.png","Instalacja BetterTTV — dodanie rozszerzenia do przeglądarki"],
    ["02","WEJDŹ W USTAWIENIA BETTERTTV","Najpierw upewnij się, że rozszerzenie działa.",`Po instalacji sprawdź, czy w przeglądarce masz włączony plugin <strong>BetterTTV</strong>. Następnie na Twitchowym chacie otwórz <strong>Ustawienia</strong> (koło zębate) i wybierz <strong>Ustawienia BetterTTV</strong>, znajdujące się na samym dole menu.`,"assets/pictures/emotes7tv/step-3.png","Twitch — Ustawienia BetterTTV"],
    ["03","WŁĄCZ EMOTKI 7TV I BETTERTTV","To najważniejsze ustawienie całej konfiguracji.",`Zjedź do ustawień <strong>EMOTKI</strong> i koniecznie zaznacz <strong>Emotki 7TV</strong> oraz <strong>BetterTTV</strong>. Pozostałe opcje możesz ustawić według własnych upodobań.`,"assets/pictures/emotes7tv/step-4.png","Ustawienia emotek BetterTTV — 7TV i BetterTTV"],
    ["04","DODAJ EMOTKI DO MENU","Wygodniejszy dostęp do wszystkich emotek na chacie.",`W <strong>Menu Emotek</strong> możesz uruchomić ikonkę, która doda dostępne emotki z zainstalowanych rozszerzeń bezpośrednio do Twojego <strong>Menu Emotek</strong> na Twitchowym chacie.`,"assets/pictures/emotes7tv/step-5.png","Menu Emotek BetterTTV"],
    ["05","WŁĄCZ PRIORYTETYZACJĘ POD TAB","Szybsze wpisywanie ulubionych emotek.",`Warto zaznaczyć opcję <strong>Priorytetyzuj Emotki pod klawiszem Tab</strong>. Dzięki temu, gdy wpiszesz np. <strong>xdd</strong> i naciśniesz <strong>TAB</strong>, w pierwszej kolejności pojawi się pasująca emotka.`,"assets/pictures/emotes7tv/step-6.png","Priorytetyzowanie emotek pod klawiszem Tab"],
    ["06","ODBIERAJ BONUSOWE PUNKTY I DROPY","Jedno ustawienie i nie musisz już klikać ich ręcznie.",`Zejdź jeszcze na Twitchowy chat i zaznacz sobie <strong>bonusowe punkty kanału</strong> oraz <strong>dropy</strong>. Od tej pory nie będziesz musiał specjalnie klikać w pojawiające się nagrody.`,"assets/pictures/emotes7tv/step-7.png","Bonusowe punkty kanału i dropy na Twitchu"]
  ];
  return `
    <div class="container content-wrap emotes7tv-page">
      <div class="page-panel dixper-shell emotes7tv-shell">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>
        <header class="dixper-intro emotes7tv-intro">
          <div class="emotes7tv-intro-main">
            <span class="dixper-kicker">DLA WIDZA / EMOTKI 7TV</span>
            <h1>EMOTKI 7TV <span>W KILKU PROSTYCH KROKACH</span></h1>
            <p>Nie rozumiesz czasem, co dzieje się na czacie? Dzięki rozszerzeniom 7TV i BetterTTV możesz zobaczyć emotki, których używa nasza społeczność, oraz korzystać z dużo wygodniejszego Twitchowego chatu.</p>
          </div>
          <div class="emotes7tv-links">
            <a class="dixper-primary-link" href="https://betterttv.com/" target="_blank" rel="noopener">ZAINSTALUJ BETTERTTV ↗</a>
            <a class="emotes7tv-secondary-link" href="https://7tv.app/" target="_blank" rel="noopener">ZAINSTALUJ SAMO 7TV ↗</a>
          </div>
        </header>
        <div class="dixper-reading-layout emotes7tv-reading-layout">
          <aside class="dixper-toc emotes7tv-toc" aria-label="Nawigacja po stronie Emotki 7TV">
            <div class="dixper-toc-title">NA TEJ STRONIE</div>
            <div class="dixper-toc-track" aria-hidden="true"><span data-emotes7tv-progress></span></div>
            <button type="button" class="dixper-toc-link active" data-emotes7tv-target="emotes7tv-intro-section"><span>01</span> Wstęp</button>
            <button type="button" class="dixper-toc-link" data-emotes7tv-target="emotes7tv-instruction-section"><span>02</span> Instrukcja</button>
          </aside>
          <main class="dixper-reading-content emotes7tv-content">
            <section class="dixper-clean-section emotes7tv-section" id="emotes7tv-intro-section" data-emotes7tv-section>
              <div class="dixper-clean-heading"><span>01</span><div><h2>WSTĘP</h2><p>Dwa sposoby na znacznie lepszy chat.</p></div></div>
              <div class="emotes7tv-intro-copy"><p><strong>Masz taki chat i nie rozumiesz, o co chodzi innym?</strong></p><p>Bez dodatkowego rozszerzenia część emotek używanych przez społeczność może być dla Ciebie niewidoczna. Osoby, które zainstalują 7TV albo BetterTTV, widzą znacznie więcej emotek i mogą korzystać z dodatkowych funkcji chatu.</p></div>
              <div class="emotes7tv-comparison">
                <article class="emotes7tv-compare-card"><div class="emotes7tv-compare-label"><span>01</span> BEZ ROZSZERZENIA</div><button type="button" class="dixper-shot-link emotes7tv-shot" data-image-preview="assets/pictures/emotes7tv/step-1.png" data-image-alt="Chat Twitch bez rozszerzenia 7TV / BetterTTV"><img src="assets/pictures/emotes7tv/step-1.png" alt="Chat Twitch bez rozszerzenia 7TV / BetterTTV" loading="lazy"><span class="dixper-shot-hint">Kliknij, aby powiększyć</span></button><p>Masz zwykły chat i możesz nie widzieć emotek używanych przez innych.</p></article>
                <div class="emotes7tv-compare-arrow" aria-hidden="true">→</div>
                <article class="emotes7tv-compare-card emotes7tv-compare-card-good"><div class="emotes7tv-compare-label"><span>02</span> Z BETTERTTV / 7TV</div><button type="button" class="dixper-shot-link emotes7tv-shot" data-image-preview="assets/pictures/emotes7tv/step-2.png" data-image-alt="Chat Twitch z emotkami 7TV i BetterTTV"><img src="assets/pictures/emotes7tv/step-2.png" alt="Chat Twitch z emotkami 7TV i BetterTTV" loading="lazy"><span class="dixper-shot-hint">Kliknij, aby powiększyć</span></button><p>Widzisz emotki 7TV, BetterTTV i FrankerFaceZ używane przez społeczność.</p></article>
              </div>
              <div class="emotes7tv-recommendation"><strong>Co polecam?</strong><span><a href="https://betterttv.com/" target="_blank" rel="noopener">BetterTTV</a> — ma obsługę 7TV, BetterTTV i FrankerFaceZ, więc dostajesz rozwiązanie 3 w 1.</span><span>Możesz też zainstalować samo <a href="https://7tv.app/" target="_blank" rel="noopener">7TV</a>, jeśli zależy Ci wyłącznie na emotkach 7TV.</span></div>
            </section>
            <section class="dixper-clean-section emotes7tv-section" id="emotes7tv-instruction-section" data-emotes7tv-section>
              <div class="dixper-clean-heading"><span>02</span><div><h2>INSTRUKCJA</h2><p>Skonfiguruj wszystko raz i korzystaj z lepszego chatu.</p></div></div>
              <div class="dixper-tutorial-minimal emotes7tv-tutorial">
                ${steps.map(([n,title,sub,text,image,alt]) => `<article class="dixper-tutorial-step emotes7tv-tutorial-step"><div class="dixper-step-copy"><span>KROK ${n.replace(/^0/,"")}</span><h3>${title}</h3><p>${sub}</p><div class="emotes7tv-step-description">${text}</div></div>${image ? `<button type="button" class="dixper-shot-link emotes7tv-step-shot" data-image-preview="${image}" data-image-alt="${alt}"><img src="${image}" alt="${alt}" loading="lazy"><span class="dixper-shot-hint">Kliknij, aby powiększyć</span></button>` : `<div class="emotes7tv-empty-shot" aria-label="Miejsce na grafikę do uzupełnienia"><span>+ MIEJSCE NA GRAFIKĘ</span><small>Grafikę dodamy tutaj później.</small></div>`}</article>`).join("")}
              </div>
              <div class="emotes7tv-final-note"><strong>Gotowe!</strong><span>Od teraz możesz korzystać z emotek 7TV, BetterTTV i FrankerFaceZ na naszym chacie. 🎉</span></div>
            </section>
          </main>
        </div>
      </div>
    </div>`;
}

function dixperPage() {
  const clips = [
    { slug: "ExquisiteElegantCardBCouch-y_gcq6VvWUj2CeTl", channel: "MatthevC", url: "https://www.twitch.tv/matthevc/clip/ExquisiteElegantCardBCouch-y_gcq6VvWUj2CeTl?range=all" },
    { slug: "BillowingInexpensiveMacaroniBIRB-jl58lQ1w3XoEX8_R", channel: "MatthevC", url: "https://www.twitch.tv/matthevc/clip/BillowingInexpensiveMacaroniBIRB-jl58lQ1w3XoEX8_R" },
    { slug: "TenderMoralGrasshopperDoubleRainbow-EfrfQ1qfYe38ybci", channel: "FaryMVP", url: "https://www.twitch.tv/farymvp/clip/TenderMoralGrasshopperDoubleRainbow-EfrfQ1qfYe38ybci?range=7d" },
    { slug: "IronicCrispyGalagoKippa-d7GQFM52gV121HVe", channel: "SandyNPC", url: "https://www.twitch.tv/sandynpc/clip/IronicCrispyGalagoKippa-d7GQFM52gV121HVe?range=7d" }
  ];

  const clipParent = location.hostname || "matthevc.github.io";
  const clipsHtml = clips.map((clip, index) => `
    <article class="dixper-clip-card">
      <div class="recommended-clip-frame dixper-recommended-clip">
        <iframe
          src="https://clips.twitch.tv/embed?clip=${encodeURIComponent(clip.slug)}&parent=${encodeURIComponent(location.hostname || "matthevc.github.io")}&autoplay=false"
          title="Dixper w praktyce — ${clip.channel}"
          loading="lazy"
          allow="autoplay; fullscreen"
          allowfullscreen>
        </iframe>
      </div>
      <div class="dixper-clip-meta">
        <span>PRZYKŁAD ${String(index + 1).padStart(2, "0")} · Źródło: ${clip.channel}</span>
        <a href="${clip.url}" target="_blank" rel="noopener">OTWÓRZ ORYGINAŁ ↗</a>
      </div>
    </article>
  `).join("");

  return `
    <div class="container content-wrap dixper-page dixper-page-minimal">
      <div class="page-panel dixper-shell dixper-shell-minimal">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <header class="dixper-intro" id="dixper-top">
          <div>
            <span class="dixper-kicker">DLA WIDZA / DIXPER</span>
            <h1>DIXPER <span>W 6 PROSTYCH KROKACH</span></h1>
            <p>Karty Dixpera pozwalają widzom uruchamiać interakcje podczas transmisji. Poniżej masz wszystko, czego potrzebujesz — bez powtarzania tych samych informacji.</p>
          </div>
          <a class="dixper-primary-link" href="https://dixper.gg/matthevc" target="_blank" rel="noopener">OTWÓRZ DIXPER MATTA ↗</a>
        </header>

        <div class="dixper-reading-layout">
          <aside class="dixper-toc" aria-label="Nawigacja po stronie Dixper">
            <div class="dixper-toc-title">NA TEJ STRONIE</div>
            <div class="dixper-toc-track" aria-hidden="true"><span data-dixper-progress></span></div>
            <button type="button" class="dixper-toc-link active" data-dixper-target="dixper-start"><span>01</span> Jak zacząć</button>
            <button type="button" class="dixper-toc-link" data-dixper-target="dixper-get"><span>02</span> Jak zdobyć karty</button>
            <button type="button" class="dixper-toc-link" data-dixper-target="dixper-crates"><span>03</span> Rodzaje skrzynek</button>
            <button type="button" class="dixper-toc-link" data-dixper-target="dixper-use"><span>04</span> Jak odpalić skill</button>
            <button type="button" class="dixper-toc-link" data-dixper-target="dixper-limits"><span>05</span> Cooldowny</button>
            <button type="button" class="dixper-toc-link" data-dixper-target="dixper-clips"><span>06</span> Przykłady</button>
          </aside>

          <main class="dixper-reading-content">
            <section class="dixper-clean-section" id="dixper-start" data-dixper-section>
              <div class="dixper-clean-heading"><span>01</span><div><h2>JAK ZACZĄĆ?</h2><p>Jedna rzecz jest najważniejsza.</p></div></div>
              <div class="dixper-clean-callout">
                <strong>Wejdź przez <a href="https://dixper.gg/matthevc" target="_blank" rel="noopener">dixper.gg/matthevc ↗</a> i zaloguj się przez Twitcha.</strong>
                <p>Nawet jeśli używałeś Dixpera u innego streamera, wejdź przez link Matta — dzięki temu pojawisz się w jego bazie potrzebnej m.in. do rozdawania skrzynek.</p>
              </div>
            </section>

            <section class="dixper-clean-section" id="dixper-get" data-dixper-section>
              <div class="dixper-clean-heading"><span>02</span><div><h2>JAK ZDOBYĆ KARTY?</h2><p>Karty dostajesz ze skrzynek. Skrzynkę możesz zdobyć na 5 sposobów.</p></div></div>
              <div class="dixper-compact-list">
                <div><b>1</b><p><strong>Drop na streamie</strong><span>Gdy pojawi się drop, pierwsze osoby korzystające z linku mogą zgarnąć darmową Basic Crate.</span></p></div>
                <div><b>2</b><p><strong>Coinsy / punkty kanału</strong><span>Wybierz skrzynkę w <a href="#/viewer/rewards">Nagrodach</a>. W wiadomości dopisz kolekcję, np. Straszaki albo Matt Collection.</span></p></div>
                <div><b>3</b><p><strong>Subskrypcja</strong><span>Subskrybenci otrzymują co tydzień darmowy zestaw skrzynek.</span></p></div>
                <div><b>4</b><p><strong>Zakup w Dixperze</strong><span>Skrzynki możesz kupić bezpośrednio na stronie Dixpera; ceny są ustawione możliwie nisko w ramach prowizji platformy.</span></p></div>
                <div><b>5</b><p><strong>Eventy</strong><span>Skrzynki pojawiają się też jako nagrody w specjalnych wydarzeniach, np. Bingo z nagrodami czy Mikołajkowy Matt.</span></p></div>
              </div>
            </section>

            <section class="dixper-clean-section" id="dixper-crates" data-dixper-section>
              <div class="dixper-clean-heading"><span>03</span><div><h2>RODZAJE SKRZYNEK</h2><p>Każda daje 3 karty. Różni się poziomem kontroli nad tym, co dostaniesz.</p></div></div>
              <div class="dixper-crates-minimal dixper-crates-visual">
                <article class="dixper-crate-item basic">
                  <div class="dixper-crate-image-wrap"><img class="dixper-crate-image" src="assets/pictures/dixper/dixper-basic-crate.png" alt="Basic Crate Dixper" loading="lazy"></div>
                  <div><span class="dixper-crate-type">BASIC</span><strong>Basic Crate</strong><p>3 losowe karty.</p></div>
                </article>
                <article class="dixper-crate-item rarity">
                  <div class="dixper-crate-image-wrap"><img class="dixper-crate-image" src="assets/pictures/dixper/dixper-rarity-crate.png" alt="Rarity Crate Dixper" loading="lazy"></div>
                  <div><span class="dixper-crate-type">RARITY</span><strong>Rarity Crate</strong><p>3 karty, w tym jedna o wybranej rzadkości.</p></div>
                </article>
                <article class="dixper-crate-item skill">
                  <div class="dixper-crate-image-wrap"><img class="dixper-crate-image" src="assets/pictures/dixper/dixper-skill-crate.png" alt="Skill Crate Dixper" loading="lazy"></div>
                  <div><span class="dixper-crate-type">SKILL</span><strong>Skill Crate</strong><p>3 karty, w tym jedna konkretna wybrana przez Ciebie.</p></div>
                </article>
              </div>
            </section>

            <section class="dixper-clean-section" id="dixper-use" data-dixper-section>
              <div class="dixper-clean-heading"><span>04</span><div><h2>JAK ODPALIĆ SKILL?</h2><p>Tylko dwa kliknięcia.</p></div></div>
              <div class="dixper-tutorial-minimal">
                <article>
                  <div class="dixper-step-copy"><span>KROK 1</span><h3>Wybierz kartę</h3><p>Kliknij kartę, której chcesz użyć, a następnie <strong>Add Skill to Launch</strong>. Skill jest przygotowany, ale jeszcze się nie uruchamia.</p></div>
                  <button type="button" class="dixper-shot-link" data-image-preview="assets/pictures/dixper/01-wybierz-skill.webp" data-image-alt="Dixper — Add Skill to Launch"><img src="assets/pictures/dixper/01-wybierz-skill.webp" alt="Dixper — Add Skill to Launch" loading="lazy"><span class="dixper-shot-hint">Kliknij, aby powiększyć</span></button>
                </article>
                <article>
                  <div class="dixper-step-copy"><span>KROK 2</span><h3>Uruchom kartę</h3><p>W dodatkowym panelu kliknij <strong>Launch Skills</strong>. W tym momencie karta odpala się na transmisji.</p></div>
                  <button type="button" class="dixper-shot-link" data-image-preview="assets/pictures/dixper/02-launch-skills.webp" data-image-alt="Dixper — Launch Skills"><img src="assets/pictures/dixper/02-launch-skills.webp" alt="Dixper — Launch Skills" loading="lazy"><span class="dixper-shot-hint">Kliknij, aby powiększyć</span></button>
                </article>
              </div>
            </section>

            <section class="dixper-clean-section" id="dixper-limits" data-dixper-section>
              <div class="dixper-clean-heading"><span>05</span><div><h2>COOLDOWNY</h2><p>Limity ograniczają spam skillami.</p></div></div>
              <div class="dixper-limits-row">
                <div><span>GLOBAL COOLDOWN</span><strong>300 s</strong><small>5 minut globalnie</small></div>
                <div><span>USER COOLDOWN</span><strong>360 s</strong><small>6 minut na użytkownika</small></div>
              </div>
            </section>

            <section class="dixper-clean-section" id="dixper-clips" data-dixper-section>
              <div class="dixper-clean-heading"><span>06</span><div><h2>DIXPER W PRAKTYCE</h2><p>Wybierz klip. Odtwarzacz Twitcha zostanie załadowany dopiero po kliknięciu, a uruchomienie kolejnego zamknie poprzedni.</p></div></div>
              <div class="dixper-clips-minimal">${clipsHtml}</div>
            </section>
          </main>
        </div>
      </div>
    </div>
  `;
}

function setupDixperPage() {
  const root = document.querySelector(".dixper-page-minimal");
  if (!root) return;

  const tocLinks = [...root.querySelectorAll("[data-dixper-target]")];
  const sections = [...root.querySelectorAll("[data-dixper-section]")];
  const progress = root.querySelector("[data-dixper-progress]");

  tocLinks.forEach(link => {
    link.addEventListener("click", () => {
      activateSidebarLink(tocLinks, link, sections, link.dataset.dixperTarget, progress);
    });
  });


  const cards = [...root.querySelectorAll("[data-dixper-clip]")];
  const parent = location.hostname || "matthevc.github.io";
  let activeCard = null;

  function hydrateClipThumbnail(card) {
    const slot = card?.querySelector('[data-dixper-clip-slot]');
    const thumb = slot?.querySelector('[data-dixper-thumbnail]');
    const slug = card?.dataset.clipSlug;
    if (!slot || !thumb || !slug || slot.dataset.thumbnailTried === '1') return;
    slot.dataset.thumbnailTried = '1';

    // Miniatura Twitch działa bez dodatkowego zapytania API.
    // Dzięki temu GitHub Pages nie blokuje pobierania przez CORS.
    const image = `https://clips-media-assets2.twitch.tv/${slug}-preview-480x272.jpg`;
    thumb.src = image;
    thumb.onload = () => {
      thumb.classList.add('has-thumbnail');
      if (!card.classList.contains('playing')) slot.dataset.originalMarkup = slot.innerHTML;
    };
    thumb.onerror = () => {
      thumb.removeAttribute('src');
    };
  }

  function resetCard(card) {
    const slot = card?.querySelector("[data-dixper-clip-slot]");
    if (!slot || !slot.dataset.originalMarkup) return;
    slot.innerHTML = slot.dataset.originalMarkup;
    card.classList.remove("playing");
    bindPlayButton(card);
    if (activeCard === card) activeCard = null;
  }

  function bindPlayButton(card) {
    const button = card.querySelector("[data-dixper-play]");
    if (!button || button.dataset.ready === "1") return;
    button.dataset.ready = "1";
    button.addEventListener("click", () => {
      if (activeCard && activeCard !== card) resetCard(activeCard);
      const slot = card.querySelector("[data-dixper-clip-slot]");
      if (!slot.dataset.originalMarkup) slot.dataset.originalMarkup = slot.innerHTML;
      const slug = card.dataset.clipSlug;
      const channel = card.dataset.clipChannel;
      slot.innerHTML = `
        <div class="dixper-active-player">
          <iframe src="https://clips.twitch.tv/embed?clip=${encodeURIComponent(slug)}&parent=${encodeURIComponent(parent)}&autoplay=true" title="Klip Twitch — ${channel}" allow="autoplay; fullscreen" allowfullscreen></iframe>
          <button type="button" class="dixper-player-close" data-dixper-close aria-label="Zamknij klip">×</button>
        </div>`;
      card.classList.add("playing");
      activeCard = card;
      const close = card.querySelector("[data-dixper-close]");
      if (close) close.addEventListener("click", () => resetCard(card), { once: true });
    });
  }

  cards.forEach(card => {
    const slot = card.querySelector("[data-dixper-clip-slot]");
    if (slot) slot.dataset.originalMarkup = slot.innerHTML;
    bindPlayButton(card);
    // Podgląd jest ładowany przez osadzony player Twitch, tak samo jak w Polecanych streamerach.
  });
}

function bingoPage() {
  return `
    <div class="container content-wrap bingo-page bingo-page-minimal">
      <div class="page-panel bingo-shell">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <header class="bingo-intro" id="bingo-top">
          <div>
            <span class="dixper-kicker">DLA WIDZA / BINGO - STREAM BOUNTY</span>
            <h1>BINGO <span>W 5 PROSTYCH KROKACH</span></h1>
            <p>Stream Bounty zamienia wydarzenia z transmisji w planszę Bingo. Dołączasz do gry, zaznaczasz eventy, które wydarzyły się na streamie, i ścigasz się z innymi o pierwszą linię pięciu pól.</p>
          </div>
        </header>

        <div class="dixper-reading-layout bingo-reading-layout">
          <aside class="dixper-toc bingo-toc" aria-label="Nawigacja po stronie Bingo">
            <div class="dixper-toc-title">NA TEJ STRONIE</div>
            <div class="dixper-toc-track" aria-hidden="true"><span data-bingo-progress></span></div>
            <button type="button" class="dixper-toc-link active" data-bingo-target="bingo-extension"><span>01</span> Rozszerzenie</button>
            <button type="button" class="dixper-toc-link" data-bingo-target="bingo-join"><span>02</span> Join Game</button>
            <button type="button" class="dixper-toc-link" data-bingo-target="bingo-balls"><span>03</span> Kolory kulek</button>
            <button type="button" class="dixper-toc-link" data-bingo-target="bingo-win"><span>04</span> Jak wygrać</button>
            <button type="button" class="dixper-toc-link" data-bingo-target="bingo-prizes"><span>05</span> Bingo z nagrodami</button>
          </aside>

          <main class="dixper-reading-content bingo-reading-content">
            <section class="dixper-clean-section" id="bingo-extension" data-bingo-section>
              <div class="dixper-clean-heading"><span>01</span><div><h2>ZNAJDŹ ROZSZERZENIE</h2><p>Najpierw otwórz panel Stream Bounty na transmisji.</p></div></div>
              <div class="dixper-tutorial-minimal bingo-tutorial-minimal">
                <article>
                  <div class="dixper-step-copy">
                    <span>KROK 1</span>
                    <h3>Otwórz ikonkę Stream Bounty</h3>
                    <p>Na <strong>komputerze</strong> najedź myszką na ekran transmisji i znajdź ikonkę rozszerzenia po prawej stronie odtwarzacza. Na <strong>telefonie</strong> szukaj tej samej ikonki pod transmisją.</p>
                  </div>
                  <button type="button" class="dixper-shot-link bingo-shot-link" data-image-preview="assets/pictures/bingo/step1-iconka-bingo.png" data-image-alt="Gdzie znajduje się ikonka Stream Bounty na transmisji">
                    <img src="assets/pictures/bingo/step1-iconka-bingo.png" alt="Widok transmisji z zaznaczoną ikonką Stream Bounty">
                    <span class="bingo-image-note">Kliknij, aby powiększyć</span>
                  </button>
                </article>
              </div>
            </section>

            <section class="dixper-clean-section" id="bingo-join" data-bingo-section>
              <div class="dixper-clean-heading"><span>02</span><div><h2>DOŁĄCZ DO GRY</h2><p>Jedno kliknięcie i dostajesz własną planszę.</p></div></div>
              <div class="dixper-tutorial-minimal bingo-tutorial-minimal">
                <article>
                  <div class="dixper-step-copy">
                    <span>KROK 2</span>
                    <h3>Kliknij Join Game!</h3>
                    <p>Po otwarciu rozszerzenia kliknij <strong>Join Game!</strong>. Stream Bounty od razu doda Cię do rozgrywki i przygotuje własną kartę z eventami.</p>
                  </div>
                  <button type="button" class="dixper-shot-link bingo-shot-link" data-image-preview="assets/pictures/bingo/step2-join-game.png" data-image-alt="Panel Stream Bounty z przyciskiem Join Game">
                    <img src="assets/pictures/bingo/step2-join-game.png" alt="Panel Stream Bounty z dużym przyciskiem Join Game">
                    <span class="bingo-image-note">Kliknij, aby powiększyć</span>
                  </button>
                </article>
              </div>
            </section>

            <section class="dixper-clean-section" id="bingo-balls" data-bingo-section>
              <div class="dixper-clean-heading"><span>03</span><div><h2>CO OZNACZAJĄ KOLORY?</h2><p>Wystarczy zapamiętać trzy kolory.</p></div></div>
              <div class="bingo-balls-layout">
                <div class="bingo-ball-legend">
                  <article>
                    <span class="bingo-ball gray"></span>
                    <div><strong>SZARA</strong><p>Event jeszcze się nie wydarzył po ostatnim resecie.</p></div>
                  </article>
                  <article>
                    <span class="bingo-ball yellow"></span>
                    <div><strong>ŻÓŁTA</strong><p>Event już się wydarzył. Możesz kliknąć kulkę i zaznaczyć ją na swojej planszy.</p></div>
                  </article>
                  <article>
                    <span class="bingo-ball purple"></span>
                    <div><strong>FIOLETOWA</strong><p>Event został przez Ciebie poprawnie zaznaczony.</p></div>
                  </article>
                </div>
                <button type="button" class="dixper-shot-link bingo-shot-link bingo-board-shot" data-image-preview="assets/pictures/bingo/step3-plansza-kulki.png" data-image-alt="Plansza Stream Bounty z kulkami w różnych kolorach">
                  <img src="assets/pictures/bingo/step3-plansza-kulki.png" alt="Plansza Stream Bounty pokazująca szare, żółte i fioletowe kulki">
                  <span class="bingo-image-note">Kliknij, aby powiększyć</span>
                </button>
              </div>
            </section>

            <section class="dixper-clean-section" id="bingo-win" data-bingo-section>
              <div class="dixper-clean-heading"><span>04</span><div><h2>JAK WYGRAĆ?</h2><p>Liczy się pierwsza pełna linia pięciu zaznaczonych eventów.</p></div></div>
              <div class="bingo-win-layout">
                <div class="bingo-mini-boards" aria-label="Możliwe układy wygranej">
                  <div class="bingo-mini-board horizontal" title="Poziomo">${Array(25).fill('<i></i>').join('')}</div>
                  <div class="bingo-mini-board vertical" title="Pionowo">${Array(25).fill('<i></i>').join('')}</div>
                  <div class="bingo-mini-board diagonal" title="Na skos">${Array(25).fill('<i></i>').join('')}</div>
                </div>
                <div class="bingo-win-copy">
                  <p>Aby wygrać daną rozgrywkę, musisz <strong>przed innymi</strong> zaznaczyć 5 kulek w jednej linii:</p>
                  <div class="bingo-win-tags"><span>POZIOMO</span><span>PIONOWO</span><span>NA SKOS</span></div>
                  <div class="bingo-extra-card"><strong>Chcesz grać dalej?</strong><p>Po wygranej możesz zdobywać kolejne punkty rankingu. Wykup następną planszę za Bitsy za pomocą przycisku <strong>+ Extra Card</strong>.</p></div>
                </div>
              </div>
            </section>

            <section class="dixper-clean-section" id="bingo-prizes" data-bingo-section>
              <div class="dixper-clean-heading"><span>05</span><div><h2>BINGO Z NAGRODAMI</h2><p>Od czasu do czasu zwykłe Bingo zmienia się w kilkumiesięczną walkę o nagrody.</p></div></div>
              <div class="bingo-prize-summary">
                <div><span>⏱</span><strong>3–4 miesiące</strong><small>typowy czas trwania eventu</small></div>
                <div><span>🏆</span><strong>TOP 3–5</strong><small>osób z rankingu przechodzi do finału</small></div>
                <div><span>🎁</span><strong>do ok. 200 zł</strong><small>typowa wartość nagród</small></div>
              </div>

              <div class="dixper-tutorial-minimal bingo-tutorial-minimal bingo-tutorial-single">
                <article>
                  <div class="dixper-step-copy">
                    <span>KROK 5</span>
                    <h3>Śledź ranking w Leaderboardzie</h3>
                    <p>W eventach <strong>BINGO Z NAGRODAMI</strong> liczy się aktywność i pozycja w rankingu przez cały okres wydarzenia. Najlepsze osoby z <strong>Leaderboardu</strong> dostają możliwość zagrania o nagrodę w finale.</p>
                  </div>
                  <button type="button" class="dixper-shot-link bingo-shot-link" data-image-preview="assets/pictures/bingo/step4-leaderboard.png" data-image-alt="Leaderboard w Stream Bounty">
                    <img src="assets/pictures/bingo/step4-leaderboard.png" alt="Leaderboard w Stream Bounty pokazujący ranking graczy">
                    <span class="bingo-image-note">Kliknij, aby powiększyć</span>
                  </button>
                </article>
              </div>

              <div class="bingo-prize-copy">
                <p>Finaliści grają później o nagrodę w formule przypominającej <strong>grę w ciemno</strong>. W praktyce wybierasz jedną z przygotowanych kopert i dostajesz to, co kryje się w środku.</p>
              </div>

              <div class="bingo-envelope-demo" aria-label="Przykład finału z kopertami">
                <div class="bingo-envelope"><span>A</span><small>KOPERTA</small></div>
                <div class="bingo-envelope"><span>B</span><small>KOPERTA</small></div>
                <div class="bingo-envelope"><span>C</span><small>KOPERTA</small></div>
              </div>
              <p class="bingo-demo-note">To wizualizacja sposobu finału. Konkretne nagrody i liczba kopert zależą od aktualnego eventu.</p>
            </section>
          </main>
        </div>
      </div>
    </div>
  `;
}

function setupBingoPage() {
  const root = document.querySelector(".bingo-page-minimal");
  if (!root) return;

  const links = [...root.querySelectorAll("[data-bingo-target]")];
  const sections = [...root.querySelectorAll("[data-bingo-section]")];
  const progress = root.querySelector("[data-bingo-progress]");

  links.forEach(link => {
    link.addEventListener("click", () => {
      activateSidebarLink(links, link, sections, link.dataset.bingoTarget, progress);
    });
  });

}

function rewardsPage() {
  return `
    <div class="container content-wrap rewards-page">
      <div class="page-panel rewards-shell">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <div class="rewards-hero">
          <div class="rewards-hero-copy">
            <span class="rewards-eyebrow">DLA WIDZA / NAGRODY</span>
            <h1>NAGRODY ZA <span>COINSY</span></h1>
            <p>Wszystkie nagrody dostępne na kanale w jednym miejscu. Nagrody są podzielone tematycznie, a w każdej kategorii ułożone od najtańszej do najdroższej.</p>
          </div>

          <div class="rewards-side-note">
            <div class="point-chip-demo">
              <span class="point-chip-icon">🪙</span>
              <span class="point-chip-text">COINS = PUNKTY KANAŁU</span>
            </div>
            <p>Koszt każdej nagrody jest widoczny na karcie. Wyszukiwarka poniżej pozwala znaleźć nagrodę po nazwie, opisie albo koszcie.</p>
          </div>
        </div>

        <div class="reward-search-panel">
          <label class="reward-search-box" for="reward-search-input">
            <span class="reward-search-icon">⌕</span>
            <input id="reward-search-input" type="search" autocomplete="off" placeholder="Szukaj nagrody, np. Bingo, Dixper, 1 vs 1...">
            <button type="button" id="reward-search-clear" class="reward-search-clear" aria-label="Wyczyść wyszukiwanie">×</button>
          </label>
          <div class="reward-search-status" id="reward-search-status">Wszystkie nagrody</div>
        </div>

        <section class="reward-group" data-reward-group>
          <div class="reward-group-head">
            <h2>OGÓLNE</h2>
            <p>Szybkie nagrody związane z czatem, muzyką i podstawową zabawą na transmisji.</p>
          </div>
          <div class="reward-grid">
            <article class="reward-card" data-reward-card>
              <div class="reward-card-top"><div class="reward-graphic orange">🎁</div><span class="reward-cost">10 COINS</span></div>
              <h3>Obecny</h3>
              <p>Nagroda, która pokazuje, że jesteś aktualnie na transmisji.</p>
            </article>

            <article class="reward-card" data-reward-card>
              <div class="reward-card-top"><div class="reward-graphic gold">💬</div><span class="reward-cost">100 COINS</span></div>
              <h3>Wyróżnij moją wiadomość</h3>
              <p>Podkreśla Twoją wiadomość na chacie, dzięki czemu jest bardziej widoczna.</p>
            </article>

            <article class="reward-card" data-reward-card>
              <div class="reward-card-top"><div class="reward-graphic purple">⏭️</div><span class="reward-cost">1,5K COINS</span></div>
              <h3>Skip piosenki</h3>
              <p>Pomija aktualnie odtwarzany utwór na Music Bocie.</p>
            </article>

            <article class="reward-card" data-reward-card>
              <div class="reward-card-top"><div class="reward-graphic dark">🔨</div><span class="reward-cost">10K COINS</span></div>
              <h3>Banicja</h3>
              <p>Nakładasz <strong>24h t/o</strong> na wybraną przez siebie osobę.</p>
            </article>
          </div>
        </section>

        <section class="reward-group" data-reward-group>
          <div class="reward-group-head">
            <h2>DIXPER ORAZ STREAM BOUNTY (BINGO)</h2>
            <p>Skrzynki Dixpera oraz nagrody wpływające na eventy i planszę Stream Bounty. Teraz układ jest wyrównany w parach: <strong>Bingo po lewej</strong>, <strong>Dixper po prawej</strong>.</p>
          </div>
          <div class="reward-grid reward-grid-family" data-reward-family-grid>
            <div class="reward-family reward-family-bingo" data-reward-family="bingo">
              <div class="reward-column-head reward-column-head-bingo">BINGO / STREAM BOUNTY</div>

              <article class="reward-card" data-reward-card data-reward-family-card="bingo">
                <div class="reward-card-top"><div class="reward-graphic red">🎲</div><span class="reward-cost">1K COINS</span></div>
                <h3>BINGO — RANDOM</h3>
                <p>Rozszerzenie automatycznie odblokowuje jeden losowy event w <strong>Stream Bounty (Bingo)</strong>.</p>
              </article>

              <article class="reward-card" data-reward-card data-reward-family-card="bingo">
                <div class="reward-card-top"><div class="reward-graphic red">🗳️</div><span class="reward-cost">8K COINS</span></div>
                <h3>BINGO — VOTE</h3>
                <p>Uruchamia głosowanie, który event w Stream Bounty odblokuje community. Wygrywa opcja z największą liczbą głosów, a przy remisie losujemy między najczęściej wybieranymi eventami.</p>
              </article>

              <article class="reward-card" data-reward-card data-reward-family-card="bingo">
                <div class="reward-card-top"><div class="reward-graphic red">💥</div><span class="reward-cost">60K COINS</span></div>
                <h3>BINGO ALL</h3>
                <p>Zaznacza wszystkie eventy w <strong>Stream Bounty</strong>. Po wybraniu nagrody trzeba szybko wypełnić planszę, ponieważ po <strong>5 wygranych</strong> i zakończonej rozgrywce w danej grze event wygasa.</p>
              </article>
            </div>

            <div class="reward-family reward-family-dixper" data-reward-family="dixper">
              <div class="reward-column-head reward-column-head-dixper">DIXPER</div>

              <article class="reward-card" data-reward-card data-reward-family-card="dixper">
                <div class="reward-card-top"><div class="reward-graphic blue">📦</div><span class="reward-cost">1,5K COINS</span></div>
                <h3>Dixper — Basic Crate</h3>
                <p>Dostajesz podstawową skrzynkę do Dixpera. <a href="#/viewer/dixper" class="reward-inline-link">Więcej info tutaj →</a></p>
              </article>

              <article class="reward-card" data-reward-card data-reward-family-card="dixper">
                <div class="reward-card-top"><div class="reward-graphic blue">🎁</div><span class="reward-cost">3K COINS</span></div>
                <h3>Dixper — Rarity Crate</h3>
                <p>Dostajesz skrzyneczkę <strong>Rarity</strong> do Dixpera. <a href="#/viewer/dixper" class="reward-inline-link">Więcej info tutaj →</a></p>
              </article>

              <article class="reward-card" data-reward-card data-reward-family-card="dixper">
                <div class="reward-card-top"><div class="reward-graphic blue">🧰</div><span class="reward-cost">4K COINS</span></div>
                <h3>Dixper — Skill Crate</h3>
                <p>Dostajesz skrzyneczkę <strong>Skill</strong> do Dixpera. <a href="#/viewer/dixper" class="reward-inline-link">Więcej info tutaj →</a></p>
              </article>
            </div>
          </div>
        </section>

        <section class="reward-group" data-reward-group>
          <div class="reward-group-head">
            <h2>NAGRODY ZWIĄZANE Z DBD</h2>
            <p>Nagrody związane z buildami, survivorami i killerami w Dead by Daylight.</p>
          </div>
          <div class="reward-grid">
            <article class="reward-card" data-reward-card>
              <div class="reward-card-top"><div class="reward-graphic green">🎯</div><span class="reward-cost">5K COINS</span></div>
              <h3>Random perk — surv</h3>
              <p>Losujemy randomowy build na survivora, który zagram w następnej gierce. <strong>Tylko DBD.</strong> Pamiętaj napisać w wiadomości, kim mam zagrać.</p>
            </article>

            <article class="reward-card" data-reward-card>
              <div class="reward-card-top"><div class="reward-graphic green">🔪</div><span class="reward-cost">6K COINS</span></div>
              <h3>Random perk — killer</h3>
              <p>Losujemy randomowy build na killera na następną gierkę. <strong>Tylko DBD.</strong> Jeśli gram z kimś survivami, osoba z lobby będzie musiała poczekać 1 meczyk. Pamiętaj napisać w wiadomości, kim mam zagrać.</p>
            </article>

            <article class="reward-card reward-card-wide" data-reward-card>
              <div class="reward-card-top"><div class="reward-graphic gold">🧪</div><span class="reward-cost">10K COINS</span></div>
              <h3>Przetestuj build</h3>
              <p>Matt gra wybranym przez Ciebie buildem na wybranej przez Ciebie postaci.</p>
            </article>
          </div>
        </section>

        <section class="reward-group" data-reward-group>
          <div class="reward-group-head">
            <h2>NAGRODY UNIWERSALNE DO GIER</h2>
            <p>Nagrody, które można wykorzystać w wielu różnych grach, nie tylko w jednym konkretnym tytule.</p>
          </div>
          <div class="reward-grid">
            <article class="reward-card" data-reward-card>
              <div class="reward-card-top"><div class="reward-graphic purple">⚔️</div><span class="reward-cost">15K COINS</span></div>
              <h3>1 vs 1</h3>
              <p>Nagroda uniwersalna do każdej gry, którą Matt ma w bibliotece. Jeśli gra jest zainstalowana — gramy tego samego dnia. Jeśli nie — ustalamy termin na priv.</p>
              <div class="reward-note">Jeśli nagroda dotyczy gry, której Matt nie posiada, zwrot punktów nastąpi w ciągu 30 dni.</div>
            </article>

            <article class="reward-card" data-reward-card>
              <div class="reward-card-top"><div class="reward-graphic blue">🎮</div><span class="reward-cost">50K COINS</span></div>
              <h3>Wybierz w co gramy</h3>
              <p>Możesz wybrać grę na następną transmisję. Warunek: Matt musi mieć ją w bibliotece i zagra w nią minimum <strong>1 godzinę</strong>.</p>
            </article>
          </div>
        </section>

        <section class="reward-group" data-reward-group>
          <div class="reward-group-head">
            <h2>NAGRODY PREMIUM</h2>
            <p>Najbardziej wyjątkowe nagrody — od personalizowanych bonusów po realne korzyści poza transmisją.</p>
          </div>
          <div class="reward-grid">
            <article class="reward-card steam-signature-card" data-reward-card>
              <div class="reward-card-top"><div class="reward-graphic gold">✍️</div><span class="reward-cost">15K COINS</span></div>
              <h3>Podpis profilu Steam</h3>
              <p>Wymyślam unikalny podpis pod Twój profil Steam. Podpisy nigdy nie są takie same. Najedź na wybraną osobę poniżej i zobacz przykładowy komentarz, żeby wiedzieć, na co się piszesz.</p>
              <div class="steam-signature-examples">
                <button type="button" class="steam-example-chip" data-steam-example>
                  Carmelova777
                  <span class="steam-tooltip">+rep
Pod maską skrywa swój sekret mały,
podobno kryje się tak urok wspaniały.
Choć w gierkach nieraz trolluje bez końca,
to z nią każda rozgrywka nabiera słońca.

Maska zostaje, sekret niech trwa dalej,
lecz od dawna jedno życzenie mamy.
Wpadaj do nas częściej na wspólne granie,
bo z Tobą zawsze jest więcej śmiechu i zabawy!

Pozdro od Matta.</span>
                </button>
                <button type="button" class="steam-example-chip" data-steam-example>
                  cvrdi
                  <span class="steam-tooltip">Jest taka cvrdi, co w Dead by Daylight wymiata,
Gdy widzi Pyramid Heada to serduszko już lata!
Choć inni się loopują i tylko się pocą,
Ona w jego objęcia wpada z czułą tęsknotą.

Chyba lepszego nie napiszę.</span>
                </button>
                <button type="button" class="steam-example-chip" data-steam-example>
                  oskixx
                  <span class="steam-tooltip">+REP
Oski, który jest po prostu boski,
Gdy DBD tylko odpala, przeciwnik poci się od troski.
Bo to dobry gamer i kumpel, przy nim ekipa doskonała!
Rivals, Among Us czy Dead by Daylight?
W każdej grze potrafi poprowadzić nas do chwały!
Z nim każda gra ma klimat, śmiech i najlepsze składy!

Pozdrowionka od Matta.</span>
                </button>
                <button type="button" class="steam-example-chip" data-steam-example>
                  BlackStaryolow
                  <span class="steam-tooltip">+REP
Oliwka na złomku wciąż z lagami wojowała,
grała jak mogła, choć gra czasem ją wyśmiewała.
Lecz gdy nowy sprzęt został odpalony raz,
wszyscy oniemieli i pytali - "to ona umie tak grać?".

Choć toksyczne towarzystwo wokół czasem ją dusiło,
u pewnego Matta serduszko znów się rozjaśniło.
Ze Śląska dziewczyna, więc wiadomo, że mocny ma charakter,
a śląski upór w oczach błyszczy - twardszy niż niejeden pancerz.
Niech kluski i rolady dadzą jej w końcu parę kilo,
by przez życie szła już pewnie, głośno czy tam miło.</span>
                </button>
              </div>
              <div class="reward-note">Czas oczekiwania: do 2 tygodni.</div>
            </article>

            <article class="reward-card" data-reward-card>
              <div class="reward-card-top"><div class="reward-graphic red">❤️</div><span class="reward-cost">20K COINS</span></div>
              <h3>SPAM like / serduszek</h3>
              <p>Jeżeli prowadzisz Instagrama, TikToka, fanpage lub inne social media, pod maksymalnie <strong>25 postami</strong> dostaniesz reakcje.</p>
            </article>

            <article class="reward-card" data-reward-card>
              <div class="reward-card-top"><div class="reward-graphic orange">🧠</div><span class="reward-cost">25K COINS</span></div>
              <h3>Ban na słowo</h3>
              <p>Matt nie może powiedzieć wybranego przez Ciebie słowa przez <strong>30 minut</strong>. Uruchamiamy timer na ekranie. Jeśli Matt przegra, dostajecie koło fortuny z dodatkowymi nagrodami.</p>
            </article>

            <article class="reward-card" data-reward-card>
              <div class="reward-card-top"><div class="reward-graphic gold">💜</div><span class="reward-cost">80K COINS</span></div>
              <h3>SUBIK</h3>
              <p>Dostajesz subika na kanał <strong>MatthevC</strong>.</p>
            </article>

            <article class="reward-card reward-card-wide" data-reward-card>
              <div class="reward-card-top"><div class="reward-graphic green">🍔</div><span class="reward-cost reward-cost-soft">KOSZT WG WARIANTU</span></div>
              <h3>Zamówienie z Pyszne do 50 zł / 100 zł</h3>
              <p>Są to bony do <strong>pyszne.pl</strong>, dlatego upewnij się wcześniej, że w Twojej lokalizacji są restauracje obsługujące ten portal.</p>
              <div class="reward-note">Koszt w Coins zależy od aktualnie dostępnego wariantu nagrody na kanale.</div>
            </article>
          </div>
        </section>

        <div class="reward-no-results" id="reward-no-results" hidden>
          <div class="reward-no-results-icon">⌕</div>
          <h2>Nie znaleziono takiej nagrody</h2>
          <p>Spróbuj wpisać inną nazwę, np. „Bingo”, „Dixper”, „Steam” albo „DBD”.</p>
        </div>
      </div>
    </div>
  `;
}

function setupRewardsSearch() {
  const input = document.getElementById("reward-search-input");
  const clear = document.getElementById("reward-search-clear");
  const status = document.getElementById("reward-search-status");
  const empty = document.getElementById("reward-no-results");
  const groups = [...document.querySelectorAll("[data-reward-group]")];
  if (!input || !clear || !status || !empty || !groups.length) return;

  const normalize = value => value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

  function filterRewards() {
    const query = normalize(input.value);
    let visibleCount = 0;

    const cards = [...document.querySelectorAll("[data-reward-card]")];
    cards.forEach(card => {
      const haystack = normalize(card.textContent || "");
      const visible = !query || haystack.includes(query);
      card.hidden = !visible;
      if (visible) visibleCount += 1;
    });

    const families = [...document.querySelectorAll("[data-reward-family]")];
    families.forEach(family => {
      const hasVisibleCards = [...family.querySelectorAll("[data-reward-card]")].some(card => !card.hidden);
      family.hidden = !hasVisibleCards;
    });

    document.querySelectorAll("[data-reward-family-grid]").forEach(grid => {
      const visibleFamilies = [...grid.querySelectorAll("[data-reward-family]")].filter(family => !family.hidden).length;
      grid.classList.toggle("single-family", visibleFamilies === 1);
    });

    groups.forEach(group => {
      const hasVisibleCards = [...group.querySelectorAll("[data-reward-card]")].some(card => !card.hidden);
      group.hidden = !hasVisibleCards;
    });

    empty.hidden = visibleCount !== 0;
    status.textContent = query
      ? `Znaleziono: ${visibleCount} ${visibleCount === 1 ? "nagrodę" : "nagród"}`
      : `Wszystkie nagrody: ${cards.length}`;
    clear.classList.toggle("visible", Boolean(input.value));
  }

  input.addEventListener("input", filterRewards);
  clear.addEventListener("click", () => {
    input.value = "";
    input.focus();
    filterRewards();
  });

  window.addEventListener("rewards:loaded", filterRewards);
  filterRewards();
}

function infoPage(title, subtitle, text) {
  return `
    <div class="container content-wrap">
      <div class="page-panel">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>
        <h1>${title}</h1>
        <p>${subtitle}</p>
        <div class="notice">${text}</div>
        <h2>INFORMACJE</h2>
        <p>Ta sekcja jest już podłączona do systemu strony. Możemy teraz uzupełnić ją Twoją właściwą treścią bez przebudowy całej witryny.</p>
      </div>
    </div>
  `;
}

function commandsPage() {
  return `
    <div class="container content-wrap commands-page">
      <div class="page-panel">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>
        <div class="commands-heading">
          <div>
            <h1>DLA WIDZA / <span>KOMENDY</span></h1>
            <p>Znajdź szybko interesującą Cię komendę. Wybierz grupę uprawnień i użyj wyszukiwarki, aby znaleźć konkretną komendę.</p>
          </div>
        </div>

        <div class="command-toolbar">
          <div class="command-audience">
            <div class="toolbar-label">POKAŻ KOMENDY DLA:</div>
            <label class="audience-filter viewer-filter">
              <input type="checkbox" class="command-role-filter" value="viewer">
              <span class="filter-box">✓</span>
              <span>WIDZ</span>
            </label>
            <label class="audience-filter vip-filter">
              <input type="checkbox" class="command-role-filter" value="vip">
              <span class="filter-box">✓</span>
              <span class="audience-icon-wrap role-circle"><img src="https://static-cdn.jtvnw.net/badges/v1/b817aba4-fad8-49e2-b88a-7cc744dfa6ec/2" alt="VIP"></span>
              <span>VIP</span>
            </label>
            <label class="audience-filter mod-filter">
              <input type="checkbox" class="command-role-filter" value="moderator">
              <span class="filter-box">✓</span>
              <span class="audience-icon-wrap role-circle"><img src="https://yt3.googleusercontent.com/O2UEt_sd23xo1ASKkGSnAGHyShAR6Xb5cj4z26H05fw8ohw5ie3Dkh_pC7iqSck9uR-2iORgzA=s900-c-k-c0x00ffffff-no-rj" alt="Moderacja"></span>
              <span>MODERACJA</span>
            </label>
            <button type="button" class="command-select-all" id="command-select-all">ODZNACZ WSZYSTKIE</button>
          </div>

          <label class="command-search">
            <span>⌕</span>
            <input id="command-search-input" type="search" autocomplete="off" placeholder="Szukaj komendy, np. !discord...">
          </label>
        </div>

        <div id="commands-results"></div>
      </div>
    </div>
  `;
}

const COMMANDS_DATA = [
  // KOLEJKA DO LOBBY — wszyscy widzowie
  { command: "!jachcem", description: "Dołączenie do kolejki.", category: "Kolejka do lobby", roles: ["viewer", "vip", "moderator"] },
  { command: "!lobby", description: "Sprawdzenie kolejki oczekujących.", category: "Kolejka do lobby", roles: ["viewer", "vip", "moderator"] },
  { command: "!jaout", description: "Opuszczenie kolejki.", category: "Kolejka do lobby", roles: ["viewer", "vip", "moderator"] },

  // OGÓLNE — wszyscy widzowie
  { command: "!bingo", description: "Co to bingo? Kiedy rozdanie?", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!dc", description: "Link do naszego Discorda.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!dixper", description: "Dołącz do wysyłania interakcyjnych utrudnień Matiemu.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!ig", description: "Link do Instagrama.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!klip", description: "Wykonuje automatycznego klipa.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!lurk", description: "Pochwal się, że idziesz lurkować.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!miasto (!city)", description: "Info skąd jest Mati.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!queuedbd (!dbd/!qdbd)", description: "Sprawdź kolejki na Dead by Daylght.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!tip (!donate)", description: "Link do wsparcia kanału (napiwki na Tipply).", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!social", description: "Link do strony z wszystkimi socialami Matiego.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!steam (!kod)", description: "Link/kodzik do profilu Steam oraz nick na DBD.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!vanish", description: "Nakłada na Ciebie losowego t/o i czyści chat z Twoich wiadomości.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!wiek (!age)", description: "Bot zdradza jak stary jest Mati.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!emotki (!7tv)", description: "Instrukcja jak zainstalować rozszerzenie na twitchowy chat.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!watchtime", description: "Informacja ile godzin masz na naszym kanale.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!followage", description: "Informacja ile masz tutaj obserwacji.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!60", description: "Pokazuje jaką 60. jesteś.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!essa", description: "Pokazuje procent essy.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },
  { command: "!klubowicz", description: "Sprawdź poziom klubowicza.", category: "Ogólne", roles: ["viewer", "vip", "moderator"] },

  // OGÓLNE — tylko VIP
  { command: "!time", description: "Uruchamia timer na ekranie.", category: "Ogólne", roles: ["vip"] },
  { command: "!mod?", description: "Wołasz moderację na chat.", category: "Ogólne", roles: ["vip"] },

  // BOT MUZYCZNY — wszyscy
  { command: "!sr /utwór lub link/", description: "Dodaje Twój utwór do kolejki.", category: "Bot muzyczny", roles: ["viewer", "vip", "moderator"] },
  { command: "!voteskip (!vSkip)", description: "Rozpoczyna głosowanie za pominięciem utworu (potrzeba 3 głosów).", category: "Bot muzyczny", roles: ["viewer", "vip", "moderator"] },
  { command: "!song", description: "Aktualny utwór.", category: "Bot muzyczny", roles: ["viewer", "vip", "moderator"] },
  { command: "!lastSong", description: "Wyświetla ostatni utwór.", category: "Bot muzyczny", roles: ["viewer", "vip", "moderator"] },
  { command: "!queue", description: "Wyświetla kolejkę utworów.", category: "Bot muzyczny", roles: ["viewer", "vip", "moderator"] },
  { command: "!wrongSong", description: "Ostatni Twój utwór zostaje usunięty z kolejki.", category: "Bot muzyczny", roles: ["viewer", "vip", "moderator"] },
  { command: "!mySongs", description: "Wyświetla Twoją pozycję w kolejce i przybliżony czas oczekiwania przed odtworzeniem Twojego żądania.", category: "Bot muzyczny", roles: ["viewer", "vip", "moderator"] },

  // MODERACJA — tylko moderator
  { command: "!game (!sg)", description: "Zmiana kategorii (przykładowo z DBD na FNAFA).", category: "Moderacja", roles: ["moderator"] },
  { command: "!update", description: "Aktualizuje listę aktywności.", category: "Moderacja", roles: ["moderator"] },
  { command: "!net", description: "Wł./wył. na transmisji wszystkie ścieżki audio z przeglądarki i Spotify.", category: "Moderacja", roles: ["moderator"] },
  { command: "!sdc (!sdiscord)", description: "Wł./wył. na transmisji ścieżkę dźwiękową z Discorda.", category: "Moderacja", roles: ["moderator"] },
  { command: "!mikro", description: "Wł./wył. mikrofon na transmisji.", category: "Moderacja", roles: ["moderator"] },
  { command: "!cam", description: "Wł./wył. kamerkę.", category: "Moderacja", roles: ["moderator"] },
  { command: "!chat", description: "Wł./wył. graficzny chat na ekranie.", category: "Moderacja", roles: ["moderator"] },
  { command: "!tipply", description: "Wł./wył. wiadomość, którą ktoś wysłał przez Tipply (donate).", category: "Moderacja", roles: ["moderator"] },
  { command: "!clip", description: "Wł./wył. klip na ekranie osoby raidującej.", category: "Moderacja", roles: ["moderator"] },
  { command: "!randomk", description: "Wł./wył. random perki killera na ekranie.", category: "Moderacja", roles: ["moderator"] },
  { command: "!randoms", description: "Wł./wył. random perki surva na ekranie.", category: "Moderacja", roles: ["moderator"] },
  { command: "!mafk", description: "Przełącza na scenę AFK.", category: "Moderacja", roles: ["moderator"] },
  { command: "!mgame", description: "Przełącza scenę główną (DBD).", category: "Moderacja", roles: ["moderator"] },
  { command: "!ring", description: "Wł./wył. oświetlenie Matiemu.", category: "Moderacja", roles: ["moderator"] },
  { command: "!vip", description: "Moderator nakłada VIP-a.", category: "Moderacja", roles: ["moderator"] },
  { command: "!unvip nick", description: "Zabiera VIP-a nickowi.", category: "Moderacja", roles: ["moderator"] },
  { command: "!mod nick", description: "Nadaje moderatora nickowi.", category: "Moderacja", roles: ["moderator"] },
  { command: "!unmod nick", description: "Zabiera moderatora nickowi.", category: "Moderacja", roles: ["moderator"] },

  // BOT MUZYCZNY — tylko moderator
  { command: "!vol 20 (!volume)", description: "Ustawia głośność muzyki na 20.", category: "Bot muzyczny", roles: ["moderator"], subcategory: "Bot muzyczny — moderacja" },
  { command: "!next", description: "Skipuje utwór.", category: "Bot muzyczny", roles: ["moderator"], subcategory: "Bot muzyczny — moderacja" },
  { command: "!restart", description: "Resetuje dany utwór.", category: "Bot muzyczny", roles: ["moderator"], subcategory: "Bot muzyczny — moderacja" },
  { command: "!play", description: "Startuje muzykę.", category: "Bot muzyczny", roles: ["moderator"], subcategory: "Bot muzyczny — moderacja" },
  { command: "!pause (!spotPause)", description: "Pauzuje muzykę.", category: "Bot muzyczny", roles: ["moderator"], subcategory: "Bot muzyczny — moderacja" },
  { command: "!blockSong", description: "Skipuje dany utwór i dodaje go na czarną listę.", category: "Bot muzyczny", roles: ["moderator"], subcategory: "Bot muzyczny — moderacja" },
  { command: "!previous (!prev)", description: "Przechodzi do odtwarzania poprzednio odtwarzanego utworu.", category: "Bot muzyczny", roles: ["moderator"], subcategory: "Bot muzyczny — moderacja" },
  { command: "!unblockSong", description: "Odblokowuje utwór.", category: "Bot muzyczny", roles: ["moderator"], subcategory: "Bot muzyczny — moderacja" },
  { command: "!skip", description: "Pomija utwór.", category: "Bot muzyczny", roles: ["moderator"], subcategory: "Bot muzyczny — moderacja" }
];

window.MATT_COMMANDS_DEFAULT = COMMANDS_DATA;

function roleBadge(role) {
  if (role === "vip") return `<span class="command-role-badge command-role-vip" title="Tylko VIP"><img src="https://static-cdn.jtvnw.net/badges/v1/b817aba4-fad8-49e2-b88a-7cc744dfa6ec/2" alt="VIP"></span>`;
  if (role === "moderator") return `<span class="command-role-badge command-role-mod" title="Tylko moderacja"><img src="https://yt3.googleusercontent.com/O2UEt_sd23xo1ASKkGSnAGHyShAR6Xb5cj4z26H05fw8ohw5ie3Dkh_pC7iqSck9uR-2iORgzA=s900-c-k-c0x00ffffff-no-rj" alt="Moderacja"></span>`;
  return "";
}

function commandAccessTier(command) {
  const roles = Array.isArray(command?.roles) ? command.roles : [];
  // Poziom kafelka określamy według najniższego wymaganego poziomu dostępu:
  // WIDZ > VIP > MODERACJA. Dzięki temu VIP+MOD jest komendą VIP,
  // a WIDZ+VIP+MOD pozostaje komendą wspólną bez ikonki.
  if (roles.includes("viewer")) return "viewer";
  if (roles.includes("vip")) return "vip";
  if (roles.includes("moderator")) return "moderator";
  return "none";
}

function commandCard(command) {
  const roles = Array.isArray(command?.roles) ? command.roles : [];
  const tier = commandAccessTier(command);
  const special = tier === "viewer" || tier === "none" ? "shared" : tier;

  // Zasady ikon:
  // 1) tylko MOD -> ikonka moderatora,
  // 2) VIP + MOD -> ikonka VIP,
  // 3) jeśli komenda jest również dla WIDZA -> bez ikonki.
  const badges = tier === "vip"
    ? roleBadge("vip")
    : tier === "moderator"
      ? roleBadge("moderator")
      : "";

  const graphicId = `command-${String(command.command || 'komenda').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item'}`;
  return `<article class="command command-${special}" data-command="${escapeHtml(String(command.command || '').toLowerCase())} ${escapeHtml(String(command.description || '').toLowerCase())}" data-cms-decor-id="${escapeHtml(graphicId)}" data-cms-decor-label="Komenda — ${escapeHtml(command.command)}" data-cms-decor-default-mode="theme">
    <div class="command-top"><code>${escapeHtml(command.command)}</code><div class="command-badges">${badges}</div></div>
    <span>${escapeHtml(command.description)}</span>
  </article>`;
}

window.MattCommandUI = { commandCard, commandAccessTier };

function setupCommandsPage() {
  const results = document.getElementById("commands-results");
  const search = document.getElementById("command-search-input");
  const filters = [...document.querySelectorAll(".command-role-filter")];
  const selectAll = document.getElementById("command-select-all");
  if (!results || !search || !filters.length || !selectAll) return;

  const defaults = getCommandFilterDefaults();
  filters.forEach(filter => {
    filter.checked = Boolean(defaults[filter.value === "moderator" ? "mod" : filter.value]);
  });

  const commandsData = window.MattCMS?.get("commands", COMMANDS_DATA) || COMMANDS_DATA;
  const categories = [...new Set(commandsData.map(item => item.category).filter(Boolean))];

  function renderCommands() {
    const selected = filters.filter(f => f.checked).map(f => f.value);
    const query = search.value.trim().toLowerCase();

    selectAll.textContent = selected.length === filters.length ? "ODZNACZ WSZYSTKIE" : "ZAZNACZ WSZYSTKIE";

    if (!selected.length) {
      results.innerHTML = `<div class="empty command-empty">Zaznacz przynajmniej jedną grupę: WIDZ, VIP lub MODERACJA.</div>`;
      return;
    }

    let html = "";
    let total = 0;

    categories.forEach(category => {
      const items = commandsData.filter(c => {
        if (c.category !== category) return false;

        // Każda komenda należy do jednego poziomu wyświetlania:
        // - jeśli ma WIDZA -> WIDZ (bez ikonki),
        // - jeśli nie ma WIDZA, ale ma VIP -> VIP (również VIP+MOD),
        // - jeśli ma tylko MOD -> MODERACJA.
        // To naprawia przypadek nowych komend VIP+MOD, które wcześniej nie
        // pasowały do żadnego filtra i dlatego znikały ze strony.
        const tier = commandAccessTier(c);
        const matchesFilter = selected.includes(tier);

        return matchesFilter &&
          (`${c.command} ${c.description}`).toLowerCase().includes(query);
      });
      if (!items.length) return;

      total += items.length;
      const normalItems = items.filter(c => !c.subcategory);
      const musicModItems = items.filter(c => c.subcategory === "Bot muzyczny — moderacja");

      const renderGroup = (title, group) => {
        if (!group.length) return "";
        return `<div class="command-subcategory"><h3>${title}</h3><div class="command-grid">${group.map(commandCard).join("")}</div></div>`;
      };

      html += `<section class="command-category">
        <div class="command-category-heading"><h2>${category}</h2><span>${items.length} ${items.length === 1 ? "komenda" : "komendy"}</span></div>
        ${renderGroup("", normalItems)}
        ${category === "Bot muzyczny" ? renderGroup("BOT MUZYCZNY — TYLKO MODERACJA", musicModItems) : ""}
      </section>`;
    });

    if (!total) html = `<div class="empty command-empty">Nie znaleziono komendy pasującej do wyszukiwania.</div>`;
    results.innerHTML = html;
    // Po zmianie filtrów przebuduj lewą nawigację, aby dostała tylko aktualnie
    // widoczne kategorie (np. MODERACJA po zaznaczeniu moderatora).
    if (typeof setupGlobalPageNavigation === "function") {
      setupGlobalPageNavigation();
    }
    if (window.MattCMS?.applyPageDecorGraphics) window.MattCMS.applyPageDecorGraphics(window.MattRoute.hash.replace(/^#\/?/, "") || "home");
  }

  filters.forEach(filter => filter.addEventListener("change", renderCommands));
  search.addEventListener("input", renderCommands);
  selectAll.addEventListener("click", () => {
    const allSelected = filters.every(f => f.checked);
    filters.forEach(f => { f.checked = !allSelected; });
    renderCommands();
  });
  renderCommands();
}

function setupImagePreview() {
  const triggers = [...document.querySelectorAll("[data-image-preview]")];
  if (!triggers.length) return;

  let modal = document.getElementById("site-image-preview");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "site-image-preview";
    modal.className = "site-image-preview";
    modal.setAttribute("aria-hidden", "true");
    modal.innerHTML = `
      <div class="site-image-preview-backdrop" data-image-preview-close></div>
      <div class="site-image-preview-dialog" role="dialog" aria-modal="true" aria-label="Podgląd obrazu">
        <button type="button" class="site-image-preview-close" data-image-preview-close aria-label="Zamknij podgląd">×</button>
        <img src="" alt="">
      </div>`;
    document.body.appendChild(modal);
  }

  const image = modal.querySelector("img");
  const closeButtons = [...modal.querySelectorAll("[data-image-preview-close]")];

  function closePreview() {
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("image-preview-open");
    window.setTimeout(() => { if (!modal.classList.contains("open")) image.src = ""; }, 180);
  }

  triggers.forEach(trigger => {
    if (trigger.dataset.previewReady === "1") return;
    trigger.dataset.previewReady = "1";
    trigger.addEventListener("click", () => {
      image.src = trigger.dataset.imagePreview;
      image.alt = trigger.dataset.imageAlt || trigger.querySelector("img")?.alt || "Podgląd obrazu";
      modal.classList.add("open");
      modal.setAttribute("aria-hidden", "false");
      document.body.classList.add("image-preview-open");
      modal.querySelector(".site-image-preview-close")?.focus();
    });
  });

  closeButtons.forEach(button => {
    if (button.dataset.previewCloseReady === "1") return;
    button.dataset.previewCloseReady = "1";
    button.addEventListener("click", closePreview);
  });

  if (modal.dataset.escapeReady !== "1") {
    modal.dataset.escapeReady = "1";
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && modal.classList.contains("open")) closePreview();
    });
  }
}


function setupEmotes7tvPage() {
  const root = document.querySelector(".emotes7tv-page");
  if (!root) return;
  const links = [...root.querySelectorAll("[data-emotes7tv-target]")];
  const sections = [...root.querySelectorAll("[data-emotes7tv-section]")];
  const progress = root.querySelector("[data-emotes7tv-progress]");
  links.forEach(link => link.addEventListener("click", () => {
    activateSidebarLink(links, link, sections, link.dataset.emotes7tvTarget, progress);
  }));
}

function setupGlobalPageNavigation() {
  const currentPath = window.MattRoute.hash.replace(/^#\/?/, "").replace(/^\/+|\/+$/g, "");

  // Te podstrony celowo nie korzystają z automatycznego paska nawigacji.
  if (currentPath.startsWith("rules/") || currentPath === "moderator/team") return;

  // Dixper i Bingo mają własną, ręcznie dopracowaną nawigację.
  if (document.querySelector(".dixper-page-minimal, .bingo-page-minimal, .recommended-page, .downloads-page, .emotes7tv-page")) return;

  const panel = document.querySelector("#app .page-panel");
  const isCommandsPage = /(?:^|\/)commands$/.test(currentPath);
  if (!panel) return;

  // Strona komend jest dynamiczna. Po zmianie filtrów WIDZ/VIP/MOD
  // lista sekcji może się zmienić, dlatego przebudowujemy jej nawigację.
  if (panel.dataset.globalNavReady === "1") {
    if (!isCommandsPage) return;
    const oldLayout = panel.querySelector(".site-page-nav-layout");
    const oldAside = panel.querySelector(".site-page-toc");
    const oldContent = panel.querySelector(".site-page-nav-content");
    if (oldLayout && oldContent) {
      const children = [...oldContent.children];
      children.forEach(child => oldLayout.parentElement?.insertBefore(child, oldLayout));
      oldLayout.remove();
    }
    oldAside?.remove();
    delete panel.dataset.globalNavReady;
    panel.classList.remove("with-global-page-nav");
  }

  // Na stronie komend w nawigacji pokazujemy wyłącznie sekcje z kategoriami.
  // Dzięki temu nie pojawia się sztuczna pozycja „Początek” odnosząca się do nagłówka H1.
  const isVipPage = currentPath === "viewer/vip";
  const isModeratorBenefitsPage = currentPath === "moderator/benefits";
  const isDiscordJoinPage = currentPath === "discord/join";
  const headingSelector = isCommandsPage ? ".command-category-heading h2" : (isVipPage ? "#vip-get-section, #vip-lose-section, #vip-benefits-section" : (isModeratorBenefitsPage ? ".moderator-recruit-content h2, .moderator-benefits-heading h2, .moderator-benefits-bottom h2" : "h1, h2"));
  let headings = [...panel.querySelectorAll(headingSelector)]
    .filter(heading => !heading.closest(".site-page-toc") && heading.offsetParent !== null);

  // Strona VIP nie pokazuje głównego nagłówka jako pozycji "Początek".
  // Pierwsza pozycja nawigacji zaczyna się od pierwszej sekcji informacyjnej.
  if ((isVipPage || isModeratorBenefitsPage) && headings.length > 0 && headings[0].tagName === "H1") {
    headings.shift();
  }
  if (headings.length < 2) return;

  panel.dataset.globalNavReady = "1";
  panel.classList.add("with-global-page-nav");

  headings.forEach((heading, index) => {
    if (isDiscordJoinPage && index === 0) {
      // Pierwszy element Discorda jest specjalny: nawigacja ma wskazywać
      // cały wrapper hero, a nie sam nagłówek H1.
      heading.dataset.pageNavTarget = "discord-join-hero";
    }
    if (isVipPage) {
      const vipIds = ["vip-get-section", "vip-lose-section", "vip-benefits-section"];
      if (vipIds[index]) heading.id = vipIds[index];
    } else if (isModeratorBenefitsPage) {
      const moderatorIds = ["moderator-how-to-section", "moderator-benefits-section", "moderator-activity-section"];
      if (moderatorIds[index]) heading.id = moderatorIds[index];
    }
    if (!heading.id) heading.id = `page-section-${index + 1}`;
    heading.dataset.pageNavHeading = "1";
  });

  const backLink = [...panel.children].find(child => child.classList?.contains("back-link"));
  const movable = [...panel.children].filter(child => child !== backLink);
  const content = document.createElement("div");
  content.className = "site-page-nav-content";
  movable.forEach(child => content.appendChild(child));

  const aside = document.createElement("aside");
  aside.className = "dixper-toc site-page-toc";
  aside.setAttribute("aria-label", "Nawigacja po tej stronie");
  aside.innerHTML = `
    <div class="dixper-toc-title">NA TEJ STRONIE</div>
    <div class="dixper-toc-track" aria-hidden="true"><span data-site-page-progress></span></div>
    ${headings.map((heading, index) => {
      const raw = heading.textContent.replace(/\s+/g, " ").trim();
      const label = !isCommandsPage && index === 0 && window.MattRoute.hash.includes("/viewer/vip") ? "JAK ZOSTAĆ VIPEM?" : (!isCommandsPage && index === 0 && isModeratorBenefitsPage ? raw : (!isCommandsPage && index === 0 && isDiscordJoinPage ? "Wstęp" : (!isCommandsPage && index === 0 ? "Początek" : (raw.length > 34 ? `${raw.slice(0, 32)}…` : raw))));
      const navTarget = heading.dataset.pageNavTarget || heading.id;
      return `<button type="button" class="dixper-toc-link site-page-toc-link${index === 0 ? " active" : ""}" data-site-page-target="${navTarget}"><span>${String(index + 1).padStart(2, "0")}</span>${label}</button>`;
    }).join("")}`;

  const layout = document.createElement("div");
  layout.className = "dixper-reading-layout site-page-nav-layout";
  layout.append(aside, content);
  if (backLink) backLink.insertAdjacentElement("afterend", layout);
  else panel.prepend(layout);

  const links = [...aside.querySelectorAll("[data-site-page-target]")];
  const progress = aside.querySelector("[data-site-page-progress]");

  links.forEach(link => link.addEventListener("click", () => {
    activateSidebarLink(links, link, headings, link.dataset.sitePageTarget, progress);
  }));
}

function discordJoinPage() {
  return `
    <div class="container content-wrap discord-join-page">
      <div class="page-panel discord-join-panel">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <div class="discord-join-highlight-wrapper sidebar-nav-highlight-target" id="discord-join-hero">
        <header class="discord-join-hero">
          <div class="discord-join-hero-copy">
            <span class="discord-join-kicker">NASZ DISCORD / DOŁĄCZ DO SPOŁECZNOŚCI</span>
            <h1>WBIJ DO <span>MATT'S WORLD</span></h1>
            <p>Discord to centrum naszej społeczności poza transmisją — rozmowy, wspólne granie, eventy, ogłoszenia i szybki kontakt z ekipą. Zajrzyj do środka i ustaw serwer tak, żeby pokazywał dokładnie to, co Cię interesuje.</p>

            <div class="discord-join-actions">
              <a class="discord-join-primary" id="page-discord-link" data-site-link="discordUrl" href="#" target="_blank" rel="noopener">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.54 4.44A16.2 16.2 0 0 0 15.6 3.2l-.48.98a14.8 14.8 0 0 0-6.24 0L8.4 3.2a16.2 16.2 0 0 0-3.94 1.24C2.2 7.72 1.5 11.1 1.84 14.42a15.7 15.7 0 0 0 4.8 2.44l1.17-1.6c-.63-.23-1.22-.5-1.77-.82l.43-.34c3.5 1.64 7.48 1.64 10.98 0l.43.34c-.55.32-1.14.59-1.77.82l1.17 1.6a15.7 15.7 0 0 0 4.8-2.44c.4-3.84-.65-7.19-2.54-9.98ZM8.6 13.6c-1.02 0-1.85-.94-1.85-2.1s.82-2.1 1.85-2.1 1.87.94 1.85 2.1c0 1.16-.82 2.1-1.85 2.1Zm6.8 0c-1.02 0-1.85-.94-1.85-2.1s.82-2.1 1.85-2.1 1.87.94 1.85 2.1c0 1.16-.82 2.1-1.85 2.1Z"/></svg>
                DOŁĄCZ DO SERWERA
              </a>
              <a class="discord-join-secondary" href="#/discord/channels">ZOBACZ OPIS KANAŁÓW →</a>
            </div>
          </div>

          <div class="discord-server-summary" data-discord-server-summary>
            <div class="discord-server-icon" data-discord-server-icon>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.54 4.44A16.2 16.2 0 0 0 15.6 3.2l-.48.98a14.8 14.8 0 0 0-6.24 0L8.4 3.2a16.2 16.2 0 0 0-3.94 1.24C2.2 7.72 1.5 11.1 1.84 14.42a15.7 15.7 0 0 0 4.8 2.44l1.17-1.6c-.63-.23-1.22-.5-1.77-.82l.43-.34c3.5 1.64 7.48 1.64 10.98 0l.43.34c-.55.32-1.14.59-1.77.82l1.17 1.6a15.7 15.7 0 0 0 4.8-2.44c.4-3.84-.65-7.19-2.54-9.98ZM8.6 13.6c-1.02 0-1.85-.94-1.85-2.1s.82-2.1 1.85-2.1 1.87.94 1.85 2.1c0 1.16-.82 2.1-1.85 2.1Zm6.8 0c-1.02 0-1.85-.94-1.85-2.1s.82-2.1 1.85-2.1 1.87.94 1.85 2.1c0 1.16-.82 2.1-1.85 2.1Z"/></svg>
            </div>
            <div>
              <small>TWÓJ SERWER</small>
              <strong data-discord-server-name>MATT'S WORLD</strong>
              <div class="discord-live-stats">
                <span><i class="online-dot"></i><b data-discord-online-count>—</b> online</span>
                <span><i class="member-dot"></i><b data-discord-member-count>—</b> członków</span>
              </div>
            </div>
          </div>
        </header>
        </div>

<section class="discord-join-steps" id="discord-steps">
          <div class="discord-section-title">
            <div>
              <span>01 / START</span>
              <h2>TRZY KROKI I JESTEŚ U SIEBIE</h2>
            </div>
          </div>
          <div class="discord-step-grid">
            <article><b>01</b><div><h3>DOŁĄCZ</h3><p>Kliknij przycisk zaproszenia i zaakceptuj wejście na serwer MATT'S WORLD.</p></div></article>
            <article><b>02</b><div><h3>SKONFIGURUJ</h3><p>Otwórz <strong>#konfiguracja-tickets</strong> i wybierz role, gry oraz powiadomienia, które chcesz otrzymywać.</p></div></article>
            <article><b>03</b><div><h3>WPADAJ DO EKIPY</h3><p>Napisz na ogólnym, znajdź osoby do gry albo po prostu obserwuj, co aktualnie dzieje się w społeczności.</p></div></article>
          </div>
        </section>

<div id="discord-custom-bubbles" class="discord-custom-bubbles">
        <section class="discord-configure-section discord-callout-red" id="discord-configure" data-discord-callout>
          <div class="discord-configure-icon" aria-hidden="true">⚙</div>
          <div class="discord-configure-copy">
            <span>02 / TWÓJ DISCORD, TWOJE ZASADY</span>
            <h2>ZACZNIJ OD <strong>#konfiguracja-tickets</strong></h2>
            <p>Po wejściu na serwer koniecznie zajrzyj na kanał <strong>#konfiguracja-tickets</strong>. To właśnie tam możesz dopasować Discorda pod siebie — wybrać interesujące Cię gry i powiadomienia, ograniczyć kanały, których nie potrzebujesz, oraz ustawić serwer tak, żeby był dla Ciebie wygodny zamiast przeładowany.</p>
            <p class="discord-configure-highlight">Kilka kliknięć na początku i później widzisz przede wszystkim to, co naprawdę Cię interesuje.</p>
          </div>
          <a class="discord-configure-button" id="discord-configure-invite" href="#" data-site-link="discordUrl" target="_blank" rel="noopener">WEJDŹ I SKONFIGURUJ →</a>
        </section>
        </div>

<section class="discord-preview-section" id="discord-preview">
  <div class="discord-section-title">
    <div>
      <span>03 / PODGLĄD SERWERA</span>
      <h2>TAK WYGLĄDA MATT'S WORLD</h2>
    </div>
    <p>Przykładowy widok zbudowany na podstawie naszego prawdziwego układu Discorda. Pokazuje kategorie, kanały, powiadomienia i listę społeczności w stylu zbliżonym do tego, co zobaczysz po dołączeniu.</p>
  </div>

  <div class="discord-showcase-wrap">
    <div class="discord-showcase-note">
      <span>PODGLĄD MATT'S WORLD</span>
      <strong>Więcej kanałów, więcej osób i układ bliższy prawdziwemu serwerowi</strong>
      <p>Podgląd jest poglądowy — aktualna zawartość kanałów i lista osób mogą się zmieniać na bieżąco.</p>
    </div>

    <div class="discord-app-preview discord-app-preview-expanded" aria-label="Przykładowy podgląd serwera MATT'S WORLD">
      <aside class="discord-app-rail" aria-label="Przykładowe ikony serwerów">
        <div class="discord-app-home discord-rail-icon discord-rail-home" aria-label="Discord">
          <svg class="discord-rail-discord-logo" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.54 4.44A16.2 16.2 0 0 0 15.6 3.2l-.48.98a14.8 14.8 0 0 0-6.24 0L8.4 3.2a16.2 16.2 0 0 0-3.94 1.24C2.2 7.72 1.5 11.1 1.84 14.42a15.7 15.7 0 0 0 4.8 2.44l1.17-1.6c-.63-.23-1.22-.5-1.77-.82l.43-.34c3.5 1.64 7.48 1.64 10.98 0l.43.34c-.55.32-1.14.59-1.77.82l1.17 1.6a15.7 15.7 0 0 0 4.8-2.44c.4-3.84-.65-7.19-2.54-9.98ZM8.6 13.6c-1.02 0-1.85-.94-1.85-2.1s.82-2.1 1.85-2.1 1.87.94 1.85 2.1c0 1.16-.82 2.1-1.85 2.1Zm6.8 0c-1.02 0-1.85-.94-1.85-2.1s.82-2.1 1.85-2.1 1.87.94 1.85 2.1c0 1.16-.82 2.1-1.85 2.1Z"/></svg>
        </div>
        <div class="discord-app-server discord-rail-icon discord-current-server" data-discord-rail-server-icon>
          <img src="assets/pictures/logo/matthevc-monkey.png" alt="MATT'S WORLD">
        </div>
        <div class="discord-rail-icon rail-orange">🔥</div>
        <div class="discord-rail-icon rail-red">🎮</div>
        <div class="discord-rail-icon rail-blue">⚡</div>
        <div class="discord-rail-icon rail-purple">💀</div>
        <div class="discord-rail-icon rail-green">🧪</div>
        <div class="discord-rail-icon rail-pink">✨</div>
        <div class="discord-rail-icon rail-gold">🏆</div>
      </aside>

      <aside class="discord-app-channels">
        <div class="discord-app-server-title">
          <strong data-discord-widget-name>MATT'S WORLD</strong>
          <span>⌄</span>
        </div>

        <div class="discord-app-boost">✦ <span>cel dot. wzmocnienia</span><b>2/3</b></div>

        <div class="discord-app-channel-section">
          <div class="discord-app-category">TICKET <b>＋</b></div>
        </div>

        <div class="discord-app-channel-section">
          <div class="discord-app-category">TWITCH/KONFIGURACJA <b>＋</b></div>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-twitch"><span class="channel-icon ticket">🎫</span> konfiguracja-tickets</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-twitch"><span class="channel-icon megaphone">📣</span> ogłoszenia</a>
          <a class="discord-app-channel active live" href="#/discord/channels?jump=discord-role-twitch"><span class="channel-icon live">●</span> live-alert</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-twitch"><span class="channel-icon rules">☑</span> regulamin</a>
        </div>

        <div class="discord-app-channel-section">
          <div class="discord-app-category">TEXT CHANNELS <b>＋</b></div>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-text"><span>＃</span> ogólny</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-text"><span>🎮</span> szukam-do-gry</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-text"><span>🖼</span> zdjęcia-grafika</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-text"><span>🎨</span> wasze-arcydzieła</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-text"><span>🤣</span> memy</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-text"><span>🎬</span> wideo</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-text"><span>✂</span> matt-klip</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-text"><span>📚</span> poradniki</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-text"><span>💸</span> promocje</a>
          <a class="discord-app-channel vip" href="#/discord/channels?jump=discord-role-roles"><span>◆</span> vip</a>
        </div>

        <div class="discord-app-channel-section">
          <div class="discord-app-category">VOICE ROOM <b>＋</b></div>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-voice"><span>🔊</span> POCZEKALNIA</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-voice"><span>🔴</span> STREAM ON</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-voice"><span>🌍</span> Global Voice</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-voice"><span>➕</span> Add Voice</a>
        </div>

        <div class="discord-app-channel-section compact">
          <div class="discord-app-category">DEAD BY DAYLIGHT <b>＋</b></div>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-games"><span>📰</span> nowości</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-games"><span>🧰</span> kodziki</a>
          <a class="discord-app-channel" href="#/discord/channels?jump=discord-role-games"><span>📖</span> poradnik</a>
        </div>
      </aside>

      <main class="discord-app-chat discord-live-chat">
        <header class="discord-app-chat-head">
          <div><span class="channel-live-dot">●</span><strong>live-alert</strong></div>
          <div class="discord-app-chat-icons" aria-hidden="true">⌕　⚑　♟　☻</div>
        </header>

        <div class="discord-app-messages discord-alert-feed">

          <div class="discord-app-date">12 CZERWCA 2026</div>

          <article class="discord-message discord-alert-message">
            <div class="discord-avatar avatar-alert">M</div>
            <div>
              <div class="discord-message-meta"><strong>Ojciec Mateusz</strong><span>16:08</span></div>
              <p>Hejka <strong>@Viewer</strong>! MatthevC właśnie odpalił streama — wpadasz?</p>
              <div class="discord-live-embed">
                <div class="discord-live-embed-accent"></div>
                <div class="discord-live-embed-copy">
                  <strong>MatthevC</strong>
                  <a href="#" data-site-link="twitchUrl" target="_blank" rel="noopener">Szukamy chętnych do lobby!</a>
                  <span>Ktoś chętny pobiegać? BINGO Z NAGRODAMI! DIXPER ON!</span>
                  <small>Viewers 20</small>
                </div>
                <img src="assets/pictures/logo/matthevc-monkey.png" alt="MatthevC">
                <div class="discord-live-preview-box">▶</div>
              </div>
            </div>
          </article>

          <div class="discord-app-date">13 CZERWCA 2026</div>

          <article class="discord-message discord-alert-message">
            <div class="discord-avatar avatar-alert">M</div>
            <div>
              <div class="discord-message-meta"><strong>Ojciec Mateusz</strong><span>09:05</span></div>
              <p>MatthevC właśnie odpalił streama — czas na kolejną transmisję.</p>
              <div class="discord-live-embed">
                <div class="discord-live-embed-accent"></div>
                <div class="discord-live-embed-copy">
                  <strong>MatthevC</strong>
                  <a href="#" data-site-link="twitchUrl" target="_blank" rel="noopener">Gramy ze społecznością</a>
                  <span>Wpadaj na stream i dołącz do ekipy.</span>
                  <small>Viewers 29</small>
                </div>
                <img src="assets/pictures/logo/matthevc-monkey.png" alt="MatthevC">
                <div class="discord-live-preview-box">▶</div>
              </div>
            </div>
          </article>
        </div>

        <div class="discord-app-composer">＋ <span>Napisz na # live-alert</span><b>🎁　😊　＋</b></div>
      </main>

      <aside class="discord-app-members discord-members-expanded">
        <div class="discord-members-search">Aktywność — <span data-discord-online-count>—</span> ◉</div>

        <div class="discord-member-group">STREAMER — 1</div>
        <div class="discord-member"><img class="member-avatar member-photo streamer" src="assets/pictures/logo/matthevc-monkey.png" alt="MatthevC"><div><strong class="role-streamer">MatthevC</strong><small>● streamer</small></div></div>

        <div class="discord-member-group">MODERACJA — 4</div>
        <div class="discord-member"><img class="member-avatar member-photo mod" src="assets/pictures/moderators/blackstaryolow.webp" alt="BlackStaryolow"><div><strong class="role-mod">BlackStaryolow</strong><small>Moderator główny</small></div></div>
        <div class="discord-member"><img class="member-avatar member-photo mod" src="assets/pictures/moderators/xorzech112.webp" alt="xorzech112"><div><strong class="role-mod">orzech</strong><small>Koordynator eventów</small></div></div>
        <div class="discord-member"><img class="member-avatar member-photo mod" src="assets/pictures/moderators/x_aeriel.webp" alt="x_aeriel"><div><strong class="role-mod">x_aeriel</strong><small>Opiekunka społeczności</small></div></div>
        <div class="discord-member"><img class="member-avatar member-photo mod" src="assets/pictures/moderators/texturalorc.webp" alt="texturalorc"><div><strong class="role-mod">textural_</strong><small>Strażnik Discorda</small></div></div>

        <div class="discord-member-group">VIP — 4</div>
        <div class="discord-member"><span class="member-avatar vip avatar-purple">N</span><div><strong class="role-vip">Nightmare</strong><small>🎮 Dead by Daylight</small></div></div>
        <div class="discord-member"><span class="member-avatar vip avatar-pink">S</span><div><strong class="role-vip">SandyNPC</strong><small>● online</small></div></div>
        <div class="discord-member"><span class="member-avatar vip avatar-green">W</span><div><strong class="role-vip">wazzzupek</strong><small>● online</small></div></div>
        <div class="discord-member"><span class="member-avatar vip avatar-gold">R</span><div><strong class="role-vip">Ramksio</strong><small>🎮 ze społecznością</small></div></div>

        <div class="discord-member-group">VIEWER — 6</div>
        <div class="discord-member"><span class="member-avatar avatar-gray">P</span><div><strong>.Pan_Niemowa</strong><small>🎮 ROBLOX</small></div></div>
        <div class="discord-member"><span class="member-avatar avatar-blue">X</span><div><strong>xMMKPLx</strong><small>😎 online</small></div></div>
        <div class="discord-member"><span class="member-avatar avatar-green">A</span><div><strong>Albert Wesker</strong><small>● online</small></div></div>
        <div class="discord-member"><span class="member-avatar avatar-purple">A</span><div><strong>amel_xa</strong><small>● online</small></div></div>
        <div class="discord-member"><span class="member-avatar avatar-teal">C</span><div><strong>cardi</strong><small>🌻 online</small></div></div>
        <div class="discord-member"><span class="member-avatar avatar-red">D</span><div><strong>Deli</strong><small>● online</small></div></div>
      </aside>
    </div>

  </div>
</section>

        
      </div>
    </div>
  `;
}



const BASE_DOWNLOAD_ITEMS = [
  {
    id: "download-twitch-words",
    type: "TXT",
    sizeLabel: "6 KB",
    category: "TWITCH",
    title: "Zakazane słowa na Twitchu",
    description: "Czytelna lista słów i zwrotów powiązana z naszym regulaminem Twitch. Przydatna dla widzów, moderatorów i osób, które chcą szybko sprawdzić zasady.",
    href: "downloads/twitch-zakazane-slowa-i-zwroty.txt",
    secondaryHref: "#/rules/twitch",
    secondaryLabel: "ZOBACZ REGULAMIN"
  },
  {
    id: "download-matt-reshade",
    type: "INI",
    sizeLabel: "4 KB",
    category: "PRESET RESHADE",
    title: "MattCreshade.ini",
    description: "Uniwersalny preset ReShade od Matta. Gotowy plik konfiguracyjny do pobrania bez szukania ustawień po Discordzie i wiadomościach.",
    href: "downloads/MattCreshade.ini"
  },
  {
    id: "download-dbd-reshade",
    type: "ZIP",
    sizeLabel: "511 KB",
    category: "DEAD BY DAYLIGHT",
    title: "Reshade Filters DBD",
    description: "Paczka filtrów ReShade od KinightLighta, polecana w społeczności Dead by Daylight. Wszystkie pliki są spakowane w jednym archiwum ZIP.",
    href: "downloads/Reshade Filters DBD.zip"
  }
];

function downloadTypeFromHref(value = '') {
  const clean = String(value || '').split('?')[0].split('#')[0];
  const name = decodeURIComponent(clean.split('/').pop() || '');
  const ext = name.includes('.') ? name.split('.').pop() : '';
  return String(ext || 'PLIK').toUpperCase().slice(0, 8);
}

function downloadIcon(type = 'PLIK') {
  const t = String(type || 'PLIK').toUpperCase();
  if (t === 'ZIP' || t === 'RAR' || t === '7Z') return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h9l5 5v13H5V3Zm2 2v14h10V9h-4V5H7Zm8 .8V7h1.2L15 5.8ZM9 9h2v2H9V9Zm2 2h2v2h-2v-2Zm-2 2h2v2H9v-2Zm2 2h2v2h-2v-2Z"/></svg>`;
  if (t === 'INI' || t === 'CFG' || t === 'JSON') return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h10v2H4V5Zm0 6h16v2H4v-2Zm0 6h12v2H4v-2Zm13-13h3v4h-3V4ZM9 10h3v4H9v-4Zm9 6h3v4h-3v-4Z"/></svg>`;
  if (t === 'TXT' || t === 'PDF' || t === 'DOC' || t === 'DOCX') return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h9l5 5v13H5V3Zm2 2v14h10V9h-4V5H7Zm2 7h6v2H9v-2Zm0 4h6v2H9v-2Z"/></svg>`;
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h9l5 5v13H5V3Zm2 2v14h10V9h-4V5H7Zm5 6v4.2l1.6-1.6 1.4 1.4-4 4-4-4 1.4-1.4 1.6 1.6V11h2Z"/></svg>`;
}

function downloadCmsConfig() {
  const raw = window.MattCMS?.get('downloads_config', null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { order: [], overrides: {}, hidden: [], custom: [], visibility: {}, notes: {} };
  return {
    order: Array.isArray(raw.order) ? raw.order.map(String) : [],
    overrides: raw.overrides && typeof raw.overrides === 'object' && !Array.isArray(raw.overrides) ? raw.overrides : {},
    hidden: Array.isArray(raw.hidden) ? raw.hidden.map(String) : [],
    custom: Array.isArray(raw.custom) ? raw.custom : [],
    visibility: raw.visibility && typeof raw.visibility === 'object' && !Array.isArray(raw.visibility) ? raw.visibility : {},
    notes: raw.notes && typeof raw.notes === 'object' && !Array.isArray(raw.notes) ? raw.notes : {}
  };
}

function resolvedDownloadItems() {
  const config = downloadCmsConfig();
  const hidden = new Set(config.hidden);
  const items = [];
  BASE_DOWNLOAD_ITEMS.forEach(base => {
    if (hidden.has(base.id)) return;
    const override = config.overrides?.[base.id] || {};
    items.push({ ...base, ...override, id: base.id, source: 'github' });
  });
  (config.custom || []).forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const id = String(item.id || `download-custom-${index + 1}`);
    if (hidden.has(id)) return;
    items.push({ ...item, id, source: 'cms' });
  });
  const canPreviewHiddenDownloads = window.currentUserRole === 'admin' || window.mattHasPermission?.('downloads.preview.nonpublic') === true;
  const publicItems = items.filter(item => {
    if (canPreviewHiddenDownloads) return true;
    const meta = config.visibility?.[String(item.id)] || {};
    const visibility = String(meta.visibility || 'public').toLowerCase();
    if (visibility === 'hidden' || visibility === 'draft') return false;
    if (visibility === 'scheduled') {
      const when = new Date(meta.publishAt || 0).getTime();
      return Number.isFinite(when) && when > 0 && when <= Date.now();
    }
    return true;
  });
  const order = new Map((config.order || []).map((id, index) => [String(id), index]));
  publicItems.sort((a, b) => {
    const ai = order.has(a.id) ? order.get(a.id) : 100000;
    const bi = order.has(b.id) ? order.get(b.id) : 100000;
    if (ai !== bi) return ai - bi;
    return 0;
  });
  return publicItems.map((item, index) => ({
    ...item,
    type: String(item.type || downloadTypeFromHref(item.href)).toUpperCase(),
    sizeLabel: String(item.sizeLabel || ''),
    category: String(item.category || 'PLIK'),
    title: String(item.title || `Plik ${index + 1}`),
    description: String(item.description || ''),
    href: String(item.href || '#'),
    secondaryHref: String(item.secondaryHref || ''),
    secondaryLabel: String(item.secondaryLabel || '')
  }));
}

window.MattDownloads = {
  baseItems: BASE_DOWNLOAD_ITEMS,
  getConfig: downloadCmsConfig,
  resolvedItems: resolvedDownloadItems,
  typeFromHref: downloadTypeFromHref
};

function downloadsPage() {
  const downloadItems = resolvedDownloadItems();

  const cards = downloadItems.map((item, index) => {
    const meta = [item.sizeLabel, item.category].filter(Boolean).join(' • ');
    return `
    <article
      class="downloads-card"
      id="${escapeHtml(item.id)}"
      data-collection-item
      data-search="${escapeHtml(`${item.title} ${item.type} ${meta} ${item.description}`.toLowerCase())}">
      <div class="downloads-card-icon">${downloadIcon(item.type)}</div>
      <div class="downloads-card-main">
        <div class="downloads-card-topline">
          <span class="downloads-type">${escapeHtml(item.type)}</span>
          <span class="downloads-meta">${escapeHtml(meta)}</span>
        </div>
        <h2>${escapeHtml(item.title)}</h2>
        <p>${escapeHtml(item.description)}</p>
        <div class="downloads-actions">
          <a class="downloads-primary" href="${escapeHtml(item.href)}" download>POBIERZ PLIK ↓</a>
          ${item.secondaryHref ? `<a class="downloads-secondary" href="${escapeHtml(item.secondaryHref)}">${escapeHtml(item.secondaryLabel || 'ZOBACZ WIĘCEJ')} →</a>` : ""}
        </div>
      </div>
      <div class="downloads-card-number">${String(index + 1).padStart(2, '0')}</div>
    </article>`;
  }).join("");

  return `
    <div class="container content-wrap downloads-page">
      <div class="page-panel downloads-panel">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <header class="downloads-hero">
          <div class="downloads-kicker">PLIKI DLA SPOŁECZNOŚCI</div>
          <h1>DO <span>POBRANIA</span></h1>
          <p>Wszystko, co warto mieć pod ręką, zebrałem w jednym miejscu. Bez przekopywania Discorda — wybierasz plik i pobierasz.</p>
          <div class="downloads-summary" aria-label="Podsumowanie sekcji">
            <span><strong>${downloadItems.length}</strong> plików</span>
            <span><strong>1</strong> miejsce</span>
            <span><strong>0</strong> zbędnego szukania</span>
          </div>
        </header>

        <section class="collection-toolbar downloads-toolbar" aria-label="Wyszukiwanie i widok plików">
          <label class="collection-search">
            <span>WYSZUKAJ PLIK</span>
            <div class="collection-search-box">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m20.6 19.2-4.4-4.4a7.3 7.3 0 1 0-1.4 1.4l4.4 4.4 1.4-1.4ZM5 10.5a5.5 5.5 0 1 1 11 0 5.5 5.5 0 0 1-11 0Z"/></svg>
              <input id="downloads-search" type="search" placeholder="Np. ReShade, Twitch, DBD..." autocomplete="off">
            </div>
          </label>

          <label class="collection-limit">
            <span>PLIKÓW NA STRONIE</span>
            <select id="downloads-page-size" aria-label="Liczba plików na stronie">
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="30">30</option>
              <option value="40">40</option>
              <option value="50">50</option>
            </select>
          </label>

          <div class="collection-summary" id="downloads-result-summary" aria-live="polite"></div>
        </section>

        <section id="downloads-list" class="downloads-list" aria-label="Pliki do pobrania">
          ${cards || '<div class="collection-empty">Aktualnie nie ma żadnych plików do pobrania.</div>'}
        </section>

        <div id="downloads-empty" class="collection-empty" hidden>Nie znaleziono plików pasujących do wyszukiwania.</div>
        <nav id="downloads-pagination" class="collection-pagination" aria-label="Strony plików"></nav>

        <section class="downloads-help">
          <div>
            <span class="downloads-help-label">WAŻNE</span>
            <h2>PLIKI POBIERASZ BEZPOŚREDNIO ZE STRONY</h2>
            <p>Jeżeli przeglądarka zamiast pobrać plik otworzy jego podgląd, użyj opcji „Zapisz jako” albo przycisku pobierania w przeglądarce.</p>
          </div>
        </section>
      </div>
    </div>
  `;
}

function recommendedStreamersPage() {
  const clipParent = location.hostname || "matthevc.github.io";
  const GAME_ART_MAP = {
    "Dead by Daylight": "https://static-cdn.jtvnw.net/ttv-boxart/Dead%20by%20Daylight-144x192.jpg",
    "Euro Truck Simulator 2": "https://static-cdn.jtvnw.net/ttv-boxart/Euro%20Truck%20Simulator%202-144x192.jpg",
    "League of Legends": "https://static-cdn.jtvnw.net/ttv-boxart/League%20of%20Legends-144x192.jpg",
    "Fortnite": "https://static-cdn.jtvnw.net/ttv-boxart/Fortnite-144x192.jpg",
    "Teamfight Tactics": "https://static-cdn.jtvnw.net/ttv-boxart/Teamfight%20Tactics-144x192.jpg",
    "VALORANT": "https://static-cdn.jtvnw.net/ttv-boxart/VALORANT-144x192.jpg",
    "Counter-Strike 2": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/730/library_600x900_2x.jpg",
    "R.E.P.O.": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/3241660/library_600x900_2x.jpg",
    "Among Us": "https://static-cdn.jtvnw.net/ttv-boxart/Among%20Us-144x192.jpg",
    "Mortal Kombat X": "https://static-cdn.jtvnw.net/ttv-boxart/Mortal%20Kombat%20X-144x192.jpg",
    "Mortal Kombat 11": "https://static-cdn.jtvnw.net/ttv-boxart/Mortal%20Kombat%2011-144x192.jpg"
  };

  const gameBoxArt = (name) => GAME_ART_MAP[name] || `https://static-cdn.jtvnw.net/ttv-boxart/${encodeURIComponent(name)}-144x192.jpg`;

  const cards = RECOMMENDED_STREAMERS.map((streamer, index) => `
    <article
      class="recommended-card"
      id="streamer-${streamer.login}"
      data-recommended-section
      data-streamer-login="${streamer.login}"
      data-streamer-name="${streamer.displayName}">
      <div class="recommended-head">
        <a
          class="recommended-avatar-link"
          href="${streamer.channelUrl}"
          target="_blank"
          rel="noopener"
          aria-label="Otwórz kanał Twitch ${streamer.displayName}">
          <span class="recommended-avatar-wrap">
            <img
              class="recommended-avatar"
              data-streamer-avatar
              src="https://unavatar.io/twitch/${streamer.login}"
              alt="Avatar ${streamer.displayName}"
              loading="lazy">
          </span>
          <span class="recommended-avatar-hover">TWITCH ↗</span>
        </a>

        <div class="recommended-meta">
          <span class="recommended-index">0${index + 1} / POLECANY TWÓRCA</span>
          <h2 data-streamer-name-target>${streamer.displayName}</h2>
          <p>${streamer.tagline}</p>
        </div>

        <div class="recommended-actions">
          <a class="recommended-action primary" href="${streamer.channelUrl}" target="_blank" rel="noopener">TWITCH ↗</a>
          <a class="recommended-action" href="${streamer.clipUrl}" target="_blank" rel="noopener">OTWÓRZ KLIP ↗</a>
        </div>
      </div>

      <div class="recommended-body">
        <div class="recommended-clip-frame">
          <iframe
            data-twitch-clip-src="https://clips.twitch.tv/embed?clip=${encodeURIComponent(streamer.clipSlug)}&parent=${encodeURIComponent(clipParent)}&autoplay=false"
            title="Polecany klip Twitch — ${streamer.displayName}"
            loading="lazy"
            allowfullscreen>
          </iframe>
        </div>

        <div class="recommended-side">
          <div class="recommended-note-box">
            <h3>NAJCZĘŚCIEJ OGRYWANE</h3>
            <div class="recommended-games">
              ${streamer.games.map(game => `
                <span class="recommended-game-chip">
                  <img src="${gameBoxArt(game)}" alt="${game}" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='https://static-cdn.jtvnw.net/ttv-static/404_boxart.jpg';">
                  <strong>${game}</strong>
                </span>
              `).join("")}
            </div>
          </div>
        </div>
      </div>
    </article>
  `).join("");

  const navigation = RECOMMENDED_STREAMERS.map((streamer, index) => `
    <button
      type="button"
      class="recommended-toc-link${index === 0 ? " active" : ""}"
      data-recommended-target="streamer-${streamer.login}">
      <span>${String(index + 1).padStart(2, "0")}</span>
      <strong>${streamer.displayName}</strong>
    </button>
  `).join("");

  return `
    <div class="container content-wrap recommended-page">
      <div class="page-panel recommended-panel">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>

        <header class="recommended-hero">
          <div class="recommended-hero-badge">MÓJ WATCHLIST</div>
          <h1>KIEDY MNIE NIE MA, <span>WPADAJ DO TYCH TWÓRCÓW</span></h1>
          <p>Jeśli akurat nie jestem na żywo, śmiało zaglądaj do tych osób. To twórcy, których mogę z czystym sumieniem polecić mojej społeczności — za klimat, regularność i dobrą energię na streamach.</p>
        </header>

        <div class="recommended-reading-layout">
          <aside class="recommended-toc" aria-label="Polecani streamerzy">
            <div class="recommended-toc-title">TWÓRCY</div>
            <div class="recommended-toc-track" aria-hidden="true"><span data-recommended-progress></span></div>
            ${navigation}
          </aside>

          <main class="recommended-grid">${cards}</main>
        </div>
      </div>
    </div>
  `;
}

function contactPage() {
  return `
    <div class="container content-wrap">
      <div class="page-panel contact-panel">
        <a class="back-link" href="#/">← WRÓĆ NA START</a>
        <h1>WNIOSKI / <span>KONTAKT</span></h1>
        <p>To miejsce do wszystkich ważniejszych spraw dotyczących społeczności. Możesz tutaj napisać podanie o unbana, złożyć skargę lub zażalenie, poinformować z kim nie chcesz grać, zaproponować zmiany i usprawnienia, przesłać propozycję współpracy, zgłosić kandydaturę albo napisać w innej sprawie. Wypełnij formularz, a wiadomość trafi do ekipy MATT'S WORLD.</p>

        <form id="contact-form" class="contact-form">
          <div class="form-grid">
            <label>
              <span>NICK Z TWITCHA <b>*</b></span>
              <input type="text" name="twitch_nick" maxlength="50" required placeholder="np. MatthevC">
            </label>
            <label>
              <span>ADRES E-MAIL ZWROTNY <b>*</b></span>
              <input type="email" name="reply_email" maxlength="120" required placeholder="twoj@email.pl">
            </label>
          </div>

          <label>
            <span>TEMAT <b>*</b></span>
            <select name="topic" id="contact-topic" required>
              <option value="" selected disabled>Wybierz temat</option>
              <option>Podanie o unbana</option>
              <option>Skarga lub zażalenie</option>
              <option>Informacja — z kim nie chcę grać</option>
              <option>Propozycja zmian lub usprawnień</option>
              <option>Propozycja współpracy / marketing</option>
              <option>Zgłoszenie swojej kandydatury na moderatora</option>
              <option>Prośba o przydzielenie uprawnień</option>
              <option>Inna sprawa</option>
            </select>
          </label>

          <div id="matt-contact-details" class="matt-contact-details" aria-live="polite"></div>
          <label>
            <span>WIADOMOŚĆ <b>*</b></span>
            <textarea name="message" id="contact-message" minlength="5" maxlength="1000" required placeholder="Opisz sprawę (minimum 5 znaków)..."></textarea>
            <small class="char-counter"><span id="message-counter">0</span>/1000</small>
          </label>

          <input type="text" name="_honey" class="honeypot" tabindex="-1" autocomplete="off">
          <input type="hidden" name="_subject" id="contact-subject" value="KONTAKT — MATT'S WORLD">
          <input type="hidden" name="_template" value="table">
          <input type="hidden" name="_captcha" value="false">

          <button type="submit" class="form-submit">WYŚLIJ WIADOMOŚĆ →</button>
          <div id="contact-status" class="form-status" role="status" aria-live="polite"></div>
        </form>

        <div class="contact-note">Zgłoszenie trafia do prywatnej skrzynki w Centrum Administratora i jest przesyłane na adres <strong>matthevc.twitch@gmail.com</strong>. Dane kontaktowe są widoczne wyłącznie dla administratora. Nie wpisuj haseł ani danych wrażliwych.</div>
      </div>
    </div>
  `;
}

const FALLBACK_EVENTS = [
  {
    id: "crossowa-niedziela-2vs8",
    date: "2026-08-16",
    title: "CROSSOWA NIEDZIELA 2vs8",
    excerpt: "Ostatni rozegrany przez nas event — Crossowa Niedziela 2vs8, która odbyła się 16 sierpnia 2026 roku.",
    content: "CROSSOWA NIEDZIELA 2vs8 osbędzie się 16 sierpnia 2026 roku. Wymagana gra na Steam oraz miła atmosfera, bez toksyczności.",
    image: "assets/pictures/events/crossowa-niedziela-2vs8.png",
    endDate: "2026-08-16",
    fallback: true
  }
];

function getEventsUrl() {
  // Relatywna ścieżka działa niezależnie od nazwy repozytorium GitHub Pages.
  const script = [...document.scripts].find(el => /(?:^|\/)app\.js(?:\?|$)/.test(el.getAttribute('src') || ''));
  return new URL('events/events.json', script ? script.src : document.baseURI).href;
}

const EVENTS_CACHE_KEY = "matt_events_rows_v4";
const EVENTS_CACHE_TTL = 2 * 60 * 1000;
let __eventsRowsCache = null;
let __eventsRowsCacheAt = 0;
let __eventsRowsPromise = null;

function readEventsRowsCache() {
  if (__eventsRowsCache && Date.now() - __eventsRowsCacheAt < EVENTS_CACHE_TTL) return __eventsRowsCache;
  try {
    const raw = sessionStorage.getItem(EVENTS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.data) || Date.now() - Number(parsed.at || 0) >= EVENTS_CACHE_TTL) return null;
    __eventsRowsCache = parsed.data;
    __eventsRowsCacheAt = Number(parsed.at || Date.now());
    return __eventsRowsCache;
  } catch (_) { return null; }
}

function writeEventsRowsCache(rows) {
  __eventsRowsCache = Array.isArray(rows) ? rows : [];
  __eventsRowsCacheAt = Date.now();
  try { sessionStorage.setItem(EVENTS_CACHE_KEY, JSON.stringify({ at: __eventsRowsCacheAt, data: __eventsRowsCache })); } catch (_) {}
}

async function fetchEventRows(force = false) {
  if (!force) {
    const cached = readEventsRowsCache();
    if (cached) return cached;
    if (__eventsRowsPromise) return __eventsRowsPromise;
  }
  __eventsRowsPromise = (async () => {
    const { data, error } = await firebaseClient
      .from("events")
      .select("*")
      .order("start_date", { ascending: false });
    if (error) throw error;
    const rows = Array.isArray(data) ? data : [];
    writeEventsRowsCache(rows);
    return rows;
  })();
  try { return await __eventsRowsPromise; } finally { __eventsRowsPromise = null; }
}

window.mattRefreshEventRows = () => fetchEventRows(true);

async function loadEvents() {
  console.log("[MATT'S WORLD] Ładowanie eventów z cache/Firebase...");

  try {
    const data = await fetchEventRows(false);

    const workflow = window.MattCMS?.get('event_workflow', {}) || {};
    const canPreviewHidden = window.currentUserRole === 'admin' || window.mattHasPermission?.('events.preview.nonpublic') === true;
    const events = (data || []).map(event => {
      const meta = workflow?.[String(event.id)] || {};
      const visibility = String(meta.visibility || 'public').toLowerCase();
      const publishAt = meta.publishAt || event.publish_date || null;
      const scheduledAt = publishAt ? new Date(publishAt).getTime() : 0;
      const isScheduledReady = visibility !== 'scheduled' || (Number.isFinite(scheduledAt) && scheduledAt > 0 && scheduledAt <= Date.now());
      const ongoing = meta.ongoing === true || isEventDbOngoingEnd(event.end_date);
      const archived = visibility === 'archived' || (meta.autoArchive === true && !ongoing && event.end_date && new Date(event.end_date).getTime() <= Date.now());
      return {
        id: event.id,
        title: event.title,
        date: event.start_date,
        endDate: ongoing ? null : event.end_date,
        ongoing,
        image: event.image_url,
        imageFit: event.image_fit || meta.imageFit || "contain",
        mainImage: event.main_image_url && event.main_image_url !== event.image_url ? event.main_image_url : (String(event.id) === "f4cc906c-3555-44a5-a856-815d40cbb301" && event.media_revision !== 2 ? "assets/pictures/events/event-1795507106780-6c77ca2d-a53f-4bf0-80d5-c09662437efb.png" : (event.image_mode === "shared" ? event.image_url : meta.mainImageUrl || event.main_image_url || event.image_url)),
        mainImageFit: event.main_image_fit || meta.mainImageFit || "contain",
        excerpt: (event.description || "").length > 150 ? (event.description || "").slice(0,150) + "..." : (event.description || ""),
        content: event.description || "",
        publishDate: event.publish_date,
        visibility,
        archived,
        _publicVisible: canPreviewHidden || (!['draft','hidden'].includes(visibility) && isScheduledReady)
      };
    }).filter(event => event._publicVisible);

    console.log("[MATT'S WORLD] Pobrano eventów z Firebase:", events.length);

    return events;

  } catch (error) {
    console.error("[MATT'S WORLD] Nie udało się pobrać eventów z Firebase:", error);
    console.warn("[MATT'S WORLD] Używam wbudowanego eventu awaryjnego.");
    return FALLBACK_EVENTS;
  }
}

// Neutralna grafika zastępcza bez powtarzania tytułu i opisu wydarzenia.
function mattEventFallbackImage(event) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675" width="1200" height="675"><defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#0b121b"/><stop offset=".55" stop-color="#251018"/><stop offset="1" stop-color="#09090d"/></linearGradient><radialGradient id="glow"><stop stop-color="#a32037" stop-opacity=".6"/><stop offset="1" stop-color="#a32037" stop-opacity="0"/></radialGradient></defs><rect width="1200" height="675" fill="url(#bg)"/><circle cx="940" cy="180" r="420" fill="url(#glow)"/><g fill="none" stroke="#b63a49" stroke-opacity=".28"><path d="M0 550L500 70 1200 550M0 300L700 670 1200 80"/><circle cx="930" cy="330" r="220"/><circle cx="930" cy="330" r="170"/></g><g fill="#f1e8e8" opacity=".86"><path d="M575 244l55 34v118l-55 34-55-34V278zm-23 53v81l23 15 23-15v-81l-23-15z"/><path d="M480 328h-65v-18h65zm190 0h65v-18h-65z"/></g><text x="600" y="505" text-anchor="middle" fill="#ddd0d0" font-family="Arial,sans-serif" font-weight="700" font-size="25" letter-spacing="8">MATT’S WORLD</text><text x="600" y="545" text-anchor="middle" fill="#bc6570" font-family="Arial,sans-serif" font-size="17" letter-spacing="7">WYDARZENIE</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// Ścieżki względne do grafik rozwiązywane względem katalogu strony,
// a nie adresu z hashem (#/events/...).
function mattEventImageUrl(value) {
  const raw = String(value || '').trim();
  if (!raw || /^(?:javascript|vbscript):/i.test(raw)) return '';
  if (/^(?:https?:|data:image\/|blob:)/i.test(raw)) return raw;
  try { return new URL(raw.replace(/^\.\//, ''), document.baseURI.split('#')[0]).href; }
  catch (_) { return ''; }
}

// Błędne lub niedostępne grafiki zastępujemy neutralnym obrazem.
document.addEventListener('error', function mattEventImageFallback(error) {
  const img = error.target;
  if (!(img instanceof HTMLImageElement) || !img.matches('img[data-matt-event-fallback]')) return;
  if (img.dataset.mattFallbackApplied === '1') return;
  img.dataset.mattFallbackApplied = '1';
  img.src = img.dataset.mattEventFallback || mattEventFallbackImage();
}, true);

function mattEventOpenImage(src, title) {
  const overlay = document.createElement('div');
  overlay.className = 'matt-event-lightbox';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Powiększona grafika wydarzenia');
  const img = document.createElement('img');
  img.src = src;
  img.alt = title || 'Grafika wydarzenia';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'matt-event-lightbox-close';
  close.textContent = '✕ Zamknij';
  const dismiss = () => { document.removeEventListener('keydown', onKey); overlay.remove(); };
  const onKey = event => { if (event.key === 'Escape') dismiss(); };
  close.addEventListener('click', dismiss);
  overlay.addEventListener('click', event => { if (event.target === overlay) dismiss(); });
  overlay.append(img, close);
  document.body.append(overlay);
  document.addEventListener('keydown', onKey);
  close.focus();
}

document.addEventListener('click', event => {
  const trigger = event.target.closest?.('[data-matt-event-zoom]');
  if (!trigger) return;
  const img = trigger.querySelector('img');
  if (!img) return;
  mattEventOpenImage(img.currentSrc || img.src, img.alt);
});

function eventCard(event) {
  const ended = isEventEnded(event);
  const ongoing = isEventOngoing(event);
  const archived = event.archived === true;
  const statusBadge = archived ? '<div class="event-ended-badge event-archive-badge">ARCHIWUM</div>' : (ended ? '<div class="event-ended-badge">ZAKOŃCZONY</div>' : (ongoing ? '<div class="event-ongoing-badge">∞ W TRAKCIE</div>' : ''));
  const fallback = mattEventFallbackImage(event);
  const coverUrl = mattEventImageUrl(event.image) || fallback;
  const cover = `<div class="event-cover event-cover-image${ended ? " event-cover-ended" : ""}${ongoing ? " event-cover-ongoing" : ""}">
         <img style="object-fit:${event.image ? escapeHtml(event.imageFit || "contain") : "cover"};object-position:center" src="${escapeHtml(coverUrl)}" data-matt-event-fallback="${escapeHtml(fallback)}" alt="Grafika wydarzenia: ${escapeHtml(event.title)}" loading="lazy">
         ${statusBadge}
       </div>`;

  return `
    <article
      class="event-card${ended ? " event-ended" : ""}${archived ? " event-archived" : ""}"
      data-collection-item
      data-search="${escapeHtml(`${event.title} ${event.excerpt || ""} ${event.content || ""} ${event.date || ""}`.toLowerCase())}">
      ${cover}
      <div class="event-body">
        <div class="event-date">${formatDate(event.date)}</div>
        <h2>${escapeHtml(event.title)}</h2>
        <p>${escapeHtml(event.excerpt)}</p>
        <div class="event-actions">
          <a class="event-read" href="#/events/${encodeURIComponent(event.id)}">CZYTAJ CAŁOŚĆ →</a>
        </div>

      </div>
    </article>
  `;
}

function setupHomeEventSlider(root) {
  const track = root.querySelector(".home-event-track");
  if (!track) return;

  const cards = [...track.children];
  if (!cards.length) return;

  let index = 0;

  // Nawigacja pokazuje dokładnie tyle pozycji, ile eventów
  // jest aktualnie wyświetlanych na stronie głównej (maks. 3).
  const dotsWrap = document.createElement("div");
  dotsWrap.className = "home-event-dots";
  dotsWrap.setAttribute("aria-label", "Wybór eventu");

  cards.forEach((_, i) => {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = "home-event-dot";
    dot.setAttribute("aria-label", `Event ${i + 1}`);
    dot.addEventListener("click", () => {
      index = i;
      move();
    });
    dotsWrap.appendChild(dot);
  });

  root.appendChild(dotsWrap);

  const updateDots = () => {
    dotsWrap.querySelectorAll(".home-event-dot").forEach((dot, i) => {
      const active = i === index;
      dot.classList.toggle("active", active);
      dot.setAttribute("aria-current", active ? "true" : "false");
    });
  };

  const move = () => {
    track.style.transform = `translateX(-${index * 100}%)`;
    updateDots();
  };

  root.querySelector(".right")?.addEventListener("click", () => {
    // Po przejściu z ostatniego eventu wracamy na pierwszy.
    index = index >= cards.length - 1 ? 0 : index + 1;
    move();
  });

  root.querySelector(".left")?.addEventListener("click", () => {
    // Po cofnięciu z pierwszego eventu przechodzimy na ostatni.
    index = index <= 0 ? cards.length - 1 : index - 1;
    move();
  });

  move();
}

function formatDate(date) {
  if (!date) return "Brak daty";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return "Brak daty";
  }

  try {
    return new Intl.DateTimeFormat("pl-PL", {
      day: "numeric", month: "long", year: "numeric"
    }).format(parsed);
  } catch (e) {
    return "Brak daty";
  }
}


function formatTime(date) {
  if (!date) return "--:--";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "--:--";
  return new Intl.DateTimeFormat("pl-PL", {hour:"2-digit", minute:"2-digit", hour12:false}).format(parsed);
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}



function collectionPageSequence(totalPages, currentPage) {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, index) => index + 1);

  const pages = new Set([1, totalPages, currentPage - 1, currentPage, currentPage + 1]);
  const sorted = [...pages].filter(page => page >= 1 && page <= totalPages).sort((a, b) => a - b);
  const result = [];

  sorted.forEach((page, index) => {
    if (index > 0 && page - sorted[index - 1] > 1) result.push("…");
    result.push(page);
  });

  return result;
}

function setupCollectionView({ storageKey, list, searchInput, pageSizeSelect, pagination, summary, empty, itemLabel, statusFilter }) {
  if (!list || !pageSizeSelect || !pagination) return;

  const items = [...list.querySelectorAll("[data-collection-item]")];
  if (!items.length) {
    if (pagination) pagination.innerHTML = "";
    if (summary) summary.textContent = `0 ${itemLabel}`;
    return;
  }

  const allowedSizes = [10, 20, 30, 40, 50];
  const savedSize = Number(localStorage.getItem(storageKey));
  let pageSize = allowedSizes.includes(savedSize) ? savedSize : 10;
  let currentPage = 1;
  let query = "";

  pageSizeSelect.value = String(pageSize);

  const renderCollection = () => {
    const normalizedQuery = query.trim().toLowerCase();
    const selectedStatus = statusFilter?.value || "all";
    const filtered = items.filter(item => {
      const matchesSearch = !normalizedQuery || (item.dataset.search || item.textContent).toLowerCase().includes(normalizedQuery);
      const isEnded = item.classList.contains("event-ended");
      const isArchived = item.classList.contains("event-archived");
      const matchesStatus = selectedStatus === "all"
        || (selectedStatus === "active" && !isEnded && !isArchived)
        || (selectedStatus === "ended" && isEnded && !isArchived)
        || (selectedStatus === "archived" && isArchived);
      return matchesSearch && matchesStatus;
    });
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    currentPage = Math.min(currentPage, totalPages);

    items.forEach(item => { item.hidden = true; });

    const start = (currentPage - 1) * pageSize;
    const visible = filtered.slice(start, start + pageSize);
    visible.forEach(item => { item.hidden = false; });

    if (empty) empty.hidden = filtered.length !== 0;

    if (summary) {
      if (!filtered.length) {
        summary.innerHTML = `<strong>0</strong> ${itemLabel}`;
      } else {
        const from = start + 1;
        const to = Math.min(start + pageSize, filtered.length);
        summary.innerHTML = `<strong>${from}–${to}</strong> z ${filtered.length} ${itemLabel} <span>•</span> strona ${currentPage} z ${totalPages}`;
      }
    }

    const pageButtons = collectionPageSequence(totalPages, currentPage).map(page => {
      if (page === "…") return `<span class="collection-page-ellipsis">…</span>`;
      return `<button type="button" class="collection-page-button${page === currentPage ? " active" : ""}" data-page="${page}" aria-label="Przejdź do strony ${page}"${page === currentPage ? ' aria-current="page"' : ""}>${page}</button>`;
    }).join("");

    pagination.innerHTML = `
      <button type="button" class="collection-page-arrow" data-page-action="prev" ${currentPage === 1 ? "disabled" : ""} aria-label="Poprzednia strona">←</button>
      <div class="collection-page-numbers">${pageButtons}</div>
      <button type="button" class="collection-page-arrow" data-page-action="next" ${currentPage === totalPages ? "disabled" : ""} aria-label="Następna strona">→</button>
    `;

    pagination.querySelectorAll("[data-page]").forEach(button => {
      button.addEventListener("click", () => {
        currentPage = Number(button.dataset.page);
        renderCollection();
        list.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    pagination.querySelector('[data-page-action="prev"]')?.addEventListener("click", () => {
      if (currentPage <= 1) return;
      currentPage -= 1;
      renderCollection();
      list.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    pagination.querySelector('[data-page-action="next"]')?.addEventListener("click", () => {
      if (currentPage >= totalPages) return;
      currentPage += 1;
      renderCollection();
      list.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  searchInput?.addEventListener("input", () => {
    query = searchInput.value;
    currentPage = 1;
    renderCollection();
  });

  statusFilter?.addEventListener("change", () => {
    currentPage = 1;
    renderCollection();
  });

  pageSizeSelect.addEventListener("change", () => {
    const selected = Number(pageSizeSelect.value);
    pageSize = allowedSizes.includes(selected) ? selected : 10;
    localStorage.setItem(storageKey, String(pageSize));
    currentPage = 1;
    renderCollection();
  });

  renderCollection();
}

function setupDownloadsPage() {
  const list = document.getElementById("downloads-list");
  if (!list) return;

  setupCollectionView({
    storageKey: "downloadsPageSize",
    list,
    searchInput: document.getElementById("downloads-search"),
    pageSizeSelect: document.getElementById("downloads-page-size"),
    pagination: document.getElementById("downloads-pagination"),
    summary: document.getElementById("downloads-result-summary"),
    empty: document.getElementById("downloads-empty"),
    itemLabel: "plików"
  });
}


async function renderEvents() {
  const events = await loadEvents();
  const list = document.getElementById("events-list");
  if (!list) return;

  list.innerHTML = events.length
    ? events.map(eventCard).join("")
    : `<div class="empty">Brak eventów. Dodaj pierwszy wpis w panelu administratora.</div>`;

  window.dispatchEvent(new CustomEvent("matt-events-rendered"));

  setupCollectionView({
    storageKey: "eventsPageSize",
    list,
    searchInput: document.getElementById("events-search"),
    pageSizeSelect: document.getElementById("events-page-size"),
    pagination: document.getElementById("events-pagination"),
    summary: document.getElementById("events-result-summary"),
    empty: document.getElementById("events-empty"),
    itemLabel: "eventów",
    statusFilter: document.getElementById("events-status-filter")
  });
}

async function renderEventDetail(id) {
  const events = await loadEvents();
  const event = events.find(e => String(e.id) === String(id));

  if (!event) {
    app.innerHTML = `
      <div class="container content-wrap">
        <div class="page-panel">
          <h1>EVENT <span>NIE ZNALEZIONY</span></h1>
          <a class="back-link" href="#/events">← WRÓĆ DO EVENTÓW</a>
        </div>
      </div>`;
    return;
  }

  app.innerHTML = `
    <div class="container content-wrap">
      <article class="page-panel event-detail-modern">
        <a class="back-link" href="#/events">← WRÓĆ DO EVENTÓW</a>
        <div class="event-publish-top">
          <span>OPUBLIKOWANO</span>
          ${formatDate(event.publishDate)}<div class="event-time"><span>🕒</span> ${formatTime(event.publishDate)}</div>
        </div>
        <div class="event-title-admin-row"><h1>${escapeHtml(event.title)}</h1></div>
        
        <button class="event-detail-image matt-event-zoom-trigger" type="button" data-matt-event-zoom title="Kliknij, aby powiększyć grafikę" aria-label="Powiększ grafikę wydarzenia">
          <img style="object-fit:${escapeHtml(event.mainImageFit || event.imageFit || "contain")};object-position:center" src="${escapeHtml(mattEventImageUrl(event.mainImage || event.image) || mattEventFallbackImage(event))}" data-matt-event-fallback="${escapeHtml(mattEventFallbackImage(event))}" alt="Grafika wydarzenia: ${escapeHtml(event.title)}">
          <span class="matt-event-zoom-hint">⤢ Powiększ grafikę</span>
        </button>
        <div class="event-dates-box">
          <div><small>ROZPOCZĘCIE</small><strong>${formatDate(event.date)}<div class="event-time"><span>🕒</span> ${formatTime(event.date)}</div></strong></div>
          <div class="${isEventOngoing(event) ? 'event-date-ongoing' : ''}"><small>ZAKOŃCZENIE</small><strong>${eventEndStatusHtml(event)}</strong></div>
        </div>
        <div class="event-detail-description article-text">
          ${escapeHtml(event.content || event.excerpt || "").replace(/\n/g, "<br><br>")}
        </div>
      </article>
    </div>
  `;
  window.dispatchEvent(new Event("matt-event-detail-rendered"));
}


function notFoundPage(path = "") {
  const prettyPath = path ? `#/${path}` : "#/(brak ścieżki)";
  return `
    <div class="container content-wrap error-page-wrap">
      <section class="error-panel" aria-labelledby="error-page-title">
        <div class="error-layout">
          <div class="error-copy">
            <div class="error-kicker">STRONA BŁĘDU / MATT'S WORLD</div>
            <div class="error-code">404</div>
            <h1 id="error-page-title">UPS... COŚ POSZŁO <span>NIE TAK</span></h1>
            <div class="error-divider" aria-hidden="true"></div>
            <p>Wygląda na to, że ta podstrona zniknęła, nigdy nie istniała albo jest chwilowo w remoncie. Pjoter dalej próbuje ogarnąć, co się tu wydarzyło zanim przyjdzie Janusz oraz Pan Wiesio.</p>
            <div class="error-actions">
              <a class="error-btn primary" href="#/">
                <span class="error-btn-icon" aria-hidden="true">⌂</span>
                <span>WRÓĆ NA START</span>
              </a>
              <a class="error-btn secondary" href="#/?jump=home-sections">
                <span class="error-btn-icon" aria-hidden="true">▦</span>
                <span>NAJWAŻNIEJSZE SEKCJE</span>
              </a>
            </div>
            <div class="error-path">Nie znaleziono: <code>${escapeHtml(prettyPath)}</code></div>
          </div>
          <div class="error-visual" aria-hidden="true">
            <div class="error-visual-frame">
              <img class="error-monkey-render" src="assets/pictures/error/404-monkey-render.png" alt="">
            </div>
          </div>
        </div>
      </section>
    </div>
  `;
}

function errorMonkeySceneSvg() {
  return `
    <svg class="error-monkey-svg" viewBox="0 0 640 500" role="img" aria-label="Kapucynka budowlaniec drapiąca się po głowie">
      <defs>
        <linearGradient id="vestGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ffd34d"></stop>
          <stop offset="100%" stop-color="#c98613"></stop>
        </linearGradient>
        <linearGradient id="helmetGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ffd968"></stop>
          <stop offset="100%" stop-color="#d58b16"></stop>
        </linearGradient>
        <linearGradient id="signGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#151515"></stop>
          <stop offset="100%" stop-color="#231313"></stop>
        </linearGradient>
        <radialGradient id="bgGlow" cx="50%" cy="48%" r="60%">
          <stop offset="0%" stop-color="rgba(239,43,45,.32)"></stop>
          <stop offset="100%" stop-color="rgba(239,43,45,0)"></stop>
        </radialGradient>
      </defs>
      <ellipse cx="318" cy="448" rx="215" ry="34" fill="rgba(0,0,0,.36)"></ellipse>
      <circle cx="382" cy="172" r="140" fill="url(#bgGlow)"></circle>
      <g class="warning-tape" opacity=".65">
        <rect x="95" y="340" width="440" height="18" rx="9" fill="#4b1112"></rect>
        <g fill="#ef2b2d">
          <rect x="105" y="343" width="24" height="12" transform="skewX(-28)"></rect>
          <rect x="155" y="343" width="24" height="12" transform="skewX(-28)"></rect>
          <rect x="205" y="343" width="24" height="12" transform="skewX(-28)"></rect>
          <rect x="255" y="343" width="24" height="12" transform="skewX(-28)"></rect>
          <rect x="305" y="343" width="24" height="12" transform="skewX(-28)"></rect>
          <rect x="355" y="343" width="24" height="12" transform="skewX(-28)"></rect>
          <rect x="405" y="343" width="24" height="12" transform="skewX(-28)"></rect>
          <rect x="455" y="343" width="24" height="12" transform="skewX(-28)"></rect>
        </g>
      </g>

      <g class="cone cone-left">
        <ellipse cx="118" cy="428" rx="34" ry="10" fill="rgba(0,0,0,.22)"></ellipse>
        <path d="M97 418L116 352h16l19 66Z" fill="#f46c2d"></path>
        <rect x="108" y="373" width="35" height="11" rx="4" fill="#fff"></rect>
        <rect x="104" y="399" width="43" height="12" rx="4" fill="#fff"></rect>
        <rect x="89" y="418" width="58" height="12" rx="6" fill="#d55a24"></rect>
      </g>
      <g class="cone cone-right">
        <ellipse cx="566" cy="430" rx="36" ry="10" fill="rgba(0,0,0,.22)"></ellipse>
        <path d="M544 420l20-68h16l20 68Z" fill="#f46c2d"></path>
        <rect x="555" y="374" width="37" height="11" rx="4" fill="#fff"></rect>
        <rect x="551" y="401" width="45" height="12" rx="4" fill="#fff"></rect>
        <rect x="536" y="420" width="60" height="12" rx="6" fill="#d55a24"></rect>
      </g>

      <g class="warning-sign">
        <ellipse cx="498" cy="421" rx="70" ry="16" fill="rgba(0,0,0,.25)"></ellipse>
        <polygon points="455,235 548,235 578,414 430,414" fill="#101010" stroke="#5d2324" stroke-width="3"></polygon>
        <polygon points="464,246 540,246 564,404 442,404" fill="url(#signGrad)" stroke="#ef2b2d" stroke-width="2"></polygon>
        <g opacity=".95">
          <rect x="467" y="249" width="14" height="10" fill="#ef2b2d" transform="skewX(-30)"></rect>
          <rect x="493" y="249" width="14" height="10" fill="#ef2b2d" transform="skewX(-30)"></rect>
          <rect x="519" y="249" width="14" height="10" fill="#ef2b2d" transform="skewX(-30)"></rect>
          <rect x="449" y="387" width="14" height="10" fill="#ef2b2d" transform="skewX(-30)"></rect>
          <rect x="475" y="387" width="14" height="10" fill="#ef2b2d" transform="skewX(-30)"></rect>
          <rect x="501" y="387" width="14" height="10" fill="#ef2b2d" transform="skewX(-30)"></rect>
          <rect x="527" y="387" width="14" height="10" fill="#ef2b2d" transform="skewX(-30)"></rect>
        </g>
        <path d="M500 285l28 49h-56Z" fill="none" stroke="#ef2b2d" stroke-width="6" stroke-linejoin="round"></path>
        <rect x="496" y="295" width="8" height="22" rx="4" fill="#ef2b2d"></rect>
        <circle cx="500" cy="324" r="4.5" fill="#ef2b2d"></circle>
        <text x="500" y="362" fill="#ef2b2d" text-anchor="middle" font-family="Rajdhani, sans-serif" font-size="26" font-weight="700">STRONA</text>
        <text x="500" y="389" fill="#ef2b2d" text-anchor="middle" font-family="Rajdhani, sans-serif" font-size="26" font-weight="700">W REMONCIE</text>
      </g>

      <g class="error-thought-bubble">
        <circle cx="470" cy="122" r="10" fill="rgba(239,43,45,.18)" stroke="#ef2b2d" stroke-width="2"></circle>
        <circle cx="490" cy="102" r="14" fill="rgba(239,43,45,.14)" stroke="#ef2b2d" stroke-width="2"></circle>
        <path d="M510 50c0-18 18-32 40-32h38c22 0 40 14 40 32v8c0 18-18 32-40 32h-8l-15 18-8-18h-7c-22 0-40-14-40-32z" fill="rgba(18,18,18,.95)" stroke="#ef2b2d" stroke-width="3"></path>
        <text x="569" y="67" fill="#ef2b2d" text-anchor="middle" font-family="Rajdhani, sans-serif" font-size="44" font-weight="700">...?</text>
      </g>

      <g class="monkey-tail">
        <path d="M290 398c44 16 66 47 46 68-17 17-58 2-56-28 1-18 18-28 35-27" fill="none" stroke="#4b2418" stroke-width="14" stroke-linecap="round"></path>
        <path d="M292 398c35 13 53 34 40 49-8 10-31 6-34-10" fill="none" stroke="#6a3621" stroke-width="8" stroke-linecap="round"></path>
      </g>

      <g class="monkey-legs">
        <rect x="286" y="376" width="28" height="58" rx="14" fill="#231917"></rect>
        <rect x="334" y="376" width="28" height="58" rx="14" fill="#231917"></rect>
        <ellipse cx="300" cy="437" rx="20" ry="10" fill="#8d6047"></ellipse>
        <ellipse cx="348" cy="437" rx="20" ry="10" fill="#8d6047"></ellipse>
      </g>

      <g class="monkey-body">
        <rect x="268" y="236" width="112" height="154" rx="46" fill="#181818"></rect>
        <path d="M262 242h124l-8 125c-16 14-32 21-48 21s-32-7-48-21z" fill="url(#vestGrad)"></path>
        <rect x="317" y="241" width="18" height="132" rx="9" fill="#3a3123"></rect>
        <rect x="276" y="280" width="96" height="12" rx="6" fill="#d8dcc9" opacity=".85"></rect>
        <rect x="280" y="320" width="88" height="12" rx="6" fill="#d8dcc9" opacity=".85"></rect>
        <circle cx="330" cy="230" r="74" fill="#4b2418"></circle>
        <circle cx="266" cy="227" r="24" fill="#8a5a44"></circle>
        <circle cx="394" cy="227" r="24" fill="#8a5a44"></circle>
        <circle cx="330" cy="235" r="54" fill="#d2a585"></circle>
        <ellipse cx="306" cy="222" rx="16" ry="18" fill="#fff"></ellipse>
        <ellipse cx="354" cy="222" rx="16" ry="18" fill="#fff"></ellipse>
        <circle cx="310" cy="224" r="8.5" fill="#2b1c1a"></circle>
        <circle cx="350" cy="224" r="8.5" fill="#2b1c1a"></circle>
        <circle cx="313" cy="221" r="2.5" fill="#fff"></circle>
        <circle cx="353" cy="221" r="2.5" fill="#fff"></circle>
        <ellipse cx="330" cy="256" rx="18" ry="14" fill="#c38b67"></ellipse>
        <path d="M320 252c5 4 14 4 20 0" fill="none" stroke="#8d6047" stroke-width="3" stroke-linecap="round"></path>
        <path d="M318 274c9 6 18 6 26 0" fill="none" stroke="#6f4734" stroke-width="3" stroke-linecap="round"></path>
        <g class="monkey-helmet">
          <path d="M261 183c0-34 30-61 69-61s69 27 69 61v14H261z" fill="url(#helmetGrad)"></path>
          <rect x="255" y="179" width="150" height="20" rx="10" fill="#f0a71e"></rect>
          <rect x="323" y="129" width="14" height="44" rx="7" fill="#f1bc43"></rect>
          <circle cx="330" cy="174" r="17" fill="#1a1515" stroke="#ef2b2d" stroke-width="3"></circle>
          <circle cx="330" cy="174" r="12" fill="#f2d79c"></circle>
          <circle cx="330" cy="174" r="8" fill="#6c3c21"></circle>
        </g>
      </g>

      <g class="monkey-toolbelt">
        <rect x="273" y="350" width="102" height="18" rx="9" fill="#5d4331"></rect>
        <rect x="267" y="355" width="20" height="48" rx="8" fill="#8e5c38"></rect>
        <rect x="364" y="355" width="20" height="42" rx="8" fill="#8e5c38"></rect>
      </g>

      <g class="monkey-wrench-arm">
        <path d="M369 275c26 9 40 25 42 48 1 16-3 33-7 49" fill="none" stroke="#4b2418" stroke-width="26" stroke-linecap="round"></path>
        <path d="M369 275c26 9 40 25 42 48 1 16-3 33-7 49" fill="none" stroke="#6a3621" stroke-width="16" stroke-linecap="round"></path>
        <circle cx="399" cy="374" r="14" fill="#8d6047"></circle>
        <rect x="401" y="326" width="14" height="66" rx="7" fill="#c2c8d0" transform="rotate(8 408 359)"></rect>
        <path d="M415 318c12-6 23 8 16 18-7 9-17 5-20 1l-6 6-7-7 6-6c-4-8 4-17 11-12z" fill="#c2c8d0"></path>
      </g>

      <g class="monkey-scratch-arm">
        <path d="M288 275c-21 10-34 26-36 46-1 17 4 26 11 35" fill="none" stroke="#4b2418" stroke-width="24" stroke-linecap="round"></path>
        <path d="M288 275c-21 10-34 26-36 46-1 17 4 26 11 35" fill="none" stroke="#6a3621" stroke-width="14" stroke-linecap="round"></path>
        <circle cx="269" cy="353" r="13" fill="#8d6047"></circle>
        <path d="M263 356c-2-16 2-32 11-47 9-14 20-25 34-35" fill="none" stroke="#8d6047" stroke-width="2" opacity=".45"></path>
      </g>

      <g class="debris" fill="#5a3737">
        <polygon points="166,432 176,422 183,434"></polygon>
        <polygon points="199,442 211,431 219,445"></polygon>
        <polygon points="235,426 244,418 250,430"></polygon>
        <polygon points="456,437 465,427 473,440"></polygon>
        <polygon points="518,438 529,427 537,441"></polygon>
      </g>
    </svg>
  `;
}

function mattMaintenancePage(config = {}) {
  const message = String(config.message || 'Trwają prace techniczne. Wróć za chwilę.');
  return `<div class="container content-wrap"><section class="page-panel matt-maintenance-page"><div class="matt-maintenance-icon">⚙</div><span>PRZERWA TECHNICZNA</span><h1>${config.sectionOnly ? 'TA SEKCJA JEST CHWILOWO NIEDOSTĘPNA' : "MATT'S WORLD JEST CHWILOWO NIEDOSTĘPNE"}</h1><p>${escapeHtml(message)}</p><small>Administrator może wyłączyć ten tryb w Centrum moderatora.</small></section></div>`;
}

let __mattRenderToken = 0;
let __mattVisibleRoute = null, __mattVisibleAccess = null, __mattLastAuthKey = null;

function mattRenderAccess() {
  const role = window.currentUserRole || 'guest';
  return { role, id: String(window.currentUserProfile?.auth_user_id || window.currentUserProfile?.id || ''),
    permissions: [...(window.currentUserPermissions || [])].map(String).sort() };
}
function mattCanRetainView(before, after) {
  if (!before) return false;
  if (before.role === 'guest') return true;
  if (before.id !== after.id || after.role === 'guest') return false;
  if (after.role === 'admin') return true;
  return before.role === after.role && before.permissions.every(p => after.permissions.includes(p));
}
function mattFinishRoute(token, route, access, frame = false) {
  const complete = () => {
    if (token !== __mattRenderToken) return;
    __mattVisibleRoute = route;
    __mattVisibleAccess = access;
    document.documentElement.classList.remove("matt-route-loading");
  };
  if (frame) requestAnimationFrame(complete); else complete();
}

async function render() {
  const renderToken = ++__mattRenderToken;
  const raw = window.MattRoute.hash.replace(/^#\/?/, "");
  const [rawPath, rawQuery = ""] = raw.split("?");
  const path = rawPath.replace(/^\/+|\/+$/g, "") || "";
  const eventMatch = path.match(/^events\/(.+)$/);
  const routeId = path + '?' + rawQuery;
  const access = mattRenderAccess();
  // Keep the already hydrated route visible during non-sensitive refreshes.
  // Navigation and reduced privileges still hide the old content.
  if (__mattVisibleRoute !== routeId || !mattCanRetainView(__mattVisibleAccess, access)) {
    document.documentElement.classList.add("matt-route-loading");
  }
  if (path === "guides/phasmophobia") {
    if (window.MattPhasmoGuide) window.MattPhasmoGuide.render(document.getElementById('app'));
    document.title = "Poradniki — Phasmophobia | MATT'S WORLD";
    updateLinks(); closeMobileMenu();
    mattFinishRoute(renderToken, routeId, access);
    return;
  }
  if (path === "guides" || path === "guides/dbd") {
    if (window.MattDBDGuide) window.MattDBDGuide.render(document.getElementById('app'));
    document.title = "Poradniki — Dead by Daylight | MATT'S WORLD";
    updateLinks(); closeMobileMenu();
    mattFinishRoute(renderToken, routeId, access);
    return;
  }

  // Firebase może odpowiadać równolegle z ładowaniem danych CMS.
  // Dzięki temu Eventy nie czekają najpierw na CMS, a dopiero potem na drugie zapytanie.
  if (path === "" || path === "events" || eventMatch) fetchEventRows(false).catch(() => {});
  if (path === "viewer/rewards") window.prefetchFirebaseRewards?.();

  if (window.MattCMS?.ready) await window.MattCMS.ready;
  if (renderToken !== __mattRenderToken) return;
  await window.MattCMS?.loadRoute?.(path || 'home');
  if (renderToken !== __mattRenderToken) return;
  const maintenance = window.MattCMS?.get('site_maintenance', null);
  const staffBypass = window.currentUserRole === 'admin' || window.currentUserRole === 'moderator';
  const maintenanceSection = (() => {
    if (!path) return 'home';
    if (path === 'viewer/downloads') return 'downloads';
    if (path.startsWith('events')) return 'events';
    if (path.startsWith('discord')) return 'discord';
    if (path.startsWith('vip') || path === 'viewer/vip') return 'vip';
    return path.split('/')[0] || 'home';
  })();
  const blockedSections = Array.isArray(maintenance?.sections) ? maintenance.sections : [];
  const maintenanceActive = maintenance?.enabled === true || blockedSections.includes(maintenanceSection);
  if (maintenanceActive && !staffBypass) {
    app.innerHTML = mattMaintenancePage({ ...maintenance, sectionOnly: maintenance?.enabled !== true });
    document.title = `${SITE_CONFIG.siteName} — Przerwa techniczna`;
    updateLinks();
    closeMobileMenu();
    mattFinishRoute(renderToken, routeId, access);
    return;
  }
  const routeQuery = new URLSearchParams(rawQuery);

  if (path === "partners" && __mattVisibleRoute !== routeId) window.scrollTo(0, 0);

  if ((path === "viewer/lobby" || path === "viewer/vip" || path === "vip" || path === "vip/how-to" || path === "vip/benefits") && !routeQuery.get("jump")) {
    window.scrollTo(0, 0);
  }

  if (eventMatch) {
    await renderEventDetail(decodeURIComponent(eventMatch[1]));
    if (window.MattCMS) window.MattCMS.applyRoute(path);
    updateLinks();
    setupContactForm();
    setupImagePreview();
    setupGlobalPageNavigation();
    mattFinishRoute(renderToken, routeId, access, true);
    return;
  }

  if (path === "events") {
    app.innerHTML = `
      <div class="container content-wrap events-page">
        <div class="section-heading events-heading">
          <div><h2>NAJNOWSZE EVENTY</h2></div>
          <p>Najnowsze wpisy na górze</p>
        </div>

        <section class="collection-toolbar events-toolbar" aria-label="Wyszukiwanie i filtrowanie eventów">
          <label class="collection-search">
            <span>WYSZUKAJ EVENT</span>
            <div class="collection-search-box">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m20.6 19.2-4.4-4.4a7.3 7.3 0 1 0-1.4 1.4l4.4 4.4 1.4-1.4ZM5 10.5a5.5 5.5 0 1 1 11 0 5.5 5.5 0 0 1-11 0Z"/></svg>
              <input id="events-search" type="search" placeholder="Szukaj po nazwie, opisie lub dacie..." autocomplete="off">
            </div>
          </label>

          <label class="collection-limit events-status-filter">
            <span>STATUS EVENTÓW</span>
            <select id="events-status-filter" aria-label="Filtruj eventy po statusie">
              <option value="all">Wszystkie</option>
              <option value="active">Aktywne</option>
              <option value="ended">Zakończone</option>
              <option value="archived">Archiwum</option>
            </select>
          </label>

          <label class="collection-limit">
            <span>EVENTÓW NA STRONIE</span>
            <select id="events-page-size" aria-label="Liczba eventów na stronie">
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="30">30</option>
              <option value="40">40</option>
              <option value="50">50</option>
            </select>
          </label>

          <div class="collection-summary" id="events-result-summary" aria-live="polite"></div>
        </section>

        <div id="events-list" class="event-list"></div>
        <div id="events-empty" class="collection-empty" hidden>Nie znaleziono eventów pasujących do wyszukiwania.</div>
        <nav id="events-pagination" class="collection-pagination" aria-label="Strony eventów"></nav>
      </div>
    `;
    await renderEvents();
    if (window.MattCMS) window.MattCMS.applyRoute(path);
    updateLinks();
    setupContactForm();
    setupImagePreview();
    setupGlobalPageNavigation();
    mattFinishRoute(renderToken, routeId, access, true);
    return;
  }

  const page = path === "" ? pages.home : pages[path];

  if (path !== "" && !page) {
    app.innerHTML = notFoundPage(path);
    updateLinks();
    setupContactForm();
    setupImagePreview();
    setupGlobalPageNavigation();
    closeMobileMenu();
    mattFinishRoute(renderToken, routeId, access);
    return;
  }

  if (path === "") {
    const events = await loadEvents();
    if (renderToken !== __mattRenderToken) return;
    app.innerHTML = page.body;
    const homeEvents = document.getElementById("home-events");
    if (homeEvents) {
      const visibleEvents = [...events].filter(event => !event.archived)
        .sort((a, b) => {
          const aEnded = isEventEnded(a) ? 1 : 0;
          const bEnded = isEventEnded(b) ? 1 : 0;

          // Najpierw pokazujemy aktywne eventy, potem zakończone.
          if (aEnded !== bEnded) return aEnded - bEnded;

          // W obrębie tej samej grupy najnowsze wydarzenia wyżej.
          return new Date(b.date || 0) - new Date(a.date || 0);
        })
        .slice(0, 5);
      homeEvents.innerHTML = `<div class="home-event-track">${visibleEvents.map(eventCard).join("")}</div>
        <button class="home-event-arrow left" aria-label="Poprzedni event">‹</button>
        <button class="home-event-arrow right" aria-label="Następny event">›</button>`;
      setupHomeEventSlider(homeEvents);
      if (typeof window.updateEditButtons === "function") window.updateEditButtons();
    }
  } else {
    // Aktualizacja CMS/uprawnień nie powinna demontować już wystylizowanych współprac.
    const retainPartners = path === "partners" && __mattVisibleRoute === routeId &&
      mattCanRetainView(__mattVisibleAccess, access) ? app.querySelector("#matt-partners-page") : null;
    app.innerHTML = (path === "viewer/downloads" || path === "downloads") ? downloadsPage() : page.body;
    if (retainPartners) app.querySelector("#matt-partners-page")?.replaceWith(retainPartners);
  }

  if (window.MattCMS) window.MattCMS.applyRoute(path || "home");

  // Nagrody pokazują od razu bazowy widok, a dane Firebase są nakładane
  // z cache lub po zakończeniu zapytania. Sieć nie blokuje już całej trasy.
  if (path === "viewer/rewards" && typeof window.loadFirebaseRewards === "function") {
    // Nie odsłaniamy bazowych kart z ikonami. Trasa pozostaje pod cloakem
    // do czasu wstawienia danych Firebase i dekodowania obrazów nad foldem.
    await window.loadFirebaseRewards();
  }

  document.title = `${SITE_CONFIG.siteName} — ${stripHtml(page.title)}`;
  updateLinks();
  if (path === "partners") document.title = `${SITE_CONFIG.siteName} — Współprace`;
  setupContactForm();
  setupCommandsPage();
  setupRewardsSearch();
  setupDixperPage();
  setupBingoPage();
  setupRecommendedPage();
  setupDiscordJoinPage();
  setupDownloadsPage();
  setupImagePreview();
  setupEmotes7tvPage();
  setupGlobalPageNavigation();
  const jumpTarget = routeQuery.get("jump");
  const channelFocused = path === "discord/channels" && focusDiscordChannelFromRoute(routeQuery);
  if (!channelFocused && jumpTarget) {
    requestAnimationFrame(() => document.getElementById(jumpTarget)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  closeMobileMenu();
  mattFinishRoute(renderToken, routeId, access, true);
}

function stripHtml(value) {
  return value.replace(/<[^>]*>/g, "");
}

function updateLinks() {
  if (window.MattCMS?.applyGlobal) window.MattCMS.applyGlobal();

  const cmsLinks = window.MattCMS?.get('site_links', {}) || {};
  const linkConfig = { ...SITE_CONFIG, ...cmsLinks };

  const twitchLinks = [
    document.getElementById("top-twitch-link"),
    document.getElementById("header-twitch-link"),
    document.getElementById("hero-twitch-link"),
    document.getElementById("page-twitch-link"),
    document.getElementById("footer-twitch-link")
  ];
  twitchLinks.forEach(el => { if (el) el.href = linkConfig.twitchUrl; });

  const discordLinks = [
    document.getElementById("footer-discord-link"),
    document.getElementById("page-discord-link")
  ];
  discordLinks.forEach(el => { if (el) el.href = linkConfig.discordUrl; });

  const instagram = document.getElementById("footer-instagram-link");
  if (instagram) instagram.href = linkConfig.instagramUrl;
  const tiktok = document.getElementById("footer-tiktok-link");
  if (tiktok) tiktok.href = linkConfig.tiktokUrl;

  document.querySelectorAll('[data-site-link]').forEach(el => {
    const key = el.dataset.siteLink;
    if (key && linkConfig[key]) el.href = linkConfig[key];
  });

  document.title = SITE_CONFIG.pageTitle;

  document.querySelectorAll(".main-nav a").forEach(link => {
    const href = link.getAttribute("href");
    link.classList.toggle("active", href === window.MattRoute.hash);
  });
}




async function setupRecommendedPage() {
  const cards = [...document.querySelectorAll('[data-streamer-login]')];
  if (!cards.length) return;

  // Player Twitch jest ciężki. Nie tworzymy połączenia z clips.twitch.tv,
  // dopóki dana karta nie znajdzie się blisko widocznego obszaru strony.
  const clipFrames = [...document.querySelectorAll('iframe[data-twitch-clip-src]')];
  const loadClip = (frame) => {
    if (!frame || frame.src || !frame.dataset.twitchClipSrc) return;
    frame.src = frame.dataset.twitchClipSrc;
    frame.removeAttribute('data-twitch-clip-src');
  };

  if ('IntersectionObserver' in window) {
    const clipObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        loadClip(entry.target);
        observer.unobserve(entry.target);
      });
    }, { rootMargin: '350px 0px' });
    clipFrames.forEach(frame => clipObserver.observe(frame));
  } else {
    clipFrames.forEach(loadClip);
  }

  const PROFILE_CACHE_KEY = 'matt:twitch-profile-cache:v1';
  const PROFILE_CACHE_TTL = 30 * 60 * 1000;
  let profileCache = {};
  try {
    profileCache = JSON.parse(sessionStorage.getItem(PROFILE_CACHE_KEY) || '{}') || {};
  } catch (_) {}

  const saveProfileCache = () => {
    try { sessionStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profileCache)); } catch (_) {}
  };

  // Nawigacja działa od razu. Odświeżanie profili jest wykonywane w tle
  // i nie opóźnia gotowości strony.
  const sections = [...document.querySelectorAll('[data-recommended-section]')];
  const navLinks = [...document.querySelectorAll('[data-recommended-target]')];
  const progress = document.querySelector('[data-recommended-progress]');
  navLinks.forEach(link => {
    link.addEventListener('click', () => {
      activateSidebarLink(navLinks, link, sections, link.dataset.recommendedTarget, progress);
    });
  });

  cards.forEach((card) => {
    const login = card.dataset.streamerLogin;
    const fallbackName = card.dataset.streamerName || login;
    const avatar = card.querySelector('[data-streamer-avatar]');
    const nameTarget = card.querySelector('[data-streamer-name-target]');
    const cached = profileCache[login];

    if (avatar) {
      avatar.alt = `Avatar ${fallbackName}`;
      avatar.decoding = 'async';
      // Nie dodajemy Date.now(), ponieważ wcześniej całkowicie wyłączało to cache obrazka.
      if (!avatar.getAttribute('src')) avatar.src = `https://unavatar.io/twitch/${login}`;
    }
    if (nameTarget) nameTarget.textContent = cached?.name || fallbackName;
    if (avatar && cached?.avatar) avatar.src = cached.avatar;

    const cacheFresh = cached && (Date.now() - Number(cached.savedAt || 0) < PROFILE_CACHE_TTL);
    if (cacheFresh) return;

    (async () => {
      try {
        let response = await fetch(`https://api.ivr.fi/v2/twitch/user/${encodeURIComponent(login)}`);
        if (!response.ok) response = await fetch(`https://api.ivr.fi/v2/twitch/user?login=${encodeURIComponent(login)}`);
        if (!response.ok) return;
        const data = await response.json();
        const user = Array.isArray(data) ? data[0] : (Array.isArray(data?.data) ? data.data[0] : data);
        if (!user) return;

        const freshName = user.displayName || user.login || fallbackName;
        const freshAvatar = user.logo || user.profileImageUrl || user.avatar || '';
        profileCache[login] = { name: freshName, avatar: freshAvatar, savedAt: Date.now() };
        saveProfileCache();

        // Karta mogła już zniknąć po zmianie podstrony.
        if (!card.isConnected) return;
        if (nameTarget) nameTarget.textContent = freshName;
        if (avatar && freshAvatar) {
          avatar.src = freshAvatar;
          avatar.alt = `Avatar ${freshName}`;
        }
      } catch (_) {
        // Statyczna nazwa i avatar z unavatar pozostają dostępne.
      }
    })();
  });
}

function getDiscordPreviewChannelName(link) {
  if (!link) return '';
  const textOnly = Array.from(link.childNodes || [])
    .filter(node => node.nodeType === Node.TEXT_NODE)
    .map(node => String(node.textContent || '').trim())
    .filter(Boolean)
    .join(' ')
    .trim();
  return textOnly || String(link.textContent || '').trim();
}

function addDiscordChannelTargetToPreviewLinks(page) {
  if (!page) return;
  page.querySelectorAll('.discord-app-channels .discord-app-channel').forEach(link => {
    const href = String(link.getAttribute('href') || '').trim();
    if (!href.startsWith('#/discord/channels')) return;

    const [base, query = ''] = href.split('?');
    const params = new URLSearchParams(query);
    const channelName = getDiscordPreviewChannelName(link);
    if (!channelName) return;

    params.set('channel', channelName);
    link.setAttribute('href', `${base}?${params.toString()}`);
  });
}

function normalizeDiscordChannelTarget(value = '') {
  return String(value || '')
    .normalize('NFKC')
    .replace(/^#\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('pl-PL');
}

function focusDiscordChannelFromRoute(routeQuery) {
  const requested = routeQuery?.get('channel');
  if (!requested) return false;

  const wanted = normalizeDiscordChannelTarget(requested);
  const rows = Array.from(document.querySelectorAll('.discord-channels-page .discord-channel-row'));
  const target = rows.find(row => {
    const name = row.querySelector('.discord-channel-name strong')?.textContent || '';
    return normalizeDiscordChannelTarget(name) === wanted;
  });

  if (!target) return false;

  requestAnimationFrame(() => {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.remove('discord-channel-route-highlight');
    void target.offsetWidth;
    target.classList.add('discord-channel-route-highlight');

    window.setTimeout(() => {
      target.classList.remove('discord-channel-route-highlight');
    }, 6500);
  });

  return true;
}

async function setupDiscordJoinPage() {
  const page = document.querySelector('.discord-join-page');
  if (!page || page.dataset.discordReady === '1') return;
  page.dataset.discordReady = '1';

  // Każdy kanał w podglądzie zachowuje dotychczasowe przejście do opisu,
  // ale przekazuje też nazwę kanału, aby po przejściu podświetlić właściwy wiersz.
  addDiscordChannelTargetToPreviewLinks(page);

  const inviteUrl = SITE_CONFIG.discordUrl;
  [document.getElementById('discord-widget-invite'), document.getElementById('discord-configure-invite')]
    .forEach(link => { if (link) link.href = inviteUrl; });

  const getInviteCode = (url) => {
    try {
      const parsed = new URL(url, location.href);
      const parts = parsed.pathname.split('/').filter(Boolean);
      return parts[parts.length - 1] || '';
    } catch (_) {
      return String(url).split('/').filter(Boolean).pop() || '';
    }
  };

  const inviteCode = getInviteCode(inviteUrl);
  if (!inviteCode) return;

  try {
    const response = await fetch(`https://discord.com/api/v10/invites/${encodeURIComponent(inviteCode)}?with_counts=true&with_expiration=true`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Discord invite HTTP ${response.status}`);
    const data = await response.json();
    const guild = data.guild || {};
    const serverName = guild.name || "MATT'S WORLD";
    const online = Number.isFinite(data.approximate_presence_count) ? data.approximate_presence_count : null;
    const members = Number.isFinite(data.approximate_member_count) ? data.approximate_member_count : null;

    document.querySelectorAll('[data-discord-server-name], [data-discord-widget-name]').forEach(el => { el.textContent = serverName; });
    const onlineTarget = document.querySelector('[data-discord-online-count]');
    const memberTarget = document.querySelector('[data-discord-member-count]');
    const widgetOnline = document.querySelector('[data-discord-widget-online]');
    if (onlineTarget && online !== null) onlineTarget.textContent = new Intl.NumberFormat('pl-PL').format(online);
    if (memberTarget && members !== null) memberTarget.textContent = new Intl.NumberFormat('pl-PL').format(members);
    if (widgetOnline && online !== null) widgetOnline.textContent = `online: ${new Intl.NumberFormat('pl-PL').format(online)}`;

    const iconTarget = document.querySelector('[data-discord-server-icon]');
    const railIconTarget = document.querySelector('[data-discord-rail-server-icon]');
    if (guild.id && guild.icon) {
      const format = guild.icon.startsWith('a_') ? 'gif' : 'png';
      const iconUrl = `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${format}?size=128`;
      if (iconTarget) iconTarget.innerHTML = `<img src="${iconUrl}" alt="Ikona serwera ${escapeHtml(serverName)}">`;
      if (railIconTarget) railIconTarget.innerHTML = `<img src="${iconUrl}" alt="Ikona serwera ${escapeHtml(serverName)}">`;
    }


  } catch (error) {
    console.info('[MATT\'S WORLD] Publiczne dane Discorda są chwilowo niedostępne:', error);
  }
}

function setupContactForm() {
  const form = document.getElementById('contact-form');
  if (!form || form.dataset.ready === '1') return;
  form.dataset.ready = '1';
  const topic = form.querySelector('#contact-topic');
  const message = form.querySelector('#contact-message');
  const counter = form.querySelector('#message-counter');
  const status = form.querySelector('#contact-status');
  const details = form.querySelector('#matt-contact-details');
  const subject = form.querySelector('#contact-subject');
  const rules = [
    {test:/nie chc[eę] gra[cć]|konflikt/i, title:'ZGŁOSZENIE KONFLIKTU W GRZE', fields:[['other_player','Nick gracza, z którym nie chcesz grać','text']], hint:'Zgłoszenie nie tworzy automatycznie konfliktu w MATT Lobby. Administrator rozpatrzy sprawę.'},
    {test:/unban|bana/i, title:'ODWOŁANIE OD BANA', fields:[['platform','Gdzie otrzymałeś bana?','select:Twitch|Discord|Inne'],['ban_date','Przybliżona data bana','date']]},
    {test:/skarga|zażalenie/i, title:'SKARGA / ZAŻALENIE', fields:[['person','Kogo lub czego dotyczy zgłoszenie?','text'],['incident_date','Data zdarzenia (opcjonalnie)','date']]},
    {test:/wsp[oó]łprac|marketing/i, title:'PROPOZYCJA WSPÓŁPRACY', fields:[['organization','Marka / firma / kanał','text'],['link','Link do strony lub profilu (opcjonalnie)','url']]},
    {test:/moderator|kandydatur/i, title:'KANDYDATURA NA MODERATORA', fields:[]},
    {test:/uprawnieni/i, title:'WNIOSEK O UPRAWNIENIA', fields:[['requested_role','Jakich uprawnień potrzebujesz?','text']]},
    {test:/zmian|usprawnien/i, title:'POMYSŁ / USPRAWNIENIE', fields:[['area','Obszar propozycji','select:Strona WWW|Discord|Twitch|Eventy|MATT Lobby|Inny']]}
  ];
  const safe = value => String(value || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const update = () => {
    if(counter) counter.textContent = String(message?.value.length || 0);
    if(subject) subject.value = `MATT'S WORLD — ${topic?.value || 'Kontakt'}`;
    if(!details) return;
    const rule = rules.find(x=>x.test.test(topic?.value || ''));
    details.innerHTML = rule && rule.fields.length ? `<div class="matt-contact-section-title">${safe(rule.title)}</div><div class="matt-contact-extra-grid">${rule.fields.map(([name,label,type])=>`<label><span>${safe(label)}${/\(opcjonalnie\)/i.test(label)?'':' *'}</span>${type==='textarea'?`<textarea name="${name}" maxlength="1200" rows="3" required></textarea>`:type.startsWith('select:')?`<select name="${name}" required><option value="">Wybierz…</option>${type.slice(7).split('|').map(v=>`<option>${safe(v)}</option>`).join('')}</select>`:`<input name="${name}" type="${type}" maxlength="120" ${/\(opcjonalnie\)/i.test(label)?'':'required'}>`}</label>`).join('')}</div>${rule.hint?`<p class="matt-contact-hint">${safe(rule.hint)}</p>`:''}` : '';
  };
  topic?.addEventListener('change',update);
  message?.addEventListener('input',()=>{if(counter)counter.textContent=message.value.length;});
  update();
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!status || !form.reportValidity()) return;
    const submit=form.querySelector('[type=submit]');
    const fd=new FormData(form);
    const payload={
      twitch_nick:String(fd.get('twitch_nick')||'').trim(),
      reply_email:String(fd.get('reply_email')||'').trim(),
      topic:String(fd.get('topic')||'').trim(),
      message:String(fd.get('message')||'').trim(),
      details:Object.fromEntries([...fd.entries()].filter(([key])=>['other_player','reason','platform','ban_date','person','incident_date','organization','link','experience','requested_role','area'].includes(key))),
      honey:String(fd.get('_honey')||'')
    };
    if(payload.message.length<5){status.className='form-status error';status.textContent='Wiadomość musi mieć co najmniej 5 znaków.';message?.focus();return;}
    status.className='form-status';status.textContent='Zapisywanie i wysyłanie zgłoszenia…';
    if(submit)submit.disabled=true;
    try {
      const response=await fetch('https://matt-world-auth.mateuszchrusciel95.workers.dev/contact/submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await response.json();const error=response.ok?null:{message:data.error||'Nie udało się wysłać zgłoszenia.'};
      if(error){
        let explanation='';
        try { const response=error.context; if(response && typeof response.clone==='function'){const body=await response.clone().json();explanation=String(body?.error||'');} } catch(_){}
        if(explanation)throw new Error(explanation);
        throw error;
      }
      if(!data?.ok)throw new Error(data?.error || 'Nie udało się zapisać zgłoszenia.');
      if(data.email_status==='sent') {
        status.className='form-status success';
        status.textContent="Wniosek został wysłany! Sprawdzaj swoją skrzynkę e-mail, w tym folder SPAM. Odpowiemy w ciągu maksymalnie 7 dni roboczych.";
      } else {
        status.className='form-status error';
        status.textContent=`Zgłoszenie #${data.reference} zapisane w Centrum. E-mail nie został wysłany — administrator zobaczy zgłoszenie w panelu.`;
      }
      form.reset();update();
    } catch(error) {
      console.error('Kontakt:',error);
      status.className='form-status error';
      const msg=String(error?.message||'');
      status.textContent=/Uzupełnij wymagane pola/i.test(msg)?'Sprawdź wymagane pola: nick (min. 2 znaki), poprawny e-mail, temat i wiadomość (min. 5 znaków).':/Zbyt wiele zgłoszeń/i.test(msg)?'Zbyt wiele zgłoszeń. Odczekaj 15 minut i spróbuj ponownie.':`Nie udało się potwierdzić zapisu. ${msg && !/FunctionsHttpError|non-2xx|Failed to fetch/i.test(msg)?msg+' ':' '}Nie wysyłaj wielokrotnie tej samej wiadomości.`;
    } finally {if(submit)submit.disabled=false;}
  });
}

function closeMobileMenu() {
  const nav = document.getElementById("main-nav");
  if (nav) {
    nav.classList.remove("open", "matt-sublevel");
    nav.querySelectorAll(".nav-dropdown").forEach(d => d.classList.remove("open"));
    nav.querySelectorAll(".nav-dropdown > button").forEach(b => b.setAttribute("aria-expanded", "false"));
  }
  const toggle = document.getElementById("mobile-menu-btn");
  if (toggle) { toggle.setAttribute("aria-expanded", "false"); toggle.setAttribute("aria-label", "Otwórz menu"); toggle.textContent = "☰"; }
}

(function setupMattMobileMenu(){
  const nav = document.getElementById("main-nav");
  const toggle = document.getElementById("mobile-menu-btn");
  const mobile = window.matchMedia("(max-width:1249px)");
  const head = document.createElement("div");
  head.className = "matt-mobile-heading";
  head.innerHTML = '<button type="button" class="matt-mobile-back" aria-label="Wróć do menu">← Wróć</button><strong>MENU</strong><button type="button" class="matt-mobile-close" aria-label="Zamknij menu">×</button>';
  nav.prepend(head);
  toggle.setAttribute("aria-controls", "main-nav");
  toggle.setAttribute("aria-expanded", "false");
  function root(){
    nav.classList.remove("matt-sublevel");
    nav.querySelectorAll(".nav-dropdown").forEach(d=>d.classList.remove("open"));
    nav.querySelectorAll(".nav-dropdown > button").forEach(b=>b.setAttribute("aria-expanded","false"));
    head.querySelector("strong").textContent="MENU";
    nav.scrollTop=0;
  }
  toggle.addEventListener("click",()=>{
    if(nav.classList.contains("open")){closeMobileMenu();return;}
    root(); nav.classList.add("open"); toggle.textContent="×";
    toggle.setAttribute("aria-expanded","true"); toggle.setAttribute("aria-label","Zamknij menu");
  });
  document.addEventListener("click",event=>{
    if(!mobile.matches || !nav.classList.contains("open"))return;
    const button=event.target.closest(".nav-dropdown > button");
    if(button && nav.contains(button)){
      root(); button.parentElement.classList.add("open"); nav.classList.add("matt-sublevel");
      button.setAttribute("aria-expanded","true");
      head.querySelector("strong").textContent=button.textContent.replace(/[⌄▼▾]/g,"").trim();
      head.querySelector(".matt-mobile-back").focus(); return;
    }
    if(event.target.closest(".matt-mobile-back")){root();return;}
    if(event.target.closest(".matt-mobile-close") || (!nav.contains(event.target)&&!toggle.contains(event.target)) || event.target.closest("#main-nav a"))closeMobileMenu();
  });
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&nav.classList.contains("open")){closeMobileMenu();toggle.focus();}});
  mobile.addEventListener("change",closeMobileMenu);
})();

window.addEventListener("matt-auth-change", (e) => {
  window.currentUserIsAdmin = e.detail?.isAdmin === true;
  if (e.detail?.role) window.currentUserRole = e.detail.role;
  if (Array.isArray(e.detail?.permissions)) window.currentUserPermissions = e.detail.permissions;
  const key = JSON.stringify(mattRenderAccess());
  if (key === __mattLastAuthKey) return;
  const access = mattRenderAccess();
  __mattLastAuthKey = key;
  // Don't hide the current route for changes that only grant access.
  // If access is reduced, hide potentially private content immediately.
  if (__mattVisibleAccess && !mattCanRetainView(__mattVisibleAccess, access)) {
    document.documentElement.classList.add("matt-route-loading");
  }
  setTimeout(() => { if (typeof window.render === 'function') window.render(); }, 0);
});


document.addEventListener("click", function(e) {
  const link = e.target.closest(".rule-scroll-link");
  if (!link) return;
  e.preventDefault();
  const target = document.getElementById(link.dataset.target);
  if (!target) return;
  target.scrollIntoView({behavior:"smooth", block:"center"});
  target.classList.remove("rule-highlight");
  void target.offsetWidth;
  target.classList.add("rule-highlight");
  setTimeout(()=>target.classList.remove("rule-highlight"), 6000);
});


/* Global sidebar navigation helper.
   Kliknięcie przewija do sekcji, a scroll-spy poniżej aktualizuje aktywny punkt
   podczas ręcznego przewijania strony. */
(function setupUniversalSidebarClickAssist(){
  const selectors = [
    '[data-dixper-target]',
    '[data-bingo-target]',
    '[data-emotes7tv-target]',
    '[data-recommended-target]',
    '[data-site-page-target]'
  ];

  function bind(){
    document.querySelectorAll(selectors.join(',')).forEach(link => {
      if (link.dataset.sidebarClickAssist === '1') return;
      link.dataset.sidebarClickAssist = '1';
      link.addEventListener('click', () => {
        if (link.matches('[data-site-page-target]')) {
          const nav = link.closest('.site-page-toc');
          if (nav) {
            nav.querySelectorAll('[data-site-page-target]').forEach(item => item.classList.remove('active'));
            link.classList.add('active');
          }
        }
        setTimeout(() => link.scrollIntoView({block:'nearest', inline:'nearest', behavior:'smooth'}), 40);
      });
    });
  }

  new MutationObserver(bind).observe(document.body,{childList:true,subtree:true});
  bind();
})();




/* === SIMPLE SIDEBAR NAVIGATION ===
   Prosta obsługa nawigacji bocznej.
   Kliknięcie ustawia aktywny element natychmiast.
   Scroll nie nadpisuje wyboru podczas przejścia do sekcji.
*/
(function setupSimpleSidebarNavigation(){
  const configs = [
    { nav: '.dixper-toc', link: '[data-dixper-target]' },
    { nav: '.bingo-toc', link: '[data-bingo-target]' },
    { nav: '.emotes7tv-toc', link: '[data-emotes7tv-target]' },
    { nav: '.recommended-toc', link: '[data-recommended-target]' },
    { nav: '.site-page-toc', link: '[data-site-page-target]' }
  ];

  configs.forEach(config => {
    const navs = document.querySelectorAll(config.nav);

    navs.forEach(nav => {
      const links = [...nav.querySelectorAll(config.link)];
      if (!links.length) return;

      links.forEach(link => {
        if (link.dataset.simpleSidebarBound === '1') return;
        link.dataset.simpleSidebarBound = '1';

        link.addEventListener('click', event => {
          event.preventDefault();

          links.forEach(item => item.classList.remove('active'));
          link.classList.add('active');

          const targetId = link.dataset[
            Object.keys(link.dataset).find(k => k.toLowerCase().endsWith('target'))
          ];

          const target = document.getElementById(targetId);
          if (!target) return;

          // Podświetlenie sekcji jest tymczasowe.
          // Nie zostawiamy trwałej klasy, która po zakończeniu animacji
          // powodowała nagły powrót czerwonej ramki.
          document.querySelectorAll('.sidebar-section-active').forEach(item => {
            item.classList.remove('sidebar-section-active');
          });
          highlightSidebarTarget(target);

          // Globalny offset dla bocznej nawigacji.
          // Sekcja zatrzymuje się niżej, aby nagłówek i kontekst były widoczne.
          const headerOffset = 320;
          const targetPosition = target.getBoundingClientRect().top + window.scrollY - headerOffset;

          window.scrollTo({
            top: Math.max(0, targetPosition),
            behavior: 'smooth'
          });
        });
      });
    });
  });
})();
/* Trwałe boczne nawigacje — wersja odporna na edytor UKŁAD.
   WAŻNE: edytor układu używa CSS `translate` na dowolnych kontenerach.
   Taki transform tworzy nowy containing block i potrafi sprawić, że position:fixed
   zachowuje się jak element przypięty do sekcji zamiast do viewportu.
   Dlatego na desktopie aktywna boczna nawigacja jest portalowana bezpośrednio
   do document.body, a w jej oryginalnym miejscu zostaje slot utrzymujący kolumnę. */
(function setupPersistentSidebars(){
  const NAV_SELECTOR = '.dixper-toc, .bingo-toc, .site-page-toc, .recommended-toc, .emotes7tv-toc';
  const DESKTOP_MIN = 901;
  const TOP_OFFSET = 104;
  const states = new WeakMap();
  let ticking = false;

  function makeState(nav){
    let state = states.get(nav);
    if (state?.slot?.isConnected) return state;

    // Nawigacja przeniesiona wcześniej do body, ale jej slot zniknął po zmianie route.
    if (nav.parentElement === document.body && state && !state.slot?.isConnected) {
      nav.remove();
      states.delete(nav);
      return null;
    }

    const parent = nav.parentElement;
    if (!parent || parent === document.body) return state || null;

    const slot = document.createElement('div');
    slot.className = 'matt-sidebar-sticky-slot';
    slot.dataset.sidebarSlot = '1';
    parent.insertBefore(slot, nav);
    slot.appendChild(nav);
    nav.dataset.persistentSidebarReady = '1';
    state = { slot };
    states.set(nav, state);
    return state;
  }

  function clearFixedStyles(nav){
    nav.classList.remove('matt-sidebar-fixed');
    nav.style.removeProperty('--matt-sidebar-left');
    nav.style.removeProperty('--matt-sidebar-width');
    nav.style.removeProperty('--matt-sidebar-top');
  }

  function restoreNav(nav, state){
    clearFixedStyles(nav);
    if (state?.slot?.isConnected && nav.parentElement !== state.slot) {
      state.slot.appendChild(nav);
    }
    if (state?.slot) {
      state.slot.style.removeProperty('min-height');
      state.slot.style.removeProperty('height');
    }
  }

  function removeOrphan(nav, state){
    if (state?.slot?.isConnected) return false;
    clearFixedStyles(nav);
    nav.remove();
    states.delete(nav);
    return true;
  }

  function updateOne(nav){
    const state = states.get(nav) || makeState(nav);
    if (!state) return;
    if (removeOrphan(nav, state)) return;

    const slot = state.slot;

    // Na tabletach/telefonach wracamy do naturalnego sticky w drzewie #app.
    if (window.innerWidth < DESKTOP_MIN) {
      restoreNav(nav, state);
      return;
    }

    const slotRect = slot.getBoundingClientRect();
    const shouldFix = slotRect.top <= TOP_OFFSET;

    if (!shouldFix) {
      restoreNav(nav, state);
      return;
    }

    // Zanim przeniesiemy nawigację do body, zachowujemy jej wysokość i szerokość
    // w slocie. Grid nie zapada się, a lewa pozycja pozostaje stabilna.
    if (nav.parentElement === slot) {
      const navRect = nav.getBoundingClientRect();
      const navHeight = Math.max(1, Math.ceil(navRect.height));
      slot.style.minHeight = `${navHeight}px`;
    }

    const freshSlotRect = slot.getBoundingClientRect();
    const width = Math.max(140, freshSlotRect.width || nav.getBoundingClientRect().width || 220);
    nav.style.setProperty('--matt-sidebar-left', `${Math.round(freshSlotRect.left)}px`);
    nav.style.setProperty('--matt-sidebar-width', `${Math.round(width)}px`);
    nav.style.setProperty('--matt-sidebar-top', `${TOP_OFFSET}px`);
    nav.classList.add('matt-sidebar-fixed');

    // Klucz naprawy: fixed musi być dzieckiem body, aby żaden translate/transform,
    // overflow ani wysokość kontenera podstrony nie mógł go zatrzymać.
    if (nav.parentElement !== document.body) document.body.appendChild(nav);
  }

  function cleanupOrphans(){
    document.querySelectorAll(`body > ${NAV_SELECTOR.split(',').map(s => `${s.trim()}.matt-sidebar-fixed`).join(', body > ')}`).forEach(nav => {
      const state = states.get(nav);
      if (!state?.slot?.isConnected) {
        clearFixedStyles(nav);
        nav.remove();
        states.delete(nav);
      }
    });
  }

  function updateAll(){
    ticking = false;
    cleanupOrphans();
    document.querySelectorAll(NAV_SELECTOR).forEach(nav => {
      // Nie chwytamy starej nawigacji wiszącej w body bez aktywnego slotu.
      if (nav.parentElement === document.body && !states.get(nav)?.slot?.isConnected) return;
      updateOne(nav);
    });
  }

  function schedule(){
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(updateAll);
  }

  function bind(){
    cleanupOrphans();
    document.querySelectorAll(NAV_SELECTOR).forEach(nav => {
      if (nav.parentElement !== document.body) makeState(nav);
    });
    schedule();
  }

  window.addEventListener('scroll', schedule, {passive:true});
  window.addEventListener('resize', schedule);
  window.addEventListener('matt-route-change', () => {
    // Render podmienia #app. Stary portal zostanie usunięty po zniknięciu slotu.
    setTimeout(bind, 0);
  });
  new MutationObserver(bind).observe(document.body,{childList:true,subtree:true});
  bind();
})();


// Globalny scroll-spy dla wszystkich stron z boczną nawigacją.
// Aktywny punkt zmienia się natychmiast zgodnie z aktualnie widoczną sekcją.
(function setupGlobalSidebarScrollSpy(){
  if (window.__mattGlobalSidebarSpy) return;
  window.__mattGlobalSidebarSpy = true;

  function init(){
    const navs = [...document.querySelectorAll('[data-site-page-target], [data-bingo-target], [data-dixper-target], [data-emotes7tv-target], [data-recommended-target], [data-streamer-name-target]')];
    if (!navs.length) return;

    const groups = new Map();

    navs.forEach(link => {
      const attr = [...link.attributes].find(a => a.name.endsWith('-target'));
      if (!attr) return;
      const targetId = link.getAttribute(attr.name);
      const prefix = attr.name.replace('-target','');
      const sectionSelector = `[${prefix}-section]`;
      const section = document.querySelector(sectionSelector + `[id="${targetId}"]`) || document.getElementById(targetId);
      if (!section) return;

      if (!groups.has(prefix)) groups.set(prefix, []);
      groups.get(prefix).push({link, section});
    });

    groups.forEach(items => {
      const observer = new IntersectionObserver(entries => {
        if (window.__mattSidebarClickLock) return;

        const visible = entries
          .filter(e => e.isIntersecting)
          .sort((a,b) => b.intersectionRatio - a.intersectionRatio)[0];

        if (!visible) return;

        const current = items.find(i => i.section === visible.target);
        if (!current) return;

        items.forEach(i => i.link.classList.toggle('active', i === current));
      },{
        rootMargin: '-25% 0px -55% 0px',
        threshold:[0.05,0.2,0.5]
      });

      items.forEach(i => observer.observe(i.section));

      items.forEach(item => {
        item.link.addEventListener('click', () => {
          window.__mattSidebarClickLock = true;
          setTimeout(() => window.__mattSidebarClickLock = false, 600);
        });
      });
    });
  }

  const oldRender = window.render;
  setTimeout(init, 300);

  new MutationObserver(() => setTimeout(init,100))
    .observe(document.body,{childList:true,subtree:true});
})();

window.addEventListener("matt-route-change", render);

// Fallback dla przeglądarek/cache: kliknięcie linku Kontakt zawsze uruchamia router.
document.addEventListener("click", (event) => {
  const link = event.target.closest('a[href="#/contact"]');
  if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (window.MattRoute.hash !== "#/contact") {
    window.MattRoute.hash = "#/contact";
  } else {
    render();
  }
});

__mattLastAuthKey = JSON.stringify(mattRenderAccess());
render();


async function setupAdminButton(){const b=document.getElementById("admin-login-btn");if(!b)return;const {data}=await firebaseClient.auth.getSession();b.textContent=data.session?"ADMIN":"ZALOGUJ";b.onclick=()=>{if(data.session)location.href="/admin/index.html";else location.href="/admin/login.html";};}
setupAdminButton();


// Globalny pasek postępu bocznej nawigacji.
// Wypełnia pionową linię zgodnie z aktualnym miejscem przewijania strony.
(function setupSidebarReadingProgress(){
  if (window.__mattSidebarProgress) return;
  window.__mattSidebarProgress = true;

  function update(){
    const bars = document.querySelectorAll('[data-site-page-progress], [data-dixper-progress], [data-bingo-progress], [data-emotes7tv-progress], [data-recommended-progress]');
    if (!bars.length) return;

    const max = document.documentElement.scrollHeight - window.innerHeight;
    const percent = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;

    bars.forEach(bar => {
      bar.style.height = percent + '%';
    });
  }

  window.addEventListener('scroll', update, {passive:true});
  window.addEventListener('resize', update);

  new MutationObserver(() => setTimeout(update, 50))
    .observe(document.body, {childList:true, subtree:true});

  setTimeout(update, 300);
})();


/* GLOBAL SECTION HIGHLIGHT FIX
   Sekcje VIP i MODERACJA korzystają z tej samej ramki co pozostałe elementy.
*/
(function setupGlobalSectionHighlight(){
  function addSectionHighlight(target){
    if(!target) return;
    target.classList.remove("rule-highlight");
    void target.offsetWidth;
    target.classList.add("rule-highlight");
    setTimeout(()=>target.classList.remove("rule-highlight"),6000);
  }

  document.addEventListener("click", function(e){
    const link = e.target.closest('a[href^="#"]');
    if(!link) return;

    const id = link.getAttribute("href").replace("#","");
    if(!id) return;

    setTimeout(()=>{
      const target = document.getElementById(id);
      if(!target) return;

      const section = target.closest("section,.vip-card,.moderator-benefits-block,.page-panel");
      addSectionHighlight(section || target);
    },50);
  });
})();

