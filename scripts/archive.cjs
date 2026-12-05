const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
function timestamp(ms) {
  const s = Math.floor(ms / 1000);
  return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':')+'.'+String(Math.floor(ms)%1000).padStart(3,'0');
}
function line(values) {
  return values.map(value => {
    let text = String(value ?? '');
    if (/^\s*[=@+\-\t\r]/.test(text)) text = "'"+text;
    return '"'+text.replaceAll('"','""')+'"';
  }).join(',')+'\r\n';
}
class Archive {
  constructor(root,platform,url,title,mime,start) {
    this.start = start;
    this.count = 0;
    this.bytes = 0;
    this.chunks = 0;
    this.id = randomUUID();
    const day = new Date(start);
    const clock = day.toLocaleTimeString('en-GB',{hour12:false}).replaceAll(':','-');
    const date = day.toLocaleDateString('sv-SE');
    this.dir = path.join(root,date+' '+clock+' '+platform+' '+this.id.slice(0,5));
    fs.mkdirSync(this.dir,{recursive:true});
    this.movie = path.join(this.dir,'直播录像.'+(mime.includes('mp4')?'mp4':'webm'));
    this.chats = path.join(this.dir,'弹幕.csv');
    this.metrics = path.join(this.dir,'直播数据.csv');
    fs.writeFileSync(this.chats,'\uFEFF'+line(['录像时间码','距开始毫秒','本地接收时间 ISO','观众昵称','弹幕']));
    fs.writeFileSync(this.metrics,'\uFEFF'+line(['录像时间码','距开始毫秒','采样时间 ISO','在线人数','点赞','累计观看']));
    this.meta = {平台:platform,直播间:url,标题:title,开始时间:new Date(start).toISOString(),时间基准:'时间码从录像开始计，弹幕按本机接收时间记录，网页显示的概数保留原单位。',录像格式:mime,状态:'录制中'};
    this.save();
  }
  save() {
    const target = path.join(this.dir,'场次.json');
    fs.writeFileSync(target+'.tmp',JSON.stringify(this.meta,null,2));
    fs.renameSync(target+'.tmp',target);
  }
  append(buffer,sequence) {
    if (sequence < this.chunks) return;
    if (sequence !== this.chunks) throw Error('视频分段顺序错误，请结束本次录制。');
    fs.appendFileSync(this.movie,buffer);
    this.bytes += buffer.length;
    this.chunks++;
  }
  row(at,values) {
    const ms = Math.max(0,Math.round(at-this.start));
    return line([timestamp(ms),ms,new Date(at).toISOString(),...values]);
  }
  chat(at,comment) {
    fs.appendFileSync(this.chats,this.row(at,[comment.user,comment.text]));
    this.count++;
  }
  sample(at,stats) {
    fs.appendFileSync(this.metrics,this.row(at,[stats.online,stats.likes,stats.views]));
  }
  finish(at,reason) {
    Object.assign(this.meta,{结束时间:new Date(at).toISOString(),时长毫秒:Math.max(0,at-this.start),弹幕条数:this.count,录像字节:this.bytes,状态:reason});
    this.save();
  }
}
module.exports = {Archive,timestamp};
