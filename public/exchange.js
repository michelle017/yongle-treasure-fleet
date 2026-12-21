import { campaign } from './campaign.js';

export const EXCHANGE_REPLIES = ['accept-offer', 'decline-offer', 'cancel-offer'];

// Only an actual two-way transfer earns the waiver. Subtract like resources
// first so passing a coin back cannot turn a gift into a swap.
export function exchangeCost(game, offer) {
  if (game.version < 10) return 1;
  const {give, take} = offer;
  const net = [give.gold-take.gold, give.supplies-take.supplies];
  if (give.good === take.good) net.push(give.amount-take.amount);
  else net.push(give.amount,-take.amount);
  return net.some(n=>n>0) && net.some(n=>n<0) ? 0 : 1;
}

function bundle(input, goods, ports) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('交易格式有误');
  const quantity = (key, max) => {
    const value = input[key] ?? 0;
    if (!Number.isInteger(value) || value < 0 || value > max) throw new Error('交易数量有误');
    return value;
  };
  const gold = quantity('gold', 99);
  const supplies = quantity('supplies', 8);
  const amount = quantity('amount', 4);
  const good = amount ? input.good : '';
  const promise = input.promise ?? '';
  if ((amount && !Object.hasOwn(goods, good)) || (promise && !Object.hasOwn(ports, promise))) throw new Error('商品或承诺港口有误');
  return { gold, supplies, amount, good, promise };
}

function available(from, to, give, take, capacity) {
  if (from.gold < give.gold || from.supplies < give.supplies || (give.amount && (from.cargo[give.good] ?? 0) < give.amount)) {
    throw new Error(from.name + '的交易物资不足');
  }
  if (from.supplies - give.supplies + take.supplies > 8 || capacity(from) - give.amount + take.amount > 4) {
    throw new Error(from.name + '的补给或货舱将超出上限');
  }
  if (give.promise && from.diplomacy.includes(give.promise)) throw new Error('承诺港口已经缔约');
  if (from.port !== to.port) throw new Error('交易必须在同一港口');
}

export function propose(game, player, action, goods, ports, capacity) {
  if (!campaign(game) || game.offerMade) throw new Error('每回合可提出一次交易');
  const recipient = game.players.find(p => p.id === action.to && p.id !== player.id);
  if (!recipient) throw new Error('请选择另一支船队');
  const give = bundle(action.give, goods, ports);
  const take = bundle(action.take, goods, ports);
  if (game.mode === 'beginner' && (give.promise || take.promise)) throw new Error('新手模式不使用外交承诺');
  const carries = side => side.gold || side.supplies || side.amount;
  if (!carries(give) && !carries(take) && !give.promise && !take.promise) throw new Error('请填写交易内容');
  available(player, recipient, give, take, capacity);
  available(recipient, player, take, give, capacity);
  game.offerMade = true;
  game.offer = { from: player.id, to: recipient.id, give, take };
}

export function reply(game, playerId, type, capacity, adjustCargo) {
  const offer = game.offer;
  if (!offer) throw new Error('该交易已结束');
  if (playerId !== (type === 'cancel-offer' ? offer.from : offer.to)) throw new Error('只有交易对应船队可以操作');
  game.offer = null;
  if (type !== 'accept-offer') return;
  const sender = game.players.find(p => p.id === offer.from);
  const recipient = game.players.find(p => p.id === offer.to);
  const { give, take } = offer;
  available(sender, recipient, give, take, capacity);
  available(recipient, sender, take, give, capacity);
  for (const [player, other, out, incoming] of [[sender, recipient, give, take], [recipient, sender, take, give]]) {
    player.gold += incoming.gold - out.gold;
    player.supplies += incoming.supplies - out.supplies;
    if (out.amount) adjustCargo(player, out.good, -out.amount);
    if (incoming.amount) adjustCargo(player, incoming.good, incoming.amount);
    if (out.promise) game.promises.push({ from: player.id, to: other.id, port: out.promise });
  }
  return { sender, recipient, give, take };
}
