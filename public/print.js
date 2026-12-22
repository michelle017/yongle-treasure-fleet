import { DISPATCHES } from './dispatches.js';
import { DEMAND_DECKS, DEMAND_BONUS, INVITATION_REGIONS, invitationValue, LETTER_EVENT, LETTER_REWARD, MISSIONS, MISSION_POINTS, MISSION_GUIDES, STAGES } from './campaign.js';
import { LEADERS, ROLE_RULES, ROLE_TIPS, award, returnsGold, startingGold, startingSupplies } from './leaders.js';
import { CURRENT_VERSION, RECEIPT_GOALS, homewardRoute, EVENTS, GOODS, PORTS, ROLES, DEPARTURE_PORT } from './game.js';
import { EDICTS, HISTORY, TRIBUTES, VOYAGES } from './court.js';
import { paintIcons } from './art.js';
import { percent, sites, tracks } from './sea-chart.js';

const kit = document.querySelector('#kit');
const harborEntries = Object.keys(sites).filter(id => id !== DEPARTURE_PORT).map(id=>[id,PORTS[id]]);
const harborList = harborEntries.map(([, port]) => port.name);
const symbol = (id) => `<span data-icon="${id}" aria-hidden="true"></span>`;
const page = (number, name, info, content) => `<section class="page" data-page="${number}">
  <header><p><strong>永乐宝船</strong><span>${name}</span></p><p>${info}<b>${String(number).padStart(2, '0')}</b></p></header>
  ${content}
</section>`;
const product = name => `<img class="product-art" src="/assets/${name}.webp" alt="">`;
const littleShip = role => product('junk-' + role);
const shipMarks = ['指', '贸', '通', '记', '匠'];
const card = (type, top, image, title, text) => `<article class="cut card ${type}"><div class="card-inner">
  <div class="medal"><span class="card-top">${top}</span>${image}</div>
  <h3 class="plaque">${title}</h3><div class="card-text">${text}</div>
  ${type==='ruler' || type.startsWith('demand-card') ? `<div class="seal-docks">${shipMarks.map((mark,i)=>`<span class="role-${i}">${mark}</span>`).join('')}</div>` : ''}
</div></article>`;

const roles = ROLES.map((role, i) => card('role role-' + i, role.vessel, product('role-' + i) + littleShip(i), role.name,
  `<div class="initial">${symbol('coin')}${startingGold(i)} 金币 ${symbol('supply')}${startingSupplies(i)} 补给</div><p>${ROLE_RULES[i]}。</p>`));
const references = [
  ['flag', '当轮顺序', '八轮都从第一席开始，按座次各用 3 点。末席结束后，推入新印、翻扣转过的邀约，检查官厂与诏令。'],
  ['seal', '共同使命', '2 枚御印，缔约 4/5/5/6 港，含古里或更西。半数复命，过半返航。标准另需商票 2/3/5/6 张。'],
  ['star', '个人得分', '声望照计。3 金折 1 分，上限 8。线索 3 条 +4，5 条共 +7。三张商票 +3，建厂两次 +2。完成密函并返航 +6，请粮 −2。']
].map(([icon, title, text]) => card('reference', '速查卡', symbol(icon), title, `<p>${text}</p>`));

const eventRenders = ['junk-0', 'junk-1', 'wind', 'sell', 'resupply', 'diplomacy'];
const eventCards = EVENTS.map((event, i) => card('event event-' + i, '季风事件',
  eventRenders[i]==='wind' ? symbol('wind') : product(eventRenders[i]), event.name, i === LETTER_EVENT ?
    `<p>新手 · 本轮每次外交 +1 声望。</p><p>标准 · 第 2–6 轮首次翻到时，开临时邀约，只给应邀船 +${LETTER_REWARD} 声望。其余同新手。</p>` : `<p>${event.text}</p>`));
const distance = id => homewardRoute({version:8}, id).length - 1;
const standard = {version:CURRENT_VERSION, mode:'standard'};
const giftFame = id => `新手 ${award(id,PORTS[id].fame)} / 标准 ${award(id,PORTS[id].fame,false,standard)}`;
const portCards = harborEntries.map(([id, port]) => card('harbor ' + id, `返航 ${distance(id)} 段 · 含复命 ${distance(id) + 1} 点`, product(id), port.name,
  `<dl><div><dt>特产</dt><dd><canvas data-good="${port.good}"></canvas>${GOODS[port.good]} · ${port.buy} 金</dd></div>
  <div><dt>收购</dt><dd><canvas data-good="${port.gift}"></canvas>${GOODS[port.gift]} · ${port.sell} 金</dd></div>
  <div><dt>献礼</dt><dd>${GOODS[port.gift]} ×1 · ${giftFame(id)} 声望</dd></div></dl>
  <small>永乐纪事 · ${VOYAGES[id]}</small>`)).join('');

const roundTrack = `<div class="printed-track">
  <div class="print-phases">${STAGES.map(({name,start,end},i) => `<div class="phase-${i}"><strong>${name}</strong>${Array.from({length:end-start+1}, (_, n) => `<span>${start+n}</span>`).join('')}</div>`).join('')}</div>
  <div>${symbol('wind')}<strong>1–4 轮向西　5–8 轮向东</strong></div>
  <div class="key"><i></i>双向航线 · 每段 1 点 · 进出母港至少耗 1 补给</div>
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
  ['seal', '御印'], ['seal', '御印'], ['seal', '御印'], ['hammer', '官厂'], ['exchange', '报价'], ['flag','首席'], ['letter', '来信已用']
].map(([id, label]) => `<div class="cut chit ${id}">${symbol(id)}<b>${label}</b></div>`).join('');
const flatShips = ROLES.map((role, i) => `<div class="cut flat-ship role-${i}" aria-label="${role.name}">${littleShip(i)}
  <b>${shipMarks[i]}</b></div>`).join('');
const repeat = (n, html) => html.repeat(n);
const seal = i => `<b class="cut ship-seal role-${i}">${shipMarks[i]}</b>`;
const proof = (kind, label, title) => `<div class="cut proof ${kind}"><small>${label}</small><strong>${title}</strong></div>`;
const shipSets = ROLES.map((role,i) => `<article class="token-set role-${i}">
  <div class="token-line"><h3>${role.name}<small>外交印 ×8</small></h3>${repeat(8,seal(i))}
    ${repeat(2,proof('work','建设','官厂'))}${proof('work','已复命','+4 声望')}${proof('relief','已请粮','−2 分')}
    ${repeat(2,proof('delivery','交货',shipMarks[i]))}
  </div>
  <div class="token-line">${harborList.map(name=>proof('chart','线索',name)).join('')}
    ${harborEntries.filter(([id])=>id!=='melaka').map(([,p])=>proof('receipt','商票',p.name)).join('')}</div>
</article>`).join('');
const currency = (name,kind,icon) => `<section class="money ${kind}">
  ${[1,1,5,10,20].map(value=>repeat(12,`<div class="cut cash">${symbol(icon)}<strong>${value}</strong><small>${name}</small></div>`)).join('')}
</section>`;
const treasury = currency('金币','gold','coin') + currency('声望','fame','star');
const goodsTokens = Object.entries(GOODS).map(([id,name]) => `<div class="goods-row">
  ${repeat(5,[1,1,2].map(value=>`<div class="cut cargo-token"><canvas data-good="${id}"></canvas><b>${name} ×${value}</b></div>`).join(''))}
</div>`).join('');

const setup = `<div class="rule-set">
  <article><h3>开局</h3><p>摆好海图和八对港口、首领卡，随机选首席。每人抽角色，领船棋、第 6 页标记和第 19 页速查卡。按角色卡领金币、补给，另领丝绸 ×2，声望为 0。首航从刘家港去占城或马六甲，花 1 点和 1 补给。</p><p><b>新手</b>　混洗第 12、17 页的六封一星密函，每船发一封。收起求购、临时邀约和外交承诺，保留常规邀约和同港交换。</p><p><b>标准</b>　混洗全部 12 封，每船发两封，首航前私选一封，另一封暗弃。</p></article>
  <article><h3>回合与季风</h3><p>全局 8 轮，每轮从首席开始顺时针各行动一次。轮到时拿 3 枚行动点并将报价标记翻正，用完或提前结束即传给下家。第 1 轮风平浪静，之后每轮洗混六张事件卡随机抽一张，轮末放回。第 1、3、5 轮换邀约。<b>第 3 轮分工</b>　数一数有船印的首领卡，同港只算一次。商量谁去新港，谁去古里或更西。标准模式第 1、5 轮从第 18 页近海、远洋两叠各翻一张求购，换市时弃旧牌并收回交货标记。末席结束后按第 13 页处理新约、邀约与官厂，再查诏令并推进轮次。</p></article>
  <article><h3>共同胜负</h3><p>至少 2 枚御印，半数复命，过半返航。2 至 5 人须缔约 4/5/5/6 港，含古里或更西。<b>标准</b>　另须全队商票至少 2/3/5/6 张。同港不同船各算一张，票留手边。</p></article>
  <article><h3>个人排名</h3><p>共同胜利后，仅返航者争胜。声望照计，每 3 金币折 1 分（最多 8 分）。3 条线索加 4 分，5 条共加 7 分。三张商票加 3 分，建设两次加 2 分。请过官粮扣 2 分。达成密封使命并返航加 6 分。最高分获胜，同分依次比独家港（仅本船有印）、线索数、剩余金币原数，多者胜。仍同则并列。</p></article>
</div>`;
const actions = [
  ['sail', '航行', '每次只走一段相邻航线，航向见第 14 页。顺风耗 1 补给，逆风耗 2。角色和事件可修正。刘家港往返占城或马六甲至少耗 1 补给，其余航线最低 0。'],
  ['crate', '买入', '每次买入 1 件港口特产，支付港口卡标价。货舱上限 4 件。'],
  ['coin', '出售', '收购品按标价，其余外来货 3 金。同船同回合同港同货递减 1 金，最低 1 金。标准求购首次交货另加 2 金。外港首次售货拿商票，第 3 张多得 1 金。'],
  ['supply', '补给', '支付 1 金币补 3 份补给，最多持有 8。丰收多 1 份。轮初友港多补 1 份。官厂累计建 2 次后，从下轮起马六甲也多补 1 份，两者不叠加。'],
  ['seal', '外交', '每位玩家每港一次。按第 11 页首领卡献礼或免礼，按第 13 页查邀约与减分。将本船印放在首领卡下沿。通事首次多 2 金币，亚丁和忽鲁谟斯均回赠 1 金币。'],
  ['book', '探索', '每位玩家每港一次。得 1 条线索和 1 声望，记事官首次探索得 2 声望。拿取对应港名线索。'],
  ['hammer', '建设', '马六甲花 2 金（船匠 1 金）得 2 声望，放官厂，每人限 2 次。船匠每局可横置一厂，免费给外港同港补给 ≤1 的船补 2。援修他船另得 1 声望。'],
  ['seal', '复命', '第 6–8 轮在刘家港按第三诏复命，每船一次，得 4 声望并放复命标记。至少半数各自完成才获御印。售货或献礼前，留意最后一件复命方物。']
];
const rules = `<div class="action-rules">${actions.map(([id, name, description]) => `<div>${symbol(id)}<strong>${name}</strong><p>${description}</p></div>`).join('')}</div>`;
const actionArt = ['junk-0', 'buy', 'sell', 'resupply', 'diplomacy', 'explore', 'build', 'diplomacy'];
const actionCards = actions.map(([id, title, description], index) => card('action-reference', '行动 · 1 行动点',
  product(actionArt[index]), title, `<p>${description}</p>`));

const branches = ['开局颁诏', '首诏已成', '首诏未成', '第二诏已成', '仅首诏已成', '前两诏皆未成'];
const props = ['melaka', 'diplomacy', 'explore', 'buy', 'explore', 'junk-4'];
function edictTask(edict) {
  if (edict.stage !== 3) return edict.task;
  const chart = edict.map ? '本船须已探索至少两个外港。' : '';
  const gift = edict.goods ? `交出以下方物之一：${TRIBUTES.map(id=>GOODS[id]).join('、')}。` : '保留线索。';
  return `${chart}在刘家港复命，${gift}`;
}
const decrees = Object.values(EDICTS).map((e,i) => card('edict', `第 ${e.rounds} 轮 · ${branches[i]}`,
  product(props[i]),e.name,`<p>${edictTask(e)}</p>
  <p><strong>${e.stage===3 ? '至少半数船队复命 · 每船 +4 声望' : e.reward}</strong></p>`));
const courtCards = [
  card('edict', '朝廷 · 非玩家角色', product('emperor'), '明成祖朱棣',
    '<p>第 2、5、8 轮末批复。达成得御印 1 枚，将功补过得 2 枚。失期无赏。标准按牌顶选诏，新手固定立厂、通使、进呈。</p>'),
  ...decrees,
  card('reference', '每船每局一次 · 0 行动点',product('resupply'),'请调官粮',
    '<p>轮到自己且补给剩 0 或 1 时可请粮。立即获得 3 补给，个人总分扣 2 分。将已请粮标记放上角色卡。</p>')
].join('');

const leaders = Object.entries(LEADERS).map(([id, l]) => {
  const p = PORTS[id];
  return card('ruler',p.name + ' · ' + l.title,product('leader-' + id),l.name,
    `<p>献${GOODS[p.gift]} · ${giftFame(id)} 声望</p><p><strong>${l.offer} · ${award(id,p.fame,true)} 声望</strong></p><p>${l.sharedNeed || l.need}即可免礼</p>${returnsGold(id) ? '<strong>两种方式均回赠 1 金币</strong>' : ''}`);
}).join('');

const regionNames = ['海峡', '印度洋', '西部'];
const invitationTiles = INVITATION_REGIONS.map((ports, index) => `<div class="invitation-pool">
  <span>${regionNames[index]}</span>${ports.map(port => `<article class="cut invitation-tile">
    <small>${regionNames[index]} · 邀约</small><strong>${PORTS[port].name}</strong><b>+ ${invitationValue(port)} 声望</b>
  </article>`).join('')}
</div>`).join('');

// Put each vignette beside the matching existing component. No deck or counters.
const stories = [
  ['第 1–2 轮　·　放在马六甲旁','满剌加建厂','build','船队靠岸，先立仓廒，还是赶造船具？',
    '在马六甲建设时，照常付 2 金币，船匠付 1 金币。放一枚官厂，选一种奖赏。',
    '修造船具得 2 声望。若改建粮仓，得 1 声望和 2 补给，补给上限 8。两者都算一次建厂。',
    ['修造 · 2 声望','或','粮仓 · 1 声望和 2 补给']],
  ['第 5 轮起　·　放在远洋求购牌旁','商会换市','sell','商船送来新货单，回航之前还赶得上吗？',
    '照常换市。把这张提示压在新翻出的远洋求购牌下，露出下沿。以求购牌所示的港口和货物为准。',
    '每船首次在该港卖出指定货物，除原有 2 金币外再领 2 声望。照常放交货标记。近海求购只加 2 金币。',
    ['远洋首单 · 2 金币','再得','2 声望']],
  ['第 5 轮起　·　放在西部常规邀约旁','西洋诸国来朝','diplomacy','使节携国书候船，要为他们留出粮水吗？',
    '应最后一期西部常规邀约缔约时，照常领取缔约与邀约奖励。可以同时花 2 补给迎使同行，另得 2 声望。',
    '献礼和免礼都可选，同轮各船均可迎使。邀约收起时一同收起本卡。临时邀约不适用。',
    ['照常缔约','或','迎使 · 2 补给换 2 声望']],
  ['第 7–8 轮　·　放在事件牌旁','季风突变','treasure-ship','风浪压舷，保住货物，还是减载赶路？',
    '每船每回合第一次航行，先照常算航费和天气，再多交 1 补给。也可交回 1 件货，免交这额外的 1 补给。',
    '例如风平浪静时从苏门答腊回马六甲，交 2 补给，或交 1 补给和 1 件货。卸货不算售货。记得留下复命方物。',
    ['首航多交 1 补给','或','卸下 1 件货']]
];
const chapterCards = `<div class="tabletop chapters">${stories.map(([when,name,art,line,rule,note,options])=>`
  <article class="cut"><header>${product(art)}<div><small>${when}</small><h3>${name}</h3></div></header>
    <strong>${line}</strong><p>${rule}</p><p>${note}</p>
    <footer><span>${options[0]}</span><b>${options[1]}</b><span>${options[2]}</span></footer>
  </article>`).join('')}</div>`;

const royalCards = Object.values(DISPATCHES).map(c=>{
  const region = INVITATION_REGIONS.findIndex(ports=>ports.includes(c.port));
  const author = LEADERS[c.signer].name + (c.signer === c.port ? '' : '联署');
  return card('royal-card area-'+region, `第 ${[1,3,5][region]} 轮 · ${PORTS[c.port].name}国书`,
    product(c.port)+product('leader-'+c.signer),c.title,
    `<small>${author}</small><p>「${c.line}」</p>
     <strong>应邀 +${invitationValue(c.port)} 声望</strong><p>${c.text}</p>`);
});
const royalSheet = index => `<div class="card-grid">${royalCards.slice(index*8,index*8+8).join('')}</div>
  <p class="board-note">每期三港照常翻牌，仅将当期海域的那张换成同港随机国书。照常落印、侧放、轮末收牌。原邀约奖励已印在国书上，只领一次。联署也认牌顶港名。</p>`;

const directions = [
  ['01','缔约落印','leader-calicut','新印放牌外，轮末推入',
    '每船每港限一次。献礼或免礼后，把一枚本船印放在首领卡下沿外侧。轮末推入卡上对应的印位。印位上已有印才算友港，补给 +1。',
    '全队免礼只数已有印的首领卡。本船条件立即生效。新印当轮计入诏令。第三港本轮刚签，古里下轮才可凭三港免礼。'],
  ['02','同轮应邀','diplomacy','正放待邀，侧放本轮截止',
    '第 1、3、5 轮将海峡、印度洋、西部的邀约分开洗混，各抽一张正放。换期先留出旧牌，抽完再放回牌库。最后一期持续到终局。',
    '首次应邀后将牌转九十度。同轮在此缔约都领全额奖，探索过此港即可免礼。轮末翻扣转过的牌，未响应的继续开放。本船第 4 次起缔约基础声望减 1，最低 0，再加奖励。'],
  ['03','货物交割','sell','卖出先放一旁，交棒再收回',
    '本回合卖出的货放在对应港口卡旁，按件数降价。换人前收回公库。线索、商票放右手边，每船每港各一枚。第 3 张商票多得 1 金。标准局合计全桌商票，马六甲不发票。',
    '海外同港可先议价。每回合正式报价一次，翻扣报价标记。各给金币、补给和一种货，标准可附未签港的承诺。同类相抵后，双方互换免费，单向或仅承诺成交由发起人花 1 点。拒绝或撤回不耗点。'],
  ['04','轮末与返航','emperor','推印、收邀、查官厂，再批诏',
    '末席完成行动后，推入新印、翻扣转过的牌。官厂合计达 2 枚，将公共官厂标记放到马六甲港口卡，下轮生效。第 2、5、8 轮末批诏，将御印放在皇帝卡上。',
    '第 8 轮先查共同使命。公开使命，只有返航者争胜。用声望筹码换算总分，保留金币。平分先比仅自己落印的港数，再比线索、剩余金币。仍同则共同获胜。']
];
const examples = [
  ['印在牌外 · 新约','推入印位','轮初有印 · 友港'],
  ['正放 · 无人响应','有人应邀','侧放 · 轮末翻扣'],
  ['马六甲售丝 · 5 金','同港再卖','4 金 · 换人恢复'],
  ['总分相同','独家港多者胜','再比线索、金币']
];
const tabletop = `<div class="tabletop">${directions.map(([n,title,img,tip,a,b],i)=>`
  <article class="cut"><header>${product(img)}<div><small>永乐宝船　·　${n}</small><h3>${title}</h3></div></header>
    <strong>${tip}</strong><p>${a}</p><p>${b}</p>
    <footer><span>${examples[i][0]}</span>${symbol('arrow')}<b>${examples[i][1]}</b>${symbol('arrow')}<span>${examples[i][2]}</span></footer>
  </article>`).join('')}</div>`;

const docks = `<div class="dock-grid">${Object.keys(sites).map(id => `<article class="cut berth ${id}">
  <div>${product(id)}<strong>${PORTS[id].name}</strong></div>
  <div class="moorings">${shipMarks.map((mark,i)=>`<span class="role-${i}">${mark}</span>`).join('')}</div>
</article>`).join('')}</div>
<p class="board-note">停泊拥挤时移至对应停泊卡。向西为刘家港 → 占城或马六甲、占城 → 马六甲 → 苏门答腊 → 锡兰 → 古里 → 亚丁或忽鲁谟斯，以及亚丁 → 忽鲁谟斯或木骨都束。反向向东。</p>`;
const rations = `<div class="food">${repeat(40,`<div class="cut ration">${product('resupply')}<b>补给 ×1</b></div>`)}</div>
  <p class="board-note">每枚代表 1 补给，每船上限 8 枚。航行交回公库，补给时领取。船位单字对应角色名，停泊卡可分开放在海图四周。</p>`;

const quickCards = `<div class="quick-set">${ROLES.map((role, i) => `
  <article class="cut quick-card role-${i}">
    <section class="quick-back">
      <h3 class="plaque">${role.name} · 胜负</h3>
      <b>第 8 轮末 · 缺一全队落败</b>
      <table><thead><tr><th>人数</th><th>2</th><th>3</th><th>4</th><th>5</th></tr></thead>
        <tbody><tr><th>缔约港</th><td>4</td><td>5</td><td>5</td><td>6</td></tr>
        <tr><th>标准商票</th>${RECEIPT_GOALS.map(count=>`<td>${count}</td>`).join('')}</tr>
        <tr><th>复命船</th><td>1</td><td>2</td><td>2</td><td>3</td></tr>
        <tr><th>返航船</th><td>2</td><td>2</td><td>3</td><td>3</td></tr></tbody>
      </table>
      <p>2 枚御印，含古里或更西一约。标准商票全桌合计。</p>
      <b>达标后 · 仅返航者争胜</b>
      <p>声望照计，3 金换 1 分，最多 8 分。线索 3 条 +4，5 条共 +7。三港商票 +3，建厂两次 +2。密函达成 +6，请粮 −2。</p>
      <p>同分比独家港、线索、金币。</p>
    </section>
    <section>
      <h3 class="plaque">${role.name} · 行动</h3>
      <b>每回合 3 点 · 每项 1 点</b>
      <p><strong>航行</strong>　走一段。顺风耗 1，逆风耗 2。刘家港往返至少耗 1。第 5 轮起向东顺风。</p>
      <p><strong>买卖</strong>　每次 1 件，最多装 4 件。异地售货看收购价，其他外来货基价 3 金。</p>
      <p><strong>出使</strong>　献礼或免礼缔约。<br><strong>探索</strong>　拿线索和声望。<br>以上两项每船每港各一次。</p>
      <p><strong>建厂</strong>　马六甲，通常 2 金。<br><strong>补给</strong>　1 金补 3，上限 8。<br><strong>交换</strong>　同港互换免费，单向成交 1 点。</p>
      <p><strong>复命</strong>　第 6–8 轮回刘家港，按第三诏交差，另花 1 点。</p>
      <b>补给 ≤1 可请粮 +3，0 点，每局一次</b>
    </section>
  </article>`).join('')}</div>`;

const missionArt = ['buy','calicut','explore','ceylon','hormuz','mogadishu','sell','build','junk-3','champa','diplomacy','adan'];
const missionCards = Object.entries(MISSIONS).map(([id,m],i) => {
  const [stars, hint] = MISSION_GUIDES[id];
  return card('mission-card', `${'★'.repeat(stars)} ${['基础','进阶','挑战'][stars-1]} · 密函`,product(missionArt[i]),m.name,
    `<p>${m.text}</p><p class="mission-clue">${hint}</p><p>达成且终局回到刘家港 +${MISSION_POINTS} 分。</p>`);
});
const starter = card('reference','开局速查',product('junk-0'),'首航三步',
  '<p>一、看邀约，私读密函。标准先看求购，再选密函。</p><p>二、去占城通商或去马六甲建厂，花 1 点、1 补给。</p><p>三、用余下 2 点行动。第二轮末全队须在马六甲缔约，建厂次数达到人数。</p>');
const homeCard = card('reference','返航速查',symbol('compass'),'回刘家港',
  '<p>看港口卡顶端的返航段数。每段 1 点，复命另留 1 点。第 5 轮起回程顺风，通常每段耗 1 补给。</p><p>剩余点数为本回合余点加后续每轮 3 点。留意粮袋和复命方物。</p>');
const demandCards = DEMAND_DECKS.flatMap((ports,i) => ports.map(id => {
  const port = PORTS[id];
  return card('demand-card ' + (i ? 'far' : 'near'), i ? '远洋 · 求购' : '近海 · 求购', product(id), port.name,
    `<div class="demand-item"><canvas data-good="${port.gift}"></canvas>${GOODS[port.gift]} · +${DEMAND_BONUS} 金币</div>
      <p>本期首次在此售出指定货物<br>每船领一次，放交货标记</p>`);
})).join('');

const roleGuide = `<div class="strategy-sheet">
  <div class="strategy-head"><span>角色与特长</span><span>适合的密函</span><span>出招</span><span>留意</span></div>
  ${ROLES.map((role,i) => {
    const tip = ROLE_TIPS[i];
    return `<article class="role-${i}">
      <div class="strategy-role">${product('role-' + i)}<div><h3>${role.name}</h3><p>${ROLE_RULES[i]}。</p></div></div>
      <div class="strategy-letters">${tip.missions.map(id=>`<span>${MISSIONS[id].name}</span>`).join('')}</div>
      <div><strong>${tip.title}</strong><p>${tip.play}</p></div><p>${tip.watch}</p>
    </article>`;
  }).join('')}
  <footer><strong>返航前核对</strong>全队达标且本船回刘家港，才有资格争胜。完成密函并返航加 6 分。第 6 轮起，满足诏令后花 1 点复命，得 4 声望。</footer>
</div>`;

kit.innerHTML = [
  page(1, '航海棋盘', '第十三版 · A4 横向 · 按实际大小打印', printMap + roundTrack + `<p class="board-note">${HISTORY}从刘家港出发，船棋放在对应港口。</p>`),
  page(2, '角色卡与速查卡', '沿外框裁切', `<div class="card-grid">${[...roles, ...references].join('')}</div>`),
  page(3, '季风事件卡', '六张 · 同一纸面单面打印', `<div class="card-grid">${eventCards.join('')}${card('reference', '事件提示', symbol('letter'), '临时邀约',
    '<p>仅标准模式。摆出「来信已用」标记。第 2 轮从海峡、第 3–4 轮从印度洋、第 5–6 轮从西部未展示的牌中抽 1 张，压在事件牌旁。同轮同奖，探索可免礼。轮末将邀约退回牌库，保留标记。</p>')}${card('reference', '事件提示', symbol('wind'), '抽牌',
    '<p>第 1 轮风平浪静。第 2–8 轮从六张牌中随机抽 1 张，轮末放回。第 1–4 轮向西顺风，第 5–8 轮向东顺风。</p>')}</div>`),
  page(4, '港口卡', '探索后读出永乐纪事 · 特产不可在原港出售', `<div class="card-grid">${portCards}</div>`),
  page(5, '宝船棋与标记', '沿实线裁切 · 沿虚线折叠', `<p class="assembly">把同色船面沿中线背对背折叠，底座向外翻开，立在角色卡旁。平面船棋放在海图或停泊卡上。轮到谁，谁领取 3 枚行动点。</p><div class="standee-row">${standees}</div><div class="counter-row">${counters}</div>
    <div class="flat-row"><span>平面船棋<br>海图或停泊卡</span>${flatShips}</div><div class="calibration">打印校准 · 两端间距 50 mm</div>`),
  page(6, '五色船印与港口凭证', '每人按角色裁一套 · 左侧待用，右侧已得', shipSets + '<p class="board-note">每套含 8 枚船印、2 枚官厂、复命与请粮各 1 枚、2 枚交货标记、8 条线索和 7 张商票。交货标记放在求购卡对应角色格。已得线索、商票放手边。马六甲不发商票。</p>'),
  page(7, '公库 · 金币与声望', '金色用于交易 · 青色用于计分 · 按面值找换', treasury + '<p class="board-note">金币、声望各 60 枚。可先裁每排左侧 6 枚，按需补裁。分别放在公库两侧，同类筹码可随时等额找换。终局先比总分，同分时保留实有金币比较。</p>'),
  page(8, '开局与规则', '2–5 人 · 八轮 · 标准局加第 21 页纪事、第 22–23 页国书', setup + `<div class="court-note"><strong>永乐朝廷 · 第 10 页</strong>　将皇帝卡放在棋盘旁，新手固定立厂、通使、进呈，前诏未成仍按顺序。标准按牌顶分支。航行和港口行动各花 1 点。返回刘家港后可留港结束回合。全队进度从开局累计，外港指马六甲之外的七个海外港口。到期由末位玩家按皇帝卡批复，摆放御印，发放赏赐。第三诏要求 1/2/2/3 支船各自复命，声望在行动时发放。请粮见官粮卡。</div>` + rules + '<p class="board-note">港口纪事依据上海中国航海博物馆《郑和船队七次下西洋》改写。诏令任务、商品、数值和八轮顺序为游戏设计。</p>'),
  page(9, '行动与道具卡', '行动时选择相应卡牌 · 沿外框裁切', `<div class="card-grid">${actionCards.join('')}</div>`),
  page(10, '大明永乐 · 皇帝与诏令卡', '新手固定用「立厂满剌加」「通使西洋」「进呈方物」 · 标准看牌顶条件', `<div class="card-grid">${courtCards}</div>`),
  page(11, '列国首领', '每船每港一次 · 献礼或免礼均花 1 行动点 · 全队免礼只看轮初友港', `<div class="card-grid">${leaders}</div>`),
  page(12, '密封使命与邀约牌', '合并第 17 页密函 · 新手只用一星，每船一封 · 标准全部混洗，抽二选一', `<div class="card-grid mission-grid">
    ${missionCards.slice(0,6).join('')}
    <section class="invitation-cut-sheet"><h3>区域邀约牌</h3><div class="invite-stock">${invitationTiles}</div></section>
  </div>`),
  page(13, '桌面操作速查', '裁为四张放在相应牌旁 · 全程无需纸笔', tabletop),
  page(14, '九港停泊卡与粮袋', '沿框裁下九张停泊卡及 40 枚粮袋', docks + rations),
  page(15, '人物立棋与船型对照', '选印 · 沿外框裁切 · 中线对折后粘合 · 两端底座外翻',
    `<div class="fleet-guide">${fleetGuide}</div>
    <div class="figure-row">${crewPieces}</div>
    <p class="board-note">人物立棋放在角色卡旁。按帆徽和角色字样选取第 5 页的平面船棋，在海图上移动。</p>`),
  page(16, '八色货物', '每种货物按人数裁取 · 每船每种取一组（1、1、2）放进公库', goodsTokens + '<p class="board-note">买入、售出和献礼每次只交割一件，面值 2 可找换成两枚 1。货舱按件数计算，上限 4 件。每船开局从公库领取 2 件丝绸。初次试玩可先裁每种一组和足量丝绸，按需补裁。</p>'),
  page(17, '密封使命与航行速查', '合并第 12 页密函 · 新手只用一星，每船一封 · 标准抽二选一',
    `<div class="card-grid">${missionCards.slice(6).join('')}${starter}${homeCard}</div>`),
  page(18, '商会求购 · 仅标准', '近海、远洋分叠洗混 · 第 1、5 轮各翻一张 · 换市时弃旧牌并收回交货标记',
    `<div class="card-grid">${demandCards}</div>`),
  page(19, '随船速查卡', '单面打印 · 每人一条 · 沿实线剪下，沿虚线向后对折粘合 · 行动面朝上', quickCards),
  page(20, '角色制胜秘籍', '全桌共用 · 无需裁切 · 按本局密函与邀约灵活选路', roleGuide),
  page(21, '永乐纪事 · 仅标准局', '情节为游戏演绎 · 随原行动结算，不另花行动点 · 无需洗牌', chapterCards),
  ...[0,1].map(i=>page(22+i,'君主国书 · '+(i+1)+'/2 · 仅标准局',
    '第 1 轮海峡 · 第 3 轮印度洋 · 第 5 轮西部　｜　按港分叠 · 每期只换一张 · 情节为游戏演绎',royalSheet(i)))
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
for (const {curve} of tracks) {
  for (const p of curve.getSpacedPoints(Math.ceil(curve.getLength()/.29))) {
    bead(p,8.5,'#fff3c6');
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
