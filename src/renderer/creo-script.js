// Creo: the scripted helper in the Pomoc (Help) tab. Not an AI: every answer is written here.
// A node says one or more bubbles and offers buttons. A button leads to another node or to:
//   'solved'          thanks and back to the topics
//   'menu'            the list of topics
//   'ticket:<topic>'  asks the player to describe the problem, then sends it to the staff as a ticket
//   'view:<name>'     opens a launcher page
// Launcher text has no Polish diacritics (the font has no such letters).

const pl = {
  ui: {
    people: 'Osoby', peopleHint: 'Osoby z tej listy maja zakladke Administracja: odpowiadaja na zgloszenia i moga dawac ostrzezenia.', noPeople: 'Nikogo jeszcze nie dodano.', pickTicket: 'Wybierz zgloszenie z listy.', noActive: 'Brak zgloszen. Nowe pojawia sie tutaj same.', noClosed: 'Brak zamknietych zgloszen.', byCreo: 'Prowadzi Creo', chatRow: 'Czat z Creo', myTickets: 'Moje zgloszenia', noTickets: 'Nie masz jeszcze zgloszen.',
    typing: 'Creo pisze', placeholder: 'Napisz do Creo...', placeholderDetails: 'Opisz problem i wklej blad...', send: 'Wyslij',
    active: 'Aktywne', closed: 'Zamkniete', staffList: 'Osoby w administracji', addStaff: 'Dodaj', staffNick: 'Nick gracza', remove: 'Usun',
    status: { open: 'Czeka', claimed: 'W trakcie', closed: 'Zamkniete' }, claimedBy: 'Zajmuje sie: {name}', staffBadge: 'Administracja',
    claim: 'Przejmij', release: 'Oddaj Creo', roomCreo: 'Creo (tylko administracja)', roomPlayer: 'Rozmowa z graczem', orderHint: 'Wydaj polecenie Creo...', orderClaimed: 'Prowadzisz to zgloszenie. Oddaj je Creo, zeby wydawac polecenia.',
    wrote: '{name} napisal', creoSent: 'Creo odpisal graczowi', creoReport: 'Creo · raport', confirm: 'Potwierdz', cancel: 'Anuluj', confirmed: 'Potwierdzone', cancelled: 'Anulowane', close: 'Zamknij', reopen: 'Otworz ponownie', reply: 'Napisz odpowiedz...', closedInfo: 'Zgloszenie jest zamkniete.',
    claimFirst: 'Kliknij Przejmij, zeby pisac samemu.', notifications: 'Powiadomienia', noNotifications: 'Brak powiadomien.',
    signIn: 'Zaloguj sie, zeby widziec zgloszenia.', ticketBtn: 'Wyslij zgloszenie', warnLine: 'Ostrzezenie {level}/6: {reason}.', blockedLine: 'Pisanie do Creo i zgloszenia sa zablokowane do {until}.', bannedTitle: 'Konto zablokowane', bannedText: 'Twoje konto dostalo 6. ostrzezenie i ma stala blokade w Creator Client.', bannedReason: 'Ostatni powod: {reason}', warnBtn: 'Ostrzez', warnReason: 'Powod ostrzezenia', warnsOf: 'Ostrzezenia gracza: {n}/6', revoke: 'Cofnij', helped: 'Pomoglo', stillBad: 'Nadal mam problem', topicsBtn: 'Tematy', error: 'Nie udalo sie ({error}).', newChat: 'Nowa rozmowa', back: 'Wroc',
    topicNames: { warn: 'Ostrzezenie', bug: 'Blad', collab: 'Wspolpraca', player: 'Zgloszenie gracza', idea: 'Pomysl', other: 'Inna sprawa' }, contactStaff: 'Napisz do administracji',
  },
  sub: 'Twoj wirtualny asystent',
  hello: ['Czesc{name}! Jestem Creo, Twoj wirtualny asystent AI w Creator Client.', 'Napisz, w czym moge pomoc: problem z launcherem, pytanie albo sprawa do administracji. Jako AI moge sie czasem pomylic, a w sprawach zamowien i zwrotow zawsze decyduje administracja.'],
  menuAgain: ['W czym jeszcze moge pomoc?'],
  solved: ['Super, ciesze sie, ze dziala! Jesli cos jeszcze sie pojawi, jestem tutaj.'],
  unknown: ['Hmm, nie jestem pewien, czy dobrze rozumiem.', 'Napisz to innymi slowami albo przekaz sprawe administracji, a ktos sie tym zajmie.'],
  askDetails: ['Opisz dokladnie swoja sprawe. Jesli to blad: kiedy wystepuje, co juz probowales i jaki widzisz komunikat (mozesz go wkleic).', 'Wysle to do administracji razem z Twoim nickiem i wersja launchera.'],
  sent: ['Zgloszenie #{id} wyslane.', 'Administracja je rozpatrzy i odpisze Ci tutaj, w zakladce Pomoc. Gdy przyjdzie odpowiedz, zobaczysz ja pod dzwoneczkiem (Powiadomienia).'],
  aiLogin: ['Zaloguj sie kontem Microsoft, a odpowie Ci pelne AI. Bez logowania znam tylko gotowe odpowiedzi.'],
  needLogin: ['Zeby wyslac zgloszenie, zaloguj sie kontem Microsoft w launcherze. Wtedy administracja bedzie wiedziala, komu odpisac.'],
  sendFail: ['Nie udalo mi sie wyslac zgloszenia ({error}). Sprawdz internet i sprobuj za chwile.'],
  tooMany: ['Masz juz kilka otwartych zgloszen albo wyslales ich duzo w ostatniej godzinie. Poczekaj na odpowiedz w zakladce "Moje zgloszenia".'],
  topics: [
    ['start', 'Gra sie nie uruchamia'],
    ['login', 'Logowanie i konto'],
    ['order', 'Zamowienie i monety'],
    ['code', 'Kod nie dziala'],
    ['cosmetics', 'Kosmetyki i statracki'],
    ['mods', 'Mody i profile'],
    ['badge', 'Plakietka YouTube / TikTok'],
    ['friends', 'Znajomi i wizytowka'],
    ['lag', 'Lagi i niskie FPS'],
    ['report', 'Zglos blad / napisz do administracji'],
  ],
  // words for each topic (no Polish letters, lower case). One word = start of a word, typos allowed; with a space = a phrase.
  match: {
    start: ['crash', 'krasz', 'uruchom', 'odpal', 'wlacz', 'startuj', 'zamyka', 'wywala', 'wyrzuca', 'java', 'exit code', 'bialy ekran', 'czarny ekran', 'zawiesza', 'nie dziala gra', 'nie chce sie', 'laduje sie', 'nie wlacza', 'blad przy starcie'],
    login: ['login', 'loguj', 'zaloguj', 'logowan', 'konto', 'microsoft', 'xbox', 'premium', 'nick', 'wylogow', 'autoryz'],
    order: ['zamow', 'zaplac', 'platn', 'kupil', 'kupilam', 'zakup', 'monet', 'coin', 'pieniad', 'kase', 'zwrot', 'paysafe', 'blik', 'przelew', 'nie doszl', 'pakiet'],
    code: ['kod', 'kodu', 'promo', 'voucher', 'kupon', 'zrealiz'],
    cosmetics: ['kosmetyk', 'statrack', 'midas', 'glitch', 'chibi', 'pupil', 'pet', 'szafk', 'szafa', 'peleryn', 'poziom', 'zabojstw', 'killi'],
    mods: ['mod', 'profil', 'modrinth', 'fabric', 'shader', 'optifine', 'sodium', 'paczk', 'tekstur'],
    badge: ['plakiet', 'youtube', 'yt', 'tiktok', 'kanal', 'subskryb', 'tworc', 'odznak'],
    friends: ['znajom', 'wizytow', 'czat', 'wiadomos', 'zaprosz', 'zaproszen', 'kolega', 'kolezank', 'dodac kogos'],
    lag: ['lag', 'fps', 'klatk', 'wolno', 'przycina', 'ram', 'tnie', 'zacina', 'scina', 'muli', 'ping', 'spowalnia'],
    collab: ['wspolprac', 'wspolprace', 'kolabor', 'collab', 'sponsor', 'reklam', 'partner', 'kontakt', 'skontakt', 'dolaczyc do administracji', 'rekrutac'],
    player: ['wyzywa', 'obraza', 'oszukuj', 'oszust', 'cheat', 'hack', 'czituje', 'nekaj', 'grozi', 'zglosic gracza'],
    idea: ['pomysl', 'propozyc', 'sugesti', 'dodajcie', 'moglibyscie'],
    report: ['bug', 'zglos', 'administrac', 'admin', 'support', 'czlowiek', 'moderator', 'wlasciciel', 'ticket'],
  },
  // short talk: Creo answers and shows the topics again
  talk: [
    [['czesc', 'hej', 'siema', 'elo', 'witam', 'dzien dobry', 'hejka', 'yo'], ['Czesc! W czym moge pomoc?']],
    [['dzieki', 'dziekuje', 'dziena', 'thx', 'thanks', 'spoko', 'super', 'git', 'ok dzieki'], ['Nie ma sprawy! Gdybys jeszcze czegos potrzebowal, pisz.']],
    [['jestes ai', 'jestes botem', 'jestes bot', 'czy jestes czlowiek', 'kim jestes', 'co ty jestes', 'sztuczna inteligencja', 'chatgpt'], ['Tak, jestem Creo, asystent AI w Creator Client. Pomagam z launcherem, a gdy trzeba, przekazuje sprawe ludziom z administracji.']],
    [['co umiesz', 'w czym pomagasz', 'jak dzialasz', 'pomoc', 'pomocy', 'help'], ['Pomagam z najczestszymi problemami w launcherze, a jesli sam nie dam rady, wysylam zgloszenie do administracji. Wybierz temat:']],
  ],
  swear: ['Rozumiem, ze cos moze irytowac, ale prosze bez przeklenstw.', 'Napisz spokojnie, w czym problem, a sprobuje pomoc.'],
  swearStop: ['Zrobmy krotka przerwe. Za minute mozesz napisac znowu, ale bez wyzwisk.'],
  gibberish: ['Nie zrozumialem. Napisz pare slow, o co chodzi.'],
  spam: ['Spokojnie, czytam wszystko po kolei. Poczekaj chwilke na odpowiedz.'],
  secret: ['Stop! Nie wysylaj nikomu hasla ani danych do logowania, takze mnie i administracji. Nikt z nas o to nie prosi.'],
  which: ['Chodzi Ci o "{a}" czy "{b}"?'],
  tooShort: ['Napisz troche wiecej o swojej sprawie. Wtedy administracja szybciej pomoze.'],
  noSwearTicket: ['Zgloszenie z przeklenstwami nie przejdzie. Napisz je jeszcze raz spokojnie, to od razu je wysle.'],
  nodes: {
    start: {
      say: ['Sprobujmy po kolei. Najczestsze przyczyny to brak pamieci, przerwane pobieranie albo uszkodzony mod.',
        '1. Zamknij launcher calkiem i uruchom go ponownie.\n2. W Ustawieniach sprawdz Pamiec dla gry (RAM): 4-6 GB wystarczy wiekszosci osob.\n3. Jesli grasz na profilu z modami, wlacz gre na zwyklym profilu i sprawdz, czy wtedy dziala.'],
      opts: [['Pomoglo', 'solved'], ['Nadal nie dziala', 'start2'], ['Otworz Ustawienia', 'view:settings']],
    },
    start2: {
      say: ['Dobra, idziemy glebiej.', 'Kliknij w Ustawieniach "Otworz folder gry". W folderze crash-reports albo logs (plik latest.log) jest opis bledu. Najwazniejsze sa linijki ze slowami Exception albo Caused by.',
        'Zaktualizuj tez sterowniki karty graficznej i upewnij sie, ze antywirus nie blokuje launchera.'],
      opts: [['Pomoglo', 'solved'], ['Wyslij blad do administracji', 'ticket:start']],
    },
    login: {
      say: ['Creator Client dziala tylko z kupionym Minecraftem (konto Microsoft z Minecraft: Java Edition).',
        'Jesli okno logowania sie nie otwiera albo od razu zamyka:\n1. Sprawdz, czy na tym koncie na minecraft.net widac kupiona Jave.\n2. Wyloguj sie w Ustawieniach i zaloguj ponownie.\n3. Jesli konto jest nowe, uruchom raz oficjalny launcher i ustaw nick.'],
      opts: [['Pomoglo', 'solved'], ['Nadal nie moge sie zalogowac', 'login2']],
    },
    login2: {
      say: ['Ostatnia rzecz: sprawdz date i godzine w Windowsie (zla godzina psuje logowanie) i wylacz na chwile VPN.', 'Nigdy nikomu nie podawaj hasla do konta Microsoft, takze administracji. Nikt z nas o nie nie poprosi.'],
      opts: [['Pomoglo', 'solved'], ['Napisz do administracji', 'ticket:login']],
    },
    order: {
      say: ['Monety po zakupie dochodza zwykle w ciagu kilku minut.', 'Sprawdz, czy jestes zalogowany na to samo konto, na ktore kupowales, i uruchom launcher ponownie. Licznik monet odswieza sie po starcie.'],
      opts: [['Monety doszly', 'solved'], ['Nadal ich nie ma', 'order2'], ['Chce zwrot', 'order2']],
    },
    order2: {
      say: ['Tym zajmie sie administracja. W zgloszeniu podaj:\n- date i godzine zakupu,\n- jaki pakiet kupiles,\n- numer zamowienia albo e-mail z potwierdzenia.', 'Nie wysylaj zdjec karty ani danych do logowania.'],
      opts: [['Opisz zamowienie', 'ticket:order'], ['Wroc', 'menu']],
    },
    code: {
      say: ['Kody wpisuje sie w sklepie, w polu na kod. Wielkosc liter nie ma znaczenia, ale sprawdz, czy nie ma spacji na poczatku albo koncu.',
        'Kazdy kod mozna uzyc tylko raz na konto, a niektore maja date waznosci.'],
      opts: [['Zadzialal', 'solved'], ['Pisze, ze kod jest zly lub uzyty', 'code2']],
    },
    code2: {
      say: ['Jesli kod jest nowy i na pewno nikt go nie uzyl, wyslij go administracji. Sprawdzimy go recznie.'],
      opts: [['Wyslij kod do sprawdzenia', 'ticket:code'], ['Wroc', 'menu']],
    },
    cosmetics: {
      say: ['Kosmetyki znajdziesz w Szafie. Kupione maja znaczek "Masz" i sa tez w zakladce "Posiadane".',
        'Statrack liczy zabojstwa (graczy i mobow) i rosnie co poziom. W grze mozesz sprawdzic poziomy komenda /statrack poziom <0-10> (widzisz to tylko Ty), a /statrack reset wraca do prawdziwych zabojstw.',
        'Jesli kosmetyk nie widac w grze, zaloz go jeszcze raz w Szafie i uruchom gre ponownie z launchera.'],
      opts: [['Pomoglo', 'solved'], ['Kupilem, a nie mam kosmetyku', 'ticket:cosmetics'], ['Otworz Szafe', 'view:skin']],
    },
    mods: {
      say: ['Profile to osobne zestawy modow. Mody dodane z wyszukiwarki pobieraja sie same, a te dodane recznie zostaja tylko u Ciebie (nie wysylaja sie innym w kodzie profilu).',
        'Jesli gra nie startuje po dodaniu moda, wylacz go w profilu i sprawdz, czy jest na te sama wersje Minecrafta i Fabric.'],
      opts: [['Pomoglo', 'solved'], ['Kod profilu nie dziala', 'mods2'], ['Nadal mam problem', 'ticket:mods']],
    },
    mods2: {
      say: ['Kod profilu musi byc wpisany dokladnie tak, jak go dostales. Jesli autor zmienil profil, popros go o nowy kod.'],
      opts: [['Pomoglo', 'solved'], ['Zglos problem', 'ticket:mods']],
    },
    badge: {
      say: ['Plakietke kanalu podlaczasz w Ustawieniach, w zakladce Plakietka. Zaloguj sie tam na swoj kanal YouTube albo TikTok.',
        'Po podlaczeniu plakietka pokaze sie przy Twoim nicku w grze. Jesli jej nie widac, sprawdz, czy jest wlaczona, i uruchom gre ponownie.'],
      opts: [['Pomoglo', 'solved'], ['Kanal sie nie laczy', 'ticket:badge'], ['Otworz Ustawienia', 'view:settings']],
    },
    friends: {
      say: ['Znajomych dodajesz po nicku w zakladce Znajomi. Druga osoba musi zaakceptowac zaproszenie i tez grac na Creator Client.',
        'Wizytowke (opis, styl, zaimki) ustawiasz w Szafie. Teksty z przeklenstwami nie zapisza sie.'],
      opts: [['Pomoglo', 'solved'], ['Nadal mam problem', 'ticket:friends'], ['Otworz Znajomych', 'view:friends']],
    },
    lag: {
      say: ['Co zwykle pomaga na lagi:\n1. Pamiec dla gry 4-6 GB (wiecej tez potrafi spowolnic).\n2. Mniejszy zasieg renderowania w ustawieniach grafiki w grze.\n3. Wylacz shadery i ciezkie mody na profilu.\n4. Zamknij przegladarke i inne programy w tle.',
        'Jesli laguje tylko na jednym serwerze, to raczej wina serwera albo internetu, nie launchera.'],
      opts: [['Pomoglo', 'solved'], ['Nadal laguje', 'ticket:lag'], ['Otworz Ustawienia', 'view:settings']],
    },
    collab: {
      say: ['Super, ze chcesz wspolpracowac! O tym decyduje administracja, a ja przekaze jej Twoja wiadomosc.', 'Napisz, co proponujesz, i podaj nazwe swojego kanalu albo serwera.'],
      opts: [['Napisz o wspolpracy', 'ticket:collab'], ['Wroc', 'menu']],
    },
    player: {
      say: ['Przykro mi, ze cos takiego sie dzieje. Takimi sprawami zajmuje sie administracja.', 'W zgloszeniu podaj nick tego gracza, co zrobil i kiedy.'],
      opts: [['Zglos gracza', 'ticket:other'], ['Wroc', 'menu']],
    },
    idea: {
      say: ['Dzieki za pomysl! Opisz go, a przekaze go administracji.'],
      opts: [['Opisz pomysl', 'ticket:other'], ['Wroc', 'menu']],
    },
    report: {
      say: ['Jasne. Co chcesz wyslac?'],
      opts: [['Zglos blad w launcherze lub grze', 'ticket:bug'], ['Inna sprawa do administracji', 'ticket:other'], ['Wroc', 'menu']],
    },
  },
};

const en = {
  ui: {
    people: 'People', peopleHint: 'People on this list have the Staff tab: they answer tickets and can give warnings.', noPeople: 'Nobody added yet.', pickTicket: 'Pick a ticket from the list.', noActive: 'No tickets. New ones show up here by themselves.', noClosed: 'No closed tickets.', byCreo: 'Handled by Creo', chatRow: 'Chat with Creo', myTickets: 'My tickets', noTickets: 'You have no tickets yet.',
    typing: 'Creo is typing', placeholder: 'Write to Creo...', placeholderDetails: 'Describe the problem and paste the error...', send: 'Send',
    active: 'Active', closed: 'Closed', staffList: 'Staff members', addStaff: 'Add', staffNick: 'Player nick', remove: 'Remove',
    status: { open: 'Waiting', claimed: 'In progress', closed: 'Closed' }, claimedBy: 'Handled by: {name}', staffBadge: 'Staff',
    claim: 'Take over', release: 'Give back to Creo', roomCreo: 'Creo (staff only)', roomPlayer: 'Chat with the player', orderHint: 'Give Creo an order...', orderClaimed: 'You are handling this ticket. Give it back to Creo to give orders.',
    wrote: '{name} wrote', creoSent: 'Creo answered the player', creoReport: 'Creo · report', confirm: 'Confirm', cancel: 'Cancel', confirmed: 'Confirmed', cancelled: 'Cancelled', close: 'Close', reopen: 'Reopen', reply: 'Write a reply...', closedInfo: 'This ticket is closed.',
    claimFirst: 'Click Take over to write yourself.', notifications: 'Notifications', noNotifications: 'No notifications.',
    signIn: 'Sign in to see your tickets.', ticketBtn: 'Send a ticket', warnLine: 'Warning {level}/6: {reason}.', blockedLine: 'Writing to Creo and tickets are blocked until {until}.', bannedTitle: 'Account banned', bannedText: 'Your account got its 6th warning and is permanently banned from Creator Client.', bannedReason: 'Last reason: {reason}', warnBtn: 'Warn', warnReason: 'Reason for the warning', warnsOf: 'Player warnings: {n}/6', revoke: 'Revoke', helped: 'That helped', stillBad: 'Still a problem', topicsBtn: 'Topics', error: 'Something went wrong ({error}).', newChat: 'New chat', back: 'Back',
    topicNames: { warn: 'Warning', bug: 'Bug', collab: 'Collaboration', player: 'Player report', idea: 'Idea', other: 'Other' }, contactStaff: 'Contact the staff',
  },
  sub: 'Your virtual assistant',
  hello: ['Hi{name}! I am Creo, your virtual AI assistant in Creator Client.', 'Tell me how I can help: a launcher problem, a question or something for the staff. As an AI I can sometimes be wrong, and orders and refunds are always decided by the staff.'],
  menuAgain: ['What else can I help with?'],
  solved: ['Great, glad it works! If anything else comes up, I am here.'],
  unknown: ['Hmm, I am not sure I understand.', 'Say it in other words, or pass it to the staff and someone will look at it.'],
  askDetails: ['Describe your case exactly. If it is a bug: when it happens, what you tried and what message you see (you can paste it).', 'I will send it to the staff with your nick and launcher version.'],
  sent: ['Ticket #{id} sent.', 'The staff will look at it and reply right here, in the Help tab. When they answer, you will see it under the bell (Notifications).'],
  aiLogin: ['Sign in with your Microsoft account to get answers from the full AI. Without it I only know ready-made answers.'],
  needLogin: ['To send a ticket, sign in with your Microsoft account in the launcher, so the staff know who to answer.'],
  sendFail: ['I could not send the ticket ({error}). Check your internet and try again in a moment.'],
  tooMany: ['You already have several open tickets or sent many in the last hour. Wait for an answer under "My tickets".'],
  topics: [
    ['start', 'The game does not start'],
    ['login', 'Sign-in and account'],
    ['order', 'Orders and coins'],
    ['code', 'A code does not work'],
    ['cosmetics', 'Cosmetics and statracks'],
    ['mods', 'Mods and profiles'],
    ['badge', 'YouTube / TikTok badge'],
    ['friends', 'Friends and card'],
    ['lag', 'Lag and low FPS'],
    ['report', 'Report a bug / contact staff'],
  ],
  match: {
    start: ['crash', 'start', 'launch', 'open', 'closes', 'java', 'exit code', 'white screen', 'black screen', 'freez', 'not working', 'loading', 'stuck'],
    login: ['login', 'log in', 'sign in', 'signin', 'account', 'microsoft', 'xbox', 'premium', 'nick', 'logout', 'auth'],
    order: ['order', 'paid', 'pay', 'payment', 'bought', 'purchas', 'coin', 'money', 'refund', 'charged', 'pack'],
    code: ['code', 'promo', 'voucher', 'coupon', 'redeem'],
    cosmetics: ['cosmetic', 'statrack', 'midas', 'glitch', 'chibi', 'pet', 'wardrobe', 'cape', 'level', 'kills'],
    mods: ['mod', 'profile', 'modrinth', 'fabric', 'shader', 'optifine', 'sodium', 'texture', 'resource pack'],
    badge: ['badge', 'youtube', 'yt', 'tiktok', 'channel', 'subscri', 'creator'],
    friends: ['friend', 'card', 'chat', 'message', 'invite', 'request'],
    lag: ['lag', 'fps', 'slow', 'stutter', 'ram', 'freeze', 'ping', 'choppy'],
    collab: ['collab', 'cooperat', 'sponsor', 'partner', 'advert', 'contact', 'work with', 'work together', 'join the staff'],
    player: ['insult', 'cheat', 'hack', 'scam', 'harass', 'bully', 'threat', 'report a player'],
    idea: ['idea', 'suggest', 'feature', 'you should add'],
    report: ['bug', 'report', 'staff', 'admin', 'support', 'human', 'moderator', 'owner', 'ticket'],
  },
  talk: [
    [['hi', 'hello', 'hey', 'yo', 'sup', 'good morning'], ['Hi! How can I help?']],
    [['thanks', 'thank you', 'thx', 'ty', 'cool', 'great', 'ok thanks'], ['No problem! If you need anything else, just write.']],
    [['are you ai', 'are you a bot', 'are you human', 'who are you', 'what are you', 'artificial intelligence', 'chatgpt'], ['Yes, I am Creo, the AI assistant in Creator Client. I help with the launcher, and when needed I pass your case to people on the staff.']],
    [['what can you do', 'how do you work', 'help me', 'help'], ['I help with the most common launcher problems, and if I cannot solve it, I send a ticket to the staff. Pick a topic:']],
  ],
  swear: ['I get that something is annoying, but please no swearing.', 'Tell me calmly what the problem is and I will try to help.'],
  swearStop: ['Let us take a short break. You can write again in a minute, without insults.'],
  gibberish: ['I did not get that. Write a few words about what you need.'],
  spam: ['Easy, I read everything in order. Wait a moment for my answer.'],
  secret: ['Stop! Never send anyone your password or sign-in details, not me and not the staff. None of us ever asks for them.'],
  which: ['Do you mean "{a}" or "{b}"?'],
  tooShort: ['Write a bit more about your case. Then the staff can help faster.'],
  noSwearTicket: ['A ticket with swearing will not go through. Write it again calmly and I will send it right away.'],
  nodes: {
    start: {
      say: ['Let us go step by step. The usual causes are too little memory, a broken download or a bad mod.',
        '1. Close the launcher fully and open it again.\n2. In Settings check Game memory (RAM): 4-6 GB is enough for most people.\n3. If you play a profile with mods, start the plain profile and see if that works.'],
      opts: [['That helped', 'solved'], ['Still broken', 'start2'], ['Open Settings', 'view:settings']],
    },
    start2: {
      say: ['Okay, let us dig deeper.', 'Click "Open game folder" in Settings. The crash-reports folder or logs (file latest.log) describe the error. The key lines contain Exception or Caused by.',
        'Also update your graphics drivers and make sure no antivirus blocks the launcher.'],
      opts: [['That helped', 'solved'], ['Send the error to the staff', 'ticket:start']],
    },
    login: {
      say: ['Creator Client works only with a bought Minecraft (a Microsoft account with Minecraft: Java Edition).',
        'If the sign-in window does not open or closes at once:\n1. Check on minecraft.net that this account owns Java.\n2. Sign out in Settings and sign in again.\n3. If the account is new, start the official launcher once and set a nick.'],
      opts: [['That helped', 'solved'], ['I still cannot sign in', 'login2']],
    },
    login2: {
      say: ['One more thing: check the date and time in Windows (a wrong clock breaks sign-in) and turn off any VPN for a moment.', 'Never give anyone your Microsoft password, the staff included. None of us will ever ask for it.'],
      opts: [['That helped', 'solved'], ['Contact the staff', 'ticket:login']],
    },
    order: {
      say: ['Coins usually arrive within a few minutes after buying.', 'Make sure you are signed in to the same account you bought on, and restart the launcher. The coin counter refreshes on start.'],
      opts: [['Coins arrived', 'solved'], ['Still missing', 'order2'], ['I want a refund', 'order2']],
    },
    order2: {
      say: ['The staff will handle this. In the ticket write:\n- the date and time of the purchase,\n- which pack you bought,\n- the order number or the e-mail from the receipt.', 'Never send card photos or sign-in details.'],
      opts: [['Describe the order', 'ticket:order'], ['Back', 'menu']],
    },
    code: {
      say: ['Codes go into the code field in the shop. Letter case does not matter, but check for spaces at the start or end.',
        'Each code works once per account, and some expire.'],
      opts: [['It worked', 'solved'], ['It says the code is wrong or used', 'code2']],
    },
    code2: {
      say: ['If the code is new and surely unused, send it to the staff. We will check it by hand.'],
      opts: [['Send the code to check', 'ticket:code'], ['Back', 'menu']],
    },
    cosmetics: {
      say: ['Cosmetics are in the Wardrobe. Bought ones are marked "Owned" and also listed under "Owned".',
        'A statrack counts kills (players and mobs) and grows level by level. In game, /statrack poziom <0-10> previews levels (only you see it), and /statrack reset goes back to your real kills.',
        'If a cosmetic does not show in game, wear it again in the Wardrobe and restart the game from the launcher.'],
      opts: [['That helped', 'solved'], ['I bought it but do not have it', 'ticket:cosmetics'], ['Open Wardrobe', 'view:skin']],
    },
    mods: {
      say: ['Profiles are separate sets of mods. Mods added from search download by themselves; mods added by hand stay only on your PC (they are not shared in profile codes).',
        'If the game fails after adding a mod, turn it off in the profile and check it matches your Minecraft and Fabric version.'],
      opts: [['That helped', 'solved'], ['A profile code does not work', 'mods2'], ['Still a problem', 'ticket:mods']],
    },
    mods2: {
      say: ['Type the profile code exactly as you got it. If the author changed the profile, ask for a new code.'],
      opts: [['That helped', 'solved'], ['Report it', 'ticket:mods']],
    },
    badge: {
      say: ['Connect your channel badge in Settings, under Badge. Sign in to your YouTube or TikTok channel there.',
        'Once connected, the badge shows next to your nick in game. If you cannot see it, check that it is on and restart the game.'],
      opts: [['That helped', 'solved'], ['The channel will not connect', 'ticket:badge'], ['Open Settings', 'view:settings']],
    },
    friends: {
      say: ['Add friends by nick in the Friends tab. The other person must accept and also play on Creator Client.',
        'You set your card (bio, style, pronouns) in the Wardrobe. Text with swear words is not saved.'],
      opts: [['That helped', 'solved'], ['Still a problem', 'ticket:friends'], ['Open Friends', 'view:friends']],
    },
    lag: {
      say: ['What usually helps with lag:\n1. Game memory 4-6 GB (more can slow it down too).\n2. A lower render distance in the in-game video settings.\n3. Turn off shaders and heavy mods in the profile.\n4. Close the browser and other programs in the background.',
        'If it lags on one server only, it is most likely the server or your internet, not the launcher.'],
      opts: [['That helped', 'solved'], ['Still lagging', 'ticket:lag'], ['Open Settings', 'view:settings']],
    },
    collab: {
      say: ['Great that you want to work with us! The staff decides about it, and I will pass your message on.', 'Write what you propose and the name of your channel or server.'],
      opts: [['Write about it', 'ticket:collab'], ['Back', 'menu']],
    },
    player: {
      say: ['Sorry that this is happening. The staff takes care of such cases.', 'In the ticket give the nick of that player, what they did and when.'],
      opts: [['Report the player', 'ticket:other'], ['Back', 'menu']],
    },
    idea: {
      say: ['Thanks for the idea! Describe it and I will pass it to the staff.'],
      opts: [['Describe the idea', 'ticket:other'], ['Back', 'menu']],
    },
    report: {
      say: ['Sure. What would you like to send?'],
      opts: [['Report a bug in the launcher or game', 'ticket:bug'], ['Something else for the staff', 'ticket:other'], ['Back', 'menu']],
    },
  },
};

export const CREO = { pl, en };
