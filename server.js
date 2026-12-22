import { createServer } from 'node:http';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { createReadStream, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { pipeline } from 'node:stream';
import { createGzip } from 'node:zlib';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveMcp } from './mcp.js';
import { computerAction, decisionSeat } from './public/opponent.js';
import { applyAction, createGame, CURRENT_VERSION, PORTS } from './public/game.js';

const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
const THREE = fileURLToPath(new URL('./node_modules/three/build/', import.meta.url));
const THREE_ADDONS = fileURLToPath(new URL('./node_modules/three/examples/jsm/', import.meta.url));
const KIT = fileURLToPath(new URL('./output/pdf/yongle-treasure-fleet-print-kit.pdf', import.meta.url));
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', pdf: 'application/pdf', webp: 'image/webp', glb: 'model/gltf-binary' };
const PAGE_ROUTES = { '/': 'index.html', '/print': 'print.html', '/board-preview': 'board-preview.html' };
const WEB_FILES = new Set(['index.html', 'styles.css', 'app.js', 'opponent.js', 'recommend.js', 'room-api.js', 'bulletins.js', 'art.js', 'game.js', 'campaign.js', 'dispatches.js', 'exchange.js', 'leaders.js', 'court.js', 'table.js', 'chart-layout.js', 'sea-chart.js', 'port-motion.js', 'print.html', 'print.css', 'print.js', 'board-preview.html']);
const THREE_FILES = new Set(['three.module.js', 'three.core.js']);
const THREE_ADDON_FILES = new Set(['loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js']);
const CHART_FILES = new Set(['sea-chart.webp', 'sea-chart-cover.webp', 'command-plaques.webp',
  'nine-port-board-preview.webp', 'nine-port-board-full.webp',
  ...Object.keys(PORTS).flatMap(port => [port + '.glb', port + '.webp'])]);
const STUDIO_PRODUCTS = /^(?:junk-[0-4]|leader-(?:melaka|champa|sumatra|ceylon|calicut|hormuz|adan|mogadishu)|emperor|role-[0-4]|treasure-ship|malacca|east-port|west-port|buy|sell|resupply|diplomacy|explore|build|treaty|stamp|mallet|timber|workshop)\.(?:webp|glb)$/;
const ROOM_CODE = /^[A-HJ-NP-Z2-9]{6}$/;
const ACTIONS = new Set(['choose-mission', 'sail', 'buy', 'sell', 'resupply', 'diplomacy', 'explore', 'build', 'end', 'report', 'relief', 'repair', 'pact', 'offer', 'accept-offer', 'decline-offer', 'cancel-offer']);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  let content = '';
  for await (const chunk of req.setEncoding('utf8')) {
    content += chunk;
    if (content.length > 8192) throw new HttpError(413, '请求过大');
  }
  try {
    const body = JSON.parse(content || '{}');
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new HttpError(400, '请求格式无效');
  }
}

function nameOf(input) {
  const name = typeof input === 'string' ? input.trim().normalize('NFC') : '';
  if (!name || [...name].length > 16 || /[\p{Cc}\p{Cf}]/u.test(name)) {
    throw new HttpError(400, '请输入 1–16 字的昵称');
  }
  return name;
}

function newMember(name) {
  return { name, id: randomUUID(), token: randomBytes(32).toString('base64url') };
}

function snapshot(room, viewer) {
  const { code, revision, hostId, members, game } = room;
  let publicGame = null;
  if (game) {
    const { events, invitationSchedule, dispatchSchedule, pendingLetterPort, nextDemand, players, ...visible } = game;
    publicGame = {
      ...visible,
      players: players.map(({ mission, missionChoices, ...player }) => ({
        ...player,
        ...(player.id === viewer.id && missionChoices && { missionChoices }),
        ...((game.result || player.id === viewer.id) && mission && { mission })
      }))
    };
  }
  return {
    code, revision, hostId, viewerId: viewer.id,
    members: members.map(({ id, name, ai, connected }) => ({ id, name, ...(ai && { ai, connected }) })),
    game: publicGame
  };
}

export function createApp({ dataDir = resolve(process.env.DATA_DIR ?? '.room-data'), random = Math.random } = {}) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });

  function load(code) {
    if (!ROOM_CODE.test(code)) throw new HttpError(404, '房间码无效或房间不存在');
    try {
      return JSON.parse(readFileSync(join(dataDir, code + '.json'), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') throw new HttpError(404, '房间码无效或房间不存在');
      throw error;
    }
  }

  function save(room) {
    const path = join(dataDir, room.code + '.json');
    const temp = path + '.' + randomUUID() + '.tmp';
    writeFileSync(temp, JSON.stringify(room), { mode: 0o600 });
    renameSync(temp, path);
  }

  function allocateCode() {
    while (true) {
      const code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
      try {
        load(code);
      } catch (error) {
        if (error.status === 404) return code;
        throw error;
      }
    }
  }

  function play(room, viewer, {revision, action}) {
    if (!room.game) throw new HttpError(409, '房间尚未开局');
    if (revision !== room.revision) throw new HttpError(409, '房间状态已更新，请重新选择行动');
    if (!action || !ACTIONS.has(action.type)
      || (action.type === 'sail' && typeof action.port !== 'string')
      || (action.type === 'sell' && typeof action.good !== 'string')) {
      throw new HttpError(400, '行动格式无效');
    }
    try {
      room.game = applyAction(room.game, viewer.id, action);
    } catch (error) {
      throw new HttpError(422, error.message);
    }
    room.revision++;
    save(room);
  }

  async function mcp(req,res) {
    if (req.headers.origin && !['http://','https://'].some(protocol => req.headers.origin === protocol + req.headers.host)) {
      throw new HttpError(403,'来源不匹配');
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow','POST');
      throw new HttpError(405,'仅支持 POST');
    }
    const match = /^Bearer ([A-HJ-NP-Z2-9]{6})\.([A-Za-z0-9_-]{43})$/i.exec(req.headers.authorization ?? '');
    const seat = () => {
      if (match) {
        const room = load(match[1]);
        const viewer = room.members.find(m => m.ai && m.token === match[2]);
        if (viewer) return {room,viewer};
      }
      throw new HttpError(401,'请使用房主签发的 AI 席位密钥');
    };
    const body = await readBody(req);
    const {room,viewer} = seat();
    if (!viewer.connected && body.method === 'initialize' && body.jsonrpc === '2.0' && body.params?.clientInfo?.name) {
      viewer.connected = true;
      room.revision++;
      save(room);
    }
    return serveMcp(req,res,body,() => {
      const {room,viewer} = seat();
      return snapshot(room,viewer);
    },(revision,action) => {
      const {room,viewer} = seat();
      play(room,viewer,{revision,action});
      return snapshot(room,viewer);
    });
  }

  async function api(req, res, url) {
    const endpoint = url.pathname.slice(5);
    const code = (url.searchParams.get('code') ?? '').trim().toUpperCase();
    if (endpoint === 'state' && req.method === 'GET') {
      const room = load(code);
      const viewer = room.members.find((member) => !member.ai && member.token === req.headers['x-player-token']);
      if (!viewer) throw new HttpError(401, '请加入房间后查看状态');
      return json(res, 200, snapshot(room, viewer));
    }
    if (req.method !== 'POST' || !['create', 'join', 'start', 'action', 'rematch', 'add-ai', 'remove-ai', 'assist-ai'].includes(endpoint)) {
      throw new HttpError(404, '接口不存在');
    }
    const body = await readBody(req);
    if (endpoint === 'create') {
      const viewer = newMember(nameOf(body.name));
      const room = { code: allocateCode(), revision: 0, hostId: viewer.id, members: [viewer], game: null };
      save(room);
      return json(res, 201, { ...snapshot(room, viewer), token: viewer.token });
    }

    // After the request body has arrived, load, validate and persist in one synchronous turn.
    const room = load(code);
    if (endpoint === 'join') {
      if (room.game) throw new HttpError(409, '本局已开始，请等待房主开放下一局');
      if (room.members.length >= 5) throw new HttpError(409, '房间已满');
      const name = nameOf(body.name);
      if (room.members.some((member) => member.name.toLowerCase() === name.toLowerCase())) {
        throw new HttpError(409, '这个昵称已有人使用');
      }
      const viewer = newMember(name);
      room.members.push(viewer);
      room.revision++;
      save(room);
      return json(res, 201, { ...snapshot(room, viewer), token: viewer.token });
    }

    const viewer = room.members.find((member) => !member.ai && member.token === req.headers['x-player-token']);
    if (!viewer) throw new HttpError(401, '房间身份无效，请从原浏览器重新进入');
    if (endpoint === 'add-ai' || endpoint === 'remove-ai' || endpoint === 'assist-ai') {
      if (room.hostId !== viewer.id) throw new HttpError(403, '只有房主可以管理 AI');
      if (body.revision !== room.revision) throw new HttpError(409,'房间状态已更新，请重试');
      if (endpoint === 'assist-ai') {
        const ai = room.members.find(m => m.ai && m.id === decisionSeat(room.game));
        if (!ai) throw new HttpError(409,'当前无需 AI 行动');
        play(room,ai,{revision:body.revision,action:computerAction(room.game)});
        return json(res,200,snapshot(room,viewer));
      }
      if (room.game) throw new HttpError(409,'开局后不能变更席位');
      let bearer;
      if (endpoint === 'add-ai') {
        if (room.members.length >= 5) throw new HttpError(409,'房间已满');
        let index = 1;
        while (room.members.some(m => m.name === 'AI 船长 ' + index)) index++;
        const ai = {...newMember('AI 船长 ' + index),ai:true,connected:false};
        room.members.push(ai);
        bearer = room.code + '.' + ai.token;
      } else {
        const index = room.members.findIndex(m => m.ai && m.id === body.id);
        if (index < 0) throw new HttpError(404,'AI 席位不存在');
        room.members.splice(index,1);
      }
      room.revision++;
      save(room);
      return json(res,200,{...snapshot(room,viewer),bearer});
    }
    if (endpoint === 'start' || endpoint === 'rematch') {
      if (room.hostId !== viewer.id) throw new HttpError(403, '只有房主可以执行此操作');
      if (endpoint === 'start') {
        if (room.game) throw new HttpError(409, '本局已开始');
        if (room.members.length < 2) throw new HttpError(409, '至少需要 2 名玩家');
        if (room.members.some(m => m.ai && !m.connected)) throw new HttpError(409,'请先连接或移除待接入的 AI');
        const mode = body.mode ?? 'standard';
        if (!['standard', 'beginner'].includes(mode)) throw new HttpError(400, '未知游戏模式');
        room.game = createGame(room.members, random, CURRENT_VERSION, mode);
      } else {
        if (!room.game?.result) throw new HttpError(409, '本局尚未结束');
        room.game = null;
      }
    } else {
      play(room,viewer,body);
      return json(res,200,snapshot(room,viewer));
    }
    room.revision++;
    save(room);
    return json(res, 200, snapshot(room, viewer));
  }

  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/mcp') return await mcp(req,res);
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (!['GET', 'HEAD'].includes(req.method)) throw new HttpError(404, '页面不存在');
      const filename = PAGE_ROUTES[url.pathname] ?? url.pathname.slice(1);
      let path;
      if (filename === 'yongle-treasure-fleet-print-kit.pdf' || filename === 'seven-seas-print-kit.pdf') path = KIT;
      else if (WEB_FILES.has(filename)) path = join(PUBLIC, filename);
      else if (url.pathname.startsWith('/vendor/') && THREE_FILES.has(filename.slice(7))) path = join(THREE, filename.slice(7));
      else if (filename.startsWith('vendor/addons/') && THREE_ADDON_FILES.has(filename.slice(14))) path = join(THREE_ADDONS, filename.slice(14));
      else if (filename.startsWith('assets/') && (CHART_FILES.has(filename.slice(7)) || STUDIO_PRODUCTS.test(filename.slice(7)))) path = join(PUBLIC, filename);
      if (!path) throw new HttpError(404, '页面不存在');
      const { size, mtimeMs } = statSync(path);
      const extension = filename.split('.').pop();
      const compressible = ['html', 'css', 'js', 'glb'].includes(extension);
      const gzip = compressible && req.headers['accept-encoding']?.split(',').some((entry) => {
        const [encoding, quality] = entry.trim().split(';');
        return encoding.toLowerCase() === 'gzip' && (!quality || !/^\s*q\s*=\s*0(?:\.0*)?\s*$/.test(quality));
      });
      const etag = `W/"${size.toString(16)}-${mtimeMs.toString(16)}"`;
      const headers = {
        'Content-Type': TYPES[extension],
        'Cache-Control': filename.startsWith('assets/') ? 'public, max-age=3600' : 'no-cache',
        ETag: etag,
        ...(compressible && { Vary: 'Accept-Encoding' }),
        ...(gzip ? { 'Content-Encoding': 'gzip' } : { 'Content-Length': size })
      };
      if (req.headers['if-none-match']?.split(/,\s*/).some(value => value === '*' || value === etag)) {
        delete headers['Content-Length'];
        res.writeHead(304, headers);
        return res.end();
      }
      res.writeHead(200, headers);
      if (req.method === 'HEAD') return res.end();
      const file = createReadStream(path);
      if (gzip) pipeline(file, createGzip({ level: 4 }), res, () => {});
      else pipeline(file, res, () => {});
    } catch (error) {
      const status = error.status ?? (error.code === 'ERR_INVALID_URL' ? 400 : error.code === 'ENOENT' ? 404 : 500);
      if (status === 500) console.error(error);
      if (!res.headersSent) json(res, status, { error: status === 500 ? '服务器暂时不可用' : status === 404 && !error.status ? '文件不存在' : error.message });
      else res.end();
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST || '0.0.0.0';
  createApp().listen(port, host, function () {
    console.log(`永乐宝船 · http://localhost:${this.address().port}`);
  });
}
