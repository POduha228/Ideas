// The complete set of projects and the active id form a single commit.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');

function atomicWrite(target, data, replace = true) {
  const temp = target + '.' + randomUUID() + '.tmp';
  const fd = fs.openSync(temp, 'wx', 0o600);
  try {
    try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    if (replace) fs.renameSync(temp, target);
    else fs.linkSync(temp, target); // fails if the destination appeared in the meantime
  } finally { try { fs.unlinkSync(temp); } catch {} }
}

function parse(raw) {
  const v = JSON.parse(raw);
  if (v?.v !== 2 || !Array.isArray(v.boards) || !v.boards.some(b => b.id === v.active) ||
      !Array.isArray(v.closed)) throw Error('Invalid project library');
  const ids = new Set();
  for (const b of [...v.boards,...v.closed]) {
    const d = b?.doc;
    if (!b?.id || ids.has(b.id) || !d?.objects || typeof d.objects !== 'object' ||
        !Array.isArray(d.layers) || !d.layers.length || !d.ui || !d.camera) throw Error('Invalid board');
    ids.add(b.id);
  }
  return v;
}

function vault(dir) {
  const current = path.join(dir,'library.json');
  const previous = path.join(dir,'previous.json');
  const file = name => path.join(dir,name);
  const versions = () => fs.readdirSync(dir).filter(n=>/^(previous|(manual|auto)-\d+)\.json$/.test(n))
    .map(name=>({name,time:fs.statSync(file(name)).mtimeMs})).sort((a,b)=>b.time-a.time);
  let ready = false, last = null;
  function checkpoint(kind, raw) {
    const name = kind + '-' + Date.now() + '.json';
    atomicWrite(file(name),raw);
    for(const entry of versions().filter(e=>e.name.startsWith(kind+'-')).slice(10)) {
      try { fs.unlinkSync(file(entry.name)); } catch {}
    }
  }
  return function request(op, arg) {
    try {
      fs.mkdirSync(dir,{recursive:true});
      if (op === 'load') {
        ready = false;
        const names = [ ...(fs.existsSync(current)?['library.json']:[]), ...versions().map(v=>v.name) ];
        for (const name of names) {
          let raw, data;
          try { raw=fs.readFileSync(file(name),'utf8'); data=parse(raw); }
          catch { continue; }
          const recovered = name !== 'library.json';
          if (recovered && fs.existsSync(current)) fs.renameSync(current,file('damaged-'+Date.now()+'.json'));
          if (recovered) atomicWrite(current,raw);
          last = raw; ready = true;
          return {ok:true,data,recovered};
        }
        if (names.length) throw Error('No readable library');
        ready = true; last = null;
        return {ok:true,data:null};
      }
      if (op === 'list') return {ok:true,items:versions()};
      if (op === 'read') {
        if (!versions().some(v=>v.name===arg)) throw Error('Unknown backup');
        return {ok:true,data:parse(fs.readFileSync(file(arg),'utf8'))};
      }
      if (!ready) throw Error('Library unavailable');
      if (op === 'backup' && last) { checkpoint('manual',last); return {ok:true}; }
      if (op !== 'save' || typeof arg !== 'string') throw Error('Unknown operation');
      if (arg === last) return {ok:true};
      parse(arg);
      if (last) {
        const auto=versions().find(e=>e.name.startsWith('auto-'));
        if(!auto || Date.now()-auto.time>300000) checkpoint('auto',last);
        atomicWrite(previous,last);
      }
      atomicWrite(current,arg);
      last = arg;
      return {ok:true};
    } catch (e) { return {ok:false,error:e.message}; }
  };
}
module.exports = {vault,atomicWrite};
