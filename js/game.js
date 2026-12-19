(() => {
  "use strict";
  const SAVE_KEY = "balance-zero-save-v1";
  const resourceMeta = [
    {key:"energy",label:"Силы",icon:"ϟ",color:"#e69a58",unit:"из 100"},
    {key:"mood",label:"Настроение",icon:"☼",color:"#d9a66e",unit:"из 100"},
    {key:"money",label:"Деньги",icon:"₽",color:"#91b69a",unit:"рублей"},
    {key:"time",label:"Время",icon:"◷",color:"#8da9c5",unit:"часов"},
    {key:"order",label:"Порядок",icon:"⌂",color:"#9eaaa0",unit:"из 100"},
    {key:"anxiety",label:"Тревога",icon:"∿",color:"#d77a70",unit:"из 100",inverse:true}
  ];
  const initial = () => ({
    day:1, hour:8, minute:0,
    energy:75,mood:65,money:120,time:14,order:58,anxiety:22,
    tasks:[{id:1,text:"Ответить на рабочее сообщение",done:false},{id:2,text:"Купить продукты",done:false},{id:3,text:"Разобрать вещи на столе",done:false}],
    log:[], eventCount:0, lastEventDay:0, started:false
  });
  let state = load();
  const $ = id => document.getElementById(id);
  function load(){try{const raw=localStorage.getItem(SAVE_KEY);if(raw){const parsed=JSON.parse(raw);return {...initial(),...parsed};}}catch(e){console.warn("Save could not be read",e);}return initial();}
  function save(){try{localStorage.setItem(SAVE_KEY,JSON.stringify(state));}catch(e){console.warn("Save could not be written",e);}}
  function clamp(n,min=0,max=100){return Math.max(min,Math.min(max,n));}
  function addLog(message){state.log.unshift({day:state.day,time:clock(),message});state.log=state.log.slice(0,12);}
  function clock(){return String(state.hour).padStart(2,"0")+":"+String(state.minute).padStart(2,"0");}
  function showToast(message){const el=$("toast");el.textContent=message;el.classList.add("show");clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>el.classList.remove("show"),2200);}
  function setEvent(message){$("event-text").textContent=message;if($("room-event"))$("room-event").textContent=message;if($("event-card")){$("event-card").classList.add("event-flash");setTimeout(()=>$("event-card").classList.remove("event-flash"),500);}}
  function setScene(name,label){const scene=$("room-scene");if(!scene)return;scene.classList.remove(...Array.from(scene.classList).filter(c=>c.startsWith("scene-")||c==="scene-changing"));scene.classList.add("scene-"+name,"scene-changing");const character=$("character");if(character){character.className="character anim-"+name;}$("scene-action-label").textContent=label;setTimeout(()=>scene.classList.remove("scene-changing"),650);}
  function applyAtmosphere(){
    const scene=$("room-scene");
    if(!scene)return;
    const mood=clamp(state.mood), anxiety=clamp(state.anxiety);
    const coldness=1-(mood/100);
    const dim=(coldness*.30)+(anxiety/100*.24);
    const warmth=(mood/100)*.24;
    const shadow=(anxiety/100)*.62;
    scene.style.setProperty("--mood-dim",dim.toFixed(3));
    scene.style.setProperty("--mood-warmth",warmth.toFixed(3));
    scene.style.setProperty("--anxiety-shadow",shadow.toFixed(3));
    scene.style.setProperty("--anxiety-noise",(anxiety/100*.12).toFixed(3));
    scene.classList.toggle("mood-low",mood<35);
    scene.classList.toggle("mood-high",mood>70);
    scene.classList.toggle("anxiety-high",anxiety>65);
    scene.classList.toggle("anxiety-critical",anxiety>85);
    scene.classList.toggle("weather-heavy",anxiety>65 || mood<30);
    scene.classList.toggle("weather-clear",mood>72 && anxiety<40);
    scene.classList.toggle("lamp-flicker",anxiety>82);
    scene.classList.toggle("sunlight",mood>72 && anxiety<40);
    scene.classList.toggle("clutter-high",state.order<30);
    scene.classList.toggle("clutter-mid",state.order>=30 && state.order<65);
    scene.classList.toggle("clutter-low",state.order>=65);
    scene.classList.remove("time-dawn","time-day","time-evening","time-night");
    const period=state.hour<7?"night":state.hour<11?"dawn":state.hour<18?"day":state.hour<22?"evening":"night";
    scene.classList.add("time-"+period);
    const character=$("character");
    if(character){
      character.classList.toggle("state-tired",state.energy<25);
      character.classList.toggle("state-low",state.mood<30);
      character.classList.toggle("state-anxious",state.anxiety>75);
    }
  }
  function renderResources(){
    $("resource-grid").innerHTML=resourceMeta.map(r=>{
      const value=Math.round(state[r.key]);const percent=r.key==="money"?clamp(value/3):r.key==="time"?clamp(value/16*100):value;
      return '<div class="resource"><div class="resource-top"><span>'+r.label+'</span><span class="resource-icon">'+r.icon+'</span></div><div class="resource-value">'+(r.key==="money"?value+" ₽":r.key==="time"?value+" ч":value+"%")+'</div><div class="bar"><span style="width:'+percent+'%;background:'+r.color+'"></span></div><small>'+(r.inverse?(value>70?"красная зона":value>40?"напряжение":"под контролем"):r.unit)+'</small></div>';
    }).join("");
  }
  function render(){
    renderResources();
    applyAtmosphere();
    $("day-number").textContent="ДЕНЬ "+state.day;
    $("weekday").textContent=["ВОСКРЕСЕНЬЕ","ПОНЕДЕЛЬНИК","ВТОРНИК","СРЕДА","ЧЕТВЕРГ","ПЯТНИЦА","СУББОТА"][state.day%7];
    $("clock").textContent=clock();
    $("task-count").textContent=state.tasks.filter(t=>!t.done).length;
    $("task-list").innerHTML=state.tasks.map(t=>'<li class="'+(t.done?"done":"")+'"><input type="checkbox" data-task="'+t.id+'" '+(t.done?"checked":"")+'><span>'+escapeHtml(t.text)+'</span></li>').join("");
    $("log-list").innerHTML=state.log.map(l=>'<div class="log-entry"><time>'+l.time+'</time><span>'+escapeHtml(l.message)+'</span></div>').join("")||'<div class="log-entry">Пока тихо. Используй это время.</div>';
    $("room-mood").textContent=state.order<25?"Кажется, комнате давно нужна уборка.":state.energy<20?"Сегодня лучше никуда не торопиться.":state.mood>75?"Кажется, сегодня неплохой день.":"Новый день. Можно не спешить.";
    $("weather").textContent=state.mood>72&&state.anxiety<40?"СОЛНЕЧНЫЙ СВЕТ":state.anxiety>65||state.mood<30?"СИЛЬНЫЙ ДОЖДЬ":"ЗА ОКНОМ СВОЯ ЖИЗНЬ";
    document.querySelectorAll("[data-action]").forEach(btn=>btn.disabled=btn.dataset.action!=="sleep"&&(state.time<=0||state.hour>=23));
  }
  function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  function spend(minutes){const hours=minutes/60;state.minute+=minutes;state.time=Math.max(0,state.time-hours);state.order=clamp(state.order-hours*1.35);while(state.minute>=60){state.minute-=60;state.hour++;}if(state.hour>=23||state.time<=0){state.hour=Math.min(23,state.hour);state.minute=0;setEvent("День почти закончился. Пора выбрать, что оставить на завтра.");}}
  const actions={
    work(){if(state.energy<18)return "Сил почти не осталось. Сначала восстановись.";state.energy-=30;state.money+=45;return "Вернулся с работы. Дома снова тихо.";},
    clean(){if(state.energy<15)return "На уборку сейчас не хватает сил.";state.energy-=25;state.order+=42;state.mood+=2;return "Комната стала заметно чище.";},
    cook(){if(state.money<5)return "На продукты не хватает денег.";state.energy-=10;state.money-=5;state.mood+=13;state.anxiety-=5;return "Нормальная еда — маленькая победа дня.";},
    rest(){state.energy+=20;state.mood+=8;state.anxiety-=7;return "Небольшая пауза. Мир подождёт.";},
    scroll(){state.energy-=5;state.mood+=2;state.anxiety+=8;return "Пять минут в сети незаметно куда-то исчезли.";},
    tasks(){if(state.energy<8)return "Нужно немного восстановиться.";state.energy-=12;state.anxiety-=15;state.mood+=4;state.tasks=state.tasks.map(t=>({...t,done:true}));return "Разобрался с текущими делами. В голове стало тише.";},
    shop(){if(state.money<20)return "Покупки пока не вписываются в бюджет.";state.energy-=5;state.money-=20;state.mood+=7;state.tasks=state.tasks.filter(t=>t.text!=="Купить продукты");return "Купил необходимое. Минус 20 ₽.";},
    sleep(){endDay();return null;}
  };
  const eventPool=[
    {text:"Начальник прислал сообщение: «Есть минутка?»",fn:()=>{state.anxiety+=7;}},
    {text:"Чайник снова решил взять выходной.",fn:()=>{state.money-=8;state.mood-=4;}},
    {text:"Неожиданно пришла хорошая новость.",fn:()=>{state.mood+=10;state.anxiety-=6;}},
    {text:"Цены в магазине опять изменились.",fn:()=>{state.anxiety+=5;}},
    {text:"Сегодня никто ничего не попросил. Редкое явление.",fn:()=>{state.mood+=7;}},
    {text:"Компьютер установил обновление в самый неподходящий момент.",fn:()=>{state.time=Math.max(0,state.time-.5);state.anxiety+=4;}}
  ];
  function randomEvent(){if(Math.random()>.38)return;const e=eventPool[Math.floor(Math.random()*eventPool.length)];e.fn();setEvent(e.text);addLog(e.text);}
  function perform(name){const action=actions[name];if(!action)return;if(name==="sleep"){setScene("sleep",clock()+" · СОН");endDay();return;}if(state.time<=0||state.hour>=23){showToast("На сегодня время закончилось. Пора отдохнуть.");return;}const message=action();if(message&&(message.startsWith("Сил")||message.startsWith("На ")||message.startsWith("Нужно")||message.startsWith("Покупки"))){showToast(message);return;}setScene(name,clock()+" · "+({work:"РАБОТА",clean:"УБОРКА",cook:"ГОТОВКА",rest:"ОТДЫХ",scroll:"В СЕТИ",tasks:"ДЕЛА",shop:"ПОКУПКИ"}[name]||"ДЕЙСТВИЕ"));if(name==="work"){const character=$("character"),door=$("room-door");if(character)character.className="character anim-exit";if(door)door.classList.add("open");$("home-status").textContent="ТЕБЯ НЕТ ДОМА";}spend(name==="work"?240:name==="clean"?90:name==="cook"?45:name==="rest"?60:name==="scroll"?45:name==="tasks"?50:60);state.energy=clamp(state.energy);state.mood=clamp(state.mood);state.order=clamp(state.order);state.anxiety=clamp(state.anxiety);state.money=Math.max(0,state.money);addLog(message);setEvent(message);if(name!=="work")randomEvent();if(name!=="work"&&state.energy<12){state.anxiety=clamp(state.anxiety+5);setEvent("Сил почти не осталось. Не обязательно успевать всё.");}state.energy=clamp(state.energy);state.mood=clamp(state.mood);state.order=clamp(state.order);state.anxiety=clamp(state.anxiety);state.money=Math.max(0,state.money);state.time=Math.max(0,state.time);save();render();if(name==="work")setTimeout(()=>{const character=$("character"),door=$("room-door");if(character)character.className="character anim-enter";if(door)door.classList.remove("open");$("home-status").textContent="ТЫ ДОМА";$("scene-action-label").textContent="ВОЗВРАЩЕНИЕ ДОМОЙ";},1050);}
  function endDay(){state.day++;state.hour=8;state.minute=0;state.time=14;state.energy=clamp(state.energy+35);state.mood=clamp(state.mood+5);state.anxiety=clamp(state.anxiety-8);state.order=clamp(state.order-8);state.tasks=state.tasks.filter(t=>!t.done);if(state.tasks.length===0)state.tasks.push({id:Date.now(),text:"Проверить планы на новый день",done:false});if(state.day%7===0){state.money-=30;addLog("Списана еженедельная часть бытовых расходов: −30 ₽.");}addLog("Наступил новый день. Сон немного помог.");setEvent("День "+state.day+". Начинаем сначала — но уже с опытом.");save();render();setTimeout(()=>setScene("morning","08:00 · НОВОЕ УТРО"),850);showToast("Новый день начался.");}
  const statsPanel=$("resources-panel"),statsToggle=$("stats-toggle");
  function setStatsOpen(open){
    if(!statsPanel||!statsToggle)return;
    statsPanel.classList.toggle("stats-open",open);
    statsPanel.setAttribute("aria-hidden",String(!open));
    statsToggle.setAttribute("aria-expanded",String(open));
    document.body.classList.toggle("stats-visible",open);
    if(open){const close=$("stats-close");if(close)close.focus();}
    else statsToggle.focus();
  }
  if(statsToggle)statsToggle.addEventListener("click",()=>setStatsOpen(!statsPanel.classList.contains("stats-open")));
  if($("stats-close"))$("stats-close").addEventListener("click",()=>setStatsOpen(false));
  if(statsPanel)statsPanel.addEventListener("click",e=>{if(e.target===statsPanel)setStatsOpen(false);});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&statsPanel&&statsPanel.classList.contains("stats-open"))setStatsOpen(false);});
  document.querySelectorAll("[data-action]").forEach(btn=>btn.addEventListener("click",()=>perform(btn.dataset.action)));
  [["hotspot-work","work"],["hotspot-clean","clean"],["hotspot-cook","cook"],["hotspot-rest","rest"],["hotspot-sleep","sleep"]].forEach(([id,action])=>{const el=$(id);if(el)el.addEventListener("click",()=>perform(action));});
  $("task-list").addEventListener("change",e=>{if(!e.target.matches("[data-task]"))return;const task=state.tasks.find(t=>t.id===Number(e.target.dataset.task));if(task){task.done=e.target.checked;state.mood=clamp(state.mood+2);save();render();}});
  $("add-task-form").addEventListener("submit",e=>{e.preventDefault();const input=$("new-task");const text=input.value.trim();if(!text)return;if(state.tasks.length>=12){showToast("Сначала закрой несколько текущих дел.");return;}state.tasks.push({id:Date.now(),text,done:false});input.value="";addLog("Добавлено дело: "+text);save();render();showToast("Дело добавлено.");});
  $("start-button").addEventListener("click",()=>{$("intro-modal").style.display="none";state.started=true;save();});
  $("reset-button").addEventListener("click",()=>{if(confirm("Начать игру заново? Текущий прогресс будет удалён.")){state=initial();addLog("Новая история начинается.");save();render();$("intro-modal").style.display="grid";}});
  if(!state.started)$("intro-modal").style.display="grid";else $("intro-modal").style.display="none";
  if($("character"))$("character").className="character anim-idle";
  if(!state.log.length)addLog("Будильник прозвенел. Пора вставать.");
  save();render();
})();