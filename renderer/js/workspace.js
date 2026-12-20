/* Library, recovery and preferences share the existing modal surface. */
(function(){
  const $=s=>document.querySelector(s), esc=s=>U.escapeHtml(String(s)), t=(en,ru)=>I18n.ru()?ru:en;
  let section, panel, brush='pen', query='';
  const names={
    library:['Projects','Проекты'], backups:['Backups','Резервные копии'], settings:['Settings','Настройки'],
    brushes:['Brushes','Кисти'], tour:['Quick tour','Обучение'], ai:['AI · MCP','ИИ · MCP'], export:['Export selection','Экспорт выделения']
  };
  const button=(id,label,primary=false)=>'<button class="btn '+(primary?'primary':'ghost')+'" id="'+id+'">'+label+'</button>';
  function open(key='library') {
    if (Editor.cur) Editor.commit();
    if (Tools.isBrush()) brush=Tools.tool;
    Tabs.syncCurrent();
    query='';
    const card=Chrome.openModal('<aside class="ws-nav"><strong>Ideas</strong></aside><div class="ws-main"></div>');
    card.classList.add('workspace');
    panel=card.querySelector('.ws-main');
    const nav=card.querySelector('.ws-nav');
    for (const id of Object.keys(names)) {
      if(id==='export' && key!=='export') continue;
      const b=document.createElement('button'); b.dataset.page=id; b.onclick=()=>page(id);
      nav.append(b);
    }
    page(key);
  }
  function page(key) {
    section=key;
    for(const b of document.querySelectorAll('.ws-nav button')){
      b.textContent=t(...names[b.dataset.page]);
      b.classList.toggle('chosen',key===b.dataset.page);
    }
    panel.innerHTML=Chrome.modalHead(t(...names[key]))+'<div class="ws-content"></div>';
    $('#modalX').onclick=Chrome.closeModal;
    const body=panel.querySelector('.ws-content');
    ({library,backups,settings,brushes,tour,ai:AI.panel,export:exportPanel})[key](body);
  }
  function library(body) {
    body.innerHTML='<div class="ws-line"><input id="findProject" class="ws-input" placeholder="'+t('Find a board','Найти доску')+'">'+
      button('newProject',t('+ New board','+ Новая доска'),true)+'</div><div class="ws-grid"></div>';
    $('#findProject').value=query;
    $('#findProject').oninput=e=>{query=e.target.value;show();};
    $('#newProject').onclick=()=>{if(Tabs.newBoard())Chrome.closeModal();};
    function show(){
      const projects=[...Tabs.boards,...Tabs.closed].filter(b=>b.title.toLowerCase().includes(query.trim().toLowerCase()))
        .sort((a,b)=>(b.recent||0)-(a.recent||0));
      cards(body.querySelector('.ws-grid'),projects,false);
    }
    show();
  }
  function cards(grid,projects,copy){
    grid.replaceChildren();
    if (!projects.length) {grid.textContent=t('No boards found','Ничего не найдено');return;}
    for(const b of projects){
      const open=Tabs.boards.includes(b), current=open&&b.id===Tabs.activeId;
      const card=document.createElement('button');
      card.className='ws-project'+(current?' current':'');
      const date=b.recent?new Date(b.recent).toLocaleString(I18n.ru()?'ru':'en',{day:'numeric', month:'short',hour:'2-digit',minute:'2-digit'}):'';
      const status=copy?t('Restore a copy','Восстановить копию'):current?t('Current','Текущая'):open?t('Open','Открыта'):t('Reopen','Открыть');
      card.innerHTML='<canvas width="540" height="250"></canvas><strong>'+esc(b.title)+'</strong><small>'+status+' · '+(date||t('Saved','Сохранено'))+'</small>';
      const c=card.querySelector('canvas'),items=BoardExport.items(false,b.doc);
      if(items.length)BoardExport.paint(c,items,true,b.doc).catch(()=>{});
      card.onclick=()=>{
        if(open) Tabs.activate(b.id);
        else if(!Tabs.reopen(b,copy)) return;
        Chrome.closeModal();
      };
      grid.append(card);
    }
  }
  function backups(body) {
    const list=Tabs.projectIO('list').items || [];
    body.innerHTML='<p>'+t('Restore any board as a new tab. Your current boards stay intact.','Восстановленная доска откроется в новой вкладке. Текущие доски сохранятся.')+'</p>'+
      '<div class="ws-line"><select id="snapshot" class="ws-input" aria-label="'+t('Backup','Копия')+'"></select>'+button('checkpoint',t('Back up now','Создать копию'),true)+'</div><div class="ws-grid"></div>';
    const sel=$('#snapshot');
    for(const item of list) {
      const title=item.name.startsWith('manual')?t('Manual','Вручную'):item.name==='previous.json'?t('Previous','Предыдущая'):t('Auto','Авто');
      sel.add(new Option(title+' · '+new Date(item.time).toLocaleString(I18n.ru()?'ru':'en'),item.name));
    }
    sel.onchange=()=>{
      const res=Tabs.projectIO('read',sel.value);
      const grid=body.querySelector('.ws-grid');
      if(res.ok) cards(grid,[...res.data.boards,...res.data.closed],true);
      else grid.textContent=t('Unable to open this backup','Не удалось открыть копию');
    };
    if(list.length)sel.onchange();
    else {sel.add(new Option(t('No backups yet','Копий пока нет')));sel.disabled=true;}
    $('#checkpoint').onclick=()=>{
      if(Store.saveNow() && Tabs.projectIO('backup').ok) page('backups');
      else Chrome.toast(t('Could not save backup','Не удалось сохранить копию'));
    };
  }
  function row(title,control,help=''){
    return '<label class="ws-row"><span>'+title+(help?'<small>'+help+'</small>':'')+'</span>'+control+'</label>';
  }
  function choice(id,options,current) {
    return '<select class="ws-input" id="'+id+'">'+options.map(([k,v])=>'<option value="'+k+'" '+(current===k?'selected':'')+'>'+v+'</option>').join('')+'</select>';
  }
  function range(id,v,min,max,step,suffix){
    return '<span class="ws-range"><input class="range" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+v+'" id="'+id+'"><output>'+v+suffix+'</output></span>';
  }
  function slider(id,suffix,apply){
    const el=$('#'+id);
    el.oninput=()=>{ el.nextElementSibling.textContent=el.value+suffix; apply(+el.value); Store.scheduleSave(); };
  }
  function settings(body) {
    const p=Tabs.prefs, ms=t(' ms',' мс');
    body.innerHTML=row(t('Language','Язык'),choice('lang',[['ru','Русский'],['en','English']],I18n.ru()?'ru':'en'))+
      row(t('Theme','Тема'),choice('themeChoice',[['light',t('Light','Светлая')],['dark',t('Dark','Тёмная')]],Theme.name))+
      row(t('Tooltip delay','Задержка подсказок'),range('tipDelay',p.tipDelay??1200,200,3000,100,ms))+
      row(t('Straighten strokes','Выпрямлять линии'),'<input type="checkbox" id="straighten" '+(p.straighten!==false?'checked':'')+'>',
        t('Pause while drawing to lock a line.','Задержите курсор во время рисования.'))+
      row(t('Hold time','Время удержания'),range('holdDelay',p.holdDelay||470,150,1800,10,ms))+
      '<p>'+t('Changes are saved automatically. F1 opens keyboard shortcuts.','Изменения сохраняются автоматически. F1 открывает список горячих клавиш.')+'</p>';
    $('#lang').onchange=e=>{p.lang=e.target.value;I18n.apply();Chrome.sync();page('settings');Store.saveNow();};
    $('#themeChoice').onchange=e=>{p.theme=Store.doc.ui.theme=e.target.value;Theme.apply(p.theme);Chrome.retheme();Chrome.sync();Render.request();Store.saveNow();};
    $('#holdDelay').disabled=p.straighten===false;
    $('#straighten').onchange=e=>{p.straighten=e.target.checked;$('#holdDelay').disabled=!p.straighten;Store.scheduleSave();};
    slider('tipDelay',ms,v=>p.tipDelay=v);
    slider('holdDelay',ms,v=>p.holdDelay=v);
  }
  function brushes(body) {
    const presets=Tabs.prefs.presets ||= [];
    const source=Store.doc.ui.brushes?.[brush]||Store.doc.ui;
    const w=source.customWidth||Tools.widthSets[brush][source.widthIdx??1]*Store.brushScale(brush), op=source.opacity||100;
    const color=source.colorIdx===5?source.customColor:Theme.T.palette[source.colorIdx??0];
    const px=' px';
    body.innerHTML='<div class="ws-line">'+choice('brushKind',['pen','marker','highlighter'].map((k,i)=>[k,[t('Pen','Перо'),t('Marker','Маркер'),t('Highlighter','Текстовыделитель')][i]]),brush)+
      '<input type="color" id="brushInk" aria-label="'+t('Ink','Цвет')+'" value="'+esc(color||'#242424')+'">'+button('useBrush',t('Use brush','Рисовать'),true)+'</div>'+
      '<canvas id="sample" width="1000" height="148"></canvas>'+
      row(t('Width','Толщина'),range('brushWidth',w,.5,120,.1,px))+
      row(t('Opacity','Непрозрачность'),range('brushAlpha',op,1,100,1,'%'))+
      '<div class="ws-line"><input class="ws-input" id="presetName" maxlength="32" placeholder="'+t('Preset name','Название кисти')+'">'+button('saveBrush',t('Save preset','Сохранить набор'))+'</div><div id="presets"></div>';
    const draft=()=>({colorIdx:5,customColor:$('#brushInk').value,widthIdx:1,customWidth:+$('#brushWidth').value,opacity:+$('#brushAlpha').value});
    const apply=(kind,style)=>{
      (Store.doc.ui.brushes ||= {})[kind]={...style};
      Tools.setTool(kind);Chrome.sync();Store.saveNow();Chrome.closeModal();
    };
    function sample(){
      const c=$('#sample'),g=c.getContext('2d'),d=draft();
      g.clearRect(0,0,c.width,c.height);g.save();g.scale(2,2);
      Render.paintObject(g,{type:'stroke',kind:brush,points:[[30,46],[128,2],[260,58],[352,24],[464,28]],width:d.customWidth/Store.brushScale(brush),opacity:d.opacity,color:d.customColor},Theme.T,null);
      g.restore();
    }
    $('#brushKind').onchange=e=>{brush=e.target.value;brushes(body);};
    slider('brushWidth',px,sample);slider('brushAlpha','%',sample);
    $('#brushInk').oninput=sample;sample();
    $('#useBrush').onclick=()=>apply(brush,draft());
    $('#saveBrush').onclick=()=>{
      const name=$('#presetName').value.trim();
      if(!name){$('#presetName').focus();return;}
      presets.push({name,kind:brush,style:draft()});Store.saveNow();show();
      $('#presetName').value='';
    };
    function show(){
      const out=$('#presets');out.replaceChildren();
      presets.forEach((p,i)=>{
        const line=document.createElement('div');line.className='ws-preset';
        line.innerHTML='<button><i></i>'+esc(p.name)+'<small>'+p.style.customWidth+px+' · '+p.style.opacity+'%</small></button><button aria-label="'+t('Delete preset','Удалить набор')+'">×</button>';
        line.querySelector('i').style.background=p.style.customColor;
        line.firstChild.onclick=()=>apply(p.kind,p.style);
        line.lastChild.onclick=()=>{presets.splice(i,1);Store.saveNow();show();};
        out.append(line);
      });
    }
    show();
  }
  function exportPanel(body){
    body.innerHTML='<p>'+t('Export selected objects only','Экспортировать только выделенные объекты')+' · '+Store.sel.size+'</p><canvas id="preview" width="960" height="420"></canvas>'+
      '<div class="ws-line">'+button('selectedPng','PNG',true)+button('selectedPdf','PDF')+'</div>';
    BoardExport.paint($('#preview'),BoardExport.items(true),true).catch(()=>{});
    for(const type of ['Png','Pdf']) $('#selected'+type).onclick=()=>{Chrome.closeModal();setTimeout(()=>BoardExport.save(type.toLowerCase(),true),155);};
  }
  function tour(body){
    const arrow=$('#rail [data-tool=arrow]').dataset.keys;
    const steps=[
      [t('1. Draw a line','1. Нарисуйте линию'),t('Drag across the practice area. Pause for a moment and move the tip.','Проведите линию в поле ниже. Задержите курсор и переместите конец линии.')],
      [t('2. Add an arrow','2. Добавьте стрелку'),t('Hold '+arrow+' on the board to draw arrows. Try dragging an arrow below.','На доске удерживайте '+arrow+', чтобы рисовать стрелки. Здесь просто протяните стрелку.')],
      [t('3. Navigate the board','3. Перемещайтесь по доске'),t('Hold Space and drag to pan. Tab hides the panels. Ctrl L opens your projects.','Для перемещения зажмите пробел и потяните мышью. Tab скрывает панели. Ctrl L открывает проекты.')]
    ];
    let i=0;
    function step(){
      body.innerHTML='<h3>'+steps[i][0]+'</h3><p>'+steps[i][1]+'</p><canvas id="practice" width="1000" height="410"></canvas><div class="ws-line"><span>'+(i+1)+' / 3</span>'+button('nextStep',i===2?t('Finish','Готово'):t('Next','Далее'),true)+'</div>';
      const c=$('#practice'),g=c.getContext('2d');let points=[],timer,straight=false,drag=false;
      const pos=e=>[e.offsetX*1000/c.clientWidth,e.offsetY*410/c.clientHeight];
      const draw=()=>{
        g.clearRect(0,0,1000,410);const [x,y]=points[0], [u,v]=points.at(-1);
        if(i===2){g.fillStyle=Theme.T.accent;g.font='600 44px Segoe UI';g.fillText('Space + '+t('drag','мышь'),330+u-x,218+v-y);return;}
        Render.paintObject(g,i===1?{type:'shape',shape:'arrow',x1:x,y1:y,x2:u,y2:v,width:9,stroke:Theme.T.accent}:
          {type:'stroke',points:straight?[points[0],points.at(-1)]:points,kind:'pen',color:Theme.T.accent,width:8},Theme.T,null);
      };
      if(i===2){points=[[0,0]];draw();}
      c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);drag=true;points=[pos(e)];straight=false;};
      c.onpointermove=e=>{if(!drag)return;points.push(pos(e));draw();clearTimeout(timer);if(!i)timer=setTimeout(()=>{straight=true;draw();},Tabs.prefs.holdDelay||470);};
      c.onlostpointercapture=()=>{drag=false;clearTimeout(timer);};
      $('#nextStep').onclick=()=>{if(++i===3)Chrome.closeModal();else step();};
    }
    step();
  }
  function focus(){
    const active=document.body.classList.toggle('focus-mode');
    Tooltip.hide(); if(active)Chrome.toast(t('Tab to show panels','Tab — вернуть панели'),1400);
  }
  function shortcut(e){
    const mod=e.ctrlKey||e.metaKey;
    let action;
    if(!mod && (e.key==='Tab' || (e.key==='Escape' && document.body.classList.contains('focus-mode'))))action=focus;
    if(mod && e.code==='KeyG')action=()=>Tools.group(e.shiftKey);
    if(mod && e.code==='KeyL')action=()=>open();
    if(mod && e.code==='Comma' && !e.shiftKey)action=()=>open('settings');
    if(!action)return false;
    e.preventDefault();App.closePopovers();if(!e.repeat)action();return true;
  }
  function unsaved(){
    const card=Chrome.openModal(Chrome.modalHead(t('Changes are not saved','Изменения не сохранены'),t('Retry or export your board with Ctrl S before leaving.','Повторите сохранение или закройте это окно и сделайте копию доски через Ctrl S.'))+
      '<div class="ws-line">'+button('discard',t('Exit without saving','Выйти без сохранения'))+button('retry',t('Retry','Повторить'),true)+'</div>');
    card.querySelector('#modalX').onclick=Chrome.closeModal;
    $('#retry').onclick=()=>{if(Store.saveNow())Chrome.closeModal();else Chrome.toast(t('Save failed','Ошибка сохранения'));};
    $('#discard').onclick=()=>{Tabs.allowExit=true;window.desktop.winClose();};
  }
  function init() {
    I18n.apply();
    $('#saveWarning').onclick=()=>{if(!Store.saveNow())unsaved();};
    if(Tabs.demo)return;
    if(Tabs.recovered)Chrome.toast(t('Recovered projects · Ctrl L','Проекты восстановлены · Ctrl L'),6000);
    if(!Tabs.prefs.welcomed && !Tabs.saveFailed){
      const box=document.createElement('div'); box.id='welcome';
      box.innerHTML=button('startTour',t('Try a 3-step tour','Пройти обучение за 3 шага'))+'<button id="skipTour" aria-label="'+t('Dismiss','Закрыть')+'">×</button>';
      document.body.append(box);
      const dismiss=()=>{document.removeEventListener('pointerdown',away,true);Tabs.prefs.welcomed=true;Store.scheduleSave();box.remove();};
      $('#skipTour').onclick=dismiss;$('#startTour').onclick=()=>{dismiss();open('tour');};
      function away(e){if(!box.contains(e.target))dismiss();}
      document.addEventListener('pointerdown',away,true);
    }
  }
  window.Workspace={open,focus,shortcut,init,unsaved};
})();
