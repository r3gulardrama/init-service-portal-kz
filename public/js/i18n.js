/* =============================================================================
   Init-service Portal — переключатель языков интерфейса RU | KZ
   Основной контент — русский; казахская локализация покрывает навигацию,
   ключевые заголовки, подписи форм, статусы заявок и термины регламента ТО.
   ========================================================================== */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'init_service_lang';
  const SUPPORTED = ['ru', 'kz'];

  const DICT = {
    ru: {
      'nav.services': 'Услуги и решения',
      'nav.cases': 'Объекты и кейсы',
      'nav.regulations': 'Регламент ТО',
      'nav.request': 'Подать заявку',
      'nav.cabinet': 'Кабинет диспетчера',
      'nav.menu': 'Меню',

      'cta.call': 'Вызвать инженера',
      'cta.request': 'Оставить заявку на выезд',
      'cta.regulations': 'Открыть регламент ТО',

      'hero.tagline': 'Комплексная безопасность и IT-инфраструктура объектов в Казахстане',
      'hero.title': 'Init-service —',
      'hero.accent': 'комплексная безопасность',
      'hero.titleEnd': 'и IT-инфраструктура объектов в Казахстане',
      'hero.desc': 'Проектируем, монтируем и обслуживаем системы СВН, ЛВС, СКУД и ОПС. Инженерные бригады в Астане, Алматы, Актобе, Шымкенте и Атырау. Работаем с корпоративным сектором и по государственному заказу РК.',
      'hero.statObjectsLabel': 'объектов на ТО',
      'hero.statResponseLabel': 'выезд по городу',
      'hero.statSinceLabel': 'работаем по РК',
      'hero.trust1': 'Соответствие СН РК / СТ РК',
      'hero.trust2': 'Аварийная служба 24/7',
      'hero.trust3': 'Электронный учёт заявок',

      'services.title': 'Направления и услуги',
      'services.lead': 'Пять ключевых направлений: от проектирования до абонентского сопровождения и регламентного ТО по нормам Республики Казахстан.',
      'services.more': 'Подробнее',
      'services.price': 'Базовый тариф',
      'services.order': 'Заказать расчёт по этому направлению',
      'services.scope': 'Перечень работ',

      'cases.title': 'Реализованные объекты',
      'cases.lead': 'Более 120 объектов на обслуживании. Фильтруйте кейсы по типу системы и отрасли заказчика.',
      'cases.all': 'Все',
      'cases.empty': 'По выбранным фильтрам кейсы не найдены',
      'cases.result': 'Результат',

      'regulations.title': 'Регламент сопровождения систем (ТО)',
      'regulations.lead': 'Многоуровневый справочник регламентных работ: выберите подсистему и периодичность, включите режим чек-листа и сформируйте протокол осмотра объекта.',
      'regulations.search': 'Живой поиск по названию работы',
      'regulations.checklistOn': 'Включить режим чек-листа',
      'regulations.checklistOff': 'Выйти из чек-листа',
      'regulations.object': 'Объект осмотра',
      'regulations.city': 'Город',
      'regulations.engineer': 'Инженер',
      'regulations.requestNo': 'Номер заявки (необязательно)',
      'regulations.progress': 'Выполнено',
      'regulations.of': 'из',
      'regulations.points': 'пунктов',
      'regulations.protocol': 'Сформировать протокол осмотра',
      'regulations.empty': 'По вашему запросу пунктов регламента не найдено',
      'regulations.norm': 'Нормативный параметр',
      'regulations.tooling': 'Инструментарий',
      'regulations.standard': 'Нормативная база',
      'regulations.note': 'Примечание по дефектам',
      'regulations.defects': 'Выявленные дефекты и замечания',
      'regulations.periodicity': 'Периодичность',
      'regulations.selectAll': 'Отметить все',
      'regulations.reset': 'Сбросить отметки',
      'regulations.found': 'Найдено пунктов',

      'request.title': 'Подать заявку на обслуживание или аудит',
      'request.lead': 'Заявка регистрируется в диспетчерской службе, номер присваивается автоматически. Срочные обращения по SLA — реакция в течение 2 часов.',
      'request.clientType': 'Тип клиента',
      'request.legal': 'Юридическое лицо (ТОО / АО / ИП)',
      'request.individual': 'Физическое лицо',
      'request.company': 'Наименование организации',
      'request.bin': 'БИН (12 цифр)',
      'request.contact': 'Контактное лицо',
      'request.phone': 'Телефон',
      'request.email': 'E-mail',
      'request.city': 'Город объекта',
      'request.address': 'Адрес объекта',
      'request.object': 'Название объекта',
      'request.system': 'Система',
      'request.type': 'Тип обращения',
      'request.priority': 'Приоритет',
      'request.urgent': 'Срочный выезд (SLA 2 часа)',
      'request.date': 'Желаемая дата выезда',
      'request.desc': 'Описание задачи или неисправности',
      'request.file': 'Приложить файл (схема, фото дефекта)',
      'request.submit': 'Отправить заявку',
      'request.sending': 'Отправка...',
      'request.sideTitle': 'Что происходит после отправки',
      'request.side1': 'Заявке присваивается уникальный номер REQ-ГГГГ-НННН',
      'request.side2': 'Диспетчер подтверждает заявку и назначает инженера',
      'request.side3': 'Статус заявки можно отслеживать по номеру на портале',
      'request.sideSla': 'Нормативное время реакции',
      'request.sideRekvizity': 'Реквизиты для договора',

      'track.title': 'Отслеживание статуса заявки',
      'track.lead': 'Введите номер заявки, полученный после отправки формы',
      'track.placeholder': 'REQ-2026-0142',
      'track.button': 'Проверить статус',
      'track.engineer': 'Ответственный инженер',
      'track.created': 'Создана',
      'track.closed': 'Закрыта',
      'track.desired': 'Желаемая дата',
      'track.history': 'История обработки',
      'track.comment': 'Комментарий диспетчера',

      'status.new': 'Новая',
      'status.in_progress': 'В работе',
      'status.done': 'Выполнена',
      'status.cancelled': 'Отменена',
      'priority.normal': 'Обычный',
      'priority.urgent': 'Срочный выезд',
      'type.to_planned': 'Плановое регламентное ТО',
      'type.emergency': 'Аварийный сбой / диагностика',
      'type.design_install': 'Проектирование и монтаж',
      'type.consultation': 'Консультация инженера',

      'footer.about': 'Инжиниринговая и IT-компания: системы безопасности, сети и абонентское обслуживание объектов в Республике Казахстан.',
      'footer.services': 'Направления',
      'footer.cities': 'География',
      'footer.contacts': 'Контакты и реквизиты',
      'footer.rights': 'Все права защищены.'
    },

    kz: {
      'nav.services': 'Қызметтер мен шешімдер',
      'nav.cases': 'Нысандар мен кейстер',
      'nav.regulations': 'ТҚ регламенті',
      'nav.request': 'Өтінім беру',
      'nav.cabinet': 'Диспетчер кабинеті',
      'nav.menu': 'Мәзір',

      'cta.call': 'Инженерді шақыру',
      'cta.request': 'Шығуға өтінім қалдыру',
      'cta.regulations': 'ТҚ регламентін ашу',

      'hero.tagline': 'Қазақстандағы нысандардың кешенді қауіпсіздігі мен IT-инфрақұрылымы',
      'hero.title': 'Init-service —',
      'hero.accent': 'кешенді қауіпсіздік',
      'hero.titleEnd': 'және Қазақстандағы нысандардың IT-инфрақұрылымы',
      'hero.desc': 'Бейнебақылау, желі, кіруді бақылау және өрт дабылы жүйелерін жобалаймыз, монтаждаймыз және оған қызмет көрсетеміз. Бригадалар Астана, Алматы, Ақтөбе, Шымкент және Атырау қалаларында. Корпоративтік сектормен және ҚР мемлекеттік тапсырысы бойынша жұмыс істейміз.',
      'hero.statObjectsLabel': 'нысан ТҚ-да',
      'hero.statResponseLabel': 'қала бойынша шығу',
      'hero.statSinceLabel': 'ҚР бойынша жұмыс',
      'hero.trust1': 'ҚР СН / СТ нормаларына сәйкес',
      'hero.trust2': 'Тәулік бойы апаттық қызмет',
      'hero.trust3': 'Өтінімдердің электрондық есебі',

      'services.title': 'Бағыттар мен қызметтер',
      'services.lead': 'Бес негізгі бағыт: жобалаудан бастап абоненттік сүйемелдеуге және ҚР нормалары бойынша регламенттік ТҚ-ға дейін.',
      'services.more': 'Толығырақ',
      'services.price': 'Базалық тариф',
      'services.order': 'Осы бағыт бойынша есептеуге тапсырыс беру',
      'services.scope': 'Жұмыс тізбесі',

      'cases.title': 'Іске асырылған нысандар',
      'cases.lead': 'Қызмет көрсетілетін 120-дан астам нысан. Кейстерді жүйе түрі және сала бойынша сүзіңіз.',
      'cases.all': 'Барлығы',
      'cases.empty': 'Таңдалған сүзгілер бойынша кейстер табылмады',
      'cases.result': 'Нәтиже',

      'regulations.title': 'Жүйелерді сүйемелдеу регламенті (ТҚ)',
      'regulations.lead': 'Регламенттік жұмыстардың көп деңгейлі анықтамалығы: ішкі жүйе мен мерзімділікті таңдаңыз, чек-парақ режимін қосыңыз және нысанды тексеру хаттамасын қалыптастырыңыз.',
      'regulations.search': 'Жұмыс атауы бойынша жедел іздеу',
      'regulations.checklistOn': 'Чек-парақ режимін қосу',
      'regulations.checklistOff': 'Чек-парақтан шығу',
      'regulations.object': 'Тексеру нысаны',
      'regulations.city': 'Қала',
      'regulations.engineer': 'Инженер',
      'regulations.requestNo': 'Өтінім нөмірі (міндетті емес)',
      'regulations.progress': 'Орындалды',
      'regulations.of': 'ішінен',
      'regulations.points': 'пункт',
      'regulations.protocol': 'Тексеру хаттамасын қалыптастыру',
      'regulations.empty': 'Сұранысыңыз бойынша регламент пункттері табылмады',
      'regulations.norm': 'Нормативтік параметр',
      'regulations.tooling': 'Құрал-саймандар',
      'regulations.standard': 'Нормативтік база',
      'regulations.note': 'Ақаулықтар бойынша ескертпе',
      'regulations.defects': 'Анықталған ақаулықтар мен ескертулер',
      'regulations.periodicity': 'Мерзімділік',
      'regulations.selectAll': 'Барлығын белгілеу',
      'regulations.reset': 'Белгілерді тазалау',
      'regulations.found': 'Пункт табылды',

      'request.title': 'Қызмет көрсетуге немесе аудитке өтінім беру',
      'request.lead': 'Өтінім диспетчерлік қызметте тіркеледі, нөмір автоматты түрде беріледі. SLA бойынша шұғыл өтінімдерге 2 сағат ішінде жауап беріледі.',
      'request.clientType': 'Клиент түрі',
      'request.legal': 'Заңды тұлға (ЖШС / АҚ / ЖК)',
      'request.individual': 'Жеке тұлға',
      'request.company': 'Ұйымның атауы',
      'request.bin': 'БСН (12 цифр)',
      'request.contact': 'Байланыс тұлғасы',
      'request.phone': 'Телефон',
      'request.email': 'E-mail',
      'request.city': 'Нысан қаласы',
      'request.address': 'Нысан мекенжайы',
      'request.object': 'Нысан атауы',
      'request.system': 'Жүйе',
      'request.type': 'Өтінім түрі',
      'request.priority': 'Басымдық',
      'request.urgent': 'Шұғыл шығу (SLA 2 сағат)',
      'request.date': 'Қалаған шығу күні',
      'request.desc': 'Міндеттің немесе ақаулықтың сипаттамасы',
      'request.file': 'Файл тіркеу (схема, ақаулық фотосы)',
      'request.submit': 'Өтінімді жіберу',
      'request.sending': 'Жіберілуде...',
      'request.sideTitle': 'Жібергеннен кейін не болады',
      'request.side1': 'Өтінімге REQ-ЖЖЖЖ-НННН бірегей нөмірі беріледі',
      'request.side2': 'Диспетчер өтінімді растап, инженерді тағайындайды',
      'request.side3': 'Өтінім мәртебесін порталда нөмірі бойынша бақылауға болады',
      'request.sideSla': 'Нормативтік жауап беру уақыты',
      'request.sideRekvizity': 'Шартқа қажет деректемелер',

      'track.title': 'Өтінім мәртебесін бақылау',
      'track.lead': 'Форманы жібергеннен кейін алынған өтінім нөмірін енгізіңіз',
      'track.placeholder': 'REQ-2026-0142',
      'track.button': 'Мәртебені тексеру',
      'track.engineer': 'Жауапты инженер',
      'track.created': 'Құрылды',
      'track.closed': 'Жабылды',
      'track.desired': 'Қалаған күні',
      'track.history': 'Өңдеу тарихы',
      'track.comment': 'Диспетчер ескертпесі',

      'status.new': 'Жаңа',
      'status.in_progress': 'Орындалуда',
      'status.done': 'Орындалды',
      'status.cancelled': 'Бас тартылды',
      'priority.normal': 'Қалыпты',
      'priority.urgent': 'Шұғыл шығу',
      'type.to_planned': 'Жоспарлы регламенттік ТҚ',
      'type.emergency': 'Апаттық ақаулық / диагностика',
      'type.design_install': 'Жобалау және монтаждау',
      'type.consultation': 'Инженер кеңесі',

      'footer.about': 'Инжинирингтік және IT-компания: Қазақстан Республикасындағы нысандардың қауіпсіздік жүйелері, желілері және абоненттік қызметі.',
      'footer.services': 'Бағыттар',
      'footer.cities': 'География',
      'footer.contacts': 'Байланыс және деректемелер',
      'footer.rights': 'Барлық құқықтар қорғалған.'
    }
  };

  let current = 'ru';
  let initialized = false;

  /** Перевод по ключу с откатом на русский язык. */
  function t(key) {
    const dict = DICT[current] || DICT.ru;
    return dict[key] || DICT.ru[key] || key;
  }

  /** Применяет язык к разметке: data-i18n, data-i18n-placeholder, data-i18n-title. */
  function apply(lang) {
    if (SUPPORTED.includes(lang)) current = lang;

    document.documentElement.setAttribute('lang', current === 'kz' ? 'kk' : 'ru');

    document.querySelectorAll('[data-i18n]').forEach((node) => {
      node.textContent = t(node.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
      node.setAttribute('placeholder', t(node.getAttribute('data-i18n-placeholder')));
    });
    document.querySelectorAll('[data-i18n-title]').forEach((node) => {
      node.setAttribute('title', t(node.getAttribute('data-i18n-title')));
    });
    document.querySelectorAll('[data-lang]').forEach((node) => {
      node.classList.toggle('chip-active', node.getAttribute('data-lang') === current);
    });

    try { localStorage.setItem(STORAGE_KEY, current); } catch (_) { /* приватный режим */ }
    document.dispatchEvent(new CustomEvent('language:changed', { detail: { lang: current } }));
  }

  global.I18n = {
    t,
    apply,
    get lang() { return current; },

    /** Инициализация: язык из localStorage или русский по умолчанию. */
    init() {
      if (initialized) return;
      initialized = true;

      let saved = 'ru';
      try { saved = localStorage.getItem(STORAGE_KEY) || 'ru'; } catch (_) { saved = 'ru'; }
      apply(SUPPORTED.includes(saved) ? saved : 'ru');

      document.querySelectorAll('[data-lang]').forEach((node) => {
        node.addEventListener('click', () => apply(node.getAttribute('data-lang')));
      });
    }
  };

  document.addEventListener('DOMContentLoaded', () => global.I18n.init());
})(window);