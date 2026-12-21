// Project Restoration - Autonomous Ferro-Swarm (Machine Neoplasm) Engine (v2.9.0)
// Industrial Grey-Goo 3rd Rival Self-Replicating Faction:
// - 4-Stage Escalation: S1:Grid -> S2:Fabrication -> S3:Overclock -> S4:Singularity
// - Autonomous Nano-Cable expansion toward ores, auto-built Extractors, Printers, Foundries, Rail Turrets & Singularity Bays
// - Wreckage Salvage harvesting from destroyed player AND biological Neoplasm units/buildings
// - EMP Overclock pulses & T5 Ferro-Colossus Singularity Titan Boss assembly
// Strictly ES5 / Rhino / Android 14+ safe.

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

var DIRS4 = [
    { dx: 1, dy: 0 },
    { dx: -1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: 0, dy: -1 }
];

var teamSwarms = {};      // tid -> { team, stage, announcedStage, salvage, bossCd, prevBossAlive, nodes... }
var salvageNodes = [];    // { x, y, value, life, maxLife }
var siphonBeams = [];     // { x1, y1, x2, y2, alpha, cyan }
var empRings = [];        // { x, y, radius, maxRadius, alpha }
var scanAccum = 0;
var growAccum = 0;
var printAccum = 0;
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

function ensureRefs() {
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

function isTileWalkableForCable(tx, ty, team) {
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

function canPlaceFootprint(size, cx, cy) {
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
                if (t.build && !t.build.dead && t.build.block !== fRefs.cable) return false;
            } catch (e) {
                return false;
            }
        }
    }
    return true;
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

function placeFerroBlock(blk, team, tx, ty) {
    if (!blk || !team || !Vars.world) return false;
    var t = Vars.world.tile(tx, ty);
    if (!t) return false;
    try {
        colonyMod.setTileNet(t, blk, team, 0);
        return true;
    } catch (e) {
        return false;
    }
}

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
            if (!fRefs.ready || isFerroUnitType(u.type)) return;
            if (!hasAnyActiveSwarmNear(u.x, u.y, 520)) return;
            var val = Math.max(6, Math.min(60, Math.round((u.maxHealth || 200) / 90)));
            addSalvageNode(u.x, u.y, val);
        }));
    } catch (eU) {}
    try {
        Events.on(EventType.BlockDestroyEvent, cons(function(ev) {
            if ((Vars.net && Vars.net.client()) || !ev || !ev.tile || !ev.tile.build) return;
            var b = ev.tile.build;
            if (!fRefs.ready || isFerroBlock(b.block)) return;
            if (!hasAnyActiveSwarmNear(b.x, b.y, 520)) return;
            var val = Math.max(8, Math.min(50, Math.round((b.maxHealth || 300) / 80)));
            addSalvageNode(b.x, b.y, val);
        }));
    } catch (eB) {}
}

function scanSwarms() {
    ensureRefs();
    if (!fRefs.nexus || !Groups || !Groups.build) return;

    // Reset per-scan lists while preserving persistent team state (stage, salvage, bossCd)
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
                nexuses: [],
                cables: [],
                extractors: [],
                printers: [],
                foundries: [],
                singularityBays: [],
                turrets: [],
                walls: [],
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

    // Update 4-stage escalation & prune dead teams
    for (var tid2 in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid2)) continue;
        var sw2 = teamSwarms[tid2];
        if (sw2.nexuses.length === 0 && sw2.totalNodes === 0) {
            delete teamSwarms[tid2];
            continue;
        }
        if (sw2.nexuses.length === 0) continue;

        var newStage = 1;
        if ((sw2.extractors.length >= 2 && sw2.printers.length >= 1 && sw2.totalNodes >= 24) || sw2.salvage >= 80) {
            newStage = 2;
        }
        if ((sw2.extractors.length >= 3 && sw2.printers.length >= 2 && sw2.totalNodes >= 54) || sw2.salvage >= 220) {
            newStage = 3;
        }
        if ((sw2.foundries.length >= 1 && sw2.totalNodes >= 90) || sw2.salvage >= 420) {
            newStage = 4;
        }
        if (newStage > sw2.stage) sw2.stage = newStage;

        if (sw2.stage > sw2.announcedStage) {
            sw2.announcedStage = sw2.stage;
            audioMod.playStageUp(sw2.stage);
            if (sw2.stage === 2) {
                showFerroAlert("[#5ce1ff]FERRO-SWARM S2:Fabrication[] — Strider walkers, rail turrets & wreckage salvage online!");
            } else if (sw2.stage === 3) {
                showFerroAlert("[#5ce1ff]FERRO-SWARM S3:Overclock[] — Heavy Foundries, Reaper rail-walkers & Aegis cruisers online!");
            } else {
                showFerroAlert("[#ff9d3b]FERRO-SWARM S4:Singularity[] — Singularity Bay online! Ferro-Colossus Titan inbound!");
            }
        }
    }
}

function findNearestOreTile(ox, oy, maxRad) {
    var best = null;
    var bestD = 99999;
    var w = Vars.world.width();
    var h = Vars.world.height();
    for (var dy = -maxRad; dy <= maxRad; dy += 2) {
        var ty = oy + dy;
        if (ty < 3 || ty >= h - 3) continue;
        for (var dx = -maxRad; dx <= maxRad; dx += 2) {
            var tx = ox + dx;
            if (tx < 3 || tx >= w - 3) continue;
            var d = Math.abs(dx) + Math.abs(dy);
            if (d < 4 || d >= bestD) continue;
            var t = Vars.world.tile(tx, ty);
            if (!t || !t.drop || t.drop() == null) continue;
            if (t.build && !t.build.dead) continue;
            if (!canPlaceFootprint(2, tx, ty)) continue;
            bestD = d;
            best = { x: tx, y: ty };
        }
    }
    return best;
}

function stepCableToward(sw, startX, startY, goalX, goalY, stepSize) {
    var step = stepSize || 1;
    var best = null;
    var bestDist = 999999;
    var curDist = Math.abs(goalX - startX) + Math.abs(goalY - startY);
    for (var i = 0; i < 4; i++) {
        var nx = startX + DIRS4[i].dx * step;
        var ny = startY + DIRS4[i].dy * step;
        if (!isTileWalkableForCable(nx, ny, sw.team)) continue;
        var d = Math.abs(goalX - nx) + Math.abs(goalY - ny);
        if (d < bestDist && (step > 1 || d < curDist)) {
            bestDist = d;
            best = { x: nx, y: ny };
        }
    }
    if (best) {
        return placeFerroBlock(fRefs.cable, sw.team, best.x, best.y);
    }
    return false;
}

function findCableEdgeSpot(sw, size, preferNearOre) {
    var pool = sw.cables.length > 0 ? sw.cables : sw.nexuses;
    if (pool.length === 0) return null;
    var tries = Math.min(18, pool.length);
    for (var i = 0; i < tries; i++) {
        var idx = Math.floor(Math.random() * pool.length);
        var b = pool[idx];
        if (!b || b.dead || !b.tile) continue;
        var bx = b.tile.x;
        var by = b.tile.y;
        var bHalf = (b.block && b.block.size > 1) ? Math.floor(b.block.size / 2) : 0;
        for (var d = 0; d < 4; d++) {
            var step = bHalf + Math.ceil(size / 2) + 1;
            var cx = bx + DIRS4[d].dx * step;
            var cy = by + DIRS4[d].dy * step;
            if (!canPlaceFootprint(size, cx, cy)) continue;
            if (preferNearOre && !hasOreUnder(size, cx, cy)) continue;
            return { x: cx, y: cy };
        }
    }
    return null;
}

function growSwarm(sw) {
    if (!sw || sw.nexuses.length === 0) return;
    var hub = sw.nexuses[0];
    if (!hub || hub.dead || !hub.tile) return;

    var stg = sw.stage;
    var maxCables = 36 + stg * 28;
    var maxExtractors = Math.min(6, 2 + stg);
    var maxPrinters = (stg <= 1) ? 2 : Math.min(4, 1 + stg);
    var maxFoundries = (stg >= 3) ? Math.min(3, stg - 1) : 0;
    var maxTurrets = (stg >= 2) ? Math.min(8, stg * 2) : 0;
    var maxWalls = (stg >= 2) ? Math.min(10, stg * 3) : 0;

    // 1. Always grow Nano-Cable traces toward nearest unclaimed ore vein (up to cap)
    if (sw.cables.length < maxCables) {
        var anchor = (sw.cables.length > 0 && Math.random() < 0.78)
            ? sw.cables[Math.floor(Math.random() * sw.cables.length)]
            : hub;
        if (anchor && anchor.tile) {
            var aStep = (anchor.block && anchor.block.size > 1) ? (Math.floor(anchor.block.size / 2) + 1) : 1;
            var ore = findNearestOreTile(anchor.tile.x, anchor.tile.y, 26);
            if (ore) {
                if (Math.abs(ore.x - anchor.tile.x) + Math.abs(ore.y - anchor.tile.y) <= (aStep + 2) &&
                    sw.extractors.length < maxExtractors && canPlaceFootprint(2, ore.x, ore.y)) {
                    if (placeFerroBlock(fRefs.extractor, sw.team, ore.x, ore.y)) return;
                }
                if (stepCableToward(sw, anchor.tile.x, anchor.tile.y, ore.x, ore.y, aStep)) return;
            }
            // Organic industrial circuit branching outward (also fallback if ore direction is blocked)
            for (var triesB = 0; triesB < 4; triesB++) {
                var dir = DIRS4[(Math.floor(Math.random() * 4) + triesB) % 4];
                var nx = anchor.tile.x + dir.dx * aStep;
                var ny = anchor.tile.y + dir.dy * aStep;
                if (isTileWalkableForCable(nx, ny, sw.team)) {
                    if (placeFerroBlock(fRefs.cable, sw.team, nx, ny)) return;
                }
            }
        }
    }

    // 2. Stage 1+: Auto-place Extractors on ores adjacent to Nano-Cables
    if (sw.extractors.length < maxExtractors) {
        var oreSpot = findCableEdgeSpot(sw, 2, true);
        if (oreSpot && placeFerroBlock(fRefs.extractor, sw.team, oreSpot.x, oreSpot.y)) return;
    }

    // 3. Stage 1+: Modular Printers (basic early-game factory)
    if (sw.printers.length < maxPrinters && (sw.extractors.length >= 1 || sw.cables.length >= 6)) {
        var pSpot = findCableEdgeSpot(sw, 3, false);
        if (pSpot && placeFerroBlock(fRefs.printer, sw.team, pSpot.x, pSpot.y)) return;
    }

    // 4. Stage 2+: Perimeter Rail Turrets & Ferro-Alloy Walls
    if (stg >= 2 && sw.turrets.length < maxTurrets) {
        var tSpot = findCableEdgeSpot(sw, 2, false);
        if (tSpot && placeFerroBlock(fRefs.railTurret, sw.team, tSpot.x, tSpot.y)) return;
    }
    if (stg >= 2 && sw.walls.length < maxWalls) {
        var wSpot = findCableEdgeSpot(sw, 2, false);
        if (wSpot && placeFerroBlock(fRefs.wall, sw.team, wSpot.x, wSpot.y)) return;
    }

    // 5. Stage 3+: Heavy Assembly Foundry
    if (stg >= 3 && sw.foundries.length < maxFoundries) {
        var fSpot = findCableEdgeSpot(sw, 3, false);
        if (fSpot && placeFerroBlock(fRefs.foundry, sw.team, fSpot.x, fSpot.y)) return;
    }

    // 6. Stage 4: Singularity Bay (T5 Boss Assembler)
    if (stg >= 4 && sw.singularityBays.length < 1 && fRefs.singularityBay) {
        var sSpot = findCableEdgeSpot(sw, 4, false);
        if (sSpot && placeFerroBlock(fRefs.singularityBay, sw.team, sSpot.x, sSpot.y)) {
            showFerroAlert("[#ff9d3b]Ferro-Swarm constructed a Singularity Bay at (" + sSpot.x + ", " + sSpot.y + ")![]");
            return;
        }
    }
}

function countUnitSafe(team, ut) {
    if (!team || !ut) return 0;
    try { return team.data().countType(ut); } catch (e) { return 0; }
}

function printUnitsForSwarm(sw) {
    if (!sw || sw.nexuses.length === 0) return;
    var team = sw.team;
    var stg = sw.stage;

    // Track T5 Boss cooldown
    var bossAlive = countUnitSafe(team, fRefs.colossus) > 0;
    if (sw.prevBossAlive && !bossAlive) sw.bossCd = 180;
    sw.prevBossAlive = bossAlive;

    // Stage 4: Ferro-Colossus Singularity Titan Boss
    if (stg >= 4 && sw.singularityBays.length > 0 && !bossAlive && sw.bossCd <= 0 && fRefs.colossus) {
        var bay = sw.singularityBays[0];
        if (bay && !bay.dead) {
            try {
                fRefs.colossus.spawn(team, bay.x, bay.y);
                audioMod.playBossRoar(bay.x, bay.y);
                showFerroAlert("[#ff9d3b]SINGULARITY TITAN DEPLOYED: Ferro-Colossus online![]");
                empRings.push({ x: bay.x, y: bay.y, radius: 12, maxRadius: 120, alpha: 1.0 });
                return;
            } catch (eBoss) {}
        }
    }

    // Stage 3+: Heavy Foundries print T3 Reaper & T4 Aegis
    if (stg >= 3 && sw.foundries.length > 0) {
        var reapCap = 2 + stg;
        var aegisCap = (stg >= 4) ? 3 : 2;
        var fb = sw.foundries[Math.floor(Math.random() * sw.foundries.length)];
        if (fb && !fb.dead) {
            if (fRefs.aegis && countUnitSafe(team, fRefs.aegis) < aegisCap && Math.random() < 0.42) {
                try { fRefs.aegis.spawn(team, fb.x, fb.y); } catch (eA) {}
            } else if (fRefs.reaper && countUnitSafe(team, fRefs.reaper) < reapCap) {
                try { fRefs.reaper.spawn(team, fb.x, fb.y); } catch (eR) {}
            }
        }
    }

    // Stage 1+: Printers produce T1 Ferro-Mites (S1) and T2 Ferro-Striders (S2+)
    if (sw.printers.length > 0) {
        var miteCap = 4 + stg * 2;
        var striderCap = (stg >= 2) ? (2 + stg * 2) : 0;
        var pb = sw.printers[Math.floor(Math.random() * sw.printers.length)];
        if (pb && !pb.dead) {
            if (stg >= 2 && fRefs.strider && countUnitSafe(team, fRefs.strider) < striderCap && Math.random() < 0.55) {
                try { fRefs.strider.spawn(team, pb.x, pb.y); } catch (eSt) {}
            } else if (fRefs.mite && countUnitSafe(team, fRefs.mite) < miteCap) {
                try { fRefs.mite.spawn(team, pb.x, pb.y); } catch (eM) {}
            }
        }
    }

    // Stage 3+: EMP Overclock Pulse from Nexus shocks nearby hostiles (both Player & Biological Neoplasm!)
    if (stg >= 3 && fRefs.shocked && typeof Units !== "undefined" && typeof Units.nearbyEnemies === "function") {
        var nx = sw.nexuses[0];
        if (nx && !nx.dead && Math.random() < 0.35) {
            var hitAny = false;
            Units.nearbyEnemies(team, nx.x - 160, nx.y - 160, 320, 320, cons(function(eu) {
                if (!eu || eu.dead) return;
                if (eu.apply) {
                    eu.apply(fRefs.shocked, 150);
                    hitAny = true;
                }
            }));
            if (hitAny && empRings.length < 12) {
                empRings.push({ x: nx.x, y: nx.y, radius: 14, maxRadius: 155, alpha: 0.95 });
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
        // Siphon into any Ferro-Swarm Nexus within 240px or Ferro-Mite within 120px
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
                if (dx * dx + dy * dy <= 240 * 240) {
                    sw.salvage += sn.value;
                    if (siphonBeams.length < 18) {
                        siphonBeams.push({ x1: sn.x, y1: sn.y, x2: nb.x, y2: nb.y, alpha: 1.0, cyan: true });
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

function initFerro() {
    ensureRefs();
    bindEvents();
}

function updateFerro() {
    if (!Vars.state || !Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dt = Time.delta / 60.0;
    if (dt <= 0) return;

    for (var bi = siphonBeams.length - 1; bi >= 0; bi--) {
        siphonBeams[bi].alpha -= dt * 2.2;
        if (siphonBeams[bi].alpha <= 0) siphonBeams.splice(bi, 1);
    }
    for (var ri = empRings.length - 1; ri >= 0; ri--) {
        var er = empRings[ri];
        er.radius += dt * 190;
        er.alpha -= dt * 1.4;
        if (er.alpha <= 0 || er.radius >= er.maxRadius) empRings.splice(ri, 1);
    }

    if (Vars.net && Vars.net.client()) return;

    ensureRefs();
    if (!hooksBound) bindEvents();

    scanAccum += dt;
    growAccum += dt;
    printAccum += dt;
    salvageAccum += dt;

    for (var tid in teamSwarms) {
        if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
        if (teamSwarms[tid].bossCd > 0) teamSwarms[tid].bossCd = Math.max(0, teamSwarms[tid].bossCd - dt);
    }

    if (scanAccum >= 2.2) {
        scanAccum = 0;
        scanSwarms();
    }

    if (salvageAccum >= 1.0) {
        var sDt = salvageAccum;
        salvageAccum = 0;
        if (salvageNodes.length > 0) updateSalvage(sDt);
    }

    if (growAccum >= 2.6) {
        growAccum = 0;
        for (var tidG in teamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(teamSwarms, tidG)) continue;
            growSwarm(teamSwarms[tidG]);
        }
    }

    if (printAccum >= 8.5) {
        printAccum = 0;
        for (var tidP in teamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(teamSwarms, tidP)) continue;
            printUnitsForSwarm(teamSwarms[tidP]);
        }
    }
}

function drawFerroEffects() {
    if (!Vars.state || !Vars.state.isPlaying()) return;
    if (salvageNodes.length === 0 && siphonBeams.length === 0 && empRings.length === 0) {
        var hasAnyNexus = false;
        for (var k in teamSwarms) {
            if (Object.prototype.hasOwnProperty.call(teamSwarms, k) && teamSwarms[k].nexuses.length > 0) {
                hasAnyNexus = true;
                break;
            }
        }
        if (!hasAnyNexus) return;
    }

    try {
        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var hw = cam.width * 0.5 + 160;
        var hh = cam.height * 0.5 + 160;

        Draw.z(Layer.effect);

        // Pulsing cyan/amber circuit rings on active Ferro-Nexuses
        var pulse = 0.5 + 0.5 * Math.sin(Time.time / 20.0);
        for (var tid in teamSwarms) {
            if (!Object.prototype.hasOwnProperty.call(teamSwarms, tid)) continue;
            var sw = teamSwarms[tid];
            for (var n = 0; n < sw.nexuses.length; n++) {
                var nb = sw.nexuses[n];
                if (!nb || nb.dead) continue;
                if (Math.abs(nb.x - camX) > hw || Math.abs(nb.y - camY) > hh) continue;
                Draw.color(sw.stage >= 4 ? Color.valueOf("ff9d3b") : Color.valueOf("5ce1ff"));
                Draw.alpha(0.28 + pulse * 0.30);
                Lines.stroke(1.4 + sw.stage * 0.3);
                Lines.poly(nb.x, nb.y, 4, 18 + pulse * 5 + sw.stage * 2, Time.time * 0.5);
            }
        }

        // Wreckage Salvage Nodes
        for (var si = 0; si < salvageNodes.length; si++) {
            var sn = salvageNodes[si];
            if (Math.abs(sn.x - camX) > hw || Math.abs(sn.y - camY) > hh) continue;
            var a = Math.min(1.0, sn.life / 6.0);
            Draw.color(Color.valueOf("ff9d3b"));
            Draw.alpha(0.70 * a);
            Lines.stroke(1.4);
            Lines.poly(sn.x, sn.y, 4, 5 + pulse * 2, 45);
            Draw.color(Color.valueOf("5ce1ff"));
            Draw.alpha(0.85 * a);
            Fill.circle(sn.x, sn.y, 2.2);
        }

        // Salvage Siphon Laser Beams
        for (var bi = 0; bi < siphonBeams.length; bi++) {
            var bm = siphonBeams[bi];
            Draw.color(Color.valueOf("5ce1ff"));
            Draw.alpha(bm.alpha * 0.85);
            Lines.stroke(2.0 * bm.alpha);
            Lines.line(bm.x1, bm.y1, bm.x2, bm.y2);
        }

        // EMP Overclock Rings
        for (var ri = 0; ri < empRings.length; ri++) {
            var er = empRings[ri];
            if (Math.abs(er.x - camX) > hw || Math.abs(er.y - camY) > hh) continue;
            Draw.color(Color.valueOf("5ce1ff"));
            Draw.alpha(er.alpha * 0.75);
            Lines.stroke(2.4 * er.alpha);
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
        totalNodes: sw.totalNodes
    };
}

function resetWorld() {
    teamSwarms = {};
    salvageNodes = [];
    siphonBeams = [];
    empRings = [];
    scanAccum = 0;
    growAccum = 0;
    printAccum = 0;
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
