import { currentDispatch, hasDispatches } from './dispatches.js';
import { CHAMPA_HINT, choices, recommend, computerAction, decisionSeat, shouldCoverChampa, tradeIdeas } from './opponent.js';
import { lesson, bulletins, edictProgress, edictTask } from './bulletins.js';
import { requestRoom as api } from './room-api.js';
import { isTutorial, lastRound, campaign, fixedOrder, DEMAND_BONUS, hasChampaRoute, INVITATION_REGIONS, INVITATION_ROUNDS, invitationPorts, invitationValue, LETTER_REWARD, MISSIONS, MISSION_GUIDES, STAGES, stageOf, missionDone, MISSION_POINTS, relation } from './campaign.js';
import { EXCHANGE_REPLIES, exchangeCost } from './exchange.js';
import { LEADERS, roleRules, roleTip, council, signed, allies, requirement, award, giftBonus, returnsGold } from './leaders.js';
import {
  canHost, chapter, chronicles, envoyPort, farOrder, squall, GOODS, PORTS, DEPARTURE_PORT, hasDeparture, hasReturned, homePort, ROLES, currentEvent, active, applyAction, cargoCount, createGame, CURRENT_VERSION, receiptGoal,
  buildCount, factoryActive, describe, neighbors, objectives, returnPlan, score, scoreParts, soleTreaties, wind
} from './game.js';
import { EDICTS, HISTORY, SCENARIO, TRIBUTES, VOYAGES, foreignCharts, progress, sealCount } from './court.js';
import { paintIcons } from './art.js';
import { flatPoint, mooring, paintFlatRoutes, sailColors, sites } from './chart-layout.js';

const screen = document.querySelector('#screen');
const portraitChart = matchMedia('(max-aspect-ratio: 7/8)');
portraitChart.addEventListener('change', () => {
  if (!table && gameNow()) render();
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
let preferredMode = 'beginner';
let teaching = true;
const hints = {beginner:true, standard:false};
try {
  if (localStorage.getItem('yongle:mode') === 'standard') preferredMode = 'standard';
  for (const mode of Object.keys(hints)) {
    const saved = localStorage.getItem('yongle:hints:' + mode);
    if (saved !== null) hints[mode] = saved === 'on';
  }
  teaching = localStorage.getItem('yongle:teaching') !== 'off';
} catch {}
function rememberMode(mode) {
  preferredMode = mode;
  try { localStorage.setItem('yongle:mode', mode); } catch {}
}
function modePicker(mode = preferredMode) {
  return `<fieldset class="mode-picker"><legend>航程模式</legend>
    ${[['beginner','新手','固定诏令 · 一船一函'],['standard','标准','分支诏令 · 密函二选一']].map(([value,title,detail]) =>
      `<label><input type="radio" name="mode" value="${value}" ${value === mode ? 'checked' : ''}><strong>${title}</strong><small>${detail}</small></label>`).join('')}
  </fieldset>`;
}
function makeLocal(size, solo, mode) {
  const names = solo ? ['我的船队','青岚号','云帆号','逐浪号','望海号'] : localNames;
  return createGame(names.slice(0,size).map((name,index) => ({id:String(index),name})), Math.random, CURRENT_VERSION, mode);
}

let local = null;
let selected = DEPARTURE_PORT;
let botTimer;
let aiConfig = '';
let room = null;
let token = '';
let view = 'home';
let mutation = false;
let network = true;
let toastTimer;
let selectedSale = '';
let saleSlot = 0;
let shownResult;
let renderLocations = {};
let table;
let tableModule;
let tableLoading = false;
const loadTable = () => tableModule ??= import('./table.js');
let topDown = false;
let inspectedPlayer = '';
let portOpen = false;
let portTab = 'market';
let fullChart = false;
let closeMiniature;
let sessionCounter = 0;
let pendingPoll = false;
let showing = '';

function gameNow() {
  return view === 'online' ? room?.game : view === 'home' ? null : local;
}

function ourTurn(game) {
  return !game.result && !game.offer && (view === 'local' || (view === 'solo' ? game.turn === 0 : network && active(game).id === room.viewerId));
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
  return !isTutorial(game) && campaign(game) && !game.result && Boolean(myShip(game).missionChoices || !openedLetters.has(myShip(game).id));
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

const seenLessons = new Set();
function collectNews(before, game, viewer = null) {
  // Preserve a decree that arrives while reading a panel or waiting for a turn animation.
  const deferred = before && !newsBanner.childElementCount
    ? preview.filter(item => item.decree && !item.read && item.round===game?.round) : [];
  clearPreview();
  if (!before || !game) news = [];
  if (!game || isTutorial(game)) return;
  if (!before) seenLessons.clear();
  const changes = bulletins(before,game,viewer);
  const tip = teaching && lesson(before, game, viewer, seenLessons);
  if (tip) {
    seenLessons.add(tip.tutorial);
    const decree = changes.find(item => item.decree);
    if (decree && tip.tutorial === 'ports') {
      decree.detail += ' ' + tip.detail;
    } else changes.unshift(tip);
  }
  if (viewer !== null && changes.some(item=>item.target==='mission')) openedLetters.delete(viewer);
  if (!before && game.round === 1) {
    for (const item of changes) item.read = true;
    news = changes;
    return;
  }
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
  if (!game || game.result || !preview.length || (view === 'solo' && game.turn !== 0)) return clearPreview();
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
  const phase = isTutorial(game) ? '教学局' : STAGES[stageOf(game.round)].name;
  return `<button class="voyage-status hud-button" type="button" data-modal="voyage" aria-label="第 ${game.round} 轮，${phase}，查看航程">
    <strong class="phase-name stage-${stageOf(game.round)}">${phase}</strong>
    <span>第 <b>${game.round}</b><small> / ${lastRound(game)} 轮</small></span><i></i>
    <span class="wind-status">${icon('wind')}${wind(game)}顺风</span>
  </button>`;
}

function saleGood(player) {
  const goods = cargoItems(player);
  return goods.includes(selectedSale) ? selectedSale :
    goods.find(good => good !== PORTS[player.port].good) ?? goods[0] ?? '';
}

function flatBerth(game, member, portrait) {
  const sharing = game.players.filter(other => other.port === member.port);
  const seat = sharing.indexOf(member);
  if (member.port === 'champa' || member.port === DEPARTURE_PORT) {
    const spot = flatPoint(mooring(member.port,seat,sharing.length),portrait);
    return {...spot,offset:0,compact:sharing.length>1};
  }
  return {...flatPoint(sites[member.port].berth,portrait),offset:(seat-(sharing.length-1)/2)*85};
}

function chartPanel(game) {
  const player = active(game);
  const good = portOpen && portTab === 'market' && selected === player.port && player.port !== DEPARTURE_PORT && saleGood(player);
  const portrait = portraitChart.matches;
  const options = neighbors(player.port, game);
  const royalPort = currentDispatch(game)?.port;
  const markers = Object.entries(PORTS).filter(([id]) => id !== DEPARTURE_PORT || hasDeparture(game)).map(([id, port]) =>
    `<button type="button" class="port-marker ${selected === id && portOpen ? 'selected' : ''} ${player.port === id ? 'current' : ''} ${relation(game,id).invited ? 'invited' : ''}"
      ${good && port.gift === good ? `aria-label="${port.name}，优先收购${GOODS[good]}，基价${port.sell}金币${relation(game,id).invited ? '，有邀约' : ''}"` : ''}
      data-port="${id}" style="left:${flatPoint(sites[id].town,portrait).x}%;top:${flatPoint(sites[id].town,portrait).y}%" aria-expanded="${selected === id && portOpen}"
      aria-controls="port-sheet" title="${port.name}${relation(game,id).invited ? " · 有邀约" : ""}${options.includes(id) ? ' · 相邻港口' : ''}">
      ${good && port.gift === good ? piece(good) : ''}<span>${port.name}</span>${id === royalPort ? '<b class="royal">国书</b>' : relation(game,id).invited ? '<b aria-hidden="true">邀约</b>' : ''}</button>`).join('');
  const ships = game.players.map((member) => {
    const port = flatBerth(game,member,portrait);
    const previous = renderLocations[member.id];
    return `<img class="map-vessel${port.compact ? ' compact' : ''}" src="/assets/junk-${member.role}.webp" data-vessel="${member.role}"
      style="left:${port.x}%;top:${port.y}%;--offset:${port.offset}%" alt=""
      ${previous ? `data-dx="${previous.x - port.x}" data-dy="${previous.y - port.y}"` : ''}>`;
  }).join('');
  return `<div class="chart" id="chart" aria-label="西洋航海图">
    <img id="map-art" class="map-layer" src="/assets/sea-chart-cover.webp" alt="">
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
  const chooseRoute = hasChampaRoute(game);
  const showHome = game.version >= 8 && game.round >= 5 && !game.result && player.port !== DEPARTURE_PORT;
  const apHint = showHome ? `<small>返航 ${returnPlan(game,player).legs} 段</small>` :
    [0, 1, 2].map(i => `<i class="${game.ap > i ? 'filled' : ''}"></i>`).join('');
  const choosing = player.missionChoices && interactive;
  const bot = view === 'solo' && game.turn !== 0 && !game.result;
  const label = game.result ? '航程结束' : bot ? '电脑行动' : view === 'local' ? '当前行动' : interactive ? '轮到你' : network ? '等待行动' : '正在重连';
  const lastSpend = game.ap === 3 && game.round > 1 ? game.log.find(entry => entry.actionCost) : null;
  const showsPreviousRound = lastSpend?.round === game.round - 1 &&
    lastSpend.actionCost.playerId === player.id && lastSpend.actionCost.pointsBefore === 1;
  const points = showsPreviousRound
    ? `<b>第 ${game.round} 轮 · ${game.ap}/3</b><small>第 ${lastSpend.round} 轮 · 0/3</small>`
    : `<b>行动点 ${game.ap}/3</b>${apHint}`;
  const pointsLabel = showsPreviousRound
    ? `第 ${game.round} 轮新发 ${game.ap} 个行动点，第 ${lastSpend.round} 轮已用完 3 点`
    : `第 ${game.round} 轮，剩余 ${game.ap} 行动点`;
  const showSailings=departing && chooseRoute && !player.missionChoices && !portOpen && interactive && !fullChart;
  const sailings=showSailings ? neighbors(player.port,game).map(id=>{
    const route = describe(game,{type:'sail', port:id});
    const purpose = id === 'melaka' ? '建厂' : teaching && shouldCoverChampa(game) ? '建议缔约' : '通商';
    return `<button class="hud-button" type="button" data-depart="${id}" ${route.enabled ? '' : 'disabled'}>
      ${renderAsset(id)}<span>${PORTS[id].name} · ${purpose}<small>${route.enabled?route.detail:route.reason}</small></span>
    </button>`;
  }).join('') : '';
  return `${sailings ? '<nav class="first-legs" aria-label="刘家港首航">'+sailings+'</nav>' : ''}<div class="acting-dock">
    <button class="crew-toggle hud-button" type="button" data-player="${escape(player.id)}" aria-label="查看${escape(player.name)}">
      ${renderAsset('role-' + player.role)}<span><small>${label}</small><strong>${escape(player.name)}</strong></span>
      <span class="dock-resources">
        <span title="金币">${icon('coin')}${player.gold}</span>
        <span title="补给">${icon('supply')}${player.supplies}<small>/8</small></span>
      </span>
      <span class="ap" aria-label="${pointsLabel}">${points}</span>
    </button>
    <div class="dock-controls">
      <button class="hud-button dock-port" type="button" ${departing && !portOpen ? "hidden" : ""} data-port-toggle aria-expanded="${portOpen}" aria-controls="port-sheet">${icon('anchor')}${portOpen ? '收起港口' : '港口行动'}</button>
      ${game.offer && (view === 'local' || myShip(game).id === game.offer.to) ? `<button type="button" class="utility primary end-turn" data-modal="trade">答复报价</button>` :
        bot ? `<button type="button" class="utility primary end-turn" data-fast>快进至我的回合</button>` :
        choosing ? `<button class="utility primary end-turn" type="button" data-modal="mission">${icon('letter')}选密函</button>` :
        departing ? `<button class="utility primary end-turn" type="button" data-depart="${chooseRoute ? '' : 'melaka'}"${interactive ? '' : ' disabled'}>${icon('sail')}<span>${sailings ? '首航详情' : chooseRoute ? '选择首航 <small>占城 / 马六甲</small>' : `<span class="origin-name">从刘家港</span>启航<small>1 点 · ${describe(game,{type:'sail',port:'melaka'}).route.cost} 补给</small>`}</span></button>` : `
      <button class="utility primary end-turn" type="button"${game.result ? ' data-modal="result"' : ' data-action="end"'}${game.result || interactive ? '' : ' disabled'}>
        ${game.result ? '查看结算' : '结束回合'}${icon('arrow')}
      </button>`}
    </div>
  </div>`;
}

const myShip = game => view === 'solo' ? game.players[0] : view === 'local' ? active(game) : game.players.find(p => p.id === room.viewerId);

function relationsText(game, id) {
  if (!campaign(game)) return '';
  const status = relation(game, id);
  return [
    canHost(game,id) && `可迎使同行`,
    status.invited && `邀约 +${invitationValue(id, game)} 声望 · 探索可免礼`,
    (status.closing || game.letterInvitation === id) && '本轮末截止',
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

function royalNotice(game, ship) {
  const card = currentDispatch(game);
  if (!card) return '';
  const port = PORTS[card.port].name;
  const signed = ship.diplomacy.includes(card.port);
  const seal = signed ? '本船已缔约' : relation(game,card.port).closing ? '本轮截止' : '应邀有赏';
  return `<button type="button" class="royal-notice" data-jump-port="${card.port}">
    ${renderAsset('leader-'+card.signer)}
    <span><small>${LEADERS[card.signer].name}${card.signer!==card.port ? '联署' : ''} · ${seal}</small>
    <strong>${port}国书 · ${card.title}</strong>
    <q>${card.line}</q><b>应邀时${card.text}</b></span>${icon('arrow')}
  </button>`;
}

function invitationPanel(game) {
  const ship = myShip(game);
  const phase = INVITATION_ROUNDS.findLastIndex(round => round <= game.round);
  const next = INVITATION_ROUNDS[phase + 1];
  const invited = invitationPorts(game);
  const remaining = invited.filter(id => relation(game, id).invited).length;
  const ports = allies(game);
  const cards = invited.map(id => {
    const leader = LEADERS[id], port = PORTS[id];
    const {invited: available, closing} = relation(game, id);
    const temporary = game.letterInvitation === id;
    const prefix = temporary ? '来信 · 仅本轮' : !fixedOrder(game) ? '首约' : closing ? '本轮截止' : '应邀';
    const signedHere = ship.diplomacy.includes(id);
    const waived = leader.accepts(ship, ports) || (available && ship.discoveries.includes(id));
    return `<article class="invitation${temporary ? ' temporary' : ''}${available ? '' : ' taken'}">
      <div class="envoy-scene">${renderAsset(id)}${renderAsset('leader-' + id)}</div>
      <div class="invitation-copy">
        <strong>${port.name}</strong><small>${leader.name}</small>
        <b>${available ? prefix + ' +' + invitationValue(id, game) + ' 声望' : '已截止'}</b>
        <span>${signedHere ? icon('seal') + '本船已缔约' : waived ? renderAsset('diplomacy') + '本船可免礼' : piece(port.gift) + '献礼 · ' + GOODS[port.gift]}</span>
        <button type="button" class="utility" data-jump-port="${id}" aria-label="查看${port.name}港口">查看港口${icon('arrow')}</button>
      </div>
    </article>`;
  }).join('');
  return dispatch('invitations', '列国邀约', `${icon('compass')}第 ${game.round} 轮 · ${next ? '第 ' + next + ' 轮换港' : '持续至终局'}`, 'diplomacy', `
    ${royalNotice(game,ship)}
    <h3>${icon('letter')}${hasDispatches(game) ? '本期邀约' : '各港国书'}<span>${remaining ? '开放 ' + remaining + ' / ' + invited.length : '本期已结束'}</span></h3>
    <div class="invite-cards">${cards}</div>
    ${canHost(game,envoyPort(game)) ? `<p class="invite-note">西洋诸国来朝 · 应${PORTS[envoyPort(game)].name}之邀时，可多付 2 补给，多得 2 声望。</p>` : ''}
    <p class="invite-note">${fixedOrder(game) ? '每港首次有人应邀，该轮结束才收牌。同轮缔约的船都得全额奖励。' : '本阶段各港首位缔约者额外得赏。'}邀约开放时，探索过该港即可免礼。</p>
  `);
}

function missionRecords(ship, game) {
  const areas = { straits: INVITATION_REGIONS[0], india: INVITATION_REGIONS[1], gulf: ['hormuz'], redsea: ['adan','mogadishu'] };
  const ports = areas[ship.mission];
  const names = ids => ids.map(id => PORTS[id].name).join('、') || '暂无';
  const row = (asset, label, value) => `<div>${renderAsset(asset)}<dt>${label}</dt><dd>${value}</dd></div>`;
  const sales = row('sell', '外港售货', names(ship.markets));
  const treaties = row('diplomacy', '外港缔约', names(ship.diplomacy.filter(id => id !== 'melaka')));
  if (ship.mission === 'provision') return row('build', '建设官厂', ship.builds + ' / 2') + sales;
  if (ship.mission === 'passage' || ship.mission === 'emporium') return sales + treaties;
  if (ship.mission === 'embassy') return treaties;
  if (ship.mission === 'pilots') {
    return row('explore', '已探索', names(ship.discoveries.filter(id => ['champa','sumatra','ceylon'].includes(id))))
      + row(homePort(game), '回港复命', ship.reported ? '已复命' : '待复命');
  }
  if (ship.mission === 'market') {
    return sales + row(homePort(game), '回港复命', ship.reported ? '已复命' : '待复命');
  }
  if (ship.mission === 'atlas' || ship.mission === 'survey') {
    const charts = ship.discoveries.filter(id => id !== 'melaka');
    return row('explore', '外港探索', names(charts)) + row('calicut', '探索港数', charts.length + (ship.mission === 'atlas' ? ' / 3' : ' / 4'));
  }
  const trade = ship.mission === 'straits';
  const relevant = ids => names(ids.filter(id => ports.includes(id)));
  return row('diplomacy', '缔约', relevant(ship.diplomacy)) +
    (trade ? row('sell', '售货', relevant(ship.markets)) : row('explore', '探索', relevant(ship.discoveries)));
}

function missionHint(id) {
  const [stars, hint] = MISSION_GUIDES[id];
  return `<small class="mission-hint"><b>${'★'.repeat(stars)} ${['基础','进阶','挑战'][stars-1]}</b>${hint}</small>`;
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
  } else if (ship.missionChoices) {
    const canChoose = ourTurn(game) && !mutation;
    const royal = currentDispatch(game);
    body = `<div class="letter-open">
      ${address}
      <p class="order-note">求购 · ${game.demand.map(id => PORTS[id].name + '收' + GOODS[PORTS[id].gift]).join('、')}</p>
      ${royal ? `<p class="order-note">${PORTS[royal.port].name}国书 · 应邀时${royal.text}</p>` : ''}
      <p>${canChoose ? '选定一封后启航，另一封弃置。选择不花行动点。' : '轮到本船时选定其中一封，再启航。'}</p>
      <div class="mission-options">${ship.missionChoices.map(id => `
        <article class="scroll-text">
          <strong>${MISSIONS[id].name}</strong><p>${MISSIONS[id].text}</p>${missionHint(id)}
          <button class="utility" type="button" data-choose="${id}"${canChoose ? '' : ' disabled'}>${icon('seal')}选定此函</button>
        </article>`).join('')}</div>
      <div class="letter-award">${icon('star')}完成所选使命并返航，得 ${MISSION_POINTS} 分</div>
      <p class="form-error" role="alert"></p>
      <button type="button" class="utility" data-letter="seal">重新封存</button>
    </div>`;
  } else {
    const mission = MISSIONS[ship.mission];
    const done = missionDone(ship);
    const home = hasReturned(game, ship);
    const reward = game.result ? `本局使命 +${done && home ? MISSION_POINTS : 0} 分` : `完成使命且终局在${PORTS[homePort(game)].name}，+${MISSION_POINTS} 分`;
    body = `<div class="letter-open">
      ${address}
      <div class="scroll-text"><strong>${mission.name}</strong><p>${mission.text}</p>${missionHint(ship.mission)}</div>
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
    ${gameNow().mode === 'beginner' ? '' : `<label>外交承诺<select name="${key}-promise"><option value="">无</option>
      ${Object.entries(PORTS).filter(([id])=>id!==DEPARTURE_PORT && !player.diplomacy.includes(id))
        .map(([id,port])=>`<option value="${id}">与${port.name}缔约</option>`).join('')}
    </select></label>`}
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
    const mayAnswer = view === 'local' || ((view === 'solo' || network) && ship.id === offer.to);
    const mayCancel = view === 'local' || ((view === 'solo' || network) && ship.id === offer.from);
    return board(`<p>由${escape(member(offer.to).name)}决定是否同意。${exchangeCost(game,offer) ? '成交后发起方花 1 点。' : '双方互换，不耗行动点。'}</p>
      <div class="trade-sides">${tradeSide(member(offer.from),'give',offer.give)}${tradeSide(member(offer.to),'take',offer.take)}</div>
      ${error}<div class="modal-buttons">${mayAnswer ? '<button class="utility primary" data-action="accept-offer">同意交换</button><button class="utility" data-action="decline-offer">拒绝</button>' : ''}
      ${mayCancel ? '<button class="utility" data-action="cancel-offer">撤回</button>' : ''}</div>`);
  }
  if (!ourTurn(game) || !others.length || game.offerMade) {
    const message = game.result ? '航程已结束。' : game.offerMade && ourTurn(game) ? '本回合已经提议过。' :
      ship.port === DEPARTURE_PORT ? '请先从刘家港启航，再与同港船队交换。' : '轮到你且与其他船队同港时，可以提议交换。';
    return board(`<div class="trade-idle">${renderAsset('junk-'+ship.role)}<p>${message}</p></div>`);
  }
  const ideas = tradeIdeas(game);
  return board(`<form id="trade-form">
    ${ideas.length ? `<div class="trade-ideas"><b>点选填入，可再议价</b>${ideas.slice(0,3).map(({action,reason},i)=>
      `<button type="button" data-idea="${i}"><strong>${reason}</strong> · 给${escape(member(action.to).name)} ${action.give.gold} 金，换${action.take.supplies ? action.take.supplies+' 补给' : GOODS[action.take.good]+' ×1'}</button>`
    ).join('')}</div>` : ''}
    <label class="trade-target">${icon('exchange')}交换对象<select name="to">
      ${others.map(p=>`<option value="${escape(p.id)}">${escape(p.name)}</option>`).join('')}</select>
    </label>
    <div class="trade-sides">${tradeSide(ship,'give')}${tradeSide(others[0],'take')}</div>
    <p><b data-trade-price>${game.version >= 10 ? '互换物资 0 点，单向赠送或仅承诺 1 点。' : '成交后发起方花 1 行动点。'}</b>${game.mode === 'beginner' ? '' : '外交承诺公开记录，由船长自行履行。'}</p>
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
  const ports = signed(game);
  const upcoming = !ready && fixedOrder(game) && leader.accepts(player, ports);
  const goal = objectives(game).find(t => t.key === 'ports').goal;
  const treatyHint = teaching && game.version >= 8 && !done && ports.size < goal
    ? (ports.has(id) ? '此港已计入全队，重复缔约不增加港数' : `新港 · 缔约后全队 ${ports.size + 1} / ${goal} 港`) : '';
  const relationNote = relationsText(game,id);
  const card = currentDispatch(game);
  const terms = waived ? '✓ 探索免礼' : `${ready ? '✓ ' : ''}免礼条件 · ${requirement(game, leader)}${upcoming ? game.round < 8 ? '（下轮达成）' : '（本轮未达成）' : ''}`;
  return `<div class="leader-banner">${renderAsset('leader-' + id)}
    <div><small>${leader.title} · ${done ? '本船已缔约' : confirmed.has(id) ? '友港' : relation(game,id).pending ? '本轮新约' : '待通使'}</small>
    <strong>${leader.name}</strong>
    ${!done && !docked ? `<span>礼品 · ${GOODS[PORTS[id].gift]}</span>` : ''}
    ${done ? '' : `<span>${terms}</span>`}
    ${treatyHint ? `<span class="treaty-hint">${treatyHint}</span>` : ''}
    ${relationNote ? `<span class="relations">${relationNote}</span>` : ''}
    ${card?.port === id && !done ? `<span class="royal-condition">${card.title} · ${card.text}</span>` : ''}</div></div>`;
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
        <span>献${GOODS[port.gift]} +${award(id,port.fame,false,game)}　${l.offer} +${award(id,port.fame,true,game)}</span>
        <span>${requirement(game,l)}${returnsGold(id) ? " · 缔约赠 1 金币" : ""}</span></div></article>`;
    }).join('')}</div>
    <p class="muted">人物据《明史》卷三二四至三二六等资料选取。部分以王号代称。造型、会面与条件为游戏创作。</p>`;
}

function portHeader(game, context) {
  const port = PORTS[selected];
  const mood = relation(game, selected);
  const emblem = currentDispatch(game)?.port === selected ? '国书' : mood.invited ? '邀约' : mood.allied ? '友港' : mood.pending ? '新约' : '';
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

function demandPanel(game, ship) {
  if (!game.demand) return '';
  const orders = game.demand.map(id => {
    const port = PORTS[id];
    const claimed = ship.demandSales.includes(id);
    return `<button type="button" data-jump-port="${id}" data-market>
      ${piece(port.gift)}<span><strong>${port.name}</strong><small>${GOODS[port.gift]} · ${claimed ? '已领赏' : '+' + DEMAND_BONUS + ' 金' + (id === farOrder(game) ? ' · +2 声望' : '')}</small></span>${icon('arrow')}
    </button>`;
  }).join('');
  return `<h3>${icon('coin')}商会求购<span>${game.round < 5 ? '第 5 轮换市' : '第 8 轮末截止'}</span></h3>
    <div class="demand-row">${orders}</div>`;
}

function homewardPanel(game, player) {
  if (!(game.version >= 8) || game.result || player.port === DEPARTURE_PORT) return '';
  const plan = returnPlan(game, player);
  const shortage = Math.max(0, plan.supplies - player.supplies);
  const margin = plan.spare < 0 ? `复命差 ${-plan.spare} 点` : `余 ${plan.spare} 点`;
  const timing = plan.legs > plan.available ? `返航差 ${plan.legs - plan.available} 点` : margin;
  const needs = [];
  if (plan.report && game.round >= 6) {
    const edict = EDICTS[game.court.current];
    if (edict.goods && !TRIBUTES.some(id => player.cargo[id])) needs.push('缺复命方物');
    if (edict.map && foreignCharts(player) < 2) needs.push('须探索两座外港');
  }
  return `<section class="homeward">
    <header>${icon('anchor')}返航 ${plan.legs} 段${plan.report ? ' · 复命 1 点' : ''}<b class="${plan.spare < 0 ? 'short' : ''}">${timing}</b></header>
    <p>${plan.route.map(id => PORTS[id].name).join(' → ')}</p>
    <span>全程还剩 ${plan.available} 点 · 预计耗 ${plan.supplies} 补给${shortage ? ` · <b class="short">差 ${shortage} 份</b>` : ''}</span>
    ${needs.length ? `<b class="short">${needs.join(' · ')}</b>` : ''}
    ${chronicles(game) && plan.spare <= 1 && plan.spare >= 0 ? `<b class="short">${plan.spare ? '只余 1 点机动，补给也要花 1 点。' : '再停留 1 点，就赶不上复命。'}</b>` : ''}
    <small>按连续航行、后续风平浪静估算${chronicles(game) ? '，含沿途季风，未扣卸货' : ''}，补给行动另计。</small>
  </section>`;
}

function portPreview(game, travel, interactive) {
  const player = active(game);
  const port = PORTS[selected];
  if (player.missionChoices && selected === DEPARTURE_PORT) {
    return `<div class="port-origin">${renderAsset('junk-' + player.role)}
      <div><strong>首航前 · 密函二选一</strong><p>先查看任务与求购，再决定第一站。</p></div></div>
      ${demandPanel(game,player)}
      <button class="utility primary sail-button" type="button" data-modal="mission">${icon('letter')}查看密函</button>`;
  }
  if (selected === DEPARTURE_PORT && player.port === selected) {
    const routes = game.result ? '' : neighbors(player.port, game).map(id => {
      const outbound = describe(game, {type:'sail', port:id});
      return `<button type="button" class="action-card" data-depart="${id}"${interactive && outbound.enabled ? '' : ' disabled'}>
        ${renderAsset(id)}<span><strong>驶向${PORTS[id].name}</strong><small>${outbound.enabled ? outbound.detail : outbound.reason}</small></span>
        <span class="action-cost" aria-hidden="true">${icon('arrow')}</span></button>`;
    }).join('');
    const royal = currentDispatch(game);
    const startHint = teaching && shouldCoverChampa(game) ? CHAMPA_HINT :
      hasChampaRoute(game) ? '可先到占城通商，或直达马六甲建官厂。' : '首航前往马六甲。第 8 轮结束前须返回刘家港。';
    const report = player.returned && game.round >= 6 && !player.reported && !game.result;
    return `<div class="port-origin">${renderAsset('junk-' + player.role)}
      <div><strong>${player.returned ? '已返航 · ' + (player.reported ? '已复命' : '待复命') : '大明 · 太仓'}</strong>
      <p>${player.returned ? '可结束回合留在刘家港。第 6 轮起可花 1 行动点复命。' : startHint}</p></div></div>
      ${report ? '<button class="utility primary relief" data-modal="court">向永乐帝复命 · 1 行动点</button>' : ''}
      ${!player.returned ? demandPanel(game,player) : ''}
      ${royal && !player.returned ? `<button class="chapter-option" data-modal="invitations">${icon('letter')}${PORTS[royal.port].name}国书 · ${royal.title}${icon('arrow')}</button>` : ''}
      ${routes ? `<div class="departure-choices">${routes}</div>` : ''}`;
  }
  const returning = selected === DEPARTURE_PORT;
  const cost = (returning ? '返航' : '启航') + ' · ' + travel.detail;
  const storm = travel.route && squall(game);
  const cargo = storm ? Object.keys(player.cargo) : [];
  const options = cargo.map(good=>{
    const alt = describe(game,{type:'sail',port:selected,variant:'lighten',good});
    return `<button class="chapter-option" data-action="sail" data-variant="lighten" data-good="${good}"${interactive && alt.enabled ? '' : ' disabled'}>
      ${piece(good)}<span>${alt.detail}${alt.lastTribute ? '<strong>将卸下最后一件复命方物</strong>' : ''}</span></button>`;
  }).join('');
  return `<div class="route-preview">${renderAsset('junk-' + player.role)}${PORTS[player.port].name}${icon('arrow')}<strong>${port.name}</strong></div>
    <p class="port-note">${port.story}</p>
    ${returning ? '<p>抵港后复命另需 1 行动点。</p>' : harborGoods(port) + audience(game, selected, false)}
    ${!returning && game.demand?.includes(selected) ? `<p class="order-note">商会求购${GOODS[port.gift]} · ${player.demandSales.includes(selected) ? '本船已领赏' : '首次交货 +' + DEMAND_BONUS + ' 金币' + (selected === farOrder(game) ? ' · +2 声望' : '')}</p>` : ''}
    ${player.missionChoices ? '<button class="utility primary sail-button" type="button" data-modal="mission">首航前先选密函</button>' :
      travel.route ? `<button type="button" class="utility primary sail-button" data-action="sail"${!interactive || !travel.enabled ? ' disabled' : ''}>
      ${icon('sail')}${travel.enabled ? cost : storm ? `补给不足 · 需 ${travel.route.cost} 份` : travel.reason}</button>
      ${storm ? `<aside class="chapter-choice"><b>季风突变</b>首航多耗 1 补给${options ? '，可卸货抵消。' : '，无货可卸。'}${options}</aside>` : ''}` : '<p class="port-warning">只能沿航线移动到相邻港口。</p>'}`;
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
  if (type === 'sell' && info.enabled && info.receipt) detail += ' · 商票 +1';
  if (type === 'pact' && !info.enabled && !player.diplomacy.includes(player.port)) {
    detail = relation(game,player.port).invited ? '达成条件或先探索此港' : '尚未满足免礼条件';
  }
  if (type === 'resupply' && info.enabled) detail = `1 金币 · +${Math.min(8-player.supplies,info.amount)} 补给`;
  if (info.enabled && info.prize) detail += info.prize.supplies === 0 ? ' · 补给已满' : ' · 含国书赏';
  const ready = interactive && info.enabled;
  const variant = type === 'build' && chronicles(game) && game.round <= 2 ? 'granary' :
    ['pact','diplomacy'].includes(type) && canHost(game,player.port) ? 'envoy' : null;
  const extra = variant && info.enabled && describe(game,{type,variant});
  const warning = info.enabled && info.lastTribute ? '<small class="tribute-warning">将用掉最后一件复命方物</small>' : '';
  return `<button type="button" class="action-card" data-action="${type}"${ready ? '' : ' disabled'}>
    ${artwork}<span><strong>${title}</strong><small>${escape(detail)}</small>${warning}</span>
    <span class="action-cost">${icon('flag')}1 点</span>
  </button>${extra ? `<button type="button" class="chapter-option" data-action="${type}" data-variant="${variant}"${ready && extra.enabled ? '' : ' disabled'}>
    ${icon(variant === 'granary' ? 'hammer' : 'seal')}<span>${variant === 'granary' ? '或建粮仓 · '+extra.detail : extra.enabled ? `或迎使 · −2 补给 · +${extra.amount} 声望${extra.gold ? ' · +'+extra.gold+' 金' : ''}${extra.prize?.supplies ? ' · +'+extra.prize.supplies+' 补给' : ''}${extra.prize ? ' · 含国书赏' : ''}` : extra.reason}${warning}</span></button>` : ''}`;
}

function marketBoard(game, interactive) {
  const player = active(game);
  const port = PORTS[player.port];
  const goods = cargoItems(player);
  selectedSale = saleGood(player);
  const buyers = Object.entries(PORTS).filter(([, p]) => p.gift === selectedSale);
  const prices = buyers.map(([id, p]) => `<button type="button" data-jump-port="${id}" data-market>${p.name} ${p.sell} 金</button>`).join('');
  if (goods[saleSlot] !== selectedSale) saleSlot = goods.indexOf(selectedSale);
  const exchange = campaign(game) && game.players.some(p => p.id !== player.id && p.port === player.port);
  return `${demandPanel(game,player)}
    <h3>${icon('coin')}港口市集<span>优先收购 · ${GOODS[port.gift]}</span></h3>
    ${portAction(game, 'buy', interactive)}
    <h3>${icon('crate')}货舱<span>${Object.keys(player.cargo).length > 1 ? '点选出售商品　' : ''}${cargoCount(player)} / 4</span></h3>
    <ul class="cargo-slots sale-slots" aria-label="选择出售商品">${cargoSlots(player, true)}</ul>
    ${selectedSale ? `<div class="buyer-list">${piece(selectedSale)}<strong>${GOODS[selectedSale]} · ${buyers.length ? '收购基价' : '无优先港，异地基价 3 金'}</strong>${prices}</div>` : ''}
    ${portAction(game, 'sell', interactive)}
    ${exchange ? `<button type="button" class="utility open-exchange" data-modal="trade">${icon('exchange')}${game.version >= 10 && tradeIdeas(game).length ? '查看同港换货建议' : '与同港船队交换'}</button>` : ''}`;
}

function shipyard(game, interactive) {
  const player = active(game);
  const built = buildCount(game);
  const capacity = council(game) ? 2 : 3;
  let status = fixedOrder(game) ? '累计建设 2 次，下轮马六甲补给 +1' : '累计建设 2 次，马六甲补给 +1';
  if (factoryActive(game)) status = '官厂已启用，补给加成与友港取其一';
  else if (built >= 2) status = game.round < 8 ? '下轮启用，补给加成与友港取其一' : '建设计入终局';
  const repair = game.version >= 10 && player.role === 4;
  const targets = repair ? game.players.filter(p=>describe(game,{type:'repair',to:p.id}).enabled) : [];
  return `${repair ? `<h3>${icon('hammer')}船匠修船<span>${player.repaired ? '本局已用' : '每局一次 · 0 点'}</span></h3>
    ${player.repaired ? '<p>官厂仍计入建设与得分。</p>' : `<p class="repair-guide">${!player.builds ? '先在马六甲建厂，再到外港修船。' : player.port === 'melaka' ? '官厂已就绪，到外港可自修或援修。' : targets.length ? '选一艘船补给 +2，援修他船另得 1 声望。' : '同港暂无可修船只。补给降至 0 或 1 即可修船。'}</p>
    ${targets.map(p=>`<button type="button" class="action-card" data-action="repair" data-to="${escape(p.id)}" ${interactive ? '' : 'disabled'}>
      ${renderAsset('junk-'+p.role)}<span><strong>${p===player?'自修':'援修 · '+escape(p.name)}</strong><small>补给 ${p.supplies} → ${p.supplies+2}${p===player?'':' · 你得 1 声望'}</small></span>
      <span class="action-cost">0 点</span></button>`).join('')}`}` : ''}<h3>${icon('supply')}船队补给<span>${player.supplies} / 8</span></h3>
    <div class="ration-track" aria-hidden="true">${Array.from({length:8}, (_,i) =>
      `<span class="${i<player.supplies ? 'stocked' : ''}">${icon('supply')}</span>`).join('')}</div>
    ${portAction(game, 'resupply', interactive)}
    <h3>${icon('hammer')}马六甲官厂<span>本船建设 ${player.builds} / ${capacity}</span></h3>
    <div class="yard-progress">${renderAsset('melaka')}
      <div><strong>全队已建 ${built} 次</strong>
        <p>${status}</p>
      </div>
    </div>
    ${chronicles(game) && game.round <= 2 && player.port === 'melaka' && player.builds < 2 ? '<p class="order-note">满剌加建厂 · 二选一，均算一次建设。</p>' : ''}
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
      ${canHost(game,selected) && !player.diplomacy.includes(selected) ? '<p class="order-note">西洋诸国来朝 · 缔约时可多付 2 补给，多得 2 声望。</p>' : ''}
      <div class="envoy-actions">${actions.map(type=>portAction(game,type,interactive)).join('')}</div>
      ${player.discoveries.includes(selected) ? `<details class="fleet-history"><summary>永乐纪事</summary><p>${VOYAGES[selected]}</p></details>` : ''}`;
  }
  const report = game.court && selected === homePort(game) && game.round >= 6 &&
    !(council(game) ? player.reported : game.court.report) && !game.result;
  const canRepair = interactive && game.version >= 10 && player.role === 4 &&
    game.players.some(p=>describe(game,{type:'repair',to:p.id}).enabled);
  return `<div class="port-tabs" aria-label="港口行动分类">${portTabs.map(({key,label,symbol}) =>
    `<button type="button" data-port-tab="${key}" aria-pressed="${portTab === key}">${icon(symbol)}${key === 'supplies' && canRepair ? '可修船' : label}</button>`).join('')}</div>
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
      portBusiness(game, interactive) : portPreview(game, travel, interactive)}
      ${docked && game.round >= 5 ? homewardPanel(game, player) : ''}</div>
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

function scoreSummary(player) {
  const parts = scoreParts(player);
  const labels = { fame:'声望', gold:'财富', charts:'线索', trade:'商路', builds:'建设', relief:'请粮' };
  return Object.entries(parts).map(([id,points]) => labels[id] + ' ' + points).join(' · ');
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
  ${game.version >= 8 ? `<p class="score-summary">${scoreSummary(player)}</p>${homewardPanel(game,player)}` : ''}
  ${player.relief && game.version < 8 ? '<p class="fleet-relief">已请调官粮，积分已扣 2 分</p>' : ''}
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
        <p>${council(game) ? roleRules(game)[player.role] : role.text}</p>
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

function decisions({court, mode}) {
  return `<div class="edicts">${[0, 1, 2].map(i => {
    const verdict = court.verdicts[i];
    const current = !verdict && i === court.verdicts.length;
    return `<div class="${current ? 'ongoing' : ''}"><small>第 ${[2,5,8][i]} 轮末</small>
      <b>${verdict ? EDICTS[verdict.id].name : current ? EDICTS[court.current].name : mode === 'beginner' ? EDICTS[STAGES[i].edict].name : '待颁诏'}</b>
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
    ${decisions(game)}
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
  const branching = !game || hasChampaRoute(game);
  const expanded = !game || game.version >= 8;
  const beginner = game?.mode === 'beginner';
  const tradeGoal = !game || receiptGoal(game);
  const workshop = !game || game.version >= 10;
  const home = departure ? '刘家港' : '马六甲';
  const court = !game || game.court;
  const guide = (model, title, text, ship = '') => `<div class="rule-line">
    ${renderAsset(model)}<div><h4>${title}</h4><p>${text}</p></div>${ship}</div>`;
  const link = (kind, label) => game ? `<button type="button" class="utility" data-modal="${kind}">${label}${icon('arrow')}</button>` : '';
  const chapters = [
    ['sail', '开局与回合', `
      <div class="primer">${renderAsset(departure ? 'liujiagang' : 'melaka')}
        <div><strong>${departure ? '大明 · 太仓刘家港' : '从马六甲出发'}</strong>
        <p>${departure ? `首航可驶往${branching ? '占城或' : ''}马六甲，花 1 行动点和 1 补给。终局回刘家港。` : '各船队在马六甲集结，选择港口行动或驶往相邻港口。'}</p></div>
      </div>
      <div class="kit-strip">
        <span>${piece('gold')}8 金币</span><span>${renderAsset('resupply')}5 补给</span><span>${piece('silk')}2 丝绸</span>
      </div>
      ${beginner ? guide('diplomacy','新手模式 · 一船一函','每船随机领一封一星密函。固定三诏，每道只奖一枚御印，前两道至少要完成一道。常规邀约照常，远方来信让本轮每次外交多得 1 声望。') : expanded ? guide('diplomacy','私选一封密函','12 张密函混洗，每船发两张。轮到你时选定一张，另一张暗弃。选择免费，启航后只保留所选任务。') : ''}
      ${guide('role-0','分配船队',fixed ? '随机分配角色，开局物资含角色加成。八轮均从第一席开始，按固定座次每人行动一次。' : v3 ? '随机分配角色，开局物资另计角色加成。第一席先行动，此后每轮先手顺移一席。' : '每轮按入席顺序行动。')}
      ${guide('junk-1','每回合 3 行动点','依座次轮流行动。航行和港口行动通常每次花 1 点，可自由安排。用完自动交棒，也可提前结束回合。')}
      ${guide('explore','一轮结束',fixed ? '末席行动后，收起本轮已应邀的牌，确认新友港及官厂加成，再揭示下轮事件。第 8 轮末结算。' : '所有船队行动完，市场报价刷新，揭示下一轮事件。第 8 轮末检查共同使命，再比较返航者的积分。')}
      ${link('voyage','查看共同使命')}`],
    ...(!game || chronicles(game) ? [['book','永乐纪事',`
      <p>标准局 · 纪事随原行动结算，只选一种，不另花行动点。情节与奖赏为游戏演绎。</p>
      ${!game || hasDispatches(game) ? guide('leader-calicut','君主国书 · 应邀时看一行','第 1、3、5 轮各有一港的常规邀约附国书。照常缔约，符合牌面条件就多领赏。同轮各船都可得，轮末随邀约收起。认牌上的港名，马六甲联署也去牌上那一港。临时邀约不附国书。') : ''}
      ${guide('build','第 1–2 轮 · 满剌加建厂','马六甲建厂照常得 2 声望，也可同价建粮仓，改得 1 声望和 2 补给。两者都算建厂。')}
      ${guide('diplomacy','第 5 轮起 · 西洋诸国来朝','响应最后一期西部常规邀约时，可多付 2 补给，迎使同行，多得 2 声望。献礼和免礼均可，同轮同享。临时邀约不适用。换市后的远洋求购首单还会在 2 金币之外多得 2 声望，每船一次。')}
      ${guide('treasure-ship','第 7–8 轮 · 季风突变','每船每回合第一次航行，在天气结算后多耗 1 补给。也可卸下 1 件货抵消这份加耗。卸货没有收入，不算售货，小心保留复命方物。')}
      `]] : []),
    ['anchor','港口行动',`
      ${guide('junk-0','航行 · 只去相邻港口','前四轮向西顺风，后四轮向东顺风。顺风通常耗 1 补给，逆风耗 2。角色和本轮事件可能改变消耗。' + (departure ? `刘家港与${branching ? '占城、' : ''}马六甲双向通航，每次花 1 行动点，减免后至少耗 1 补给。首航也算本回合首次航行。` : ''))}
      ${guide('sell','贸易 · 货舱上限 4 件',`买入本港特产，点货舱格出售外地货物。优先收购按港口标价，其余外来货物基价 3 金币。${fixed ? '本船本回合在同港重复出售同类货物，每件基价递减 1，最低 1 金币。换人恢复原价。' : '同轮同港每售出一件同类货物，后续基价减 1，最低 1 金币。'}${v3 ? '本船首次在第三个不同外港售货，另得 1 金币。' : ''}`)}
      ${expanded && !beginner ? guide('buy','商会求购','第 1、5 轮近海、远洋各翻一张新牌。每船在有效期内首次向该港出售指定商品，多得 2 金币。点顶部轮次可查看两港及本船领取情况。') : ''}
      ${guide('diplomacy','出使 · 一港各一次',`每船在每港可外交一次、探索一次。外交${v3 ? '可献礼或免礼缔约' : '需交指定礼品'}，得 1 枚印章和声望。探索得 1 条线索和声望。`)}
      ${guide('resupply','补给 · 上限 8 份',`支付 1 金币获得 3 补给，丰收之年再加 1。马六甲累计建设 2 次后，${fixed ? '从下轮起' : ''}当地补给加 1。${newer ? '友港补给也加 1，与官厂加成不叠加。' : ''}`)}
      ${guide('build','建设 · 仅限马六甲',`通常支付 2 金币，获得 2 声望和 1 次建设贡献。每船最多建设 ${v3 ? 2 : 3} 次。`)}
      ${workshop ? guide('build','船匠 · 外港修船','建过官厂后，每局一次，在自己的回合打开「船务」。同港补给仅 0 或 1 的船可获 2 补给。若援修他船，船匠另得 1 声望。修船不花行动点，官厂照常计分。') : ''}
      ${newer ? guide('buy','同港交换',workshop ? '海外同港，每回合可提议一次。双方实际互换物资免费，单向赠送或只谈承诺成交花 1 点。金币、补给和货物按净转移计算。拒绝或撤回不耗点，不能再报。' + (beginner ? '' : '标准局可附外交承诺，公开记录，自行履行。') : beginner ? '在海外同港，每回合可提议交换一次金币、补给和货物。成交仅发起方花 1 点。' : '每回合可向同港船队提议一次，交换商品、补给、金币或外交承诺。对方同意后，发起方花 1 行动点。承诺公开记录，由船长自行履行。') : ''}`],
    ...(v3 ? [['port',newer ? '出使与邀约' : '列国通使',`
      ${guide('leader-melaka','献礼或免礼缔约',`在「出使」中交一件礼品，或满足首领条件免礼。两种方式都花 1 点，得同一枚印章。${game ? '献礼比免礼多 ' + (1 + giftBonus(game)) + ' 基础声望。' : '献礼比免礼多 2 基础声望，新手局多 1。'}亚丁、忽鲁谟斯另赠 1 金币。`)}
      ${guide('calicut','哪些港口计入使命','外港指马六甲以外的七个海外港口。「全队」条件可借用队友成果，「本船」条件须亲自完成。每港可接待多支船队，共同目标只计一次。古里、忽鲁谟斯、亚丁、木骨都束中至少缔约一港。')}
      ${newer ? guide('leader-mogadishu','第 1、3、5 轮揭示邀约',fixed ? '每期三港。每港首次有人应邀的那一轮，所有缔约船都加 3 声望（木骨都束加 4），探索过该港即可免礼。轮末收起已应邀的牌，其他留至换期或终局。' : '每次公开三港。各港本阶段首位缔约者额外获得 3 声望，木骨都束为 4。邀约尚未领取时，探索过该港即可免礼。最后一期持续至终局。') +
        guide('diplomacy','友港与声望',fixed ? '轮初已有的友港可补给 +1、满足全队免礼条件。本轮新约立即计入诏令和共同使命，下轮才成为友港。本船条件立即生效。同轮同港不扣分，每船从第四次缔约起基础声望减 1，最低 0。' : '首次缔约后成为友港，补给加 1。同轮同港再次接待其他船队，缔约声望减 1。每船从第四次缔约起再减 1，基础声望最低为 0。') : ''}
      ${branching && !beginner ? guide('diplomacy','远方来信 · 临时邀约',`第 2–6 轮首次翻到远方来信，从本阶段对应海域抽一张本期未展示的邀约（第 2 轮海峡，第 3–4 轮印度洋，第 5–6 轮西部）。同轮每船应邀 +${LETTER_REWARD} 声望，探索可免礼，轮末收回。该轮事件奖励只给应邀船。其余来信照常让外交多得 1 声望。`) : ''}
      ${link('leaders','查看八位首领与条件')}`]] : []),
    ...(court ? [['seal','永乐诏令',`
      <p>点海图左上角的永乐帝查看诏令。皇帝由游戏控制，不占席位。全队共享进度，建设、外交和探索从开局累计。</p>
      ${guide('melaka','第 2 轮末 · 立厂满剌加',EDICTS.base.task + '达成后全员补给加 2，上限 8。')}
      ${beginner ? guide('leader-ceylon','第 5 轮末 · 通使西洋',EDICTS.envoy.task + '达成后全员金币加 2。') : guide('leader-ceylon','第 5 轮末 · 通使或勘察',`首诏达成则通使西洋，${EDICTS.envoy.task}否则勘察海道，${EDICTS.survey.task}达成后全员金币加 2。`)}
      ${guide('emperor','第 6–8 轮 · 回' + home + '复命',beginner ? '进呈方物。每支复命船交出一件香料、宝石、瓷器、珍珠或乳香。' : `完成第二诏须进呈一件香料、宝石、瓷器、珍珠或乳香。仅完成首诏须亲自探索两个外港，呈报海图并保留线索。两诏均未成，须同一船图物并呈。`)}
      <p>点永乐帝花 1 行动点复命。${v3 ? '每船限一次，各得 4 声望。至少半数船队须分别满足条件并复命。' : '全队限一次，呈交者立即得 3 声望。'}每道诏令在期限末达成得 1 枚御印${beginner ? '' : '，「将功补过」得 2 枚'}。</p>
      ${guide('resupply','请调官粮 · 每船每局一次','补给剩 0 或 1 时可向皇帝请粮。立即获得 3 补给，不耗行动点，个人总分扣 2 分。')}
      ${link('court','查看当前诏令')}`]] : []),
    ['players', expanded ? '角色与秘籍' : '五种角色', ROLES.map((role, i) => {
      const line = guide('role-' + i, role.name + ' · ' + role.vessel, v3 ? roleRules(game)[i] : role.text, renderAsset('junk-' + i,'rule-ship'));
      if (!expanded) return line;
      const tip = roleTip(game, i);
      const letters = tip.missions.filter(id => !beginner || MISSION_GUIDES[id][0] === 1);
      return `<article class="role-guide">${line}
        <details><summary aria-label="${role.name}制胜秘籍 · ${tip.title}">制胜秘籍 · ${tip.title}</summary>
          <p><b>适合密函</b>　${letters.map(id => MISSIONS[id].name).join('、')}</p>
          <p><b>出招</b>　${tip.play}</p><p><b>留意</b>　${tip.watch}</p>
        </details></article>`;
    }).join('')],
    ['star','胜负与计分',`
      ${guide(departure ? DEPARTURE_PORT : 'melaka','共同使命 · 须全部达成',`${court ? '获得至少 2 枚永乐帝御印。' : '外交印章至少比玩家数多 1 枚，官厂建设次数至少等于玩家数。'}${v3 ? '2、3、4、5 人局分别须缔约 4、5、5、6 个不同港口，含古里或更西至少一港。至少半数船队复命。' : '至少在 3 个港口完成外交。'}第 8 轮末须有超过半数的船队返回${home}。`)}
      ${tradeGoal ? guide('sell','标准 · 全队商票',`${game ? '本局合计至少 ' + tradeGoal + ' 张。' : '2 至 5 人分别需要 2、3、5、6 张。'}每船首次在一座外港售货得 1 张，马六甲除外。不同船在同港各算一张，同一船重复卖不再拿票。商票留给个人计分。`) : ''}
      ${guide('junk-0','个人胜负','共同使命失败，全员落败。成功后，已返航者中积分最高的船队获胜。' + (fixed ? '同分依次比较独家缔约港数、线索数、剩余金币原数，多者胜。独家指仅本船缔约。三项都相同才共享胜利。' : v3 ? '同分比较独家缔约港数，即只有本船缔约的港口数。仍同分则共享胜利。' : '同分按入席顺序决定。'))}
      ${guide('sell','积分换算',expanded ? '声望按原数计分。每 3 金币得 1 分，最多 8 分。线索 3 条得 4 分，5 条共得 7 分。三港商票加 3 分，建两次官厂加 2 分。请粮扣 2 分。' : '每点声望得 1 分。每 3 金币折 1 分，最多 6 分。至少 3 条线索加 4 分。' + (court ? '曾请调官粮扣 2 分。' : ''))}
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
  return dispatch('rule-book', '游戏规则', `${icon('book')}永乐宝船 · 2–5 人 · 8 轮`, 'role-3', `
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

function recommendationsOn(game) {
  if (isTutorial(game)) return true;
  if (!(game?.version >= 8)) return false;
  return hints[game.mode];
}

// Mark the action and the controls leading to it, including closed port tabs.
function highlight(root, picks) {
  if (!picks.length) return;
  const mark = (selector, reason) => {
    for (const button of root.querySelectorAll(selector)) {
      if (button.disabled) continue;
      button.classList.add('recommended');
      button.setAttribute('aria-description', reason);
      button.title = reason;
    }
  };
  for (const {action,reason} of picks) {
    const {type,port,good,variant,to,mission} = action;
    if (type === 'choose-mission') {
      mark(`[data-modal="mission"], [data-choose="${mission}"]`,reason);
      continue;
    }
    if (type === 'sail') {
      mark(`[data-port="${port}"], [data-depart="${port}"]`,reason);
      if (selected !== port) continue;
    } else if (type === 'report' || type === 'relief') {
      mark('[data-modal="court"]',reason);
    } else if (type !== 'end') {
      const tab = ['buy','sell'].includes(type) ? 'market' :
        ['pact','diplomacy','explore'].includes(type) ? 'envoy' : 'supplies';
      mark(`[data-port-toggle][aria-expanded="false"], [data-port-tab="${tab}"]`,reason);
      if (type === 'sell' && selectedSale !== good) {
        mark(`[data-sale][data-item="${good}"]`,reason);
        continue;
      }
    }
    let selector = `[data-action="${type}"]`;
    selector += variant ? `[data-variant="${variant}"]` : ':not([data-variant])';
    if (variant === 'lighten') selector += `[data-good="${good}"]`;
    if (to) selector += `[data-to="${CSS.escape(to)}"]`;
    mark(selector,reason);
  }
}

function suggestions(game, moves) {
  if (!recommendationsOn(game) || mutation || !ourTurn(game)) return [];
  return recommend(game,moves ?? choices(game,active(game).id));
}

function tutorialDock(game) {
  const ship = active(game);
  const moves = ourTurn(game) ? choices(game,ship.id) : [];
  const [pick] = suggestions(game,moves);
  const cargo = Object.entries(ship.cargo).map(([good,n]) => GOODS[good]+' × '+n).join('、');
  const buttons = moves.map(({action,label,detail,lastTribute}) => {
    const {type,port,good} = action;
    const name = type === 'sail' ? (port === DEPARTURE_PORT ? '返航' : '驶向') + PORTS[port].name :
      ({pact:'免礼缔约',diplomacy:'献礼缔约',report:'交香料复命'})[type] || label;
    const best = action === pick?.action;
    return `<button type="button" class="hud-button${best ? ' recommended' : ''}" data-action="${type}"
      ${port ? `data-destination="${port}"` : ''} ${good ? `data-good="${good}"` : ''}>
      ${name}<small>${lastTribute ? '危险 · 最后一件方物' : escape(detail)}</small></button>`;
  }).join('');
  return `${statusPanel(game)}<section class="tutorial-dock" aria-label="教学局行动">
    ${game.result ? '<button class="utility primary" data-modal="result">查看教学结算</button>' : `
    <div class="tutorial-stock"><b>${escape(ship.name)} · ${PORTS[ship.port].name}</b>
      <span>行动 ${game.ap}/3</span><span>${ship.gold} 金币</span><span>补给 ${ship.supplies}/8</span><span>${cargo || '空舱'}</span></div>
    ${pick ? `<p role="status">${escape(pick.reason)}</p><div class="tutorial-actions">${buttons}</div>` :
      '<button class="utility" data-fast>电脑行动中 · 快进至我的回合</button>'}`}
  </section>`;
}

function tutorialPanel(game, kind) {
  const done = game.result;
  const tasks = objectives(game);
  const title = done ? (done.success ? '教学完成 · 已复命' : '教学结束 · 还有任务未完成') : '教学局 · 四轮航程';
  return `<h2 id="modal-title">${title}</h2>
    <p>${done ? '第 4 轮结束，你完成了 ' + tasks.filter(t => t.count).length + ' / ' + tasks.length + ' 项。' :
      '每轮有 3 点行动。跟随金框建议，或自由选择其他行动。返航时记得经过马六甲。'}</p>
    <ul class="result-tasks">${tasks.map(t => `<li>${t.label}<b>${t.count ? '已完成' : '未完成'}</b></li>`).join('')}</ul>
    ${done ? '<p>正式局共 8 轮。新手模式加入诏令与御印、邀约、密函、随机事件、探索与线索计分、商票和交易报价。标准模式还加入分支诏令、全队商票目标、求购、国书和纪事变体。</p>' : ''}
    <div class="modal-buttons">${done ? '<button class="utility primary" data-modal="solo">正式人机对战</button>' :
      '<button class="utility primary" data-close>继续航程</button>'}
      ${done || kind === 'menu' ? '<button class="utility" data-tutorial>重玩教学局</button>' : ''}
      <a class="utility" href="/">首页</a></div>`;
}

function boardOverlay(game) {
  if (isTutorial(game)) return tutorialDock(game);
  const player = active(game);
  const opening = game.round === 1 && player.port === DEPARTURE_PORT && !player.returned;
  return `${statusPanel(game)}${edictButton(game)}
    <div class="map-controls">
      <button class="hud-button news-button" ${opening && !news.some(n => !n.read) ? "hidden" : ""} type="button" data-modal="news" title="航海快报" aria-label="航海快报">${icon('book')}<span>快报</span><b></b></button>
      ${game.offer ? `<button class="hud-button pending-trade" type="button" data-modal="trade" aria-label="待处理交易">${icon('exchange')}<span>待处理交易</span></button>` : ''}
      ${campaign(game) ? `<button class="hud-button mission-button" type="button" data-modal="mission">${icon('letter')}<span>密函</span></button>` : ''}
    </div>
    ${opening ? '' : fleetDock(game)}${portPanel(game)}${actingDock(game)}`;
}

const goalArt = {
  receipts:'sell', imperial:'emperor', seals:'diplomacy', ports:'champa', west:'calicut',
  builds:'build', reports:'explore'
};

function voyagePanel(game) {
  const event = currentEvent(game);
  const story = chapter(game);
  const tasks = objectives(game);
  const finished = tasks.filter(task => task.count >= task.goal).length;
  const treaties = signed(game);
  const unsigned = Object.keys(LEADERS).filter(id => !treaties.has(id));
  const needPorts = tasks.some(t => t.key === 'ports' && t.count < t.goal);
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
    <div class="phase-strip">${STAGES.map(({name,start,end},i) => `<strong class="stage-${i}" aria-current="${i === stageOf(game.round) ? 'step' : 'false'}">${name}<small>${start}–${end} 轮</small></strong>`).join('')}</div>
    <ol class="round-course" aria-hidden="true">${track}</ol>
    <p class="course-wind">第 1–4 轮向西顺风　·　第 5 轮起向东顺风</p>
    <div class="weather-strip">${icon('wind')}<strong>${event.name}</strong><span>${event.text}</span></div>
    ${story && !game.result ? `<p class="chapter-choice"><b>${story.name}</b>${story.text}</p>` : ''}
    <h3>${icon('flag')}共同使命<span>达成 ${finished} / ${tasks.length}</span></h3>
    <ul class="goal-rows">${rows}</ul>
    ${receiptGoal(game) ? '<p class="goal-note">每船每外港首次售货得 1 张商票，马六甲除外。不同船在同港各算一张。</p>' : ''}
    ${game.version >= 8 && needPorts ? `<p class="goal-note">尚未缔约 · ${unsigned.map(id => PORTS[id].name).join('、')}</p>` : ''}
    ${!game.result ? homewardPanel(game,myShip(game)) + demandPanel(game,myShip(game)) : ''}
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
  if (table === undefined && !tableLoading) {
    tableLoading = true;
    loadTable().then(({createTable}) => {
      table = createTable();
      if (gameNow()) render();
    }).catch(() => {
      table = null;
    });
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
  renderLocations = Object.fromEntries(game.players.map((member) => [member.id, flatBerth(game,member,portraitChart.matches)]));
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
  document.body.classList.toggle('at-home', view === 'home');
  if (!game) {
    if (modal.open && showing === 'mission') modal.close();
    table?.reset();
    screen.innerHTML = view === 'home' ? landing() : waitingRoom();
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
    if (!isTutorial(game)) highlight(screen,suggestions(game));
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
  scheduleComputer();
}

function maybeShowResult() {
  const result=gameNow()?.result;
  if (result && result!==shownResult && !table?.inMotion()) {
    shownResult=result;
    openModal('result');
  }
}

function landing() {
  return `<section class="landing" aria-label="选择玩法">
    <div class="wind-art" aria-hidden="true">${renderAsset('junk-2','escort')}${renderAsset('junk-0','flagship')}</div>
    <div class="start-menu">
      <div class="era">大明 · 永乐三年</div>
      <h1>永乐宝船</h1>
      <div class="english">THE YONGLE TREASURE FLEET</div>
      <nav aria-label="开始航程">
        <button type="button" class="utility" data-tutorial>${icon('book')}教学局 · 4 轮</button>
        <button type="button" class="utility primary" data-modal="solo">${icon('compass')}人机对战</button>
        <button type="button" class="utility" data-modal="shared">${icon('players')}同屏对局</button>
        <button type="button" class="utility" data-modal="lobby">${icon('sail')}多人联机</button>
      </nav>
    </div>
  </section>`;
}

function startLocal(count, solo, mode) {
  clearTurnNotice();
  clearActionNotice();
  openedLetters.clear();
  view = solo ? 'solo' : 'local';
  local = makeLocal(count, solo, mode);
  collectNews(null,local,solo ? '0' : null);
  setUrl('');
  selectedSale = '';
  selected = active(local).port;
  portOpen = false;
  portTab = 'market';
  fullChart = false;
  renderLocations = {};
  table?.reset();
  shownResult = null;
  modal.close();
  render();
}

function setupPanel(solo) {
  const count = view === (solo ? 'solo' : 'local') ? local.players.length : 2;
  return `<h2 id="modal-title">${solo ? '人机对战' : '同屏对局'}</h2>
    <form id="setup-form" data-solo="${solo}">
      <fieldset class="fleet-size"><legend>${solo ? '电脑对手' : '玩家人数'}</legend>
        ${[2,3,4,5].map(n=>`<label><input type="radio" name="count" value="${n}" ${count===n ? 'checked' : ''}>
          <span>${solo ? (n-1)+' 艘' : n+' 人'}</span></label>`).join('')}
      </fieldset>
      ${modePicker()}
      <button type="submit" class="utility primary">${gameNow() && !gameNow().result ? '结束本局，重新启航' : '进入棋盘'} ${icon('arrow')}</button>
    </form>`;
}

function introduction(game) {
  const departure = hasDeparture(game);
  const steps = game.version >= 8 ? [
    game.mode === 'beginner' ? ['diplomacy','看密函','每船已领一封。私下点右上角「密函」，完成并返航加 6 分。'] :
    ['diplomacy','选密函','轮到你时，私下从两封中选一封。达成并返航，另得 6 分。'],
    ['liujiagang','选首航','先去占城通商，或直达马六甲建厂。两条航线各花 1 点和 1 补给。'],
    ['junk-1','每回合花 3 点',`每项行动 1 点。第 2 轮末前，全队在马六甲缔约并建厂 ${game.players.length} 次。第 8 轮末前回刘家港。`]
  ] : [
    [departure ? 'liujiagang' : 'melaka', departure ? '从刘家港启航' : '在马六甲集结',
      departure ? (hasChampaRoute(game) ? '先私下查看右上角「密函」。点「选择首航」，先去占城通商或去马六甲建官厂。首航花 1 行动点和 1 补给。' : '先私下查看右上角「密函」。点「启航」前往马六甲，花 1 行动点和 1 补给。') : '点港口做生意、出使或补给，也可以驶向相邻港口。'],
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
        <h2 id="modal-title" tabindex="-1">永乐宝船</h2>
        <p>郑和奉永乐帝之命出使西洋。你是随行船长，要带领船队沿途通商，与各国缔约。</p>
      </div>
    </header>
    <div class="port-paper">
      <h3>${icon('compass')}新手指南<span>${game.version >= 8 ? (game.mode === 'beginner' ? '新手 · ' : '标准 · ') : ''}2–5 人 · 8 轮</span></h3>
      <ol>${steps.map(([model, title, text]) => `<li>${renderAsset(model)}<div><strong>${title}</strong><p>${text}</p></div></li>`).join('')}</ol>
      <div class="intro-win">${icon('star')}<span>声望和金币都能得分。全队未达标则一起落败。<br>全队达标，返航船队中<b>积分最高</b>者获胜。</span></div>
      <footer>
        ${view === 'local' ? `<button class="utility" type="button" data-modal="lobby">${icon('players')}联机大厅</button>` :
          `<button class="utility" type="button" data-modal="help">${icon('book')}完整规则</button>`}
        <button class="utility primary" type="button" data-close>返回棋盘${icon('arrow')}</button>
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
  if (!entry) {
    clearActionNotice();
    return;
  }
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
  const mine = view === 'online' ? room.viewerId === player.id : view === 'solo' && game.turn === 0;
  if (view === 'solo' && !mine) { pendingTurn = false; return; }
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
  const host = room.hostId === room.viewerId;
  const pending = room.members.some(m => m.ai && !m.connected);
  return `<section class="panel waiting"><div class="waiting-mark">${icon('sail')}</div>
    <div class="eyebrow">${network ? '联机房间' : '正在恢复连接'}</div><h1>等待船队加入</h1>
    <div class="invite-code" id="waiting-code">${room.code}</div>
    <div class="invite-buttons">
      <button class="utility" type="button" data-copy>复制邀请链接</button>
      ${host && count < 5 ? '<button class="utility" type="button" data-room-command="add-ai">邀请 AI · MCP</button>' : ''}
    </div>
    <ol>${room.members.map(({ id, name, ai, connected }) => `<li><span>${icon(ai ? 'compass' : 'players')} ${escape(name)}</span>
      <small>${ai ? connected ? '已接入 MCP' : '待接入' : id === room.hostId ? '房主' : '玩家'}${id === room.viewerId ? ' · 你' : ''}
      ${host && ai ? `<button type="button" data-remove-ai="${id}">移除</button>` : ''}</small></li>`).join('')}</ol>
    ${room.hostId === room.viewerId ? modePicker() : ''}
    <div class="waiting-bottom"><span>${count}/5 支船队</span>${room.hostId === room.viewerId
      ? `<button class="utility primary" type="button" data-room-command="start"${count < 2 || pending || mutation || !network ? ' disabled' : ''}>开始航程 ${icon('arrow')}</button>`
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
  if (isTutorial(gameNow()) && kind !== 'solo') return tutorialPanel(gameNow(),kind);
  if (kind === 'ai') return `<h2 id="modal-title">连接 AI 船长</h2>
    <p>在支持 Streamable HTTP 的 MCP 客户端里添加此服务。每个 AI 单独使用一个席位。</p>
    <label>服务地址<input readonly value="${escape(location.origin)}/mcp"></label>
    <label>Bearer 密钥 · 仅本次显示<input data-ai-secret readonly type="password" value="${escape(aiConfig)}"></label>
    <div class="modal-buttons">
      <button type="button" class="utility" data-copy-ai="token">复制密钥</button>
      <button type="button" class="utility primary" data-copy-ai="json">复制 JSON 配置</button>
    </div>
    <p>让 AI 读取 fleet_state，用 wait_turn 等待回合，再用 play_action 行动。接入后由房主开局。</p>
    <p class="muted">配置包含席位密钥，请勿公开。丢失时可在开局前移除该席位再邀请。</p>
    <button type="button" class="utility" data-close>返回房间</button>`;
  if (kind === 'news') return newsPanel(gameNow());
  if (kind === 'intro') return introduction(gameNow());
  if (kind === 'solo' || kind === 'shared' || kind === 'reset') return setupPanel(kind === 'solo' || (kind === 'reset' && view === 'solo'));
  if (kind === 'trade') return tradePanel(gameNow());
  if (kind === 'mission') return missionPanel(gameNow(), tab === 'open');
  if (kind === 'invitations') return invitationPanel(gameNow());
  if (kind === 'leaders') return `<section class="envoy-directory">${directory(gameNow())}</section>`;
  if (kind === 'court') return courtPanel(gameNow());
  if (kind === 'menu') {
    return `<h2 id="modal-title">游戏菜单${gameNow()?.version >= 8 ? (gameNow().mode === 'beginner' ? ' · 新手' : ' · 标准') : ''}</h2><ul class="game-menu">
      ${gameNow() ? `<li><button class="utility" data-modal="intro">${icon('compass')}新手指南</button></li>
        ${gameNow().version >= 8 ? `<li><button type="button" class="utility" data-hints aria-pressed="${recommendationsOn(gameNow())}">${icon('compass')}行动推荐 · ${recommendationsOn(gameNow()) ? '开' : '关'}</button></li>` : ''}
        <li><button type="button" class="utility" data-teaching aria-pressed="${teaching}">${icon('book')}教学提示 · ${teaching ? '开' : '关'}</button></li>
        <li><button class="utility" data-modal="voyage">${icon('sail')}航程与使命</button></li>` : ''}
      ${view === 'online' && room.hostId === room.viewerId && room.members.some(m => m.ai && m.id === decisionSeat(room.game)) ?
        '<li><button class="utility" type="button" data-room-command="assist-ai">电脑代 AI 走一步</button></li>' : ''}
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
      <li><a class="utility" href="/">${icon("anchor")}返回首页</a></li>
      <li><a class="utility" href="/print" target="_blank" rel="noopener">${icon('crate')}打印实物版</a></li>
      <li><a class="utility" href="/board-preview" target="_blank" rel="noopener">${icon('port')}九港拼板预览</a></li>
      ${view !== 'online' ? `<li class="reset-entry"><button type="button" class="utility" data-modal="reset">${icon('reset')}重新开始</button></li>` : ''}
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
  if (kind === 'result') {
    const result = gameNow().result;
    const winners = result.winners ?? [result.winner];
    const winner = result.ranking.find(member => winners.includes(member.id));
    const explanation = tieExplanation(gameNow());
    return `<h2 id="modal-title">${result.success ? '共同使命完成' : '共同使命未达成'}</h2>
      <p>${winner ? result.ranking.filter(p => winners.includes(p.id)).map(p => escape(p.name)).join('、') + '以 ' + winner.score + (winners.length > 1 ? ' 分并列获胜。' : ' 分获胜。') : '本局所有船队共同失败。'}</p>
      ${gameNow().court ? decisions(gameNow()) : ''}
      <ul class="result-tasks">${result.tasks.map(({ label, count, goal }) => `<li>${label}<strong class="${count >= goal ? 'success' : 'warn'}">${count} / ${goal}</strong></li>`).join('')}</ul>
      ${explanation ? `<p class="muted">${explanation}</p>` : ''}
      <ol class="rank-list">${result.ranking.map(({ id, name, score: points, sole, charts, gold, returned, missionBonus }) => `<li><span>${escape(name)} ${winners.includes(id) ? '<b>优胜船队</b>' : ''}</span><small>${returned ? '已返航' : '未返航'}${council(gameNow()) ? ' · 独家 ' + sole : ''}${fixedOrder(gameNow()) ? `<br>线索 ${charts} · 金币 ${gold}` : ''}</small><strong>${points} 分${campaign(gameNow()) ? `<small class="mission-result">${MISSIONS[gameNow().players.find(p=>p.id===id).mission].name} +${missionBonus}</small>` : ''}</strong></li>`).join('')}</ol>
      ${gameNow().version >= 8 ? `<details class="fleet-history"><summary>各船积分明细 · 密函另计</summary>${gameNow().players.map(p => `<p><strong>${escape(p.name)}</strong>　${scoreSummary(p)}</p>`).join('')}</details>` : ''}
      ${view === 'online' ? room.hostId === room.viewerId
        ? '<button class="utility primary" type="button" data-room-command="rematch">组织下一局</button>'
        : '<p class="muted">等待房主组织下一局。</p>' : '<button class="utility primary" type="button" data-modal="reset">开始新航程</button>'}`;
  }
  if (view === 'online') {
    return `<h2 id="modal-title">联机大厅</h2><p>房间 ${room.code} · ${room.members.length}/5 人</p>
      <div class="modal-buttons"><button class="utility primary" type="button" data-copy>复制邀请链接</button><a class="utility" href="/">返回首页</a></div>
      <p class="muted">房间进度会保存，可使用原浏览器和邀请链接重回座位。</p>`;
  }
  return `<h2 id="modal-title">多人联机</h2>
    <div class="lobby-tabs">
      <button class="utility ${tab === 'create' ? 'shown' : ''}" type="button" data-tab="create">创建房间</button>
      <button class="utility ${tab === 'join' ? 'shown' : ''}" type="button" data-tab="join">加入房间</button>
    </div>
    <form id="room-form" data-mode="${tab}">${tab === 'join' ? field('code', '房间码', `maxlength="6" autocapitalize="characters" placeholder="六位房间码" value="${escape(code)}"`) : ''}
        ${field('name', '昵称', 'maxlength="16" autocomplete="nickname" placeholder="输入你的船长昵称"')}
        <p class="form-error" role="alert"></p><button class="utility primary" type="submit">${tab === 'join' ? '加入房间' : '创建房间'}</button></form>`;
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
  if (kind === 'court' || kind === 'mission') highlight(modal,suggestions(gameNow()));
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  if (kind === 'help') {
    modal.querySelector('[data-chapter]')?.focus({ preventScroll: true });
  }
  const miniature = modal.querySelector('[data-model-role]');
  if (miniature) loadTable().then(({mountMiniature}) => {
    if (modal.open && miniature.isConnected) {
      closeMiniature = mountMiniature(miniature, Number(miniature.dataset.modelRole));
    }
  }).catch(() => {});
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
    if (!before) openedLetters.clear();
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

async function roomCommand(command, action, id) {
  if (mutation) return;
  const session = sessionCounter;
  mutation = true;
  try {
    const updated = await api(command, {
      code: room.code, credential: token, body: command === 'start' ? { mode: preferredMode } : { revision:room.revision, action, id }
    });
    if (session !== sessionCounter) return;
    if ((command === 'rematch' || command === 'assist-ai') && modal.open) modal.close();
    const {bearer} = updated;
    delete updated.bearer;
    if (action && action.type !== 'resupply' && action.type !== 'explore') portOpen = false;
    mutation = false;
    updateRoom(updated);
    if (bearer) {
      aiConfig = bearer;
      openModal('ai');
    }
  } catch (error) {
    if (session === sessionCounter) showError(error.message);
  } finally {
    mutation = false;
    if (session === sessionCounter) void poll();
  }
}

async function selectMission(mission) {
  const ship = active(gameNow());
  if (!ship.missionChoices?.includes(mission)) return;
  await act({ type:'choose-mission', mission });
  const game = gameNow();
  if (!game || active(game).id !== ship.id || active(game).mission !== mission) return;
  if (modal.open && showing === 'mission') modal.close();
  selected = DEPARTURE_PORT;
  portOpen = !hasChampaRoute(game);
  render();
}

async function perform(type, to, variant, good, destination) {
  const game = gameNow();
  if (!game || mutation) return;
  const isReply = EXCHANGE_REPLIES.includes(type);
  if (!isReply && !ourTurn(game)) return;
  if (isReply && view === 'online' && !network) return;
  if (isReply && view === 'solo' && (type === 'cancel-offer' ? game.offer?.from : game.offer?.to) !== '0') return;
  const action = { type, ...(type === 'sail' ? { port: destination || selected } : type === 'sell' ? { good: good || selectedSale } : {}) };
  if (variant) action.variant = variant;
  if (variant === 'lighten') action.good = good;
  if (type === 'repair') action.to = to;
  if (type === 'report') action.good = good || modal.querySelector('[name=tribute]:checked')?.value;
  if (type === 'report' || type === 'relief') modal.close();
  return act(action);
}

function showError(message) {
  const error = modal.open && modal.querySelector('.form-error');
  if (error) error.textContent = message;
  else notice(message);
}

function computerDue() {
  return view === 'solo' && !local.result && decisionSeat(local) !== '0';
}

function scheduleComputer() {
  clearTimeout(botTimer);
  if (!computerDue() || document.hidden || (modal.open && showing !== 'trade')) return;
  const expected = local;
  botTimer = setTimeout(() => {
    if (expected !== local || !computerDue() || document.hidden || (modal.open && showing !== 'trade')) return;
    if (table?.inMotion()) return scheduleComputer();
    void act(computerAction(local));
  }, table?.inMotion() ? 320 : 1050);
}

function fastForward() {
  if (!computerDue()) return;
  clearTimeout(botTimer);
  const before = local;
  while (computerDue()) local = applyAction(local,decisionSeat(local),computerAction(local));
  table?.reset();
  renderLocations = {};
  selected = active(local).port;
  selectedSale = '';
  portOpen = false;
  portTab = 'market';
  clearActionNotice();
  collectNews(before,local,'0');
  render();
  if (local.offer?.to === '0' && !modal.open) openModal('trade');
  announceTurn(before,local);
}

async function act(action) {
  const type = action.type;
  const game = gameNow();
  if (view === 'online') return roomCommand('action', action);
  try {
    const before = active(local);
    const responding = EXCHANGE_REPLIES.includes(type) && type !== 'cancel-offer';
    local = applyAction(local, responding ? game.offer?.to : before.id, action);
    collectNews(game, local, view === 'solo' ? '0' : null);
    const after = active(local);
    if (type !== 'resupply' && type !== 'explore') portOpen = false;
    if (after.id !== before.id || after.port !== before.port) {
      selectedSale = '';
      selected = after.port;
      portOpen = false;
      portTab = 'market';
    }
    render();
    if (view === 'solo' && local.offer?.to === '0' && !modal.open) openModal('trade');
    if (!isTutorial(local)) showActionCost(game, local);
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
  if (button.dataset.idea !== undefined) {
    const form = button.form;
    const idea = tradeIdeas(gameNow())[Number(button.dataset.idea)];
    if (!idea || !ourTurn(gameNow())) return;
    const {to,give,take} = idea.action;
    form.reset();
    form.elements.to.value = to;
    form.elements.to.dispatchEvent(new Event('change',{bubbles:true}));
    form.elements['give-gold'].value = give.gold;
    form.elements['take-supplies'].value = take.supplies || 0;
    form.elements['take-good'].value = take.good || '';
    form.elements['take-good'].dispatchEvent(new Event('change',{bubbles:true}));
    updateTradePrice(form);
    form.querySelector('[type=submit]').focus();
  } else if (button.hasAttribute('data-fast')) {
    fastForward();
  } else if (button.hasAttribute('data-tutorial')) {
    startLocal(2,true,'tutorial');
  } else if (button.hasAttribute('data-hints')) {
    const {mode} = gameNow();
    hints[mode] = !hints[mode];
    try { localStorage.setItem('yongle:hints:' + mode, hints[mode] ? 'on' : 'off'); } catch {}
    render();
    openModal('menu');
  } else if (button.hasAttribute('data-teaching')) {
    teaching = !teaching;
    try { localStorage.setItem('yongle:teaching', teaching ? 'on' : 'off'); } catch {}
    if (!teaching) {
      preview = preview.filter(item => !item.tutorial);
      news = news.filter(item => !item.tutorial);
    }
    render();
    openModal('menu');
  } else if (button.dataset.newsOpen) {
    openModal(button.dataset.newsOpen);
  } else if (button.dataset.chapter !== undefined) {
    const rules = modal.querySelector('.rules');
    for (const tab of modal.querySelectorAll('[data-chapter]')) tab.setAttribute('aria-pressed', tab === button);
    for (const page of rules.children) page.hidden = page.id !== button.getAttribute('aria-controls');
    rules.scrollTop = 0;
  } else if (button.dataset.round !== undefined) {
    showLogRound(gameNow(), Number(button.dataset.round));
  } else if (button.dataset.choose) {
    const game = gameNow();
    if (ourTurn(game) && !mutation) void selectMission(button.dataset.choose);
  } else if (button.dataset.letter) {
    openModal('mission', button.dataset.letter);
    modal.querySelector('.private-letter .utility').focus({ preventScroll: true });
  } else if (button.dataset.sale !== undefined) {
    selectedSale = button.dataset.item;
    saleSlot = Number(button.dataset.sale);
    render();
  } else if (port) {
    if (isTutorial(gameNow())) {
      const route = describe(gameNow(),{type:'sail',port});
      notice(PORTS[port].name + ' · ' + (port === active(gameNow()).port ? '当前所在港口' : route.reason || route.detail));
      return;
    }
    if (port !== selected) portTab = 'market';
    selected = port;
    portOpen = true;
    render();
  } else if (button.hasAttribute('data-depart')) {
    if (button.dataset.depart) {
      selected = button.dataset.depart;
      void perform('sail');
    } else {
      selected = DEPARTURE_PORT;
      portOpen = true;
      render();
    }
  } else if (button.dataset.jumpPort) {
    selected = button.dataset.jumpPort;
    portTab = button.hasAttribute('data-market') ? 'market' : 'envoy';
    portOpen = true;
    modal.close();
    render();
  } else if (button.hasAttribute('data-port-toggle')) {
    if (!portOpen) selected = active(gameNow()).port;
    portOpen = !portOpen;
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
    void perform(action, button.dataset.to, button.dataset.variant, button.dataset.good, button.dataset.destination);
  } else if (kind) {
    if (kind === 'lobby') {
      const previousCode = view === 'home' ? routeCode : '';
      openModal('lobby', previousCode ? 'join' : 'create', previousCode);
    } else openModal(kind);
  } else if (tab) {
    openModal('lobby', tab, routeCode);
  } else if (button.dataset.copyAi) {
    const config = {mcpServers:{yongle:{url:location.origin+'/mcp',headers:{Authorization:'Bearer '+aiConfig}}}};
    const value = button.dataset.copyAi === 'json' ? JSON.stringify(config,null,2) : aiConfig;
    const copied = () => { button.textContent = '已复制'; };
    const manual = () => {
      const field = modal.querySelector('[data-ai-secret]');
      if (!field) return;
      field.type = 'text';
      field.value = value;
      field.select();
      button.textContent = '请手动复制';
    };
    if (navigator.clipboard) navigator.clipboard.writeText(value).then(copied,manual);
    else manual();
  } else if (button.dataset.removeAi) {
    void roomCommand('remove-ai',undefined,button.dataset.removeAi);
  } else if (command) {
    void roomCommand(command);
  } else if (button.hasAttribute('data-close')) {
    modal.close();
  } else if (button.hasAttribute('data-copy')) {
    void copyInvite();
  }
}

screen.addEventListener('change', event => {
  if (event.target.matches('.waiting .mode-picker input')) rememberMode(event.target.value);
});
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
  scheduleComputer();
  showPreview();
});
modal.addEventListener('close', () => {
  if (modal.open) return;
  if (showing === 'mission' || showing === 'ai') modalContent.replaceChildren();
  aiConfig = '';
  closeMiniature?.();
  closeMiniature = undefined;
  showing = '';
  scheduleComputer();
  revealTurn();
  showPreview();
});
function tradeBundle(data,key) {
  return {
    gold: Number(data.get(key + '-gold')), supplies: Number(data.get(key + '-supplies')),
    good: data.get(key + '-good'), amount: Number(data.get(key + '-amount')), promise: data.get(key + '-promise')
  };
}
function updateTradePrice(form) {
  if (!form || form.id !== 'trade-form' || gameNow().version < 10) return;
  const data = new FormData(form);
  const cost = exchangeCost(gameNow(),{give:tradeBundle(data,'give'),take:tradeBundle(data,'take')});
  form.querySelector('[data-trade-price]').textContent = cost ? '单向赠送或仅承诺，成交花 1 点。' : '双方互换，成交不耗行动点。';
}
modal.addEventListener('input',event=>updateTradePrice(event.target.form));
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
  updateTradePrice(event.target.form);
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
    if (mutation || !ourTurn(gameNow())) return;
    form.querySelector('.form-error').textContent = '';
    await act({ type: 'offer', to: data.get('to'), give: tradeBundle(data,'give'), take: tradeBundle(data,'take') });
    if (gameNow().offer && modal.open) openModal('trade');
    return;
  }
  if (form.id === 'setup-form') {
    rememberMode(data.get('mode'));
    startLocal(Number(data.get('count')),form.dataset.solo === 'true',preferredMode);
    return;
  }
  const button = form.querySelector('[type="submit"]');
  if (button.disabled) return;
  const errorLine = form.querySelector('.form-error');
  const label = button.textContent;
  button.disabled = true;
  button.textContent = form.dataset.mode === 'join' ? '加入中…' : '创建中…';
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
    button.textContent = label;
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
      if (view === 'home') enterRoom(existing, saved);
    } catch (error) {
      openModal('lobby', 'join', code);
      notice(error.message);
    }
  } else {
    openModal('lobby', 'join', code);
  }
}
