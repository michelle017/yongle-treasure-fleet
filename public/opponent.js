import { currentDispatch } from './dispatches.js';
import { canHost, chronicles, envoyPort, farOrder, squall, active, cargoCount, describe, receiptGoal, neighbors, PORTS, returnPlan, DEPARTURE_PORT } from './game.js';
import { EDICTS, TRIBUTES } from './court.js';
import { MISSION_GUIDES, missionDone, relation } from './campaign.js';
import { allies, portGoal } from './leaders.js';

export const decisionSeat = game => game && !game.result ? game.offer?.to ?? active(game).id : null;

export const CHAMPA_HINT = '前四船都在马六甲。建议先去占城缔约，帮全队多覆盖一港。';
export const shouldCoverChampa = game => game.version >= 13 && game.mode === 'standard' &&
  game.round === 1 && game.players.length === 5 && game.turn === 4 &&
  active(game).port === DEPARTURE_PORT && !active(game).returned &&
  game.players.slice(0,4).every(ship => ship.port === 'melaka');

// Generate candidates only for the seat that can act. Both automated and MCP
// captains use the same rule engine as the browser, including free actions.
export function choices(game, id) {
  if (!game || game.result) return [];
  if (game.offer) {
    const types = game.offer.to === id ? ['accept-offer','decline-offer'] :
      game.offer.from === id ? ['cancel-offer'] : [];
    return types.map(type => ({ action:{type} }));
  }
  const p = active(game);
  if (p.id !== id) return [];
  const actions = p.missionChoices ? p.missionChoices.map(mission => ({type:'choose-mission',mission})) : [
    ...(game.version >= 10 && p.role === 4 ? game.players.map(ship=>({type:'repair',to:ship.id})) : []),
    ...(chronicles(game) && game.round <= 2 ? [{type:'build',variant:'granary'}] : []),
    ...(canHost(game,p.port) ? ['pact','diplomacy'].map(type=>({type,variant:'envoy'})) : []),
    ...neighbors(p.port,game).flatMap(port => [{type:'sail',port},
      ...(squall(game) ? Object.keys(p.cargo).map(good=>({type:'sail',variant:'lighten',port,good})) : [])]),
    ...['build','explore','pact','diplomacy','buy','resupply','relief','end'].map(type => ({type})),
    ...Object.keys(p.cargo).map(good => ({type:'sell',good})),
    ...(EDICTS[game.court.current].goods ? TRIBUTES : [undefined]).map(good => ({type:'report',good}))
  ];
  return actions.map(action => ({action,...describe(game,action)})).filter(info => info.enabled);
}

// Suggestions use public stock, not another captain's letter or next event.
export function tradeIdeas(game) {
  const p = active(game);
  if (!(game.version >= 10) || game.offerMade || game.offer || p.port === DEPARTURE_PORT ||
      p.missionChoices || game.result) return [];
  const ideas = [];
  const plan = returnPlan(game,p);
  const shortage = game.round >= 5 ? plan.supplies - p.supplies : 1 - p.supplies;
  const market = PORTS[p.port];
  const card = currentDispatch(game);
  const seekGift = card?.port === p.port && card.condition === 'gift' && !p.diplomacy.includes(p.port)
    && (!p.cargo[market.gift] || describe(game,{type:'diplomacy'}).lastTribute);
  const canSell = Object.keys(p.cargo).some(g=>g !== market.good && !describe(game,{type:'sell',good:g}).lastTribute);
  const needSale = p.port !== 'melaka' && !p.markets.includes(p.port) && !canSell && plan.spare > 0;
  for (const other of game.players) {
    if (other.port !== p.port || other === p) continue;
    const offer = (gold,take,reason) => {
      if (p.gold >= gold) ideas.push({reason,action:{type:'offer',to:other.id,give:{gold},take}});
    };
    const reserve = game.round >= 5 ? returnPlan(game,other).supplies : 3;
    const available = Math.min(2,other.supplies - Math.max(3,reserve),8-p.supplies);
    if (shortage > 0 && available > 0) {
      offer(1,{supplies:Math.min(available,shortage)},'补足航程');
    }
    if (cargoCount(p) >= 4 || plan.spare < 1) continue;
    // Buy only a spare gift. Neither side should give up its last tribute.
    if (seekGift && other.cargo[market.gift] &&
        (!TRIBUTES.includes(market.gift) || TRIBUTES.some(g=>other.cargo[g] > Number(g===market.gift)))) {
      offer(TRIBUTES.includes(market.gift) ? 4 : 3,{good:market.gift,amount:1},'备国书礼品');
    }
    const goods = Object.keys(other.cargo).filter(id=>id!==market.good && !TRIBUTES.includes(id));
    const good = goods.includes(market.gift) ? market.gift : goods[0];
    if (!good || p.cargo[good]) continue;
    if (needSale || (game.demand?.includes(p.port) && good===market.gift && !p.demandSales.includes(p.port))) {
      offer(3,{good,amount:1},needSale ? '争取商票' : '响应求购');
    }
  }
  return ideas;
}

function tradeReply(game) {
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
  return {type:safe && value(give) >= value(take) ? 'accept-offer' : 'decline-offer'};
}

// No lookahead into event decks, future invitations or another captain's letter.
export function computerAction(game) {
  if (game.offer) return tradeReply(game);
  const p = active(game);
  const moves = choices(game,p.id);
  const can = (type,port) => moves.find(m => !m.action.variant && m.action.type === type && (!port || m.action.port === port))?.action;
  const count = game.players.length;
  const end = {type:'end'};
  if (p.missionChoices) {
    const affinity = [['india','gulf','passage'],['market','emporium'],['embassy','redsea'],['atlas','survey','pilots'],['provision']][p.role];
    // Role affinity breaks close calls. A visible Champa invitation also
    // pays for the exploration already required by the pilots' letter.
    const rank = id => MISSION_GUIDES[id][0] - (affinity.includes(id) ? (game.version >= 9 ? .5 : 2) : 0)
      - Number(game.version >= 9 && id === 'pilots' && relation(game,'champa').invited);
    return {type:'choose-mission',mission:[...p.missionChoices].sort((a,b) => rank(a)-rank(b))[0]};
  }
  const card = currentDispatch(game);
  const at = p.port;
  const mission = p.mission;
  const merchant = ['market','emporium','provision'].includes(mission);
  if (at === DEPARTURE_PORT) {
    if (p.returned) return can('report') || end;
    const required = ['pilots','straits'].includes(mission);
    // A five-player fleet needs six distinct treaties. Cover the strait when
    // this captain can also earn a mission stamp or a clue there.
    // Atlas can map Sumatra, Ceylon and Calicut together. Leave the coastal
    // opening for the letters that benefit from visiting Champa itself.
    const coastalSurvey = mission === 'survey' || (game.version < 9 && mission === 'atlas');
    const opportunity = relation(game,'champa').invited &&
      (coastalSurvey || ['embassy','emporium'].includes(mission) || (p.role === 2 && mission === 'market'));
    const coverStrait = count === 5 && (coastalSurvey || mission === 'emporium' || shouldCoverChampa(game));
    const moving = game.players.filter(ship=>ship.port !== DEPARTURE_PORT);
    const dispatchStop = count < 5 && card?.port === 'champa' &&
      (!moving.length || moving.some(ship=>ship.port === 'melaka')) &&
      (card.condition === 'sold' && mission === 'market' || card.condition === 'charted' && mission === 'atlas');
    const coverFactory = card?.port === 'champa' && moving.length === count-1 && moving.every(ship=>ship.port === 'champa');
    const coastal = (required || !coverFactory && (opportunity || coverStrait || dispatchStop)) && can('sail','champa');
    return coastal || can('sail','melaka') || end;
  }

  const plan = returnPlan(game,p);
  const light = moves.filter(m => m.action.variant === 'lighten' && !m.lastTribute);
  const spare = plan.spare - Math.ceil(Math.max(0,plan.supplies - p.supplies - Number(light.length > 0)) / 3);
  const hasGift = TRIBUTES.some(g => p.cargo[g]);
  const needGift = !hasGift && (game.round < 6 || EDICTS[game.court.current].goods);
  const sell = moves.filter(m => m.action.type === 'sell' && !m.lastTribute)
    .sort((a,b) => b.price - a.price)[0]?.action;
  // If a resupply action would cost the report, request free relief first.
  const sail = next => (plan.supplies > p.supplies && light.find(m=>m.action.port === next)?.action) ||
    can('sail',next) || (plan.spare <= 0 && can('relief')) ||
    can('resupply') || can('relief') || sell || end;
  const home = () => sail(plan.route[1]);
  const explore = can('explore');
  const gift = moves.find(m => m.action.type === 'diplomacy' && !m.action.variant && !m.lastTribute)?.action;
  const pact = can('pact') || gift;
  const buy = can('buy');
  const build = can('build');
  const visited = id => p.diplomacy.includes(id) || p.discoveries.includes(id);
  const invited = relation(game,at).invited;
  // Use the alliances confirmed at round start for every seat.
  const signedPorts = allies(game);

  // Read only the current public letter. A side trip must still leave time
  // for a return and a report. Keep the last tribute and existing mission.
  if (card?.port === 'mogadishu' && at === 'mogadishu' && !p.diplomacy.includes(at) && !p.relief) {
    if (!pact && explore && plan.spare >= 2) return explore;
    if (pact && plan.spare >= 1 && p.supplies+4 >= plan.supplies) return pact;
  }
  if (card && spare > 0 && at === card.port && !p.diplomacy.includes(at)) {
    if (card.condition === 'gift' && !gift && p.gold >= 5 && hasGift) {
      const request = tradeIdeas(game).find(m=>m.action.take.good===PORTS[at].gift);
      if (request) return request.action;
    }
    const paid = moves.find(m=>m.prize && !m.lastTribute && !m.action.variant);
    if (card.condition === 'sold' && !p.markets.includes(at) && sell && game.ap >= 2 &&
        !(at === 'champa' && mission === 'pilots')) return sell;
    if (card.condition === 'charted' && at !== 'ceylon' && explore && spare >= 2 && !(at === 'champa' && mission === 'straits')) return explore;
    const wantFood = p.supplies <= 5 && !merchant && (at !== 'sumatra' || !p.diplomacy.includes('melaka'));
    if (paid && (card.condition === 'sold' || card.condition === 'gift' && (card.prize === 'gold' || wantFood))) return paid.action;
    if (at === 'calicut' && paid && !['redsea','gulf'].includes(mission)) return paid.action;
    if (at === 'mogadishu' && !pact && explore && plan.spare >= 2) return explore;
  }
  if (card?.port === 'ceylon' && at === 'sumatra' && card.condition === 'gift' &&
      p.cargo.spice === 1 && buy && p.gold >= 4 && !merchant && p.supplies <= 5 && !visited('ceylon') && game.round === 3) return buy;
  if (card?.port === 'calicut' && at === 'ceylon' && game.round === 4 && game.ap === 2 &&
      signedPorts.size >= 3 && p.markets.length >= 2 && (card.condition === 'markets' || p.supplies < 4) &&
      !visited('calicut') && !['pilots','atlas','survey','india'].includes(mission) &&
      can('sail','calicut')) return can('sail','calicut');

  if (game.version >= 10) {
    const repairs = moves.filter(m=>m.action.type === 'repair');
    const self = repairs.find(m=>m.action.to === p.id);
    if (self && (p.supplies === 0 || (game.round >= 5 && plan.supplies > p.supplies))) return self.action;
    const aid = repairs.find(m=>m.action.to !== p.id);
    if (aid && (p.supplies >= 3 || p.supplies >= plan.supplies)) return aid.action;
    const tickets = game.players.reduce((total,ship)=>total+ship.markets.length,0);
    const tradeHere = at !== 'melaka' && !p.markets.includes(at) &&
      (merchant || mission === 'straits' || mission === 'passage' || tickets < receiptGoal(game));
    const demandHere = game.demand?.includes(at) && !p.demandSales.includes(at);
    if (game.offerMade && spare > 0 && sell && (tradeHere || (demandHere && sell.good === PORTS[at].gift))) return sell;
    const idea = tradeIdeas(game).find(({action:{take}})=>
      take.supplies || (spare > 0 && (tradeHere || (demandHere && take.good === PORTS[at].gift))));
    if (idea) return idea.action;
  }
  if (chronicles(game) && game.round >= 5) {
    const west = envoyPort(game);
    const order = farOrder(game);
    const welcome = moves.find(m=>m.action.variant === 'envoy' && !m.lastTribute);
    const receipts = game.players.reduce((sum,ship)=>sum+ship.markets.length,0);
    const short = receipts < receiptGoal(game);
    if (short && spare > 0 && sell && !p.markets.includes(at) && at !== 'melaka' &&
        (!p.markets.length || (merchant && !invited))) return sell;
    // Reach the East African invitation via Adan only with a tribute,
    // a relief option and enough actions for the detour.
    if (card?.port === 'mogadishu' && game.round === 5 && !visited('mogadishu') &&
        !['gulf','india','passage'].includes(mission) && hasGift && !p.relief) {
      const covered = !short || (p.markets.length && mission !== 'redsea');
      const canSkip = game.ap === 3 && merchant;
      if (at === 'calicut' && covered && !visited('adan') && plan.spare >= 6 && p.supplies >= 4 &&
          (signedPorts.has(at) || p.diplomacy.includes(at) || canSkip)) return sail('adan');
      if (at === 'adan' && covered && mission !== 'redsea' && plan.spare >= 4 &&
          (card.condition === 'charted' || p.diplomacy.includes('adan'))) return sail('mogadishu');
    }
    // Five captains need six ports. A fleet carrying a western letter
    // should leave Calicut to a nearer ship while a sixth port is missing.
    const distantLetter = ['gulf','redsea','passage','survey'].includes(mission);
    const scout = count === 5 && signedPorts.size < portGoal(count) && (distantLetter || !signedPorts.has('champa') && !merchant);
    if (at === 'calicut' && !scout && !signedPorts.has(at) && !p.diplomacy.includes(at) && spare >= 1 && pact) return pact;
    const special = moves.find(m=>m.action.type==='sell' && m.fame && !m.lastTribute);
    // Only risk the report when the fleet can afford it and our letter doesn't require it.
    const flexible = !['market','pilots'].includes(mission) &&
      game.players.filter(ship=>ship.id!==p.id && (ship.reported || returnPlan(game,ship).spare >= 1)).length >= Math.ceil(count/2);
    if (welcome && (signedPorts.size >= portGoal(count)-1 || p.supplies+1 >= plan.supplies) && spare >= 1 && (p.supplies >= plan.supplies+2 || spare >= 2 ||
        (flexible && !p.relief && p.supplies+1 >= plan.supplies))) return welcome.action;
    if (special && !(scout && at === 'calicut') && spare >= 1 && !(pact && !signedPorts.has(at) && signedPorts.size < portGoal(count) && spare === 1)) return special.action;
    if (spare > 0 && pact && !signedPorts.has(at) && signedPorts.size < portGoal(count) &&
        ['hormuz','adan','mogadishu'].includes(at)) return pact;
    if (at === west && spare >= 1 && pact) return pact;
    if (at === west && invited && !pact && !visited(at) && spare >= 2 && explore) return explore;
    // Protect an early report when the letter is secured. Don't abandon
    // outstanding shared work or ignore a lucrative local audience.
    if (spare >= 3 && spare <= 4 && hasGift && missionDone({...p,reported:true}) &&
        signedPorts.has('calicut') && signedPorts.size >= portGoal(count) && (!invited || !pact) &&
        !short &&
        (!EDICTS[game.court.current].map || p.discoveries.filter(id=>id!=='melaka').length>=2)) return home();
    // Count both legs of the Adan detour. A confirmed alliance lets the
    // captain skip exploration in Mogadishu. Otherwise keep a point to chart it.
    if (card?.port === 'mogadishu' && at === 'adan' && !visited('mogadishu') &&
        !['gulf','passage'].includes(mission) && (mission !== 'redsea' || p.diplomacy.includes(at)) &&
        plan.spare >= (signedPorts.has('adan') ? 4 : 5) && (p.supplies >= 2 || (!short && !p.relief && hasGift)) &&
        (card.condition === 'charted' || p.diplomacy.includes(at) || signedPorts.has(at))) return sail('mogadishu');
    if (at === 'adan' && west === 'mogadishu' && !visited(west) && spare >= 4 &&
        relation(game,west).invited && p.diplomacy.includes(at)) return sail(west);
    if (at === 'calicut' && (!short || p.markets.length) && !['gulf','redsea','passage'].includes(mission) &&
        (count < 5 || signedPorts.has('champa') || signedPorts.size >= 5) &&
        !visited('adan') && !visited('hormuz') && (p.diplomacy.includes(at) || !invited)) {
      const ready = id => id === 'adan' ? p.discoveries.filter(k=>k!=='melaka').length >= 2 : p.markets.length >= 2;
      if (order === 'hormuz' && buy && !p.cargo.porcelain && spare >= 5 && (hasGift || order===west)) return buy;
      if (order !== at && order !== 'mogadishu' && spare >= 4 && p.cargo[PORTS[order].gift] &&
          (TRIBUTES.some(g=>p.cargo[g] > Number(g===PORTS[order].gift)))) return sail(order);
      if (west !== 'mogadishu' && relation(game,west).invited &&
          spare >= (ready(west) ? 4 : 5) && (flexible || spare >= 5)) return sail(west);
    }
  }
  if (game.round >= 5 && spare <= 0) return home();
  if (game.round >= 5 && needGift && TRIBUTES.includes(PORTS[at].good) && buy) return buy;
  if (game.round >= 6 && EDICTS[game.court.current].map &&
      p.discoveries.filter(id => id !== 'melaka').length < 2 && at !== 'melaka' && explore) return explore;
  // Complete scoring sets on the way back before selling spare cargo.
  if (game.round >= 5 && explore && [2,4].includes(p.discoveries.length) &&
      (!merchant || p.markets.length >= 3) && !invited) return explore;
  // Each captain can contribute a ticket without depending on seat order.
  if (game.version >= 9 && game.mode === 'standard' && game.round >= 6 &&
      at !== 'melaka' && !p.markets.length && sell && !invited) return sell;
  if (at === 'champa') {
    const mapping = ['pilots','atlas','survey'].includes(mission);
    if (explore && (mapping || (invited && !merchant && mission !== 'straits'))) return explore;
    if (sell && !p.markets.includes(at) && !mapping && !visited(at)) return sell;
    if (pact) return pact;
    return sail('melaka');
  }
  if (at === 'melaka') {
    if (game.round <= 2 && build && p.supplies <= 3 && !p.builds && chronicles(game)) return {type:'build',variant:'granary'};
    if (game.round <= 2 && build && (!p.builds || mission === 'provision' || (p.role === 4 && game.round === 1))) return build;
    if (pact && (!signedPorts.has(at) || !visited('champa'))) {
      if (!merchant && mission !== 'passage' && p.cargo.silk > 1) return gift || pact;
      return pact;
    }
    if (game.round >= 5 || visited('sumatra')) {
      if (build && (mission === 'provision' || p.builds === 1)) return build;
      if (sell) return sell;
      if (explore) return explore;
      return home();
    }
    if (buy && !p.cargo.tin && ['market','india','emporium'].includes(mission)) return buy;
    return sail('sumatra');
  }

  const frontier = ['hormuz','adan'].includes(at);
  // Allow for the ports on our own route, independent of who moved first.
  const covered = new Set([...signedPorts, ...p.diplomacy, 'melaka','sumatra','ceylon','calicut']);
  const needsWest = covered.size < portGoal(count) && !visited('adan') && !visited('hormuz');
  const charts = p.discoveries.filter(id => id !== 'melaka').length;
  const preferHormuz = p.markets.length >= 2 && (relation(game,'hormuz').invited || signedPorts.has('adan'));
  const far = mission === 'gulf' ? 'hormuz' : mission === 'redsea' ? 'adan' :
    (mission === 'passage' || needsWest || (mission === 'survey' && charts < 4)) ?
      (preferHormuz ? 'hormuz' : 'adan') : null;
  const exploreFirst = at === 'ceylon' || (at === 'sumatra' && ['pilots','atlas','survey'].includes(mission));
  const milestone = at === 'calicut' || frontier;
  if (needGift && at === 'sumatra' && buy) return buy;
  if (at === 'sumatra' && gift && !merchant && !['passage','straits'].includes(mission)) return gift;
  if (at === 'calicut' && far && !visited(far) && spare >= 4) {
    if (far === 'adan' && charts < 2 && explore) return explore;
    if (far === 'hormuz' && p.markets.length < 2 && buy && !p.cargo.porcelain) return buy;
    if (far === 'hormuz' || charts >= 2 || relation(game,'adan').invited) return sail(far);
  }
  if (sell && !p.markets.includes(at) && (merchant || mission === 'straits' || mission === 'passage' || p.gold < 3)) return sell;
  if (explore && (exploreFirst || (invited && !pact))) return explore;
  if (pact && (milestone || invited || !signedPorts.has(at) || !far || ['embassy','straits','india','emporium'].includes(mission))) return pact;
  if (explore && (milestone || ['atlas','survey'].includes(mission) || !pact && !visited(at))) return explore;
  const westward = {sumatra:'ceylon',ceylon:'calicut'}[at];
  if (westward && !visited(westward) && !visited('calicut') && spare >= 3) return sail(westward);
  if (sell && spare >= 2 && (merchant || !p.markets.includes(at))) return sell;
  if (explore && spare >= 2) return explore;
  return home();
}
