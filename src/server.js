require("dotenv").config();
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const crypto = require("crypto");
const path = require("path");
const { Client, GatewayIntentBits, ChannelType, PermissionFlagsBits } = require("discord.js");

const required = ["BOT_TOKEN","CLIENT_ID","DISCORD_CLIENT_SECRET","GUILD_ID","SESSION_SECRET","BASE_URL","ADMIN_ROLE_IDS"];
const missing = required.filter(k => !process.env[k]);
if (missing.length) console.warn("[CW] Missing environment variables:", missing.join(", "));

const app = express();
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
const baseUrl = (process.env.BASE_URL || "").replace(/\/$/, "");
const adminRoles = (process.env.ADMIN_ROLE_IDS || "").split(",").map(x => x.trim()).filter(Boolean);
const guildId = process.env.GUILD_ID;
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "..", "public")));
app.use(session({
  name: "cw.sid", secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 8 * 60 * 60 * 1000 }
}));

function requireLogin(req,res,next){ if(!req.session.user) return res.status(401).json({error:"Please sign in with Discord first."}); next(); }
async function requireStaff(req,res,next){
  if(!req.session.user) return res.status(401).json({error:"Sign in first."});
  try {
    if(!client.isReady()) return res.status(503).json({error:"The CW builder bot is starting. Try again shortly."});
    const guild=await client.guilds.fetch(guildId);
    const member=await guild.members.fetch(req.session.user.id);
    const isOwner=guild.ownerId===req.session.user.id;
    const allowed=isOwner || member.roles.cache.some(role=>adminRoles.includes(role.id));
    if(!allowed) return res.status(403).json({error:"This dashboard is restricted to authorised CW staff."});
    req.guild=guild; next();
  } catch(e){ console.error("[CW auth]",e.message); return res.status(403).json({error:"You must be a member of the configured CW Discord server."}); }
}

app.get("/auth/discord", (req,res)=>{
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
    const authorised=guild.ownerId===req.session.user.id || member.roles.cache.some(r=>adminRoles.includes(r.id));
    res.json({user:req.session.user,authorised,guild:{name:guild.name,icon:guild.iconURL({size:128}),memberCount:guild.memberCount}});
  } catch { res.json({user:req.session.user,authorised:false,guild:null}); }
});
app.get("/api/status",requireLogin,requireStaff,async(req,res)=>res.json({online:client.isReady(),guild:req.guild.name,memberCount:req.guild.memberCount,channels:req.guild.channels.cache.size,roles:req.guild.roles.cache.size}));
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
  const {template,confirmation}=req.body||{};
  if(!templates[template]) return res.status(400).json({error:"Choose a valid server template."});
  if(confirmation!=="BUILD CW SERVER") return res.status(400).json({error:"Type BUILD CW SERVER to confirm."});
  try {
    const created=[];
    for(const [categoryName,channels] of templates[template]){
      let category=req.guild.channels.cache.find(c=>c.type===ChannelType.GuildCategory && c.name.toLowerCase()===categoryName.toLowerCase());
      if(!category){ category=await req.guild.channels.create({name:categoryName,type:ChannelType.GuildCategory}); created.push("Category: "+categoryName); }
      for(const channelName of channels){
        const type=channelName.toLowerCase().includes("voice")||channelName.toLowerCase().includes("lounge")||channelName.toLowerCase().includes("squad")?ChannelType.GuildVoice:ChannelType.GuildText;
        const exists=req.guild.channels.cache.find(c=>c.parentId===category.id && c.name.toLowerCase()===channelName.toLowerCase());
        if(!exists){ await req.guild.channels.create({name:channelName,type,parent:category.id}); created.push(channelName); }
      }
    }
    console.log("[CW BUILD]",req.session.user.id,template,created);
    res.json({ok:true,created, message:created.length? "Server layout created successfully. Existing channels were left untouched.":"Everything in this template already exists."});
  } catch(e){ console.error("[CW BUILD]",e); res.status(500).json({error:"Discord could not finish the setup. Check the bot's Manage Channels permission and role position."}); }
});
app.get("/health",(req,res)=>res.json({ok:true,bot:client.isReady()}));
const port=process.env.PORT||3000;
app.listen(port,()=>console.log("[CW] Server Builder dashboard listening on "+port));
if(process.env.BOT_TOKEN){ client.once("ready",()=>console.log("[CW] Builder bot online as "+client.user.tag)); client.login(process.env.BOT_TOKEN).catch(e=>console.error("[CW] Bot login failed:",e.message)); }
process.on("SIGTERM",()=>{client.destroy();process.exit(0);});