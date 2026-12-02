import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
// Synthetic ids and text only; no network, no real accounts.
const discovery={isJourneyId:v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)};
function load(path,modules){const exports={};new Function('require','exports',ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{if(name in modules)return modules[name];assert.fail('Unexpected import '+name);},exports);return exports;}
const thread=load('src/lib/chat/thread.ts',{'../discovery/model':discovery});
const site='https://journey.example.com', journey='60000000-0000-4000-8000-000000000001';
const id=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0');
const msg=(seq,mine,at,body='hello')=>({local:false,id:id(seq),seq,mine,senderDeleted:false,body,createdAt:at,clientMsgId:null});
const now=new Date('2026-11-29T12:00:00');

test('journey links: only this site, only /journey/<uuid>; the rest of the text stays as a note',()=>{
  assert.deepEqual(thread.journeyLink('My home journey\n'+site+'/journey/'+journey,site),{journeyId:journey,note:'My home journey'});
  assert.deepEqual(thread.journeyLink(site+'/journey/'+journey.toUpperCase()+'/',site),{journeyId:journey,note:''});
  assert.equal(thread.journeyLink('https://evil.example.net/journey/'+journey,site),null,'other hosts are plain text');
  assert.equal(thread.journeyLink('https://www.journey.example.com/journey/'+journey,site)?.journeyId,journey,'www and bare domain are the same site');
  assert.equal(thread.journeyLink(site+'/journey/'+journey,'https://www.journey.example.com')?.journeyId,journey);
  assert.equal(thread.journeyLink('https://evil-journey.example.com/journey/'+journey,site),null,'look-alike hosts stay plain text');
  assert.equal(thread.journeyLink(site+'/journey/not-a-uuid',site),null);
  assert.equal(thread.journeyLink(site+'/journey/'+journey+'?x=1',site),null,'no query strings');
  assert.equal(thread.journeyLink(site+'/journey/'+journey,undefined),null,'no site configured = no postcards');
  assert.equal(thread.journeyLink(site+'/journey/'+journey,'http://journey.example.com'),null,'https only');
});

test('runs: one pin per sender run, new pin after 5 minutes or a new day; day breaks in between',()=>{
  const list=[msg(1,false,'2026-11-28T09:00:00'),msg(2,false,'2026-11-28T09:03:00'),msg(3,false,'2026-11-28T09:09:00'),
    msg(4,true,'2026-11-28T09:10:00'),msg(5,true,'2026-11-29T09:11:00')];
  const entries=thread.buildThread(list,null,site,now);
  assert.deepEqual(entries.map(e=>e.kind==='day'?e.label:(e.first?'P':'-')+(e.last?'L':'')),['Yesterday','P','-L','PL','PL','Today','PL']);
});

test('Seen goes only on my newest message the other traveler has read',()=>{
  const list=[msg(1,true,'2026-11-29T09:00:00'),msg(2,true,'2026-11-29T09:01:00'),msg(3,false,'2026-11-29T09:02:00'),msg(4,true,'2026-11-29T09:03:00')];
  const seen=peer=>thread.buildThread(list,peer,site,now).filter(e=>e.kind==='message'&&e.seen).map(e=>e.message.seq);
  assert.deepEqual(seen(3),[2]);assert.deepEqual(seen(4),[4]);assert.deepEqual(seen(null),[]);assert.deepEqual(seen(0),[]);
});

test('unsent messages are mine, never Seen, and keep their own key',()=>{
  const local={local:true,key:'50000000-0000-4000-8000-000000000001',body:'on my way',createdAt:'2026-11-29T09:06:00',status:'queued',error:null};
  const entries=thread.buildThread([msg(1,true,'2026-11-29T09:00:00'),local],9,site,now).filter(e=>e.kind==='message');
  assert.equal(entries[1].mine,true);assert.equal(entries[1].seen,false);assert.equal(entries[1].first,true,'5+ minutes later = new pin');
  assert.equal(entries[1].key,'local:'+local.key);assert.equal(entries[0].seen,true);
});

test('a deleted sender\'s link is not turned into a postcard',()=>{
  const gone={...msg(1,false,'2026-11-29T09:00:00',site+'/journey/'+journey),senderDeleted:true};
  const [, entry]=thread.buildThread([gone],null,site,now);
  assert.equal(entry.journeyId,null);assert.equal(entry.note,gone.body);
});
