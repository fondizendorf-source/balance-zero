import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator, Animated, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  StatusBar, StyleSheet, Text, TextInput, View
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  ActionName, GameState, ObjectName, SAVE_KEY, actionInfo, addTask, canPerform,
  chooseEvent, clock, endDay, initialState, performAction, redZone, toggleTask
} from "./src/game";

const C = {
  bg:"#101018", panel:"#1b1b29", panel2:"#242337", line:"#514760",
  text:"#f1eadf", muted:"#aaa1b7", gold:"#e9b879", green:"#91b69a",
  red:"#d77a70", blue:"#8da9c5", purple:"#9d8bb5", wall:"#343047",
  floor:"#514158", dark:"#12121d"
};
const OBJECTS: Record<ObjectName,{title:string;emoji:string;actions:ActionName[];x:number;y:number}> = {
  kitchen:{title:"КУХНЯ",emoji:"♨",actions:["eat","cook","scroll"],x:0.76,y:0.68},
  bed:{title:"КРОВАТЬ",emoji:"☾",actions:["rest","sleep"],x:0.2,y:0.73},
  desk:{title:"ТЕЛЕФОН",emoji:"▤",actions:["tasks","plan"],x:0.55,y:0.49},
  door:{title:"ЗА ДВЕРЬЮ",emoji:"↗",actions:["work","shop"],x:0.88,y:0.7},
  floor:{title:"КОМНАТА",emoji:"✦",actions:["clean"],x:0.43,y:0.83}
};
const RESOURCE = [
  ["energy","СИЛЫ","ϟ",C.gold],["mood","НАСТРОЕНИЕ","☼","#d9a66e"],
  ["money","ДЕНЬГИ","₽",C.green],["time","ВРЕМЯ","◷",C.blue],
  ["order","ПОРЯДОК","⌂","#a5b4a7"],["anxiety","ТРЕВОГА","∿",C.red]
] as const;

export default function App() {
  const [game,setGame]=useState<GameState>(initialState);
  const [ready,setReady]=useState(false);
  const [active,setActive]=useState<ObjectName|null>(null);
  const [notice,setNotice]=useState("");
  const [taskText,setTaskText]=useState("");
  const [tab,setTab]=useState<"room"|"tasks"|"history">("room");
  const [sceneLabel,setSceneLabel]=useState("МОЯ КОМНАТА");
  const [roomWidth,setRoomWidth]=useState(340);
  const walk=useRef(new Animated.ValueXY({x:0,y:0})).current;
  const noticeTimer=useRef<ReturnType<typeof setTimeout>|null>(null);

  useEffect(()=>{
    let live=true;
    AsyncStorage.getItem(SAVE_KEY).then(raw=>{
      if(!live)return;
      if(raw){try{setGame({...initialState(),...JSON.parse(raw)});}catch{setGame(initialState());}}
      setReady(true);
    }).catch(()=>setReady(true));
    return ()=>{live=false;if(noticeTimer.current)clearTimeout(noticeTimer.current);};
  },[]);
  useEffect(()=>{if(ready)AsyncStorage.setItem(SAVE_KEY,JSON.stringify(game)).catch(()=>{});},[game,ready]);

  const showNotice=(message:string)=>{setNotice(message);if(noticeTimer.current)clearTimeout(noticeTimer.current);noticeTimer.current=setTimeout(()=>setNotice(""),2600);};
  const moveCharacter=(object:ObjectName|null)=>{
    const target=object?OBJECTS[object]:null;
    const x=target?(target.x-.48)*roomWidth:0;
    const y=target?(target.y-.72)*290:0;
    Animated.spring(walk,{toValue:{x,y},useNativeDriver:true,speed:15,bounciness:3}).start();
  };
  const selectObject=(name:ObjectName)=>{const next=active===name?null:name;setActive(next);moveCharacter(next);setSceneLabel(next?OBJECTS[next].title:"МОЯ КОМНАТА");};
  const act=(name:ActionName)=>{
    if(name==="sleep"){
      if(game.pendingEvent){showNotice("Сначала выбери вариант события.");return;}
      setActive(null);setSceneLabel("НОЧЬ · СОН");
      Animated.timing(walk,{toValue:{x:(OBJECTS.bed.x-.48)*roomWidth,y:(OBJECTS.bed.y-.72)*290},duration:350,useNativeDriver:true}).start();
      setTimeout(()=>{setGame(prev=>endDay(prev));setSceneLabel("НОВЫЙ ДЕНЬ");walk.setValue({x:0,y:0});showNotice("Новый день начался. Сил стало больше.");},850);
      return;
    }
    const result=performAction(game,name);
    if(result.error){showNotice(result.message);return;}
    setGame(result.state);setActive(null);
    if(result.offscreen){
      setSceneLabel(name==="work"?"ЗА ДВЕРЬЮ · РАБОТА":"ЗА ДВЕРЬЮ · МАГАЗИН");
      Animated.timing(walk,{toValue:{x:(OBJECTS.door.x-.48)*roomWidth,y:0},duration:300,useNativeDriver:true}).start(()=>{
        setTimeout(()=>{Animated.timing(walk,{toValue:{x:0,y:0},duration:320,useNativeDriver:true}).start();setSceneLabel("МОЯ КОМНАТА");},650);
      });
    }else{
      const destination:Record<ActionName,ObjectName>={eat:"kitchen",cook:"kitchen",scroll:"kitchen",rest:"bed",sleep:"bed",tasks:"desk",plan:"desk",work:"door",shop:"door",clean:"floor"};
      moveCharacter(destination[name]);setSceneLabel(actionInfo[name].title.toUpperCase());
      setTimeout(()=>setSceneLabel("МОЯ КОМНАТА"),900);
    }
    showNotice(result.message);
  };
  const choose=(index:number)=>{const result=chooseEvent(game,index);setGame(result.state);showNotice(result.message);};
  const addNewTask=()=>{const next=addTask(game,taskText);if(next!==game){setGame(next);setTaskText("");showNotice("Дело добавлено.");}};
  const resources=useMemo(()=>RESOURCE.map(([key,label,icon,color])=>{
    const value=(game as any)[key] as number;
    const percent=key==="money"?Math.min(100,value/3):key==="time"?value/15*100:value;
    const suffix=key==="money"?" ₽":key==="time"?" ч":"";
    const note=key==="anxiety"?(value>=86?"высокая нагрузка":value>=60?"напряжение":"под контролем"):key==="time"?"сегодня осталось":key==="money"?"доступно":"из 100";
    return {key,label,icon,color,value,percent,suffix,note};
  }),[game]);
  if(!ready)return <View style={styles.loading}><ActivityIndicator color={C.gold} size="large"/><Text style={styles.loadingText}>ЗАГРУЖАЕМ СОХРАНЕНИЕ…</Text></View>;

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS==="ios"?"padding":undefined}>
      <StatusBar barStyle="light-content"/>
      <ScrollView contentContainerStyle={[styles.content,Platform.OS==="android"&&{paddingTop:(StatusBar.currentHeight??24)+12,paddingBottom:48}]} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={styles.brand}><View style={styles.logo}><Text style={styles.logoText}>0%</Text></View><View><Text style={styles.brandTitle}>БАЛАНС</Text><Text style={styles.brandSub}>СИМУЛЯТОР ОБЫЧНОЙ ЖИЗНИ</Text></View></View>
          <View style={styles.dayBadge}><Text style={styles.dayText}>ДЕНЬ {game.day}</Text><Text style={styles.clock}>{clock(game)}</Text></View>
        </View>

        <View style={styles.resourceGrid}>
          {resources.map(r=><View key={r.key} style={styles.resourceCard}>
            <View style={styles.resourceHead}><Text style={styles.resourceLabel}>{r.label}</Text><Text style={[styles.resourceIcon,{color:r.color}]}>{r.icon}</Text></View>
            <Text style={styles.resourceValue}>{r.value}{r.suffix}</Text>
            <View style={styles.bar}><View style={[styles.barFill,{width:(Math.max(0,Math.min(100,r.percent))+"%") as any,backgroundColor:r.color}]}/></View>
            <Text style={styles.resourceNote}>{r.note}</Text>
          </View>)}
        </View>

        <View style={styles.sceneCard}>
          <View style={styles.sceneTop}><Text style={styles.sceneTitle}>{sceneLabel}</Text><Text style={styles.sceneTime}>{clock(game)}</Text></View>
          <View style={styles.room} onLayout={e=>setRoomWidth(e.nativeEvent.layout.width)}>
            <View style={styles.wall}/>
            <View style={styles.window}><View style={styles.windowSky}/><View style={styles.windowCrossV}/><View style={styles.windowCrossH}/></View>
            <View style={styles.shelf}><View/><View/><View/></View>
            <View style={styles.deskArt}><View style={styles.monitor}/><View style={styles.mug}/></View>
            <View style={styles.bedArt}><View style={styles.pillow}/><View style={styles.blanket}/></View>
            <View style={styles.kitchenArt}><View style={styles.stove}><View/><View/></View><View style={styles.cupboard}/><View style={styles.fridge}/></View>
            <View style={styles.doorArt}><View style={styles.handle}/></View>
            <View style={styles.floor}/>
            {(["kitchen","bed","desk","door","floor"] as ObjectName[]).map(name=><Pressable key={name} onPress={()=>selectObject(name)} style={[styles.objectHotspot,OBJECTS[name].x<.3?{left:"2%"}:OBJECTS[name].x>.8?{right:"2%"}:{left:(OBJECTS[name].x*100-12)+"%"},OBJECTS[name].y<.6?{top:"48%"}:{bottom:name==="floor"?"5%":"13%"},active===name&&styles.objectSelected]}><Text style={styles.objectHotspotText}>{OBJECTS[name].emoji} {name==="kitchen"?"КУХНЯ":name==="bed"?"КРОВАТЬ":name==="desk"?"ТЕЛЕФОН":name==="door"?"ДВЕРЬ":"УБОРКА"}</Text></Pressable>)}
            <Animated.View style={[styles.character,{transform:[{translateX:walk.x},{translateY:walk.y}]}]}>
              <View style={styles.charHead}/><View style={styles.charBody}/><View style={styles.charLegs}><View/><View/></View>
            </Animated.View>
            <View style={[styles.roomMood,{borderColor:redZone(game)?C.red:C.line}]}><Text style={styles.roomMoodText}>{redZone(game)?"СИСТЕМА ПРОСИТ СНИЗИТЬ НАГРУЗКУ":game.order<25?"КОМНАТЕ НУЖНА УБОРКА":game.energy<20?"ПОРА ПЕРЕДОХНУТЬ":"МОЖНО НЕ СПЕШИТЬ"}</Text></View>
          </View>
          <Text style={styles.sceneHint}>Нажми на предмет в комнате, чтобы выбрать действие.</Text>
        </View>

        {active&&<View style={styles.actionPanel}>
          <View style={styles.actionHeader}><Text style={styles.actionTitle}>{OBJECTS[active].emoji} {OBJECTS[active].title}</Text><Pressable onPress={()=>{setActive(null);moveCharacter(null);setSceneLabel("МОЯ КОМНАТА");}}><Text style={styles.close}>×</Text></Pressable></View>
          {OBJECTS[active].actions.map(name=><Pressable key={name} disabled={!canPerform(game,name)} onPress={()=>act(name)} style={[styles.actionButton,!canPerform(game,name)&&styles.actionDisabled]}>
            <View style={styles.actionCopy}><Text style={styles.actionName}>{actionInfo[name].title}</Text><Text style={styles.actionDetail}>{actionInfo[name].detail}</Text></View><Text style={styles.actionArrow}>›</Text>
          </Pressable>)}
        </View>}

        {game.pendingEvent&&<View style={styles.eventCard}><Text style={styles.eventEyebrow}>СЛУЧАЙНОЕ СОБЫТИЕ</Text><Text style={styles.eventText}>{game.pendingEvent.text}</Text>{game.pendingEvent.choices.map((choice,i)=><Pressable key={i} style={styles.eventChoice} onPress={()=>choose(i)}><Text style={styles.eventChoiceText}>{choice.label}</Text></Pressable>)}</View>}

        <View style={styles.tabs}>
          {(["room","tasks","history"] as const).map(item=><Pressable key={item} onPress={()=>setTab(item)} style={[styles.tab,tab===item&&styles.tabActive]}><Text style={[styles.tabText,tab===item&&styles.tabTextActive]}>{item==="room"?"КОМНАТА":item==="tasks"?"ДЕЛА":"ХРОНИКА"}</Text></Pressable>)}
        </View>
        {tab==="tasks"&&<View style={styles.listCard}>
          <Text style={styles.sectionTitle}>МОИ ДЕЛА · {game.tasks.filter(t=>!t.done).length}</Text>
          {game.tasks.map(task=><Pressable key={task.id} onPress={()=>setGame(prev=>toggleTask(prev,task.id,!task.done))} style={styles.taskRow}>
            <View style={[styles.checkbox,task.done&&styles.checkboxDone]}>{task.done&&<Text style={styles.checkmark}>✓</Text>}</View>
            <View style={{flex:1}}><Text style={[styles.taskText,task.done&&styles.taskDone]}>{task.text}</Text><Text style={styles.taskDue}>{task.dueDay<game.day?"ПРОСРОЧЕНО":task.dueDay===game.day?"СЕГОДНЯ":"ДЕНЬ "+task.dueDay}</Text></View>
          </Pressable>)}
          <View style={styles.addTaskRow}><TextInput value={taskText} onChangeText={setTaskText} placeholder="Новое дело…" placeholderTextColor={C.muted} style={styles.taskInput} maxLength={90}/><Pressable onPress={addNewTask} style={styles.addButton}><Text style={styles.addButtonText}>+</Text></Pressable></View>
        </View>}
        {tab==="history"&&<View style={styles.listCard}><Text style={styles.sectionTitle}>ХРОНИКА</Text>{game.log.map((item,i)=><View key={i} style={styles.logRow}><Text style={styles.logTime}>Д{item.day} · {item.time}</Text><Text style={styles.logText}>{item.message}</Text></View>)}</View>}
        {notice!==""&&<View style={styles.notice}><Text style={styles.noticeText}>{notice}</Text></View>}
        <Pressable onPress={()=>{setGame(initialState());setActive(null);showNotice("Началась новая история.");}} style={styles.reset}><Text style={styles.resetText}>НАЧАТЬ ЗАНОВО</Text></Pressable>
        <Text style={styles.footer}>СОХРАНЕНИЕ ХРАНИТСЯ НА ЭТОМ УСТРОЙСТВЕ</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles=StyleSheet.create({
 root:{flex:1,backgroundColor:C.bg},
 content:{paddingHorizontal:14,paddingTop:12,paddingBottom:34,gap:12,maxWidth:620,width:"100%",alignSelf:"center"},
 loading:{flex:1,backgroundColor:C.bg,alignItems:"center",justifyContent:"center",gap:14},
 loadingText:{color:C.muted,fontSize:10,letterSpacing:2},
 header:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingBottom:2},
 brand:{flexDirection:"row",alignItems:"center",gap:10},
 logo:{width:42,height:42,borderWidth:2,borderColor:C.gold,backgroundColor:C.panel2,alignItems:"center",justifyContent:"center"},
 logoText:{color:C.gold,fontWeight:"900",fontSize:13},
 brandTitle:{color:C.text,fontSize:18,fontWeight:"900",letterSpacing:2},
 brandSub:{color:C.muted,fontSize:8,letterSpacing:1,marginTop:2},
 dayBadge:{borderWidth:1,borderColor:C.line,backgroundColor:C.panel,paddingVertical:7,paddingHorizontal:11,alignItems:"flex-end"},
 dayText:{color:C.gold,fontSize:9,fontWeight:"800",letterSpacing:1},
 clock:{color:C.text,fontSize:17,fontWeight:"900",fontVariant:["tabular-nums"]},
 resourceGrid:{flexDirection:"row",flexWrap:"wrap",gap:7},
 resourceCard:{width:"31.7%",flexGrow:1,minWidth:95,backgroundColor:C.panel,borderWidth:1,borderColor:C.line,padding:9,minHeight:83},
 resourceHead:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},
 resourceLabel:{color:C.muted,fontSize:8,fontWeight:"800",letterSpacing:.7},
 resourceIcon:{fontSize:13},
 resourceValue:{color:C.text,fontSize:17,fontWeight:"900",marginTop:3},
 bar:{height:4,backgroundColor:C.dark,marginTop:5,overflow:"hidden"},
 barFill:{height:4},
 resourceNote:{color:C.muted,fontSize:7,marginTop:4},
 sceneCard:{backgroundColor:C.panel,borderWidth:1,borderColor:C.line,padding:8,gap:8},
 sceneTop:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},
 sceneTitle:{color:C.gold,fontSize:10,fontWeight:"900",letterSpacing:1.2},
 sceneTime:{color:C.text,fontSize:11,fontWeight:"800"},
 room:{height:290,backgroundColor:C.wall,borderWidth:2,borderColor:"#74617d",overflow:"hidden",position:"relative"},
 wall:{...StyleSheet.absoluteFill,backgroundColor:C.wall},
 window:{position:"absolute",left:"7%",top:"9%",width:"25%",height:"29%",backgroundColor:"#18273d",borderWidth:5,borderColor:"#8b7b83"},
 windowSky:{...StyleSheet.absoluteFill,backgroundColor:"#53677c"},
 windowCrossV:{position:"absolute",left:"48%",top:0,bottom:0,width:4,backgroundColor:"#c2a98a"},
 windowCrossH:{position:"absolute",top:"48%",left:0,right:0,height:4,backgroundColor:"#c2a98a"},
 shelf:{position:"absolute",right:"8%",top:"10%",width:"34%",height:12,backgroundColor:"#9b7055",flexDirection:"row",justifyContent:"space-around",borderWidth:2,borderColor:"#503c3c"},
 deskArt:{position:"absolute",right:"12%",top:"42%",width:"36%",height:10,backgroundColor:"#a16f4c",borderWidth:2,borderColor:"#49352f"},
 monitor:{position:"absolute",bottom:9,left:"24%",width:38,height:25,backgroundColor:"#1b2635",borderWidth:3,borderColor:"#8b8b91"},
 mug:{position:"absolute",bottom:10,right:10,width:12,height:13,backgroundColor:"#d8c6a5",borderWidth:2,borderColor:"#49352f"},
 bedArt:{position:"absolute",left:"5%",bottom:"18%",width:"38%",height:54,backgroundColor:"#67536d",borderWidth:4,borderColor:"#a58a8b"},
 pillow:{position:"absolute",top:4,left:5,width:30,height:17,backgroundColor:"#d4c6b3"},
 blanket:{position:"absolute",left:38,right:3,bottom:3,height:35,backgroundColor:"#8c667b"},
 kitchenArt:{position:"absolute",right:"4%",bottom:"16%",width:"43%",height:55,backgroundColor:"#78523f",borderWidth:4,borderColor:"#b18b67"},
 stove:{position:"absolute",top:-18,left:3,width:55,height:16,backgroundColor:"#32374a",borderWidth:2,borderColor:"#a7866b",flexDirection:"row",justifyContent:"space-around",alignItems:"center"},
 fridge:{position:"absolute",right:-2,bottom:0,width:25,height:65,backgroundColor:"#91a3a2",borderWidth:3,borderColor:"#53616b"},
 cupboard:{position:"absolute",left:"42%",top:0,bottom:0,width:3,backgroundColor:"#b18b67"},
 floor:{position:"absolute",bottom:0,left:0,right:0,height:"17%",backgroundColor:C.floor,borderTopWidth:4,borderColor:"#8a6c76"},
 doorArt:{position:"absolute",right:"2%",top:"28%",width:"14%",height:"49%",backgroundColor:"#674c45",borderWidth:4,borderColor:"#b08a68"},
 handle:{position:"absolute",right:5,top:"50%",width:5,height:5,backgroundColor:C.gold},
 objectHotspot:{position:"absolute",zIndex:4,backgroundColor:"#191827ef",borderWidth:2,borderColor:"#8d7a9d",paddingHorizontal:6,paddingVertical:6,maxWidth:"39%"},
 objectSelected:{borderColor:C.gold,backgroundColor:"#373047"},
 objectHotspotText:{color:C.text,fontSize:8,fontWeight:"900",letterSpacing:.3},
 character:{position:"absolute",zIndex:5,left:"48%",top:"69%",width:25,height:53,alignItems:"center"},
 charHead:{width:17,height:17,backgroundColor:"#d8a57e",borderWidth:3,borderColor:"#43313b"},
 charBody:{width:23,height:22,backgroundColor:"#55778a",borderWidth:2,borderColor:"#293442"},
 charLegs:{flexDirection:"row",gap:4},
 roomMood:{position:"absolute",left:8,right:8,bottom:8,backgroundColor:"#151522dd",borderWidth:1,padding:7},
 roomMoodText:{color:C.text,fontSize:8,fontWeight:"800",letterSpacing:.6,textAlign:"center"},
 sceneHint:{color:C.muted,fontSize:9,textAlign:"center"},
 actionPanel:{backgroundColor:C.panel,borderWidth:1,borderColor:C.line,padding:10,gap:7},
 actionHeader:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingBottom:2},
 actionTitle:{color:C.gold,fontSize:11,fontWeight:"900",letterSpacing:1},
 close:{color:C.text,fontSize:25,paddingHorizontal:5,lineHeight:26},
 actionButton:{minHeight:50,backgroundColor:C.panel2,borderWidth:1,borderColor:C.line,paddingHorizontal:12,paddingVertical:7,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
 actionDisabled:{opacity:.38},
 actionCopy:{gap:3},
 actionName:{color:C.text,fontSize:12,fontWeight:"800"},
 actionDetail:{color:C.muted,fontSize:9},
 actionArrow:{color:C.gold,fontSize:24},
 eventCard:{backgroundColor:"#30252c",borderWidth:1,borderColor:C.red,padding:12,gap:8},
 eventEyebrow:{color:C.gold,fontSize:9,fontWeight:"900",letterSpacing:1.2},
 eventText:{color:C.text,fontSize:13,fontWeight:"700"},
 eventChoice:{backgroundColor:C.panel2,borderWidth:1,borderColor:C.line,padding:10},
 eventChoiceText:{color:C.text,fontSize:10,fontWeight:"700"},
 tabs:{flexDirection:"row",gap:6},
 tab:{flex:1,backgroundColor:C.panel,borderWidth:1,borderColor:C.line,padding:11,alignItems:"center"},
 tabActive:{borderColor:C.gold,backgroundColor:C.panel2},
 tabText:{color:C.muted,fontSize:9,fontWeight:"900",letterSpacing:.8},
 tabTextActive:{color:C.gold},
 listCard:{backgroundColor:C.panel,borderWidth:1,borderColor:C.line,padding:12,gap:10},
 sectionTitle:{color:C.gold,fontSize:10,fontWeight:"900",letterSpacing:1.2,marginBottom:2},
 taskRow:{flexDirection:"row",alignItems:"center",gap:10,paddingVertical:8,borderBottomWidth:1,borderBottomColor:"#383447"},
 checkbox:{width:20,height:20,borderWidth:1,borderColor:C.muted,alignItems:"center",justifyContent:"center"},
 checkboxDone:{backgroundColor:C.green,borderColor:C.green},
 checkmark:{color:C.dark,fontWeight:"900"},
 taskText:{color:C.text,fontSize:11,fontWeight:"700"},
 taskDone:{color:C.muted,textDecorationLine:"line-through"},
 taskDue:{color:C.muted,fontSize:8,marginTop:3},
 addTaskRow:{flexDirection:"row",gap:7,marginTop:5},
 taskInput:{flex:1,minHeight:42,backgroundColor:C.dark,borderWidth:1,borderColor:C.line,paddingHorizontal:10,color:C.text,fontSize:11},
 addButton:{width:44,backgroundColor:C.gold,alignItems:"center",justifyContent:"center"},
 addButtonText:{color:C.dark,fontSize:24,fontWeight:"900"},
 logRow:{borderBottomWidth:1,borderBottomColor:"#383447",paddingVertical:7,gap:3},
 logTime:{color:C.gold,fontSize:8,fontWeight:"800"},
 logText:{color:C.text,fontSize:10,lineHeight:15},
 notice:{backgroundColor:"#302a38",borderWidth:1,borderColor:C.gold,padding:11},
 noticeText:{color:C.text,fontSize:10,fontWeight:"700",textAlign:"center"},
 reset:{alignSelf:"center",padding:10},
 resetText:{color:C.muted,fontSize:8,fontWeight:"800",letterSpacing:1.5},
 footer:{color:"#716b7c",fontSize:8,textAlign:"center",letterSpacing:1}
});
