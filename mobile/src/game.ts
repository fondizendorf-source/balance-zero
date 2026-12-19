export type Task = { id: number; text: string; done: boolean; dueDay: number };
export type EventChoice = { label: string };
export type PendingEvent = { id: string; text: string; choices: EventChoice[] };
export type GameState = {
  day: number; hour: number; minute: number;
  energy: number; mood: number; money: number; time: number; order: number; anxiety: number;
  tasks: Task[]; log: { day: number; time: string; message: string }[];
  pendingEvent: PendingEvent | null; nextTaskId: number;
};
export type ActionName = "eat" | "work" | "clean" | "cook" | "rest" | "scroll" | "tasks" | "shop" | "plan" | "sleep";
export type ObjectName = "kitchen" | "bed" | "desk" | "door" | "floor";

export const SAVE_KEY = "balance-zero-native-save-v1";
export const initialState = (): GameState => ({
  day: 1, hour: 8, minute: 0, energy: 75, mood: 65, money: 120, time: 15, order: 58, anxiety: 22,
  tasks: [
    { id: 1, text: "Ответить на рабочее сообщение", done: false, dueDay: 1 },
    { id: 2, text: "Купить продукты", done: false, dueDay: 1 },
    { id: 3, text: "Разобрать вещи на столе", done: false, dueDay: 2 }
  ],
  log: [{ day: 1, time: "08:00", message: "Будильник прозвенел. Пора вставать." }],
  pendingEvent: null, nextTaskId: 4
});

export const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));
export const clock = (s: GameState) => String(s.hour).padStart(2, "0") + ":" + String(s.minute).padStart(2, "0");
export const redZone = (s: GameState) => s.energy < 12 || s.mood < 15 || s.anxiety >= 86;
export const normalize = (s: GameState): GameState => ({
  ...s, energy: clamp(s.energy), mood: clamp(s.mood), order: clamp(s.order),
  anxiety: clamp(s.anxiety), money: Math.max(0, Math.round(s.money)), time: clamp(s.time, 0, 15)
});
export const logMessage = (s: GameState, message: string): GameState => ({
  ...s, log: [{ day: s.day, time: clock(s), message }, ...s.log].slice(0, 30)
});

export const actionInfo: Record<ActionName, { title: string; detail: string; minutes: number; energy: number; money: number }> = {
  eat: { title: "Перекусить", detail: "−5 ₽ · 20 минут", minutes: 20, energy: 0, money: 5 },
  work: { title: "Сходить на работу", detail: "4 часа · +45 ₽", minutes: 240, energy: 30, money: 0 },
  clean: { title: "Убраться", detail: "−25 сил · 2,5 часа", minutes: 150, energy: 25, money: 0 },
  cook: { title: "Приготовить еду", detail: "−8 ₽ · 45 минут", minutes: 45, energy: 10, money: 8 },
  rest: { title: "Передохнуть", detail: "+20 сил · 1 час", minutes: 60, energy: 0, money: 0 },
  scroll: { title: "Посидеть в телефоне", detail: "45 минут", minutes: 45, energy: 5, money: 0 },
  tasks: { title: "Разобрать одно дело", detail: "−12 сил · 50 минут", minutes: 50, energy: 12, money: 0 },
  shop: { title: "Сходить в магазин", detail: "−20 ₽ · 1 час", minutes: 60, energy: 5, money: 20 },
  plan: { title: "Спланировать день", detail: "−3 силы · 20 минут", minutes: 20, energy: 3, money: 0 },
  sleep: { title: "Лечь спать", detail: "Начать новый день", minutes: 0, energy: 0, money: 0 }
};

export const canPerform = (s: GameState, name: ActionName) => {
  if (name === "sleep") return !s.pendingEvent;
  const a = actionInfo[name];
  if (s.pendingEvent || s.time * 60 < a.minutes || s.hour * 60 + s.minute + a.minutes > 23 * 60) return false;
  if (s.energy < a.energy || s.money < a.money) return false;
  if (name === "work" && redZone(s)) return false;
  return true;
};

function advanceTime(s: GameState, minutes: number): GameState {
  const before = Math.floor((s.hour * 60 + s.minute) / 60);
  const total = Math.min(23 * 60, s.hour * 60 + s.minute + minutes);
  const elapsed = total - (s.hour * 60 + s.minute);
  const hoursPassed = Math.floor(total / 60) - before;
  return normalize({
    ...s, hour: Math.floor(total / 60), minute: total % 60,
    time: Math.max(0, s.time - elapsed / 60), order: clamp(s.order - hoursPassed * 1.15)
  });
}

const eventPool = [
  { id: "message", text: "Рабочее сообщение пришло уже после смены.", choices: [
    { label: "Ответить сейчас · 30 мин", apply: (s: GameState) => { let n=advanceTime(s,30); return { ...n, energy:n.energy-5, anxiety:n.anxiety+7 }; } },
    { label: "Оставить на завтра", apply: (s: GameState) => ({ ...s, anxiety:s.anxiety+2, mood:s.mood+2 }) }
  ]},
  { id: "kettle", text: "Чайник решил взять выходной.", choices: [
    { label: "Починить · 40 ₽, 1 час", apply: (s: GameState) => s.money<40?s:{ ...advanceTime({...s,money:s.money-40},60), mood:s.mood+3 } },
    { label: "Пока обойтись без него", apply: (s: GameState) => ({ ...s, mood:s.mood-2, anxiety:s.anxiety+3 }) }
  ]},
  { id: "good-news", text: "Пришла хорошая новость: одну задачу перенесли.", choices: [
    { label: "Воспользоваться передышкой", apply: (s: GameState) => ({ ...s, mood:s.mood+8, anxiety:s.anxiety-8, tasks:s.tasks.map(t=>!t.done&&t.dueDay===s.day?{...t,dueDay:t.dueDay+1}:t) }) },
    { label: "Закрыть небольшое дело · 20 мин", apply: (s: GameState) => { const n=advanceTime(s,20); const i=n.tasks.findIndex(t=>!t.done); return { ...n, energy:n.energy-4, mood:n.mood+5, anxiety:n.anxiety-4, tasks:n.tasks.map((t,k)=>k===i?{...t,done:true}:t) }; } }
  ]},
  { id: "prices", text: "В магазине снова изменились цены.", choices: [
    { label: "Купить только необходимое", apply: (s: GameState) => ({ ...s, money:Math.max(0,s.money-8), anxiety:s.anxiety+2 }) },
    { label: "Перенести покупку", apply: (s: GameState) => ({ ...s, anxiety:s.anxiety+5, mood:s.mood-1 }) }
  ]},
  { id: "quiet", text: "Неожиданно появилось свободное окно.", choices: [
    { label: "Побыть без задач", apply: (s: GameState) => ({ ...s, energy:s.energy+8, mood:s.mood+5, anxiety:s.anxiety-7 }) },
    { label: "Разобрать мелочи · 30 мин", apply: (s: GameState) => { const n=advanceTime(s,30); return { ...n, energy:n.energy-6, order:n.order+8 }; } }
  ]}
];

export function chooseEvent(state: GameState, index: number): { state: GameState; message: string } {
  if (!state.pendingEvent) return { state, message: "" };
  const event = eventPool.find(e => e.id === state.pendingEvent?.id);
  const choice = event?.choices[index];
  if (!choice) return { state, message: "" };
  const updated = normalize(choice.apply(state));
  const message = state.pendingEvent.id === "kettle" && index === 0 && state.money < 40
    ? "Не хватает денег на ремонт. Решение отложено."
    : "Событие разрешилось. Можно двигаться дальше.";
  return { state: logMessage({ ...updated, pendingEvent: null }, message), message };
}

export function performAction(state: GameState, name: ActionName, random = Math.random): { state: GameState; message: string; offscreen: boolean; error?: string } {
  if (name === "sleep") return { state, message: "", offscreen: false, error: "sleep" };
  if (!canPerform(state, name)) {
    const error = state.pendingEvent ? "Сначала выбери вариант события." :
      state.time * 60 < actionInfo[name].minutes || state.hour * 60 + state.minute + actionInfo[name].minutes > 23 * 60 ? "На сегодня не хватает времени." :
      state.energy < actionInfo[name].energy ? "Не хватает сил. Попробуй отдохнуть." :
      state.money < actionInfo[name].money ? "Не хватает денег." : "Сейчас это действие недоступно.";
    return { state, message: error, offscreen: false, error };
  }
  let s = { ...state, tasks: state.tasks.map(t => ({ ...t })) };
  let message = "";
  switch (name) {
    case "eat": s.money-=5; s.energy+=12; s.mood+=4; s.anxiety-=2; message="Небольшой перекус. −5 ₽, немного сил вернулось."; break;
    case "work": s.energy-=30; s.money+=45; s.mood-=12; s.anxiety+=8; message="Рабочая смена завершена. +45 ₽, но силы и настроение просели."; break;
    case "clean": s.energy-=25; s.order+=35; s.mood+=8; s.anxiety-=2; message="Стало чище. Уборка забрала почти столько же сил, сколько работа."; break;
    case "cook": s.energy-=10; s.money-=8; s.mood+=10; s.anxiety-=3; message="Еда готова. −8 ₽, зато немного больше сил и спокойствия."; break;
    case "rest": s.energy+=20; s.mood+=8; s.anxiety-=7; message="Небольшая пауза вернула часть сил. Время всё равно прошло."; break;
    case "scroll": s.energy-=5; s.mood+=2; s.anxiety+=8; message="Лента немного отвлекла, но незаметно забрала 45 минут."; break;
    case "tasks": { const task=s.tasks.find(t=>!t.done); if(task){task.done=true;s.anxiety-=10;s.mood+=3;message="Закрыто дело: «"+task.text+"». Одно дело за раз.";} else message="Новых дел нет. Можно не придумывать их специально."; break; }
    case "shop": { s.energy-=5;s.money-=20;s.mood+=4;const task=s.tasks.find(t=>!t.done&&/продукт/i.test(t.text));if(task)task.done=true;message="Куплено необходимое. −20 ₽ и час времени.";break; }
    case "plan": s.energy-=3;s.anxiety-=8;s.mood+=2;s.tasks=s.tasks.map(t=>!t.done&&t.dueDay<s.day?{...t,dueDay:s.day+1}:t);message="Планы приведены в порядок. Просроченные дела перенесены на завтра.";break;
  }
  s = advanceTime(normalize(s), actionInfo[name].minutes);
  if (random() > .68 && !s.pendingEvent) {
    const event = eventPool[Math.floor(random() * eventPool.length)];
    s.pendingEvent = { id:event.id, text:event.text, choices:event.choices.map(c=>({label:c.label})) };
    s = logMessage(s, "Событие: "+event.text);
  }
  s = logMessage(s, message);
  return { state: normalize(s), message, offscreen:name==="work"||name==="shop" };
}

export function endDay(state: GameState): GameState {
  if (state.pendingEvent) return state;
  let s: GameState = { ...state, day:state.day+1, hour:8, minute:0, time:15,
    energy:clamp(state.energy+35), mood:clamp(state.mood+5), anxiety:clamp(state.anxiety-8), order:clamp(state.order-8) };
  s.tasks=s.tasks.map(t=>!t.done&&t.dueDay<s.day?{...t}:t);
  s.tasks.forEach(t=>{if(!t.done&&t.dueDay<s.day)s.anxiety+=2;});
  if(s.day%7===0){s.money=Math.max(0,s.money-30);s=logMessage(s,"Бытовые расходы: −30 ₽.");}
  return logMessage(s,"Наступил новый день. Сон помог восстановить часть сил.");
}

export function addTask(state: GameState, text: string): GameState {
  const value=text.trim();
  if(!value||state.tasks.length>=16)return state;
  const next={...state,tasks:[...state.tasks,{id:state.nextTaskId,text:value,done:false,dueDay:state.day+1}],nextTaskId:state.nextTaskId+1};
  return logMessage(next,"Добавлено дело: "+value);
}
export function toggleTask(state: GameState,id: number,done: boolean): GameState {
  return normalize({...state,tasks:state.tasks.map(t=>t.id===id?{...t,done}:t),mood:state.mood+(done?2:0),anxiety:state.anxiety-(done?1:0)});
}
