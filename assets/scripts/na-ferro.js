// Project Restoration - Autonomous Ferro-Swarm (Machine Neoplasm) Engine (v2.11.1)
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
var ferroApex = require("na-ferro-apex");
var ferroVn = require("na-ferro-vn");
var config = require("na-config");

var fRefs = {
    ready: false,
    nexus: null,
    cable: null,
    extractor: null,
    smelter: null,
    processor: null,
    overclockCore: null,
    matterVault: null,
    matterForge: null,
    blueprintLab: null,
    dysonRelay: null,
    chronosPylon: null,
    nanoHive: null,
    singularityCannon: null,
    faradayTower: null,
    printer: null,
    droneBay: null,
    airHangar: null,
    siegeWorks: null,
    foundry: null,
    singularityBay: null,
    orbitalUplink: null,
    phaseBreacher: null,
    railTurret: null,
    teslaPylon: null,
    ionCannon: null,
    shieldProjector: null,
    warpGate: null,
    wall: null,
    empMine: null,
    jammer: null,
    lidarSpire: null,
    mite: null,
    nanobot: null,
    drone: null,
    volt: null,
    constructor: null,
    strider: null,
    harvester: null,
    hacker: null,
    disassembler: null,
    wraith: null,
    reaper: null,
    prism: null,
    aegis: null,
    tachyon: null,
    overseer: null,
    colossus: null,
    archon: null,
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
var lastCableZapByTeam = {}; // tid -> Time.time throttle for Live High-Voltage Cable Discharge
var cableZapsByTeam = {};    // tid -> count
var playerCmdByTeam = {};    // tid -> { autoExpand: true, doctrine: "BALANCED"|"SURGE"|"DEFEND" }
var pingStrikeArmed = false;
var tapHooked = false;

// Reused module-level cons() for Hard-Light Shield interception (zero Rhino GC churn!)
var curShSt = null;
var curShX = 0;
var curShY = 0;
var curShTeam = null;
var curShR2 = FERRO_SHIELD_RADIUS * FERRO_SHIELD_RADIUS;
var cachedFerroShieldCons = null;

var scanAccum = 0;
var clientScanAccum = 0;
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

function hasActiveSwarmForTeam(team) {
    if (!team) return false;
    var sw = teamSwarms[String(team.id)];
    return !!(sw && sw.nexuses && sw.nexuses.length > 0);
}

function ensureFerroUnitAI(u, allowAny) {
    if (!u || u.dead || !u.team || !u.type) return;
    if (!allowAny && !isFerroUnitType(u.type)) return;
    try {
        if (typeof u.isPlayer === "function" && u.isPlayer()) return;
        var ctrl = (typeof u.controller === "function") ? u.controller() : null;
        if (!ctrl) return;
        if (allowAny || (typeof CommandAI !== "undefined" && ctrl instanceof CommandAI)) {
            // Respect explicit player RTS orders, otherwise switch idle units into autonomous Swarm AI!
            if (typeof CommandAI !== "undefined" && ctrl instanceof CommandAI &&
                typeof ctrl.hasCommand === "function" && ctrl.hasCommand()) return;
            if (!allowAny && typeof u.resetController === "function") {
                u.resetController();
                ctrl = u.controller();
            }
            if (allowAny || (typeof CommandAI !== "undefined" && ctrl instanceof CommandAI)) {
                var isFly = !!(u.type.flying);
                u.controller(createFerroAI(isFly));
            }
        }
    } catch (eFixAi) {}
}

function bindFerroUnitAI(unitType, isFlying, isLegs) {
    if (!unitType) return;
    try {
        if (isLegs && typeof Pathfinder !== "undefined" && typeof Pathfinder.costLegs === "number") {
            unitType.flowfieldPathType = Pathfinder.costLegs;
            unitType.allowLegStep = true;
        }
        // Native Java ClassicMod.java binds unitType.aiController & unitType.controller during ContentInitEvent.
        // Only install JS fallback if somehow unbound!
        if (!unitType.controller) {
            unitType.aiController = prov(function() {
                return createFerroAI(isFlying);
            });
            unitType.controller = func(function(u) {
                if (colonyMod.useColonyAI(u) || (u && hasActiveSwarmForTeam(u.team))) {
                    return createFerroAI(isFlying);
                }
                return new CommandAI();
            });
        }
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
    fRefs.smelter = safeBlock("ferro-smelter");
    fRefs.processor = safeBlock("ferro-processor");
    fRefs.overclockCore = safeBlock("ferro-overclock-core");
    fRefs.matterVault = safeBlock("ferro-matter-vault");
    fRefs.matterForge = safeBlock("ferro-matter-forge");
    fRefs.blueprintLab = safeBlock("ferro-blueprint-lab");
    fRefs.dysonRelay = safeBlock("ferro-dyson-relay");
    fRefs.chronosPylon = safeBlock("ferro-chronos-pylon");
    fRefs.nanoHive = safeBlock("ferro-nano-hive");
    fRefs.singularityCannon = safeBlock("ferro-singularity-cannon");
    fRefs.faradayTower = safeBlock("emp-faraday-tower");
    fRefs.printer = safeBlock("ferro-printer");
    fRefs.droneBay = safeBlock("ferro-assembler-drone-bay");
    fRefs.airHangar = safeBlock("ferro-air-hangar");
    fRefs.siegeWorks = safeBlock("ferro-siege-works");
    fRefs.foundry = safeBlock("ferro-foundry");
    fRefs.singularityBay = safeBlock("ferro-singularity-bay");
    fRefs.orbitalUplink = safeBlock("ferro-orbital-uplink");
    fRefs.phaseBreacher = safeBlock("ferro-phase-breacher");
    fRefs.railTurret = safeBlock("ferro-rail-turret");
    fRefs.teslaPylon = safeBlock("ferro-tesla-pylon");
    fRefs.ionCannon = safeBlock("ferro-ion-cannon");
    fRefs.shieldProjector = safeBlock("ferro-shield-projector");
    fRefs.warpGate = safeBlock("ferro-warp-gate");
    fRefs.wall = safeBlock("ferro-wall");
    fRefs.empMine = safeBlock("ferro-emp-mine");
    fRefs.jammer = safeBlock("ferro-jammer");
    fRefs.lidarSpire = safeBlock("ferro-lidar-spire");

    fRefs.mite = safeUnit("ferro-mite");
    fRefs.nanobot = safeUnit("ferro-nanobot");
    fRefs.drone = safeUnit("ferro-drone");
    fRefs.volt = safeUnit("ferro-volt");
    fRefs.constructor = safeUnit("ferro-constructor");
    fRefs.strider = safeUnit("ferro-strider");
    fRefs.harvester = safeUnit("ferro-harvester");
    fRefs.hacker = safeUnit("ferro-hacker");
    fRefs.disassembler = safeUnit("ferro-disassembler");
    fRefs.wraith = safeUnit("ferro-wraith");
    fRefs.reaper = safeUnit("ferro-reaper");
    fRefs.prism = safeUnit("ferro-prism");
    fRefs.aegis = safeUnit("ferro-aegis");
    fRefs.tachyon = safeUnit("ferro-tachyon");
    fRefs.overseer = safeUnit("ferro-overseer");
    fRefs.colossus = safeUnit("ferro-colossus");
    fRefs.archon = safeUnit("ferro-archon");
    fRefs.shocked = safeStatus("shocked");
    fRefs.overclock = safeStatus("overclock");

    if (!ferroAiBound) {
        ferroAiBound = true;
        bindFerroUnitAI(fRefs.mite, true, false);
        bindFerroUnitAI(fRefs.nanobot, true, false);
        bindFerroUnitAI(fRefs.drone, true, false);
        bindFerroUnitAI(fRefs.volt, false, true);
        bindFerroUnitAI(fRefs.constructor, true, false);
        bindFerroUnitAI(fRefs.strider, false, true);
        bindFerroUnitAI(fRefs.harvester, true, false);
        bindFerroUnitAI(fRefs.hacker, true, false);
        bindFerroUnitAI(fRefs.disassembler, true, false);
        bindFerroUnitAI(fRefs.wraith, false, true);
        bindFerroUnitAI(fRefs.reaper, false, true);
        bindFerroUnitAI(fRefs.prism, true, false);
        bindFerroUnitAI(fRefs.aegis, true, false);
        bindFerroUnitAI(fRefs.tachyon, false, true);
        bindFerroUnitAI(fRefs.overseer, true, false);
        bindFerroUnitAI(fRefs.colossus, false, true);
        bindFerroUnitAI(fRefs.archon, true, false);
    }

    fRefs.ready = true;
}

function showFerroAlert(msg) {
    if (!config.alertsEnabled()) return;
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
        blk === fRefs.smelter || blk === fRefs.processor || blk === fRefs.overclockCore ||
        blk === fRefs.matterVault || blk === fRefs.matterForge || blk === fRefs.blueprintLab ||
        blk === fRefs.dysonRelay || blk === fRefs.chronosPylon || blk === fRefs.nanoHive ||
        blk === fRefs.singularityCannon || blk === fRefs.printer || blk === fRefs.droneBay ||
        blk === fRefs.airHangar || blk === fRefs.siegeWorks || blk === fRefs.foundry ||
        blk === fRefs.singularityBay || blk === fRefs.orbitalUplink || blk === fRefs.phaseBreacher ||
        blk === fRefs.railTurret || blk === fRefs.teslaPylon || blk === fRefs.ionCannon ||
        blk === fRefs.shieldProjector || blk === fRefs.warpGate || blk === fRefs.wall ||
        blk === fRefs.empMine || blk === fRefs.jammer || blk === fRefs.lidarSpire;
}

function isFerroUnitType(ut) {
    if (!ut) return false;
    return ut === fRefs.mite || ut === fRefs.nanobot || ut === fRefs.drone || ut === fRefs.volt || ut === fRefs.constructor ||
        ut === fRefs.strider || ut === fRefs.harvester || ut === fRefs.hacker || ut === fRefs.disassembler ||
        ut === fRefs.wraith || ut === fRefs.reaper || ut === fRefs.prism || ut === fRefs.aegis ||
        ut === fRefs.tachyon || ut === fRefs.overseer || ut === fRefs.colossus || ut === fRefs.archon;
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
        var fl = tile.floor ? tile.floor() : null;
        if (fl) {
            if (typeof fl.isDeep === "function" && fl.isDeep()) return false;
            if (fl.placeableOn === false) return false;
        }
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
        var fl = tile.floor ? tile.floor() : null;
        if (fl) {
            if (typeof fl.isDeep === "function" && fl.isDeep()) return false;
            if (fl.placeableOn === false) return false;
        }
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
                var fl = t.floor ? t.floor() : null;
                if (fl) {
                    if (typeof fl.isDeep === "function" && fl.isDeep()) return false;
                    if (fl.placeableOn === false) return false;
                }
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
            if (blk === fRefs.cable && t.build && !t.build.dead) {
                var swP = teamSwarms[String(team.id)];
                if (swP && swP.cables) swP.cables.push(t.build);
            }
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
            var swTmp = teamSwarms[tid];
            var stgAware = (swTmp && swTmp.stage <= 1) ? 0.15 : 1.0;
            var dangerPen = getDangerAt(tid, nx, ny) * 1.6 * stgAware;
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
// INDEPENDENT MACHINE TACTICAL GRID BRIDGE (NEVER USES NEOPLASM DEATH HEATMAP!)
// Desktop Packages fast-path + Android 14+ DexClassLoader jsInvoke fallback
// =============================================================================
var fgBridge = {
    ready: false,
    obj: null,
    mJsInvoke: null
};

function ensureFerroGridBridge() {
    if (fgBridge.ready) return;
    fgBridge.ready = true;
    try {
        if (typeof Packages !== "undefined" && Packages.classicMod && Packages.classicMod.library &&
            Packages.classicMod.library.ai && Packages.classicMod.library.ai.FerroTacticalGrid) {
            var direct = Packages.classicMod.library.ai.FerroTacticalGrid;
            if (typeof direct.jsInvoke === "function") {
                fgBridge.obj = direct;
                return;
            }
        }
    } catch (e1) {}
    try {
        var cls = colonyMod.loadClassicClass("classicMod.library.ai.FerroTacticalGrid");
        if (cls) {
            var ms = cls.getMethods();
            for (var i = 0; i < ms.length; i++) {
                if (String(ms[i].getName()) === "jsInvoke" && ms[i].getParameterTypes().length === 6) {
                    fgBridge.mJsInvoke = ms[i];
                    break;
                }
            }
        }
    } catch (e2) {}
}

function invokeFerroGrid(op, a0, a1, a2, a3, a4) {
    ensureFerroGridBridge();
    try {
        if (fgBridge.obj) {
            return fgBridge.obj.jsInvoke(op, a0, a1, a2, a3, a4);
        }
        if (fgBridge.mJsInvoke) {
            return fgBridge.mJsInvoke.invoke(null, [op, a0, a1, a2, a3, a4]);
        }
    } catch (eFg) {}
    return null;
}

function recordFerroKillZone(team, wx, wy, severity, isAir) {
    if (!team) return;
    invokeFerroGrid(isAir ? "recordAir" : "recordGround", team, wx, wy, severity, null);
}

function syncFerroIntel(team, stage, gen, lidarCount) {
    if (!team) return;
    invokeFerroGrid("setIntel", team, stage || 1, gen || 1, lidarCount || 0, null);
}

// =============================================================================
// SALVAGE, EVENTS & MACHINE KILL-ZONE TELEMETRY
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
    var syn = ferroApex.getTerrainSynergy(team);
    var geoMult = (syn && syn.geo) ? 1.25 : 1.0;
    sw.overclockCharge = Math.min(100, (sw.overclockCharge || 0) + amt * geoMult);
    if (sw.overclockCharge >= 100) {
        sw.overclockCharge = 0;
        sw.overclockTime = 16.0;
        var emitters = [];
        for (var i = 0; i < sw.nexuses.length; i++) emitters.push(sw.nexuses[i]);
        if (sw.overclockCores) {
            for (var c = 0; c < sw.overclockCores.length; c++) emitters.push(sw.overclockCores[c]);
        }
        for (var ei = 0; ei < emitters.length; ei++) {
            var nb = emitters[ei];
            if (!nb || nb.dead) continue;
            if (empRings.length < 18) {
                empRings.push({ x: nb.x, y: nb.y, radius: 14, maxRadius: sw.stage >= 3 ? 225 : 155, alpha: 1.0, amber: true });
            }
            // Stage 3+ GRID EMP BLACKOUT SURGE: shock invading enemies & purge biological Creep across base!
            if (sw.stage >= 3) {
                try {
                    if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                        Units.nearbyEnemies(team, nb.x - 220, nb.y - 220, 440, 440, cons(function(eu) {
                            if (!eu || eu.dead) return;
                            eu.damage(50 + sw.stage * 10);
                            if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 180);
                        }));
                    }
                    if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
                        creepMod.scrubCreepRadius(nb.x, nb.y, 210, team, false);
                    }
                } catch (eBlk) {}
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
                recordDangerAt(u.team, u.x, u.y, 2.5);
                var isFly = !!(u.type && u.type.flying) || !!(u.isFlying && u.isFlying());
                recordFerroKillZone(u.team, u.x, u.y, 2.8, isFly);
                addOverclockCharge(u.team, 6.0);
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
                recordDangerAt(b.team, b.x, b.y, 2.8);
                recordFerroKillZone(b.team, b.x, b.y, 2.6, false);
                addOverclockCharge(b.team, 4.5);
                if (b.block === fRefs.cable && ev.tile) {
                    recordHealHint(b.team, ev.tile.x, ev.tile.y);
                    // LIVE HIGH-VOLTAGE CABLE DISCHARGE (Stage 2+): cutting cables zaps nearby attackers & arcs down adjacent traces!
                    var cTid = String(b.team.id);
                    var swC = teamSwarms[cTid];
                    var lastZ = lastCableZapByTeam[cTid] || -999;
                    if (swC && swC.stage >= 2 && (Time.time - lastZ) >= 24) {
                        lastCableZapByTeam[cTid] = Time.time;
                        var zapDmg = 20 + swC.stage * 7;
                        var zappedAny = false;
                        try {
                            if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                                Units.nearbyEnemies(b.team, b.x - 68, b.y - 68, 136, 136, cons(function(eu) {
                                    if (!eu || eu.dead) return;
                                    eu.damage(zapDmg);
                                    if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 110);
                                    if (siphonBeams.length < 22) {
                                        siphonBeams.push({ x1: b.x, y1: b.y, x2: eu.x, y2: eu.y, alpha: 0.95, repair: false });
                                    }
                                    zappedAny = true;
                                }));
                            }
                            // Visual arc surge along up to 3 adjacent own cables
                            var arcN = 0;
                            for (var dC = 0; dC < 4 && arcN < 3; dC++) {
                                var nt = Vars.world.tile(ev.tile.x + DIRS4[dC].dx, ev.tile.y + DIRS4[dC].dy);
                                if (nt && nt.build && !nt.build.dead && nt.build.team === b.team && nt.build.block === fRefs.cable) {
                                    if (siphonBeams.length < 22) {
                                        siphonBeams.push({ x1: b.x, y1: b.y, x2: nt.build.x, y2: nt.build.y, alpha: 0.9, repair: false });
                                    }
                                    arcN++;
                                }
                            }
                            if (zappedAny || arcN > 0) {
                                cableZapsByTeam[cTid] = (cableZapsByTeam[cTid] || 0) + 1;
                                if (empRings.length < 16) {
                                    empRings.push({ x: b.x, y: b.y, radius: 6, maxRadius: 52, alpha: 0.85, amber: false });
                                }
                                audioMod.playArcZap(b.x, b.y);
                            }
                        } catch (eCz) {}
                    }
                }
                return;
            }
            if (!hasAnyActiveSwarmNear(b.x, b.y, 760)) return;
            var val = Math.max(10, Math.min(55, Math.round((b.maxHealth || 300) / 65)));
            addSalvageNode(b.x, b.y, val);
        }));
    } catch (eB) {}
    try {
        Events.on(EventType.BlockBuildEndEvent, cons(function(ev) {
            if ((Vars.net && Vars.net.client()) || !ev || ev.breaking || !ev.tile || !ev.tile.build) return;
            if (!fRefs.ready) ensureRefs();
            if (ev.tile.build.block === fRefs.nexus) {
                scanAccum = 0;
                scanSwarms();
                stepAccum = Math.max(stepAccum, 0.55);
                planAccum = Math.max(planAccum, 2.55);
            }
        }));
    } catch (eBe) {}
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
        sw.extractors, sw.smelters, sw.processors, sw.overclockCores, sw.matterVaults,
        sw.matterForges, sw.blueprintLabs, sw.dysonRelays, sw.chronosPylons, sw.nanoHives, sw.singularityCannons,
        sw.printers, sw.droneBays, sw.airHangars, sw.siegeWorks, sw.foundries, sw.singularityBays,
        sw.orbitalUplinks, sw.phaseBreachers,
        sw.turrets, sw.teslaPylons, sw.ionCannons, sw.shieldProjectors, sw.warpGates, sw.walls, sw.empMines,
        sw.jammers, sw.lidarSpires
    ];
    for (var li = 0; li < lists.length; li++) {
        var arr = lists[li];
        if (!arr) continue;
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
    while (qHead < queue.length && qHead < 2600) {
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

function getTeamCmd(team) {
    if (!team) return { autoExpand: true, doctrine: "BALANCED" };
    var tid = String(team.id);
    var c = playerCmdByTeam[tid];
    if (!c) {
        c = { autoExpand: true, doctrine: "BALANCED" };
        playerCmdByTeam[tid] = c;
    }
    return c;
}

function collectSwarmBuildings() {
    for (var k in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, k)) continue;
        var sw0 = teamSwarms[k];
        sw0.nexuses.length = 0;
        sw0.cables.length = 0;
        sw0.extractors.length = 0;
        sw0.smelters.length = 0;
        sw0.processors.length = 0;
        sw0.overclockCores.length = 0;
        sw0.matterVaults.length = 0;
        sw0.matterForges.length = 0;
        sw0.blueprintLabs.length = 0;
        sw0.dysonRelays.length = 0;
        sw0.chronosPylons.length = 0;
        sw0.nanoHives.length = 0;
        sw0.singularityCannons.length = 0;
        sw0.printers.length = 0;
        sw0.droneBays.length = 0;
        sw0.airHangars.length = 0;
        sw0.siegeWorks.length = 0;
        sw0.foundries.length = 0;
        sw0.singularityBays.length = 0;
        sw0.orbitalUplinks.length = 0;
        sw0.phaseBreachers.length = 0;
        sw0.turrets.length = 0;
        sw0.teslaPylons.length = 0;
        sw0.ionCannons.length = 0;
        sw0.shieldProjectors.length = 0;
        sw0.warpGates.length = 0;
        sw0.walls.length = 0;
        sw0.empMines.length = 0;
        sw0.jammers.length = 0;
        sw0.lidarSpires.length = 0;
        sw0.totalNodes = 0;
        sw0.autoExpand = getTeamCmd(sw0.team).autoExpand;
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
                salvageCap: 600,
                warpsCount: 0,
                overclockCharge: 0,
                overclockTime: 0,
                remoteExpandCd: 34.0,
                salvageDropCd: 0,
                nexusArcCd: 0,
                defenseRecallCd: 0,
                failSafeCd: 0,
                orbitalCd: 18.0,
                riftCd: 24.0,
                bossCd: 0,
                prevBossAlive: false,
                lastNxX: b.x,
                lastNxY: b.y,
                seedsEjected: false,
                autoExpand: getTeamCmd(b.team).autoExpand,
                activePlans: [],      // Parallel A* Nano-Cable highway buses!
                nexuses: [],
                cables: [],
                extractors: [],
                smelters: [],
                processors: [],
                overclockCores: [],
                matterVaults: [],
                matterForges: [],
                blueprintLabs: [],
                dysonRelays: [],
                chronosPylons: [],
                nanoHives: [],
                singularityCannons: [],
                printers: [],
                droneBays: [],
                airHangars: [],
                siegeWorks: [],
                foundries: [],
                singularityBays: [],
                orbitalUplinks: [],
                phaseBreachers: [],
                turrets: [],
                teslaPylons: [],
                ionCannons: [],
                shieldProjectors: [],
                warpGates: [],
                walls: [],
                empMines: [],
                jammers: [],
                lidarSpires: [],
                hopByKey: {},
                parentByKey: {},
                cableLinks: [],
                cableMap: {},
                totalNodes: 0
            };
            if (pendingPersistTeams && pendingPersistTeams[tid]) {
                var sv = pendingPersistTeams[tid];
                sw.stage = sv.stage || 1;
                sw.announcedStage = sv.announcedStage || sw.stage;
                sw.elapsed = sv.elapsed || 0;
                sw.salvage = sv.salvage || 0;
                sw.overclockCharge = sv.overclockCharge || 0;
                sw.warpsCount = sv.warpsCount || 0;
                delete pendingPersistTeams[tid];
            }
            teamSwarms[tid] = sw;
        }
        sw.totalNodes++;
        if (b.block === fRefs.nexus) sw.nexuses.push(b);
        else if (b.block === fRefs.cable) sw.cables.push(b);
        else if (b.block === fRefs.extractor) sw.extractors.push(b);
        else if (b.block === fRefs.smelter) sw.smelters.push(b);
        else if (b.block === fRefs.processor) sw.processors.push(b);
        else if (b.block === fRefs.overclockCore) sw.overclockCores.push(b);
        else if (b.block === fRefs.matterVault) sw.matterVaults.push(b);
        else if (b.block === fRefs.matterForge) sw.matterForges.push(b);
        else if (b.block === fRefs.blueprintLab) sw.blueprintLabs.push(b);
        else if (b.block === fRefs.dysonRelay) sw.dysonRelays.push(b);
        else if (b.block === fRefs.chronosPylon) sw.chronosPylons.push(b);
        else if (b.block === fRefs.nanoHive) sw.nanoHives.push(b);
        else if (b.block === fRefs.singularityCannon) sw.singularityCannons.push(b);
        else if (b.block === fRefs.printer) sw.printers.push(b);
        else if (b.block === fRefs.droneBay) sw.droneBays.push(b);
        else if (b.block === fRefs.airHangar) sw.airHangars.push(b);
        else if (b.block === fRefs.siegeWorks) sw.siegeWorks.push(b);
        else if (b.block === fRefs.foundry) sw.foundries.push(b);
        else if (b.block === fRefs.singularityBay) sw.singularityBays.push(b);
        else if (b.block === fRefs.orbitalUplink) sw.orbitalUplinks.push(b);
        else if (b.block === fRefs.phaseBreacher) sw.phaseBreachers.push(b);
        else if (b.block === fRefs.railTurret) sw.turrets.push(b);
        else if (b.block === fRefs.teslaPylon) sw.teslaPylons.push(b);
        else if (b.block === fRefs.ionCannon) sw.ionCannons.push(b);
        else if (b.block === fRefs.shieldProjector) sw.shieldProjectors.push(b);
        else if (b.block === fRefs.warpGate) sw.warpGates.push(b);
        else if (b.block === fRefs.wall) sw.walls.push(b);
        else if (b.block === fRefs.empMine) sw.empMines.push(b);
        else if (b.block === fRefs.jammer) sw.jammers.push(b);
        else if (b.block === fRefs.lidarSpire) sw.lidarSpires.push(b);
    }));
}

// Read-only client scan so multiplayer clients render cable clock-waves, Hard-Light Shields,
// Tesla arcs, Jammer rings, LIDAR beams, factory animations, and the Ferro HUD bar!
function scanSwarmsClient() {
    ensureRefs();
    if (!fRefs.nexus || !Groups || !Groups.build) return;
    collectSwarmBuildings();
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (sw.totalNodes === 0) {
            delete teamSwarms[tid];
            continue;
        }
        // Estimate visual stage cleanly from present structures
        var est = 1;
        if (sw.singularityBays.length > 0) est = 4;
        else if (sw.foundries.length > 0 || sw.orbitalUplinks.length > 0 || sw.phaseBreachers.length > 0) est = 3;
        else if (sw.airHangars.length > 0 || sw.siegeWorks.length > 0 || sw.processors.length > 0 || sw.totalNodes >= 24) est = 2;
        if (est > sw.stage) sw.stage = est;
        if (sw.nexuses.length > 0) buildCircuitGraph(sw);
    }
}

function scanSwarms() {
    ensureRefs();
    if (!fRefs.nexus || !Groups || !Groups.build) return;
    collectSwarmBuildings();

    for (var tid2 in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid2)) continue;
        var sw2 = teamSwarms[tid2];
        sw2.salvageCap = 600 + sw2.matterVaults.length * 400;

        // Fail-Safe Protocol: if last Ferro-Nexus falls while surviving 3x3 structures exist, reboot a Backup Nexus!
        if (sw2.nexuses.length === 0) {
            if (sw2.stage >= 2 && sw2.failSafeCd <= 0 && sw2.totalNodes >= 4) {
                var hostPool = sw2.foundries.length > 0 ? sw2.foundries
                    : (sw2.siegeWorks.length > 0 ? sw2.siegeWorks
                    : (sw2.airHangars.length > 0 ? sw2.airHangars
                    : (sw2.printers.length > 0 ? sw2.printers
                    : (sw2.smelters.length > 0 ? sw2.smelters
                    : (sw2.processors.length > 0 ? sw2.processors
                    : (sw2.droneBays.length > 0 ? sw2.droneBays
                    : (sw2.shieldProjectors.length > 0 ? sw2.shieldProjectors : sw2.warpGates)))))));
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
                            showFerroAlert("[#5ce1ff]FERRO FAIL-SAFE: Surviving factory rebooted into a Backup Ferro-Nexus at (" + rx + ", " + ry + ")![]");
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
            // Cloud-Seed Emergency Escape: if no Nexus could reboot, eject shielded Escape Seed-Drones!
            if (sw2.nexuses.length === 0) {
                if (!sw2.seedsEjected && sw2.stage >= 2 && sw2.lastNxX > 0) {
                    sw2.seedsEjected = true;
                    ferroApex.triggerEscapeSeedDrones(sw2, sw2.lastNxX, sw2.lastNxY, fRefs);
                }
                if (sw2.totalNodes === 0) {
                    delete teamSwarms[tid2];
                }
                continue;
            }
        }

        // Remember latest healthy Nexus coordinates for Emergency Escape Seed-Drones
        if (sw2.nexuses[0] && !sw2.nexuses[0].dead) {
            sw2.lastNxX = sw2.nexuses[0].x;
            sw2.lastNxY = sw2.nexuses[0].y;
            sw2.seedsEjected = false;
        }

        buildCircuitGraph(sw2);

        // Sync sanctuary & coordinated Ferro attack wave staging / player doctrine into Java 60 FPS AI!
        var sanctNode = (sw2.shieldProjectors.length > 0 && !sw2.shieldProjectors[0].dead)
            ? sw2.shieldProjectors[0]
            : sw2.nexuses[0];
        if (sanctNode && !sanctNode.dead) {
            colonyMod.setColonySanctuary(sw2.team, sanctNode.x, sanctNode.y);
            var cmd = getTeamCmd(sw2.team);
            if (cmd.doctrine === "DEFEND") {
                colonyMod.setRallyPhase(sw2.team, "HOLD", sanctNode.x, sanctNode.y);
            } else if (cmd.doctrine === "SURGE" || sw2.stage < 3) {
                colonyMod.setRallyPhase(sw2.team, "ASSAULT", 0, 0);
            } else {
                var wPhase = ferroApex.getStrikePhase(sw2.team);
                if (wPhase === "SYNC") {
                    var stageNode = (sw2.warpGates.length > 0 && !sw2.warpGates[sw2.warpGates.length - 1].dead)
                        ? sw2.warpGates[sw2.warpGates.length - 1]
                        : sw2.nexuses[sw2.nexuses.length - 1];
                    colonyMod.setRallyPhase(sw2.team, "MUSTER", stageNode.x, stageNode.y);
                } else {
                    colonyMod.setRallyPhase(sw2.team, "ASSAULT", 0, 0);
                }
            }
        }

        // 4-Stage Escalation: genuinely fragile Stage 1 bootstrap (~65s), scaling smoothly into Stage 2/3/4!
        var unitFacCount = sw2.printers.length + sw2.airHangars.length + sw2.siegeWorks.length;
        var apexFacCount = sw2.foundries.length + sw2.orbitalUplinks.length + sw2.phaseBreachers.length;
        var effTime = (sw2.elapsed || 0) + Math.min(14, (sw2.salvage || 0) * 0.04);
        var newStage = 1;
        if ((sw2.extractors.length >= 2 || sw2.totalNodes >= 28) && unitFacCount >= 1 && sw2.totalNodes >= 22 && effTime >= 65) {
            newStage = 2;
        }
        if ((sw2.extractors.length >= 3 || sw2.totalNodes >= 72) && unitFacCount >= 2 && sw2.totalNodes >= 65 && effTime >= 145) {
            newStage = 3;
        }
        if ((apexFacCount >= 2 || (apexFacCount >= 1 && sw2.totalNodes >= 135)) && sw2.totalNodes >= 120 && effTime >= 240) {
            newStage = 4;
        }
        if (newStage > sw2.stage) sw2.stage = newStage;

        // Sync Stage, Von Neumann Generation & LIDAR count into Ferro's independent Tactical Kill-Zone Grid!
        var vnSumI = ferroVn.getVnSummary(sw2.team);
        syncFerroIntel(sw2.team, sw2.stage, vnSumI ? vnSumI.gen : 1, sw2.lidarSpires ? sw2.lidarSpires.length : 0);

        if (sw2.stage > sw2.announcedStage) {
            sw2.announcedStage = sw2.stage;
            audioMod.playStageUp(sw2.stage);
            var nx0 = sw2.nexuses[0];
            if (nx0 && empRings.length < 14) {
                empRings.push({ x: nx0.x, y: nx0.y, radius: 14, maxRadius: 150, alpha: 1.0, amber: sw2.stage >= 4 });
            }
            if (sw2.stage === 2) {
                showFerroAlert("[#5ce1ff]FERRO-SWARM S2:Fabrication[] — Aero-Hangars, Siege Works, EW Jammers, LIDAR & Cyber-Hijacking online!");
            } else if (sw2.stage === 3) {
                showFerroAlert("[#5ce1ff]FERRO-SWARM S3:Overclock[] — Heavy Foundries, Wraiths, Tachyons, Orbital Uplinks & Phase Breachers online!");
            } else {
                showFerroAlert("[#ffaa3b]FERRO-SWARM S4:Singularity[] — Singularity Titan Bay online! Ferro-Colossus assembly engaged!");
            }
        }
    }

    // Upgrade any idle CommandAI Ferro units belonging to active Ferro-Nexus teams (e.g. player-built Nexus!)
    if (Groups && Groups.unit) {
        Groups.unit.each(cons(function(u) {
            if (!u || u.dead || !u.team || !isFerroUnitType(u.type)) return;
            if (hasActiveSwarmForTeam(u.team)) {
                ensureFerroUnitAI(u);
            }
        }));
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
        // 1. Check biological Neoplasm Hearts as rival targets!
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
        // 2. Check enemy Cores (including rival Ferro-Nexuses / Vanilla CoreBlocks)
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
    if (best) return best;

    // 3. Fallback for coreless Sandbox / Survival / skirmish maps: nearest enemy building!
    try {
        if (Groups && Groups.build) {
            var bestBScore = 999999;
            Groups.build.each(cons(function(eb) {
                if (!eb || eb.dead || !eb.tile || !eb.team) return;
                if (eb.team === team || (typeof Team !== "undefined" && eb.team === Team.derelict)) return;
                var db = Math.abs(eb.tile.x - fromX) + Math.abs(eb.tile.y - fromY);
                var bonus = (eb.block && (eb.block.size || 1) >= 2) ? 10 : 0;
                if (db - bonus < bestBScore) {
                    bestBScore = db - bonus;
                    best = { x: eb.tile.x, y: eb.tile.y };
                }
            }));
        }
    } catch (eEb) {}
    if (best) return best;

    // 4. Fallback: nearest live enemy unit!
    try {
        if (Groups && Groups.unit) {
            var ts = Vars.tilesize || 8;
            Groups.unit.each(cons(function(eu) {
                if (!eu || eu.dead || !eu.team) return;
                if (eu.team === team || (typeof Team !== "undefined" && eu.team === Team.derelict)) return;
                var ux = Math.floor(eu.x / ts);
                var uy = Math.floor(eu.y / ts);
                var du = Math.abs(ux - fromX) + Math.abs(uy - fromY);
                if (du < bestD) {
                    bestD = du;
                    best = { x: ux, y: uy };
                }
            }));
        }
    } catch (eEu) {}
    if (best) return best;

    // 5. Survival waves fallback: push defenses toward nearest wave spawner!
    try {
        if (Vars.state && Vars.state.rules && Vars.state.rules.waves && team === Vars.state.rules.defaultTeam && Vars.spawner) {
            var spList = Vars.spawner.getSpawns();
            if (spList) {
                for (var si = 0; si < spList.size; si++) {
                    var st = spList.get(si);
                    if (!st) continue;
                    var ds = Math.abs(st.x - fromX) + Math.abs(st.y - fromY);
                    if (ds < bestD) {
                        bestD = ds;
                        best = { x: st.x, y: st.y };
                    }
                }
            }
        }
    } catch (eSpw) {}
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
    var stride = Math.max(1, Math.floor(sw.cables.length / 55));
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
    var off = -Math.floor((size - 1) / 2);
    var hub = sw.nexuses[0];
    if (!hub || !hub.tile) return null;
    var threat = findNearestEnemyObjective(sw.team, hub.tile.x, hub.tile.y);

    var candidates = [];
    var pool = sw.cables.length > 0 ? sw.cables : sw.nexuses;
    var stride = Math.max(1, Math.floor(pool.length / 48));
    var tangentShifts = [0, 1, -1];
    for (var i = 0; i < pool.length; i += stride) {
        var b = pool[i];
        if (!b || b.dead || !b.tile) continue;
        var bSize = (b.block && b.block.size) ? b.block.size : 1;
        var bOff = -Math.floor((bSize - 1) / 2);
        var bMinX = b.tile.x + bOff;
        var bMaxX = bMinX + bSize - 1;
        var bMinY = b.tile.y + bOff;
        var bMaxY = bMinY + bSize - 1;

        // Exact flush-touching centers along all 4 sides for 1x1, 2x2, 3x3 & 4x4 footprints!
        var baseSpots = [
            { x: bMaxX + 1 - off, y: b.tile.y, tx: 0, ty: 1 },
            { x: bMinX - off - size, y: b.tile.y, tx: 0, ty: 1 },
            { x: b.tile.x, y: bMaxY + 1 - off, tx: 1, ty: 0 },
            { x: b.tile.x, y: bMinY - off - size, tx: 1, ty: 0 }
        ];

        for (var d = 0; d < 4; d++) {
            var bs = baseSpots[d];
            for (var tsIdx = 0; tsIdx < tangentShifts.length; tsIdx++) {
                var sh = tangentShifts[tsIdx];
                var cx = bs.x + bs.tx * sh;
                var cy = bs.y + bs.ty * sh;
                if (!canPlaceFootprint(size, cx, cy, sw.team)) continue;
                if (!hasAdjacentOwnFerroForFootprint(size, cx, cy, sw.team)) continue;
                if (minDistToList(cx, cy, sw.nexuses) < size + 1) continue;
                if (minSpaceList && minSpaceDist > 0 && minDistToList(cx, cy, minSpaceList) < minSpaceDist) continue;

                var score = 0;
                var dHub = Math.abs(cx - hub.tile.x) + Math.abs(cy - hub.tile.y);
                if (zonePref === "frontline" && threat) {
                    var dThreat = Math.abs(cx - threat.x) + Math.abs(cy - threat.y);
                    score = -dThreat + Math.min(20, dHub * 0.4);
                } else {
                    // Backline industrial hub: close to Nexus & Extractors, away from threat
                    score = -dHub * 1.1;
                    if (threat) {
                        var dTh2 = Math.abs(cx - threat.x) + Math.abs(cy - threat.y);
                        score += Math.min(24, dTh2 * 0.35);
                    }
                }
                score -= getDangerAt(String(sw.team.id), cx, cy) * 5;
                candidates.push({ x: cx, y: cy, px: b.tile.x, py: b.tile.y, score: score });
                break; // Found a valid placement on this side of cable b
            }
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

function hasActiveGoalNear(sw, gx, gy, minDist) {
    if (!sw || !sw.activePlans) return false;
    for (var i = 0; i < sw.activePlans.length; i++) {
        var p = sw.activePlans[i];
        if (!p) continue;
        if (Math.abs(p.goalX - gx) + Math.abs(p.goalY - gy) < minDist) return true;
    }
    return false;
}

function getMaxCablesForSwarm(sw) {
    if (!sw) return 180;
    var stg = sw.stage || 1;
    var nxCount = sw.nexuses ? sw.nexuses.length : 1;
    return Math.min(650, 110 + stg * 100 + nxCount * 65);
}

function countNewCableTilesInPath(path, team) {
    if (!path || path.length === 0) return 0;
    var n = 0;
    for (var i = 0; i < path.length; i++) {
        if (!isOwnCableAt(path[i].x, path[i].y, team) && isTileEmptyForCable(path[i].x, path[i].y)) {
            n++;
        }
    }
    return n;
}

function findNearestWalkableNear(gx, gy, team, maxR) {
    if (isTileEmptyForCable(gx, gy)) return { x: gx, y: gy };
    var rad = maxR || 4;
    for (var r = 1; r <= rad; r++) {
        for (var dy = -r; dy <= r; dy++) {
            for (var dx = -r; dx <= r; dx++) {
                if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
                var tx = gx + dx;
                var ty = gy + dy;
                if (isTileEmptyForCable(tx, ty)) return { x: tx, y: ty };
            }
        }
    }
    return null;
}

function collectOpenFrontierCables(sw) {
    var frontier = [];
    if (!sw || !sw.cables) return frontier;
    var stride = Math.max(1, Math.floor(sw.cables.length / 80));
    for (var i = 0; i < sw.cables.length; i += stride) {
        var cb = sw.cables[i];
        if (!cb || cb.dead || !cb.tile) continue;
        var cx = cb.tile.x;
        var cy = cb.tile.y;
        var openDirs = 0;
        for (var d = 0; d < 4; d++) {
            var nx = cx + DIRS4[d].dx;
            var ny = cy + DIRS4[d].dy;
            if (isTileEmptyForCable(nx, ny) && !wouldForm2x2Cable(nx, ny, sw.team)) {
                openDirs++;
            }
        }
        if (openDirs > 0) {
            var dNx = minDistToList(cx, cy, sw.nexuses);
            frontier.push({ x: cx, y: cy, dNx: dNx, openDirs: openDirs });
        }
    }
    return frontier;
}

function sproutFrontierCable(sw) {
    if (!sw || sw.nexuses.length === 0) return false;
    var tid = String(sw.team.id);
    var hub = sw.nexuses[0];
    var enemy = (hub && hub.tile) ? findNearestEnemyObjective(sw.team, hub.tile.x, hub.tile.y) : null;
    var frontier = collectOpenFrontierCables(sw);
    if (frontier.length === 0) return false;

    // Sort outer tips first so spreading relentlessly pushes outward across the map!
    frontier.sort(function(a, b) { return b.dNx - a.dNx; });
    var pickPool = Math.min(frontier.length, 10);
    var startIdx = Math.floor(Math.random() * pickPool);

    for (var tries = 0; tries < pickPool; tries++) {
        var tip = frontier[(startIdx + tries) % pickPool];
        var bestDir = -1;
        var bestScore = -999999;
        for (var d = 0; d < 4; d++) {
            var nx = tip.x + DIRS4[d].dx;
            var ny = tip.y + DIRS4[d].dy;
            if (!isTileEmptyForCable(nx, ny)) continue;
            if (wouldForm2x2Cable(nx, ny, sw.team)) continue;
            // Straight-line continuation bonus (cable directly behind tip -> crisp PCB traces!)
            var bx = tip.x - DIRS4[d].dx;
            var by = tip.y - DIRS4[d].dy;
            var straightBonus = isOwnFerroAt(bx, by, sw.team) ? 6.0 : 0.0;
            var outward = minDistToList(nx, ny, sw.nexuses) - tip.dNx;
            var sc = straightBonus + outward * 3.5 - getDangerAt(tid, nx, ny) * 4.0 + Math.random() * 1.5;
            if (enemy) {
                var prevD = Math.abs(enemy.x - tip.x) + Math.abs(enemy.y - tip.y);
                var nextD = Math.abs(enemy.x - nx) + Math.abs(enemy.y - ny);
                sc += (prevD - nextD) * 4.0;
            }
            if (sc > bestScore) {
                bestScore = sc;
                bestDir = d;
            }
        }
        if (bestDir >= 0) {
            var gx = tip.x + DIRS4[bestDir].dx;
            var gy = tip.y + DIRS4[bestDir].dy;
            if (placeFerroBlock(fRefs.cable, sw.team, gx, gy, tip.x, tip.y)) {
                return true;
            }
        }
    }
    return false;
}

function planSingleBus(sw, forceKind) {
    var nxCount = sw.nexuses.length;
    var hub = sw.nexuses[Math.floor(Math.random() * nxCount)] || sw.nexuses[0];
    if (!hub || hub.dead || !hub.tile) hub = sw.nexuses[0];
    if (!hub || hub.dead || !hub.tile) return false;

    var stg = sw.stage;
    var maxExtractors = Math.min(12, 3 + stg + nxCount);

    // Priority 1: Clean A* Nano-Cable highway directly to the nearest unclaimed ore vein!
    if ((!forceKind || forceKind === "ore") && sw.extractors.length < maxExtractors) {
        var ore = findUnclaimedOreCluster(sw, hub.tile.x, hub.tile.y, 30 + stg * 12);
        if (ore && !hasActiveGoalNear(sw, ore.x, ore.y, 5)) {
            // If an existing cable already touches this ore vein, cap it immediately with an Extractor!
            if (canPlaceFootprint(2, ore.x, ore.y, sw.team) && hasAdjacentOwnFerroForFootprint(2, ore.x, ore.y, sw.team)) {
                if (placeFerroBlock(fRefs.extractor, sw.team, ore.x, ore.y, hub.tile.x, hub.tile.y)) {
                    return true;
                }
            }
            var anc = getBestAnchorNear(sw, ore.x, ore.y);
            if (anc) {
                var path = findAStarCablePath(anc.x, anc.y, ore.x, ore.y, sw.team, 380);
                if (path && countNewCableTilesInPath(path, sw.team) >= 1) {
                    sw.activePlans.push({
                        kind: "ore",
                        path: path,
                        stepIdx: 0,
                        startX: anc.px,
                        startY: anc.py,
                        goalX: ore.x,
                        goalY: ore.y,
                        capBlock: fRefs.extractor
                    });
                    return true;
                }
            }
        }
    }

    // Priority 2: Disciplined frontline bus (with automatic multi-angle flanking around cliffs/walls!)
    if ((!forceKind || forceKind === "frontline") && (stg >= 2 || sw.extractors.length >= 1 || sw.cables.length >= 4)) {
        var enemy = findNearestEnemyObjective(sw.team, hub.tile.x, hub.tile.y);
        if (enemy) {
            var fAnc = getBestAnchorNear(sw, enemy.x, enemy.y);
            if (fAnc) {
                var dx = enemy.x - fAnc.x;
                var dy = enemy.y - fAnc.y;
                var dist = Math.sqrt(dx * dx + dy * dy);
                if (dist > 10) {
                    var baseAng = Math.atan2(dy, dx);
                    var hasFront = false;
                    for (var pi = 0; pi < sw.activePlans.length; pi++) {
                        if (sw.activePlans[pi] && sw.activePlans[pi].kind === "frontline") { hasFront = true; break; }
                    }
                    var fanOffsets = hasFront
                        ? [0.48, -0.48, 0.96, -0.96, 0]
                        : [0, 0.48, -0.48, 0.96, -0.96];
                    var pushTiles = Math.min(20, Math.max(8, dist * 0.52));
                    for (var fi = 0; fi < fanOffsets.length; fi++) {
                        var laneAng = baseAng + fanOffsets[fi];
                        var rawGx = Math.max(4, Math.min(Vars.world.width() - 5, Math.round(fAnc.x + Math.cos(laneAng) * pushTiles)));
                        var rawGy = Math.max(4, Math.min(Vars.world.height() - 5, Math.round(fAnc.y + Math.sin(laneAng) * pushTiles)));
                        var openGoal = findNearestWalkableNear(rawGx, rawGy, sw.team, 4);
                        if (!openGoal || hasActiveGoalNear(sw, openGoal.x, openGoal.y, 5)) continue;
                        var fPath = findAStarCablePath(fAnc.x, fAnc.y, openGoal.x, openGoal.y, sw.team, 340);
                        if (fPath && countNewCableTilesInPath(fPath, sw.team) >= 2) {
                            var capTur = (sw.turrets.length < 1 + stg * 2 + nxCount) ? fRefs.railTurret
                                : ((sw.teslaPylons.length < 1 + stg + nxCount) ? fRefs.teslaPylon : null);
                            sw.activePlans.push({
                                kind: "frontline",
                                path: fPath,
                                stepIdx: 0,
                                startX: fAnc.px,
                                startY: fAnc.py,
                                goalX: openGoal.x,
                                goalY: openGoal.y,
                                capBlock: capTur
                            });
                            return true;
                        }
                    }
                }
            }
        }
    }

    // Priority 3: True Outward Frontier Expansion (extends outer cable tips 10..20 tiles deeper into unclaimed map space!)
    var frontier = collectOpenFrontierCables(sw);
    if (frontier.length > 0) {
        frontier.sort(function(a, b) { return b.dNx - a.dNx; });
        var w = Vars.world.width();
        var h = Vars.world.height();
        var maxTries = Math.min(8, frontier.length);
        for (var tr = 0; tr < maxTries; tr++) {
            var pickOuter = (tr < 5 && Math.random() < 0.70);
            var tipIdx = pickOuter
                ? Math.floor(Math.random() * Math.min(frontier.length, 10))
                : Math.floor(Math.random() * frontier.length);
            var tip = frontier[tipIdx];
            if (!tip) continue;

            // Compute outward vector away from hub (or random quadrant if right next to hub)
            var odx = tip.x - hub.tile.x;
            var ody = tip.y - hub.tile.y;
            var outAng = (odx === 0 && ody === 0) ? (Math.random() * Math.PI * 2) : Math.atan2(ody, odx);
            var tryAngs = [outAng, outAng + 0.72, outAng - 0.72, Math.random() * Math.PI * 2];

            for (var ai = 0; ai < tryAngs.length; ai++) {
                var reach = 10 + Math.floor(Math.random() * 11);
                var rawX = Math.max(4, Math.min(w - 5, Math.round(tip.x + Math.cos(tryAngs[ai]) * reach)));
                var rawY = Math.max(4, Math.min(h - 5, Math.round(tip.y + Math.sin(tryAngs[ai]) * reach)));
                var goal2 = findNearestWalkableNear(rawX, rawY, sw.team, 4);
                if (!goal2 || hasActiveGoalNear(sw, goal2.x, goal2.y, 5)) continue;
                var bPath = findAStarCablePath(tip.x, tip.y, goal2.x, goal2.y, sw.team, 240);
                if (bPath && countNewCableTilesInPath(bPath, sw.team) >= 2) {
                    sw.activePlans.push({
                        kind: "frontier",
                        path: bPath,
                        stepIdx: 0,
                        startX: tip.x,
                        startY: tip.y,
                        goalX: goal2.x,
                        goalY: goal2.y,
                        capBlock: null
                    });
                    return true;
                }
            }
        }
    }

    // Priority 4 (Bootstrap): Initial cardinal rays straight out of Nexus perimeter!
    var startDir = Math.floor(Math.random() * 4);
    for (var d = 0; d < 4; d++) {
        var dirIdx = (startDir + d) % 4;
        var bx = hub.tile.x + DIRS4[dirIdx].dx * 2;
        var by = hub.tile.y + DIRS4[dirIdx].dy * 2;
        var reach0 = 9 + Math.floor(Math.random() * 7);
        var gx2 = Math.max(4, Math.min(Vars.world.width() - 5, hub.tile.x + DIRS4[dirIdx].dx * reach0));
        var gy2 = Math.max(4, Math.min(Vars.world.height() - 5, hub.tile.y + DIRS4[dirIdx].dy * reach0));
        var openB = findNearestWalkableNear(gx2, gy2, sw.team, 3);
        if (!openB || hasActiveGoalNear(sw, openB.x, openB.y, 5)) continue;
        if (!isTileWalkableForCable(bx, by, sw.team)) continue;
        var bPath0 = findAStarCablePath(bx, by, openB.x, openB.y, sw.team, 180);
        if (bPath0 && countNewCableTilesInPath(bPath0, sw.team) >= 2) {
            sw.activePlans.push({
                kind: "branch",
                path: bPath0,
                stepIdx: 0,
                startX: hub.tile.x,
                startY: hub.tile.y,
                goalX: openB.x,
                goalY: openB.y,
                capBlock: null
            });
            return true;
        }
    }
    return false;
}

function planNextHighway(sw) {
    if (!sw || sw.nexuses.length === 0) return false;
    if (!sw.activePlans) sw.activePlans = [];
    var stg = sw.stage;
    var maxCables = getMaxCablesForSwarm(sw);
    if (sw.cables.length >= maxCables) return false;

    // 1 single fragile cable bus in Stage 1, 2 parallel buses in Stage 2, 3 parallel buses in Stage 3+!
    var maxPlans = (stg <= 1) ? 1 : ((stg >= 3) ? 3 : 2);
    var added = false;
    var attempts = 0;
    while (sw.activePlans.length < maxPlans && attempts < 4) {
        attempts++;
        if (planSingleBus(sw, null)) {
            added = true;
        } else {
            break;
        }
    }
    return added;
}

function advanceActiveHighway(sw) {
    if (!sw || sw.nexuses.length === 0) return false;
    if (!sw.activePlans) sw.activePlans = [];
    var totalGrown = 0;
    var maxCables = getMaxCablesForSwarm(sw);

    // Stage 1 only heals 1 severed cable per pulse (Stage 2+ heals up to 2)
    if (tryHealSeveredCable(sw)) totalGrown++;
    if (sw.stage >= 2 && tryHealSeveredCable(sw)) totalGrown++;

    // Ensure every Nexus sprouts perimeter Nano-Cable stubs (1 in Stage 1, 2 in Stage 2+)
    var targetStubs = (sw.stage <= 1) ? 1 : 2;
    for (var ni = 0; ni < sw.nexuses.length; ni++) {
        var hub = sw.nexuses[ni];
        if (!hub || hub.dead || !hub.tile) continue;
        var adjCnt = 0;
        for (var dc = 0; dc < 4; dc++) {
            if (isOwnCableAt(hub.tile.x + DIRS4[dc].dx * 2, hub.tile.y + DIRS4[dc].dy * 2, sw.team)) {
                adjCnt++;
            }
        }
        if (adjCnt < targetStubs) {
            for (var d = 0; d < 4 && adjCnt < targetStubs; d++) {
                var nx = hub.tile.x + DIRS4[d].dx * 2;
                var ny = hub.tile.y + DIRS4[d].dy * 2;
                if (isTileEmptyForCable(nx, ny) && placeFerroBlock(fRefs.cable, sw.team, nx, ny, hub.tile.x, hub.tile.y)) {
                    adjCnt++;
                    totalGrown++;
                }
            }
        }
    }

    // Step active buses (1 tile/bus in S1-S3, 2 tiles/bus in S4)!
    var stepsPerBus = (sw.stage >= 4) ? 2 : 1;
    for (var pi = sw.activePlans.length - 1; pi >= 0; pi--) {
        var plan = sw.activePlans[pi];
        if (!plan || !plan.path) {
            sw.activePlans.splice(pi, 1);
            continue;
        }
        var grown = 0;
        var aborted = false;
        var prevX = plan.startX;
        var prevY = plan.startY;
        if (plan.stepIdx > 0 && plan.stepIdx - 1 < plan.path.length) {
            prevX = plan.path[plan.stepIdx - 1].x;
            prevY = plan.path[plan.stepIdx - 1].y;
        }

        while (plan.stepIdx < plan.path.length && grown < stepsPerBus) {
            var step = plan.path[plan.stepIdx++];
            if (isOwnCableAt(step.x, step.y, sw.team)) {
                prevX = step.x;
                prevY = step.y;
                continue;
            }
            if (!isTileEmptyForCable(step.x, step.y)) {
                aborted = true;
                break;
            }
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
                aborted = true;
                break;
            }
            if (wouldForm2x2Cable(step.x, step.y, sw.team) && countAdjacentCables(step.x, step.y, sw.team) >= 3) {
                continue;
            }
            if (placeFerroBlock(fRefs.cable, sw.team, step.x, step.y, prevX, prevY)) {
                prevX = step.x;
                prevY = step.y;
                grown++;
                totalGrown++;
            } else {
                aborted = true;
                break;
            }
        }

        if (aborted) {
            sw.activePlans.splice(pi, 1);
        } else if (plan.stepIdx >= plan.path.length) {
            if (plan.capBlock && canPlaceFootprint(plan.capBlock.size || 2, plan.goalX, plan.goalY, sw.team)) {
                placeFerroBlock(plan.capBlock, sw.team, plan.goalX, plan.goalY, prevX, prevY);
            }
            sw.activePlans.splice(pi, 1);
        }
    }

    // Frontier Fallback: if no bus placed a cable this pulse, sprout straight outward so spreading NEVER stalls!
    if (totalGrown === 0 && sw.cables.length < maxCables) {
        var extra = (sw.stage >= 3) ? 2 : 1;
        for (var ex = 0; ex < extra; ex++) {
            if (sproutFrontierCable(sw)) totalGrown++;
        }
    }
    if (sw.activePlans.length === 0 && sw.cables.length < maxCables) {
        planNextHighway(sw);
    }
    return totalGrown > 0;
}

function macroExpandOneOrgan(sw) {
    var stg = sw.stage;

    // Stage 1 is deliberately bare-bones & vulnerable: ONLY 1 Printer and 1 weak Tesla Pylon (no Walls, Rail Turrets, Smelters, Vaults, or Mines)!
    var maxPrinters = (stg <= 1) ? 1 : Math.min(3, stg);
    var maxSmelters = (stg <= 1) ? 0 : Math.min(2, 1 + Math.floor(stg / 3));
    var maxVaults = (stg <= 1) ? 0 : ((stg >= 3) ? 2 : 1);
    var maxProcessors = (stg >= 2) ? (stg >= 4 ? 2 : 1) : 0;
    var maxOverclockCores = (stg >= 2) ? (stg >= 4 ? 2 : 1) : 0;
    var maxAirHangars = (stg >= 2) ? (stg >= 4 ? 2 : 1) : 0;
    var maxSiegeWorks = (stg >= 2) ? (stg >= 4 ? 2 : 1) : 0;
    var maxDroneBays = (stg >= 2) ? (stg >= 4 ? 2 : 1) : 0;
    var maxFoundries = (stg >= 3) ? (stg >= 4 ? 2 : 1) : 0;
    var maxOrbitalUplinks = (stg >= 3) ? (stg >= 4 ? 2 : 1) : 0;
    var maxPhaseBreachers = (stg >= 3) ? (stg >= 4 ? 2 : 1) : 0;
    var maxTurrets = (stg <= 1) ? 0 : Math.min(6, stg * 2 - 1);
    var maxTeslas = (stg <= 1) ? 1 : Math.min(4, stg);
    var maxIon = (stg >= 3) ? Math.min(2, stg - 2) : 0;
    var maxShields = (stg >= 2) ? Math.min(3, stg - 1) : 0;
    var maxJammers = (stg >= 2) ? Math.min(2, stg - 1) : 0;
    var maxLidars = (stg >= 2) ? (stg >= 4 ? 2 : 1) : 0;
    var maxWarpGates = (stg >= 2) ? 2 : 0;
    var maxWalls = (stg <= 1) ? 0 : Math.min(8, stg * 2);
    var maxMines = (stg <= 1) ? 0 : Math.min(8, stg * 2);
    var maxNexuses = (stg >= 2) ? Math.min(4, stg) : 1;

    // 1. Stage 1+: Core Industry — 1 Modular Printer in S1; Smelters & Silos unlock in Stage 2+!
    if (sw.printers.length < maxPrinters && (sw.extractors.length >= 1 || sw.cables.length >= 6)) {
        var pSpot = findSmartOrganSpot(sw, fRefs.printer, "backline", sw.printers, 6);
        if (pSpot && placeFerroBlock(fRefs.printer, sw.team, pSpot.x, pSpot.y, pSpot.px, pSpot.py)) return true;
    }
    if (stg >= 2 && fRefs.smelter && sw.smelters.length < maxSmelters && (sw.extractors.length >= 1 || sw.cables.length >= 6)) {
        var smSpot = findSmartOrganSpot(sw, fRefs.smelter, "backline", sw.smelters, 7);
        if (smSpot && placeFerroBlock(fRefs.smelter, sw.team, smSpot.x, smSpot.y, smSpot.px, smSpot.py)) return true;
    }
    if (stg >= 2 && fRefs.matterVault && sw.matterVaults.length < maxVaults && sw.cables.length >= 8) {
        var mvSpot = findSmartOrganSpot(sw, fRefs.matterVault, "backline", sw.matterVaults, 8);
        if (mvSpot && placeFerroBlock(fRefs.matterVault, sw.team, mvSpot.x, mvSpot.y, mvSpot.px, mvSpot.py)) return true;
    }

    // 2. Perimeter Defense (1 weak Tesla Pylon in S1 after 8+ cables; Rail Turrets unlock at Stage 2+)
    if (fRefs.teslaPylon && sw.teslaPylons.length < maxTeslas && (sw.cables.length >= 8 || stg >= 2)) {
        var tpSpot = findSmartOrganSpot(sw, fRefs.teslaPylon, sw.teslaPylons.length === 0 ? "backline" : "frontline", sw.teslaPylons, 7);
        if (tpSpot && placeFerroBlock(fRefs.teslaPylon, sw.team, tpSpot.x, tpSpot.y, tpSpot.px, tpSpot.py)) return true;
    }
    if (stg >= 2 && sw.turrets.length < maxTurrets) {
        var tSpot = findSmartOrganSpot(sw, fRefs.railTurret, "frontline", sw.turrets, 7);
        if (tSpot && placeFerroBlock(fRefs.railTurret, sw.team, tSpot.x, tSpot.y, tSpot.px, tSpot.py)) return true;
    }

    // 3. Stage 2+: Von Neumann Recursive Infrastructure (Processors, Matter Forge, Blueprint Lab; Dyson Relays at S3+) & Unit Factories!
    if (stg >= 2 && fRefs.processor && sw.processors.length < maxProcessors) {
        var prSpot = findSmartOrganSpot(sw, fRefs.processor, "backline", sw.processors, 8);
        if (prSpot && placeFerroBlock(fRefs.processor, sw.team, prSpot.x, prSpot.y, prSpot.px, prSpot.py)) return true;
    }
    if (stg >= 2 && fRefs.matterForge && sw.matterForges.length < Math.min(2, stg - 1)) {
        var mfSpot = findSmartOrganSpot(sw, fRefs.matterForge, "frontline", sw.matterForges, 10);
        if (mfSpot && placeFerroBlock(fRefs.matterForge, sw.team, mfSpot.x, mfSpot.y, mfSpot.px, mfSpot.py)) return true;
    }
    if (stg >= 2 && fRefs.blueprintLab && sw.blueprintLabs.length < (stg >= 4 ? 2 : 1)) {
        var bpSpot = findSmartOrganSpot(sw, fRefs.blueprintLab, "backline", sw.blueprintLabs, 10);
        if (bpSpot && placeFerroBlock(fRefs.blueprintLab, sw.team, bpSpot.x, bpSpot.y, bpSpot.px, bpSpot.py)) {
            showFerroAlert("[#5ce1ff]Ferro-Swarm built a Reverse-Engineering Matrix at (" + bpSpot.x + ", " + bpSpot.y + ")![]");
            return true;
        }
    }
    if (stg >= 3 && fRefs.dysonRelay && sw.dysonRelays.length < Math.min(3, stg - 1)) {
        var dySpot = findSmartOrganSpot(sw, fRefs.dysonRelay, "backline", sw.dysonRelays, 11);
        if (dySpot && placeFerroBlock(fRefs.dysonRelay, sw.team, dySpot.x, dySpot.y, dySpot.px, dySpot.py)) {
            if (sw.dysonRelays.length >= 1) {
                showFerroAlert("[#ffd86c]Ferro-Swarm linked an Orbital Dyson Relay at (" + dySpot.x + ", " + dySpot.y + ")![]");
            }
            return true;
        }
    }
    if (stg >= 2 && fRefs.nanoHive && sw.nanoHives.length < (stg >= 4 ? 2 : 1)) {
        var nhSpot = findSmartOrganSpot(sw, fRefs.nanoHive, "frontline", sw.nanoHives, 9);
        if (nhSpot && placeFerroBlock(fRefs.nanoHive, sw.team, nhSpot.x, nhSpot.y, nhSpot.px, nhSpot.py)) return true;
    }
    if (stg >= 2 && fRefs.airHangar && sw.airHangars.length < maxAirHangars) {
        var ahSpot = findSmartOrganSpot(sw, fRefs.airHangar, "backline", sw.airHangars, 7);
        if (ahSpot && placeFerroBlock(fRefs.airHangar, sw.team, ahSpot.x, ahSpot.y, ahSpot.px, ahSpot.py)) return true;
    }
    if (stg >= 2 && fRefs.siegeWorks && sw.siegeWorks.length < maxSiegeWorks) {
        var swSpot = findSmartOrganSpot(sw, fRefs.siegeWorks, "backline", sw.siegeWorks, 7);
        if (swSpot && placeFerroBlock(fRefs.siegeWorks, sw.team, swSpot.x, swSpot.y, swSpot.px, swSpot.py)) return true;
    }
    if (stg >= 2 && fRefs.overclockCore && sw.overclockCores.length < maxOverclockCores) {
        var ocSpot = findSmartOrganSpot(sw, fRefs.overclockCore, "backline", sw.overclockCores, 8);
        if (ocSpot && placeFerroBlock(fRefs.overclockCore, sw.team, ocSpot.x, ocSpot.y, ocSpot.px, ocSpot.py)) return true;
    }
    if (stg >= 2 && fRefs.droneBay && sw.droneBays.length < maxDroneBays) {
        var dbSpot = findSmartOrganSpot(sw, fRefs.droneBay, "backline", sw.droneBays, 8);
        if (dbSpot && placeFerroBlock(fRefs.droneBay, sw.team, dbSpot.x, dbSpot.y, dbSpot.px, dbSpot.py)) return true;
    }
    if (stg >= 2 && fRefs.jammer && sw.jammers.length < maxJammers) {
        var jmSpot = findSmartOrganSpot(sw, fRefs.jammer, "frontline", sw.jammers, 12);
        if (jmSpot && placeFerroBlock(fRefs.jammer, sw.team, jmSpot.x, jmSpot.y, jmSpot.px, jmSpot.py)) return true;
    }
    if (stg >= 2 && fRefs.lidarSpire && sw.lidarSpires.length < maxLidars) {
        var ldSpot = findSmartOrganSpot(sw, fRefs.lidarSpire, "backline", sw.lidarSpires, 12);
        if (ldSpot && placeFerroBlock(fRefs.lidarSpire, sw.team, ldSpot.x, ldSpot.y, ldSpot.px, ldSpot.py)) return true;
    }
    if (stg >= 2 && fRefs.shieldProjector && sw.shieldProjectors.length < maxShields) {
        var shZone = (sw.shieldProjectors.length === 0) ? "backline" : "frontline";
        var shSpot = findSmartOrganSpot(sw, fRefs.shieldProjector, shZone, sw.shieldProjectors, 14);
        if (shSpot && placeFerroBlock(fRefs.shieldProjector, sw.team, shSpot.x, shSpot.y, shSpot.px, shSpot.py)) return true;
    }

    // 4. Stage 3+: Heavy Assembly Foundry, Chronos Acceleration Spire, Orbital Drop Uplink & Subspace Phase Breacher!
    if (stg >= 3 && sw.foundries.length < maxFoundries) {
        var fSpot = findSmartOrganSpot(sw, fRefs.foundry, "backline", sw.foundries, 7);
        if (fSpot && placeFerroBlock(fRefs.foundry, sw.team, fSpot.x, fSpot.y, fSpot.px, fSpot.py)) return true;
    }
    if (stg >= 3 && fRefs.chronosPylon && sw.chronosPylons.length < (stg >= 4 ? 2 : 1)) {
        var chSpot = findSmartOrganSpot(sw, fRefs.chronosPylon, "backline", sw.chronosPylons, 12);
        if (chSpot && placeFerroBlock(fRefs.chronosPylon, sw.team, chSpot.x, chSpot.y, chSpot.px, chSpot.py)) return true;
    }
    if (stg >= 3 && fRefs.orbitalUplink && sw.orbitalUplinks.length < maxOrbitalUplinks) {
        var ouSpot = findSmartOrganSpot(sw, fRefs.orbitalUplink, "backline", sw.orbitalUplinks, 9);
        if (ouSpot && placeFerroBlock(fRefs.orbitalUplink, sw.team, ouSpot.x, ouSpot.y, ouSpot.px, ouSpot.py)) {
            showFerroAlert("[#ffaa3b]Ferro-Swarm constructed an Orbital Drop Uplink at (" + ouSpot.x + ", " + ouSpot.y + ")![]");
            return true;
        }
    }
    if (stg >= 3 && fRefs.phaseBreacher && sw.phaseBreachers.length < maxPhaseBreachers) {
        var pbSpot = findSmartOrganSpot(sw, fRefs.phaseBreacher, "backline", sw.phaseBreachers, 9);
        if (pbSpot && placeFerroBlock(fRefs.phaseBreacher, sw.team, pbSpot.x, pbSpot.y, pbSpot.px, pbSpot.py)) {
            showFerroAlert("[#5ce1ff]Ferro-Swarm activated a Subspace Phase Breacher at (" + pbSpot.x + ", " + pbSpot.y + ")![]");
            return true;
        }
    }

    // 5. Stage 2+: Outpost Ferro-Nexus Expansion (leapfrogs from any active Nexus across distinct sectors!)
    if (stg >= 2 && sw.nexuses.length < maxNexuses && sw.remoteExpandCd <= 0) {
        var hub0 = sw.nexuses[Math.floor(Math.random() * sw.nexuses.length)] || sw.nexuses[0];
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
                sw.remoteExpandCd = (stg >= 3) ? 18.0 : 22.0;
                showFerroAlert("[#5ce1ff]Ferro-Swarm deployed an Outpost Nexus at (" + nSpot.x + ", " + nSpot.y + ")![]");
                return true;
            }
        }
    }

    // 6. Stage 2+: Quantum Phase-Warp Gates, Stage 3+ Orbital Ion Cannons, Stage 4+ Singularity Rail Cannons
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
    if (stg >= 4 && fRefs.singularityCannon && sw.singularityCannons.length < 2) {
        var scSpot = findSmartOrganSpot(sw, fRefs.singularityCannon, "frontline", sw.singularityCannons, 13);
        if (scSpot && placeFerroBlock(fRefs.singularityCannon, sw.team, scSpot.x, scSpot.y, scSpot.px, scSpot.py)) return true;
    }

    // 7. Stage 4: Singularity Titan Bay (1 per Swarm)
    if (stg >= 4 && config.bossesEnabled() && sw.singularityBays.length < 1 && fRefs.singularityBay) {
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
    if (dataPackets.length >= 52) return;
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
        speed: 5.2 + sw.stage * 0.7,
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
                fabProgById[pk.targetId] = Math.min(1.0, fabProgById[pk.targetId] + 0.08);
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
        countUnitSafe(team, fRefs.volt) + countUnitSafe(team, fRefs.constructor) +
        countUnitSafe(team, fRefs.strider) + countUnitSafe(team, fRefs.harvester) +
        countUnitSafe(team, fRefs.hacker) + countUnitSafe(team, fRefs.disassembler) +
        countUnitSafe(team, fRefs.wraith) + countUnitSafe(team, fRefs.reaper) +
        countUnitSafe(team, fRefs.prism) + countUnitSafe(team, fRefs.aegis) +
        countUnitSafe(team, fRefs.tachyon) + countUnitSafe(team, fRefs.overseer) +
        countUnitSafe(team, fRefs.colossus) + countUnitSafe(team, fRefs.archon);
}

function spawnFerroUnit(sw, ut, x, y, fwSpawnShield) {
    if (!sw || !ut) return null;
    try {
        var u = ut.spawn(sw.team, x, y);
        if (u) {
            ensureFerroUnitAI(u);
            var vnM = ferroVn.getRecursiveMultipliers(sw.team);
            ferroVn.stampUnitMark(u, vnM.gen, false, null);
            // Stage 1 units deploy completely unshielded so starter turrets shred them easily!
            if (sw.stage >= 2 && typeof u.shield === "number") {
                var genBonus = (vnM.gen > 1) ? (vnM.gen - 1) * 40 : 0;
                var alloy = ((sw.smelters ? sw.smelters.length : 0) * 35 + (fwSpawnShield || 0) + genBonus) * vnM.shieldMult;
                if (alloy > 0) {
                    var maxShield = Math.max(45, (u.maxHealth || 300) * 0.28);
                    u.shield = Math.max(u.shield, Math.min(maxShield, alloy));
                }
            }
        }
        return u;
    } catch (eSp) {
        return null;
    }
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
    var arcDmg = 22 + stg * 9;
    var hasOver = (sw.overclockTime > 0);
    var canArc = (stg >= 2 && sw.nexusArcCd <= 0);
    if (canArc) sw.nexusArcCd = 2.4;

    for (var ni = 0; ni < sw.nexuses.length; ni++) {
        var nb = sw.nexuses[ni];
        if (!nb || nb.dead) continue;

        // 1. Anti-Creep EMP Sterilization (small radius in S1, full 120px in S2+)
        try {
            if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
                creepMod.scrubCreepRadius(nb.x, nb.y, stg <= 1 ? 64 : 120, team, false);
            }
        } catch (eCr) {}

        // 2. Stage 1 Nexus has only minimal trickle self-repair (4 HP/s) and NO building repair or point-defense arcs!
        if (stg <= 1) {
            if (nb.health < nb.maxHealth) nb.heal(4);
            continue;
        }

        // Stage 2+: Built-in Nano-Repair Pulse (gentle self-heal + repairs up to 2 damaged Ferro buildings within 104px)
        if (nb.health < nb.maxHealth) nb.heal(hasOver ? 20 : 12);
        var repaired = 0;
        var repPools = [
            sw.shieldProjectors, sw.jammers, sw.lidarSpires, sw.turrets, sw.teslaPylons, sw.ionCannons,
            sw.singularityCannons, sw.chronosPylons, sw.nanoHives,
            sw.printers, sw.airHangars, sw.siegeWorks, sw.foundries,
            sw.smelters, sw.processors, sw.overclockCores, sw.matterVaults,
            sw.orbitalUplinks, sw.phaseBreachers, sw.walls
        ];
        for (var p = 0; p < repPools.length && repaired < 2; p++) {
            var arr = repPools[p];
            if (!arr) continue;
            for (var j = 0; j < arr.length && repaired < 2; j++) {
                var tb = arr[j];
                if (!tb || tb.dead || tb.health >= tb.maxHealth) continue;
                var dxR = tb.x - nb.x;
                var dyR = tb.y - nb.y;
                if (dxR * dxR + dyR * dyR <= 104 * 104) {
                    tb.heal(hasOver ? 30 : 18);
                    repaired++;
                }
            }
        }

        // 3. Stage 2+ Point-Defense Arc + EMP Shock against up to 2 hostiles invading within 132px (every 2.4s)!
        if (canArc && typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
            var zapped = 0;
            Units.nearbyEnemies(team, nb.x - 132, nb.y - 132, 264, 264, cons(function(eu) {
                if (zapped >= 2 || !eu || eu.dead) return;
                try {
                    eu.damage(arcDmg);
                    if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 110);
                    if (siphonBeams.length < 22) {
                        siphonBeams.push({ x1: nb.x, y1: nb.y, x2: eu.x, y2: eu.y, alpha: 0.9, repair: false });
                    }
                    zapped++;
                } catch (eZap) {}
            }));
            if (zapped > 0 && empRings.length < 16) {
                empRings.push({ x: nb.x, y: nb.y, radius: 14, maxRadius: 132, alpha: 0.95, amber: hasOver });
            }

            // 4. Stage 3+ Home Defense Phase-Recall Scramble: if Nexus is under direct assault (< 80% HP),
            //    phase-recall up to 4 Ferro combat units straight home & fire a defensive EMP pulse!
            if (stg >= 3 && zapped > 0 && nb.health < nb.maxHealth * 0.80 && sw.defenseRecallCd <= 0 && Groups && Groups.unit) {
                var recalled = 0;
                var rxN = nb.x;
                var ryN = nb.y;
                Groups.unit.each(cons(function(u) {
                    if (recalled >= 4 || !u || u.dead || u.team !== team) return;
                    if (!isFerroUnitType(u.type) || u.type === fRefs.drone || u.type === fRefs.nanobot ||
                        u.type === fRefs.colossus || u.type === fRefs.archon) return;
                    var dux = u.x - rxN;
                    var duy = u.y - ryN;
                    if (dux * dux + duy * duy < 180 * 180) return; // already defending nearby
                    var rAng = recalled * 1.45 + Math.random() * 0.4;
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
                    sw.defenseRecallCd = 16.0;
                    sw.warpsCount = (sw.warpsCount || 0) + recalled;
                    audioMod.playArcZap(rxN, ryN);
                    Units.nearbyEnemies(team, rxN - 160, ryN - 160, 320, 320, cons(function(eu2) {
                        if (!eu2 || eu2.dead) return;
                        eu2.damage(45 + stg * 10);
                        if (fRefs.shocked && eu2.apply) eu2.apply(fRefs.shocked, 160);
                    }));
                }
            }
        }
    }

    // Tesla Pylons also actively sterilize Neoplasm Creep within 80px (Stage 2+)!
    if (stg >= 2 && creepMod && typeof creepMod.scrubCreepRadius === "function") {
        for (var ti = 0; ti < sw.teslaPylons.length; ti++) {
            var tp = sw.teslaPylons[ti];
            if (tp && !tp.dead) {
                try { creepMod.scrubCreepRadius(tp.x, tp.y, 80, team, false); } catch (eTc) {}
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

    // Flux Overclock Cores passively charge System Overclock Surge (machine counterpart to Adrenal Fermenter!)
    if (sw.overclockCores && sw.overclockCores.length > 0) {
        addOverclockCharge(team, sw.overclockCores.length * 3.0 * dtSec);
    }

    // Extractors & Nano-Matter Silos inject animated Ore-Data Packets into the industrial factory grid!
    var pktSources = [];
    for (var exi = 0; exi < sw.extractors.length; exi++) pktSources.push(sw.extractors[exi]);
    for (var mvi = 0; mvi < sw.matterVaults.length; mvi++) pktSources.push(sw.matterVaults[mvi]);
    if (pktSources.length > 0 && Math.random() < 0.72) {
        var srcB = pktSources[Math.floor(Math.random() * pktSources.length)];
        var targets = [];
        for (var a = 0; a < sw.singularityBays.length; a++) targets.push(sw.singularityBays[a]);
        for (var b = 0; b < sw.foundries.length; b++) targets.push(sw.foundries[b]);
        for (var ah = 0; ah < sw.airHangars.length; ah++) targets.push(sw.airHangars[ah]);
        for (var sg = 0; sg < sw.siegeWorks.length; sg++) targets.push(sw.siegeWorks[sg]);
        for (var c = 0; c < sw.printers.length; c++) targets.push(sw.printers[c]);
        for (var d = 0; d < sw.droneBays.length; d++) targets.push(sw.droneBays[d]);
        for (var sm = 0; sm < sw.smelters.length; sm++) targets.push(sw.smelters[sm]);
        for (var pc = 0; pc < sw.processors.length; pc++) targets.push(sw.processors[pc]);
        if (targets.length > 0) {
            var dst = targets[Math.floor(Math.random() * targets.length)];
            var isAmb = (dst.block === fRefs.foundry || dst.block === fRefs.singularityBay ||
                dst.block === fRefs.siegeWorks || dst.block === fRefs.smelter);
            dispatchOrePacket(sw, srcB, dst, isAmb);
        }
    }

    var fw = ferroApex.getFirmwareBonus(team);
    var vnMult = ferroVn.getRecursiveMultipliers(team);
    var syn = ferroApex.getTerrainSynergy(team);
    var cryoMult = (syn && syn.cryo) ? 1.18 : 1.0;
    var smelterMult = 1.0 + Math.min(0.20, (sw.smelters ? sw.smelters.length : 0) * 0.10);
    var rawEco = (1.0 + Math.min(0.30, sw.extractors.length * 0.05 + (nxCount - 1) * 0.05))
        * smelterMult * fw.printMult * vnMult.fabMult * cryoMult * (sw.overclockTime > 0 ? 1.18 : 1.0);
    var ecoBonus = (stg <= 1) ? Math.min(1.15, rawEco) : Math.min(stg >= 4 ? 2.05 : 1.70, rawEco);

    // Stage 1 has a tiny 3-unit cap (fragile early game); Stage 2-4 scale smoothly up to 48 max!
    var procCnt = sw.processors ? sw.processors.length : 0;
    var totalCap = (stg <= 1) ? 3
        : (stg >= 4 ? Math.min(48, 28 + nxCount * 3 + procCnt * 2 + vnMult.unitCapBonus)
            : (8 + stg * 4 + nxCount * 2 + vnMult.unitCapBonus));
    var curTotal = countTotalFerroUnits(team);

    // Stage 2+: Von Neumann Universal Constructor Launch (no self-replicating probes during vulnerable Stage 1!)
    if (stg >= 2 && fRefs.constructor && curTotal < totalCap) {
        var consCap = Math.min(4, 1 + Math.floor(vnMult.gen / 2) + (vnMult.constructorCapBonus || 0));
        if (countUnitSafe(team, fRefs.constructor) < consCap) {
            var nx0 = sw.nexuses[0];
            if (nx0 && !nx0.dead) {
                var cid = "cons_" + String(nx0.id);
                fabProgById[cid] = (fabProgById[cid] || 0) + (dtSec / 22.0) * ecoBonus;
                if (fabProgById[cid] >= 1.0) {
                    fabProgById[cid] = 0;
                    if (spawnFerroUnit(sw, fRefs.constructor, nx0.x, nx0.y, fw.spawnShield)) {
                        curTotal++;
                        if (empRings.length < 16) {
                            empRings.push({ x: nx0.x, y: nx0.y, radius: 8, maxRadius: 44, alpha: 0.9, amber: true });
                        }
                    }
                }
            }
        }
    }

    // Salvage Reinvestment: spend 140 Salvage (22s cooldown, respects army cap!) to deploy a 2-unit strike pair!
    if (stg >= 2 && sw.salvage >= 140 && sw.salvageDropCd <= 0 && curTotal + 2 <= totalCap) {
        var dropNode = (sw.warpGates.length > 0) ? sw.warpGates[sw.warpGates.length - 1] : sw.nexuses[nxCount - 1];
        if (dropNode && !dropNode.dead) {
            var dropU1 = (stg >= 4 && fRefs.tachyon) ? fRefs.tachyon : ((stg >= 3 && fRefs.wraith) ? fRefs.wraith : fRefs.strider);
            var dropU2 = (stg >= 4 && fRefs.aegis) ? fRefs.aegis : ((stg >= 3 && fRefs.disassembler) ? fRefs.disassembler : fRefs.harvester);
            if (dropU1 && dropU2) {
                sw.salvage -= 140;
                sw.salvageDropCd = 22.0;
                if (spawnFerroUnit(sw, dropU1, dropNode.x + 12, dropNode.y, fw.spawnShield)) curTotal++;
                if (spawnFerroUnit(sw, dropU2, dropNode.x - 12, dropNode.y, fw.spawnShield)) curTotal++;
                if (empRings.length < 16) {
                    empRings.push({ x: dropNode.x, y: dropNode.y, radius: 10, maxRadius: 68, alpha: 1.0, amber: true });
                }
            }
        }
    }

    // Track T5 Boss count & 110s respawn cooldown (1 Titan at 1 Nexus; 1 Colossus + 1 Archon at 2+ Nexuses!)
    var bossMax = (stg >= 4 && config.bossesEnabled()) ? (nxCount >= 2 ? 2 : 1) : 0;
    var colCount = countUnitSafe(team, fRefs.colossus);
    var archCount = countUnitSafe(team, fRefs.archon);
    var bossCount = colCount + archCount;
    if (sw.prevBossAlive && bossCount === 0) sw.bossCd = 110;
    sw.prevBossAlive = bossCount > 0;

    // Stage 4: Singularity Titan Bay assembly (deploys Ferro-Colossus AND Ferro-Archon!)
    if (stg >= 4 && config.bossesEnabled() && sw.singularityBays.length > 0 && bossCount < bossMax && sw.bossCd <= 0 && (fRefs.colossus || fRefs.archon)) {
        var bay = sw.singularityBays[0];
        if (bay && !bay.dead) {
            var bid = String(bay.id);
            var bayMult = ecoBonus * (hasNearbyTeslaRelay(sw, bay) ? 1.18 : 1.0);
            fabProgById[bid] = (fabProgById[bid] || 0) + (dtSec / 34.0) * bayMult;
            if (fabProgById[bid] >= 1.0) {
                fabProgById[bid] = 0;
                var titanType = (colCount === 0 && fRefs.colossus)
                    ? fRefs.colossus
                    : ((archCount === 0 && fRefs.archon) ? fRefs.archon : fRefs.colossus);
                if (titanType && spawnFerroUnit(sw, titanType, bay.x, bay.y, fw.spawnShield)) {
                    bossCount++;
                    audioMod.playBossRoar(bay.x, bay.y);
                    empRings.push({ x: bay.x, y: bay.y, radius: 14, maxRadius: 140, alpha: 1.0, amber: true });
                }
            }
        }
    }

    var reapCap = (stg >= 4) ? Math.min(6, 3 + Math.floor(nxCount / 2)) : Math.min(4, stg);
    var disasmCap = (stg >= 2 || vnMult.gen >= 2) ? Math.min(4, 1 + Math.floor(stg / 2)) : 0;
    var wraithCap = (stg >= 3) ? Math.min(4, 1 + stg - 2) : 0;
    var tachCap = (stg >= 3) ? (stg >= 4 ? Math.min(3, 1 + Math.floor(nxCount / 2)) : 1) : 0;
    var prismCap = (stg >= 4) ? Math.min(5, 3 + Math.floor(nxCount / 2)) : Math.min(3, Math.max(1, stg - 1));
    var aegisCap = (stg >= 4) ? Math.min(4, 2 + Math.floor(nxCount / 2)) : 1;
    var overCap = (stg >= 4) ? (nxCount >= 2 ? 2 : 1) : 0;
    var hackerCap = (stg >= 2) ? Math.min(4, stg) : 0;
    var miteCap = (stg <= 1) ? 4 : Math.min(10, 4 + stg + nxCount);
    var voltCap = (stg <= 1) ? 3 : Math.min(7, 2 + stg);
    var striderCap = (stg >= 2) ? Math.min(7, 2 + stg + Math.floor(nxCount / 2)) : 0;
    var harvCap = (stg >= 2) ? Math.min(6, 1 + stg) : 0;

    // Stage 3+: Heavy Assembly Foundries (Tachyon, Overseer, Aegis, Disassembler, Prism, Reaper!)
    if (stg >= 3 && sw.foundries.length > 0 && curTotal < totalCap) {
        for (var fi = 0; fi < sw.foundries.length; fi++) {
            var fb = sw.foundries[fi];
            if (!fb || fb.dead) continue;
            var fid = String(fb.id);
            var fMult = ecoBonus * (hasNearbyTeslaRelay(sw, fb) ? 1.20 : 1.0);
            fabProgById[fid] = (fabProgById[fid] || 0) + (dtSec / 21.0) * fMult;
            if (fabProgById[fid] >= 1.0) {
                fabProgById[fid] = 0;
                if (curTotal >= totalCap) continue;
                var roll = Math.random();
                if (stg >= 4 && fRefs.overseer && countUnitSafe(team, fRefs.overseer) < overCap && roll < 0.18) {
                    if (spawnFerroUnit(sw, fRefs.overseer, fb.x, fb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: fb.x, y: fb.y, radius: 10, maxRadius: 56, alpha: 0.95, amber: true });
                } else if (fRefs.tachyon && countUnitSafe(team, fRefs.tachyon) < tachCap && roll < 0.36 + fw.siegeBias) {
                    if (spawnFerroUnit(sw, fRefs.tachyon, fb.x, fb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: fb.x, y: fb.y, radius: 9, maxRadius: 50, alpha: 0.95, amber: true });
                } else if (fRefs.disassembler && countUnitSafe(team, fRefs.disassembler) < disasmCap && roll < 0.54) {
                    if (spawnFerroUnit(sw, fRefs.disassembler, fb.x, fb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: fb.x, y: fb.y, radius: 8, maxRadius: 46, alpha: 0.9, amber: true });
                } else if (fRefs.aegis && countUnitSafe(team, fRefs.aegis) < aegisCap && roll < 0.70 + fw.airBias) {
                    if (spawnFerroUnit(sw, fRefs.aegis, fb.x, fb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: fb.x, y: fb.y, radius: 8, maxRadius: 46, alpha: 0.9, amber: false });
                } else if (fRefs.prism && countUnitSafe(team, fRefs.prism) < prismCap && roll < 0.84) {
                    if (spawnFerroUnit(sw, fRefs.prism, fb.x, fb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: fb.x, y: fb.y, radius: 8, maxRadius: 44, alpha: 0.9, amber: false });
                } else if (fRefs.reaper && countUnitSafe(team, fRefs.reaper) < reapCap) {
                    if (spawnFerroUnit(sw, fRefs.reaper, fb.x, fb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: fb.x, y: fb.y, radius: 8, maxRadius: 42, alpha: 0.9, amber: true });
                }
            }
        }
    }

    // Stage 2+: Aero-Assembly Hangars (Dedicated Flying Fleet: Ferro-Hacker, Disassembler, Mite, S3+ Prism, S4 Aegis!)
    if (stg >= 2 && sw.airHangars.length > 0 && curTotal < totalCap) {
        for (var ahi = 0; ahi < sw.airHangars.length; ahi++) {
            var ahb = sw.airHangars[ahi];
            if (!ahb || ahb.dead) continue;
            var ahid = String(ahb.id);
            var ahMult = ecoBonus * (hasNearbyTeslaRelay(sw, ahb) ? 1.20 : 1.0);
            fabProgById[ahid] = (fabProgById[ahid] || 0) + (dtSec / 17.5) * ahMult;
            if (fabProgById[ahid] >= 1.0) {
                fabProgById[ahid] = 0;
                if (curTotal >= totalCap) continue;
                var aRoll = Math.random();
                if (fRefs.disassembler && countUnitSafe(team, fRefs.disassembler) < disasmCap && aRoll < 0.24) {
                    if (spawnFerroUnit(sw, fRefs.disassembler, ahb.x, ahb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: ahb.x, y: ahb.y, radius: 8, maxRadius: 42, alpha: 0.9, amber: true });
                } else if (fRefs.hacker && countUnitSafe(team, fRefs.hacker) < hackerCap && aRoll < 0.48) {
                    if (spawnFerroUnit(sw, fRefs.hacker, ahb.x, ahb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: ahb.x, y: ahb.y, radius: 7, maxRadius: 38, alpha: 0.9, amber: false });
                } else if (stg >= 3 && fRefs.prism && countUnitSafe(team, fRefs.prism) < prismCap && aRoll < 0.72) {
                    if (spawnFerroUnit(sw, fRefs.prism, ahb.x, ahb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: ahb.x, y: ahb.y, radius: 7, maxRadius: 40, alpha: 0.9, amber: false });
                } else if (stg >= 4 && fRefs.aegis && countUnitSafe(team, fRefs.aegis) < aegisCap && aRoll < 0.86) {
                    if (spawnFerroUnit(sw, fRefs.aegis, ahb.x, ahb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: ahb.x, y: ahb.y, radius: 8, maxRadius: 44, alpha: 0.9, amber: false });
                } else if (fRefs.mite && countUnitSafe(team, fRefs.mite) < miteCap) {
                    if (spawnFerroUnit(sw, fRefs.mite, ahb.x, ahb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: ahb.x, y: ahb.y, radius: 6, maxRadius: 32, alpha: 0.85, amber: false });
                }
            }
        }
    }

    // Stage 2+: Heavy Walker Works (Ground Siege Mechs: Volt, Strider, Harvester, Stage 3+ Wraith & Reaper!)
    if (stg >= 2 && sw.siegeWorks.length > 0 && curTotal < totalCap) {
        for (var swi = 0; swi < sw.siegeWorks.length; swi++) {
            var swb = sw.siegeWorks[swi];
            if (!swb || swb.dead) continue;
            var swid = String(swb.id);
            var swMult = ecoBonus * (hasNearbyTeslaRelay(sw, swb) ? 1.20 : 1.0);
            fabProgById[swid] = (fabProgById[swid] || 0) + (dtSec / 17.0) * swMult;
            if (fabProgById[swid] >= 1.0) {
                fabProgById[swid] = 0;
                if (curTotal >= totalCap) continue;
                var sRoll = Math.random();
                if (stg >= 3 && fRefs.wraith && countUnitSafe(team, fRefs.wraith) < wraithCap && sRoll < 0.28) {
                    if (spawnFerroUnit(sw, fRefs.wraith, swb.x, swb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: swb.x, y: swb.y, radius: 8, maxRadius: 40, alpha: 0.9, amber: false });
                } else if (stg >= 3 && fRefs.reaper && countUnitSafe(team, fRefs.reaper) < reapCap && sRoll < 0.56 + fw.siegeBias) {
                    if (spawnFerroUnit(sw, fRefs.reaper, swb.x, swb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: swb.x, y: swb.y, radius: 8, maxRadius: 42, alpha: 0.9, amber: true });
                } else if (fRefs.harvester && countUnitSafe(team, fRefs.harvester) < harvCap && sRoll < 0.78) {
                    if (spawnFerroUnit(sw, fRefs.harvester, swb.x, swb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: swb.x, y: swb.y, radius: 7, maxRadius: 36, alpha: 0.85, amber: true });
                } else if (fRefs.strider && countUnitSafe(team, fRefs.strider) < striderCap) {
                    if (spawnFerroUnit(sw, fRefs.strider, swb.x, swb.y, fw.spawnShield)) curTotal++;
                    empRings.push({ x: swb.x, y: swb.y, radius: 7, maxRadius: 36, alpha: 0.85, amber: true });
                }
            }
        }
    }

    // Stage 2+: Nano-Assembler Drone Bays (T1 Ferro-Drone salvage & battlefield welding fleet)
    if (stg >= 2 && sw.droneBays.length > 0 && fRefs.drone && curTotal < totalCap) {
        var droneCap = Math.min(4, 1 + stg);
        for (var di = 0; di < sw.droneBays.length; di++) {
            var db = sw.droneBays[di];
            if (!db || db.dead) continue;
            var did = String(db.id);
            var dMult = ecoBonus * (hasNearbyTeslaRelay(sw, db) ? 1.20 : 1.0);
            fabProgById[did] = (fabProgById[did] || 0) + (dtSec / 15.0) * dMult;
            if (fabProgById[did] >= 1.0) {
                fabProgById[did] = 0;
                if (countUnitSafe(team, fRefs.drone) < droneCap && curTotal < totalCap) {
                    if (spawnFerroUnit(sw, fRefs.drone, db.x, db.y, 0)) curTotal++;
                    empRings.push({ x: db.x, y: db.y, radius: 6, maxRadius: 30, alpha: 0.85, amber: false });
                }
            }
        }
    }

    // Stage 1+: Modular Printers (slow 21s cadence in S1 for fragile early game; 14.5s in S2+)
    var printerDur = (stg <= 1) ? 21.0 : 14.5;
    for (var pi = 0; pi < sw.printers.length; pi++) {
        var pb = sw.printers[pi];
        if (!pb || pb.dead) continue;
        var pid = String(pb.id);
        var pMult = ecoBonus * (hasNearbyTeslaRelay(sw, pb) ? 1.18 : 1.0);
        fabProgById[pid] = (fabProgById[pid] || 0) + (dtSec / printerDur) * pMult;
        if (fabProgById[pid] >= 1.0) {
            fabProgById[pid] = 0;
            if (curTotal >= totalCap) continue;
            var pRoll = Math.random();
            if (stg >= 2 && fRefs.hacker && countUnitSafe(team, fRefs.hacker) < hackerCap && pRoll < 0.20) {
                if (spawnFerroUnit(sw, fRefs.hacker, pb.x, pb.y, fw.spawnShield)) curTotal++;
                empRings.push({ x: pb.x, y: pb.y, radius: 6, maxRadius: 34, alpha: 0.85, amber: false });
            } else if (stg >= 2 && fRefs.harvester && countUnitSafe(team, fRefs.harvester) < harvCap && pRoll < 0.42) {
                if (spawnFerroUnit(sw, fRefs.harvester, pb.x, pb.y, fw.spawnShield)) curTotal++;
                empRings.push({ x: pb.x, y: pb.y, radius: 6, maxRadius: 34, alpha: 0.85, amber: true });
            } else if (stg >= 2 && fRefs.strider && countUnitSafe(team, fRefs.strider) < striderCap && pRoll < 0.66) {
                if (spawnFerroUnit(sw, fRefs.strider, pb.x, pb.y, fw.spawnShield)) curTotal++;
                empRings.push({ x: pb.x, y: pb.y, radius: 6, maxRadius: 34, alpha: 0.85, amber: true });
            } else if (fRefs.volt && countUnitSafe(team, fRefs.volt) < voltCap && pRoll < 0.84) {
                if (spawnFerroUnit(sw, fRefs.volt, pb.x, pb.y, fw.spawnShield)) curTotal++;
                empRings.push({ x: pb.x, y: pb.y, radius: 6, maxRadius: 30, alpha: 0.85, amber: false });
            } else if (fRefs.mite && countUnitSafe(team, fRefs.mite) < miteCap) {
                if (spawnFerroUnit(sw, fRefs.mite, pb.x, pb.y, fw.spawnShield)) curTotal++;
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
            if (empRings.length < 18) {
                empRings.push({ x: curShX, y: curShY, radius: 16, maxRadius: 155, alpha: 1.0, amber: false });
            }
            // CAPACITOR OVERLOAD EMP NOVA: breaking a Hard-Light Dome blasts enemies & vaporizes nearby Creep!
            try {
                if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
                    Units.nearbyEnemies(curShTeam, curShX - 140, curShY - 140, 280, 280, cons(function(eu) {
                        if (!eu || eu.dead) return;
                        eu.damage(55);
                        if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 150);
                    }));
                }
                if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
                    creepMod.scrubCreepRadius(curShX, curShY, 130, curShTeam, false);
                }
            } catch (eNova) {}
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
        var syn = ferroApex.getTerrainSynergy(sw.team);
        var fwSh = ferroApex.getFirmwareBonus(sw.team).shieldRegenMult || 1.0;
        var cryoSh = ((syn && syn.cryo) ? 1.25 : 1.0) * fwSh;
        var maxHp = (sw.stage >= 4) ? 1750 : 1100;
        var regen = ((sw.stage >= 4) ? 38 : 24) * cryoSh * (sw.overclockTime > 0 ? 1.4 : 1.0);
        var teamDomes = [];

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
                teamDomes.push(st);
            }
        }

        // LINKED HARD-LIGHT SHIELD MATRIX: healthier domes share reserve capacitor energy to damaged domes!
        if (teamDomes.length >= 2) {
            for (var d1 = 0; d1 < teamDomes.length; d1++) {
                var lowD = teamDomes[d1];
                if (lowD.hp >= lowD.maxHp * 0.90) continue;
                for (var d2 = 0; d2 < teamDomes.length; d2++) {
                    if (d1 === d2) continue;
                    var hiD = teamDomes[d2];
                    if (hiD.hp > lowD.hp + 120) {
                        var xfer = Math.min(20 * dtSec, (hiD.hp - lowD.hp) * 0.22);
                        hiD.hp -= xfer * 0.6;
                        lowD.hp = Math.min(lowD.maxHp, lowD.hp + xfer);
                    }
                }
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

        var cmdW = getTeamCmd(sw.team);
        var surgeBoost = (cmdW && cmdW.doctrine === "SURGE") ? 1.35 : 1.0;
        warpChargeByTeam[tid] = (warpChargeByTeam[tid] || 0) + (dtSec * surgeBoost) / 14.0;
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
            audioMod.playArcZap(dstNode.x, dstNode.y);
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
                    eu.damage(70);
                    if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 240);
                }));
                if (creepMod && typeof creepMod.scrubCreepRadius === "function") {
                    creepMod.scrubCreepRadius(mx, my, 96, mTeam, false);
                }
                if (empRings.length < 16) {
                    empRings.push({ x: mx, y: my, radius: 8, maxRadius: 82, alpha: 1.0, amber: false });
                }
                audioMod.playArcZap(mx, my);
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
        var slvMult = ferroApex.getFirmwareBonus(u.team).salvageMult || 1.0;

        // 1. Harvest nearest Salvage Node within 200px of the flying Ferro-Drone!
        for (var si = salvageNodes.length - 1; si >= 0; si--) {
            var sn = salvageNodes[si];
            var dx = sn.x - u.x;
            var dy = sn.y - u.y;
            if (dx * dx + dy * dy <= 200 * 200) {
                sw.salvage = Math.min(sw.salvageCap || 600, (sw.salvage || 0) + Math.round(sn.value * slvMult));
                addOverclockCharge(u.team, sn.value * 0.9);
                if (siphonBeams.length < 22) {
                    siphonBeams.push({ x1: sn.x, y1: sn.y, x2: u.x, y2: u.y, alpha: 1.0, repair: false });
                }
                salvageNodes.splice(si, 1);
                return;
            }
        }

        // 2. Actively weld nearest damaged Ferro structure within 155px!
        var pools = [
            sw.nexuses, sw.shieldProjectors, sw.jammers, sw.lidarSpires, sw.singularityBays, sw.foundries,
            sw.airHangars, sw.siegeWorks, sw.orbitalUplinks, sw.phaseBreachers,
            sw.smelters, sw.processors, sw.overclockCores, sw.matterVaults,
            sw.turrets, sw.teslaPylons, sw.ionCannons, sw.printers, sw.walls
        ];
        for (var p = 0; p < pools.length; p++) {
            var arr = pools[p];
            if (!arr) continue;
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
            var slvM = ferroApex.getFirmwareBonus(sw.team).salvageMult || 1.0;
            for (var n = 0; n < sw.nexuses.length; n++) {
                var nb = sw.nexuses[n];
                if (!nb || nb.dead) continue;
                var dx = nb.x - sn.x;
                var dy = nb.y - sn.y;
                if (dx * dx + dy * dy <= 280 * 280) {
                    sw.salvage = Math.min(sw.salvageCap || 600, (sw.salvage || 0) + Math.round(sn.value * slvM));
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
// PLAYER FERRO-SWARM COMMAND CONTROLS & TAP TARGETING
// =============================================================================
function getLocalPlayerTeam() {
    try {
        if (Vars.player && typeof Vars.player.team === "function") return Vars.player.team();
    } catch (e1) {}
    try {
        if (Vars.state && Vars.state.rules) return Vars.state.rules.defaultTeam;
    } catch (e2) {}
    return null;
}

function hasPlayerFerroNexus() {
    var pt = getLocalPlayerTeam();
    if (!pt) return false;
    var sw = teamSwarms[String(pt.id)];
    return !!(sw && sw.nexuses && sw.nexuses.length > 0);
}

function getPlayerFerroCommand() {
    var pt = getLocalPlayerTeam();
    var c = getTeamCmd(pt);
    var ping = pt ? ferroApex.getManualStrikeTarget(pt) : null;
    return {
        autoExpand: c.autoExpand,
        doctrine: c.doctrine,
        pingArmed: pingStrikeArmed,
        pingRemSec: ping ? Math.ceil(ping.timer) : 0
    };
}

function togglePlayerAutoExpand() {
    var pt = getLocalPlayerTeam();
    if (!pt) return true;
    var c = getTeamCmd(pt);
    c.autoExpand = !c.autoExpand;
    showFerroAlert(c.autoExpand
        ? "[#5ce1ff]FERRO COMMAND:[] Autonomous expansion [#6dffb3]ENABLED[]!"
        : "[#5ce1ff]FERRO COMMAND:[] Autonomous expansion [#ffaa3b]PAUSED[] (combat & fabrication remain active).");
    return c.autoExpand;
}

function cyclePlayerDoctrine() {
    var pt = getLocalPlayerTeam();
    if (!pt) return "BALANCED";
    var c = getTeamCmd(pt);
    if (c.doctrine === "BALANCED") c.doctrine = "SURGE";
    else if (c.doctrine === "SURGE") c.doctrine = "DEFEND";
    else c.doctrine = "BALANCED";
    scanSwarms();
    showFerroAlert("[#5ce1ff]FERRO DOCTRINE:[] Switched to [#ffaa3b]" + c.doctrine + "[] mode!");
    return c.doctrine;
}

function togglePingStrikeArmed() {
    if (!hasPlayerFerroNexus()) {
        pingStrikeArmed = false;
        return false;
    }
    pingStrikeArmed = !pingStrikeArmed;
    if (pingStrikeArmed) {
        showFerroAlert("[#5ce1ff]FERRO STRIKE PING ARMED:[] Tap any map tile to lock Kill-Sats, Orbital Drops & Phase Rifts!");
    } else {
        showFerroAlert("[lightgray]Ferro Strike Ping disarmed.[]");
    }
    return pingStrikeArmed;
}

function isPingStrikeArmed() {
    return pingStrikeArmed;
}

function handlePingStrikeTap(wx, wy) {
    var pt = getLocalPlayerTeam();
    if (!pt || !hasPlayerFerroNexus()) {
        pingStrikeArmed = false;
        return false;
    }
    pingStrikeArmed = false;
    var ok = ferroApex.setManualStrikeTarget(pt, wx, wy);
    if (ok) {
        var tx = Math.floor(wx / (Vars.tilesize || 8));
        var ty = Math.floor(wy / (Vars.tilesize || 8));
        showFerroAlert("[#ffaa3b]FERRO PRIORITY STRIKE LOCKED:[] (" + tx + ", " + ty + ") — Kill-Sats, Drops & Rifts vectoring!");
    }
    return ok;
}

function bindTapTargeting() {
    if (tapHooked || Vars.headless) return;
    tapHooked = true;
    try {
        Events.on(EventType.TapEvent, cons(function(ev) {
            if (!pingStrikeArmed || !ev || !ev.tile) return;
            if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isEditor()) return;
            handlePingStrikeTap(ev.tile.worldx(), ev.tile.worldy());
        }));
    } catch (eTap) {}
}

// =============================================================================
// COUNTERPLAY HOOKS (Orbital Sterilization Beacon + Quarantine Containment)
// =============================================================================
function damageShieldDomesAt(wx, wy, radiusPx, attackerTeam, dmg) {
    var broken = 0;
    var r2 = (radiusPx + FERRO_SHIELD_RADIUS * 0.5) * (radiusPx + FERRO_SHIELD_RADIUS * 0.5);
    for (var shId in shieldStates) {
        if (!Object.prototype.hasOwnProperty.call(shieldStates, shId)) continue;
        var st = shieldStates[shId];
        if (!st || st.brokenTimer > 0 || st.hp <= 0) continue;
        if (attackerTeam && st.team === attackerTeam) continue;
        var dx = st.x - wx;
        var dy = st.y - wy;
        if (dx * dx + dy * dy <= r2) {
            st.hp -= dmg;
            st.hitAlpha = 1.0;
            if (st.hp <= 0) {
                st.hp = 0;
                st.brokenTimer = FERRO_SHIELD_CD * 1.4;
                broken++;
                if (empRings.length < 18) {
                    empRings.push({ x: st.x, y: st.y, radius: 14, maxRadius: 135, alpha: 1.0, amber: true });
                }
            }
        }
    }
    return broken;
}

function triggerPlayerRecursiveBoost() {
    var pt = getLocalPlayerTeam();
    if (!pt || !hasPlayerFerroNexus()) return false;
    var sw = teamSwarms[String(pt.id)];
    if (!sw) return false;
    if ((sw.salvage || 0) < 120) {
        showFerroAlert("[#ffaa3b]Need 120 Matter/Salvage to compile burst Compute (current: " + Math.round(sw.salvage || 0) + ")![]");
        return false;
    }
    sw.salvage -= 120;
    ferroVn.addCompute(pt, 90);
    var vnS = ferroVn.getVnSummary(pt);
    showFerroAlert("[#ffd86c]RECURSIVE COMPILE BOOST:[] +90 TFLOPS injected into GEN " + (vnS ? vnS.gen : 1) + " Compute Matrix!");
    return true;
}

function onOrbitalSterilize(wx, wy, radiusPx, attackerTeam) {
    var shBroken = damageShieldDomesAt(wx, wy, radiusPx, attackerTeam, 2600);
    var res = ferroApex.disruptFerroAt(wx, wy, radiusPx, attackerTeam, 2.2);
    var vnRes = ferroVn.disruptVnAt(wx, wy, radiusPx, attackerTeam, 2.2);
    // Strip shields & shock hostile Ferro units in the orbital blast
    try {
        if (typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function" && attackerTeam) {
            Units.nearbyEnemies(attackerTeam, wx - radiusPx, wy - radiusPx, radiusPx * 2, radiusPx * 2, cons(function(eu) {
                if (!eu || eu.dead || !isFerroUnitType(eu.type)) return;
                if (typeof eu.shield === "number" && eu.shield > 0) eu.shield = 0;
                if (fRefs.shocked && eu.apply) eu.apply(fRefs.shocked, 320);
            }));
        }
    } catch (eOs) {}
    return {
        shieldsBroken: shBroken,
        mesh: res.mesh, cores: res.cores, rifts: res.rifts, worms: res.worms, hacks: res.hacks,
        dysonCancelled: vnRes.dysonCancelled, missionsReset: vnRes.missionsReset, computeDrained: vnRes.computeDrained
    };
}

function onContainmentPulse(wx, wy, radiusPx, cleanerTeam, power) {
    var pwr = power || 0.75;
    var shChip = damageShieldDomesAt(wx, wy, radiusPx, cleanerTeam, 180 * pwr);
    var res = ferroApex.disruptFerroAt(wx, wy, radiusPx, cleanerTeam, pwr);
    var vnRes = ferroVn.disruptVnAt(wx, wy, radiusPx, cleanerTeam, pwr);
    return {
        shieldsBroken: shChip,
        mesh: res.mesh, cores: res.cores, rifts: res.rifts, worms: res.worms, hacks: res.hacks,
        dysonCancelled: vnRes.dysonCancelled, missionsReset: vnRes.missionsReset, computeDrained: vnRes.computeDrained
    };
}

function cleanseFerroUnitOverride(u, amount) {
    return ferroApex.cleanseFerroSabotageUnit(u, amount);
}

function getUrgentFerroBanner(excludeTeam) {
    var vnBan = ferroVn.getUrgentVnBanner(excludeTeam);
    if (vnBan) return vnBan;
    return ferroApex.getUrgentApexBanner(excludeTeam);
}

var vnHelpersObj = null;
function getVnHelpers() {
    if (!vnHelpersObj) {
        vnHelpersObj = {
            isFerroUnitType: isFerroUnitType,
            ensureFerroUnitAI: function(u) { ensureFerroUnitAI(u, true); },
            placeFerroBlock: placeFerroBlock,
            canPlaceFootprint: canPlaceFootprint,
            hasOreUnder: hasOreUnder,
            findNearestEnemyObjective: findNearestEnemyObjective,
            getPriorityTargetForTeam: ferroApex.getPriorityTargetForTeam,
            onContainmentPulse: onContainmentPulse
        };
    }
    return vnHelpersObj;
}

// =============================================================================
// MAIN LIFECYCLE & 60 FPS CAMERA-CULLED ANIMATION RENDERER
// =============================================================================
function initFerro() {
    ensureRefs();
    bindEvents();
    bindTapTargeting();
}

function updateFerro() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;
    if (!config.ferroSwarmEnabled()) return;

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

    // Multiplayer clients run a lightweight read-only scan every 1.5s so cable clock-waves,
    // Hard-Light Shield Domes, Tesla arcs, Jammer rings, Dyson lattices, factory animations & HUD render cleanly!
    if (Vars.net && Vars.net.client()) {
        clientScanAccum += dt;
        if (clientScanAccum >= 1.5) {
            clientScanAccum = 0;
            scanSwarmsClient();
        }
        updateHardLightShields(dt);
        ferroApex.updateFerroApex(dt, teamSwarms, fRefs, isFerroBlock, isFerroUnitType, findNearestEnemyObjective, placeFerroBlock);
        ferroVn.updateFerroVn(dt, teamSwarms, fRefs, getVnHelpers());
        return;
    }

    // Hard-Light Shield Projector Domes animate & intercept smoothly on host
    updateHardLightShields(dt);

    // Ferro-Swarm Apex Systems (Nano-Mesh floor, Firmware, Hijacking, Jammers, LIDAR, Kill-Sats, Orbital Drops, Rifts)
    ferroApex.updateFerroApex(dt, teamSwarms, fRefs, isFerroBlock, isFerroUnitType, findNearestEnemyObjective, placeFerroBlock);

    // Von Neumann Recursive Self-Improvement Engine (Compute/Generations, Constructors, Retrofits, Blueprints, Disassembly, Modular Merge/Split, Dyson Lattice!)
    ferroVn.updateFerroVn(dt, teamSwarms, fRefs, getVnHelpers());

    ensureRefs();
    if (!hooksBound) bindEvents();
    if (!tapHooked) bindTapTargeting();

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

    // A* Nano-Cable highway advancement (slow 1.20s single-bus in Stage 1; fast 0.60s multi-bus in Stage 2+!)
    if (stepAccum >= 0.60) {
        stepAccum = 0;
        for (var tidS in teamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(teamSwarms, tidS)) continue;
            var swS = teamSwarms[tidS];
            if (!getTeamCmd(swS.team).autoExpand) continue;
            if (swS.stage <= 1) {
                swS._s1StepSkip = !swS._s1StepSkip;
                if (swS._s1StepSkip) continue;
            }
            advanceActiveHighway(swS);
        }
    }

    // Bus planning + factory/organ construction (slow 5.2s in Stage 1; fast 2.6s in Stage 2+!)
    if (planAccum >= 2.6) {
        planAccum = 0;
        for (var tidP in teamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(teamSwarms, tidP)) continue;
            var swP = teamSwarms[tidP];
            if (!getTeamCmd(swP.team).autoExpand) continue;
            if (swP.stage <= 1) {
                swP._s1PlanSkip = !swP._s1PlanSkip;
                if (swP._s1PlanSkip) continue;
            }
            planNextHighway(swP);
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

    // Draw Nano-Mesh floor, Hack/Override rings, Nano-Worms, Orbital Drops, Subspace Rifts & Escape Seeds
    ferroApex.drawFerroApexEffects(teamSwarms);

    var hasAnySwarm = false;
    for (var k0 in teamSwarms) {
        if (Object.prototype.hasOwnProperty.call(teamSwarms, k0) && teamSwarms[k0].totalNodes > 0) {
            hasAnySwarm = true;
            break;
        }
    }
    if (!hasAnySwarm && salvageNodes.length === 0 && siphonBeams.length === 0 &&
        empRings.length === 0 && warpFlashes.length === 0 && buildAnims.length === 0 &&
        dataPackets.length === 0 && activeShields.length === 0) {
        ferroVn.drawFerroVnEffects(teamSwarms);
        return;
    }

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
                Draw.color(COL.steel);
                Draw.alpha(0.85);
                Lines.stroke(1.8);
                Lines.line(pb.x - 8, sweepY, pb.x + 8, sweepY);
                Draw.color(COL.cyn3);
                Draw.alpha(0.95);
                Fill.circle(headX, sweepY, 1.6);
                Draw.color(COL.cyn2);
                Draw.alpha(0.45);
                Lines.stroke(1.0);
                Lines.poly(pb.x, pb.y, 4, 2.5 + pProg * 4.5, 45);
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
                Draw.color(COL.cyn2);
                Draw.alpha(0.45 + pulse * 0.35);
                Lines.stroke(1.4 + sProg * 1.0);
                Lines.line(sb.x, sb.y + 13, sb.x, sb.y + 3);
                Lines.line(sb.x, sb.y - 13, sb.x, sb.y - 3);
                Lines.line(sb.x + 13, sb.y, sb.x + 3, sb.y);
                Lines.line(sb.x - 13, sb.y, sb.x - 3, sb.y);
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

            // 1g. Ferro-Tesla Overclock Pylons: Crackling Cyan Wireless Overclock Arcs to ALL Factories within 128px!
            var pylons = sw.teslaPylons || [];
            if (pylons.length > 0) {
                var boostPools = [
                    sw.printers, sw.airHangars, sw.siegeWorks, sw.foundries,
                    sw.droneBays, sw.smelters, sw.processors, sw.singularityBays
                ];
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

            // 1k. Plasma Arc Smelters: Pulsing Molten Alloy Crucible + Electrodes!
            var smelters = sw.smelters || [];
            for (var smi = 0; smi < smelters.length; smi++) {
                var smb = smelters[smi];
                if (!smb || smb.dead) continue;
                if (Math.abs(smb.x - camX) > hw || Math.abs(smb.y - camY) > hh) continue;
                Draw.color(COL.amb2);
                Draw.alpha(0.45 + pulse * 0.45);
                Fill.circle(smb.x, smb.y, 3.2 + pulse * 1.1);
                Draw.color(COL.amb3);
                Draw.alpha(0.75 + pulse * 0.25);
                Fill.circle(smb.x, smb.y, 1.6 + pulse * 0.5);
                if (Math.sin(tNow * 0.38 + smi * 1.7) > 0.45) {
                    Draw.color(COL.cyn3);
                    Draw.alpha(0.80);
                    Lines.stroke(1.1);
                    Lines.line(smb.x - 6.5, smb.y - 4, smb.x, smb.y);
                    Lines.line(smb.x + 6.5, smb.y + 4, smb.x, smb.y);
                }
            }

            // 1l. Quantum Logic Fabricators: Pulsing Cyan Processor Die + Firmware Ring!
            var procs = sw.processors || [];
            for (var pci = 0; pci < procs.length; pci++) {
                var pcb = procs[pci];
                if (!pcb || pcb.dead) continue;
                if (Math.abs(pcb.x - camX) > hw || Math.abs(pcb.y - camY) > hh) continue;
                Draw.color(COL.cyn2);
                Draw.alpha(0.45 + pulse * 0.40);
                Lines.stroke(1.3);
                Lines.poly(pcb.x, pcb.y, 4, 6.4 + pulse * 1.2, (tNow * 1.6 + pci * 45) % 360);
                Draw.color(COL.cyn3);
                Draw.alpha(0.70 + pulse * 0.30);
                Fill.rect(pcb.x, pcb.y, 3.2, 3.2);
            }

            // 1m. Flux Overclock Cores: Counter-Rotating Surge Flux Rings!
            var ocs = sw.overclockCores || [];
            var ocRatio = sw.overclockTime > 0 ? 1.0 : Math.min(1.0, (sw.overclockCharge || 0) / 100.0);
            for (var oci = 0; oci < ocs.length; oci++) {
                var ocb = ocs[oci];
                if (!ocb || ocb.dead) continue;
                if (Math.abs(ocb.x - camX) > hw || Math.abs(ocb.y - camY) > hh) continue;
                var ocSpd = 1.6 + ocRatio * 3.8;
                Draw.color(sw.overclockTime > 0 ? COL.amb2 : COL.cyn2);
                Draw.alpha(0.55 + pulse * 0.35);
                Lines.stroke(1.5);
                Lines.poly(ocb.x, ocb.y, 6, 7.2 + pulse * 1.0, (tNow * ocSpd) % 360);
                Draw.color(COL.amb3);
                Draw.alpha(0.55 + ocRatio * 0.45);
                Lines.stroke(1.2);
                Lines.poly(ocb.x, ocb.y, 4, 4.0 + ocRatio * 2.0, -(tNow * ocSpd * 1.4) % 360);
            }

            // 1n. Nano-Matter Silos: Live Salvage Reserve Bar!
            var vaults = sw.matterVaults || [];
            var slvFrac = Math.min(1.0, (sw.salvage || 0) / Math.max(1, sw.salvageCap || 600));
            for (var mvi = 0; mvi < vaults.length; mvi++) {
                var mvb = vaults[mvi];
                if (!mvb || mvb.dead) continue;
                if (Math.abs(mvb.x - camX) > hw || Math.abs(mvb.y - camY) > hh) continue;
                Draw.color(COL.cyn2);
                Draw.alpha(0.35 + slvFrac * 0.55);
                Lines.stroke(1.3);
                Lines.arc(mvb.x, mvb.y, 6.6, Math.max(0.08, slvFrac));
                Draw.color(COL.amb2);
                Draw.alpha(0.55 + pulse * 0.35);
                Fill.circle(mvb.x, mvb.y, 1.5 + slvFrac * 1.6);
            }

            // 1o. Aero-Assembly Hangars: Scrolling Launch Runway Chevrons + Cyan Progress Bar!
            var ahList = sw.airHangars || [];
            for (var ahi = 0; ahi < ahList.length; ahi++) {
                var ahb = ahList[ahi];
                if (!ahb || ahb.dead) continue;
                if (Math.abs(ahb.x - camX) > hw || Math.abs(ahb.y - camY) > hh) continue;
                var ahProg = fabProgById[String(ahb.id)] || 0;
                var chevOff = ((tNow * 0.14 + ahi * 2.0) % 10.0) - 5.0;
                Draw.color(COL.amb2);
                Draw.alpha(0.65 + pulse * 0.30);
                Lines.stroke(1.3);
                Lines.line(ahb.x - 4.5, ahb.y + chevOff - 2, ahb.x, ahb.y + chevOff + 2.5);
                Lines.line(ahb.x + 4.5, ahb.y + chevOff - 2, ahb.x, ahb.y + chevOff + 2.5);
                if (ahProg > 0.02) {
                    Draw.color(COL.dark);
                    Draw.alpha(0.75);
                    Fill.rect(ahb.x, ahb.y - 10, 18, 2.4);
                    Draw.color(COL.cyn2);
                    Draw.alpha(0.95);
                    Fill.rect(ahb.x - 9 + ahProg * 9, ahb.y - 10, ahProg * 18, 1.8);
                }
            }

            // 1p. Heavy Walker Works: Oscillating Welding Clamps + Amber Progress Bar!
            var swList = sw.siegeWorks || [];
            for (var swi = 0; swi < swList.length; swi++) {
                var swb = swList[swi];
                if (!swb || swb.dead) continue;
                if (Math.abs(swb.x - camX) > hw || Math.abs(swb.y - camY) > hh) continue;
                var swProg = fabProgById[String(swb.id)] || 0;
                var clamp = 4.5 + Math.sin(tNow * 0.14 + swi * 1.9) * 2.2;
                Draw.color(COL.steel);
                Draw.alpha(0.85);
                Lines.stroke(1.8);
                Lines.line(swb.x - clamp, swb.y - 5, swb.x - clamp, swb.y + 5);
                Lines.line(swb.x + clamp, swb.y - 5, swb.x + clamp, swb.y + 5);
                Draw.color(COL.amb3);
                Draw.alpha(0.75 + pulse * 0.25);
                Fill.circle(swb.x, swb.y, 1.8 + swProg * 1.6);
                if (swProg > 0.02) {
                    Draw.color(COL.dark);
                    Draw.alpha(0.75);
                    Fill.rect(swb.x, swb.y - 10, 18, 2.4);
                    Draw.color(COL.amb2);
                    Draw.alpha(0.95);
                    Fill.rect(swb.x - 9 + swProg * 9, swb.y - 10, swProg * 18, 1.8);
                }
            }

            // 1q. Orbital Drop Uplinks: Rotating Launch Telemetry Dish + Drop Readiness Arc!
            var ouList = sw.orbitalUplinks || [];
            var orbReady = Math.max(0.05, 1.0 - Math.min(1.0, (typeof sw.orbitalCd === "number" ? sw.orbitalCd : 18.0) / 38.0));
            for (var oui = 0; oui < ouList.length; oui++) {
                var oub = ouList[oui];
                if (!oub || oub.dead) continue;
                if (Math.abs(oub.x - camX) > hw || Math.abs(oub.y - camY) > hh) continue;
                var oAng = (tNow * 0.06 + oui * 1.5);
                Draw.color(COL.amb2);
                Draw.alpha(0.70 + pulse * 0.25);
                Lines.stroke(1.6);
                Lines.arc(oub.x, oub.y, 8.2, orbReady);
                Lines.line(oub.x, oub.y, oub.x + Math.cos(oAng) * 7.5, oub.y + Math.sin(oAng) * 7.5);
                Draw.color(COL.cyn3);
                Fill.circle(oub.x, oub.y, 1.8 + orbReady * 1.2);
            }

            // 1r. Subspace Phase Breachers: Counter-Rotating Hex Rift Prism + Rift Readiness Arc!
            var pbList = sw.phaseBreachers || [];
            var riftReady = Math.max(0.05, 1.0 - Math.min(1.0, (typeof sw.riftCd === "number" ? sw.riftCd : 24.0) / 48.0));
            for (var pbi = 0; pbi < pbList.length; pbi++) {
                var pbb = pbList[pbi];
                if (!pbb || pbb.dead) continue;
                if (Math.abs(pbb.x - camX) > hw || Math.abs(pbb.y - camY) > hh) continue;
                Draw.color(COL.cyn2);
                Draw.alpha(0.60 + pulse * 0.35);
                Lines.stroke(1.5);
                Lines.poly(pbb.x, pbb.y, 6, 7.6 + pulse * 1.1, (tNow * 2.1 + pbi * 40) % 360);
                Draw.color(COL.cyn3);
                Draw.alpha(0.80);
                Lines.arc(pbb.x, pbb.y, 9.6, riftReady);
                Fill.circle(pbb.x, pbb.y, 1.8 + riftReady * 1.4);
            }

            // 1s. EW Jammer Spires: Rotating Disruption Dish + Sweeping 152px Cyan Interference Pulse!
            var jmList = sw.jammers || [];
            for (var jmi = 0; jmi < jmList.length; jmi++) {
                var jmb = jmList[jmi];
                if (!jmb || jmb.dead) continue;
                if (Math.abs(jmb.x - camX) > hw + 152 || Math.abs(jmb.y - camY) > hh + 152) continue;
                var jWave = ((tNow * 0.015 + jmi * 0.37) % 1.0);
                Draw.color(COL.cyn2);
                Draw.alpha((1.0 - jWave) * 0.34);
                Lines.stroke(1.4);
                Lines.circle(jmb.x, jmb.y, 14 + jWave * 138);
                Draw.color(COL.cyn3);
                Draw.alpha(0.65 + pulse * 0.30);
                Lines.stroke(1.3);
                Lines.poly(jmb.x, jmb.y, 4, 6.0 + pulse * 1.2, -(tNow * 2.8 + jmi * 45) % 360);
            }

            // 1t. LIDAR Target Designators: Rotating Amber-Cyan Precision Optical Turret!
            var ldList = sw.lidarSpires || [];
            for (var ldi = 0; ldi < ldList.length; ldi++) {
                var ldb = ldList[ldi];
                if (!ldb || ldb.dead) continue;
                if (Math.abs(ldb.x - camX) > hw || Math.abs(ldb.y - camY) > hh) continue;
                var lAng = (tNow * 0.07 + ldi * 1.8);
                Draw.color(COL.amb2);
                Draw.alpha(0.75 + pulse * 0.25);
                Lines.stroke(1.5);
                Lines.circle(ldb.x, ldb.y, 6.2);
                Lines.line(ldb.x, ldb.y, ldb.x + Math.cos(lAng) * 7.8, ldb.y + Math.sin(lAng) * 7.8);
                Draw.color(COL.cyn3);
                Fill.circle(ldb.x, ldb.y, 1.8 + pulse * 0.8);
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
            Draw.color(COL.amb2);
            Draw.alpha(rem * 0.85);
            Lines.stroke(1.6 * rem + 0.4);
            Lines.line(ba.px, ba.py, ba.x, ba.y);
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
            Draw.color(COL.cyn2);
            Draw.alpha(0.18 + pulse * 0.12);
            Lines.stroke(1.0);
            Lines.poly(shSt.x, shSt.y, 6, shRad * 0.62, (tNow * 0.35) % 360);
        }
        // Linked Shield Matrix Capacitor Conduits between intact domes on the same team!
        if (activeShields.length >= 2) {
            for (var s1 = 0; s1 < activeShields.length; s1++) {
                var a1 = activeShields[s1];
                for (var s2 = s1 + 1; s2 < activeShields.length; s2++) {
                    var a2 = activeShields[s2];
                    if (a1.team !== a2.team) continue;
                    var dxM = a2.x - a1.x;
                    var dyM = a2.y - a1.y;
                    if (dxM * dxM + dyM * dyM > 420 * 420) continue;
                    Draw.color(COL.cyn2);
                    Draw.alpha(0.26 + pulse * 0.24);
                    Lines.stroke(1.5);
                    Lines.line(a1.x, a1.y, a2.x, a2.y);
                }
            }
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
    ferroVn.drawFerroVnEffects(teamSwarms);
}

function getSwarmSummary(team) {
    if (!team) return null;
    var tid = String(team.id);
    var sw = teamSwarms[tid];
    if (!sw) return null;
    var shCount = 0;
    for (var i = 0; i < activeShields.length; i++) {
        if (activeShields[i] && activeShields[i].team === team) shCount++;
    }
    var apex = ferroApex.getApexSummary(team) || {};
    var vn = ferroVn.getVnSummary(team) || {};
    var cmd = getTeamCmd(team);
    return {
        stage: sw.stage,
        gen: vn.gen || 1,
        mkTag: vn.mkTag || "Mk-I",
        compute: vn.compute || 0,
        computeRate: vn.computeRate || 0,
        nextComputeReq: vn.nextComputeReq || 95,
        patchTag: vn.patchTag || "",
        blueprints: vn.blueprints || 0,
        latestBlueprint: vn.latestBlueprint || "",
        synthActive: vn.synthActive || 0,
        dysonCharge: vn.dysonCharge || 0,
        rewrites: vn.rewrites || 0,
        retrofits: vn.retrofits || 0,
        daughterNexuses: vn.daughterNexuses || 0,
        constructorBuilds: vn.constructorBuilds || 0,
        synthClonesPrinted: vn.synthClonesPrinted || 0,
        merges: vn.merges || 0,
        splits: vn.splits || 0,
        disasmTicks: vn.disasmTicks || 0,
        dysonBeams: vn.dysonBeams || 0,
        nanobotReplications: vn.nanobotReplications || 0,
        archonPrints: vn.archonPrints || 0,
        chronoTicks: vn.chronoTicks || 0,
        faradayPulses: vn.faradayPulses || 0,
        salvage: sw.salvage,
        salvageCap: sw.salvageCap || 600,
        overclockCharge: Math.round(sw.overclockCharge || 0),
        overclockActive: sw.overclockTime > 0,
        nexuses: sw.nexuses.length,
        cables: sw.cables.length,
        extractors: sw.extractors.length,
        smelters: sw.smelters ? sw.smelters.length : 0,
        processors: sw.processors ? sw.processors.length : 0,
        overclockCores: sw.overclockCores ? sw.overclockCores.length : 0,
        matterVaults: sw.matterVaults ? sw.matterVaults.length : 0,
        matterForges: sw.matterForges ? sw.matterForges.length : 0,
        blueprintLabs: sw.blueprintLabs ? sw.blueprintLabs.length : 0,
        dysonRelays: sw.dysonRelays ? sw.dysonRelays.length : 0,
        chronosPylons: sw.chronosPylons ? sw.chronosPylons.length : 0,
        nanoHives: sw.nanoHives ? sw.nanoHives.length : 0,
        singularityCannons: sw.singularityCannons ? sw.singularityCannons.length : 0,
        printers: sw.printers.length,
        droneBays: sw.droneBays ? sw.droneBays.length : 0,
        airHangars: sw.airHangars ? sw.airHangars.length : 0,
        siegeWorks: sw.siegeWorks ? sw.siegeWorks.length : 0,
        foundries: sw.foundries.length,
        singularityBays: sw.singularityBays.length,
        orbitalUplinks: sw.orbitalUplinks ? sw.orbitalUplinks.length : 0,
        phaseBreachers: sw.phaseBreachers ? sw.phaseBreachers.length : 0,
        teslaPylons: sw.teslaPylons ? sw.teslaPylons.length : 0,
        ionCannons: sw.ionCannons ? sw.ionCannons.length : 0,
        shieldProjectors: sw.shieldProjectors ? sw.shieldProjectors.length : 0,
        warpGates: sw.warpGates ? sw.warpGates.length : 0,
        empMines: sw.empMines ? sw.empMines.length : 0,
        jammers: sw.jammers ? sw.jammers.length : 0,
        lidarSpires: sw.lidarSpires ? sw.lidarSpires.length : 0,
        cableZaps: cableZapsByTeam[tid] || 0,
        warpsCount: sw.warpsCount || 0,
        activeShields: shCount,
        activePlans: sw.activePlans ? sw.activePlans.length : 0,
        links: sw.cableLinks ? sw.cableLinks.length : 0,
        packets: dataPackets.length,
        totalNodes: sw.totalNodes,
        meshTiles: apex.meshTiles || 0,
        firmwareTiers: apex.firmwareTiers || 0,
        fwTag: apex.fwTag || "",
        bHacks: apex.bHacks || 0,
        uHacks: apex.uHacks || 0,
        drops: apex.drops || 0,
        rifts: apex.rifts || 0,
        worms: apex.worms || 0,
        seeds: apex.seeds || 0,
        satBeams: apex.satBeams || 0,
        phoenixRevives: apex.phoenixRevives || 0,
        staticArcs: apex.staticArcs || 0,
        interceptors: apex.interceptors || 0,
        voltBursts: apex.voltBursts || 0,
        wraithBlinks: apex.wraithBlinks || 0,
        tachyonStrikes: apex.tachyonStrikes || 0,
        jammedTurrets: apex.jammedTurrets || 0,
        jammedShots: apex.jammedShots || 0,
        lidarLocks: apex.lidarLocks || 0,
        fwActions: apex.fwActions || 0,
        hasLidarLock: !!apex.hasLidarLock,
        hasManualPing: !!apex.hasManualPing,
        activeSats: apex.activeSats || 0,
        activeChassis: apex.activeChassis || 0,
        activeRifts: apex.activeRifts || 0,
        activeDrops: apex.activeDrops || 0,
        synergy: apex.synergy || "",
        wavePhase: apex.wavePhase || "SURGE",
        autoExpand: cmd.autoExpand,
        doctrine: cmd.doctrine
    };
}

function getPrimaryFerroHudSummary() {
    var best = null;
    var bestNodes = -1;
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || sw.nexuses.length === 0) continue;
        if (sw.totalNodes > bestNodes) {
            bestNodes = sw.totalNodes;
            best = sw;
        }
    }
    if (!best) return null;
    var s = getSwarmSummary(best.team);
    if (!s) return null;
    var facTot = s.printers + s.smelters + s.processors + s.overclockCores + s.matterVaults +
        s.matterForges + s.blueprintLabs + s.dysonRelays + s.chronosPylons + s.nanoHives +
        s.airHangars + s.siegeWorks + s.foundries + s.orbitalUplinks + s.phaseBreachers;
    var fwStr = "[#5ce1ff]FW T" + s.firmwareTiers + (s.fwTag ? (" [" + s.fwTag + "]") : "") + "[]";
    var genPct = Math.min(99, Math.round((s.compute / Math.max(1, s.nextComputeReq)) * 100));
    var parts = [
        "[#ffd86c]FERRO GEN " + s.gen + " [" + s.mkTag + "][] [white](" + genPct + "% " + s.computeRate + " TF/s)[]",
        "Nx=" + s.nexuses + " Nodes=" + s.totalNodes + " Fac=" + facTot,
        fwStr
    ];
    if (s.patchTag) parts.push("[#ffd86c][" + s.patchTag + "][]");
    if (s.blueprints > 0) parts.push("[#5ce1ff]SYNTH:" + s.latestBlueprint + "(" + s.synthActive + ")[]");
    if (s.dysonRelays >= 2) parts.push("[#ffd86c]DYSON " + s.dysonCharge + "%[]");
    if (s.jammers > 0 || s.lidarSpires > 0) {
        parts.push("[#5ce1ff]EW=" + s.jammers + (s.hasLidarLock ? " LIDAR:LOCK" : (s.lidarSpires > 0 ? " LIDAR" : "")) + "[]");
    }
    if (s.activeSats > 0) parts.push("[#ffaa3b]Kill-Sats=" + s.activeSats + "[]");
    if (s.synergy) parts.push("[#82e0ff][" + s.synergy + "][]");
    return parts.join("  [gray]|[]  ");
}

function getLiveFerroBoss(excludeTeam) {
    if ((!fRefs.colossus && !fRefs.archon) || !Groups || !Groups.unit) return null;
    var found = null;
    Groups.unit.each(cons(function(u) {
        if (!u || u.dead) return;
        if (u.type !== fRefs.colossus && u.type !== fRefs.archon) return;
        if (excludeTeam && u.team === excludeTeam) return;
        if (!found || u.health > found.health) found = u;
    }));
    return found;
}

function exportPersistState() {
    var teamsOut = {};
    var hasAny = false;
    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        var sw = teamSwarms[tid];
        if (!sw || sw.totalNodes <= 0) continue;
        teamsOut[tid] = {
            stage: sw.stage,
            announcedStage: sw.announcedStage,
            elapsed: Math.round(sw.elapsed || 0),
            salvage: Math.round(sw.salvage || 0),
            overclockCharge: Math.round(sw.overclockCharge || 0),
            warpsCount: sw.warpsCount || 0
        };
        hasAny = true;
    }
    var apexData = ferroApex.exportApexPersist();
    var vnData = ferroVn.exportVnPersist();
    if (!hasAny && !apexData && !vnData) return null;
    return { teams: teamsOut, apex: apexData, vn: vnData };
}

var pendingPersistTeams = null;
function importPersistState(data) {
    if (!data || typeof data !== "object") return;
    if (data.apex) ferroApex.importApexPersist(data.apex);
    if (data.vn) ferroVn.importVnPersist(data.vn);
    if (data.teams) {
        pendingPersistTeams = data.teams;
        scanSwarms();
        for (var tid in data.teams) {
            if (!Object.prototype.hasOwnProperty.call(data.teams, tid)) continue;
            var sw = teamSwarms[tid];
            var saved = data.teams[tid];
            if (sw && saved) {
                sw.stage = Math.max(sw.stage, saved.stage || 1);
                sw.announcedStage = Math.max(sw.announcedStage, saved.announcedStage || sw.stage);
                sw.elapsed = Math.max(sw.elapsed || 0, saved.elapsed || 0);
                sw.salvage = Math.max(sw.salvage || 0, saved.salvage || 0);
                sw.overclockCharge = saved.overclockCharge || 0;
                sw.warpsCount = saved.warpsCount || 0;
            }
        }
    }
}

function resetWorld() {
    teamSwarms = {};
    pendingPersistTeams = null;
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
    lastCableZapByTeam = {};
    cableZapsByTeam = {};
    playerCmdByTeam = {};
    pingStrikeArmed = false;
    curShSt = null;
    curShTeam = null;
    scanAccum = 0;
    clientScanAccum = 0;
    stepAccum = 0;
    planAccum = 0;
    fabAccum = 0;
    salvageAccum = 0;
    shieldTickAccum = 0;
    mineTickAccum = 0;
    warpTickAccum = 0;
    droneTickAccum = 0;
    ferroApex.resetWorld();
    ferroVn.resetWorld();
}

module.exports = {
    initFerro: initFerro,
    updateFerro: updateFerro,
    drawFerroEffects: drawFerroEffects,
    getSwarmSummary: getSwarmSummary,
    getPrimaryFerroHudSummary: getPrimaryFerroHudSummary,
    getLiveFerroBoss: getLiveFerroBoss,
    hasPlayerFerroNexus: hasPlayerFerroNexus,
    getPlayerFerroCommand: getPlayerFerroCommand,
    togglePlayerAutoExpand: togglePlayerAutoExpand,
    cyclePlayerDoctrine: cyclePlayerDoctrine,
    togglePingStrikeArmed: togglePingStrikeArmed,
    isPingStrikeArmed: isPingStrikeArmed,
    handlePingStrikeTap: handlePingStrikeTap,
    triggerPlayerRecursiveBoost: triggerPlayerRecursiveBoost,
    onOrbitalSterilize: onOrbitalSterilize,
    onContainmentPulse: onContainmentPulse,
    cleanseFerroUnitOverride: cleanseFerroUnitOverride,
    getUrgentFerroBanner: getUrgentFerroBanner,
    exportPersistState: exportPersistState,
    importPersistState: importPersistState,
    invokeFerroGrid: invokeFerroGrid,
    scanSwarms: scanSwarms,
    scanSwarmsClient: scanSwarmsClient,
    resetWorld: resetWorld
};
