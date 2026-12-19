(() => {
  "use strict";
  const SAVE_KEY = "balance-zero-save-v1";
  const resourceMeta = [
    {key:"energy",label:"Силы",icon:"ϟ",color:"#e69a58"},
    {key:"mood",label:"Настроение",icon:"☼",color:"#d9a66e"},
    {key:"money",label:"Деньги",icon:"₽",color:"#91b69a"},
    {key:"time",label:"Время",icon:"◷",color:"#8da9c5"},
    {key:"order",label:"Порядок",icon:"⌂",color:"#9eaaa0"},
    {key:"anxiety",label:"Тревога",icon:"∿",color:"#d77a70",inverse:true}
  ];
  const initial = () => ({
    day:1,hour:8,minute:0,energy:75,mood:65,money:120,time:15,order:58,anxiety:22,location:"home",
    tasks:[
      {id:1,text:"Ответить на рабочее сообщение",done:false,dueDay:1},
      {id:2,text:"Купить продукты",done:false,dueDay:1},
      {id:3,text:"Разобрать вещи на столе",done:false,dueDay:2}
    ],
    log:[],eventCount:0,lastEventDay:0,started:false,pendingEvent:null,nextTaskId:4
  });
  let state = load();
  const $ = id => document.getElementById(id);
  function load(){
    try{
      const raw=localStorage.getItem(SAVE_KEY);
      if(raw){
        const old=JSON.parse(raw), merged={...initial(),...old};
        merged.tasks=(Array.isArray(old.tasks)?old.tasks:initial().tasks).map(t=>({...t,dueDay:t.dueDay||merged.day}));
        merged.log=Array.isArray(old.log)?old.log:[];
        merged.pendingEvent=old.pendingEvent||null;
        merged.nextTaskId=Math.max(Number(old.nextTaskId)||1,...merged.tasks.map(t=>Number(t.id)||0))+1;
        return merged;
      }
    }catch(e){console.warn("Save could not be read",e);}
    return initial();
  }
  function save(){try{localStorage.setItem(SAVE_KEY,JSON.stringify(state));}catch(e){console.warn("Save could not be written",e);}}
  function clamp(n,min=0,max=100){return Math.max(min,Math.min(max,n));}
  function clock(){return String(state.hour).padStart(2,"0")+":"+String(state.minute).padStart(2,"0");}
  function addLog(message){
    state.log.unshift({day:state.day,time:clock(),message:String(message)});
    state.log=state.log.slice(0,14);
  }
  function showToast(message){
    const el=$("toast");if(!el)return;
    el.textContent=message;el.classList.add("show");
    clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>el.classList.remove("show"),2400);
  }
  function escapeHtml(s){
    return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  }
  function setEvent(message){
    if($("event-text"))$("event-text").textContent=message;
    if($("room-event"))$("room-event").textContent=message;
    if($("event-card"))$("event-card").classList.add("event-flash");
    setTimeout(()=>{if($("event-card"))$("event-card").classList.remove("event-flash");},500);
  }
  function setScene(name,label){
    const scene=$("room-scene");if(!scene)return;
    scene.classList.remove(...Array.from(scene.classList).filter(c=>c.startsWith("scene-")||c==="scene-changing"));
    scene.classList.add("scene-"+name,"scene-changing");
    const character=$("character");if(character)character.className="character anim-"+name;
    if($("scene-action-label"))$("scene-action-label").textContent=label;
    setTimeout(()=>scene.classList.remove("scene-changing"),650);
  }
  const locationMeta={
    home:{label:"ДОМ",art:"assets/room-night.svg",mobile:"assets/room-night-mobile.svg",caption:"Твоя точка возвращения.",weather:"ДОМАШНЯЯ ОБСТАНОВКА",status:"ТЫ ДОМА"},
    work:{label:"РАБОТА",art:"assets/location-work.svg",mobile:"assets/location-work.svg",caption:"Рабочий день — только одна часть жизни.",weather:"РАБОЧЕЕ ПРОСТРАНСТВО",status:"ТЫ НА РАБОТЕ"},
    shop:{label:"МАГАЗИН",art:"assets/location-shop.svg",mobile:"assets/location-shop.svg",caption:"Покупки тоже требуют времени и сил.",weather:"СПИСОК ПОКУПОК В ГОЛОВЕ",status:"ТЫ В МАГАЗИНЕ"},
    street:{label:"УЛИЦА",art:"assets/location-street.svg",mobile:"assets/location-street.svg",caption:"Небольшой путь между делами.",weather:"ГОРОД ЖИВЁТ СВОЕЙ ЖИЗНЬЮ",status:"ТЫ НА УЛИЦЕ"}
  };
  const locationActions={
    home:["work","clean","cook","rest","scroll","tasks","shop","plan","sleep"],
    work:["work","tasks","plan","rest","scroll"],
    shop:["shop","rest","plan"],
    street:["shop","rest","scroll","plan"]
  };
  function applyLocation(name){
    const meta=locationMeta[name]||locationMeta.home;
    const scene=$("room-scene");if(!scene)return;
    scene.classList.remove("location-home","location-work","location-shop","location-street");
    scene.classList.add("location-"+(locationMeta[name]?name:"home"));
    const img=scene.querySelector(".room-art");
    const source=scene.querySelector(".room-art-picture source");
    if(img&&img.getAttribute("src")!==meta.art)img.setAttribute("src",meta.art);
    if(source&&source.getAttribute("srcset")!==meta.mobile)source.setAttribute("srcset",meta.mobile);
    if($("location-name"))$("location-name").textContent=meta.label;
    if($("scene-action-label"))$("scene-action-label").textContent=meta.label+" · "+clock();
    if($("home-status"))$("home-status").textContent=meta.status;
    if($("weather"))$("weather").textContent=meta.weather;
    document.querySelectorAll("[data-location]").forEach(button=>{
      const active=button.dataset.location===(locationMeta[name]?name:"home");
      button.setAttribute("aria-pressed",String(active));
    });
    if($("room-mood")&&name!=="home")$("room-mood").textContent=meta.caption;
  }
  function setLocation(name){
    if(!locationMeta[name])name="home";
    state.location=name;
    applyLocation(name);
    save();
  }
  function isRedZone(){return state.energy<12||state.mood<15||state.anxiety>=86;}
  function normalize(){
    state.energy=clamp(state.energy);state.mood=clamp(state.mood);state.order=clamp(state.order);
    state.anxiety=clamp(state.anxiety);state.money=Math.max(0,Math.round(state.money));
    state.time=clamp(state.time,0,15);
  }
  function applyAtmosphere(){
    const scene=$("room-scene");if(!scene)return;
    const mood=clamp(state.mood),anxiety=clamp(state.anxiety);
    scene.style.setProperty("--mood-dim",((1-mood/100)*.30+anxiety/100*.24).toFixed(3));
    scene.style.setProperty("--mood-warmth",(mood/100*.24).toFixed(3));
    scene.style.setProperty("--anxiety-shadow",(anxiety/100*.62).toFixed(3));
    scene.style.setProperty("--anxiety-noise",(anxiety/100*.12).toFixed(3));
    scene.classList.toggle("mood-low",mood<35);
    scene.classList.toggle("mood-high",mood>70);
    scene.classList.toggle("anxiety-high",anxiety>65);
    scene.classList.toggle("anxiety-critical",anxiety>85);
    scene.classList.toggle("critical-zone",isRedZone());
    scene.classList.toggle("weather-heavy",anxiety>65||mood<30);
    scene.classList.toggle("weather-clear",mood>72&&anxiety<40);
    scene.classList.toggle("clutter-high",state.order<30);
    scene.classList.toggle("clutter-mid",state.order>=30&&state.order<65);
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
    document.body.classList.toggle("critical-zone",isRedZone());
  }
  function renderResources(){
    const grid=$("resource-grid");if(!grid)return;
    grid.innerHTML=resourceMeta.map(r=>{
      const value=Math.round(state[r.key]);
      const percent=r.key==="money"?clamp(value/3):r.key==="time"?clamp(value/15*100):value;
      const suffix=r.key==="money"?" ₽":r.key==="time"?" ч":"%";
      const note=r.inverse?(value>=86?"красная зона":value>=60?"высокая нагрузка":value>=35?"напряжение":"под контролем"):r.key==="time"?"осталось сегодня":r.key==="money"?"доступно сейчас":"из 100";
      return '<div class="resource"><div class="resource-top"><span>'+r.label+'</span><span class="resource-icon">'+r.icon+'</span></div><div class="resource-value">'+value+suffix+'</div><div class="bar"><span style="width:'+percent+'%;background:'+r.color+'"></span></div><small>'+note+'</small></div>';
    }).join("");
  }
  function renderTasks(){
    const list=$("task-list");if(!list)return;
    list.innerHTML=state.tasks.map(t=>{
      const due=t.dueDay<state.day?"просрочено":t.dueDay===state.day?"сегодня":"день "+t.dueDay;
      return '<li class="'+(t.done?"done":"")+'"><input type="checkbox" data-task="'+escapeHtml(t.id)+'" '+(t.done?"checked":"")+' aria-label="Отметить дело"><span>'+escapeHtml(t.text)+' <small class="task-due">'+due+'</small></span></li>';
    }).join("");
    if($("task-count"))$("task-count").textContent=state.tasks.filter(t=>!t.done).length;
  }
  function renderLog(){
    if(!$("log-list"))return;
    $("log-list").innerHTML=state.log.map(l=>'<div class="log-entry"><time>Д'+l.day+' · '+escapeHtml(l.time)+'</time><span>'+escapeHtml(l.message)+'</span></div>').join("")||'<div class="log-entry">Пока тихо. Используй это время.</div>';
  }
  function canPerform(name){
    if(name==="sleep")return true;
    const a=actions[name];if(!a)return false;
    if(state.pendingEvent)return false;
    if(state.time*60<a.minutes||state.hour*60+state.minute+a.minutes>23*60)return false;
    if(state.energy<a.energyCost)return false;
    if(state.money<a.moneyCost)return false;
    if(name==="work"&&isRedZone())return false;
    return true;
  }
  function render(){
    normalize();renderResources();applyAtmosphere();renderTasks();renderLog();
    if($("day-number"))$("day-number").textContent="ДЕНЬ "+state.day;
    if($("weekday"))$("weekday").textContent=["ВОСКРЕСЕНЬЕ","ПОНЕДЕЛЬНИК","ВТОРНИК","СРЕДА","ЧЕТВЕРГ","ПЯТНИЦА","СУББОТА"][state.day%7];
    if($("clock"))$("clock").textContent=clock();
    if($("room-mood"))$("room-mood").textContent=isRedZone()?"Система просит снизить нагрузку. Можно сделать паузу.":state.order<25?"Кажется, комнате давно нужна уборка.":state.energy<20?"Сегодня лучше никуда не торопиться.":state.mood>75?"Кажется, сегодня неплохой день.":"Новый день. Можно не спешить.";
    if($("weather"))$("weather").textContent=state.mood>72&&state.anxiety<40?"СОЛНЕЧНЫЙ СВЕТ":state.anxiety>65||state.mood<30?"СИЛЬНЫЙ ДОЖДЬ":"ЗА ОКНОМ СВОЯ ЖИЗНЬ";
    applyLocation(state.location||"home");
    const availableActions=locationActions[state.location]||locationActions.home;
    document.querySelectorAll("[data-action]").forEach(btn=>{
      const name=btn.dataset.action;btn.hidden=!availableActions.includes(name);
      btn.disabled=!canPerform(name);
      btn.title=btn.disabled&&name!=="sleep"?"Не хватает времени, сил или денег": "";
    });
    renderEvent();
  }
  function advanceTime(minutes){
    const before=Math.floor((state.hour*60+state.minute)/60);
    const current=state.hour*60+state.minute;
    let total=Math.min(23*60,current+minutes);
    const elapsed=total-current;
    state.hour=Math.floor(total/60);state.minute=total%60;
    state.time=Math.max(0,state.time-elapsed/60);
    const hoursPassed=Math.floor(total/60)-before;
    if(hoursPassed>0)state.order=clamp(state.order-hoursPassed*1.15);
  }
  const actions={
    work:{minutes:240,energyCost:30,moneyCost:0,label:"РАБОТА",scene:"work",run(){
      state.energy-=30;state.money+=45;state.mood-=12;state.anxiety+=8;
      return "Рабочая смена завершена. +45 ₽, но силы и настроение просели.";
    }},
    clean:{minutes:150,energyCost:25,moneyCost:0,label:"УБОРКА",scene:"clean",run(){
      state.energy-=25;state.order+=35;state.mood+=8;state.anxiety-=2;
      return "Стало чище. Уборка забрала почти столько же сил, сколько работа.";
    }},
    cook:{minutes:45,energyCost:10,moneyCost:8,label:"ГОТОВКА",scene:"cook",run(){
      state.energy-=10;state.money-=8;state.mood+=10;state.anxiety-=3;
      return "Еда готова. −8 ₽, зато немного больше сил и спокойствия.";
    }},
    rest:{minutes:60,energyCost:0,moneyCost:0,label:"ОТДЫХ",scene:"rest",run(){
      state.energy+=20;state.mood+=8;state.anxiety-=7;
      return "Небольшая пауза вернула часть сил. Время всё равно прошло.";
    }},
    scroll:{minutes:45,energyCost:5,moneyCost:0,label:"В СЕТИ",scene:"scroll",run(){
      state.energy-=5;state.mood+=2;state.anxiety+=8;
      return "Лента немного отвлекла, но незаметно забрала 45 минут.";
    }},
    tasks:{minutes:50,energyCost:12,moneyCost:0,label:"ДЕЛА",scene:"tasks",run(){
      const task=state.tasks.find(t=>!t.done);
      if(!task)return "Новых дел нет. Можно не придумывать их специально.";
      task.done=true;state.anxiety-=10;state.mood+=3;
      return "Закрыто дело: «"+task.text+"». Одно дело за раз.";
    }},
    shop:{minutes:60,energyCost:5,moneyCost:20,label:"ПОКУПКИ",scene:"shop",run(){
      state.energy-=5;state.money-=20;state.mood+=4;
      const task=state.tasks.find(t=>!t.done&&/продукт/i.test(t.text));if(task)task.done=true;
      return "Куплено необходимое. −20 ₽ и час времени.";
    }},
    plan:{minutes:20,energyCost:3,moneyCost:0,label:"ПЛАНИРОВАНИЕ",scene:"tasks",run(){
      state.energy-=3;state.anxiety-=8;state.mood+=2;
      state.tasks.filter(t=>!t.done).forEach(t=>{if(t.dueDay<state.day)t.dueDay=state.day+1;});
      return "Планы приведены в порядок. Просроченные дела перенесены на завтра.";
    }}
  };
  const eventPool=[
    {id:"message",text:"Рабочее сообщение пришло уже после смены.",choices:[
      {label:"Ответить сейчас · 30 мин",effect(){advanceTime(30);state.energy-=5;state.anxiety+=7;return "Ответ отправлен. Рабочий день немного продлился.";}},
      {label:"Оставить на завтра",effect(){state.anxiety+=2;state.mood+=2;return "Сообщение подождёт до рабочего времени.";}}
    ]},
    {id:"kettle",text:"Чайник решил взять выходной.",choices:[
      {label:"Починить · 40 ₽, 1 час",effect(){if(state.money<40)return "Не хватает денег на ремонт. Решение отложено.";state.money-=40;advanceTime(60);state.mood+=3;return "Чайник снова работает. −40 ₽ и час времени.";}},
      {label:"Пока обойтись без него",effect(){state.mood-=2;state.anxiety+=3;return "Неудобно, но сегодня можно обойтись.";}}
    ]},
    {id:"good-news",text:"Пришла хорошая новость: одну задачу перенесли.",choices:[
      {label:"Воспользоваться передышкой",effect(){state.mood+=8;state.anxiety-=8;state.tasks.filter(t=>!t.done).forEach(t=>{if(t.dueDay===state.day)t.dueDay++;});return "Появилось немного пространства для манёвра.";}},
      {label:"Закрыть небольшое дело · 20 мин",effect(){advanceTime(20);state.energy-=4;state.mood+=5;state.anxiety-=4;const t=state.tasks.find(x=>!x.done);if(t)t.done=true;return "Одно небольшое дело закрыто.";}}
    ]},
    {id:"prices",text:"В магазине снова изменились цены.",choices:[
      {label:"Купить только необходимое",effect(){state.money=Math.max(0,state.money-8);state.anxiety+=2;return "Покупки сокращены до необходимого. −8 ₽.";}},
      {label:"Перенести покупку",effect(){state.anxiety+=5;state.mood-=1;return "Покупка перенесена. Нужно будет вернуться к этому позже.";}}
    ]},
    {id:"quiet",text:"Неожиданно появилось свободное окно.",choices:[
      {label:"Побыть без задач",effect(){state.energy+=8;state.mood+=5;state.anxiety-=7;return "Редкая пауза пошла на пользу.";}},
      {label:"Разобрать мелочи · 30 мин",effect(){advanceTime(30);state.energy-=6;state.order+=8;return "Несколько мелочей больше не отвлекают.";}}
    ]}
  ];
  function renderEvent(){
    const host=$("event-card");if(!host)return;
    const old=host.querySelector(".event-choices");if(old)old.remove();
    if(state.pendingEvent){
      const choices=document.createElement("div");choices.className="event-choices";
      state.pendingEvent.choices.forEach((choice,index)=>{
        const button=document.createElement("button");button.type="button";button.className="event-choice";
        button.textContent=choice.label;button.addEventListener("click",()=>chooseEvent(index));choices.appendChild(button);
      });
      host.appendChild(choices);
    }
  }
  function triggerEvent(){
    if(Math.random()>.32||state.pendingEvent)return;
    const template=eventPool[Math.floor(Math.random()*eventPool.length)];
    state.pendingEvent={id:template.id,text:template.text,choices:template.choices.map(c=>({label:c.label}))};
    state._eventIndex=eventPool.indexOf(template);
    setEvent(template.text);addLog("Событие: "+template.text);
  }
  function chooseEvent(index){
    const pending=state.pendingEvent;if(!pending)return;
    const template=eventPool.find(e=>e.id===pending.id);if(!template||!template.choices[index])return;
    const message=template.choices[index].effect();
    state.pendingEvent=null;delete state._eventIndex;normalize();
    setEvent(message);addLog(message);save();render();showToast(message);
  }
  function perform(name){
    if(name==="sleep"){endDay();return;}
    const action=actions[name];if(!action)return;
    if(state.pendingEvent){showToast("Сначала выбери, как поступить в этой ситуации.");return;}
    if(name==="work"&&isRedZone()){showToast("Работу лучше отложить. Сначала восстанови силы.");return;}
    if(state.time*60<action.minutes||state.hour*60+state.minute+action.minutes>23*60){showToast("На сегодня не хватает времени. Выбери более короткое действие.");return;}
    if(state.energy<action.energyCost){showToast("Не хватает сил на это действие. Попробуй отдохнуть.");return;}
    if(state.money<action.moneyCost){showToast("На это сейчас не хватает денег.");return;}
    const message=action.run();
    advanceTime(action.minutes);normalize();
    setScene(action.scene,clock()+" · "+action.label);
    setLocation(name==="work"?"work":name==="shop"?"shop":"home");
    if(name==="work"){
      const character=$("character"),door=$("room-door");
      if(character)character.className="character anim-exit";
      if(door)door.classList.add("open");
      if($("home-status"))$("home-status").textContent="ТЕБЯ НЕТ ДОМА";
      setTimeout(()=>{
        if(character)character.className="character anim-enter";
        if(door)door.classList.remove("open");
        setLocation("home");
        if($("scene-action-label"))$("scene-action-label").textContent="ВОЗВРАЩЕНИЕ ДОМОЙ";
        render();
      },1050);
    }
    if(name==="shop"){
      setTimeout(()=>{setLocation("home");render();},900);
    }
    addLog(message);setEvent(message);triggerEvent();
    if(isRedZone())setEvent("Красная зона: часть дел лучше отложить. Отдых и восстановление доступны.");
    save();render();
  }
  function endDay(){
    if(state.pendingEvent){showToast("Сначала заверши текущее событие.");return;}
    state.day++;state.hour=8;state.minute=0;state.time=15;
    state.energy=clamp(state.energy+35);state.mood=clamp(state.mood+5);
    state.anxiety=clamp(state.anxiety-8);state.order=clamp(state.order-8);
    state.tasks.forEach(t=>{if(!t.done&&t.dueDay<state.day){state.anxiety+=2;}});
    if(state.day%7===0){state.money=Math.max(0,state.money-30);addLog("Бытовые расходы: −30 ₽.");}
    addLog("Наступил новый день. Сон помог восстановить часть сил.");
    setEvent("День "+state.day+". Начинаем сначала — с новым опытом.");
    setLocation("home");save();render();setTimeout(()=>setScene("morning","08:00 · НОВОЕ УТРО"),850);
    showToast("Новый день начался.");
  }
  const statsPanel=$("resources-panel"),statsToggle=$("stats-toggle");
  function setStatsOpen(open){
    if(!statsPanel||!statsToggle)return;
    statsPanel.classList.toggle("stats-open",open);
    statsPanel.setAttribute("aria-hidden",String(!open));
    statsToggle.setAttribute("aria-expanded",String(open));
    document.body.classList.toggle("stats-visible",open);
    if(open){const close=$("stats-close");if(close)close.focus();}else statsToggle.focus();
  }
  if(statsToggle)statsToggle.addEventListener("click",()=>setStatsOpen(!statsPanel.classList.contains("stats-open")));
  if($("stats-close"))$("stats-close").addEventListener("click",()=>setStatsOpen(false));
  if(statsPanel)statsPanel.addEventListener("click",e=>{if(e.target===statsPanel)setStatsOpen(false);});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&statsPanel&&statsPanel.classList.contains("stats-open"))setStatsOpen(false);});
  document.querySelectorAll("[data-action]").forEach(btn=>btn.addEventListener("click",()=>perform(btn.dataset.action)));
  document.querySelectorAll("[data-location]").forEach(button=>button.addEventListener("click",()=>{
    setLocation(button.dataset.location);render();
  }));
  if($("journal-toggle"))$("journal-toggle").addEventListener("click",()=>{
    const panel=document.querySelector(".room-panel");
    const open=panel.classList.toggle("journal-open");
    $("journal-toggle").setAttribute("aria-expanded",String(open));
    if(open)$("world-journal").scrollIntoView({behavior:"smooth",block:"nearest"});
  });
  [["hotspot-work","work"],["hotspot-clean","clean"],["hotspot-cook","cook"],["hotspot-rest","rest"],["hotspot-sleep","sleep"]].forEach(([id,action])=>{
    const el=$(id);if(el)el.addEventListener("click",()=>perform(action));
  });
  if($("task-list"))$("task-list").addEventListener("change",e=>{
    if(!e.target.matches("[data-task]"))return;
    const task=state.tasks.find(t=>String(t.id)===String(e.target.dataset.task));
    if(task){task.done=e.target.checked;if(task.done){state.mood=clamp(state.mood+2);state.anxiety=clamp(state.anxiety-1);}save();render();}
  });
  if($("add-task-form"))$("add-task-form").addEventListener("submit",e=>{
    e.preventDefault();const input=$("new-task"),text=input.value.trim();if(!text)return;
    if(state.tasks.length>=16){showToast("Сначала разбери часть текущих дел.");return;}
    state.tasks.push({id:state.nextTaskId++,text,done:false,dueDay:state.day+1});
    input.value="";addLog("Добавлено дело: "+text);save();render();showToast("Дело добавлено.");
  });
  if($("start-button"))$("start-button").addEventListener("click",()=>{
    $("intro-modal").style.display="none";state.started=true;save();
  });
  if($("reset-button"))$("reset-button").addEventListener("click",()=>{
    if(confirm("Начать игру заново? Текущий прогресс будет удалён.")){
      state=initial();addLog("Новая история начинается.");save();render();$("intro-modal").style.display="grid";
    }
  });
  if(!state.started&&$("intro-modal"))$("intro-modal").style.display="grid";
  else if($("intro-modal"))$("intro-modal").style.display="none";
  if($("character"))$("character").className="character anim-idle";
  if(!state.log.length)addLog("Будильник прозвенел. Пора вставать.");
  if(state.pendingEvent&&$("event-text"))$("event-text").textContent=state.pendingEvent.text;
  save();render();
})();