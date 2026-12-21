export const fixedOrder = game => game?.version >= 6;
export const campaign = game => game?.version >= 4;
export const DEPARTURE_PORT = 'liujiagang';
export const hasDeparture = game => game?.version >= 5;
export const homePort = game => hasDeparture(game) ? DEPARTURE_PORT : 'melaka';
export const hasReturned = (game, player) => player.port === homePort(game) &&
  (!hasDeparture(game) || player.returned === true);
export const INVITATION_ROUNDS = [1, 3, 5];
export const INVITATION_REGIONS = [
  ['champa', 'sumatra'],
  ['ceylon', 'calicut'],
  ['hormuz', 'adan', 'mogadishu']
];

export const MISSIONS = {
  straits: { name: '海峡互市', text: '与占城、苏门答腊缔约，并在其中任一港卖货。', done: p => p.diplomacy.includes('champa') && p.diplomacy.includes('sumatra') && p.markets.some(id => INVITATION_REGIONS[0].includes(id)) },
  atlas: { name: '经纬海道', text: '探索三个外港，含占城或苏门答腊，以及锡兰或古里。', done: p => p.discoveries.filter(id => id !== 'melaka').length >= 3 && INVITATION_REGIONS.slice(0, 2).every(ports => ports.some(id => p.discoveries.includes(id))) },
  market: { name: '三港商路', text: '在三个不同外港售货，并回港复命。', done: p => p.markets.length >= 3 && p.reported },
  india: { name: '印度洋通使', text: '与锡兰和古里缔约，并探索其中一港。', done: p => INVITATION_REGIONS[1].every(id => p.diplomacy.includes(id)) && INVITATION_REGIONS[1].some(id => p.discoveries.includes(id)) },
  gulf: { name: '波斯湾使节', text: '与忽鲁谟斯缔约，并在忽鲁谟斯探索。', done: p => p.diplomacy.includes('hormuz') && p.discoveries.includes('hormuz') },
  redsea: { name: '西洋礼聘', text: '与亚丁或木骨都束缔约，并在该港探索。', done: p => ['adan','mogadishu'].some(id => p.diplomacy.includes(id) && p.discoveries.includes(id)) }
};
export const MISSION_POINTS = 6;
export const missionDone = player => Boolean(MISSIONS[player.mission]?.done(player));

export function makeCampaign(random) {
  const missions = Object.keys(MISSIONS);
  for (let i = missions.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [missions[i], missions[j]] = [missions[j], missions[i]];
  }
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

export function invitationValue(port) {
  return port === 'mogadishu' ? 4 : 3;
}

export function relation(game, port) {
  const state = game.relations?.[port];
  return {
    allied: Boolean(state?.allied),
    pending: Boolean(state && !state.allied),
    busy: !fixedOrder(game) && state?.lastRound === game.round,
    closing: fixedOrder(game) && state?.lastRound === game.round && game.invited.includes(port) && !game.claimedInvitations.includes(port),
    invited: Boolean(game.invited?.includes(port) && !game.claimedInvitations.includes(port))
  };
}
