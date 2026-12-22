// Neoplasm: Living Infection + Apex - Animated Zerg-Style Orbital Spore Drop Pods (v1.9.4)
// Full animated lifecycle:
// 1. Spore Drop Sac blasts an ascending bio-capsule into orbit
// 2. 4-frame spiky chitinous Drop Pod streaks down with flickering reentry plasma & ember sparks
// 3. 2-frame violent touchdown crack-and-split burst + flying chitin shards
// 4. Lingering 2-frame breathing cracked-open ground crater husk on Layer.decal (22s lifetime)
// Counterplay: Friendly Quarantine Pylons intercept incoming pods mid-air with cyan laser beams!

var config = require("na-config");
var colonyMod = require("na-colony");
var assimilate = require("na-assimilate");
var unitInfect = require("na-unit-infect");
var evoMod = require("na-evolution");
var campaignMod = require("na-campaign");
var audioMod = require("na-audio");

var PKT_POD_SYNC = "rm-pod-sync";
var netHooked = false;
var activePods = [];       // { x, y, team, stage, timer, duration, scanned, sparkAccum, rotSeed }
var launchPlumes = [];     // { x, y, timer, duration }
var groundCraters = [];    // { x, y, rot, timer, life }
var dropSparks = [];       // { x, y, vx, vy, alpha, size, isViolet }
var impactShards = [];     // { x, y, vx, vy, rot, vrot, alpha, size, isLime }
var impactRings = [];      // { x, y, radius, maxRadius, alpha, isCyan }
var interceptBeams = [];   // { x1, y1, x2, y2, alpha }
var EARLY_GAME_GRACE_SEC = 480.0; // 8-minute early-game orbital drop grace period
var worldElapsedSec = 0;
var globalPodStaggerSec = 0;
var mapSeedElapsedSec = 0;
var mapSeedChecked = false;
var mapSeedInfo = null;
var mapSeedTriggered = false;
var launchCooldownByTeam = {};
var ventCooldownByTeam = {};
var huskStates = {};       // buildId -> { timer, cycles }
var cachedVents = null;    // [ { x, y } ] 3x3 steam vent centers scanned once per world
var tickAccum = 0;
var huskTickAccum = 0;

function broadcastPodEvent(payload) {
    if (!(Vars.net && Vars.net.server()) || !payload) return;
    try {
        if (typeof Call !== "undefined" && typeof Call.clientPacketReliable === "function") {
            Call.clientPacketReliable(PKT_POD_SYNC, String(payload));
        }
    } catch (eNet) {}
}

function applyPodNetPacket(payload) {
    if (!(Vars.net && Vars.net.client()) || !payload) return;
    var parts = String(payload).split("|");
    if (parts.length < 4) return;
    var kind = parts[0];
    if (kind === "L" && launchPlumes.length < 6) {
        var lx = parseFloat(parts[1]);
        var ly = parseFloat(parts[2]);
        var ld = Math.max(0.4, (parseInt(parts[3], 10) || 110) / 100.0);
        var isL = (parts[4] === "1");
        if (!isNaN(lx) && !isNaN(ly)) {
            launchPlumes.push({ x: lx, y: ly, timer: 0, duration: ld, isLime: isL });
        }
    } else if (kind === "P" && parts.length >= 6 && activePods.length < 6) {
        var px = parseFloat(parts[1]);
        var py = parseFloat(parts[2]);
        var pd = Math.max(1.0, (parseInt(parts[3], 10) || 320) / 100.0);
        var mode = parts[4] || "raid";
        var scanned = (parts[5] === "1");
        if (!isNaN(px) && !isNaN(py)) {
            activePods.push({
                mode: mode,
                x: px,
                y: py,
                team: null,
                stage: 3,
                timer: 0,
                duration: pd,
                scanned: scanned,
                sparkAccum: 0,
                rotSeed: Math.random() * 10
            });
        }
    } else if (kind === "I" && parts.length >= 5 && interceptBeams.length < 8) {
        var x1 = parseFloat(parts[1]);
        var y1 = parseFloat(parts[2]);
        var x2 = parseFloat(parts[3]);
        var y2 = parseFloat(parts[4]);
        if (!isNaN(x1) && !isNaN(y1) && !isNaN(x2) && !isNaN(y2)) {
            interceptBeams.push({ x1: x1, y1: y1, x2: x2, y2: y2, alpha: 1.0 });
            impactRings.push({ x: x2, y: y2, radius: 10, maxRadius: 78, alpha: 0.95, isCyan: true });
            impactRings.push({ x: x1, y: y1, radius: 8, maxRadius: 115, alpha: 0.85, isCyan: true });
        }
    }
}

function initDropPods() {
    if (netHooked) return;
    netHooked = true;
    try {
        if (typeof Vars !== "undefined" && Vars.netClient && typeof Vars.netClient.addPacketHandler === "function") {
            Vars.netClient.addPacketHandler(PKT_POD_SYNC, cons(function(payload) {
                applyPodNetPacket(payload);
            }));
        }
    } catch (eNet) {}
}

var texCache = {
    loaded: false,
    podFrames: [],
    burstFrames: [],
    craterFrames: []
};

function findRegionSafe(name) {
    try {
        if (typeof Core !== "undefined" && Core.atlas) {
            var r = Core.atlas.find(name);
            if (r && r.found && r.found()) return r;
        }
    } catch (e) {}
    return null;
}

function ensureDropTextures() {
    if (texCache.loaded && texCache.podFrames.length > 0) return;
    texCache.podFrames = [];
    texCache.burstFrames = [];
    texCache.craterFrames = [];

    for (var i = 0; i < 4; i++) {
        var rp = findRegionSafe("restored-mind-neoplasm-drop-pod-" + i);
        if (rp) texCache.podFrames.push(rp);
    }
    if (texCache.podFrames.length === 0) {
        var fallbackPod = findRegionSafe("restored-mind-neoplasm-drop-pod");
        if (fallbackPod) texCache.podFrames.push(fallbackPod);
    }

    for (var b = 0; b < 2; b++) {
        var rb = findRegionSafe("restored-mind-neoplasm-drop-burst-" + b);
        if (rb) texCache.burstFrames.push(rb);
    }

    for (var c = 0; c < 2; c++) {
        var rc = findRegionSafe("restored-mind-neoplasm-drop-crater-" + c);
        if (rc) texCache.craterFrames.push(rc);
    }

    texCache.loaded = true;
}

function showDropAlert(msg) {
    if (!config.alertsEnabled()) return;
    try {
        if (Vars.ui && Vars.ui.announce) {
            Vars.ui.announce(msg);
            return;
        }
    } catch (e1) {}
    try {
        if (Vars.ui && Vars.ui.showInfoFade) {
            Vars.ui.showInfoFade(msg);
        }
    } catch (e2) {}
}

function findPylonCovering(wx, wy, attackerTeam, snap) {
    if (!snap || !snap.pylons || snap.pylons.length === 0) return null;
    var r2 = 136 * 136;
    for (var i = 0; i < snap.pylons.length; i++) {
        var py = snap.pylons[i];
        if (!py || !py.build || py.build.dead) continue;
        if (py.team === attackerTeam) continue;
        var dx = wx - py.x;
        var dy = wy - py.y;
        if (dx * dx + dy * dy <= r2) return py;
    }
    return null;
}

function isTileSafeDrop(tx, ty) {
    if (tx < 4 || ty < 4 || tx >= Vars.world.width() - 4 || ty >= Vars.world.height() - 4) return false;
    var t = Vars.world.tile(tx, ty);
    if (!t) return false;
    try {
        if (t.solid()) return false;
        var fl = t.floor();
        if (fl) {
            if (fl.isDeep && fl.isDeep()) return false;
            if (typeof fl.damageTaken === "number" && fl.damageTaken > 0) return false;
        }
        return true;
    } catch (e) {
        return false;
    }
}

function findSafeLandingNear(wx, wy) {
    var bx = Math.floor(wx / Vars.tilesize);
    var by = Math.floor(wy / Vars.tilesize);
    for (var r = 2; r <= 6; r++) {
        for (var dx = -r; dx <= r; dx += 2) {
            for (var dy = -r; dy <= r; dy += 2) {
                if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
                var tx = bx + dx;
                var ty = by + dy;
                if (isTileSafeDrop(tx, ty)) {
                    return { x: tx * Vars.tilesize, y: ty * Vars.tilesize };
                }
            }
        }
    }
    return null;
}

function isSteamVentFloor(fl) {
    if (!fl) return false;
    try {
        if (fl.name && String(fl.name).indexOf("-vent") >= 0) return true;
        if (fl.attributes && typeof Attribute !== "undefined" && Attribute.steam) {
            if (fl.attributes.get(Attribute.steam) > 0) return true;
        }
    } catch (e) {}
    return false;
}

function ensureVentCache() {
    if (cachedVents !== null) return cachedVents;
    cachedVents = [];
    try {
        var ww = Vars.world.width();
        var wh = Vars.world.height();
        var used = {};
        for (var y = 3; y < wh - 3; y++) {
            for (var x = 3; x < ww - 3; x++) {
                var key = x + "," + y;
                if (used[key]) continue;
                var t0 = Vars.world.tile(x, y);
                if (!t0 || !isSteamVentFloor(t0.floor())) continue;

                // Check if (x, y) is the exact center of a 3x3 steam vent
                var all9 = true;
                for (var dy = -1; dy <= 1 && all9; dy++) {
                    for (var dx = -1; dx <= 1; dx++) {
                        var t = Vars.world.tile(x + dx, y + dy);
                        if (!t || !isSteamVentFloor(t.floor())) {
                            all9 = false;
                            break;
                        }
                    }
                }
                if (all9) {
                    cachedVents.push({ x: x, y: y });
                    for (var uy = -1; uy <= 1; uy++) {
                        for (var ux = -1; ux <= 1; ux++) {
                            used[(x + ux) + "," + (y + uy)] = true;
                        }
                    }
                }
            }
        }
    } catch (e) {
        cachedVents = [];
    }
    return cachedVents;
}

function classifyVentState(vx, vy, team) {
    var hasOwn = false;
    var hasEnemy = false;
    var hasCaut = false;
    var hasSolidBlock = false;
    for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
            var tx = vx + dx;
            var ty = vy + dy;
            if (colonyMod.isTileCauterized(tx, ty)) hasCaut = true;
            var t = Vars.world.tile(tx, ty);
            if (!t) return "blocked";
            if (t.build != null && !t.build.dead) {
                if (t.build.team === team) hasOwn = true;
                else hasEnemy = true;
            } else if (t.solid()) {
                hasSolidBlock = true;
            }
        }
    }
    if (hasOwn || hasSolidBlock) return "owned";
    if (hasEnemy) return "enemy";
    if (hasCaut) return "cauterized";
    return "open";
}

function isVentAlreadyTargeted(vx, vy) {
    var wx = vx * Vars.tilesize;
    var wy = vy * Vars.tilesize;
    for (var i = 0; i < activePods.length; i++) {
        var p = activePods[i];
        if (!p || (p.mode !== "vent_squad" && p.mode !== "vent_heart")) continue;
        var dx = p.ventX !== undefined ? (p.ventX - wx) : (p.x - wx);
        var dy = p.ventY !== undefined ? (p.ventY - wy) : (p.y - wy);
        if (dx * dx + dy * dy < (7 * Vars.tilesize) * (7 * Vars.tilesize)) return true;
    }
    return false;
}

function findSafeLandingBesideVent(vx, vy) {
    for (var r = 2; r <= 4; r++) {
        for (var dx = -r; dx <= r; dx++) {
            for (var dy = -r; dy <= r; dy++) {
                if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
                var tx = vx + dx;
                var ty = vy + dy;
                if (!isTileSafeDrop(tx, ty)) continue;
                var t = Vars.world.tile(tx, ty);
                if (!t || isSteamVentFloor(t.floor())) continue;
                return { x: tx * Vars.tilesize, y: ty * Vars.tilesize };
            }
        }
    }
    return null;
}

function pickVentTarget(colony, snap) {
    var vents = ensureVentCache();
    if (!vents || vents.length === 0) return null;

    var team = colony.team;
    var main = colony.components[0];
    if (!main) return null;

    // Heart cap prevents spamming every vent on giant maps
    var maxHearts = Math.min(8, Math.max(3, Math.floor(vents.length * 0.65)));
    if (colony.hearts >= maxHearts) return null;

    var wantsDirectHeart = (colony.stage >= 4);
    var homeX = main.centerX * Vars.tilesize;
    var homeY = main.centerY * Vars.tilesize;

    var openCands = [];
    var enemyCands = [];

    for (var i = 0; i < vents.length; i++) {
        var v = vents[i];
        if (isVentAlreadyTargeted(v.x, v.y)) continue;

        var st = classifyVentState(v.x, v.y, team);
        if (st !== "open" && st !== "enemy") continue;

        var vwx = v.x * Vars.tilesize;
        var vwy = v.y * Vars.tilesize;
        var distHome = Math.sqrt(((vwx - homeX) * (vwx - homeX)) + ((vwy - homeY) * (vwy - homeY)));
        // Skip vents right next to our own main hive (ground Vesicles can walk there)
        if (distHome < 24 * Vars.tilesize) continue;

        var py = findPylonCovering(vwx, vwy, team, snap);
        // Direct Stage 4 Heart-Seed Pods strictly avoid Quarantine Pylon coverage
        if (wantsDirectHeart && st === "open" && py) continue;

        var airThr = colonyMod.getAirThreat(team, v.x, v.y);
        var gndThr = colonyMod.getGroundThreat(team, v.x, v.y);
        var distTilesV = distHome / Vars.tilesize;
        // Prefer natural regional expansion rather than sniping vents on the opposite side of giant maps
        var score = 165 - airThr * 14 - gndThr * 6 - Math.min(85, distTilesV * 0.35) + Math.random() * 35;
        if (py) score -= 140;

        if (st === "open") {
            openCands.push({ vx: v.x, vy: v.y, wx: vwx, wy: vwy, score: score, enemyOccupied: false });
        } else {
            enemyCands.push({ vx: v.x, vy: v.y, wx: vwx, wy: vwy, score: score - 25, enemyOccupied: true });
        }
    }

    openCands.sort(function(a, b) { return b.score - a.score; });
    enemyCands.sort(function(a, b) { return b.score - a.score; });

    // Stage 4: Direct Heart-Seed Pod right onto an open 3x3 steam vent!
    if (wantsDirectHeart && openCands.length > 0) {
        var topOpen = openCands[0];
        return {
            mode: "vent_heart",
            x: topOpen.wx,
            y: topOpen.wy,
            ventX: topOpen.wx,
            ventY: topOpen.wy,
            vx: topOpen.vx,
            vy: topOpen.vy,
            enemyOccupied: false,
            label: "unclaimed steam vent"
        };
    }

    // Stage 2-3 (or Stage 4 fallback if all open vents are shielded): Colonizer Squad Pod beside vent!
    var pool = openCands.length > 0 ? openCands : enemyCands;
    for (var c = 0; c < Math.min(6, pool.length); c++) {
        var vc = pool[c];
        var spot = findSafeLandingBesideVent(vc.vx, vc.vy);
        if (spot) {
            return {
                mode: "vent_squad",
                x: spot.x,
                y: spot.y,
                ventX: vc.wx,
                ventY: vc.wy,
                vx: vc.vx,
                vy: vc.vy,
                enemyOccupied: vc.enemyOccupied,
                label: vc.enemyOccupied ? "enemy steam vent" : "unclaimed steam vent"
            };
        }
    }
    return null;
}

function trySeedHeartAtVent(vx, vy, team, fullHp) {
    colonyMod.ensureRefs();
    var heartBlk = colonyMod.refs.heartBlock;
    if (!heartBlk || !team) return null;
    if (!fullHp && classifyVentState(vx, vy, team) !== "open") return null;

    var centerTile = Vars.world.tile(vx, vy);
    if (!centerTile) return null;

    try {
        colonyMod.setTileNet(centerTile, heartBlk, team, 0);
        var hb = centerTile.build;
        if (hb) {
            var maxHp = heartBlk.health || hb.maxHealth || 1400;
            // Map-seed invasion Hearts root at 100% HP; Stage 4 raid Hearts root at 40% HP!
            hb.health = fullHp ? maxHp : Math.max(200, maxHp * 0.40);
            if (typeof hb.onProximityUpdate === "function") hb.onProximityUpdate();

            // Sprout perimeter Caustic Cords around the 3x3 Heart (4 for map-seed, 2 for raid)
            var cordBlk = colonyMod.refs.cordBlock;
            var wantCords = fullHp ? 4 : 2;
            if (cordBlk) {
                var perim3 = [
                    [2, 0], [-2, 0], [0, 2], [0, -2],
                    [2, 1], [-2, -1], [1, 2], [-1, -2]
                ];
                var start = Math.floor(Math.random() * perim3.length);
                var placed = 0;
                for (var p = 0; p < perim3.length && placed < wantCords; p++) {
                    var off = perim3[(start + p) % perim3.length];
                    var cx = vx + off[0];
                    var cy = vy + off[1];
                    if (!isTileClearForHusk(cx, cy)) continue;
                    var ct = Vars.world.tile(cx, cy);
                    if (!ct) continue;
                    try {
                        colonyMod.setTileNet(ct, cordBlk, team, 0);
                        placed++;
                    } catch (eC) {}
                }
            }
            return hb;
        }
    } catch (eH) {
        Log.err("[NeoplasmDropPods] Heart-Seed placement error: " + eH);
    }
    return null;
}

function pickDropTarget(colony, snap) {
    var team = colony.team;
    var main = (colony.components && colony.components[0]) ? colony.components[0] : null;
    var homeX = main ? (main.centerX * Vars.tilesize) : 0;
    var homeY = main ? (main.centerY * Vars.tilesize) : 0;
    var candidates = [];

    var inds = snap.enemyIndustry || [];
    for (var i = 0; i < inds.length; i++) {
        var b = inds[i];
        if (!b || b.dead || b.team === team) continue;
        var py = findPylonCovering(b.x, b.y, team, snap);
        var airThr = colonyMod.getAirThreat(team, Math.floor(b.x / Vars.tilesize), Math.floor(b.y / Vars.tilesize));
        var dTiles = main ? (Math.sqrt(((b.x - homeX) * (b.x - homeX)) + ((b.y - homeY) * (b.y - homeY))) / Vars.tilesize) : 0;
        var pri = 140 - airThr * 12 - Math.min(130, dTiles * 0.42) + Math.random() * 40;
        if (py) pri -= 120;
        candidates.push({ x: b.x, y: b.y, pri: pri, label: "industrial hub" });
    }

    var turs = snap.enemyTurrets || [];
    for (var j = 0; j < turs.length && candidates.length < 48; j++) {
        var et = turs[j];
        if (!et || !et.build || et.build.dead || et.team === team) continue;
        var py2 = findPylonCovering(et.x, et.y, team, snap);
        var airThr2 = colonyMod.getAirThreat(team, Math.floor(et.x / Vars.tilesize), Math.floor(et.y / Vars.tilesize));
        var dTiles2 = main ? (Math.sqrt(((et.x - homeX) * (et.x - homeX)) + ((et.y - homeY) * (et.y - homeY))) / Vars.tilesize) : 0;
        var pri2 = 105 - airThr2 * 14 - Math.min(130, dTiles2 * 0.42) + Math.random() * 35;
        if (et.targetAir && evoMod.getTraitTier(team, "antiAir") >= 2) pri2 += 70;
        if (et.targetGround && evoMod.getTraitTier(team, "fortress") >= 2) pri2 += 50;
        if (py2) pri2 -= 115;
        candidates.push({ x: et.x, y: et.y, pri: pri2, label: (et.targetAir && evoMod.getTraitTier(team, "antiAir") >= 2) ? "AA defense battery" : "defense line" });
    }

    // Colony Intelligence: under Saboteur / Containment adaptation, prioritize unguarded Quarantine Scanners!
    var dpSpec = evoMod.getSpecialization(team);
    var dpContT = evoMod.getTraitTier(team, "containment");
    if ((dpContT >= 2 || dpSpec === "saboteur") && snap.scanners && snap.scanners.length > 0) {
        for (var sc = 0; sc < snap.scanners.length; sc++) {
            var scObj = snap.scanners[sc];
            if (!scObj || !scObj.build || scObj.build.dead || scObj.team === team) continue;
            var pySc = findPylonCovering(scObj.x, scObj.y, team, snap);
            var scPri = 175 - (pySc ? 95 : 0) + Math.random() * 25;
            candidates.push({ x: scObj.x, y: scObj.y, pri: scPri, label: "Quarantine Scanner" });
        }
    }

    if (candidates.length === 0) return null;

    candidates.sort(function(a, b) { return b.pri - a.pri; });

    for (var c = 0; c < Math.min(6, candidates.length); c++) {
        var spot = findSafeLandingNear(candidates[c].x, candidates[c].y);
        if (spot) {
            return { x: spot.x, y: spot.y, label: candidates[c].label };
        }
    }
    return null;
}

function depositDropPuddles(wx, wy) {
    if (typeof Puddles === "undefined" || !Puddles.deposit) return;
    var neoLiq = null;
    try { neoLiq = Vars.content.liquid("neoplasm"); } catch (e) {}
    if (!neoLiq) return;
    var bx = Math.floor(wx / Vars.tilesize);
    var by = Math.floor(wy / Vars.tilesize);
    for (var dx = -2; dx <= 2; dx++) {
        for (var dy = -2; dy <= 2; dy++) {
            if (dx * dx + dy * dy > 5) continue;
            var t = Vars.world.tile(bx + dx, by + dy);
            if (t && !t.solid()) {
                try { Puddles.deposit(t, neoLiq, 24); } catch (eP) {}
            }
        }
    }
}

function spawnDropUnit(unitType, team, wx, wy, spreadPx) {
    if (!unitType || !team) return null;
    try {
        if (unitType.isBanned && unitType.isBanned()) return null;
        var isFly = !!(unitType.flying);
        var sx = wx;
        var sy = wy;
        var ang = Math.random() * Math.PI * 2;
        for (var attempt = 0; attempt < 5; attempt++) {
            var a = ang + attempt * 1.25;
            var rad = 6 + Math.random() * spreadPx;
            var cx = wx + Math.cos(a) * rad;
            var cy = wy + Math.sin(a) * rad;
            if (isFly || isTileSafeDrop(Math.floor(cx / Vars.tilesize), Math.floor(cy / Vars.tilesize))) {
                sx = cx;
                sy = cy;
                break;
            }
        }
        var u = unitType.spawn(team, sx, sy);
        if (u) {
            u.rotation = ang * (180 / Math.PI);
            if (colonyMod.refs.frenzyStatus && u.apply) {
                try { u.apply(colonyMod.refs.frenzyStatus, 240); } catch (eF) {}
            }
        }
        return u;
    } catch (e) {
        return null;
    }
}

function isTileClearForHusk(tx, ty) {
    if (tx < 3 || ty < 3 || tx >= Vars.world.width() - 3 || ty >= Vars.world.height() - 3) return false;
    if (colonyMod.isTileCauterized(tx, ty)) return false;
    var t = Vars.world.tile(tx, ty);
    if (!t) return false;
    try {
        if (t.solid() || t.build != null) return false;
        var fl = t.floor();
        if (!fl) return false;
        if (fl.isDeep && fl.isDeep()) return false;
        if (typeof fl.damageTaken === "number" && fl.damageTaken > 0) return false;
        if (fl.attributes && typeof Attribute !== "undefined" && Attribute.steam && fl.attributes.get(Attribute.steam) > 0) return false;
        return true;
    } catch (e) {
        return false;
    }
}

function canPlaceHusk2x2(cx, cy) {
    // 2x2 Mindustry footprint has offset 0: (cx,cy), (cx+1,cy), (cx,cy+1), (cx+1,cy+1)
    return isTileClearForHusk(cx, cy) &&
           isTileClearForHusk(cx + 1, cy) &&
           isTileClearForHusk(cx, cy + 1) &&
           isTileClearForHusk(cx + 1, cy + 1);
}

function trySpreadCordFromHusk(cx, cy, team, maxPlace) {
    var cordBlk = colonyMod.refs.cordBlock;
    if (!cordBlk || !team) return 0;
    var perim = [
        [0, -1], [1, -1], [0, 2], [1, 2],
        [-1, 0], [-1, 1], [2, 0], [2, 1]
    ];
    var start = Math.floor(Math.random() * perim.length);
    var placed = 0;
    for (var i = 0; i < perim.length && placed < maxPlace; i++) {
        var off = perim[(start + i) % perim.length];
        var tx = cx + off[0];
        var ty = cy + off[1];
        if (!isTileClearForHusk(tx, ty)) continue;
        var t = Vars.world.tile(tx, ty);
        if (!t) continue;
        try {
            colonyMod.setTileNet(t, cordBlk, team, 0);
            placed++;
        } catch (eC) {}
    }
    return placed;
}

function tryPlaceDropHusk(wx, wy, team) {
    var huskBlk = colonyMod.refs.dropHuskBlock;
    if (!huskBlk || !team) return null;
    var bx = Math.floor(wx / Vars.tilesize);
    var by = Math.floor(wy / Vars.tilesize);

    var offsets = [
        [0, 0], [-1, 0], [0, -1], [-1, -1],
        [1, 0], [0, 1], [1, -1], [-1, 1],
        [2, 0], [-2, 0], [0, 2], [0, -2]
    ];
    for (var i = 0; i < offsets.length; i++) {
        var cx = bx + offsets[i][0];
        var cy = by + offsets[i][1];
        if (!canPlaceHusk2x2(cx, cy)) continue;
        var tile = Vars.world.tile(cx, cy);
        if (!tile) continue;
        try {
            colonyMod.setTileNet(tile, huskBlk, team, 0);
            if (tile.build) {
                if (typeof tile.build.onProximityUpdate === "function") {
                    tile.build.onProximityUpdate();
                }
                huskStates[String(tile.build.id)] = { timer: 0, cycles: 0 };
                // Immediately sprout 2 Caustic Cords to anchor the forward beachhead!
                trySpreadCordFromHusk(cx, cy, team, 2);
                return tile.build;
            }
        } catch (eSet) {}
    }
    return null;
}

function updateDropHusks(snap, dtSec) {
    var husks = snap.allDropHusks;
    if (!husks || husks.length === 0) {
        huskStates = {};
        return;
    }

    var refs = colonyMod.refs;
    var seen = {};

    // Build quick lookup of husks linked to a live Cardius Heart via connected component
    var linkedToHeart = {};
    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        for (var ci = 0; ci < col.components.length; ci++) {
            var comp = col.components[ci];
            if (!comp.hearts || comp.hearts.length === 0 || !comp.dropHusks) continue;
            for (var hi = 0; hi < comp.dropHusks.length; hi++) {
                var hb = comp.dropHusks[hi];
                if (hb && !hb.dead) linkedToHeart[String(hb.id)] = true;
            }
        }
    }

    for (var i = 0; i < husks.length; i++) {
        var b = husks[i];
        if (!b || b.dead || !b.tile || !b.team) continue;
        var bid = String(b.id);
        seen[bid] = true;

        if (!huskStates[bid]) {
            huskStates[bid] = { timer: 0, cycles: 0 };
        }
        var st = huskStates[bid];
        var colObj = snap.teams[String(b.team.id)];
        var adrenalMult = (colObj && colObj.adrenal) ? 1.45 : 1.0;
        var isLinked = !!linkedToHeart[bid];

        // If isolated and out of drop-biomass (4 cycles completed), slowly wither so abandoned husks clear cleanly
        if (!isLinked && st.cycles >= 4) {
            b.damage(Math.max(22, b.maxHealth * 0.045 * dtSec));
            continue;
        }

        // Heal slightly when linked to a live Cardius Heart network
        if (isLinked && b.health < b.maxHealth) {
            b.heal(Math.max(12, b.maxHealth * 0.015 * dtSec));
        }

        st.timer += dtSec * adrenalMult;
        if (st.timer < 22.0) continue;
        if (!colonyMod.isTeamUnderGlobalBioCap(b.team, colObj)) { st.timer = 14.0; continue; }
        st.timer = 0;
        st.cycles++;

        // 1. Pulse visual brood ring & fresh neoplasm puddles
        depositDropPuddles(b.x, b.y);
        if (impactRings.length < 18) {
            impactRings.push({ x: b.x, y: b.y, radius: 8, maxRadius: 46, alpha: 0.78, isCyan: false });
        }

        // 2. Creep 1 new Caustic Cord outward if fewer than 4 own cords touch this husk
        var adjCords = 0;
        var cx = b.tile.x;
        var cy = b.tile.y;
        var perim = [[0,-1],[1,-1],[0,2],[1,2],[-1,0],[-1,1],[2,0],[2,1]];
        for (var p = 0; p < perim.length; p++) {
            var nt = Vars.world.tile(cx + perim[p][0], cy + perim[p][1]);
            if (nt && nt.build && !nt.build.dead && nt.build.team === b.team && nt.build.block === refs.cordBlock) {
                adjCords++;
            }
        }
        if (adjCords < 4) {
            trySpreadCordFromHusk(cx, cy, b.team, 1);
        }

        // 3. Hatch 1 Spore Infector (every 2nd cycle) or 1 Blight Mite!
        var spawned = false;
        if ((st.cycles % 2 === 0) && refs.infectorUnit) {
            var curInf = 0;
            try { curInf = b.team.data().countType(refs.infectorUnit); } catch (eC1) {}
            if (curInf < 12) {
                spawnDropUnit(refs.infectorUnit, b.team, b.x, b.y, 16);
                spawned = true;
            }
        }
        if (!spawned && refs.miteUnit) {
            var curMite = 0;
            try { curMite = b.team.data().countType(refs.miteUnit); } catch (eC2) {}
            if (curMite < 22) {
                spawnDropUnit(refs.miteUnit, b.team, b.x, b.y, 16);
            }
        }
    }

    for (var k in huskStates) {
        if (!Object.prototype.hasOwnProperty.call(huskStates, k)) continue;
        if (!seen[k]) delete huskStates[k];
    }
}

function spawnImpactBurstVisuals(wx, wy, onlyBurst) {
    // 1. Add animated burst -> lingering cracked-open ground crater (cap 14 craters)
    if (groundCraters.length >= 14) {
        groundCraters.shift();
    }
    groundCraters.push({
        x: wx,
        y: wy,
        rot: Math.floor(Math.random() * 4) * 90 + (Math.random() * 24 - 12),
        timer: 0,
        life: onlyBurst ? 0.44 : 22.0,
        onlyBurst: !!onlyBurst
    });

    // 2. Eject 8 chitin shell & lime bile shards radially on impact
    for (var s = 0; s < 8 && impactShards.length < 32; s++) {
        var ang = (s / 8.0) * Math.PI * 2 + (Math.random() * 0.45 - 0.22);
        var spd = 48 + Math.random() * 68;
        impactShards.push({
            x: wx + Math.cos(ang) * 4,
            y: wy + Math.sin(ang) * 4,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            rot: Math.random() * 360,
            vrot: (Math.random() - 0.5) * 380,
            alpha: 1.0,
            size: 2.5 + Math.random() * 2.4,
            isLime: (s % 2 === 0)
        });
    }
}

function detonateDropPod(pod, snap) {
    var wx = pod.x;
    var wy = pod.y;
    var team = pod.team;
    var refs = colonyMod.refs;

    // Counterplay 1: Active enemy Skyguard Interceptor shoots down Drop Pods within 340px (must have ammo)!
    if (snap && snap.skyguards && snap.skyguards.length > 0) {
        var sgR2 = 340 * 340;
        for (var sgi = 0; sgi < snap.skyguards.length; sgi++) {
            var sg = snap.skyguards[sgi];
            if (!sg || !sg.build || sg.build.dead || sg.team === team) continue;
            var hasAmmo = true;
            try { if (typeof sg.build.hasAmmo === "function") hasAmmo = !!sg.build.hasAmmo(); } catch (eAm) {}
            if (!hasAmmo) continue;
            var sdx = wx - sg.x;
            var sdy = wy - sg.y;
            if (sdx * sdx + sdy * sdy <= sgR2) {
                impactRings.push({ x: wx, y: wy, radius: 10, maxRadius: 88, alpha: 1.0, isCyan: true });
                if (interceptBeams.length < 8) {
                    interceptBeams.push({ x1: sg.x, y1: sg.y, x2: wx, y2: wy, alpha: 1.0 });
                }
                broadcastPodEvent("I|" + Math.round(sg.x) + "|" + Math.round(sg.y) + "|" + Math.round(wx) + "|" + Math.round(wy));
                evoMod.recordPressure(team, "antiAir", 12);
                evoMod.recordPressure(team, "containment", 10);
                showDropAlert("[#7be3ff]Skyguard Interceptor shot down an incoming Spore Drop Pod at (" + Math.round(wx / Vars.tilesize) + ", " + Math.round(wy / Vars.tilesize) + ")![]");
                return;
            }
        }
    }

    // Counterplay 2: Active enemy Quarantine Pylon intercepts incoming pod mid-air!
    var pylon = findPylonCovering(wx, wy, team, snap);
    if (pylon) {
        impactRings.push({ x: wx, y: wy, radius: 10, maxRadius: 78, alpha: 0.95, isCyan: true });
        impactRings.push({ x: pylon.x, y: pylon.y, radius: 8, maxRadius: 115, alpha: 0.85, isCyan: true });
        if (interceptBeams.length < 8) {
            interceptBeams.push({ x1: pylon.x, y1: pylon.y, x2: wx, y2: wy, alpha: 1.0 });
        }
        broadcastPodEvent("I|" + Math.round(pylon.x) + "|" + Math.round(pylon.y) + "|" + Math.round(wx) + "|" + Math.round(wy));
        var txI = Math.round(wx / Vars.tilesize);
        var tyI = Math.round(wy / Vars.tilesize);
        evoMod.recordPressure(team, "containment", 16);
        if (evoMod.getTraitTier(team, "containment") >= 3) {
            colonyMod.chargeAdrenal(team, 0.12);
            var tidOv = String(team.id);
            if (launchCooldownByTeam[tidOv] !== undefined) {
                launchCooldownByTeam[tidOv] = Math.min(launchCooldownByTeam[tidOv], 55);
            }
        }
        showDropAlert("[#7be3ff]Quarantine Pylon intercepted an incoming Spore Drop Pod at (" + txI + ", " + tyI + ")![]");
        return;
    }

    try {
        if (typeof Damage !== "undefined" && Damage.damage) {
            Damage.damage(team, wx, wy, 48, 110);
        }
    } catch (eDmg) {}

    depositDropPuddles(wx, wy);

    var hFx = colonyMod.getHatchEffect();
    var aFx = colonyMod.getAdrenalEffect();
    if (hFx) hFx.at(wx, wy);
    if (aFx) aFx.at(wx, wy, Pal.neoplasm1);

    var isColonizer = (pod.mode === "vent_squad" || pod.mode === "vent_heart");
    impactRings.push({
        x: wx, y: wy, radius: 10,
        maxRadius: pod.mode === "vent_heart" ? 118 : 96,
        alpha: 0.98, isCyan: false, isLime: isColonizer
    });

    // MODE A (Stage 4): Direct Heart-Seed Pod -> roots a vulnerable 40% HP Cardius Heart directly on the vent!
    if (pod.mode === "vent_heart") {
        var seededHeart = trySeedHeartAtVent(pod.vx, pod.vy, team, !!pod.seedFullHeart);
        if (seededHeart) {
            spawnImpactBurstVisuals(seededHeart.x, seededHeart.y, true);
            if (pod.seedFullHeart) {
                showDropAlert("[#cd6240]OUTBREAK ROOTED![] A Neoplasm Cardius Heart has established a 3-way Hive at (" + pod.vx + ", " + pod.vy + ")!");
            } else {
                showDropAlert("[#92dd7e]Neoplasm Heart-Seed Pod took root at (" + pod.vx + ", " + pod.vy + ")! Destroy the fledgling Cardius Heart![]");
            }
        } else {
            // If vent became occupied during flight, drop a 2x2 Husk beside it & send Vesicles!
            var fbSpot = findSafeLandingBesideVent(pod.vx, pod.vy);
            var fbX = fbSpot ? fbSpot.x : wx;
            var fbY = fbSpot ? fbSpot.y : wy;
            var fbHusk = tryPlaceDropHusk(fbX, fbY, team);
            spawnImpactBurstVisuals(fbHusk ? fbHusk.x : fbX, fbHusk ? fbHusk.y : fbY, !!fbHusk);
            if (refs.vesicleUnit) {
                spawnDropUnit(refs.vesicleUnit, team, fbX, fbY, 14);
                spawnDropUnit(refs.vesicleUnit, team, fbX, fbY, 14);
            }
        }

        if (assimilate && typeof assimilate.applyDropInfestationShock === "function") {
            assimilate.applyDropInfestationShock(wx, wy, team, 0.35);
        }
        unitInfect.applyDropUnitShock(wx, wy, team, 0.26);

        // Guard squad: 2 Blight Mites + 1 Spore Infector
        if (refs.miteUnit) {
            var curM0 = 0;
            try { curM0 = team.data().countType(refs.miteUnit); } catch (eM0) {}
            for (var gm = 0; gm < 2 && curM0 < 22; gm++) {
                spawnDropUnit(refs.miteUnit, team, wx, wy, 20);
                curM0++;
            }
        }
        if (refs.infectorUnit) {
            var curI0 = 0;
            try { curI0 = team.data().countType(refs.infectorUnit); } catch (eI0) {}
            if (curI0 < 12) spawnDropUnit(refs.infectorUnit, team, wx, wy, 18);
        }
        return;
    }

    // Place a REAL destroyable 2x2 Drop-Brood Husk building if a clear 2x2 spot exists!
    var placedHusk = tryPlaceDropHusk(wx, wy, team);
    if (placedHusk) {
        spawnImpactBurstVisuals(placedHusk.x, placedHusk.y, true);
    } else {
        spawnImpactBurstVisuals(wx, wy, false);
    }

    if (assimilate && typeof assimilate.applyDropInfestationShock === "function") {
        assimilate.applyDropInfestationShock(wx, wy, team, 0.38);
    }
    unitInfect.applyDropUnitShock(wx, wy, team, 0.30);

    // MODE B (Stage 2-3): Vent Colonizer Squad Pod -> 2 Vesicles + 2 Blight Mites (+ Infector if vent occupied)
    if (pod.mode === "vent_squad") {
        if (refs.vesicleUnit) {
            var vesCount = pod.enemyOccupied ? 1 : 2;
            var curVes = 0;
            try { curVes = team.data().countType(refs.vesicleUnit); } catch (eV0) {}
            for (var v = 0; v < vesCount && curVes < 10; v++) {
                spawnDropUnit(refs.vesicleUnit, team, wx, wy, 12);
                curVes++;
            }
        }
        if (pod.enemyOccupied && refs.infectorUnit) {
            var curIv = 0;
            try { curIv = team.data().countType(refs.infectorUnit); } catch (eIv) {}
            if (curIv < 12) spawnDropUnit(refs.infectorUnit, team, wx, wy, 14);
        }
        if (refs.miteUnit) {
            var curMv = 0;
            try { curMv = team.data().countType(refs.miteUnit); } catch (eMv) {}
            for (var mv = 0; mv < 2 && curMv < 22; mv++) {
                spawnDropUnit(refs.miteUnit, team, wx, wy, 18);
                curMv++;
            }
        }
        return;
    }

    // MODE C: Specialized Base Raid Pod adapted to Colony Strain!
    var podSpec = evoMod.getSpecialization(team);
    var infCount = (evoMod.getTraitTier(team, "fortress") >= 2 || evoMod.getTraitTier(team, "containment") >= 2 || podSpec === "saboteur") ? 3 : 2;
    var miteCount = (pod.stage >= 3 || evoMod.getTraitTier(team, "swarm") >= 2 || podSpec === "predator") ? 3 : 2;
    if (podSpec === "predator" && pod.stage >= 3) miteCount = 4;

    if (refs.infectorUnit) {
        var curInf = 0;
        try { curInf = team.data().countType(refs.infectorUnit); } catch (eC1) {}
        for (var i = 0; i < infCount && curInf < 12; i++) {
            spawnDropUnit(refs.infectorUnit, team, wx, wy, 14);
            curInf++;
        }
    }

    if (refs.miteUnit) {
        var curMite = 0;
        try { curMite = team.data().countType(refs.miteUnit); } catch (eC2) {}
        for (var m = 0; m < miteCount && curMite < 22; m++) {
            spawnDropUnit(refs.miteUnit, team, wx, wy, 18);
            curMite++;
        }
    }

    if (pod.stage >= 3) {
        if (podSpec === "juggernaut" && refs.ramUnit) {
            var curRamD = 0;
            try { curRamD = team.data().countType(refs.ramUnit); } catch (eCrD) {}
            if (curRamD < 6) spawnDropUnit(refs.ramUnit, team, wx, wy, 16);
        } else if (refs.viperUnit) {
            var curVip = 0;
            try { curVip = team.data().countType(refs.viperUnit); } catch (eC3) {}
            if (curVip < 10) spawnDropUnit(refs.viperUnit, team, wx, wy, 16);
        }
    }
}

function findFueledDropLauncher(main, minOxide) {
    if (!main || !main.dropLaunchers || main.dropLaunchers.length === 0) return null;
    for (var i = 0; i < main.dropLaunchers.length; i++) {
        var lb = main.dropLaunchers[i].build;
        if (!lb || lb.dead) continue;
        if (!lb.items) return lb;
        if (colonyMod.countBuildingTier(lb, 2) >= minOxide) return lb;
    }
    return null;
}

function tryLaunchColonyDropPod(colony, snap) {
    if (!colony || colony.hearts <= 0 || !colony.autoExpand) return false;
    if (colony.stage < 3 || activePods.length >= 2 || globalPodStaggerSec > 0) return false;

    var main = colony.components[0];
    if (!main) return false;

    // Require either a fueled Spore Drop Sac (>= 4 Oxide) OR a mature Stage 4+ mega-colony (>= 3 Hearts)
    var fueledLb = findFueledDropLauncher(main, 4);
    if (!fueledLb && (colony.stage < 4 || colony.hearts < 3)) return false;

    var target = pickDropTarget(colony, snap);
    if (!target) return false;

    if (fueledLb) {
        try {
            if (fueledLb.items && colonyMod.countBuildingTier(fueledLb, 2) >= 4) {
                colonyMod.consumeBuildingTier(fueledLb, 2, 4);
            }
            fueledLb.craftPulse = 1.0;
            var aFx = colonyMod.getAdrenalEffect();
            if (aFx) aFx.at(fueledLb.x, fueledLb.y, Pal.neoplasm1);
            if (launchPlumes.length < 6) {
                launchPlumes.push({ x: fueledLb.x, y: fueledLb.y, timer: 0, duration: 1.1 });
                broadcastPodEvent("L|" + Math.round(fueledLb.x) + "|" + Math.round(fueledLb.y) + "|110|0");
            }
        } catch (eL) {}
    }

    var hasEnemyScanner = false;
    if (snap && snap.scanners) {
        for (var sc = 0; sc < snap.scanners.length; sc++) {
            var scn = snap.scanners[sc];
            if (scn && scn.build && !scn.build.dead && scn.team !== colony.team) {
                hasEnemyScanner = true;
                break;
            }
        }
    }
    var raidDur = hasEnemyScanner ? 4.2 : 3.2;
    activePods.push({
        mode: "raid",
        x: target.x,
        y: target.y,
        team: colony.team,
        stage: colony.stage,
        timer: 0,
        duration: raidDur,
        scanned: hasEnemyScanner,
        sparkAccum: 0,
        rotSeed: Math.random() * 10
    });
    broadcastPodEvent("P|" + Math.round(target.x) + "|" + Math.round(target.y) + "|" + Math.round(raidDur * 100) + "|raid|" + (hasEnemyScanner ? 1 : 0));

    var tx = Math.round(target.x / Vars.tilesize);
    var ty = Math.round(target.y / Vars.tilesize);
    globalPodStaggerSec = 45.0;
    audioMod.playDropSiren(target.x, target.y);
    showDropAlert("[#fbc0ff]Incoming Neoplasm Spore Drop Pod targeting " + target.label + " near (" + tx + ", " + ty + ")![]");
    return true;
}

function tryLaunchVentColonizerPod(colony, snap) {
    if (!colony || colony.hearts <= 0 || !colony.autoExpand) return false;
    if (colony.stage < 3 || colony.hearts < 2 || activePods.length >= 2 || globalPodStaggerSec > 0) return false;

    var main = colony.components[0];
    if (!main) return false;

    // Require either a fueled Spore Drop Sac (>= 6 Oxide) OR a mature Stage 4+ hive (>= 3 Hearts)
    var fueledLb = findFueledDropLauncher(main, 6);
    if (!fueledLb && (colony.stage < 4 || colony.hearts < 3)) return false;

    var vTarget = pickVentTarget(colony, snap);
    if (!vTarget) return false;

    if (fueledLb) {
        try {
            if (fueledLb.items && colonyMod.countBuildingTier(fueledLb, 2) >= 6) {
                colonyMod.consumeBuildingTier(fueledLb, 2, 6);
            }
            fueledLb.craftPulse = 1.0;
            var aFx = colonyMod.getAdrenalEffect();
            if (aFx) aFx.at(fueledLb.x, fueledLb.y, Pal.heal);
            if (launchPlumes.length < 6) {
                launchPlumes.push({ x: fueledLb.x, y: fueledLb.y, timer: 0, duration: 1.1, isLime: true });
                broadcastPodEvent("L|" + Math.round(fueledLb.x) + "|" + Math.round(fueledLb.y) + "|110|1");
            }
        } catch (eL) {}
    }

    var hasEnemyScanner = false;
    if (snap && snap.scanners) {
        for (var sc = 0; sc < snap.scanners.length; sc++) {
            var scn = snap.scanners[sc];
            if (scn && scn.build && !scn.build.dead && scn.team !== colony.team) {
                hasEnemyScanner = true;
                break;
            }
        }
    }

    var ventDur = hasEnemyScanner ? 4.4 : 3.4;
    activePods.push({
        mode: vTarget.mode,
        x: vTarget.x,
        y: vTarget.y,
        ventX: vTarget.ventX,
        ventY: vTarget.ventY,
        vx: vTarget.vx,
        vy: vTarget.vy,
        enemyOccupied: !!vTarget.enemyOccupied,
        team: colony.team,
        stage: colony.stage,
        timer: 0,
        duration: ventDur,
        scanned: hasEnemyScanner,
        sparkAccum: 0,
        rotSeed: Math.random() * 10
    });
    broadcastPodEvent("P|" + Math.round(vTarget.x) + "|" + Math.round(vTarget.y) + "|" + Math.round(ventDur * 100) + "|" + (vTarget.mode || "vent") + "|" + (hasEnemyScanner ? 1 : 0));

    var vLabel = (vTarget.mode === "vent_heart")
        ? "[#92dd7e]WARNING: Neoplasm Heart-Seed Pod inbound on steam vent (" + vTarget.vx + ", " + vTarget.vy + ")![]"
        : "[#92dd7e]Neoplasm Colonizer Pod targeting " + vTarget.label + " near (" + vTarget.vx + ", " + vTarget.vy + ")![]";
    globalPodStaggerSec = 45.0;
    audioMod.playDropSiren(vTarget.x, vTarget.y);
    showDropAlert(vLabel);
    return true;
}


function parseSeedCoords(str) {
    if (!str) return null;
    var clean = String(str).trim();
    var parts = clean.split(",");
    if (parts.length < 2) return null;
    var sx = parseInt(parts[0], 10);
    var sy = parseInt(parts[1], 10);
    var tid = (parts.length >= 3) ? parseInt(parts[2], 10) : 6;
    if (isNaN(sx) || isNaN(sy) || isNaN(tid)) return null;
    if (!Vars.world || sx < 4 || sy < 4 || sx >= Vars.world.width() - 4 || sy >= Vars.world.height() - 4) return null;
    return { x: sx, y: sy, teamId: tid };
}

function extractSeedFromText(txt) {
    if (!txt) return null;
    var s = String(txt);
    var m1 = "NEOPLASM_SEED=";
    var i1 = s.indexOf(m1);
    if (i1 >= 0) {
        var sub1 = s.substring(i1 + m1.length);
        var nl = sub1.indexOf("\n");
        if (nl >= 0) sub1 = sub1.substring(0, nl);
        var sp = sub1.indexOf(" ");
        if (sp >= 0) sub1 = sub1.substring(0, sp);
        var parsed1 = parseSeedCoords(sub1);
        if (parsed1) return parsed1;
    }
    var m2 = "[NEOPLASM_SEED:";
    var i2 = s.indexOf(m2);
    if (i2 >= 0) {
        var e2 = s.indexOf("]", i2);
        if (e2 > i2) {
            var parsed2 = parseSeedCoords(s.substring(i2 + m2.length, e2));
            if (parsed2) return parsed2;
        }
    }
    return null;
}

function parseMapSeedTag() {
    if (mapSeedChecked) return mapSeedInfo;
    mapSeedChecked = true;
    mapSeedInfo = null;
    try {
        var mapObj = (Vars.state && Vars.state.map) ? Vars.state.map : null;

        // 1. Direct bracket-free map tag: neoplasm_seed = "x,y,teamId"
        if (mapObj && mapObj.tags && typeof mapObj.tags.get === "function") {
            var rawTag = mapObj.tags.get("neoplasm_seed");
            if (rawTag) {
                var p0 = parseSeedCoords(rawTag);
                if (p0) { mapSeedInfo = p0; return mapSeedInfo; }
            }
            var rawDesc = mapObj.tags.get("description");
            var p1 = extractSeedFromText(rawDesc);
            if (p1) { mapSeedInfo = p1; return mapSeedInfo; }
        }

        // 2. Map description() accessor
        if (mapObj && typeof mapObj.description === "function") {
            var p2 = extractSeedFromText(mapObj.description());
            if (p2) { mapSeedInfo = p2; return mapSeedInfo; }
        }

        // 3. Fallback: Rampant Field (Neoplasm) map name / filename match (100% immune to stripped tags!)
        var nm = "";
        if (mapObj && typeof mapObj.name === "function") nm = String(mapObj.name() || "").toLowerCase();
        var fnm = (mapObj && mapObj.file && typeof mapObj.file.name === "function") ? String(mapObj.file.name() || "").toLowerCase() : "";
        if ((nm.indexOf("rampant") >= 0 && nm.indexOf("neoplasm") >= 0) ||
            (fnm.indexOf("rampant") >= 0 && fnm.indexOf("neoplasm") >= 0)) {
            if (Vars.world && Vars.world.width() >= 400 && Vars.world.height() >= 400) {
                mapSeedInfo = { x: 310, y: 580, teamId: 6 };
                return mapSeedInfo;
            }
        }
    } catch (eMs) {
        mapSeedInfo = null;
    }
    return mapSeedInfo;
}

function tryTriggerMapSeedHeartPod(snap) {
    if (mapSeedTriggered) return;
    if (Vars.net && Vars.net.client()) return;
    if (mapSeedElapsedSec < 3.0) return;

    var seed = parseMapSeedTag();
    if (!seed) {
        mapSeedTriggered = true;
        return;
    }

    var targetTeam = null;
    try {
        targetTeam = Team.get(seed.teamId);
    } catch (eTm) {}
    if (!targetTeam) {
        mapSeedTriggered = true;
        return;
    }

    // Do not drop a duplicate Heart if this team already has a live Heart (e.g. after save/reload)!
    var existingCol = (snap && snap.teams) ? snap.teams[String(targetTeam.id)] : null;
    if (existingCol && existingCol.hearts > 0) {
        mapSeedTriggered = true;
        return;
    }

    colonyMod.ensureRefs();
    mapSeedTriggered = true;
    var wx = seed.x * Vars.tilesize;
    var wy = seed.y * Vars.tilesize;
    var dur = 4.5;
    activePods.push({
        mode: "vent_heart",
        x: wx,
        y: wy,
        vx: seed.x,
        vy: seed.y,
        ventX: wx,
        ventY: wy,
        team: targetTeam,
        stage: 1,
        timer: 0,
        duration: dur,
        scanned: true,
        sparkAccum: 0,
        rotSeed: Math.random() * 10,
        seedFullHeart: true,
        label: "Orbital Cardius Heart-Seed"
    });
    broadcastPodEvent("P|" + Math.round(wx) + "|" + Math.round(wy) + "|" + Math.round(dur * 100) + "|vent_heart|1");
    audioMod.playDropSiren(wx, wy);
    showDropAlert("[#cd6240]ORBITAL BIO-BREACH![] Neoplasm Heart-Seed Spore Drop Pod inbound at (" + seed.x + ", " + seed.y + ") — 3-Way War!");
}

function updateDropPods() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dtSec = Time.delta / 60.0;

    // 1. Animate ascending launch plumes from Spore Drop Sacs
    for (var li = launchPlumes.length - 1; li >= 0; li--) {
        launchPlumes[li].timer += dtSec;
        if (launchPlumes[li].timer >= launchPlumes[li].duration) {
            launchPlumes.splice(li, 1);
        }
    }

    // 2. Animate lingering cracked-open craters
    for (var ci = groundCraters.length - 1; ci >= 0; ci--) {
        groundCraters[ci].timer += dtSec;
        if (groundCraters[ci].timer >= groundCraters[ci].life) {
            groundCraters.splice(ci, 1);
        }
    }

    // 3. Animate reentry sparks & impact chitin shards
    for (var si = dropSparks.length - 1; si >= 0; si--) {
        var sp = dropSparks[si];
        sp.x += sp.vx * dtSec;
        sp.y += sp.vy * dtSec;
        sp.alpha -= dtSec * 2.2;
        if (sp.alpha <= 0) dropSparks.splice(si, 1);
    }

    for (var hi = impactShards.length - 1; hi >= 0; hi--) {
        var sh = impactShards[hi];
        sh.x += sh.vx * dtSec;
        sh.y += sh.vy * dtSec;
        sh.vx *= Math.max(0.2, 1.0 - dtSec * 3.8);
        sh.vy *= Math.max(0.2, 1.0 - dtSec * 3.8);
        sh.rot += sh.vrot * dtSec;
        sh.alpha -= dtSec * 1.6;
        if (sh.alpha <= 0) impactShards.splice(hi, 1);
    }

    // 4. Animate pylon intercept beams & impact shockwaves
    for (var bi = interceptBeams.length - 1; bi >= 0; bi--) {
        interceptBeams[bi].alpha -= dtSec * 2.4;
        if (interceptBeams[bi].alpha <= 0) interceptBeams.splice(bi, 1);
    }
    for (var ri = impactRings.length - 1; ri >= 0; ri--) {
        var r = impactRings[ri];
        r.radius += dtSec * 190;
        r.alpha = Math.max(0, 1.0 - (r.radius / r.maxRadius));
        if (r.radius >= r.maxRadius) impactRings.splice(ri, 1);
    }

    var snap = colonyMod.getSnapshot();

    // 5. Update falling pods & emit reentry sparks during skyfall
    for (var pi = activePods.length - 1; pi >= 0; pi--) {
        var pod = activePods[pi];
        pod.timer += dtSec;
        var f = pod.timer / pod.duration;
        if (f >= 0.25 && f < 0.99) {
            pod.sparkAccum += dtSec;
            if (pod.sparkAccum >= 0.045 && dropSparks.length < 36) {
                pod.sparkAccum = 0;
                var fallF = (f - 0.25) / 0.75;
                var alt = (1.0 - fallF * fallF) * 440;
                var px = pod.x + alt * 0.42;
                var py = pod.y + alt * 0.92;
                dropSparks.push({
                    x: px + (Math.random() - 0.5) * 14,
                    y: py + (Math.random() - 0.5) * 14,
                    vx: 14 + (Math.random() - 0.5) * 32,
                    vy: 30 + (Math.random() - 0.5) * 32,
                    alpha: 0.92,
                    size: 1.8 + Math.random() * 2.2,
                    isViolet: Math.random() > 0.42,
                    isLime: (pod.mode === "vent_squad" || pod.mode === "vent_heart")
                });
            }
        }
        if (pod.timer >= pod.duration) {
            activePods.splice(pi, 1);
            if (!(Vars.net && Vars.net.client())) {
                detonateDropPod(pod, snap);
            } else {
                spawnImpactBurstVisuals(pod.x, pod.y, true);
            }
        }
    }

    if (Vars.net && Vars.net.client()) return;
    if (!snap) return;

    mapSeedElapsedSec += dtSec;
    if (!mapSeedTriggered && config.isEnabled()) {
        tryTriggerMapSeedHeartPod(snap);
    }

    huskTickAccum += dtSec;
    if (huskTickAccum >= 2.0) {
        var hDt = huskTickAccum;
        huskTickAccum = 0;
        updateDropHusks(snap, hDt);
    }

    var secProfDP = campaignMod.isCampaignPacingActive() ? campaignMod.getSectorProfile() : null;
    if (secProfDP && secProfDP.allowDropPods === false) return;
    if (!config.dropPodsEnabled() || snap.teamList.length === 0) return;

    worldElapsedSec += dtSec;
    if (globalPodStaggerSec > 0) {
        globalPodStaggerSec = Math.max(0, globalPodStaggerSec - dtSec);
    }

    // Early-game orbital grace period (first 8 minutes of a match = zero drop-pod spam!)
    if (worldElapsedSec < EARLY_GAME_GRACE_SEC) return;

    tickAccum += dtSec;
    if (tickAccum < 1.0) return;
    var stepDt = tickAccum;
    tickAccum = 0;

    for (var i = 0; i < snap.teamList.length; i++) {
        var col = snap.teamList[i];
        if (!col || col.hearts <= 0 || col.stage < 3) continue;
        var tid = String(col.team.id);

        if (launchCooldownByTeam[tid] === undefined) {
            launchCooldownByTeam[tid] = 140;
        }
        launchCooldownByTeam[tid] -= stepDt * (col.adrenal ? 1.25 : 1.0);

        var main = col.components[0];
        var launcherCnt = (main && main.dropLaunchers) ? main.dropLaunchers.length : 0;

        if (launchCooldownByTeam[tid] <= 0) {
            var launched = tryLaunchColonyDropPod(col, snap);
            var baseCd = launcherCnt >= 2 ? 110 : (launcherCnt >= 1 ? 135 : 165);
            baseCd = Math.max(70, Math.round(baseCd * evoMod.getDropPodCooldownMult(col.team)));
            launchCooldownByTeam[tid] = launched ? baseCd : 32;
        }

        // Separate Vent-Targeting Colonizer / Heart-Seed Pod timer (mid/late game only, ~3-4 min cadence)
        if (ventCooldownByTeam[tid] === undefined) {
            ventCooldownByTeam[tid] = 200;
        }
        ventCooldownByTeam[tid] -= stepDt * (col.adrenal ? 1.20 : 1.0);
        if (ventCooldownByTeam[tid] <= 0) {
            var vLaunched = tryLaunchVentColonizerPod(col, snap);
            var vBaseCd = launcherCnt >= 2 ? 175 : (launcherCnt >= 1 ? 210 : 240);
            ventCooldownByTeam[tid] = vLaunched ? vBaseCd : 40;
        }
    }
}

function drawDropPods() {
    if (!Vars.state.isPlaying()) return;
    if (activePods.length === 0 && groundCraters.length === 0 && launchPlumes.length === 0 &&
        impactRings.length === 0 && interceptBeams.length === 0 && dropSparks.length === 0 &&
        impactShards.length === 0) return;

    try {
        ensureDropTextures();
        var podFrames = texCache.podFrames;
        var burstFrames = texCache.burstFrames;
        var craterFrames = texCache.craterFrames;

        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var halfW = cam.width * 0.5 + 80;
        var halfH = cam.height * 0.5 + 80;

        // 0. Lingering Cracked-Open Ground Craters & Impact Burst Petals (batched by Draw.z & camera-culled!)
        if (groundCraters.length > 0) {
            Draw.color();
            for (var pass = 0; pass < 2; pass++) {
                var wantBurstLayer = (pass === 1);
                var layerSet = false;
                for (var ci = 0; ci < groundCraters.length; ci++) {
                    var cr = groundCraters[ci];
                    if ((!!cr.onlyBurst) !== wantBurstLayer) continue;
                    if (Math.abs(cr.x - camX) > halfW || Math.abs(cr.y - camY) > halfH) continue;
                    if (!layerSet) {
                        Draw.z(wantBurstLayer ? (Layer.blockOver + 1) : (Layer.decal + 1));
                        layerSet = true;
                    }
                    var t = cr.timer;
                    var rem = cr.life - t;
                    var alpha = cr.onlyBurst ? Math.min(1.0, rem / 0.14) : (rem < 4.0 ? Math.max(0, rem / 4.0) : 1.0);

                    var reg = null;
                    var drawW = 32;
                    var drawH = 32;
                    if (t < 0.16 && burstFrames.length >= 1) {
                        reg = burstFrames[0];
                        var pop0 = 1.0 + (1.0 - t / 0.16) * 0.22;
                        drawW = 34 * pop0;
                        drawH = 34 * (2.0 - pop0);
                    } else if (t < 0.42 && burstFrames.length >= 2) {
                        reg = burstFrames[1];
                        var pop1 = 1.0 + Math.sin(((t - 0.16) / 0.26) * Math.PI) * 0.14;
                        drawW = 35 * pop1;
                        drawH = 35 * pop1;
                    } else if (craterFrames.length > 0) {
                        var cIdx = Math.floor(t / 0.55) % craterFrames.length;
                        reg = craterFrames[cIdx];
                        var breath = 1.0 + Math.sin(t * 4.2 + ci) * 0.03;
                        drawW = 32 * breath;
                        drawH = 32 * breath;
                    }

                    if (reg) {
                        Draw.alpha(alpha);
                        Draw.rect(reg, cr.x, cr.y, drawW, drawH, cr.rot);
                    }
                }
            }
            Draw.alpha(1.0);
        }

        // 1. Ground target telegraph reticles, dark shadows & flying impact shards
        Draw.z(Layer.effect);
        for (var i = 0; i < activePods.length; i++) {
            var p = activePods[i];
            var frac = Math.max(0, Math.min(1, p.timer / p.duration));
            var inv = 1.0 - frac;

            var isColPod = (p.mode === "vent_squad" || p.mode === "vent_heart");
            var outerR = 14 + inv * 44;
            Draw.color(isColPod ? Pal.heal : Pal.neoplasm2);
            Draw.alpha(0.38 + frac * 0.50);
            Lines.stroke(1.8 + frac * 1.6);
            Lines.circle(p.x, p.y, outerR);

            Draw.color(isColPod ? Pal.heal : Pal.neoplasm1);
            Draw.alpha(0.58 + frac * 0.35);
            Lines.stroke(1.5);
            Lines.poly(p.x, p.y, isColPod ? 6 : 4, (p.mode === "vent_heart" ? 14 : 10) + Math.sin(Time.time / 4.0) * 2.5, Time.time * 2.5);

            Draw.color(Color.black);
            Draw.alpha(0.15 + frac * 0.48);
            Fill.circle(p.x, p.y, 6 + frac * 14);
        }

        for (var hi = 0; hi < impactShards.length; hi++) {
            var sh = impactShards[hi];
            if (Math.abs(sh.x - camX) > halfW || Math.abs(sh.y - camY) > halfH) continue;
            Draw.color(sh.isLime ? Pal.heal : Pal.neoplasm2);
            Draw.alpha(sh.alpha * 0.90);
            Fill.poly(sh.x, sh.y, 3, sh.size, sh.rot);
        }

        for (var ri = 0; ri < impactRings.length; ri++) {
            var ring = impactRings[ri];
            if (Math.abs(ring.x - camX) > halfW + ring.radius || Math.abs(ring.y - camY) > halfH + ring.radius) continue;
            Draw.color(ring.isCyan ? Pal.lancerLaser : (ring.isLime ? Pal.heal : Pal.neoplasm1));
            Draw.alpha(ring.alpha * 0.85);
            Lines.stroke(3.2 * ring.alpha + 0.6);
            Lines.circle(ring.x, ring.y, ring.radius);
        }

        // 2. Ascending Launch Plumes + Descending 4-Frame Animated Spiky Zerg Spore Drop Pods!
        Draw.z(Layer.flyingUnit + 2);

        // Reentry sparks peeling off falling pods
        for (var si = 0; si < dropSparks.length; si++) {
            var sp = dropSparks[si];
            if (Math.abs(sp.x - camX) > halfW || Math.abs(sp.y - camY) > halfH) continue;
            Draw.color(sp.isLime ? Pal.heal : (sp.isViolet ? Pal.neoplasm1 : Pal.neoplasm2));
            Draw.alpha(sp.alpha * 0.85);
            Fill.circle(sp.x, sp.y, sp.size * sp.alpha);
        }

        // Ascending launch pods firing upward from Spore Drop Sacs
        var animFrameIdx = Math.floor(Time.time / 4.5);
        for (var li = 0; li < launchPlumes.length; li++) {
            var lp = launchPlumes[li];
            var lf = Math.max(0, Math.min(1, lp.timer / lp.duration));
            var lEase = lf * lf;
            var ly = lp.y + lEase * 380;
            var lx = lp.x - lEase * 55;
            var lAlpha = 1.0 - lf * 0.75;

            Draw.color(Pal.neoplasm2);
            Draw.alpha(0.55 * lAlpha);
            Lines.stroke(8.0 * (1.0 - lf * 0.4));
            Lines.line(lx, ly, lx + 8, ly - 54);
            Draw.color(Pal.neoplasm1);
            Draw.alpha(0.80 * lAlpha);
            Lines.stroke(3.6 * (1.0 - lf * 0.4));
            Lines.line(lx, ly, lx + 5, ly - 36);

            if (podFrames.length > 0) {
                var lReg = podFrames[(animFrameIdx + li) % podFrames.length];
                var lScl = 0.95 + lf * 0.45;
                Draw.color();
                Draw.alpha(lAlpha);
                Draw.rect(lReg, lx, ly, 30 * lScl, 30 * lScl, 188);
            }
        }

        // Descending Meteoric Spore Drop Pods
        for (var j = 0; j < activePods.length; j++) {
            var p2 = activePods[j];
            var f2 = Math.max(0, Math.min(1, p2.timer / p2.duration));
            if (f2 < 0.25) continue;
            var fallFrac = (f2 - 0.25) / 0.75;
            var ease = fallFrac * fallFrac;
            var alt = (1.0 - ease) * 440;
            var wobble = Math.sin(Time.time * 0.9 + (p2.rotSeed || 0)) * (3.2 * (1.0 - fallFrac * 0.4));
            var px = p2.x + alt * 0.42;
            var py = p2.y + alt * 0.92;

            // Layered atmospheric reentry plasma wake
            Draw.color(Pal.neoplasm2);
            Draw.alpha(0.55 + fallFrac * 0.25);
            Lines.stroke(11.0 * (0.55 + 0.45 * fallFrac));
            Lines.line(px, py, px + 44, py + 94);

            var isColWake = (p2.mode === "vent_squad" || p2.mode === "vent_heart");
            Draw.color(isColWake ? Pal.heal : Pal.neoplasm1);
            Draw.alpha(0.82);
            Lines.stroke(5.0);
            Lines.line(px, py, px + 28, py + 60);

            Draw.color(Color.white);
            Draw.alpha(0.45);
            Lines.stroke(2.0);
            Lines.line(px, py, px + 16, py + 34);

            // Render 4-frame animated spiky Spore Drop Pod sprite!
            Draw.color();
            Draw.alpha(1.0);
            var scl = 1.40 - fallFrac * 0.32;
            if (podFrames.length > 0) {
                var fReg = podFrames[(animFrameIdx + j) % podFrames.length];
                Draw.rect(fReg, px, py, 32 * scl, 32 * scl, -24 + wobble);
            } else {
                Draw.color(Pal.neoplasm2);
                Fill.circle(px, py, 12 * scl);
            }
        }

        // 3. Pylon Intercept laser beams + above-fog Quarantine Scanner drop alerts
        if (interceptBeams.length > 0) {
            Draw.z(Layer.effect + 2);
            for (var b2 = 0; b2 < interceptBeams.length; b2++) {
                var bm = interceptBeams[b2];
                Draw.color(Pal.lancerLaser);
                Draw.alpha(bm.alpha * 0.9);
                Lines.stroke(5.0 * bm.alpha + 1.0);
                Lines.line(bm.x1, bm.y1, bm.x2, bm.y2);
                Draw.color(Color.white);
                Draw.alpha(bm.alpha * 0.85);
                Lines.stroke(2.0 * bm.alpha);
                Lines.line(bm.x1, bm.y1, bm.x2, bm.y2);
            }
        }
        Draw.z(Layer.overlayUI);
        for (var s2 = 0; s2 < activePods.length; s2++) {
            var sp2 = activePods[s2];
            if (!sp2.scanned) continue;
            var sf = Math.max(0, Math.min(1, sp2.timer / sp2.duration));
            Draw.color(Pal.lancerLaser);
            Draw.alpha(0.82);
            Lines.stroke(2.4);
            Lines.circle(sp2.x, sp2.y, 16 + (1.0 - sf) * 48);
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (e) {
        // Never crash render loop
    }
}

function resetWorld() {
    activePods = [];
    launchPlumes = [];
    groundCraters = [];
    dropSparks = [];
    impactShards = [];
    impactRings = [];
    interceptBeams = [];
    worldElapsedSec = 0;
    globalPodStaggerSec = 0;
    mapSeedElapsedSec = 0;
    mapSeedChecked = false;
    mapSeedInfo = null;
    mapSeedTriggered = false;
    launchCooldownByTeam = {};
    ventCooldownByTeam = {};
    huskStates = {};
    cachedVents = null;
    tickAccum = 0;
    huskTickAccum = 0;
}

module.exports = {
    initDropPods: initDropPods,
    updateDropPods: updateDropPods,
    drawDropPods: drawDropPods,
    getCachedVents: ensureVentCache,
    classifyVentState: classifyVentState,
    resetWorld: resetWorld
};
