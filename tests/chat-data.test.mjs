import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
// Synthetic ids and text only; no network, no real accounts.
const me='10000000-0000-4000-8000-000000000001', peer='10000000-0000-4000-8000-000000000002';
const conv='30000000-0000-4000-8000-000000000001', msg='40000000-0000-4000-8000-000000000001', cid='50000000-0000-4000-8000-000000000001';
const discovery={isJourneyId:v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),object:v=>v&&typeof v==='object'&&!Array.isArray(v)?v:null};
function load(path,modules){const exports={};new Function('require','exports','setTimeout','clearTimeout',ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert.ok(name in modules,'Unexpected import '+name);return modules[name];},exports,modules.__setTimeout??setTimeout,clearTimeout);return exports;}
const model=load('src/lib/chat/model.ts',{'../discovery/model':discovery});
const summary={unreadChats:1,unreadMessages:2,pendingRequests:0};
const convo={id:conv,peer:{id:peer,username:'traveler_b',displayName:'Traveler B',avatar:null,deleted:false},state:'active',canSend:true,lastSeq:3,lastMessageAt:'2026-11-28T01:00:00Z',unreadCount:2,lastReadSeq:1,peerReadSeq:3,lastMessage:{seq:3,mine:false,preview:'hello',createdAt:'2026-11-28T01:00:00Z'}};
const message={id:msg,seq:1,mine:true,senderDeleted:false,body:'hi there',kind:'text',createdAt:'2026-11-28T01:00:00Z',clientMsgId:cid};

test('blank rule matches the server: whitespace and invisible characters are empty, 2000 code points max',()=>{
  const invisible=[0x20,0xa0,0x200b,0x2028,0xfeff,0x3164,0x2800,0xe0020].map(c=>String.fromCodePoint(c)).join('');
  assert.equal(model.messageProblem(invisible),'Message is empty');assert.equal(model.messageProblem(''),'Message is empty');
  assert.equal(model.messageProblem('ok'),null);assert.equal(model.messageProblem('😀'.repeat(2000)),null,'emoji count as one character each');
  assert.equal(model.messageProblem('a'.repeat(2001)),'Message is too long');
});
test('conversation pages keep only the projected fields and reject malformed rows',()=>{
  const page=model.normalizeChatPage({items:[{...convo,email:'secret'}],nextCursor:{time:'2026-11-28T01:00:00Z',id:conv},summary});
  assert.deepEqual(page.items[0],convo);assert.equal('email' in page.items[0],false);
  for(const patch of [{state:'weird'},{unreadCount:-1},{peer:{...convo.peer,username:'bad name!'}},{lastMessage:{seq:0}}])assert.equal(model.normalizeChatPage({items:[{...convo,...patch}],nextCursor:null,summary}),null);
  assert.equal(model.normalizeChatPage({items:[convo,convo],nextCursor:null,summary}),null,'duplicate ids rejected');
  const gone=model.normalizeChatPage({items:[{...convo,peer:{id:null,username:null,displayName:'Deleted traveler',avatar:null,deleted:true}}],nextCursor:null,summary});
  assert.equal(gone.items[0].canSend,false,'cannot send to a deleted traveler');
});
test('message pages must be ascending, match the conversation, and hide clientMsgId on peer messages',()=>{
  const page=model.normalizeChatMessagePage({conversationId:conv,state:'active',items:[message,{...message,id:'40000000-0000-4000-8000-000000000002',seq:2,mine:false,clientMsgId:cid}],hasMore:false,lastSeq:2,lastReadSeq:2,peerReadSeq:1},conv);
  assert.equal(page.items[1].clientMsgId,null);
  assert.equal(model.normalizeChatMessagePage({conversationId:peer,state:'active',items:[],hasMore:false,lastSeq:0,lastReadSeq:0,peerReadSeq:null},conv),null);
  assert.equal(model.normalizeChatMessagePage({conversationId:conv,state:'active',items:[{...message,seq:2},{...message,seq:1}],hasMore:false,lastSeq:2,lastReadSeq:0,peerReadSeq:null},conv),null);
});
test('realtime signals accept ids + seq only',()=>{
  assert.deepEqual(model.normalizeChatSignal('chat.message',{conversationId:conv,seq:4,body:'leak'}),{event:'chat.message',conversationId:conv,seq:4});
  assert.equal(model.normalizeChatSignal('other',{conversationId:conv,seq:4}),null);assert.equal(model.normalizeChatSignal('chat.read',{conversationId:'x',seq:1}),null);
});
test('display list: server rows win over the outbox by clientMsgId; unsent ones follow in write order',()=>{
  const a=model.outboxItem({conversationId:conv},'first',cid,new Date('2026-11-28T01:00:00Z'));
  const b=model.outboxItem({conversationId:conv},'second','50000000-0000-4000-8000-000000000002',new Date('2026-11-28T01:00:01Z'));
  const shown=model.displayMessages([message],[b,a],conv);
  assert.equal(shown.length,2);assert.equal(shown[0].local,false);assert.equal(shown[1].body,'second');
  assert.deepEqual(model.displayMessages([],[model.outboxItem({targetId:peer},'hello',cid,new Date())],null).map(m=>m.body),['hello'],'first message to someone shows before a chat exists');
});

function harness(options={}){
  const calls=[];let listener,cleaned=0;
  const client={auth:{onAuthStateChange(fn){listener=fn;return {data:{subscription:{unsubscribe(){cleaned++;}}}};},async getUser(){return {data:{user:{id:options.identity??me}},error:null};}},
    rpc(name,args){calls.push({name,args});return {async abortSignal(){if(options.pending)return new Promise(()=>{});const reply=options.reply?.(name,args);return reply??{data:null,error:null};}};}};
  const queries=load('src/lib/chat/queries.ts',{'../supabase/client':{supabase:options.clientNull?null:client},'../discovery/model':discovery,'./model':model,__setTimeout:(fn,delay)=>setTimeout(fn,options.timeout??delay)});
  return {port:()=>queries.chatPort(me),calls,cleaned:()=>cleaned,switchUser:id=>listener('SIGNED_IN',{user:{id}})};
}
const signal=()=>new AbortController().signal;
test('list and messages call the exact RPCs and pass the cursor as JSON text',async()=>{
  const h=harness({reply:name=>name==='list_chat_conversations'?{data:{items:[convo],nextCursor:null,summary},error:null}:{data:{conversationId:conv,state:'active',items:[message],hasMore:false,lastSeq:1,lastReadSeq:1,peerReadSeq:null},error:null}});
  const page=await h.port().list('chats',{time:'2026-11-28T01:00:00Z',id:conv},signal());assert.equal(page.items.length,1);
  assert.deepEqual(h.calls[0],{name:'list_chat_conversations',args:{folder:'chats',cursor:JSON.stringify({time:'2026-11-28T01:00:00Z',id:conv}),page_limit:30}});
  await h.port().messages(conv,{before:5,limit:500},signal());
  assert.deepEqual(h.calls[1],{name:'list_chat_messages',args:{conversation_id:conv,before_seq:5,after_seq:null,page_limit:100}});
  await assert.rejects(h.port().messages(conv,{before:5,after:1},signal()),/Invalid chat action/);assert.equal(h.calls.length,2);
});
test('send maps every argument, requires a matching clientMsgId back, and never calls with a blank body',async()=>{
  const h=harness({reply:(_n,args)=>({data:{conversationId:conv,state:'pending',replayed:false,message:{id:msg,clientMsgId:args.client_msg_id,seq:1,body:args.body,createdAt:'2026-11-28T01:00:00Z',mine:true}},error:null})});
  const result=await h.port().mutate({action:'send',targetId:peer,clientMsgId:cid,body:'hello'},signal());
  assert.equal(result.kind,'send');assert.equal(result.value.state,'pending');
  assert.deepEqual(h.calls[0].args,{action:'send',conversation_id:null,target_id:peer,client_msg_id:cid,body:'hello',up_to_seq:null,reason:null,details:null,message_ids:null});
  await assert.rejects(h.port().mutate({action:'send',conversationId:conv,clientMsgId:cid,body:'   '},signal()),/Invalid chat action/);assert.equal(h.calls.length,1);
  const wrong=harness({reply:()=>({data:{conversationId:conv,state:'active',replayed:false,message:{id:msg,clientMsgId:'50000000-0000-4000-8000-000000000009',seq:1,body:'x',createdAt:'2026-11-28T01:00:00Z',mine:true}},error:null})});
  await assert.rejects(wrong.port().mutate({action:'send',conversationId:conv,clientMsgId:cid,body:'x'},signal()),/Not sent yet/);
});
test('only fixed server texts reach the screen; anything else becomes a generic message',async()=>{
  const h=harness({reply:()=>({data:null,error:{code:'54000',message:'Wait for a reply before sending more messages.'}})});
  await assert.rejects(h.port().mutate({action:'send',conversationId:conv,clientMsgId:cid,body:'x'},signal()),/Wait for a reply/);
  const leak=harness({reply:()=>({data:null,error:{code:'XX000',message:'internal detail with private text'}})});
  await assert.rejects(leak.port().list('chats',null,signal()),err=>err.message==='Couldn’t load chats. Please retry.');
  await assert.rejects(leak.port().mutate({action:'accept',conversationId:conv},signal()),err=>err.message==='Not sent yet. It will retry.');
  const gone=harness({reply:()=>({data:null,error:{code:'PGRST202',message:'x'}})});await assert.rejects(gone.port().summary(signal()),/not available in this build/);
});
test('a different account signing in cancels the request; a hung request times out; signed-out is refused',async()=>{
  const h=harness({pending:true});const pending=h.port().summary(signal());await new Promise(setImmediate);h.switchUser(peer);
  await assert.rejects(pending,/cancelled/);assert.equal(h.cleaned(),1);
  const slow=harness({pending:true,timeout:5});await assert.rejects(slow.port().mutate({action:'read',conversationId:conv,upToSeq:3},signal()),/Not sent yet/);
  assert.throws(()=>harness({clientNull:true}).port(),/Sign in/);
  const other=harness({identity:peer});await assert.rejects(other.port().summary(signal()),/Sign in/);
});
test('read, block and report results are checked against the request',async()=>{
  const h=harness({reply:(_n,args)=>args.action==='read'?{data:{conversationId:conv,lastReadSeq:3,lastSeq:3},error:null}:args.action==='report'?{data:{conversationId:conv,reported:true},error:null}:{data:{conversationId:conv,state:'blocked'},error:null}});
  assert.deepEqual(await h.port().mutate({action:'read',conversationId:conv,upToSeq:3},signal()),{kind:'read',conversationId:conv,lastReadSeq:3,lastSeq:3});
  assert.deepEqual(await h.port().mutate({action:'block',conversationId:conv},signal()),{kind:'state',conversationId:conv,state:'blocked'});
  assert.equal((await h.port().mutate({action:'report',conversationId:conv,reason:'spam',messageIds:[msg]},signal())).kind,'report');
  await assert.rejects(h.port().mutate({action:'report',conversationId:conv,reason:'rude'},signal()),/Invalid chat action/);
});
