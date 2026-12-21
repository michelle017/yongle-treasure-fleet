import * as THREE from 'three';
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
  liujiagang: [[1623,293],[1612,368],[1599,420],[1537,479],[1411,529],[1367,557]],
  'liujiagang-champa': [[1565,277],[1479,319],[1453,368]],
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
const point = ([x,y]) => new THREE.Vector3((x/1774-.5)*WIDTH, .035, (y/887-.5)*DEPTH);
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
  if (port === 'champa') return point(champaMoorings[count][seat]);
  const p = sites[port].berth.clone();
  const rowSize = Math.min(count,3);
  const row = Math.floor(seat/rowSize);
  const columns = row ? count-rowSize : rowSize;
  p.x += (seat%rowSize-(columns-1)/2)*1.34;
  p.z += row*1.12;
  return p;
}

export const tracks = [DEPARTURE_ROUTE, CHAMPA_ROUTE, ...ROUTES].map(([from,to]) => {
  const waypoints = bends[from+'-'+to] ?? bends[from];
  const curve = new THREE.CatmullRomCurve3([sites[from].socket, ...waypoints.map(point), sites[to].socket]);
  return { from, to, curve };
});

export const percent = p => ({ x:(p.x/WIDTH+.5)*100, y:(p.z/DEPTH+.5)*100 });
export function flatPoint(point, portrait) {
  const {x,y}=percent(point);
  return portrait ? { x:y, y:91-x*.82 } : {x,y};
}
export const sailColors = ['#d43e23','#178761','#2455ac','#994797','#f3a21e'];

export function voyagePath(from, to, start, finish) {
  const route = tracks.find(t => (t.from===from && t.to===to) || (t.from===to && t.to===from));
  const points = route ? route.curve.points.slice() : [];
  if (route && route.from!==from) points.reverse();
  return new THREE.CatmullRomCurve3([start.clone(), ...points, finish.clone()]);
}

export function chartSurface(board, invalidate) {
  const cols = 300, rows = 150;
  const relief = new THREE.PlaneGeometry(WIDTH, DEPTH, cols, rows);
  const paint = new THREE.MeshStandardMaterial({
    color:'#0d585c', roughness:1, toneMapped:false, metalness:0
  });
  const panel = new THREE.Mesh(relief, paint);
  panel.rotation.x = -Math.PI/2;
  panel.receiveShadow = true;
  board.add(panel);

  // A continuous, mirrored bleed keeps the board frameless when orbiting.
  const bleed = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH*3,DEPTH*3),
    new THREE.MeshBasicMaterial({color:'#0d585c',toneMapped:false}));
  bleed.position.y = -.018;
  bleed.rotation.x = -Math.PI/2;
  board.add(bleed);
  new THREE.TextureLoader().load('/assets/sea-chart.webp', map => {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    paint.map = map;
    paint.color.setScalar(.52);
    paint.needsUpdate = true;
    const extension = map.clone();
    extension.wrapS = extension.wrapT = THREE.MirroredRepeatWrapping;
    extension.repeat.set(3,3);
    extension.offset.set(-1,-1);
    extension.needsUpdate = true;
    bleed.material.map = extension;
    bleed.material.color.setScalar(.75);
    bleed.material.needsUpdate = true;

    // Sample warm terrain pigments, preserving the level teal sea. Taper to
    // zero at all playable locations and waterways to keep pieces grounded.
    const canvas = document.createElement('canvas');
    canvas.width = cols+1;
    canvas.height = rows+1;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(map.image,0,0,canvas.width,canvas.height);
    const colors = ctx.getImageData(0,0,canvas.width,canvas.height).data;
    ctx.fillStyle = 'black';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.strokeStyle = ctx.fillStyle = 'white';
    ctx.lineWidth = 9;
    const px = v => (v.x/WIDTH+.5)*cols;
    const py = v => (v.z/DEPTH+.5)*rows;
    for (const {curve} of tracks) {
      ctx.beginPath();
      for (const p of curve.getPoints(64)) ctx.lineTo(px(p),py(p));
      ctx.stroke();
    }
    for (const site of Object.values(sites)) {
      for (const [key,p] of Object.entries(site)) {
        ctx.beginPath();
        ctx.ellipse(px(p),py(p),key==='berth' ? 28 : 14,7,0,0,2*Math.PI);
        ctx.fill();
      }
    }
    ctx.filter = 'blur(3px)';
    ctx.drawImage(canvas,0,0);
    const flat = ctx.getImageData(0,0,canvas.width,canvas.height).data;
    const vertices = relief.attributes.position;
    for (let i=0; i<vertices.count; i++) {
      const j = i*4;
      const land = THREE.MathUtils.smoothstep(colors[j]-colors[j+2],-25,68);
      const taper = Math.min(1, i%(cols+1)/5, (cols-i%(cols+1))/5, i/(cols+1)/5, (vertices.count-i)/(cols+1)/5);
      vertices.setZ(i,land*(1-flat[j]/255)*taper*.42);
    }
    vertices.needsUpdate = true;
    relief.computeVertexNormals();
    invalidate();
  });
}

export function routeState(game, selected, {from,to}) {
  const current=active(game).port;
  const departure=from===DEPARTURE_PORT;
  const lit=(from===current && selected===to) || (to===current && selected===from);
  const color=lit ? '#ffc13f' : '#ffedc5';
  return {visible: !departure || (to === 'champa' ? hasChampaRoute(game) : hasDeparture(game)), lit, color};
}

export function paintFlatRoutes(canvas, game, selected, portrait) {
  canvas.width=portrait ? 887 : 1774;
  canvas.height=portrait ? 1774 : 887;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  for (const route of tracks) {
    const {visible, color}=routeState(game,selected,route);
    if (!visible) continue;
    ctx.fillStyle=color;
    for (const p of route.curve.getSpacedPoints(Math.ceil(route.curve.getLength()/.26))) {
      const {x,y}=flatPoint(p,portrait);
      ctx.beginPath();
      ctx.arc(x*canvas.width/100,y*canvas.height/100,4,0,Math.PI*2);
      ctx.fill();
    }
  }
}
