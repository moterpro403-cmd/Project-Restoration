// Project Restoration - Autonomous Ferro-Swarm (Machine Neoplasm) Engine (v2.10.1)
// Copies and adapts biological Neoplasm's A* highway pathfinding, anti-2x2 artery discipline,
// severed-trunk self-healing, death-avoidance routing, and heartbeat packet propagation into
// an industrial grey-goo self-replicating machine swarm with unique signature mechanics & 60 FPS animations!
// - 4-Stage Escalation: S1:Grid -> S2:Fabrication -> S3:Overclock -> S4:Singularity
// - Multi-bus A* Nano-Cable growth (Ore Highways, Frontline Chokepoints, Outpost Expansion)
// - Unique Ferro Mechanics: Wireless Tesla Overclock Relays (+25% factory speed), Hexagonal Hard-Light
//   Shield Projector Domes, Quantum Phase-Warp Gate Squad Teleportation, Arc Stasis EMP Mines, and
//   Autonomous Ferro-Drone Salvage Tractoring & Structural Welding.
// Strictly ES5 / Rhino / Android 14+ safe (pre-cached Colors, zero hot-loop allocations).

var colonyMod = require("na-colony");
var audioMod = require("na-audio");
var creepMod = require("na-creep");

var fRefs = {
    ready: false,
    nexus: null,
    cable: null,
    extractor: null,
    printer: null,
    droneBay: null,
    foundry: null,
    singularityBay: null,
    railTurret: null,
    teslaPylon: null,
    ionCannon: null,
    shieldProjector: null,
    warpGate: null,
    wall: null,
    empMine: null,
    mite: null,
    drone: null,
    strider: null,
    harvester: null,
    reaper: null,
    prism: null,
    aegis: null,
    overseer: null,
    colossus: null,
    shocked: null,
    overclock: null
};

// Pre-cached Colors (zero per-frame Color.valueOf allocation!)
var COL = {
    ready: false,
    cyn0: null,
    cyn1: null,
    cyn2: null,
    cyn3: null,
    amb1: null,
    amb2: null,
    amb3: null,
    steel: null,
    brz: null,
    dark: null,
    repair: null
};

var DIRS4 = [
    { dx: 1, dy: 0 },
    { dx: -1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: 0, dy: -1 }
];

var FERRO_SHIELD_RADIUS = 104;  // 13 tiles hexagonal Hard-Light Force Dome
var FERRO_SHIELD_CD = 10.0;

var cachedFerroFlyAICls = null;
var cachedFerroHugAICls = null;
var ferroAiBound = false;

var teamSwarms = {};      // tid -> swarm state
var salvageNodes = [];    // { x, y, value, life, maxLife }
var siphonBeams = [];     // { x1, y1, x2, y2, alpha, repair }
var empRings = [];        // { x, y, radius, maxRadius, alpha, amber }
var warpFlashes = [];     // { x1, y1, x2, y2, alpha }
var buildAnims = [];      // { x, y, px, py, size, prog, dur }
var dataPackets = [];     // { path: [{x,y},...], idx, frac, speed, teamId, isAmber, targetId }
var fabProgById = {};     // buildingId -> 0..1 visible fabrication progress
var shieldStates = {};    // buildId -> { hp, maxHp, brokenTimer, hitAlpha, x, y, team, stage }
var activeShields = [];   // scratch list for bullet interception
var warpChargeByTeam = {}; // tid -> 0..1
var dangerCells = {};     // "tid:cx,cy" -> threat float (decays over time for death-avoidance routing)
var healHintsByTeam = {}; // tid -> [ { x, y, expire } ]

// Reused module-level cons() for Hard-Light Shield interception (zero Rhino GC churn!)
var curShSt = null;
var curShX = 0;
var curShY = 0;
var curShTeam = null;
var curShR2 = FERRO_SHIELD_RADIUS * FERRO_SHIELD_RADIUS;
var cachedFerroShieldCons = null;

var scanAccum = 0;
var stepAccum = 0;
var planAccum = 0;
var fabAccum = 0;
var salvageAccum = 0;
var shieldTickAccum = 0;
var mineTickAccum = 0;
var warpTickAccum = 0;
var droneTickAccum = 0;
var hooksBound = false;

function safeBlock(name) {
    try { return Vars.content.block("restored-mind-" + name) || Vars.content.block(name); } catch (e) { return null; }
}
function safeUnit(name) {
    try { return Vars.content.unit("restored-mind-" + name) || Vars.content.unit(name); } catch (e) { return null; }
}
function safeStatus(name) {
    try { return Vars.content.statusEffect(name); } catch (e) { return null; }
}

function createFerroAI(isFlying) {
    try {
        if (isFlying) {
            if (!cachedFerroFlyAICls) cachedFerroFlyAICls = colonyMod.loadClassicClass("classicMod.library.ai.NeoplasmFlyingAI");
            if (cachedFerroFlyAICls) return cachedFerroFlyAICls.getDeclaredConstructor().newInstance();
        } else {
            if (!cachedFerroHugAICls) cachedFerroHugAICls = colonyMod.loadClassicClass("classicMod.library.ai.NeoplasmHugAI");
            if (cachedFerroHugAICls) return cachedFerroHugAICls.getDeclaredConstructor().newInstance();
        }
    } catch (eAi) {}
    return isFlying ? new FlyingAI() : new GroundAI();
}

function bindFerroUnitAI(unitType, isFlying, isLegs) {
    if (!unitType) return;
    try {
        if (isLegs && typeof Pathfinder !== "undefined" && typeof Pathfinder.costLegs === "number") {
            unitType.flowfieldPathType = Pathfinder.costLegs;
            unitType.allowLegStep = true;
        }
        unitType.aiController = prov(function() {
            return createFerroAI(isFlying);
        });
        unitType.controller = func(function(u) {
            if (colonyMod.useColonyAI(u)) {
                return createFerroAI(isFlying);
            }
            return new CommandAI();
        });
    } catch (eBind) {}
}

function ensureColors() {
    if (COL.ready || typeof Color === "undefined") return;
    try {
        COL.cyn0   = Color.valueOf("1b5978");
        COL.cyn1   = Color.valueOf("2c8db5");
        COL.cyn2   = Color.valueOf("5ce1ff");
        COL.cyn3   = Color.valueOf("ccf8ff");
        COL.amb1   = Color.valueOf("d9731e");
        COL.amb2   = Color.valueOf("ffaa3b");
        COL.amb3   = Color.valueOf("ffe8a3");
        COL.steel  = Color.valueOf("a5abbd");
        COL.brz    = Color.valueOf("a69a86");
        COL.dark   = Color.valueOf("252731");
        COL.repair = Color.valueOf("6dffb3");
        COL.ready  = true;
    } catch (e) {}
}

function ensureRefs() {
    ensureColors();
    if (fRefs.ready) return;
    fRefs.nexus = safeBlock("ferro-nexus");
    fRefs.cable = safeBlock("ferro-cable");
    fRefs.extractor = safeBlock("ferro-extractor");
    fRefs.printer = safeBlock("ferro-printer");
    fRefs.droneBay = safeBlock("ferro-assembler-drone-bay");
    fRefs.foundry = safeBlock("ferro-foundry");
    fRefs.singularityBay = safeBlock("ferro-singularity-bay");
    fRefs.railTurret = safeBlock("ferro-rail-turret");
    fRefs.teslaPylon = safeBlock("ferro-tesla-pylon");
    fRefs.ionCannon = safeBlock("ferro-ion-cannon");
    fRefs.shieldProjector = safeBlock("ferro-shield-projector");
    fRefs.warpGate = safeBlock("ferro-warp-gate");
    fRefs.wall = safeBlock("ferro-wall");
    fRefs.empMine = safeBlock("ferro-emp-mine");

    fRefs.mite = safeUnit("ferro-mite");
    fRefs.drone = safeUnit("ferro-drone");
    fRefs.strider = safeUnit("ferro-strider");
    fRefs.harvester = safeUnit("ferro-harvester");
    fRefs.reaper = safeUnit("ferro-reaper");
    fRefs.prism = safeUnit("ferro-prism");
    fRefs.aegis = safeUnit("ferro-aegis");
    fRefs.overseer = safeUnit("ferro-overseer");
    fRefs.colossus = safeUnit("ferro-colossus");
    fRefs.shocked = safeStatus("shocked");
    fRefs.overclock = safeStatus("overclock");

    if (!ferroAiBound) {
        ferroAiBound = true;
        bindFerroUnitAI(fRefs.mite, true, false);
        bindFerroUnitAI(fRefs.drone, true, false);
        bindFerroUnitAI(fRefs.strider, false, true);
        bindFerroUnitAI(fRefs.harvester, true, false);
        bindFerroUnitAI(fRefs.reaper, false, true);
        bindFerroUnitAI(fRefs.prism, true, false);
        bindFerroUnitAI(fRefs.aegis, true, false);
        bindFerroUnitAI(fRefs.overseer, true, false);
        bindFerroUnitAI(fRefs.colossus, false, true);
    }

    fRefs.ready = true;
}

function showFerroAlert(msg) {
    try {
        if (Vars.ui && Vars.ui.announce) {
            Vars.ui.announce(msg);
            return;
        }
    } catch (e1) {}
    try {
        if (Vars.ui && Vars.ui.showInfoFade) Vars.ui.showInfoFade(msg);
    } catch (e2) {}
}

function isFerroBlock(blk) {
    if (!blk) return false;
    return blk === fRefs.nexus || blk === fRefs.cable || blk === fRefs.extractor ||
        blk === fRefs.printer || blk === fRefs.droneBay || blk === fRefs.foundry ||
        blk === fRefs.singularityBay || blk === fRefs.railTurret || blk === fRefs.teslaPylon ||
        blk === fRefs.ionCannon || blk === fRefs.shieldProjector || blk === fRefs.warpGate ||
        blk === fRefs.wall || blk === fRefs.empMine;
}

function isFerroUnitType(ut) {
    if (!ut) return false;
    return ut === fRefs.mite || ut === fRefs.drone || ut === fRefs.strider ||
        ut === fRefs.harvester || ut === fRefs.reaper || ut === fRefs.prism ||
        ut === fRefs.aegis || ut === fRefs.overseer || ut === fRefs.colossus;
}

function tileKey(tx, ty) {
    return (tx << 14) | (ty & 0x3FFF);
}

function getDangerAt(tid, tx, ty) {
    var k = tid + ":" + (tx >> 2) + "," + (ty >> 2);
    return dangerCells[k] || 0;
}

function recordDangerAt(team, wx, wy, amt) {
    if (!team) return;
    var tx = Math.floor(wx / Vars.tilesize);
    var ty = Math.floor(wy / Vars.tilesize);
    var k = String(team.id) + ":" + (tx >> 2) + "," + (ty >> 2);
    dangerCells[k] = Math.min(18, (dangerCells[k] || 0) + amt);
}

function recordHealHint(team, tx, ty) {
    if (!team) return;
    var tid = String(team.id);
    if (!healHintsByTeam[tid]) healHintsByTeam[tid] = [];
    var list = healHintsByTeam[tid];
    if (list.length >= 24) list.shift();
    list.push({ x: tx, y: ty, expire: Time.time + 60 * 24 });
}

function isOwnFerroAt(tx, ty, team) {
    if (!Vars.world) return false;
    var t = Vars.world.tile(tx, ty);
    return !!(t && t.build && !t.build.dead && t.build.team === team && isFerroBlock(t.build.block));
}

function isOwnCableAt(tx, ty, team) {
    if (!Vars.world) return false;
    var t = Vars.world.tile(tx, ty);
    return !!(t && t.build && !t.build.dead && t.build.team === team && t.build.block === fRefs.cable);
}

function isTileWalkableForCable(tx, ty, team) {
    if (!Vars.world) return false;
    if (tx < 2 || ty < 2 || tx >= Vars.world.width() - 2 || ty >= Vars.world.height() - 2) return false;
    var tile = Vars.world.tile(tx, ty);
    if (!tile) return false;
    try {
        if (tile.solid()) return false;
        if (tile.floor && tile.floor() && typeof tile.floor().isDeep === "function" && tile.floor().isDeep()) return false;
        if (tile.build && !tile.build.dead) {
            return (tile.build.team === team && tile.build.block === fRefs.cable);
        }
    } catch (e) {
        return false;
    }
    return true;
}

function isTileEmptyForCable(tx, ty) {
    if (!Vars.world) return false;
    if (tx < 2 || ty < 2 || tx >= Vars.world.width() - 2 || ty >= Vars.world.height() - 2) return false;
    var tile = Vars.world.tile(tx, ty);
    if (!tile) return false;
    try {
        if (tile.solid()) return false;
        if (tile.floor && tile.floor() && typeof tile.floor().isDeep === "function" && tile.floor().isDeep()) return false;
        if (tile.build && !tile.build.dead) return false;
    } catch (e) {
        return false;
    }
    return true;
}

// Strict anti-2x2 clumping rule copied from CausticCord.wouldForm2x2Cord!
function wouldForm2x2Cable(tx, ty, team) {
    var checks = [
        [[-1, 0], [0, -1], [-1, -1]],
        [[1, 0],  [0, -1], [1, -1]],
        [[-1, 0], [0, 1],  [-1, 1]],
        [[1, 0],  [0, 1],  [1, 1]]
    ];
    for (var i = 0; i < 4; i++) {
        var c = checks[i];
        if (isOwnCableAt(tx + c[0][0], ty + c[0][1], team) &&
            isOwnCableAt(tx + c[1][0], ty + c[1][1], team) &&
            isOwnCableAt(tx + c[2][0], ty + c[2][1], team)) {
            return true;
        }
    }
    return false;
}

function countAdjacentCables(tx, ty, team) {
    var n = 0;
    for (var d = 0; d < 4; d++) {
        if (isOwnCableAt(tx + DIRS4[d].dx, ty + DIRS4[d].dy, team)) n++;
    }
    return n;
}

function canPlaceFootprint(size, cx, cy, team) {
    if (!Vars.world) return false;
    var offset = -Math.floor((size - 1) / 2);
    for (var dy = 0; dy < size; dy++) {
        for (var dx = 0; dx < size; dx++) {
            var tx = cx + offset + dx;
            var ty = cy + offset + dy;
            if (tx < 2 || ty < 2 || tx >= Vars.world.width() - 2 || ty >= Vars.world.height() - 2) return false;
            var t = Vars.world.tile(tx, ty);
            if (!t) return false;
            try {
                if (t.solid()) return false;
                if (t.floor && t.floor() && typeof t.floor().isDeep === "function" && t.floor().isDeep()) return false;
                if (t.build && !t.build.dead) {
                    if (!(t.build.team === team && t.build.block === fRefs.cable)) return false;
                }
            } catch (e) {
                return false;
            }
        }
    }
    return true;
}

function hasAdjacentOwnFerroForFootprint(size, cx, cy, team) {
    var offset = -Math.floor((size - 1) / 2);
    for (var dy = -1; dy <= size; dy++) {
        for (var dx = -1; dx <= size; dx++) {
            if (dx >= 0 && dx < size && dy >= 0 && dy < size) continue;
            if ((dx === -1 || dx === size) && (dy === -1 || dy === size)) continue;
            if (isOwnFerroAt(cx + offset + dx, cy + offset + dy, team)) return true;
        }
    }
    return false;
}

function minDistToList(tx, ty, list) {
    var best = 99999;
    if (!list) return best;
    for (var i = 0; i < list.length; i++) {
        var b = list[i];
        if (!b || b.dead || !b.tile) continue;
        var d = Math.abs(tx - b.tile.x) + Math.abs(ty - b.tile.y);
        if (d < best) best = d;
    }
    return best;
}

function hasOreUnder(size, cx, cy) {
    var offset = -Math.floor((size - 1) / 2);
    for (var dy = 0; dy < size; dy++) {
        for (var dx = 0; dx < size; dx++) {
            var t = Vars.world.tile(cx + offset + dx, cy + offset + dy);
            if (t && t.drop && t.drop() != null) return true;
        }
    }
    return false;
}

function spawnBuildAnim(tx, ty, parentX, parentY, size) {
    if (buildAnims.length >= 28) buildAnims.shift();
    var ts = Vars.tilesize;
    var wx = tx * ts + ((size % 2 === 0) ? ts * 0.5 : 0);
    var wy = ty * ts + ((size % 2 === 0) ? ts * 0.5 : 0);
    buildAnims.push({
        x: wx,
        y: wy,
        px: (typeof parentX === "number") ? parentX * ts : wx,
        py: (typeof parentY === "number") ? parentY * ts : wy,
        size: size,
        prog: 0,
        dur: size >= 3 ? 0.85 : (size === 2 ? 0.65 : 0.42)
    });
}

function placeFerroBlock(blk, team, tx, ty, parentTx, parentTy) {
    if (!blk || !team || !Vars.world) return false;
    var t = Vars.world.tile(tx, ty);
    if (!t) return false;
    try {
        if (colonyMod.setTileNet(t, blk, team, 0)) {
            spawnBuildAnim(tx, ty, parentTx, parentTy, blk.size || 1);
            return true;
        }
    } catch (e) {}
    return false;
}

// =============================================================================
// A* PCB CIRCUIT HIGHWAY PATHFINDER (Adapted from na-planner.js!)
// Routes around walls, deep liquids, enemy turrets, and avoids 2x2 blobs,
// favoring crisp orthogonal industrial straight-lines!
// =============================================================================
function findAStarCablePath(startX, startY, goalX, goalY, team, maxExpansions) {
    var tid = String(team.id);
    var limit = maxExpansions || 360;
    var open = [{ x: startX, y: startY, g: 0, f: Math.abs(goalX - startX) + Math.abs(goalY - startY), dir: -1 }];
    var gScore = {};
    var parent = {};
    var closed = {};
    var startK = tileKey(startX, startY);
    gScore[startK] = 0;

    var bestNode = open[0];
    var bestH = Math.abs(goalX - startX) + Math.abs(goalY - startY);
    var expansions = 0;

    while (open.length > 0 && expansions < limit) {
        // Pop lowest f
        var bestI = 0;
        for (var i = 1; i < open.length; i++) {
            if (open[i].f < open[bestI].f) bestI = i;
        }
        var cur = open[bestI];
        open.splice(bestI, 1);

        var ck = tileKey(cur.x, cur.y);
        if (closed[ck]) continue;
        closed[ck] = true;
        expansions++;

        var curH = Math.abs(goalX - cur.x) + Math.abs(goalY - cur.y);
        if (curH < bestH) {
            bestH = curH;
            bestNode = cur;
        }
        if (curH <= 2) {
            bestNode = cur;
            break;
        }

        for (var d = 0; d < 4; d++) {
            var nx = cur.x + DIRS4[d].dx;
            var ny = cur.y + DIRS4[d].dy;
            var nk = tileKey(nx, ny);
            if (closed[nk]) continue;
            if (!isTileWalkableForCable(nx, ny, team)) continue;

            // Penalize turns so Nano-Cables look like clean straight industrial circuit traces!
            var turnCost = (cur.dir >= 0 && cur.dir !== d) ? 0.55 : 0.0;
            var reuseDiscount = isOwnCableAt(nx, ny, team) ? 0.45 : 1.0;
            var dangerPen = getDangerAt(tid, nx, ny) * 1.6;
            var clumpPen = (!isOwnCableAt(nx, ny, team) && wouldForm2x2Cable(nx, ny, team)) ? 6.0 : 0.0;

            var ng = cur.g + reuseDiscount + turnCost + dangerPen + clumpPen;
            if (typeof gScore[nk] === "undefined" || ng < gScore[nk]) {
                gScore[nk] = ng;
                parent[nk] = ck;
                var h = Math.abs(goalX - nx) + Math.abs(goalY - ny);
                open.push({ x: nx, y: ny, g: ng, f: ng + h * 1.15, dir: d });
            }
        }
    }

    // Reconstruct path
    var rev = [];
    var tk = tileKey(bestNode.x, bestNode.y);
    var guard = 0;
    while (typeof tk === "number" && tk !== startK && guard < 180) {
        var rx = tk >> 14;
        var ry = tk & 0x3FFF;
        rev.push({ x: rx, y: ry });
        tk = parent[tk];
        guard++;
    }
    if (rev.length === 0) return null;
    rev.reverse();
    return rev;
}

// =============================================================================
// SALVAGE, EVENTS & DEATH-AVOIDANCE TRACKING
// =============================================================================
function addSalvageNode(wx, wy, val) {
    if (salvageNodes.length >= 64) salvageNodes.shift();
    salvageNodes.push({
        x: wx,
        y: wy,
        value: Math.max(4, Math.min(80, val)),
        life: 38.0,
        maxLife: 38.0
    });
}

function hasAnyActiveSwarmNear(wx, wy, maxDistPx) {
    var r2 = maxDistPx * maxDistPx;
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || sw.nexuses.length === 0) continue;
        for (var i = 0; i < sw.nexuses.length; i++) {
            var nb = sw.nexuses[i];
            if (!nb || nb.dead) continue;
            var dx = nb.x - wx;
            var dy = nb.y - wy;
            if (dx * dx + dy * dy <= r2) return true;
        }
    }
    return false;
}

function addOverclockCharge(team, amt) {
    if (!team || amt <= 0) return;
    var sw = teamSwarms[String(team.id)];
    if (!sw) return;
    if (sw.overclockTime > 0) return;
    sw.overclockCharge = Math.min(100, (sw.overclockCharge || 0) + amt);
    if (sw.overclockCharge >= 100) {
        sw.overclockCharge = 0;
        sw.overclockTime = 16.0;
        for (var i = 0; i < sw.nexuses.length; i++) {
            var nb = sw.nexuses[i];
            if (nb && !nb.dead && empRings.length < 16) {
                empRings.push({ x: nb.x, y: nb.y, radius: 14, maxRadius: 155, alpha: 1.0, amber: true });
            }
        }
    }
}

function bindEvents() {
    if (hooksBound) return;
    hooksBound = true;
    try {
        Events.on(EventType.UnitDestroyEvent, cons(function(ev) {
            if ((Vars.net && Vars.net.client()) || !ev || !ev.unit) return;
            var u = ev.unit;
            if (!fRefs.ready) return;
            if (isFerroUnitType(u.type)) {
                recordDangerAt(u.team, u.x, u.y, 2.8);
                if (u.isFlying && u.isFlying()) {
                    colonyMod.addAirThreat(u.team, u.x, u.y, 3.2, 4);
                } else {
                    colonyMod.addGroundThreat(u.team, u.x, u.y, 3.2, 4);
                }
                addOverclockCharge(u.team, 7.5);
                return;
            }
            if (!hasAnyActiveSwarmNear(u.x, u.y, 760)) return;
            var val = Math.max(8, Math.min(65, Math.round((u.maxHealth || 200) / 70)));
            addSalvageNode(u.x, u.y, val);
        }));
    } catch (eU) {}
    try {
        Events.on(EventType.BlockDestroyEvent, cons(function(ev) {
            if ((Vars.net && Vars.net.client()) || !ev || !ev.tile || !ev.tile.build) return;
            var b = ev.tile.build;
            if (!fRefs.ready) return;
            if (isFerroBlock(b.block)) {
                recordDangerAt(b.team, b.x, b.y, 3.2);
                colonyMod.addGroundThreat(b.team, b.x, b.y, 2.8, 4);
                addOverclockCharge(b.team, 5.5);
                if (b.block === fRefs.cable && ev.tile) {
                    recordHealHint(b.team, ev.tile.x, ev.tile.y);
                }
                return;
            }
            if (!hasAnyActiveSwarmNear(b.x, b.y, 760)) return;
            var val = Math.max(10, Math.min(55, Math.round((b.maxHealth || 300) / 65)));
            addSalvageNode(b.x, b.y, val);
        }));
    } catch (eB) {}
}

// =============================================================================
// GRAPH SCANNER + BFS HOP-DISTANCE & CONNECTED CABLE LINK MAP
// =============================================================================
function buildCircuitGraph(sw) {
    sw.hopByKey = {};
    sw.parentByKey = {};
    sw.cableLinks = [];
    sw.cableMap = {};

    var queue = [];
    var qHead = 0;

    // Seed BFS from every Nexus footprint tile (hop 0)
    for (var n = 0; n < sw.nexuses.length; n++) {
        var nb = sw.nexuses[n];
        if (!nb || nb.dead || !nb.tile) continue;
        var nx = nb.tile.x;
        var ny = nb.tile.y;
        for (var dy = -1; dy <= 1; dy++) {
            for (var dx = -1; dx <= 1; dx++) {
                var k0 = tileKey(nx + dx, ny + dy);
                if (typeof sw.hopByKey[k0] === "undefined") {
                    sw.hopByKey[k0] = 0;
                    queue.push({ x: nx + dx, y: ny + dy, hop: 0 });
                }
            }
        }
    }

    // Index all cables for O(1) BFS traversal & link drawing
    for (var c = 0; c < sw.cables.length; c++) {
        var cb = sw.cables[c];
        if (!cb || cb.dead || !cb.tile) continue;
        sw.cableMap[tileKey(cb.tile.x, cb.tile.y)] = cb;
    }

    // Index all non-cable Ferro organ footprints so cables conduct cleanly through them
    var organTiles = {};
    var lists = [
        sw.extractors, sw.printers, sw.droneBays, sw.foundries, sw.singularityBays,
        sw.turrets, sw.teslaPylons, sw.ionCannons, sw.shieldProjectors, sw.warpGates, sw.walls, sw.empMines
    ];
    for (var li = 0; li < lists.length; li++) {
        var arr = lists[li];
        for (var ai = 0; ai < arr.length; ai++) {
            var ob = arr[ai];
            if (!ob || ob.dead || !ob.tile || !ob.block) continue;
            var sz = ob.block.size || 1;
            var off = -Math.floor((sz - 1) / 2);
            for (var ody = 0; ody < sz; ody++) {
                for (var odx = 0; odx < sz; odx++) {
                    organTiles[tileKey(ob.tile.x + off + odx, ob.tile.y + off + ody)] = ob;
                }
            }
        }
    }

    var seenPairs = {};
    while (qHead < queue.length && qHead < 1800) {
        var cur = queue[qHead++];
        for (var d = 0; d < 4; d++) {
            var tx = cur.x + DIRS4[d].dx;
            var ty = cur.y + DIRS4[d].dy;
            var tk = tileKey(tx, ty);
            var hasCable = !!sw.cableMap[tk];
            var hasOrgan = !!organTiles[tk];
            if (!hasCable && !hasOrgan) continue;

            // Record visual link for connected cables (deduplicated)
            if (hasCable || sw.cableMap[tileKey(cur.x, cur.y)]) {
                var a = tileKey(cur.x, cur.y);
                var pKey = (a < tk) ? (a + ":" + tk) : (tk + ":" + a);
                if (!seenPairs[pKey]) {
                    seenPairs[pKey] = true;
                    sw.cableLinks.push({
                        x1: cur.x * Vars.tilesize,
                        y1: cur.y * Vars.tilesize,
                        x2: tx * Vars.tilesize,
                        y2: ty * Vars.tilesize,
                        hop: cur.hop
                    });
                }
            }

            if (typeof sw.hopByKey[tk] === "undefined") {
                sw.hopByKey[tk] = cur.hop + 1;
                sw.parentByKey[tk] = { x: cur.x, y: cur.y };
                queue.push({ x: tx, y: ty, hop: cur.hop + 1 });
            }
        }
    }
}

function scanSwarms() {
    ensureRefs();
    if (!fRefs.nexus || !Groups || !Groups.build) return;

    for (var k in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, k)) continue;
        var sw0 = teamSwarms[k];
        sw0.nexuses.length = 0;
        sw0.cables.length = 0;
        sw0.extractors.length = 0;
        sw0.printers.length = 0;
        sw0.droneBays.length = 0;
        sw0.foundries.length = 0;
        sw0.singularityBays.length = 0;
        sw0.turrets.length = 0;
        sw0.teslaPylons.length = 0;
        sw0.ionCannons.length = 0;
        sw0.shieldProjectors.length = 0;
        sw0.warpGates.length = 0;
        sw0.walls.length = 0;
        sw0.empMines.length = 0;
        sw0.totalNodes = 0;
    }

    Groups.build.each(cons(function(b) {
        if (!b || b.dead || !b.team || !isFerroBlock(b.block)) return;
        var tid = String(b.team.id);
        var sw = teamSwarms[tid];
        if (!sw) {
            sw = {
                team: b.team,
                stage: 1,
                announcedStage: 1,
                elapsed: 0,
                salvage: 0,
                warpsCount: 0,
                overclockCharge: 0,
                overclockTime: 0,
                remoteExpandCd: 36.0,
                salvageDropCd: 0,
                nexusArcCd: 0,
                defenseRecallCd: 0,
                failSafeCd: 0,
                bossCd: 0,
                prevBossAlive: false,
                activePlan: null,     // { kind, path: [{x,y}], stepIdx, goalX, goalY, capBlock }
                nexuses: [],
                cables: [],
                extractors: [],
                printers: [],
                droneBays: [],
                foundries: [],
                singularityBays: [],
                turrets: [],
                teslaPylons: [],
                ionCannons: [],
                shieldProjectors: [],
                warpGates: [],
                walls: [],
                empMines: [],
                hopByKey: {},
                parentByKey: {},
                cableLinks: [],
                cableMap: {},
                totalNodes: 0
            };
            teamSwarms[tid] = sw;
        }
        sw.totalNodes++;
        if (b.block === fRefs.nexus) sw.nexuses.push(b);
        else if (b.block === fRefs.cable) sw.cables.push(b);
        else if (b.block === fRefs.extractor) sw.extractors.push(b);
        else if (b.block === fRefs.printer) sw.printers.push(b);
        else if (b.block === fRefs.droneBay) sw.droneBays.push(b);
        else if (b.block === fRefs.foundry) sw.foundries.push(b);
        else if (b.block === fRefs.singularityBay) sw.singularityBays.push(b);
        else if (b.block === fRefs.railTurret) sw.turrets.push(b);
        else if (b.block === fRefs.teslaPylon) sw.teslaPylons.push(b);
        else if (b.block === fRefs.ionCannon) sw.ionCannons.push(b);
        else if (b.block === fRefs.shieldProjector) sw.shieldProjectors.push(b);
        else if (b.block === fRefs.warpGate) sw.warpGates.push(b);
        else if (b.block === fRefs.wall) sw.walls.push(b);
        else if (b.block === fRefs.empMine) sw.empMines.push(b);
    }));

    for (var tid2 in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid2)) continue;
        var sw2 = teamSwarms[tid2];
        if (sw2.nexuses.length === 0 && sw2.totalNodes === 0) {
            delete teamSwarms[tid2];
            continue;
        }
        // Fail-Safe Protocol: if last Ferro-Nexus falls while surviving 3x3 structures exist, reboot a Backup Nexus!
        if (sw2.nexuses.length === 0) {
            if (sw2.stage >= 2 && sw2.failSafeCd <= 0 && sw2.totalNodes >= 4) {
                var hostPool = sw2.foundries.length > 0 ? sw2.foundries
                    : (sw2.printers.length > 0 ? sw2.printers
                    : (sw2.droneBays.length > 0 ? sw2.droneBays
                    : (sw2.shieldProjectors.length > 0 ? sw2.shieldProjectors : sw2.warpGates)));
                if (hostPool && hostPool.length > 0) {
                    var hostB = hostPool[0];
                    if (hostB && !hostB.dead && hostB.tile) {
                        var rx = hostB.tile.x;
                        var ry = hostB.tile.y;
                        var wxR = hostB.x;
                        var wyR = hostB.y;
                        colonyMod.removeTileNet(hostB.tile);
                        if (placeFerroBlock(fRefs.nexus, sw2.team, rx, ry, rx, ry)) {
                            sw2.failSafeCd = 45.0;
                            if (sw2.salvage >= 120) sw2.salvage -= 120;
                            showFerroAlert("[#5ce1ff]FERRO FAIL-SAFE: Surviving structure rebooted into a Backup Ferro-Nexus at (" + rx + ", " + ry + ")![]");
                            var rb = Vars.world.tile(rx, ry) ? Vars.world.tile(rx, ry).build : null;
                            if (rb && rb.block === fRefs.nexus) sw2.nexuses.push(rb);
                            if (empRings.length < 16) {
                                empRings.push({ x: wxR, y: wyR, radius: 14, maxRadius: 165, alpha: 1.0, amber: false });
                            }
                            if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                                Units.nearbyEnemies(sw2.team, wxR - 150, wyR - 150, 300, 300, cons(function(eu) {
                                    if (!eu || eu.dead) return;
                                    eu.damage(110);
                                    if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 220);
                                }));
                            }
                        }
                    }
                }
            }
            if (sw2.nexuses.length === 0) continue;
        }

        buildCircuitGraph(sw2);

        // Sync sanctuary (prefer Hard-Light Shield Projector or home Nexus) & live combat state into Java 60 FPS AI!
        var sanctNode = (sw2.shieldProjectors.length > 0 && !sw2.shieldProjectors[0].dead)
            ? sw2.shieldProjectors[0]
            : sw2.nexuses[0];
        if (sanctNode && !sanctNode.dead) {
            colonyMod.setColonySanctuary(sw2.team, sanctNode.x, sanctNode.y);
            colonyMod.setRallyPhase(sw2.team, "ASSAULT", 0, 0);
        }

        // 4-Stage Escalation aligned with Biological Neoplasm's real match tempo (~42s / ~95s / ~150s),
        // accelerated gently by combat Salvage without skipping entire stages!
        var effTime = (sw2.elapsed || 0) + Math.min(40, (sw2.salvage || 0) * 0.14);
        var newStage = 1;
        if (sw2.extractors.length >= 2 && sw2.printers.length >= 1 && sw2.totalNodes >= 18 && effTime >= 42) {
            newStage = 2;
        }
        if (sw2.extractors.length >= 3 && sw2.printers.length >= 2 && sw2.totalNodes >= 42 && effTime >= 95) {
            newStage = 3;
        }
        if (sw2.foundries.length >= 1 && sw2.totalNodes >= 68 && effTime >= 150) {
            newStage = 4;
        }
        if (newStage > sw2.stage) sw2.stage = newStage;

        if (sw2.stage > sw2.announcedStage) {
            sw2.announcedStage = sw2.stage;
            audioMod.playStageUp(sw2.stage);
            var nx0 = sw2.nexuses[0];
            if (nx0 && empRings.length < 14) {
                empRings.push({ x: nx0.x, y: nx0.y, radius: 14, maxRadius: 150, alpha: 1.0, amber: sw2.stage >= 4 });
            }
            if (sw2.stage === 2) {
                showFerroAlert("[#5ce1ff]FERRO-SWARM S2:Fabrication[] — Strider walkers, Hard-Light Shields & Outpost Nexuses online!");
            } else if (sw2.stage === 3) {
                showFerroAlert("[#5ce1ff]FERRO-SWARM S3:Overclock[] — Heavy Foundries, Ion Siege Cannons, Prisms & Aegis cruisers online!");
            } else {
                showFerroAlert("[#ffaa3b]FERRO-SWARM S4:Singularity[] — Singularity Titan Bay online! Ferro-Colossus assembly engaged!");
            }
        }
    }
}

// =============================================================================
// SMART NEOLASM-STYLE PLANNING: ORE HIGHWAYS, FRONTLINE ADVANCES & SELF-HEAL
// =============================================================================
function findNearestEnemyObjective(team, fromX, fromY) {
    var best = null;
    var bestD = 999999;
    try {
        var snap = colonyMod.getSnapshot();
        // Check biological Neoplasm Hearts as rival targets!
        if (snap && snap.teamList) {
            for (var i = 0; i < snap.teamList.length; i++) {
                var col = snap.teamList[i];
                if (!col || col.team === team || !col.components || col.components.length === 0) continue;
                var hList = col.components[0].hearts || [];
                for (var h = 0; h < hList.length; h++) {
                    var hb = hList[h];
                    if (!hb || hb.dead || !hb.tile) continue;
                    var d = Math.abs(hb.tile.x - fromX) + Math.abs(hb.tile.y - fromY);
                    if (d < bestD) { bestD = d; best = { x: hb.tile.x, y: hb.tile.y }; }
                }
            }
        }
    } catch (eC) {}
    try {
        if (Vars.state && Vars.state.teams && Vars.state.teams.present) {
            var pres = Vars.state.teams.present;
            for (var t = 0; t < pres.size; t++) {
                var td = pres.get(t);
                if (!td || td.team === team || !td.cores) continue;
                for (var ci = 0; ci < td.cores.size; ci++) {
                    var cb = td.cores.get(ci);
                    if (!cb || cb.dead || !cb.tile) continue;
                    var d2 = Math.abs(cb.tile.x - fromX) + Math.abs(cb.tile.y - fromY);
                    if (d2 < bestD) { bestD = d2; best = { x: cb.tile.x, y: cb.tile.y }; }
                }
            }
        }
    } catch (eT) {}
    return best;
}

function getBestAnchorNear(sw, goalX, goalY) {
    var best = null;
    var bestD = 999999;
    // Check Nexus perimeter edge tiles
    for (var n = 0; n < sw.nexuses.length; n++) {
        var nb = sw.nexuses[n];
        if (!nb || nb.dead || !nb.tile) continue;
        for (var d = 0; d < 4; d++) {
            var ex = nb.tile.x + DIRS4[d].dx * 2;
            var ey = nb.tile.y + DIRS4[d].dy * 2;
            if (!isTileWalkableForCable(ex, ey, sw.team)) continue;
            var dist = Math.abs(goalX - ex) + Math.abs(goalY - ey);
            if (dist < bestD) {
                bestD = dist;
                best = { x: ex, y: ey, px: nb.tile.x, py: nb.tile.y };
            }
        }
    }
    // Check existing connected cables
    var stride = Math.max(1, Math.floor(sw.cables.length / 45));
    for (var c = 0; c < sw.cables.length; c += stride) {
        var cb = sw.cables[c];
        if (!cb || cb.dead || !cb.tile) continue;
        var d2 = Math.abs(goalX - cb.tile.x) + Math.abs(goalY - cb.tile.y);
        if (d2 < bestD) {
            bestD = d2;
            best = { x: cb.tile.x, y: cb.tile.y, px: cb.tile.x, py: cb.tile.y };
        }
    }
    return best;
}

function findUnclaimedOreCluster(sw, ox, oy, maxRad) {
    var best = null;
    var bestScore = 999999;
    var w = Vars.world.width();
    var h = Vars.world.height();
    for (var dy = -maxRad; dy <= maxRad; dy += 2) {
        var ty = oy + dy;
        if (ty < 4 || ty >= h - 4) continue;
        for (var dx = -maxRad; dx <= maxRad; dx += 2) {
            var tx = ox + dx;
            if (tx < 4 || tx >= w - 4) continue;
            var d = Math.abs(dx) + Math.abs(dy);
            if (d < 5 || d > maxRad * 1.4) continue;
            if (!hasOreUnder(2, tx, ty)) continue;
            if (minDistToList(tx, ty, sw.extractors) < 6) continue;
            if (minDistToList(tx, ty, sw.nexuses) < 4) continue;
            if (!canPlaceFootprint(2, tx, ty, sw.team)) continue;
            var sc = d + getDangerAt(String(sw.team.id), tx, ty) * 6;
            if (sc < bestScore) {
                bestScore = sc;
                best = { x: tx, y: ty };
            }
        }
    }
    return best;
}

function tryHealSeveredCable(sw) {
    var tid = String(sw.team.id);
    var list = healHintsByTeam[tid];
    if (!list || list.length === 0) return false;
    var now = Time.time;
    for (var i = list.length - 1; i >= 0; i--) {
        var h = list[i];
        if (h.expire <= now) {
            list.splice(i, 1);
            continue;
        }
        if (getDangerAt(tid, h.x, h.y) > 4.0) continue;
        if (!isTileEmptyForCable(h.x, h.y)) {
            list.splice(i, 1);
            continue;
        }
        for (var d = 0; d < 4; d++) {
            var ax = h.x + DIRS4[d].dx;
            var ay = h.y + DIRS4[d].dy;
            if (isOwnFerroAt(ax, ay, sw.team)) {
                list.splice(i, 1);
                return placeFerroBlock(fRefs.cable, sw.team, h.x, h.y, ax, ay);
            }
        }
    }
    return false;
}

function findSmartOrganSpot(sw, blk, zonePref, minSpaceList, minSpaceDist) {
    var size = blk.size || 2;
    var hub = sw.nexuses[0];
    if (!hub || !hub.tile) return null;
    var threat = findNearestEnemyObjective(sw.team, hub.tile.x, hub.tile.y);

    var candidates = [];
    var pool = sw.cables.length > 0 ? sw.cables : sw.nexuses;
    var stride = Math.max(1, Math.floor(pool.length / 28));
    for (var i = 0; i < pool.length; i += stride) {
        var b = pool[i];
        if (!b || b.dead || !b.tile) continue;
        var bHalf = (b.block && b.block.size > 1) ? Math.floor(b.block.size / 2) : 0;
        var step = bHalf + Math.ceil(size / 2) + 1;
        for (var d = 0; d < 4; d++) {
            var cx = b.tile.x + DIRS4[d].dx * step;
            var cy = b.tile.y + DIRS4[d].dy * step;
            if (!canPlaceFootprint(size, cx, cy, sw.team)) continue;
            if (!hasAdjacentOwnFerroForFootprint(size, cx, cy, sw.team)) continue;
            if (minDistToList(cx, cy, sw.nexuses) < size + 2) continue;
            if (minSpaceList && minSpaceDist > 0 && minDistToList(cx, cy, minSpaceList) < minSpaceDist) continue;

            var score = 0;
            var dHub = Math.abs(cx - hub.tile.x) + Math.abs(cy - hub.tile.y);
            if (zonePref === "frontline" && threat) {
                var dThreat = Math.abs(cx - threat.x) + Math.abs(cy - threat.y);
                score = -dThreat + Math.min(20, dHub * 0.4);
            } else {
                // Backline industrial hub: close to Nexus & Extractors, away from threat
                score = -dHub * 1.2;
                if (threat) {
                    var dTh2 = Math.abs(cx - threat.x) + Math.abs(cy - threat.y);
                    score += Math.min(24, dTh2 * 0.35);
                }
            }
            score -= getDangerAt(String(sw.team.id), cx, cy) * 5;
            candidates.push({ x: cx, y: cy, px: b.tile.x, py: b.tile.y, score: score });
        }
    }
    if (candidates.length === 0) return null;
    candidates.sort(function(a, b) { return b.score - a.score; });
    return candidates[0];
}

function findRemoteOutpostSpot(sw, fromX, fromY) {
    var w = Vars.world.width();
    var h = Vars.world.height();
    var tid = String(sw.team.id);
    var best = null;
    var bestScore = 999999;
    for (var dy = -48; dy <= 48; dy += 4) {
        var ty = fromY + dy;
        if (ty < 6 || ty >= h - 6) continue;
        for (var dx = -48; dx <= 48; dx += 4) {
            var tx = fromX + dx;
            if (tx < 6 || tx >= w - 6) continue;
            var d = Math.abs(dx) + Math.abs(dy);
            if (d < 20 || d > 54) continue;
            if (minDistToList(tx, ty, sw.nexuses) < 20) continue;
            if (!canPlaceFootprint(3, tx, ty, sw.team)) continue;
            // Prefer open ground near ore patches or steam vents so outposts claim rich territory!
            var hasNearbyOre = hasOreUnder(2, tx + 3, ty) || hasOreUnder(2, tx - 3, ty) ||
                hasOreUnder(2, tx, ty + 3) || hasOreUnder(2, tx, ty - 3);
            var danger = getDangerAt(tid, tx, ty);
            if (danger > 2.5) continue;
            var sc = d + danger * 10 - (hasNearbyOre ? 14 : 0);
            if (sc < bestScore) {
                bestScore = sc;
                best = { x: tx, y: ty };
            }
        }
    }
    return best;
}

function planNextHighway(sw) {
    if (!sw || sw.nexuses.length === 0 || sw.activePlan) return false;
    var nxCount = sw.nexuses.length;
    var hub = sw.nexuses[Math.floor(Math.random() * nxCount)] || sw.nexuses[0];
    if (!hub || hub.dead || !hub.tile) hub = sw.nexuses[0];
    if (!hub || hub.dead || !hub.tile) return false;

    var stg = sw.stage;
    var maxExtractors = Math.min(10, 2 + stg + nxCount);
    var maxCables = 36 + stg * 44 + nxCount * 16;
    if (sw.cables.length >= maxCables) return false;

    // Priority 1: Clean A* Nano-Cable highway directly to the nearest unclaimed ore vein!
    if (sw.extractors.length < maxExtractors) {
        var ore = findUnclaimedOreCluster(sw, hub.tile.x, hub.tile.y, 26 + stg * 9);
        if (ore) {
            var anc = getBestAnchorNear(sw, ore.x, ore.y);
            if (anc) {
                var path = findAStarCablePath(anc.x, anc.y, ore.x, ore.y, sw.team, 380);
                if (path && path.length > 0) {
                    sw.activePlan = {
                        kind: "ore",
                        path: path,
                        stepIdx: 0,
                        startX: anc.px,
                        startY: anc.py,
                        goalX: ore.x,
                        goalY: ore.y,
                        capBlock: fRefs.extractor
                    };
                    return true;
                }
            }
        }
    }

    // Priority 2: Extend a disciplined frontline bus toward enemy Heart/Core (unlocks in S1 once 2+ extractors exist!)
    if (stg >= 2 || sw.extractors.length >= 2) {
        var enemy = findNearestEnemyObjective(sw.team, hub.tile.x, hub.tile.y);
        if (enemy) {
            var fAnc = getBestAnchorNear(sw, enemy.x, enemy.y);
            if (fAnc) {
                var dx = enemy.x - fAnc.x;
                var dy = enemy.y - fAnc.y;
                var dist = Math.sqrt(dx * dx + dy * dy);
                if (dist > 13) {
                    var pushTiles = Math.min(14, dist * 0.48);
                    var gx = Math.round(fAnc.x + (dx / dist) * pushTiles);
                    var gy = Math.round(fAnc.y + (dy / dist) * pushTiles);
                    var fPath = findAStarCablePath(fAnc.x, fAnc.y, gx, gy, sw.team, 320);
                    if (fPath && fPath.length >= 2) {
                        var capTur = (sw.turrets.length < 1 + stg * 2 + nxCount) ? fRefs.railTurret
                            : ((sw.teslaPylons.length < 1 + stg + nxCount) ? fRefs.teslaPylon : null);
                        sw.activePlan = {
                            kind: "frontline",
                            path: fPath,
                            stepIdx: 0,
                            startX: fAnc.px,
                            startY: fAnc.py,
                            goalX: gx,
                            goalY: gy,
                            capBlock: capTur
                        };
                        return true;
                    }
                }
            }
        }
    }

    // Priority 3: Exploratory branch from any Nexus edge so ore-poor maps smoothly expand & reach Stage 2!
    if (sw.cables.length < 24 + nxCount * 8) {
        for (var d = 0; d < 4; d++) {
            var dirIdx = (d + Math.floor(Math.random() * 4)) % 4;
            var bx = hub.tile.x + DIRS4[dirIdx].dx * 2;
            var by = hub.tile.y + DIRS4[dirIdx].dy * 2;
            var gx2 = hub.tile.x + DIRS4[dirIdx].dx * 9;
            var gy2 = hub.tile.y + DIRS4[dirIdx].dy * 9;
            if (!isTileWalkableForCable(bx, by, sw.team)) continue;
            var bPath = findAStarCablePath(bx, by, gx2, gy2, sw.team, 140);
            if (bPath && bPath.length >= 2) {
                sw.activePlan = {
                    kind: "branch",
                    path: bPath,
                    stepIdx: 0,
                    startX: hub.tile.x,
                    startY: hub.tile.y,
                    goalX: gx2,
                    goalY: gy2,
                    capBlock: null
                };
                return true;
            }
        }
    }
    return false;
}

function advanceActiveHighway(sw) {
    if (!sw || sw.nexuses.length === 0) return false;
    if (tryHealSeveredCable(sw)) return true;

    var plan = sw.activePlan;
    if (!plan || !plan.path) {
        // Fallback single-step sprout from any Nexus perimeter so fresh & Outpost Nexuses spread immediately!
        for (var ni = 0; ni < sw.nexuses.length; ni++) {
            var hub = sw.nexuses[ni];
            if (!hub || hub.dead || !hub.tile) continue;
            var hasAdjCable = false;
            for (var dc = 0; dc < 4; dc++) {
                if (isOwnCableAt(hub.tile.x + DIRS4[dc].dx * 2, hub.tile.y + DIRS4[dc].dy * 2, sw.team)) {
                    hasAdjCable = true;
                    break;
                }
            }
            if (!hasAdjCable || sw.cables.length < 6) {
                for (var d = 0; d < 4; d++) {
                    var nx = hub.tile.x + DIRS4[d].dx * 2;
                    var ny = hub.tile.y + DIRS4[d].dy * 2;
                    if (isTileEmptyForCable(nx, ny)) {
                        return placeFerroBlock(fRefs.cable, sw.team, nx, ny, hub.tile.x, hub.tile.y);
                    }
                }
            }
        }
        return false;
    }

    var grown = 0;
    var stepsPerTick = (sw.stage >= 4) ? 3 : ((sw.stage >= 2) ? 2 : 1);
    var prevX = plan.startX;
    var prevY = plan.startY;
    if (plan.stepIdx > 0 && plan.stepIdx - 1 < plan.path.length) {
        prevX = plan.path[plan.stepIdx - 1].x;
        prevY = plan.path[plan.stepIdx - 1].y;
    }

    while (plan.stepIdx < plan.path.length && grown < stepsPerTick) {
        var step = plan.path[plan.stepIdx++];
        if (isOwnCableAt(step.x, step.y, sw.team)) {
            prevX = step.x;
            prevY = step.y;
            continue;
        }
        if (!isTileEmptyForCable(step.x, step.y)) {
            sw.activePlan = null;
            return grown > 0;
        }
        // Guarantee connectivity to own Ferro grid (just like na-planner.js!)
        var linked = false;
        for (var dd = 0; dd < 4; dd++) {
            if (isOwnFerroAt(step.x + DIRS4[dd].dx, step.y + DIRS4[dd].dy, sw.team)) {
                linked = true;
                prevX = step.x + DIRS4[dd].dx;
                prevY = step.y + DIRS4[dd].dy;
                break;
            }
        }
        if (!linked) {
            sw.activePlan = null;
            return grown > 0;
        }
        if (wouldForm2x2Cable(step.x, step.y, sw.team) && countAdjacentCables(step.x, step.y, sw.team) >= 3) {
            continue;
        }
        if (placeFerroBlock(fRefs.cable, sw.team, step.x, step.y, prevX, prevY)) {
            prevX = step.x;
            prevY = step.y;
            grown++;
        } else {
            sw.activePlan = null;
            return grown > 0;
        }
    }

    // Highway arrived at destination — cap it with Extractor or Frontline Turret!
    if (plan.stepIdx >= plan.path.length) {
        if (plan.capBlock && canPlaceFootprint(plan.capBlock.size || 2, plan.goalX, plan.goalY, sw.team)) {
            placeFerroBlock(plan.capBlock, sw.team, plan.goalX, plan.goalY, prevX, prevY);
        }
        sw.activePlan = null;
    }
    return grown > 0;
}

function macroExpandOneOrgan(sw) {
    var stg = sw.stage;
    var nxCount = sw.nexuses.length;

    var maxPrinters = (stg <= 1) ? 2 : Math.min(4, 1 + stg);
    var maxDroneBays = (stg >= 2) ? (stg >= 4 ? 2 : 1) : 0;
    var maxFoundries = (stg >= 3) ? Math.min(3, stg - 1) : 0;
    var maxTurrets = Math.min(8, 1 + stg * 2);
    var maxTeslas = Math.min(5, 1 + stg);
    var maxIon = (stg >= 3) ? Math.min(3, stg - 1) : 0;
    var maxShields = (stg >= 2) ? Math.min(3, stg - 1) : 0;
    var maxWarpGates = (stg >= 2) ? 2 : 0;
    var maxWalls = Math.min(10, 2 + stg * 2);
    var maxMines = Math.min(10, 2 + stg * 2);
    var maxNexuses = (stg >= 2) ? Math.min(5, stg + 1) : 1;

    // 1. Stage 1+: Modular Printers (spaced neatly in backline industrial zone)
    if (sw.printers.length < maxPrinters && (sw.extractors.length >= 1 || sw.cables.length >= 5)) {
        var pSpot = findSmartOrganSpot(sw, fRefs.printer, "backline", sw.printers, 6);
        if (pSpot && placeFerroBlock(fRefs.printer, sw.team, pSpot.x, pSpot.y, pSpot.px, pSpot.py)) return true;
    }

    // 2. Stage 1+: Perimeter defense (1 Tesla Pylon + 1 Rail Turret in S1; scales with stage)
    if (fRefs.teslaPylon && sw.teslaPylons.length < maxTeslas && (sw.cables.length >= 5 || stg >= 2)) {
        var tpSpot = findSmartOrganSpot(sw, fRefs.teslaPylon, sw.teslaPylons.length === 0 ? "backline" : "frontline", sw.teslaPylons, 7);
        if (tpSpot && placeFerroBlock(fRefs.teslaPylon, sw.team, tpSpot.x, tpSpot.y, tpSpot.px, tpSpot.py)) return true;
    }
    if (sw.turrets.length < maxTurrets && (sw.cables.length >= 7 || stg >= 2)) {
        var tSpot = findSmartOrganSpot(sw, fRefs.railTurret, "frontline", sw.turrets, 7);
        if (tSpot && placeFerroBlock(fRefs.railTurret, sw.team, tSpot.x, tSpot.y, tSpot.px, tSpot.py)) return true;
    }

    // 3. Stage 2+: Nano-Assembler Drone Bay + Hard-Light Shield Projector!
    if (stg >= 2 && fRefs.droneBay && sw.droneBays.length < maxDroneBays) {
        var dbSpot = findSmartOrganSpot(sw, fRefs.droneBay, "backline", sw.droneBays, 8);
        if (dbSpot && placeFerroBlock(fRefs.droneBay, sw.team, dbSpot.x, dbSpot.y, dbSpot.px, dbSpot.py)) return true;
    }
    if (stg >= 2 && fRefs.shieldProjector && sw.shieldProjectors.length < maxShields) {
        var shZone = (sw.shieldProjectors.length === 0) ? "backline" : "frontline";
        var shSpot = findSmartOrganSpot(sw, fRefs.shieldProjector, shZone, sw.shieldProjectors, 14);
        if (shSpot && placeFerroBlock(fRefs.shieldProjector, sw.team, shSpot.x, shSpot.y, shSpot.px, shSpot.py)) return true;
    }

    // 4. Stage 3+: Heavy Assembly Foundry!
    if (stg >= 3 && sw.foundries.length < maxFoundries) {
        var fSpot = findSmartOrganSpot(sw, fRefs.foundry, "backline", sw.foundries, 7);
        if (fSpot && placeFerroBlock(fRefs.foundry, sw.team, fSpot.x, fSpot.y, fSpot.px, fSpot.py)) return true;
    }

    // 5. Stage 2+: Outpost Ferro-Nexus Expansion (grid-linked or Remote Outpost Drop across distinct sectors!)
    if (stg >= 2 && sw.nexuses.length < maxNexuses && sw.remoteExpandCd <= 0) {
        var hub0 = sw.nexuses[0];
        if (hub0 && hub0.tile) {
            var nSpot = null;
            if (Math.random() < 0.55 || sw.cables.length < 20) {
                var rDrop = findRemoteOutpostSpot(sw, hub0.tile.x, hub0.tile.y);
                if (rDrop) nSpot = { x: rDrop.x, y: rDrop.y, px: hub0.tile.x, py: hub0.tile.y };
            }
            if (!nSpot && sw.cables.length >= 16) {
                nSpot = findSmartOrganSpot(sw, fRefs.nexus, "frontline", sw.nexuses, 20);
            }
            if (nSpot && placeFerroBlock(fRefs.nexus, sw.team, nSpot.x, nSpot.y, nSpot.px, nSpot.py)) {
                if (sw.salvage >= 50) sw.salvage -= 50;
                sw.remoteExpandCd = (stg >= 3) ? 24.0 : 30.0;
                showFerroAlert("[#5ce1ff]Ferro-Swarm deployed an Outpost Nexus at (" + nSpot.x + ", " + nSpot.y + ")![]");
                return true;
            }
        }
    }

    // 6. Stage 2+: Quantum Phase-Warp Gates, Stage 3+ Orbital Ion Cannons
    if (stg >= 2 && fRefs.warpGate && sw.warpGates.length < maxWarpGates && sw.cables.length >= 16) {
        var wgZone = (sw.warpGates.length === 0) ? "backline" : "frontline";
        var wgSpot = findSmartOrganSpot(sw, fRefs.warpGate, wgZone, sw.warpGates, 15);
        if (wgSpot && placeFerroBlock(fRefs.warpGate, sw.team, wgSpot.x, wgSpot.y, wgSpot.px, wgSpot.py)) {
            if (sw.warpGates.length >= 1) {
                showFerroAlert("[#5ce1ff]Ferro-Swarm linked a Quantum Phase-Warp Gate at (" + wgSpot.x + ", " + wgSpot.y + ")![]");
            }
            return true;
        }
    }
    if (stg >= 3 && fRefs.ionCannon && sw.ionCannons.length < maxIon) {
        var icSpot = findSmartOrganSpot(sw, fRefs.ionCannon, "frontline", sw.ionCannons, 10);
        if (icSpot && placeFerroBlock(fRefs.ionCannon, sw.team, icSpot.x, icSpot.y, icSpot.px, icSpot.py)) return true;
    }

    // 7. Stage 4: Singularity Titan Bay (1 per Swarm)
    if (stg >= 4 && sw.singularityBays.length < 1 && fRefs.singularityBay) {
        var sSpot = findSmartOrganSpot(sw, fRefs.singularityBay, "backline", sw.singularityBays, 10);
        if (sSpot && placeFerroBlock(fRefs.singularityBay, sw.team, sSpot.x, sSpot.y, sSpot.px, sSpot.py)) {
            showFerroAlert("[#ffaa3b]Ferro-Swarm constructed a Singularity Titan Bay at (" + sSpot.x + ", " + sSpot.y + ")![]");
            return true;
        }
    }

    // 8. Frontline Armored Ferro-Walls & Arc Stasis EMP Mines
    if (sw.walls.length < maxWalls && sw.cables.length >= 8) {
        var wSpot = findSmartOrganSpot(sw, fRefs.wall, "frontline", sw.walls, 4);
        if (wSpot && placeFerroBlock(fRefs.wall, sw.team, wSpot.x, wSpot.y, wSpot.px, wSpot.py)) return true;
    }
    if (fRefs.empMine && sw.empMines.length < maxMines && sw.cables.length >= 8) {
        var mSpot = findSmartOrganSpot(sw, fRefs.empMine, "frontline", sw.empMines, 4);
        if (mSpot && placeFerroBlock(fRefs.empMine, sw.team, mSpot.x, mSpot.y, mSpot.px, mSpot.py)) return true;
    }
    return false;
}

function macroExpandOrgans(sw) {
    if (!sw || sw.nexuses.length === 0) return;
    macroExpandOneOrgan(sw);
}

// =============================================================================
// LIVE ORE-DATA PACKET LOGISTICS & VISIBLE FABRICATION PROGRESS
// =============================================================================
function dispatchOrePacket(sw, srcBuild, dstBuild, isAmber) {
    if (!srcBuild || !dstBuild || !srcBuild.tile || !dstBuild.tile) return;
    if (dataPackets.length >= 42) return;
    var path = [];
    var cur = { x: srcBuild.tile.x, y: srcBuild.tile.y };
    path.push(cur);
    var guard = 0;
    while (guard < 16) {
        var p = sw.parentByKey[tileKey(cur.x, cur.y)];
        if (!p) break;
        path.push(p);
        cur = p;
        guard++;
    }
    var dstPt = { x: dstBuild.tile.x, y: dstBuild.tile.y };
    if (path.length < 2 || path[path.length - 1].x !== dstPt.x || path[path.length - 1].y !== dstPt.y) {
        path.push(dstPt);
    }
    dataPackets.push({
        path: path,
        idx: 0,
        frac: 0,
        speed: 4.8 + sw.stage * 0.6,
        teamId: String(sw.team.id),
        isAmber: !!isAmber,
        targetId: String(dstBuild.id)
    });
}

function updateDataPackets(dtSec) {
    for (var i = dataPackets.length - 1; i >= 0; i--) {
        var pk = dataPackets[i];
        pk.frac += dtSec * pk.speed;
        while (pk.frac >= 1.0 && pk.idx < pk.path.length - 1) {
            pk.frac -= 1.0;
            pk.idx++;
        }
        if (pk.idx >= pk.path.length - 1) {
            if (pk.targetId && typeof fabProgById[pk.targetId] === "number") {
                fabProgById[pk.targetId] = Math.min(1.0, fabProgById[pk.targetId] + 0.14);
            }
            dataPackets.splice(i, 1);
        }
    }
}

function countUnitSafe(team, ut) {
    if (!team || !ut) return 0;
    try { return team.data().countType(ut); } catch (e) { return 0; }
}

function countTotalFerroUnits(team) {
    return countUnitSafe(team, fRefs.mite) + countUnitSafe(team, fRefs.drone) +
        countUnitSafe(team, fRefs.strider) + countUnitSafe(team, fRefs.harvester) +
        countUnitSafe(team, fRefs.reaper) + countUnitSafe(team, fRefs.prism) +
        countUnitSafe(team, fRefs.aegis) + countUnitSafe(team, fRefs.overseer) +
        countUnitSafe(team, fRefs.colossus);
}

function hasNearbyTeslaRelay(sw, b) {
    if (!sw || !b || !sw.teslaPylons || sw.teslaPylons.length === 0) return false;
    var r2 = 128 * 128; // 16 tiles wireless relay boost radius
    for (var i = 0; i < sw.teslaPylons.length; i++) {
        var tp = sw.teslaPylons[i];
        if (!tp || tp.dead) continue;
        var dx = tp.x - b.x;
        var dy = tp.y - b.y;
        if (dx * dx + dy * dy <= r2) return true;
    }
    return false;
}

function updateNexusDefensesAndSterilize(sw) {
    var team = sw.team;
    var stg = sw.stage;
    var arcDmg = 36 + stg * 12;
    var hasOver = (sw.overclockTime > 0);
    var canArc = (sw.nexusArcCd <= 0);
    if (canArc) sw.nexusArcCd = 2.0;

    for (var ni = 0; ni < sw.nexuses.length; ni++) {
        var nb = sw.nexuses[ni];
        if (!nb || nb.dead) continue;

        // 1. Anti-Creep EMP Sterilization around every Ferro-Nexus so biological creep can't smother Ferro territory!
        try {
            if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
                creepMod.scrubCreepRadius(nb.x, nb.y, 120, team, false);
            }
        } catch (eCr) {}

        // 2. Built-in Nano-Repair Pulse: heals self gently + repairs up to 2 damaged Ferro buildings within 112px!
        if (nb.health < nb.maxHealth) nb.heal(hasOver ? 26 : 16);
        var repaired = 0;
        var repPools = [sw.shieldProjectors, sw.turrets, sw.teslaPylons, sw.ionCannons, sw.printers, sw.foundries, sw.walls];
        for (var p = 0; p < repPools.length && repaired < 2; p++) {
            var arr = repPools[p];
            for (var j = 0; j < arr.length && repaired < 2; j++) {
                var tb = arr[j];
                if (!tb || tb.dead || tb.health >= tb.maxHealth) continue;
                var dxR = tb.x - nb.x;
                var dyR = tb.y - nb.y;
                if (dxR * dxR + dyR * dyR <= 112 * 112) {
                    tb.heal(hasOver ? 42 : 26);
                    repaired++;
                }
            }
        }

        // 3. Point-Defense Arc + EMP Shock against up to 2 hostiles invading within 144px (every 2s)!
        if (canArc && typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
            var zapped = 0;
            Units.nearbyEnemies(team, nb.x - 144, nb.y - 144, 288, 288, cons(function(eu) {
                if (zapped >= 2 || !eu || eu.dead) return;
                try {
                    eu.damage(arcDmg);
                    if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 150);
                    if (siphonBeams.length < 22) {
                        siphonBeams.push({ x1: nb.x, y1: nb.y, x2: eu.x, y2: eu.y, alpha: 0.9, repair: false });
                    }
                    zapped++;
                } catch (eZap) {}
            }));
            if (zapped > 0 && empRings.length < 16) {
                empRings.push({ x: nb.x, y: nb.y, radius: 14, maxRadius: 140, alpha: 0.95, amber: hasOver });
            }

            // 4. Home Defense Phase-Recall Scramble: if Nexus is under direct assault (< 88% HP),
            //    phase-recall up to 6 Ferro combat units straight home & fire an emergency EMP shockwave!
            if (zapped > 0 && nb.health < nb.maxHealth * 0.88 && sw.defenseRecallCd <= 0 && Groups && Groups.unit) {
                var recalled = 0;
                var rxN = nb.x;
                var ryN = nb.y;
                Groups.unit.each(cons(function(u) {
                    if (recalled >= 6 || !u || u.dead || u.team !== team) return;
                    if (!isFerroUnitType(u.type) || u.type === fRefs.drone || u.type === fRefs.colossus) return;
                    var dux = u.x - rxN;
                    var duy = u.y - ryN;
                    if (dux * dux + duy * duy < 180 * 180) return; // already defending nearby
                    var rAng = recalled * 1.05 + Math.random() * 0.4;
                    var ox = u.x;
                    var oy = u.y;
                    try {
                        u.set(rxN + Math.cos(rAng) * 32, ryN + Math.sin(rAng) * 32);
                        if (warpFlashes.length < 10) {
                            warpFlashes.push({ x1: ox, y1: oy, x2: u.x, y2: u.y, alpha: 1.0 });
                        }
                        recalled++;
                    } catch (eRec) {}
                }));
                if (recalled > 0) {
                    sw.defenseRecallCd = 10.0;
                    sw.warpsCount = (sw.warpsCount || 0) + recalled;
                    Units.nearbyEnemies(team, rxN - 175, ryN - 175, 350, 350, cons(function(eu2) {
                        if (!eu2 || eu2.dead) return;
                        eu2.damage(65 + stg * 15);
                        if (fRefs.shocked && eu2.apply) eu2.apply(fRefs.shocked, 200);
                    }));
                }
            }
        }
    }

    // Tesla Pylons also actively sterilize Neoplasm Creep within 88px!
    if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
        for (var ti = 0; ti < sw.teslaPylons.length; ti++) {
            var tp = sw.teslaPylons[ti];
            if (tp && !tp.dead) {
                try { creepMod.scrubCreepRadius(tp.x, tp.y, 88, team, false); } catch (eTc) {}
            }
        }
    }

    // During System Overclock Surge, buff friendly Ferro combat units with Overclock status!
    if (hasOver && fRefs.overclock && Groups && Groups.unit) {
        Groups.unit.each(cons(function(u) {
            if (!u || u.dead || u.team !== team || !isFerroUnitType(u.type)) return;
            if (u.apply) u.apply(fRefs.overclock, 120);
        }));
    }
}

function updateFabricationForSwarm(sw, dtSec) {
    if (!sw || sw.nexuses.length === 0) return;
    var team = sw.team;
    var stg = sw.stage;
    var nxCount = sw.nexuses.length;

    updateNexusDefensesAndSterilize(sw);

    // Extractors periodically inject animated Ore-Data Packets into the Nano-Cable grid!
    if (sw.extractors.length > 0 && Math.random() < 0.68) {
        var ex = sw.extractors[Math.floor(Math.random() * sw.extractors.length)];
        var targets = [];
        for (var a = 0; a < sw.singularityBays.length; a++) targets.push(sw.singularityBays[a]);
        for (var b = 0; b < sw.foundries.length; b++) targets.push(sw.foundries[b]);
        for (var c = 0; c < sw.printers.length; c++) targets.push(sw.printers[c]);
        for (var d = 0; d < sw.droneBays.length; d++) targets.push(sw.droneBays[d]);
        if (targets.length > 0) {
            var dst = targets[Math.floor(Math.random() * targets.length)];
            dispatchOrePacket(sw, ex, dst, dst.block !== fRefs.printer && dst.block !== fRefs.droneBay);
        }
    }

    var ecoBonus = (1.0 + Math.min(0.55, sw.extractors.length * 0.10 + (nxCount - 1) * 0.08))
        * (sw.overclockTime > 0 ? 1.35 : 1.0);
    var totalCap = 14 + stg * 8 + nxCount * 3;
    var curTotal = countTotalFerroUnits(team);

    // Salvage Reinvestment: spend 100 Salvage (15s cooldown, respects army cap!) to deploy a 2-unit strike pair!
    if (stg >= 2 && sw.salvage >= 100 && sw.salvageDropCd <= 0 && curTotal + 2 <= totalCap) {
        var dropNode = (sw.warpGates.length > 0) ? sw.warpGates[sw.warpGates.length - 1] : sw.nexuses[nxCount - 1];
        if (dropNode && !dropNode.dead) {
            var dropU1 = (stg >= 3 && fRefs.reaper) ? fRefs.reaper : fRefs.strider;
            var dropU2 = (stg >= 4 && fRefs.aegis) ? fRefs.aegis : ((stg >= 3 && fRefs.prism) ? fRefs.prism : fRefs.harvester);
            if (dropU1 && dropU2) {
                sw.salvage -= 100;
                sw.salvageDropCd = 15.0;
                try {
                    dropU1.spawn(team, dropNode.x + 12, dropNode.y);
                    dropU2.spawn(team, dropNode.x - 12, dropNode.y);
                    curTotal += 2;
                    if (empRings.length < 16) {
                        empRings.push({ x: dropNode.x, y: dropNode.y, radius: 10, maxRadius: 68, alpha: 1.0, amber: true });
                    }
                } catch (eDrop) {}
            }
        }
    }

    // Track T5 Boss count & 120s respawn cooldown (supports 2 Colossi only at Stage 4 with 4+ Nexuses)
    var bossMax = (stg >= 4) ? (nxCount >= 4 ? 2 : 1) : 0;
    var bossCount = countUnitSafe(team, fRefs.colossus);
    if (sw.prevBossAlive && bossCount === 0) sw.bossCd = 120;
    sw.prevBossAlive = bossCount > 0;

    // Stage 4: Singularity Titan Bay assembly
    if (stg >= 4 && sw.singularityBays.length > 0 && bossCount < bossMax && sw.bossCd <= 0 && fRefs.colossus) {
        var bay = sw.singularityBays[0];
        if (bay && !bay.dead) {
            var bid = String(bay.id);
            var bayMult = ecoBonus * (hasNearbyTeslaRelay(sw, bay) ? 1.25 : 1.0);
            fabProgById[bid] = (fabProgById[bid] || 0) + (dtSec / 24.0) * bayMult;
            if (fabProgById[bid] >= 1.0) {
                fabProgById[bid] = 0;
                try {
                    fRefs.colossus.spawn(team, bay.x, bay.y);
                    bossCount++;
                    audioMod.playBossRoar(bay.x, bay.y);
                    showFerroAlert("[#ffaa3b]SINGULARITY TITAN DEPLOYED: Ferro-Colossus online![]");
                    empRings.push({ x: bay.x, y: bay.y, radius: 14, maxRadius: 140, alpha: 1.0, amber: true });
                } catch (eBoss) {}
            }
        }
    }

    // Stage 3+: Heavy Assembly Foundries (Reaper, Prism, Aegis, Stage 4 Overseer Carrier!)
    if (stg >= 3 && sw.foundries.length > 0 && curTotal < totalCap) {
        var reapCap = Math.min(6, 2 + stg);
        var prismCap = Math.min(4, 1 + Math.floor(stg / 2) + Math.floor(nxCount / 2));
        var aegisCap = Math.min(4, (stg - 1) + Math.floor(nxCount / 2));
        var overCap = (stg >= 4) ? Math.min(2, 1 + Math.floor(nxCount / 3)) : 0;
        for (var fi = 0; fi < sw.foundries.length; fi++) {
            var fb = sw.foundries[fi];
            if (!fb || fb.dead) continue;
            var fid = String(fb.id);
            var fMult = ecoBonus * (hasNearbyTeslaRelay(sw, fb) ? 1.25 : 1.0);
            fabProgById[fid] = (fabProgById[fid] || 0) + (dtSec / 13.5) * fMult;
            if (fabProgById[fid] >= 1.0) {
                fabProgById[fid] = 0;
                if (curTotal >= totalCap) continue;
                var roll = Math.random();
                if (stg >= 4 && fRefs.overseer && countUnitSafe(team, fRefs.overseer) < overCap && roll < 0.24) {
                    try { fRefs.overseer.spawn(team, fb.x, fb.y); curTotal++; } catch (eO) {}
                    empRings.push({ x: fb.x, y: fb.y, radius: 10, maxRadius: 56, alpha: 0.95, amber: true });
                } else if (fRefs.aegis && countUnitSafe(team, fRefs.aegis) < aegisCap && roll < 0.52) {
                    try { fRefs.aegis.spawn(team, fb.x, fb.y); curTotal++; } catch (eA) {}
                    empRings.push({ x: fb.x, y: fb.y, radius: 8, maxRadius: 46, alpha: 0.9, amber: false });
                } else if (fRefs.prism && countUnitSafe(team, fRefs.prism) < prismCap && roll < 0.78) {
                    try { fRefs.prism.spawn(team, fb.x, fb.y); curTotal++; } catch (ePr) {}
                    empRings.push({ x: fb.x, y: fb.y, radius: 8, maxRadius: 44, alpha: 0.9, amber: false });
                } else if (fRefs.reaper && countUnitSafe(team, fRefs.reaper) < reapCap) {
                    try { fRefs.reaper.spawn(team, fb.x, fb.y); curTotal++; } catch (eR) {}
                    empRings.push({ x: fb.x, y: fb.y, radius: 8, maxRadius: 42, alpha: 0.9, amber: true });
                }
            }
        }
    }

    // Stage 2+: Nano-Assembler Drone Bays (T1 Ferro-Drone salvage & battlefield welding fleet)
    if (stg >= 2 && sw.droneBays.length > 0 && fRefs.drone && curTotal < totalCap) {
        var droneCap = Math.min(5, 1 + stg);
        for (var di = 0; di < sw.droneBays.length; di++) {
            var db = sw.droneBays[di];
            if (!db || db.dead) continue;
            var did = String(db.id);
            var dMult = ecoBonus * (hasNearbyTeslaRelay(sw, db) ? 1.25 : 1.0);
            fabProgById[did] = (fabProgById[did] || 0) + (dtSec / 11.0) * dMult;
            if (fabProgById[did] >= 1.0) {
                fabProgById[did] = 0;
                if (countUnitSafe(team, fRefs.drone) < droneCap && curTotal < totalCap) {
                    try { fRefs.drone.spawn(team, db.x, db.y); curTotal++; } catch (eDr) {}
                    empRings.push({ x: db.x, y: db.y, radius: 6, maxRadius: 30, alpha: 0.85, amber: false });
                }
            }
        }
    }

    // Stage 1+: Modular Printers (Mite; Stage 2+ Strider & Harvester Deconstructor)
    var miteCap = Math.min(14, 5 + stg * 2 + nxCount);
    var striderCap = (stg >= 2) ? Math.min(9, 2 + stg + nxCount) : 0;
    var harvCap = (stg >= 2) ? Math.min(6, 1 + stg + Math.floor(nxCount / 2)) : 0;
    for (var pi = 0; pi < sw.printers.length; pi++) {
        var pb = sw.printers[pi];
        if (!pb || pb.dead) continue;
        var pid = String(pb.id);
        var pMult = ecoBonus * (hasNearbyTeslaRelay(sw, pb) ? 1.25 : 1.0);
        fabProgById[pid] = (fabProgById[pid] || 0) + (dtSec / 8.5) * pMult;
        if (fabProgById[pid] >= 1.0) {
            fabProgById[pid] = 0;
            if (curTotal >= totalCap) continue;
            var pRoll = Math.random();
            if (stg >= 2 && fRefs.harvester && countUnitSafe(team, fRefs.harvester) < harvCap && pRoll < 0.36) {
                try { fRefs.harvester.spawn(team, pb.x, pb.y); curTotal++; } catch (eH) {}
                empRings.push({ x: pb.x, y: pb.y, radius: 6, maxRadius: 34, alpha: 0.85, amber: true });
            } else if (stg >= 2 && fRefs.strider && countUnitSafe(team, fRefs.strider) < striderCap && pRoll < 0.72) {
                try { fRefs.strider.spawn(team, pb.x, pb.y); curTotal++; } catch (eSt) {}
                empRings.push({ x: pb.x, y: pb.y, radius: 6, maxRadius: 34, alpha: 0.85, amber: true });
            } else if (fRefs.mite && countUnitSafe(team, fRefs.mite) < miteCap) {
                try { fRefs.mite.spawn(team, pb.x, pb.y); curTotal++; } catch (eM) {}
                empRings.push({ x: pb.x, y: pb.y, radius: 6, maxRadius: 30, alpha: 0.85, amber: false });
            }
        }
    }
}

// =============================================================================
// UNIQUE SIGNATURE FERRO MECHANICS:
// 1. Hard-Light Shield Projector Domes (zero-churn bullet interception)
// 2. Quantum Phase-Warp Gate Squad Teleportation
// 3. Proximity Arc Stasis EMP Mines
// 4. Autonomous Ferro-Drone Salvage Tractoring & Active Structural Welding
// =============================================================================
function getFerroShieldCons() {
    if (cachedFerroShieldCons) return cachedFerroShieldCons;
    cachedFerroShieldCons = cons(function(bul) {
        var st2 = curShSt;
        if (!bul || !bul.type || !st2 || st2.brokenTimer > 0 || st2.hp <= 0) return;
        if (bul.team === curShTeam) return;
        if (bul.type.absorbable === false) return;
        var dx = bul.x - curShX;
        var dy = bul.y - curShY;
        if (dx * dx + dy * dy > curShR2) return;

        var dmg = (typeof bul.damage === "number" && bul.damage > 0) ? bul.damage : 15;
        if (bul.type.splashDamage && bul.type.splashDamage > 0) dmg += bul.type.splashDamage * 0.35;
        try {
            if (typeof bul.absorb === "function") bul.absorb();
            else bul.remove();
        } catch (eAbs) { return; }

        st2.hp -= dmg;
        st2.hitAlpha = 1.0;
        if (st2.hp <= 0) {
            st2.hp = 0;
            st2.brokenTimer = FERRO_SHIELD_CD;
            if (empRings.length < 16) {
                empRings.push({ x: curShX, y: curShY, radius: 16, maxRadius: FERRO_SHIELD_RADIUS, alpha: 0.95, amber: false });
            }
        }
    });
    return cachedFerroShieldCons;
}

function updateHardLightShields(dtSec) {
    var seen = {};
    activeShields.length = 0;

    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        var projs = sw.shieldProjectors;
        if (!projs || projs.length === 0) continue;
        var maxHp = (sw.stage >= 4) ? 2250 : 1550;
        var regen = ((sw.stage >= 4) ? 46 : 32) * (sw.overclockTime > 0 ? 1.5 : 1.0);

        for (var i = 0; i < projs.length; i++) {
            var pb = projs[i];
            if (!pb || pb.dead) continue;
            var bid = String(pb.id);
            seen[bid] = true;
            var st = shieldStates[bid];
            if (!st) {
                st = { hp: maxHp * 0.75, maxHp: maxHp, brokenTimer: 0, hitAlpha: 0, x: pb.x, y: pb.y, team: pb.team, stage: sw.stage };
                shieldStates[bid] = st;
            } else {
                st.maxHp = maxHp;
                st.stage = sw.stage;
                st.x = pb.x;
                st.y = pb.y;
                st.team = pb.team;
            }
            if (st.hitAlpha > 0) st.hitAlpha = Math.max(0, st.hitAlpha - dtSec * 3.0);
            if (st.brokenTimer > 0) {
                st.brokenTimer -= dtSec;
                if (st.brokenTimer <= 0) {
                    st.brokenTimer = 0;
                    st.hp = st.maxHp * 0.55;
                }
            } else {
                if (st.hp < st.maxHp) st.hp = Math.min(st.maxHp, st.hp + regen * dtSec);
                activeShields.push(st);
            }
        }
    }
    for (var k in shieldStates) {
        if (!Object.prototype.hasOwnProperty.call(shieldStates, k)) continue;
        if (!seen[k]) delete shieldStates[k];
    }

    if ((Vars.net && Vars.net.client()) || activeShields.length === 0) return;
    shieldTickAccum += dtSec;
    if (shieldTickAccum < 0.06) return;
    shieldTickAccum = 0;

    if (!Groups || !Groups.bullet || typeof Groups.bullet.intersect !== "function") return;
    var bCons = getFerroShieldCons();
    for (var ai = 0; ai < activeShields.length; ai++) {
        var as = activeShields[ai];
        curShSt = as;
        curShX = as.x;
        curShY = as.y;
        curShTeam = as.team;
        try {
            Groups.bullet.intersect(as.x - FERRO_SHIELD_RADIUS, as.y - FERRO_SHIELD_RADIUS, FERRO_SHIELD_RADIUS * 2, FERRO_SHIELD_RADIUS * 2, bCons);
        } catch (eInt) {}
    }
    curShSt = null;
    curShTeam = null;
}

function updateWarpGates(dtSec) {
    if (!Groups || !Groups.unit) return;
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || sw.warpGates.length === 0) continue;

        // Pick source gate (closest to home Nexus) and destination (2nd Warp Gate or farthest Outpost Nexus)
        var srcGate = sw.warpGates[0];
        var dstNode = (sw.warpGates.length >= 2) ? sw.warpGates[sw.warpGates.length - 1]
            : (sw.nexuses.length >= 2 ? sw.nexuses[sw.nexuses.length - 1] : null);
        if (!srcGate || srcGate.dead || !dstNode || dstNode.dead || srcGate === dstNode) continue;

        var dxG = dstNode.x - srcGate.x;
        var dyG = dstNode.y - srcGate.y;
        if (dxG * dxG + dyG * dyG < 96 * 96) continue;

        warpChargeByTeam[tid] = (warpChargeByTeam[tid] || 0) + dtSec / 12.0;
        if (warpChargeByTeam[tid] < 1.0) continue;

        // Teleport up to 5 Ferro combat units near the home gate straight to the forward exit!
        var warped = 0;
        var team = sw.team;
        var r2 = 180 * 180;
        Groups.unit.each(cons(function(u) {
            if (warped >= 5 || !u || u.dead || u.team !== team) return;
            if (!isFerroUnitType(u.type) || u.type === fRefs.drone) return;
            var ux = u.x - srcGate.x;
            var uy = u.y - srcGate.y;
            if (ux * ux + uy * uy > r2) return;
            var ang = (warped * 1.25) + Math.random() * 0.5;
            var nx = dstNode.x + Math.cos(ang) * 24;
            var ny = dstNode.y + Math.sin(ang) * 24;
            try {
                u.set(nx, ny);
                warped++;
            } catch (eSet) {}
        }));

        if (warped > 0) {
            warpChargeByTeam[tid] = 0;
            sw.warpsCount = (sw.warpsCount || 0) + warped;
            if (warpFlashes.length < 10) {
                warpFlashes.push({ x1: srcGate.x, y1: srcGate.y, x2: dstNode.x, y2: dstNode.y, alpha: 1.0 });
            }
            if (empRings.length < 16) {
                empRings.push({ x: dstNode.x, y: dstNode.y, radius: 10, maxRadius: 72, alpha: 1.0, amber: false });
            }
        } else {
            warpChargeByTeam[tid] = 0.85; // Hold ready until units arrive near gate
        }
    }
}

var cachedAliveBoolf = null;
function getAliveUnitBoolf() {
    if (!cachedAliveBoolf) {
        cachedAliveBoolf = boolf(function(u) { return u && !u.dead; });
    }
    return cachedAliveBoolf;
}

function updateEmpMines() {
    if (typeof Units === "undefined" || typeof Units.closestEnemy !== "function") return;
    var aliveFn = getAliveUnitBoolf();
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || sw.empMines.length === 0) continue;
        for (var i = sw.empMines.length - 1; i >= 0; i--) {
            var mb = sw.empMines[i];
            if (!mb || mb.dead) continue;
            var foe = Units.closestEnemy(sw.team, mb.x, mb.y, 48, aliveFn);
            if (!foe) continue;
            // Detonate in an 80px cyan EMP burst & scrub biological creep!
            var mx = mb.x;
            var my = mb.y;
            var mTeam = sw.team;
            try {
                Units.nearbyEnemies(mTeam, mx - 80, my - 80, 160, 160, cons(function(eu) {
                    if (!eu || eu.dead) return;
                    eu.damage(115);
                    if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 240);
                }));
                if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
                    creepMod.scrubCreepRadius(mx, my, 96, mTeam, false);
                }
                if (empRings.length < 16) {
                    empRings.push({ x: mx, y: my, radius: 8, maxRadius: 82, alpha: 1.0, amber: false });
                }
                mb.kill();
            } catch (eDet) {}
        }
    }
}

function updateFerroDrones() {
    if (!fRefs.drone || !Groups || !Groups.unit) return;
    Groups.unit.each(cons(function(u) {
        if (!u || u.dead || u.type !== fRefs.drone || !u.team) return;
        var sw = teamSwarms[String(u.team.id)];
        if (!sw || sw.nexuses.length === 0) return;

        // 1. Harvest nearest Salvage Node within 200px of the flying Ferro-Drone!
        for (var si = salvageNodes.length - 1; si >= 0; si--) {
            var sn = salvageNodes[si];
            var dx = sn.x - u.x;
            var dy = sn.y - u.y;
            if (dx * dx + dy * dy <= 200 * 200) {
                sw.salvage = Math.min(600, (sw.salvage || 0) + sn.value);
                addOverclockCharge(u.team, sn.value * 0.9);
                if (siphonBeams.length < 22) {
                    siphonBeams.push({ x1: sn.x, y1: sn.y, x2: u.x, y2: u.y, alpha: 1.0, repair: false });
                }
                salvageNodes.splice(si, 1);
                return;
            }
        }

        // 2. Actively weld nearest damaged Ferro structure within 155px!
        var pools = [sw.nexuses, sw.shieldProjectors, sw.singularityBays, sw.foundries, sw.turrets, sw.teslaPylons, sw.ionCannons, sw.printers, sw.walls];
        for (var p = 0; p < pools.length; p++) {
            var arr = pools[p];
            for (var j = 0; j < arr.length; j++) {
                var tb = arr[j];
                if (!tb || tb.dead || tb.health >= tb.maxHealth) continue;
                var bx = tb.x - u.x;
                var by = tb.y - u.y;
                if (bx * bx + by * by <= 155 * 155) {
                    tb.heal(Math.min(100, tb.maxHealth * 0.09));
                    if (siphonBeams.length < 22) {
                        siphonBeams.push({ x1: u.x, y1: u.y, x2: tb.x, y2: tb.y, alpha: 0.95, repair: true });
                    }
                    return;
                }
            }
        }

        // 3. Actively weld nearest damaged friendly Ferro combat unit within 155px!
        var weldedUnit = false;
        if (typeof Units !== "undefined" && typeof Units.nearby === "function") {
            Units.nearby(u.team, u.x - 155, u.y - 155, 310, 310, cons(function(ally) {
                if (weldedUnit || !ally || ally === u || ally.dead) return;
                if (ally.health >= ally.maxHealth) return;
                ally.heal(Math.min(115, ally.maxHealth * 0.09));
                if (siphonBeams.length < 22) {
                    siphonBeams.push({ x1: u.x, y1: u.y, x2: ally.x, y2: ally.y, alpha: 0.95, repair: true });
                }
                weldedUnit = true;
            }));
        }
    }));
}

function updateSalvage(dtSec) {
    for (var i = salvageNodes.length - 1; i >= 0; i--) {
        var sn = salvageNodes[i];
        sn.life -= dtSec;
        if (sn.life <= 0) {
            salvageNodes.splice(i, 1);
            continue;
        }
        var harvested = false;
        for (var tid in teamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
            var sw = teamSwarms[tid];
            if (!sw || sw.nexuses.length === 0) continue;
            for (var n = 0; n < sw.nexuses.length; n++) {
                var nb = sw.nexuses[n];
                if (!nb || nb.dead) continue;
                var dx = nb.x - sn.x;
                var dy = nb.y - sn.y;
                if (dx * dx + dy * dy <= 280 * 280) {
                    sw.salvage = Math.min(600, (sw.salvage || 0) + sn.value);
                    addOverclockCharge(sw.team, sn.value * 0.9);
                    if (siphonBeams.length < 22) {
                        siphonBeams.push({ x1: sn.x, y1: sn.y, x2: nb.x, y2: nb.y, alpha: 1.0, repair: false });
                    }
                    salvageNodes.splice(i, 1);
                    harvested = true;
                    break;
                }
            }
            if (harvested) break;
        }
    }
}

// =============================================================================
// MAIN LIFECYCLE & 60 FPS CAMERA-CULLED ANIMATION RENDERER
// =============================================================================
function initFerro() {
    ensureRefs();
    bindEvents();
}

function updateFerro() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dt = Time.delta / 60.0;
    if (dt <= 0) return;

    // Visual animation timers run smoothly at 60 FPS
    for (var bi = siphonBeams.length - 1; bi >= 0; bi--) {
        siphonBeams[bi].alpha -= dt * 2.2;
        if (siphonBeams[bi].alpha <= 0) siphonBeams.splice(bi, 1);
    }
    for (var ri = empRings.length - 1; ri >= 0; ri--) {
        var er = empRings[ri];
        er.radius += dt * 185;
        er.alpha -= dt * 1.45;
        if (er.alpha <= 0 || er.radius >= er.maxRadius) empRings.splice(ri, 1);
    }
    for (var wi = warpFlashes.length - 1; wi >= 0; wi--) {
        warpFlashes[wi].alpha -= dt * 1.9;
        if (warpFlashes[wi].alpha <= 0) warpFlashes.splice(wi, 1);
    }
    for (var ai = buildAnims.length - 1; ai >= 0; ai--) {
        var ba = buildAnims[ai];
        ba.prog += dt / ba.dur;
        if (ba.prog >= 1.0) buildAnims.splice(ai, 1);
    }
    if (dataPackets.length > 0) updateDataPackets(dt);

    // Hard-Light Shield Projector Domes animate smoothly on both host & client
    // (bullet interception inside updateHardLightShields skips clients automatically)
    updateHardLightShields(dt);

    if (Vars.net && Vars.net.client()) return;

    ensureRefs();
    if (!hooksBound) bindEvents();

    scanAccum += dt;
    stepAccum += dt;
    planAccum += dt;
    fabAccum += dt;
    salvageAccum += dt;
    mineTickAccum += dt;
    warpTickAccum += dt;
    droneTickAccum += dt;

    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var swT = teamSwarms[tid];
        swT.elapsed = (swT.elapsed || 0) + dt;
        if (swT.bossCd > 0) swT.bossCd = Math.max(0, swT.bossCd - dt);
        if (swT.overclockTime > 0) swT.overclockTime = Math.max(0, swT.overclockTime - dt);
        if (swT.remoteExpandCd > 0) swT.remoteExpandCd = Math.max(0, swT.remoteExpandCd - dt);
        if (swT.salvageDropCd > 0) swT.salvageDropCd = Math.max(0, swT.salvageDropCd - dt);
        if (swT.nexusArcCd > 0) swT.nexusArcCd = Math.max(0, swT.nexusArcCd - dt);
        if (swT.defenseRecallCd > 0) swT.defenseRecallCd = Math.max(0, swT.defenseRecallCd - dt);
        if (swT.failSafeCd > 0) swT.failSafeCd = Math.max(0, swT.failSafeCd - dt);
    }

    if (scanAccum >= 1.5) {
        scanAccum = 0;
        scanSwarms();
        // Gently decay danger cells so detours heal over time
        for (var dk in dangerCells) {
            if (!Object.prototype.hasOwnProperty.call(dangerCells, dk)) continue;
            dangerCells[dk] *= 0.90;
            if (dangerCells[dk] < 0.2) delete dangerCells[dk];
        }
    }

    // Crisp step-by-step A* Nano-Cable highway advancement (1.15s cadence)
    if (stepAccum >= 1.15) {
        stepAccum = 0;
        for (var tidS in teamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(teamSwarms, tidS)) continue;
            advanceActiveHighway(teamSwarms[tidS]);
        }
    }

    // Macro A* planning + organ construction (3.5s cadence)
    if (planAccum >= 3.5) {
        planAccum = 0;
        for (var tidP in teamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(teamSwarms, tidP)) continue;
            var swP = teamSwarms[tidP];
            if (!swP.activePlan) planNextHighway(swP);
            macroExpandOrgans(swP);
        }
    }

    // Live fabrication progress + ore-packet injection (1.0s cadence)
    if (fabAccum >= 1.0) {
        var fDt = fabAccum;
        fabAccum = 0;
        for (var tidF in teamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(teamSwarms, tidF)) continue;
            updateFabricationForSwarm(teamSwarms[tidF], fDt);
        }
    }

    if (salvageAccum >= 1.0) {
        var sDt = salvageAccum;
        salvageAccum = 0;
        if (salvageNodes.length > 0) updateSalvage(sDt);
    }

    // Proximity Arc Stasis EMP Mines (0.45s trigger scan)
    if (mineTickAccum >= 0.45) {
        mineTickAccum = 0;
        updateEmpMines();
    }

    // Quantum Phase-Warp Gate charge & squad teleportation (1.0s cadence)
    if (warpTickAccum >= 1.0) {
        var wDt = warpTickAccum;
        warpTickAccum = 0;
        updateWarpGates(wDt);
    }

    // Autonomous Ferro-Drone salvage tractoring & dual welding (1.2s cadence)
    if (droneTickAccum >= 1.2) {
        droneTickAccum = 0;
        updateFerroDrones();
    }
}

function drawFerroEffects() {
    if (!Vars.state || !Vars.state.isPlaying()) return;
    ensureColors();
    if (!COL.ready) return;

    var hasAnySwarm = false;
    for (var k0 in teamSwarms) {
        if (Object.prototype.hasOwnProperty.call(teamSwarms, k0) && teamSwarms[k0].totalNodes > 0) {
            hasAnySwarm = true;
            break;
        }
    }
    if (!hasAnySwarm && salvageNodes.length === 0 && siphonBeams.length === 0 &&
        empRings.length === 0 && warpFlashes.length === 0 && buildAnims.length === 0 &&
        dataPackets.length === 0 && activeShields.length === 0) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var hw = cam.width * 0.5 + 96;
        var hh = cam.height * 0.5 + 96;
        var tNow = Time.time;
        var pulse = 0.5 + 0.5 * Math.sin(tNow / 16.0);
        var ts = Vars.tilesize;

        // --- LAYER 1: Live Block-Top Machinery Animations ---
        Draw.z(Layer.blockOver || (Layer.block + 0.5));

        for (var tid in teamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
            var sw = teamSwarms[tid];

            // 1a. Connected Nano-Cable Live Circuit Traces + Synchronized Clock-Wave Ripple!
            var links = sw.cableLinks || [];
            for (var li = 0; li < links.length; li++) {
                var ln = links[li];
                if (Math.abs(ln.x1 - camX) > hw || Math.abs(ln.y1 - camY) > hh) continue;
                var wave = Math.sin(tNow * 0.085 - ln.hop * 0.55);
                var glow = wave > 0.35 ? (wave - 0.35) / 0.65 : 0;
                Draw.color(glow > 0.45 ? COL.cyn3 : COL.cyn2);
                Draw.alpha(0.26 + glow * 0.62);
                Lines.stroke(1.1 + glow * 1.1);
                Lines.line(ln.x1, ln.y1, ln.x2, ln.y2);
            }

            // 1b. Ferro-Nexus: Rotating Octagonal Containment Rotor + Radar Sweep + Pulsing Core!
            for (var n = 0; n < sw.nexuses.length; n++) {
                var nb = sw.nexuses[n];
                if (!nb || nb.dead) continue;
                if (Math.abs(nb.x - camX) > hw || Math.abs(nb.y - camY) > hh) continue;
                var rotN = (tNow * 1.1) % 360;
                Draw.color(sw.stage >= 4 ? COL.amb2 : COL.cyn2);
                Draw.alpha(0.45 + pulse * 0.35);
                Lines.stroke(1.5);
                Lines.poly(nb.x, nb.y, 4, 10.5 + pulse * 1.5, rotN);
                Draw.color(COL.amb3);
                Draw.alpha(0.55 + pulse * 0.35);
                Fill.circle(nb.x, nb.y, 2.2 + pulse * 1.0);
                // Slow radar sweep arc
                var rAng = (tNow * 0.04) % (Math.PI * 2);
                Draw.color(COL.cyn2);
                Draw.alpha(0.35);
                Lines.stroke(1.2);
                Lines.line(nb.x, nb.y, nb.x + Math.cos(rAng) * (15 + sw.stage * 2), nb.y + Math.sin(rAng) * (15 + sw.stage * 2));
                Draw.alpha(0.20 + pulse * 0.16);
                Lines.circle(nb.x, nb.y, 15 + sw.stage * 2);
            }

            // 1c. Ferro-Extractor: Spinning 4-Blade Mechanical Drill Auger + Amber Extraction Glow!
            for (var ei = 0; ei < sw.extractors.length; ei++) {
                var eb = sw.extractors[ei];
                if (!eb || eb.dead) continue;
                if (Math.abs(eb.x - camX) > hw || Math.abs(eb.y - camY) > hh) continue;
                var dAng = (tNow * 0.16 + ei * 1.3);
                Draw.color(COL.brz);
                Draw.alpha(0.90);
                Lines.stroke(1.8);
                for (var bl = 0; bl < 4; bl++) {
                    var ba = dAng + bl * (Math.PI * 0.5);
                    Lines.line(eb.x, eb.y, eb.x + Math.cos(ba) * 5.2, eb.y + Math.sin(ba) * 5.2);
                }
                Draw.color(COL.amb2);
                Draw.alpha(0.65 + pulse * 0.30);
                Fill.circle(eb.x, eb.y, 1.8 + pulse * 0.6);
            }

            // 1d. Modular Drone Printer: Sweeping Cyan Laser Gantry + Live Fabrication Progress Bar!
            for (var pi = 0; pi < sw.printers.length; pi++) {
                var pb = sw.printers[pi];
                if (!pb || pb.dead) continue;
                if (Math.abs(pb.x - camX) > hw || Math.abs(pb.y - camY) > hh) continue;
                var pProg = fabProgById[String(pb.id)] || 0;
                var sweepY = pb.y + Math.sin(tNow * 0.09 + pi * 1.7) * 6.5;
                var headX = pb.x + Math.cos(tNow * 0.15 + pi * 1.1) * 5.5;
                // Moving steel gantry bar
                Draw.color(COL.steel);
                Draw.alpha(0.85);
                Lines.stroke(1.8);
                Lines.line(pb.x - 8, sweepY, pb.x + 8, sweepY);
                // Laser emitter spark
                Draw.color(COL.cyn3);
                Draw.alpha(0.95);
                Fill.circle(headX, sweepY, 1.6);
                Draw.color(COL.cyn2);
                Draw.alpha(0.45);
                Lines.stroke(1.0);
                Lines.poly(pb.x, pb.y, 4, 2.5 + pProg * 4.5, 45);
                // Crisp bottom progress bar
                if (pProg > 0.02) {
                    Draw.color(COL.dark);
                    Draw.alpha(0.75);
                    Fill.rect(pb.x, pb.y - 9.5, 16, 2.4);
                    Draw.color(COL.cyn2);
                    Draw.alpha(0.95);
                    Fill.rect(pb.x - 8 + pProg * 8, pb.y - 9.5, pProg * 16, 1.8);
                }
            }

            // 1e. Heavy Assembly Foundry: Pulsing Plasma Forges + Rotating Anvil + Welding Arcs!
            for (var fi = 0; fi < sw.foundries.length; fi++) {
                var fb = sw.foundries[fi];
                if (!fb || fb.dead) continue;
                if (Math.abs(fb.x - camX) > hw || Math.abs(fb.y - camY) > hh) continue;
                var fProg = fabProgById[String(fb.id)] || 0;
                var fRot = -(tNow * 1.8 + fi * 45) % 360;
                Draw.color(COL.amb2);
                Draw.alpha(0.40 + pulse * 0.45);
                Fill.rect(fb.x - 6.2, fb.y, 2.4, 13.0);
                Fill.rect(fb.x + 6.2, fb.y, 2.4, 13.0);
                Draw.color(COL.cyn2);
                Draw.alpha(0.80);
                Lines.stroke(1.4);
                Lines.poly(fb.x, fb.y, 6, 4.5 + fProg * 3.0, fRot);
                // Intermittent amber welding spark arc
                if (Math.sin(tNow * 0.45 + fi * 2.1) > 0.55) {
                    Draw.color(COL.amb3);
                    Draw.alpha(0.90);
                    Lines.stroke(1.2);
                    Lines.line(fb.x - 6, fb.y + Math.sin(tNow * 0.3) * 4, fb.x, fb.y);
                    Lines.line(fb.x + 6, fb.y - Math.sin(tNow * 0.3) * 4, fb.x, fb.y);
                }
                if (fProg > 0.02) {
                    Draw.color(COL.dark);
                    Draw.alpha(0.75);
                    Fill.rect(fb.x, fb.y - 10, 18, 2.4);
                    Draw.color(COL.amb2);
                    Draw.alpha(0.95);
                    Fill.rect(fb.x - 9 + fProg * 9, fb.y - 10, fProg * 18, 1.8);
                }
            }

            // 1f. Singularity Titan Bay (4x4): Counter-Rotating Dual Containment Rings + 4 Inward Beams!
            for (var si = 0; si < sw.singularityBays.length; si++) {
                var sb = sw.singularityBays[si];
                if (!sb || sb.dead) continue;
                if (Math.abs(sb.x - camX) > hw || Math.abs(sb.y - camY) > hh) continue;
                var sProg = fabProgById[String(sb.id)] || 0;
                var r1 = (tNow * 1.4) % 360;
                var r2 = -(tNow * 2.2) % 360;
                // 4 inward containment beams from cardinal pylons
                Draw.color(COL.cyn2);
                Draw.alpha(0.45 + pulse * 0.35);
                Lines.stroke(1.4 + sProg * 1.0);
                Lines.line(sb.x, sb.y + 13, sb.x, sb.y + 3);
                Lines.line(sb.x, sb.y - 13, sb.x, sb.y - 3);
                Lines.line(sb.x + 13, sb.y, sb.x + 3, sb.y);
                Lines.line(sb.x - 13, sb.y, sb.x - 3, sb.y);
                // Counter-rotating containment rings
                Lines.stroke(1.8);
                Lines.poly(sb.x, sb.y, 8, 9.5 + pulse * 1.2, r1);
                Draw.color(COL.amb2);
                Draw.alpha(0.70 + pulse * 0.25);
                Lines.stroke(1.4);
                Lines.poly(sb.x, sb.y, 6, 5.5 + sProg * 3.0, r2);
                Draw.color(COL.amb3);
                Fill.circle(sb.x, sb.y, 2.2 + sProg * 2.4);
                if (sProg > 0.02) {
                    Draw.color(COL.dark);
                    Draw.alpha(0.80);
                    Fill.rect(sb.x, sb.y - 14, 24, 3.0);
                    Draw.color(COL.amb2);
                    Draw.alpha(0.95);
                    Fill.rect(sb.x - 12 + sProg * 12, sb.y - 14, sProg * 24, 2.2);
                }
            }

            // 1g. Ferro-Tesla Overclock Pylons: Crackling Cyan Wireless Overclock Arcs to Factories within 128px!
            var pylons = sw.teslaPylons || [];
            if (pylons.length > 0) {
                var boostPools = [sw.printers, sw.foundries, sw.droneBays, sw.singularityBays];
                for (var tpi = 0; tpi < pylons.length; tpi++) {
                    var tp = pylons[tpi];
                    if (!tp || tp.dead) continue;
                    if (Math.abs(tp.x - camX) > hw + 128 || Math.abs(tp.y - camY) > hh + 128) continue;
                    Draw.color(COL.cyn3);
                    Draw.alpha(0.55 + pulse * 0.40);
                    Fill.circle(tp.x, tp.y, 1.8 + pulse * 0.8);
                    for (var bpi = 0; bpi < boostPools.length; bpi++) {
                        var bArr = boostPools[bpi];
                        if (!bArr) continue;
                        for (var bji = 0; bji < bArr.length; bji++) {
                            var fac = bArr[bji];
                            if (!fac || fac.dead) continue;
                            var dxT = fac.x - tp.x;
                            var dyT = fac.y - tp.y;
                            if (dxT * dxT + dyT * dyT > 128 * 128) continue;
                            var midX = (tp.x + fac.x) * 0.5 + Math.sin(tNow * 0.42 + tpi * 1.7 + bji) * 3.8;
                            var midY = (tp.y + fac.y) * 0.5 + Math.cos(tNow * 0.37 + bji * 2.1) * 3.8;
                            Draw.color(COL.cyn2);
                            Draw.alpha(0.32 + pulse * 0.38);
                            Lines.stroke(1.3);
                            Lines.line(tp.x, tp.y, midX, midY);
                            Lines.line(midX, midY, fac.x, fac.y);
                            Draw.color(COL.cyn3);
                            Draw.alpha(0.55 * pulse);
                            Lines.stroke(0.7);
                            Lines.line(tp.x, tp.y, midX, midY);
                            Lines.line(midX, midY, fac.x, fac.y);
                        }
                    }
                }
            }

            // 1h. Nano-Assembler Drone Bays: Rotating Welding Scanner Crosshair + Mint Progress Bar!
            var dbays = sw.droneBays || [];
            for (var dbi = 0; dbi < dbays.length; dbi++) {
                var db = dbays[dbi];
                if (!db || db.dead) continue;
                if (Math.abs(db.x - camX) > hw || Math.abs(db.y - camY) > hh) continue;
                var dProg = fabProgById[String(db.id)] || 0;
                var dRot = (tNow * 2.1 + dbi * 30) % 360;
                Draw.color(COL.repair);
                Draw.alpha(0.55 + pulse * 0.35);
                Lines.stroke(1.3);
                Lines.poly(db.x, db.y, 4, 6.2 + pulse * 1.0, dRot);
                Draw.color(COL.cyn3);
                Draw.alpha(0.85);
                Fill.circle(db.x, db.y, 1.7 + dProg * 1.1);
                if (dProg > 0.02) {
                    Draw.color(COL.dark);
                    Draw.alpha(0.75);
                    Fill.rect(db.x, db.y - 10, 18, 2.4);
                    Draw.color(COL.repair);
                    Draw.alpha(0.95);
                    Fill.rect(db.x - 9 + dProg * 9, db.y - 10, dProg * 18, 1.8);
                }
            }

            // 1i. Quantum Phase-Warp Gates: Spinning Dual-Hex Vortex + Radial Charge Ring!
            var wgates = sw.warpGates || [];
            var wChg = Math.min(1.0, warpChargeByTeam[tid] || 0);
            for (var wgi = 0; wgi < wgates.length; wgi++) {
                var wg = wgates[wgi];
                if (!wg || wg.dead) continue;
                if (Math.abs(wg.x - camX) > hw || Math.abs(wg.y - camY) > hh) continue;
                var wRot1 = (tNow * (1.8 + wChg * 2.5) + wgi * 60) % 360;
                var wRot2 = -(tNow * (2.6 + wChg * 3.0)) % 360;
                Draw.color(COL.cyn1);
                Draw.alpha(0.24 + wChg * 0.35);
                Fill.poly(wg.x, wg.y, 6, 4.5 + wChg * 4.5, wRot1);
                Draw.color(wChg >= 0.85 ? COL.cyn3 : COL.cyn2);
                Draw.alpha(0.60 + pulse * 0.35);
                Lines.stroke(1.5 + wChg * 0.9);
                Lines.poly(wg.x, wg.y, 6, 8.8 + pulse * 1.2, wRot1);
                Draw.color(COL.amb2);
                Draw.alpha(0.45 + wChg * 0.45);
                Lines.stroke(1.1);
                Lines.poly(wg.x, wg.y, 6, 4.2 + wChg * 3.5, wRot2);
                Draw.color(COL.cyn3);
                Draw.alpha(0.80 + pulse * 0.20);
                Fill.circle(wg.x, wg.y, 1.6 + wChg * 1.6);
            }

            // 1j. Arc Stasis EMP Mines: Subtle Armed Proximity Beacon Dot!
            var mines = sw.empMines || [];
            for (var emi = 0; emi < mines.length; emi++) {
                var em = mines[emi];
                if (!em || em.dead) continue;
                if (Math.abs(em.x - camX) > hw || Math.abs(em.y - camY) > hh) continue;
                var mBlink = 0.5 + 0.5 * Math.sin(tNow * 0.22 + emi * 1.9);
                Draw.color(mBlink > 0.7 ? COL.cyn3 : COL.cyn2);
                Draw.alpha(0.40 + mBlink * 0.55);
                Fill.circle(em.x, em.y, 1.3 + mBlink * 0.8);
                if (mBlink > 0.78) {
                    Draw.alpha((mBlink - 0.78) * 1.6);
                    Lines.stroke(0.8);
                    Lines.circle(em.x, em.y, 3.8 + mBlink * 2.5);
                }
            }
        }

        // --- LAYER 2: High-Visibility VFX (Packets, Construction Holograms, Shields, Warp Flashes, Salvage & EMP Rings) ---
        Draw.z(Layer.effect);

        // 2a. Flowing Ore-Data Packets riding Nano-Cables!
        for (var dpk = 0; dpk < dataPackets.length; dpk++) {
            var pk = dataPackets[dpk];
            if (pk.idx >= pk.path.length - 1) continue;
            var p0 = pk.path[pk.idx];
            var p1 = pk.path[pk.idx + 1];
            var px = (p0.x + (p1.x - p0.x) * pk.frac) * ts;
            var py = (p0.y + (p1.y - p0.y) * pk.frac) * ts;
            if (Math.abs(px - camX) > hw || Math.abs(py - camY) > hh) continue;
            Draw.color(pk.isAmber ? COL.amb2 : COL.cyn2);
            Draw.alpha(0.55);
            Fill.circle(px, py, 2.8);
            Draw.color(pk.isAmber ? COL.amb3 : COL.cyn3);
            Draw.alpha(0.95);
            Fill.circle(px, py, 1.5);
        }

        // 2b. Holographic Nano-Fabrication Construction Sweep + Welding Laser!
        for (var bai = 0; bai < buildAnims.length; bai++) {
            var ba = buildAnims[bai];
            if (Math.abs(ba.x - camX) > hw || Math.abs(ba.y - camY) > hh) continue;
            var rem = 1.0 - ba.prog;
            var span = ba.size * ts;
            // Welding laser from parent cable/Nexus
            Draw.color(COL.amb2);
            Draw.alpha(rem * 0.85);
            Lines.stroke(1.6 * rem + 0.4);
            Lines.line(ba.px, ba.py, ba.x, ba.y);
            // Cyan holographic bounding wireframe + rising scanline
            Draw.color(COL.cyn2);
            Draw.alpha(rem * 0.85);
            Lines.stroke(1.4);
            Lines.rect(ba.x - span * 0.5, ba.y - span * 0.5, span, span);
            var scanY = (ba.y - span * 0.5) + span * ba.prog;
            Draw.color(COL.cyn3);
            Draw.alpha(rem * 0.95);
            Lines.line(ba.x - span * 0.5, scanY, ba.x + span * 0.5, scanY);
        }

        // 2c. Wreckage Salvage Nodes
        for (var sni = 0; sni < salvageNodes.length; sni++) {
            var sn = salvageNodes[sni];
            if (Math.abs(sn.x - camX) > hw || Math.abs(sn.y - camY) > hh) continue;
            var a = Math.min(1.0, sn.life / 6.0);
            Draw.color(COL.amb2);
            Draw.alpha(0.75 * a);
            Lines.stroke(1.4);
            Lines.poly(sn.x, sn.y, 4, 4.5 + pulse * 2.0, (tNow * 1.5) % 360);
            Draw.color(COL.cyn3);
            Draw.alpha(0.90 * a);
            Fill.circle(sn.x, sn.y, 2.0);
        }

        // 2d. Salvage Siphon & Ferro-Drone Welding Beams
        for (var sbi = 0; sbi < siphonBeams.length; sbi++) {
            var bm = siphonBeams[sbi];
            Draw.color(bm.repair ? COL.repair : COL.cyn2);
            Draw.alpha(bm.alpha * 0.88);
            Lines.stroke((bm.repair ? 2.2 : 2.0) * bm.alpha);
            Lines.line(bm.x1, bm.y1, bm.x2, bm.y2);
        }

        // 2e. EMP Overclock & Deployment Rings
        for (var eri = 0; eri < empRings.length; eri++) {
            var er = empRings[eri];
            if (Math.abs(er.x - camX) > hw || Math.abs(er.y - camY) > hh) continue;
            Draw.color(er.amber ? COL.amb2 : COL.cyn2);
            Draw.alpha(er.alpha * 0.78);
            Lines.stroke(2.2 * er.alpha);
            Lines.circle(er.x, er.y, er.radius);
        }

        // 2f. Hard-Light Shield Projector Hexagonal Force Domes!
        for (var shId in shieldStates) {
            if (!Object.prototype.hasOwnProperty.call(shieldStates, shId)) continue;
            var shSt = shieldStates[shId];
            if (!shSt || shSt.brokenTimer > 0 || shSt.hp <= 0) continue;
            if (Math.abs(shSt.x - camX) > hw + FERRO_SHIELD_RADIUS || Math.abs(shSt.y - camY) > hh + FERRO_SHIELD_RADIUS) continue;
            var shFrac = Math.max(0.15, shSt.hp / Math.max(1, shSt.maxHp));
            var shRad = FERRO_SHIELD_RADIUS * (0.94 + 0.06 * shFrac);
            Draw.color(shSt.hitAlpha > 0.2 ? COL.cyn3 : COL.cyn1);
            Draw.alpha(0.10 + shSt.hitAlpha * 0.22);
            Fill.poly(shSt.x, shSt.y, 6, shRad, 0);
            Draw.color(shSt.hitAlpha > 0.25 ? COL.cyn3 : (shSt.stage >= 4 ? COL.amb2 : COL.cyn2));
            Draw.alpha(0.55 + pulse * 0.20 + shSt.hitAlpha * 0.25);
            Lines.stroke(1.8 + shSt.hitAlpha * 1.4);
            Lines.poly(shSt.x, shSt.y, 6, shRad, 0);
            // Rotating inner geometric energy lattice
            Draw.color(COL.cyn2);
            Draw.alpha(0.18 + pulse * 0.12);
            Lines.stroke(1.0);
            Lines.poly(shSt.x, shSt.y, 6, shRad * 0.62, (tNow * 0.35) % 360);
        }

        // 2g. Quantum Phase-Warp Teleportation Flashes & Tether Beams!
        for (var wfi = 0; wfi < warpFlashes.length; wfi++) {
            var wf = warpFlashes[wfi];
            var wSpan = 10 + (1.0 - wf.alpha) * 26;
            Draw.color(COL.cyn2);
            Draw.alpha(wf.alpha * 0.72);
            Lines.stroke(3.2 * wf.alpha);
            Lines.line(wf.x1, wf.y1, wf.x2, wf.y2);
            Draw.color(COL.cyn3);
            Draw.alpha(wf.alpha * 0.95);
            Lines.stroke(1.4 * wf.alpha);
            Lines.line(wf.x1, wf.y1, wf.x2, wf.y2);
            Lines.poly(wf.x1, wf.y1, 6, wSpan, (tNow * 2.4) % 360);
            Lines.poly(wf.x2, wf.y2, 6, wSpan, -(tNow * 2.4) % 360);
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (eDraw) {}
}

function getSwarmSummary(team) {
    if (!team) return null;
    var sw = teamSwarms[String(team.id)];
    if (!sw) return null;
    var shCount = 0;
    for (var i = 0; i < activeShields.length; i++) {
        if (activeShields[i] && activeShields[i].team === team) shCount++;
    }
    return {
        stage: sw.stage,
        salvage: sw.salvage,
        nexuses: sw.nexuses.length,
        cables: sw.cables.length,
        extractors: sw.extractors.length,
        printers: sw.printers.length,
        droneBays: sw.droneBays ? sw.droneBays.length : 0,
        foundries: sw.foundries.length,
        singularityBays: sw.singularityBays.length,
        teslaPylons: sw.teslaPylons ? sw.teslaPylons.length : 0,
        ionCannons: sw.ionCannons ? sw.ionCannons.length : 0,
        shieldProjectors: sw.shieldProjectors ? sw.shieldProjectors.length : 0,
        warpGates: sw.warpGates ? sw.warpGates.length : 0,
        empMines: sw.empMines ? sw.empMines.length : 0,
        warpsCount: sw.warpsCount || 0,
        activeShields: shCount,
        links: sw.cableLinks ? sw.cableLinks.length : 0,
        packets: dataPackets.length,
        totalNodes: sw.totalNodes
    };
}

function resetWorld() {
    teamSwarms = {};
    salvageNodes = [];
    siphonBeams = [];
    empRings = [];
    warpFlashes = [];
    buildAnims = [];
    dataPackets = [];
    fabProgById = {};
    shieldStates = {};
    activeShields = [];
    warpChargeByTeam = {};
    dangerCells = {};
    healHintsByTeam = {};
    curShSt = null;
    curShTeam = null;
    scanAccum = 0;
    stepAccum = 0;
    planAccum = 0;
    fabAccum = 0;
    salvageAccum = 0;
    shieldTickAccum = 0;
    mineTickAccum = 0;
    warpTickAccum = 0;
    droneTickAccum = 0;
}

module.exports = {
    initFerro: initFerro,
    updateFerro: updateFerro,
    drawFerroEffects: drawFerroEffects,
    getSwarmSummary: getSwarmSummary,
    scanSwarms: scanSwarms,
    resetWorld: resetWorld
};
