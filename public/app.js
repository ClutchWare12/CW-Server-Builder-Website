const $=id=>document.getElementById(id);
let authorised=false;
const rolePresets={gaming:[["Member","#5865F2"],["VIP","#F1C40F"],["Moderator","#9B59B6"],["Admin","#E74C3C"]],community:[["Member","#5865F2"],["Event Host","#1ABC9C"],["Moderator","#9B59B6"],["Admin","#E74C3C"]],support:[["Customer","#5865F2"],["Support","#1ABC9C"],["Moderator","#9B59B6"],["Admin","#E74C3C"]],blank:[]};
const presets={
gaming:[["INFORMATION","welcome,rules,announcements",""],["COMMUNITY","general-chat,media,looking-for-group",""],["VOICE","","Gaming Lounge,Squad Room 1,Squad Room 2"],["STAFF","staff-chat,staff-logs",""]],
community:[["START HERE","welcome,rules,announcements,introductions",""],["COMMUNITY","general-chat,media,suggestions,polls",""],["VOICE","","General Voice,Events Voice"],["STAFF","staff-chat,staff-logs",""]],
support:[["INFORMATION","welcome,rules,announcements",""],["SUPPORT","open-a-ticket,customer-chat,orders",""],["STAFF","staff-chat,ticket-logs,order-logs",""]],
blank:[["WELCOME","welcome,rules",""],["GENERAL","general-chat",""],["VOICE","","General Voice"]]
};
function readRoles(){return [...$("roleEditor").querySelectorAll(".role-row")].map(r=>({name:r.querySelector(".role-name").value.trim(),color:r.querySelector(".role-color").value.trim()})).filter(r=>r.name)}
function refreshRoleOptions(){
 const roles=readRoles();
 document.querySelectorAll(".role-access-list").forEach(list=>{
  const card=list.closest(".category-card");
  const selected=new Set([...list.querySelectorAll("input:checked")].map(x=>x.value));
  list.innerHTML="";
  if(!roles.length){const empty=document.createElement("small");empty.className="access-empty";empty.textContent="Create roles above to control who can see this category.";list.appendChild(empty);return}
  roles.forEach(role=>{
   const label=document.createElement("label");label.className="access-role";
   const input=document.createElement("input");input.type="checkbox";input.value=role.name;input.checked=selected.has(role.name);
   const dot=document.createElement("i");dot.style.background=role.color;
   const name=document.createElement("span");name.textContent=role.name;
   label.append(input,dot,name);input.addEventListener("change",refreshPreview);list.appendChild(label);
  });
 });
}
function addRole(name="",color="#9B59B6"){const row=document.createElement("div");row.className="role-row";row.innerHTML='<input class="role-name" maxlength="90" placeholder="Role name"><input class="role-color" type="color" value="#9B59B6" aria-label="Role colour"><button type="button" class="remove-category">Remove</button>';row.querySelector(".role-name").value=name;row.querySelector(".role-color").value=color;row.querySelector(".role-name").addEventListener("input",refreshRoleOptions);row.querySelector(".remove-category").addEventListener("click",()=>{row.remove();refreshRoleOptions()});$("roleEditor").appendChild(row);refreshRoleOptions()}
function drawChannelChips(editor){
 const hidden=editor.querySelector(".channel-data"),wrap=editor.querySelector(".channel-chips");
 const values=hidden.value.split(",").map(x=>x.trim()).filter(Boolean);wrap.innerHTML="";
 if(!values.length){const empty=document.createElement("span");empty.className="channel-empty";empty.textContent="No channels added yet";wrap.appendChild(empty)}
 values.forEach((value,index)=>{
  const chip=document.createElement("span");chip.className="channel-chip";
  const label=document.createElement("span");label.textContent=value;
  chip.draggable=true;chip.title="Drag to reorder";
  const remove=document.createElement("button");remove.type="button";remove.textContent="×";remove.title="Remove "+value;remove.setAttribute("aria-label","Remove "+value);
  remove.addEventListener("click",()=>{const next=hidden.value.split(",").map(x=>x.trim()).filter(Boolean);next.splice(index,1);hidden.value=next.join(", ");drawChannelChips(editor);refreshPreview()});
  chip.addEventListener("dragstart",e=>{chip.classList.add("channel-dragging");e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",String(index))});
  chip.addEventListener("dragend",()=>{chip.classList.remove("channel-dragging");wrap.querySelectorAll(".channel-chip").forEach(x=>x.classList.remove("channel-drop"))});
  chip.addEventListener("dragover",e=>{if(wrap.querySelector(".channel-dragging")){e.preventDefault();chip.classList.add("channel-drop")}});
  chip.addEventListener("dragleave",()=>chip.classList.remove("channel-drop"));
  chip.addEventListener("drop",e=>{e.preventDefault();const from=Number(e.dataTransfer.getData("text/plain")),to=index;const list=hidden.value.split(",").map(x=>x.trim()).filter(Boolean);if(Number.isInteger(from)&&from>=0&&from<list.length&&from!==to){const moved=list.splice(from,1)[0];list.splice(to,0,moved);hidden.value=list.join(", ");drawChannelChips(editor);refreshPreview()}});
  chip.append(label,remove);wrap.appendChild(chip);
 });
}
function addCategory(name="",text="",voice=""){
 const card=document.createElement("article");card.className="category-card";
 card.innerHTML='<div class="category-title"><div class="category-heading-main"><button type="button" class="drag-handle" title="Drag to reorder" aria-label="Drag category to reorder">⠿</button><span class="category-number"></span><div class="category-name-wrap"><span class="category-heading-label">CATEGORY</span><input class="cat-name" maxlength="90" placeholder="e.g. COMMUNITY & SOCIAL"></div></div><div class="category-actions"><span class="category-channel-count">0 channels</span><button type="button" class="move-up" title="Move up" aria-label="Move category up">↑</button><button type="button" class="move-down" title="Move down" aria-label="Move category down">↓</button><button type="button" class="duplicate-category" title="Duplicate" aria-label="Duplicate category">⧉</button><button type="button" class="collapse-category" title="Collapse" aria-label="Collapse category">⌃</button><button type="button" class="remove-category" title="Remove category">Remove</button></div></div><div class="category-fields"><div class="channel-field-grid"><div class="field channel-field"><label><span class="channel-type-icon">#</span> TEXT CHANNELS</label><small>Add channels individually. Reorder or remove them at any time.</small><div class="channel-chip-editor" data-channel-kind="text"><div class="channel-chips"></div><div class="channel-add-row"><input class="channel-add-input" maxlength="100" placeholder="e.g. announcements"><button type="button" class="channel-add-button">＋ Add</button></div><input class="text-channels channel-data" type="hidden"></div></div><div class="field channel-field"><label><span class="channel-type-icon">◖</span> VOICE CHANNELS</label><small>Give voice rooms clear names your members can recognise.</small><div class="channel-chip-editor" data-channel-kind="voice"><div class="channel-chips"></div><div class="channel-add-row"><input class="channel-add-input" maxlength="100" placeholder="e.g. Gaming Lounge"><button type="button" class="channel-add-button">＋ Add</button></div><input class="voice-channels channel-data" type="hidden"></div></div></div><div class="field access-field"><div class="access-heading"><div><label>WHO CAN SEE THIS CATEGORY?</label><small>Choose the roles that should have access. Leave blank for everyone.</small></div><span class="access-optional">ROLE ACCESS</span></div><div class="role-access-list"></div><p class="access-footnote">Selected roles can view this category. No selection means it stays public.</p></div></div>';
 card.querySelector(".cat-name").value=name;
 card.querySelector(".text-channels").value=text;card.querySelector(".voice-channels").value=voice;
 card.querySelectorAll(".channel-chip-editor").forEach(editor=>{
  const kind=editor.dataset.channelKind,hidden=editor.querySelector(".channel-data");
  const initial=(kind==="text"?text:voice).split(",").map(x=>x.trim()).filter(Boolean);
  hidden.value=initial.join(", ");drawChannelChips(editor);
  const add=()=>{const field=editor.querySelector(".channel-add-input"),value=field.value.trim();if(!value)return;const items=hidden.value.split(",").map(x=>x.trim()).filter(Boolean);if(items.some(x=>x.toLowerCase()===value.toLowerCase())){field.value="";field.placeholder="Already added";return}if(items.length>=50){field.value="";field.placeholder="Maximum 50 channels";return}items.push(value);hidden.value=items.join(", ");field.value="";drawChannelChips(editor);refreshPreview()};
  editor.querySelector(".channel-add-button").addEventListener("click",add);
  editor.querySelector(".channel-add-input").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();add()}});
 });
 card.querySelector(".drag-handle").draggable=true;
 card.querySelector(".drag-handle").addEventListener("dragstart",e=>{card.classList.add("is-dragging");e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain","cw-category")});
 card.querySelector(".drag-handle").addEventListener("dragend",()=>{card.classList.remove("is-dragging");document.querySelectorAll(".category-card").forEach(x=>x.classList.remove("drop-target"));renumber();refreshPreview()});
 card.addEventListener("dragover",e=>{if(document.querySelector(".is-dragging")){e.preventDefault();e.dataTransfer.dropEffect="move";card.classList.add("drop-target")}});
 card.addEventListener("dragleave",()=>card.classList.remove("drop-target"));
 card.addEventListener("drop",e=>{e.preventDefault();const dragged=document.querySelector(".is-dragging");if(dragged&&dragged!==card){const r=card.getBoundingClientRect();const after=e.clientY>r.top+r.height/2;card.parentNode.insertBefore(dragged,after?card.nextSibling:card);renumber();refreshPreview()}card.classList.remove("drop-target")});
 card.querySelector(".remove-category").addEventListener("click",()=>{card.remove();renumber();refreshPreview()});
 card.querySelector(".move-up").addEventListener("click",()=>{if(card.previousElementSibling)card.parentNode.insertBefore(card,card.previousElementSibling);renumber();refreshPreview()});
 card.querySelector(".move-down").addEventListener("click",()=>{if(card.nextElementSibling)card.parentNode.insertBefore(card.nextElementSibling,card);renumber();refreshPreview()});
 card.querySelector(".duplicate-category").addEventListener("click",()=>{const access=[...card.querySelectorAll(".role-access-list input:checked")].map(o=>o.value);addCategory(card.querySelector(".cat-name").value+" COPY",card.querySelector(".text-channels").value,card.querySelector(".voice-channels").value);const copy=$("categoryEditor").lastElementChild;copy.querySelectorAll(".role-access-list input").forEach(o=>o.checked=access.includes(o.value));refreshPreview()});
 card.querySelector(".collapse-category").addEventListener("click",e=>{card.classList.toggle("collapsed");e.currentTarget.textContent=card.classList.contains("collapsed")?"⌄":"⌃";e.currentTarget.title=card.classList.contains("collapsed")?"Expand category":"Collapse category"});
 card.querySelectorAll("input").forEach(x=>x.addEventListener("input",refreshPreview));
 $("categoryEditor").appendChild(card);renumber();refreshRoleOptions();refreshPreview();
}
function renumber(){[...$("categoryEditor").children].forEach((el,i)=>{el.querySelector(".category-number").textContent=String(i+1).padStart(2,"0");const t=el.querySelector(".text-channels")?.value.split(",").filter(x=>x.trim()).length||0;const v=el.querySelector(".voice-channels")?.value.split(",").filter(x=>x.trim()).length||0;el.querySelector(".category-channel-count").textContent=(t+v)+" "+((t+v)===1?"channel":"channels");el.querySelector(".move-up").disabled=i===0;el.querySelector(".move-down").disabled=i=== $("categoryEditor").children.length-1})}
function readLayout(){return [...$("categoryEditor").querySelectorAll(".category-card")].map(card=>({name:card.querySelector(".cat-name").value.trim(),textChannels:card.querySelector(".text-channels").value.split(",").map(x=>x.trim()).filter(Boolean),voiceChannels:card.querySelector(".voice-channels").value.split(",").map(x=>x.trim()).filter(Boolean),allowedRoles:[...card.querySelectorAll(".role-access-list input:checked")].map(o=>o.value)}))}
function refreshPreview(){const layout=readLayout(),count=layout.reduce((n,c)=>n+c.textChannels.length+c.voiceChannels.length,0);$("previewText").textContent=readRoles().length+" roles · "+layout.length+" categories · "+count+" channels";const summary=$("categorySummary");if(summary)summary.textContent=layout.length+" categories · "+count+" channels";renumber();const tree=$("liveTree");if(!tree)return;tree.innerHTML="";if(!layout.length){tree.textContent="Add a category to start your server.";return}layout.forEach(cat=>{const section=document.createElement("section");section.className="tree-category";const heading=document.createElement("div");heading.className="tree-heading";heading.textContent="▾ "+(cat.name||"NEW CATEGORY");section.appendChild(heading);const add=(name,type)=>{const line=document.createElement("div");line.className="tree-channel";line.textContent=(type==="voice"?"◖":"#")+" "+name;section.appendChild(line)};cat.textChannels.forEach(n=>add(n,"text"));cat.voiceChannels.forEach(n=>add(n,"voice"));if(cat.allowedRoles.length){const access=document.createElement("small");access.className="tree-access";access.textContent="VISIBLE TO · "+cat.allowedRoles.join(", ");section.appendChild(access)}tree.appendChild(section)})}
function loadPreset(key){$("categoryEditor").innerHTML="";$("roleEditor").innerHTML="";(rolePresets[key]||[]).forEach(r=>addRole(...r));presets[key].forEach(x=>addCategory(...x));document.querySelectorAll(".pick").forEach(b=>b.classList.toggle("active",b.dataset.preset===key));refreshPreview()}
document.querySelectorAll(".pick").forEach(b=>b.addEventListener("click",()=>loadPreset(b.dataset.preset)));
$("addCategory").addEventListener("click",()=>addCategory("NEW CATEGORY","",""));
$("addRole").addEventListener("click",()=>addRole("NEW ROLE","#9B59B6"));
async function api(url,options={}){const r=await fetch(url,{...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});const data=await r.json().catch(()=>({error:"Unexpected server response"}));if(!r.ok)throw new Error(data.error||"Request failed");return data}
function renderLiveServer(data){
 const status=$("liveServerStatus");status.textContent=data.name+" · "+Number(data.memberCount||0).toLocaleString()+" members · Updated "+new Date(data.updatedAt).toLocaleTimeString();
 $("liveChannelCount").textContent=data.channelCount;$("liveRoleCount").textContent=data.roleCount;
 const tree=$("liveServerTree");tree.innerHTML="";
 const addChannel=(parent,ch)=>{const line=document.createElement("div");line.className="actual-channel";const symbol=ch.type==="voice"?"◖":ch.type==="forum"?"▤":ch.type==="announcement"?"📣":"#";line.textContent=symbol+"  "+ch.name;parent.appendChild(line)};
 if(data.uncategorised?.length){const group=document.createElement("section");group.className="actual-category";const h=document.createElement("strong");h.textContent="UNCATEGORISED";group.appendChild(h);data.uncategorised.forEach(ch=>addChannel(group,ch));tree.appendChild(group)}
 (data.categories||[]).forEach(cat=>{const group=document.createElement("section");group.className="actual-category";const h=document.createElement("strong");h.textContent="▾  "+cat.name;group.appendChild(h);if(!cat.channels.length){const empty=document.createElement("small");empty.textContent="No channels";group.appendChild(empty)}cat.channels.forEach(ch=>addChannel(group,ch));tree.appendChild(group)});
 const roles=$("liveRoleList");roles.innerHTML="";(data.roles||[]).forEach(role=>{const item=document.createElement("div");item.className="actual-role";const dot=document.createElement("i");dot.style.background=role.color||"#777";const name=document.createElement("span");name.textContent=role.name;item.append(dot,name);roles.appendChild(item)});
}
async function refreshLiveServer(){
 const btn=$("refreshServer"),status=$("liveServerStatus");if(btn){btn.disabled=true;btn.textContent="Loading…"}status.textContent="Fetching your Discord server…";
 try{const data=await api("/api/server");renderLiveServer(data)}catch(e){status.textContent=e.message}
 finally{if(btn){btn.disabled=false;btn.textContent="↻ Refresh server"}}
}
async function init(){try{const me=await api("/api/me");$("loginPanel").classList.add("hidden");$("logout").classList.remove("hidden");$("dashboard").classList.remove("hidden");$("guildPill").textContent=me.guild?me.guild.name:"Bot connecting…";authorised=!!me.authorised;if(!authorised){$("denied").classList.remove("hidden");return}const s=await api("/api/status");$("botStatus").textContent=s.online?"ONLINE":"OFFLINE";$("members").textContent=s.memberCount;$("channels").textContent=s.channels;$("roles").textContent=s.roles;await refreshLiveServer()}catch(e){if(e.message!=="Failed to fetch"){$("loginPanel").classList.remove("hidden");$("loginError").textContent=e.message}}}
$("logout").addEventListener("click",async()=>{await api("/auth/logout",{method:"POST"});location.href="/"});
$("loginForm").addEventListener("submit",async e=>{e.preventDefault();const btn=$("loginForm").querySelector("button[type=submit]");btn.disabled=true;btn.textContent="Checking details…";$("loginError").textContent="";try{await api("/auth/login",{method:"POST",body:JSON.stringify({username:$("portalUsername").value,password:$("portalPassword").value,accessKey:$("portalAccessKey").value})});location.reload()}catch(err){$("loginError").textContent=err.message}finally{btn.disabled=false;btn.innerHTML="Unlock builder <b>→</b>"}});
$("build").addEventListener("click",()=>{if(!authorised)return;const layout=readLayout(),roles=readRoles();if(roles.length>25){$("result").classList.remove("hidden");$("result").textContent="You can create up to 25 roles per build.";return}if(!layout.length||layout.some(c=>!c.name)){ $("result").classList.remove("hidden");$("result").textContent="Give every category a name before building.";return}if(layout.some(c=>!c.textChannels.length&&!c.voiceChannels.length)){ $("result").classList.remove("hidden");$("result").textContent="Add at least one text or voice channel to each category.";return}if(layout.some(c=>c.allowedRoles.some(r=>!roles.some(x=>x.name===r)))){ $("result").classList.remove("hidden");$("result").textContent="Remove category access selections for roles you deleted.";return}$("confirmText").value="";$("modalError").textContent="";$("confirmModal").classList.remove("hidden")});
$("closeModal").addEventListener("click",()=> $("confirmModal").classList.add("hidden"));
$("confirmBuild").addEventListener("click",async()=>{if($("confirmText").value.trim()!=="BUILD CW SERVER"){$("modalError").textContent="The confirmation phrase does not match.";return}const btn=$("confirmBuild");btn.disabled=true;btn.textContent="Building…";$("modalError").textContent="";try{const result=await api("/api/build",{method:"POST",body:JSON.stringify({categories:readLayout(),roles:readRoles(),confirmation:$("confirmText").value.trim()})});$("confirmModal").classList.add("hidden");$("result").classList.remove("hidden");$("result").textContent=result.message+(result.created.length?" Created: "+result.created.join(", "):"");const s=await api("/api/status");$("channels").textContent=s.channels;$("roles").textContent=s.roles}catch(e){$("modalError").textContent=e.message}finally{btn.disabled=false;btn.textContent="Confirm and build"}});
$("refreshServer").addEventListener("click",refreshLiveServer);
loadPreset("gaming");init();
setInterval(()=>{if(authorised&&!document.hidden)refreshLiveServer()},30000);