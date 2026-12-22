import * as THREE from 'three';

export const PORT_MOTION_ASSETS = ['buy', 'sell', 'treaty', 'stamp', 'mallet', 'timber', 'workshop'];
const length = { buy: 1610, sell: 1610, diplomacy: 1910, build: 2180 };
const colors = { buy: '#acddbd', sell: '#ffdc88', diplomacy: '#f6b57e', build: '#ffd38a' };

const clamp = (value) => Math.min(1, Math.max(0, value));
const smooth = (value, from, to) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const beat = (value, center, width) => 1 - smooth(Math.abs(value - center), 0, width);
const lerp = THREE.MathUtils.lerp;

function makePose(model) {
  const joints = {};
  model.traverse((node) => {
    const name = node.userData.gesture;
    if (name) joints[name] = { node, rest: node.rotation.clone() };
  });
  function turn(name, x = 0, y = 0, z = 0) {
    const joint = joints[name];
    if (joint) {
      const { node, rest } = joint;
      node.rotation.set(rest.x + x, rest.y + y, rest.z + z, rest.order);
    }
  }
  if (joints.equipment) joints.equipment.node.visible = false;
  return turn;
}

function platform(group) {
  const stone = new THREE.MeshStandardMaterial({ color: '#745339', roughness: .76 });
  const edging = new THREE.MeshStandardMaterial({ color: '#b88752', roughness: .58, metalness: .14 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.39, 1.47, .103, 10), stone);
  base.scale.x = 1.04;
  base.scale.z = .63;
  base.position.y = .05;
  base.castShadow = true;
  base.receiveShadow = true;
  const trim = new THREE.Mesh(new THREE.CylinderGeometry(1.36, 1.40, .033, 10), edging);
  trim.scale.copy(base.scale);
  trim.position.y = .116;
  trim.receiveShadow = true;
  group.add(base, trim);
  for (const x of [-.89,.89]) {
    for (const z of [-.39,.39]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(.13,.24,.13), stone.clone());
      post.position.set(x,.005,z);
      post.castShadow = true;
      group.add(post);
    }
  }
}

function addProp(group, asset) {
  const wrapper = new THREE.Group();
  wrapper.add(asset.clone());
  group.add(wrapper);
  return wrapper;
}

function exchange(t, item, from, to, lift, size) {
  item.position.set(
    lerp(from[0], to[0], t),
    lerp(from[1], to[1], t) + Math.sin(t * Math.PI) * lift,
    lerp(from[2], to[2], t)
  );
  item.rotation.set(.09 * Math.sin(t * Math.PI), lerp(-.28, .26, t), 0);
  item.scale.setScalar(size);
}

function impactMarker(group, color) {
  const face = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(.33, .36, 40), face);
  ring.rotation.x = -Math.PI / 2;
  group.add(ring);
  const chipPaint = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false });
  const chips = Array.from({ length: 10 }, (_, i) => {
    const flake = new THREE.Mesh(new THREE.OctahedronGeometry(.043 + (i % 3) * .012), chipPaint);
    group.add(flake);
    return flake;
  });
  return {
    play(phase, strength, x, y, z, allowParticles) {
      ring.position.set(x, y, z);
      ring.scale.setScalar(lerp(.50, 2.5, phase));
      face.opacity = strength * (1 - phase) * .83;
      chipPaint.opacity = strength * (1 - phase) * .85;
      chips.forEach((chip, i) => {
        chip.visible = allowParticles && chipPaint.opacity > .02;
        if (!chip.visible) return;
        const angle = i / chips.length * Math.PI * 2;
        const radius = .12 + phase * (.27 + (i % 4) * .13);
        chip.position.set(x + Math.cos(angle) * radius, y + .04 + Math.sin(phase * Math.PI) * (.26 + (i % 3) * .16),
          z + Math.sin(angle) * radius);
        chip.rotation.set(phase * 4 + angle, phase * 9, 0);
        chip.scale.setScalar(.7 + (1 - phase) * .34);
      });
    }
  };
}

export function animatePortAction(event, scene, anchor, models, role, start, reducedMotion) {
  const kind = event.type;
  const stage = new THREE.Group();
  stage.position.copy(anchor);
  stage.rotation.y = .24;
  platform(stage);
  const pawn = new THREE.Group();
  const model = models['role-' + role].clone();
  pawn.add(model);
  pawn.scale.setScalar(.76);
  stage.add(pawn);
  const pose = makePose(model);
  const impact = impactMarker(stage, colors[kind]);
  const props = kind === 'diplomacy' ? ['treaty', 'stamp'] : kind === 'build' ? ['timber', 'mallet'] : ['buy', 'sell'];
  const [first, second] = props.map((id) => addProp(stage, models[id]));
  scene.add(stage);

  function trade(t, fade) {
    const buying = kind === 'buy';
    const hand = [-.25, .89, .26];
    const counter = [.61, .16, .31];
    const cargoTravel = smooth(t, .37, .72);
    const coinTravel = smooth(t, .20, .52);
    exchange(cargoTravel, first, buying ? counter : hand, buying ? hand : counter, .34, .48 * fade);
    exchange(coinTravel, second, buying ? hand : counter, buying ? counter : hand, .50, .54 * fade);
    if (buying) first.position.y = lerp(first.position.y, .26, smooth(t, .75, .96));
    else second.position.y = lerp(second.position.y, .28, smooth(t, .63, .88));
    const reach = beat(t, .48, .36);
    pawn.rotation.y = .27 + reach * .24;
    pose('torso', reach * .16, .12);
    pose('leftUpper', -.48 * reach, 0, .19 * reach);
    pose('rightUpper', -.73 * reach, 0, .09 * reach);
    pose('leftLower', -.47 * reach, 0, .06 * reach);
    pose('rightLower', -.55 * reach, 0, -.10 * reach);
    impact.play(smooth(t, .55, .90), smooth(t, .51, .58) * fade, .54, .17, .31, !reducedMotion);
  }

  function diplomacy(t, fade) {
    const offer = smooth(t, .1, .49);
    const bow = beat(t, .53, .34);
    exchange(offer, first, [-.39, 1.0, .24], [.51, .19, .36], .32, .72 * fade);
    first.rotation.y = lerp(-.39, .11, offer);
    const sealDrop = smooth(t, .50, .72);
    const rebound = smooth(t, .73, .88);
    second.position.set(.56, lerp(1.21, .295, sealDrop) + rebound * .18, .31);
    second.scale.setScalar(.78 * fade * smooth(t, .32, .49));
    second.rotation.y = -.20 + (1 - sealDrop) * .42;
    pawn.rotation.y = .25;
    pose('torso', bow * .39);
    pose('leftUpper', -.83 * bow, 0, .23 * bow);
    pose('rightUpper', -.80 * bow, 0, -.14 * bow);
    pose('leftLower', -.65 * bow);
    pose('rightLower', -.57 * bow);
    impact.play(smooth(t, .71, .99), smooth(t, .67, .74) * fade, .56, .24, .31, !reducedMotion);
  }

  function construction(t, fade) {
    const hits = [.36, .56, .73];
    const charge = Math.max(...hits.map((h) => beat(t, h - .09, .071)));
    const strike = Math.max(...hits.map((h) => beat(t, h, .060)));
    const lastHit = [...hits].reverse().find((point) => t >= point);
    const impactPhase = lastHit === undefined ? 1 : smooth(t, lastHit, lastHit + .19);
    const rise = smooth(t, .08, .36);
    const settled = smooth(t, .63, .88);
    first.position.set(.41, .135 + rise * .19 - settled * .16, .29);
    first.scale.setScalar(.80 * fade);
    first.rotation.y = -.23 + strike * .077 * (1 - settled);
    second.position.set(-.04 + charge * .04, .79 + charge * .49 - strike * .28, .30 + strike * .24);
    second.rotation.set(.41 - charge * 1.22 + strike * 1.14, -.17, -.67 + charge * .12 - strike * .28);
    second.scale.setScalar(.95 * fade);
    pawn.rotation.y = .35;
    pose('torso', .10 + strike * .23, charge * -.10);
    pose('rightUpper', -.39 - charge * 1.08 + strike * .21, 0, -.07);
    pose('rightLower', -.26 - charge * .68 + strike * .20);
    pose('leftUpper', -.18 - strike * .22);
    impact.play(impactPhase, fade, .49, .21, .32, !reducedMotion);
  }

  const updatePose = kind === 'diplomacy' ? diplomacy : kind === 'build' ? construction : trade;
  return {
    event, anchor,
    draw(now) {
      const time = (now - start) / (reducedMotion ? 600 : length[kind]);
      const complete = time >= 1;
      const progress = reducedMotion ? .77 : clamp(time);
      const arrival = smooth(progress, 0, .15);
      const fade = reducedMotion ? 1 : (1 - smooth(progress, .92, 1)) * arrival;
      pawn.position.set(-.64 - (1 - arrival) * .22, .133, .14);
      stage.scale.setScalar(reducedMotion ? 1 : .90 + arrival * .10);
      updatePose(progress, fade);
      return { complete, progress, focus: reducedMotion ? 0 : smooth(progress, 0, .20) * (1 - smooth(progress, .74, 1)) };
    },
    dispose() {
      scene.remove(stage);
      // The GLB meshes share their geometry and materials with the board.
      for (const child of stage.children) {
        if (!child.isMesh) continue;
        child.geometry.dispose();
        child.material.dispose();
      }
    }
  };
}
