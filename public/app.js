import { campaign, invitationValue, MISSIONS, missionDone, MISSION_POINTS, relation } from './campaign.js';
import { EXCHANGE_REPLIES } from './exchange.js';
import { LEADERS, ROLE_RULES, council, signed, award, returnsGold } from './leaders.js';
import {
  GOODS, PORTS, DEPARTURE_PORT, hasDeparture, ROLES, EVENTS, active, applyAction, cargoCount, createGame,
  describe, neighbors, objectives, score, soleTreaties, wind
} from './game.js';
import { EDICTS, HISTORY, SCENARIO, TRIBUTES, VOYAGES, foreignCharts, progress, sealCount } from './court.js';
import { paintIcons } from './art.js';
import { flatPoint, paintFlatRoutes, sailColors, sites } from './sea-chart.js';
import { createTable, mountMiniature } from './table.js';

const screen = document.querySelector('#screen');
const portraitChart = matchMedia('(max-aspect-ratio: 7/8)');
portraitChart.addEventListener('change', () => {
  if (table===null && gameNow()) render();
});
const modal = document.querySelector('#modal');
const modalContent = document.querySelector('#modal-content');
const toastBox = document.querySelector('#toast');
const routeCode = new URL(location.href).searchParams.get('room') ?? '';
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const icon = (name) => `<span data-icon="${name}" aria-hidden="true"></span>`;
const renderAsset = (name, className = '') => `<img class="studio-asset ${className}" src="/assets/${name}.webp" alt="" draggable="false">`;
const field = (name, text, extra = '') => `<label>${text}<input name="${name}" ${extra} required></label>`;
const localNames = ['一号船队', '二号船队', '三号船队', '四号船队', '五号船队'];
const makeLocal = (size) => createGame(localNames.slice(0, size).map((name, index) => ({ id: String(index), name })));

let local = makeLocal(2);
let selected = active(local).port;
let room = null;
let token = '';
let view = 'local';
let mutation = false;
let network = true;
let toastTimer;
let selectedSale = '';
let shownResult;
let renderLocations = {};
let table;
let topDown = false;
let inspectedPlayer = '';
let portOpen = false;
let portTab = 'market';
let showGuide = true;
let fullChart = false;
let closeMiniature;
let sessionCounter = 0;
let pendingPoll = false;
let showing = '';

function gameNow() {
  return view === 'online' ? room?.game : local;
}

function ourTurn(game) {
  return !game.result && !game.offer && (view === 'local' || (network && active(game).id === room.viewerId));
}

function notice(message) {
  toastBox.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastBox.textContent = ''; }, 4000);
}

function courtNotice(before, after) {
  if (!before?.court || !after?.court || after.result) return;
  if (before.court.current !== after.court.current) {
    const passed = after.court.verdicts.at(-1).seals;
    notice(`永乐帝${passed ? '赐御印一枚' : '改颁诏令'} · 新诏「${EDICTS[after.court.current].name}」`);
  } else if (council(after) && after.players.some((p,i) => p.reported && !before.players[i]?.reported)) {
    notice('永乐帝已收奏报 · 本船声望 +4');
  } else if (!before.court.report && after.court.report) {
    notice('永乐帝已收奏报 · 呈交者声望 +3');
  } else if (active(before).id !== active(after).id &&
    after.players[before.turn]?.discoveries.length > active(before).discoveries.length) {
    notice('已解锁永乐纪事 · 在菜单「船队」中查阅');
  } else if (after.players.some((p, i) => p.relief && !before.players[i]?.relief)) {
    notice('永乐帝准奏 · 获得 3 补给，个人总分 −2');
  }
}

function sessionFor(code) {
  try { return localStorage.getItem('seven-seas:' + code) ?? ''; }
  catch { return ''; }
}

function saveSession(code, credential) {
  try { localStorage.setItem('seven-seas:' + code, credential); } catch {}
}

function setUrl(code) {
  const url = new URL(location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  history.replaceState(null, '', url);
}

function statusPanel(game) {
  return `<button class="voyage-status hud-button" type="button" data-modal="voyage" aria-label="第 ${game.round} 轮，查看航程">
    <span>第 <b>${game.round}</b><small> / 8 轮</small></span><i></i>
    <span class="wind-status">${icon('wind')}${wind(game)}顺风</span>
  </button>`;
}

function chartPanel(game) {
  const player = active(game);
  const portrait = portraitChart.matches;
  const options = neighbors(player.port, game);
  const markers = Object.entries(PORTS).filter(([id]) => id !== DEPARTURE_PORT || hasDeparture(game)).map(([id, port]) =>
    `<button type="button" class="port-marker ${selected === id && portOpen ? 'selected' : ''} ${options.includes(id) ? 'adjacent' : ''} ${player.port === id ? 'current' : ''} ${relation(game,id).invited ? 'invited' : ''}"
      data-port="${id}" style="left:${flatPoint(sites[id].town,portrait).x}%;top:${flatPoint(sites[id].town,portrait).y}%" aria-expanded="${selected === id && portOpen}"
      aria-controls="port-sheet" title="${port.name}${relation(game,id).invited ? " · 有邀约" : ""}${options.includes(id) ? ' · 相邻港口' : ''}">
      <span>${port.name}</span>${relation(game,id).invited ? '<b aria-hidden="true">邀约</b>' : ''}</button>`).join('');
  const ships = game.players.map((member) => {
    const port = flatPoint(sites[member.port].berth,portrait);
    const previous = sites[renderLocations[member.id]];
    const sharing = game.players.filter(other => other.port === member.port);
    const offset = sharing.indexOf(member) - (sharing.length-1)/2;
    return `<img class="map-vessel" src="/assets/junk-${member.role}.webp" data-vessel="${member.role}"
      style="left:${port.x}%;top:${port.y}%;--offset:${offset * 85}%" alt=""
      ${previous ? `data-dx="${flatPoint(previous.berth,portrait).x - port.x}" data-dy="${flatPoint(previous.berth,portrait).y - port.y}"` : ''}>`;
  }).join('');
  return `<div class="chart" id="chart" aria-label="西洋航海图">
    <img id="map-art" class="map-layer" src="/assets/sea-chart.webp" alt="">
    <canvas id="map-routes" class="map-layer" width="1774" height="887" aria-hidden="true"></canvas>
    ${ships}${markers}<p class="motion-caption" role="status"></p>
  </div>`;
}

const actionNames = { buy: '买入', sell: '出售', resupply: '补给', diplomacy: '外交', explore: '探索', build: '建设' };
const portTabs = [
  { key: 'market', label: '贸易', symbol: 'coin', actions: ['buy', 'sell'] },
  { key: 'envoy', label: '出使', symbol: 'seal', actions: ['diplomacy', 'explore'] },
  { key: 'supplies', label: '船务', symbol: 'anchor', actions: ['resupply', 'build'] }
];

function actingDock(game) {
  const player = active(game);
  const interactive = ourTurn(game) && !mutation;
  const departing = player.port === DEPARTURE_PORT && !game.result;
  const label = game.result ? '航程结束' : view === 'local' ? '当前行动' : interactive ? '轮到你' : network ? '等待行动' : '正在重连';
  return `<div class="acting-dock">
    <button class="crew-toggle hud-button" type="button" data-player="${escape(player.id)}" aria-label="查看${escape(player.name)}">
      ${renderAsset('role-' + player.role)}<span><small>${label}</small><strong>${escape(player.name)}</strong></span>
      <span class="dock-resources">
        <span title="金币">${icon('coin')}${player.gold}</span>
        <span title="补给">${icon('supply')}${player.supplies}<small>/8</small></span>
      </span>
      <span class="ap" aria-label="剩余 ${game.ap} 行动点">${[0, 1, 2].map((i) => `<i class="${game.ap > i ? 'filled' : ''}"></i>`).join('')}</span>
    </button>
    <div class="dock-controls">
      <button class="hud-button dock-port" type="button" data-port-toggle aria-expanded="${portOpen}" aria-controls="port-sheet">${icon('anchor')}${portOpen ? '收起港口' : '港口行动'}</button>
      ${departing ? `<button class="utility primary end-turn" type="button" data-depart aria-label="从刘家港启航"${interactive ? '' : ' disabled'}>${icon('sail')}<span><span class="origin-name">从刘家港</span>启航</span></button>` : `
      <button class="utility primary end-turn" type="button"${game.result ? ' data-modal="result"' : ' data-action="end"'}${game.result || interactive ? '' : ' disabled'}>
        ${game.result ? '查看结算' : '结束回合'}${icon('arrow')}
      </button>`}
    </div>
  </div>`;
}

const myShip = game => view === 'local' ? active(game) : game.players.find(p => p.id === room.viewerId);

function relationsText(game, id) {
  if (!campaign(game)) return '';
  const status = relation(game, id);
  return [
    status.invited && `邀约 +${invitationValue(id)} 声望 · 探索可免礼`,
    status.allied && '友港补给 +1',
    status.busy && '本轮再缔约 −1 声望'
  ].filter(Boolean).join(' · ');
}

function invitationPanel(game) {
  const offers = game.invited.filter(id => relation(game, id).invited);
  return `<h2 id="modal-title">列国邀约</h2><p>每区邀约在第 3、5 轮换港。每港本阶段首位缔约者得赏。第 5 轮邀约留至终局。</p>
    <div class="envoys">${offers.length ? offers.map(id => `<article>
      ${renderAsset('leader-' + id)}<div><strong>${PORTS[id].name}</strong><span>${relationsText(game,id)}</span>
      <button type="button" class="utility" data-jump-port="${id}">查看港口</button></div></article>`).join('') : '<p>本阶段邀约均已接受。</p>'}</div>`;
}

function missionPanel(game) {
  const ship = myShip(game);
  const mission = MISSIONS[ship?.mission];
  return `<h2 id="modal-title">密封使命</h2><p>${escape(ship.name)} · 请本人查看</p>
    <div class="decree"><h3>${mission.name}</h3><p>${mission.text}</p><b>${missionDone(ship) ? '条件已满足' : '尚未完成'} · 返航结算 +${MISSION_POINTS} 分</b></div>`;
}

function bundleText(side) {
  return [side.gold && side.gold + ' 金币', side.supplies && side.supplies + ' 补给',
    side.amount && GOODS[side.good] + ' ×' + side.amount,
    side.promise && '承诺与' + PORTS[side.promise].name + '缔约'].filter(Boolean).join('、') || '无';
}

function tradeInventory(ship) {
  const goods = Object.entries(ship.cargo).map(([id,count]) => GOODS[id] + ' ×' + count);
  return [ship.gold + ' 金币', ship.supplies + ' 补给', ...goods].join('、');
}

function tradePanel(game) {
  const offer = game.offer;
  const ship = myShip(game);
  const others = game.players.filter(p => p.id !== ship.id && p.port === ship.port && p.port !== DEPARTURE_PORT);
  const name = id => escape(game.players.find(p => p.id === id).name);
  const ledger = game.promises.length ? `<details><summary>外交承诺记录</summary><ul class="result-tasks">${game.promises.map(p =>
    `<li>${name(p.from)}答应${name(p.to)}与${PORTS[p.port].name}缔约 <strong>${game.players.find(s=>s.id===p.from).diplomacy.includes(p.port) ? '已履行' : '待履行'}</strong></li>`).join('')}</ul></details>` : '';
  if (offer) {
    const mayAnswer = view === 'local' || (network && ship.id === offer.to);
    const mayCancel = view === 'local' || (network && ship.id === offer.from);
    return `<h2 id="modal-title">船队交换</h2><p>由 ${name(offer.to)} 决定是否同意。</p>
      <ul class="result-tasks"><li>${name(offer.from)}给出 <strong>${bundleText(offer.give)}</strong></li>
      <li>${name(offer.to)}给出 <strong>${bundleText(offer.take)}</strong></li></ul>
      <p class="form-error" role="alert"></p><div class="modal-buttons">${mayAnswer ? '<button class="utility primary" data-action="accept-offer">同意交换</button><button class="utility" data-action="decline-offer">拒绝</button>' : ''}
      ${mayCancel ? '<button class="utility" data-action="cancel-offer">撤回</button>' : ''}</div>${ledger}`;
  }
  if (!ourTurn(game) || !others.length || game.offerMade) {
    return `<h2 id="modal-title">船队交换</h2><p>${game.result ? '航程已结束。' : game.offerMade && ourTurn(game)
      ? '本回合已经提议过。' : '轮到你且与其他船队同港时，可以提议交换。'}</p>${ledger}`;
  }
  const side = (key, label) => `<fieldset><legend>${label}</legend><div class="trade-fields">
    <label>金币<input name="${key}-gold" type="number" min="0" max="99" value="0"></label>
    <label>补给<input name="${key}-supplies" type="number" min="0" max="8" value="0"></label>
    <label>商品<select name="${key}-good"><option value="">无</option>${Object.entries(GOODS).map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}</select></label>
    <label>件数<input name="${key}-amount" type="number" min="0" max="4" value="0"></label>
    </div><label>外交承诺<select name="${key}-promise"><option value="">无</option>${Object.entries(PORTS).filter(([id])=>id!==DEPARTURE_PORT).map(([id,port])=>`<option value="${id}">与${port.name}缔约</option>`).join('')}</select></label></fieldset>`;
  return `<h2 id="modal-title">船队交换</h2><p>同意后发起方花 1 行动点。外交承诺公开记录，由船长自行履行。</p>
    <form id="trade-form"><label>交换对象<select name="to">${others.map(p=>`<option value="${escape(p.id)}">${escape(p.name)}</option>`).join('')}</select></label><small>我方持有 ${tradeInventory(ship)}</small><small id="other-inventory">对方持有 ${tradeInventory(others[0])}</small>
      <div class="trade-sides">${side('give', '我给出')}${side('take', '对方给出')}</div>
      <p class="form-error" role="alert"></p><button type="submit" class="utility primary">发出提议</button></form>${ledger}`;
}

function audience(game, id, docked) {
  if (!council(game)) return '';
  const leader = LEADERS[id], port = PORTS[id], p = active(game);
  const done = p.diplomacy.includes(id);
  const ready = leader.accepts(p, signed(game));
  return `<div class="leader-banner">${renderAsset('leader-' + id)}
    <div><small>${leader.title} · ${done ? '本船已缔约' : signed(game).has(id) ? '友港' : '待通使'}</small>
    <strong>${leader.name}</strong>
    <span>${docked ? '' : GOODS[port.gift]+' 或 '}${leader.need}${ready ? ' ✓' : ''}</span>
    ${relationsText(game,id) ? `<span class="relations">${relationsText(game,id)}</span>` : ''}</div></div>`;
}

function directory(game) {
  const ports = signed(game);
  return `<h2 id="modal-title">列国首领</h2>
    <p>点所在港口的「出使」。献礼或完成首领条件，任选其一，每船每港只能缔约一次。以下为基础声望。</p>
    <div class="envoys">${['melaka','champa','sumatra','ceylon','calicut','hormuz','adan','mogadishu'].map(id => {
      const l = LEADERS[id], port = PORTS[id];
      return `<article>${renderAsset('leader-' + id)}<div>
        <small>${port.name} · ${l.title}${ports.has(id) ? ' · 已通使 ✓' : ''}</small>
        <strong>${l.name}</strong>
        <span>献${GOODS[port.gift]} +${award(id,port.fame)}　${l.offer} +${award(id,port.fame,true)}</span>
        <span>${l.need}${returnsGold(id) ? " · 缔约赠 1 金币" : ""}</span></div></article>`;
    }).join('')}</div>
    <p class="muted">人物据《明史》卷三二四至三二六等资料选取。部分以王号代称。造型、会面与条件为游戏创作。</p>`;
}

function portPanel(game) {
  if (!portOpen) return '';
  const player = active(game);
  const port = PORTS[selected];
  const interactive = ourTurn(game) && !mutation;
  const docked = selected === player.port;
  const travel = describe(game, { type: 'sail', port: selected });
  const context = docked ? '当前停泊港' : travel.route ? (travel.route.favorable ? '顺风航线' : '逆风航线') : '非相邻港口';
  let body;
  if (selected === DEPARTURE_PORT) {
    body = `<p class="port-note">大明 · 中国太仓。${docked ? '出海航段不耗行动点和补给。' : '远航自这里启程。'}</p>
      ${docked ? `<button class="utility primary sail-button" type="button" data-depart${interactive ? '' : ' disabled'}>${icon('sail')}驶向马六甲</button>` : ''}`;
  } else if (!docked) {
    body = `${audience(game, selected, false)}<div class="route-preview"><span>${PORTS[player.port].name}</span>${icon('arrow')}<strong>${port.name}</strong></div>
      <div class="port-goods"><span>特产 <b>${GOODS[port.good]}</b></span><span>高价收购 <b>${GOODS[port.gift]}</b></span></div>
      ${travel.route ? `<button type="button" class="utility primary sail-button" data-action="sail"${!interactive || !travel.enabled ? ' disabled' : ''}>
        ${icon('sail')}${travel.enabled ? travel.route.departure ? '驶向马六甲 · 免费启航' : `启航 · ${travel.route.cost} 补给` : travel.reason}</button>` : '<p class="port-note">只能沿航线移动到相邻港口。</p>'}`;
  } else {
    const inventory = Object.entries(player.cargo);
    if (!inventory.some(([good]) => good === selectedSale)) {
      selectedSale = (inventory.find(([good]) => good !== port.good) ?? inventory[0])?.[0] ?? '';
    }
    const actionRow = (type) => {
      const info = describe(game, { type, good: selectedSale });
      const goods = type === 'buy' ? GOODS[port.good] : type === 'sell' ? GOODS[selectedSale] : '';
      const label = type === 'pact' ? info.label : type === 'diplomacy' && council(game) ? '献礼缔约' : actionNames[type];
      const detail = goods ? `${goods} · ${info.detail}` : info.detail;
      return `<div class="action-piece">
        <button type="button" class="action-card" data-action="${type}"${!interactive || !info.enabled ? ' disabled' : ''} title="${escape(info.reason || detail)}">
          ${renderAsset(type === 'pact' ? 'diplomacy' : type)}<span><strong>${label}</strong><small>${escape(info.enabled ? detail : type === 'diplomacy' && council(game) && !player.diplomacy.includes(selected) ? '缺少' + GOODS[port.gift] : info.reason)}</small></span><span class="action-cost">1 点</span>
        </button>
        ${type === 'sell' && inventory.length > 1 ? `<select aria-label="选择出售商品" id="sale">${inventory.map(([good]) => `<option value="${good}"${good === selectedSale ? ' selected' : ''}>${GOODS[good]}</option>`).join('')}</select>` : ''}
      </div>`;
    };
    body = `<div class="port-tabs" aria-label="港口行动分类">${portTabs.map(({ key, label, symbol }) =>
      `<button type="button" data-port-tab="${key}" aria-pressed="${portTab === key}">${icon(symbol)}${label}</button>`).join('')}</div>
      ${portTab === 'envoy' ? audience(game, selected, true) : ''}
      <div class="hand">${(council(game) && portTab === 'envoy' ? ['diplomacy','pact','explore'] : portTabs.find(({ key }) => key === portTab).actions).map(actionRow).join('')}</div>
      ${portTab === 'envoy' && player.discoveries.includes(selected) ? `<p class="port-note">永乐纪事 · ${VOYAGES[selected]}</p>` : ''}
      ${campaign(game) && portTab === 'market' && game.players.some(p => p.id !== player.id && p.port === selected) ? '<button type="button" class="utility relief" data-modal="trade">与同港船队交换</button>' : ''}
      ${portTab === 'market' ? `<p class="port-note">货舱 ${cargoCount(player)}/4 · ${inventory.map(([good, count]) => `${GOODS[good]} ×${count}`).join('、') || '空舱'}</p>` : ''}
      ${game.court && selected === 'melaka' && game.round >= 6 && !(council(game) ? player.reported : game.court.report) && !game.result ? '<button class="utility primary relief" data-modal="court">向永乐帝复命</button>' : ''}
      <div class="route-shortcuts" aria-label="相邻港口">${icon('compass')}${neighbors(player.port, game).map((id) =>
        `<button class="hud-button" type="button" data-port="${id}">${PORTS[id].name}${icon('arrow')}</button>`).join('')}</div>`;
  }
  return `<section class="port-sheet" id="port-sheet" aria-label="${port.name}港口面板"><header>
    <div><small>${context}</small><h2>${port.name}</h2></div>
    <button class="hud-button sheet-close" type="button" data-port-close aria-label="关闭港口面板">${icon('close')}</button>
  </header>${body}</section>`;
}

function fleetList(game) {
  return `<div class="fleet-panel">${game.players.map((player) =>
    `<button type="button" data-player="${escape(player.id)}" class="fleet-seat ${active(game).id === player.id && !game.result ? 'active' : ''}" style="--ship-color:${sailColors[player.role]}">
      ${renderAsset('role-' + player.role)}<span><strong>${escape(player.name)}${view === 'online' && room.viewerId === player.id ? ' · 你' : ''}</strong><small>${PORTS[player.port].name}</small></span><b>${score(player)} 分</b>
    </button>`).join('')}</div>`;
}

function edictButton(game) {
  const { court } = game;
  if (!court) return '';
  const edict = EDICTS[court.current];
  const ready = progress(game).every(t => t.count >= t.goal);
  return `<button class="court-chip" data-modal="court" type="button">
    ${renderAsset('emperor')}<span><small>大明 · 永乐帝</small>
    <strong>${edict.name} <b>${game.result ? '已批复' : ready ? '待批复' : '第' + edict.due + '轮末'}</b></strong></span>
  </button>`;
}

function decisions(court) {
  return `<div class="edicts">${[0, 1, 2].map(i => {
    const verdict = court.verdicts[i];
    const current = !verdict && i === court.verdicts.length;
    return `<div class="${current ? 'ongoing' : ''}"><small>第 ${[2,5,8][i]} 轮末</small>
      <b>${verdict ? EDICTS[verdict.id].name : current ? EDICTS[court.current].name : '待颁诏'}</b>
      <span>${verdict ? verdict.seals ? '御印 ×' + verdict.seals : '未完成' : current ? '进行中' : '—'}</span></div>`;
  }).join('')}</div>`;
}

function courtPanel(game) {
  const { court } = game;
  const player = active(game);
  const edict = EDICTS[court.current];
  const v3 = council(game);
  const canAct = ourTurn(game) && !mutation;
  const goods = TRIBUTES.filter(g => player.cargo[g]);
  const report = describe(game, { type: 'report', good: goods[0] });
  const relief = describe(game, { type: 'relief' });
  const sender = game.players.find(p => p.id === court.report?.playerId);
  return `<div class="court-heading">${renderAsset('emperor')}<div>
    <small>大明 · 永乐朝廷</small><h2 id="modal-title">明成祖朱棣</h2>
    <span>郑和使团　御印 ${sealCount(court)} / 2</span>
  </div></div>
  <details class="chronicle"><summary>永乐纪事 · 满剌加为何设官厂？</summary><p>${HISTORY}${hasDeparture(gameNow()) ? '本局从中国太仓刘家港启程，简化初次出海航段。' : SCENARIO}</p></details>
  ${decisions(court)}
  <section class="decree">
    <small>第 ${edict.rounds} 轮 · 诏令</small>
    <h3>${edict.name}</h3><p class="edict-line">${edict.line}</p>
    <p>${edict.task}</p>
    <div>${progress(game).map(({label,count,goal}) => `<b>${label} ${count}/${goal} ${count >= goal ? '✓' : ''}</b>`).join('')}</div>
    <p>赏赐 · ${v3 ? edict.reward.replace('声望 +3','声望 +4') : edict.reward}</p>
  </section>
  ${v3 && edict.stage === 3 ? '<p>每船可复命一次，各得 4 声望。至少半数须复命。</p>' : ''}
  ${(v3 ? player.reported : sender) ? `<p>${escape(v3 ? player.name : sender.name)}已复命。</p>` : edict.stage === 3 && !game.result ?
    `<div class="court-submit">${edict.map ? `<small>本船已探索 ${foreignCharts(player)} 个外港</small>` : ''}
    ${edict.goods && goods.length ? `<select id="tribute" aria-label="选择方物">${goods.map(g => `<option value="${g}">${GOODS[g]} ×${player.cargo[g]}</option>`).join('')}</select>` : ''}
    <button class="utility primary" data-action="report"${canAct && report.enabled ? '' : ' disabled'}>回港复命 · ${report.reason || '1 行动点'}</button></div>` : ''}
  ${!game.result ? `<button class="utility relief" data-action="relief"${canAct && relief.enabled ? '' : ' disabled'}>请调官粮 · ${relief.reason || relief.detail}</button>` : ''}
  <div class="modal-buttons"><button class="utility" data-modal="voyage">共同使命</button>
    <button class="utility" data-modal="help">游戏规则</button></div>`;
}

function courtRules(v3) {
  return `<section><h3>大明永乐 · 郑和下西洋</h3>
    <p>${HISTORY}${hasDeparture(gameNow()) ? '本局从中国太仓刘家港启程，简化初次出海航段。' : SCENARIO}在各港探索可解锁对应的永乐纪事，点船队头像可回顾。</p>
    <p class="muted">史料参考 · <a href="https://www.wti.ac.cn/wti/zhls/7351.jhtml" target="_blank" rel="noopener">上海中国航海博物馆提供的航程资料</a></p>
  </section>
  <section><h3>永乐帝的三道诏令</h3><ul>
    <li>点海图左上角的永乐帝查看诏令。皇帝由游戏控制，不占玩家席位。全队共享进度，已完成的建设、外交和探索可追溯到开局。</li>
    <li><strong>第 2 轮末 · 立厂满剌加</strong>　${EDICTS.base.task}达成后全员补给 +2，最多 8。</li>
    <li><strong>第 5 轮末</strong>　首诏达成则通使西洋，${EDICTS.envoy.task}否则勘察海道，${EDICTS.survey.task}达成后全员金币 +2。</li>
    <li><strong>第 6–8 轮 · 回港复命</strong>　第二诏达成则进呈方物，${EDICTS.tribute.task}仅首诏达成则呈报海图，${EDICTS.atlas.task}两诏都未成则将功补过，${EDICTS.amends.task}</li>
    <li>点永乐帝花 1 行动点复命，${v3 ? '每船限一次，各得 4 声望。至少半数船队须分别满足第三诏条件并复命。' : '全队限一次，呈交者立即获得 3 声望。'}每道诏令在期限末达成得 1 枚御印，「将功补过」得 2 枚。</li>
    <li><strong>请调官粮</strong>　每船每局限一次，补给剩 0 或 1 时可向皇帝请粮。立即获得 3 补给，不耗行动点，个人总分扣 2 分。</li>
  </ul></section>`;
}

function fleetDock(game) {
  return `<div class="fleet-dock" aria-label="船队停泊区">
    ${game.players.map(player => `<button type="button" data-player="${escape(player.id)}"
      class="dock-ship ${player.id===active(game).id ? 'acting' : ''}"
      title="${escape(player.name)} · ${PORTS[player.port].name}" aria-label="${escape(player.name)}，停泊${PORTS[player.port].name}">
      ${renderAsset('junk-'+player.role)}<span>${PORTS[player.port].name}</span></button>`).join('')}
    ${campaign(game) ? '<button type="button" class="invite-tile" data-modal="invitations">邀约</button>' : ''}
  </div>`;
}

function boardOverlay(game) {
  return `${statusPanel(game)}${edictButton(game)}
    <div class="map-controls">
      ${game.offer ? '<button class="hud-button pending-trade" type="button" data-modal="trade">待处理交易</button>' : ''}
      <button class="hud-button" type="button" data-overview aria-pressed="${fullChart}">${icon('compass')}${fullChart ? '返回船队' : '纵览海图'}</button>
    </div>
    ${showGuide && ourTurn(game) && !portOpen && !fullChart ? `<div class="first-step">
      <small>${game.court ? '郑和使团 · ' : ''}从${PORTS[active(game).port].name}出发</small><p>${active(game).port === DEPARTURE_PORT ? '从大明太仓出海。启航后抵达马六甲，开始首轮行动。' : game.court?.current === 'base' ? '点马六甲，选「出使」外交或「船务」建官厂。' : '点当前港口开始行动，或点金色航线旁的港口启航。'}</p>
    </div>` : ''}
    ${fleetDock(game)}${portPanel(game)}${actingDock(game)}`;
}

function logPanel(game) {
  return `<ol class="log-list">${game.log.map(({ title, detail, round, kind }) =>
    `<li>${icon(kind)}<div><strong>${escape(title)}</strong><p>${escape(detail)}</p></div><small>第 ${round} 轮</small></li>`).join('')}</ol>`;
}

function paintBoard(game) {
  const chart = document.querySelector('#chart');
  if (table === undefined) {
    try { table = createTable(); }
    catch { table = null; }
  }
  if (table) {
    table.mount(chart, game, selected, { top: topDown, overview: fullChart });
  } else {
    paintFlatRoutes(chart.querySelector('#map-routes'), game, selected, portraitChart.matches);
    const { width, height } = chart.getBoundingClientRect();
    const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const canvas of chart.querySelectorAll('[data-vessel]')) {
      const dx = (Number(canvas.dataset.dx) || 0) * width / 100;
      const dy = (Number(canvas.dataset.dy) || 0) * height / 100;
      if ((dx || dy) && animate) {
        canvas.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], { duration: 520, easing: 'ease-out' });
      }
    }
    chart.dataset.view = '2d';
    screen.querySelector('[data-overview]').hidden = true;
  }
  renderLocations = Object.fromEntries(game.players.map((member) => [member.id, member.port]));
}

function render() {
  const focused = document.activeElement;
  const focusQuery = screen.contains(focused)
    ? focused.dataset.port ? `[data-port="${focused.dataset.port}"]`
      : focused.dataset.portTab ? `[data-port-tab="${focused.dataset.portTab}"]`
      : focused.dataset.action ? `[data-action="${focused.dataset.action}"]`
      : ['overview', 'port-toggle'].map((key) => `[data-${key}]`).find((query) => focused.matches(query))
        ?? (focused.id === 'sale' ? '#sale' : '')
    : '';
  const game = gameNow();
  document.body.classList.toggle('playing', !!game);
  if (!game) {
    table?.reset();
    screen.innerHTML = waitingRoom();
  } else {
    // Keep the canvas and its pointer controls mounted while HUD details change.
    if (!screen.querySelector('#chart')) screen.innerHTML = `${chartPanel(game)}<div id="board-overlay"></div>`;
    else {
      const shell = document.createElement('template');
      shell.innerHTML = chartPanel(game);
      const chart = screen.querySelector('#chart');
      for (const marker of chart.querySelectorAll('[data-port], [data-vessel]')) marker.remove();
      chart.append(...shell.content.querySelectorAll('[data-port], [data-vessel]'));
    }
    screen.querySelector('#board-overlay').innerHTML = boardOverlay(game);
    paintBoard(game);
    if (modal.open && ['court', 'voyage', 'leaders', 'invitations'].includes(showing)) openModal(showing);
    if (modal.open && showing === 'trade' && !modal.querySelector('#trade-form')) openModal('trade');
    if (modal.open && showing === 'log') {
      const log = modal.querySelector('.log-list');
      if (log) {
        const y = log.scrollTop;
        log.outerHTML = logPanel(game);
        modal.querySelector('.log-list').scrollTop = y;
        paintIcons(modal);
      }
    }
  }
  paintIcons(screen);
  if (focusQuery) screen.querySelector(focusQuery)?.focus({ preventScroll: true });
  maybeShowResult();
}

function maybeShowResult() {
  const result=gameNow()?.result;
  if (result && result!==shownResult && !table?.inMotion()) {
    shownResult=result;
    openModal('result');
  }
}

function waitingRoom() {
  const count = room.members.length;
  return `<section class="panel waiting"><div class="waiting-mark">${icon('sail')}</div>
    <div class="eyebrow">${network ? '联机房间' : '正在恢复连接'}</div><h1>等待船队加入</h1>
    <p>分享邀请码或邀请链接。船队到齐后，房主可以启航。</p>
    <div class="invite-code" id="waiting-code">${room.code}</div>
    <button class="utility" type="button" data-copy>复制邀请链接</button>
    <ol>${room.members.map(({ id, name }) => `<li><span>${icon('players')} ${escape(name)}</span><small>${id === room.hostId ? '房主' : '玩家'}${id === room.viewerId ? ' · 你' : ''}</small></li>`).join('')}</ol>
    <div class="waiting-bottom"><span>${count}/5 支船队</span>${room.hostId === room.viewerId
      ? `<button class="utility primary" type="button" data-room-command="start"${count < 2 || mutation || !network ? ' disabled' : ''}>开始航程 ${icon('arrow')}</button>`
      : '<span>等待房主开局</span>'}</div>
  </section>`;
}

function modalHTML(kind, tab, code) {
  if (kind === 'trade') return tradePanel(gameNow());
  if (kind === 'mission') return missionPanel(gameNow());
  if (kind === 'invitations') return invitationPanel(gameNow());
  if (kind === 'leaders') return directory(gameNow());
  if (kind === 'court') return courtPanel(gameNow());
  if (kind === 'menu') {
    return `<h2 id="modal-title">游戏菜单</h2><ul class="game-menu">
      <li class="rules-entry"><button type="button" class="utility" data-modal="help">${icon('book')}游戏规则${icon('arrow')}</button></li>
      ${campaign(gameNow()) ? `<li><button class="utility" data-modal="mission">${icon('letter')}密封使命</button></li><li><button class="utility" data-modal="trade">${icon('exchange')}船队交换</button></li>` : ''}
      ${council(gameNow()) ? `<li><button type="button" class="utility" data-modal="leaders">${icon('port')}列国首领</button></li>` : ''}
      ${gameNow()?.court ? `<li><button type="button" class="utility" data-modal="court">${icon('seal')}永乐帝诏令</button></li>` : ''}
      <li><button type="button" class="utility" data-modal="lobby">${icon('players')}联机大厅</button></li>
      ${gameNow() ? `<li><button type="button" class="utility" data-modal="fleet-list">${icon('sail')}船队</button></li>
        <li><button type="button" class="utility" data-modal="log">${icon('book')}航海日志</button></li>` : ''}
      <li><a class="utility" href="/seven-seas-print-kit.pdf" target="_blank" rel="noopener">${icon('crate')}打印实物版</a></li>
      ${gameNow() && table ? `<li><button type="button" class="utility" data-camera>${icon('compass')}${topDown ? '立体视角' : '俯视海图'}</button></li>` : ''}
      ${view === 'local' ? `<li><button type="button" class="utility" data-modal="reset">${icon('reset')}重新开始</button></li>` : ''}
    </ul>`;
  }
  if (kind === 'voyage') {
    const game = gameNow();
    const event = EVENTS[game.event];
    return `<h2 id="modal-title">航程与使命</h2>
      <p>第 ${game.round} / 8 轮 · ${wind(game)}顺风</p>
      ${game.court ? `<button class="utility" data-modal="court">${icon('seal')}永乐帝 · ${EDICTS[game.court.current].name}</button>` : ''}
      <h3 class="voyage-event">${event.name}</h3><p>${event.text}</p>
      <ul class="result-tasks">${objectives(game).map(({ label, count, goal, icon: symbol }) =>
        `<li><span>${icon(symbol)}${label}</span><strong class="${count >= goal ? 'success' : 'warn'}">${count} / ${goal}</strong></li>`).join('')}</ul>
      <div class="modal-buttons">
        <button type="button" class="utility" data-modal="help">${icon('book')}游戏规则</button>
        <button type="button" class="utility" data-modal="log">航海日志</button>
      </div>`;
  }
  if (kind === 'fleet-list') return `<h2 id="modal-title">使团船队</h2>${fleetList(gameNow())}`;
  if (kind === 'log') return `<h2 id="modal-title">航海日志</h2>${logPanel(gameNow())}`;
  if (kind === 'fleet') {
    const player = gameNow().players.find(({ id }) => id === inspectedPlayer);
    const role = ROLES[player.role];
    const cargo = Object.entries(player.cargo).map(([good, amount]) => `${GOODS[good]} ×${amount}`).join(' · ');
    return `<h2 id="modal-title">${escape(player.name)}</h2>
      <div class="miniature-stage" data-model-role="${player.role}" aria-label="${role.name}和${role.vessel}">${renderAsset('role-' + player.role)}${renderAsset('junk-' + player.role)}</div>
      <p>${role.name} · ${role.vessel} · ${PORTS[player.port].name}<br>${council(gameNow()) ? ROLE_RULES[player.role] : role.text}</p>
      <ul class="result-tasks"><li>个人积分${player.relief ? '（含官粮扣分）' : ''}<strong>${score(player)}</strong></li><li>资源<strong>${player.gold} 金币 · ${player.supplies}/8 补给 · ${player.fame} 声望</strong></li>
        <li>货舱 ${cargoCount(player)}/4<strong>${cargo || '空舱'}</strong></li>${council(gameNow()) ? `<li>独家缔约<strong>${soleTreaties(gameNow(), player)} 港</strong></li><li>已售货外港<strong>${player.markets.map(id => PORTS[id].name).join('、') || '暂无'}</strong></li><li>回港复命<strong>${player.reported ? '已完成' : '待复命'}</strong></li>` : ''}
        <li>港口记录<strong>${player.diplomacy.length} 印章 · ${player.discoveries.length} 线索 · ${player.builds} 建设</strong></li></ul>
      ${gameNow().court && player.discoveries.length ? `<h3 class="voyage-event">永乐纪事</h3>${player.discoveries.map(id => `<p><strong>${PORTS[id].name}</strong> · ${VOYAGES[id]}</p>`).join('')}` : ''}`;
  }
  if (kind === 'help') {
    const v3 = !gameNow() || council(gameNow());
    return `<h2 id="modal-title" tabindex="-1">游戏规则</h2><div class="rules">
      ${campaign(gameNow()) ? `<section><h3>邀约、交换和密封使命</h3>
        <ul><li>第 1、3、5 轮各公开三港邀约，本阶段先达成缔约的船队获 3 声望，木骨都束获 4。邀约待领时，探索过该港即可免礼。</li>
        <li>首约开放友港补给 +1。本轮此港被接待后，再缔约少 1 声望。每船第四次起缔约再少 1 声望，基础最低为 0。</li>
        <li>同港船队可交换货物、补给和金币，另可附上由船长自行履行的外交承诺。每回合限提一次，同意后发起方花 1 行动点。</li>
        <li>每船抽一张密封使命。达成且终局在马六甲，另得 6 分。联机只显示自己的使命，终局公开。</li></ul></section>` : ''}
      ${v3 ? `<section><h3>列国通使</h3>
        <p>先分头谈妥各港，再带回方物或海图。全队要在古里、忽鲁谟斯、亚丁、木骨都束中至少缔约一港。</p>
        <ul><li>点港口「出使」，交一件礼品，或满足首领的条件免礼缔约。两者都花 1 点，给同一枚印章。免礼少得 1 声望。亚丁和忽鲁谟斯两港无论哪种方式都回赠 1 金币。</li>
        <li>「全队」条件可借用队友成果，「本船」条件须亲自完成。外港指马六甲以外的港口。同一港口可接待多支船队，共同目标只计一次。</li></ul>
        ${gameNow() ? '<button class="utility relief" data-modal="leaders">查看八位首领与条件</button>' : ''}</section>` : ''}
      ${gameNow() && !gameNow().court ? '<p>此房间沿用旧版规则，重开后启用永乐诏令。</p>' : courtRules(v3)}
      <section><h3>开局与回合</h3><ul>
        <li>2–5 人，八轮。各船队${hasDeparture(gameNow()) ? "在中国太仓刘家港登船，首次驶抵马六甲不耗行动点和补给，再开始港口行动。开局携带" : "从马六甲出发，带"} 8 金币、5 补给和 2 件丝绸${v3 ? "（角色加成另计）" : ""}。</li>
        <li>${v3 ? '从五张角色卡随机分配。第一轮由第一席开始，之后每轮先手顺移一席，再按座次行动。' : '每轮依入席顺序行动，'}每人 3 点，航行和港口行动每次花 1 点。用完自动交棒，也可提前结束回合。</li>
        <li>所有船队行动完后，刷新市场并揭示下一轮事件。</li>
      </ul></section>
      <section><h3>航行与港口行动</h3><ul>
        <li><strong>航行</strong> · 只能驶往相邻港口。前四轮向西顺风，后四轮向东顺风。顺风通常耗 1 补给，逆风耗 2。</li>
        <li><strong>贸易</strong> · 买入港口特产，卖出外地货物。货舱最多 4 件。同轮在同港每卖出一件同类货物，其基础售价减 1，最低 1 金币。${v3 ? '本船首次在第三个不同外港售货，另得 1 金币，全局一次。' : ''}</li>
        <li><strong>补给</strong> · 支付 1 金币，通常获得 3 补给，最多携带 8。丰收年额外获得 1 补给。马六甲累计建设 2 次后，在当地补给也额外获得 1。</li>
        <li><strong>外交与探索</strong> · 每位玩家在每港各可做一次。${v3 ? "外交任选献礼或免礼缔约，" : "外交交付指定礼品，"}获得 1 枚印章和声望。探索获得 1 条线索和声望。</li>
        <li><strong>建设</strong> · 只在马六甲进行。通常花 2 金币，获得 2 声望和 1 次建设贡献。每人最多建设 ${v3 ? 2 : 3} 次。</li>
      </ul></section>
      <section><h3>第八轮结算</h3><ul>
        <li>共同使命须同时达成以下各项。
          <ul>
            <li>${gameNow() && !gameNow().court ? '外交印章至少比玩家数多 1 枚，官厂建设贡献至少等于玩家数。' : '获得至少 2 枚永乐帝御印。'}</li>
            <li>${v3 ? '2 / 3 / 4 / 5 人各需缔约 4 / 5 / 5 / 6 个不同港口，含古里或更西至少一港。至少半数复命。' : '完成外交的港口至少有 3 个。'}</li>
            <li>超过半数的船队返回马六甲。</li>
          </ul>
        </li>
        <li>共同使命成功后，已返航者中积分最高的玩家获胜。${v3 ? '同分比独家缔约港口数，即仅本船与之缔约的港口，仍同分则共享胜利。' : '同分依入席顺序决定。'}</li>
        <li><strong>积分</strong> · 声望加上金币分与线索分。每 3 金币折 1 分，最多 6 分。至少 3 条线索加 4 分。${campaign(gameNow()) ? '完成密封使命并返航加 6 分。' : ''}</li>
      </ul></section>
      <section><h3>五种角色</h3><ul>${ROLES.map((role, i) => `<li><strong>${role.name}</strong> · ${v3 ? ROLE_RULES[i] : role.text}</li>`).join('')}</ul></section>
    </div>`;
  }
  if (kind === 'reset') {
    return `<h2 id="modal-title">重新开始</h2><p>当前同屏航程将结束。选择新一局的船队人数。</p>
      <form id="setup-form"><label>船队人数<select name="count">${[2, 3, 4, 5].map((size) => `<option value="${size}"${local.players.length === size ? ' selected' : ''}>${size} 人</option>`).join('')}</select></label>
      <button class="utility primary" type="submit">确认重开</button></form>`;
  }
  if (kind === 'result') {
    const result = gameNow().result;
    const winners = result.winners ?? [result.winner];
    const winner = result.ranking.find(member => winners.includes(member.id));
    return `<h2 id="modal-title">${result.success ? '共同使命完成' : '共同使命未达成'}</h2>
      <p>${winner ? result.ranking.filter(p => winners.includes(p.id)).map(p => escape(p.name)).join('、') + '以 ' + winner.score + (winners.length > 1 ? ' 分并列获胜。' : ' 分获胜。') : '本局所有船队共同失败。'}</p>
      ${gameNow().court ? decisions(gameNow().court) : ''}
      <ul class="result-tasks">${result.tasks.map(({ label, count, goal }) => `<li>${label}<strong class="${count >= goal ? 'success' : 'warn'}">${count} / ${goal}</strong></li>`).join('')}</ul>
      <ol class="rank-list">${result.ranking.map(({ id, name, score: points, sole, returned, missionBonus }) => `<li><span>${escape(name)} ${winners.includes(id) ? '<b>优胜船队</b>' : ''}</span><small>${returned ? '已返航' : '未返航'}${council(gameNow()) ? ' · 独家 ' + sole : ''}</small><strong>${points} 分${campaign(gameNow()) ? `<small class="mission-result">${MISSIONS[gameNow().players.find(p=>p.id===id).mission].name} +${missionBonus}</small>` : ''}</strong></li>`).join('')}</ol>
      ${view === 'online' ? room.hostId === room.viewerId
        ? '<button class="utility primary" type="button" data-room-command="rematch">组织下一局</button>'
        : '<p class="muted">等待房主组织下一局。</p>' : '<button class="utility primary" type="button" data-modal="reset">开始新航程</button>'}`;
  }
  if (view === 'online') {
    return `<h2 id="modal-title">联机大厅</h2><p>房间 ${room.code} · ${room.members.length}/5 人</p>
      <div class="modal-buttons"><button class="utility primary" type="button" data-copy>复制邀请链接</button><button class="utility" type="button" data-local>返回同屏棋盘</button></div>
      <p class="muted">房间进度会保存，可使用原浏览器和邀请链接重回座位。</p>`;
  }
  return `<h2 id="modal-title">联机大厅</h2><p>邀请 2–5 名玩家共赴航程，或在一台设备上轮流行动。</p>
    <div class="lobby-tabs" aria-label="联机选项">
      <button class="utility ${tab === 'create' ? 'shown' : ''}" type="button" data-tab="create">创建房间</button>
      <button class="utility ${tab === 'join' ? 'shown' : ''}" type="button" data-tab="join">加入房间</button>
      <button class="utility ${tab === 'local' ? 'shown' : ''}" type="button" data-tab="local">同屏试玩</button>
    </div>
    ${tab === 'local' ? `<form id="setup-form"><label>船队人数<select name="count">${[2, 3, 4, 5].map((count) => `<option>${count}</option>`).join('')}</select></label><p class="muted">开始后会替换当前的同屏对局。</p><button class="utility primary" type="submit">开始同屏航程</button></form>`
      : `<form id="room-form" data-mode="${tab}">${tab === 'join' ? field('code', '房间码', `maxlength="6" autocapitalize="characters" placeholder="六位房间码" value="${escape(code)}"`) : ''}
        ${field('name', '昵称', 'maxlength="16" autocomplete="nickname" placeholder="输入你的船长昵称"')}
        <p class="form-error" role="alert"></p><button class="utility primary" type="submit">${tab === 'join' ? '加入房间' : '创建房间'}</button></form>`}`;
}

function openModal(kind, tab = 'create', code = '') {
  closeMiniature?.();
  closeMiniature = undefined;
  showing = kind;
  modalContent.innerHTML = `<button class="modal-close utility" type="button" data-close aria-label="关闭">${icon('close')}</button>${modalHTML(kind, tab, code)}`;
  paintIcons(modal);
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  if (kind === 'help') {
    modal.querySelector('#modal-title').focus({ preventScroll: true });
  }
  const miniature = modal.querySelector('[data-model-role]');
  if (miniature) closeMiniature = mountMiniature(miniature, Number(miniature.dataset.modelRole));
}

async function api(action, { code, credential, body } = {}) {
  let response;
  try {
    response = await fetch('/api/' + action + (code ? '?code=' + encodeURIComponent(code) : ''), {
      method: body ? 'POST' : 'GET',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(credential ? { 'X-Player-Token': credential } : {}) },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(6000)
    });
  } catch {
    throw new Error('连接服务器失败，请稍后重试');
  }
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
  return data;
}

function updateRoom(updated, force = false) {
  if (!force && room && updated.revision <= room.revision && network) return;
  const before = room?.game ? active(room.game) : null;
  const next = updated.game ? active(updated.game) : null;
  const wasResult = room?.game?.result;
  if (wasResult && updated.game?.result) updated.game.result = wasResult;
  if (force || (next && (next.id !== before?.id || next.port !== before.port))) {
    selected = next?.port ?? DEPARTURE_PORT;
    portOpen = false;
    portTab = 'market';
    if (!before) showGuide = true;
  }
  if (!force) courtNotice(room?.game, updated.game);
  const newOffer = updated.game?.offer && !room?.game?.offer && updated.game.offer.to === updated.viewerId;
  room = updated;
  if (newOffer) notice('同港船队发来交易提议');
  network = true;
  render();
}

function enterRoom(data, credential) {
  view = 'online';
  sessionCounter++;
  token = credential;
  renderLocations = {};
  table?.reset();
  saveSession(data.code, credential);
  setUrl(data.code);
  if (modal.open) modal.close();
  updateRoom(data, true);
}

async function poll() {
  if (view !== 'online' || !room || pendingPoll || mutation) return;
  const session = sessionCounter;
  pendingPoll = true;
  try {
    const updated = await api('state', { code: room.code, credential: token });
    if (session === sessionCounter && !mutation && updated.revision >= room.revision) updateRoom(updated);
  } catch {
    if (session === sessionCounter && network) {
      network = false;
      render();
      notice('连接暂时中断，正在自动重连');
    }
  } finally {
    pendingPoll = false;
  }
}

async function roomCommand(command, action) {
  if (mutation) return;
  const session = sessionCounter;
  mutation = true;
  try {
    const updated = await api(command, {
      code: room.code, credential: token, body: action ? { revision: room.revision, action } : {}
    });
    if (session !== sessionCounter) return;
    if (command === 'rematch' && modal.open) modal.close();
    if (action && action.type !== 'resupply' && action.type !== 'explore') portOpen = false;
    mutation = false;
    updateRoom(updated);
  } catch (error) {
    if (session === sessionCounter) showError(error.message);
  } finally {
    mutation = false;
    if (session === sessionCounter) void poll();
  }
}

async function perform(type) {
  const game = gameNow();
  if (!game || mutation) return;
  const isReply = EXCHANGE_REPLIES.includes(type);
  if (!isReply && !ourTurn(game)) return;
  if (isReply && view === 'online' && !network) return;
  const action = { type, ...(type === 'sail' ? { port: selected } : type === 'sell' ? { good: selectedSale } : {}) };
  if (type === 'report') action.good = modal.querySelector('#tribute')?.value;
  if (type === 'report' || type === 'relief') modal.close();
  return act(action);
}

function showError(message) {
  const error = modal.open && modal.querySelector('.form-error');
  if (error) error.textContent = message;
  else notice(message);
}

async function act(action) {
  const type = action.type;
  const game = gameNow();
  if (view === 'online') return roomCommand('action', action);
  try {
    const before = active(local);
    const responding = EXCHANGE_REPLIES.includes(type) && type !== 'cancel-offer';
    local = applyAction(local, responding ? game.offer?.to : before.id, action);
    courtNotice(game, local);
    const after = active(local);
    if (type !== 'resupply' && type !== 'explore') portOpen = false;
    if (after.id !== before.id || after.port !== before.port) {
      selected = after.port;
      portOpen = false;
      portTab = 'market';
    }
    render();
  } catch (error) {
    showError(error.message);
  }
}

async function copyInvite() {
  const url = new URL(location.href);
  url.searchParams.set('room', room.code);
  try {
    await navigator.clipboard.writeText(url.href);
    notice('邀请链接已复制');
  } catch {
    const input = document.createElement('input');
    input.value = url.href;
    input.setAttribute('aria-label', '邀请链接');
    (modal.open ? modalContent : document.querySelector('.waiting') ?? screen).append(input);
    input.focus();
    input.select();
    if (document.execCommand('copy')) {
      input.remove();
      notice('邀请链接已复制');
    } else {
      input.readOnly = true;
      notice('请复制已选中的邀请链接');
    }
  }
}

screen.addEventListener('change', (event) => {
  if (event.target.id === 'sale') {
    selectedSale = event.target.value;
    render();
  }
});

function clicks(event) {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  const { port, action, modal: kind, tab, roomCommand: command } = button.dataset;
  if (port) {
    if (port !== selected) portTab = 'market';
    selected = port;
    portOpen = true;
    showGuide = false;
    render();
  } else if (button.hasAttribute('data-depart')) {
    selected = 'melaka';
    showGuide = false;
    void perform('sail');
  } else if (button.dataset.jumpPort) {
    selected = button.dataset.jumpPort;
    portTab = 'envoy';
    portOpen = true;
    modal.close();
    render();
  } else if (button.hasAttribute('data-port-toggle')) {
    if (!portOpen) selected = active(gameNow()).port;
    portOpen = !portOpen;
    showGuide = false;
    render();
  } else if (button.hasAttribute('data-port-close')) {
    portOpen = false;
    selected = active(gameNow()).port;
    render();
    screen.querySelector('[data-port-toggle]')?.focus({ preventScroll: true });
  } else if (button.dataset.portTab) {
    portTab = button.dataset.portTab;
    render();
  } else if (button.hasAttribute('data-overview')) {
    fullChart = !fullChart;
    render();
  } else if (button.dataset.player) {
    inspectedPlayer = button.dataset.player;
    openModal('fleet');
  } else if (button.hasAttribute('data-camera')) {
    topDown = !topDown;
    modal.close();
    render();
  } else if (action) {
    void perform(action);
  } else if (kind) {
    if (kind === 'lobby') {
      const previousCode = routeCode || (view === 'local' && room?.code) || '';
      openModal('lobby', previousCode ? 'join' : 'create', previousCode);
    } else openModal(kind);
  } else if (tab) {
    openModal('lobby', tab, routeCode);
  } else if (command) {
    void roomCommand(command);
  } else if (button.hasAttribute('data-close')) {
    modal.close();
  } else if (button.hasAttribute('data-copy')) {
    void copyInvite();
  } else if (button.hasAttribute('data-local')) {
    sessionCounter++;
    view = 'local';
    setUrl('');
    selected = active(local).port;
    portOpen = false;
    renderLocations = {};
    table?.reset();
    modal.close();
    render();
  }
}

screen.addEventListener('click', clicks);
screen.addEventListener('pawnselect', (event) => {
  if (!gameNow()?.players.some(({ id }) => id === event.detail.id)) return;
  inspectedPlayer = event.detail.id;
  openModal('fleet');
});
screen.addEventListener('motionidle', maybeShowResult);
modal.addEventListener('click', clicks);
modal.addEventListener('close', () => {
  closeMiniature?.();
  closeMiniature = undefined;
  showing = '';
});
modal.addEventListener('change', event => {
  if (event.target.matches('#trade-form [name="to"]')) {
    const target = gameNow().players.find(p => p.id === event.target.value);
    modal.querySelector('#other-inventory').textContent = '对方持有 ' + tradeInventory(target);
  }
});
modal.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  if (form.id === 'trade-form') {
    const side = key => ({
      gold: Number(data.get(key + '-gold')), supplies: Number(data.get(key + '-supplies')),
      good: data.get(key + '-good'), amount: Number(data.get(key + '-amount')), promise: data.get(key + '-promise')
    });
    if (mutation || !ourTurn(gameNow())) return;
    form.querySelector('.form-error').textContent = '';
    await act({ type: 'offer', to: data.get('to'), give: side('give'), take: side('take') });
    if (gameNow().offer && modal.open) openModal('trade');
    return;
  }
  if (form.id === 'setup-form') {
    local = makeLocal(Number(data.get('count')));
    selected = active(local).port;
    portOpen = false;
    portTab = 'market';
    showGuide = true;
    fullChart = false;
    renderLocations = {};
    table?.reset();
    shownResult = null;
    modal.close();
    render();
    return;
  }
  const button = form.querySelector('[type="submit"]');
  const errorLine = form.querySelector('.form-error');
  button.disabled = true;
  errorLine.textContent = '';
  try {
    const code = String(data.get('code') ?? '').trim().toUpperCase();
    const saved = sessionFor(code);
    if (form.dataset.mode === 'join' && saved) {
      try {
        const existing = await api('state', { code, credential: saved });
        if (form.isConnected && showing === 'lobby') enterRoom(existing, saved);
        return;
      } catch (error) {
        if (![401, 404].includes(error.status)) throw error;
      }
    }
    const updated = await api(form.dataset.mode, { code, body: { name: data.get('name') } });
    saveSession(updated.code, updated.token);
    if (form.isConnected && showing === 'lobby') enterRoom(updated, updated.token);
  } catch (error) {
    errorLine.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#menu-button').addEventListener('click', () => openModal('menu'));
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || modal.open || !portOpen) return;
  portOpen = false;
  selected = active(gameNow()).port;
  render();
  screen.querySelector('[data-port-toggle]')?.focus({ preventScroll: true });
});
screen.addEventListener('mapdismiss', () => {
  if (!portOpen) return;
  portOpen = false;
  selected = active(gameNow()).port;
  render();
});

paintIcons(document);
render();
setInterval(poll, 1500);
if (routeCode) {
  const code = routeCode.trim().toUpperCase();
  const saved = sessionFor(code);
  if (saved) {
    try {
      const existing = await api('state', { code, credential: saved });
      if (view === 'local') enterRoom(existing, saved);
    } catch (error) {
      openModal('lobby', 'join', code);
      notice(error.message);
    }
  } else {
    openModal('lobby', 'join', code);
  }
}
