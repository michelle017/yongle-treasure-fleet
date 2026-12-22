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
export { WEST } from './campaign.js';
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
  '首次缔约额外获得 2 金币',
  '首次探索额外获得 1 声望',
  '建厂 1 金。每局可横置一枚官厂，在外港免费修船一次'
];
const ninthRoles = ROLE_RULES.with(4, '建设只花 1 金币');
const earlierRoles = ninthRoles.with(2, '首次缔约额外获得 1 声望');
export const roleRules = game => game && game.version < 9 ? earlierRoles :
  game?.version === 9 ? ninthRoles : ROLE_RULES;

// Optional advice for the rulebook and print sheet, indexed like ROLE_RULES.
export const ROLE_TIPS = [
  {
    title: '把西行拆到两轮',
    missions: ['atlas', 'gulf'],
    play: '本轮已航行过，又只剩 1 点？前 3 轮可先办港务，把下一段留到下轮。例如第 3 轮从马六甲首航去苏门答腊，风平浪静时耗 0 补给。',
    watch: '进出刘家港至少耗 1 补给。第 5 轮起不再减耗。从古里回港再复命，至少留 5 点行动。'
  },
  {
    title: '沿途赚三张商票',
    missions: ['market', 'emporium'],
    play: '马六甲买锡，苏门答腊卖丝绸、买香料，锡兰卖香料，古里卖锡。凑齐三港商票，额外得 3 分。',
    watch: '马六甲售货不算商票。若要进呈方物，留一件香料或在锡兰买宝石。24 金币已拿满金币分。'
  },
  {
    title: '趁邀约还在，先签约',
    missions: ['straits', 'india'],
    play: '若首轮占城有常规邀约，可用 3 点完成航行、探索、免礼缔约。即使别人本轮已应邀，你仍能拿奖励，首约得 6 声望和 2 金币。',
    watch: '首约加成只有一次。献礼能多得声望。要完成海峡互市，记得留丝绸去苏门答腊卖。'
  },
  {
    title: '先凑三条，再看第五条',
    missions: ['atlas', 'survey'],
    play: '沿途探索苏门答腊、锡兰和古里，可完成经纬海道。前三次探索共得 4 声望，三条线索再得 4 分。探索锡兰还能免礼缔约。',
    watch: '马六甲线索计分，但不算外港。第 4 条仍算 4 分。若返航时间够，再拿第 5 条，线索分就升到 7 分。'
  },
  {
    title: '把修船机会留给谁？',
    missions: ['provision'],
    play: '先在马六甲建厂。外港同港船只剩 0 或 1 补给时，可横置一枚官厂，免费给它 2 补给。修自己省行动，修别人你得 1 声望。',
    watch: '每局只能修一次，横置仍计建设。若回程补给够，可先谈好换货再援修。补给紧就留给自己，避免请粮扣分。'
  }
];
const earlierBuilder = {
    title: '先建厂，再免礼',
    missions: ['provision'],
    play: '若队友能与马六甲缔约，首轮直航后连建两次。花 2 金币，得 4 声望和 2 分建厂奖。若没人签，先建一次，再用免礼缔约。',
    watch: '第 2 轮末前核对全队建厂数。个人最多建两次。要完成督造粮台，可在苏门答腊卖丝绸，买香料去锡兰卖。'
};
const earlierInterpreter = {
  ...ROLE_TIPS[2],
  play: '首轮占城有常规邀约时，航行、探索、免礼缔约正好花 3 点。通事首约共得 7 声望。'
};
export const roleTip = (game, role) => game && game.version < 9 && role === 2 ? earlierInterpreter :
  game && game.version < 10 && role === 4 ? earlierBuilder : ROLE_TIPS[role];
export function dealRoles(random) {
  const roles = [0,1,2,3,4];
  for (let i = 0; i < roles.length - 1; i++) {
    const j = i + Math.floor(random() * (roles.length - i));
    [roles[i],roles[j]] = [roles[j],roles[i]];
  }
  return roles;
}

export const returnsGold = id => id === 'adan' || id === 'hormuz';
export const giftBonus = game => game?.version >= 13 && game.mode === 'standard' ? 1 : 0;
export function award(id, base, pact = false, game) {
  const full = base + (id === 'champa' ? 1 : returnsGold(id) ? -1 : 0);
  return pact ? full - 1 : full + giftBonus(game);
}
export const startingGold = role => role === 1 ? 9 : 8;
export const reportGoal = game => Math.ceil(game.players.length / 2);
export const startingSupplies = role => role === 0 ? 6 : 5;
