import { currentDispatch, dealDispatches, dispatchPrize } from './dispatches.js';
import { campaign, isTutorial, lastRound, fixedOrder, dealDemand, DEMAND_BONUS, DEPARTURE_PORT, hasDeparture, hasChampaRoute, hasReturned, homePort, INVITATION_ROUNDS, LETTER_EVENT, LETTER_REWARD, drawLetterPort, invitationValue, makeCampaign, MISSION_POINTS, missionDone, relation } from './campaign.js';
import { EXCHANGE_REPLIES, exchangeCost, propose, reply } from './exchange.js';
import { LEADERS, WEST, portGoal, allies, requirement, council, dealRoles, award, returnsGold, startingGold, startingSupplies, reportGoal } from './leaders.js';
import { EDICTS, newCourt, reportReason, reviewCourt, sealCount, spendsLastTribute, tutorialGoals } from './court.js';

export const GOODS = Object.freeze({
  silk: '丝绸', tin: '锡', agar: '沉香', spice: '香料', gem: '宝石',
  porcelain: '瓷器', pearl: '珍珠', frankincense: '乳香'
});

export { DEPARTURE_PORT, hasDeparture, hasReturned, homePort };
export const DEPARTURE_ROUTE = [DEPARTURE_PORT, 'melaka'];
export const CHAMPA_ROUTE = [DEPARTURE_PORT, 'champa'];

export const PORTS = Object.freeze({
  liujiagang: { name: '刘家港', x: 94, y: 24, story: '大明太仓，船队出发和返航的母港。第 6 轮起可在此复命。' },
  hormuz:   { name: '忽鲁谟斯', x: 17, y: 28, good: 'pearl', buy: 4, gift: 'porcelain', sell: 6, fame: 5, story: '波斯湾入口，瓷器在此颇受欢迎。' },
  adan:     { name: '亚丁', x: 22, y: 52, good: 'frankincense', buy: 2, gift: 'gem', sell: 7, fame: 5, story: '阿拉伯半岛南岸的港市，乳香随季风远运。' },
  mogadishu:{ name: '木骨都束', x: 13, y: 75, good: 'spice', buy: 2, gift: 'pearl', sell: 8, fame: 6, story: '东非海岸的远港，珍珠是当地欢迎的礼物。' },
  calicut:  { name: '古里', x: 43, y: 42, good: 'porcelain', buy: 2, gift: 'tin', sell: 4, fame: 4, story: '印度西南海岸的贸易港，可转往忽鲁谟斯或亚丁。' },
  ceylon:   { name: '锡兰', x: 52, y: 59, good: 'gem', buy: 3, gift: 'spice', sell: 5, fame: 4, story: '印度洋上的岛港，以宝石闻名。' },
  sumatra:  { name: '苏门答腊', x: 66, y: 76, good: 'spice', buy: 2, gift: 'silk', sell: 5, fame: 3, story: '位于海峡西侧，可购入香料，备礼前往锡兰。' },
  melaka:   { name: '马六甲', x: 80, y: 66, good: 'tin', buy: 1, gift: 'silk', sell: 5, fame: 2, story: '船队的集散港。可在这里建设官厂，合力完成远航使命。' },
  champa:   { name: '占城', x: 87, y: 34, good: 'agar', buy: 2, gift: 'tin', sell: 4, fame: 3, story: '收购马六甲出产的锡。' }
});

// Each edge is written east to west, including the two routes from Calicut.
export const ROUTES = Object.freeze([
  ['champa', 'melaka'], ['melaka', 'sumatra'], ['sumatra', 'ceylon'],
  ['ceylon', 'calicut'], ['calicut', 'hormuz'], ['calicut', 'adan'],
  ['adan', 'hormuz'], ['adan', 'mogadishu']
]);

export const ROLES = Object.freeze([
  { name: '都指挥使', vessel: '三桅旗舰', icon: 'helm', text: '每轮首次航行少耗 1 补给' },
  { name: '贸易官', vessel: '双桅货船', icon: 'coin', text: '每次卖出多获得 1 金币' },
  { name: '通事', vessel: '长桨快船', icon: 'seal', text: '每次外交多获得 1 声望' },
  { name: '记事官', vessel: '观星测绘船', icon: 'book', text: '每次探索获得 2 声望' },
  { name: '船匠', vessel: '吊臂工料船', icon: 'hammer', text: '每次建设只花 1 金币' }
]);

export const EVENTS = Object.freeze([
  { name: '风平浪静', text: '本轮按常规航行。' },
  { name: '顺风天赐', text: '顺风航行少耗 1 补给。' },
  { name: '风暴将至', text: '每次航行多耗 1 补给。' },
  { name: '商会开幕', text: '每次卖出多得 1 金币。' },
  { name: '丰收之年', text: '每次补给多获得 1 份。' },
  { name: '远方来信', text: '每次外交多获得 1 声望。' }
]);

export function currentEvent(game) {
  const event = EVENTS[game.event];
  return game.letterInvitation ? {
    ...event, text: `${PORTS[game.letterInvitation].name}发出临时邀约。应邀缔约 +${LETTER_REWARD} 声望，本轮末收回。`
  } : event;
}

export const CURRENT_VERSION = 13;
export const chronicles = game => game?.version >= 11 && game.mode === 'standard';
export const farOrder = game => chronicles(game) && game.round >= 5 ? game.demand?.[1] : null;
export const envoyPort = game => chronicles(game) && game.round >= 5 ? game.invited[2] : null;
export const squall = game => chronicles(game) && game.round >= 7 && !game.sailed;
export const canHost = (game,port) => Boolean(port) && port === envoyPort(game) && relation(game,port).invited;

// These chapters share the existing round track, invitation and ship stamps.
// The regular weather draw is independent and stays hidden until the round starts.
export function chapter(game) {
  if (!chronicles(game)) return null;
  if (game.round <= 2) return {name:'满剌加建厂', art:'build',
    text:'仓廒初立，粮船靠岸。建厂可改得 1 声望和 2 补给，照常计入首诏。'};
  if (game.round < 5) return null;
  if (game.round <= 6 && !canHost(game,envoyPort(game))) return null;
  if (game.round <= 6) return {name:'西洋诸国来朝', art:'diplomacy',
    text:`${PORTS[envoyPort(game)].name}使节候船。应此常规邀约缔约时，可多付 2 补给迎使同行，多得 2 声望。`};
  return {name:'季风突变', art:'treasure-ship',
    text:'风浪压舷。每回合首航多耗 1 补给，或卸下 1 件货抵消这份加耗。照常结算天气。'};
}
export const RECEIPT_GOALS = [2,3,5,6];
export const receiptGoal = game => game.version >= 9 && game.mode === 'standard'
  ? RECEIPT_GOALS[game.players.length - 2] : 0;

export function createGame(members, random = Math.random, version = CURRENT_VERSION, mode = 'standard') {
  const tutorial = mode === 'tutorial';
  if (tutorial && (version !== CURRENT_VERSION || members.length !== 2)) throw new Error('教学局需要当前规则和两艘船');
  const beginner = version >= 8 && mode === 'beginner';
  const roles = tutorial ? [1,2] : version >= 3 ? dealRoles(random) : [0,1,2,3,4];
  const events = tutorial ? [0,0,0] : Array.from({ length: 7 }, () => Math.floor(random() * EVENTS.length));
  const expansion = version >= 4 && !tutorial ? makeCampaign(random, version, beginner) : null;
  const game = {
    ...(tutorial && {relations:{}, invited:[], claimedInvitations:[]}),
    ...(expansion && {
      relations: {}, invitationSchedule: expansion.schedule, invited: expansion.schedule[0],
      claimedInvitations: [], offer: null, offerMade: false, promises: []
    }),
    ...(version >= 6 && { factoryReady: false }),
    ...(version >= 7 && !tutorial && { pendingLetterPort: beginner ? null : drawLetterPort(events, expansion.schedule, random), letterInvitation: null }),
    ...(version >= 8 && { mode, ...(!tutorial && !beginner && dealDemand(random)) }),
    version,
    court: newCourt(), round: 1, turn: 0, ap: 3, event: 0, market: {}, sailed: false, motionSequence: 0,
    events,
    players: members.map(({ id, name }, seat) => ({
      ...(expansion && (version < 8 || beginner) && { mission: expansion.missions[seat] }),
      ...(tutorial ? {lesson:{soldSilk:false}} : version >= 8 && { demandSales: [] }),
      ...(expansion && version >= 8 && !beginner && { missionChoices: expansion.missions.slice(seat * 2, seat * 2 + 2) }),
      ...(version >= 3 && { markets: [] }),
      ...(version >= 5 && { returned: false }),
      id, name, role: roles[seat], port: version >= 5 ? DEPARTURE_PORT : 'melaka', gold: version >= 3 ? startingGold(roles[seat]) : 8,
      supplies: version >= 3 ? startingSupplies(roles[seat]) : 5, fame: 0, cargo: { silk: 2 },
      diplomacy: [], discoveries: [], builds: 0
    })),
    log: [{ title: '大明永乐 · 郑和使团集结', detail: tutorial ? '四轮教学航程。先到马六甲建厂，再到苏门答腊贸易，带香料返回刘家港复命。' : beginner ? `每船已领一封基础密函。第 2 轮末前，全队在马六甲缔约并建厂 ${members.length} 次。` : version >= 8 ? '在刘家港私选密函，首航去占城或马六甲。第二轮末批复建厂诏令。' : version >= 5 ? '使团在中国太仓刘家港整备。奉诏启航，前往马六甲建设官厂。' : '永乐帝颁诏「立厂满剌加」' + EDICTS.base.task, round: 1, kind: 'sail' }],
    result: null
  };
  if (version >= 12 && !beginner && !tutorial) {
    Object.assign(game,dealDispatches(expansion.schedule,random));
    announceDispatch(game);
  }
  return game;
}

function announceDispatch(game) {
  const card = currentDispatch(game);
  if (card) appendLog(game, PORTS[card.port].name+'国书 · '+card.title,
    LEADERS[card.signer].name+'「'+card.line+'」应邀时'+card.text,'seal');
}

export const active = (game) => game.players[game.turn];
export const cargoCount = (player) => Object.values(player.cargo).reduce((sum, amount) => sum + amount, 0);
export const wind = (game) => game.round <= lastRound(game) / 2 ? '向西' : '向东';

export function buildCount(game) {
  return game.players.reduce((sum, p) => sum + p.builds, 0);
}

export function objectives(game) {
  if (isTutorial(game)) return tutorialGoals(game);
  const { players } = game;
  const ports = players.flatMap((player) => player.diplomacy);
  const receipts = receiptGoal(game);
  return [
    game.court ? { key: 'imperial', label: '永乐帝御印', icon: 'seal', count: sealCount(game.court), goal: 2 } :
    { key: 'seals', label: '外交印章', icon: 'seal', count: ports.length, goal: players.length + 1 },
    { key: 'ports', label: '外交港口', icon: 'port', count: new Set(ports).size, goal: council(game) ? portGoal(players.length) : 3 },
    ...(council(game) ? [{ key: 'west', label: '古里或更西缔约', icon: 'sail', count: WEST.filter(id => ports.includes(id)).length, goal: 1 }] : []),
    ...(receipts ? [{ key: 'receipts', label: '全队商票', icon: 'coin',
      count: players.reduce((sum,p) => sum + p.markets.length,0), goal: receipts }] : []),
    ...(game.court ? [] : [{ key: 'builds', label: '官厂建设', icon: 'hammer', count: buildCount(game), goal: players.length }]),
    ...(council(game) ? [{ key: 'reports', label: '复命船队', icon: 'book', count: players.filter(p => p.reported).length, goal: reportGoal(game) }] : []),
    { key: 'returned', label: '返回' + PORTS[homePort(game)].name, icon: 'anchor', count: players.filter(player => hasReturned(game, player)).length, goal: Math.floor(players.length / 2) + 1 }
  ];
}

export function scoreParts(player) {
  const expanded = Boolean(player.demandSales);
  const charts = player.lesson ? 0 : player.discoveries.length;
  return {
    fame: player.fame,
    gold: Math.min(expanded ? 8 : 6, Math.floor(player.gold / 3)),
    charts: expanded && charts >= 5 ? 7 : charts >= 3 ? 4 : 0,
    trade: expanded && player.markets.length >= 3 ? 3 : 0,
    builds: expanded && player.builds >= 2 ? 2 : 0,
    relief: player.relief ? -2 : 0
  };
}

export function score(player) {
  return Object.values(scoreParts(player)).reduce((total, value) => total + value, 0);
}

export function soleTreaties(game, player) {
  return player.diplomacy.filter(id => !game.players.some(other =>
    other.id !== player.id && other.diplomacy.includes(id))).length;
}

export function settlement(game) {
  const tasks = objectives(game);
  const success = tasks.every(({ count, goal }) => count >= goal);
  const compare = (a, b) => b.score - a.score || b.sole - a.sole ||
    (fixedOrder(game) ? b.charts - a.charts || b.gold - a.gold : 0);
  const ranking = game.players.map((player, order) => {
    const returned = hasReturned(game, player);
    const missionBonus = returned && missionDone(player) ? MISSION_POINTS : 0;
    return {
      id: player.id, name: player.name, score: score(player) + missionBonus,
      ...(fixedOrder(game) && { charts: isTutorial(game) ? 0 : player.discoveries.length, gold: player.gold }),
      missionBonus, sole: council(game) ? soleTreaties(game, player) : 0, order, returned
    };
  }).sort((a, b) => compare(a, b) || a.order - b.order);
  const eligible = success ? ranking.filter(p => p.returned && (!isTutorial(game) || p.order === 0)) : [];
  const winners = eligible.filter((p,i) => i === 0 || (council(game) && compare(p, eligible[0]) === 0)).map(p => p.id);
  const winner = fixedOrder(game) && winners.length > 1 ? null : winners[0] ?? null;
  return { success, ranking, winner, winners, tasks };
}

export function chartRoutes(game) {
  if (hasChampaRoute(game)) return [DEPARTURE_ROUTE, CHAMPA_ROUTE, ...ROUTES];
  return hasDeparture(game) ? [DEPARTURE_ROUTE, ...ROUTES] : ROUTES;
}

export function neighbors(port, game) {
  return chartRoutes(game).flatMap(([east, west]) => east === port ? [west] : west === port ? [east] : []);
}

export function travel(game, player, destination) {
  const route = chartRoutes(game).find(([east, west]) =>
    (east === player.port && west === destination) || (west === player.port && east === destination));
  if (!route) return null;
  const favorable = (route[0] === player.port) === (wind(game) === '向西');
  const firstVoyage = player.role === 0 && !game.sailed && (!council(game) || game.round <= 4);
  const cost = (favorable ? 1 : 2) + (game.event === 2 ? 1 : 0)
    - (game.event === 1 && favorable ? 1 : 0) - (firstVoyage ? 1 : 0);
  return { favorable, cost: Math.max(route[0] === DEPARTURE_PORT ? 1 : 0, cost) + Number(squall(game)) };
}

export function homewardRoute(game, origin, destination = homePort(game)) {
  const paths = [[origin]];
  const seen = new Set([origin]);
  for (const path of paths) {
    const port = path.at(-1);
    if (port === destination) return path;
    for (const next of neighbors(port, game)) {
      if (seen.has(next)) continue;
      seen.add(next);
      paths.push([...path, next]);
    }
  }
  return [];
}

// Only the current event is public. Project a continuous return in calm weather thereafter.
export function returnPlan(game, player) {
  const route = homewardRoute(game, player.port);
  const seat = game.players.findIndex(p => p.id === player.id);
  let round = game.round + Number(seat < game.turn);
  let ap = seat === game.turn ? game.ap : 3;
  const available = game.result ? 0 : Math.max(0, ap + (lastRound(game) - round) * 3);
  const legs = route.length - 1;
  const report = Number(!player.reported);
  let supplies = 0;
  let sailed = seat === game.turn && game.sailed;
  for (let i = 0; i < legs; i++) {
    if (!ap) {
      round++;
      ap = 3;
      sailed = false;
    }
    const forecast = { version:game.version, mode:game.mode, round, sailed, event:round === game.round ? game.event : 0 };
    supplies += travel(forecast, { port:route[i], role:player.role }, route[i + 1]).cost;
    ap--;
    sailed = true;
  }
  return { route, legs, supplies, available, report, spare: available - legs - report };
}

export function demandBonus(game, player, good) {
  return game.demand?.includes(player.port) && PORTS[player.port].gift === good
    && !player.demandSales.includes(player.port) ? DEMAND_BONUS : 0;
}

export function sellPrice(game, player, good) {
  const port = PORTS[player.port];
  const base = good === port.gift ? port.sell : 3;
  return Math.max(1, base - (game.market[player.port]?.[good] ?? 0))
    + (player.role === 1 ? 1 : 0) + (game.event === 3 ? 1 : 0) + demandBonus(game, player, good);
}

function allowed(label, detail, reason) {
  return { label, detail, enabled: !reason, reason: reason || '' };
}

export const factoryActive = game => fixedOrder(game) ? game.factoryReady : buildCount(game) >= 2;

const tutorialActions = new Set(['sail','build','sell','buy','diplomacy','pact','resupply','report','end']);

export function describe(game, action) {
  const player = active(game);
  const port = PORTS[player.port];
  if (isTutorial(game) && (!tutorialActions.has(action.type) || action.variant !== undefined ||
      (action.type === 'buy' && player.port !== 'sumatra'))) {
    return allowed('教学局', '', '教学局不开放此行动');
  }
  const held = player.cargo[action.good] ?? 0;
  if (action.type === 'choose-mission') {
    return allowed('选定密函', '不耗行动点', !player.missionChoices?.includes(action.mission) && '请从本船待选的两封密函中选择');
  }
  if (player.missionChoices) return allowed('密函待选', '', '请先选定密函');
  const variant = action.variant;
  if (variant !== undefined && !(variant === 'lighten' && action.type === 'sail' ||
      variant === 'granary' && action.type === 'build' ||
      variant === 'envoy' && ['pact','diplomacy'].includes(action.type)))
    return allowed('','', '此行动不能使用该选项');
  if (player.port === DEPARTURE_PORT && action.type !== 'sail') {
    if (!player.returned) return allowed('启航', '', '请先从刘家港启航');
    if (!['end','report','relief'].includes(action.type)) return allowed('返航', '', '刘家港不办理海外港口业务');
  }
  switch (action.type) {
    case 'sail': {
      const light = action.variant === 'lighten';
      if (light && (!squall(game) || !Object.hasOwn(GOODS,action.good) || !player.cargo[action.good]))
        return allowed('卸货轻航', '', '仅季风突变时首航可卸下所持货物');
      const route = travel(light ? {...game,sailed:true} : game, player, action.port);
      if (!route) return allowed('航行', '需沿相邻港口航线', '该港口不可直达');
      return {
        ...(light && {lastTribute:spendsLastTribute(game,player,action.good)}),
        ...allowed(light ? '卸货轻航' : action.port === DEPARTURE_PORT ? '返航' : '航行', `${light ? '卸下'+GOODS[action.good]+' · ' : ''}1 行动点 · ${route.cost} 补给`, player.supplies < route.cost && '补给不足'),
        route
      };
    }
    case 'buy':
      return allowed(`买入${GOODS[port.good]}`, `${port.buy} 金币`,
        cargoCount(player) >= 4 ? '货舱已满' : player.gold < port.buy && '金币不足');
    case 'sell': {
      const bonus = council(game) && player.port !== 'melaka' && player.markets.length === 2 && !player.markets.includes(player.port);
      if (!Object.hasOwn(GOODS, action.good ?? '')) return allowed('出售', '', '请选择商品');
      const price = sellPrice(game,player,action.good) + Number(bonus);
      const demand = demandBonus(game, player, action.good);
      const receipt = !isTutorial(game) && game.version >= 9 && player.port !== 'melaka' && !player.markets.includes(player.port);
      const fame = demand && player.port === farOrder(game) ? 2 : 0;
      return { price, bonus, demand, fame, receipt, lastTribute: spendsLastTribute(game, player, action.good), ...allowed(`出售${GOODS[action.good]}`, `+${price} 金币${fame ? ' · +2 声望' : demand ? '（含求购奖）' : ''}${bonus ? '（含商路奖）' : ''}`,
        action.good === port.good ? '本地特产不可出售' : !held && '货舱无此商品') };
    }
    case 'repair': {
      const target = game.players.find(other => other.id === action.to);
      const help = target && target !== player;
      return allowed(help ? '援修' : '自修', '0 点 · 补给 +2' + (help ? ' · 本船声望 +1' : ''),
        game.version < 10 || player.role !== 4 ? '仅新版船匠可修船' :
        !player.builds ? '先在马六甲建厂' : player.repaired ? '本局已修船' :
        player.port === 'melaka' ? '须在外港修船' :
        !target || target.port !== player.port ? '请选择同港船队' :
        target.supplies > 1 && '受修船补给须为 0 或 1');
    }
    case 'resupply': {
      const harborBonus = (player.port === 'melaka' && factoryActive(game))
        || (campaign(game) && relation(game, player.port).allied);
      const amount = 3 + Number(game.event === 4) + Number(harborBonus);
      return {
        ...allowed('补给', `1 金币 · +${amount} 补给`, player.supplies >= 8 ? '补给已满' : player.gold < 1 && '金币不足'),
        amount
      };
    }
    case 'pact':
    case 'diplomacy': {
      const pact = action.type === 'pact';
      if (pact && !council(game)) return allowed('协约', '', '此航程未启用首领');
      const host = variant === 'envoy';
      if (host && !canHost(game,player.port)) return allowed('迎使同行','','仅应最后一期西部常规邀约时可迎使');
      if (host && player.supplies < 2) return allowed('迎使同行','','迎使需 2 补给');
      const leader = LEADERS[player.port];
      const base = council(game) ? award(player.port, port.fame, pact, game) : port.fame;
      const interpreter = player.role === 2 && (!council(game) || player.diplomacy.length === 0);
      const mood = relation(game, player.port);
      const invitation = mood.invited ? invitationValue(player.port, game) : 0;
      const fatigue = campaign(game) ? Number(mood.busy) + Number(player.diplomacy.length >= 3) : 0;
      const prize = dispatchPrize(game,player,action);
      const amount = (prize?.fame || 0) + Math.max(0, base - fatigue) + Number(interpreter && !(game.version >= 9))
        + Number(game.event === LETTER_EVENT && !game.letterInvitation) + invitation + (host ? 2 : 0);
      const gold = (prize?.gold || 0) + Number(council(game) && returnsGold(player.port)) + (interpreter && game.version >= 9 ? 2 : 0);
      const waived = mood.invited && player.discoveries.includes(player.port);
      const unmet = pact ? !waived && !leader.accepts(player, allies(game))
        && (requirement(game, leader) + (mood.invited ? '，或探索此港后回访' : '')) : !player.cargo[port.gift] && '缺少指定礼品';
      return {
        ...(prize && {prize}), gold, invitation, lastTribute: !pact && spendsLastTribute(game, player, port.gift),
        ...allowed(pact ? leader.offer : '外交', `${host ? '迎使 −2 补给 · ' : ''}${pact ? '免礼' : '交付' + GOODS[port.gift]} · +${amount} 声望${gold ? ` · +${gold} 金币` : ''}${prize?.supplies ? ` · +${prize.supplies} 补给` : ''}`,
          player.diplomacy.includes(player.port) ? '你已在此外交' : unmet),
        amount
      };
    }
    case 'explore': {
      const amount = player.role === 3 && (!council(game) || player.discoveries.length < 1) ? 2 : 1;
      return {
        ...allowed('探索', `+1 线索 · +${amount} 声望`, player.discoveries.includes(player.port) && '你已在此探索'),
        amount
      };
    }
    case 'build': {
      const store = action.variant === 'granary';
      if (store && (!chronicles(game) || game.round > 2)) return allowed('建粮仓','','仅限标准局前两轮');
      const cost = player.role === 4 ? 1 : 2;
      return {
        ...allowed(store ? '建粮仓' : '建设官厂', `${cost} 金币 · ${store ? '+1 声望 · +'+Math.min(2,8-player.supplies)+' 补给' : '+2 声望'}`,
          player.port !== 'melaka' ? '仅限马六甲' : player.builds >= (council(game) ? 2 : 3) ? '个人建设已达上限' : player.gold < cost && '金币不足'),
        cost
      };
    }
    case 'report':
      return allowed('回港复命', `1 行动点 · +${council(game) ? 4 : 3} 声望`, reportReason(game, player, action.good));
    case 'relief':
      return allowed('请调官粮', '不耗行动点 · +3 补给 · 总分 −2',
        !game.court ? '旧版航程不可请粮' : player.relief ? '本船已请过官粮' : player.supplies > 1 && '补给降至 1 或 0 时可请粮');
    case 'end':
      return allowed('结束回合', '', '');
    default:
      return allowed('', '', '未知行动');
  }
}

function adjustCargo(player, good, delta) {
  const amount = (player.cargo[good] ?? 0) + delta;
  if (amount) player.cargo[good] = amount;
  else delete player.cargo[good];
}

function appendLog(game, title, detail, kind, extra) {
  game.log.unshift({ title, detail, kind, round: game.round, ...extra });
}

function spendActionPoint(game, title, detail, kind, { motion, supplies = 0 } = {}) {
  appendLog(game, title, detail, kind, {
    ...(motion && { motion }),
    actionCost: { playerId: active(game).id, pointsBefore: game.ap, supplies }
  });
  if (--game.ap === 0) nextTurn(game);
}

function firstSeat(game) {
  return council(game) && !fixedOrder(game) ? (game.round - 1) % game.players.length : 0;
}

function confirmRound(game) {
  for (const [id, state] of Object.entries(game.relations)) {
    if (relation(game, id).closing) game.claimedInvitations.push(id);
    state.allied = true;
  }
  game.factoryReady = buildCount(game) >= 2;
}

function nextTurn(game) {
  if (campaign(game) && !isTutorial(game)) game.offerMade = false;
  // In fixed order each ship has exactly one turn per round, so sales expire here.
  if (fixedOrder(game)) game.market = {};
  const first = firstSeat(game);
  const next = (game.turn + 1) % game.players.length;
  if (next !== first) {
    game.turn = next;
  } else {
    if (fixedOrder(game)) confirmRound(game);
    const review = reviewCourt(game);
    if (review) appendLog(game, review.title, review.detail, 'seal');
    if (game.round === lastRound(game)) {
      game.ap = 0;
      game.result = settlement(game);
      appendLog(game, game.result.success ? '使团使命完成' : '使团使命未完成',
        isTutorial(game) ? '第四轮结束，教学局结算。' : '第八轮结束，航程结算。', 'seal');
      return;
    }
    game.round++;
    game.turn = firstSeat(game);
    game.event = game.events[game.round - 2];
    if (hasChampaRoute(game) && !isTutorial(game)) {
      game.letterInvitation = game.event === LETTER_EVENT ? game.pendingLetterPort : null;
      if (game.letterInvitation) game.pendingLetterPort = null;
    }
    if (game.round === 5 && game.nextDemand) {
      game.demand = game.nextDemand;
      delete game.nextDemand;
      appendLog(game, '商会换市', game.demand.map(id => PORTS[id].name + '求购' + GOODS[PORTS[id].gift]).join('、'), 'coin');
    }
    if (!fixedOrder(game)) game.market = {};
    const phase = INVITATION_ROUNDS.indexOf(game.round);
    if (isTutorial(game) && game.round === 3) game.court.current = 'tribute';
    if (!isTutorial(game) && campaign(game) && phase > 0) {
      game.invited = game.invitationSchedule[phase];
      game.claimedInvitations = [];
      appendLog(game, '列国发出新邀约', game.invited.map(id => PORTS[id].name).join('、'), 'seal');
      if (game.dispatchSchedule) {
        game.dispatchId = game.dispatchSchedule[phase];
        announceDispatch(game);
      }
    }
    const story = chapter(game);
    if (story && [5,7].includes(game.round)) appendLog(game,story.name,story.text,'book');
    if (game.letterInvitation) appendLog(game, '列国临时邀约 · ' + PORTS[game.letterInvitation].name, currentEvent(game).text, 'seal');
    appendLog(game, `第 ${game.round} 轮 · ${EVENTS[game.event].name}`, `季风${wind(game)}。${fixedOrder(game) ? '按固定座次行动。' : '市场报价已刷新。'}`, 'wind');
  }
  game.ap = 3;
  game.sailed = false;
}

export function applyAction(state, playerId, action) {
  if (state.result) throw new Error('本局已经结束');
  if (isTutorial(state) && (action.type === 'offer' || EXCHANGE_REPLIES.includes(action.type))) {
    throw new Error('教学局不开放交易报价');
  }
  if (campaign(state) && EXCHANGE_REPLIES.includes(action.type)) {
    const game = structuredClone(state);
    const trade = reply(game, playerId, action.type, cargoCount, adjustCargo);
    if (trade) {
      const summary = side => [side.gold && side.gold+' 金', side.supplies && side.supplies+' 补给',
        side.amount && GOODS[side.good]+' ×'+side.amount, side.promise && '承诺与'+PORTS[side.promise].name+'缔约']
        .filter(Boolean).join('、') || '无';
      const detail = game.version >= 10
        ? `达成交易。${trade.sender.name}给出${summary(trade.give)}，${trade.recipient.name}给出${summary(trade.take)}。`
        : `${trade.sender.name}与${trade.recipient.name}达成交易。`;
      if (exchangeCost(game,trade)) spendActionPoint(game, '船队交换', detail, 'crate');
      else appendLog(game, '船队交换', detail+'互换不耗行动点。', 'crate');
    } else {
      appendLog(game, '船队交换', action.type === 'cancel-offer' ? '提议已撤回。' : '提议被拒绝。', 'crate');
    }
    return game;
  }
  if (active(state).id !== playerId) throw new Error('尚未轮到你行动');
  if (state.offer) throw new Error('请先处理交易提议');
  const game = structuredClone(state);
  const player = active(game);
  const port = PORTS[player.port];
  if (action.type === 'offer') {
    if (player.port === DEPARTURE_PORT) throw new Error('请先从刘家港启航');
    propose(game, player, action, GOODS, LEADERS, cargoCount);
    return game;
  }
  const info = describe(game, action);
  if (!info.enabled) throw new Error(info.reason);
  let detail = '';
  const markers = { pact: 'seal', report: 'seal', sail: 'sail', buy: 'crate', sell: 'coin', resupply: 'supply', diplomacy: 'seal', explore: 'book', build: 'hammer' };
  switch (action.type) {
    case 'choose-mission':
      player.mission = action.mission;
      delete player.missionChoices;
      return game;
    case 'sail':
      if (action.variant === 'lighten') adjustCargo(player,action.good,-1);
      player.port = action.port;
      player.supplies -= info.route.cost;
      if (hasDeparture(game)) player.returned = player.port === DEPARTURE_PORT;
      game.sailed = true;
      detail = (squall(state) ? '季风突变，' + (action.variant === 'lighten' ? '卸下'+GOODS[action.good] : '多耗 1 补给') + '。' : '') + `由${port.name}驶抵${PORTS[player.port].name}，耗费 1 行动点、${info.route.cost} 补给。`;
      break;
    case 'buy':
      player.gold -= port.buy;
      adjustCargo(player, port.good, 1);
      detail = `在${port.name}购买 1 件${GOODS[port.good]}，花费 ${port.buy} 金币。`;
      break;
    case 'sell': {
      const price = info.price;
      player.gold += price;
      player.fame += info.fame;
      if (info.demand) player.demandSales.push(player.port);
      if (isTutorial(game)) {
        if (player.port === 'sumatra' && action.good === 'silk') player.lesson.soldSilk = true;
      } else if (council(game) && player.port !== 'melaka' && !player.markets.includes(player.port)) {
        player.markets.push(player.port);
      }
      adjustCargo(player, action.good, -1);
      const market = game.market[player.port] ??= {};
      market[action.good] = (market[action.good] ?? 0) + 1;
      detail = `在${port.name}售出 1 件${GOODS[action.good]}，获得 ${price} 金币。${info.fame ? '换市远洋首单，声望 +2。' : ''}${info.receipt ? '取得商票 1 张。' : ''}${info.demand ? `含求购奖 ${info.demand} 金币。` : ""}${info.bonus ? "含三港商路奖 1 金币。" : ""}`;
      break;
    }
    case 'resupply': {
      player.gold--;
      const amount = Math.min(info.amount, 8 - player.supplies);
      player.supplies += amount;
      detail = `在${port.name}获得 ${amount} 补给。`;
      break;
    }
    case 'pact':
    case 'diplomacy':
      if (action.type === 'diplomacy') adjustCargo(player, port.gift, -1);
      if (action.variant === 'envoy') player.supplies -= 2;
      player.diplomacy.push(player.port);
      if (campaign(game)) {
        const allied = !fixedOrder(game) || relation(game, player.port).allied;
        game.relations[player.port] = { allied, lastRound: game.round };
        if (info.invitation && !fixedOrder(game)) game.claimedInvitations.push(player.port);
      }
      player.gold += info.gold;
      if (info.prize?.supplies) player.supplies += info.prize.supplies;
      player.fame += info.amount;
      detail = council(game)
        ? `与${LEADERS[player.port].name}缔约，${action.type === 'pact' ? '免礼' : '交付' + GOODS[port.gift]}，声望 +${info.amount}${info.gold ? `，金币 +${info.gold}` : ''}。`
        : `在${port.name}交付${GOODS[port.gift]}，获得外交印章和 ${info.amount} 声望。`;
      if (info.prize) detail += info.prize.text+'。';
      if (action.variant === 'envoy') detail += '西洋诸国来朝，迎使同行耗 2 补给，含 2 声望。';
      if (fixedOrder(game) && info.invitation) detail += `含邀约 +${info.invitation}，本轮其他船仍可应邀。`;
      break;
    case 'explore':
      player.discoveries.push(player.port);
      player.fame += info.amount;
      detail = `在${port.name}记录一条历史线索，获得 ${info.amount} 声望。`;
      break;
    case 'build': {
      const store = action.variant === 'granary';
      player.gold -= info.cost;
      player.builds++;
      player.fame += store ? 1 : 2;
      const grain = store ? Math.min(2,8-player.supplies) : 0;
      player.supplies += grain;
      detail = store ? `满剌加建厂。设仓储粮，声望 +1，补给 +${grain}。` : '为马六甲官厂贡献一次建设，获得 2 声望。';
      break;
    }
    case 'repair': {
      const target = game.players.find(other => other.id === action.to);
      target.supplies += 2;
      player.repaired = true;
      if (player !== target) player.fame++;
      appendLog(game, player.name + ' · ' + info.label,
        `${port.name} · ${target.name}补给 +2。${target !== player ? player.name+'声望 +1。' : ''}官厂仍计分，不耗行动点。`, 'hammer',{repairBy:player.id});
      return game;
    }
    case 'relief':
      player.relief = true;
      player.supplies += 3;
      appendLog(game, '永乐帝准奏 · ' + player.name, '拨官粮 3 份，个人总分扣 2 分。', 'supply');
      return game;
    case 'report': {
      const edict = EDICTS[game.court.current];
      const good = edict.goods ? action.good : null;
      if (good) adjustCargo(player, good, -1);
      game.court.report ??= { playerId, good };
      if (council(game)) player.reported = true;
      player.fame += council(game) ? 4 : 3;
      detail = '在' + port.name + '呈交' + [edict.map && '海图', good && GOODS[good]].filter(Boolean).join('和') + `，获得 ${council(game) ? 4 : 3} 声望。`;
      break;
    }
    case 'end':
      nextTurn(game);
      return game;
  }
  let motion;
  if (['buy', 'sell', 'diplomacy', 'build', 'report', 'pact'].includes(action.type)) {
    game.motionSequence = (game.motionSequence ?? 0) + 1;
    motion = { sequence: game.motionSequence, type: ['report','pact'].includes(action.type) ? 'diplomacy' : action.type, playerId: player.id, port: player.port, label: info.label };
    if (action.type === 'build') motion.level = buildCount(game);
  }
  spendActionPoint(game, `${player.name} · ${info.label}`, detail, markers[action.type],
    { motion, supplies: action.variant === 'envoy' ? 2 : info.route?.cost });
  return game;
}
