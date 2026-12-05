const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {randomBytes,randomUUID} = require('node:crypto');
const {spawn} = require('node:child_process');
const {Browser} = require('./browser.cjs');
const {decode} = require('./feeds.cjs');
const {Archive,timestamp} = require('./archive.cjs');
const groups = {'抖音':['live.douyin.com','www.douyin.com','v.douyin.com','webcast.amemv.com','www.iesdouyin.com'], '快手':['live.kuaishou.com','www.kuaishou.com','v.kuaishou.com','livev.m.chenzhongtech.com','v.m.chenzhongtech.com']};
const observer = fs.readFileSync(path.join(__dirname,'observe.js'),'utf8');
const assets = new Map([['/',['index.html','text/html']],['/ui.js',['ui.js','application/javascript']],['/ui.css',['ui.css','text/css']]]);
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));

async function main(options = {}) {
  const root = options.root || path.join(os.homedir(),'Movies','直播录制');
  const profile = options.profile || path.join(os.homedir(),'Library','Application Support','直播录制台','Chrome');
  const token = randomBytes(32).toString('hex');
  let origin, browser, consoleId, room = null, archive = null, opening = false, failure = '', lastDir = '';
  let stats = {}, seen = new Set(), recent = [], feed = [], pre = [], count = 0;
  const effective = () => Object.fromEntries(Object.entries(stats).filter(([,r])=>Date.now()-r.at<90000).map(([key,r])=>[key,r.value]));
  const reset = () => {stats={};seen.clear();recent=[];feed=[];pre=[];count=0;failure='';};
  function observeStats(values,source) {
    for (const key of ['online','likes','views']) {
      const value = String(values[key] ?? '').trim();
      if (!/^[0-9][0-9,.]*(?:万|亿|[wW])?\+?$/.test(value)) continue;
      if (source === 'dom' && stats[key]?.source==='wire' && Date.now()-stats[key].at<90000) continue;
      stats[key]={value,source,at:Date.now()};
    }
  }
  function recordEvent(item) {
    archive.chat(item.at,item);
    count = archive.count;
    feed.unshift({time:timestamp(Math.max(0,item.at-archive.start)).slice(0,8),user:item.user,text:item.text});
    if (feed.length>45) feed.pop();
  }
  function comment(c,source,at) {
    if (!c.text || typeof c.text !== 'string' || c.text.length>12000) return;
    const item = {user:String(c.user || '').slice(0,200),text:c.text,at};
    if (c.id && c.id!=='0') {
      if (seen.has(c.id)) return;
      seen.add(c.id);
      if (seen.size>8000) seen.delete(seen.values().next().value);
    }
    recent = recent.filter(x=>at-x.at<5000);
    const duplicate = recent.findIndex(x=>x.source!==source && x.user===item.user && x.text===item.text);
    if (duplicate>=0) {recent.splice(duplicate,1);return;}
    recent.push({...item,source});
    if (archive && archive.cutoff) return;
    if (archive) recordEvent(item);
    else {
      pre.push(item);
      if (pre.length>500) pre.shift();
    }
  }
  function protectWrite(action) {
    try {action();} catch {failure='写入录制文件失败，请检查“影片”文件夹权限和剩余空间。';}
  }
  async function openRoom(raw) {
    if (archive || opening) throw Error('请先结束当前操作。');
    const match = String(raw).match(/https?:\/\/[^\s<>"，。！？）】]+/i);
    if (!match) throw Error('请粘贴抖音或快手的直播间链接，也可以粘贴完整分享文字。');
    const link = new URL(match[0]);
    const platform = Object.keys(groups).find(k => groups[k].includes(link.hostname));
    if (!platform || link.username || link.password || link.port) throw Error('请使用抖音或快手的官方直播间网址。');
    link.protocol = 'https:';
    opening = true;
    try {
      if (room) {
        const previous = room;
        room=null;
        await browser.call('Target.closeTarget',{targetId:previous.id}).catch(()=>{});
      }
      reset();
      const {targetId:id} = await browser.call('Target.createTarget',{url:'about:blank',newWindow:true});
      const {sessionId:sid} = await browser.call('Target.attachToTarget',{targetId:id,flatten:true});
      room = {id,sid,platform,url:link.origin+link.pathname,title:'',handle:randomUUID(),ready:false,playing:false};
      const run = (m,p)=>browser.call(m,p,sid);
      await run('Page.enable');
      await run('Runtime.enable');
      await run('Network.enable',{maxTotalBufferSize:1024*1024,maxResourceBufferSize:65536});
      await run('Runtime.addBinding',{name:'roomObservation',executionContextName:'LiveDesk'});
      const source = 'const allowedHosts='+JSON.stringify(groups[platform])+';const captureConfig='+JSON.stringify({handle:room.handle,permittedOrigins:[origin]})+';'+observer;
      await run('Page.addScriptToEvaluateOnNewDocument',{source,worldName:'LiveDesk'});
      await run('Page.navigate',{url:link.toString()});
    } finally {opening=false;}
  }
  function event({method,params:p,sessionId}) {
    if (method==='Target.targetDestroyed' && p.targetId===consoleId) shutdown();
    if (!room) return;
    if (method==='Target.targetDestroyed' && p.targetId===room.id) {
      room=null;
      if (archive) failure='直播标签页已关闭';
      return;
    }
    if (room.sid!==sessionId) return;
    if (method==='Page.navigatedWithinDocument' || (method==='Page.frameNavigated' && !p.frame.parentId)) {
      const raw = p.frame?.url || p.url;
      if (method==='Page.navigatedWithinDocument' && p.frameId!==room.frameId) return;
      if (p.frame) room.frameId=p.frame.id;
      try {
        const u = new URL(raw);
        const next=u.origin+u.pathname;
        if (archive && next!==room.url) failure='直播间地址已改变';
        if (next!==room.url) {stats={};recent=[];seen.clear();pre=[];}
        room.url=next;
        room.allowed=groups[room.platform].includes(u.hostname);
        if (p.frame) {room.ready=false;room.playing=false;}
      } catch {room.allowed=false;}
    }
    if (!room.allowed) return;
    if (method==='Runtime.bindingCalled' && p.name==='roomObservation') {
      let data;
      try {data=JSON.parse(p.payload);} catch {return;}
      if (data.back && consoleId) browser.call('Target.activateTarget',{targetId:consoleId}).catch(()=>{});
      if (data.stats) {
        room.ready=true;room.issue=data.issue || '';room.playing=!!data.playing;room.title=String(data.title || '').slice(0,160);
        observeStats(data.stats,'dom');
      }
      if (data.comment) protectWrite(()=>comment(data.comment,'dom',Date.now()));
    }
    if (method==='Network.webSocketFrameReceived' && p.response.opcode===2 && p.response.payloadData.length<5600000) {
      let decoded;
      try {decoded=decode(room.platform,Buffer.from(p.response.payloadData,'base64'));} catch {return;}
      observeStats(decoded.stats,'wire');
      protectWrite(()=>decoded.comments.forEach(c=>comment(c,'wire',Date.now())));
    }
  }
  let quitting=false;
  function shutdown() {
    if (quitting) return;
    quitting=true;
    if (archive) protectWrite(()=>archive.finish(Date.now(),'窗口已关闭，已保留收到的分段'));
    browser?.call('Browser.close').catch(()=>{});
    server.close();
    setTimeout(()=>process.exit(),400);
  }
  async function route(url,data) {
    if (url==='/state') return {room:room&&{platform:room.platform,title:room.title,url:room.url,handle:room.handle,ready:room.ready,playing:room.playing,issue:room.issue},stats:effective(),feed,count,failure,last:!!lastDir,active:!!archive,start:archive?.start,bytes:archive?.bytes || 0};
    if (url==='/open') {await openRoom(data.url);return {};}
    if (url==='/focus' && room) {await browser.call('Target.activateTarget',{targetId:room.id});return {};}
    if (url==='/folder') {
      fs.mkdirSync(root,{recursive:true});
      spawn('/usr/bin/open',[data.last && lastDir && fs.existsSync(lastDir)?lastDir:root],{stdio:'ignore'});
      return {};
    }
    if (url==='/start') {
      if (room?.issue) throw Error(room.issue);
      if (archive || !room?.ready || room.handle!==data.handle) throw Error('直播间还未就绪，请检查直播标签页。');
      const at=Math.round(data.at);
      if (!Number.isFinite(at) || Math.abs(at-Date.now())>10000 || !/^video\/(mp4|webm)(;|$)/.test(data.mime)) throw Error('录制起点无效，请重新开始。');
      archive=new Archive(root,room.platform,room.url,room.title,data.mime,at);
      browser.call('Runtime.evaluate',{expression:"document.querySelector('[data-livedesk-back]')?.remove()"},room.sid).catch(()=>{});
      lastDir=archive.dir;failure='';feed=[];count=0;
      archive.sample(at,effective());
      pre.filter(c=>c.at>=at).forEach(recordEvent);
      pre=[];
      return {id:archive.id};
    }
    if (url==='/cut') {
      if (archive && data.id===archive.id) archive.cutoff = true;
      return {};
    }
    if (url==='/stop') {
      if (!archive || data.id!==archive.id) throw Error('录制场次已结束。');
      const at = Math.min(Date.now(),Math.max(archive.start,Number(data.at)||Date.now()));
      archive.sample(at,effective());
      archive.finish(at,data.reason || (archive.bytes?'已保存':'没有收到录像分段'));
      archive=null;
      return {};
    }
    throw Error('操作不可用。');
  }
  const server=http.createServer(async (req,res)=>{
    const reply = (code,type,body) => {res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});res.end(body);};
    const uri = new URL(req.url,'http://localhost');
    try {
      if ('http://'+req.headers.host!==origin) return reply(403,'text/plain','拒绝访问');
      if (req.method==='GET' && assets.has(uri.pathname)) {
        const [file,type]=assets.get(uri.pathname);
        return reply(200,type,fs.readFileSync(path.join(__dirname,file)));
      }
      if (req.method!=='POST' || req.headers.origin!==origin || req.headers['x-studio']!==token) return reply(403,'text/plain','拒绝访问');
      const chunk=uri.pathname==='/chunk';
      const parts=[];let size=0;
      for await (const part of req) {
        size+=part.length;
        if (size>(chunk?96*1024*1024:16000)) throw Error('分段过大，请检查磁盘和窗口状态。');
        parts.push(part);
      }
      const body=Buffer.concat(parts);
      let result;
      if (chunk) {
        if (!archive || uri.searchParams.get('id')!==archive.id) throw Error('场次不匹配。');
        archive.append(body,Number(uri.searchParams.get('n')));
        result={};
      } else result=await route(uri.pathname,JSON.parse(body.toString() || '{}'));
      reply(200,'application/json',JSON.stringify(result));
    } catch (e) {reply(400,'application/json',JSON.stringify({error:e.code==='ENOSPC'?'磁盘空间不足，已写入的文件保留在录制目录。':e.message}));}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  const dash=origin+'/#'+token;
  browser=new Browser(['--user-data-dir='+profile,'--window-size=1120,850',...(options.args || []),'--app='+dash]);
  browser.on('event',event);
  browser.on('closed',shutdown);
  process.on('SIGUSR1',()=>{if(consoleId)browser.call('Target.activateTarget',{targetId:consoleId}).catch(()=>{});});
  await browser.call('Target.setDiscoverTargets',{discover:true});
  for (let i=0;i<60 && !consoleId;i++) {
    const {targetInfos} = await browser.call('Target.getTargets');
    consoleId=targetInfos.find(t=>t.type==='page' && t.url.startsWith(origin+'/'))?.targetId;
    if (!consoleId) await wait(200);
  }
  if (!consoleId) {shutdown();throw Error('无法打开录制窗口。');}
  const interval=setInterval(()=>{if(archive && !archive.cutoff) protectWrite(()=>archive.sample(Date.now(),effective()));},5000);
  interval.unref();
  process.once('SIGTERM',shutdown);process.once('SIGINT',shutdown);
  return {browser,origin,consoleId};
}
module.exports={main};
if (require.main===module) main().catch(()=>{spawn('/usr/bin/osascript',['-e','display alert "录制台启动失败" message "请关闭先前打开的录制台窗口，再双击应用。"'],{stdio:'ignore'}).on('exit',()=>process.exit(1));});
