const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
const {vault}=require(path.join(process.env.IDEAS_TEST_ROOT||path.join(__dirname,'..'),'vault.js'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ideas-vault-'));
const current=path.join(dir,'library.json');
const doc={objects:{},layers:[{id:'one'}],ui:{},camera:{}};
const snapshot=active=>JSON.stringify({v:2,active,boards:['a','b'].map(id=>({id,doc,title:id})),closed:[]});
try {
  const io=vault(dir);
  assert.equal(io('load').data,null);
  assert.ok(io('save',snapshot('a')).ok);
  const rename=fs.renameSync;
  try {
    fs.renameSync=(src,dest)=>{if(dest===current)throw Error('Simulated disk failure');return rename(src,dest);};
    assert.equal(io('save',snapshot('b')).ok,false);
  } finally {fs.renameSync=rename;}
  assert.equal(vault(dir)('load').data.active,'a');
  assert.equal(io('save',snapshot('bad')).ok,false);
  assert.ok(io('save',snapshot('b')).ok);
  assert.ok(io('backup').ok);
  const manual=io('list').items.find(v=>v.name.startsWith('manual'));
  assert.equal(io('read',manual.name).data.active,'b');
  assert.equal(io('read','library.json').ok,false);
  fs.writeFileSync(current,'{');
  const recovered=vault(dir)('load');
  assert.ok(recovered.ok && recovered.recovered);
  assert.ok(fs.readdirSync(dir).some(f=>f.startsWith('damaged-')));
  for(const name of fs.readdirSync(dir))fs.writeFileSync(path.join(dir,name),'bad');
  const fail=vault(dir);
  assert.equal(fail('load').ok,false);
  assert.equal(fail('save',snapshot('a')).ok,false);
  assert.equal(fs.readFileSync(current,'utf8'),'bad');
  console.log('PASS: write failure, consistency, backup, recovery, damaged library preservation');
} finally {fs.rmSync(dir,{recursive:true,force:true});}
