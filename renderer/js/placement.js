/* Geometry shared by MCP's read, space query, auto-placement and preview. */
(function(){
  function view(){
    const camera={...Store.doc.camera}, viewport=Render.viewRect(0);
    const {zoom:z}=camera, limit=Render.WORLD_LIMIT;
    const edge=(selector,k,fallback)=>{
      const el=document.querySelector(selector);
      return el?.offsetWidth ? el.getBoundingClientRect()[k] : fallback;
    };
    const screenWidth=Render.vw(),screenHeight=Render.vh();
    const left=Math.max(0,edge('#rail','right',0),edge('#handleLeft','right',0))+16;
    const top=edge('#topbar','bottom',0)+16;
    const right=Math.min(screenWidth,edge('#inspector','left',screenWidth),edge('#handleRight','left',screenWidth))-16;
    const bottom=Math.min(screenHeight-88,edge('#pill','top',screenHeight)-12);
    const min=Render.toWorld(left,top),max=Render.toWorld(right,bottom);
    const x=Math.max(-limit,min.x),y=Math.max(-limit,min.y);
    const usableArea={x,y,w:Math.max(0,Math.min(limit,max.x)-x),h:Math.max(0,Math.min(limit,max.y)-y)};
    const obstructions=[];
    for(const selector of ['#minimap','#status','#welcome','#saveWarning']){
      const el=document.querySelector(selector);
      if(!el?.offsetWidth)continue;
      const r=el.getBoundingClientRect();
      const bounds={...Render.toWorld(r.x,r.y),w:r.width/z,h:r.height/z};
      if(U.rectsIntersect(usableArea,bounds))obstructions.push(bounds);
    }
    return {camera,viewport,usableArea,obstructions};
  }
  function occupied(items,view,ignore){
    const rects=[...view.obstructions];
    for(const o of items){
      if(!o.bounds || ignore?.has(o.id))continue;
      rects.push(o.bounds);
    }
    return rects;
  }
  function find(width,height,items,frame=view(),ignore){
    if(![width,height].every(n=>Number.isFinite(n)&&n>0))throw Error('Provide positive width and height');
    const {camera,usableArea:a}=frame;
    const xmin=a.x, xmax=xmin+a.w-width, ymin=a.y, ymax=ymin+a.h-height;
    if(xmax<xmin||ymax<ymin)return null;
    const margin=12/camera.zoom;
    // In top-left coordinates every obstacle excludes an open rectangle.
    // The nearest feasible x is either the desired x or an obstacle boundary.
    const centerX=camera.x-width/2,centerY=camera.y-height/2;
    const cx=U.clamp(centerX,xmin,xmax),cy=U.clamp(centerY,ymin,ymax);
    const xs=new Set([cx]),blocks=[];
    for(const b of occupied(items,frame,ignore)){
      const l=b.x-width-margin,r=b.x+b.w+margin,t=b.y-height-margin,d=b.y+b.h+margin;
      if(r<=xmin||l>=xmax||d<=ymin||t>=ymax)continue;
      if(l>=xmin)xs.add(l);
      if(r<=xmax)xs.add(r);
      blocks.push({l,r,t,d});
    }
    blocks.sort((a,b)=>a.t-b.t);
    let best=null,score=Infinity;
    for(const x of [...xs].sort((a,b)=>Math.abs(a-cx)-Math.abs(b-cx))){
      const dx2=(x-centerX)**2;
      if(dx2>=score)break;
      let y=ymin;
      function consider(end){
        if(y>end)return;
        const candidate=U.clamp(cy,y,end),distance=dx2+(candidate-centerY)**2;
        if(distance<score){score=distance;best={x,y:candidate,w:width,h:height};}
      }
      for(const b of blocks){
        if(x<=b.l||x>=b.r||b.d<=y)continue;
        consider(Math.min(b.t,ymax));
        y=b.d;
        if(y>ymax)break;
      }
      consider(ymax);
    }
    return best;
  }
  function bounds(objects){
    return objects.reduce((r,o)=>U.unionRect(r,Store.bbox(o)),null);
  }
  function offset(obj,dx,dy){
    if(obj.type==='shape'&&['arrow','line'].includes(obj.shape)){
      return {...obj,x1:obj.x1+dx,y1:obj.y1+dy,x2:obj.x2+dx,y2:obj.y2+dy};
    }
    return {...obj,x:obj.x+dx,y:obj.y+dy};
  }
  window.Placement={view,find,bounds,offset,occupied};
})();
