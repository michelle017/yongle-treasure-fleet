import { INVITATION_ROUNDS, relation } from './campaign.js';

// One face-up replacement for the corresponding regular invitation. The
// signatory may be a neighbouring ruler, but the audience stays in port.
function letter(port, title, line, when, condition, prize, value, signer = port) {
  const unit = {gold:'金币',supplies:'补给',fame:'声望'}[prize];
  return {port, signer, title, line, when, condition, prize, value, unit,
    text:when+'，另得 '+value+' '+unit+'。'};
}

export const DISPATCHES = Object.freeze({
  fair: letter('champa','开埠互市','先让两地商人开市，再来相见。','持占城商票','sold','gold',2),
  pilots: letter('champa','浅滩引航','绘下礁石的位置，我派熟水的舟人引航。','已探索占城','charted','supplies',1),
  convoy: letter('champa','海峡会船','在占城会齐，结伴来我满剌加。','免礼缔约','pact','gold',1,'melaka'),
  silk: letter('sumatra','丝路新约','带来大明的丝绸，换我港中粮水。','献丝绸缔约','gift','supplies',1),
  exchange: letter('sumatra','香市开张','请在我的港口留下第一笔买卖。','持苏门答腊商票','sold','fame',1),
  depot: letter('sumatra','仓廒相济','两港既已通好，便从官仓拨粮。','轮初马六甲是友港','melaka','supplies',1,'melaka'),
  anchorage: letter('ceylon','勘定锚地','岸外暗流汹涌，请先探明锚地。','已探索锡兰','charted','gold',2),
  spices: letter('ceylon','香料之礼','献上南洋的香料，换取回程的粮水。','献香料缔约','gift','supplies',1),
  bazaar: letter('calicut','万国商会','请出示沿途的商票，入席共议。','持至少两张商票','markets','fame',1),
  councils: letter('calicut','四海会盟','诸港若已相通，我愿为使团备粮。','轮初至少三个友港','allies','supplies',1),
  porcelain: letter('hormuz','瓷器重赏','瓷器远渡万里，今日可入王庭。','献瓷器缔约','gift','gold',3),
  credit: letter('hormuz','商路担保','海商既肯作保，我也献上粮水。','持至少两张商票','markets','supplies',1),
  atlas: letter('adan','海道图志','请让我一观东来航路，不必留下图卷。','持至少两条外港线索','charts','supplies',1),
  passage: letter('adan','红海使节','请让我的使臣随船东行。','迎使同行','envoy','gold',3),
  escort: letter('mogadishu','联港护航','若亚丁已与贵国通好，我愿遣舟护航。','轮初亚丁是友港','adan','supplies',2),
  coast: letter('mogadishu','东非海图','请把这片海岸绘进归航的图卷。','已探索木骨都束','charted','fame',1)
});

export const hasDispatches = game => game?.version >= 12 && game.mode === 'standard';

export function dealDispatches(schedule, random) {
  const ids = schedule.map((ports,i)=>{
    const pool = Object.keys(DISPATCHES).filter(id=>DISPATCHES[id].port === ports[i]);
    return pool[Math.floor(random()*pool.length)];
  });
  return {dispatchId:ids[0],dispatchSchedule:ids};
}

export function currentDispatch(game) {
  if (!hasDispatches(game)) return null;
  const card = DISPATCHES[game.dispatchId];
  const phase = INVITATION_ROUNDS.findLastIndex(start=>game.round>=start);
  if (!card || card.port !== game.invited[phase] || !relation(game,card.port).invited) return null;
  return card;
}

// Conditions use the acting ship's physical pieces or public, confirmed
// alliances. A later seat cannot benefit from a treaty signed this round.
export function dispatchPrize(game, player, action) {
  const card = currentDispatch(game);
  if (!card || player.port !== card.port || player.diplomacy.includes(card.port) ||
      !['diplomacy','pact'].includes(action.type)) return null;
  const met = () => {
    switch(card.condition) {
      case 'sold': return player.markets.includes(card.port);
      case 'charted': return player.discoveries.includes(card.port);
      case 'gift': return action.type === 'diplomacy';
      case 'pact': return action.type === 'pact';
      case 'envoy': return action.variant === 'envoy';
      case 'markets': return player.markets.length >= 2;
      case 'charts': return player.discoveries.filter(p=>p!=='melaka').length >= 2;
      case 'allies': return Object.values(game.relations).filter(r=>r.allied).length >= 3;
      case 'melaka':
      case 'adan': return game.relations[card.condition]?.allied;
    }
  };
  if (!met()) return null;
  const space = 8 - player.supplies + (action.variant === 'envoy' ? 2 : 0);
  const amount = card.prize === 'supplies' ? Math.min(space,card.value) : card.value;
  return {id:game.dispatchId, title:card.title, [card.prize]:amount, text:'国书「'+card.title+'」'+
    (amount ? '含 '+amount+' '+card.unit : '补给已满')};
}
