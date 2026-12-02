import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
// Synthetic ids and text only; no network, no real accounts.
const discovery={isJourneyId:v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)};
function load(path,modules){const exports={};new Function('require','exports',ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{if(name in modules)return modules[name];assert.fail('Unexpected import '+name);},exports);return exports;}
const start=load('src/lib/chat/start.ts',{'../discovery/model':discovery});
const peer='10000000-0000-4000-8000-000000000002', other='10000000-0000-4000-8000-000000000003';
const conv=n=>({id:'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),peer:{id:n===99?peer:other}});
const cursor={time:'2026-11-29T00:00:00Z',id:'30000000-0000-4000-8000-000000000000'};
function port(pages){const calls=[];return{calls,list:async(folder,c)=>{calls.push(folder+':'+(c?'next':'first'));const list=pages[folder]||[];const index=c?1+(c.page??0):0;const items=list[index]||[];return{items,nextCursor:index+1<list.length?{...cursor,page:index}:null,summary:{}};}};}

test('finds an existing chat in Chats first, then Requests',async()=>{
  const p=port({chats:[[conv(1)],[conv(99)]],requests:[[conv(98)]]});
  assert.equal((await start.findChatWithPeer(p,peer,new AbortController().signal)).id,conv(99).id);
  assert.deepEqual(p.calls,['chats:first','chats:next'],'stops as soon as it is found');
  const q=port({chats:[[conv(1)]],requests:[[{...conv(5),peer:{id:peer}}]]});
  assert.equal((await start.findChatWithPeer(q,peer,new AbortController().signal)).id,conv(5).id,'a request from them counts too');
});

test('gives up after the page cap and returns null for no match or a bad id',async()=>{
  const many=Array.from({length:6},(_,i)=>[conv(i+1)]);
  const p=port({chats:many,requests:[]});
  assert.equal(await start.findChatWithPeer(p,peer,new AbortController().signal,3),null);
  assert.equal(p.calls.filter(c=>c.startsWith('chats')).length,3,'at most 3 pages per folder');
  const q=port({chats:[[conv(99)]]});
  assert.equal(await start.findChatWithPeer(q,'not-a-uuid',new AbortController().signal),null);
  assert.deepEqual(q.calls,[],'no request for an invalid id');
});

test('share draft: title line then the link; nothing without a link',()=>{
  assert.equal(start.journeyShareDraft('  My   home journey ','https://x.example/journey/1'),'My home journey\nhttps://x.example/journey/1');
  assert.equal(start.journeyShareDraft('','https://x.example/journey/1'),'https://x.example/journey/1');
  assert.equal(start.journeyShareDraft('Trip',null),null);
  assert.equal(start.journeyShareDraft('a'.repeat(300),'u').split('\n')[0].length,120,'long titles are cut');
});
