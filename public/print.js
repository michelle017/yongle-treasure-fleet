import { INVITATION_REGIONS, INVITATION_ROUNDS, invitationValue, MISSIONS, MISSION_POINTS } from './campaign.js';
import { LEADERS, ROLE_RULES, award, returnsGold, startingGold, startingSupplies } from './leaders.js';
import { EVENTS, GOODS, PORTS, ROLES, DEPARTURE_PORT } from './game.js';
import { EDICTS, HISTORY, TRIBUTES, VOYAGES } from './court.js';
import { paintIcons } from './art.js';
import { percent, sites, tracks } from './sea-chart.js';

const kit = document.querySelector('#kit');
const harborEntries = Object.keys(sites).filter(id => id !== DEPARTURE_PORT).map(id=>[id,PORTS[id]]);
const harborList = harborEntries.map(([, port]) => port.name);
const symbol = (id) => `<span data-icon="${id}" aria-hidden="true"></span>`;
const page = (number, name, info, content) => `<section class="page" data-page="${number}">
  <header><p><strong>七海风云</strong><span>${name}</span></p><p>${info}<b>${String(number).padStart(2, '0')}</b></p></header>
  ${content}
</section>`;
const product = name => `<img class="product-art" src="/assets/${name}.webp" alt="">`;
const littleShip = role => product('junk-' + role);
const card = (type, top, image, title, text) => `<article class="cut card ${type}"><div class="card-inner">
  <div class="medal"><span class="card-top">${top}</span>${image}</div>
  <h3 class="plaque">${title}</h3><div class="card-text">${text}</div>
</div></article>`;

const roles = ROLES.map((role, i) => card('role role-' + i, role.vessel, product('role-' + i) + littleShip(i), role.name,
  `<div class="initial">${symbol('coin')}${startingGold(i)} 金币 ${symbol('supply')}${startingSupplies(i)} 补给</div><p>${ROLE_RULES[i]}。</p>`));
const references = [
  ['flag', '当轮顺序', '公开季风与事件。每轮先手顺移一席。每人有 3 行动点，可提前结束。全员行动结束后清空市场和本轮接待格。'],
  ['seal', '共同使命', '2 枚御印。2–5 人需缔约 4/5/5/6 港，含古里或更西一港。至少半数复命，过半返航。'],
  ['star', '个人得分', '声望 + 金币每 3 枚计 1 分（最多 6）+ 至少 3 条线索加 4 分。密封使命达成并返航 +6。请粮扣 2 分。仅返航者争胜。']
].map(([icon, title, text]) => card('reference', '速查卡', symbol(icon), title, `<p>${text}</p>`));

const eventRenders = ['junk-0', 'junk-1', 'wind', 'sell', 'resupply', 'diplomacy'];
const eventCards = EVENTS.map((event, i) => card('event event-' + i, '季风事件',
  eventRenders[i]==='wind' ? symbol('wind') : product(eventRenders[i]), event.name, `<p>${event.text}</p>`));
const portCards = harborEntries.map(([id, port]) => card('harbor ' + id, '海外港口', product(id), port.name,
  `<dl><div><dt>特产</dt><dd>${GOODS[port.good]} · ${port.buy} 金</dd></div>
  <div><dt>收购</dt><dd>${GOODS[port.gift]} · ${port.sell} 金</dd></div>
  <div><dt>外交</dt><dd>${GOODS[port.gift]} ×1 · ${award(id,port.fame)} 声望</dd></div></dl>
  <small>永乐纪事 · ${VOYAGES[id]}</small>`)).join('');

const roundTrack = `<div class="printed-track">
  <div><strong>航程</strong>${Array.from({length:8}, (_, i) => `<span>${i+1}</span>`).join('')}</div>
  <div>${symbol('wind')}<strong>1–4 轮向西　5–8 轮向东</strong></div>
  <div class="key"><i></i>单向首航<i></i>双向航线</div>
</div>`;
const printMap = `<div class="printed-map">
  <img src="/assets/sea-chart.webp" alt="刘家港至东非航海图">
  <canvas width="3548" height="1774" id="atlas" aria-hidden="true"></canvas>
  ${Object.entries(sites).map(([id,site]) => {
    const {x,y}=percent(site.town);
    return `<div class="printed-port ${id}" style="left:${x}%;top:${y}%">
      ${product(id)}<b class="plaque">${PORTS[id].name}</b></div>`;
  }).join('')}
  <div class="ocean-name">印度洋</div>
  <div class="departure-note">大明太仓 · 刘家港启航<br>首次驶抵马六甲免费</div>
</div>`;

const standees = ROLES.map((role, i) => `<div class="cut standee role-${i}">
  <div class="base">底座</div><div class="ship-half reverse">${littleShip(i)}<b>${role.name}</b></div>
  <div class="ship-half">${littleShip(i)}<b>${role.name}</b></div><div class="base">底座</div>
</div>`).join('');
const crewPieces = ROLES.map((role,i) => {
  const face = `<div class="figure-face">${product('role-'+i)}<strong>${role.name}</strong></div>`;
  return `<div class="cut figure-piece role-${i}"><div class="base">底座</div>${face}${face}<div class="base">底座</div></div>`;
}).join('');
const fleetGuide = ROLES.map((role,i) => `<article class="role-${i}">
  <div>${product('role-'+i)}${littleShip(i)}</div>
  <h3 class="plaque">${role.name} · ${role.vessel}</h3>
</article>`).join('');

const counters = [
  ['flag', '行动点'], ['flag', '行动点'], ['flag', '行动点'], ['compass', '轮次'], ['wind', '季风'],
  ['seal', '御印'], ['seal', '御印'], ['seal', '御印'], ['hammer', '官厂'], ['anchor', '返航'], ['port','港口']
].map(([id, label]) => `<div class="cut chit ${id}">${symbol(id)}<b>${label}</b></div>`).join('');
const shipMarks = ['指', '贸', '通', '记', '匠'];
const flatShips = ROLES.map((role, i) => `<div class="cut flat-ship role-${i}" aria-label="${role.name}">${littleShip(i)}
  <b>${shipMarks[i]}</b></div>`).join('');
const fleetSheets = ROLES.map((role, i) => `<article class="cut fleet-sheet role-${i}">
  <div class="fleet-title">${littleShip(i)}<strong>${role.name}</strong><span>□ 已请粮　□ 已复命　船长 __________</span></div>
  <div class="fleet-values"><span>金币 ${startingGold(i)} → _____</span><span>补给 ${startingSupplies(i)} → _____ / 8</span><span>声望 0 → _____</span><span>建设 _____ / 2</span></div>
  <div class="fleet-goods"><strong>货舱 · 起始丝绸 ×2 · 上限 4</strong><div>${Object.values(GOODS).map((good) => `<span>${good} ___</span>`).join('')}</div></div>
  <div class="fleet-harbors"><strong>各港记号</strong><div><b>港口</b>${harborList.map((name) => `<b>${name}</b>`).join('')}<span>外交</span>${harborList.map(() => '<span>□</span>').join('')}<span>线索</span>${harborList.map(() => '<span>□</span>').join('')}<span>售货</span>${harborList.map(() => '<span>□</span>').join('')}</div></div>
</article>`).join('');
const scoreSheet = `<article class="cut score-sheet">
  <h3>返航计分表　<small>共同使命成功后，仅在马六甲的船队参与排名</small></h3>
  <table><thead><tr><th>船队</th><th>声望</th><th>金币分</th><th>线索分</th><th>使命分</th><th>请粮</th><th>总分</th><th>独家港数</th></tr></thead>
    <tbody>${ROLES.map((role,i)=>`<tr class="role-${i}"><th>${role.name}</th>${'<td></td>'.repeat(7)}</tr>`).join('')}</tbody>
  </table>
  <p>每 3 金币计 1 分，最多 6 分。线索满 3 条加 4 分，使命达成加 ${MISSION_POINTS} 分，请粮扣 2 分。同分比独家港数。</p>
</article>`;
const market = `<table class="market-table"><thead><tr><th>同轮售出件数</th>${Object.values(GOODS).map((good) => `<th>${good}</th>`).join('')}</tr></thead>
  <tbody>${harborEntries.map(([, port]) => `<tr><th>${port.name}</th>${Object.keys(GOODS).map((good) => `<td${port.good === good ? ' class="blocked">—' : '>'}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const publicTrack = `<div class="public-track">${[['seal','朝廷御印', '2 枚'], ['port','缔约港口','4 / 5 / 5 / 6'], ['hammer','首诏官厂','人数'], ['anchor','返航船队','超过半数']].map(([id, title, goal]) => `<article>${symbol(id)}<strong>${title}</strong><span>目标 ${goal}</span><i></i></article>`).join('')}</div>`;

const setup = `<div class="rule-set">
  <article><h3>开局</h3><p>将棋盘、共同记录板和港口卡摆在中央，沿桌面确定入席顺序。洗混五张角色卡，每人抽一张，领取相应船棋与记录板。将参赛船棋放入第 14 页刘家港船位。每船首次行动须沿朱红航线直达马六甲，不耗行动点、补给和角色特技。开局有 8 金币（贸易官 9 枚）、5 补给（都指挥使 6 份）、2 丝绸、0 声望。裁下标记，备铅笔与橡皮。裁下第 12 页牌张，分开放置邀约牌与使命牌。洗混六张使命牌，每船秘密抽一张。</p></article>
  <article><h3>回合与季风</h3><p>全局 8 轮，按第 13 页摆邀约、交易区。首轮第一席先手，此后每轮先手顺移一席，按座次行动。首轮为风平浪静；后续每轮把六张事件牌混匀后随机抽一张，结算并放回。轮到时领 3 个行动标记，用完或提前结束便移交给下一位。全员结束后清空市场售出记录和本轮接待格，再进入下一轮。</p></article>
  <article><h3>共同胜负</h3><p>第 8 轮末批复后，须获得至少 2 枚御印。2、3、4、5 人各需缔约 4、5、5、6 个不同港口，含古里、忽鲁谟斯、亚丁、木骨都束之一。至少半数复命，且过半在马六甲。缺一即败。</p></article>
  <article><h3>个人排名</h3><p>成功返航的玩家参与争胜。总分为声望、每 3 金币 1 分（最多 6 分），以及收集至少 3 条线索奖励的 4 分。请过官粮扣 2 分。达成密封使命并返航加 6 分。最高分获胜，同分比仅本船缔约的港口数，仍平则共享胜利。</p></article>
</div>`;
const actions = [
  ['sail', '航行', '每船从刘家港免费直达马六甲。此后沿一条航线移动，按第 14 页判断方向。顺风耗 1 补给，逆风耗 2。角色和事件可修正，最低 0。'],
  ['crate', '买入', '每次买入 1 件港口特产，支付港口卡标价。货舱上限 4 件。'],
  ['coin', '出售', '每次交付 1 件非本地特产，勾选售货。优先收购品见港口卡，其他货物基础价 3 金币。每售出一件，同港同货当轮基础价减 1，最低 1。减价后加成。首次在第三个不同外港售货另得 1 金币。'],
  ['supply', '补给', '支付 1 金币补 3 份补给，最多持有 8。丰收多 1 份。友港多补 1 份。官厂累计 2 次后马六甲也多补 1 份，与友港加成不叠加。'],
  ['seal', '外交', '每位玩家每港一次。按第 11 页首领卡献礼或免礼，按第 13 页查邀约与减分。勾选个人外交、公共友港和本轮接待格。通事首次多 1 声望，亚丁和忽鲁谟斯均回赠 1 金币。'],
  ['book', '探索', '每位玩家每港一次。得 1 条线索和 1 声望，记事官首次探索得 2 声望。勾选线索格。'],
  ['hammer', '建设', '仅能在马六甲进行。支付 2 金币（船匠 1 枚），得 2 声望和 1 建设贡献，每人最多 2 次。'],
  ['seal', '复命', '第 6–8 轮在马六甲按第三诏复命，每船一次，立即得 4 声望并勾选。至少半数船队各自完成才获本诏御印。']
];
const rules = `<div class="action-rules">${actions.map(([id, name, description]) => `<div>${symbol(id)}<strong>${name}</strong><p>${description}</p></div>`).join('')}</div>`;
const actionArt = ['junk-0', 'buy', 'sell', 'resupply', 'diplomacy', 'explore', 'build', 'diplomacy'];
const actionCards = actions.map(([id, title, description], index) => card('action-reference', id === 'sail' ? '首航免费 · 此后 1 行动点' : '行动 · 1 行动点',
  product(actionArt[index]), title, `<p>${description}</p>`));

const branches = ['开局颁诏', '首诏已成', '首诏未成', '第二诏已成', '仅首诏已成', '前两诏皆未成'];
const props = ['melaka', 'diplomacy', 'explore', 'buy', 'explore', 'junk-4'];
function edictTask(edict) {
  if (edict.stage !== 3) return edict.task;
  const chart = edict.map ? '本船须已探索至少两个外港。' : '';
  const gift = edict.goods ? `交出以下方物之一：${TRIBUTES.map(id=>GOODS[id]).join('、')}。` : '保留线索。';
  return `${chart}在马六甲复命，${gift}`;
}
const decrees = Object.values(EDICTS).map((e,i) => card('edict', `第 ${e.rounds} 轮 · ${branches[i]}`,
  product(props[i]),e.name,`<p>${edictTask(e)}</p>
  <p><strong>${e.stage===3 ? '至少半数船队复命 · 每船 +4 声望' : e.reward}</strong></p>`));
const courtCards = [
  card('edict', '朝廷 · 非玩家角色', product('emperor'), '明成祖朱棣',
    '<p>第 2、5、8 轮末批复。达成得御印 1 枚，将功补过得 2 枚。失期无赏，按牌顶条件选取下一诏。</p>'),
  ...decrees,
  card('reference', '每船每局一次 · 0 行动点',product('resupply'),'请调官粮',
    '<p>轮到自己且补给剩 0 或 1 时可请粮。立即获得 3 补给，个人总分扣 2 分。勾选船队板上的已请粮格。</p>')
].join('');

const leaders = Object.entries(LEADERS).map(([id, l]) => {
  const p = PORTS[id];
  return card('ruler',p.name + ' · ' + l.title,product('leader-' + id),l.name,
    `<p>献${GOODS[p.gift]} · ${award(id,p.fame)} 声望</p><p><strong>${l.offer} · ${award(id,p.fame,true)} 声望</strong></p><p>${l.need}即可免礼</p>${returnsGold(id) ? '<strong>两种方式均回赠 1 金币</strong>' : ''}`);
}).join('');

const publicRelations = `<table class="paper-relations">
  <caption>公共港口关系</caption>
  <thead><tr><th scope="col">港口</th>${harborList.map(name => `<th scope="col">${name}</th>`).join('')}</tr></thead>
  <tbody>
    <tr><th scope="row">友港 · 保留到终局</th>${harborList.map(() => '<td></td>').join('')}</tr>
    <tr><th scope="row">本轮已接待 · 每轮擦除</th>${harborList.map(() => '<td></td>').join('')}</tr>
  </tbody></table>`;

const regionNames = ['海峡', '印度洋', '西部'];
const invitationSlots = INVITATION_REGIONS.map((_, index) => `<div class="invitation-slot">
  <strong>${regionNames[index]}</strong><div class="tile-well">放邀约牌</div><span>□ 已领</span>
</div>`).join('');
const invitationTiles = INVITATION_REGIONS.map((ports, index) => `<div class="invitation-pool">
  <span>${regionNames[index]}</span>${ports.map(port => `<article class="cut invitation-tile">
    <small>${regionNames[index]} · 邀约</small><strong>${PORTS[port].name}</strong><b>+ ${invitationValue(port)} 声望</b>
  </article>`).join('')}
</div>`).join('');

const tradeSide = title => `<section class="trade-side">
  <h4>${title} __________</h4>
  <p>金币 ____　补给 ____</p>
  <p>商品 ________　件数 ____</p>
  <p>承诺缔约港 ______________</p>
</section>`;
const tabletop = `<div class="tabletop">
  <section class="paper-invitations">
    <h3>公开邀约</h3>
    <ol>
      <li>第 ${INVITATION_ROUNDS.join('、')} 轮开始前，每区背面朝上混匀，抽一张放入对应槽。第 3、5 轮先把上阶段的牌留在槽里，抽完新牌再换下旧牌。</li>
      <li>本阶段首船缔约时，领牌面声望，在槽旁勾选「已领」。保持该牌在槽里，换阶段时才擦掉勾。第 5 轮的牌用到终局。</li>
    </ol>
    <div class="invitation-slots">${invitationSlots}</div>
    <h4>缔约时查三处</h4>
    <ol class="paper-pact-flow">
      <li><strong>第 11 页首领卡</strong>　献礼和免礼只选一种。邀约尚未领取时，本船探索过该港也可免礼。</li>
      <li><strong>第 7 页关系表</strong>　本轮该港已接待，减 1 基础声望。本船第四次起缔约，再减 1。基础最低 0，再算角色、事件和邀约。</li>
      <li><strong>记分后勾选</strong>　船队板记个人外交，第 7 页勾友港及本轮已接待。每轮只擦接待格。友港补给多 1 份。</li>
    </ol>
  </section>
  <section class="paper-trade">
    <h3>同港交换</h3>
    <p>离开刘家港后，轮到自己时可向同港一船报价一次，等待答复时暂停本回合。新行动者擦报价区。对方接受或拒绝，发起方可撤回。拒绝或撤回时保留「已提议」勾。</p>
    <div class="trade-offer">
      <p>□ 本回合已提议　　□ 接受　□ 拒绝　□ 撤回</p>
      <div class="printed-trade-sides">${tradeSide('发起方给出')}${tradeSide('对方给出')}</div>
      <p>未填表示不给出。双方确认现有物资和交换后上限，再同步改船队板。发起方只在成交时交回一枚行动点。可单向赠送。</p>
    </div>
    <h4>已成交的外交承诺</h4>
    <p>承诺只能选本船未缔约的港，由船长自行履行。签约后勾选。写满可续纸。</p>
    <table class="promise-log"><thead><tr><th>承诺方</th><th>答应谁</th><th>缔约港</th><th>已履行</th></tr></thead>
      <tbody>${Array.from({length:6}, () => '<tr><td></td><td></td><td></td><td>□</td></tr>').join('')}</tbody></table>
  </section>
</div>`;

const docks = `<section class="dock-board cut">
  <div class="dock-grid">${Object.keys(sites).map(id => `<article class="berth ${id}">
    <div>${product(id)}<strong>${PORTS[id].name}</strong></div>
    <div class="moorings">${shipMarks.map((mark,i)=>`<span class="role-${i}">${mark}</span>`).join('')}</div>
  </article>`).join('')}</div>
  <p>沿第 1 页航线移动同色船棋。向西依次为占城、马六甲、苏门答腊、锡兰、古里。古里至亚丁或忽鲁谟斯、亚丁至忽鲁谟斯或木骨都束也算向西。</p>
</section>`;

const supplyTracks = `<section class="supplies">
  ${ROLES.map((role,i)=>`<div class="cut supply-track role-${i}"><strong>${role.name}<small>开局 ${startingSupplies(i)} 份</small></strong>
    ${Array.from({length:9},(_,n)=>`<span>${n}</span>`).join('')}</div>`).join('')}
  <div class="rations"><b>粮袋标记<br>每船一枚</b>${ROLES.map((_,i)=>`<div class="cut ration role-${i}">${product('resupply')}</div>`).join('')}</div>
</section><p class="board-note">用粮袋标记剩余补给，最高 8 份。也可直接在第 6 页填写数量。船位上的单字对应角色名。</p>`;

kit.innerHTML = [
  page(1, '航海棋盘', 'A4 横向 · 按实际大小打印', printMap + roundTrack + `<p class="board-note">${HISTORY}从刘家港出发，按第 14 页记录船位。</p>`),
  page(2, '角色卡与速查卡', '沿外框裁切', `<div class="card-grid">${[...roles, ...references].join('')}</div>`),
  page(3, '季风事件卡', '六张 · 同一纸面单面打印', `<div class="card-grid">${eventCards.join('')}${card('reference', '事件提示', symbol('wind'), '抽牌', '<p>第 1 轮使用风平浪静。第 2–8 轮从六张牌中随机抽 1 张，当轮结束后放回。</p>')}${card('reference', '事件提示', symbol('compass'), '航向', '<p>第 1–4 轮向西顺风，第 5–8 轮向东顺风。全员结束后再移动轮次标记。</p>')}</div>`),
  page(4, '港口卡', '探索后读出永乐纪事 · 特产不可在原港出售', `<div class="card-grid">${portCards}</div>`),
  page(5, '宝船棋与标记', '沿实线裁切 · 沿虚线折叠', `<p class="assembly">把同色船面沿中线背对背折叠，底座向外翻开，立在个人船队板旁。第 14 页用平面船棋。轮到谁，谁领取 3 枚行动点。</p><div class="standee-row">${standees}</div><div class="counter-row">${counters}</div>
    <div class="flat-row"><span>平面船棋<br>放入第 14 页船位</span>${flatShips}</div><div class="calibration">打印校准 · 两端间距 50 mm</div>`),
  page(6, '船队记录板与计分表', '每人一块 · 初始资源已含角色加成', `<div class="fleets">${fleetSheets}${scoreSheet}</div>`),
  page(7, '市场与港口关系', '每轮擦除市场与接待 · 友港保留', `<p class="assembly">每次售出在港口和商品交叉格加一笔。每次外交勾选公共关系表对应港，个人印章仍记在船队板。</p>${market}${publicRelations}${publicTrack}`),
  page(8, '开局与规则', '2–5 人 · 八轮', setup + `<div class="court-note"><strong>永乐朝廷 · 第 10 页</strong>　将皇帝卡放在棋盘旁，开局翻出「立厂满剌加」。首次刘家港启航免费，其余航行和港口行动花 1 点。全队进度从开局累计，外港指马六甲之外的七个海外港口。到期由末位玩家按皇帝卡批复，记录御印，发放赏赐。第三诏要求 1/2/2/3 支船各自复命，声望在行动时发放。请粮见官粮卡。</div>` + rules + '<p class="board-note">港口纪事依据上海中国航海博物馆《郑和船队七次下西洋》改写。诏令任务、商品、数值和八轮顺序为游戏设计。</p>'),
  page(9, '行动与道具卡', '行动时选择相应卡牌 · 沿外框裁切', `<div class="card-grid">${actionCards.join('')}</div>`),
  page(10, '大明永乐 · 皇帝与诏令卡', '全队共享 · 每局依次选用三道诏令', `<div class="card-grid">${courtCards}</div>`),
  page(11, '列国首领', '每船每港一次 · 献礼或免礼均花 1 行动点 · 全队条件可由同伴完成', `<div class="card-grid">${leaders}</div>`),
  page(12, '密封使命与邀约牌', '沿实线裁切 · 使命牌同背混洗 · 终局公开', `<div class="card-grid mission-grid">
    ${Object.values(MISSIONS).map((m,i) => card('mission-card','密封使命',product(['buy','calicut','explore','ceylon','hormuz','mogadishu'][i]),m.name,`<p>${m.text}</p><p>达成且终局在马六甲 +${MISSION_POINTS} 分。</p>`)).join('')}
    <section class="invitation-cut-sheet"><h3>区域邀约牌</h3><div class="invite-stock">${invitationTiles}</div></section>
  </div>`),
  page(13, '桌面邀约与交换记录板', '整页保留 · 用铅笔勾写', tabletop),
  page(14, '停泊板与补给条', '上半页整块保留 · 下半页裁下五条补给条与五枚粮袋标记', docks + supplyTracks),
  page(15, '人物立棋与船型对照', '选印 · 沿外框裁切 · 中线对折后粘合 · 两端底座外翻',
    `<div class="fleet-guide">${fleetGuide}</div>
    <div class="figure-row">${crewPieces}</div>
    <p class="board-note">人物立棋放在个人船队板旁。按帆徽和角色字样选取第 5 页的平面船棋，在第 14 页记录船位。</p>`)
].join('');

paintIcons(kit);
const atlas = document.querySelector('#atlas');
const ctx = atlas.getContext('2d');
function bead(point, radius, color) {
  const {x,y}=percent(point);
  ctx.beginPath();
  ctx.arc(x*atlas.width/100,y*atlas.height/100,radius,0,2*Math.PI);
  ctx.fillStyle=color;
  ctx.fill();
  ctx.stroke();
}
ctx.lineWidth=2.5;
ctx.strokeStyle='#40240e';
for (const {from,curve} of tracks) {
  const departure=from===DEPARTURE_PORT;
  for (const p of curve.getSpacedPoints(Math.ceil(curve.getLength()/.29))) {
    bead(p,departure ? 10 : 8.5,departure ? '#ff5433' : '#fff3c6');
  }
}
for (const {socket} of Object.values(sites)) {
  bead(socket,28,'#ffdc89');
  bead(socket,17,'#693816');
}
const printButton = document.querySelector('#print-button');
printButton.disabled=true;
await Promise.all([...document.images].map(img=>img.decode()));
await document.fonts.ready;
printButton.disabled=false;
printButton.addEventListener('click', () => print());
