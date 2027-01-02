import { appMobileTheme, lightPilotTheme } from './helpers/dark-pilot-harness.mjs';
import { buddyGeometryStub } from './helpers/buddy-geometry-stub.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';
// Execute the actual dependency-free shared theme in the component harness.
const noneBlocked = { ids: new Set() };
const mobileTheme = {};
new Function('exports', ts.transpileModule(readFileSync('src/theme/mobile-theme.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mobileTheme);

const realBadge={};new Function('exports',ts.transpileModule(readFileSync('src/lib/profile/badge.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(realBadge);
const jsx=(type,props)=>({type,props});
function accountMemory(clock=Date){const run=(file,require)=>{const exports={};new Function('require','exports','Date',ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(require,exports,clock);return exports;};const keys=run('src/lib/media/image-cache-key.ts');return run('src/lib/profile/account-memory.ts',name=>{assert.equal(name,'../media/image-cache-key');return keys;});}
const native=Object.fromEntries(['View','Text','Image','Pressable','FlatList','ScrollView','Modal','ActivityIndicator','RefreshControl'].map(n=>[n,n]));
native.StyleSheet={create:s=>s};let width=360;native.useWindowDimensions=()=>({width,height:800});
native.AppState={addEventListener:()=>({remove(){}})};
const colors={ink:'#153E35',paper:'#F5F3EC',white:'#FFFFFF',line:'#DEE2D7',muted:'#65736A',green:'#708454',pale:'#E5EBD9'};
const ui={colors,ui:{},Action:'Action',Message:'Message',LoadingCards:'LoadingCards'};
function hooks(){let slots=[],cursor=0,effects=[];return {
  react:{createElement:jsx,useState:init=>{let i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];},useRef:init=>{let i=cursor++;return slots[i]??={current:init};},
    useCallback:fn=>fn,useEffect:(fn,deps)=>{let i=cursor++;if(!slots[i]||deps.some((v,j)=>v!==slots[i][j])){slots[i]=deps;effects.push(fn);}}},
  render(fn){cursor=0;effects=[];const tree=fn();effects.forEach(f=>f());return tree;},
};}
const nameModule={};new Function('exports',ts.transpileModule(readFileSync('src/lib/profile/login-name.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(nameModule);
function load(path,modules={},react=hooks().react){
  modules={'@/lib/profile/login-name':nameModule,'@/hooks/use-draft-covers':{useDraftCovers:()=>draft=>draft.coverPath??null},...modules};
  modules={'@/lib/discovery/journey-feed-session':{journeyFeedSessions:{create:()=>null}},'@/lib/profile/badge':realBadge,...modules};
  modules={'@/lib/profile/account-memory':accountMemory(),'@expo/vector-icons/Feather':{__esModule:true,default:'Feather'},'./route-cover':{RouteCover:'RouteCover'},'@/lib/profile/route-cover':{coverOverlap:46},'@/hooks/use-cover-scroll':{useCoverScroll:onScroll=>({onCoverScroll:onScroll,coverShown:true})},...modules};
  modules={'@/components/notifications/push-cards':{PushReminderBar:'PushReminderBar'},'@/components/BuddyChatPanel':{BuddyChatPanel:'BuddyChatPanel'},'@/lib/chat/outbox-store':{clearChatOutbox:async()=>{}},'@/components/profile/profile-connections':{ProfileConnections:'ProfileConnections'},'@/components/profile/settings-list':{SettingsGroup:'SettingsGroup',SettingsInfo:'SettingsInfo',SettingsRow:'SettingsRow'},'@/components/safety/policy-links':{PolicyRows:'PolicyRows'},'@/components/journey/story-sheet':{StorySheet:'StorySheet'},'@/components/buddy/travel-preferences-settings':{TravelPreferencesSettings:'TravelPreferencesSettings'},'@/hooks/use-buddy-geometry':buddyGeometryStub,'@/lib/journey/trip-recovery-store':{tripPersistence:{clearUser:async()=>{}}},...modules};const exports={};const code=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  modules={'@/hooks/use-journey-buddy':{useBuddyScreen(state){buddyScreens.push(state);},useBuddyGreetingsReset:()=>()=>{},useBuddyPreference:()=>({loaded:true,enabled:false,error:null,setEnabled(){}})},...modules};
  new Function('require','exports','__DEV__',code)(name=>{ if (name === '@/components/notifications/notification-settings-row') return { NotificationSettingsRow: 'NotificationSettingsRow' }; if (name === '@/lib/media/photo-cache') return { clearPhotoCache: async () => {} }; if (name === '@/components/profile/delete-account-request') return { DeleteAccountRequest: 'DeleteAccountRequest' }; if (name === '@/components/safety/safety-settings') return { BlockedPeopleRow: 'BlockedPeopleRow' }; if (name === '@/hooks/use-blocked-creators') return { useBlockedCreators: () => noneBlocked, useBlockedHold: () => false }; if (name === '@/lib/safety/blocked-list') return { forgetBlocked: async () => {} }; if (name === '@/components/safety/profile-safety') return { useProfileSafety: () => ({ blocked: false, onMore: undefined, sheet: null, notice: null }) }; if (name === '@/lib/release-flags') return { messagesEnabled: () => true, buddyAiEnabled: () => false };  if (name === '@/theme/dark-pilot') return lightPilotTheme; if (name === '@/theme/mobile-theme') return appMobileTheme; return name==='@/theme/mobile-theme'?mobileTheme:name==='@/components/discovery/thumbnail-photo'?{ThumbnailPhoto:'JourneyPhoto'}:name==='./profile-styles'?load('src/components/profile/profile-styles.ts',{'@/components/discovery/ui':ui}):name==='react'?react:name==='@/components/delete-draft-action'?{DeleteDraftAction:'DeleteDraftAction'}:name==='@/lib/remix/model'?{draftRemixCredit:source=>source===undefined?'Remix of another journey':source===null?'Remixed from an original journey that is currently unavailable.':'Remix of '+source.title+' · by '+source.creatorName}:name==='@/components/branded-loading'?{BrandedLoading:'BrandedLoading'}:name==='@/components/art/journey-art'?{JourneyArt:'JourneyArt',StopArt:'StopArt'}:name==='@/lib/art/journey-art'?{artSeed:(id,stops)=>'seed:'+id+':'+(stops||[]).length}:name==='react/jsx-runtime'?{jsx,jsxs:jsx,Fragment:'Fragment'}:name==='react-native'?native:name.endsWith('.png')?1:name in modules?modules[name]:(()=>{throw Error(name);})(); },exports,false);return exports;}
function all(tree,type){if(!tree||typeof tree!=='object')return [];return [...(tree.type===type?[tree]:[]),...[tree.props?.children].flat(Infinity).flatMap(t=>all(t,type))];}
const uid='22222222-2222-4222-8222-222222222222';const journey={id:'real',title:'Hill journey',destination:'Ponmudi',cover:'https://test/cover.jpg',durationDays:1,stops:[{},{}]};
function shared(routes=[]){return load('src/components/profile/profile-ui.tsx',{'expo-router':{useFocusEffect:()=>{},useRouter:()=>({canGoBack:()=>true,back:()=>routes.push('back'),push:r=>routes.push(r)})},'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},'@/components/discovery/ui':ui,'@/components/discovery/journey-photo':{JourneyPhoto:'JourneyPhoto'},'@/lib/discovery/model':{journeyFacts:j=>j.durationDays+' day · '+j.stops.length+' stops'}});}

test('reference profile composition retains real identity/avatar, a compact avatar, and no owner buttons (Edit profile lives with the connections)',()=>{
  const routes=[],components=shared(routes);
  for(width of [320,360,393,412]){
    const tree=components.ProfileIdentity({name:'Real traveler',username:'real_user',bio:'Real bio',avatar:'https://test/avatar',count:1,owner:true});
    assert.equal(tree.props.style.borderWidth,undefined,'No box around the identity');assert.equal(all(tree,'RouteCover')[0].props.active,true);assert.equal(all(tree,'DiscoveryGlobe').length,0);assert.equal(all(tree,'JourneyPhoto')[0].props.uri,'https://test/avatar');
    assert.ok(all(tree,'Text').some(n=>n.props.children==='Real bio'));assert.ok(all(tree,'Text').some(n=>[n.props.children].flat().join('')==='@real_user'));
    assert.equal(all(tree,'Pressable').length,0,'No Edit profile / New journey buttons on the card');
    assert.ok(!all(tree,'Text').some(n=>['Edit profile','New journey'].includes(n.props.children)));assert.deepEqual(routes,[]);
    const avatar=all(tree,'View').find(n=>Array.isArray(n.props.style)&&n.props.style[1]?.width);assert.equal(avatar.props.style[1].width,width<360?84:92);
  }
  const visitor=components.ProfileIdentity({name:'Visitor',count:0});assert.equal(all(visitor,'Pressable').length,0);assert.equal(all(visitor,'JourneyPhoto').length,0);
});

test('profile journey and draft cards retain their routes, truthful facts and photo fallbacks',()=>{
  const routes=[],components=shared(routes);const card=components.ProfileJourneyCard({journey});
  assert.equal(all(card,'JourneyPhoto')[0].props.uri,journey.cover);const art=all(card,'JourneyPhoto')[0].props.fallback;assert.equal(art.type,'JourneyArt');assert.equal(art.props.seed,'seed:real:2');assert.equal(art.props.compact,true);assert.equal(art.props.accessibilityLabel,undefined,'Decorative inside the labelled card');card.props.onPress();assert.deepEqual(routes.at(-1),{pathname:'/journey/[id]',params:{id:'real'}});
  assert.ok(card.props.accessibilityLabel.includes('1 day · 2 stops'));
  assert.deepEqual(all(card,'Feather').map(n=>n.props.name),['calendar','map-pin']);
  assert.ok(all(card,'Text').some(n=>n.props.children===1));assert.ok(all(card,'Text').some(n=>n.props.children===2));
  const unknown=components.ProfileJourneyCard({journey:{...journey,durationDays:null,stops:[]}});
  assert.deepEqual(all(unknown,'Feather').map(n=>n.props.name),['map-pin'],'Unknown duration is omitted instead of displaying zero days');
  assert.ok(all(unknown,'Text').some(n=>n.props.children===0),'An empty journey truthfully shows zero stops');
  const draft=components.ProfileDraftCard({draft:{id:'private',title:'Real private draft'}});all(draft,'Pressable')[0].props.onPress();assert.deepEqual(routes.at(-1),{pathname:'/create',params:{draft:'private'}});
  assert.equal(all(draft,'JourneyPhoto').length,0,'No fabricated cover for title-only draft projection');
  assert.equal(all(components.ProfileDraftCard({draft:{id:'private',title:'With cover'},cover:'https://signed.test/c.jpg'}),'JourneyPhoto')[0].props.uri,'https://signed.test/c.jpg');
  const header=components.ProfileHeader({onSettings:()=>routes.push('settings')});all(header,'Pressable')[0].props.onPress();assert.equal(routes.at(-1),'back');all(header,'Pressable')[1].props.onPress();assert.equal(routes.at(-1),'settings');
  assert.equal(all(header,'Pressable').length,2,'Header only exposes working back and settings actions');
  const visitor=components.ProfileHeader({onSettings(){},onMore:()=>routes.push('more'),cover:true});assert.deepEqual(all(visitor,'Pressable').map(n=>n.props.accessibilityLabel),['Go back','Report or block this person']);
  all(visitor,'Pressable')[1].props.onPress();assert.equal(routes.at(-1),'more');assert.equal(all(visitor,'Image').length,0,'The cover bar has no app name');assert.equal(all(header,'Image').length,1);
});

const buddyScreens=[];
function accountHarness(initialParams={},memory=accountMemory()){const h=hooks(),routes=[],loaders=[],feedCalls=[];let params=initialParams;let auth={loading:false,session:{access_token:'token-owner',user:{id:uid,email:'private@example.test',user_metadata:{display_name:'Real owner'}}}},finish,fail=false,calls=0,cancels=0;const recoveryCleared=[],tripsCleared=[];
  let draftRefreshes=0;const draftState={data:[{id:'draft',title:'Actual draft'}],refresh(){draftRefreshes++;},retry(){},loading:false};const publishedState={data:{profile:null,journeys:[journey]},refresh(){},retry(){},loading:false};const savedState={data:[],refresh(){},retry(){},loading:false};let statsRefreshes=0;const statsState={data:{friends:3,followers:24,following:11},refresh(){statsRefreshes++;},retry(){},loading:false};
  const components=Object.fromEntries(['ProfileHeader','ProfileIdentity','ProfileCollections','ProfileDraftCard','ProfileJourneyCard'].map(n=>[n,n]));components.profileStyles=load('src/components/profile/profile-styles.ts',{'@/components/discovery/ui':ui}).profileStyles;
  const modules={'@/lib/profile/account-memory':memory,'expo-router':{useLocalSearchParams:()=>params,useRouter:()=>({push:r=>routes.push(r),setParams:update=>{params={...params,...update};}}),useFocusEffect:()=>{}},'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},'@/components/discovery/ui':ui,'@/components/profile/profile-ui':components,
    '@/lib/discovery/journey-feed-session':{journeyFeedSessions:{create:(...args)=>{feedCalls.push(args);return 'profile-session';}}},
    '@/hooks/session-context':{useSessionState:()=>auth},'@/hooks/action-intent':{useActionIntent:()=>({cancel(){cancels++;}})},
    '@/hooks/use-load':{useLoad:fn=>{loaders.push(fn);return [draftState,publishedState,savedState,statsState][(loaders.length-1)%4];}},
    '@/lib/remix/queries':{loadPrivateDrafts:async()=>draftState.data,withDraftSources:(drafts,cards)=>drafts.map(d=>d.sourceId&&cards.has(d.sourceId)?{...d,source:cards.get(d.sourceId)}:d)},'@/hooks/use-draft-credits':{useDraftCredits:()=>new Map()},'@/lib/profile/queries':{loadPublicProfile:async()=>null,loadPublishedProfileJourneys:async()=>[journey],loadProfileStats:async()=>null},
    '@/lib/profile/edit-queries':{loadOwnProfile:async()=>({id:uid,username:'real',displayName:'Real owner',bio:'',avatarPreview:null}),loadOwnProfileCached:async()=>({id:uid,username:'real',displayName:'Real owner',bio:'',avatarPreview:null})},'@/lib/discovery/model':{safePhoto:value=>value??null},'@/lib/auth/queries':{signOutAccount:()=>{calls++;return new Promise((resolve,reject)=>{finish=()=>fail?reject(Error('failure')):resolve();});}},
    '@/lib/social/saved-queries':{loadSavedJourneys:async()=>savedState.data},
    '@/lib/create/recovery-store':{creationRecovery:{clearUser:async user=>{recoveryCleared.push(user);}}},
    '@/lib/journey/trip-recovery-store':{tripPersistence:{clearUser:async user=>{tripsCleared.push(user);}}}};
  const {default:Screen}=load('src/app/account.tsx',modules,h.react);
  return {render:()=>h.render(Screen),routes,loaders,feedCalls,draftState,publishedState,savedState,statsState,statsRefreshes:()=>statsRefreshes,setParams:v=>params=v,setAuth:v=>auth=v,setFail:v=>fail=v,finish:()=>finish(),calls:()=>calls,cancels:()=>cancels,draftRefreshes:()=>draftRefreshes,recoveryCleared,tripsCleared};
}

test('Account tabs preserve private draft entry, published cards, settings actions and guarded sign-out failure',async()=>{
  const h=accountHarness();let tree=h.render(),list=all(tree,'FlatList')[0];assert.equal(list.props.data[0].kind,'published');assert.equal(list.props.numColumns,3);
  const authoritative=await h.loaders.at(-3)(new AbortController().signal);assert.equal(authoritative.profile.username,'real');assert.equal(authoritative.profile.displayName,'Real owner');
  let header=list.props.ListHeaderComponent;assert.equal(all(header,'ProfileIdentity')[0].props.name,'Real owner');assert.equal(all(header,'ProfileCollections')[0].props.publishedCount,1);assert.equal(all(header,'ProfileCollections')[0].props.draftCount,1);
  all(header,'ProfileCollections')[0].props.onSelect('published');tree=h.render();list=all(tree,'FlatList')[0];assert.equal(list.props.data[0].kind,'published');assert.equal(list.props.renderItem({item:list.props.data[0]}).type,'ProfileJourneyCard');
  all(tree,'ProfileHeader')[0].props.onSettings();tree=h.render();assert.equal(all(tree,'Modal')[0].props.visible,true);
  const signOut=all(tree,'Action').find(n=>n.props.label==='Sign out');assert.equal(signOut.props.secondary,true);h.setFail(true);signOut.props.onPress();signOut.props.onPress();assert.equal(h.calls(),1);assert.equal(h.cancels(),1);
  tree=h.render();assert.equal(all(tree,'Action').find(n=>n.props.label==='Signing out…').props.disabled,true);h.finish();await new Promise(setImmediate);tree=h.render();assert.ok(all(tree,'Text').some(n=>n.props.accessibilityRole==='alert'));
  assert.deepEqual(h.recoveryCleared,[],'A failed sign-out keeps unsaved Create recovery');assert.deepEqual(h.tripsCleared,[],'and the unfinished trip copy');
  h.setFail(false);all(tree,'Action').find(n=>n.props.label==='Sign out').props.onPress();h.finish();await new Promise(setImmediate);assert.equal(all(h.render(),'Modal')[0].props.visible,false);
  assert.deepEqual(h.recoveryCleared,[uid],'Sign-out clears only the signed-out user recovery copies');
  assert.deepEqual(h.tripsCleared,[uid],'Sign-out clears the signed-out user unfinished trip copy');
});
const ownDetails={id:uid,username:'real',displayName:'Real owner',bio:null,avatar:'https://test/now.jpg',hasPhoto:true};
const loginDetails={loading:false,session:{access_token:'t',user:{id:uid,user_metadata:{display_name:'Old login name',avatar_url:'https://login.test/old.jpg',bio:'Old bio'}}}};
const identity=h=>all(all(h.render(),'FlatList')[0].props.ListHeaderComponent,'ProfileIdentity')[0].props;
test('Account shows the Google name when neither a saved nor a typed name exists',()=>{
  const h=accountHarness();h.setAuth({loading:false,session:{access_token:'t',user:{id:uid,user_metadata:{full_name:' Asha Example '}}}});assert.equal(identity(h).name,'Asha Example');
  h.setAuth({loading:false,session:{access_token:'t',user:{id:uid,user_metadata:{}}}});assert.equal(identity(h).name,'Traveler');
});
test('Account never shows login details while the profile loads; a settled profile wins, also without a bio or a working photo',()=>{
  const h=accountHarness();h.setAuth(loginDetails);h.publishedState.data=null;h.publishedState.loading=true;
  let shown=identity(h);assert.equal(shown.pending,true);assert.equal(shown.avatar,null);assert.equal(shown.bio,null);assert.notEqual(shown.name,'Old login name');
  h.publishedState.loading=false;h.publishedState.data={profile:{...ownDetails,avatar:null},journeys:[journey]};
  shown=identity(h);assert.equal(shown.pending,false);assert.equal(shown.name,'Real owner');assert.equal(shown.bio,null,'A removed bio does not come back');assert.equal(shown.avatar,null,'An unavailable photo is not replaced by the login photo');
  h.publishedState.data={profile:{...ownDetails,avatar:null,hasPhoto:false},journeys:[]};assert.equal(identity(h).avatar,'https://login.test/old.jpg','No profile photo yet: the login photo is fine');
});
test('a reopened Account shows the last details, journeys and counts at once; another account never sees them',async()=>{
  const memory=accountMemory(),first=accountHarness({},memory);first.render();
  await first.loaders[1](new AbortController().signal);const gone=new AbortController();gone.abort();
  memory.rememberAccount(uid,{profile:ownDetails,stats:{friends:3,followers:24}});
  const h=accountHarness({},memory);h.setAuth(loginDetails);for(const state of [h.publishedState,h.statsState]){state.data=null;state.loading=true;}
  let shown=identity(h);assert.equal(shown.pending,false);assert.equal(shown.name,'Real owner');assert.equal(shown.avatar,'https://test/now.jpg');assert.deepEqual(shown.connections.props.stats,{journeys:1,friends:3,followers:24});
  assert.equal(all(h.render(),'FlatList')[0].props.data.length,1);
  const other='99999999-9999-4999-8999-999999999999';h.setAuth({loading:false,session:{access_token:'t',user:{id:other,user_metadata:{}}}});
  shown=identity(h);assert.equal(shown.pending,true);assert.equal(shown.avatar,null);assert.equal(all(h.render(),'FlatList')[0].props.data.length,0);
  memory.forgetAccount();await first.loaders[1](gone.signal);assert.deepEqual(memory.recallAccount(uid),{},'A load that ends after leaving is not remembered');
});
test('remembered details expire before their photo links do, and new counts do not extend them',()=>{
  let now=0;const memory=accountMemory({now:()=>now}),minute=60000;
  memory.rememberAccount(uid,{profile:ownDetails});now=49*minute;memory.rememberAccount(uid,{stats:{friends:1,followers:1}});
  assert.equal(memory.recallAccount(uid).profile,ownDetails);assert.deepEqual(memory.recallAccount(undefined),{});now=51*minute;assert.deepEqual(memory.recallAccount(uid),{});
});
test('a refresh keeps the link of the same photo until it is old, and takes a changed photo at once',()=>{
  let now=0;const memory=accountMemory({now:()=>now}),minute=60000,link=(file,token)=>'https://project.example.test/storage/v1/object/sign/profile-avatars/me/'+file+'?token='+token;
  const load=(file,token,name='A')=>{memory.rememberAccount(uid,{profile:{...ownDetails,displayName:name,avatar:link(file,token)}});return memory.recallAccount(uid).profile;};
  load('one.jpg','1');now=30*minute;let shown=load('one.jpg','2','B');assert.equal(shown.avatar,link('one.jpg','1'));assert.equal(shown.displayName,'B','Other details are still updated');
  now=51*minute;assert.deepEqual(memory.recallAccount(uid),{},'A kept link does not become younger');assert.equal(load('one.jpg','3').avatar,link('one.jpg','3'));
  assert.equal(load('two.jpg','4').avatar,link('two.jpg','4'));
  now=90*minute;assert.equal(memory.recallAccount(uid).profile.avatar,link('two.jpg','4'),'A new photo starts a new age');
});
test('the waiting identity holds its place with grey shapes and no invented name',()=>{
  const tree=shared().ProfileIdentity({name:'Traveler',pending:true});
  assert.equal(all(tree,'JourneyPhoto').length,0);assert.equal(all(tree,'Text').length,0);assert.ok(all(tree,'View').some(n=>n.props.accessibilityLabel==='Loading your profile'));
});
test('Account gates private content while signed out/loading and preserves draft failure/empty recovery',()=>{
  const h=accountHarness({collection:'drafts'});h.setAuth({loading:true,session:null});assert.equal(all(h.render(),'FlatList').length,0);
  h.setAuth({loading:false,session:null});let tree=h.render();assert.equal(all(tree,'FlatList').length,0);all(tree,'Message')[0].props.retry();assert.equal(h.routes.at(-1),'/auth');
  h.setAuth({loading:false,session:{user:{id:uid,user_metadata:{}}}});h.draftState.data=[];h.draftState.error='Offline';tree=h.render();let list=all(tree,'FlatList')[0];assert.equal(list.props.ListEmptyComponent.props.body,'Offline');
  h.draftState.error=null;list=all(h.render(),'FlatList')[0];assert.equal(list.props.ListEmptyComponent.props.title,'No private drafts yet');assert.match(list.props.ListEmptyComponent.props.body,/save your journey privately/);assert.equal(list.props.ListEmptyComponent.props.action,'Start a journey');list.props.ListEmptyComponent.props.retry();assert.equal(h.routes.at(-1),'/create');
});

test('Buddy stays off the Account profile, with settings open or closed',()=>{
  const h=accountHarness(),tree=h.render();assert.equal(buddyScreens.at(-1).suppressed,true);
  all(tree,'ProfileHeader')[0].props.onSettings();h.render();assert.equal(buddyScreens.at(-1).suppressed,true);
});
test('Account settings are three short groups with sign out and deletion set apart at the end',()=>{
  const h=accountHarness();all(h.render(),'ProfileHeader')[0].props.onSettings();let tree=h.render(),modal=all(tree,'Modal')[0];
  assert.deepEqual(all(modal,'SettingsGroup').map(n=>n.props.title),['Account','Buddy','About']);
  const [account,buddy,about]=all(modal,'SettingsGroup');
  assert.equal(all(account,'SettingsInfo')[0].props.label,'private@example.test');assert.equal(all(account,'BlockedPeopleRow')[0].props.userId,uid);
  assert.equal(all(buddy,'SettingsInfo')[0].props.children.props.accessibilityLabel,'Buddy','The switch sits on its own row');assert.deepEqual(all(buddy,'SettingsRow').map(n=>n.props.label),['Travel preferences','Guide me','Show Buddy greetings again']);
  assert.equal(all(about,'PolicyRows').length,1);
  assert.deepEqual(all(modal,'Action').map(n=>n.props.label),['Sign out'],'Create Journey and Refresh drafts live elsewhere');assert.equal(all(modal,'DeleteAccountRequest').length,1);
  const sheet=()=>all(all(h.render(),'Modal')[0],'StorySheet')[0];assert.equal(sheet().props.visible,false,'Preferences stay folded away');
  all(buddy,'SettingsRow')[0].props.onPress();assert.equal(sheet().props.visible,true);assert.equal(all(sheet(),'TravelPreferencesSettings').length,1);sheet().props.onClose();assert.equal(sheet().props.visible,false);
});
test('signed-out settings offer sign in, Buddy and policies only',()=>{
  const h=accountHarness();h.setAuth({loading:false,session:null});const modal=all(h.render(),'Modal')[0];
  assert.deepEqual(all(modal,'SettingsGroup').map(n=>n.props.title),['Buddy','About']);assert.deepEqual(all(modal,'SettingsRow').map(n=>n.props.label),['Guide me','Show Buddy greetings again']);
  assert.equal(all(modal,'DeleteAccountRequest').length,0);const signIn=all(modal,'Action');assert.deepEqual(signIn.map(n=>n.props.label),['Sign in or register']);signIn[0].props.onPress();assert.equal(h.routes.at(-1),'/auth');
});
test('public Profile exposes only published data and gates owner tab navigation',()=>{
  const routes=[];let viewer=null,state={data:{profile:{id:uid,username:'real',displayName:'Actual creator',avatar:null,bio:'Bio'},journeys:[journey]}};
  const modules={'expo-router':{useFocusEffect:()=>{},useRouter:()=>({push:r=>routes.push(r)}),useLocalSearchParams:()=>({username:'real'})},'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},'@/components/discovery/ui':ui,
    '@/components/profile/profile-ui':{ProfileHeader:'ProfileHeader',ProfileIdentity:'ProfileIdentity',ProfileJourneyCard:'JourneyCard',ProfileCollections:'ProfileCollections',profileStyles:{}},
    '@/hooks/session-context':{useSessionState:()=>({session:viewer?{user:{id:viewer}}:null})},'@/hooks/use-load':{useLoad:()=>state},'@/lib/profile/queries':{loadPublicProfile(){},loadProfileStats(){}}};
  const {default:Screen}=load('src/app/profile/[username].tsx',modules);let tree=Screen(),list=all(tree,'FlatList')[0];let tabs=all(list.props.ListHeaderComponent,'ProfileCollections')[0];assert.deepEqual([...tabs.props.items],['published'],'Visitors see public collections only');tabs.props.onSelect('drafts');tabs.props.onSelect('saved');assert.equal(routes.length,0);
  viewer=uid;list=all(Screen(),'FlatList')[0];tabs=all(list.props.ListHeaderComponent,'ProfileCollections')[0];assert.deepEqual([...tabs.props.items],['published','saved','drafts']);tabs.props.onSelect('drafts');assert.deepEqual(routes.at(-1),{pathname:'/account',params:{collection:'drafts'}});
  const card=list.props.renderItem({item:journey,index:0});assert.equal(card.props.edgeToEdge,true,'Same edge-to-edge grid as Account');
  state={data:null,error:'Offline',retry(){}};assert.equal(all(Screen(),'Message')[0].props.body,'Offline');state={loading:true};assert.equal(all(Screen(),'BrandedLoading').length,1);
});


test('collection tiles use loaded counts, distinguish unknown from zero and select the matching list',()=>{
  const {ProfileCollections}=shared();let selected;
  const tree=ProfileCollections({publishedCount:9,draftCount:0,savedCount:2,selected:'drafts',onSelect:value=>selected=value});
  const buttons=all(tree,'Pressable');assert.equal(buttons.length,3);assert.ok(buttons.every(n=>n.props.accessibilityRole==='tab'));
  assert.deepEqual(all(tree,'Feather').map(n=>n.props.name),['grid','bookmark','edit']);
  assert.equal(all(tree,'Text').length,0,'Collection selectors show icons with spoken labels');
  assert.equal(buttons[0].props.accessibilityLabel,'Published journeys, 9');
  assert.equal(buttons[2].props.accessibilityLabel,'Private drafts, 0');
  buttons[0].props.onPress();assert.equal(selected,'published');buttons[1].props.onPress();assert.equal(selected,'saved');buttons[2].props.onPress();assert.equal(selected,'drafts');
  assert.equal(buttons[2].props.accessibilityState.selected,true);
  assert.equal(ProfileCollections({publishedCount:9,draftCount:null,selected:'published',items:['published'],onSelect(){}}),null,'A visitor has nothing to switch between, so no strip');
  const unknown=ProfileCollections({publishedCount:null,draftCount:null,selected:'drafts',onSelect(){}});
  assert.ok(all(unknown,'Pressable').every(n=>n.props.accessibilityLabel.includes('count unavailable')));
});
test('account card has no Create/Edit buttons (stamps and bottom navigation own them) and deletion refreshes drafts and announces success',()=>{
  const h=accountHarness({collection:'drafts'});let list=all(h.render(),'FlatList')[0],header=list.props.ListHeaderComponent;
  assert.equal(all(header,'ProfileIdentity')[0].props.onCreate,undefined);assert.equal(all(header,'ProfileIdentity')[0].props.owner,undefined);assert.deepEqual(h.routes,[]);
  const card=list.props.renderItem({item:list.props.data[0]});assert.equal(card.type,'ProfileDraftCard');
  assert.equal(h.draftRefreshes(),0);card.props.onDeleted();assert.equal(h.draftRefreshes(),1);
  list=all(h.render(),'FlatList')[0];assert.ok(all(list.props.ListHeaderComponent,'Text').some(n=>n.props.children==='Draft deleted.'));
  all(list.props.ListHeaderComponent,'ProfileCollections')[0].props.onSelect('published');
  assert.equal(all(h.render(),'FlatList')[0].props.data[0].kind,'published');
});

test('Account grid opens the selected post in exact collection order and keeps Saved separate from published',()=>{
  const h=accountHarness();
  h.publishedState.data.journeys=[{...journey,id:'post-c'},{...journey,id:'post-a'},{...journey,id:'post-b'}];
  let list=all(h.render(),'FlatList')[0];
  assert.equal(list.props.contentContainerStyle.paddingHorizontal,undefined,'Grid reaches the screen edges');
  assert.equal(list.props.ListHeaderComponent.props.style.paddingHorizontal,16,'Profile identity and icons keep their inset');
  assert.equal(list.props.columnWrapperStyle.gap,0);
  for(const index of [0,1,2,3,4]) {
    const tile=list.props.renderItem({item:list.props.data[index%3],index});
    assert.deepEqual(tile.props.separators,{left:index%3!==0,top:index>=3});
  }
  list.props.renderItem({item:list.props.data[1]}).props.onPress();
  assert.deepEqual(h.feedCalls.at(-1),[['post-c','post-a','post-b'],'post-a',uid,{fullCollection:true}]);
  assert.deepEqual(h.routes.at(-1),{pathname:'/journey-feed',params:{session:'profile-session'}});
  assert.equal(all(list.props.ListHeaderComponent,'Text').some(n=>n.props.children==='My journeys'||n.props.children==='Your shared stories'),false);
  h.savedState.data=[{...journey,id:'saved-b'},{...journey,id:'saved-a'}];
  all(list.props.ListHeaderComponent,'ProfileCollections')[0].props.onSelect('saved');list=all(h.render(),'FlatList')[0];
  list.props.renderItem({item:list.props.data[1]}).props.onPress();
  assert.deepEqual(h.feedCalls.at(-1),[['saved-b','saved-a'],'saved-a',uid,{fullCollection:true}]);
  const {ProfileJourneyCard}=shared();
  const card=ProfileJourneyCard({journey,edgeToEdge:true,separators:{left:true,top:false},onPress:()=>h.routes.push('selected')});
  const style=Object.assign({},...card.props.style({pressed:false}).filter(Boolean));
  assert.equal(style.width,'33.333333%');assert.equal(style.flex,undefined);assert.equal(style.borderWidth,0);assert.equal(style.borderRadius,0);assert.equal(style.marginBottom,0);
  assert.equal(all(card,'JourneyPhoto')[0].props.fill,true);
  const image=all(card,'View').find(n=>Array.isArray(n.props.style)&&n.props.style.some(v=>v?.aspectRatio===4/5));assert.ok(image);
  const seam=all(card,'View').find(n=>Array.isArray(n.props.style)&&n.props.style[1]?.borderLeftWidth===1);
  assert.equal(seam.props.style[1].borderTopWidth,0,'Only interior column/row edges receive thin separators');
  card.props.onPress();assert.equal(h.routes.at(-1),'selected');
});
test('account draft deletion is contained within its card and forwards success without changing navigation',()=>{
  const {ProfileDraftCard}=shared();let deleted=0;
  const tree=ProfileDraftCard({draft:{id:'private',title:'Private draft'},onDeleted:()=>deleted++});
  assert.ok(tree.props.style.borderRadius);const action=all(tree,'DeleteDraftAction')[0];
  assert.equal(action.props.draft.id,'private');assert.equal(deleted,0);action.props.onDeleted();assert.equal(deleted,1);
});


test('long biography is bounded until explicitly expanded and full name remains accessible',()=>{
  const h=hooks();
  const components=load('src/components/profile/profile-ui.tsx',{'expo-router':{useRouter:()=>({push(){}})},'react-native-safe-area-context':{},'@/components/discovery/journey-photo':{},'@/lib/discovery/model':{}},h.react);
  const bio='Long biography content. '.repeat(20), name='A traveler with a long display name';
  const render=()=>h.render(()=>components.ProfileIdentity({name,bio,count:null}));
  let tree=render();assert.equal(all(tree,'Text').find(n=>n.props.children===bio).props.numberOfLines,2);
  const title=all(tree,'Text').find(n=>n.props.accessibilityRole==='header');assert.equal(title.props.accessibilityLabel,name);assert.equal(title.props.numberOfLines,2);
  all(tree,'Pressable')[0].props.onPress();tree=render();assert.equal(all(tree,'Text').find(n=>n.props.children===bio).props.numberOfLines,undefined);
  all(tree,'Pressable')[0].props.onPress();assert.equal(all(render(),'Text').find(n=>n.props.children===bio).props.numberOfLines,2);
});
test('B3: Buddy offers Continue editing only for a draft from a successful load, never a stale one after a failed refresh',()=>{
  const h=accountHarness();const draft=h.draftState.data[0];assert.ok(draft&&draft.id);
  buddyScreens.length=0;h.render();assert.deepEqual(buddyScreens.at(-1).resume,{id:draft.id,title:draft.title});
  h.draftState.error='Offline';buddyScreens.length=0;h.render();assert.equal(buddyScreens.at(-1).resume,undefined,'A failed refresh never offers the last-known draft');
  h.draftState.error=null;h.draftState.refreshing=true;buddyScreens.length=0;h.render();assert.equal(buddyScreens.at(-1).resume,undefined,'A running refresh never offers the last-known draft');h.draftState.refreshing=false;
  h.draftState.data=[];buddyScreens.length=0;h.render();assert.equal(buddyScreens.at(-1).resume,undefined,'No drafts: Buddy offers Start a new journey instead');
});

test('profile collections default to Journeys and explicit private collection links work on fresh and existing routes',()=>{
  const h=accountHarness();
  let list=all(h.render(),'FlatList')[0];
  assert.equal(list.props.data[0].kind,'published');assert.equal(list.props.numColumns,3);
  all(list.props.ListHeaderComponent,'ProfileCollections')[0].props.onSelect('drafts');
  assert.equal(all(h.render(),'FlatList')[0].props.numColumns,1);
  h.setParams({collection:'saved'});list=all(h.render(),'FlatList')[0];
  assert.equal(all(list.props.ListHeaderComponent,'ProfileCollections')[0].props.selected,'saved');
  h.setParams({collection:'drafts'});list=all(h.render(),'FlatList')[0];
  assert.equal(list.props.data[0].kind,'draft');assert.equal(list.props.numColumns,1);
  for(const collection of ['invalid',['drafts'],undefined]) {
    const invalid=accountHarness({collection});list=all(invalid.render(),'FlatList')[0];
    assert.equal(all(list.props.ListHeaderComponent,'ProfileCollections')[0].props.selected,'published');
  }
  list=all(h.render(),'FlatList')[0];all(list.props.ListHeaderComponent,'ProfileCollections')[0].props.onSelect('saved');
  list=all(h.render(),'FlatList')[0];assert.equal(all(list.props.ListHeaderComponent,'ProfileCollections')[0].props.selected,'saved');
  h.setParams({collection:'drafts'});list=all(h.render(),'FlatList')[0];assert.equal(all(list.props.ListHeaderComponent,'ProfileCollections')[0].props.selected,'drafts');
  list=all(h.render(),'FlatList')[0];assert.equal(all(list.props.ListHeaderComponent,'ProfileCollections')[0].props.selected,'drafts');
  const fresh=accountHarness({collection:'drafts'});
  assert.equal(all(fresh.render(),'FlatList')[0].props.data[0].kind,'draft');
  buddyScreens.length=0;h.render();assert.equal(buddyScreens.at(-1).suppressed,true);
  assert.equal(all(list.props.ListHeaderComponent,'View').some(n=>n.props.testID==='profile-buddy-grid'),false);
});

test('profile grid tiles keep an odd last item at column width and preserve full-title access and fallback art',()=>{
  const {ProfileJourneyCard}=shared();
  for(width of [320,393,900]) {
    const title='A very long journey title '.repeat(8);
    const tile=ProfileJourneyCard({journey:{...journey,title,cover:null,destination:'Destination not specified'}});
    const style=Object.assign({},...tile.props.style({pressed:false}).filter(Boolean));
    assert.equal(style.width,'31.5%');assert.equal(style.flex,undefined);
    assert.ok(tile.props.accessibilityLabel.includes(title));
    assert.equal(all(tile,'JourneyPhoto')[0].props.ratio,1);
    assert.equal(all(tile,'JourneyPhoto')[0].props.fallback.type,'JourneyArt');
    assert.ok(all(tile,'Text').some(n=>n.props.children===title&&n.props.numberOfLines===2));
    assert.equal(all(tile,'Text').some(n=>n.props.children==='Destination not specified'),false);
  }
});

function lifecycleHooks(){
  const slots=[];let cursor=0,effects=[];
  const memo=(fn,deps)=>{const i=cursor++;if(!slots[i]||deps.some((v,j)=>v!==slots[i].deps[j]))slots[i]={value:fn(),deps};return slots[i].value;};
  return {
    react:{createElement:jsx,useMemo:memo,useCallback:(fn,deps)=>memo(()=>fn,deps),useRef:initial=>{const i=cursor++;return slots[i]??={current:initial};},
      useState:initial=>{const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];},
      useEffect:(fn,deps)=>{const i=cursor++;if(!slots[i]||deps.some((v,j)=>v!==slots[i].deps[j])){slots[i]?.cleanup?.();const slot={deps};slots[i]=slot;effects.push(()=>{slot.cleanup=fn();});}}},
    render(fn){cursor=0;effects=[];const tree=fn();effects.forEach(fn=>fn());return tree;},
    dispose(){slots.forEach(slot=>slot?.cleanup?.());},
  };
}

test('Saved profile tab loads lazily, isolates token/accounts, aborts stale reads and recovers on retry/focus',async()=>{
  const h=lifecycleHooks(),requests=[];
  let auth={loading:false,error:null,session:{user:{id:uid},access_token:'token-a'}},focus,foreground,blur;
  const previousAppState=native.AppState;
  native.AppState={addEventListener:(_name,fn)=>{foreground=fn;return {remove(){foreground=null;}};}};
  const components=Object.fromEntries(['ProfileHeader','ProfileIdentity','ProfileCollections','ProfileDraftCard','ProfileJourneyCard'].map(name=>[name,name]));components.profileStyles={};
  const {useLoad}=load('src/hooks/use-load.ts',{},h.react);
  const Screen=load('src/app/account.tsx',{
    'expo-router':{useLocalSearchParams:()=>({}),useRouter:()=>({push(){},setParams(){}}),useFocusEffect:fn=>{focus=fn;}},
    'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},'@/components/discovery/ui':ui,
    '@/components/profile/profile-ui':components,'@/hooks/session-context':{useSessionState:()=>auth},
    '@/hooks/action-intent':{useActionIntent:()=>({cancel(){}})},'@/hooks/use-load':{useLoad},
    '@/lib/remix/queries':{loadPrivateDrafts:async()=>[],withDraftSources:rows=>rows},'@/hooks/use-draft-credits':{useDraftCredits:()=>new Map()},
    '@/lib/profile/queries':{loadPublishedProfileJourneys:async()=>[journey],loadProfileStats:async()=>null},
    '@/lib/profile/edit-queries':{loadOwnProfile:async()=>({id:auth.session?.user.id,displayName:'Owner'}),loadOwnProfileCached:async()=>({id:auth.session?.user.id,displayName:'Owner'})},
    '@/lib/discovery/model':{safePhoto:()=>null},'@/lib/auth/queries':{signOutAccount:async()=>{}},
    '@/lib/create/recovery-store':{creationRecovery:{clearUser:async()=>{}}},
    '@/lib/social/saved-queries':{loadSavedJourneys:(id,signal)=>new Promise((resolve,reject)=>requests.push({id,signal,resolve,reject}))},
  },h.react).default;
  const render=()=>h.render(Screen),list=tree=>all(tree,'FlatList')[0],tick=()=>new Promise(setImmediate);
  const choose=(tree,tab)=>all(list(tree).props.ListHeaderComponent,'ProfileCollections')[0].props.onSelect(tab);
  try {
    render();await tick();let tree=render();assert.equal(requests.length,0);const initialFocus=focus;
    choose(tree,'saved');tree=render();assert.equal(requests.length,1);assert.equal(list(tree).props.data.length,0);
    assert.equal(focus,initialFocus,'Selecting a collection does not re-run profile focus refresh or flicker the identity card');
    requests[0].resolve([{...journey,id:'saved-a'}]);await tick();tree=render();assert.equal(list(tree).props.data[0].journey.id,'saved-a');
    auth={...auth,session:{...auth.session,access_token:'token-a2'}};tree=render();
    assert.equal(list(tree).props.data.length,0,'Old-token results disappear synchronously');assert.equal(requests[0].signal.aborted,true);
    requests.at(-1).reject(Error('Saved offline'));await tick();tree=render();assert.equal(all(list(tree).props.ListEmptyComponent,'Message')[0].props.body,'Saved offline');
    all(list(tree).props.ListEmptyComponent,'Message')[0].props.retry();tree=render();requests.at(-1).resolve([]);await tick();tree=render();assert.equal(all(list(tree).props.ListEmptyComponent,'Message')[0].props.title,'No saved journeys yet');
    blur=focus();tree=render();const old=requests.at(-1);assert.equal(old.id,uid);
    const other='33333333-3333-4333-8333-333333333333';auth={loading:false,error:null,session:{user:{id:other},access_token:'token-b'}};
    tree=render();assert.equal(old.signal.aborted,true);assert.equal(list(tree).props.data.length,0);assert.equal(requests.at(-1).id,other);
    old.resolve([{...journey,id:'stale-account'}]);await tick();tree=render();assert.equal(list(tree).props.data.length,0);
    requests.at(-1).resolve([{...journey,id:'saved-b'}]);await tick();tree=render();assert.equal(list(tree).props.data[0].journey.id,'saved-b');
    const beforeResume=requests.length;foreground('background');render();assert.equal(requests.length,beforeResume);
    foreground('active');tree=render();assert.equal(requests.length,beforeResume+1,'Foreground refreshes only the visible Saved collection');
    auth={...auth,loading:true};tree=render();assert.equal(all(tree,'FlatList').length,0);assert.equal(requests.at(-1).signal.aborted,true);
    const count=requests.length;auth={...auth,loading:false,error:'Session uncertain'};tree=render();await tick();tree=render();
    assert.equal(requests.length,count);assert.equal(list(tree).props.data.length,0);
    auth={...auth,error:null};tree=render();const leaving=requests.at(-1);choose(tree,'published');render();assert.equal(leaving.signal.aborted,true);
    auth={loading:false,session:null};assert.equal(all(render(),'FlatList').length,0);
  } finally {blur?.();assert.equal(foreground,null);h.dispose();native.AppState=previousAppState;}
});

test('identity order: cover, photo, name with handle and level, bio, then the connections slot (counts + buttons)',()=>{
  const components=shared(),connections={type:'ProfileConnections',props:{}};
  const tree=components.ProfileIdentity({name:'Real traveler',username:'real_user',bio:'Real bio',badge:{label:'Trailblazer',level:3},connections});
  const kids=[tree.props.children].flat(Infinity).filter(Boolean);
  const at=pred=>kids.findIndex(pred);
  const connAt=at(n=>n===connections),bioAt=at(n=>n.type==='Text'&&n.props.children==='Real bio');
  assert.equal(all(kids[0],'RouteCover').length,1);assert.ok(bioAt>1&&connAt===bioAt+1,'bio, then connections (counts + buttons)');
  const labels=all(tree,'View').map(n=>n.props.accessibilityLabel).filter(Boolean);
  assert.ok(labels.includes('Traveller level: Trailblazer'));
  assert.equal(all(tree,'Text').some(t=>['Followers','Following','Buddies','Journeys'].includes(t.props.children)),false,'Counts are rendered by ProfileConnections, not the identity');
  const row=kids[2];assert.ok(all(row,'Text').some(t=>[t.props.children].flat().join('')==='@real_user'));assert.ok(all(row,'Text').some(t=>t.props.children==='Trailblazer'),'Level sits beside the handle');
  assert.deepEqual(all(row,'Feather').map(n=>n.props.name),['award']);
  assert.equal(all(components.ProfileIdentity({name:'N',badge:null}),'Feather').length,0,'No badge while journeys are loading');
});

test('visitor profile passes counts and level into the identity card and refreshes counts after Follow',()=>{
  const j=n=>({id:'j'+n,stops:[{},{}]}),journeys=[j(1),j(2)];let refreshes=0;
  const profile={id:uid,username:'real',displayName:'Actual creator',avatar:null,bio:null};
  const loads=[{data:{profile,journeys}},{data:{friends:3,followers:24,following:11},refresh(){refreshes++;}}];let n=0;
  const modules={'expo-router':{useFocusEffect:fn=>fn(),useRouter:()=>({push(){}}),useLocalSearchParams:()=>({username:'real'})},'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},'@/components/discovery/ui':ui,
    '@/components/profile/profile-ui':{ProfileHeader:'ProfileHeader',ProfileIdentity:'ProfileIdentity',ProfileJourneyCard:'JourneyCard',ProfileCollections:'ProfileCollections',profileStyles:{}},
    '@/components/profile/profile-connections':{ProfileConnections:'ProfileConnections'},
    '@/hooks/session-context':{useSessionState:()=>({session:null})},'@/hooks/use-load':{useLoad:()=>{const s=loads[n++%2];s.refresh??=()=>{};return s;}},'@/lib/profile/queries':{loadPublicProfile(){},loadProfileStats(){}}};
  const {default:Screen}=load('src/app/profile/[username].tsx',modules);
  const id=all(all(Screen(),'FlatList')[0].props.ListHeaderComponent,'ProfileIdentity')[0];
  assert.deepEqual(id.props.connections.props.stats,{journeys:2,friends:3,followers:24});assert.equal(id.props.stats,undefined);assert.equal(id.props.owner,undefined);assert.deepEqual(id.props.badge,{label:'Explorer',level:2});
  assert.equal(id.props.count,undefined);refreshes=0;
  id.props.connections.props.onChanged();assert.equal(refreshes,1,'Follow/Unfollow refreshes the counts');
  loads[1]={data:null,refresh(){}};n=0;assert.deepEqual(all(all(Screen(),'FlatList')[0].props.ListHeaderComponent,'ProfileIdentity')[0].props.connections.props.stats,{journeys:2,friends:null,followers:null},'Failed counts fall back to dashes without an error');
  loads[1]={data:{followers:24,following:11},refresh(){}};n=0;assert.deepEqual(all(all(Screen(),'FlatList')[0].props.ListHeaderComponent,'ProfileIdentity')[0].props.connections.props.stats,{journeys:2,friends:null,followers:24},'A missing friends key only blanks Buddies');
});

test('Account passes counts and level into the identity card; badge hidden while journeys load',()=>{
  const h=accountHarness();let id=all(all(h.render(),'FlatList')[0].props.ListHeaderComponent,'ProfileIdentity')[0];
  assert.deepEqual(id.props.connections.props.stats,{journeys:1,friends:3,followers:24});assert.deepEqual(id.props.badge,{label:'New Explorer',level:1});assert.equal(id.props.count,undefined);
  h.publishedState.data=null;id=all(all(h.render(),'FlatList')[0].props.ListHeaderComponent,'ProfileIdentity')[0];
  assert.equal(id.props.connections.props.stats.journeys,null);assert.equal(id.props.badge,null);
  h.statsState.data=null;id=all(all(h.render(),'FlatList')[0].props.ListHeaderComponent,'ProfileIdentity')[0];assert.equal(id.props.connections.props.stats.followers,null);assert.equal(id.props.connections.props.stats.friends,null);
  const before=h.statsRefreshes();id.props.connections.props.onChanged();
  assert.equal(h.statsRefreshes(),before+1);
});
