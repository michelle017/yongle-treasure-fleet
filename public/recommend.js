import { active, describe, homewardRoute, PORTS, returnPlan } from './game.js';
import { hasReturned, isTutorial, lastRound } from './campaign.js';
import { distant, EDICTS, progress, TRIBUTES, tutorialGoals } from './court.js';
import { signed } from './leaders.js';

// Only the current board is needed. Never simulate a turn boundary or read the decks.
function nextGoal(game, ship) {
  if (isTutorial(game)) {
    if (hasReturned(game,ship) && game.round === lastRound(game)) {
      return ship.reported ? undefined : {key:'reports'};
    }
    return tutorialGoals(game,ship).find(task => !task.count && (task.key !== 'sale' || ship.cargo.silk));
  }
  if (!game.court) return;
  const [first,second] = progress(game);
  switch (game.court.current) {
    case 'base':
      if (second.count < second.goal && ship.builds < 2) return {key:'builds', port:'melaka'};
      if (!first.count) return {key:'melaka', port:'melaka'};
      break;
    case 'envoy':
      if (!first.count) return {key:'envoy', port:distant.includes(ship.port) ? ship.port : 'ceylon'};
      break;
    case 'survey':
      if (first.count < first.goal) return {key:'survey'};
      break;
    default:
      if (first.count < first.goal && !ship.reported) return {key:'reports'};
  }
}

const goalReasons = {
  builds:'先建官厂，完成第一道诏令的建设要求。',
  melaka:'在马六甲缔约，办妥第一道诏令的外交任务。',
  sale:'苏门答腊收购丝绸，先卖一件换金币。',
  spice:'买一件香料带回刘家港，复命要用。',
  sumatra:'在苏门答腊缔约，再经马六甲返航。',
  envoy:'在这座远港缔约，完成通使西洋。',
  survey:'探索新的外港，推进勘察海道。',
  reports:'已经回到母港，花 1 点行动复命。'
};

function sailingReason(goal, port) {
  if (goal.key === 'builds' && port === 'melaka') return '先去马六甲建官厂，这是第一道诏令的要求。';
  if (goal.key === 'melaka' && port === 'melaka') return '去马六甲缔约，完成首诏的外交任务。';
  if (goal.key === 'returned') return '沿航线回刘家港，带香料复命。';
  if (goal.key === 'envoy') return '向锡兰进发，在远港缔约完成第二诏。';
  if (port === 'sumatra' && goal.port === 'sumatra') return goal.key === 'spice' ? '回苏门答腊买香料，留作复命。' :
    goal.key === 'sale' ? '去苏门答腊，那里高价收购丝绸。' : '去苏门答腊完成缔约。';
  return `经${PORTS[port].name}前往${PORTS[goal.port].name}，继续完成任务。`;
}

// Reuse the computer captain's existing trade policy. The recipient, not the
// active ship, must still have the goods and supplies needed to return.
export function assessTrade(game) {
  const {give,take,to} = game.offer;
  const ship = game.players.find(p => p.id === to);
  const value = side => side.gold + side.supplies * (ship.supplies < 3 ? 1 : .4)
    + side.amount * (TRIBUTES.includes(side.good) ? 4 : 3);
  const reserve = take.amount && TRIBUTES.includes(take.good) && !ship.reported &&
    !TRIBUTES.some(g => (ship.cargo[g] || 0) > (g === take.good ? take.amount : 0));
  const planned = game.version >= 10 && game.round >= 5 ? returnPlan(game,ship).supplies : 0;
  const useful = game.version >= 10 && take.amount && !ship.markets.includes(ship.port) &&
    (PORTS[ship.port].gift === take.good || Object.keys(ship.cargo).length === 1) &&
    take.amount === ship.cargo[take.good];
  const safe = !reserve && !useful && !take.promise && (!take.supplies || ship.supplies - take.supplies + give.supplies >= Math.max(3,planned));
  return {reserve:!!reserve, type:safe && value(give) >= value(take) ? 'accept-offer' : 'decline-offer'};
}

function scoreReplies(game, moves) {
  const {reserve,type} = assessTrade(game);
  return moves.map(item => {
    const action = item.action ?? item;
    const danger = reserve && action.type === 'accept-offer';
    const reason = action.type === 'cancel-offer' ? '撤回后，这次交易不会生效。' :
      danger ? '危险：这会交出最后一件复命方物。' :
      action.type === 'accept-offer' ? '这笔交换可以保留返航所需物资。' :
      reserve ? '拒绝报价，保留最后一件复命方物。' : '保留现有物资，避免不利交换。';
    return {action, reason, danger, score:danger ? -100 : 0, priority:false, tie:Number(action.type === type)};
  });
}

// Accept choices() entries or raw legal actions. The full ranking also exposes warnings
// for actions that should not appear in the shortlist.
export function scoreActions(game, legalActions) {
  if (!game || game.result || !legalActions.length) return [];
  if (game.offer) return scoreReplies(game,legalActions);
  const p = active(game);
  const training = isTutorial(game);
  const goal = nextGoal(game,p);
  const target = goal?.port && homewardRoute(game,p.port,goal.port)[1];
  const ports = signed(game);
  const plan = returnPlan(game,p);
  const remaining = lastRound(game) - game.round + 1;
  const travelRounds = Math.ceil((plan.legs + 3 - game.ap) / 3);
  const short = plan.supplies > p.supplies;
  const due = plan.legs > 0 && remaining <= travelRounds + 1;
  const moves = legalActions.map(item => {
    const action = item.action ?? item;
    return item.action && item.enabled !== undefined ? item : {action,...describe(game,action)};
  }).filter(info => info.enabled !== false);
  const home = moves.some(m => m.action.type === 'sail' && m.action.port === plan.route[1]);
  // A tutorial stop is part of the return journey. Finish it only while there is
  // room for that action, every remaining leg and the report.
  const canFinishStop = training && goal?.port === p.port && remaining > 1 && plan.spare > Number(short);
  const urgent = due && !canFinishStop;
  const surveyed = game.court?.current === 'survey' && new Set(game.players.flatMap(s => s.discoveries));
  const needGoods = !p.reported && !TRIBUTES.some(g => p.cargo[g]) &&
    (game.round < 6 || EDICTS[game.court?.current]?.goods);
  const returned = hasReturned(game,p);
  return moves.map(info => {
    const {action, lastTribute, invitation} = info;
    const {type,port,good} = action;
    const treaty = type === 'pact' || type === 'diplomacy';
    const sailing = type === 'sail';
    const back = sailing && port === plan.route[1];
    const danger = !!lastTribute;
    let score = 0;
    let reason;
    function add(points, text) {
      score += points;
      reason ??= text;
    }
    const advances = (sailing && target && port === target) ||
      (type === 'build' && goal?.key === 'builds') ||
      (treaty && p.port === 'melaka' && (training ? goal?.key === 'melaka' :
        game.court?.current === 'base' && !ports.has('melaka'))) ||
      (treaty && goal?.key === 'envoy' && distant.includes(p.port)) ||
      (type === 'explore' && goal?.key === 'survey' && p.port !== 'melaka' && !surveyed.has(p.port)) ||
      (type === 'sell' && goal?.key === 'sale' && p.port === 'sumatra' && good === 'silk') ||
      (type === 'buy' && goal?.key === 'spice' && p.port === 'sumatra') ||
      (treaty && goal?.key === 'sumatra' && p.port === 'sumatra') ||
      (type === 'report' && goal?.key === 'reports');
    if (advances) {
      const key = treaty && p.port === 'melaka' ? 'melaka' : goal.key;
      add(50,sailing ? sailingReason(goal,port) : goalReasons[key]);
    }
    if (treaty && !ports.has(p.port)) add(30,'这是全队还没签过的新港，缔约能增加港口数。');
    if (type === 'build' && goal?.key === 'builds') add(30,'建厂能推进全队的建设目标。');
    if (type === 'report') add(30,'完成复命，为全队增加一艘复命船。');
    if (treaty && invitation) {
      add(20,`趁邀约有效缔约，额外获得 ${invitation} 声望。`);
      if (!ports.has(p.port)) reason = `在新港应邀缔约，增加全队港数，额外得 ${invitation} 声望。`;
    }
    if (short && type === 'resupply') add(40,'按当前航线，补给不够回家，先补给。');
    if (danger) {
      score -= 100;
      reason = '危险：这会用掉最后一件复命方物。';
    }
    const priority = urgent && (back || (!home && (type === 'resupply' || type === 'relief')));
    if (priority && !danger) reason = back ? '返航时间紧，沿最短航线回母港。' : '补给不足，先补足才能掉头返航。';
    if (!reason) {
      if (type === 'end') reason = p.reported ? '已复命，结束回合等待结算。' :
        returned ? '已经返航，可以结束回合。' : '结束回合，下一轮恢复 3 点行动。';
      else if (type === 'buy' && TRIBUTES.includes(PORTS[p.port].good)) reason = '带一件方物回去，留作复命。';
      else if (type === 'sell') reason = '出售货物，腾出货舱并换取金币。';
      else if (type === 'explore') reason = '探索此港可以获得线索和声望。';
      else if (sailing) reason = `沿相邻航线前往${PORTS[port].name}。`;
      else if (type === 'choose-mission') reason = '选定一封密函后就能起航，不耗行动点。';
      else reason = info.detail || '根据当前船况决定下一步。';
    }
    // Break equal scores by what the ship still needs, never by the order of the route list.
    const tie = type === 'end' && returned ? 9 : type === 'build' && !p.builds ? 8 :
      type === 'buy' && needGoods && TRIBUTES.includes(PORTS[p.port].good) ? 7 :
      type === 'pact' ? 6 : type === 'explore' && !ports.has(p.port) ? 5 :
      sailing && port === 'sumatra' && needGoods ? 4 :
      sailing && !back && !ports.has(port) ? 3 : type === 'sell' ? 2 : type === 'explore' ? 1 : 0;
    return {action,score,reason,danger,priority,tie};
  });
}

export function recommend(game, legalActions) {
  const ranked = scoreActions(game,legalActions);
  const safe = ranked.filter(m => !m.danger);
  const candidates = safe.length ? safe : ranked;
  candidates.sort((a,b) => Number(b.priority) - Number(a.priority) || b.score - a.score || b.tie - a.tie);
  const best = candidates[0];
  if (!best) return [];
  return candidates.filter(m => m.priority === best.priority && m.score === best.score && m.tie === best.tie)
    .slice(0,isTutorial(game) ? 1 : 2)
    .map(({action,reason,score,danger}) => ({action,reason,score,danger}));
}
