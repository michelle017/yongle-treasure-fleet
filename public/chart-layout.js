import { CHAMPA_ROUTE, DEPARTURE_ROUTE, ROUTES, DEPARTURE_PORT, hasDeparture, active } from './game.js';
import { hasChampaRoute } from './campaign.js';

// Coordinates on the 1774 × 887 painted master. The sockets, buildings and
// player berths have separate footprints so a sail never replaces a port name.
const atlas = {
  liujiagang: { socket:[1647,227], town:[1580,181], berth:[1539,276], crew:[1428,174] },
  champa:     { socket:[1462,425], town:[1405,408], berth:[1510,416], crew:[1300,395] },
  melaka:     { socket:[1332,592], town:[1303,529], berth:[1410,690], crew:[1436,584] },
  sumatra:    { socket:[1107,581], town:[1177,581], berth:[1101,681], crew:[1247,634] },
  ceylon:     { socket:[811,556], town:[834,503], berth:[854,640], crew:[919,505] },
  calicut:    { socket:[674,420], town:[727,393], berth:[614,506], crew:[815,397] },
  hormuz:     { socket:[468,207], town:[476,184], berth:[551,267], crew:[342,161] },
  adan:       { socket:[291,396], town:[306,352], berth:[386,479], crew:[203,336] },
  mogadishu:  { socket:[254,599], town:[206,576], berth:[343,666], crew:[118,601] }
};

const bends = {
  liujiagang: [[1644,293],[1612,368],[1599,420],[1537,479],[1411,529],[1367,557]],
  'liujiagang-champa': [[1586,234],[1503,245],[1463,282],[1453,368]],
  champa: [[1408,463],[1351,509]],
  melaka: [[1251,563],[1188,533],[1118,539]],
  sumatra: [[1032,600],[911,592]],
  ceylon: [[748,544],[703,500]],
  'calicut-hormuz': [[607,319],[530,235]],
  'calicut-adan': [[563,393],[441,370]],
  'adan-hormuz': [[410,355],[500,277]],
  'adan-mogadishu': [[390,419],[376,504]]
};

export const WIDTH = 32;
export const DEPTH = 24;
const point = ([x,y]) => ({ x:(x/1774-.5)*WIDTH, y:.035, z:(y/887-.5)*DEPTH });
export const sites = Object.fromEntries(Object.entries(atlas).map(([id, data]) => [
  id, Object.fromEntries(Object.entries(data).map(([key, xy]) => [key, point(xy)]))
]));
// A narrow roadstead between the coastal leg and the offshore through route.
// Keep the same mooring positions in the relief and flat projections.
const champaMoorings = [
  null,
  [atlas.champa.berth],
  [[1506,416],[1561,402]],
  [[1506,378],[1565,378],[1511,425]],
  [[1510,371],[1568,371],[1505,414],[1561,414]],
  [[1515,353],[1571,353],[1503,395],[1559,395],[1512,437]]
];
export function mooring(port, seat, count) {
  if (port === DEPARTURE_PORT) {
    if (count===1) return point([1552,289]);
    if (count===5 && seat===4) return point([1518,345]);
    const row = seat>1;
    return point([ (row ? 1514 : 1530) + (seat%2)*62 + (count===3 && row ? 31 : 0),
      (row ? 325 : 282)-(count===5 ? (row ? 13 : 5) : 0) ]);
  }
  if (port === 'champa') return point(champaMoorings[count][seat]);
  const p = { ...sites[port].berth };
  const rowSize = Math.min(count,3);
  const row = Math.floor(seat/rowSize);
  const columns = row ? count-rowSize : rowSize;
  p.x += (seat%rowSize-(columns-1)/2)*1.34;
  p.z += row*1.12;
  return p;
}

export const tracks = [DEPARTURE_ROUTE, CHAMPA_ROUTE, ...ROUTES].map(([from,to]) => {
  const waypoints = bends[from+'-'+to] ?? bends[from];
  const points = [sites[from].socket, ...waypoints.map(point), sites[to].socket];
  return { from, to, points };
});

export const percent = p => ({ x:(p.x/WIDTH+.5)*100, y:(p.z/DEPTH+.5)*100 });
export function flatPoint(point, portrait) {
  const {x,y}=percent(point);
  return portrait ? { x:y, y:91-x*.82 } : {x,y};
}
export const sailColors = ['#d43e23','#178761','#2455ac','#994797','#f3a21e'];

export function routeState(game, selected, {from,to}) {
  const current=active(game).port;
  const departure=from===DEPARTURE_PORT;
  const lit=(from===current && selected===to) || (to===current && selected===from);
  const near=from===current || to===current;
  const color=lit ? '#ff922e' : near ? '#ffdf8a' : '#b1c4b5';
  return {visible: !departure || (to === 'champa' ? hasChampaRoute(game) : hasDeparture(game)), lit, color, near};
}

export function paintFlatRoutes(canvas, game, selected, portrait) {
  canvas.width=portrait ? 887 : 1774;
  canvas.height=portrait ? 1774 : 887;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  for (const route of tracks) {
    const {visible, color}=routeState(game,selected,route);
    if (!visible) continue;
    ctx.strokeStyle=color;
    ctx.lineCap='round';
    ctx.lineWidth=7;
    ctx.setLineDash([.01,14]);
    ctx.beginPath();
    route.points.forEach((p,i)=>{
      const {x,y}=flatPoint(p,portrait);
      ctx[i ? 'lineTo' : 'moveTo'](x*canvas.width/100,y*canvas.height/100);
    });
    ctx.stroke();
  }
}
