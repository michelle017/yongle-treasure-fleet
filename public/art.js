const SYMBOLS = {
  sail: ['......x......','.....xx......','....xxx.x....','...xxxx.xx...','..xxxxx.xxx..','..xxxxx.xxx..','......x......','.xxxxxxxxxxx.','..xxxxxxxxx..','...xxxxxxx...','.xx.....xx...','x..xxxxx..xxx'],
  book: ['.xxxx.xxxx.','xx..xxx..xx','x.x..x..x.x','x..x.x.x..x','x.x..x..x.x','x..x.x.x..x','x....x....x','xx...x...xx','.xxxxxxxxx.'],
  reset: ['..xx.......','..x..xxx...','xxxxxx..x..','.xx......x.','.........x.','x........x.','x.......x..','.x.....xx..','..xxxxx....'],
  players: ['..xx..xxx..','.xxxx.xxx..','.xxxx..xx..','..xx.......','.xxxx.xxx..','xxxxxx.xxxx','xxxxxx.xxxx'],
  coin: ['...xxxxx...','..xx...xx..','.xx..x..xx.','.x..xxx..x.','.x..xxx..x.','.x..xxx..x.','.xx..x..xx.','..xx...xx..','...xxxxx...'],
  supply: ['....xxx....','...xxxxx...','....xxx....','.....x.....','...xxxxx...','..xx...xx..','.xx.....xx.','.x.......x.','.xxxxxxxxx.','..xxxxxxx..'],
  crate: ['..xxxxxxx..','.xxxxxxxxx.','.xx.....xx.','.x.x...x.x.','.x..x.x..x.','.x...x...x.','.x..x.x..x.','.xx.....xx.','.xxxxxxxxx.'],
  seal: ['....xxx....','...xxxxx...','...xxxxx...','....xxx....','.....x.....','..xxxxxxx..','.xxxxxxxxx.','.xxxxxxxxx.','..xxxxxxx..'],
  hammer: ['..xxxxxx...','.xxxxxxxx..','....xxxx...','.....xx....','....xx.....','...xx......','..xx.......','.xx........'],
  port: ['.....x.....','....xxx....','..xxxxxxx..','.xx..x..xx.','...xxxxx...','..xxxxxxx..','.xx..x..xx.','..x..x..x..','..xxxxxxx..'],
  anchor: ['....xxx....','....x.x....','....xxx....','.....x.....','...xxxxx...','.....x.....','x....x....x','xx...x...xx','.xx..x..xx.','..xxxxxxx..','.....x.....'],
  wind: ['....xxx....','...x...x...','.xxxxxx....','.......xxx.','..xxxxx..xx','.........xx','...xxxxxxx.','.....x.....','......xx...'],
  star: ['.....x.....','....xxx....','....xxx....','xxxxxxxxxxx','.xxxxxxxxx.','..xxxxxxx..','...xxxxx...','..xxx.xxx..','..x.....x..'],
  arrow: ['.....x.....','......x....','.......x...','.xxxxxxxxx.','.......x...','......x....','.....x.....'],
  flag: ['.xxxxxxxx..','.xxxxxx....','.xxxxxxxx..','.x.........','.x.........','.x.........','.x.........','.x.........'],
  compass: ['.....x.....','.....x.....','....xxx....','....x.x....','..xx...xx..','xxx..x..xxx','..xx...xx..','....x.x....','....xxx....','.....x.....','.....x.....'],
  close: ['.x.......x.','..x.....x..','...x...x...','....x.x....','.....x.....','....x.x....','...x...x...','..x.....x..','.x.......x.']
};

// Shared engraved line motifs for the screen and the printed set.
const ENGRAVINGS = {
  flag: 'M4 22V3Q8 1 12 4Q16 7 21 4V14Q16 17 12 14Q8 11 4 13',
  menu: 'M5 5H21M5 12H21M5 19H21M2 5h.2M2 12h.2M2 19h.2',
  sail: 'M2 16Q12 18 22 15L18 20H6ZM11 3V16M11 4Q5 7 4 14L11 13M14 6L20 13H14ZM7 9L11 8',
  anchor: 'M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M12 8V22M7 11H17M2 14Q4 20 12 22Q20 20 22 14M2 18V14L6 15M18 15L22 14V18',
  compass: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16.5 7.5L13.5 13.5 7.5 16.5 10.5 10.5ZM12 1V5M12 19V23M1 12H5M19 12H23',
  wind: 'M2 8H12A3 3 0 1 0 9 5M3 12H19A3 3 0 1 0 16 9M5 16H14A3 3 0 1 1 11 19',
  coin: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9H15V15H9Z',
  supply: 'M8 8L6 3L12 5L18 3L16 8ZM8 9Q-4 21 10 21H14Q28 21 16 9M12 12V18M9 15H15',
  arrow: 'M2 12H22M15 5L22 12 15 19M3 8L7 12 3 16',
  close: 'M5 5L19 19M19 5L5 19',
  book: 'M12 6Q8 3 2 4V19Q7 18 12 21Q17 18 22 19V4Q16 3 12 6V21M5 9L9 10M5 13L9 14M15 10L19 9M15 14L19 13',
  port: 'M2 8Q7 8 12 3Q17 8 22 8L20 10H4ZM5 10V19M19 10V19M10 19V14H14V19M3 19H21M1 22H23',
  players: 'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 20Q2 14 9 14Q16 14 16 20M16 4Q22 8 16 12M18 14Q22 15 22 20',
  seal: 'M4 16V13L10 11L9 6Q9 1 15 4Q16 5 14 11L20 13V16ZM3 19H21V22H3Z',
  crate: 'M3 7L12 2L21 7V17L12 22L3 17ZM3 7L12 12L21 7M12 12V22M7 5L16 10',
  reset: 'M4 10A9 9 0 1 1 4 16M3 4V11L10 10',
  letter: 'M2 5H22V19H2ZM2 6L12 14L22 6',
  exchange: 'M2 8H21L16 3M22 16H3L8 21',
  hammer: 'M4 19L13 10M6 4L9 2L21 14L18 17ZM3 19L5 21L14 12',
  star: 'M12 2L15 9L22 10L17 15L18 22L12 18L6 22L7 15L2 10L9 9Z'
};

function engraveIcon(holder, path) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 72;
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  ctx.scale(3,3);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = 1.75;
  ctx.strokeStyle = getComputedStyle(holder).color;
  ctx.stroke(new Path2D(path));
  holder.append(canvas);
}

// Painted pieces share a 64-unit square so each occupies one cargo slot.
function paintPiece(canvas) {
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d');
  ctx.scale(3, 3);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  function paint(shape, fill, edge = '#562d19', width = 1.3) {
    const path = new Path2D(shape);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(path);
    }
    if (edge) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = width;
      ctx.stroke(path);
    }
  }
  function glaze(colors, top=6, bottom=59) {
    const shade = ctx.createLinearGradient(0,top,0,bottom);
    colors.forEach((color,i) => shade.addColorStop(i / (colors.length-1), color));
    return shade;
  }
  const gold = glaze(['#fff1a3','#ecb344','#a35115','#e4a247']);
  const ivory = glaze(['#fffbea','#fff8dc','#d3b382']);
  const good = canvas.dataset.good;
  switch (good) {
    case 'gold':
      for (const [x,y] of [[23,42],[23,35],[23,28],[23,21],[42,50],[42,43]]) {
        ctx.save();
        ctx.translate(x,y);
        paint('M-19 0H19V5A19 9 0 0 1 -19 5Z',glaze(['#f9a62a','#a65314'],0,12));
        paint('M-19 0A19 10 0 1 1 19 0A19 10 0 1 1 -19 0',glaze(['#fff0a2','#f8b02b'],-9,9));
        paint('M-15 0A15 7 0 1 1 15 0A15 7 0 1 1 -15 0',null,'#b4731e');
        paint('M-6 0L-1 -3L6 0L1 3Z','#72380d');
        ctx.restore();
      }
      break;
    case 'silk': {
      ctx.translate(32,32);
      ctx.rotate(-.46);
      paint('M-21 -3H22Q17 7 25 19H-18Q-26 11 -21 -3Z',glaze(['#861025','#ce2133','#fa5a3d'],-2,19));
      paint('M-19 15H22M-21 11H20', null, '#ffda75',1.5);
      paint('M-20 -17H19C29 -17 29 4 19 4H-20Z',glaze(['#851524','#fe7156','#d21f23','#710e22'],-17,4));
      paint('M-20 -17C-30 -17 -30 4 -20 4S-10 -17 -20 -17','#ffe5ae');
      paint('M-20 0C-26 0 -25 -13 -20 -13S-16 -3 -19 -3L-21 -6',null,'#a8201d',2);
      paint('M-11 -13H18',null,'#ffae6b');
      paint('M-5 -17H5Q12 -6 5 4H-5Q2 -6 -5 -17',glaze(['#ffd170','#fff7c2','#d08c27','#92511b'],-17,4));
      paint('M13 -16Q20 -6 13 3M17 -16Q24 -6 17 3',null,'#ffcf70',1.6);
      break;
    }
    case 'agar': {
      ctx.translate(32,32);
      ctx.rotate(-.42);
      for (const y of [12,0,-12]) {
        ctx.save();
        ctx.translate(0,y);
        const bark = glaze(['#ab6941','#734125','#411f18'],-7,7);
        paint('M-21 -8H21C27 -8 27 8 21 8H-21Z', bark);
        paint('M-21 -8C-29 -8 -29 8 -21 8S-13 -8 -21 -8','#c98952');
        paint('M-21 4C-25 4 -24 -5 -21 -5S-18 2 -20 2L-21 0',null,'#64391f',1.7);
        paint('M-14 -5H19',null,'#c48851');
        paint('M-5 -8H4Q8 0 4 8H-5Q-1 0 -5 -8',glaze(['#ffd170','#fff7c2','#d08c27','#92511b'],-8,8));
        ctx.restore();
      }
      break;
    }
    case 'tin':
      for (const [x,y] of [[3,33],[30,33],[16,16]]) {
        ctx.save();
        ctx.translate(x,y);
        paint('M0 7L7 0H26L30 12L23 20H-2Z',glaze(['#e6f8fc','#83969e','#475769'],0,20),'#424c5a');
        paint('M0 7L7 0H26L20 7Z','#f1faf9','#6b7a7a');
        paint('M20 7L26 0L30 12L23 20Z','#697684','#47525d');
        ctx.restore();
      }
      break;
    case 'porcelain':
      paint('M22 6H42Q37 18 43 23C63 37 50 48 43 54L44 58H20L21 54C14 48 1 37 21 23Q27 18 22 6Z',ivory,'#224271');
      paint('M22 8H42M23 20H41M20 55H44M13 33Q32 39 51 33M14 44Q32 50 50 44',null,'#225392',3);
      paint('M23 39Q32 52 41 39Q32 45 32 36Q32 45 23 39','#1f599c',null);
      break;
    case 'gem':
      paint('M4 24L17 10H47L60 24L32 56Z',glaze(['#ff9ca4','#f22e44','#770825']),'#71142a');
      paint('M4 24H60M17 10L21 24L32 56L43 24L47 10M21 24L32 10L43 24',null,'#ffe5b6',1.6);
      paint('M21 24L32 56L43 24','#ba0035',null);
      break;
    case 'pearl': {
      paint('M32 58C-6 46 1 14 15 18C16 7 26 6 32 13C38 6 48 7 49 18C63 14 70 46 32 58Z',ivory);
      paint('M15 18L32 54L49 18M32 13V36',null,'#bd8a5b',2);
      const pearl = ctx.createRadialGradient(25,26,1,32,34,16);
      ['white','#f5faf7','#c6d4ea','#756785'].forEach((color,i)=>pearl.addColorStop(i/3,color));
      paint('M48 34A16 16 0 1 1 16 34A16 16 0 1 1 48 34',pearl,'#88777a');
      break;
    }
    case 'spice':
    case 'frankincense':
      for (const [x,y] of [[23,22],[39,18],[50,28],[12,31],[32,28],[24,35],[43,35]]) {
        ctx.save();
        ctx.translate(x,y);
        paint('M-9 -3L-4 -9L6 -8L10 2L2 9L-8 6Z', good==='spice' ? '#be421b' : '#ffcf69');
        paint('M-5 -3L0 -6',null,'#fff0a8',2);
        ctx.restore();
      }
      paint('M4 32Q32 39 60 32Q56 53 41 54V58H23V54Q8 53 4 32Z',gold);
      paint('M7 37Q32 44 57 37M13 45Q32 51 51 45',null,'#7d341e',2);
      break;
    case 'fame':
      paint('M19 32L10 60L24 55L31 62L40 33M42 32L55 59L41 55L35 62L27 34','#ac3522');
      paint('M54 26A22 22 0 1 1 10 26A22 22 0 1 1 54 26',gold);
      paint('M49 26A17 17 0 1 1 15 26A17 17 0 1 1 49 26','#9b4517','#ffdf89',2);
      paint('M32 11L36 21L47 22L39 29L41 40L32 34L23 40L25 29L17 22L28 21Z',gold,'#ffed9d');
      break;
  }
}


export function paintIcons(root) {
  root.querySelectorAll('canvas[data-good]').forEach(paintPiece);
  for (const holder of root.querySelectorAll('[data-icon]:empty')) {
    const path = ENGRAVINGS[holder.dataset.icon];
    if (path) {
      engraveIcon(holder, path);
      continue;
    }
    const rows = SYMBOLS[holder.dataset.icon];
    if (!rows) continue;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 15;
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = getComputedStyle(holder).color;
    const x = Math.floor((15 - rows[0].length) / 2);
    const y = Math.floor((15 - rows.length) / 2);
    rows.forEach((line, j) => {
      for (let i = 0; i < line.length; i++) {
        if (line[i] === 'x') ctx.fillRect(x + i, y + j, 1, 1);
      }
    });
    holder.append(canvas);
  }
}

export const CONTINENTS = [
  [[0,0],[72,0],[77,15],[78,42],[67,61],[77,88],[83,99],[80,119],[71,131],[75,149],[89,166],[104,179],[118,177],[131,169],[141,171],[123,190],[113,209],[106,232],[89,242],[82,258],[78,280],[61,294],[48,303],[44,320],[0,320]],
  [[95,0],[326,0],[308,21],[290,27],[270,30],[247,48],[229,58],[212,65],[191,67],[183,81],[169,92],[161,95],[160,111],[151,127],[139,136],[125,151],[109,155],[96,146],[82,132],[86,120],[95,116],[100,107],[94,89],[98,68],[87,52],[87,34]],
  [[231,0],[498,0],[491,13],[469,23],[450,31],[433,52],[414,59],[395,59],[379,66],[371,80],[358,76],[348,67],[329,71],[309,90],[304,116],[297,135],[297,147],[303,166],[311,177],[302,187],[293,177],[282,159],[277,145],[271,134],[266,119],[263,104],[250,92],[249,79],[233,76],[219,61],[220,35]],
  [[471,0],[640,0],[640,78],[621,88],[608,85],[588,92],[564,99],[557,111],[545,111],[536,126],[528,132],[529,149],[519,162],[511,174],[513,190],[520,205],[515,214],[507,207],[499,198],[495,181],[489,167],[483,151],[475,132],[477,109],[469,91],[459,83],[449,63],[443,58],[444,36],[457,21]],
  [[316,182],[323,186],[332,195],[330,209],[323,215],[318,209],[315,202],[316,192]],
  [[425,228],[436,226],[447,231],[455,240],[468,246],[478,257],[489,263],[497,274],[510,288],[504,296],[494,298],[481,286],[472,283],[463,269],[451,263],[442,252],[433,241]],
  [[517,297],[536,295],[557,302],[574,298],[585,303],[591,311],[575,314],[560,310],[545,312],[528,307]],
  [[567,225],[577,211],[573,194],[587,183],[599,186],[609,168],[625,160],[640,160],[640,239],[631,250],[620,256],[607,250],[598,249],[585,256],[576,247]]
];

export const shipColors = ['#efc877', '#8bd5c7', '#e49a7b', '#9fafde', '#c6a6cf'];

function polygon(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
}

function rng(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function paintChart(canvas, { frame = true } = {}) {
  const ctx = canvas.getContext('2d');
  const rand = rng(614);
  const background = ctx.createLinearGradient(0, 0, 180, 320);
  background.addColorStop(0, '#163f48');
  background.addColorStop(.58, '#10303b');
  background.addColorStop(1, '#0b222e');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 640, 320);
  for (let x = 0; x <= 640; x += 24) {
    ctx.fillStyle = '#7fc5ad13';
    ctx.fillRect(x, 0, 1, 320);
  }
  for (let y = 0; y <= 320; y += 24) {
    ctx.fillStyle = '#7fc5ad13';
    ctx.fillRect(0, y, 640, 1);
  }
  for (let i = 0; i < 2300; i++) {
    const x = Math.floor(rand() * 640);
    const y = Math.floor(rand() * 320);
    ctx.fillStyle = rand() > .68 ? '#78c9bb35' : '#539b9824';
    ctx.fillRect(x, y, 1 + Math.floor(rand() * 6), 1);
  }

  for (const [index, points] of CONTINENTS.entries()) {
    polygon(ctx, points);
    ctx.strokeStyle = '#51a9993C';
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.strokeStyle = '#75ac8955';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#a1b080aa';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = index === 0 || index === 1 ? '#526957' : '#526b53';
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 1600; i++) {
      const x = Math.floor(rand() * 640);
      const y = Math.floor(rand() * 320);
      ctx.fillStyle = ['#728462', '#697c57', '#2e5346', '#415c4d', '#829370'][Math.floor(rand() * 5)];
      ctx.fillRect(x, y, 2 + Math.floor(rand() * 7), 1 + Math.floor(rand() * 3));
    }
    ctx.restore();
  }

  for (const [x, y, count] of [[27,96,19],[33,215,16],[134,66,15],[169,39,14],[286,41,20],[353,37,18],[417,25,19],[546,41,21],[599,54,17],[616,211,12],[451,249,5]]) {
    for (let i = 0; i < count; i++) {
      const dx = Math.floor(rand() * 40 - 20);
      const dy = Math.floor(rand() * 23 - 11);
      drawPeak(ctx, x + dx, y + dy, 2 + Math.floor(rand() * 4));
    }
  }

  if (frame) {
    ctx.strokeStyle = '#b8b79545';
    ctx.lineWidth = 1;
    ctx.strokeRect(8.5, 8.5, 623, 303);
    ctx.strokeRect(11.5, 11.5, 617, 297);
    for (const [x, y] of [[8,8],[628,8],[8,308],[628,308]]) {
      ctx.fillStyle = '#b5ad78';
      ctx.fillRect(x, y, 4, 4);
    }
  }
  drawCompass(ctx, 50, 42);
  ctx.fillStyle = '#aabfa788';
  ctx.font = '8px monospace';
  ctx.fillText('60° E', 256, 304);
  ctx.fillText('90° E', 397, 304);
  ctx.fillText('120° E', 550, 304);
}

function drawPeak(ctx, x, y, size) {
  ctx.fillStyle = '#263d36';
  ctx.fillRect(x - size, y, size * 2 + 2, 2);
  for (let z = 0; z < size; z++) {
    ctx.fillStyle = '#8a926e';
    ctx.fillRect(x - z, y - size + z, z + 2, 1);
    ctx.fillStyle = '#465a4a';
    ctx.fillRect(x + 1, y - size + z, z + 2, 1);
  }
  ctx.fillStyle = '#a8ae84';
  ctx.fillRect(x, y - size - 1, 1, 2);
}

function drawCompass(ctx, x, y) {
  ctx.strokeStyle = '#ddce9b70';
  ctx.beginPath();
  ctx.arc(x, y, 17, 0, 2 * Math.PI);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(i * Math.PI / 2);
    polygon(ctx, [[0,-21],[-4,-4],[0,0]]);
    ctx.fillStyle = '#e4c784cc';
    ctx.fill();
    polygon(ctx, [[0,-21],[4,-4],[0,0]]);
    ctx.fillStyle = '#e4c78466';
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#eee0ac';
  ctx.fillRect(x - 1, y - 1, 2, 2);
  ctx.font = '7px monospace';
  ctx.fillText('N', x - 2, y - 24);
}

export function paintRoutes(canvas, ports, routes, current, available) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 640, 320);
  for (const [from, to] of routes) {
    const [a, b] = [ports[from], ports[to]];
    const usable = (from === current && available.includes(to)) || (to === current && available.includes(from));
    const x1 = a.x * 6.4;
    const y1 = a.y * 3.2;
    const x2 = b.x * 6.4;
    const y2 = b.y * 3.2;
    const bend = Math.abs(x2 - x1) > 70 ? 8 : 4;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + bend, x2, y2);
    ctx.setLineDash(usable ? [5, 3] : [3, 4]);
    ctx.strokeStyle = usable ? '#f0ca78' : '#92b9ae9c';
    ctx.lineWidth = usable ? 1.4 : 1;
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

export function paintTown(canvas, port) {
  const ctx = canvas.getContext('2d');
  const palettes = {
    liujiagang: ['#ecd099', '#9e3429', '#ffca7c', '#4c8967'],
    melaka: ['#e0c48e', '#a84a36', '#eb9657', '#43876d'], champa: ['#e0b482', '#924736', '#e18b58', '#4e8871'],
    sumatra: ['#e0be94', '#745534', '#d19a5d', '#568b68'], ceylon: ['#e2ca91','#9b6240','#eab674','#68a278'],
    calicut: ['#e4c391','#915940','#df9966','#689a83'], hormuz: ['#e6cb9c','#427f85','#81b1a5','#639480'],
    adan: ['#e4c398','#776045','#c7a570','#588d78'], mogadishu: ['#e8c89b','#697548','#c4a16b','#63977d']
  };
  const [walls, roof, trim, leaves] = palettes[port];
  const rect = (color, x, y, w, h) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
  rect('#121d21', 4, 21, 24, 6);
  rect('#8d7859', 6, 22, 21, 3);
  rect('#b09c72', 9, 21, 16, 2);
  rect(leaves, 4, 14, 4, 5);
  rect('#203e36', 5, 17, 3, 5);
  rect(leaves, 25, 15, 4, 5);
  rect('#203e36', 26, 19, 2, 4);
  rect('#262e29', 8, 13, 17, 10);
  rect(walls, 10, 14, 13, 8);
  rect('#ac8d6a', 19, 15, 4, 6);
  rect('#392f28', 15, 17, 4, 5);
  rect('#705c49', 11, 17, 2, 2);
  if (port === 'hormuz' || port === 'adan' || port === 'mogadishu') {
    rect('#2e4240', 9, 12, 15, 3);
    rect(roof, 10, 10, 13, 3);
    rect(roof, 12, 8, 9, 2);
    rect(trim, 14, 6, 5, 3);
    rect(walls, 16, 4, 1, 3);
    rect(walls, 24, 9, 2, 11);
    rect(trim, 24, 7, 2, 3);
  } else {
    rect('#452d29', 7, 12, 19, 3);
    rect(roof, 8, 11, 17, 3);
    rect(trim, 10, 10, 13, 1);
    rect(roof, 11, 8, 11, 2);
    rect(trim, 13, 7, 7, 1);
    rect(roof, 14, 6, 5, 1);
    rect(port === 'melaka' ? '#f4c272' : walls, 16, 4, 1, 3);
  }
  rect('#597e74', 2, 28, 9, 1);
  rect('#608e7d', 19, 28, 11, 1);
  rect('#86a88b', 12, 27, 7, 1);
}

export function paintShip(canvas, color, facing = 1) {
  const ctx = canvas.getContext('2d');
  ctx.translate(facing < 0 ? canvas.width : 0, 0);
  ctx.scale(facing, 1);
  const rect = (fill, x, y, w, h) => { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); };
  rect('#12262a', 2, 21, 32, 4);
  rect('#739b92', 0, 24, 26, 1);
  rect('#cba164', 3, 18, 30, 2);
  rect('#6e3d2c', 4, 20, 27, 2);
  rect('#402f2c', 6, 22, 23, 2);
  rect('#e3b36c', 8, 20, 2, 1);
  rect('#e3b36c', 13, 20, 2, 1);
  rect('#e3b36c', 18, 20, 2, 1);
  rect('#e3b36c', 23, 20, 2, 1);
  const masts = [[8,8,6,8],[17,2,9,14],[28,9,5,7]];
  for (const [x, y, width, height] of masts) {
    rect('#533c2c', x, y - 1, 1, 18 - y);
    rect('#55473a', x - width + 1, y + 2, width, height - 1);
    rect(color, x - width, y + 1, width, height - 1);
    for (let stripe = 4; stripe < height; stripe += 4) rect('#59453874', x - width, y + stripe, width, 1);
    rect('#fff0b49c', x - width, y + 1, width, 1);
  }
  rect('#c7654c', 18, 1, 6, 2);
}

export function paintPortrait(canvas, role) {
  const ctx = canvas.getContext('2d');
  const colors = ['#a54d37','#637f62','#4e797c','#8c6f52','#7a667f'];
  const rect = (fill, x, y, width, height) => { ctx.fillStyle = fill; ctx.fillRect(x, y, width, height); };
  rect('#191e20', 0, 0, 20, 20);
  rect('#32423b', 1, 1, 18, 18);
  rect(colors[role], 3, 14, 14, 5);
  rect(colors[role], 5, 12, 10, 4);
  rect('#e0a876', 7, 7, 7, 7);
  rect('#bd805a', 12, 8, 2, 5);
  rect('#241f22', 6, 4, 9, 4);
  rect('#241f22', 8, 2, 5, 3);
  rect('#d8ac67', 6, 6, 9, 1);
  rect('#241f22', 8, 9, 1, 1);
  rect('#241f22', 11, 9, 1, 1);
  rect('#6c4130', 10, 12, 2, 1);
  rect('#d8ac67', 9, 14, 2, 4);
}
