// Decode only the public room events needed for the local timeline.
// Field maps: saermart/DouyinLiveWebFetcher protobuf/douyin.proto and
// wbt5/real-url danmu/danmaku/kuaishou.proto.
const {gunzipSync} = require('node:zlib');

function fields(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length > 4 * 1024 * 1024) throw Error('Invalid frame');
  const result = new Map();
  let offset = 0;
  function integer() {
    let n = 0n;
    for (let shift = 0n; shift < 70n && offset < buffer.length; shift += 7n) {
      const b = buffer[offset++];
      n |= BigInt(b & 127) << shift;
      if (!(b & 128)) return n;
    }
    throw Error('Invalid integer');
  }
  while (offset < buffer.length) {
    const key = Number(integer());
    const type = key % 8;
    const id = Math.floor(key / 8);
    if (!id) throw Error('Invalid key');
    let value;
    if (type === 0) value = integer();
    else {
      let size;
      if (type === 2) size = Number(integer());
      else if (type === 1) size = 8;
      else if (type === 5) size = 4;
      else throw Error('Unknown wire type');
      if (size > buffer.length - offset) throw Error('Incomplete field');
      value = buffer.subarray(offset, offset += size);
    }
    if (!result.has(id)) result.set(id, []);
    result.get(id).push(value);
  }
  return result;
}
const first = (obj, id) => obj.get(id)?.[0];
const str = (obj, id) => first(obj, id)?.toString() || '';
function unpack(bytes) {
  return bytes?.[0] === 31 && bytes[1] === 139 ? gunzipSync(bytes, {maxOutputLength: 4194304}) : bytes;
}
function decode(platform, buffer) {
  const top = fields(buffer);
  const stats = {}, comments = [];
  if (platform === '快手') {
    if (first(top, 1) !== 310n) return {stats, comments};
    const feed = fields(unpack(first(top, 3)));
    if (feed.has(1)) stats.online = str(feed, 1);
    if (feed.has(2)) stats.likes = str(feed, 2);
    for (const data of feed.get(5) || []) {
      const item = fields(data);
      if (first(item, 7) === 2n) continue;
      comments.push({id: str(item, 1), user: str(fields(first(item, 2) || Buffer.alloc(0)), 2), text: str(item, 3)});
    }
  } else {
    if (!top.has(8)) return {stats, comments};
    const response = fields(unpack(first(top, 8)));
    for (const data of response.get(1) || []) {
      const msg = fields(data);
      const kind = str(msg, 1);
      if (!['WebcastChatMessage','WebcastLikeMessage','WebcastRoomUserSeqMessage','WebcastRoomStatsMessage'].includes(kind)) continue;
      const body = fields(first(msg, 2));
      if (kind === 'WebcastChatMessage') {
        comments.push({id: str(msg, 3), user: str(fields(first(body, 2) || Buffer.alloc(0)), 3), text: str(body, 3)});
      } else if (kind === 'WebcastLikeMessage' && body.has(3)) stats.likes = str(body, 3);
      else if (kind === 'WebcastRoomUserSeqMessage') {
        if (body.has(3)) stats.online = str(body, 3);
        if (body.has(7)) stats.views = str(body, 7);
      } else if (kind === 'WebcastRoomStatsMessage') {
        const label = [2,3,4].map(i => str(body,i)).join(' ');
        if (/累计观看|人次观看|人看过/.test(label) && body.has(5)) stats.views = str(body,5);
      }
    }
  }
  return {stats, comments};
}
module.exports = {decode};
