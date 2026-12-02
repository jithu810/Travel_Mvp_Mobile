import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
// Synthetic only: fake storage, fake server, fake Realtime channels.
const me='10000000-0000-4000-8000-000000000001', peer='10000000-0000-4000-8000-000000000002', conv='30000000-0000-4000-8000-000000000001';
const id=n=>'50000000-0000-4000-8000-'+String(n).padStart(12,'0');
const discovery={isJourneyId:v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),object:v=>v&&typeof v==='object'&&!Array.isArray(v)?v:null};
function load(path,modules){const exports={};new Function('require','exports',ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert.ok(name in modules,'Unexpected import '+name);return modules[name];},exports);return exports;}
const model=load('src/lib/chat/model.ts',{'../discovery/model':discovery});
const outbox=load('src/lib/chat/outbox.ts',{'../discovery/model':discovery,'./model':model});
const realtime=load('src/lib/chat/realtime.ts',{'../discovery/model':discovery,'./model':model});
const memory=()=>{const data=new Map();return {data,async getItem(k){return data.get(k)??null;},async setItem(k,v){data.set(k,v);},async removeItem(k){data.delete(k);}};};
const settle=()=>new Promise(r=>setTimeout(r,0));
const sendOk=(calls)=>({async mutate(command){calls.push(command);return {kind:'send',value:{conversationId:conv,state:'active',replayed:false,message:{id:id(90),seq:calls.length,mine:true,senderDeleted:false,body:command.body,createdAt:'2026-11-28T01:00:00Z',clientMsgId:command.clientMsgId}}};}});

test('outbox sends in order with the same clientMsgId and clears confirmed items from the phone',async()=>{
  const storage=memory(),store=outbox.createOutboxStore(storage),calls=[],sent=[];let seen=[];
  const sender=outbox.createOutboxSender(sendOk(calls),store,me,items=>{seen=items;},(c,m)=>sent.push(m));
  await sender.add(model.outboxItem({conversationId:conv},'one',id(1),new Date('2026-11-28T01:00:00Z')));
  await sender.add(model.outboxItem({conversationId:conv},'two',id(2),new Date('2026-11-28T01:00:01Z')));
  for(let i=0;i<5;i++)await settle();await sender.flush();for(let i=0;i<5;i++)await settle();
  assert.deepEqual(calls.map(c=>c.body),['one','two']);assert.deepEqual(sent,[id(1),id(2)]);assert.deepEqual(seen,[]);
  assert.equal(storage.data.size,0,'nothing left on the phone once confirmed');
});
test('a lost answer keeps the message queued (same id on retry); a server refusal marks it failed and moves on',async()=>{
  const store=outbox.createOutboxStore(memory()),calls=[];let fail='Not sent yet. It will retry.',seen=[];
  const port={async mutate(command){calls.push(command.clientMsgId);if(fail)throw new Error(fail);return sendOk([]).mutate(command);}};
  const sender=outbox.createOutboxSender(port,store,me,items=>{seen=items;},()=>{});
  await sender.add(model.outboxItem({conversationId:conv},'one',id(1),new Date()));for(let i=0;i<5;i++)await settle();
  assert.equal(seen[0].status,'queued');assert.equal(seen[0].attempts,1);
  fail=null;await sender.flush();assert.deepEqual(calls,[id(1),id(1)],'retry reuses the id');assert.deepEqual(seen,[]);
  fail='Unblock to send a message';await sender.add(model.outboxItem({conversationId:conv},'two',id(2),new Date()));for(let i=0;i<5;i++)await settle();
  assert.equal(seen[0].status,'failed');assert.equal(seen[0].error,'Unblock to send a message');
  fail=null;await sender.retry(id(2));for(let i=0;i<5;i++)await settle();assert.deepEqual(seen,[]);
});
test('stored outbox is per user, drops corrupt or blank entries, and resets in-flight items after a restart',async()=>{
  const storage=memory(),store=outbox.createOutboxStore(storage);
  const good={...model.outboxItem({conversationId:conv},'kept',id(1),new Date()),status:'sending',attempts:1};
  await storage.setItem('chat-outbox:v1:'+me,JSON.stringify([good,{...good,clientMsgId:'nope'},{...good,clientMsgId:id(2),body:'  '},{...good,clientMsgId:id(3),conversationId:conv,targetId:peer}]));
  const items=await store.read(me);assert.deepEqual(items.map(i=>[i.body,i.status]),[['kept','queued']]);
  assert.deepEqual(await store.read(peer),[],'another account never sees my unsent messages');
  await storage.setItem('chat-outbox:v1:'+me,'{not json');assert.deepEqual(await store.read(me),[]);
});

function fakeClient(){
  const channels=[];let auths=0;
  return {channels,auths:()=>auths,realtime:{async setAuth(){auths++;}},
    channel(topic,options){const ch={topic,options,handlers:{},sent:[],removed:false,status:null,on(type,filter,fn){this.handlers[filter.event]=fn;return this;},subscribe(fn){this.status=fn;return this;},send(m){this.sent.push(m);return Promise.resolve('ok');}};channels.push(ch);return ch;},
    async removeChannel(ch){ch.removed=true;}};
}
test('signal listener joins my private user topic, passes valid ids + seq only, and stops after close',async()=>{
  const client=fakeClient(),signals=[],states=[];
  const close=await realtime.subscribeChatSignals(client,me,s=>signals.push(s),s=>states.push(s));
  const ch=client.channels[0];assert.equal(ch.topic,'user:'+me);assert.equal(ch.options.config.private,true);assert.equal(client.auths(),1);
  ch.status('SUBSCRIBED');ch.handlers['chat.message']({event:'chat.message',payload:{conversationId:conv,seq:7}});ch.handlers['chat.read']({event:'chat.read',payload:{conversationId:'bad',seq:1}});
  assert.deepEqual(signals,[{event:'chat.message',conversationId:conv,seq:7}]);assert.deepEqual(states,['connecting','live']);
  close();ch.handlers['chat.state']({event:'chat.state',payload:{conversationId:conv,seq:8}});assert.equal(signals.length,1);assert.equal(ch.removed,true);
  await assert.rejects(realtime.subscribeChatSignals(client,'x',()=>{}),/Sign in/);
});
test('typing: private chat topic, empty throttled pings only when joined, peer indicator expires, leave cleans up',async()=>{
  const client=fakeClient(),shown=[];let now=0,timer=null;
  const timers={now:()=>now,setTimeout:fn=>{timer=fn;return 1;},clearTimeout:()=>{timer=null;}};
  const t=await realtime.joinTyping(client,conv,v=>shown.push(v),timers);
  const ch=client.channels[0];assert.equal(ch.topic,'chat-typing:'+conv);assert.equal(ch.options.config.private,true);assert.equal(ch.options.config.broadcast.self,false);
  t.typing();assert.equal(ch.sent.length,0,'no ping before the join succeeds');
  ch.status('SUBSCRIBED');t.typing();now=1000;t.typing();now=3500;t.typing();
  assert.equal(ch.sent.length,2,'throttled to one ping per 3 s');assert.deepEqual(ch.sent[0],{type:'broadcast',event:'typing',payload:{}});
  ch.handlers.typing({});assert.deepEqual(shown,[true]);timer();assert.deepEqual(shown,[true,false],'indicator hides after the timeout');
  ch.status('CHANNEL_ERROR');assert.equal(shown.at(-1),false,'a failed join reads as peer offline');
  t.leave();assert.equal(ch.removed,true);t.typing();assert.equal(ch.sent.length,2);
});
