import { fixedOrder } from './campaign.js';
// Names in the Ming histories are transcriptions. Titles stand in for unnamed rulers.
// Conditions are game fiction. Both forms of audience spend one action and share a port stamp.
export const LEADERS = {
  melaka: { name: '拜里迷苏剌', title: '满剌加国王', offer: '共建仓廒', need: '本船建过官厂', accepts: p => p.builds > 0 },
  champa: { name: '占巴的赖', title: '占城国王', offer: '开设互市', need: '本船在占城售过货', accepts: p => p.markets.includes('champa') },
  sumatra: { name: '宰奴里阿必丁', title: '苏门答剌国王', offer: '海峡通行', need: '全队已与马六甲缔约', sharedNeed: '轮初马六甲已是友港', accepts: (_, ports) => ports.has('melaka') },
  ceylon: { name: '亚烈苦奈儿', title: '锡兰山首领', offer: '勘察锚地', need: '本船探索过锡兰', accepts: p => p.discoveries.includes('ceylon') },
  calicut: { name: '沙米的喜', title: '古里国王', offer: '会同诸使', need: '全队已与三港缔约', sharedNeed: '轮初已有三个友港', accepts: (_, ports) => ports.size >= 3 },
  hormuz: { name: '忽鲁谟斯国王', title: '波斯湾', offer: '商路担保', need: '本船在两个外港售过货', accepts: p => p.markets.length >= 2 },
  adan: { name: '阿丹国王', title: '阿拉伯海', offer: '交换海图', need: '本船探索过两个外港', accepts: p => p.discoveries.filter(id => id !== 'melaka').length >= 2 },
  mogadishu: { name: '木骨都束国王', title: '东非海岸', offer: '联港护航', need: '全队已与亚丁缔约', sharedNeed: '轮初亚丁已是友港', accepts: (_, ports) => ports.has('adan') }
};
export const WEST = ['calicut','hormuz','adan','mogadishu'];
export const portGoal = count => [4,5,5,6][count - 2];
export const signed = game => new Set(game.players.flatMap(p => p.diplomacy));
// Shared waivers use the alliances confirmed at the last round boundary.
export const allies = game => fixedOrder(game)
  ? new Set(Object.keys(game.relations).filter(id => game.relations[id].allied))
  : signed(game);
export const requirement = (game, leader) => fixedOrder(game) && leader.sharedNeed || leader.need;
export const council = game => game?.version >= 3;
export const ROLE_RULES = [
  '开局多 1 补给。前四轮每轮首次航行少耗 1 补给',
  '开局多 1 金币。每次出售多得 1 金币',
  '首次缔约额外获得 1 声望',
  '首次探索额外获得 1 声望',
  '建设只花 1 金币'
];
export function dealRoles(random) {
  const roles = [0,1,2,3,4];
  for (let i = 0; i < roles.length - 1; i++) {
    const j = i + Math.floor(random() * (roles.length - i));
    [roles[i],roles[j]] = [roles[j],roles[i]];
  }
  return roles;
}

export const returnsGold = id => id === 'adan' || id === 'hormuz';
export function award(id, base, pact = false) {
  const full = base + (id === 'champa' ? 1 : returnsGold(id) ? -1 : 0);
  return full - Number(pact);
}
export const startingGold = role => role === 1 ? 9 : 8;
export const reportGoal = game => Math.ceil(game.players.length / 2);
export const startingSupplies = role => role === 0 ? 6 : 5;
