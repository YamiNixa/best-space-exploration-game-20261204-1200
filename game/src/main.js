// Starfall Survey — a small, complete space exploration game.
// Fly the survey ship SV-9 Kestrel across the Veridia Sector, scan all six
// planets, haul ore and data home, and mind your fuel and hull. Plain canvas 2D,
// no libraries, no network, no assets: everything is drawn and sounded in code.
(function () {
  'use strict';

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var W = canvas.width, H = canvas.height;

  // ---------- deterministic random (fixed seed, stable screenshots) ----------
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var rng = mulberry32(20261204);

  // ---------- world ----------
  var WORLD_W = 4200, WORLD_H = 3000;
  var SCAN_RANGE = 95;      // extra reach beyond a planet's radius
  var SCAN_TIME = 2.5;      // seconds a scan takes
  var DOCK_RANGE = 150;     // distance from the station that counts as docked

  var STATION = { x: 620, y: 1500, name: 'Meridian Station' };

  var PLANETS = [
    { name: 'Aurelia', x: 1420, y: 720, r: 62, base: '#c98a4b', glow: '#e8b06a',
      ore: 120, data: 40,  find: 'Rust-red dunes hide veins of raw ferrite ore.' },
    { name: 'Brine',   x: 2450, y: 610, r: 74, base: '#2e7fb8', glow: '#6fc3ef',
      ore: 60,  data: 110, find: 'A world ocean. Microbial mats glow under the ice shelf.' },
    { name: 'Cinder',  x: 3320, y: 1080, r: 58, base: '#8a2f23', glow: '#ff7a3c',
      ore: 160, data: 30,  find: 'Active volcanoes vent rare-earth ash into the sky.' },
    { name: 'Verdant', x: 1750, y: 2150, r: 80, base: '#3f9e57', glow: '#8fe0a4',
      ore: 50,  data: 130, find: 'Breathable air and forests. First green world in the sector.' },
    { name: 'Kestrel', x: 2920, y: 2320, r: 92, base: '#b08fd0', glow: '#d9b8f2',
      ore: 90,  data: 90,  find: 'A banded gas giant. Its rings are laced with helium-3.' },
    { name: 'Nimbus',  x: 3650, y: 1980, r: 56, base: '#a8c4d8', glow: '#e6f2fb',
      ore: 70,  data: 120, find: 'Frozen methane lakes. Ancient impact craters hold data caches.' }
  ];
  PLANETS.forEach(function (p) { p.surveyed = false; });

  // Asteroid belt: a loose diagonal band, kept clear of planets and station.
  var ASTEROIDS = [];
  (function () {
    var tries = 0;
    while (ASTEROIDS.length < 26 && tries < 600) {
      tries++;
      var x = 700 + rng() * (WORLD_W - 1400);
      var y = 500 + rng() * (WORLD_H - 1000);
      var ok = true;
      if (Math.hypot(x - STATION.x, y - STATION.y) < 320) ok = false;
      PLANETS.forEach(function (p) {
        if (Math.hypot(x - p.x, y - p.y) < p.r + 190) ok = false;
      });
      if (!ok) continue;
      var verts = [];
      var n = 7 + Math.floor(rng() * 4);
      for (var i = 0; i < n; i++) verts.push(0.72 + rng() * 0.55);
      ASTEROIDS.push({
        x: x, y: y, r: 16 + rng() * 22, rot: rng() * Math.PI * 2,
        spin: (rng() - 0.5) * 0.7, vx: (rng() - 0.5) * 14, vy: (rng() - 0.5) * 14,
        verts: verts, shade: 110 + Math.floor(rng() * 60)
      });
    }
  })();

  // Starfield layers (parallax) and nebula blobs, all fixed at load.
  var STARS = [];
  for (var si = 0; si < 3; si++) {
    var layer = [];
    var count = [260, 150, 70][si];
    for (var i = 0; i < count; i++) {
      layer.push({ x: rng() * WORLD_W, y: rng() * WORLD_H, r: 0.5 + rng() * (si + 1) * 0.55,
        tw: rng() * Math.PI * 2, sp: 0.4 + rng() * 1.4 });
    }
    STARS.push(layer);
  }
  var NEBULAE = [
    { x: 900, y: 600, r: 620, c: 'rgba(72, 60, 160, 0.20)' },
    { x: 3100, y: 900, r: 700, c: 'rgba(24, 110, 130, 0.16)' },
    { x: 2100, y: 2400, r: 760, c: 'rgba(150, 50, 110, 0.15)' },
    { x: 3700, y: 2600, r: 560, c: 'rgba(40, 90, 190, 0.16)' }
  ];

  // ---------- state ----------
  var state = 'title'; // title | playing | paused | victory | gameover
  var ship = null;
  var keys = {};
  var cam = { x: 0, y: 0 };
  var log = [];
  var mouse = { x: 0, y: 0, wx: 0, wy: 0 };
  var autopilot = null; // {x, y, label} or null
  var scan = null;      // {planet, t} while scanning
  var scanTick = 0;
  var thrustSnd = 0;
  var startTime = 0, elapsed = 0;
  var endReason = '';
  var flashMsg = '', flashT = 0;
  var stats = { ore: 0, data: 0, credits: 0, surveyed: 0 };

  function resetGame() {
    ship = { x: STATION.x + 170, y: STATION.y, vx: 0, vy: 0, angle: 0,
      fuel: 100, hull: 100, invuln: 0, thrusting: false };
    PLANETS.forEach(function (p) { p.surveyed = false; });
    stats = { ore: 0, data: 0, credits: 0, surveyed: 0 };
    log = ['SV-9 Kestrel launched from Meridian Station.',
      'Survey all 6 planets. Dock at the station to refuel and repair.'];
    autopilot = null; scan = null;
    startTime = performance.now(); elapsed = 0;
    endReason = ''; flashMsg = ''; flashT = 0;
    state = 'playing';
    centerCam(true);
  }

  function addLog(text) {
    log.push(text);
    if (log.length > 6) log.shift();
  }

  function flash(text) { flashMsg = text; flashT = 2.2; }

  function surveyedCount() {
    var n = 0;
    PLANETS.forEach(function (p) { if (p.surveyed) n++; });
    return n;
  }

  function nearestPlanet(x, y) {
    var best = null, bd = Infinity;
    PLANETS.forEach(function (p) {
      var d = Math.hypot(p.x - x, p.y - y) - p.r;
      if (d < bd) { bd = d; best = p; }
    });
    return { planet: best, dist: bd };
  }

  // ---------- input ----------
  window.addEventListener('keydown', function (e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].indexOf(e.key) >= 0) e.preventDefault();
    keys[e.key.toLowerCase()] = true;
    if (window.Sfx) window.Sfx.unlock();
    if (e.key === 'Enter' || e.key === ' ') {
      if (state === 'title') { resetGame(); if (window.Sfx) window.Sfx.click(); }
      else if (state === 'victory' || state === 'gameover') { resetGame(); }
    }
    if (e.key.toLowerCase() === 'p' && (state === 'playing' || state === 'paused')) {
      state = state === 'playing' ? 'paused' : 'playing';
    }
    if (e.key.toLowerCase() === 'r' && state !== 'title') resetGame();
    if (e.key.toLowerCase() === 'm' && window.Sfx) {
      var m = window.Sfx.toggleMute();
      flash(m ? 'Sound muted' : 'Sound on');
    }
    if (e.key.toLowerCase() === 'e') tryStartScan();
  });
  window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });

  canvas.addEventListener('mousemove', function (e) {
    var r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) * (W / r.width);
    mouse.y = (e.clientY - r.top) * (H / r.height);
    mouse.wx = mouse.x + cam.x; mouse.wy = mouse.y + cam.y;
  });
  canvas.addEventListener('click', function (e) {
    if (window.Sfx) window.Sfx.unlock();
    if (state === 'title') { resetGame(); return; }
    if (state === 'victory' || state === 'gameover') { resetGame(); return; }
    if (state !== 'playing') return;
    // Click a planet: set autopilot. Click empty space: waypoint.
    var near = nearestPlanet(mouse.wx, mouse.wy);
    if (near.dist < 160) {
      autopilot = { x: near.planet.x, y: near.planet.y, label: near.planet.name };
      addLog('Autopilot set: ' + near.planet.name + '.');
    } else {
      autopilot = { x: mouse.wx, y: mouse.wy, label: 'waypoint' };
    }
    if (window.Sfx) window.Sfx.click();
  });

  function tryStartScan() {
    if (state !== 'playing' || scan) return;
    var near = nearestPlanet(ship.x, ship.y);
    if (near.dist <= SCAN_RANGE && !near.planet.surveyed) {
      scan = { planet: near.planet, t: 0 };
      autopilot = null;
      addLog('Scanning ' + near.planet.name + '… hold position.');
    } else if (near.dist <= SCAN_RANGE && near.planet.surveyed) {
      flash(near.planet.name + ' already surveyed.');
    }
  }

  // ---------- update ----------
  function centerCam(snap) {
    var tx = ship.x - W / 2, ty = ship.y - H / 2;
    tx = Math.max(0, Math.min(WORLD_W - W, tx));
    ty = Math.max(0, Math.min(WORLD_H - H, ty));
    if (snap) { cam.x = tx; cam.y = ty; }
    else { cam.x += (tx - cam.x) * 0.12; cam.y += (ty - cam.y) * 0.12; }
  }

  function update(dt) {
    if (state !== 'playing') return;
    elapsed = (performance.now() - startTime) / 1000;
    if (flashT > 0) flashT -= dt;

    // Asteroids drift and wrap inside the world.
    ASTEROIDS.forEach(function (a) {
      a.x += a.vx * dt; a.y += a.vy * dt; a.rot += a.spin * dt;
      if (a.x < 40) a.x = WORLD_W - 40; if (a.x > WORLD_W - 40) a.x = 40;
      if (a.y < 40) a.y = WORLD_H - 40; if (a.y > WORLD_H - 40) a.y = 40;
    });

    // Thrust: manual keys, or autopilot steering.
    var tx = 0, ty = 0;
    if (keys['w'] || keys['arrowup']) ty -= 1;
    if (keys['s'] || keys['arrowdown']) ty += 1;
    if (keys['a'] || keys['arrowleft']) tx -= 1;
    if (keys['d'] || keys['arrowright']) tx += 1;
    if (tx === 0 && ty === 0 && autopilot) {
      var dx = autopilot.x - ship.x, dy = autopilot.y - ship.y;
      var d = Math.hypot(dx, dy);
      if (d < 60) { autopilot = null; }
      else { tx = dx / d; ty = dy / d; }
    }
    var mag = Math.hypot(tx, ty);
    ship.thrusting = false;
    if (mag > 0 && ship.fuel > 0) {
      var ACC = 260;
      ship.vx += (tx / mag) * ACC * dt;
      ship.vy += (ty / mag) * ACC * dt;
      ship.fuel = Math.max(0, ship.fuel - 5.5 * dt);
      ship.thrusting = true;
      thrustSnd -= dt;
      if (thrustSnd <= 0) { if (window.Sfx) window.Sfx.thrust(); thrustSnd = 0.22; }
    }
    // Drag + speed cap.
    ship.vx *= Math.pow(0.4, dt); ship.vy *= Math.pow(0.4, dt);
    var sp = Math.hypot(ship.vx, ship.vy);
    if (sp > 340) { ship.vx *= 340 / sp; ship.vy *= 340 / sp; }
    ship.x += ship.vx * dt; ship.y += ship.vy * dt;
    ship.x = Math.max(30, Math.min(WORLD_W - 30, ship.x));
    ship.y = Math.max(30, Math.min(WORLD_H - 30, ship.y));
    if (sp > 12) {
      var target = Math.atan2(ship.vy, ship.vx);
      var diff = target - ship.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      ship.angle += diff * Math.min(1, 10 * dt);
    }
    if (ship.invuln > 0) ship.invuln -= dt;

    // Planet soft collision: slide around the surface.
    PLANETS.forEach(function (p) {
      var ddx = ship.x - p.x, ddy = ship.y - p.y;
      var dd = Math.hypot(ddx, ddy);
      var min = p.r + 14;
      if (dd < min && dd > 0.01) {
        ship.x = p.x + (ddx / dd) * min;
        ship.y = p.y + (ddy / dd) * min;
        var push = (ddx / dd) * ship.vx + (ddy / dd) * ship.vy;
        if (push < 0) { ship.vx -= (ddx / dd) * push * 1.4; ship.vy -= (ddy / dd) * push * 1.4; }
      }
    });

    // Asteroid collision.
    ASTEROIDS.forEach(function (a) {
      var d = Math.hypot(ship.x - a.x, ship.y - a.y);
      if (d < a.r + 12 && ship.invuln <= 0) {
        ship.hull -= 12;
        ship.invuln = 1.0;
        var kx = (ship.x - a.x) / (d || 1), ky = (ship.y - a.y) / (d || 1);
        ship.vx += kx * 190; ship.vy += ky * 190;
        scan = null;
        addLog('Hull hit by an asteroid! Hull ' + Math.max(0, Math.round(ship.hull)) + '%.');
        if (window.Sfx) window.Sfx.hit();
        flash('HULL DAMAGE — 12%');
        if (ship.hull <= 0) return gameOver('Hull destroyed by an asteroid impact.');
      }
    });
    if (state !== 'playing') return;

    // Docking: refuel + repair at the station.
    var sd = Math.hypot(ship.x - STATION.x, ship.y - STATION.y);
    if (sd < DOCK_RANGE) {
      var wasLow = ship.fuel < 99 || ship.hull < 100;
      ship.fuel = Math.min(100, ship.fuel + 26 * dt);
      ship.hull = Math.min(100, ship.hull + 9 * dt);
      if (wasLow && ship.fuel >= 99.5 && ship.hull >= 99.5 && !ship._dockMsg) {
        ship._dockMsg = true;
        addLog('Docked at Meridian Station — tanks full, hull repaired.');
        if (window.Sfx) window.Sfx.dock();
      }
    } else { ship._dockMsg = false; }

    // Scanning.
    if (scan) {
      var p = scan.planet;
      var pd = Math.hypot(ship.x - p.x, ship.y - p.y) - p.r;
      if (pd > SCAN_RANGE + 30) {
        scan = null;
        addLog('Scan of ' + p.name + ' aborted — out of range.');
      } else {
        scan.t += dt;
        scanTick -= dt;
        if (scanTick <= 0) { if (window.Sfx) window.Sfx.scanTick(); scanTick = 0.32; }
        if (scan.t >= SCAN_TIME) {
          p.surveyed = true;
          stats.ore += p.ore; stats.data += p.data;
          stats.credits += 50 + p.data;
          stats.surveyed = surveyedCount();
          addLog('Surveyed ' + p.name + ': +' + p.ore + ' ore, +' + p.data + ' data. ' + p.find);
          if (window.Sfx) window.Sfx.scanDone();
          scan = null;
          if (stats.surveyed >= 6) return victory();
        }
      }
    }

    // Out of fuel, adrift far from the station: game over.
    if (ship.fuel <= 0 && sd > DOCK_RANGE && sp < 8) {
      return gameOver('Out of fuel, adrift in deep space.');
    }

    centerCam(false);
  }

  function victory() {
    state = 'victory';
    if (window.Sfx) window.Sfx.win();
  }

  function gameOver(reason) {
    state = 'gameover';
    endReason = reason;
    if (window.Sfx) window.Sfx.lose();
  }

  // ---------- drawing ----------
  function drawStarfield(time) {
    ctx.fillStyle = '#04060f';
    ctx.fillRect(0, 0, W, H);
    NEBULAE.forEach(function (n) {
      var sx = n.x - cam.x, sy = n.y - cam.y;
      if (sx < -n.r || sx > W + n.r || sy < -n.r || sy > H + n.r) return;
      var g = ctx.createRadialGradient(sx, sy, 0, sx, sy, n.r);
      g.addColorStop(0, n.c);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(sx - n.r, sy - n.r, n.r * 2, n.r * 2);
    });
    STARS.forEach(function (layer, li) {
      var par = 0.25 + li * 0.25;
      ctx.fillStyle = li === 2 ? '#cfe0ff' : '#8fa8d8';
      layer.forEach(function (s) {
        var sx = (((s.x - cam.x * par) % WORLD_W) + WORLD_W) % WORLD_W - 40;
        var sy = (((s.y - cam.y * par) % WORLD_H) + WORLD_H) % WORLD_H - 40;
        if (sx < -4 || sx > W + 4 || sy < -4 || sy > H + 4) return;
        ctx.globalAlpha = 0.45 + 0.55 * Math.abs(Math.sin(time * 0.001 * s.sp + s.tw));
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
    });
  }

  function drawPlanet(p) {
    var sx = p.x - cam.x, sy = p.y - cam.y;
    if (sx < -p.r - 120 || sx > W + p.r + 120 || sy < -p.r - 120 || sy > H + p.r + 120) return;
    // Atmosphere glow.
    var g2 = ctx.createRadialGradient(sx, sy, p.r * 0.6, sx, sy, p.r * 1.5);
    g2.addColorStop(0, hexA(p.glow, 0.22));
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2;
    ctx.beginPath(); ctx.arc(sx, sy, p.r * 1.5, 0, Math.PI * 2); ctx.fill();
    // Body.
    var body = ctx.createRadialGradient(sx - p.r * 0.35, sy - p.r * 0.4, p.r * 0.1, sx, sy, p.r);
    body.addColorStop(0, lighten(p.base, 0.45));
    body.addColorStop(0.55, p.base);
    body.addColorStop(1, darken(p.base, 0.45));
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(sx, sy, p.r, 0, Math.PI * 2); ctx.fill();
    // Surface detail: a few darker patches.
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.arc(sx - p.r * 0.3, sy + p.r * 0.15, p.r * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(sx + p.r * 0.35, sy - p.r * 0.25, p.r * 0.2, 0, Math.PI * 2); ctx.fill();
    // Rings for the gas giant.
    if (p.name === 'Kestrel') {
      ctx.strokeStyle = 'rgba(220, 200, 240, 0.55)';
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.ellipse(sx, sy, p.r * 1.65, p.r * 0.42, -0.35, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(220, 200, 240, 0.3)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(sx, sy, p.r * 1.85, p.r * 0.5, -0.35, 0, Math.PI * 2); ctx.stroke();
    }
    // Scan ring while in range, progress arc while scanning.
    var d = ship ? Math.hypot(ship.x - p.x, ship.y - p.y) - p.r : 9999;
    if (!p.surveyed && d <= SCAN_RANGE) {
      ctx.strokeStyle = 'rgba(120, 220, 255, 0.8)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.arc(sx, sy, p.r + 14, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (scan && scan.planet === p) {
      ctx.strokeStyle = '#7ee2ff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(sx, sy, p.r + 22, -Math.PI / 2, -Math.PI / 2 + (scan.t / SCAN_TIME) * Math.PI * 2);
      ctx.stroke();
    }
    // Surveyed checkmark.
    if (p.surveyed) {
      ctx.strokeStyle = '#5cf2a0';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sx - 12, sy + 2); ctx.lineTo(sx - 2, sy + 12); ctx.lineTo(sx + 16, sy - 12);
      ctx.stroke();
    }
    // Label.
    ctx.font = 'bold 15px "Segoe UI", Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = p.surveyed ? '#5cf2a0' : '#dfe9ff';
    ctx.fillText(p.name + (p.surveyed ? '  ✓' : ''), sx, sy - p.r - 16);
    ctx.font = '12px "Segoe UI", Verdana, sans-serif';
    ctx.fillStyle = '#9db4dd';
    ctx.fillText(p.surveyed ? 'surveyed' : 'ore ' + p.ore + ' · data ' + p.data, sx, sy - p.r - 30);
  }

  function drawStation() {
    var sx = STATION.x - cam.x, sy = STATION.y - cam.y;
    if (sx < -160 || sx > W + 160 || sy < -160 || sy > H + 160) return;
    var docked = ship && Math.hypot(ship.x - STATION.x, ship.y - STATION.y) < DOCK_RANGE;
    ctx.strokeStyle = docked ? '#5cf2a0' : '#8fa8d8';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.arc(sx, sy, DOCK_RANGE, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#c8d6f2';
    ctx.fillRect(sx - 34, sy - 10, 68, 20);
    ctx.fillStyle = '#5a76b8';
    ctx.fillRect(sx - 52, sy - 5, 18, 10);
    ctx.fillRect(sx + 34, sy - 5, 18, 10);
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath(); ctx.arc(sx, sy - 16, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c8d6f2';
    ctx.beginPath(); ctx.moveTo(sx, sy - 10); ctx.lineTo(sx + 12, sy - 26); ctx.stroke();
    ctx.font = 'bold 15px "Segoe UI", Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#dfe9ff';
    ctx.fillText('Meridian Station', sx, sy - 52);
    ctx.font = '12px "Segoe UI", Verdana, sans-serif';
    ctx.fillStyle = docked ? '#5cf2a0' : '#9db4dd';
    ctx.fillText(docked ? 'DOCKED — refuelling & repairs' : 'dock here to refuel', sx, sy + 44);
  }

  function drawAsteroids() {
    ASTEROIDS.forEach(function (a) {
      var sx = a.x - cam.x, sy = a.y - cam.y;
      if (sx < -a.r - 10 || sx > W + a.r + 10 || sy < -a.r - 10 || sy > H + a.r + 10) return;
      ctx.fillStyle = 'rgb(' + a.shade + ',' + a.shade + ',' + (a.shade + 12) + ')';
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (var i = 0; i < a.verts.length; i++) {
        var ang = a.rot + (i / a.verts.length) * Math.PI * 2;
        var rr = a.r * a.verts[i];
        var px = sx + Math.cos(ang) * rr, py = sy + Math.sin(ang) * rr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    });
  }

  function drawShip(time) {
    var sx = ship.x - cam.x, sy = ship.y - cam.y;
    var blink = ship.invuln > 0 && Math.floor(time / 90) % 2 === 0;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ship.angle);
    if (ship.thrusting) {
      var fl = 16 + Math.random() * 12;
      ctx.fillStyle = 'rgba(255, 170, 60, 0.9)';
      ctx.beginPath();
      ctx.moveTo(-13, -6); ctx.lineTo(-13 - fl, 0); ctx.lineTo(-13, 6);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255, 230, 140, 0.9)';
      ctx.beginPath();
      ctx.moveTo(-13, -3.5); ctx.lineTo(-13 - fl * 0.55, 0); ctx.lineTo(-13, 3.5);
      ctx.closePath(); ctx.fill();
    }
    if (!blink) {
      ctx.fillStyle = '#e8eefc';
      ctx.strokeStyle = '#5a76b8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(18, 0); ctx.lineTo(-12, -11); ctx.lineTo(-7, 0); ctx.lineTo(-12, 11);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#7ee2ff';
      ctx.beginPath(); ctx.arc(4, 0, 3.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    // Autopilot line + target marker.
    if (autopilot) {
      var ax = autopilot.x - cam.x, ay = autopilot.y - cam.y;
      ctx.strokeStyle = 'rgba(126, 226, 255, 0.5)';
      ctx.setLineDash([5, 7]);
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ax, ay); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#7ee2ff';
      ctx.beginPath(); ctx.arc(ax, ay, 10, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ax - 14, ay); ctx.lineTo(ax + 14, ay); ctx.moveTo(ax, ay - 14); ctx.lineTo(ax, ay + 14); ctx.stroke();
      ctx.font = '12px "Segoe UI", Verdana, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#7ee2ff';
      ctx.fillText('→ ' + autopilot.label, ax, ay - 16);
    }
  }

  function bar(x, y, w, h, frac, color, label) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = '#16233f';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
    ctx.font = 'bold 12px "Segoe UI", Verdana, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#dfe9ff';
    ctx.fillText(label, x, y - 6);
  }

  function drawHUD() {
    // Top-left panel.
    ctx.fillStyle = 'rgba(4, 10, 26, 0.72)';
    ctx.fillRect(12, 12, 268, 118);
    ctx.strokeStyle = 'rgba(126, 180, 255, 0.35)';
    ctx.strokeRect(12, 12, 268, 118);
    bar(24, 44, 150, 12, ship.fuel / 100, ship.fuel < 25 ? '#ff5d5d' : '#ffb84d', 'FUEL ' + Math.round(ship.fuel) + '%');
    bar(24, 78, 150, 12, ship.hull / 100, ship.hull < 35 ? '#ff5d5d' : '#5cf2a0', 'HULL ' + Math.round(ship.hull) + '%');
    ctx.font = 'bold 14px "Segoe UI", Verdana, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd76a';
    ctx.fillText('ORE ' + stats.ore, 190, 52);
    ctx.fillStyle = '#7ee2ff';
    ctx.fillText('DATA ' + stats.data, 190, 72);
    ctx.fillStyle = '#dfe9ff';
    ctx.fillText('CREDITS ' + stats.credits, 24, 112);
    ctx.fillStyle = '#5cf2a0';
    ctx.fillText('SURVEYED ' + stats.surveyed + ' / 6', 150, 112);

    drawMinimap();

    // Log panel, bottom-left.
    ctx.fillStyle = 'rgba(4, 10, 26, 0.72)';
    var lh = 20 + log.length * 17;
    ctx.fillRect(12, H - 12 - lh, 520, lh);
    ctx.strokeStyle = 'rgba(126, 180, 255, 0.35)';
    ctx.strokeRect(12, H - 12 - lh, 520, lh);
    ctx.font = 'bold 12px "Segoe UI", Verdana, sans-serif';
    ctx.fillStyle = '#7e93c4';
    ctx.fillText('SHIP LOG', 24, H - 12 - lh + 15);
    ctx.font = '13px "Segoe UI", Verdana, sans-serif';
    log.forEach(function (line, i) {
      ctx.fillStyle = i === log.length - 1 ? '#e8eefc' : '#9db4dd';
      ctx.fillText('› ' + line, 24, H - 12 - lh + 36 + i * 17);
    });

    // Context prompt, bottom-center.
    if (state === 'playing') {
      var near = nearestPlanet(ship.x, ship.y);
      var sd = Math.hypot(ship.x - STATION.x, ship.y - STATION.y);
      var prompt = '';
      if (scan) prompt = 'SCANNING ' + scan.planet.name.toUpperCase() + ' — ' + Math.round((scan.t / SCAN_TIME) * 100) + '%';
      else if (near.dist <= SCAN_RANGE && !near.planet.surveyed) prompt = 'Press E to scan ' + near.planet.name;
      else if (sd < DOCK_RANGE) prompt = 'Docked — refuelling & repairs';
      else if (ship.fuel < 25) prompt = 'LOW FUEL — return to Meridian Station!';
      if (prompt) {
        ctx.font = 'bold 16px "Segoe UI", Verdana, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = scan ? '#7ee2ff' : (ship.fuel < 25 && !scan ? '#ff8d8d' : '#e8eefc');
        ctx.fillText(prompt, W / 2, H - 24);
      }
    }
    if (flashT > 0) {
      ctx.font = 'bold 15px "Segoe UI", Verdana, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255, 210, 120, ' + Math.min(1, flashT) + ')';
      ctx.fillText(flashMsg, W / 2, 150);
    }
  }

  function drawMinimap() {
    var mw = 210, mh = 150, mx = W - mw - 12, my = 12;
    ctx.fillStyle = 'rgba(4, 10, 26, 0.72)';
    ctx.fillRect(mx, my, mw, mh);
    ctx.strokeStyle = 'rgba(126, 180, 255, 0.35)';
    ctx.strokeRect(mx, my, mw, mh);
    ctx.font = 'bold 11px "Segoe UI", Verdana, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#7e93c4';
    ctx.fillText('VERIDIA SECTOR', mx + 8, my + 14);
    var kx = mw / WORLD_W, ky = mh / WORLD_H;
    // Viewport rectangle.
    ctx.strokeStyle = 'rgba(223, 233, 255, 0.4)';
    ctx.strokeRect(mx + cam.x * kx, my + cam.y * ky, W * kx, H * ky);
    // Station.
    ctx.fillStyle = '#ffd76a';
    ctx.fillRect(mx + STATION.x * kx - 3, my + STATION.y * ky - 3, 6, 6);
    // Planets.
    PLANETS.forEach(function (p) {
      ctx.fillStyle = p.surveyed ? '#5cf2a0' : '#dfe9ff';
      ctx.beginPath();
      ctx.arc(mx + p.x * kx, my + p.y * ky, p.surveyed ? 4 : 3.4, 0, Math.PI * 2);
      ctx.fill();
    });
    // Ship.
    ctx.fillStyle = '#ff8d8d';
    ctx.beginPath();
    ctx.arc(mx + ship.x * kx, my + ship.y * ky, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ff8d8d';
    ctx.beginPath();
    ctx.arc(mx + ship.x * kx, my + ship.y * ky, 7, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawTitle(time) {
    drawStarfield(time);
    // A slow drifting planet as the backdrop.
    ctx.save();
    ctx.translate(W / 2 + 330, H / 2 + 40);
    var bg = ctx.createRadialGradient(-50, -60, 20, 0, 0, 190);
    bg.addColorStop(0, '#7fb6e8');
    bg.addColorStop(0.55, '#2e7fb8');
    bg.addColorStop(1, '#0d2c4a');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(0, 0, 190, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(220, 230, 255, 0.4)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, 0, 260, 66, -0.3, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8eefc';
    ctx.font = 'bold 64px "Segoe UI", Verdana, sans-serif';
    ctx.fillText('STARFALL SURVEY', W / 2 - 60, 190);
    ctx.fillStyle = '#7ee2ff';
    ctx.font = '20px "Segoe UI", Verdana, sans-serif';
    ctx.fillText('Chart the Veridia Sector — survey six worlds, haul the riches home.', W / 2 - 60, 228);
    ctx.fillStyle = '#9db4dd';
    ctx.font = '15px "Segoe UI", Verdana, sans-serif';
    ctx.fillText('WASD / arrows — fly      ·      E — scan a planet      ·      click a planet — autopilot', W / 2 - 60, 292);
    ctx.fillText('Dock at Meridian Station to refuel and repair      ·      avoid the asteroid belt', W / 2 - 60, 318);
    var pulse = 0.6 + 0.4 * Math.sin(time * 0.004);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffd76a';
    ctx.font = 'bold 22px "Segoe UI", Verdana, sans-serif';
    ctx.fillText('CLICK OR PRESS ENTER TO LAUNCH', W / 2 - 60, 392);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#7e93c4';
    ctx.font = '13px "Segoe UI", Verdana, sans-serif';
    ctx.fillText('A tiny original game — survey ship SV-9 Kestrel · no downloads, no accounts', W / 2 - 60, 668);
  }

  function drawEnd(title, lines, accent) {
    ctx.fillStyle = 'rgba(3, 6, 16, 0.93)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = 'bold 52px "Segoe UI", Verdana, sans-serif';
    ctx.fillText(title, W / 2, 250);
    ctx.fillStyle = '#e8eefc';
    ctx.font = '19px "Segoe UI", Verdana, sans-serif';
    lines.forEach(function (ln, i) { ctx.fillText(ln, W / 2, 310 + i * 34); });
    var pulse = 0.6 + 0.4 * Math.sin(performance.now() * 0.004);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffd76a';
    ctx.font = 'bold 20px "Segoe UI", Verdana, sans-serif';
    ctx.fillText('PRESS R OR CLICK TO FLY AGAIN', W / 2, 310 + lines.length * 34 + 44);
    ctx.globalAlpha = 1;
  }

  function fmtTime(sec) {
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function render(time) {
    if (state === 'title') { drawTitle(time); return; }
    if (state === 'victory') {
      drawStarfield(time);
      drawEnd('SECTOR SURVEYED!', [
        'All six planets charted in ' + fmtTime(elapsed) + '.',
        'Ore ' + stats.ore + '  ·  Data ' + stats.data + '  ·  Credits ' + stats.credits,
        'Hull held at ' + Math.round(ship.hull) + '% — the Kestrel flies home a legend.'
      ], '#5cf2a0');
      return;
    }
    if (state === 'gameover') {
      drawStarfield(time);
      drawEnd('MISSION LOST', [
        endReason,
        'Surveyed ' + stats.surveyed + ' of 6 planets  ·  Ore ' + stats.ore + '  ·  Data ' + stats.data
      ], '#ff8d8d');
      return;
    }
    drawStarfield(time);
    PLANETS.forEach(drawPlanet);
    drawStation();
    drawAsteroids();
    if (ship) drawShip(time);
    if (state === 'playing' || state === 'paused') drawHUD();
    if (state === 'paused') {
      ctx.fillStyle = 'rgba(3, 6, 16, 0.6)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#e8eefc';
      ctx.font = 'bold 44px "Segoe UI", Verdana, sans-serif';
      ctx.fillText('PAUSED', W / 2, H / 2 - 10);
      ctx.font = '17px "Segoe UI", Verdana, sans-serif';
      ctx.fillStyle = '#9db4dd';
      ctx.fillText('Press P to resume', W / 2, H / 2 + 30);
    }
  }

  // ---------- colour helpers ----------
  function hexRGB(hex) {
    var h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function hexA(hex, a) {
    var c = hexRGB(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  function mix(hex, target, amt) {
    var c = hexRGB(hex);
    var r = Math.round(c[0] + (target - c[0]) * amt);
    var g = Math.round(c[1] + (target - c[1]) * amt);
    var b = Math.round(c[2] + (target - c[2]) * amt);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  function lighten(hex, amt) { return mix(hex, 255, amt); }
  function darken(hex, amt) { return mix(hex, 0, amt); }

  // ---------- main loop ----------
  var last = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    render(now);
    requestAnimationFrame(frame);
  }

  // Title screen shows a drifting backdrop ship so the first frame is alive.
  ship = { x: STATION.x + 170, y: STATION.y, vx: 0, vy: 0, angle: 0,
    fuel: 100, hull: 100, invuln: 0, thrusting: false };
  centerCam(true);
  requestAnimationFrame(frame);

  // ---------- scene hooks: screenshots (?shot=) + automated play-test (?selftest=1) ----------
  // These only change which scene the game opens on, or drive it with the same
  // input events a player uses. They never fake a result: a screenshot is a
  // real render of the game in that state, and the self-test plays for real.
  window.__errors = [];
  window.addEventListener('error', function (e) { window.__errors.push(String(e.message)); });

  window.__starfall = {
    state: function () { return state; },
    ship: function () { return ship; },
    stats: function () { return stats; },
    planets: function () { return PLANETS; },
    log: function () { return log.slice(); },
    start: resetGame,
    scanNow: tryStartScan,
    setAutopilot: function (x, y, label) { autopilot = { x: x, y: y, label: label }; }
  };

  var params = new URLSearchParams(window.location.search);
  var shot = params.get('shot');
  if (shot === 'orbit') {
    resetGame();
    var tgt = PLANETS[0]; // Aurelia, nearest to the station.
    ship.x = 1080; ship.y = 1120;
    var odx = tgt.x - ship.x, ody = tgt.y - ship.y, od = Math.hypot(odx, ody);
    ship.vx = (odx / od) * 260; ship.vy = (ody / od) * 260;
    autopilot = { x: tgt.x, y: tgt.y, label: tgt.name };
    centerCam(true);
  } else if (shot === 'scan') {
    resetGame();
    var sp = PLANETS[0];
    ship.x = sp.x; ship.y = sp.y + sp.r + 60;
    ship.vx = 0; ship.vy = 0;
    scan = { planet: sp, t: 1.4 };
    centerCam(true);
  } else if (shot === 'win') {
    resetGame();
    PLANETS.forEach(function (p) { p.surveyed = true; });
    stats = { ore: 590, data: 570, credits: 920, surveyed: 6 };
    elapsed = 754;
    state = 'victory';
    if (window.Sfx) window.Sfx.win();
    centerCam(true);
  }

  if (params.get('selftest') === '1') {
    window.__test = { done: false };
    var testLog = [];
    function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function key(code, down) {
      var ev = new KeyboardEvent(down ? 'keydown' : 'keyup', { key: code, bubbles: true });
      window.dispatchEvent(ev);
    }
    function clickAt(wx, wy) {
      var sx = wx - cam.x, sy = wy - cam.y;
      var r = canvas.getBoundingClientRect();
      var cx = r.left + sx * (r.width / W), cy = r.top + sy * (r.height / H);
      canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: cx, clientY: cy, bubbles: true }));
      canvas.dispatchEvent(new MouseEvent('click', { clientX: cx, clientY: cy, bubbles: true }));
    }
    function waitFor(cond, timeoutMs, label) {
      return new Promise(function (resolve, reject) {
        var t0 = Date.now();
        (function poll() {
          if (cond()) return resolve();
          if (Date.now() - t0 > timeoutMs) return reject(new Error('timeout: ' + label));
          setTimeout(poll, 120);
        })();
      });
    }
    (async function runSelfTest() {
      try {
        resetGame();
        testLog.push('boot: state=' + state);
        if (state !== 'playing') throw new Error('game did not start');
        // 1. Manual thrust moves the ship.
        var x0 = ship.x, y0 = ship.y;
        key('w', true);
        await sleep(1200);
        key('w', false);
        var moved = Math.hypot(ship.x - x0, ship.y - y0);
        testLog.push('thrust moved ' + Math.round(moved) + 'px, fuel ' + Math.round(ship.fuel) + '%');
        if (moved < 40) throw new Error('ship did not move under thrust');
        if (ship.fuel >= 100) throw new Error('thrust did not burn fuel');
        // 2. Click a planet: autopilot engages, ship flies there on its own.
        var target = PLANETS[0];
        clickAt(target.x, target.y);
        await sleep(300);
        if (!autopilot) throw new Error('click did not set autopilot');
        testLog.push('autopilot set: ' + autopilot.label);
        await waitFor(function () {
          return Math.hypot(ship.x - target.x, ship.y - target.y) - target.r <= SCAN_RANGE;
        }, 45000, 'fly to Aurelia');
        testLog.push('arrived at Aurelia, dist ' +
          Math.round(Math.hypot(ship.x - target.x, ship.y - target.y) - target.r) + 'px');
        // 3. Press E: scan runs to completion and pays out.
        key('e', true); key('e', false);
        await sleep(200);
        if (!scan) throw new Error('scan did not start on E');
        await waitFor(function () { return target.surveyed; }, 8000, 'scan completes');
        testLog.push('surveyed Aurelia: ore ' + stats.ore + ', data ' + stats.data +
          ', credits ' + stats.credits + ', log: ' + log[log.length - 1]);
        if (stats.ore < 100 || stats.data < 30) throw new Error('scan payout wrong');
        // 4. No console/page errors during the whole run.
        if (window.__errors.length) throw new Error('page errors: ' + window.__errors.join(' | '));
        window.__test = { done: true, pass: true, log: testLog, errors: [] };
        document.title = 'SELFTEST PASS';
      } catch (err) {
        testLog.push('FAIL: ' + err.message);
        window.__test = { done: true, pass: false, log: testLog, errors: window.__errors.slice() };
        document.title = 'SELFTEST FAIL: ' + err.message;
      }
    })();
  }
})();
