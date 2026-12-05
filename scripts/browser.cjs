const {spawn} = require('node:child_process');
const {EventEmitter} = require('node:events');
class Browser extends EventEmitter {
  constructor(args) {
    super();
    this.next = 0;
    this.pending = new Map();
    this.process = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
      '--remote-debugging-pipe','--no-first-run','--no-default-browser-check',
      '--disable-background-timer-throttling','--disable-renderer-backgrounding', ...args
    ], {stdio:['ignore','ignore','ignore','pipe','pipe']});
    let parts = [];
    this.process.stdio[4].on('data', data => {
      let end;
      while ((end = data.indexOf(0)) >= 0) {
        parts.push(data.subarray(0,end));
        const msg = JSON.parse(Buffer.concat(parts).toString());
        parts = [];
        data = data.subarray(end + 1);
        if (msg.id) {
          const request = this.pending.get(msg.id);
          if (request) {
            this.pending.delete(msg.id);
            clearTimeout(request.timer);
            if (msg.error) request.reject(new Error(msg.error.message));
            else request.resolve(msg.result);
          }
        } else this.emit('event',msg);
      }
      if (data.length) parts.push(data);
    });
    this.process.stdio[3].on('error',()=>{});
    this.process.on('exit', () => this.emit('closed'));
    this.process.on('error', () => this.emit('closed'));
  }
  call(method, params = {}, sessionId) {
    const id = ++this.next;
    return new Promise((resolve,reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(Error('直播窗口暂时没有响应，请重新打开直播间。'));
      }, 8000);
      this.pending.set(id,{resolve,reject,timer});
      this.process.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
    });
  }
}
module.exports = {Browser};
