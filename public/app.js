import { bulletins, edictProgress, edictTask } from './bulletins.js';
import { campaign, fixedOrder, INVITATION_REGIONS, INVITATION_ROUNDS, invitationValue, MISSIONS, missionDone, MISSION_POINTS, relation } from './campaign.js';
import { EXCHANGE_REPLIES } from './exchange.js';
import { LEADERS, ROLE_RULES, council, signed, allies, requirement, award, returnsGold } from './leaders.js';
import {
  GOODS, PORTS, DEPARTURE_PORT, hasDeparture, hasReturned, homePort, ROLES, EVENTS, active, applyAction, cargoCount, createGame,
  buildCount, factoryActive, describe, neighbors, objectives, score, soleTreaties, wind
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
let saleSlot = 0;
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

// The digest belongs to this browser session. Never write reads to a shared game.
const newsBanner = document.querySelector('#news-banner');
let news = [];
let preview = [];
let newsTimer;
// Keep acknowledgements per captain, apart from the shared news list.
const openedLetters = new Set();
function letterPending(game) {
  return campaign(game) && !game.result && !openedLetters.has(myShip(game).id);
}

function updateLetterBadge() {
  const button = screen.querySelector('.mission-button');
  if (!button) return;
  const pending = letterPending(gameNow());
  button.classList.toggle('has-update',pending);
  button.setAttribute('aria-label',pending ? '密封使命，密函待阅' : '密封使命，查看密函');
  button.title = pending ? '密函待阅，点击查看密封使命' : '查看密封使命';
}

function clearPreview() {
  clearTimeout(newsTimer);
  newsBanner.replaceChildren();
  preview = [];
}

function collectNews(before, game, viewer = null) {
  // Preserve a decree that arrives while reading a panel or waiting for a turn animation.
  const deferred = before && !newsBanner.childElementCount
    ? preview.filter(item => item.decree && !item.read && item.round===game?.round) : [];
  clearPreview();
  if (!before || !game) news = [];
  if (!game) return;
  const changes = bulletins(before,game,viewer);
  if (viewer !== null && changes.some(item=>item.target==='mission')) openedLetters.delete(viewer);
  news = [...changes,...news];
  preview = [...changes.filter(item => item.priority), ...deferred].sort((a,b)=>b.priority-a.priority);
}

function newsBadges() {
  const unread = news.filter(item=>!item.read);
  const button = screen.querySelector('.news-button');
  if (!button) return;
  button.querySelector('b').textContent = unread.length || '';
  button.setAttribute('aria-label', '航海快报' + (unread.length ? `，${unread.length} 条未读` : ''));
  for (const el of document.querySelectorAll('.court-chip,.invite-tile,.voyage-status,.pending-trade,.game-menu [data-modal]')) {
    el.classList.toggle('has-update', unread.some(item=>item.target===el.dataset.modal));
  }
}

function readNews(panel) {
  for (const item of news) {
    if (panel==='news' || panel===item.target) item.read = true;
  }
  newsBadges();
}

function showPreview() {
  const game = gameNow();
  if (!game || game.result || !preview.length) return clearPreview();
  if (document.hidden || modal.open || portOpen || fullChart || pendingTurn || turnNotice.childElementCount || table?.inMotion()) {
    newsBanner.replaceChildren();
    clearTimeout(newsTimer);
    return;
  }
  if (newsBanner.childElementCount) return;
  const current = preview.find(item=>!item.read);
  if (!current) return clearPreview();
  const others = preview.filter(item=>!item.read && item!==current);
  newsBanner.innerHTML = `<div class="news-scroll">
    <button type="button" class="news-main" data-news-open="${current.target}">
      ${renderAsset(current.art)}<span><strong>${escape(current.title)}</strong><small>${escape(current.detail)}</small></span>
    </button>
    <button type="button" class="news-close" data-news-dismiss aria-label="收起快报">${icon('close')}</button>
    ${others.length ? `<button class="news-more" type="button" data-news-open="news"><span>${escape(others.slice(0,2).map(item=>item.title).join('　·　'))}</span><b>全部快报 ${icon('arrow')}</b></button>` : ''}
  </div>`;
  paintIcons(newsBanner);
  newsTimer = setTimeout(clearPreview, others.length ? 9000 : 7000);
}

function newsPanel(game) {
  const rows = news.map(item=>`<li><button type="button" data-news-open="${item.target}">
    ${renderAsset(item.art)}
    <span><small>第 ${item.round} 轮${item.read ? '' : ' · 新'}</small><strong>${escape(item.title)}</strong>
      <span>${escape(item.detail)}</span></span>${icon('arrow')}
    </button></li>`).join('');
  return dispatch('news-book','航海快报',`${icon('letter')}本次航程 · ${news.length} 条`,'treasure-ship',`
    <ol class="news-list" aria-label="由新到旧的航海快报">${rows || '<li>暂无新动态</li>'}</ol>
    <div class="modal-buttons"><button type="button" class="utility" data-modal="log">${icon('book')}航海日志</button></div>`);
}

newsBanner.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.newsOpen) openModal(button.dataset.newsOpen);
  else clearPreview();
});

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

const portTabs = [
  { key: 'market', label: '贸易', symbol: 'coin' },
  { key: 'envoy', label: '出使', symbol: 'seal' },
  { key: 'supplies', label: '船务', symbol: 'hammer' }
];
const piece = good => `<canvas data-good="${good}" aria-hidden="true"></canvas>`;

function actingDock(game) {
  const player = active(game);
  const interactive = ourTurn(game) && !mutation;
  const departing = player.port === DEPARTURE_PORT && !player.returned && !game.result;
  const label = game.result ? '航程结束' : view === 'local' ? '当前行动' : interactive ? '轮到你' : network ? '等待行动' : '正在重连';
  const lastSpend = game.ap === 3 && game.round > 1 ? game.log.find(entry => entry.actionCost) : null;
  const showsPreviousRound = lastSpend?.round === game.round - 1 &&
    lastSpend.actionCost.playerId === player.id && lastSpend.actionCost.pointsBefore === 1;
  const points = showsPreviousRound
    ? `<b>第 ${game.round} 轮 · ${game.ap}/3</b><small>第 ${lastSpend.round} 轮 · 0/3</small>`
    : `<b>行动点 ${game.ap}/3</b>${[0, 1, 2].map(i => `<i class="${game.ap > i ? 'filled' : ''}"></i>`).join('')}`;
  const pointsLabel = showsPreviousRound
    ? `第 ${game.round} 轮新发 ${game.ap} 个行动点，第 ${lastSpend.round} 轮已用完 3 点`
    : `第 ${game.round} 轮，剩余 ${game.ap} 行动点`;
  return `<div class="acting-dock">
    <button class="crew-toggle hud-button" type="button" data-player="${escape(player.id)}" aria-label="查看${escape(player.name)}">
      ${renderAsset('role-' + player.role)}<span><small>${label}</small><strong>${escape(player.name)}</strong></span>
      <span class="dock-resources">
        <span title="金币">${icon('coin')}${player.gold}</span>
        <span title="补给">${icon('supply')}${player.supplies}<small>/8</small></span>
      </span>
      <span class="ap" aria-label="${pointsLabel}">${points}</span>
    </button>
    <div class="dock-controls">
      <button class="hud-button dock-port" type="button" data-port-toggle aria-expanded="${portOpen}" aria-controls="port-sheet">${icon('anchor')}${portOpen ? '收起港口' : '港口行动'}</button>
      ${departing ? `<button class="utility primary end-turn" type="button" data-depart${interactive ? '' : ' disabled'}>${icon('sail')}<span><span class="origin-name">从刘家港</span>启航<small>1 点 · ${describe(game,{type:'sail',port:'melaka'}).route.cost} 补给</small></span></button>` : `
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
    status.closing && '本轮末截止',
    status.allied && '友港补给 +1',
    status.pending && (game.round < 8 ? '下轮成为友港' : '新约计入终局'),
    status.busy && '本轮再缔约 −1 声望'
  ].filter(Boolean).join(' · ');
}

function dispatch(kind, title, subtitle, figure, body, mark = '') {
  return `<section class="dispatch ${kind}">
    <header class="harbor-view">
      <div class="harbor-model">${renderAsset(figure)}</div>
      <div><small>${subtitle}</small><h2 id="modal-title">${title}</h2></div>${mark}
    </header>
    <div class="port-paper">${body}</div>
  </section>`;
}

function invitationPanel(game) {
  const ship = myShip(game);
  const phase = INVITATION_ROUNDS.findLastIndex(round => round <= game.round);
  const next = INVITATION_ROUNDS[phase + 1];
  const remaining = game.invited.filter(id => relation(game, id).invited).length;
  const ports = allies(game);
  const cards = game.invited.map(id => {
    const leader = LEADERS[id], port = PORTS[id];
    const {invited: available, closing} = relation(game, id);
    const prefix = !fixedOrder(game) ? '首约' : closing ? '本轮截止' : '应邀';
    const signedHere = ship.diplomacy.includes(id);
    const waived = leader.accepts(ship, ports) || (available && ship.discoveries.includes(id));
    return `<article class="invitation${available ? '' : ' taken'}">
      <div class="envoy-scene">${renderAsset(id)}${renderAsset('leader-' + id)}</div>
      <div class="invitation-copy">
        <strong>${port.name}</strong><small>${leader.name}</small>
        <b>${available ? prefix + ' +' + invitationValue(id) + ' 声望' : '已截止'}</b>
        <span>${signedHere ? icon('seal') + '本船已缔约' : waived ? renderAsset('diplomacy') + '本船可免礼' : piece(port.gift) + '献礼 · ' + GOODS[port.gift]}</span>
        <button type="button" class="utility" data-jump-port="${id}" aria-label="查看${port.name}港口">查看港口${icon('arrow')}</button>
      </div>
    </article>`;
  }).join('');
  return dispatch('invitations', '列国邀约', `${icon('compass')}第 ${game.round} 轮 · ${next ? '第 ' + next + ' 轮换港' : '持续至终局'}`, 'diplomacy', `
    <h3>${icon('letter')}各港国书<span>${remaining ? '开放 ' + remaining + ' / ' + game.invited.length : '本期已结束'}</span></h3>
    <div class="invite-cards">${cards}</div>
    <p class="invite-note">${fixedOrder(game) ? '每港首次有人应邀，该轮结束才收牌。同轮缔约的船都得全额奖励。' : '本阶段各港首位缔约者额外得赏。'}邀约开放时，探索过该港即可免礼。</p>
  `);
}

function missionRecords(ship, game) {
  const areas = { straits: INVITATION_REGIONS[0], india: INVITATION_REGIONS[1], gulf: ['hormuz'], redsea: ['adan','mogadishu'] };
  const ports = areas[ship.mission];
  const names = ids => ids.map(id => PORTS[id].name).join('、') || '暂无';
  const row = (asset, label, value) => `<div>${renderAsset(asset)}<dt>${label}</dt><dd>${value}</dd></div>`;
  if (ship.mission === 'market') {
    return row('sell', '外港售货', names(ship.markets)) + row(homePort(game), '回港复命', ship.reported ? '已复命' : '待复命');
  }
  if (ship.mission === 'atlas') {
    const charts = ship.discoveries.filter(id => id !== 'melaka');
    return row('explore', '外港探索', names(charts)) + row('calicut', '探索港数', charts.length + ' / 3');
  }
  const trade = ship.mission === 'straits';
  const relevant = ids => names(ids.filter(id => ports.includes(id)));
  return row('diplomacy', '缔约', relevant(ship.diplomacy)) +
    (trade ? row('sell', '售货', relevant(ship.markets)) : row('explore', '探索', relevant(ship.discoveries)));
}

function missionPanel(game, opened) {
  const ship = myShip(game);
  const address = `<b class="letter-addressee">${escape(ship.name)} 亲启</b>`;
  let body;
  if (!opened) {
    body = `<button class="envelope" type="button" data-letter="open" aria-label="拆开密函">
        <span class="fold"></span><span class="wax">密</span>
      </button>
      ${address}<p>仅供本船船长查看</p>
      <button class="utility primary" type="button" data-letter="open">${icon('letter')}拆开密函</button>`;
  } else {
    const mission = MISSIONS[ship.mission];
    const done = missionDone(ship);
    const home = hasReturned(game, ship);
    const reward = game.result ? `本局使命 +${done && home ? MISSION_POINTS : 0} 分` : `完成使命且终局在${PORTS[homePort(game)].name}，+${MISSION_POINTS} 分`;
    body = `<div class="letter-open">
      ${address}
      <div class="scroll-text"><strong>${mission.name}</strong><p>${mission.text}</p></div>
      <h3>${icon('book')}本船记录<span class="report-stamp${done ? ' reported' : ''}">${done ? '条件已满足' : '尚未完成'}</span></h3>
      <dl class="letter-records">${missionRecords(ship, game)}</dl>
      <div class="letter-award">${icon('star')}${reward}</div>
      <button type="button" class="utility" data-letter="seal">${icon('seal')}重新封存</button>
    </div>`;
  }
  return dispatch('private-letter', '密封使命', `${icon('sail')}${ROLES[ship.role].name} · 第 ${game.round} 轮`, 'junk-' + ship.role, body);
}

function exchangeInventory(ship) {
  const cargo = Object.entries(ship.cargo).map(([id,count]) => `${GOODS[id]} ×${count}`);
  return `<span>${icon('coin')}${ship.gold} 金币</span><span>${icon('supply')}${ship.supplies} 补给</span>
    <span>${icon('crate')}${cargo.join('、') || '空舱'}</span>`;
}

function tradeSide(player, key, bundle) {
  const giving = key === 'give';
  const header = `<header>${renderAsset('junk-' + player.role)}
    <div><small>${bundle ? '给出物资' : giving ? '我方给出' : '对方给出'}</small><strong>${escape(player.name)}</strong></div></header>`;
  if (bundle) {
    const items = [
      bundle.gold && `${piece('gold')}${bundle.gold} 金币`,
      bundle.supplies && `${renderAsset('resupply')}${bundle.supplies} 补给`,
      bundle.amount && `${piece(bundle.good)}${GOODS[bundle.good]} ×${bundle.amount}`,
      bundle.promise && `${renderAsset('diplomacy')}承诺与${PORTS[bundle.promise].name}缔约`
    ].filter(Boolean);
    return `<section class="exchange-party">${header}<ul>${items.length ?
      items.map(item => `<li>${item}</li>`).join('') : '<li>无</li>'}</ul></section>`;
  }
  const quantity = (name, label, limit) => `<label>${label}<input name="${key}-${name}" type="number" inputmode="numeric" min="0" max="${limit}" value="0"></label>`;
  const cargo = Object.keys(player.cargo);
  return `<section class="exchange-party" data-side="${key}" aria-label="${giving ? '我方给出' : '对方给出'}">
    ${header}
    <div class="exchange-stock">${exchangeInventory(player)}</div>
    <div class="trade-fields">
      ${quantity('gold','金币',Math.min(99,player.gold))}
      ${quantity('supplies','补给',player.supplies)}
      <label>商品<select name="${key}-good"><option value="">无</option>
        ${cargo.map(id=>`<option value="${id}">${GOODS[id]}</option>`).join('')}</select></label>
      ${quantity('amount','件数',4)}
    </div>
    <label>外交承诺<select name="${key}-promise"><option value="">无</option>
      ${Object.entries(PORTS).filter(([id])=>id!==DEPARTURE_PORT && !player.diplomacy.includes(id))
        .map(([id,port])=>`<option value="${id}">与${port.name}缔约</option>`).join('')}
    </select></label>
  </section>`;
}

function tradePanel(game) {
  const offer = game.offer;
  const ship = myShip(game);
  const member = id => game.players.find(p => p.id === id);
  const others = game.players.filter(p => p.id !== ship.id && p.port === ship.port && p.port !== DEPARTURE_PORT);
  const ledger = game.promises.length ? `<details class="fleet-history"><summary>外交承诺记录</summary>
    ${game.promises.map(p => `<p>${escape(member(p.from).name)}答应${escape(member(p.to).name)}与${PORTS[p.port].name}缔约
      <strong>${member(p.from).diplomacy.includes(p.port) ? '已履行' : '待履行'}</strong></p>`).join('')}</details>` : '';
  const heading = `<header class="harbor-view">${renderAsset('buy')}<div>
    <small>${icon('anchor')}${PORTS[offer ? member(offer.from).port : ship.port].name}</small>
    <h2 id="modal-title">船队交换</h2></div></header>`;
  const board = body => `<div class="trade-board">${heading}<div class="port-paper">${body}${ledger}</div></div>`;
  const error = '<p class="form-error" role="alert"></p>';
  if (offer) {
    const mayAnswer = view === 'local' || (network && ship.id === offer.to);
    const mayCancel = view === 'local' || (network && ship.id === offer.from);
    return board(`<p>由${escape(member(offer.to).name)}决定是否同意，成交后发起方花 1 行动点。</p>
      <div class="trade-sides">${tradeSide(member(offer.from),'give',offer.give)}${tradeSide(member(offer.to),'take',offer.take)}</div>
      ${error}<div class="modal-buttons">${mayAnswer ? '<button class="utility primary" data-action="accept-offer">同意交换</button><button class="utility" data-action="decline-offer">拒绝</button>' : ''}
      ${mayCancel ? '<button class="utility" data-action="cancel-offer">撤回</button>' : ''}</div>`);
  }
  if (!ourTurn(game) || !others.length || game.offerMade) {
    const message = game.result ? '航程已结束。' : game.offerMade && ourTurn(game) ? '本回合已经提议过。' :
      ship.port === DEPARTURE_PORT ? '请先从刘家港启航，再与同港船队交换。' : '轮到你且与其他船队同港时，可以提议交换。';
    return board(`<div class="trade-idle">${renderAsset('junk-'+ship.role)}<p>${message}</p></div>`);
  }
  return board(`<form id="trade-form">
    <label class="trade-target">${icon('exchange')}交换对象<select name="to">
      ${others.map(p=>`<option value="${escape(p.id)}">${escape(p.name)}</option>`).join('')}</select>
    </label>
    <div class="trade-sides">${tradeSide(ship,'give')}${tradeSide(others[0],'take')}</div>
    <p>成交后发起方花 1 行动点。外交承诺公开记录，由船长自行履行。</p>
    ${error}<button type="submit" class="utility primary">发出提议</button>
  </form>`);
}

function audience(game, id, docked) {
  if (!council(game)) return '';
  const leader = LEADERS[id];
  const player = active(game);
  const confirmed = allies(game);
  const done = player.diplomacy.includes(id);
  const waived = relation(game,id).invited && player.discoveries.includes(id);
  const ready = waived || leader.accepts(player, confirmed);
  const upcoming = !ready && fixedOrder(game) && leader.accepts(player, signed(game));
  const relationNote = relationsText(game,id);
  const terms = waived ? '✓ 探索免礼' : `${ready ? '✓ ' : ''}免礼条件 · ${requirement(game, leader)}${upcoming ? game.round < 8 ? '（下轮达成）' : '（本轮未达成）' : ''}`;
  return `<div class="leader-banner">${renderAsset('leader-' + id)}
    <div><small>${leader.title} · ${done ? '本船已缔约' : confirmed.has(id) ? '友港' : relation(game,id).pending ? '本轮新约' : '待通使'}</small>
    <strong>${leader.name}</strong>
    ${!done && !docked ? `<span>礼品 · ${GOODS[PORTS[id].gift]}</span>` : ''}
    ${done ? '' : `<span>${terms}</span>`}
    ${relationNote ? `<span class="relations">${relationNote}</span>` : ''}</div></div>`;
}

function directory(game) {
  const ports = allies(game);
  return `<h2 id="modal-title">列国首领</h2>
    <p>点所在港口的「出使」。献礼或完成首领条件，任选其一，每船每港只能缔约一次。以下为基础声望。${fixedOrder(game) ? `轮初友港 ${ports.size} 个。本轮新约下轮生效，本船条件即时生效。` : ''}</p>
    <div class="envoys">${['melaka','champa','sumatra','ceylon','calicut','hormuz','adan','mogadishu'].map(id => {
      const l = LEADERS[id], port = PORTS[id];
      return `<article>${renderAsset('leader-' + id)}<div>
        <small>${port.name} · ${l.title}${ports.has(id) ? ' · 已通使 ✓' : relation(game,id).pending ? ' · 本轮新约' : ''}</small>
        <strong>${l.name}</strong>
        <span>献${GOODS[port.gift]} +${award(id,port.fame)}　${l.offer} +${award(id,port.fame,true)}</span>
        <span>${requirement(game,l)}${returnsGold(id) ? " · 缔约赠 1 金币" : ""}</span></div></article>`;
    }).join('')}</div>
    <p class="muted">人物据《明史》卷三二四至三二六等资料选取。部分以王号代称。造型、会面与条件为游戏创作。</p>`;
}

function portHeader(game, context) {
  const port = PORTS[selected];
  const mood = relation(game, selected);
  const emblem = mood.invited ? '邀约' : mood.allied ? '友港' : mood.pending ? '新约' : '';
  return `<header class="harbor-view">
    <div class="harbor-model">${renderAsset(selected)}</div>
    <div><small>${icon('anchor')}${context}</small>
      <h2>${port.name}${emblem ? `<span class="ink-stamp">${emblem}</span>` : ''}</h2>
    </div>
    <button class="hud-button sheet-close" type="button" data-port-close aria-label="关闭港口面板">${icon('close')}</button>
  </header>`;
}

function harborGoods(port) {
  return `<div class="harbor-goods">
    <div>${piece(port.good)}<span>本港特产<b>${GOODS[port.good]} · ${port.buy} 金</b></span></div>
    <div>${piece(port.gift)}<span>优先收购基价<b>${GOODS[port.gift]} · ${port.sell} 金</b></span></div>
  </div>`;
}

function portPreview(game, travel, interactive) {
  const player = active(game);
  const port = PORTS[selected];
  if (selected === DEPARTURE_PORT && player.port === selected) {
    const outbound = describe(game, {type:'sail', port:'melaka'});
    const report = player.returned && game.round >= 6 && !player.reported && !game.result;
    return `<div class="port-origin">${renderAsset('junk-' + player.role)}
      <div><strong>${player.returned ? '已返航 · ' + (player.reported ? '已复命' : '待复命') : '大明 · 太仓'}</strong>
      <p>${player.returned ? '可结束回合留在刘家港。第 6 轮起可花 1 行动点复命。' : '首航前往马六甲。第 8 轮结束前须返回刘家港。'}</p></div></div>
      ${report ? '<button class="utility primary relief" data-modal="court">向永乐帝复命 · 1 行动点</button>' : ''}
      ${!game.result ? `<button class="utility ${player.returned ? '' : 'primary'} sail-button" type="button" data-depart${interactive && outbound.enabled ? '' : ' disabled'}>${icon('sail')}驶向马六甲 · ${outbound.enabled ? outbound.detail : outbound.reason}</button>` : ''}`;
  }
  const returning = selected === DEPARTURE_PORT;
  const cost = (returning ? '返航' : '启航') + ' · ' + travel.detail;
  return `<div class="route-preview">${renderAsset('junk-' + player.role)}${PORTS[player.port].name}${icon('arrow')}<strong>${port.name}</strong></div>
    <p class="port-note">${port.story}</p>
    ${returning ? '<p>抵港后复命另需 1 行动点。</p>' : harborGoods(port) + audience(game, selected, false)}
    ${travel.route ? `<button type="button" class="utility primary sail-button" data-action="sail"${!interactive || !travel.enabled ? ' disabled' : ''}>
      ${icon('sail')}${travel.enabled ? cost : travel.reason}</button>` : '<p class="port-warning">只能沿航线移动到相邻港口。</p>'}`;
}

function portAction(game, type, interactive) {
  const player = active(game);
  const port = PORTS[player.port];
  const info = describe(game, {type, good: selectedSale});
  const goods = {buy: port.good, sell: selectedSale, diplomacy: port.gift}[type];
  const artwork = goods ? piece(goods) : renderAsset(type === 'pact' ? 'diplomacy' : type);
  const title = type === 'diplomacy' && council(game) ? '献礼缔约' : info.label;
  let detail = info.enabled ? info.detail : info.reason;
  if (type === 'diplomacy' && !info.enabled && !player.diplomacy.includes(player.port)) {
    detail = '缺少' + GOODS[port.gift];
  }
  if (type === 'sell' && !goods) detail = '货舱为空';
  if (type === 'pact' && !info.enabled && !player.diplomacy.includes(player.port)) {
    detail = relation(game,player.port).invited ? '达成条件或先探索此港' : '尚未满足免礼条件';
  }
  if (type === 'resupply' && info.enabled) detail = `1 金币 · +${Math.min(8-player.supplies,info.amount)} 补给`;
  const ready = interactive && info.enabled;
  return `<button type="button" class="action-card" data-action="${type}"${ready ? '' : ' disabled'}>
    ${artwork}<span><strong>${title}</strong><small>${escape(detail)}</small></span>
    <span class="action-cost">${icon('flag')}1 点</span>
  </button>`;
}

function marketBoard(game, interactive) {
  const player = active(game);
  const port = PORTS[player.port];
  const goods = cargoItems(player);
  if (!goods.includes(selectedSale)) {
    selectedSale = goods.find(good => good !== port.good) ?? goods[0] ?? '';
  }
  if (goods[saleSlot] !== selectedSale) saleSlot = goods.indexOf(selectedSale);
  const exchange = campaign(game) && game.players.some(p => p.id !== player.id && p.port === player.port);
  return `<h3>${icon('coin')}港口市集<span>优先收购 · ${GOODS[port.gift]}</span></h3>
    ${portAction(game, 'buy', interactive)}
    <h3>${icon('crate')}货舱<span>${Object.keys(player.cargo).length > 1 ? '点选出售商品　' : ''}${cargoCount(player)} / 4</span></h3>
    <ul class="cargo-slots sale-slots" aria-label="选择出售商品">${cargoSlots(player, true)}</ul>
    ${portAction(game, 'sell', interactive)}
    ${exchange ? `<button type="button" class="utility open-exchange" data-modal="trade">${icon('exchange')}与同港船队交换</button>` : ''}`;
}

function shipyard(game, interactive) {
  const player = active(game);
  const built = buildCount(game);
  const capacity = council(game) ? 2 : 3;
  let status = fixedOrder(game) ? '累计建设 2 次，下轮马六甲补给 +1' : '累计建设 2 次，马六甲补给 +1';
  if (factoryActive(game)) status = '官厂已启用，补给加成与友港取其一';
  else if (built >= 2) status = game.round < 8 ? '下轮启用，补给加成与友港取其一' : '建设计入终局';
  return `<h3>${icon('supply')}船队补给<span>${player.supplies} / 8</span></h3>
    <div class="ration-track" aria-hidden="true">${Array.from({length:8}, (_,i) =>
      `<span class="${i<player.supplies ? 'stocked' : ''}">${icon('supply')}</span>`).join('')}</div>
    ${portAction(game, 'resupply', interactive)}
    <h3>${icon('hammer')}马六甲官厂<span>本船建设 ${player.builds} / ${capacity}</span></h3>
    <div class="yard-progress">${renderAsset('melaka')}
      <div><strong>全队已建 ${built} 次</strong>
        <p>${status}</p>
      </div>
    </div>
    ${portAction(game, 'build', interactive)}`;
}

function portBusiness(game, interactive) {
  const player = active(game);
  const tab = portTabs.find(item => item.key === portTab);
  let content;
  if (portTab === 'market') content = marketBoard(game, interactive);
  else if (portTab === 'supplies') content = shipyard(game, interactive);
  else {
    const actions = council(game) ? ['diplomacy','pact','explore'] : ['diplomacy','explore'];
    content = `${audience(game, selected, true)}
      <div class="envoy-actions">${actions.map(type=>portAction(game,type,interactive)).join('')}</div>
      ${player.discoveries.includes(selected) ? `<details class="fleet-history"><summary>永乐纪事</summary><p>${VOYAGES[selected]}</p></details>` : ''}`;
  }
  const report = game.court && selected === homePort(game) && game.round >= 6 &&
    !(council(game) ? player.reported : game.court.report) && !game.result;
  return `<div class="port-tabs" aria-label="港口行动分类">${portTabs.map(({key,label,symbol}) =>
    `<button type="button" data-port-tab="${key}" aria-pressed="${portTab === key}">${icon(symbol)}${label}</button>`).join('')}</div>
    <section class="port-work" aria-label="${tab.label}">${content}</section>
    ${report ? '<button class="utility primary relief" data-modal="court">向永乐帝复命</button>' : ''}
    <div class="route-shortcuts" aria-label="相邻港口">${icon('compass')}${neighbors(player.port, game).map(id =>
      `<button class="hud-button" type="button" data-port="${id}">${PORTS[id].name}${icon('arrow')}</button>`).join('')}</div>`;
}

function portPanel(game) {
  if (!portOpen) return '';
  const player = active(game);
  const interactive = ourTurn(game) && !mutation;
  const docked = selected === player.port;
  const travel = describe(game, {type:'sail', port:selected});
  const context = docked ? '当前停泊港' :
    travel.route ? (travel.route.favorable ? '顺风航线' : '逆风航线') : '非相邻港口';
  return `<section class="port-sheet" id="port-sheet" aria-label="${PORTS[selected].name}港口面板">
    ${portHeader(game, context)}
    <div class="port-paper">${docked && selected !== DEPARTURE_PORT ?
      portBusiness(game, interactive) : portPreview(game, travel, interactive)}</div>
  </section>`;
}

function cargoItems(player) {
  return Object.entries(player.cargo).flatMap(([kind, count]) => Array(count).fill(kind));
}

function cargoSlots(player, forSale = false) {
  const goods = cargoItems(player);
  return Array.from({length: 4}, (_, index) => {
    const good = goods[index];
    if (!good) return `<li class="vacant" aria-label="空舱">${icon('crate')}</li>`;
    const content = piece(good) + GOODS[good];
    if (!forSale) return `<li>${content}</li>`;
    const selected = good === selectedSale && index === saleSlot;
    return `<li><button type="button" data-sale="${index}" data-item="${good}" aria-pressed="${selected}"
      aria-label="选择第 ${index+1} 格的${GOODS[good]}出售">${content}</button></li>`;
  }).join('');
}

function fleetLedger(game, player) {
  const hasCouncil = council(game);
  const records = [
    ['diplomacy', '外交印章', player.diplomacy.length],
    ['explore', '探索线索', player.discoveries.length],
    ['build', '官厂建设', player.builds]
  ];
  const ports = ids => ids.map(id => PORTS[id].name).join('、');
  const report = player.reported ? '已复命' : '待复命';
  return `<div class="fleet-stores">
    <div class="fleet-points"><span>个人积分</span><b>${score(player)}</b></div>
    <div><canvas data-good="gold" aria-hidden="true"></canvas><span>金币</span><b>${player.gold}</b></div>
    <div>${renderAsset('resupply')}<span>补给</span><b>${player.supplies}<small> / 8</small></b></div>
    <div><canvas data-good="fame" aria-hidden="true"></canvas><span>声望</span><b>${player.fame}</b></div>
  </div>
  ${player.relief ? '<p class="fleet-relief">已请调官粮，积分已扣 2 分</p>' : ''}
  <h3>${icon('crate')}货舱<span>${cargoCount(player)} / 4</span></h3>
  <ul class="cargo-slots">${cargoSlots(player)}</ul>
  <h3>${icon('port')}港口记录${hasCouncil ? `<span class="report-stamp ${player.reported ? 'reported' : ''}" aria-label="回港复命 · ${report}">${report}</span>` : ''}</h3>
  <div class="fleet-records">${records.map(([image, name, count]) =>
    `<div>${renderAsset(image)}<span>${name}</span><b>${count}</b></div>`).join('')}
  </div>
  ${hasCouncil ? `<dl class="fleet-trade">
    <div><dt>独家缔约</dt><dd>${soleTreaties(game, player)} 港</dd></div>
    <div><dt>已售货外港</dt><dd>${ports(player.markets) || '暂无'}</dd></div>
  </dl>` : ''}
  ${game.court && player.discoveries.length ? `<details class="fleet-history"><summary>永乐纪事 · ${player.discoveries.length} 港</summary>
    ${player.discoveries.map(id => `<p><strong>${PORTS[id].name}</strong>　${VOYAGES[id]}</p>`).join('')}
  </details>` : ''}`;
}

function fleetDetail(game, player) {
  const role = ROLES[player.role];
  return `<article class="fleet-detail">
    <section class="fleet-portrait">
      <header>
        <h2 id="modal-title">${escape(player.name)}</h2>
        <div class="fleet-location">${icon('anchor')}<span>${PORTS[player.port].name}</span></div>
      </header>
      <div class="miniature-stage" data-model-role="${player.role}" aria-label="${role.name}和${role.vessel}">
        ${renderAsset('role-' + player.role)}${renderAsset('junk-' + player.role)}
      </div>
      <div class="fleet-specialty">
        <strong>${role.name}</strong>
        <span>${role.vessel}</span>
        <p>${council(game) ? ROLE_RULES[player.role] : role.text}</p>
      </div>
    </section>
    <section class="fleet-ledger" aria-label="船队详情">${fleetLedger(game, player)}</section>
  </article>`;
}

// Online turns can change the inspected crew's inventory while the viewer is rotating the models.
function refreshFleet(game) {
  const player = game?.players.find(member => member.id === inspectedPlayer);
  if (!player) return modal.close();
  if (Number(modal.querySelector('[data-model-role]').dataset.modelRole) !== player.role) {
    openModal('fleet');
    return;
  }
  const ledger = modal.querySelector('.fleet-ledger');
  const historyOpen = ledger.querySelector('details')?.open;
  const historyFocused = document.activeElement === ledger.querySelector('summary');
  modal.querySelector('.fleet-location span').textContent = PORTS[player.port].name;
  modal.querySelector('#modal-title').textContent = player.name;
  ledger.innerHTML = fleetLedger(game, player);
  const history = ledger.querySelector('details');
  if (historyOpen && history) history.open = true;
  if (historyFocused) history?.querySelector('summary').focus({ preventScroll: true });
  paintIcons(ledger);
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
  const deadline = game.result ? '已批复' : ready ? '待批复' : game.round===edict.due ? '本轮截止' : '第' + edict.due + '轮末';
  return `<button class="court-chip${!ready && game.round===edict.due && !game.result ? ' due' : ''}" data-modal="court" type="button"
      title="永乐帝诏令 · ${escape(edictTask(game))}">
    ${renderAsset('emperor')}<span><strong>${edict.name} <b>${deadline}</b></strong>
    <small>${edictProgress(game)}</small></span>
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
  const report = describe(game, { type:'report', good:goods[0] });
  const relief = describe(game, { type:'relief' });
  const sender = v3 ? (player.reported && player) : game.players.find(p => p.id === court.report?.playerId);
  const goals = progress(game);
  const ready = goals.every(t => t.count >= t.goal);
  const seal = `<span class="imperial-count">${icon('seal')}御印 <b>${sealCount(court)}</b> / 2</span>`;
  const stage = game.result ? '已批复' : ready ? '待批复' : '第 ' + edict.due + ' 轮末批复';
  const task = edictTask(game);
  const requirements = goals.map(({label, count, goal}, i) => {
    const model = i ? 'build' : edict.stage === 3 ? homePort(game) : court.current === 'survey' ? 'explore' : 'diplomacy';
    return `<div class="writ-goal${count >= goal ? ' met' : ''}">${renderAsset(model)}
      <span>${label}<strong>${count} / ${goal}${count >= goal ? ' ✓' : ''}</strong></span>
    </div>`;
  }).join('');
  const reward = edict.stage === 3 ? `复命即得 +${v3 ? 4 : 3} 声望` : edict.reward;
  const submit = sender ? `<p class="reported-name">${escape(sender.name)}已复命</p>` : edict.stage === 3 && !game.result ?
    `<section class="court-submit"><h3>${icon('sail')}${escape(player.name)}${edict.map ? `<span>外港探索 ${foreignCharts(player)} / 2</span>` : ''}</h3>
      ${edict.goods && goods.length ? `<fieldset><legend>选一件方物进呈</legend>
        ${goods.map((g,i) => `<label><input type="radio" name="tribute" value="${g}"${i ? '' : ' checked'}>${piece(g)}${GOODS[g]} ×${player.cargo[g]}</label>`).join('')}
      </fieldset>` : ''}
      <button class="utility primary" data-action="report"${canAct && report.enabled ? '' : ' disabled'}>回港复命 · ${report.reason || '1 行动点'}</button></section>` : '';
  return dispatch('imperial', '永乐帝诏令', `${icon('port')}大明 · 明成祖朱棣`, 'emperor', `
    ${decisions(court)}
    <div class="scroll-text"><strong>${edict.name}</strong><p>${edict.line}</p></div>
    <h3>${icon('flag')}使团进度<span>${stage}</span></h3>
    <p class="writ-task">${task}</p>
    <div class="writ-goals">${requirements}</div>
    <div class="letter-award">${icon('seal')}达标赐御印 ×${court.current === 'amends' ? 2 : 1}<span>${reward}</span></div>
    ${submit}
    ${!game.result ? `<button class="action-card grain" data-action="relief"${canAct && relief.enabled ? '' : ' disabled'}>
      ${renderAsset('resupply')}<span><strong>请调官粮</strong><small>${relief.reason || relief.detail}</small></span>
    </button>` : ''}
    <details class="fleet-history"><summary>永乐纪事 · 满剌加为何设官厂？</summary><p>${HISTORY}${hasDeparture(game) ? '本局从中国太仓刘家港启程，简化初次出海航段。' : SCENARIO}</p></details>
    <div class="modal-buttons"><button class="utility" data-modal="voyage">${icon('compass')}共同使命</button>
      <button class="utility" data-modal="help">${icon('book')}游戏规则</button></div>`, seal);
}

function ruleBook(game) {
  const fixed = !game || fixedOrder(game);
  const v3 = !game || council(game);
  const newer = !game || campaign(game);
  const departure = !game || hasDeparture(game);
  const home = departure ? '刘家港' : '马六甲';
  const court = !game || game.court;
  const guide = (model, title, text, ship = '') => `<div class="rule-line">
    ${renderAsset(model)}<div><h4>${title}</h4><p>${text}</p></div>${ship}</div>`;
  const link = (kind, label) => game ? `<button type="button" class="utility" data-modal="${kind}">${label}${icon('arrow')}</button>` : '';
  const chapters = [
    ['sail', '开局与回合', `
      <div class="primer">${renderAsset(departure ? 'liujiagang' : 'melaka')}
        <div><strong>${departure ? '大明 · 太仓刘家港' : '从马六甲出发'}</strong>
        <p>${departure ? '首航驶往马六甲，花 1 行动点和 1 补给。终局回刘家港。' : '各船队在马六甲集结，选择港口行动或驶往相邻港口。'}</p></div>
      </div>
      <div class="kit-strip">
        <span>${piece('gold')}8 金币</span><span>${renderAsset('resupply')}5 补给</span><span>${piece('silk')}2 丝绸</span>
      </div>
      ${guide('role-0','分配船队',fixed ? '随机分配角色，开局物资含角色加成。八轮均从第一席开始，按固定座次每人行动一次。' : v3 ? '随机分配角色，开局物资另计角色加成。第一席先行动，此后每轮先手顺移一席。' : '每轮按入席顺序行动。')}
      ${guide('junk-1','每回合 3 行动点','依座次轮流行动。航行和港口行动通常每次花 1 点，可自由安排。用完自动交棒，也可提前结束回合。')}
      ${guide('explore','一轮结束',fixed ? '末席行动后，收起本轮已应邀的牌，确认新友港及官厂加成，再揭示下轮事件。第 8 轮末结算。' : '所有船队行动完，市场报价刷新，揭示下一轮事件。第 8 轮末检查共同使命，再比较返航者的积分。')}
      ${link('voyage','查看共同使命')}`],
    ['anchor','港口行动',`
      ${guide('junk-0','航行 · 只去相邻港口','前四轮向西顺风，后四轮向东顺风。顺风通常耗 1 补给，逆风耗 2。角色和本轮事件可能改变消耗。' + (departure ? '刘家港与马六甲双向通航，每次花 1 行动点，减免后至少耗 1 补给。首航也算本回合首次航行。' : ''))}
      ${guide('sell','贸易 · 货舱上限 4 件',`买入本港特产，点货舱格出售外地货物。优先收购按港口标价，其余外来货物基价 3 金币。${fixed ? '本船本回合在同港重复出售同类货物，每件基价递减 1，最低 1 金币。换人恢复原价。' : '同轮同港每售出一件同类货物，后续基价减 1，最低 1 金币。'}${v3 ? '本船首次在第三个不同外港售货，另得 1 金币。' : ''}`)}
      ${guide('diplomacy','出使 · 一港各一次',`每船在每港可外交一次、探索一次。外交${v3 ? '可献礼或免礼缔约' : '需交指定礼品'}，得 1 枚印章和声望。探索得 1 条线索和声望。`)}
      ${guide('resupply','补给 · 上限 8 份',`支付 1 金币获得 3 补给，丰收之年再加 1。马六甲累计建设 2 次后，${fixed ? '从下轮起' : ''}当地补给加 1。${newer ? '友港补给也加 1，与官厂加成不叠加。' : ''}`)}
      ${guide('build','建设 · 仅限马六甲',`通常支付 2 金币，获得 2 声望和 1 次建设贡献。每船最多建设 ${v3 ? 2 : 3} 次。`)}
      ${newer ? guide('buy','同港交换','每回合可向同港船队提议一次，交换商品、补给、金币或外交承诺。对方同意后，发起方花 1 行动点。承诺公开记录，由船长自行履行。') : ''}`],
    ...(v3 ? [['port',newer ? '出使与邀约' : '列国通使',`
      ${guide('leader-melaka','献礼或免礼缔约','在「出使」中交一件礼品，或满足首领条件免礼。两种方式都花 1 点，得同一枚印章。免礼少得 1 声望。亚丁、忽鲁谟斯另赠 1 金币。')}
      ${guide('calicut','哪些港口计入使命','外港指马六甲以外的七个海外港口。「全队」条件可借用队友成果，「本船」条件须亲自完成。每港可接待多支船队，共同目标只计一次。古里、忽鲁谟斯、亚丁、木骨都束中至少缔约一港。')}
      ${newer ? guide('leader-mogadishu','第 1、3、5 轮揭示邀约',fixed ? '每期三港。每港首次有人应邀的那一轮，所有缔约船都加 3 声望（木骨都束加 4），探索过该港即可免礼。轮末收起已应邀的牌，其他留至换期或终局。' : '每次公开三港。各港本阶段首位缔约者额外获得 3 声望，木骨都束为 4。邀约尚未领取时，探索过该港即可免礼。最后一期持续至终局。') +
        guide('diplomacy','友港与声望',fixed ? '轮初已有的友港可补给 +1、满足全队免礼条件。本轮新约立即计入诏令和共同使命，下轮才成为友港。本船条件立即生效。同轮同港不扣分，每船从第四次缔约起基础声望减 1，最低 0。' : '首次缔约后成为友港，补给加 1。同轮同港再次接待其他船队，缔约声望减 1。每船从第四次缔约起再减 1，基础声望最低为 0。') : ''}
      ${link('leaders','查看八位首领与条件')}`]] : []),
    ...(court ? [['seal','永乐诏令',`
      <p>点海图左上角的永乐帝查看诏令。皇帝由游戏控制，不占席位。全队共享进度，建设、外交和探索从开局累计。</p>
      ${guide('melaka','第 2 轮末 · 立厂满剌加',EDICTS.base.task + '达成后全员补给加 2，上限 8。')}
      ${guide('leader-ceylon','第 5 轮末 · 通使或勘察',`首诏达成则通使西洋，${EDICTS.envoy.task}否则勘察海道，${EDICTS.survey.task}达成后全员金币加 2。`)}
      ${guide('emperor','第 6–8 轮 · 回' + home + '复命',`完成第二诏须进呈一件香料、宝石、瓷器、珍珠或乳香。仅完成首诏须亲自探索两个外港，呈报海图并保留线索。两诏均未成，须同一船图物并呈。`)}
      <p>点永乐帝花 1 行动点复命。${v3 ? '每船限一次，各得 4 声望。至少半数船队须分别满足条件并复命。' : '全队限一次，呈交者立即得 3 声望。'}每道诏令在期限末达成得 1 枚御印，「将功补过」得 2 枚。</p>
      ${guide('resupply','请调官粮 · 每船每局一次','补给剩 0 或 1 时可向皇帝请粮。立即获得 3 补给，不耗行动点，个人总分扣 2 分。')}
      ${link('court','查看当前诏令')}`]] : []),
    ['players','五种角色', ROLES.map((role, i) =>
      guide('role-' + i, role.name + ' · ' + role.vessel, v3 ? ROLE_RULES[i] : role.text, renderAsset('junk-' + i,'rule-ship'))).join('')],
    ['star','胜负与计分',`
      ${guide(departure ? DEPARTURE_PORT : 'melaka','共同使命 · 须全部达成',`${court ? '获得至少 2 枚永乐帝御印。' : '外交印章至少比玩家数多 1 枚，官厂建设次数至少等于玩家数。'}${v3 ? '2、3、4、5 人局分别须缔约 4、5、5、6 个不同港口，含古里或更西至少一港。至少半数船队复命。' : '至少在 3 个港口完成外交。'}第 8 轮末须有超过半数的船队返回${home}。`)}
      ${guide('junk-0','个人胜负','共同使命失败，全员落败。成功后，已返航者中积分最高的船队获胜。' + (fixed ? '同分依次比较独家缔约港数、线索数、剩余金币原数，多者胜。独家指仅本船缔约。三项都相同才共享胜利。' : v3 ? '同分比较独家缔约港数，即只有本船缔约的港口数。仍同分则共享胜利。' : '同分按入席顺序决定。'))}
      ${guide('sell','积分换算','每点声望得 1 分。每 3 金币折 1 分，最多 6 分。至少 3 条线索加 4 分。' + (court ? '曾请调官粮扣 2 分。' : ''))}
      ${newer ? guide('diplomacy','密封使命 · 额外 6 分',`点棋盘右上角「密函」私下拆阅。完成使命且终局返回${home}，另得 6 分。联机时只能查看自己的使命，终局公开。`) : ''}
      ${link('voyage','查看本局目标')}`]
  ];
  const index = chapters.map(([symbol, title], i) => `<button class="utility" type="button" data-chapter="${i}" aria-controls="chapter-${i}" aria-pressed="${i===0}">${icon(symbol)}${title}</button>`).join('');
  const pages = chapters.map(([symbol, title, body], i) => `<section id="chapter-${i}" aria-label="${title}"${i ? ' hidden' : ''}>
    <h3>${icon(symbol)}${title}<span>${i+1} / ${chapters.length}</span></h3>${body}
    ${court && symbol === 'seal' ? `<details class="fleet-history"><summary>永乐纪事 · 郑和下西洋</summary>
      <p>${HISTORY}${departure ? '本局从中国太仓刘家港启程，简化初次出海航段。' : SCENARIO}探索可解锁各港纪事，点船队头像回顾。</p>
      <a href="https://www.wti.ac.cn/wti/zhls/7351.jhtml" target="_blank" rel="noopener">上海中国航海博物馆航程资料</a></details>` : ''}
    ${!court && !i ? '<p>此房间沿用旧版规则，重开后启用永乐诏令。</p>' : ''}
  </section>`).join('');
  return dispatch('rule-book', '游戏规则', `${icon('book')}七海风云 · 2–5 人 · 8 轮`, 'role-3', `
    <nav aria-label="规则目录">${index}</nav>
    <div class="rules" tabindex="0" aria-label="章节正文">${pages}</div>`);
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
      <button class="hud-button news-button" type="button" data-modal="news" title="航海快报" aria-label="航海快报">${icon('book')}<span>快报</span><b></b></button>
      ${game.offer ? `<button class="hud-button pending-trade" type="button" data-modal="trade" aria-label="待处理交易">${icon('exchange')}<span>待处理交易</span></button>` : ''}
      ${campaign(game) ? `<button class="hud-button mission-button" type="button" data-modal="mission">${icon('letter')}<span>密函</span></button>` : ''}
    </div>
    ${showGuide && !active(game).returned && ourTurn(game) && !portOpen && !fullChart ? `<div class="first-step">
      <small>${game.court ? '郑和使团 · ' : ''}从${PORTS[active(game).port].name}出发</small><p>${active(game).port === DEPARTURE_PORT ? '前往马六甲用 1 行动点和 1 补给。首航后还可行动 2 次。' : game.court?.current === 'base' ? '点马六甲，选「出使」外交或「船务」建官厂。' : '点当前港口开始行动，或点金色航线旁的港口启航。'}</p>
    </div>` : ''}
    ${fleetDock(game)}${portPanel(game)}${actingDock(game)}`;
}

const goalArt = {
  imperial:'emperor', seals:'diplomacy', ports:'champa', west:'calicut',
  builds:'build', reports:'explore'
};

function voyagePanel(game) {
  const event = EVENTS[game.event];
  const tasks = objectives(game);
  const finished = tasks.filter(task => task.count >= task.goal).length;
  const track = Array.from({length:8}, (_, i) => {
    const round = i + 1;
    const current = round === game.round;
    return `<li class="${current ? 'now' : round < game.round ? 'past' : ''}">
      ${current ? renderAsset('junk-' + active(game).role) : round}
    </li>`;
  }).join('');
  const rows = tasks.map(({key, label, count, goal}) => {
    const marks = Array.from({length:goal}, (_,i) => `<i${i < count ? ' class="filled"' : ''}></i>`).join('');
    return `<li class="${count >= goal ? 'met' : ''}">
      ${renderAsset(key === 'returned' ? homePort(game) : goalArt[key])}<span>${label}</span>
      <span class="goal-marks" aria-hidden="true">${marks}</span>
      <b>${count} / ${goal}</b>
    </li>`;
  }).join('');
  const edict = game.court && EDICTS[game.court.current];
  const seal = edict && (game.result ? '已批复' : progress(game).every(t => t.count >= t.goal) ? '待批复' : `第 ${edict.due} 轮末批复`);
  return dispatch('voyage-book', '航程与使命', `${icon('compass')}第 ${game.round} / 8 轮 · ${wind(game)}顺风`, 'junk-0', `
    <ol class="round-course" aria-hidden="true">${track}</ol>
    <div class="weather-strip">${icon('wind')}<strong>${event.name}</strong><span>${event.text}</span></div>
    <h3>${icon('flag')}共同使命<span>达成 ${finished} / ${tasks.length}</span></h3>
    <ul class="goal-rows">${rows}</ul>
    <p class="goal-note">第 8 轮结束时须全部达成。返航只计当时已返回${PORTS[homePort(game)].name}的船队。</p>
    ${edict ? `<button class="action-card" data-modal="court" type="button">
      ${renderAsset('emperor')}<span><strong>永乐帝 · ${edict.name}</strong><small>${seal}</small></span>${icon('arrow')}
    </button>` : ''}
    <div class="modal-buttons">
      <button type="button" class="utility" data-modal="help">${icon('book')}游戏规则</button>
      <button type="button" class="utility" data-modal="log">${icon('compass')}航海日志</button>
    </div>`);
}

function logFigure({ kind, motion, title }) {
  const action = motion?.type;
  const asset = { sail:'treasure-ship', hammer:'build', supply:'resupply', book:'explore',
    seal:'diplomacy', crate:'buy', coin:'sell' }[kind];
  if (action === 'report' || title.startsWith('永乐帝批复 · ')) return renderAsset('emperor');
  if (title === '船队交换') return icon('exchange');
  if (['buy','sell','build','diplomacy'].includes(action)) return renderAsset(action);
  return asset ? renderAsset(asset) : icon(kind);
}

function logPages(game, round) {
  const entries = round ? game.log.filter(item => item.round === round) : game.log;
  const pages = entries.map((entry,i) => {
    const title = entry.kind === 'wind' ? entry.title.replace(`第 ${entry.round} 轮 · `, '') : entry.title;
    const header = entries[i-1]?.round !== entry.round ?
      `<h3>${icon('flag')}第 ${entry.round} 轮${entry.round === game.round ? '<span class="report-stamp">本轮</span>' : ''}</h3>` : '';
    return `<li>${header}<article data-log-round="${entry.round}">
      <div class="log-token">${logFigure(entry)}</div>
      <div><strong>${escape(title)}</strong><p>${escape(entry.detail)}</p>
        ${entry.actionCost ? `<small>${escape(game.players.find(p => p.id === entry.actionCost.playerId).name)} · ${actionPointsSpent(entry.actionCost)}</small>` : ''}</div>
    </article></li>`;
  }).join('');
  return pages || '<li class="log-empty">本轮暂无保留记录</li>';
}

function logCaption(game) {
  return `${icon('book')}第 ${game.round} 轮 · ${game.log.length} 条记录`;
}

function logPanel(game) {
  const rounds = Array.from({length:8}, (_, i) => i+1);
  return dispatch('journal', '航海日志', logCaption(game), 'explore', `
    <nav class="log-index" aria-label="按轮次查看日志">
      <button type="button" data-round="0" aria-pressed="true">全部</button>
      ${rounds.map(r => `<button type="button" data-round="${r}" aria-label="第 ${r} 轮" aria-pressed="false"${game.log.some(e => e.round === r) ? '' : ' disabled'}>${r}</button>`).join('')}
    </nav>
    <ol class="log-list" aria-label="航海记录，从新到旧" tabindex="0">${logPages(game,0)}</ol>
    <div class="modal-buttons"><button type="button" class="utility" data-modal="voyage">${icon('compass')}航程与使命</button>
      <button type="button" class="utility" data-modal="help">${icon('book')}游戏规则</button></div>`);
}

// Keep the first visible record in place when other players add entries above it.
function showLogRound(game, round, syncing = false) {
  const list = modal.querySelector('.log-list');
  const top = list.getBoundingClientRect().top;
  const anchor = syncing && list.scrollTop > 0 &&
    Array.from(list.querySelectorAll('article')).find(node => node.getBoundingClientRect().bottom > top);
  const offset = anchor && anchor.getBoundingClientRect().top - top;
  if (syncing) {
    modal.querySelector('.journal .harbor-view small').innerHTML = logCaption(game);
    if (round && !game.log.some(e => e.round === round)) round = 0;
  }
  for (const button of modal.querySelectorAll('[data-round]')) {
    const value = Number(button.dataset.round);
    button.disabled = value > 0 && !game.log.some(e => e.round === value);
    button.setAttribute('aria-pressed', value === round);
  }
  if (!syncing) list.style.setProperty('--page-height', list.clientHeight + 'px');
  list.innerHTML = logPages(game, round);
  paintIcons(modal);
  list.scrollTop = 0;
  if (anchor) {
    const record = Array.from(list.querySelectorAll('article')).find(node =>
      node.dataset.logRound === anchor.dataset.logRound && node.textContent === anchor.textContent);
    if (record) list.scrollTop = record.getBoundingClientRect().top - list.getBoundingClientRect().top - offset;
  }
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
  }
  renderLocations = Object.fromEntries(game.players.map((member) => [member.id, member.port]));
}

function render() {
  const focused = document.activeElement;
  const focusQuery = screen.contains(focused)
    ? focused.dataset.port ? `[data-port="${focused.dataset.port}"]`
      : focused.dataset.portTab ? `[data-port-tab="${focused.dataset.portTab}"]`
      : focused.dataset.action ? `[data-action="${focused.dataset.action}"]`
      : focused.hasAttribute('data-port-toggle') ? '[data-port-toggle]'
      : focused.dataset.sale !== undefined ? `[data-sale="${focused.dataset.sale}"]` : ''
    : '';
  const game = gameNow();
  document.body.classList.toggle('playing', !!game);
  if (!game) {
    if (modal.open && showing === 'mission') modal.close();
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
    if (portOpen) {
      const marker = screen.querySelector('#chart .port-marker.selected');
      const sheet = screen.querySelector('#port-sheet');
      const bounds = marker?.getBoundingClientRect();
      if (bounds?.width && bounds.left + bounds.width / 2 > innerWidth / 2) sheet.classList.add('port-left');
    }
    if (modal.open && showing === 'mission' && view === 'online') {
      openModal('mission', modal.querySelector('.letter-open') ? 'open' : 'seal');
    }
    if (modal.open && ['court', 'voyage', 'leaders', 'invitations'].includes(showing)) openModal(showing);
    if (modal.open && showing === 'trade' && (game.offer || !modal.querySelector('#trade-form'))) {
      const resolved = !game.offer && modal.querySelector('.trade-sides');
      const result = resolved && game.log.find(entry => entry.title === '船队交换');
      if (result) {
        modal.close();
        if (!campaign(game) || game.result) notice(result.detail);
      } else openModal('trade');
    }
    if (modal.open && showing === 'log') {
      const selectedRound = modal.querySelector('[data-round][aria-pressed=true]');
      showLogRound(game, Number(selectedRound.dataset.round), true);
    }
  }
  paintIcons(screen);
  newsBadges();
  updateLetterBadge();
  if (modal.open && showing === 'news' && news.some(item=>!item.read)) openModal('news');
  if (portOpen || fullChart) {
    clearTimeout(newsTimer);
    newsBanner.replaceChildren();
  }
  else if (preview.length && !newsBanner.childElementCount) queueMicrotask(showPreview);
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

const introKey = 'seven-seas:intro-v2';
let introSeen = false;
try { introSeen = localStorage.getItem(introKey) === 'seen'; } catch {}

function introduceGame() {
  if (introSeen || modal.open || !gameNow() || gameNow().result) return;
  openModal('intro');
}

function introduction(game) {
  const departure = hasDeparture(game);
  const steps = [
    [departure ? 'liujiagang' : 'melaka', departure ? '从刘家港启航' : '在马六甲集结',
      departure ? '先私下查看右上角「密函」。点「启航」前往马六甲，花 1 行动点和 1 补给。' : '点港口做生意、出使或补给，也可以驶向相邻港口。'],
    ['sell', '每回合有 3 个行动点', fixedOrder(game) ? '每轮固定从一号开始。点「港口行动」买卖或出使，用完 3 点换人。' : '点「港口行动」买卖或出使。航行和港口行动通常各花 1 点，用完换人。'],
    ['explore', '合作完成目标，记得返航', `点顶部轮次查看全队目标。第 8 轮结束前返回${PORTS[homePort(game)].name}。返航和复命各需 1 点。`]
  ];
  return `<section class="dispatch introduction">
    <header class="intro-chart">
      <div class="intro-art" aria-hidden="true">
        <i></i>${renderAsset('junk-2','escort')}${renderAsset('junk-0','flagship')}
      </div>
      <div class="intro-story">
        <small>大明 · 永乐三年（1405）</small>
        <h2 id="modal-title" tabindex="-1">七海风云</h2>
        <p>郑和奉永乐帝之命出使西洋。你是随行船长，要带领船队沿途通商，与各国缔约。</p>
      </div>
    </header>
    <div class="port-paper">
      <h3>${icon('compass')}新手指南<span>2–5 人 · 8 轮</span></h3>
      <ol>${steps.map(([model, title, text]) => `<li>${renderAsset(model)}<div><strong>${title}</strong><p>${text}</p></div></li>`).join('')}</ol>
      <div class="intro-win">${icon('star')}<span>声望和金币都能得分。全队未达标则一起落败。<br>全队达标，返航船队中<b>积分最高</b>者获胜。</span></div>
      <footer>
        ${view === 'local' ? `<button class="utility" type="button" data-modal="lobby">${icon('players')}联机大厅</button>` :
          `<button class="utility" type="button" data-modal="help">${icon('book')}完整规则</button>`}
        <button class="utility primary" type="button" data-close data-enter>进入棋盘${icon('arrow')}</button>
      </footer>
    </div>
  </section>`;
}

const turnNotice = document.querySelector('#turn-notice');
const actionNotice = document.querySelector('#action-notice');
let turnTimer;
let actionTimer;
let pendingTurn = false;

function clearTurnNotice() {
  clearTimeout(turnTimer);
  turnNotice.replaceChildren();
  pendingTurn = false;
}

function announceTurn(previous, game) {
  if (!game || game.result || !previous || previous.result) {
    clearTurnNotice();
    return;
  }
  const samePlayer = active(previous).id === active(game).id;
  if (samePlayer && previous.round === game.round) {
    // Don't leave an outdated port or action count visible after a quick move.
    if (!pendingTurn && (game.ap !== previous.ap || active(previous).port !== active(game).port)) clearTurnNotice();
    return;
  }
  clearTurnNotice();
  pendingTurn = samePlayer ? 'again' : 'next';
  revealTurn();
}

function actionPointsSpent({ pointsBefore }) {
  return `行动点 ${pointsBefore} → ${pointsBefore - 1}`;
}

function clearActionNotice() {
  clearTimeout(actionTimer);
  actionNotice.replaceChildren();
}

function showActionCost(previous, game) {
  if (!previous || !game) return clearActionNotice();
  const added = game.log.length - previous.log.length;
  if (added <= 0) return;
  const entry = game.log.slice(0, added).find(record => record.actionCost);
  if (!entry) return;
  const cost = entry.actionCost;
  const player = game.players.find(p => p.id === cost.playerId);
  clearActionNotice();
  actionNotice.innerHTML = `<div class="action-receipt">
    <small>第 ${entry.round} 轮 · ${escape(player.name)}</small>
    <strong>${actionPointsSpent(cost)}${cost.supplies ? ' · 补给 −' + cost.supplies : ''}</strong>
  </div>`;
  actionTimer = setTimeout(clearActionNotice, 2800);
}

function revealTurn() {
  if (!pendingTurn || modal.open || document.hidden) return;
  const game = gameNow();
  if (!game || game.result) return clearTurnNotice();
  const player = active(game);
  const mine = view === 'online' && room.viewerId === player.id;
  const cue = pendingTurn === 'again' ? (mine ? '新一轮，继续由你行动' : '新一轮，继续行动') :
    mine ? '轮到你了' : '轮到下一位船长';
  pendingTurn = false;
  turnNotice.innerHTML = `<div class="turn-banner" style="--crew:${sailColors[player.role]}">
    <div class="turn-portrait">${renderAsset('role-' + player.role)}</div>
    <div class="turn-copy"><small>第 ${game.round} 轮 · ${cue}</small>
      <strong>${escape(player.name)}</strong>
      <span>${ROLES[player.role].name} · ${PORTS[player.port].name}<span class="turn-ap">${game.ap} 行动点</span></span>
      ${(mine || view==='local') && letterPending(game) ? '<span class="letter-cue">密函待阅 · 请私下拆阅</span>' : ''}
    </div>
    ${renderAsset('junk-' + player.role,'turn-ship')}
  </div>`;
  turnTimer = setTimeout(() => { clearTurnNotice(); showPreview(); }, 2350);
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

function tieExplanation(game) {
  if (!fixedOrder(game) || !game.result.success) return '';
  const [first,second] = game.result.ranking.filter(p => p.returned);
  if (!second || first.score !== second.score) return '';
  const metric = [['sole','独家港'],['charts','线索'],['gold','剩余金币']].find(([key]) => first[key] !== second[key]);
  if (!metric) return '总分、独家港、线索和剩余金币全部相同，共享胜利。';
  const [key,label] = metric;
  return `总分相同，按${label}决胜（${first[key]} 比 ${second[key]}）。`;
}

function modalHTML(kind, tab, code) {
  if (kind === 'news') return newsPanel(gameNow());
  if (kind === 'intro') return introduction(gameNow());
  if (kind === 'trade') return tradePanel(gameNow());
  if (kind === 'mission') return missionPanel(gameNow(), tab === 'open');
  if (kind === 'invitations') return invitationPanel(gameNow());
  if (kind === 'leaders') return `<section class="envoy-directory">${directory(gameNow())}</section>`;
  if (kind === 'court') return courtPanel(gameNow());
  if (kind === 'menu') {
    return `<h2 id="modal-title">游戏菜单</h2><ul class="game-menu">
      ${gameNow() ? `<li><button class="utility" data-modal="intro">${icon('compass')}新手指南</button></li>
        <li><button class="utility" data-modal="voyage">${icon('sail')}航程与使命</button></li>` : ''}
      <li class="rules-entry"><button type="button" class="utility" data-modal="help">${icon('book')}游戏规则${icon('arrow')}</button></li>
      ${gameNow() && table ? `<li><button type="button" class="utility" data-overview aria-pressed="${fullChart}">${icon('compass')}${fullChart ? '返回船队' : '纵览海图'}</button></li>
        <li><button type="button" class="utility" data-camera>${icon('port')}${topDown ? '立体视角' : '俯视海图'}</button></li>` : ''}
      ${gameNow() ? `<li><button type="button" class="utility" data-modal="news">${icon('book')}航海快报</button></li>
        <li><button type="button" class="utility" data-modal="log">${icon('compass')}航海日志</button></li>
        <li><button type="button" class="utility" data-modal="fleet-list">${icon('sail')}船队</button></li>` : ''}
      ${campaign(gameNow()) ? `<li><button class="utility" data-modal="trade">${icon('exchange')}船队交换</button></li>` : ''}
      ${council(gameNow()) ? `<li><button type="button" class="utility" data-modal="leaders">${icon('port')}列国首领</button></li>` : ''}
      ${gameNow()?.court ? `<li><button type="button" class="utility" data-modal="court">${icon('seal')}永乐帝诏令</button></li>` : ''}
      <li><button type="button" class="utility" data-modal="lobby">${icon('players')}联机大厅</button></li>
      <li><a class="utility" href="/seven-seas-print-kit.pdf" target="_blank" rel="noopener">${icon('crate')}打印实物版</a></li>
      ${view === 'local' ? `<li class="reset-entry"><button type="button" class="utility" data-modal="reset">${icon('reset')}重新开始</button></li>` : ''}
    </ul>`;
  }
  if (kind === 'voyage') return voyagePanel(gameNow());
  if (kind === 'fleet-list') return `<h2 id="modal-title">使团船队</h2>${fleetList(gameNow())}`;
  if (kind === 'log') return logPanel(gameNow());
  if (kind === 'fleet') {
    const game = gameNow();
    return fleetDetail(game, game.players.find(player => player.id === inspectedPlayer));
  }
  if (kind === 'help') return ruleBook(gameNow());
  if (kind === 'reset') {
    return `<h2 id="modal-title">重新开始</h2><p>当前同屏航程将结束。选择新一局的船队人数。</p>
      <form id="setup-form"><label>船队人数<select name="count">${[2, 3, 4, 5].map((size) => `<option value="${size}"${local.players.length === size ? ' selected' : ''}>${size} 人</option>`).join('')}</select></label>
      <button class="utility primary" type="submit">确认重开</button></form>`;
  }
  if (kind === 'result') {
    const result = gameNow().result;
    const winners = result.winners ?? [result.winner];
    const winner = result.ranking.find(member => winners.includes(member.id));
    const explanation = tieExplanation(gameNow());
    return `<h2 id="modal-title">${result.success ? '共同使命完成' : '共同使命未达成'}</h2>
      <p>${winner ? result.ranking.filter(p => winners.includes(p.id)).map(p => escape(p.name)).join('、') + '以 ' + winner.score + (winners.length > 1 ? ' 分并列获胜。' : ' 分获胜。') : '本局所有船队共同失败。'}</p>
      ${gameNow().court ? decisions(gameNow().court) : ''}
      <ul class="result-tasks">${result.tasks.map(({ label, count, goal }) => `<li>${label}<strong class="${count >= goal ? 'success' : 'warn'}">${count} / ${goal}</strong></li>`).join('')}</ul>
      ${explanation ? `<p class="muted">${explanation}</p>` : ''}
      <ol class="rank-list">${result.ranking.map(({ id, name, score: points, sole, charts, gold, returned, missionBonus }) => `<li><span>${escape(name)} ${winners.includes(id) ? '<b>优胜船队</b>' : ''}</span><small>${returned ? '已返航' : '未返航'}${council(gameNow()) ? ' · 独家 ' + sole : ''}${fixedOrder(gameNow()) ? `<br>线索 ${charts} · 金币 ${gold}` : ''}</small><strong>${points} 分${campaign(gameNow()) ? `<small class="mission-result">${MISSIONS[gameNow().players.find(p=>p.id===id).mission].name} +${missionBonus}</small>` : ''}</strong></li>`).join('')}</ol>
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
  clearTimeout(newsTimer);
  newsBanner.replaceChildren();
  modalContent.innerHTML = `<button class="modal-close utility" type="button" data-close aria-label="关闭">${icon('close')}</button>${modalHTML(kind, tab, code)}`;
  if (kind === 'mission' && tab === 'open') {
    openedLetters.add(myShip(gameNow()).id);
    turnNotice.querySelector('.letter-cue')?.remove();
    updateLetterBadge();
  }
  if (kind !== 'mission' || tab === 'open') readNews(kind);
  paintIcons(modal);
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  if (kind === 'intro') {
    introSeen = true;
    try { localStorage.setItem(introKey, 'seen'); } catch {}
    modal.querySelector('#modal-title').focus({ preventScroll:true });
  }
  if (kind === 'help') {
    modal.querySelector('[data-chapter]').focus({ preventScroll: true });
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
  const previous = room?.game;
  const before = previous ? active(previous) : null;
  const next = updated.game ? active(updated.game) : null;
  const wasResult = room?.game?.result;
  if (wasResult && updated.game?.result) updated.game.result = wasResult;
  if (force || (next && (next.id !== before?.id || next.port !== before.port))) {
    selectedSale = '';
    selected = next?.port ?? DEPARTURE_PORT;
    portOpen = false;
    portTab = 'market';
    if (!before) showGuide = true;
  }
  if (force || !previous) fullChart = false;
  if (force || updated.revision !== room?.revision) {
    collectNews(force ? null : previous, updated.game, updated.viewerId);
  }
  const refreshDetail = modal.open && showing === 'fleet' && updated.revision !== room?.revision;
  room = updated;
  if (refreshDetail) refreshFleet(updated.game);
  network = true;
  render();
  showActionCost(force ? null : previous, updated.game);
  announceTurn(force ? null : previous, updated.game);
  if (force || !previous) introduceGame();
  showPreview();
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
  if (type === 'report') action.good = modal.querySelector('[name=tribute]:checked')?.value;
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
    collectNews(game, local);
    const after = active(local);
    if (type !== 'resupply' && type !== 'explore') portOpen = false;
    if (after.id !== before.id || after.port !== before.port) {
      selectedSale = '';
      selected = after.port;
      portOpen = false;
      portTab = 'market';
    }
    render();
    showActionCost(game, local);
    announceTurn(game, local);
    showPreview();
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

function clicks(event) {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  const { port, action, modal: kind, tab, roomCommand: command } = button.dataset;
  if (button.dataset.newsOpen) {
    openModal(button.dataset.newsOpen);
  } else if (button.dataset.chapter !== undefined) {
    const rules = modal.querySelector('.rules');
    for (const tab of modal.querySelectorAll('[data-chapter]')) tab.setAttribute('aria-pressed', tab === button);
    for (const page of rules.children) page.hidden = page.id !== button.getAttribute('aria-controls');
    rules.scrollTop = 0;
  } else if (button.dataset.round !== undefined) {
    showLogRound(gameNow(), Number(button.dataset.round));
  } else if (button.dataset.letter) {
    openModal('mission', button.dataset.letter);
    modal.querySelector('.private-letter .utility').focus({ preventScroll: true });
  } else if (button.dataset.sale !== undefined) {
    selectedSale = button.dataset.item;
    saleSlot = Number(button.dataset.sale);
    render();
  } else if (port) {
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
    portOpen = false;
    selected = active(gameNow()).port;
    modal.close();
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
    fullChart = false;
    collectNews(null,local);
    clearTurnNotice();
    clearActionNotice();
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
screen.addEventListener('motionidle', () => { maybeShowResult(); showPreview(); });
modal.addEventListener('click', clicks);
function resealMission() {
  if (modal.open && showing === 'mission' && modal.querySelector('.letter-open')) openModal('mission');
}
window.addEventListener('blur', resealMission);
window.addEventListener('pagehide', resealMission);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) resealMission();
  else revealTurn();
  showPreview();
});
modal.addEventListener('close', () => {
  if (modal.open) return;
  if (showing === 'mission') modalContent.replaceChildren();
  closeMiniature?.();
  closeMiniature = undefined;
  showing = '';
  revealTurn();
  showPreview();
});
modal.addEventListener('change', event => {
  if (event.target.matches('#trade-form [name="to"]')) {
    const target = gameNow().players.find(p => p.id === event.target.value);
    if (!target) return;
    modal.querySelector('[data-side="take"]').outerHTML = tradeSide(target, 'take');
    paintIcons(modal.querySelector('[data-side="take"]'));
  }
  if (event.target.matches('#trade-form select[name$="-good"]')) {
    const side = event.target.closest('[data-side]').dataset.side;
    const form = event.target.form;
    const ship = side === 'give' ? myShip(gameNow()) : gameNow().players.find(p => p.id === form.elements.to.value);
    const amount = form.elements[side + '-amount'];
    amount.max = ship.cargo[event.target.value] ?? 0;
    amount.value = event.target.value ? 1 : 0;
  }
});
modal.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  if (form.id === 'trade-form') {
    for (const key of ['give', 'take']) {
      if (Number(data.get(key + '-amount')) > 0 && !data.get(key + '-good')) {
        showError('请先选择要交换的商品');
        form.elements[key + '-good'].focus();
        return;
      }
    }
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
    clearTurnNotice();
    clearActionNotice();
    openedLetters.clear();
    local = makeLocal(Number(data.get('count')));
    collectNews(null,local);
    selectedSale = '';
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
collectNews(null,local);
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
} else {
  introduceGame();
  showPreview();
}
