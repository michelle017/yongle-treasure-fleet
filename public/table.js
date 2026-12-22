import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PORTS, DEPARTURE_PORT, hasDeparture } from './game.js';
import { WIDTH, DEPTH, routeState, sailColors } from './chart-layout.js';
import { chartSurface, mooring, sites, tracks, voyagePath } from './sea-chart.js';
import { animatePortAction, PORT_MOTION_ASSETS } from './port-motion.js';

const ORIGIN = new THREE.Vector3(0, .26, 0);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const loader = new GLTFLoader();
const assets = new Map();

function loadAsset(name) {
  if (!assets.has(name)) {
    const operation = loader.loadAsync('/assets/' + name + '.glb').then(({ scene }) => {
      scene.traverse((node) => {
        if (node.isMesh) {
          node.castShadow = true;
          node.receiveShadow = true;
        }
      });
      return scene;
    }).catch((error) => {
      assets.delete(name);
      throw error;
    });
    assets.set(name, operation);
  }
  return assets.get(name);
}

function makeMesh(group, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function matte(color, roughness = .76, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function storyLights(scene, shadows) {
  scene.add(new THREE.HemisphereLight('#e8f0f2','#997556',2.28));
  const key=new THREE.DirectionalLight('#fff0d1',2.85);
  key.position.set(-10,26,-10);
  if (shadows) {
    key.castShadow=true;
    Object.assign(key.shadow.camera,{left:-21,right:21,top:18,bottom:-18,far:60,near:.5});
    const size=window.innerWidth<760 ? 1024 : 1536;
    key.shadow.mapSize.set(size,size);
    key.shadow.normalBias=.014;
    key.shadow.bias=-.0003;
    key.shadow.radius=2.9;
  }
  scene.add(key);
  const fill=new THREE.DirectionalLight('#fff4e0',1.62);
  fill.position.set(3,4,10);
  scene.add(fill);
  const rim=new THREE.DirectionalLight('#e3b46f',1.05);
  rim.position.set(6,4,-4);
  scene.add(rim);
}

function configure(renderer, shadow) {
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));
  renderer.shadowMap.enabled=shadow;
  renderer.shadowMap.type=THREE.PCFShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.99;
  renderer.domElement.setAttribute('aria-hidden','true');
}

function navigationLines(board) {
  const bead = new THREE.SphereGeometry(1,10,6);
  const stamp = new THREE.Object3D();
  return tracks.map(({from,to,curve})=>{
    const count = Math.ceil(curve.getLength()/.255);
    const paint = new THREE.MeshStandardMaterial({roughness:.42, metalness:.06});
    const line = new THREE.InstancedMesh(bead,paint,count-1);
    for (let i=1; i<count; i++) {
      stamp.position.copy(curve.getPointAt(i/count));
      stamp.position.y=.067;
      stamp.scale.set(.069,.044,.069);
      stamp.updateMatrix();
      line.setMatrixAt(i-1,stamp.matrix);
    }
    line.castShadow=true;
    board.add(line);
    return {from,to,line,paint};
  });
}

function movingWake() {
  const group=new THREE.Group();
  for (const side of [-1,1]) {
    for (let i=0;i<5;i++) {
      const water=new THREE.Mesh(new THREE.PlaneGeometry(.38-i*.041,.019),
        new THREE.MeshBasicMaterial({color:'#cce9df',transparent:true,opacity:.62-i*.083}));
      water.rotation.x=-Math.PI/2;
      water.rotation.z=side*-.22;
      water.position.set(-.92-i*.155,0,side*(.11+i*.083));
      group.add(water);
    }
  }
  return group;
}

function pawnSpot(port, seat, count) {
  const location=sites[port].crew.clone();
  const rowSize=Math.min(3,count);
  const row=Math.floor(seat/rowSize);
  location.x+=(seat%rowSize-((row ? count-rowSize : rowSize)-1)/2)*.66;
  location.z+=row*.82;
  location.y=.11;
  return location;
}

export function createTable() {
  const scene=new THREE.Scene();
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true});
  configure(renderer,true);
  renderer.domElement.className='table-webgl';
  const camera=new THREE.OrthographicCamera();
  const board=new THREE.Group();
  scene.add(board);
  storyLights(scene,true);
  chartSurface(board,()=>{ if (!frame) frame=requestAnimationFrame(draw); });
  const paths=navigationLines(board);
  const edge=matte('#f4b956',.36,.34);
  const inner=matte('#543724',.69);
  const landmarks={};
  for (const [port,{town,socket}] of Object.entries(sites)) {
    const group=new THREE.Group();
    group.position.copy(town);
    group.rotation.y=(PORTS[port].x%11-5)*.059;
    board.add(group);
    const node=new THREE.Group();
    node.position.copy(socket);
    group.userData.port=node.userData.port=port;
    makeMesh(node,new THREE.CylinderGeometry(.18,.2,.115,32),inner,0,.06);
    makeMesh(node,new THREE.TorusGeometry(.164,.048,10,36),edge,0,.115).rotation.x=-Math.PI/2;
    board.add(node);
    landmarks[port]={group,node};
  }
  const selectedRing=makeMesh(board,new THREE.RingGeometry(.255,.30,64),new THREE.MeshBasicMaterial({
    side:THREE.DoubleSide,color:'#ffe3a1',transparent:true,opacity:.74
  }));
  selectedRing.rotation.x=-Math.PI/2;
  selectedRing.castShadow=false;

  const templates={};
  const requestedRoles=new Set();
  let assetState='loading';
  let motionModels;
  let motionLoading=false;
  let motionUnavailable=false;
  const vessels=new Map();
  const workSite=new THREE.Group();
  const workAnchor=sites.melaka.town.clone().add(new THREE.Vector3(-1.45,.28,-1.8));
  workSite.position.copy(workAnchor);
  board.add(workSite);
  let shownLevel=-1;
  let sceneryLoading=false;

  function schedule() {
    if (!frame) frame=requestAnimationFrame(draw);
  }

  function loadPieces(snapshot) {
    for (const {role} of snapshot.players) {
      if (requestedRoles.has(role)) continue;
      requestedRoles.add(role);
      Promise.all([loadAsset('junk-'+role),loadAsset('role-'+role)]).then(([ship,pawn])=>{
        templates['junk-'+role]=ship;
        templates['role-'+role]=pawn;
        if (game) syncVessels(game);
        schedule();
      }).catch(()=>{ requestedRoles.delete(role); });
    }
    if (sceneryLoading) return;
    sceneryLoading=true;
    const priority=Object.keys(landmarks).filter(id=>[DEPARTURE_PORT,'champa','melaka'].includes(id) ||
      snapshot.players.some(player=>player.port===id));
    const loadLandmark=async id=>{
      const building=(await loadAsset(id)).clone();
      building.scale.setScalar(id===DEPARTURE_PORT ? 1.10 : .92);
      landmarks[id].group.add(building);
      schedule();
    };
    const loadGroup=ids=>Promise.allSettled(ids.map(loadLandmark));
    loadGroup(priority).then(first=>loadGroup(Object.keys(landmarks).filter(id=>!priority.includes(id)))
      .then(rest=>{
        assetState=[...first,...rest].every(result=>result.status==='fulfilled') ? 'ready' : 'unavailable';
        if (stage) stage.dataset.assets=assetState;
      }));
  }

  function loadEffects() {
    if (motionLoading) return;
    motionLoading=true;
    Promise.all(PORT_MOTION_ASSETS.map(loadAsset)).then((models)=>{
      motionModels=Object.fromEntries(PORT_MOTION_ASSETS.map((name,index)=>[name,models[index]]));
      if (stage) stage.dataset.effects='ready';
      schedule();
    }).catch(()=>{
      motionUnavailable=true;
      pendingMotions.length=0;
      if (stage) stage.dataset.effects='unavailable';
    });
  }

  let stage;
  let game;
  let labels=[];
  let motionCaption;
  const pendingMotions=[];
  let seenMotion, playing;
  let motionFocus=0;
  const aim=new THREE.Vector3();
  let width=0,height=0;
  let topDown=false,angle=0,frame=0;
  let yaw=0,desiredYaw=0,dragging=null;
  const initialZoom=()=>1;
  let magnification=1;
  let overview=false;
  let cameraPort;
  const dragOffset=new THREE.Vector3();
  const cameraCenter=new THREE.Vector3();
  const targetCenter=new THREE.Vector3();
  const pointer=new THREE.Vector3();
  const scale=new THREE.Vector3();
  const hitTest=new THREE.Raycaster();
  const hitPoint=new THREE.Vector2();
  const ringGeometry=new THREE.RingGeometry(.39,.437,34);
  const resize=new ResizeObserver(()=>{
    if (!frame) frame=requestAnimationFrame(draw);
  });

  function syncVessels(snapshot) {
    const occupied={};
    for (const member of snapshot.players) (occupied[member.port]??=[]).push(member.id);
    for (const [id,vessel] of vessels) {
      if (!snapshot.players.some((member)=>member.id===id)) {
        removeVessel(vessel);
        vessels.delete(id);
      }
    }
    for (const member of snapshot.players) {
      const sharing=occupied[member.port];
      const landing=mooring(member.port,sharing.indexOf(member.id),sharing.length);
      const pawnLanding=pawnSpot(member.port,sharing.indexOf(member.id),sharing.length);
      const current=member.id===snapshot.players[snapshot.turn].id && !snapshot.result;
      const size=member.port===DEPARTURE_PORT && sharing.length>1 ? (sharing.length===5 ? .265 : .32) : member.port==='champa' && sharing.length>1 ? .28 : sharing.length>2 ? .37 : .42;
      const pawnSize=current ? .48 : .41;
      const shipTemplate=templates['junk-'+member.role];
      let vessel=vessels.get(member.id);
      if (vessel && (member.role!==vessel.role || (shipTemplate && !vessel.ready))) {
        removeVessel(vessel);
        vessel=null;
      }
      if (!vessel) {
        const model=new THREE.Group();
        if (shipTemplate) {
          model.add(shipTemplate.clone());
        } else {
          makeMesh(model,new THREE.CylinderGeometry(.38,.44,.16,12),matte(sailColors[member.role]),0,.08,0);
        }
        model.userData.playerId=member.id;
        const ripples=movingWake();
        ripples.visible=false;
        model.position.copy(landing);
        model.scale.setScalar(size);
        const pawn=new THREE.Group();
        if (shipTemplate) pawn.add(templates['role-'+member.role].clone());
        pawn.position.copy(pawnLanding);
        pawn.scale.setScalar(pawnSize);
        pawn.userData.playerId=member.id;
        const highlight=new THREE.Mesh(ringGeometry,new THREE.MeshBasicMaterial({
          color:0xffda72, side:THREE.DoubleSide, transparent:true, opacity:.85, depthWrite:false
        }));
        highlight.rotation.x=-Math.PI/2;
        highlight.position.set(pawnLanding.x,pawnLanding.y+.016,pawnLanding.z);
        scene.add(model,ripples,pawn,highlight);
        vessel={model,wake:ripples,pawn,highlight,port:member.port,landing,pawnLanding,role:member.role,scale:size,ready:!!shipTemplate};
        vessels.set(member.id,vessel);
      } else if (vessel.port!==member.port) {
        vessel.path=voyagePath(vessel.port,member.port,vessel.model.position,landing);
        vessel.start=performance.now();
      }
      vessel.port=member.port;
      vessel.landing=landing;
      vessel.pawnLanding=pawnLanding;
      vessel.scale=size;
      vessel.pawnSize=pawnSize;
      vessel.current=current;
    }
    if (stage) stage.dataset.pawns=String([...vessels.values()].filter(vessel=>vessel.ready).length);
  }

  function removeVessel({ model,wake,pawn,highlight }) {
    scene.remove(model,wake,pawn,highlight);
    highlight.material.dispose();
    for (const ripple of wake.children) {
      ripple.geometry.dispose();
      ripple.material.dispose();
    }
  }

  function announceMotion() {
    if (!stage) return;
    const event=playing?.event;
    stage.dataset.motion=event?.type ?? '';
    if (motionCaption) motionCaption.textContent=event ? `${PORTS[event.port].name} · ${event.label}` : '';
  }

  function collectMotions(snapshot) {
    const last=snapshot.motionSequence ?? 0;
    if (seenMotion!==undefined && last>seenMotion && !motionUnavailable) {
      for (const {motion} of [...snapshot.log].reverse()) if (motion?.sequence>seenMotion) pendingMotions.push(motion);
    }
    seenMotion=last;
  }

  function syncWorkshop(progress) {
    if (!motionModels || !game) return;
    const total=game.players.reduce((sum,member)=>sum+member.builds,0);
    const unfinished=[playing?.event,...pendingMotions].find((event)=>event?.type==='build');
    const raising=playing?.event.type==='build' && progress>=.59;
    const level=raising ? Math.min(total,playing.event.level)
      : unfinished ? Math.min(total,unfinished.level-1) : total;
    stage.dataset.workshop=String(level);
    if (shownLevel!==level) {
      shownLevel=level;
      workSite.clear();
      if (level) {
        const building=motionModels[level>=2 ? 'workshop' : 'timber'].clone();
        building.scale.setScalar(level>=2 ? .87 : .73);
        building.rotation.y=.18;
        workSite.add(building);
        for (let i=0;i<Math.min(3,level-2);i++) {
          const annex=motionModels.timber.clone();
          annex.scale.setScalar(.45);
          annex.position.set((i%2 ? -.66 : .70),0,.34+Math.floor(i/2)*.49);
          workSite.add(annex);
        }
      }
    }
    const newest=workSite.children.at(-1);
    if (newest) {
      const height=level===1 ? .73 : level===2 ? .87 : .45;
      const rise=raising && level<=5 && !reducedMotion.matches
        ? THREE.MathUtils.smoothstep(progress,.59,.89) : 1;
      newest.scale.y=height*(.20+.8*rise);
    }
  }

  function drawAction(now) {
    if (!playing && pendingMotions.length && motionModels) {
      const nextVessel=vessels.get(pendingMotions[0].playerId);
      if (nextVessel && !nextVessel.ready) {
        // The action is already applied. Skip the vignette if the model is still loading.
        pendingMotions.shift();
        return false;
      }
      const event=pendingMotions.shift();
      const vessel=vessels.get(event.playerId);
      if (vessel) {
        const anchor=sites[event.port].socket.clone();
        anchor.y=.45;
        anchor.z+=1.50;
        if (event.port==='melaka') anchor.x+=.55;
        playing=animatePortAction(event, scene, anchor, {...templates,...motionModels}, vessel.role, now, reducedMotion.matches);
        announceMotion();
      }
    }
    let nextFocus=0, progress=0;
    if (playing) {
      const view=playing.draw(now);
      progress=view.progress;
      if (view.complete) {
        playing.dispose();
        playing=null;
        announceMotion();
        if (pendingMotions.length===0) stage.dispatchEvent(new CustomEvent('motionidle',{bubbles:true}));
      } else nextFocus=view.focus;
    }
    syncWorkshop(progress);
    if (motionFocus===nextFocus) return false;
    motionFocus=nextFocus;
    return true;
  }

  function layout() {
    const aspect=width/height;
    const vertical=overview && aspect<.88;
    if (vertical) return {vertical, halfWidth:7.95+angle*2.4, halfHeight:18.6};
    const halfHeight=(aspect>=1.25 ? 8.15 : aspect<.7 && cameraPort===DEPARTURE_PORT ? 8.46 : 9.7)*(1+.29*angle);
    const halfWidth=overview || aspect>=1.25 ? 14.95 : Math.min(14.95,Math.max(4.7,halfHeight*aspect));
    return {vertical, halfWidth, halfHeight};
  }

  function project() {
    if (!width || !height) return;
    const {vertical,halfWidth,halfHeight}=layout();
    Object.assign(camera,{left:-halfWidth,right:halfWidth,top:halfHeight,bottom:-halfHeight,near:.1,far:105});
    const oblique=1-angle;
    aim.copy(ORIGIN);
    aim.x=cameraCenter.x;
    aim.z=cameraCenter.z;
    if (playing && motionFocus) {
      aim.x=THREE.MathUtils.lerp(aim.x,playing.anchor.x,motionFocus*.9);
      aim.z=THREE.MathUtils.lerp(aim.z,playing.anchor.z,motionFocus*.9);
    }
    camera.zoom=(overview ? 1 : magnification)*(1+.69*motionFocus);
    camera.position.set(aim.x+Math.sin(yaw)*16*oblique,19.5+angle*5.5,aim.z+Math.cos(yaw)*16*oblique+.052);
    camera.lookAt(aim);
    if (vertical) camera.rotateZ(-Math.PI/2);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const placed=[];
    const court = document.querySelector('.court-chip')?.getBoundingClientRect();
    const controls = document.querySelector('.map-controls')?.getBoundingClientRect();
    for (const {id,button} of labels) {
      pointer.copy(sites[id].town);
      pointer.y=1.38;
      pointer.z-=1.02;
      pointer.project(camera);
      button.hidden=Math.abs(pointer.x)>1.03 || Math.abs(pointer.y)>1.04;
      if (button.hidden) continue;
      const margin=width<640 ? 8 : 12;
      const half=PORTS[id].name.length*Math.min(17,Math.max(12,width*.0117))*.54+margin;
      const right=half+(button.classList.contains('invited') ? 18 : 0);
      let x=(pointer.x+1)*width/2;
      let y=(1-pointer.y)*height/2;
      if (vertical) {
        x+=width*.058;
        y-=22;
      } else if (id==='sumatra') {
        x-=width*.026;
      }
      x=THREE.MathUtils.clamp(x,half+4,width-right-4);
      if (court && y< court.bottom+18 && x-half<court.right) {
        y=court.bottom+20;
      }
      if (controls && y<controls.bottom+18 && x+right>controls.left) {
        // A label above the home palace can tuck beside the controls.
        if (id===DEPARTURE_PORT && width>=1000 && x-controls.left<14) x=controls.left-right-7;
        else y=controls.bottom+18;
      }
      for (const previous of placed) {
        if (x+right>previous.left && x-half<previous.right && Math.abs(previous.y-y)<36) {
          y=previous.y + (y>=previous.y ? 36 : -36);
        }
      }
      placed.push({left:x-half-5,right:x+right+5,y});
      button.style.left=x+'px';
      button.style.top=y+'px';
    }
  }

  function draw(now) {
    frame=0;
    if (!stage?.isConnected || !stage.clientWidth || !stage.clientHeight) return;
    let dirty=false;
    const resizing=stage.clientWidth!==width || stage.clientHeight!==height;
    if (resizing) {
      width=stage.clientWidth;
      height=stage.clientHeight;
      magnification=initialZoom();
      dragOffset.set(0,0,0);
      renderer.setSize(width,height);
      dirty=true;
    }
    const target=topDown ? 1 : 0;
    if (Math.abs(angle-target)>.001 || Math.abs(yaw-desiredYaw)>.001) {
      angle=reducedMotion.matches ? target : THREE.MathUtils.lerp(angle,target,.12);
      yaw=reducedMotion.matches ? desiredYaw : THREE.MathUtils.lerp(yaw,desiredYaw,.175);
      dirty=true;
    }
    targetCenter.copy(dragOffset);
    if (!overview && cameraPort) {
      const local=sites[cameraPort].socket;
      const halfWidth=layout().halfWidth/magnification;
      const follow=Math.max(0,WIDTH*.5-halfWidth);
      const full=width/height>=1.25;
      const offset=cameraPort===DEPARTURE_PORT ? -2.9 : 0;
      const followX=THREE.MathUtils.clamp(local.x+offset,-follow,follow);
      targetCenter.x+=full ? THREE.MathUtils.lerp(.59,followX,THREE.MathUtils.smoothstep(magnification,1,1.45)) : followX;
      const baseFocus=cameraPort===DEPARTURE_PORT ? -11 : -3;
      const focus=THREE.MathUtils.lerp(baseFocus,local.z,THREE.MathUtils.smoothstep(magnification,1.21,1.85));
      targetCenter.z+=focus*(1-1/magnification)+(full ? -1.16 : cameraPort===DEPARTURE_PORT ? -1.75 : -.32)/magnification;
    }
    const {halfWidth,halfHeight,vertical}=layout();
    const limitX=overview ? 0 : Math.max(0,WIDTH/2-halfWidth/magnification);
    const limitZ=overview ? 0 : Math.max(0,DEPTH/2-halfHeight/(.775+.225*angle)/magnification);
    targetCenter.x=THREE.MathUtils.clamp(targetCenter.x,-limitX,limitX);
    targetCenter.z=THREE.MathUtils.clamp(targetCenter.z,-limitZ,limitZ);
    if (overview) {
      targetCenter.x=vertical ? .45 : .59;
      targetCenter.z=vertical ? -.56 : -1.16;
    }
    if (cameraCenter.distanceToSquared(targetCenter)>.00004) {
      cameraCenter.lerp(targetCenter,reducedMotion.matches || resizing ? 1 : .21);
      dirty=true;
    }
    if (drawAction(now)) dirty=true;
    if (dirty) project();
    for (const [id, { model, wake, landing, path, start, role, scale:size, pawn, pawnLanding, pawnSize, highlight, current }] of vessels) {
      const progress=path && !reducedMotion.matches ? THREE.MathUtils.clamp((now-start)/1400,0,1) : 1;
      const t=THREE.MathUtils.smoothstep(progress,0,1);
      wake.visible=progress<1;
      if (progress<1) {
        model.position.copy(path.getPointAt(t));
        model.position.y+=Math.sin(t*Math.PI)*.23;
        const tangent=path.getTangentAt(t);
        model.rotation.y=-Math.atan2(tangent.z,tangent.x);
        wake.position.set(model.position.x,.055,model.position.z);
        wake.rotation.y=model.rotation.y;
      } else {
        model.position.copy(landing);
        model.rotation.y=.23;
      }
      const sway=reducedMotion.matches ? 0 : Math.sin(now/560+role*.97);
      model.position.y+=.005+sway*.024;
      model.rotation.x=sway*.037;
      model.scale.lerp(scale.setScalar(progress<1 ? .64 : size),reducedMotion.matches ? 1 : .17);
      pawn.visible=pawn.children.length>0 && playing?.event.playerId!==id;
      if (progress<1) {
        pawn.position.set(model.position.x-.24*Math.cos(model.rotation.y), model.position.y+.38,
          model.position.z+.24*Math.sin(model.rotation.y));
        pawn.rotation.y=model.rotation.y+.4;
        pawn.scale.setScalar(.28);
      } else {
        pawn.position.lerp(pawnLanding, reducedMotion.matches ? 1 : .27);
        pawn.rotation.y=THREE.MathUtils.lerp(pawn.rotation.y,yaw,.16);
        pawn.scale.lerp(scale.setScalar(pawnSize),reducedMotion.matches ? 1 : .19);
      }
      highlight.visible=current && pawn.visible && progress>=1;
      highlight.position.set(pawn.position.x,pawn.position.y+.017,pawn.position.z);
      highlight.material.opacity=.70+sway*.16;
    }
    renderer.render(scene,camera);
    if (!reducedMotion.matches || playing || (pendingMotions.length && motionModels)
      || angle!==target || yaw!==desiredYaw) frame=requestAnimationFrame(draw);
  }

  function identifyPiece(element,event) {
    const {left,top,width,height}=element.getBoundingClientRect();
    hitPoint.set((event.clientX-left)/width*2-1,1-(event.clientY-top)/height*2);
    hitTest.setFromCamera(hitPoint,camera);
    const candidates=[...vessels.values()].flatMap(({pawn,model})=>[pawn,model]).filter(object=>object.visible);
    for (const {group,node} of Object.values(landmarks)) {
      if (group.visible) candidates.push(group,node);
    }
    let hit=hitTest.intersectObjects(candidates,true)[0]?.object;
    while (hit && !hit.userData.playerId && !hit.userData.port) hit=hit.parent;
    if (!hit) return false;
    const {port,playerId}=hit.userData;
    if (port) labels.find(label=>label.id===port)?.button.click();
    else element.dispatchEvent(new CustomEvent('pawnselect',{bubbles:true,detail:{id:playerId}}));
    return true;
  }

  function installDrag(element) {
    element.addEventListener('wheel',(event)=>{
      if (event.ctrlKey || overview) return;
      event.preventDefault();
      magnification=THREE.MathUtils.clamp(magnification*Math.exp(-event.deltaY*.0015),1,2.6);
      project();
      if (!frame) frame=requestAnimationFrame(draw);
    },{passive:false});
    element.addEventListener('pointerdown',(event)=>{
      if (event.target.closest('button') || event.button!==0) return;
      dragging={
        x:event.clientX,y:event.clientY,yaw:desiredYaw,id:event.pointerId,
        orbit:event.shiftKey && !topDown, offset:dragOffset.clone()
      };
      element.setPointerCapture(event.pointerId);
    });
    element.addEventListener('pointermove',(event)=>{
      if (!dragging || dragging.id!==event.pointerId) return;
      const dx=event.clientX-dragging.x;
      const dy=event.clientY-dragging.y;
      if (Math.hypot(dx,dy)<4) return;
      element.classList.add('dragging');
      if (overview) return;
      if (dragging.orbit) desiredYaw=THREE.MathUtils.clamp(dragging.yaw+dx*.006,-.48,.53);
      else {
        const unit=(camera.right-camera.left)/Math.max(width,1)/camera.zoom;
        const vertical=dy*unit*(topDown ? 1 : 1.30);
        const bearing=topDown ? 0 : yaw;
        dragOffset.x=THREE.MathUtils.clamp(dragging.offset.x-dx*unit*Math.cos(bearing)-vertical*Math.sin(bearing),-17,17);
        dragOffset.z=THREE.MathUtils.clamp(dragging.offset.z+dx*unit*Math.sin(bearing)-vertical*Math.cos(bearing),-8,8);
      }
      if (!frame) frame=requestAnimationFrame(draw);
    });
    element.addEventListener('pointerup',(event)=>{
      if (!dragging || dragging.id!==event.pointerId) return;
      if (Math.hypot(event.clientX-dragging.x,event.clientY-dragging.y)<5 && !identifyPiece(element,event)) {
        element.dispatchEvent(new CustomEvent('mapdismiss',{bubbles:true}));
      }
      dragging=null;
    });
    element.addEventListener('pointercancel',()=>{ dragging=null; });
    element.addEventListener('lostpointercapture',()=>{
      dragging=null;
      element.classList.remove('dragging');
    });
  }

  return {
    mount(element,snapshot,selected,{top,overview:fit}) {
      if (stage!==element) {
        resize.disconnect();
        stage=element;
        stage.prepend(renderer.domElement);
        resize.observe(stage);
        installDrag(stage);
      }
      game=snapshot;
      stage.dataset.view='3d';
      stage.dataset.assets=assetState;
      stage.dataset.effects=motionModels ? 'ready' : motionUnavailable ? 'unavailable' : 'loading';
      topDown=top;
      const current=snapshot.players[snapshot.turn].port;
      if (cameraPort!==current || overview!==fit) dragOffset.set(0,0,0);
      if (overview && !fit) magnification=initialZoom();
      cameraPort=current;
      overview=fit;
      if (fit) desiredYaw=0;
      labels=[...stage.querySelectorAll('[data-port]')].map((button)=>({id:button.dataset.port,button}));
      motionCaption=stage.querySelector('.motion-caption');
      loadPieces(snapshot);
      collectMotions(snapshot);
      if (pendingMotions.length || snapshot.players.some(player=>player.port!==DEPARTURE_PORT || player.builds)) loadEffects();
      announceMotion();
      project();
      const harbor=sites[selected].socket;
      selectedRing.position.set(harbor.x,.105,harbor.z);
      const start=landmarks[DEPARTURE_PORT];
      start.group.visible=start.node.visible=hasDeparture(snapshot);
      for (const route of paths) {
        const {visible,lit,color,near}=routeState(snapshot,selected,route);
        route.line.visible=visible;
        const bright=overview || near;
        route.paint.color.set(overview && !lit ? '#fbe3ac' : color);
        route.paint.transparent=!bright;
        route.paint.opacity=bright ? 1 : .66;
        route.paint.emissive.set(color);
        route.paint.emissiveIntensity=lit ? .64 : bright ? .23 : .01;
      }
      syncVessels(snapshot);
      if (!frame) frame=requestAnimationFrame(draw);
    },
    inMotion() {
      return Boolean(playing || (motionModels && pendingMotions.length));
    },
    reset() {
      seenMotion=undefined;
      cameraPort=undefined;
      overview=false;
      magnification=initialZoom();
      dragOffset.set(0,0,0);
      cameraCenter.set(0,0,0);
      pendingMotions.length=0;
      if (playing) playing.dispose();
      playing=null;
      motionFocus=0;
      workSite.clear();
      shownLevel=-1;
      for (const vessel of vessels.values()) removeVessel(vessel);
      vessels.clear();
      game=null;
    }
  };
}

export function mountMiniature(container,role) {
  let renderer;
  try { renderer=new THREE.WebGLRenderer({alpha:true,antialias:true}); }
  catch { return () => {}; }
  configure(renderer,false);
  let frame=0,disposed=false,model,ship,drag,width=0,height=0;
  let previewMotion = !reducedMotion.matches;
  const opened = performance.now();
  const scene=new THREE.Scene();
  storyLights(scene,false);
  const camera=new THREE.OrthographicCamera(-1.4,1.4,1.6,-1.6,.1,25);
  camera.position.set(0,3.27,7.7);
  camera.lookAt(0,1.44,0);
  const canvas=renderer.domElement;
  canvas.className='miniature-webgl';
  function schedule() {
    if (!frame && !disposed) frame=requestAnimationFrame(draw);
  }
  function draw() {
    frame=0;
    if (!container.isConnected || disposed || !model) return;
    const w=container.clientWidth,h=container.clientHeight;
    if (w>0 && h>0 && (w!==width || h!==height)) {
      width=w;
      height=h;
      renderer.setSize(w,h,false);
      const aspect=w/h;
      camera.top=Math.max(1.75, 3.04/aspect);
      camera.bottom=-camera.top;
      camera.right=camera.top*aspect;
      camera.left=-camera.right;
      camera.updateProjectionMatrix();
    }
    // Keep the faces and sail emblems in view until the player chooses an angle.
    if (previewMotion) model.rotation.y=.24 + .24*Math.sin((performance.now()-opened)/1750);
    ship.rotation.y=model.rotation.y;
    renderer.render(scene,camera);
    if (previewMotion) schedule();
  }
  const resize=new ResizeObserver(schedule);
  resize.observe(container);
  Promise.all([loadAsset('role-'+role),loadAsset('junk-'+role)]).then(([asset,vessel])=>{
    if (disposed || !container.isConnected) return;
    model=asset.clone();
    ship=vessel.clone();
    model.position.x=-1.74;
    model.rotation.y=.24;
    ship.position.set(.982,.132,0);
    ship.scale.setScalar(.94);
    scene.add(model,ship);
    container.append(canvas);
    container.dataset.ready='true';
    canvas.addEventListener('pointerdown',(event)=>{
      previewMotion=false;
      drag={x:event.clientX,y:model.rotation.y};
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove',(event)=>{
      if (!drag) return;
      model.rotation.y=drag.y+(event.clientX-drag.x)*.018;
      schedule();
    });
    canvas.addEventListener('lostpointercapture',()=>{ drag=null; });
    schedule();
  }).catch(()=>{});
  return ()=>{
    disposed=true;
    cancelAnimationFrame(frame);
    resize.disconnect();
    renderer.dispose();
    canvas.remove();
  };
}
