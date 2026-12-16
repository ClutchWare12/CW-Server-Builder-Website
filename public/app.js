const $=id=>document.getElementById(id);
let authorised=false,csrfToken="",currentRole="";
const rolePresets={gaming:[["Member","#5865F2"],["VIP","#F1C40F"],["Moderator","#9B59B6"],["Admin","#E74C3C"]],community:[["Member","#5865F2"],["Event Host","#1ABC9C"],["Moderator","#9B59B6"],["Admin","#E74C3C"]],support:[["Customer","#5865F2"],["Support","#1ABC9C"],["Moderator","#9B59B6"],["Admin","#E74C3C"]],blank:[]};
const presets={
 gaming:[["INFORMATION",["welcome","rules","announcements"],[]],["COMMUNITY",["general-chat","media","looking-for-group"],[]],["VOICE",[],["Gaming Lounge","Squad Room 1","Squad Room 2"]],["STAFF",["staff-chat","staff-logs"],[]]],
 community:[["START HERE",["welcome","rules","announcements","introductions"],[]],["COMMUNITY",["general-chat","media","suggestions","polls"],[]],["VOICE",[],["General Voice","Events Voice"]],["STAFF",["staff-chat","staff-logs"],[]]],
 support:[["INFORMATION",["welcome","rules","announcements"],[]],["SUPPORT",["open-a-ticket","customer-chat","orders"],[]],["STAFF",["staff-chat","ticket-logs","order-logs"],[]]],
 blank:[["WELCOME",["welcome","rules"],[]],["GENERAL",["general-chat"],[]],["VOICE",[],["General Voice"]]]
};
async function api(url,options={}){const method=String(options.method||"GET").toUpperCase();const securityHeaders=csrfToken&&method!=="GET"?{"X-CW-CSRF-Token":csrfToken}:{};const r=await fetch(url,{...options,headers:{"Content-Type":"application/json",...securityHeaders,...(options.headers||{})}});const d=await r.json().catch(()=>({error:"Unexpected server response"}));if(!r.ok)throw new Error(d.error||"Request failed");return d}
function readRoles(){return [...$("roleEditor").querySelectorAll(".role-row")].map(r=>({name:r.querySelector(".role-name").value.trim(),color:r.querySelector(".role-color").value})).filter(r=>r.name)}
function readLayout(){return [...$("categoryEditor").querySelectorAll(".category-card")].map(card=>({name:card.querySelector(".cat-name").value.trim(),textChannels:[...card.querySelectorAll(".text-list .channel-name")].map(x=>x.textContent),voiceChannels:[...card.querySelectorAll(".voice-list .channel-name")].map(x=>x.textContent),allowedRoles:[...card.querySelectorAll(".role-access input:checked")].map(x=>x.value)}))}
function make(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e}
function addRole(name="",color="#9B59B6"){
 const row=make("div","role-row"),field=make("input","role-name"),colour=make("input","role-color"),remove=make("button","remove-btn","Remove");
 field.maxLength=90;field.placeholder="Role name";field.value=name;colour.type="color";colour.value=color;remove.type="button";
 field.addEventListener("input",()=>{refreshRoleAccess();refreshPreview()});colour.addEventListener("input",()=>{refreshRoleAccess();refreshPreview()});
 remove.addEventListener("click",()=>{row.remove();refreshRoleAccess();refreshPreview()});row.append(field,colour,remove);$("roleEditor").append(row);refreshRoleAccess();
}
function refreshRoleAccess(){
 const roles=readRoles();
 document.querySelectorAll(".role-access").forEach(wrap=>{
  const chosen=new Set([...wrap.querySelectorAll("input:checked")].map(x=>x.value));wrap.innerHTML="";
  roles.forEach(role=>{const label=make("label","role-choice"),input=make("input"),dot=make("i"),name=make("span","",role.name);input.type="checkbox";input.value=role.name;input.checked=chosen.has(role.name);dot.style.background=role.color;label.append(input,dot,name);input.addEventListener("change",refreshPreview);wrap.append(label)});
  if(!roles.length)wrap.append(make("small","muted","Add roles above to set category access."));
 });
}
function channelEditor(kind,items){
 const section=make("div","channel-editor"),head=make("div","channel-editor-head",kind==="text"?"TEXT CHANNELS":"VOICE CHANNELS"),list=make("div",kind+"-list channel-list"),addrow=make("div","channel-add"),input=make("input"),button=make("button","btn btn-secondary btn-small","＋ Add");
 input.placeholder=kind==="text"?"e.g. announcements":"e.g. Gaming Lounge";input.maxLength=100;button.type="button";
 function draw(){list.innerHTML="";items.forEach((name,index)=>{const chip=make("div","channel-chip"),label=make("span","channel-name",name),remove=make("button","chip-remove","×");remove.type="button";remove.title="Remove "+name;remove.addEventListener("click",()=>{items.splice(index,1);draw();refreshPreview()});chip.append(label,remove);list.append(chip)});if(!items.length)list.append(make("small","muted","No channels added yet."))}
 const add=()=>{const value=input.value.trim().toLowerCase().replace(/\s+/g,"-");if(!value)return;if(items.some(x=>x.toLowerCase()===value)){input.value="";input.placeholder="Already added";return}if(items.length>=50){input.placeholder="Maximum 50";return}items.push(value);input.value="";draw();refreshPreview()};
 button.addEventListener("click",add);input.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();add()}});
 addrow.append(input,button);section.append(head,list,addrow);draw();return section;
}
function addCategory(name="",texts=[],voices=[],access=[]){
 const card=make("article","category-card"),top=make("div","category-top"),title=make("input","cat-name"),actions=make("div","category-actions"),up=make("button","icon-btn","↑"),down=make("button","icon-btn","↓"),duplicate=make("button","icon-btn","⧉"),remove=make("button","remove-btn","Remove"),body=make("div","category-body"),channels=make("div","channel-grid"),accessBlock=make("div","access-block"),accessHead=make("div","access-heading","CATEGORY VISIBILITY"),accessList=make("div","role-access");
 title.value=name;title.placeholder="Category name";title.maxLength=90;[up,down,duplicate,remove].forEach(b=>b.type="button");
 up.title="Move up";down.title="Move down";duplicate.title="Duplicate";
 const textEditor=channelEditor("text",texts),voiceEditor=channelEditor("voice",voices);
 channels.append(textEditor,voiceEditor);accessBlock.append(accessHead,accessList,make("small","muted","No roles selected means everyone can view this category."));
 remove.addEventListener("click",()=>{card.remove();refreshPreview()});
 up.addEventListener("click",()=>{if(card.previousElementSibling)card.parentNode.insertBefore(card,card.previousElementSibling);refreshPreview()});
 down.addEventListener("click",()=>{if(card.nextElementSibling)card.parentNode.insertBefore(card.nextElementSibling,card);refreshPreview()});
 duplicate.addEventListener("click",()=>addCategory(title.value+" COPY",texts.slice(),voices.slice(),access.slice()));
 title.addEventListener("input",refreshPreview);
 const toggle=make("button","icon-btn","⌄");toggle.type="button";toggle.title="Expand category";toggle.setAttribute("aria-expanded","false");toggle.addEventListener("click",()=>{const open=card.classList.toggle("expanded");toggle.textContent=open?"⌃":"⌄";toggle.setAttribute("aria-expanded",String(open));});top.append(title,actions);actions.append(up,down,duplicate,remove,toggle);if(name==="NEW CATEGORY"){card.classList.add("expanded");toggle.textContent="⌃";toggle.setAttribute("aria-expanded","true");}body.append(channels,accessBlock);card.append(top,body);$("categoryEditor").append(card);
 refreshRoleAccess();accessList.querySelectorAll("input").forEach(x=>x.checked=access.includes(x.value));refreshPreview();
}
function refreshPreview(){
 const roles=readRoles(),layout=readLayout(),count=layout.reduce((n,c)=>n+c.textChannels.length+c.voiceChannels.length,0);
 $("categorySummary").textContent=layout.length+" categories · "+count+" channels";
 $("previewRoles").textContent=roles.length;$("previewCategories").textContent=layout.length;$("previewChannels").textContent=count;
 const tree=$("liveTree");tree.innerHTML="";
 if(!layout.length){tree.append(make("div","muted","Your channel preview will appear here."));return}
 layout.forEach(cat=>{const group=make("div","preview-category"),heading=make("strong","",cat.name||"NEW CATEGORY");group.append(heading);cat.textChannels.forEach(n=>group.append(make("div","preview-channel","#  "+n)));cat.voiceChannels.forEach(n=>group.append(make("div","preview-channel","◖  "+n)));if(cat.allowedRoles.length)group.append(make("small","preview-access","VISIBLE TO · "+cat.allowedRoles.join(", ")));tree.append(group)});
}
function loadPreset(key){$("roleEditor").innerHTML="";$("categoryEditor").innerHTML="";(rolePresets[key]||[]).forEach(r=>addRole(...r));(presets[key]||[]).forEach(c=>addCategory(c[0],c[1].slice(),c[2].slice()));document.querySelectorAll(".template").forEach(b=>b.classList.toggle("active",b.dataset.preset===key));refreshPreview()}
document.querySelectorAll(".template").forEach(b=>b.addEventListener("click",()=>loadPreset(b.dataset.preset)));
$("addRole").addEventListener("click",()=>addRole("NEW ROLE","#9B59B6"));
$("addCategory").addEventListener("click",()=>addCategory("NEW CATEGORY",[],[]));
function renderLiveServer(data){
 $("liveServerStatus").textContent=data.name+" · "+Number(data.memberCount||0).toLocaleString()+" members · Updated "+new Date(data.updatedAt).toLocaleTimeString();
 $("liveChannelCount").textContent=data.channelCount;$("liveRoleCount").textContent=data.roleCount;
 const tree=$("liveServerTree");tree.innerHTML="";
 const addChannel=(parent,ch)=>parent.append(make("div","actual-channel",(ch.type==="voice"?"◖":ch.type==="forum"?"▤":ch.type==="announcement"?"📣":"#")+"  "+ch.name));
 if(data.uncategorised?.length){const group=make("section","actual-category");group.append(make("strong","","UNCATEGORISED"));data.uncategorised.forEach(c=>addChannel(group,c));tree.append(group)}
 (data.categories||[]).forEach(cat=>{const group=make("section","actual-category");group.append(make("strong","",cat.name));if(!cat.channels.length)group.append(make("small","muted","No channels"));cat.channels.forEach(c=>addChannel(group,c));tree.append(group)});
 const list=$("liveRoleList");list.innerHTML="";(data.roles||[]).forEach(role=>{const item=make("div","actual-role"),dot=make("i"),name=make("span","",role.name);dot.style.background=role.color||"#777";item.append(dot,name);list.append(item)});
}

async function loadModeration(){
 try{
  const data=await api("/api/mod/warnings"),list=$("modLog");list.innerHTML="";
  if(!data.logs.length){list.textContent="No moderation actions recorded yet.";return}
  data.logs.forEach(item=>{const row=make("article","mod-log-row"),head=make("div","mod-log-head"),action=make("strong","",item.action.toUpperCase()),date=make("small","",new Date(item.created_at).toLocaleString()),target=make("div","mod-log-target",item.target_tag||item.target_id),reason=make("p","",item.reason),by=make("small","mod-log-by","By "+item.actor_username+" · ID "+item.target_id);head.append(action,date);row.append(head,target,reason,by);list.append(row)});
 }catch(e){$("modLog").textContent=e.message}
}
$("modAction").addEventListener("change",()=>{$("durationWrap").classList.toggle("hidden",$("modAction").value!=="timeout")});
$("modForm").addEventListener("submit",async e=>{
 e.preventDefault();const btn=$("modForm").querySelector("button[type=submit]");btn.disabled=true;btn.textContent="Applying…";$("modResult").textContent="";
 try{const data=await api("/api/mod/action",{method:"POST",body:JSON.stringify({targetId:$("modTarget").value,action:$("modAction").value,durationMinutes:Number($("modDuration").value),reason:$("modReason").value})});$("modResult").textContent=data.message;$("modForm").reset();$("durationWrap").classList.add("hidden");await loadModeration()}
 catch(err){$("modResult").textContent=err.message}
 finally{btn.disabled=false;btn.textContent="Apply moderation action →"}
});
$("refreshMod").addEventListener("click",loadModeration);
async function refreshLiveServer(){const btn=$("refreshServer");btn.disabled=true;btn.textContent="Loading…";$("liveServerStatus").textContent="Fetching your Discord server…";try{renderLiveServer(await api("/api/server"))}catch(e){$("liveServerStatus").textContent=e.message}finally{btn.disabled=false;btn.textContent="↻ Refresh"}}
async function init(){
 try{const me=await api("/api/me");csrfToken=me.csrfToken||"";$("landing").classList.add("hidden");$("logout").classList.remove("hidden");$("dashboard").classList.remove("hidden");$("guildPill").textContent=me.guild?.name||"Discord server";authorised=!!me.authorised;const role=me.user?.role||"mod";currentRole=role;installBlueprintLibrary();installManagement();installBotCentre();installBotManagement();installPageNavigation();if(["owner","founder","cofounder"].includes(role)){$("licenseCentre").classList.remove("hidden");$("licenseNav").classList.remove("hidden");loadLicences()}if(["owner","founder","cofounder","admin","mod"].includes(role)){$("moderation").classList.remove("hidden");$("modNav").classList.remove("hidden");loadModeration()}if(role==="mod"){$("builder").classList.add("hidden");$("live-server").classList.add("hidden");$("liveNav").classList.add("hidden");$("denied").classList.add("hidden");}
 if(!authorised){$("denied").classList.remove("hidden");return}
 const s=await api("/api/status");$("botStatus").textContent=s.online?"ONLINE":"OFFLINE";$("members").textContent=Number(s.memberCount||0).toLocaleString();$("channels").textContent=s.channels;$("roles").textContent=s.roles;await refreshLiveServer();
 }catch(e){$("landing").classList.remove("hidden");if(e.message!=="Failed to fetch")$("loginError").textContent=e.message}
}
$("showLogin").addEventListener("click",()=>{$("loginForm").classList.remove("hidden");$("activateForm").classList.add("hidden");$("showLogin").classList.add("active");$("showActivate").classList.remove("active")});
$("showActivate").addEventListener("click",()=>{$("activateForm").classList.remove("hidden");$("loginForm").classList.add("hidden");$("showActivate").classList.add("active");$("showLogin").classList.remove("active")});
$("showRecovery").addEventListener("click",()=>{$("recoveryForm").classList.remove("hidden");$("loginForm").classList.add("hidden");$("activateForm").classList.add("hidden");$("recoveryError").textContent="";});
$("cancelRecovery").addEventListener("click",()=>{$("recoveryForm").classList.add("hidden");$("loginForm").classList.remove("hidden");});
$("recoveryForm").addEventListener("submit",async e=>{e.preventDefault();const btn=$("recoveryForm").querySelector('button[type="submit"]');btn.disabled=true;btn.textContent="Recovering device…";$("recoveryError").textContent="";try{await api("/auth/device-recover",{method:"POST",body:JSON.stringify({username:$("recoveryUsername").value,password:$("recoveryPassword").value,recoverySecret:$("recoverySecret").value})});location.reload()}catch(err){$("recoveryError").textContent=err.message}finally{btn.disabled=false;btn.textContent="Recover this browser →"}});

$("loginForm").addEventListener("submit",async e=>{e.preventDefault();const btn=$("loginForm").querySelector("button");btn.disabled=true;btn.textContent="Signing in…";$("loginError").textContent="";try{await api("/auth/login",{method:"POST",body:JSON.stringify({username:$("portalUsername").value,password:$("portalPassword").value})});location.reload()}catch(err){$("loginError").textContent=err.message}finally{btn.disabled=false;btn.innerHTML='Sign in <span>→</span>'}});
$("activateForm").addEventListener("submit",async e=>{e.preventDefault();const btn=$("activateForm").querySelector("button");btn.disabled=true;btn.textContent="Activating…";$("activateError").textContent="";try{await api("/auth/activate",{method:"POST",body:JSON.stringify({licenseKey:$("licenseKey").value,username:$("activateUsername").value,password:$("activatePassword").value})});location.reload()}catch(err){$("activateError").textContent=err.message}finally{btn.disabled=false;btn.innerHTML='Activate this device <span>→</span>'}});
async function loadLicences(){
 try{const data=await api("/api/licenses"),list=$("licenseList");list.innerHTML="";
  if(!data.licenses.length){list.textContent="No licences created yet.";return}
  data.licenses.forEach(item=>{const row=make("div","license-row"),info=make("div","license-info"),title=make("strong","",item.role.toUpperCase()+" · "+item.status.toUpperCase()),meta=make("small","",(item.activated_username?"Activated by "+item.activated_username:"Not activated")+" · "+new Date(item.created_at).toLocaleString()),revoke=make("button","remove-btn","Revoke");info.append(title,meta);row.append(info);if(item.status!=="revoked"&&["owner","founder"].includes(currentRole)){revoke.type="button";revoke.addEventListener("click",async()=>{if(!confirm("Revoke this licence?"))return;try{await api("/api/licenses/"+item.id+"/revoke",{method:"POST"});loadLicences()}catch(e){$("newLicenseResult").classList.remove("hidden");$("newLicenseResult").textContent=e.message}});row.append(revoke)}list.append(row)});
 }catch(e){$("licenseList").textContent=e.message}
}
$("createLicense").addEventListener("click",async()=>{const btn=$("createLicense"),result=$("newLicenseResult");btn.disabled=true;btn.textContent="Generating…";result.classList.add("hidden");try{const data=await api("/api/licenses",{method:"POST",body:JSON.stringify({role:$("newLicenseRole").value})});result.classList.remove("hidden");result.textContent="Copy this key now — it will not be shown again: "+data.key;loadLicences()}catch(e){result.classList.remove("hidden");result.textContent=e.message}finally{btn.disabled=false;btn.textContent="Generate licence"}});
$("logout").addEventListener("click",async()=>{try{await api("/auth/logout",{method:"POST"})}finally{location.reload()}});
$("refreshServer").addEventListener("click",refreshLiveServer);
$("build").addEventListener("click",()=>{
 if(!authorised)return;const layout=readLayout(),roles=readRoles(),result=$("result");result.classList.add("hidden");
 if(!layout.length||layout.some(c=>!c.name)){result.classList.remove("hidden");result.textContent="Give every category a name.";return}
 if(layout.some(c=>!c.textChannels.length&&!c.voiceChannels.length)){result.classList.remove("hidden");result.textContent="Every category needs at least one channel.";return}
 if(roles.length>25||layout.length>25||layout.some(c=>c.textChannels.length+c.voiceChannels.length>50)){result.classList.remove("hidden");result.textContent="Limit: 25 roles, 25 categories and 50 channels per category.";return}
 if(roles.some(r=>!/^.{1,90}$/.test(r.name))||new Set(roles.map(r=>r.name.toLowerCase())).size!==roles.length){result.classList.remove("hidden");result.textContent="Role names must be unique and between 1 and 90 characters.";return}
 $("confirmText").value="";$("modalError").textContent="";$("confirmModal").classList.remove("hidden");
});
$("closeModal").addEventListener("click",()=>$("confirmModal").classList.add("hidden"));
$("confirmBuild").addEventListener("click",async()=>{
 if($("confirmText").value.trim()!=="BUILD CW SERVER"){$("modalError").textContent="Type BUILD CW SERVER exactly.";return}
 const btn=$("confirmBuild");btn.disabled=true;btn.textContent="Building…";$("modalError").textContent="";
 try{const result=await api("/api/build",{method:"POST",body:JSON.stringify({categories:readLayout(),roles:readRoles(),confirmation:"BUILD CW SERVER"})});$("confirmModal").classList.add("hidden");$("result").classList.remove("hidden");$("result").textContent=result.message+(result.created?.length?" Created: "+result.created.join(", "):"");const s=await api("/api/status");$("channels").textContent=s.channels;$("roles").textContent=s.roles;await refreshLiveServer()}
 catch(e){$("modalError").textContent=e.message}
 finally{btn.disabled=false;btn.innerHTML='Confirm and build <span>→</span>'}
});
loadPreset("gaming");init();setInterval(()=>{if(authorised&&!document.hidden)refreshLiveServer()},45000);

function installBlueprintLibrary(){
 if(!["owner","founder","cofounder","admin"].includes(currentRole))return;
 const key="cw-blueprints-v1";
 const panel=make("section","panel");panel.id="blueprintLibrary";
 const heading=make("div","panel-heading"),intro=make("div");intro.append(make("h2","","Blueprint Library"),make("p","","Save and reload drafts on this browser. Nothing is applied to Discord automatically."));heading.append(intro);panel.append(heading);
 const name=make("input");name.placeholder="Blueprint name";name.maxLength=80;
 const save=make("button","btn btn-primary","Save current blueprint"),list=make("div","license-list"),status=make("p","muted");
 panel.append(name,save,status,list);document.querySelector(".studio-live-layout").after(panel);
 const nav=make("a","side-link","▤ Blueprint Library");nav.href="#blueprintLibrary";document.querySelector(".side-bottom").before(nav);
 function read(){try{const v=JSON.parse(localStorage.getItem(key)||"[]");return Array.isArray(v)?v:[]}catch{return []}}
 function write(v){try{localStorage.setItem(key,JSON.stringify(v));return true}catch{status.textContent="Browser storage unavailable.";return false}}
 function draw(){list.replaceChildren();const items=read();if(!items.length)list.append(make("p","muted","No saved blueprints yet."));
 items.forEach((item,i)=>{const row=make("div","license-row"),info=make("div","license-info"),load=make("button","btn btn-secondary","Load draft"),remove=make("button","remove-btn","Delete");info.append(make("strong","",item.name),make("small","",new Date(item.date).toLocaleString()));row.append(info,load,remove);list.append(row);
 load.onclick=()=>{if(!confirm("Replace the current draft with this saved blueprint?"))return;$("roleEditor").replaceChildren();$("categoryEditor").replaceChildren();item.roles.forEach(r=>addRole(r.name,r.color));item.categories.forEach(c=>addCategory(c.name,c.textChannels.slice(),c.voiceChannels.slice(),c.allowedRoles.slice()));document.querySelectorAll(".template").forEach(b=>b.classList.remove("active"));refreshPreview();$("builder").scrollIntoView();};
 remove.onclick=()=>{if(confirm("Delete this saved draft?")){const v=read();v.splice(i,1);if(write(v))draw()}};});}
 save.onclick=()=>{const n=name.value.trim();if(!n){status.textContent="Enter a blueprint name.";return}const v=read();if(v.length>=30){status.textContent="Maximum 30 saved drafts.";return}v.unshift({name:n,date:new Date().toISOString(),roles:readRoles(),categories:readLayout()});if(write(v)){status.textContent="Draft saved on this browser.";name.value="";draw()}};draw();
}

function installManagement(){
 if(!["owner","founder"].includes(currentRole))return;
 const root=document.querySelector(".workspace"),side=document.querySelector(".side-bottom");
 function panel(id,title,desc){const el=make("section","panel");el.id=id;const h=make("div","panel-heading"),d=make("div");d.append(make("h2","",title),make("p","",desc));h.append(d);el.append(h);root.querySelector("footer").before(el);const nav=make("a","side-link",title);nav.href="#"+id;side.before(nav);return el}
 function field(parent,label,tag="input"){const l=make("label","",label),e=make(tag);l.append(e);parent.append(l);return e}
 function button(parent,label,fn){const b=make("button","btn btn-primary",label);b.type="button";parent.append(b);b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){alert(e.message)}finally{b.disabled=false}};return b}
 function options(el,items){el.replaceChildren();items.forEach(i=>{const o=make("option","",i.name);o.value=i.id;el.append(o)})}
 const ch=panel("channelManager","Channel Manager","Rename or move existing channels. Existing permission overwrites are retained.");
 const cs=field(ch,"Channel","select"),cn=field(ch,"New name"),cp=field(ch,"Category","select");
 const ro=panel("roleManager","Role Manager","Edit existing role names and colours.");
 const rs=field(ro,"Role","select"),rn=field(ro,"New name"),rc=field(ro,"Colour");rc.type="color";
 const an=panel("announcementStudio","Announcement Studio","Send an embed using the connected builder bot.");
 const as=field(an,"Destination","select"),at=field(an,"Title"),ad=field(an,"Message","textarea");at.maxLength=256;ad.maxLength=4000;
 const bk=panel("serverBackups","Server Backups","Download a read-only JSON snapshot of roles, channels and permission overwrites. Does not include messages or automatic restore.");
 let snapshot;
 async function refresh(){snapshot=await api("/api/manage/snapshot");options(cs,snapshot.channels.filter(c=>![10,11,12].includes(c.type)));options(cp,[{id:"",name:"No category"},...snapshot.channels.filter(c=>c.type===4)]);options(rs,snapshot.roles.filter(r=>!r.managed&&r.id!==snapshot.guildId));options(as,snapshot.channels.filter(c=>[0,5].includes(c.type)));cs.onchange();rs.onchange()}
 cs.onchange=()=>{const c=snapshot?.channels.find(c=>c.id===cs.value);cn.value=c?.name||"";cp.value=c?.parentId||"";cp.disabled=c?.type===4};
 rs.onchange=()=>{const r=snapshot?.roles.find(r=>r.id===rs.value);rn.value=r?.name||"";rc.value=r?.color||"#000000"};
 button(ch,"Refresh channels",refresh);button(ch,"Apply channel changes",async()=>{if(!confirm("Apply changes to this Discord channel?"))return;await api("/api/manage/edit",{method:"POST",body:JSON.stringify({kind:"channel",id:cs.value,name:cn.value,...(!cp.disabled?{parentId:cp.value||null}:{})})});await refresh();await refreshLiveServer();alert("Channel updated.")});
 button(ro,"Refresh roles",refresh);button(ro,"Apply role changes",async()=>{if(!confirm("Apply changes to this Discord role?"))return;await api("/api/manage/edit",{method:"POST",body:JSON.stringify({kind:"role",id:rs.value,name:rn.value,color:rc.value})});await refresh();await refreshLiveServer();alert("Role updated.")});
 button(an,"Refresh destinations",refresh);button(an,"Send announcement",async()=>{if(!confirm("Send this announcement to the selected channel?"))return;await api("/api/manage/announcement",{method:"POST",body:JSON.stringify({id:as.value,title:at.value,description:ad.value})});alert("Announcement sent.")});
 button(bk,"Download server snapshot",async()=>{const data=await api("/api/manage/snapshot"),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"})),a=make("a");a.href=url;a.download="cw-server-"+Date.now()+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
}

function installPageNavigation(){
 const workspace=document.querySelector(".workspace"),links=[...document.querySelectorAll(".sidebar a.side-link")];
 const pages=[...workspace.children].filter(e=>e.matches("section,.studio-live-layout"));
 const overview=pages.filter(e=>e.id==="overview"||e.classList.contains("stats-grid"));
 function show(link){
  const target=document.getElementById(link.hash.slice(1));if(!target||target.classList.contains("hidden")||link.classList.contains("hidden"))return;
  const page=target.closest(".studio-live-layout")||target;
  pages.forEach(e=>{e.style.display=(page.id==="overview"?overview.includes(e):e===page)?"":"none"});
  links.forEach(a=>a.classList.toggle("active",a===link));window.scrollTo(0,0);
 }
 links.forEach(a=>a.addEventListener("click",e=>{e.preventDefault();show(a)}));
 show(links.find(a=>a.hash==="#overview"));
}

function installBotCentre(){
 if(!["owner","founder","cofounder","admin"].includes(currentRole))return;
 const root=document.querySelector(".workspace"),side=document.querySelector(".side-bottom");
 const panel=make("section","panel");panel.id="botCentre";
 panel.append(make("h2","","Bot Control Centre"),make("p","","Live connection status for your six independently hosted CW bots."));
 const nav=make("a","side-link","Bot Control Centre");nav.href="#botCentre";side.before(nav);root.querySelector("footer").before(panel);
 const grid=make("div","template-grid"),status=make("p","","Loading bot connections…"),refresh=make("button","btn btn-primary","Refresh status");panel.append(refresh,status,grid);
 async function load(){try{const bots=await api("/api/bots");grid.replaceChildren();for(const b of bots){const card=make("div","builder-section");card.append(make("h3","",b.name.charAt(0).toUpperCase()+b.name.slice(1)+" Bot"),make("strong","",b.online?"Online":b.configured?"Awaiting heartbeat":"Not configured"),make("p","",b.tag||"No bot identity reported"),make("small","",b.lastSeen?"Last seen: "+new Date(b.lastSeen).toLocaleString():"No heartbeat received"));grid.append(card)}status.textContent="Status refreshed."}catch(e){status.textContent=e.message}}
 refresh.onclick=load;load();setInterval(()=>{if(!document.hidden&&panel.style.display!=="none")load()},60000);
}

function installBotManagement(){
 if(!["owner","founder"].includes(currentRole))return;
 const specs={ticket:{list:[],close:["id"]},announcement:{list:[],send:["channel","message"],schedule:["channel","message","when"]},giveaway:{list:[],end:["id"]},vouch:{list:[]},order:{list:[]},welcome:{list:[],preview:[]}};
 const root=document.querySelector(".workspace"),side=document.querySelector(".side-bottom");
 for(const [bot,actions] of Object.entries(specs)){
 const title=bot[0].toUpperCase()+bot.slice(1)+" Manager",id="cwManage-"+bot,section=make("section","panel");section.id=id;section.append(make("h2","",title),make("p","","Actions run on the existing hosted bot."));
 const nav=make("a","side-link",title);nav.href="#"+id;side.before(nav);root.querySelector("footer").before(section);
 const output=make("pre","result");output.style.whiteSpace="pre-wrap";output.style.overflowWrap="anywhere";output.textContent="Choose an action.";
 for(const [action,fields] of Object.entries(actions)){const card=make("div","builder-section");card.append(make("h3","",action==="list"?"View records":action));const inputs={};for(const f of fields){const label=make("label","",({id:"Record ID",channel:"Discord channel ID",message:"Message",when:"Future ISO date/time (UTC)"})[f]);const input=make(f==="message"?"textarea":"input");label.append(input);card.append(label);inputs[f]=input}
 const button=make("button","btn btn-primary",action==="list"?"Load records":action);card.append(button);section.append(card);
 button.onclick=async()=>{if(action!=="list"&&!confirm("Run "+action+" on "+bot+" bot?"))return;button.disabled=true;output.textContent="Waiting for bot response…";try{const args=Object.fromEntries(fields.map(f=>[f,inputs[f].value]));const {id}=await api("/api/bots/"+bot+"/jobs",{method:"POST",body:JSON.stringify({action,args})});for(let i=0;i<45;i++){await new Promise(r=>setTimeout(r,2000));const job=await api("/api/bot-jobs/"+id);if(["done","failed"].includes(job.state)){output.textContent=JSON.stringify(job.result,null,2);return}}output.textContent="No result yet. Check the bot before retrying."}catch(e){output.textContent=e.message}finally{button.disabled=false}};
 }section.append(output);
 }
}
