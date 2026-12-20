/* Proposals live outside Store and only enter the undo stack on approval. */
(function(){
  let url,board,serial=0,previous,contents,revision,pending;
  const tr=(en,ru)=>I18n.ru()?ru:en;
  const active=()=>!!url && Tabs.activeId===board;
  const limit=n=>Number.isFinite(n)&&Math.abs(n)<=Render.WORLD_LIMIT;
  const names={
    sticky:['Sticky','Стикер'],text:['Text','Текст'],line:['Line','Линия'],
    arrow:['Arrow','Стрелка'],move:['Move','Переместить']
  };
  function status(){
    document.getElementById('aiStatus')?.remove();
    if(!active())return;
    const bar=document.createElement('div');bar.id='aiStatus';
    function button(id,text,action,primary=false){
      const b=document.createElement('button');b.id=id;b.className='btn '+(primary?'primary':'ghost');
      b.textContent=text;b.onclick=action;bar.append(b);
    }
    const p=pending;
    if(p){
      bar.className='pending'+(p.canvas?' previewing':'');
      const heading=document.createElement('strong');
      heading.textContent=(p.canvas?tr('Preview','Предпросмотр'):tr('AI proposes changes','ИИ предлагает правки'))+' · '+p.changes.length;
      bar.append(heading);
      if(!p.canvas){
        const list=document.createElement('div');list.className='ai-list';
        for(const [i,c] of p.changes.entries()){
          const o=p.objects[i],row=document.createElement('div');
          const dot=document.createElement('i');
          dot.style.background=Store.resolveColor(o.stroke||o.fill||o.color||'pal:0');
          const desc=document.createElement('span');
          const xy=(x,y)=>'('+Math.round(x)+', '+Math.round(y)+')';
          const origin=c.type==='move'?Store.doc.objects[c.id]:null;
          const detail=c.type==='move'?(origin?.text||origin?.title||c.id):c.text;
          desc.textContent=tr(...names[c.type])+'  '+(o.x1!=null?xy(o.x1+p.dx,o.y1+p.dy)+' → '+xy(o.x2+p.dx,o.y2+p.dy):xy(o.x+p.dx,o.y+p.dy))+(detail?'  «'+detail+'»':'');
          row.append(dot,desc);list.append(row);
        }
        bar.append(list);
      }else{
        const hint=document.createElement('span');hint.id='aiHint';bar.append(hint);
        button('aiFind',tr('Find space','Найти место'),()=>relocate(p));
        button('aiFocus',tr('Show','Показать'),()=>focus(p));
      }
      button('aiPreview',p.canvas?tr('List','Список'):tr('Preview','Предпросмотр'),()=>toggle(p));
      button('aiAccept',tr('Apply','Принять'),()=>{
        if(!U.rectsIntersect(positioned(p),Render.viewRect(0))){
          if(p.canvas)focus(p);else toggle(p);
          Chrome.toast(tr('Check the position before applying','Проверьте положение перед применением'));
          return;
        }
        p.finish(true);
      },true);
      button('aiDecline',tr('Reject','Отклонить'),()=>p.finish(false));
    }else button('aiOpen',tr('MCP enabled','MCP включён'),()=>Workspace.open('ai'));
    button('aiStop',tr('Disconnect','Отключить'),disconnect);
    document.body.append(bar);
  }
  function disconnect(){
    serial++;
    if(url)window.desktop.aiSession(false);
    url=null;board=null;previous=null;contents=null;pending?.finish(false);status();
  }
  function panel(el) {
    el.innerHTML='<h3>'+tr('Connect a local MCP client','Подключение через MCP')+'</h3><p>'+
      tr('Share the camera, viewport and all objects on visible layers. Images are described by their size only. Your AI client may send the contents to its provider. Each edit needs your approval.',
         'Клиент получит координаты камеры, область просмотра и объекты всех видимых слоёв, в том числе за экраном. Для изображений передаются только размеры и положение. Клиент может отправлять данные своему провайдеру. Каждая правка требует вашего подтверждения.')+'</p>'+
      '<p>'+tr('The private URL works on this computer until you disconnect, switch boards or quit.','Ссылка действует на этом компьютере до отключения, смены доски или выхода. Не передавайте её посторонним.')+'</p>';
    const b=document.createElement('button');b.id='toggleAi';b.className='btn primary';
    if(active()){
      const line=document.createElement('div');line.className='ws-line';
      const input=document.createElement('input');input.className='ws-input';input.readOnly=true;input.value=url;input.onclick=()=>input.select();
      const copy=document.createElement('button');copy.className='btn ghost';copy.textContent=tr('Copy URL','Скопировать');
      copy.onclick=async()=>{input.select();try{await navigator.clipboard.writeText(url);copy.textContent=tr('Copied','Скопировано');}catch{input.focus();input.select();}};
      const help=document.createElement('p');help.textContent=tr('Add this URL to your client as a Streamable HTTP server.','Добавьте адрес в клиент как сервер Streamable HTTP.');
      line.append(input,copy);el.append(help,line);
    }
    b.textContent=active()?tr('Disconnect','Отключить'):tr('Share this board','Открыть доступ к доске');
    b.onclick=async()=>{
      if(active()){disconnect();panel(el);return;}
      b.disabled=true;
      const token=++serial;
      try{
        const address=await window.desktop.aiSession(true);
        if(token!==serial){if(address)window.desktop.aiSession(false);return;}
        if(!address)throw Error();
        url=address;board=Tabs.activeId;status();panel(el);
      }catch{b.disabled=false;Chrome.toast(tr('Connection unavailable','Сервер недоступен'));}
    };
    el.append(b);
  }
  function snapshot(){
    const visible=BoardExport.items();
    const ids=new Set(visible.map(o=>o.id));
    const items=visible.filter(o=>o.type!=='connector'||(ids.has(o.from)&&ids.has(o.to))).map(o=>{
      const common={id:o.id,type:o.type,layerId:o.layerId,bounds:Store.bbox(o),selected:Store.sel.has(o.id),locked:Store.isLocked(o),group:o.group};
      if(o.type==='image')return common;
      return {...common,shape:o.shape,text:o.text,title:o.title,subtitle:o.sub,
        size:o.size,runs:o.runs,width:o.width,opacity:o.opacity,kind:o.kind,fill:o.fill,
        points:o.type==='stroke'?o.points:undefined,x1:o.x1,y1:o.y1,x2:o.x2,y2:o.y2,from:o.from,to:o.to,
        color:o.color||o.stroke||o.ink,bold:o.bold,italic:o.italic,align:o.align};
    });
    const layers=Store.doc.layers.filter(l=>l.visible).map(l=>({id:l.id,locked:l.locked}));
    const data={theme:Theme.name,title:Store.doc.title,activeLayer:layers.find(l=>l.id===Store.doc.activeLayer)?.id,layers,items};
    contents=JSON.stringify(data);
    const frame=Placement.view();
    const key=contents+JSON.stringify(frame);
    if(previous!==key){previous=key;revision=crypto.randomUUID();}
    return {...data,...frame,palette:Theme.T.palette,revision};
  }
  function plan(args){
    const {changes,placement='absolute',group=placement==='near_camera'}=args;
    if(!Array.isArray(changes)||!changes.length||changes.length>96)throw Error('Provide 1 to 96 changes');
    if(!['absolute','near_camera'].includes(placement)||typeof group!=='boolean')throw Error('Invalid placement or grouping');
    const editable=l=>l.visible&&!l.locked;
    const layer=Store.doc.layers.find(l=>l.id===Store.doc.activeLayer && editable(l))||Store.doc.layers.find(editable);
    if(!layer)throw Error('No editable layer');
    const moved=new Set(),groupId=group&&changes.length>1?U.uid('g'):null;
    const objects=changes.map(c=>{
      if(!c||!limit(c.x)||!limit(c.y))throw Error('Invalid position');
      const {x,y}=c;
      const path=c.type==='line'||c.type==='arrow';
      const allowed=['type','x','y',...(c.type==='move'?['id']:['color','opacity',...(path?['x2','y2','width']:['text','size']),...(c.type==='sticky'?['fill']:[])])];
      if(Object.keys(c).some(k=>!allowed.includes(k)))throw Error('Unsupported attribute for '+c.type);
      if(c.type==='move'){
        if(group||placement!=='absolute')throw Error('Use absolute coordinates without grouping for moves');
        if(typeof c.id!=='string'||!Object.hasOwn(Store.doc.objects,c.id))throw Error('Unknown object');
        const original=Store.doc.objects[c.id];
        if(!['text','sticky','image','card','shape'].includes(original.type)||!Number.isFinite(original.x)||Store.isLocked(original)||original.group||moved.has(c.id))throw Error('Cannot move that object');
        moved.add(c.id);
        return {...original,x,y};
      }
      for(const field of ['color','fill']){
        if(field in c && (typeof c[field]!=='string'||!/^#[0-9a-f]{6}$/i.test(c[field])))throw Error('Expected #RRGGBB');
      }
      for(const [key,min,max] of [['opacity',1,100],['size',8,200],['width',.5,120]]){
        if(key in c&&(!Number.isFinite(c[key])||c[key]<min||c[key]>max)) throw Error('Invalid '+key);
      }
      const o={id:U.uid('a'),layerId:layer.id,opacity:c.opacity??100};
      if(groupId)o.group=groupId;
      if(path){
        if(!limit(c.x2)||!limit(c.y2))throw Error('Invalid line endpoint');
        return {...o,type:'shape',shape:c.type,x1:x,y1:y,x2:c.x2,y2:c.y2,stroke:c.color||'pal:1',width:c.width??4};
      }
      if(!['sticky','text'].includes(c.type)||typeof c.text!=='string'||!c.text.trim()||c.text.length>2000)throw Error('Invalid board object');
      const data={...o,type:c.type,x,y,text:c.text};
      if(c.type==='sticky'){
        const fill=c.fill||'#F2D27A';
        Object.assign(data,{w:200,h:180,fill,ink:U.luminance(fill)>.55?'#1B1B19':'#FFFFFF'});
        if(c.color)data.color=c.color;
        if(c.size)data.size=c.size;
      }else Object.assign(data,{size:c.size??26,width:null,color:c.color||'pal:0'});
      Typography.fit(data);return data;
    });
    return {objects,moved,box:Placement.bounds(objects)};
  }
  function positioned(p){
    return {...p.box,x:p.box.x+p.dx,y:p.box.y+p.dy};
  }
  function place(p,x,y){
    const L=Render.WORLD_LIMIT;
    p.dx=U.clamp(x,-L,L-p.box.w)-p.box.x;
    p.dy=U.clamp(y,-L,L-p.box.h)-p.box.y;
    Render.request();
  }
  function relocate(p){
    const rect=Placement.find(p.box.w,p.box.h,p.items,Placement.view(),p.moved);
    if(!rect){
      Chrome.toast(tr('No room here. Zoom out and try again.','Места нет. Уменьшите масштаб и попробуйте ещё раз.'));
      return;
    }
    place(p,rect.x,rect.y);
  }
  function focus(p){
    const b=positioned(p),{usableArea:a,camera:c}=Placement.view();
    const z=Math.min(c.zoom,c.zoom*a.w/b.w*.92,c.zoom*a.h/b.h*.92);
    const x=b.x+b.w/2-(a.x+a.w/2-c.x)*c.zoom/z;
    const y=b.y+b.h/2-(a.y+a.h/2-c.y)*c.zoom/z;
    Render.stopAnim();
    Object.assign(Store.doc.camera,Render.clampCam({x,y,zoom:z}));
    Chrome.sync();App.updateStatus();Render.request();
  }
  function closePreview(p){
    p.canvas?.remove();p.canvas=null;p.drag=null;
    document.body.classList.remove('ai-preview');
    Render.request();
  }
  function toggle(p){
    if(p.canvas){closePreview(p);status();return;}
    if(Editor.cur||App.dragMode||Chrome.isModalOpen()){Chrome.toast(tr('Finish editing first','Сначала завершите редактирование'));return;}
    App.closePopovers();Tools.releaseKeys();Render.stopAnim();
    const c=p.canvas=document.createElement('canvas');
    c.id='aiGhost';
    document.body.classList.add('ai-preview');
    document.body.append(c);
    status();
    const frame=Placement.view(),a=frame.usableArea,b=positioned(p);
    if(b.x<a.x||b.y<a.y||b.x+b.w>a.x+a.w||b.y+b.h>a.y+a.h){
      if(!p.previousCamera)p.previousCamera={...Store.doc.camera};
      focus(p);
    }
    const hit=e=>{
      const w=Render.toWorld(e.clientX,e.clientY);
      return U.pointInRect(w.x,w.y,positioned(p),8/Store.doc.camera.zoom);
    };
    c.onpointerdown=e=>{
      if(p.drag||![0,1].includes(e.button))return;
      e.preventDefault();Render.stopAnim();
      const move=e.button===0&&hit(e);
      const origin=move?positioned(p):Store.doc.camera;
      p.drag={id:e.pointerId,move,x:e.clientX,y:e.clientY,ox:origin.x,oy:origin.y};
      c.setPointerCapture(e.pointerId);c.style.cursor='grabbing';
    };
    c.onpointermove=e=>{
      const d=p.drag;
      if(!d){c.style.cursor=hit(e)?'move':'grab';return;}
      if(e.pointerId!==d.id)return;
      const cam=Store.doc.camera;
      const dx=(e.clientX-d.x)/cam.zoom,dy=(e.clientY-d.y)/cam.zoom;
      if(d.move)place(p,d.ox+dx,d.oy+dy);
      else {
        cam.x=d.ox-dx;cam.y=d.oy-dy;
        Render.clampCam(cam);Render.request();Store.scheduleSave();
      }
    };
    c.onlostpointercapture=()=>{p.drag=null;c.style.cursor='grab';};
    c.addEventListener('wheel',e=>{
      if(p.drag)e.preventDefault();
      else {Tools.onWheel(e);Chrome.sync();}
    },{passive:false});
    Render.request();
  }
  function drawPreview(){
    const p=pending,c=p?.canvas;
    if(!c)return;
    const dpr=Math.min(2,window.devicePixelRatio||1),w=Render.vw(),h=Render.vh(),z=Store.doc.camera.zoom;
    if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){
      c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);
    }
    const g=c.getContext('2d'),b=positioned(p),origin=Render.toScreen(p.dx,p.dy);
    g.setTransform(dpr,0,0,dpr,0,0);g.setLineDash([]);g.clearRect(0,0,w,h);
    g.save();
    g.translate(origin.x,origin.y);g.scale(z,z);
    for(const obj of p.objects)Render.paintObject(g,obj,Theme.T,null);
    g.restore();
    const s=Render.toScreen(b.x,b.y);
    const overlap=p.obstacles.some(r=>U.rectsIntersect(b,r));
    g.strokeStyle=overlap?'#E99738':Theme.T.accent;
    g.lineWidth=2;g.setLineDash([6,4]);
    g.strokeRect(s.x-6,s.y-6,b.w*z+12,b.h*z+12);
    const hint=document.getElementById('aiHint');
    if(hint){
      const inFrame=U.rectsIntersect(b,Render.viewRect(0));
      const message=!inFrame?tr('Outside view','За краем экрана'):overlap?tr('Overlaps objects','Есть пересечение'):tr('Drag to position','Перетащите рисунок');
      if(hint.textContent!==message)hint.textContent=message;
      hint.classList.toggle('warn',overlap||!inFrame);
    }
  }
  window.addEventListener('keydown',e=>{
    if(!pending?.canvas||Chrome.isModalOpen()||e.target.matches?.('input,textarea,[contenteditable=true]'))return;
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();toggle(pending);}
    else if(e.key.startsWith('Arrow')){
      e.preventDefault();e.stopImmediatePropagation();
      const b=positioned(pending),k=(e.shiftKey?10:1)/Store.doc.camera.zoom;
      place(pending,b.x+k*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),b.y+k*((e.key==='ArrowDown')-(e.key==='ArrowUp')));
    }
  },true);
  async function handle(tool,args){
    if(!active())return {error:'Disconnected'};
    if(tool==='board_read')return snapshot();
    if(tool==='board_wait'){
      const token=serial;
      for(let i=0;i<30&&snapshot().revision===args.revision;i++){
        await new Promise(resolve=>setTimeout(resolve,500));
        if(!active()||serial!==token)return {error:'Disconnected'};
      }
      return snapshot();
    }
    const current=snapshot();
    if(tool==='board_find_space'){
      const space=Placement.find(args.width,args.height,current.items,current);
      return {revision:current.revision,space,usableArea:current.usableArea,
        ...(!space?{reason:'No visible free area this size. Reduce dimensions or ask the user to zoom out.'}:{})};
    }
    if(tool!=='board_propose'||pending||App.dragMode||Editor.cur)return {error:'Board busy'};
    if(current.revision!==args.revision)return {error:'Board or camera changed. Read again.'};
    const p={...plan(args),changes:args.changes,dx:0,dy:0,items:current.items,content:contents,doc:Store.doc};
    p.obstacles=Placement.occupied(p.items,{obstructions:[]},p.moved);
    const offscreen=!U.rectsIntersect(p.box,current.viewport);
    if(args.placement==='near_camera'||(!args.placement&&offscreen&&!p.moved.size)){
      const rect=Placement.find(p.box.w,p.box.h,p.items,current);
      if(!rect)return {error:'No free space in view. Reduce dimensions or zoom out.',required:{width:p.box.w,height:p.box.h},usableArea:current.usableArea};
      place(p,rect.x,rect.y);
    }
    const b=positioned(p);
    if(![b.x,b.y,b.x+b.w,b.y+b.h].every(limit))return {error:'Drawing outside board limits'};
    return new Promise(resolve=>{
      const timer=setTimeout(()=>p.finish(false),180000);
      p.finish=apply=>{
        if(p!==pending)return;
        clearTimeout(timer);
        pending=null;closePreview(p);status();
        if(!apply){
          if(p.previousCamera&&Store.doc===p.doc){
            Object.assign(Store.doc.camera,p.previousCamera);Chrome.sync();App.updateStatus();Store.scheduleSave();
          }
          return resolve({error:'Declined or expired'});
        }
        try{
          snapshot();
          if(!active()||!Store.ready||Store.doc!==p.doc||App.dragMode||Editor.cur||contents!==p.content){
            Chrome.toast(tr('Board changed. Request a new suggestion.','Доска изменилась. Запросите новое предложение.'));
            return resolve({error:'Board changed'});
          }
          const objects=p.objects.map(o=>Placement.offset(o,p.dx,p.dy));
          const change=Store.beginChange(objects.map(o=>o.id));
          for(const o of objects){
            if(!Store.doc.objects[o.id])change.before[o.id]=undefined;
            Store.addObject(o);
          }
          change.commit('AI · MCP');
          Store.sel=new Set(objects.map(o=>o.id));Tools.setTool('select');App.refreshSelectionUI();
          resolve({applied:objects.map(o=>o.id),bounds:positioned(p),offset:{x:p.dx,y:p.dy},revision:snapshot().revision});
        }catch(e){resolve({error:e.message});}
      };
      pending=p;status();
    });
  }
  window.desktop?.aiRequests?.(async({id,tool,args})=>{
    try{window.desktop.aiReply(id,await handle(tool,args));}
    catch(e){window.desktop.aiReply(id,{error:e.message});}
  });
  window.AI={panel,disconnect,drawPreview};
})();
