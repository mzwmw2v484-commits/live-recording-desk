'use strict';
const $ = id => document.getElementById(id);
const key = location.hash.slice(1) || sessionStorage.getItem('studio');
sessionStorage.setItem('studio',key);
history.replaceState(null,'',location.pathname);
let state = {}, busy = false, run = null, message='', warning=false, fetching=false;
const now = () => Math.round(performance.timeOrigin+performance.now());
async function api(route,body={},binary=false) {
  const reply=await fetch(route,{method:'POST',headers:{'X-Studio':key,'Content-Type':binary?'application/octet-stream':'application/json'},body:binary?body:JSON.stringify(body)});
  const value=await reply.json();
  if (!reply.ok) throw Error(value.error || '本地录制台未能完成操作。');
  return value;
}
function note(text,error=false) {
  message=text;warning=error;
  $('hint').textContent=text;
  $('hint').classList.toggle('error',error);
}
function render() {
  const room=state.room;
  const recording=!!run;
  document.body.classList.toggle('live',recording);
  document.body.dataset.mode = busy ? 'busy' : room?.issue ? 'attention' : room?.ready ? 'ready' : 'idle';
  $('record').disabled=busy || (!recording && (!room?.ready || !!room.issue));
  $('record').querySelector('b').textContent=recording?'停止并保存':'开始录制';
  $('open').disabled=busy || recording;
  $('url').disabled=busy || recording;
  $('platform').textContent=room?.platform || '未连接';
  $('badge').textContent=busy?(recording?'正在处理':'准备中'):recording?'录制中':room?.issue?'等待播放':room?.ready?'已连接':'待机';
  $('screenTitle').textContent=room?(room.playing?'直播画面已就绪':'已打开直播间'):'等待直播信号';
  $('screenSub').textContent=room?(room.playing?'开始录制后显示预览':'请确认直播间正在播放'):'抖音 / 快手';
  for(const k of ['online','likes','views']) $(k).textContent=state.stats?.[k] ?? '—';
  $('total').textContent=(state.count || 0)+' 条';
  $('last').hidden=!state.last || recording;
  $('disk').textContent=recording?'已写入　'+((state.bytes || 0)/1048576).toFixed(1)+' MB':'保存到　影片 / 直播录制';
  if (!message && room) $('hint').textContent=room.issue || (room.ready?'在共享窗口中选择刚打开的直播标签页，并勾选“共享标签页音频”。':'请在直播间完成加载或登录，再点左上角“返回录制台”。');
  const list=$('messages');
  if (state.feed?.length) {
    const nodes=state.feed.map(c=>{
      const el=document.createElement('div');el.className='entry';
      for (const [tag,value] of [['time',c.time],['b',c.user || '观众'],['span',c.text]]) {
        const child=document.createElement(tag);child.textContent=value;el.append(child);
      }
      return el;
    });
    list.replaceChildren(...nodes);
  } else {
    const p=document.createElement('p');p.textContent=recording?'正在等待直播间的新弹幕…':'开始录制后，收到的弹幕会按录像时间码排列。';
    list.replaceChildren(p);
  }
}
async function refresh(){
  if(fetching) return;
  fetching=true;
  try {
    state=await api('/state');
    if (run && state.failure && !run.stopping) stop(state.failure);
    render();
  } catch {note('本地录制服务连接中断，请检查录制文件夹。',true);}
  finally {fetching=false;}
}
document.querySelectorAll('.mast [data-scroll]').forEach(button => {
  button.addEventListener('click', () => {
    const section = $(button.dataset.scroll);
    section.scrollIntoView({block:'start'});
    section.focus({preventScroll:true});
  });
});
$('linkform').onsubmit=async e=>{
  e.preventDefault();
  if(busy || run) return;
  busy=true;note('正在打开直播间…');render();
  try {await api('/open',{url:$('url').value});note('');}
  catch(e){note(e.message,true);}
  finally{busy=false;await refresh();}
};
$('folder').onclick=()=>api('/folder').catch(e=>note(e.message,true));
$('last').onclick=()=>api('/folder',{last:true}).catch(e=>note(e.message,true));
$('record').onclick=()=>run?stop():start();
function stop(reason='') {
  if (!run || run.stopping) return;
  run.stopping=true;run.reason=reason;run.end=now();
  if(run.id) api('/cut',{id:run.id}).catch(()=>{});
  busy=true;note('正在保存最后一段录像…');render();
  if(run.rec.state!=='inactive') run.rec.stop();
}
// A captured tab can change pixel size when Chrome shows its sharing bar.
// Give the H.264 encoder a fixed frame size for the whole recording.
async function fixedVideo(source) {
  const reader = new MediaStreamTrackProcessor({track:source}).readable.getReader();
  const first = await reader.read();
  if (first.done) throw Error('直播标签页已停止共享。');
  const ratio = Math.min(1,1920/first.value.displayWidth,1080/first.value.displayHeight);
  const width = Math.max(2,Math.round(first.value.displayWidth*ratio/2)*2);
  const height = Math.max(2,Math.round(first.value.displayHeight*ratio/2)*2);
  const canvas = new OffscreenCanvas(width,height);
  const ctx = canvas.getContext('2d',{alpha:false});
  const video = new MediaStreamTrackGenerator({kind:'video'});
  const writer = video.writable.getWriter();
  let running=true;
  async function pump() {
    let item = first;
    try {
      while(running && !item.done) {
        const sourceFrame=item.value;
        let frame;
        try {
          const scale = Math.min(width/sourceFrame.displayWidth,height/sourceFrame.displayHeight);
          const w=Math.round(sourceFrame.displayWidth*scale),h=Math.round(sourceFrame.displayHeight*scale);
          ctx.fillStyle='#000';
          ctx.fillRect(0,0,width,height);
          ctx.drawImage(sourceFrame,(width-w)/2,(height-h)/2,w,h);
          frame=new VideoFrame(canvas,{timestamp:sourceFrame.timestamp});
          await writer.write(frame);
        } finally {frame?.close();sourceFrame.close();}
        item=await reader.read();
      }
      item.value?.close();
    } catch {if(running) stop('直播画面输入中断');}
    finally {await writer.close().catch(()=>{});reader.releaseLock();}
  }
  pump();
  return {video,close(){running=false;reader.cancel().catch(()=>{});video.stop();}};
}
async function start() {
  if(busy || run || !state.room?.ready) return;
  busy=true;render();
  let stream,session,encoderVideo;
  try {
    stream=await navigator.mediaDevices.getDisplayMedia({
      video:{displaySurface:'browser',width:{ideal:1920,max:1920},height:{ideal:1080,max:1080},frameRate:{ideal:30,max:30}},
      audio:{suppressLocalAudioPlayback:false},selfBrowserSurface:'exclude',surfaceSwitching:'exclude',systemAudio:'exclude'
    });
    const track=stream.getVideoTracks()[0], handle=track?.getCaptureHandle()?.handle;
    if(!handle || handle!==state.room.handle) throw Error('选中的画面与直播间不一致。请重新开始，并选择刚打开的直播标签页。');
    if(!stream.getAudioTracks().length) throw Error('没有收到标签页音频。请重新开始，并勾选“共享标签页音频”。');
    const mime=['video/mp4;codecs=avc1.420028,mp4a.40.2','video/webm;codecs=vp9,opus','video/webm'].find(v=>MediaRecorder.isTypeSupported(v));
    if(!mime) throw Error('当前浏览器缺少录制编码器。');
    encoderVideo=await fixedVideo(track);
    const encodedStream=new MediaStream([encoderVideo.video,...stream.getAudioTracks()]);
    const rec=new MediaRecorder(encodedStream,{mimeType:mime,videoBitsPerSecond:4500000,videoKeyFrameIntervalDuration:1500});
    session={stream,rec,at:now(),seq:0,queue:Promise.resolve(),reason:'',end:0,stopping:false};
    const current=session;
    rec.ondataavailable=e=>{
      if(!e.data.size) return;
      const seq=current.seq++;
      current.queue=current.queue.then(async()=>{
        const {id}=await current.opened;
        let last;
        for(let attempt=0;attempt<3;attempt++) {
          try {await api('/chunk?id='+id+'&n='+seq,e.data,true);return;}
          catch(err){last=err;}
        }
        throw last;
      });
      current.queue.catch(err=>{current.reason=err.message;stop(err.message);});
    };
    rec.onerror=e=>stop(e.error?.message || '浏览器编码器中断');
    rec.onstop=async()=>{
      busy=true;current.stopping=true;current.end ||= now();
      // Let the encoder flush its final chunk before releasing its input.
      encoderVideo.close();
      current.stream.getTracks().forEach(t=>t.stop());
      try {
        const {id}=await current.opened;
        try {await current.queue;} catch(e){current.reason=e.message;}
        await api('/stop',{id,at:current.end,reason:current.reason});
        note(current.reason?'录制已结束，已收到的分段已保留。'+current.reason:'已保存录像、弹幕和直播数据，可打开本场文件。',!!current.reason);
      } catch(e){note(e.message,true);}
      finally{run=null;busy=false;$('preview').srcObject=null;await refresh();}
    };
    track.onended=()=>stop('标签页共享已结束');
    track.oncapturehandlechange=()=>{if(track.getCaptureHandle()?.handle!==handle) stop('共享的直播页面已改变');};
    run=current;
    current.at=now();
    rec.start(1000);
    current.opened=api('/start',{handle,mime:rec.mimeType,at:current.at});
    current.id=(await current.opened).id;
    if(!current.stopping) {
      $('preview').srcObject=stream;
      note('正在录制所选标签页的画面和声音。请保持直播间播放。');
    }
  } catch(e) {
    if(session && session.rec.state!=='inactive') stop(e.message);
    else {encoderVideo?.close();stream?.getTracks().forEach(t=>t.stop());if(run===session)run=null;}
    note(e.name==='InvalidStateError'?'请先点一下录制台窗口，再点“开始录制”。':e.name==='NotAllowedError'?'共享未开始。请重新选择直播标签页并允许共享。':e.message,true);
  } finally {busy=!!run?.stopping;await refresh();}
}
addEventListener('beforeunload',e=>{if(run){e.preventDefault();e.returnValue='';}});
setInterval(()=>{
  const at=run?.at;
  if (!at) return;
  const s=Math.max(0,Math.floor(((run.end || now())-at)/1000));
  $('timer').textContent=[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(v=>String(v).padStart(2,'0')).join(':');
},250);
addEventListener('pagehide',()=>{
  if(run?.id) fetch('/stop',{method:'POST',keepalive:true,headers:{'X-Studio':key,'Content-Type':'application/json'},body:JSON.stringify({id:run.id,at:now(),reason:'窗口已关闭，已保留收到的分段'})}).catch(()=>{});
});
setInterval(refresh,1000);
refresh();
