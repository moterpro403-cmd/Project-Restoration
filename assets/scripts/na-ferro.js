// Project Restoration - Autonomous Ferro-Swarm (Machine Neoplasm) Engine (v2.9.1)
// Copies and adapts biological Neoplasm's A* highway pathfinding, anti-2x2 artery discipline,
// severed-trunk self-healing, death-avoidance routing, and heartbeat packet propagation into
// an industrial grey-goo self-replicating machine swarm with full 60 FPS machinery animations!
// - 4-Stage Escalation: S1:Grid -> S2:Fabrication -> S3:Overclock -> S4:Singularity
// - Multi-bus A* Nano-Cable growth (Ore Highways, Frontline Chokepoints, Outpost Expansion)
// - Live Ore-Data Packets riding Nano-Cables from Extractors to Printers/Foundries/Singularity Bays
// - Full 60 FPS camera-culled animations: Nexus radar/rotor, Extractor spinning drill, Printer laser gantry,
//   Foundry arc-welders, Singularity Bay counter-rotating containment rings, construction wireframes & clock waves
// Strictly ES5 / Rhino / Android 14+ safe (pre-cached Colors, zero hot-loop allocations).

var colonyMod = require("na-colony");
var audioMod = require("na-audio");

var fRefs = {
    ready: false,
    nexus: null,
    cable: null,
    extractor: null,
    printer: null,
    foundry: null,
    singularityBay: null,
    railTurret: null,
    wall: null,
    mite: null,
    strider: null,
    reaper: null,
    aegis: null,
    colossus: null,
    shocked: null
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
    dark: null
};

var DIRS4 = [
    { dx: 1, dy: 0 },
    { dx: -1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: 0, dy: -1 }
];

var teamSwarms = {};      // tid -> swarm state
var salvageNodes = [];    // { x, y, value, life, maxLife }
var siphonBeams = [];     // { x1, y1, x2, y2, alpha }
var empRings = [];        // { x, y, radius, maxRadius, alpha, amber }
var buildAnims = [];      // { x, y, px, py, size, prog, dur }
var dataPackets = [];     // { path: [{x,y},...], idx, frac, speed, teamId, isAmber, targetId }
var fabProgById = {};     // buildingId -> 0..1 visible fabrication progress
var dangerCells = {};     // "tid:cx,cy" -> threat float (decays over time for death-avoidance routing)
var healHintsByTeam = {}; // tid -> [ { x, y, expire } ]

var scanAccum = 0;
var stepAccum = 0;
var planAccum = 0;
var fabAccum = 0;
var salvageAccum = 0;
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

function ensureColors() {
    if (COL.ready || typeof Color === "undefined") return;
    try {
        COL.cyn0  = Color.valueOf("1b5978");
        COL.cyn1  = Color.valueOf("2c8db5");
        COL.cyn2  = Color.valueOf("5ce1ff");
        COL.cyn3  = Color.valueOf("ccf8ff");
        COL.amb1  = Color.valueOf("d9731e");
        COL.amb2  = Color.valueOf("ffaa3b");
        COL.amb3  = Color.valueOf("ffe8a3");
        COL.steel = Color.valueOf("a5abbd");
        COL.brz   = Color.valueOf("a69a86");
        COL.dark  = Color.valueOf("252731");
        COL.ready = true;
    } catch (e) {}
}

function ensureRefs() {
    ensureColors();
    if (fRefs.ready) return;
    fRefs.nexus = safeBlock("ferro-nexus");
    fRefs.cable = safeBlock("ferro-cable");
    fRefs.extractor = safeBlock("ferro-extractor");
    fRefs.printer = safeBlock("ferro-printer");
    fRefs.foundry = safeBlock("ferro-foundry");
    fRefs.singularityBay = safeBlock("ferro-singularity-bay");
    fRefs.railTurret = safeBlock("ferro-rail-turret");
    fRefs.wall = safeBlock("ferro-wall");

    fRefs.mite = safeUnit("ferro-mite");
    fRefs.strider = safeUnit("ferro-strider");
    fRefs.reaper = safeUnit("ferro-reaper");
    fRefs.aegis = safeUnit("ferro-aegis");
    fRefs.colossus = safeUnit("ferro-colossus");
    fRefs.shocked = safeStatus("shocked");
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
        blk === fRefs.printer || blk === fRefs.foundry || blk === fRefs.singularityBay ||
        blk === fRefs.railTurret || blk === fRefs.wall;
}

function isFerroUnitType(ut) {
    if (!ut) return false;
    return ut === fRefs.mite || ut === fRefs.strider || ut === fRefs.reaper ||
        ut === fRefs.aegis || ut === fRefs.colossus;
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
                return;
            }
            if (!hasAnyActiveSwarmNear(u.x, u.y, 560)) return;
            var val = Math.max(6, Math.min(60, Math.round((u.maxHealth || 200) / 85)));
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
                if (b.block === fRefs.cable && ev.tile) {
                    recordHealHint(b.team, ev.tile.x, ev.tile.y);
                }
                return;
            }
            if (!hasAnyActiveSwarmNear(b.x, b.y, 560)) return;
            var val = Math.max(8, Math.min(50, Math.round((b.maxHealth || 300) / 80)));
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
    var lists = [sw.extractors, sw.printers, sw.foundries, sw.singularityBays, sw.turrets, sw.walls];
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
        sw0.foundries.length = 0;
        sw0.singularityBays.length = 0;
        sw0.turrets.length = 0;
        sw0.walls.length = 0;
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
                salvage: 0,
                bossCd: 0,
                prevBossAlive: false,
                activePlan: null,     // { kind, path: [{x,y}], stepIdx, goalX, goalY, capBlock }
                nexuses: [],
                cables: [],
                extractors: [],
                printers: [],
                foundries: [],
                singularityBays: [],
                turrets: [],
                walls: [],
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
        else if (b.block === fRefs.foundry) sw.foundries.push(b);
        else if (b.block === fRefs.singularityBay) sw.singularityBays.push(b);
        else if (b.block === fRefs.railTurret) sw.turrets.push(b);
        else if (b.block === fRefs.wall) sw.walls.push(b);
    }));

    for (var tid2 in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid2)) continue;
        var sw2 = teamSwarms[tid2];
        if (sw2.nexuses.length === 0 && sw2.totalNodes === 0) {
            delete teamSwarms[tid2];
            continue;
        }
        if (sw2.nexuses.length === 0) continue;

        buildCircuitGraph(sw2);

        // 4-Stage Escalation aligned with biological Neoplasm pacing!
        var newStage = 1;
        if ((sw2.extractors.length >= 2 && sw2.printers.length >= 1 && sw2.totalNodes >= 26) || sw2.salvage >= 90) {
            newStage = 2;
        }
        if ((sw2.extractors.length >= 3 && sw2.printers.length >= 2 && sw2.totalNodes >= 62) || sw2.salvage >= 240) {
            newStage = 3;
        }
        if ((sw2.foundries.length >= 1 && sw2.totalNodes >= 105) || sw2.salvage >= 460) {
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
                showFerroAlert("[#5ce1ff]FERRO-SWARM S2:Fabrication[] — Strider walkers, frontline rail turrets & wreckage salvage online!");
            } else if (sw2.stage === 3) {
                showFerroAlert("[#5ce1ff]FERRO-SWARM S3:Overclock[] — Heavy Foundries, Reaper rail-walkers & Aegis cruisers online!");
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

function planNextHighway(sw) {
    if (!sw || sw.nexuses.length === 0 || sw.activePlan) return false;
    var hub = sw.nexuses[0];
    if (!hub || hub.dead || !hub.tile) return false;

    var stg = sw.stage;
    var maxExtractors = Math.min(7, 2 + stg);
    var maxCables = 45 + stg * 38;
    if (sw.cables.length >= maxCables) return false;

    // Priority 1: Clean A* Nano-Cable highway directly to the nearest unclaimed ore vein!
    if (sw.extractors.length < maxExtractors) {
        var ore = findUnclaimedOreCluster(sw, hub.tile.x, hub.tile.y, 24 + stg * 8);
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

    // Priority 2 (Stage 2+): Extend a disciplined frontline bus toward enemy base/heart!
    if (stg >= 2) {
        var enemy = findNearestEnemyObjective(sw.team, hub.tile.x, hub.tile.y);
        if (enemy) {
            var fAnc = getBestAnchorNear(sw, enemy.x, enemy.y);
            if (fAnc) {
                var dx = enemy.x - fAnc.x;
                var dy = enemy.y - fAnc.y;
                var dist = Math.sqrt(dx * dx + dy * dy);
                if (dist > 14) {
                    var pushTiles = Math.min(14, dist * 0.45);
                    var gx = Math.round(fAnc.x + (dx / dist) * pushTiles);
                    var gy = Math.round(fAnc.y + (dy / dist) * pushTiles);
                    var fPath = findAStarCablePath(fAnc.x, fAnc.y, gx, gy, sw.team, 320);
                    if (fPath && fPath.length >= 3) {
                        sw.activePlan = {
                            kind: "frontline",
                            path: fPath,
                            stepIdx: 0,
                            startX: fAnc.px,
                            startY: fAnc.py,
                            goalX: gx,
                            goalY: gy,
                            capBlock: (sw.turrets.length < stg * 2) ? fRefs.railTurret : null
                        };
                        return true;
                    }
                }
            }
        }
    }

    // Priority 3: Short exploratory branch from a Nexus edge if no ores are nearby
    if (sw.cables.length < 14) {
        for (var d = 0; d < 4; d++) {
            var bx = hub.tile.x + DIRS4[d].dx * 2;
            var by = hub.tile.y + DIRS4[d].dy * 2;
            var gx2 = hub.tile.x + DIRS4[d].dx * 7;
            var gy2 = hub.tile.y + DIRS4[d].dy * 7;
            if (!isTileWalkableForCable(bx, by, sw.team)) continue;
            var bPath = findAStarCablePath(bx, by, gx2, gy2, sw.team, 120);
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
        // Fallback single-step sprout from Nexus perimeter so fresh Nexuses start spreading immediately
        var hub = sw.nexuses[0];
        if (hub && hub.tile && sw.cables.length < 4) {
            for (var d = 0; d < 4; d++) {
                var nx = hub.tile.x + DIRS4[d].dx * 2;
                var ny = hub.tile.y + DIRS4[d].dy * 2;
                if (isTileEmptyForCable(nx, ny)) {
                    return placeFerroBlock(fRefs.cable, sw.team, nx, ny, hub.tile.x, hub.tile.y);
                }
            }
        }
        return false;
    }

    var grown = 0;
    var stepsPerTick = (sw.stage >= 3) ? 2 : 1;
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

    // Highway arrived at destination — cap it with Extractor or Frontline Rail Turret!
    if (plan.stepIdx >= plan.path.length) {
        if (plan.capBlock && canPlaceFootprint(plan.capBlock.size || 2, plan.goalX, plan.goalY, sw.team)) {
            placeFerroBlock(plan.capBlock, sw.team, plan.goalX, plan.goalY, prevX, prevY);
        }
        sw.activePlan = null;
    }
    return grown > 0;
}

function macroExpandOrgans(sw) {
    if (!sw || sw.nexuses.length === 0) return;
    var stg = sw.stage;

    var maxPrinters = (stg <= 1) ? 2 : Math.min(4, 1 + stg);
    var maxFoundries = (stg >= 3) ? Math.min(3, stg - 1) : 0;
    var maxTurrets = (stg >= 2) ? Math.min(8, stg * 2) : 0;
    var maxWalls = (stg >= 2) ? Math.min(10, stg * 3) : 0;

    // 1. Stage 1+: Modular Printers (spaced neatly in backline industrial zone)
    if (sw.printers.length < maxPrinters && (sw.extractors.length >= 1 || sw.cables.length >= 6)) {
        var pSpot = findSmartOrganSpot(sw, fRefs.printer, "backline", sw.printers, 6);
        if (pSpot && placeFerroBlock(fRefs.printer, sw.team, pSpot.x, pSpot.y, pSpot.px, pSpot.py)) return;
    }

    // 2. Stage 2+: Frontline Rail Turrets & Armored Ferro-Walls facing enemy!
    if (stg >= 2 && sw.turrets.length < maxTurrets) {
        var tSpot = findSmartOrganSpot(sw, fRefs.railTurret, "frontline", sw.turrets, 7);
        if (tSpot && placeFerroBlock(fRefs.railTurret, sw.team, tSpot.x, tSpot.y, tSpot.px, tSpot.py)) return;
    }
    if (stg >= 2 && sw.walls.length < maxWalls) {
        var wSpot = findSmartOrganSpot(sw, fRefs.wall, "frontline", sw.walls, 4);
        if (wSpot && placeFerroBlock(fRefs.wall, sw.team, wSpot.x, wSpot.y, wSpot.px, wSpot.py)) return;
    }

    // 3. Stage 3+: Heavy Assembly Foundry
    if (stg >= 3 && sw.foundries.length < maxFoundries) {
        var fSpot = findSmartOrganSpot(sw, fRefs.foundry, "backline", sw.foundries, 7);
        if (fSpot && placeFerroBlock(fRefs.foundry, sw.team, fSpot.x, fSpot.y, fSpot.px, fSpot.py)) return;
    }

    // 4. Stage 3+: Expand a 2nd/3rd Outpost Ferro-Nexus far from existing Nexuses!
    var maxNexuses = (stg >= 4) ? 3 : (stg >= 3 ? 2 : 1);
    if (stg >= 3 && sw.nexuses.length < maxNexuses && sw.cables.length >= 28) {
        var nSpot = findSmartOrganSpot(sw, fRefs.nexus, "frontline", sw.nexuses, 22);
        if (nSpot && placeFerroBlock(fRefs.nexus, sw.team, nSpot.x, nSpot.y, nSpot.px, nSpot.py)) {
            showFerroAlert("[#5ce1ff]Ferro-Swarm established a Forward Nexus at (" + nSpot.x + ", " + nSpot.y + ")![]");
            return;
        }
    }

    // 5. Stage 4: Singularity Titan Bay (T5 Boss Assembler)
    if (stg >= 4 && sw.singularityBays.length < 1 && fRefs.singularityBay) {
        var sSpot = findSmartOrganSpot(sw, fRefs.singularityBay, "backline", sw.singularityBays, 10);
        if (sSpot && placeFerroBlock(fRefs.singularityBay, sw.team, sSpot.x, sSpot.y, sSpot.px, sSpot.py)) {
            showFerroAlert("[#ffaa3b]Ferro-Swarm constructed a Singularity Titan Bay at (" + sSpot.x + ", " + sSpot.y + ")![]");
            return;
        }
    }
}

// =============================================================================
// LIVE ORE-DATA PACKET LOGISTICS & VISIBLE FABRICATION PROGRESS
// =============================================================================
function dispatchOrePacket(sw, srcBuild, dstBuild, isAmber) {
    if (!srcBuild || !dstBuild || !srcBuild.tile || !dstBuild.tile) return;
    if (dataPackets.length >= 42) return;
    // Trace path back via parentByKey or short direct hop chain along cables
    var path = [];
    var cur = { x: srcBuild.tile.x, y: srcBuild.tile.y };
    path.push(cur);
    // Climb toward Nexus then jump to destination if both on circuit graph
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
            // Packet arrived — boost target factory's fabrication progress!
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

function updateFabricationForSwarm(sw, dtSec) {
    if (!sw || sw.nexuses.length === 0) return;
    var team = sw.team;
    var stg = sw.stage;

    // Extractors periodically inject animated Ore-Data Packets into the Nano-Cable grid!
    if (sw.extractors.length > 0 && Math.random() < 0.65) {
        var ex = sw.extractors[Math.floor(Math.random() * sw.extractors.length)];
        var targets = [];
        for (var a = 0; a < sw.singularityBays.length; a++) targets.push(sw.singularityBays[a]);
        for (var b = 0; b < sw.foundries.length; b++) targets.push(sw.foundries[b]);
        for (var c = 0; c < sw.printers.length; c++) targets.push(sw.printers[c]);
        if (targets.length > 0) {
            var dst = targets[Math.floor(Math.random() * targets.length)];
            dispatchOrePacket(sw, ex, dst, dst.block !== fRefs.printer);
        }
    }

    var ecoBonus = 1.0 + Math.min(0.8, sw.extractors.length * 0.16);

    // Track T5 Boss cooldown
    var bossAlive = countUnitSafe(team, fRefs.colossus) > 0;
    if (sw.prevBossAlive && !bossAlive) sw.bossCd = 180;
    sw.prevBossAlive = bossAlive;

    // Stage 4: Singularity Titan Bay assembly
    if (stg >= 4 && sw.singularityBays.length > 0 && !bossAlive && sw.bossCd <= 0 && fRefs.colossus) {
        var bay = sw.singularityBays[0];
        if (bay && !bay.dead) {
            var bid = String(bay.id);
            fabProgById[bid] = (fabProgById[bid] || 0) + (dtSec / 26.0) * ecoBonus;
            if (fabProgById[bid] >= 1.0) {
                fabProgById[bid] = 0;
                try {
                    fRefs.colossus.spawn(team, bay.x, bay.y);
                    audioMod.playBossRoar(bay.x, bay.y);
                    showFerroAlert("[#ffaa3b]SINGULARITY TITAN DEPLOYED: Ferro-Colossus online![]");
                    empRings.push({ x: bay.x, y: bay.y, radius: 14, maxRadius: 140, alpha: 1.0, amber: true });
                } catch (eBoss) {}
            }
        }
    }

    // Stage 3+: Heavy Assembly Foundries (T3 Reaper & T4 Aegis)
    if (stg >= 3 && sw.foundries.length > 0) {
        var reapCap = 2 + stg;
        var aegisCap = (stg >= 4) ? 3 : 2;
        for (var fi = 0; fi < sw.foundries.length; fi++) {
            var fb = sw.foundries[fi];
            if (!fb || fb.dead) continue;
            var fid = String(fb.id);
            fabProgById[fid] = (fabProgById[fid] || 0) + (dtSec / 14.5) * ecoBonus;
            if (fabProgById[fid] >= 1.0) {
                fabProgById[fid] = 0;
                if (fRefs.aegis && countUnitSafe(team, fRefs.aegis) < aegisCap && Math.random() < 0.42) {
                    try { fRefs.aegis.spawn(team, fb.x, fb.y); } catch (eA) {}
                    empRings.push({ x: fb.x, y: fb.y, radius: 8, maxRadius: 46, alpha: 0.9, amber: false });
                } else if (fRefs.reaper && countUnitSafe(team, fRefs.reaper) < reapCap) {
                    try { fRefs.reaper.spawn(team, fb.x, fb.y); } catch (eR) {}
                    empRings.push({ x: fb.x, y: fb.y, radius: 8, maxRadius: 42, alpha: 0.9, amber: true });
                }
            }
        }
    }

    // Stage 1+: Modular Printers (T1 Ferro-Mite & Stage 2+ T2 Ferro-Strider)
    var miteCap = 4 + stg * 2;
    var striderCap = (stg >= 2) ? (2 + stg * 2) : 0;
    for (var pi = 0; pi < sw.printers.length; pi++) {
        var pb = sw.printers[pi];
        if (!pb || pb.dead) continue;
        var pid = String(pb.id);
        fabProgById[pid] = (fabProgById[pid] || 0) + (dtSec / 9.5) * ecoBonus;
        if (fabProgById[pid] >= 1.0) {
            fabProgById[pid] = 0;
            if (stg >= 2 && fRefs.strider && countUnitSafe(team, fRefs.strider) < striderCap && Math.random() < 0.52) {
                try { fRefs.strider.spawn(team, pb.x, pb.y); } catch (eSt) {}
                empRings.push({ x: pb.x, y: pb.y, radius: 6, maxRadius: 34, alpha: 0.85, amber: true });
            } else if (fRefs.mite && countUnitSafe(team, fRefs.mite) < miteCap) {
                try { fRefs.mite.spawn(team, pb.x, pb.y); } catch (eM) {}
                empRings.push({ x: pb.x, y: pb.y, radius: 6, maxRadius: 30, alpha: 0.85, amber: false });
            }
        }
    }

    // Stage 3+: EMP Overclock Pulse from Nexus shocks nearby hostiles!
    if (stg >= 3 && fRefs.shocked && typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
        var nx = sw.nexuses[0];
        if (nx && !nx.dead && Math.random() < 0.16) {
            var hitAny = false;
            Units.nearbyEnemies(team, nx.x - 160, nx.y - 160, 320, 320, cons(function(eu) {
                if (!eu || eu.dead) return;
                if (eu.apply) {
                    eu.apply(fRefs.shocked, 150);
                    hitAny = true;
                }
            }));
            if (hitAny && empRings.length < 14) {
                empRings.push({ x: nx.x, y: nx.y, radius: 14, maxRadius: 155, alpha: 0.95, amber: false });
            }
        }
    }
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
                if (dx * dx + dy * dy <= 250 * 250) {
                    sw.salvage += sn.value;
                    if (siphonBeams.length < 18) {
                        siphonBeams.push({ x1: sn.x, y1: sn.y, x2: nb.x, y2: nb.y, alpha: 1.0 });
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
    for (var ai = buildAnims.length - 1; ai >= 0; ai--) {
        var ba = buildAnims[ai];
        ba.prog += dt / ba.dur;
        if (ba.prog >= 1.0) buildAnims.splice(ai, 1);
    }
    if (dataPackets.length > 0) updateDataPackets(dt);

    if (Vars.net && Vars.net.client()) return;

    ensureRefs();
    if (!hooksBound) bindEvents();

    scanAccum += dt;
    stepAccum += dt;
    planAccum += dt;
    fabAccum += dt;
    salvageAccum += dt;

    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        if (teamSwarms[tid].bossCd > 0) teamSwarms[tid].bossCd = Math.max(0, teamSwarms[tid].bossCd - dt);
    }

    if (scanAccum >= 1.8) {
        scanAccum = 0;
        scanSwarms();
        // Gently decay danger cells so detours heal over time
        for (var dk in dangerCells) {
            if (!Object.prototype.hasOwnProperty.call(dangerCells, dk)) continue;
            dangerCells[dk] *= 0.90;
            if (dangerCells[dk] < 0.2) delete dangerCells[dk];
        }
    }

    // Crisp step-by-step A* Nano-Cable highway advancement (1.25s cadence, just like na-planner!)
    if (stepAccum >= 1.25) {
        stepAccum = 0;
        for (var tidS in teamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(teamSwarms, tidS)) continue;
            advanceActiveHighway(teamSwarms[tidS]);
        }
    }

    // Macro A* planning + organ construction (4.2s cadence)
    if (planAccum >= 4.2) {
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
        empRings.length === 0 && buildAnims.length === 0 && dataPackets.length === 0) return;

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
        }

        // --- LAYER 2: High-Visibility VFX (Packets, Construction Holograms, Salvage & EMP Rings) ---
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

        // 2d. Salvage Siphon Laser Beams
        for (var sbi = 0; sbi < siphonBeams.length; sbi++) {
            var bm = siphonBeams[sbi];
            Draw.color(COL.cyn2);
            Draw.alpha(bm.alpha * 0.85);
            Lines.stroke(2.0 * bm.alpha);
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

        Lines.stroke(1);
        Draw.reset();
    } catch (eDraw) {}
}

function getSwarmSummary(team) {
    if (!team) return null;
    var sw = teamSwarms[String(team.id)];
    if (!sw) return null;
    return {
        stage: sw.stage,
        salvage: sw.salvage,
        nexuses: sw.nexuses.length,
        cables: sw.cables.length,
        extractors: sw.extractors.length,
        printers: sw.printers.length,
        foundries: sw.foundries.length,
        singularityBays: sw.singularityBays.length,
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
    buildAnims = [];
    dataPackets = [];
    fabProgById = {};
    dangerCells = {};
    healHintsByTeam = {};
    scanAccum = 0;
    stepAccum = 0;
    planAccum = 0;
    fabAccum = 0;
    salvageAccum = 0;
}

module.exports = {
    initFerro: initFerro,
    updateFerro: updateFerro,
    drawFerroEffects: drawFerroEffects,
    getSwarmSummary: getSwarmSummary,
    scanSwarms: scanSwarms,
    resetWorld: resetWorld
};
