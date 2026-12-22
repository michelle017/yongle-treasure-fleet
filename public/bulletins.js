// Compare confirmed snapshots, never UI renders. Each item links to its live detail panel.
import { currentDispatch } from './dispatches.js';
import { chapter, farOrder, active, GOODS, currentEvent, describe, factoryActive, hasReturned, homePort, objectives, PORTS, wind } from './game.js';
import { campaign, LETTER_REWARD, missionDone, relation } from './campaign.js';
import { EDICTS, progress, TRIBUTES } from './court.js';
import { allies, council, LEADERS } from './leaders.js';

const names = ports => ports.map(id => PORTS[id].name).join('、');
const reached = task => task.count >= task.goal;
const ready = game => progress(game).every(reached);

export function edictProgress(game) {
  const [first, second] = progress(game);
  const count = task => Math.min(task.count,task.goal) + '/' + task.goal;
  if (second) return `马六甲缔约 ${count(first)} · 官厂 ${count(second)}`;
  return `${first.label} ${count(first)}`;
}

export function edictTask(game) {
  const edict = EDICTS[game.court.current];
  if (edict.stage !== 3 || !council(game)) return edict.task;
  return [
    `至少 ${progress(game)[0].goal} 支船队在${PORTS[homePort(game)].name}复命，每船限一次。`,
    edict.map ? '复命前须亲自探索两个外港。' : '',
    edict.goods ? '须交出一件香料、宝石、瓷器、珍珠或乳香。' : ''
  ].join('');
}

// Teaching is a local preference. Never put private mission details in a shared notification.
export function lesson(before, game, viewerId, seen) {
  if (!(game.version >= 8) || game.result || !before) return;
  const tip = (tutorial, target, art, title, detail) =>
    ({ tutorial, target, art, title, detail, round: game.round, priority: 68 });
  if (before.round !== game.round) {
    if (game.round === 3 && !seen.has('ports')) {
      const { goal, count } = objectives(game).find(t => t.key === 'ports');
      if (count < goal) return tip('ports','voyage','diplomacy','分头通使 · 同港只算一次',
        `同港只计一次，还差 ${goal - count} 个不同缔约港。`);
    }
    if (game.round === 5 && !seen.has('wind')) return tip('wind','voyage','junk-0','季风已转 · 算算回程',
      '向东顺风了。点船队详情看返航段数，回到刘家港还要留 1 点复命。');
    if (game.round === 6 && !seen.has('report')) return tip('report','court','emperor','返航和复命是两步',
      '先航回刘家港，再点永乐帝按第三诏复命。第 8 轮末前办妥。');
  }
  const playerId = viewerId ?? active(before).id;
  const now = game.players.find(p => p.id === playerId);
  const old = before.players.find(p => p.id === playerId);
  if (!old || !now) return;
  if (now.port !== old.port && now.port !== 'liujiagang') {
    if (now.port === 'melaka' && !seen.has('factory') && game.round <= 2) {
      return tip('factory','court','build','马六甲 · 建厂与缔约',
        '点港口行动，进「船务」建厂，再到「出使」免礼缔约。第 2 轮末全队一起交差。');
    }
    if (relation(game,now.port).invited && !seen.has('invite')) return tip('invite','invitations','diplomacy','这里有邀约',
      '在「出使」缔约可多得声望。探索过这里可以免礼，同轮其他船也能领奖。');
    if (old.port === 'liujiagang' && !old.returned && !seen.has('sail')) return tip('sail','voyage','junk-0','首航花了 1 点',
      '点港口行动，卖丝绸或探索。记得和队友分工，第 2 轮末要在马六甲完成第一诏。');
  }
  if (!seen.has('buy') && game.log.some(entry => entry.motion?.type === 'buy' &&
      entry.motion.playerId === playerId && entry.motion.sequence > before.motionSequence)) {
    return tip('buy','fleet-list','sell','货已入舱 · 找买家',
      '在贸易面板点货物，海图会标出优先收购港。特产不能在原港出售。');
  }
}

export function bulletins(before, game, viewerId = null) {
  if (!game || before?.result) return [];
  const items = [];
  // Priority zero is retained in the digest without interrupting play.
  const add = (target, art, title, detail, priority = 0, extra = {}) =>
    items.push({ target, art, title, detail, priority, round: game.round, ...extra });
  const newRound = before?.round !== game.round;
  const ship = active(game);
  const ownTurn = viewerId === null || viewerId === ship.id;
  const home = PORTS[homePort(game)].name;
  const court = game.court;
  if (court) {
    const edict = EDICTS[court.current];
    const issued = before?.court?.current !== court.current;
    const verdicts = court.verdicts.slice(before?.court?.verdicts.length ?? 0);
    for (const verdict of verdicts) {
      const past = EDICTS[verdict.id];
      const reward = verdict.seals ? `御印 ×${verdict.seals}${past.stage < 3 ? ' · ' + past.reward : ''}` : '未获御印';
      add('court','emperor',`批复 · ${past.name}`,reward,0,{round:past.due});
    }
    if (!game.result && issued) {
      const verdict = before && verdicts.at(-1);
      const lead = verdict ? (verdict.seals ? '获御印 · ' : '前诏未成 · ') : '永乐帝颁诏 · ';
      add('court','emperor',lead + edict.name,`第 ${edict.due} 轮末批复。${edictTask(game)}`, 90, {decree:true});
    }
    if (!game.result && ready(game) && (issued || !ready(before))) {
      add('court','emperor',`${edict.name} · 已达标`, `第 ${edict.due} 轮末批复，届时可获御印 ×${court.current === 'amends' ? 2 : 1}。`, 75);
    } else if (!game.result && newRound && game.round === edict.due && !ready(game)) {
      const missing = progress(game).filter(t => !reached(t)).map(t => {
        const unit = t.label.includes('复命') ? ' 支船' : t.label.includes('外港') ? ' 港' : ' 次';
        return `${t.label}还差 ${t.goal-t.count}${unit}`;
      });
      add('court','emperor',`${edict.name} · 本轮截止`, missing.join('，') + '。末席行动后批复。', 85);
    }
  }

  if (newRound && !game.result) {
    const event = currentEvent(game);
    const story = chapter(game);
    const turn = before && wind(before) !== wind(game);
    add('voyage','treasure-ship',`第 ${game.round} 轮 · ${event.name}`,
      (turn ? '季风转向，' : '') + wind(game) + '顺风。' + event.text, before ? 50 : 0);
    if ([3,6].includes(game.round)) {
      const tickets = objectives(game).find(t => t.key === 'receipts');
      if (tickets && !reached(tickets)) add('voyage','sell',`全队还差 ${tickets.goal-tickets.count} 张商票`,
        '每船在每座外港首次售货得一张。不同船可在同港拿票，马六甲不发票。',65);
    }
    if (game.round >= 7) {
      const away = game.players.filter(p => !hasReturned(game,p)).length;
      if (away && story) add('voyage',story.art,story.name + (game.round === 8 ? ' · 最后一轮' : ' · 还有两轮'),
        '本轮首航多耗 1 补给，也可卸 1 件货。返航后复命另留 1 点。',80);
      else if (away) add('voyage',homePort(game),game.round === 8 ? '最后一轮 · 务必返航' : '还有两轮 · 安排返航',
        `还有 ${away} 支船队未回${home}。终局仅返航者争胜，复命另需 1 点。`,80);
    }
  }
  if (game.demand && !game.result && (!before || game.demand[0] !== before.demand?.[0])) {
    const orders = game.demand.map(id => PORTS[id].name + '求购' + GOODS[PORTS[id].gift]);
    add('voyage','sell', game.round < 5 ? '商会求购 · 第 1–4 轮' : '商会换市 · 第 5–8 轮',
      orders.join('、') + '。每船每港首次交货多得 2 金币。' + (farOrder(game) ? '远洋首单另得 2 声望。' : ''), before ? 60 : 0);
  }
  if (campaign(game) && !game.result) {
    const open = game.invited.filter(id => relation(game,id).invited);
    const changed = !before || game.invited.some((id,i) => before.invited[i] !== id);
    if (changed && open.length) {
      const story = game.round === 5 && chapter(game);
      const card = currentDispatch(game);
      if (card) add('invitations','leader-'+card.signer,PORTS[card.port].name+'国书 · '+card.title,
        '应邀时'+card.text+(story ? '可照常迎使。' : ''),before ? 70 : 60);
      else if (story) add('invitations',story.art,story.name,names(open) + '发出邀约。' + story.text,70);
      else add('invitations','diplomacy',before ? '列国发来新邀约' : '本期列国邀约',names(open) + '。应邀可获额外声望。',60);
    }
    if (game.letterInvitation && before?.letterInvitation !== game.letterInvitation) {
      add('invitations','diplomacy',PORTS[game.letterInvitation].name + ' · 临时邀约',
        `仅本轮开放。每支应邀缔约的船都获额外 ${LETTER_REWARD} 声望；探索可免礼。`,70);
    }
    const closing = open.filter(id => relation(game,id).closing && (!before || !relation(before,id).closing));
    if (closing.length) add('invitations','diplomacy','邀约本轮末截止',names(closing) + '仍可应邀，同轮缔约同赏。',55);
    if (before && !changed) {
      const closed = game.claimedInvitations.filter(id => !before.claimedInvitations.includes(id));
      if (closed.length) add('invitations','diplomacy','邀约已截止',names(closed) + '的本期邀约已结束。');
    }
    if (before) {
      const previous = allies(before), now = allies(game);
      const ports = [...now].filter(id => !previous.has(id));
      const unlocked = Object.keys(LEADERS).filter(id => LEADERS[id].sharedNeed &&
        !LEADERS[id].accepts(ship,previous) && LEADERS[id].accepts(ship,now));
      const changes = [];
      if (ports.length) changes.push(names(ports) + '成为友港');
      if (!factoryActive(before) && factoryActive(game)) changes.push('马六甲官厂启用');
      if (changes.length) add('leaders','build','港口补给 +1',changes.join('，') + '。加成不叠加。',30);
      if (unlocked.length) add('leaders','diplomacy','解锁免礼缔约',names(unlocked) + '的全队免礼条件已满足。',45);
    }
    if (!before) add('mission','explore','密函待阅', game.version >= 8 && game.mode !== 'beginner'
      ? '点右上角「密函」。轮到你时私选一封，选好即可启航。'
      : '请私下点开右上角「密函」，拆阅本船的密封使命。',55);
    // Never signal private progress to the other people at a shared screen.
    if (before && viewerId !== null) {
      const me = game.players.find(p=>p.id===viewerId);
      const old = before.players.find(p=>p.id===viewerId);
      if (me && old && !old.missionChoices && missionDone(me) && !missionDone(old)) {
        add('mission','explore','密函有新进展','仅本人可查阅，请打开密封使命。',65);
      }
    }
    if (game.offer && !before?.offer && (viewerId === null || viewerId === game.offer.to)) {
      const from = game.players.find(p=>p.id===game.offer.from);
      add('trade','buy','有交易等待答复',from.name + '发来交换提议。点此查看并答复。',100);
    }
    if (before) {
      const trades = game.log.slice(0,game.log.length-before.log.length).filter(entry=>entry.title==='船队交换');
      for (const trade of trades) add('trade','sell','交易结果',trade.detail,70,{round:trade.round});
      const fulfilled = game.promises.filter(promise => {
        const signed = state => state.players.find(p=>p.id===promise.from)?.diplomacy.includes(promise.port);
        return signed(game) && !signed(before);
      });
      for (const promise of fulfilled) {
        const from = game.players.find(p=>p.id===promise.from);
        add('trade','diplomacy','外交承诺已履行',from.name + '已与' + PORTS[promise.port].name + '缔约。',40);
      }
    }
  }
  if (before && !game.result) {
    const prior = objectives(before);
    const met = objectives(game).filter((task,i)=>reached(task) && !reached(prior[i]));
    if (met.length) add('voyage','junk-0','共同使命进展',met.map(t=>t.label).join('、') + '已达标。',25);
    const lost = objectives(game).filter((task,i)=>!reached(task) && reached(prior[i]));
    if (lost.length) add('voyage','junk-0','共同使命尚有缺口',lost.map(t=>t.label).join('、') + '已低于目标。',65);
    const reports = game.players.filter((p,i)=>p.reported && !before.players[i].reported);
    if (reports.length) add('court','emperor','永乐帝已收奏报',reports.map(p=>p.name).join('、') + '已复命，声望 +4。',60);
    else if (!council(game) && court?.report && !before.court.report) add('court','emperor','永乐帝已收奏报','呈交者声望 +3。',60);
    for (const [i,p] of game.players.entries()) {
      const old = before.players[i];
      if (p.repaired && !old.repaired) {
        const repair = game.log.slice(0,game.log.length-before.log.length).find(e=>e.repairBy === p.id);
        if (repair) add('fleet-list','build',repair.title,repair.detail,55);
      }
      if (p.relief && !old.relief) add('court','resupply','官粮已拨付',p.name + '补给 +3，不耗行动点，总分 −2。',65);
      if (p.discoveries.length > old.discoveries.length) add('fleet-list','explore','解锁永乐纪事',p.name + '探索了' + names(p.discoveries.slice(old.discoveries.length)) + '。',20);
      if (p.markets?.length >= 3 && old.markets.length < 3) add('fleet-list','sell','三港商路已开通',p.name + '在三个外港售货，额外获得 1 金币。',35);
      if (p.supplies<=1 && old.supplies>1 && !hasReturned(game,p) && (viewerId===null || viewerId===p.id)) {
        add(court && !p.relief ? 'court' : 'fleet-list','resupply',p.name + ' · 补给偏低',
          `仅余 ${p.supplies} 份补给。` + (court && !p.relief ? '可向永乐帝请调官粮。' : '请在港口补给。'),70);
      }
    }
  }
  if (court && ownTurn && !game.result && !game.offer && game.round>=6 && hasReturned(game,ship) &&
      (!before || newRound || active(before).id!==ship.id || !hasReturned(before,active(before)) || before.offer)) {
    const good = TRIBUTES.find(id=>ship.cargo[id]);
    if (describe(game,{type:'report',good}).enabled) add('court','emperor','现在可以复命',ship.name + '已回' + home + '，打开诏令可花 1 行动点复命。',85);
  }
  return items.sort((a,b)=>b.priority-a.priority);
}
