// Runs in the selected room. The controller supplies allowedHosts and captureConfig.
(() => {
  if (window !== top || !allowedHosts.includes(location.hostname)) return;
  navigator.mediaDevices?.setCaptureHandleConfig(captureConfig);
  const send = payload => window.roomObservation(JSON.stringify(payload));
  const clean = s => (s || '').replace(/\s+/g, ' ').trim();
  const rows = '.chat-history .comment-cell, .chat-history .chat-info, .chat-history .chat-item, [data-e2e="chat-message"], [data-e2e="chatroom-message"], .webcast-chatroom___item, .webcast-chatroom___content-with-emoji, .danmaku-item';
  const seen = new WeakMap();
  function comment(row) {
    const line = clean(row.innerText);
    if (!line || seen.get(row) === line || line.length > 700) return;
    seen.set(row, line);
    if (row.matches('.comment-cell')) {
      const user = clean(row.querySelector('.username')?.innerText).replace(/[：:]$/, '').trim();
      const text = clean(row.querySelector('.comment')?.innerText);
      if (user && text) send({comment:{user,text},at:Date.now()});
      return;
    }
    const match = /^(.{1,64}?)\s*[:：]\s*(.+)$/u.exec(line);
    if (match) send({comment:{user:match[1],text:match[2]},at:Date.now()});
  }
  function attach() {
    const back = document.createElement('button');
    back.setAttribute('data-livedesk-back','');
    back.textContent = '↩  返回录制台';
    back.style.cssText = 'position:fixed;z-index:2147483647;top:12px;left:12px;background:#a4efd5;color:#18322a;padding:9px 17px;border:2px solid #263e3c;border-radius:0;box-shadow:3px 3px #191b24;font:600 14px system-ui;cursor:pointer';
    back.addEventListener('click', () => {back.remove();send({back:true});});
    document.body.append(back);
    document.querySelectorAll(rows).forEach(row => seen.set(row,clean(row.innerText)));
    const observer = new MutationObserver(changes => {
      const touched = new Set();
      for (const change of changes) {
        const el = change.target.nodeType === 1 ? change.target : change.target.parentElement;
        const parentRow = el?.closest(rows);
        if (parentRow) touched.add(parentRow);
        for (const node of change.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.matches(rows)) touched.add(node);
          else node.querySelectorAll(rows).forEach(row => touched.add(row));
        }
      }
      touched.forEach(comment);
    });
    observer.observe(document.body,{subtree:true,childList:true,characterData:true});
    const labels = {
      online:'在线人数|在线观众|当前在线|人在线|人正在看',
      likes:'本场点赞|累计点赞|获赞|点赞数|点赞|人点赞',
      views:'累计观看人数|累计观看|人次观看|人看过|人次看过'
    };
    const number = '([0-9][0-9,.]*(?:万|亿|[wW])?\\+?)';
    const readers = Object.entries(labels).map(([key,label]) => [key, new RegExp('^(?:'+label+')\\s*[:：·]?\\s*'+number+'(?:人|次)?$'),new RegExp('^'+number+'\\s*(?:'+label+')$')]);
    function measure() {
      const stats = {};
      // Inspect short, visible numeric labels outside the chat and recommendations.
      const walker = document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
      let node, count = 0;
      while ((node = walker.nextNode()) && count++ < 12000) {
        const txt = clean(node.textContent);
        if (txt.length > 40 || !/在线|点赞|获赞|累计观看|人看过|人次观看|人正在看/.test(txt)) continue;
        const el = node.parentElement;
        if (!el || el.closest('script,style,textarea,[contenteditable="true"],a,.chat-history,[data-e2e*="chat"],[class*="chatroom"],[class*="recommend"]') || !el.getClientRects().length) continue;
        for (const sample of [txt,clean(el.innerText),clean(el.parentElement?.innerText)]) {
          if (sample.length > 45) continue;
          for (const [key,before,after] of readers) {
            const match = before.exec(sample) || after.exec(sample);
            if (match) stats[key] = match[1];
          }
        }
      }
      const playing = Array.from(document.querySelectorAll('video')).some(v => !v.paused && v.readyState >= 2 && !v.ended);
      const visibleText = playing ? '' : document.body.innerText.slice(0,13000);
      let issue = '';
      if (/请求过快|访问过于频繁/.test(visibleText)) issue = '平台提示请求过快。请稍后在直播间刷新，确认恢复播放后再录制。';
      else if (/直播已结束|直播间已关闭|主播暂未开播|主播未开播/.test(visibleText)) issue = '直播间当前未开播，请更换直播间或等待开播。';
      send({stats,playing,issue,title:document.title});
    }
    measure();
    setInterval(measure,2500);
  }
  if (document.body) attach();
  else document.addEventListener('DOMContentLoaded',attach,{once:true});
})();
