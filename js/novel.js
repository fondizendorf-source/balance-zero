(function () {
  "use strict";

  const STORY = window.BalanceStory;
  if (!STORY) throw new Error("Story data was not loaded.");
  const $ = id => document.getElementById(id);
  const SAVE_KEY = "balance-zero-visual-novel-v1";
  const WEEKDAYS = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];
  const ACTIONS = {
    prepare: { title: "Собраться", note: "20 минут · −2 энергии", minutes: 20, energy: -2, run(s) { s.flags.preparedToday = true; return "Марк собрал необходимые вещи и проверил, всё ли взял."; } },
    breakfast: { title: "Приготовить завтрак", note: "25 минут · −120 ₽ · +8 энергии", minutes: 25, money: -120, energy: 8, run(s) { s.food = Math.max(0, s.food - 1); return "Завтрак готов. Марк поел и убрал за собой."; } },
    tea: { title: "Сделать чай", note: "10 минут · +2 энергии", minutes: 10, energy: 2, run() { return "Чайник закипел. Марк ненадолго задержался у окна."; } },
    eat: { title: "Перекусить", note: "15 минут · +5 энергии", minutes: 15, energy: 5, run(s) { if (s.food < 1) return null; s.food -= 1; return "Марк перекусил тем, что было в холодильнике."; }, requires(s) { return s.food > 0; } },
    cook: { title: "Приготовить еду на несколько дней", note: "50 минут · −160 ₽ · −8 энергии", minutes: 50, money: -160, energy: -8, run(s) { s.food = Math.min(8, s.food + 3); return "На несколько приёмов пищи теперь есть готовая еда."; } },
    rest: { title: "Немного отдохнуть", note: "30 минут · +10 энергии", minutes: 30, energy: 10, run() { return "Марк отложил дела и немного отдохнул. Время всё равно идёт."; } },
    shower: { title: "Принять душ", note: "20 минут · −2 энергии", minutes: 20, energy: -2, run() { return "Марк привёл себя в порядок и переоделся."; } },
    clean: { title: "Разобрать часть комнаты", note: "35 минут · −8 энергии", minutes: 35, energy: -8, run(s) { s.order = Math.min(100, s.order + 16); return "Марк разобрал часть вещей. В комнате стало немного свободнее."; } },
    work: { title: "Поехать на работу", note: "Смена 09:00–15:00 · +1 550 ₽ · −23 энергии", minutes: 360, energy: -23, money: 1550, run(s) { s.workDays.push(s.day); return "Рабочая смена закончилась. Марк получил оплату за день и вернулся домой."; }, requires(s) { return isWorkday(s.day) && !s.workDays.includes(s.day) && s.minutes <= 11 * 60; } },
    meetSasha: { title: "Встретиться с Сашей", note: "Сегодня в 18:00 · 1,5 часа · −240 ₽", minutes: 90, energy: -4, money: -240, run(s) { s.flags.metSasha = true; s.relationships.sasha = clamp(s.relationships.sasha + 3, -10, 10); return "Марк встретился с Сашей. Они поговорили о работе, планах и мелочах, которые накопились за последнее время."; }, requires(s) { return s.day === 4 && Boolean(s.flags.sashaAccepted) && !s.flags.metSasha && s.minutes <= 18 * 60; } },
    shop: { title: "Зайти в магазин", note: "45 минут · −450 ₽ · −4 энергии", minutes: 45, money: -450, energy: -4, run(s) { s.food = Math.min(8, s.food + 4); return "Марк купил продукты. На ближайшие дни есть небольшой запас."; } },
    walk: { title: "Пройтись по району", note: "45 минут · −50 ₽ · −5 энергии", minutes: 45, money: -50, energy: -5, run() { return "Марк прошёлся по знакомым улицам и немного проветрился."; } },
    plan: { title: "Посмотреть расписание", note: "15 минут · −1 энергия", minutes: 15, energy: -1, run(s) { s.flags.plannedToday = true; return "Марк посмотрел на оставшееся время и выбрал, что действительно важно сегодня."; } },
    report: { title: "Поработать над отчётом", note: "55 минут · −7 энергии", minutes: 55, energy: -7, run(s) { s.flags.reportProgress = true; return "Черновик отчёта стал немного ближе к завершению."; } }
  };

  const PLACES = {
    bed: { title: "Кровать", actions: ["rest", "sleep"] },
    desk: { title: "Рабочий стол", actions: ["plan", "report", "prepare"] },
    kitchen: { title: "Кухня", actions: ["breakfast", "tea", "eat", "cook"] },
    door: { title: "За дверью", actions: ["work", "meetSasha", "shop", "walk"] },
    floor: { title: "Комната", actions: ["clean"] }
  };
  const ACTION_LIST = Object.keys(ACTIONS).map(key => ({ key, ...ACTIONS[key] }));

  function initialState() {
    return {
      version: 1, started: false, completed: false, day: 1, minutes: 8 * 60, money: 4250, energy: 72, storyBeatsToday: 0,
      order: 68, food: 2, randomEventHistory: {}, missedWorkDays: [], tasks: [
        { id: 1, title: "Собраться и взять необходимые вещи", detail: "Перед выходом из дома", dueDay: 1, minutes: 15, energyCost: 2, moneyCost: 0, kind: "prepare", done: false },
        { id: 2, title: "Подготовить черновик отчёта", detail: "Первый вариант нужен Ирине до конца второго дня", dueDay: 2, deadline: true, minutes: 55, energyCost: 7, moneyCost: 0, kind: "report", done: false },
        { id: 3, title: "Купить продукты домой", detail: "Заканчиваются базовые продукты", dueDay: 2, minutes: 45, energyCost: 4, moneyCost: 450, kind: "shop", done: false }
      ],
      nextTaskId: 4, flags: {}, storySeen: {}, currentScene: null, randomEventToday: false,
      readMessages: {}, answeredMessages: {}, workDays: [], relationships: { sasha: 0, irina: 0, family: 0, neighbor: 0 },
      log: [{ day: 1, time: "08:00", message: "Марк проснулся в своей квартире. Начинается новая неделя." }],
      lastResult: "В квартире тихо. День только начинается.", currentView: "today"
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return initialState();
      const saved = JSON.parse(raw);
      const base = initialState();
      if (!saved || saved.version !== 1) return base;
      return {
        ...base, ...saved,
        flags: { ...base.flags, ...(saved.flags || {}) },
        storySeen: { ...(saved.storySeen || {}) },
        readMessages: { ...(saved.readMessages || {}) },
        answeredMessages: { ...(saved.answeredMessages || {}) },
        relationships: { ...base.relationships, ...(saved.relationships || {}) },
        tasks: Array.isArray(saved.tasks) ? saved.tasks : base.tasks,
        log: Array.isArray(saved.log) ? saved.log.slice(0, 60) : base.log,
        workDays: Array.isArray(saved.workDays) ? saved.workDays : [],
        missedWorkDays: Array.isArray(saved.missedWorkDays) ? saved.missedWorkDays : [],
        randomEventHistory: saved.randomEventHistory || {}, completed: Boolean(saved.completed),
        currentScene: (() => {
          const savedScene = saved.currentScene || null;
          if (!savedScene) return null;
          const latestScene = STORY.mandatoryScenes.find(item => item.id === savedScene.id) ||
            STORY.randomEvents.find(item => item.id === savedScene.id);
          return latestScene
            ? { ...savedScene, ...latestScene, isRandom: Boolean(savedScene.isRandom), dialogue: savedScene.dialogue || latestScene.dialogue || [] }
            : savedScene;
        })(),
        storyBeatsToday: Number.isFinite(saved.storyBeatsToday) ? saved.storyBeatsToday : 0
      };
    } catch (error) {
      console.warn("Save could not be read; starting a new game.", error);
      return initialState();
    }
  }

  let state = loadState();
  let activePlace = null;
  let toastTimer = null;

  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function fmtMoney(value) { return Math.round(value).toLocaleString("ru-RU") + " ₽"; }
  function fmtClock(total) {
    const hours = Math.floor(total / 60).toString().padStart(2, "0");
    const mins = (total % 60).toString().padStart(2, "0");
    return hours + ":" + mins;
  }
  function timePeriod() {
    if (state.minutes < 12 * 60) return "Утро";
    if (state.minutes < 17 * 60) return "День";
    if (state.minutes < 21 * 60) return "Вечер";
    return "Поздний вечер";
  }
  function chapter() { return STORY.chapterForDay(state.day); }
  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  }
  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
      const label = $("save-label");
      if (label) label.textContent = "Сохранено";
    } catch (error) {
      console.error("Could not save game progress.", error);
      showToast("Не удалось сохранить прогресс в этом браузере.");
    }
  }
  function addLog(message) {
    state.log.unshift({ day: state.day, time: fmtClock(state.minutes), message: String(message) });
    state.log = state.log.slice(0, 60);
  }
  function showToast(message) {
    const el = $("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }
  function spendTime(minutes) {
    const next = state.minutes + minutes;
    if (next > 22 * 60) return false;
    state.minutes = next;
    return true;
  }
  function applyEffects(effects) {
    if (!effects) return;
    if (effects.minutes) spendTime(effects.minutes);
    if (typeof effects.money === "number") state.money = Math.max(0, state.money + effects.money);
    if (typeof effects.energy === "number") state.energy = clamp(state.energy + effects.energy, 0, 100);
    if (typeof effects.order === "number") state.order = clamp(state.order + effects.order, 0, 100);
    if (effects.flag) {
      state.flags[effects.flag] = true;
      if (effects.flag === "morningPrepared") completeTaskKind("prepare");
      if (["newReportDeadline", "reportNewDate"].includes(effects.flag)) {
        const reportTask = state.tasks.find(task => task.kind === "report");
        if (reportTask) {
          reportTask.dueDay = state.day + 1;
          reportTask.deadlineHandled = false;
          reportTask.missed = false;
          reportTask.detail = "Новый срок согласован с Ириной";
        }
      }
      if (["reportBrokenDown", "reportSplitPlan"].includes(effects.flag)) {
        const reportTask = state.tasks.find(task => task.kind === "report");
        if (reportTask) {
          reportTask.dueDay = state.day + 2;
          reportTask.deadlineHandled = false;
          reportTask.missed = false;
          reportTask.detail = "Работа разбита на несколько небольших этапов";
        }
      }
    }
    if (effects.relationship) {
      Object.entries(effects.relationship).forEach(([name, value]) => {
        state.relationships[name] = clamp((state.relationships[name] || 0) + value, -10, 10);
      });
    }
  }
  function showScene(scene, isRandom) {
    state.currentScene = { ...scene, isRandom: Boolean(isRandom) };
    activePlace = null;
    closeInteraction();
    renderNarrative();
    save();
  }
  function maybeShowMandatoryScene() {
    if (state.currentScene) return;
    const scene = STORY.mandatoryScenes.find(item => item.day === state.day && !state.storySeen[item.id] && (!item.requiresFlag || state.flags[item.requiresFlag]) && (!item.excludesFlag || !state.flags[item.excludesFlag]));
    if (scene) {
      scene.location = scene.location || ambientLocation(state.day, 0);
      scene.background = scene.background || ambientBackground(state.day, 0);
      showScene(scene, false);
    } else {
      createAmbientScene();
    }
  }
  function resolveScene(index) {
    const scene = state.currentScene;
    if (!scene || !scene.choices || !scene.choices[index]) return;
    const choice = scene.choices[index];
    applyEffects(choice.effects);
    if (scene.isRandom) state.randomEventToday = true;
    else state.storySeen[scene.id] = true;
    if (scene.final) state.completed = true;
    const result = choice.result || "Марк сделал выбор и продолжил день.";
    state.lastResult = result;
    state.storyBeatsToday = (state.storyBeatsToday || 0) + 1;
    addLog(result);
    state.currentScene = {
      id: "after-" + (scene.id || "scene") + "-" + state.day,
      type: "ПОСЛЕДСТВИЯ ВЫБОРА",
      title: choice.title || "День продолжается",
      location: choice.location || ambientLocation(state.day, state.storyBeatsToday),
      background: choice.background || ambientBackground(state.day, state.storyBeatsToday),
      time: fmtClock(state.minutes),
      text: choice.after || (result + " Через некоторое время город снова напоминает о себе. Марк продолжает день, а последствия решения постепенно становятся частью его обычной жизни."),
      dialogue: choice.afterDialogue || [],
      choices: [],
      isInterlude: true
    };
    save();
    render();
    showToast(result);
  }

  function isWorkday(day) { return ((day - 1) % 7) < 5; }

  function actionMinutes(key) {
    if (key === "work") return Math.max(0, 9 * 60 - state.minutes) + ACTIONS.work.minutes;
    if (key === "meetSasha") return Math.max(0, 18 * 60 - state.minutes) + ACTIONS.meetSasha.minutes;
    return ACTIONS[key] ? ACTIONS[key].minutes : 0;
  }

  function canUseAction(key) {
    const action = ACTIONS[key];
    if (!action || (action.requires && !action.requires(state))) return false;
    return canSpend(actionMinutes(key), action.energy || 0, action.money || 0);
  }

  function canSpend(minutes, energy, money) {
    return state.minutes + minutes <= 22 * 60 &&
      state.energy + Math.min(0, energy || 0) >= 0 &&
      state.money + Math.min(0, money || 0) >= 0;
  }
  function runAction(key) {
    if (state.completed) { showToast("История завершена. Можно перечитать дневник."); return; }
    const action = ACTIONS[key];
    if (!action) return;
    if (state.currentScene) {
      showToast("Сначала выбери, как Марк поступит в этой ситуации.");
      return;
    }
    if (action.requires && !action.requires(state)) {
      showToast(key === "eat" ? "В холодильнике пока ничего не осталось. Можно зайти в магазин." : "Это действие сейчас недоступно.");
      return;
    }
    if (key === "work" && state.workDays.includes(state.day)) {
      showToast("На сегодня рабочая смена уже завершена.");
      return;
    }
    const minutesNeeded = actionMinutes(key);
    if (!canSpend(minutesNeeded, action.energy || 0, action.money || 0)) {
      showToast("На это действие сейчас не хватает времени, энергии или денег.");
      return;
    }
    spendTime(minutesNeeded);
    if (action.money) state.money = Math.max(0, state.money + action.money);
    if (action.energy) state.energy = clamp(state.energy + action.energy, 0, 100);
    const result = action.run(state);
    if (!result) return;
    if (key === "prepare") completeTaskKind("prepare");
    if (key === "report") completeTaskKind("report");
    if (key === "shop") completeTaskKind("shop");
    state.lastResult = result;
    addLog(result);
    closeInteraction();
    maybeRandomEvent();
    render();
    save();
    showToast(result);
  }
  function completeTaskKind(kind) {
    const task = state.tasks.find(item => item.kind === kind && !item.done);
    if (task) task.done = true;
  }
  function completeTask(id) {
    if (state.completed) { showToast("История завершена."); return; }
    if (state.currentScene) {
      showToast("Сначала выбери вариант в текущей сцене.");
      return;
    }
    const task = state.tasks.find(item => item.id === Number(id) && !item.done);
    if (!task) return;
    if (!canSpend(task.minutes, -task.energyCost, -task.moneyCost)) {
      showToast("Сейчас не хватает времени, энергии или денег для этого дела.");
      return;
    }
    spendTime(task.minutes);
    state.energy = clamp(state.energy - task.energyCost, 0, 100);
    state.money = Math.max(0, state.money - task.moneyCost);
    if (task.kind === "shop") state.food = Math.min(8, state.food + 4);
    if (task.kind === "prepare") state.flags.preparedToday = true;
    if (task.kind === "report") state.flags.reportProgress = true;
    task.done = true;
    const result = "Завершено дело: «" + task.title + "».";
    state.lastResult = result;
    addLog(result);
    maybeRandomEvent();
    save();
    render();
    showToast(result);
  }
  function addCustomTask(text) {
    const title = text.trim();
    if (!title) return;
    if (title.length > 64) { showToast("Название дела слишком длинное."); return; }
    if (state.tasks.length >= 24) { showToast("Сначала разберите часть текущего списка."); return; }
    state.tasks.push({
      id: state.nextTaskId++, title, detail: "Личное дело Марка", dueDay: state.day + 1,
      minutes: 20, energyCost: 2, moneyCost: 0, kind: "custom", done: false
    });
    addLog("В список добавлено дело: «" + title + "».");
    save();
    render();
  }

  function eligibleRandomEvents() {
    return STORY.randomEvents.filter(item => {
      if (state.randomEventHistory[item.id] && state.day - state.randomEventHistory[item.id] < 3) return false;
      if (item.requiresFlag && !state.flags[item.requiresFlag]) return false;
      if (item.excludesFlag && state.flags[item.excludesFlag]) return false;
      if (item.requiresFlags && !item.requiresFlags.every(flag => state.flags[flag])) return false;
      if (item.excludesFlags && item.excludesFlags.some(flag => state.flags[flag])) return false;
      if (item.requiresRelationship && !Object.entries(item.requiresRelationship).every(([name, value]) => (state.relationships[name] || 0) >= value)) return false;
      return true;
    });
  }
  function pickRandomEvent() {
    const available = eligibleRandomEvents();
    if (!available.length) return null;
    const event = available[Math.floor(Math.random() * available.length)];
    state.randomEventHistory[event.id] = state.day;
    return event;
  }
  function maybeRandomEvent() {
    if (state.currentScene || state.randomEventToday || state.minutes < 10 * 60 || state.completed) return;
    if (Math.random() > 0.34) return;
    const event = pickRandomEvent();
    if (!event) return;
    showScene(event, true);
    addLog("Случайное событие: " + event.title + ".");
  }

  function availableMessages() {
    return STORY.messages.filter(message => message.day <= state.day && (!message.requiresFlag || state.flags[message.requiresFlag]));
  }
  function replyMessage(id, index) {
    const message = availableMessages().find(item => item.id === id);
    if (!message || state.answeredMessages[id]) return;
    if (state.currentScene) { showToast("Сначала заверши текущую сцену."); return; }
    const reply = message.replies[index];
    if (!reply) return;
    if (!canSpend(reply.effects && reply.effects.minutes || 0, 0, 0)) {
      showToast("На сегодня уже не осталось времени.");
      return;
    }
    applyEffects(reply.effects);
    state.answeredMessages[id] = true;
    state.readMessages[id] = true;
    state.lastResult = reply.result;
    addLog(reply.result);
    maybeRandomEvent();
    save();
    render();
    showToast(reply.result);
  }
  function openPhone() {
    state.currentView = "phone";
    availableMessages().forEach(message => { state.readMessages[message.id] = true; });
    save();
    render();
  }

  function processDayEnd() {
    if (isWorkday(state.day) && !state.workDays.includes(state.day) && !state.missedWorkDays.includes(state.day)) {
      state.missedWorkDays.push(state.day);
      state.flags.missedWorkOnce = true;
      addLog("Рабочая смена сегодня не состоялась. Марку предстоит договориться с Ириной о том, как двигаться дальше.");
    }
    const lateTasks = state.tasks.filter(task => task.deadline && !task.done && !task.deadlineHandled && task.dueDay <= state.day);
    lateTasks.forEach(task => {
      task.deadlineHandled = true;
      task.missed = true;
      if (task.kind === "report") {
        state.flags.reportLate = true;
        state.relationships.irina = clamp(state.relationships.irina - 1, -10, 10);
        addLog("Черновик отчёта не был готов к сроку. Ирина предложила согласовать новую дату.");
      } else {
        addLog("Срок дела «" + task.title + "» прошёл. Его можно пересмотреть и назначить новый срок.");
      }
    });
    if (state.day === 4 && state.flags.sashaAccepted && !state.flags.metSasha && !state.flags.meetingMissed) {
      state.flags.meetingMissed = true;
      state.relationships.sasha = clamp(state.relationships.sasha - 1, -10, 10);
      addLog("Встреча с Сашей не состоялась. Он написал, что можно договориться о другом дне.");
    }
    if (state.day % 7 === 0) {
      const bill = Math.min(state.money, 350);
      state.money -= bill;
      addLog("Еженедельные бытовые расходы: −" + fmtMoney(bill) + ".");
    }
  }

  function endDay() {
    if (state.completed) { showToast("История Марка завершена. Можно вернуться к записям."); return; }
    if (state.currentScene) {
      showToast("Сначала заверши текущую сцену.");
      return;
    }
    processDayEnd();
    state.day += 1;
    state.minutes = 8 * 60;
    state.energy = clamp(state.energy + 28, 0, 100);
    state.order = clamp(state.order - 3, 0, 100);
    state.randomEventToday = false;
    state.storyBeatsToday = 0;
    addLog("Марк лёг спать. Наступил новый день.");
    state.lastResult = "Наступило утро. Вчерашние дела остались в списке, а сегодня появились новые обстоятельства.";
    maybeShowMandatoryScene();
    $("confirm-modal").hidden = true;
    save();
    render();
    showToast("День " + state.day + ". Начинается новое утро.");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openPlace(place) {
    if (!PLACES[place]) return;
    if (state.currentScene) {
      showToast("Сначала выбери вариант в текущей сцене.");
      return;
    }
    activePlace = place;
    const panel = $("interaction-panel");
    $("interaction-title").textContent = PLACES[place].title;
    $("interaction-options").innerHTML = PLACES[place].actions.map(key => {
      if (key === "sleep") return '<button class="interaction-option" type="button" data-action="sleep"><strong>Закончить день</strong><small>перейти к следующему утру</small></button>';
      const item = ACTIONS[key];
      const disabled = !canUseAction(key);
      let note = item.note;
      if (key === "work" && !isWorkday(state.day)) note = "выходной день";
      else if (key === "work" && state.minutes > 11 * 60) note = "время для начала смены прошло";
      else if (key === "meetSasha" && !state.flags.sashaAccepted) note = "пока нет договорённости";
      else if (key === "meetSasha" && state.day !== 4) note = "договорённость появится в телефоне";
      return '<button class="interaction-option" type="button" data-action="' + key + '" ' + (disabled ? "disabled" : "") + '><strong>' + escapeHTML(item.title) + '</strong><small>' + escapeHTML(note) + '</small></button>';
    }).join("");
    panel.hidden = false;
    panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  function closeInteraction() {
    const panel = $("interaction-panel");
    if (panel) panel.hidden = true;
    activePlace = null;
  }

  function ambientLocation(day, beat) {
    const places = ["УЛИЦЫ СЕВЕРИНА", "ОСТАНОВКА · ЦЕНТР", "НЕБОЛЬШАЯ КОФЕЙНЯ", "РАБОТА · КОРИДОР", "ГОРОД · ВЕЧЕР"];
    return places[(day + beat) % places.length];
  }
  function ambientBackground(day, beat) {
    const scenes = ["assets/scene-city.svg", "assets/scene-stop.svg", "assets/scene-cafe.svg", "assets/scene-work.svg", "assets/scene-evening.svg"];
    return scenes[(day + beat) % scenes.length];
  }
  function createAmbientScene() {
    const beats = [
      { title: "По дороге", text: "Утренний город постепенно наполняется шумом. Марк проходит мимо знакомых витрин, замечает открывающуюся пекарню и людей, которые уже куда-то опаздывают. Ничего особенного не происходит — обычный день складывается из таких коротких мгновений." },
      { title: "Небольшая пауза", text: "На несколько минут вокруг становится спокойнее. Марк замечает, что не обязан прямо сейчас решать всё, что накопилось. Некоторые вопросы могут подождать, а некоторые постепенно проясняются сами." },
      { title: "Ближе к вечеру", text: "Свет за окнами меняется, в транспорте становится свободнее. День оказался не совсем таким, каким представлялся утром. В памяти остаются отдельные фразы, случайные встречи и одно-два решения." }
    ];
    const index = Math.min(state.storyBeatsToday || 0, beats.length - 1);
    const beat = beats[index];
    state.currentScene = {
      id: "ambient-" + state.day + "-" + index,
      type: "ИСТОРИЯ · ДЕНЬ " + state.day,
      title: beat.title,
      text: beat.text,
      location: ambientLocation(state.day, index),
      background: ambientBackground(state.day, index),
      time: fmtClock(state.minutes),
      choices: [],
      isInterlude: true
    };
    save();
  }
  function continueStory() {
    if (state.completed) { showToast("История завершена. Спасибо, что прошёл её вместе с Марком."); return; }
    if (state.currentScene && state.currentScene.choices && state.currentScene.choices.length) return;
    state.currentScene = null;
    if ((state.storyBeatsToday || 0) >= 2) {
      endDay();
      return;
    }
    state.storyBeatsToday = (state.storyBeatsToday || 0) + 1;
    state.minutes = Math.min(21 * 60, state.minutes + 90);
    const availableEvent = !state.randomEventToday && Math.random() < 0.52 ? pickRandomEvent() : null;
    if (availableEvent) {
      showScene(availableEvent, true);
      addLog("Случайное событие: " + availableEvent.title + ".");
    } else {
      createAmbientScene();
    }
    render();
    save();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function renderNarrative() {
    const scene = state.currentScene;
    const title = $("narrative-title"), text = $("narrative-text"), type = $("narrative-type"), clock = $("narrative-clock");
    if (!title || !text || !type || !clock) return;
    const choicesHost = $("story-choices");
    if (scene) {
      type.textContent = scene.type || (scene.isRandom ? "СЛУЧАЙНОЕ СОБЫТИЕ" : "ИСТОРИЯ");
      title.textContent = scene.title;
      text.textContent = scene.text;
      clock.textContent = scene.time || fmtClock(state.minutes);
      $("location-tag").textContent = scene.location || ambientLocation(state.day, 0);
      const art = document.querySelector ? document.querySelector(".room-art") : null;
      if (art && scene.background) art.src = scene.background;
      const sceneArtwork = $("scene-artwork");
      if (sceneArtwork) {
        const background = scene.background || "";
        const visualScene = background.includes("scene-cafe") ? "cafe"
          : background.includes("scene-work") ? "work"
          : background.includes("scene-stop") ? "stop"
          : background.includes("scene-evening") ? "evening"
          : background.includes("scene-city") ? "city" : "home";
        sceneArtwork.dataset.scene = visualScene;
      }
      const dialogueHost = $("scene-dialogue");
      const dialogueLines = scene.dialogue || [];
      const narrativeCard = $("narrative-card");
      if (narrativeCard) narrativeCard.classList.toggle("is-scene-dialogue", dialogueLines.length > 0);
      const phoneSceneIds = ["message-3", "day-five-5", "chapter-three-18"];
      const isPhoneChat = phoneSceneIds.includes(scene.id);
      const sceneHost = $("room-scene");
      if (sceneHost) {
        sceneHost.classList.toggle("is-phone-chat", isPhoneChat);
        sceneHost.classList.toggle("is-character-conversation", dialogueLines.length > 1 && !isPhoneChat);
      }
      const overlayHost = $("scene-overlay");
      if (overlayHost) {
        if (isPhoneChat && dialogueLines.length) {
          overlayHost.innerHTML = '<div class="phone-chat-window"><div class="phone-chat-top"><span class="phone-chat-back">‹</span><span class="phone-chat-avatar">' + escapeHTML((dialogueLines[0].speaker || "Собеседник").slice(0,1)) + '</span><span class="phone-chat-contact">' + escapeHTML(dialogueLines[0].speaker || "Собеседник") + '<small>в сети</small></span><span class="phone-chat-dots">•••</span></div><div class="phone-chat-messages">' + dialogueLines.map((line,index) => '<div class="phone-bubble ' + (index % 2 ? "is-own" : "is-theirs") + '">' + escapeHTML(line.text || "") + '</div>').join("") + '</div><div class="phone-chat-compose"><span>Сообщение…</span><b>➤</b></div></div>';
        } else if (dialogueLines.length) {
          const line = dialogueLines[dialogueLines.length - 1];
          overlayHost.innerHTML = '<div class="scene-subtitle"><span>' + escapeHTML(line.speaker || "Персонаж") + '</span><p>' + escapeHTML(line.text || "") + '</p></div>';
        } else {
          overlayHost.innerHTML = "";
        }
      }
      if (dialogueHost) {
        dialogueHost.innerHTML = "";
        dialogueHost.hidden = true;
      }
      const actorHost = $("scene-actors");
      if (actorHost) {
        const cast = [];
        dialogueLines.forEach(line => {
          const portrait = line.portrait || "";
          const sprite = portrait.includes("sasha") ? "assets/sprite-sasha.svg"
            : portrait.includes("irina") ? "assets/sprite-irina.svg"
            : portrait.includes("mom") ? "assets/sprite-mom.svg"
            : "assets/sprite-mark.svg";
          if (!cast.some(actor => actor.sprite === sprite)) {
            cast.push({ sprite, speaker: line.speaker || "Персонаж" });
          }
        });
        const visibleCast = isPhoneChat ? [] : cast.slice(0, 2);
        actorHost.innerHTML = visibleCast.map((actor, index) =>
          '<div class="scene-actor scene-actor--' + (visibleCast.length === 1 ? "center" : index === 0 ? "left" : "right") + (index === dialogueLines.length - 1 ? " is-speaking" : "") + '" data-expression="' + escapeHTML(scene.mood || "neutral") + '" style="--actor-index:' + index + '"><img src="' + actor.sprite + '" alt=""><span>' + escapeHTML(actor.speaker) + '</span></div>'
        ).join("");
        actorHost.dataset.cast = visibleCast.map(actor => actor.sprite).join(" ");
        actorHost.classList.toggle("has-actors", visibleCast.length > 0);
      }
      const titleNode = $("narrative-title"), textNode = $("narrative-text");
      if (titleNode) titleNode.hidden = dialogueLines.length > 0;
      if (textNode) textNode.hidden = dialogueLines.length > 0;
      choicesHost.innerHTML = (scene.choices || []).map((choice, index) =>
        '<button class="story-choice" type="button" data-story-choice="' + index + '"><strong>' + escapeHTML(choice.label) + '</strong><small>' + escapeHTML(choice.note || "Выбор Марка") + '</small></button>'
      ).join("");
      if (!scene.choices || !scene.choices.length) {
        choicesHost.innerHTML = state.completed ? '<span class="story-end-label">ИСТОРИЯ ЗАВЕРШЕНА</span>' : '<button class="continue-story-button" type="button" data-continue-story>Продолжить историю <span aria-hidden="true">→</span></button>';
      }
    } else {
      type.textContent = "ИСТОРИЯ · ДЕНЬ " + state.day;
      title.textContent = "История продолжается";
      text.textContent = state.lastResult || "Город живёт своим ритмом. Следующая сцена уже близко.";
      clock.textContent = fmtClock(state.minutes);
      const dialogueHost = $("scene-dialogue");
      if (dialogueHost) { dialogueHost.innerHTML = ""; dialogueHost.hidden = true; }
      const overlayHost = $("scene-overlay");
      if (overlayHost) overlayHost.innerHTML = "";
      const sceneHost = $("room-scene");
      if (sceneHost) { sceneHost.classList.remove("is-phone-chat", "is-character-conversation"); }
      const titleNode = $("narrative-title"), textNode = $("narrative-text");
      if (titleNode) titleNode.hidden = false;
      if (textNode) textNode.hidden = false;
      const narrativeCard = $("narrative-card");
      if (narrativeCard) narrativeCard.classList.remove("is-scene-dialogue");
      const actorHost = $("scene-actors");
      if (actorHost) { actorHost.innerHTML = ""; actorHost.dataset.cast = ""; actorHost.classList.remove("has-actors"); }
      choicesHost.innerHTML = '<button class="continue-story-button" type="button" data-continue-story>Продолжить историю <span aria-hidden="true">→</span></button>';
    }
  }

  function renderTasks() {
    const active = state.tasks.filter(task => !task.done);
    $("task-count").textContent = String(active.length);
    $("day-progress-label").textContent = (state.tasks.length - active.length) + " из " + state.tasks.length + " дел";
    $("day-progress-fill").style.width = (state.tasks.length ? (state.tasks.length - active.length) / state.tasks.length * 100 : 0) + "%";
    $("compact-task-list").innerHTML = active.slice(0, 4).map(task =>
      '<div class="compact-task"><i></i><span>' + escapeHTML(task.title) + '</span></div>'
    ).join("") || '<div class="empty-state">На сегодня нет обязательных дел. Можно выбрать что-нибудь для себя.</div>';
  }

  function scheduleForDay(day) {
    const entries = [];
    if (isWorkday(day)) {
      const completed = state.workDays.includes(day);
      const missed = state.missedWorkDays.includes(day);
      entries.push({
        time: "09:00–15:00",
        title: "Рабочая смена",
        detail: completed ? "Смена завершена" : missed ? "Сегодня не состоялась" : "Можно начать до 11:00",
        status: completed ? "done" : missed ? "missed" : "planned"
      });
    }
    const report = state.tasks.find(task => task.kind === "report");
    if (day === 2 && report) {
      entries.push({
        time: "до вечера",
        title: "Черновик отчёта",
        detail: report.done ? "Отправлен" : report.missed ? "Срок прошёл · можно согласовать новый" : "Первый вариант для Ирины",
        status: report.done ? "done" : report.missed ? "missed" : "planned"
      });
    }
    if (day === 4 && state.flags.sashaAccepted) {
      entries.push({
        time: "18:00–19:30",
        title: "Кофе с Сашей",
        detail: state.flags.metSasha ? "Встреча состоялась" : state.flags.meetingMissed ? "Не состоялась · можно договориться снова" : "Встреча по договорённости",
        status: state.flags.metSasha ? "done" : state.flags.meetingMissed ? "missed" : "planned"
      });
    }
    if (day % 7 === 0) {
      entries.push({ time: "вечером", title: "Бытовые расходы", detail: "Плановый платёж · 350 ₽", status: "planned" });
    }
    return entries;
  }

  function renderWeekSchedule() {
    return Array.from({ length: 7 }, (_, offset) => {
      const day = state.day + offset;
      const entries = scheduleForDay(day);
      const body = entries.length ? entries.map(item =>
        '<div class="week-event"><time>' + escapeHTML(item.time) + '</time><span>' + escapeHTML(item.title) + '<small>' + escapeHTML(item.detail) + '</small></span></div>'
      ).join("") : '<div class="week-event"><span>Пока нет фиксированных встреч</span></div>';
      return '<div class="week-day ' + (offset === 0 ? "is-current" : "") + '"><div class="week-day-name">' + WEEKDAYS[(day - 1) % 7] + '<small>ДЕНЬ ' + day + (offset === 0 ? " · СЕГОДНЯ" : "") + '</small></div><div class="week-day-entries">' + body + '</div></div>';
    }).join("");
  }

  function relationshipDescription(key) {
    const value = state.relationships[key] || 0;
    if (key === "sasha" && state.flags.metSasha) return "Недавно виделись";
    if (key === "irina" && state.flags.reportLate && !state.flags.reportNewDate && !state.flags.reportSplitPlan) return "Ждёт ответа по срокам";
    if (value >= 3) return "Есть тёплый контакт";
    if (value >= 1) return "На связи";
    if (value <= -2) return "Есть недосказанность";
    return "Можно написать";
  }

  function renderRelationships() {
    const people = [
      { key: "sasha", name: "Саша" },
      { key: "irina", name: "Ирина · работа" },
      { key: "family", name: "Мама" }
    ];
    $("relationship-list").innerHTML = people.map(person =>
      '<div class="relationship-entry"><strong>' + person.name + '</strong><small>' + relationshipDescription(person.key) + '</small></div>'
    ).join("");
  }

  function renderTodaySchedule() {
    const entries = scheduleForDay(state.day);
    $("today-schedule").innerHTML = entries.length ? entries.map(item =>
      '<div class="schedule-entry ' + (item.status === "done" ? "is-done" : item.status === "missed" ? "is-missed" : "") + '"><time class="schedule-time">' + escapeHTML(item.time) + '</time><div><strong>' + escapeHTML(item.title) + '</strong><small>' + escapeHTML(item.detail) + '</small></div></div>'
    ).join("") : '<div class="empty-state">На сегодня нет фиксированных встреч. День можно спланировать свободнее.</div>';
  }

  function renderTodayView() {
    const chapterNow = chapter();
    return '<div class="content-heading"><div><span class="eyebrow">ПОВСЕДНЕВНОСТЬ</span><h2>Сегодня у Марка</h2><p>День не обязан идти строго по плану.</p></div></div>' +
      '<div class="content-grid">' +
      '<div class="info-tile"><small>РАБОТА</small><strong>' + (state.workDays.includes(state.day) ? "Смена завершена" : "Смена не отмечена") + '</strong></div>' +
      '<div class="info-tile"><small>ЕДА ДОМА</small><strong>' + state.food + ' порц. в запасе</strong></div>' +
      '<div class="info-tile"><small>ТЕКУЩЕЕ ВРЕМЯ</small><strong>' + fmtClock(state.minutes) + ' · ' + timePeriod().toLowerCase() + '</strong></div>' +
      '<div class="info-tile"><small>ГЛАВА</small><strong>' + escapeHTML(chapterNow.title) + '</strong></div></div>' +
      '<div class="task-row"><span class="task-marker">↗</span><div class="task-main"><strong>Завершить день</strong><p>Когда основные дела на сегодня закончены, можно перейти к следующему утру.</p></div><button class="inline-button" type="button" data-end-day>Закончить →</button></div>' +
      '<p class="muted-copy">Невыполненные дела не исчезают. Их можно перенести и пересмотреть позже.</p>';
  }
  function renderPlanView() {
    const tasks = state.tasks.map(task => {
      const overdue = !task.done && task.dueDay < state.day;
      return '<div class="task-row ' + (task.done ? "is-done" : "") + '"><span class="task-marker">' + (task.done ? "✓" : (overdue ? "!" : "·")) + '</span><div class="task-main"><strong>' + escapeHTML(task.title) + '</strong><p>' + escapeHTML(task.detail || "Личное дело") + '</p><small class="task-meta">' + (task.done ? "ВЫПОЛНЕНО" : (overdue ? "ПЕРЕНЕСЕНО · " : "СРОК · ") + "ДЕНЬ " + task.dueDay) + ' · ' + task.minutes + ' МИН · −' + task.energyCost + ' ЭНЕРГИИ</small></div>' +
        (task.done ? '<span class="task-meta">Готово</span>' : '<button class="inline-button" type="button" data-complete-task="' + task.id + '">Сделать</button>') + '</div>';
    }).join("");
    return '<div class="content-heading"><div><span class="eyebrow">ПЛАНИРОВАНИЕ</span><h2>Неделя Марка</h2><p>Рабочие смены и договорённости рядом со списком дел.</p></div></div>' +
      '<div class="week-schedule">' + renderWeekSchedule() + '</div>' +
      '<div class="content-heading"><div><span class="eyebrow">ЗАДАЧИ И СРОКИ</span><h2>Список дел</h2><p>Выполненные и перенесённые дела остаются в истории.</p></div></div>' +
      (tasks || '<div class="empty-state">Список пока пуст.</div>') +
      '<form class="form-row" id="add-task-form"><input id="new-task-input" maxlength="64" placeholder="Добавить личное дело…" aria-label="Новое личное дело"><button type="submit" aria-label="Добавить дело">+</button></form>';
  }
  function renderPhoneView() {
    const messages = availableMessages().slice().reverse();
    if (!messages.length) return '<div class="empty-state">Пока новых сообщений нет. Иногда телефон действительно молчит.</div>';
    return '<div class="content-heading"><div><span class="eyebrow">ПЕРЕПИСКИ</span><h2>Телефон Марка</h2><p>Ответить можно не сразу — решение остаётся за Марком.</p></div></div>' +
      messages.map(message => {
        const answered = Boolean(state.answeredMessages[message.id]);
        return '<article class="message-card"><span class="message-avatar">' + escapeHTML(message.avatar) + '</span><div class="message-main"><strong>' + escapeHTML(message.sender) + ' · ' + escapeHTML(message.title) + '</strong><small class="message-meta">ДЕНЬ ' + message.day + ' · ' + message.time + '</small><p>' + escapeHTML(message.text) + '</p>' +
        (answered ? '<small class="task-meta">ОТВЕТ ОТПРАВЛЕН</small>' :
          '<div class="message-replies">' + message.replies.map((reply, index) => '<button class="reply-button" type="button" data-reply-message="' + message.id + '" data-reply-index="' + index + '">' + escapeHTML(reply.label) + '<br><small>' + escapeHTML(reply.note || "") + '</small></button>').join("") + '</div>') +
        '</div></article>';
      }).join("");
  }
  function renderJournalView() {
    return '<div class="content-heading"><div><span class="eyebrow">ПАМЯТЬ ДНЯ</span><h2>Записи Марка</h2><p>Короткие заметки о том, что происходило.</p></div></div>' +
      state.log.map(item => '<div class="log-row"><time>Д' + item.day + ' · ' + escapeHTML(item.time) + '</time><span>' + escapeHTML(item.message) + '</span></div>').join("");
  }
  function renderView() {
    const host = $("view-content");
    if (!host) return;
    const views = { today: renderTodayView, plan: renderPlanView, phone: renderPhoneView, journal: renderJournalView };
    host.innerHTML = (views[state.currentView] || views.today)();
    document.querySelectorAll(".view-tab").forEach(button => button.classList.toggle("active", button.dataset.view === state.currentView));
    const unread = availableMessages().some(message => !state.readMessages[message.id] && !state.answeredMessages[message.id]);
    $("unread-dot").hidden = !unread;
  }
  function renderSide() {
    const ch = chapter();
    $("chapter-name").textContent = ch.short.toUpperCase() + " · " + ch.title.toUpperCase();
    $("chapter-title").textContent = ch.title;
    $("chapter-description").textContent = ch.description;
    $("day-label").textContent = "ДЕНЬ " + state.day + " / 40";
    $("big-day-number").textContent = String(state.day).padStart(2, "0");
    $("date-heading").textContent = WEEKDAYS[(state.day - 1) % 7];
    $("day-period").textContent = timePeriod();
    $("day-summary").textContent = state.day <= 3 ? "Марк привыкает к началу новой недели. Впереди обычные дела и несколько сообщений." :
      state.day <= 10 ? "Работа, дом и личные планы не всегда помещаются в один день." :
      "У Марка появляются новые обстоятельства. Расписание можно пересматривать.";
    renderTodaySchedule();
    renderRelationships();
    const dayInChapter = state.day - ch.start + 1;
    const chapterLength = ch.end - ch.start + 1;
    $("chapter-dots").innerHTML = Array.from({ length: chapterLength }, (_, index) =>
      '<i class="' + (index + 1 < dayInChapter ? "done" : index + 1 === dayInChapter ? "current" : "") + '"></i>'
    ).join("");
  }
  function render() {
    state.energy = clamp(state.energy, 0, 100);
    state.money = Math.max(0, state.money);
    $("time-value").textContent = fmtClock(state.minutes);
    $("money-value").textContent = fmtMoney(state.money);
    $("energy-value").textContent = Math.round(state.energy) + "%";
    $("energy-meter").style.width = state.energy + "%";
    $("energy-meter").style.background = state.energy < 25 ? "#c98c76" : state.energy < 50 ? "#c5a36d" : "#99b99c";
    $("home-value").textContent = state.order >= 70 ? "В порядке" : state.order >= 40 ? "Есть дела" : "Нужно разобрать";
    $("scene-clock").textContent = fmtClock(state.minutes);
    $("scene-heading").textContent = WEEKDAYS[(state.day - 1) % 7] + ", " + timePeriod().toLowerCase();
    $("weather-label").textContent = ["пасмурно", "облачно", "после дождя", "тихий вечер"][(state.day + 1) % 4];
    $("location-tag").textContent = state.currentScene && state.currentScene.location ? state.currentScene.location : ambientLocation(state.day, 0);
    const sceneArt = document.querySelector ? document.querySelector(".room-art") : null;
    if (sceneArt && state.currentScene && state.currentScene.background) sceneArt.src = state.currentScene.background;
    $("room-note").textContent = state.lastResult || "Город постепенно просыпается.";
    renderNarrative();
    renderTasks();
    renderSide();
    renderView();
    if ($("interaction-panel") && activePlace) openPlace(activePlace);
    save();
  }

  document.querySelectorAll("[data-place]").forEach(button => button.addEventListener("click", () => openPlace(button.dataset.place)));
  $("interaction-close").addEventListener("click", closeInteraction);
  $("interaction-options").addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    if (button.dataset.action === "sleep") {
      if (state.currentScene) return showToast("Сначала заверши текущую сцену.");
      $("confirm-modal").hidden = false;
      return;
    }
    runAction(button.dataset.action);
  });
  $("story-choices").addEventListener("click", event => {
    const next = event.target.closest("[data-continue-story]");
    if (next) { continueStory(); return; }
    const button = event.target.closest("[data-story-choice]");
    if (button) resolveScene(Number(button.dataset.storyChoice));
  });
  $("view-content").addEventListener("click", event => {
    const viewButton = event.target.closest("[data-open-view]");
    if (viewButton) { state.currentView = viewButton.dataset.openView; render(); return; }
    const endButton = event.target.closest("[data-end-day]");
    if (endButton) { $("confirm-modal").hidden = false; return; }
    const taskButton = event.target.closest("[data-complete-task]");
    if (taskButton) { completeTask(taskButton.dataset.completeTask); return; }
    const replyButton = event.target.closest("[data-reply-message]");
    if (replyButton) { replyMessage(replyButton.dataset.replyMessage, Number(replyButton.dataset.replyIndex)); return; }
  });
  $("view-content").addEventListener("submit", event => {
    if (event.target.id !== "add-task-form") return;
    event.preventDefault();
    addCustomTask($("new-task-input").value);
  });
  document.querySelectorAll(".view-tab").forEach(button => button.addEventListener("click", () => {
    state.currentView = button.dataset.view;
    if (state.currentView === "phone") {
      availableMessages().forEach(message => { state.readMessages[message.id] = true; });
    }
    save();
    render();
  }));
  document.querySelectorAll("[data-open-view]").forEach(button => button.addEventListener("click", () => {
    state.currentView = button.dataset.openView;
    render();
  }));
  $("start-button").addEventListener("click", () => {
    state.started = true;
    $("intro-modal").hidden = true;
    save();
    render();
  });
  $("confirm-sleep").addEventListener("click", endDay);
  $("cancel-sleep").addEventListener("click", () => { $("confirm-modal").hidden = true; });
  $("reset-button").addEventListener("click", () => {
    if (!window.confirm("Начать историю заново? Сохранённый прогресс будет заменён.")) return;
    state = initialState();
    activePlace = null;
    $("intro-modal").hidden = false;
    $("confirm-modal").hidden = true;
    maybeShowMandatoryScene();
    save();
    render();
  });
  $("save-button").addEventListener("click", () => {
    save();
    showToast("Прогресс сохранён в этом браузере.");
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeInteraction();
      $("confirm-modal").hidden = true;
    }
  });

  if (window.__BALANCE_TEST__) {
    window.__BALANCE_TEST_API__ = {
      getState: () => JSON.parse(JSON.stringify(state)),
      runAction,
      resolveScene,
      continueStory,
      replyMessage,
      endDay,
      completeTask,
      addCustomTask,
      scheduleForDay,
      availableMessages,
      canUseAction
    };
  }

  maybeShowMandatoryScene();
  $("intro-modal").hidden = Boolean(state.started);
  $("confirm-modal").hidden = true;
  render();
})();