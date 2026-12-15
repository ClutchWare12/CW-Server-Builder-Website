require("dotenv").config();
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const crypto = require("crypto");
const path = require("path");
const { Client, GatewayIntentBits, ChannelType, PermissionFlagsBits } = require("discord.js");

const required = ["BOT_TOKEN","CLIENT_ID","DISCORD_CLIENT_SECRET","GUILD_ID","SESSION_SECRET","BASE_URL","ADMIN_USERNAME","ADMIN_PASSWORD"];
const missing = required.filter(k => !process.env[k]);
if (missing.length) console.warn("[CW] Missing environment variables:", missing.join(", "));

const app = express();
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
const baseUrl = (process.env.BASE_URL || "").replace(/\/$/, "");
const guildId = process.env.GUILD_ID;
app.set("trust proxy", 1); // Render runs behind a proxy; required for secure session cookies.
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "..", "public")));
app.use(session({
  name: "cw.sid", secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 8 * 60 * 60 * 1000 }
}));

function requireLogin(req,res,next){ if(!req.session.portalAuthenticated || !req.session.user) return res.status(401).json({error:"Sign in with your portal username/password and connect Discord."}); next(); }
async function requireStaff(req,res,next){
  if(!req.session.user) return res.status(401).json({error:"Sign in first."});
  try {
    if(!client.isReady()) return res.status(503).json({error:"The CW builder bot is starting. Try again shortly."});
    const guild=await client.guilds.fetch(guildId);
    const member=await guild.members.fetch(req.session.user.id);
    const isOwner=guild.ownerId===req.session.user.id;
    const allowed=isOwner || member.permissions.has(PermissionFlagsBits.Administrator);
    if(!allowed) return res.status(403).json({error:"This dashboard is restricted to authorised CW staff."});
    req.guild=guild; next();
  } catch(e){ console.error("[CW auth]",e.message); return res.status(403).json({error:"You must be a member of the configured CW Discord server."}); }
}

app.post("/auth/login",(req,res)=>{
  const username=String(req.body?.username||""); const password=String(req.body?.password||"");
  const expectedUser=String(process.env.ADMIN_USERNAME||""); const expectedPass=String(process.env.ADMIN_PASSWORD||"");
  const safeEqual=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&crypto.timingSafeEqual(x,y)};
  if(!expectedUser||!expectedPass) return res.status(503).json({error:"Portal login is not configured. Add ADMIN_USERNAME and ADMIN_PASSWORD in Render."});
  if(!safeEqual(username,expectedUser)||!safeEqual(password,expectedPass)) return res.status(401).json({error:"Incorrect username or password."});
  req.session.regenerate(err=>{if(err)return res.status(500).json({error:"Could not start a secure session. Try again."});req.session.portalAuthenticated=true;req.session.save(err2=>{if(err2)return res.status(500).json({error:"Could not save login session. Try again."});res.json({ok:true,next:"discord"});});});
});
app.get("/auth/discord", (req,res)=>{
  if(!req.session.portalAuthenticated) return res.redirect("/");
  if(!baseUrl) return res.status(500).send("Set BASE_URL in Render first.");
  const state=crypto.randomBytes(24).toString("hex"); req.session.oauthState=state;
  const params=new URLSearchParams({client_id:process.env.CLIENT_ID,redirect_uri:baseUrl+"/auth/discord/callback",response_type:"code",scope:"identify",state});
  res.redirect("https://discord.com/oauth2/authorize?"+params.toString());
});
app.get("/auth/discord/callback", async(req,res)=>{
  if(!req.query.code || !req.query.state || req.query.state!==req.session.oauthState) return res.status(400).send("Invalid login state. Please try again.");
  delete req.session.oauthState;
  try {
    const tokenRes=await fetch("https://discord.com/api/oauth2/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:process.env.CLIENT_ID,client_secret:process.env.DISCORD_CLIENT_SECRET,grant_type:"authorization_code",code:req.query.code,redirect_uri:baseUrl+"/auth/discord/callback"})});
    const token=await tokenRes.json(); if(!token.access_token) throw new Error("Discord OAuth token exchange failed");
    const userRes=await fetch("https://discord.com/api/users/@me",{headers:{Authorization:"Bearer "+token.access_token}});
    if(!userRes.ok) throw new Error("Could not read Discord profile");
    const user=await userRes.json();
    req.session.user={id:user.id,username:user.global_name||user.username,avatar:user.avatar};
    res.redirect("/");
  } catch(e){ console.error("[CW OAuth]",e.message); res.status(400).send("Discord login failed. Check your OAuth settings and try again."); }
});
app.post("/auth/logout",(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/me",requireLogin,async(req,res)=>{
  try {
    const guild=await client.guilds.fetch(guildId);
    const member=await guild.members.fetch(req.session.user.id);
    const authorised=guild.ownerId===req.session.user.id || member.permissions.has(PermissionFlagsBits.Administrator);
    res.json({user:req.session.user,authorised,guild:{name:guild.name,icon:guild.iconURL({size:128}),memberCount:guild.memberCount}});
  } catch { res.json({user:req.session.user,authorised:false,guild:null}); }
});
app.get("/api/status",requireLogin,requireStaff,async(req,res)=>res.json({online:client.isReady(),guild:req.guild.name,memberCount:req.guild.memberCount,channels:req.guild.channels.cache.size,roles:req.guild.roles.cache.size}));
app.get("/api/server",requireLogin,requireStaff,async(req,res)=>{
 try{
  const guild=req.guild;
  await guild.channels.fetch();
  await guild.roles.fetch();
  const channels=[...guild.channels.cache.values()].filter(ch=>ch.type===ChannelType.GuildCategory||ch.parentId).sort((a,b)=>(a.parent?.position??a.position)-(b.parent?.position??b.position)||a.position-b.position);
  const categories=[...guild.channels.cache.values()].filter(ch=>ch.type===ChannelType.GuildCategory).sort((a,b)=>a.position-b.position).map(cat=>({
   id:cat.id,name:cat.name,position:cat.position,
   channels:channels.filter(ch=>ch.parentId===cat.id).map(ch=>({id:ch.id,name:ch.name,type:ch.type===ChannelType.GuildVoice?"voice":ch.type===ChannelType.GuildForum?"forum":ch.type===ChannelType.GuildAnnouncement?"announcement":"text",position:ch.position}))
  }));
  const uncategorised=channels.filter(ch=>!ch.parentId&&ch.type!==ChannelType.GuildCategory).map(ch=>({id:ch.id,name:ch.name,type:ch.type===ChannelType.GuildVoice?"voice":ch.type===ChannelType.GuildForum?"forum":ch.type===ChannelType.GuildAnnouncement?"announcement":"text",position:ch.position}));
  const roles=[...guild.roles.cache.values()].filter(r=>r.id!==guild.id).sort((a,b)=>b.position-a.position).map(r=>({id:r.id,name:r.name,color:r.hexColor,position:r.position,managed:r.managed,memberCount:r.members?.size??0}));
  res.json({name:guild.name,icon:guild.iconURL({size:128}),memberCount:guild.memberCount,channelCount:guild.channels.cache.size,roleCount:roles.length,categories,uncategorised,roles,updatedAt:new Date().toISOString()});
 }catch(e){console.error("[CW SERVER VIEW]",e.message);res.status(500).json({error:"Could not load the live Discord server. Try refreshing."});}
});
app.get("/api/templates",requireLogin,requireStaff,(req,res)=>res.json([
  {id:"gaming",name:"Gaming Community",description:"Voice lounges, game rooms, LFG and community essentials."},
  {id:"community",name:"Community",description:"Welcome, announcements, chat, events and voice spaces."},
  {id:"support",name:"Support & Store",description:"Tickets, customer support, orders and staff areas."}
]));
const templates={
 gaming:[["INFORMATION",["welcome","announcements","rules"]],["COMMUNITY",["general-chat","media","looking-for-group"]],["VOICE",["Gaming Lounge","Squad Room 1","Squad Room 2"]],["STAFF",["staff-chat","staff-logs"]]],
 community:[["START HERE",["welcome","announcements","rules","introductions"]],["COMMUNITY",["general-chat","media","suggestions","polls"]],["VOICE",["General Voice","Events Voice"]],["STAFF",["staff-chat","staff-logs"]]],
 support:[["INFORMATION",["welcome","announcements","rules"]],["SUPPORT",["open-a-ticket","customer-chat","orders"]],["STAFF",["staff-chat","ticket-logs","order-logs"]]]
};
app.post("/api/build",requireLogin,requireStaff,async(req,res)=>{
 const {categories,roles,confirmation}=req.body||{};
 if(confirmation!=="BUILD CW SERVER")return res.status(400).json({error:"Type BUILD CW SERVER to confirm."});
 if(!Array.isArray(categories)||categories.length<1||categories.length>25)return res.status(400).json({error:"Add between 1 and 25 categories."});
 if(!Array.isArray(roles)||roles.length>25)return res.status(400).json({error:"Add no more than 25 roles."});
 const cleanRoles=[];
 for(const r of roles){const name=String(r?.name||"").trim(),color=String(r?.color||"").trim();if(!name||name.length>90||!/^#[0-9a-fA-F]{6}$/.test(color))return res.status(400).json({error:"Role names must be 1–90 characters and use a valid hex colour."});if(cleanRoles.some(x=>x.name.toLowerCase()===name.toLowerCase()))return res.status(400).json({error:"Role names must be unique."});cleanRoles.push({name,color});}
 const clean=[];
 for(const c of categories){const name=String(c?.name||"").trim(),textChannels=Array.isArray(c?.textChannels)?c.textChannels:[],voiceChannels=Array.isArray(c?.voiceChannels)?c.voiceChannels:[],allowedRoles=Array.isArray(c?.allowedRoles)?c.allowedRoles.map(String):[];if(!name||name.length>90)return res.status(400).json({error:"Each category needs a name under 90 characters."});if(textChannels.length+voiceChannels.length<1||textChannels.length+voiceChannels.length>50)return res.status(400).json({error:"Each category needs 1–50 channels."});const valid=v=>typeof v==="string"&&v.trim().length>0&&v.trim().length<=100;if(!textChannels.every(valid)||!voiceChannels.every(valid))return res.status(400).json({error:"Channel names must be between 1 and 100 characters."});if(allowedRoles.some(n=>!cleanRoles.some(r=>r.name===n)))return res.status(400).json({error:"Category access refers to a role not included in this build."});clean.push({name,textChannels:textChannels.map(x=>x.trim()),voiceChannels:voiceChannels.map(x=>x.trim()),allowedRoles});}
 try{
  const created=[],roleMap=new Map();
  for(const r of cleanRoles){let role=req.guild.roles.cache.find(x=>x.name.toLowerCase()===r.name.toLowerCase());if(!role){role=await req.guild.roles.create({name:r.name,color:r.color,reason:"CW Server Builder"});created.push("Role: "+r.name);}roleMap.set(r.name,role);}
  for(const item of clean){
   const restricted=item.allowedRoles.length>0;
   const overwrites=restricted?[{id:req.guild.id,deny:[PermissionFlagsBits.ViewChannel]},...item.allowedRoles.map(n=>({id:roleMap.get(n).id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.Connect,PermissionFlagsBits.Speak]})),{id:client.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ManageChannels,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.Connect,PermissionFlagsBits.Speak]}]:undefined;
   let category=req.guild.channels.cache.find(x=>x.type===ChannelType.GuildCategory&&x.name.toLowerCase()===item.name.toLowerCase());
   if(!category){category=await req.guild.channels.create({name:item.name,type:ChannelType.GuildCategory,permissionOverwrites:overwrites});created.push("Category: "+item.name);}else if(restricted){await category.permissionOverwrites.set(overwrites,"CW Server Builder category role access");}
   for(const [names,type] of [[item.textChannels,ChannelType.GuildText],[item.voiceChannels,ChannelType.GuildVoice]])for(const channelName of names){let ch=req.guild.channels.cache.find(x=>x.parentId===category.id&&x.name.toLowerCase()===channelName.toLowerCase());if(!ch){ch=await req.guild.channels.create({name:channelName,type,parent:category.id,permissionOverwrites:restricted?overwrites:undefined});created.push(channelName);}else if(restricted){await ch.permissionOverwrites.set(overwrites,"CW Server Builder category role access");}}
  }
  res.json({ok:true,created,message:"Setup applied. Roles, categories, channels and selected category access have been configured. Existing unrelated channels were left untouched."});
 }catch(e){console.error("[CW BUILD]",e);res.status(500).json({error:"Discord could not finish setup. Ensure the bot has Manage Channels and Manage Roles, and its bot role is above the roles it needs to manage."});}
});
app.get("/health",(req,res)=>res.json({ok:true,bot:client.isReady()}));
const port=process.env.PORT||3000;
app.listen(port,()=>console.log("[CW] Server Builder dashboard listening on "+port));
if(process.env.BOT_TOKEN){ client.once("ready",()=>console.log("[CW] Builder bot online as "+client.user.tag)); client.login(process.env.BOT_TOKEN).catch(e=>console.error("[CW] Bot login failed:",e.message)); }
process.on("SIGTERM",()=>{client.destroy();process.exit(0);});