import { council, reportGoal } from './leaders.js';
import { hasDeparture, hasReturned, isTutorial, reportFrom } from './campaign.js';
// The court is a deterministic non-player role, shared by the server and the tabletop rules.
export const HISTORY = '永乐三年（1405），明成祖朱棣命郑和等出使西洋。满剌加（今马六甲）是船队储货、补给和候风的据点。';
export const SCENARIO = '本局把永乐年间多次远航合为八轮，从满剌加集结开始。诏令、对白与赏赐均为游戏创作。';
export const TRIBUTES = ['spice', 'gem', 'porcelain', 'pearl', 'frankincense'];
export const distant = ['ceylon', 'calicut', 'hormuz', 'adan', 'mogadishu'];
const chart = '探索过至少两个外港';
const gift = '交出一件香料、宝石、瓷器、珍珠或乳香';
export const EDICTS = Object.freeze({
  base: {
    name: '立厂满剌加', stage: 1, rounds: '1–2', due: 2, reward: '全员补给 +2，上限 8',
    line: '先与满剌加通好，备足粮秣，方可远航。',
    task: '在马六甲外交至少一次，官厂建设总次数达到玩家人数。'
  },
  envoy: {
    name: '通使西洋', stage: 2, rounds: '3–5', due: 5, reward: '全员金币 +2',
    line: '遣使携礼，往西洋诸国修好。',
    task: '在锡兰、古里、忽鲁谟斯、亚丁或木骨都束完成一次外交。'
  },
  survey: {
    name: '勘察海道', stage: 2, rounds: '3–5', due: 5, reward: '全员金币 +2',
    line: '后勤未齐，先探明海道，使后船有所依循。',
    task: '全队合计探索三个不同外港。马六甲和刘家港不计入外港。'
  },
  tribute: {
    name: '进呈方物', stage: 3, rounds: '6–8', due: 8, reward: '呈交者声望 +3',
    line: '前奏已阅。择一件西洋方物，随船带回。',
    task: '一支船队返回母港复命，' + gift + '。', goods: true
  },
  atlas: {
    name: '呈报海图', stage: 3, rounds: '6–8', due: 8, reward: '呈交者声望 +3',
    line: '远使未成，尚可将沿途所见绘图呈报。',
    task: '一支' + chart + '的船队返回母港复命，保留线索。', map: true
  },
  amends: {
    name: '将功补过', stage: 3, rounds: '6–8', due: 8, reward: '御印两枚，呈交者声望 +3',
    line: '两诏未成。若能图物并呈，准尔等将功补过。',
    task: '同一支' + chart + '的船队返回母港复命，' + gift + '。', goods: true, map: true
  }
});

export function newCourt() {
  return { current: 'base', verdicts: [], report: null };
}

export function sealCount(court) {
  return court.verdicts.reduce((n, v) => n + v.seals, 0);
}

export function foreignCharts(player) {
  return player.discoveries.filter(id => id !== 'melaka').length;
}

// The learner's own cargo and stamps count. The escort cannot finish the lesson for them.
export function tutorialGoals(game, player = game.players[0]) {
  const task = (key, label, port, done) => ({key, label, port, count:Number(!!done), goal:1});
  return [
    task('builds', '在马六甲建厂', 'melaka', player.builds),
    task('melaka', '与马六甲缔约', 'melaka', player.diplomacy.includes('melaka')),
    task('sale', '在苏门答腊卖丝绸', 'sumatra', player.lesson.soldSilk),
    task('spice', '备好一件香料', 'sumatra', player.cargo.spice || player.reported),
    task('sumatra', '与苏门答腊缔约', 'sumatra', player.diplomacy.includes('sumatra')),
    task('returned', '回到刘家港', 'liujiagang', hasReturned(game,player)),
    task('reports', '交香料复命', 'liujiagang', player.reported)
  ];
}

export function progress(game) {
  if (isTutorial(game)) return tutorialGoals(game);
  const { players, court } = game;
  const entry = (label, count, goal = 1) => ({ label, count, goal });
  switch (court.current) {
    case 'base':
      return [
        entry('马六甲外交', players.filter(p => p.diplomacy.includes('melaka')).length),
        entry('官厂建设', players.reduce((n, p) => n + p.builds, 0), players.length)
      ];
    case 'envoy':
      return [entry('远港外交', new Set(players.flatMap(p => p.diplomacy).filter(port => distant.includes(port))).size)];
    case 'survey':
      return [entry('已探索外港', new Set(players.flatMap(p => p.discoveries).filter(port => port !== 'melaka')).size, 3)];
    default:
      return council(game) ? [entry(hasDeparture(game) ? '刘家港复命' : '马六甲复命', players.filter(p => p.reported).length, reportGoal(game))]
        : [entry('马六甲复命', court.report ? 1 : 0)];
  }
}

export function reportReason(game, player, good) {
  if (!game.court || game.round < reportFrom(game)) return isTutorial(game) ? '第 4 轮可复命' : '第六轮起可复命';
  if (council(game) ? player.reported : game.court.report) return '已复命';
  const edict = EDICTS[game.court.current];
  if (!hasReturned(game, player)) return hasDeparture(game) ? '请返回刘家港' : '请返回马六甲';
  if (isTutorial(game) && good !== 'spice') return '教学局需要一件香料';
  if (edict.map && foreignCharts(player) < 2) return '需亲自探索两个外港';
  if (edict.goods && (!TRIBUTES.includes(good) || !player.cargo[good])) return '缺少诏令要求的方物';
  return '';
}

export function spendsLastTribute(game, player, good) {
  const edict = EDICTS[game.court?.current];
  return Boolean(edict && !player.reported && (game.round < 6 || edict.goods)
    && TRIBUTES.includes(good) && player.cargo[good] === 1
    && TRIBUTES.every(id => id === good || !player.cargo[id]));
}

// Check at the end of the last seat's turn, before changing rounds or scoring.
export function reviewCourt(game) {
  if (isTutorial(game)) return;
  const court = game.court;
  if (!court) return; // Pre-expansion rooms keep their original victory conditions.
  const id = court.current;
  const edict = EDICTS[id];
  if (game.round !== edict.due || court.verdicts.length >= edict.stage) return;
  const passed = progress(game).every(t => t.count >= t.goal);
  const seals = passed ? (id === 'amends' ? 2 : 1) : 0;
  court.verdicts.push({ id, seals });
  if (edict.stage === 1) {
    if (passed) for (const player of game.players) player.supplies = Math.min(8, player.supplies + 2);
    court.current = passed || game.mode === 'beginner' ? 'envoy' : 'survey';
  } else if (edict.stage === 2) {
    if (passed) for (const player of game.players) player.gold += 2;
    court.current = passed || game.mode === 'beginner' ? 'tribute' : sealCount(court) ? 'atlas' : 'amends';
  }
  return {
    title: '永乐帝批复 · ' + edict.name + (passed ? '已成' : '未成'),
    detail: (passed ? '获御印 ×' + seals + '。' + (edict.stage < 3 ? edict.reward + '。' : '') : '未获御印。')
      + (edict.stage < 3 ? '新诏「' + EDICTS[court.current].name + '」' + EDICTS[court.current].line : '')
  };
}

// Historical vignettes from the China Maritime Museum's seven voyages chronology.
export const VOYAGES = {
  melaka: '永乐七年至九年，郑和第三次下西洋。船队在满剌加设官厂，储粮、修船、等候季风。',
  champa: '永乐三年，郑和首次下西洋。船队从刘家港出发，经福建海域抵达占城。',
  sumatra: '明代称此地为苏门答剌。这里和满剌加一样，设有供船队补给和集结的官厂。',
  ceylon: '郑和在锡兰留下的布施碑上，刻有中文、泰米尔文和波斯文。',
  calicut: '首次下西洋时，郑和奉命在古里册封当地国王，建亭立碑。',
  hormuz: '永乐十一年至十三年，郑和第四次下西洋，航路延伸到波斯湾的忽鲁谟斯。',
  adan: '明代称亚丁为阿丹。第六次下西洋时，船队奉命护送包括阿丹在内的多国使臣返乡。',
  mogadishu: '永乐十五年至十七年，郑和第五次下西洋，抵达东非港口木骨都束。'
};
