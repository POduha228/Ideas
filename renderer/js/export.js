/* The canvas renderer is shared between the project previews, PNG and a single-page PDF. */
(function () {
  function items(selected=false, doc=Store.doc) {
    const layers=new Map(doc.layers.map((l,i)=>[l.id,l.visible?i:-1]));
    return Object.values(doc.objects).filter(o=>layers.get(o.layerId)>=0 && (!selected || Store.sel.has(o.id) ||
      (o.type==='connector' && Store.sel.has(o.from) && Store.sel.has(o.to))))
      .sort((a,b)=>layers.get(a.layerId)-layers.get(b.layerId) ||
        (a.type==='connector'?-1:a.z)-(b.type==='connector'?-1:b.z));
  }
  async function paint(c, list, preview=false, doc=Store.doc) {
    let b=null;
    for(const o of list) {
      if(o.type==='connector') continue;
      const r=Store.bbox(o);
      if(r) b=U.unionRect(b,r);
    }
    if(!b) return false;
    const pad=preview?Math.max(4,Math.max(b.w,b.h)*.08):32;
    const width=b.w+2*pad,height=b.h+2*pad;
    const k=preview?Math.min(c.width/width,c.height/height):Math.min(3,5200/Math.max(width,height),Math.sqrt(15000000/(width*height)));
    if (!preview) { c.width=Math.ceil(width*k); c.height=Math.ceil(height*k); }
    await Render.readyImages(list);
    const g=c.getContext('2d');
    g.fillStyle=Theme.T.canvas; g.fillRect(0,0,c.width,c.height);
    g.setTransform(k,0,0,k,c.width/2-(b.x+b.w/2)*k,c.height/2-(b.y+b.h/2)*k);
    for(const o of list) {
      if (preview && o.type==='connector' && doc!==Store.doc) {
        const a=doc.objects[o.from],d=doc.objects[o.to];
        if(a && d) {
          g.strokeStyle=Theme.T.connector;g.lineWidth=2;g.beginPath();g.moveTo(a.x+a.w/2,a.y+a.h/2);
          g.lineTo(d.x+d.w/2,d.y+d.h/2);g.stroke();
        }
      } else Render.paintObject(g,o,Theme.T,null);
    }
    return true;
  }
  function pdf(canvas) {
    // All parts are byte strings, so JS length matches PDF byte offsets.
    const jpeg=atob(canvas.toDataURL('image/jpeg',.97).split(',')[1]);
    const w=canvas.width, h=canvas.height, scale=1000/Math.max(w,h);
    const size=(w*scale).toFixed(3)+' '+(h*scale).toFixed(3);
    const stream='q\n'+size.split(' ')[0]+' 0 0 '+size.split(' ')[1]+' 0 0 cm\n/Board Do\nQ\n';
    const objects=[
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+size+'] /Resources << /XObject << /Board 4 0 R >> >> /Contents 5 0 R >>',
      '<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n'+jpeg+'\nendstream',
      '<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream'
    ];
    let raw='%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', xref='xref\n0 6\n0000000000 65535 f \n';
    objects.forEach((v,i)=>{xref+=String(raw.length).padStart(10,'0')+' 00000 n \n';raw+=(i+1)+' 0 obj\n'+v+'\nendobj\n';});
    return 'data:application/pdf;base64,'+btoa(raw+xref+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+raw.length+'\n%%EOF\n');
  }
  async function save(type,selection=false) {
    const c=document.createElement('canvas'), name=Chrome.safeName(Store.doc.title)+(selection?'-selection':'')+'.'+type;
    try {
      if(!await paint(c,items(selection))) { Chrome.toast('Nothing to export yet'); return; }
      const label=type.toUpperCase(), data=type==='pdf'?pdf(c):c.toDataURL();
      const result=await Chrome.saveViaDialog({title:'Export as '+label,sub:selection?'Selected objects':'Whole board',
        defaultName:name,exts:[type],suffix:'.'+type,data,encoding:'base64',
        fallback:()=>{const a=document.createElement('a');a.href=data;a.download=name;a.click();}});
      if(!result.canceled) Chrome.toast(result.ok?'Export complete':'Export failed');
    }catch{ Chrome.toast('Export failed'); }
  }
  window.BoardExport={save,items,paint};
})();
