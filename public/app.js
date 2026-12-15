const $=id=>document.getElementById(id);
let authorised=false;
const presets={
 gaming:[["INFORMATION","welcome,rules,announcements",""],["COMMUNITY","general-chat,media,looking-for-group",""],["VOICE","","Gaming Lounge,Squad Room 1,Squad Room 2"],["STAFF","staff-chat,staff-logs",""]],
 community:[["START HERE","welcome,rules,announcements,introductions",""],["COMMUNITY","general-chat,media,suggestions,polls",""],["VOICE","","General Voice,Events Voice"],["STAFF","staff-chat,staff-logs",""]],
 support:[["INFORMATION","welcome,rules,announcements",""],["SUPPORT","open-a-ticket,customer-chat,orders",""],["STAFF","staff-chat,ticket-logs,order-logs",""]],
 blank:[["WELCOME","welcome,rules",""],["GENERAL","general-chat",""],["VOICE","","General Voice"]]
};
function addCategory(name="",text="",voice=""){
 const card=document.createElement("div");card.className="category-card";
 card.innerHTML='<div class="category-title"><span class="category-number"></span><input class="cat-name" maxlength="90" placeholder="CATEGORY NAME"><button type="button" class="remove-category">Remove</button></div><div class="category-fields"><div class="field"><label>TEXT CHANNELS (comma separated)</label><input class="text-channels" placeholder="general-chat, announcements"></div><div class="field"><label>VOICE CHANNELS (comma separated)</label><input class="voice-channels" placeholder="General Voice, Gaming Lounge"></div></div>';
 card.querySelector(".cat-name").value=name;card.querySelector(".text-channels").value=text;card.querySelector(".voice-channels").value=voice;
 card.querySelector(".remove-category").addEventListener("click",()=>{card.remove();refreshPreview()});
 card.querySelectorAll("input").forEach(x=>x.addEventListener("input",refreshPreview));
 $("categoryEditor").appendChild(card);renumber();refreshPreview();
}
function renumber(){[...$("categoryEditor").children].forEach((el,i)=>el.querySelector(".category-number").textContent=String(i+1).padStart(2,"0"))}
function readLayout(){return [...$("categoryEditor").querySelectorAll(".category-card")].map(card=>({name:card.querySelector(".cat-name").value.trim(),textChannels:card.querySelector(".text-channels").value.split(",").map(x=>x.trim()).filter(Boolean),voiceChannels:card.querySelector(".voice-channels").value.split(",").map(x=>x.trim()).filter(Boolean)}))}
function refreshPreview(){const layout=readLayout();const count=layout.reduce((n,c)=>n+c.textChannels.length+c.voiceChannels.length,0);$("previewText").textContent=layout.length+" categories · "+count+" channels · "+layout.map(c=>c.name||"Unnamed").join(" / ")}
function loadPreset(key){$("categoryEditor").innerHTML="";presets[key].forEach(x=>addCategory(...x));document.querySelectorAll(".pick").forEach(b=>b.classList.toggle("active",b.dataset.preset===key))}
document.querySelectorAll(".pick").forEach(b=>b.addEventListener("click",()=>loadPreset(b.dataset.preset)));
$("addCategory").addEventListener("click",()=>addCategory("NEW CATEGORY","",""));
async function api(url,options={}){const r=await fetch(url,{...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});const data=await r.json().catch(()=>({error:"Unexpected server response"}));if(!r.ok)throw new Error(data.error||"Request failed");return data}
async function init(){try{const me=await api("/api/me");$("loginPanel").classList.add("hidden");$("logout").classList.remove("hidden");$("dashboard").classList.remove("hidden");$("guildPill").textContent=me.guild?me.guild.name:"Discord account connected";if(!me.authorised){$("denied").classList.remove("hidden");return}authorised=true;const s=await api("/api/status");$("botStatus").textContent=s.online?"ONLINE":"OFFLINE";$("members").textContent=s.memberCount;$("channels").textContent=s.channels;$("roles").textContent=s.roles}catch(e){if(e.message!=="Failed to fetch")$("loginPanel").classList.remove("hidden")}}
$("logout").addEventListener("click",async()=>{await api("/auth/logout",{method:"POST"});location.href="/"});
$("build").addEventListener("click",()=>{if(!authorised)return;const layout=readLayout();if(!layout.length||layout.some(c=>!c.name)){ $("result").classList.remove("hidden");$("result").textContent="Give every category a name before building.";return}if(layout.some(c=>!c.textChannels.length&&!c.voiceChannels.length)){ $("result").classList.remove("hidden");$("result").textContent="Add at least one text or voice channel to each category.";return} $("confirmText").value="";$("modalError").textContent="";$("confirmModal").classList.remove("hidden")});
$("closeModal").addEventListener("click",()=>$("confirmModal").classList.add("hidden"));
$("confirmBuild").addEventListener("click",async()=>{if($("confirmText").value.trim()!=="BUILD CW SERVER"){$("modalError").textContent="The confirmation phrase does not match.";return}const btn=$("confirmBuild");btn.disabled=true;btn.textContent="Building…";$("modalError").textContent="";try{const result=await api("/api/build",{method:"POST",body:JSON.stringify({categories:readLayout(),confirmation:$("confirmText").value.trim()})});$("confirmModal").classList.add("hidden");$("result").classList.remove("hidden");$("result").textContent=result.message+(result.created.length?" Created: "+result.created.join(", "):"");const s=await api("/api/status");$("channels").textContent=s.channels}catch(e){$("modalError").textContent=e.message}finally{btn.disabled=false;btn.textContent="Confirm and build"}});
loadPreset("gaming");init();