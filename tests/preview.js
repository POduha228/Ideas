const assert=require('node:assert/strict');
module.exports=async({run,click,capture,call,wait,wc})=>{
  await run("Tools.setTool('select');Store.sel.clear();Chrome.sync();Object.assign(Store.doc.camera,{x:1350,y:-800,zoom:1.25});Render.request();true");
  await wait(150);
  const a=await call('board_read');
  assert.equal(a.camera.x,1350);
  assert.equal(a.camera.zoom,1.25);
  // Windows can constrain an offscreen BrowserWindow to the display size.
  const [width,height]=await run('[window.innerWidth,window.innerHeight]');
  assert.equal(a.viewport.w,width/1.25);
  assert.equal(a.viewport.h,height/1.25);
  assert.ok(a.usableArea.w<a.viewport.w);
  const watching=call('board_wait',{revision:a.revision});
  await run('Store.doc.camera.x+=50;Render.request();true');
  const current=await watching;
  assert.equal(current.camera.x,1400);
  assert.notEqual(current.revision,a.revision);
  const changes=[
    {type:'arrow',x:0,y:145,x2:310,y2:145,color:'#AFBDE9',width:2},
    {type:'arrow',x:0,y:145,x2:0,y2:-24,color:'#AFBDE9',width:2},
    {type:'line',x:0,y:145,x2:82,y2:40,color:'#F99B54',width:5},
    {type:'line',x:82,y:40,x2:156,y2:96,color:'#F99B54',width:5},
    {type:'line',x:156,y:96,x2:245,y2:10,color:'#F99B54',width:5},
    {type:'text',x:55,y:-40,size:20,text:'Скорость V(t)',color:'#89DCC4'},
    {type:'text',x:-38,y:-50,size:15,text:'V, м/с',color:'#E8EAF0'},
    {type:'text',x:285,y:154,size:15,text:'t, с',color:'#E8EAF0'}
  ];
  const propose=(revision,ops=changes)=>call('board_propose',{revision,changes:ops,placement:'near_camera',group:true});
  assert.ok((await propose(a.revision)).error);
  assert.ok((await propose(current.revision,[{...changes[0],color:'invalid'}])).error);
  assert.ok((await propose(current.revision,[{...changes[0],x2:23000}])).error);
  const no=await call('board_find_space',{width:4000,height:100});
  assert.equal(no.space,null);
  const ok=await call('board_find_space',{width:390,height:240});
  assert.ok(ok.space.x>1100&&ok.space.y<-750);
  const doc=()=>run('JSON.stringify(Store.doc.objects)');
  const original=await doc();
  const rejected=propose(current.revision);
  await wait(170);await click('#aiPreview');await wait(100);
  await click('#aiDecline');
  assert.ok((await rejected).error);
  assert.equal(await doc(),original);
  assert.equal(await run('!!document.querySelector("#aiGhost")'),false);
  const offscreen=call('board_propose',{revision:(await call('board_read')).revision,placement:'absolute',changes:[{type:'text',x:8000,y:500,text:'Center test'}]});
  await wait(180);await click('#aiAccept');await wait(100);
  assert.ok(await run('!!document.querySelector("#aiGhost") && Store.doc.camera.x>7000'));
  assert.equal(await doc(),original);
  await click('#aiDecline');assert.ok((await offscreen).error);
  assert.equal((await call('board_read')).camera.x,1400);
  const pending=propose((await call('board_read')).revision);
  await wait(190);await click('#aiPreview');await wait(150);
  assert.equal(await run('!!document.querySelector("#aiGhost")'),true);
  assert.equal(await doc(),original);
  const mouse=(type,x,y)=>wc.sendInputEvent({type,x,y,button:'left',clickCount:1,...(type==='mouseMove'?{modifiers:['leftButton']}: {})});
  const x=Math.round(width/2),y=Math.round(height/2);
  mouse('mouseDown',x,y);await wait(60);mouse('mouseMove',x+45,y+20);await wait(90);mouse('mouseUp',x+45,y+20);
  await wait(80);
  await wait(2200);await capture('graph-preview');
  assert.equal(await doc(),original);
  await click('#aiAccept');
  const result=await pending;
  assert.ok(result.applied,result.error);
  const v=await call('board_read');
  const added=v.items.filter(o=>result.applied.includes(o.id));
  assert.equal(added.length,changes.length);
  assert.ok(added[0].group&&added.every(o=>o.group===added[0].group));
  assert.equal(added.find(o=>o.shape==='line').color,'#F99B54');
  assert.equal(added.find(o=>o.type==='text').color,'#89DCC4');
  assert.ok(Math.abs((result.bounds.x+result.bounds.w/2)-1436)<.01,JSON.stringify(result.bounds));
  assert.ok(Math.abs((result.bounds.y+result.bounds.h/2)+784)<.01);
  const gap=await call('board_find_space',{width:75,height:65});
  assert.ok(gap.space);
  for(const {bounds:b} of added)assert.ok(gap.space.x+75<=b.x||gap.space.y+65<=b.y||gap.space.x>=b.x+b.w||gap.space.y>=b.y+b.h);
  const small=call('board_propose',{revision:v.revision,placement:'near_camera',changes:[{type:'text',x:0,y:0,text:'V2'}]});
  await wait(150);await click('#aiPreview');await wait(100);
  assert.equal(await run("document.querySelector('#aiHint').classList.contains('warn')"),false);
  await click('#aiDecline');await small;
  await capture('graph-picked');
  assert.ok(await run('!document.querySelector("#lineStyle").hidden&&!document.querySelector("#textStyle").hidden'));
  const slide=async(id,value)=>run("(()=>{const el=document.querySelector('#"+id+"');el.value="+value+";el.dispatchEvent(new Event('input'));el.dispatchEvent(new Event('change'));return true})()");
  await click('#lineRow [data-i="3"]');
  await slide('lineWidth',6);await slide('opacityRange',55);
  const styled=(await call('board_read')).items.filter(o=>result.applied.includes(o.id));
  assert.ok(styled.every(o=>o.opacity===55));
  assert.ok(styled.filter(o=>o.type==='shape').every(o=>o.color==='pal:3'&&o.width===6));
  assert.equal(styled.find(o=>o.type==='text').color,'#89DCC4');
  await run('Store.undo();Store.undo();Store.undo();Store.undo();true');
  assert.equal(await doc(),original);
  console.log('PASS: camera, sizing, free space, colored graph, drag at 125%, reject, apply, group and style undo');
  await run("Tools.setTool('pen');true");
  await click('#lineRow [data-i="2"]');await slide('lineWidth',9.4);await slide('opacityRange',36);
  assert.ok(await run("Tools.style().colorIdx===2 && Tools.style().customWidth===9.4 && Tools.style().opacity===36"));
  await wait(2300);await capture('pen-style');
  await run("Tools.setTool('note');true");
  await click('#fillRow [data-i="3"]');await slide('opacityRange',62);
  await run("Tools.addNoteAt({x:1320,y:-830});true");await wait(70);
  await run("document.execCommand('insertText',false,'Стикер');Editor.commit();true");
  assert.ok(await run("Object.values(Store.doc.objects).some(o=>o.type==='sticky'&&o.fill===Theme.T.palette[3]&&o.opacity===62)"));
  await click('#fillRow [data-i="4"]');await slide('opacityRange',80);
  assert.ok(await run("Object.values(Store.doc.objects).some(o=>o.type==='sticky'&&o.fill===Theme.T.palette[4]&&o.opacity===80)"));
  await run("Store.addObject({id:'shape',type:'shape',shape:'rect',x:1500,y:-820,w:90,h:120,stroke:'pal:2',fill:'none',layerId:Store.doc.activeLayer});Store.sel.add('shape');App.refreshSelectionUI();true");
  await click('#fillRow [data-i="1"]');await click('#lineRow [data-i="4"]');await slide('opacityRange',41);
  assert.ok(await run("Store.doc.objects.shape.stroke==='pal:4' && [...Store.sel].every(id=>Store.doc.objects[id].opacity===41&&Store.doc.objects[id].fill===Theme.T.palette[1])"));
  await click('#noFill');
  assert.ok(await run("Store.doc.objects.shape.fill==='none'&&Object.values(Store.doc.objects).find(o=>o.type==='sticky').fill===Theme.T.palette[1]"));
  await run("Tools.setTool('pen');Tools.selectAll();true");
  assert.ok(await run("Tools.tool==='select'&&!document.querySelector('#lineStyle').hidden"));
  await click('#lineRow .wheel');await wait(100);
  await run("document.querySelector('#popHex').value='#9A2EE1';true");
  await click('#popApply');
  assert.equal(await run('Store.doc.objects.shape.stroke'),'#9A2EE1');
  console.log('PASS: pen settings, sticky defaults, sticky and rectangle selection, independent outline and fill');
};
