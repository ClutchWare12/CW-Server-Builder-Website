require("dotenv").config();
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { Pool } = require("pg");
const PgSession = require("connect-pg-simple")(session);
const { rateLimit } = require("express-rate-limit");
const path = require("path");
const { Client, GatewayIntentBits, ChannelType, PermissionFlagsBits } = require("discord.js");

const required = ["BOT_TOKEN","GUILD_ID","SESSION_SECRET","DATABASE_URL","OWNER_LICENSE_KEY"];
const missing = required.filter(k => !process.env[k]);
if (missing.length) console.warn("[CW] Missing environment variables:", missing.join(", "));

const app = express();
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const guildId = process.env.GUILD_ID;
app.set("trust proxy", 1); // Render runs behind a proxy; required for secure session cookies.
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "..", "public")));
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL && !process.env.DATABASE_URL.includes("localhost") ? { rejectUnauthorized: false } : false });
app.use(session({ store:new PgSession({pool,tableName:"cw_sessions",createTableIfMissing:true}), name:"cw.sid", secret:process.env.SESSION_SECRET||"development-only-change-this-secret", resave:false, saveUninitialized:false, rolling:true, cookie:{httpOnly:true,sameSite:"strict",secure:process.env.NODE_ENV==="production",maxAge:12*60*60*1000} }));
const loginLimiter=rateLimit({windowMs:15*60*1000,limit:8,standardHeaders:"draft-8",legacyHeaders:false,message:{error:"Too many attempts. Wait 15 minutes and try again."}});
const hash=v=>crypto.createHash("sha256").update(String(v)).digest("hex");
function deviceCookieName(username){return "cw.device."+hash(String(username).toLowerCase()).slice(0,16)}
function readDevice(req,username){const name=deviceCookieName(username);const raw=String(req.headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));if(!raw)return"";try{return decodeURIComponent(raw.slice(name.length+1))}catch{return""}}
function setDeviceCookie(res,token,username){res.cookie(deviceCookieName(username),token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"strict",path:"/",maxAge:365*24*60*60*1000})}
async function initialiseDatabase(){
 await pool.query(`CREATE TABLE IF NOT EXISTS cw_licenses(id BIGSERIAL PRIMARY KEY,key_hash TEXT UNIQUE NOT NULL,role TEXT NOT NULL CHECK(role IN('owner','admin','mod')),status TEXT NOT NULL DEFAULT 'active' CHECK(status IN('active','activated','revoked')),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),activated_at TIMESTAMPTZ,created_by BIGINT,activated_by BIGINT,device_hash TEXT);
 CREATE TABLE IF NOT EXISTS cw_users(id BIGSERIAL PRIMARY KEY,username TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN('owner','admin','mod')),license_id BIGINT UNIQUE REFERENCES cw_licenses(id),device_hash TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 CREATE TABLE IF NOT EXISTS cw_moderation_logs(id BIGSERIAL PRIMARY KEY,guild_id TEXT NOT NULL,target_id TEXT NOT NULL,target_tag TEXT,actor_id BIGINT,actor_username TEXT NOT NULL,action TEXT NOT NULL,reason TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
 ALTER TABLE cw_licenses DROP CONSTRAINT IF EXISTS cw_licenses_role_check;
 ALTER TABLE cw_licenses ADD CONSTRAINT cw_licenses_role_check CHECK(role IN('owner','founder','cofounder','admin','mod'));
 ALTER TABLE cw_users DROP CONSTRAINT IF EXISTS cw_users_role_check;
 ALTER TABLE cw_users ADD CONSTRAINT cw_users_role_check CHECK(role IN('owner','founder','cofounder','admin','mod'));`);
 // Only the Owner bootstrap key is read from Render. Admin and Moderator keys are generated in the Owner Licence Centre.
 const key=String(process.env.OWNER_LICENSE_KEY||"").trim().toUpperCase();
 if(key){
  if(!/^CW-OWNER-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key)){
   console.warn("[CW] OWNER_LICENSE_KEY has an invalid licence key format.");
  }else{
   const db=await pool.connect();
   try{
    await db.query("BEGIN");
    const inserted=await db.query("INSERT INTO cw_licenses(key_hash,role,status) VALUES($1,'owner','active') ON CONFLICT(key_hash) DO NOTHING RETURNING id",[hash(key)]);
    if(inserted.rowCount){
     const owners=await db.query("SELECT u.id,u.device_hash,u.license_id FROM cw_users u JOIN cw_licenses old ON old.id=u.license_id WHERE u.role='owner' AND old.status='revoked' FOR UPDATE OF u");
     if(owners.rowCount===1){
      const owner=owners.rows[0],newLicenseId=inserted.rows[0].id;
      await db.query("UPDATE cw_licenses SET status='activated',activated_at=NOW(),activated_by=$1,device_hash=$2 WHERE id=$3",[owner.id,owner.device_hash,newLicenseId]);
      await db.query("UPDATE cw_users SET license_id=$1 WHERE id=$2",[newLicenseId,owner.id]);
      console.log("[CW] Existing Owner account re-linked to the new bootstrap licence.");
     }else if(owners.rowCount>1){
      console.warn("[CW] Owner recovery skipped: more than one revoked Owner account was found.");
     }
    }else{
     await db.query("UPDATE cw_licenses SET status=CASE WHEN activated_by IS NOT NULL THEN 'activated' ELSE 'active' END WHERE key_hash=$1 AND role='owner' AND status='revoked'",[hash(key)]);
    }
    await db.query("COMMIT");
   }catch(e){await db.query("ROLLBACK");throw e}finally{db.release()}
  }
 }
}
async function requireLogin(req,res,next){if(!req.session.user)return res.status(401).json({error:"Sign in first."});try{const check=await pool.query("SELECT status FROM cw_licenses WHERE id=$1",[req.session.user.licenseId]);if(!check.rowCount||check.rows[0].status!=="activated"){req.session.destroy(()=>{});return res.status(403).json({error:"Your licence has been revoked. Contact the Owner."})}req.user=req.session.user;next()}catch(e){console.error("[CW SESSION CHECK]",e);res.status(503).json({error:"Could not verify licence status."})}}
function requireRole(...roles){return(req,res,next)=>{if(!req.session.user)return res.status(401).json({error:"Sign in first."});if(!roles.includes(req.session.user.role))return res.status(403).json({error:"Your licence does not allow this action."});req.user=req.session.user;next()}}
async function requireCsrf(req,res,next){const a=String(req.get("x-cw-csrf-token")||""),b=String(req.session.csrfToken||"");if(!a||!b||a.length!==b.length||!crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b)))return res.status(403).json({error:"Security check failed. Refresh the page and try again."});next()}
async function requireStaff(req,res,next){if(!req.session.user)return res.status(401).json({error:"Sign in first."});try{if(!client.isReady())return res.status(503).json({error:"The CW builder bot is starting. Try again shortly."});req.guild=await client.guilds.fetch(guildId);next()}catch(e){console.error("[CW SERVER]",e.message);res.status(503).json({error:"The builder bot cannot access the configured server. Check GUILD_ID and make sure the bot has joined your server."})}}
app.post("/auth/activate",loginLimiter,async(req,res)=>{
 const key=String(req.body?.licenseKey||"").trim().toUpperCase(),username=String(req.body?.username||"").trim(),password=String(req.body?.password||"");
 if(!/^CW-(OWNER|FOUNDER|COFOUNDER|ADMIN|MOD)-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key))return res.status(400).json({error:"Enter a valid CW licence key."});
 if(!/^[a-zA-Z0-9_.-]{3,24}$/.test(username))return res.status(400).json({error:"Username must be 3–24 characters and use letters, numbers, dots, underscores or hyphens."});
 if(password.length<12||password.length>128)return res.status(400).json({error:"Password must be at least 12 characters."});
 const token=crypto.randomBytes(32).toString("hex"),deviceHash=hash(token),db=await pool.connect();
 try{await db.query("BEGIN");const q=await db.query("SELECT * FROM cw_licenses WHERE key_hash=$1 AND status='active' FOR UPDATE",[hash(key)]);if(!q.rowCount){await db.query("ROLLBACK");return res.status(400).json({error:"Licence is invalid, already activated or revoked."})}
 const lic=q.rows[0],type=key.startsWith("CW-OWNER-")?"owner":key.startsWith("CW-FOUNDER-")?"founder":key.startsWith("CW-COFOUNDER-")?"cofounder":key.startsWith("CW-ADMIN-")?"admin":"mod";if(lic.role!==type){await db.query("ROLLBACK");return res.status(400).json({error:"Licence type mismatch."})}
 const passHash=await bcrypt.hash(password,12),created=await db.query("INSERT INTO cw_users(username,password_hash,role,license_id,device_hash) VALUES($1,$2,$3,$4,$5) RETURNING id,username,role,license_id",[username,passHash,lic.role,lic.id,deviceHash]);
 await db.query("UPDATE cw_licenses SET status='activated',activated_at=NOW(),activated_by=$1,device_hash=$2 WHERE id=$3",[created.rows[0].id,deviceHash,lic.id]);await db.query("COMMIT");setDeviceCookie(res,token,created.rows[0].username);
 req.session.regenerate(err=>{if(err)return res.status(500).json({error:"Account activated. Please sign in."});req.session.user={id:created.rows[0].id,username:created.rows[0].username,role:created.rows[0].role,licenseId:created.rows[0].license_id};req.session.csrfToken=crypto.randomBytes(32).toString("hex");req.session.save(e=>e?res.status(500).json({error:"Account activated. Please sign in."}):res.json({ok:true,role:lic.role}))});
 }catch(e){await db.query("ROLLBACK");if(e.code==="23505")return res.status(409).json({error:"That username is already in use."});console.error("[CW ACTIVATE]",e);res.status(500).json({error:"Could not activate licence."})}finally{db.release()}
});
app.post("/auth/device-recover",loginLimiter,async(req,res)=>{
 const secret=String(req.body?.recoverySecret||""),username=String(req.body?.username||"").trim(),password=String(req.body?.password||"");
 const configured=String(process.env.DEVICE_RECOVERY_SECRET||"");
 if(!configured||secret.length!==configured.length||!crypto.timingSafeEqual(Buffer.from(secret),Buffer.from(configured)))return res.status(403).json({error:"Device recovery is not authorised. Check the recovery secret."});
 try{
  const q=await pool.query("SELECT id,username,password_hash,role,license_id FROM cw_users WHERE username=$1",[username]);
  if(!q.rowCount||!await bcrypt.compare(password,q.rows[0].password_hash))return res.status(401).json({error:"Username or password is incorrect."});
  const u=q.rows[0],token=crypto.randomBytes(32).toString("hex"),deviceHash=hash(token);
  await pool.query("UPDATE cw_users SET device_hash=$1 WHERE id=$2",[deviceHash,u.id]);
  await pool.query("UPDATE cw_licenses SET device_hash=$1 WHERE id=$2",[deviceHash,u.license_id]);
  setDeviceCookie(res,token,u.username);
  req.session.regenerate(err=>{if(err)return res.status(500).json({error:"Device reset completed. Please sign in again."});req.session.user={id:u.id,username:u.username,role:u.role,licenseId:u.license_id};req.session.csrfToken=crypto.randomBytes(32).toString("hex");req.session.save(e=>e?res.status(500).json({error:"Device reset completed. Please sign in again."}):res.json({ok:true,role:u.role,message:"Device binding reset for this account."}));});
 }catch(e){console.error("[CW DEVICE RECOVERY]",e);res.status(500).json({error:"Could not reset device binding."})}
});
app.post("/auth/login",loginLimiter,async(req,res)=>{
 const username=String(req.body?.username||"").trim(),password=String(req.body?.password||"");
 try{const q=await pool.query("SELECT id,username,password_hash,role,device_hash,license_id FROM cw_users WHERE username=$1",[username]);if(!q.rowCount||!await bcrypt.compare(password,q.rows[0].password_hash))return res.status(401).json({error:"Username or password is incorrect."});const u=q.rows[0],token=readDevice(req,username);if(!token)return res.status(403).json({error:"This browser is not the device activated with your licence. Use the device recovery process."});const a=Buffer.from(u.device_hash),b=Buffer.from(hash(token));if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return res.status(403).json({error:"This licence is locked to another device. Contact the Owner."});const user={id:u.id,username:u.username,role:u.role,licenseId:u.license_id};req.session.regenerate(err=>{if(err)return res.status(500).json({error:"Could not start a secure session."});req.session.user=user;req.session.csrfToken=crypto.randomBytes(32).toString("hex");req.session.save(e=>e?res.status(500).json({error:"Could not save your session."}):res.json({ok:true,role:u.role}))});
 }catch(e){console.error("[CW LOGIN]",e);res.status(500).json({error:"Login service unavailable."})}
});
app.get("/api/me",requireLogin,async(req,res)=>{try{if(!client.isReady())return res.json({authorised:false,guild:null,csrfToken:req.session.csrfToken,user:req.user});const guild=await client.guilds.fetch(guildId);res.json({authorised:true,csrfToken:req.session.csrfToken,user:req.user,guild:{name:guild.name,icon:guild.iconURL({size:128}),memberCount:guild.memberCount}})}catch{res.json({authorised:false,guild:null,csrfToken:req.session.csrfToken,user:req.user})}});
app.post("/auth/logout",requireLogin,requireCsrf,(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/licenses",requireLogin,requireRole("owner","founder","cofounder"),async(req,res)=>{const q=await pool.query("SELECT l.id,l.role,l.status,l.created_at,l.activated_at,u.username AS activated_username FROM cw_licenses l LEFT JOIN cw_users u ON u.id=l.activated_by ORDER BY l.created_at DESC LIMIT 100");res.json({licenses:q.rows})});
app.post("/api/licenses",requireLogin,requireCsrf,requireRole("owner","founder","cofounder"),async(req,res)=>{const role=String(req.body?.role||"").toLowerCase();if(!["owner","founder","cofounder","admin","mod"].includes(role))return res.status(400).json({error:"Choose Owner, Founder, Co-Founder, Admin or Moderator."});const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789",part=()=>Array.from({length:4},()=>alphabet[crypto.randomInt(alphabet.length)]).join(""),key="CW-"+role.toUpperCase()+"-"+part()+"-"+part();try{await pool.query("INSERT INTO cw_licenses(key_hash,role,status,created_by) VALUES($1,$2,'active',$3)",[hash(key),role,req.user.id]);res.json({ok:true,key,role})}catch(e){console.error(e);res.status(500).json({error:"Could not create licence."})}});
app.post("/api/licenses/:id/revoke",requireLogin,requireCsrf,requireRole("owner","founder"),async(req,res)=>{const q=await pool.query("UPDATE cw_licenses SET status='revoked' WHERE id=$1 AND status<>'revoked' RETURNING id",[req.params.id]);if(!q.rowCount)return res.status(404).json({error:"Licence not found."});res.json({ok:true})});

app.get("/api/mod/warnings",requireLogin,requireRole("owner","founder","cofounder","admin","mod"),requireStaff,async(req,res)=>{try{const q=await pool.query("SELECT id,target_id,target_tag,actor_username,action,reason,created_at FROM cw_moderation_logs WHERE guild_id=$1 ORDER BY created_at DESC LIMIT 50",[guildId]);res.json({logs:q.rows})}catch(e){console.error("[CW MOD LOG]",e);res.status(500).json({error:"Could not load moderation logs."})}});
app.post("/api/mod/action",requireLogin,requireCsrf,requireRole("owner","founder","cofounder","admin","mod"),requireStaff,async(req,res)=>{
 const targetId=String(req.body?.targetId||"").trim(),action=String(req.body?.action||"").toLowerCase(),reason=String(req.body?.reason||"").trim().slice(0,500)||"No reason provided";
 if(!/^\d{17,20}$/.test(targetId))return res.status(400).json({error:"Enter a valid Discord user ID."});
 if(!["warn","timeout","kick","ban"].includes(action))return res.status(400).json({error:"Choose a valid moderation action."});
 try{
  const user=await client.users.fetch(targetId);if(user.id===client.user.id)return res.status(400).json({error:"You cannot moderate the bot."});
  let member;try{member=await req.guild.members.fetch(targetId)}catch{return res.status(404).json({error:"That user is not currently in this server."})}
  if(member.id===req.guild.ownerId)return res.status(403).json({error:"The server owner cannot be moderated by the bot."});
  if(action!=="warn"){
   if(action==="timeout"){const minutes=Number(req.body?.durationMinutes||10);if(!Number.isInteger(minutes)||minutes<1||minutes>40320)return res.status(400).json({error:"Timeout must be between 1 and 40,320 minutes."});if(!member.moderatable)return res.status(403).json({error:"The bot cannot timeout this member. Check permissions and role position."});await member.timeout(minutes*60000,reason)}
   if(action==="kick"){if(!member.kickable)return res.status(403).json({error:"The bot cannot kick this member. Check permissions and role position."});await member.kick(reason)}
   if(action==="ban"){if(!member.bannable)return res.status(403).json({error:"The bot cannot ban this member. Check permissions and role position."});await member.ban({reason})}
  }
  await pool.query("INSERT INTO cw_moderation_logs(guild_id,target_id,target_tag,actor_id,actor_username,action,reason) VALUES($1,$2,$3,$4,$5,$6,$7)",[guildId,targetId,user.tag,req.user.id,req.user.username,action,reason]);
  res.json({ok:true,message:action==="warn"?"Warning recorded.":action.charAt(0).toUpperCase()+action.slice(1)+" completed."});
 }catch(e){console.error("[CW MOD ACTION]",e);res.status(500).json({error:"Moderation action failed. Check bot permissions and role position."})}
});

app.get("/api/status",requireLogin,requireRole("owner","founder","cofounder","admin"),requireStaff,async(req,res)=>res.json({online:client.isReady(),guild:req.guild.name,memberCount:req.guild.memberCount,channels:req.guild.channels.cache.size,roles:req.guild.roles.cache.size}));
app.get("/api/server",requireLogin,requireRole("owner","founder","cofounder","admin"),requireStaff,async(req,res)=>{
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
app.get("/api/templates",requireLogin,requireRole("owner","founder","cofounder","admin"),requireStaff,(req,res)=>res.json([
  {id:"gaming",name:"Gaming Community",description:"Voice lounges, game rooms, LFG and community essentials."},
  {id:"community",name:"Community",description:"Welcome, announcements, chat, events and voice spaces."},
  {id:"support",name:"Support & Store",description:"Tickets, customer support, orders and staff areas."}
]));
const templates={
 gaming:[["INFORMATION",["welcome","announcements","rules"]],["COMMUNITY",["general-chat","media","looking-for-group"]],["VOICE",["Gaming Lounge","Squad Room 1","Squad Room 2"]],["STAFF",["staff-chat","staff-logs"]]],
 community:[["START HERE",["welcome","announcements","rules","introductions"]],["COMMUNITY",["general-chat","media","suggestions","polls"]],["VOICE",["General Voice","Events Voice"]],["STAFF",["staff-chat","staff-logs"]]],
 support:[["INFORMATION",["welcome","announcements","rules"]],["SUPPORT",["open-a-ticket","customer-chat","orders"]],["STAFF",["staff-chat","ticket-logs","order-logs"]]]
};
app.post("/api/build",requireLogin,requireCsrf,requireRole("owner","founder","cofounder","admin"),requireStaff,async(req,res)=>{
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

const manageRoles = requireRole("owner","founder");
app.get("/api/manage/snapshot",requireLogin,manageRoles,requireStaff,async(req,res)=>{
 try{await req.guild.channels.fetch();await req.guild.roles.fetch();
 res.json({guildId:req.guild.id,name:req.guild.name,createdAt:new Date().toISOString(),channels:[...req.guild.channels.cache.values()].map(c=>({id:c.id,name:c.name,type:c.type,parentId:c.parentId,position:c.position,overwrites:c.permissionOverwrites?.cache.map(o=>({id:o.id,type:o.type,allow:o.allow.bitfield.toString(),deny:o.deny.bitfield.toString()}))||[]})),roles:[...req.guild.roles.cache.values()].map(r=>({id:r.id,name:r.name,color:r.hexColor,position:r.position,permissions:r.permissions.bitfield.toString(),managed:r.managed}))});
 }catch(e){res.status(500).json({error:"Could not fetch server snapshot."})}
});
app.post("/api/manage/edit",requireLogin,requireCsrf,manageRoles,requireStaff,async(req,res)=>{
 const {kind,id,name,color,parentId}=req.body||{};
 if(!/^\d{17,20}$/.test(String(id))||typeof name!=="string"||!name.trim()||name.length>90)return res.status(400).json({error:"Invalid ID or name."});
 try{
 if(kind==="channel"){const c=await req.guild.channels.fetch(id);if(!c||!c.manageable||c.isThread())return res.status(403).json({error:"Channel cannot be managed."});const opts={name:name.trim()};if(parentId!==undefined){if(c.type===ChannelType.GuildCategory)return res.status(400).json({error:"Cannot move a category into another category."});if(parentId!==null){const parent=await req.guild.channels.fetch(parentId);if(!parent||parent.type!==ChannelType.GuildCategory)return res.status(400).json({error:"Invalid category."});}opts.parent=parentId;opts.lockPermissions=false;}await c.edit(opts,"CW portal: "+req.user.username);}
 else if(kind==="role"){const role=await req.guild.roles.fetch(id);if(!role||role.id===req.guild.id||role.managed||!role.editable)return res.status(403).json({error:"Role cannot be edited."});if(!/^#[0-9a-fA-F]{6}$/.test(color))return res.status(400).json({error:"Invalid colour."});await role.edit({name:name.trim(),color,reason:"CW portal: "+req.user.username});}
 else return res.status(400).json({error:"Invalid action."});
 res.json({ok:true,message:"Changes applied."});
 }catch(e){res.status(400).json({error:"Discord rejected the change. Check bot permissions."})}
});
app.post("/api/manage/announcement",requireLogin,requireCsrf,manageRoles,requireStaff,async(req,res)=>{
 const {id,title,description}=req.body||{};
 if(!/^\d{17,20}$/.test(String(id))||typeof title!=="string"||!title.trim()||title.length>256||typeof description!=="string"||!description.trim()||description.length>4000)return res.status(400).json({error:"Enter a valid channel, title and message."});
 try{const c=await req.guild.channels.fetch(id);if(!c||![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(c.type))return res.status(400).json({error:"Choose a text channel."});await c.send({embeds:[{title,description,color:0x168dff}],allowedMentions:{parse:[]}});res.json({ok:true,message:"Announcement sent by the builder bot."});}catch(e){res.status(400).json({error:"Could not send announcement. Check channel permissions."})}
});


const cwBotNames=["ticket","announcement","giveaway","vouch","order","welcome"];
const cwBotStatus=new Map();

const cwBotJobs=new Map();
const cwActions={ticket:["list","close"],announcement:["list","send","schedule"],giveaway:["list","end"],vouch:["list"],order:["list"],welcome:["list","preview"]};
app.post("/api/bots/:bot/result",(req,res)=>{
 const bot=req.params.bot,secret=process.env["CW_BRIDGE_"+bot.toUpperCase()];
 if(!cwBotNames.includes(bot)||!secret||secret.length<32||!crypto.timingSafeEqual(Buffer.from(hash(req.headers.authorization||"")),Buffer.from(hash("Bearer "+secret))))return res.sendStatus(401);
 const job=cwBotJobs.get(req.body?.id);if(!job||job.bot!==bot||job.state!=="running")return res.sendStatus(404);
 job.state=req.body.ok===true?"done":"failed";job.result=req.body.result;res.json({ok:true});
});
app.post("/api/bots/:bot/jobs",requireLogin,requireCsrf,requireRole("owner","founder"),(req,res)=>{
 const bot=req.params.bot,{action,args}=req.body||{};
 if(!cwActions[bot]?.includes(action))return res.status(400).json({error:"Unsupported action"});
 if(!cwBotStatus.get(bot)?.ready||Date.now()-cwBotStatus.get(bot).lastSeen>180000)return res.status(409).json({error:"Bot is not connected"});
 for(const [id,j] of cwBotJobs)if(Date.now()-j.created>600000)cwBotJobs.delete(id);
 if(cwBotJobs.size>=100)return res.status(429).json({error:"Too many jobs"});
 const id=crypto.randomUUID();cwBotJobs.set(id,{id,bot,action,args:args||{},actor:String(req.user.username),created:Date.now(),state:"queued"});res.json({id});
});
app.get("/api/bot-jobs/:id",requireLogin,requireRole("owner","founder"),(req,res)=>{
 const job=cwBotJobs.get(req.params.id);if(!job)return res.sendStatus(404);res.json(job);
});

app.post("/api/bots/:bot/heartbeat",(req,res)=>{
 const bot=req.params.bot,secret=process.env["CW_BRIDGE_"+bot.toUpperCase()];
 if(!cwBotNames.includes(bot)||!secret||secret.length<32||!crypto.timingSafeEqual(Buffer.from(hash(req.headers.authorization||"")),Buffer.from(hash("Bearer "+secret))))return res.sendStatus(401);
 const {ready,guild,tag}=req.body||{};
 if(String(guild)!==String(guildId))return res.sendStatus(403);
 cwBotStatus.set(bot,{ready:ready===true,tag:String(tag||"").slice(0,100),lastSeen:Date.now()});
 const job=[...cwBotJobs.values()].find(j=>j.bot===bot&&j.state==="queued"&&Date.now()-j.created<120000);if(job)job.state="running";res.json({ok:true,job:job||null});
});
app.get("/api/bots",requireLogin,requireRole("owner","founder","cofounder","admin"),(req,res)=>{
 res.json(cwBotNames.map(name=>{const s=cwBotStatus.get(name);return {name,configured:!!process.env["CW_BRIDGE_"+name.toUpperCase()],lastSeen:s?.lastSeen||null,tag:s?.tag||"",online:!!(s?.ready&&Date.now()-s.lastSeen<180000)}}));
});

app.get("/health",(req,res)=>res.json({ok:true,bot:client.isReady()}));
const port=process.env.PORT||3000;
initialiseDatabase().then(()=>app.listen(port,()=>console.log("[CW] Server Builder dashboard listening on "+port))).catch(e=>{console.error("[CW] Database initialisation failed:",e);process.exit(1)});
if(process.env.BOT_TOKEN){ client.once("ready",()=>console.log("[CW] Builder bot online as "+client.user.tag)); client.login(process.env.BOT_TOKEN).catch(e=>console.error("[CW] Bot login failed:",e.message)); }
process.on("SIGTERM",()=>{client.destroy();process.exit(0);});