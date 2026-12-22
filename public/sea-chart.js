import * as THREE from 'three';
import { WIDTH, DEPTH, mooring as layoutMooring, sites as layoutSites, tracks as layoutTracks } from './chart-layout.js';

const vector = ({x,y,z}) => new THREE.Vector3(x,y,z);
export const mooring = (...args) => vector(layoutMooring(...args));
export { percent, routeState } from './chart-layout.js';
export const sites = Object.fromEntries(Object.entries(layoutSites).map(([id, site]) => [
  id, Object.fromEntries(Object.entries(site).map(([name, p]) => [name, vector(p)]))
]));
export const tracks = layoutTracks.map(({from,to,points}) => ({
  from, to, curve: new THREE.CatmullRomCurve3(points.map(vector))
}));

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
  // Reduce high-frequency detail on the table only, leaving the printed
  // painting, token materials and port art intact.
  function chartInk(shader) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec3 ink = texture2D(map,vMapUv).rgb;
        vec3 wash = texture2D(map,vMapUv,1.85).rgb;
        vec3 local = mix(wash,ink,.26);
        vec3 broad = texture2D(map,vMapUv,3.3).rgb;
        float terrain = smoothstep(-.054,.017, wash.r-wash.b);
        float shelf = smoothstep(-.065,.025,broad.r-broad.b);
        vec3 water = vec3(.002,.044,.060) + local * vec3(.16,.27,.27);
        water += vec3(.001,.092,.074)*shelf;
        vec3 hills = vec3(.029,.067,.058) + local * vec3(.28,.39,.30);
        float ridge = smoothstep(.24,.88, vMapUv.y);
        hills = mix(hills,vec3(.007,.037,.041)+local*vec3(.11,.16,.16),ridge*.82);
        float surf = smoothstep(.10,.49,ink.r) * (1.-smoothstep(.07,.20,broad.r-broad.b));
        hills += vec3(.35,.21,.08)*surf;
        diffuseColor.rgb *= mix(water,hills,terrain);
      #endif
    `);
  }
  paint.onBeforeCompile = chartInk;
  const panel = new THREE.Mesh(relief, paint);
  panel.rotation.x = -Math.PI/2;
  panel.receiveShadow = true;
  board.add(panel);

  // A continuous, mirrored bleed keeps the board frameless when orbiting.
  const bleed = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH*3,DEPTH*3),
    new THREE.MeshBasicMaterial({color:'#0d585c',toneMapped:false}));
  bleed.material.onBeforeCompile=chartInk;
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
      vertices.setZ(i,land*(1-flat[j]/255)*taper*.135);
    }
    vertices.needsUpdate = true;
    relief.computeVertexNormals();
    invalidate();
  });
}
