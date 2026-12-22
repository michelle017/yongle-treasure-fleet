export const fixedOrder = game => game?.version >= 6;
export const isTutorial = game => game?.mode === 'tutorial';
export const lastRound = game => isTutorial(game) ? 4 : 8;
export const reportFrom = game => isTutorial(game) ? 4 : 6;
export const campaign = game => game?.version >= 4;
export const DEPARTURE_PORT = 'liujiagang';
export const hasDeparture = game => game?.version >= 5;
export const hasChampaRoute = game => game?.version >= 7;
export const homePort = game => hasDeparture(game) ? DEPARTURE_PORT : 'melaka';
export const hasReturned = (game, player) => player.port === homePort(game) &&
  (!hasDeparture(game) || player.returned === true);
export const INVITATION_ROUNDS = [1, 3, 5];
export const INVITATION_REGIONS = [
  ['champa', 'sumatra'],
  ['ceylon', 'calicut'],
  ['hormuz', 'adan', 'mogadishu']
];
export const LETTER_EVENT = 5;
export const LAST_LETTER_ROUND = 6;
export const LETTER_REWARD = 2;

const originalMissions = {
  straits: { name: '海峡互市', text: '与占城、苏门答腊缔约，并在其中任一港卖货。', done: p => p.diplomacy.includes('champa') && p.diplomacy.includes('sumatra') && p.markets.some(id => INVITATION_REGIONS[0].includes(id)) },
  atlas: { name: '经纬海道', text: '探索三个外港，含占城或苏门答腊，以及锡兰或古里。', done: p => p.discoveries.filter(id => id !== 'melaka').length >= 3 && INVITATION_REGIONS.slice(0, 2).every(ports => ports.some(id => p.discoveries.includes(id))) },
  market: { name: '三港商路', text: '在三个不同外港售货，并回港复命。', done: p => p.markets.length >= 3 && p.reported },
  india: { name: '印度洋通使', text: '与锡兰和古里缔约，并探索其中一港。', done: p => INVITATION_REGIONS[1].every(id => p.diplomacy.includes(id)) && INVITATION_REGIONS[1].some(id => p.discoveries.includes(id)) },
  gulf: { name: '波斯湾使节', text: '与忽鲁谟斯缔约，并在忽鲁谟斯探索。', done: p => p.diplomacy.includes('hormuz') && p.discoveries.includes('hormuz') },
  redsea: { name: '西洋礼聘', text: '与亚丁或木骨都束缔约，并在该港探索。', done: p => ['adan','mogadishu'].some(id => p.diplomacy.includes(id) && p.discoveries.includes(id)) }
};
export const WEST = ['calicut','hormuz','adan','mogadishu'];
export const MISSIONS = {
  ...originalMissions,
  emporium: {
    name: '海上商栈', text: '在占城或苏门答腊售货，并在锡兰或古里售货，在其中一座售货港缔约。',
    done: p => INVITATION_REGIONS.slice(0,2).every(ports => ports.some(id => p.markets.includes(id)))
      && p.markets.some(id => INVITATION_REGIONS.slice(0,2).some(ports => ports.includes(id)) && p.diplomacy.includes(id))
  },
  provision: {
    name: '督造粮台', text: '建设两次官厂，并在两个不同外港售货。',
    done: p => p.builds >= 2 && p.markets.length >= 2
  },
  survey: {
    name: '西洋图志', text: '探索四个不同外港，其中至少一港为古里或更西的港口。',
    done: p => p.discoveries.filter(id => id !== 'melaka').length >= 4 && WEST.some(id => p.discoveries.includes(id))
  },
  pilots: {
    name: '海峡引航', text: '探索占城、苏门答腊和锡兰，并回港复命。',
    done: p => ['champa','sumatra','ceylon'].every(id => p.discoveries.includes(id)) && p.reported
  },
  embassy: {
    name: '四方通好', text: '在四个不同外港缔约，含古里或更西至少一港。',
    done: p => p.diplomacy.filter(id => id !== 'melaka').length >= 4 && WEST.some(id => p.diplomacy.includes(id))
  },
  passage: {
    name: '远洋通商', text: '在忽鲁谟斯、亚丁或木骨都束任选一港，在该港售货并缔约。',
    done: p => INVITATION_REGIONS[2].some(id => p.markets.includes(id) && p.diplomacy.includes(id))
  }
};

export const MISSION_GUIDES = {
  straits: [1, '留一件丝绸去苏门答腊卖。'],
  atlas: [1, '抵港后要点探索，路过不计。'],
  market: [1, '留一件方物，回刘家港复命。'],
  emporium: [1, '在售货港顺便办外交。'],
  provision: [1, '两次建设都在马六甲完成。'],
  pilots: [1, '三个港都要探索，别忘复命。'],
  india: [2, '可带香料去锡兰、锡去古里。'],
  gulf: [2, '在古里买瓷器作礼品。'],
  survey: [2, '近海也要探索，古里算西部。'],
  embassy: [3, '沿途缔约，第四约起声望递减。'],
  redsea: [3, '同港完成两项，先算返航补给。'],
  passage: [3, '售货和缔约各用一件，或免礼。']
};
export const BASIC_MISSIONS = Object.keys(MISSIONS).filter(id => MISSION_GUIDES[id][0] === 1);
export const STAGES = [
  { name: '整备启航', start: 1, end: 2, edict: 'base' },
  { name: '扬帆西洋', start: 3, end: 5, edict: 'envoy' },
  { name: '满载而归', start: 6, end: 8, edict: 'tribute' }
];
export const stageOf = round => STAGES.findIndex(stage => round <= stage.end);

export const MISSION_POINTS = 6;
export const missionDone = player => Boolean(MISSIONS[player.mission]?.done(player));

function shuffle(cards, random) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export const DEMAND_BONUS = 2;
export const DEMAND_DECKS = [['melaka','champa','sumatra','ceylon'], WEST];

export function dealDemand(random) {
  const [near, far] = DEMAND_DECKS.map(deck => shuffle([...deck], random));
  return { demand: [near[0], far[0]], nextDemand: [near[1], far[1]] };
}

export function makeCampaign(random, version, beginner = false) {
  const missions = shuffle(beginner ? [...BASIC_MISSIONS] : Object.keys(version >= 8 ? MISSIONS : originalMissions), random);
  const schedule = [];
  for (const round of INVITATION_ROUNDS) {
    const previous = schedule.at(-1);
    schedule.push(INVITATION_REGIONS.map((ports, i) => {
      const eligible = round === 1 ? ports : ports.filter(id => id !== previous[i]);
      return eligible[Math.floor(random() * eligible.length)];
    }));
  }
  return { missions, schedule };
}

export function drawLetterPort(events, schedule, random) {
  const round = events.indexOf(LETTER_EVENT) + 2;
  if (round < 2 || round > LAST_LETTER_ROUND) return null;
  const region = INVITATION_ROUNDS.findLastIndex(start => start <= round);
  const ports = INVITATION_REGIONS[region].filter(id => id !== schedule[region][region]);
  return ports[Math.floor(random() * ports.length)];
}

export const invitationPorts = game => game.letterInvitation ? [...game.invited, game.letterInvitation] : game.invited;

export function invitationValue(port, game) {
  if (game?.letterInvitation === port) return LETTER_REWARD;
  return port === 'mogadishu' ? 4 : 3;
}

export function relation(game, port) {
  const state = game.relations?.[port];
  return {
    allied: Boolean(state?.allied),
    pending: Boolean(state && !state.allied),
    busy: !fixedOrder(game) && state?.lastRound === game.round,
    closing: fixedOrder(game) && state?.lastRound === game.round && game.invited.includes(port) && !game.claimedInvitations.includes(port),
    invited: Boolean(game.letterInvitation && game.letterInvitation === port)
      || Boolean(game.invited?.includes(port) && !game.claimedInvitations.includes(port))
  };
}
