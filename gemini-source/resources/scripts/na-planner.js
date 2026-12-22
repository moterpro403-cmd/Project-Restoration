// Neoplasm: Living Infection + Apex - Smart Cord, Factory, Synapse & Frontline Defense Planner (v1.5.9)
// Syncs with NeoplasmColonyManager (pauses expansion when Spread/autoExpand is OFF) + True Evolution reactions
// and consumes na-colony.js shared snapshot for mega-colony performance.

var config = require("na-config");
var colonyMod = require("na-colony");
var evoMod = require("na-evolution");
var campaignMod = require("na-campaign");

var DIRS4 = [
    { dx: 1, dy: 0 },
    { dx: -1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: 0, dy: -1 }
];

var teamPlans = {};
var teamChokes = {};
var stepAccum = 0;
var macroAccum = 0;
var pruneCursor = 0;

function isSerpuloMiningAllowed() {
    try {
        return Core.settings.getBool("neoplasm-mine-serpulo-ores", true);
    } catch (e) {
        return true;
    }
}

function isMineableOreItem(item) {
    if (!item || !item.name) return false;
    var n = String(item.name);
    if (n === "beryllium" || n === "graphite" || n === "tungsten" || n === "thorium") return true;
    if (n === "sand" || n === "scrap") return true;
    if (isSerpuloMiningAllowed()) {
        if (n === "copper" || n === "lead" || n === "coal" || n === "titanium") return true;
    }
    return false;
}

function isFallbackOreAt(cx, cy) {
    try {
        var t = Vars.world.tile(cx, cy);
        if (!t) return false;
        var dr = t.drop();
        if (!dr || !dr.name) return false;
        var nm = String(dr.name);
        return nm === "sand" || nm === "scrap";
    } catch (e) {
        return false;
    }
}

function blockOffset(size) {
    return -Math.floor((size - 1) / 2);
}

function tileKey(x, y) {
    return x + "," + y;
}

function isInBounds(x, y, margin) {
    var m = margin || 2;
    return x >= m && y >= m && x < Vars.world.width() - m && y < Vars.world.height() - m;
}

function isOwnCordAt(x, y, team) {
    var tile = Vars.world.tile(x, y);
    return !!(tile && tile.build && !tile.build.dead && tile.build.team === team && tile.build.block === colonyMod.refs.cordBlock);
}

function isOwnOrganAt(x, y, team) {
    var tile = Vars.world.tile(x, y);
    return !!(tile && tile.build && !tile.build.dead && tile.build.team === team && colonyMod.isNeoplasmOrgan(tile.build.block));
}

function isFloorHazardous(floor) {
    if (!floor) return false;
    if (floor.isDeep && floor.isDeep()) return true;
    if (typeof floor.damageTaken === "number" && floor.damageTaken > 0) return true;
    if (floor.liquidDrop && floor.liquidDrop.name) {
        var ln = String(floor.liquidDrop.name);
        if (ln === "slag" || ln === "cryofluid") return true;
    }
    return false;
}

function isSteamVentFloor(floor) {
    if (!floor) return false;
    try {
        if (floor.name && String(floor.name).indexOf("-vent") >= 0) return true;
        if (floor.attributes && typeof Attribute !== "undefined" && Attribute.steam) {
            if (floor.attributes.get(Attribute.steam) > 0) return true;
        }
    } catch (e) {}
    return false;
}

function isTileWalkableForCord(x, y, team) {
    if (!isInBounds(x, y, 2)) return false;
    var tile = Vars.world.tile(x, y);
    if (!tile) return false;
    try {
        if (isFloorHazardous(tile.floor())) return false;
        if (tile.build != null) {
            return tile.build.team === team && tile.build.block === colonyMod.refs.cordBlock;
        }
        if (tile.solid()) return false;
        if (colonyMod.isTileCauterized(x, y)) return false;
        return true;
    } catch (e) {
        return false;
    }
}

function getFootprintOreTier(cx, cy, size) {
    var off = blockOffset(size);
    var minX = cx + off;
    var maxX = minX + size - 1;
    var minY = cy + off;
    var maxY = minY + size - 1;
    var bestTier = -1;

    for (var tx = minX; tx <= maxX; tx++) {
        for (var ty = minY; ty <= maxY; ty++) {
            var t = Vars.world.tile(tx, ty);
            if (!t) continue;
            try {
                var drop = t.drop();
                if (drop && isMineableOreItem(drop)) {
                    var tier = colonyMod.getItemTier(drop);
                    if (tier > bestTier) bestTier = tier;
                }
            } catch (e) {
                // Ignore
            }
        }
    }

    for (var px = minX; px <= maxX; px++) {
        for (var wy = 0; wy < 2; wy++) {
            var wt = Vars.world.tile(px, wy === 0 ? (maxY + 1) : (minY - 1));
            if (wt && wt.solid()) {
                try {
                    var wd = wt.wallDrop();
                    if (wd && isMineableOreItem(wd)) {
                        var wtTier = colonyMod.getItemTier(wd);
                        if (wtTier > bestTier) bestTier = wtTier;
                    }
                } catch (e2) {
                    // Ignore
                }
            }
        }
    }
    for (var py = minY; py <= maxY; py++) {
        for (var wx = 0; wx < 2; wx++) {
            var wt2 = Vars.world.tile(wx === 0 ? (maxX + 1) : (minX - 1), py);
            if (wt2 && wt2.solid()) {
                try {
                    var wd2 = wt2.wallDrop();
                    if (wd2 && isMineableOreItem(wd2)) {
                        var wtTier2 = colonyMod.getItemTier(wd2);
                        if (wtTier2 > bestTier) bestTier = wtTier2;
                    }
                } catch (e3) {
                    // Ignore
                }
            }
        }
    }

    return bestTier;
}

function canPlaceOrganFootprint(size, team, cx, cy, allowReplaceCord, requireCordTouch) {
    var off = blockOffset(size);
    var minX = cx + off;
    var maxX = minX + size - 1;
    var minY = cy + off;
    var maxY = minY + size - 1;
    var cordBlk = colonyMod.refs.cordBlock;

    if (!isInBounds(minX, minY, 2) || !isInBounds(maxX, maxY, 2)) return false;

    for (var tx = minX; tx <= maxX; tx++) {
        for (var ty = minY; ty <= maxY; ty++) {
            var tile = Vars.world.tile(tx, ty);
            if (!tile) return false;
            try {
                var fl = tile.floor();
                if (isFloorHazardous(fl) || isSteamVentFloor(fl)) return false;
                if (colonyMod.isTileCauterized(tx, ty)) return false;
                if (tile.solid()) {
                    if (!(allowReplaceCord && tile.build && tile.build.team === team && tile.build.block === cordBlk)) {
                        return false;
                    }
                }
                if (tile.build != null) {
                    if (!(allowReplaceCord && tile.build.team === team && tile.build.block === cordBlk)) {
                        return false;
                    }
                }
            } catch (e) {
                return false;
            }
        }
    }

    if (requireCordTouch) {
        var touches = false;
        for (var px = minX; px <= maxX && !touches; px++) {
            if (isOwnCordAt(px, maxY + 1, team) || isOwnCordAt(px, minY - 1, team)) touches = true;
        }
        for (var py = minY; py <= maxY && !touches; py++) {
            if (isOwnCordAt(maxX + 1, py, team) || isOwnCordAt(minX - 1, py, team)) touches = true;
        }
        if (!touches) return false;
    }

    return true;
}

function countOpenPerimeterTiles(size, team, cx, cy) {
    var off = blockOffset(size);
    var minX = cx + off;
    var maxX = minX + size - 1;
    var minY = cy + off;
    var maxY = minY + size - 1;
    var openCount = 0;

    for (var px = minX; px <= maxX; px++) {
        if (isTileWalkableForCord(px, maxY + 1, team)) openCount++;
        if (isTileWalkableForCord(px, minY - 1, team)) openCount++;
    }
    for (var py = minY; py <= maxY; py++) {
        if (isTileWalkableForCord(maxX + 1, py, team)) openCount++;
        if (isTileWalkableForCord(minX - 1, py, team)) openCount++;
    }
    return openCount;
}

function getEnemyThreatPoint(team, refX, refY) {
    var wx = refX * Vars.tilesize;
    var wy = refY * Vars.tilesize;
    try {
        if (Vars.teams && Vars.teams.closestEnemyCore) {
            var ec = Vars.teams.closestEnemyCore(wx, wy, team);
            if (ec) return { x: ec.x / Vars.tilesize, y: ec.y / Vars.tilesize };
        }
    } catch (e) {
        // Ignore
    }
    try {
        if (Vars.player && Vars.player.team() !== team) {
            return { x: Vars.player.x / Vars.tilesize, y: Vars.player.y / Vars.tilesize };
        }
    } catch (e2) {
        // Ignore
    }
    return null;
}

function countAdjacentCords(x, y, team) {
    var cnt = 0;
    for (var d = 0; d < 4; d++) {
        if (isOwnCordAt(x + DIRS4[d].dx, y + DIRS4[d].dy, team)) cnt++;
    }
    return cnt;
}

function computeCordPath(startX, startY, goalX, goalY, team, maxRange, exactGoal) {
    var dx0 = Math.abs(goalX - startX);
    var dy0 = Math.abs(goalY - startY);
    if (dx0 + dy0 > maxRange) return null;
    if (dx0 + dy0 === 0) return [];
    if (!exactGoal && dx0 + dy0 <= 1) return [];

    var open = [{ x: startX, y: startY, g: 0, f: dx0 + dy0 }];
    var gScore = {};
    var parent = {};
    var closed = {};
    var startK = tileKey(startX, startY);
    gScore[startK] = 0;

    var expansions = 0;
    var maxExpansions = exactGoal ? 340 : 220;
    var bestNode = null;
    var goalK = tileKey(goalX, goalY);

    while (open.length > 0 && expansions < maxExpansions) {
        var bestIdx = 0;
        for (var i = 1; i < open.length; i++) {
            if (open[i].f < open[bestIdx].f) bestIdx = i;
        }
        var cur = open[bestIdx];
        open[bestIdx] = open[open.length - 1];
        open.pop();

        var curK = tileKey(cur.x, cur.y);
        if (closed[curK]) continue;
        closed[curK] = true;
        expansions++;

        if (curK === goalK || (!exactGoal && Math.abs(cur.x - goalX) + Math.abs(cur.y - goalY) === 1 && isTileWalkableForCord(cur.x, cur.y, team))) {
            bestNode = cur;
            break;
        }
        if (cur.g >= maxRange) continue;

        for (var d = 0; d < 4; d++) {
            var nx = cur.x + DIRS4[d].dx;
            var ny = cur.y + DIRS4[d].dy;
            var nk = tileKey(nx, ny);
            if (closed[nk]) continue;
            if (!isTileWalkableForCord(nx, ny, team)) continue;

            var stepCost = 1.0;
            if (!isOwnCordAt(nx, ny, team) && countAdjacentCords(nx, ny, team) >= 2) {
                stepCost += 1.4;
            }
            if (colonyMod.isDeathAvoidanceEnabled()) {
                var tileThr = colonyMod.getGroundThreat(team, nx, ny);
                if (tileThr > 0.35) {
                    stepCost += Math.min(18.0, tileThr * 2.2);
                }
            }
            var ng = cur.g + stepCost;
            if (gScore[nk] === undefined || ng < gScore[nk]) {
                gScore[nk] = ng;
                parent[nk] = curK;
                var h = Math.abs(goalX - nx) + Math.abs(goalY - ny);
                open.push({ x: nx, y: ny, g: ng, f: ng + h * 1.15 });
            }
        }
    }

    if (!bestNode) return null;

    var rev = [];
    var traceK = tileKey(bestNode.x, bestNode.y);
    var guard = 0;
    while (traceK && traceK !== startK && guard < 80) {
        guard++;
        var parts = traceK.split(",");
        var px = parseInt(parts[0], 10);
        var py = parseInt(parts[1], 10);
        if (!isOwnCordAt(px, py, team)) rev.push({ x: px, y: py });
        traceK = parent[traceK];
    }

    var path = [];
    for (var r = rev.length - 1; r >= 0; r--) path.push(rev[r]);
    return path;
}

// =============================================================================
// 1. DIRECT ORE HIGHWAYS + CLUSTER LINKING + ANTI-CLUMP PRUNING
// =============================================================================
function planOreHighway(colony) {
    var refs = colonyMod.refs;
    var team = colony.team;
    if (!refs.cordBlock || !refs.drillBlock) return null;

    var mainComp = colony.components[0];
    if (!mainComp || mainComp.hearts.length === 0) return null;

    var desiredTiers = [];
    if (colony.stage >= 3 && mainComp.drillsByTier[3] < Math.min(4, Math.max(1, colony.hearts))) {
        desiredTiers.push(3);
    }
    if (colony.stage >= 2 && mainComp.drillsByTier[1] < Math.min(5, colony.hearts + 1)) {
        desiredTiers.push(1);
    }
    if (mainComp.drillsByTier[0] < Math.min(6, colony.hearts * 2 + 1)) {
        desiredTiers.push(0);
    }
    if (desiredTiers.length === 0) return null;

    var anchors = [];
    for (var h = 0; h < mainComp.hearts.length && anchors.length < 3; h++) {
        if (mainComp.hearts[h].tile) {
            anchors.push({ x: mainComp.hearts[h].tile.x, y: mainComp.hearts[h].tile.y });
        }
    }
    var cordStep = Math.max(1, Math.floor(mainComp.cords.length / 4));
    for (var c = 0; c < mainComp.cords.length && anchors.length < 6; c += cordStep) {
        anchors.push({ x: mainComp.cords[c].x, y: mainComp.cords[c].y });
    }
    if (anchors.length === 0) return null;

    for (var dtIdx = 0; dtIdx < desiredTiers.length; dtIdx++) {
        var targetTier = desiredTiers[dtIdx];
        var bestSpot = null;
        var bestAnchor = null;
        var bestDist = 99999;

        for (var a = 0; a < anchors.length; a++) {
            var anc = anchors[a];
            for (var dx = -18; dx <= 18; dx += 3) {
                for (var dy = -18; dy <= 18; dy += 3) {
                    var dist = Math.abs(dx) + Math.abs(dy);
                    if (dist < 3 || dist > 22 || dist >= bestDist) continue;
                    var tx = anc.x + dx;
                    var ty = anc.y + dy;
                    if (getFootprintOreTier(tx, ty, 2) !== targetTier) continue;
                    if (!canPlaceOrganFootprint(2, team, tx, ty, false, false)) continue;

                    var oreThr = colonyMod.isDeathAvoidanceEnabled() ? colonyMod.getGroundThreat(team, tx, ty) : 0;
                    if (oreThr >= 7.0) continue;
                    var effDist = dist + oreThr * 3.5 + (isFallbackOreAt(tx, ty) ? 5.0 : 0.0);
                    if (effDist >= bestDist) continue;

                    bestDist = effDist;
                    bestSpot = { x: tx, y: ty, tier: targetTier };
                    bestAnchor = anc;
                }
            }
        }

        if (!bestSpot || !bestAnchor) continue;

        var startPt = bestAnchor;
        var minStartD = Math.abs(bestSpot.x - bestAnchor.x) + Math.abs(bestSpot.y - bestAnchor.y);
        var stride = Math.max(1, Math.floor(mainComp.cords.length / 40));
        for (var ci = 0; ci < mainComp.cords.length; ci += stride) {
            var cp = mainComp.cords[ci];
            var cd = Math.abs(bestSpot.x - cp.x) + Math.abs(bestSpot.y - cp.y);
            if (cd < minStartD) {
                minStartD = cd;
                startPt = { x: cp.x, y: cp.y };
            }
        }

        var off = blockOffset(2);
        var goalPt = null;
        var bestGoalD = 99999;
        var perim = [
            { x: bestSpot.x + off, y: bestSpot.y + off - 1 },
            { x: bestSpot.x + off + 1, y: bestSpot.y + off - 1 },
            { x: bestSpot.x + off, y: bestSpot.y + off + 2 },
            { x: bestSpot.x + off + 1, y: bestSpot.y + off + 2 },
            { x: bestSpot.x + off - 1, y: bestSpot.y + off },
            { x: bestSpot.x + off - 1, y: bestSpot.y + off + 1 },
            { x: bestSpot.x + off + 2, y: bestSpot.y + off },
            { x: bestSpot.x + off + 2, y: bestSpot.y + off + 1 }
        ];
        for (var pi = 0; pi < perim.length; pi++) {
            var p = perim[pi];
            if (!isTileWalkableForCord(p.x, p.y, team)) continue;
            var pd = Math.abs(p.x - startPt.x) + Math.abs(p.y - startPt.y);
            if (pd < bestGoalD) {
                bestGoalD = pd;
                goalPt = p;
            }
        }

        if (!goalPt) continue;
        var path = computeCordPath(startPt.x, startPt.y, goalPt.x, goalPt.y, team, 32);
        if (path !== null) {
            return { kind: "ore", path: path, drillSpot: bestSpot };
        }
    }

    return null;
}

function canPlacePumpOnLiquid(team, cx, cy) {
    var off = blockOffset(2);
    var minX = cx + off;
    var maxX = minX + 1;
    var minY = cy + off;
    var maxY = minY + 1;
    if (!isInBounds(minX, minY, 2) || !isInBounds(maxX, maxY, 2)) return null;

    var foundLiq = null;
    var liqTiles = 0;
    for (var tx = minX; tx <= maxX; tx++) {
        for (var ty = minY; ty <= maxY; ty++) {
            var tile = Vars.world.tile(tx, ty);
            if (!tile) return null;
            try {
                if (tile.solid() || tile.build != null) return null;
                var fl = tile.floor();
                if (!fl || isSteamVentFloor(fl)) return null;
                if (fl.liquidDrop && fl.liquidDrop.name) {
                    var ln = String(fl.liquidDrop.name);
                    if (ln === "arkycite" || ln === "slag" || ln === "water" || ln === "oil") {
                        if (!foundLiq) foundLiq = ln;
                        else if (foundLiq !== ln) return null;
                        liqTiles++;
                    } else {
                        return null;
                    }
                }
            } catch (e) {
                return null;
            }
        }
    }
    return (foundLiq && liqTiles >= 2) ? foundLiq : null;
}

function placeBioPumpSafe(team, cx, cy) {
    var refs = colonyMod.refs;
    if (!refs.bioPumpBlock) return false;
    if (canPlacePumpOnLiquid(team, cx, cy) == null) return false;
    try {
        var ptile = Vars.world.tile(cx, cy);
        if (!ptile) return false;
        colonyMod.setTileNet(ptile, refs.bioPumpBlock, team, 0);
        if (ptile.build && typeof ptile.build.onProximityUpdate === "function") {
            ptile.build.onProximityUpdate();
        }
        var pFx = colonyMod.getHatchEffect();
        if (pFx) {
            pFx.at(cx * Vars.tilesize, cy * Vars.tilesize);
        }
        return true;
    } catch (e) {
        return false;
    }
}

function tryPlaceShoreBioPump(colony) {
    var refs = colonyMod.refs;
    if (!refs.bioPumpBlock || colony.hearts <= 0) return false;
    var team = colony.team;
    var mainComp = colony.components[0];
    if (!mainComp) return false;

    var maxPumps = Math.min(5, 2 + Math.floor(colony.stage / 2) + Math.floor(colony.hearts / 2));
    if (mainComp.bioPumps && mainComp.bioPumps.length >= maxPumps) return false;

    var anchors = [];
    var cStride = Math.max(1, Math.floor(mainComp.cords.length / 45));
    for (var i = 0; i < mainComp.cords.length; i += cStride) {
        anchors.push({ x: mainComp.cords[i].x, y: mainComp.cords[i].y });
    }
    for (var h = 0; h < mainComp.hearts.length; h++) {
        if (mainComp.hearts[h].tile) {
            anchors.push({ x: mainComp.hearts[h].tile.x, y: mainComp.hearts[h].tile.y });
        }
    }

    var off = blockOffset(2);
    // Relative 2x2 center positions whose perimeter touches (ax, ay) directly
    var touchOffsets = [
        { dx: -2, dy: 0 }, { dx: -2, dy: -1 },
        { dx: 1, dy: 0 },  { dx: 1, dy: -1 },
        { dx: 0, dy: -2 }, { dx: -1, dy: -2 },
        { dx: 0, dy: 1 },  { dx: -1, dy: 1 }
    ];

    var bestSpot = null;
    var bestPri = -1;

    for (var a = 0; a < anchors.length; a++) {
        var ax = anchors[a].x;
        var ay = anchors[a].y;
        for (var t = 0; t < touchOffsets.length; t++) {
            var cx = ax + touchOffsets[t].dx - off;
            var cy = ay + touchOffsets[t].dy - off;
            var liq = canPlacePumpOnLiquid(team, cx, cy);
            if (!liq) continue;

            // Skip if another Bio-Pump is already right beside this spot
            if (mainComp.bioPumps && minDistToBuilds(cx, cy, mainComp.bioPumps) < 5) continue;

            var pri = 1;
            if (liq === "arkycite") pri = (!mainComp.pumpedLiquids || mainComp.pumpedLiquids.arkycite === 0) ? 10 : 5;
            else if (liq === "slag") pri = (!mainComp.pumpedLiquids || mainComp.pumpedLiquids.slag === 0) ? 9 : 4;
            else if (liq === "water") pri = (!mainComp.pumpedLiquids || mainComp.pumpedLiquids.water === 0) ? 6 : 2;
            else if (liq === "oil") pri = 3;

            if (pri > bestPri) {
                bestPri = pri;
                bestSpot = { x: cx, y: cy };
            }
        }
    }

    if (bestSpot) {
        return placeBioPumpSafe(team, bestSpot.x, bestSpot.y);
    }
    return false;
}

function planLiquidHighway(colony) {
    var refs = colonyMod.refs;
    if (!refs.bioPumpBlock || colony.hearts <= 0) return null;
    var team = colony.team;
    var mainComp = colony.components[0];
    if (!mainComp || (mainComp.cords.length === 0 && mainComp.hearts.length === 0)) return null;

    var maxPumps = Math.min(5, 2 + Math.floor(colony.stage / 2) + Math.floor(colony.hearts / 2));
    if (mainComp.bioPumps && mainComp.bioPumps.length >= maxPumps) return null;

    // Prioritize missing Arkycite, then Slag, then Water/Oil!
    var wanted = [];
    if (!mainComp.pumpedLiquids || mainComp.pumpedLiquids.arkycite === 0) wanted.push("arkycite");
    if (!mainComp.pumpedLiquids || mainComp.pumpedLiquids.slag === 0) wanted.push("slag");
    if (!mainComp.pumpedLiquids || mainComp.pumpedLiquids.water === 0) wanted.push("water");
    if (wanted.length === 0) wanted = ["arkycite", "slag", "water", "oil"];

    var anchors = [];
    for (var h = 0; h < mainComp.hearts.length && anchors.length < 3; h++) {
        if (mainComp.hearts[h].tile) {
            anchors.push({ x: mainComp.hearts[h].tile.x, y: mainComp.hearts[h].tile.y });
        }
    }
    var cordStep = Math.max(1, Math.floor(mainComp.cords.length / 5));
    for (var c = 0; c < mainComp.cords.length && anchors.length < 7; c += cordStep) {
        anchors.push({ x: mainComp.cords[c].x, y: mainComp.cords[c].y });
    }
    if (anchors.length === 0) return null;

    var off = blockOffset(2);

    for (var wi = 0; wi < wanted.length; wi++) {
        var targetLiq = wanted[wi];
        var bestSpot = null;
        var bestGoal = null;
        var bestAnchor = null;
        var bestDist = 42;

        for (var a = 0; a < anchors.length; a++) {
            var anc = anchors[a];
            for (var dx = -34; dx <= 34; dx += 2) {
                for (var dy = -34; dy <= 34; dy += 2) {
                    var dist = Math.abs(dx) + Math.abs(dy);
                    if (dist < 2 || dist > 40 || dist >= bestDist) continue;
                    var tx = anc.x + dx;
                    var ty = anc.y + dy;

                    var liqFound = canPlacePumpOnLiquid(team, tx, ty);
                    if (liqFound !== targetLiq) continue;
                    if (mainComp.bioPumps && minDistToBuilds(tx, ty, mainComp.bioPumps) < 6) continue;
                    var liqThr = colonyMod.isDeathAvoidanceEnabled() ? colonyMod.getGroundThreat(team, tx, ty) : 0;
                    if (liqThr >= 7.0) continue;

                    var perim = [
                        { x: tx + off, y: ty + off - 1 },
                        { x: tx + off + 1, y: ty + off - 1 },
                        { x: tx + off, y: ty + off + 2 },
                        { x: tx + off + 1, y: ty + off + 2 },
                        { x: tx + off - 1, y: ty + off },
                        { x: tx + off - 1, y: ty + off + 1 },
                        { x: tx + off + 2, y: ty + off },
                        { x: tx + off + 2, y: ty + off + 1 }
                    ];
                    var shorePt = null;
                    var bestShoreD = 99999;
                    for (var pi = 0; pi < perim.length; pi++) {
                        if (!isTileWalkableForCord(perim[pi].x, perim[pi].y, team)) continue;
                        var sd = Math.abs(perim[pi].x - anc.x) + Math.abs(perim[pi].y - anc.y);
                        if (sd < bestShoreD) {
                            bestShoreD = sd;
                            shorePt = perim[pi];
                        }
                    }
                    if (!shorePt) continue;

                    var effLiqDist = dist + liqThr * 3.0;
                    if (effLiqDist >= bestDist) continue;
                    bestDist = effLiqDist;
                    bestSpot = { x: tx, y: ty, liquid: targetLiq };
                    bestGoal = shorePt;
                    bestAnchor = anc;
                }
            }
        }

        if (!bestSpot || !bestGoal || !bestAnchor) continue;

        var startPt = bestAnchor;
        var minStartD = Math.abs(bestGoal.x - bestAnchor.x) + Math.abs(bestGoal.y - bestAnchor.y);
        var stride = Math.max(1, Math.floor(mainComp.cords.length / 40));
        for (var ci = 0; ci < mainComp.cords.length; ci += stride) {
            var cp = mainComp.cords[ci];
            var cd = Math.abs(bestGoal.x - cp.x) + Math.abs(bestGoal.y - cp.y);
            if (cd < minStartD) {
                minStartD = cd;
                startPt = { x: cp.x, y: cp.y };
            }
        }

        // exactGoal = true guarantees cord reaches shorePt itself so Bio-Pump links directly via proximity!
        var path = computeCordPath(startPt.x, startPt.y, bestGoal.x, bestGoal.y, team, 46, true);
        if (path !== null) {
            return { kind: "pump", path: path, pumpSpot: bestSpot, shorePt: bestGoal };
        }
    }

    return null;
}

function planClusterLink(colony) {
    if (colony.components.length < 2) return null;
    var team = colony.team;
    var main = colony.components[0];
    if (main.cords.length === 0 && main.hearts.length === 0) return null;

    var mainPts = [];
    var mStep = Math.max(1, Math.floor(main.cords.length / 35));
    for (var i = 0; i < main.cords.length; i += mStep) {
        mainPts.push({ x: main.cords[i].x, y: main.cords[i].y });
    }
    for (var h = 0; h < main.hearts.length; h++) {
        if (main.hearts[h].tile) mainPts.push({ x: main.hearts[h].tile.x, y: main.hearts[h].tile.y });
    }

    var bestPair = null;
    var bestScore = 999999;
    var bestMaxRange = 30;

    for (var ci = 1; ci < colony.components.length && ci < 8; ci++) {
        var other = colony.components[ci];
        var hasHusk = !!(other.dropHusks && other.dropHusks.length > 0);
        var hasLogi = !!((other.payloadCatapults && other.payloadCatapults.length > 0) ||
                         (other.payloadDrivers && other.payloadDrivers.length > 0));
        if (other.size < 2 && other.hearts.length === 0 && other.drills.length === 0 && !hasHusk && !hasLogi) continue;

        var otherPts = [];
        var oStep = Math.max(1, Math.floor(other.cords.length / 20));
        for (var j = 0; j < other.cords.length; j += oStep) {
            otherPts.push({ x: other.cords[j].x, y: other.cords[j].y });
        }
        for (var oh = 0; oh < other.hearts.length; oh++) {
            if (other.hearts[oh].tile) otherPts.push({ x: other.hearts[oh].tile.x, y: other.hearts[oh].tile.y });
        }
        for (var od = 0; od < other.drills.length; od++) {
            if (other.drills[od].build && other.drills[od].build.tile) {
                otherPts.push({ x: other.drills[od].build.tile.x, y: other.drills[od].build.tile.y });
            }
        }
        if (hasHusk) {
            for (var hk = 0; hk < other.dropHusks.length; hk++) {
                if (other.dropHusks[hk] && other.dropHusks[hk].tile) {
                    otherPts.push({ x: other.dropHusks[hk].tile.x, y: other.dropHusks[hk].tile.y });
                }
            }
        }
        if (other.payloadCatapults) {
            for (var pc = 0; pc < other.payloadCatapults.length; pc++) {
                if (other.payloadCatapults[pc].build && other.payloadCatapults[pc].build.tile) {
                    otherPts.push({ x: other.payloadCatapults[pc].build.tile.x, y: other.payloadCatapults[pc].build.tile.y });
                }
            }
        }
        if (other.payloadDrivers) {
            for (var pd = 0; pd < other.payloadDrivers.length; pd++) {
                if (other.payloadDrivers[pd].build && other.payloadDrivers[pd].build.tile) {
                    otherPts.push({ x: other.payloadDrivers[pd].build.tile.x, y: other.payloadDrivers[pd].build.tile.y });
                }
            }
        }

        // Allow longer cord bridges (up to 44 tiles) to rescue & anchor Drop-Brood Husks or Logistics Hubs!
        var maxDist = (hasHusk || hasLogi) ? 44 : 28;
        var prioBonus = hasHusk ? -8 : (hasLogi ? -5 : 0);

        for (var a = 0; a < mainPts.length; a++) {
            for (var b = 0; b < otherPts.length; b++) {
                var d = Math.abs(mainPts[a].x - otherPts[b].x) + Math.abs(mainPts[a].y - otherPts[b].y);
                if (d >= 2 && d < maxDist) {
                    var sc = d + prioBonus;
                    if (sc < bestScore) {
                        bestScore = sc;
                        bestPair = { from: mainPts[a], to: otherPts[b] };
                        bestMaxRange = maxDist + 2;
                    }
                }
            }
        }
    }

    if (!bestPair) return null;
    var path = computeCordPath(bestPair.from.x, bestPair.from.y, bestPair.to.x, bestPair.to.y, team, bestMaxRange);
    if (path && path.length > 0) {
        return { kind: "link", path: path, drillSpot: null };
    }
    return null;
}

function advanceActiveHighway(colony) {
    var team = colony.team;
    var tid = String(team.id);
    var plan = teamPlans[tid];
    if (!plan) return false;

    // Respect Play-As-Neoplasm Spread toggle
    if (!colony.autoExpand) {
        delete teamPlans[tid];
        return false;
    }

    var refs = colonyMod.refs;
    var grown = 0;
    var stepsPerTick = 2;

    if (typeof plan.stepIdx !== "number") plan.stepIdx = 0;
    while (plan.stepIdx < plan.path.length && grown < stepsPerTick) {
        var step = plan.path[plan.stepIdx++];
        if (isOwnCordAt(step.x, step.y, team)) continue;

        if (!isTileWalkableForCord(step.x, step.y, team)) {
            delete teamPlans[tid];
            return false;
        }

        var linked = false;
        for (var d = 0; d < 4; d++) {
            if (isOwnOrganAt(step.x + DIRS4[d].dx, step.y + DIRS4[d].dy, team)) {
                linked = true;
                break;
            }
        }
        if (!linked) {
            delete teamPlans[tid];
            return false;
        }

        try {
            var tile = Vars.world.tile(step.x, step.y);
            if (tile && colonyMod.setTileNet(tile, refs.cordBlock, team)) {
                grown++;
            }
        } catch (e) {
            delete teamPlans[tid];
            return false;
        }
    }

    if (plan.stepIdx >= plan.path.length) {
        if (plan.kind === "ore" && plan.drillSpot && refs.drillBlock) {
            var ds = plan.drillSpot;
            if (canPlaceOrganFootprint(2, team, ds.x, ds.y, true, true)) {
                try {
                    var dtile = Vars.world.tile(ds.x, ds.y);
                    if (dtile && colonyMod.setTileNet(dtile, refs.drillBlock, team)) {
                        var pFx = colonyMod.getHatchEffect();
                        if (pFx) {
                            pFx.at(ds.x * Vars.tilesize, ds.y * Vars.tilesize);
                        }
                    }
                } catch (eDrill) {
                    // Ignore
                }
            }
        } else if (plan.kind === "choke" && plan.choke) {
            tryFortifyChokepoint(colony);
        } else if (plan.kind === "pump" && plan.pumpSpot && refs.bioPumpBlock) {
            if (plan.shorePt && !isOwnCordAt(plan.shorePt.x, plan.shorePt.y, team) &&
                isTileWalkableForCord(plan.shorePt.x, plan.shorePt.y, team)) {
                try {
                    var st = Vars.world.tile(plan.shorePt.x, plan.shorePt.y);
                    if (st) colonyMod.setTileNet(st, refs.cordBlock, team);
                } catch (eSh) {}
            }
            placeBioPumpSafe(team, plan.pumpSpot.x, plan.pumpSpot.y);
        }
        delete teamPlans[tid];
    }

    return grown > 0;
}

function isSafeToPruneCord(x, y, team) {
    var cordBlk = colonyMod.refs.cordBlock;
    var cardNeighbors = [];
    for (var d = 0; d < 4; d++) {
        var nx = x + DIRS4[d].dx;
        var ny = y + DIRS4[d].dy;
        var nt = Vars.world.tile(nx, ny);
        if (!nt || !nt.build || nt.build.dead || nt.build.team !== team) continue;
        if (nt.build.block === cordBlk) {
            cardNeighbors.push({ x: nx, y: ny });
        } else if (colonyMod.isNeoplasmOrgan(nt.build.block)) {
            return false;
        }
    }
    if (cardNeighbors.length < 2) return false;

    var inCarpet = false;
    var quads = [[0, 0], [-1, 0], [0, -1], [-1, -1]];
    for (var q = 0; q < 4; q++) {
        var qx = x + quads[q][0];
        var qy = y + quads[q][1];
        if (isOwnCordAt(qx, qy, team) &&
            isOwnCordAt(qx + 1, qy, team) &&
            isOwnCordAt(qx, qy + 1, team) &&
            isOwnCordAt(qx + 1, qy + 1, team)) {
            inCarpet = true;
            break;
        }
    }
    if (!inCarpet) return false;

    var start = cardNeighbors[0];
    var vis = {};
    var bfs = [start];
    vis[tileKey(start.x, start.y)] = true;
    var head = 0;

    while (head < bfs.length) {
        var cur = bfs[head++];
        for (var i = 0; i < 4; i++) {
            var tx = cur.x + DIRS4[i].dx;
            var ty = cur.y + DIRS4[i].dy;
            if (tx === x && ty === y) continue;
            if (Math.abs(tx - x) > 1 || Math.abs(ty - y) > 1) continue;
            var k = tileKey(tx, ty);
            if (vis[k]) continue;
            if (isOwnCordAt(tx, ty, team)) {
                vis[k] = true;
                bfs.push({ x: tx, y: ty });
            }
        }
    }

    for (var c = 0; c < cardNeighbors.length; c++) {
        if (!vis[tileKey(cardNeighbors[c].x, cardNeighbors[c].y)]) return false;
    }
    return true;
}

function pruneRedundantCordCarpets(colony) {
    var team = colony.team;
    var main = colony.components[0];
    if (!main || main.cords.length < 30) return;

    var cords = main.cords;
    var total = cords.length;
    var checked = 0;
    var pruned = 0;
    var maxChecks = Math.min(32, total);
    var maxPrunes = 2;

    while (checked < maxChecks && pruned < maxPrunes) {
        var idx = (pruneCursor + checked) % total;
        checked++;
        var c = cords[idx];
        if (!c || !c.build || c.build.dead) continue;
        try {
            if (c.build.items && c.build.items.any()) continue;
        } catch (eIt) {
            continue;
        }

        if (isSafeToPruneCord(c.x, c.y, team)) {
            try {
                var tile = Vars.world.tile(c.x, c.y);
                if (tile && tile.build === c.build && colonyMod.removeTileNet(tile)) {
                    pruned++;
                }
            } catch (eRem) {
                // Ignore
            }
        }
    }

    pruneCursor = (pruneCursor + checked) % Math.max(1, total);
}

// =============================================================================
// 2. SMART ZONED PLACEMENT HELPER (Factories, Storage Sacs, Spawners)
// =============================================================================
function findSmartPlacementSpot(block, comp, team, zonePref, anchorBuildings) {
    if (!block || !comp || comp.cords.length === 0) return null;

    var size = block.size;
    var step = Math.ceil(size / 2);
    var threat = getEnemyThreatPoint(team, comp.centerX, comp.centerY);

    var pool = [];
    if (anchorBuildings && anchorBuildings.length > 0) {
        for (var a = 0; a < anchorBuildings.length; a++) {
            var ab = anchorBuildings[a];
            var abBuild = (ab && ab.build) ? ab.build : ab;
            if (!abBuild || !abBuild.tile) continue;
            for (var dx = -6; dx <= 6; dx += 2) {
                for (var dy = -6; dy <= 6; dy += 2) {
                    var tx = abBuild.tile.x + dx;
                    var ty = abBuild.tile.y + dy;
                    if (isOwnCordAt(tx, ty, team)) pool.push({ x: tx, y: ty });
                }
            }
        }
    }

    var cordSample = Math.min(22, comp.cords.length);
    var stride = Math.max(1, Math.floor(comp.cords.length / cordSample));
    for (var i = 0; i < comp.cords.length; i += stride) {
        pool.push({ x: comp.cords[i].x, y: comp.cords[i].y });
    }

    var tested = {};
    var bestSpot = null;
    var bestScore = -999999;

    for (var p = 0; p < pool.length; p++) {
        var base = pool[p];
        for (var d = 0; d < 4; d++) {
            var cx = base.x + DIRS4[d].dx * step;
            var cy = base.y + DIRS4[d].dy * step;
            var key = tileKey(cx, cy);
            if (tested[key]) continue;
            tested[key] = true;

            if (!canPlaceOrganFootprint(size, team, cx, cy, true, true)) continue;

            var openPerim = countOpenPerimeterTiles(size, team, cx, cy);
            if (openPerim < size + 2) continue;

            var spotThreat = colonyMod.isDeathAvoidanceEnabled() ? colonyMod.getGroundThreat(team, cx, cy) : 0;
            if (zonePref === "backline" && spotThreat >= 4.0) continue;
            if (spotThreat >= 9.0) continue;

            var score = openPerim * 18;
            if (spotThreat > 0.25) {
                score -= spotThreat * (zonePref === "backline" ? 26.0 : 10.0);
            }

            if (anchorBuildings && anchorBuildings.length > 0) {
                var minAnchorDist = 99999;
                for (var k = 0; k < anchorBuildings.length; k++) {
                    var an = anchorBuildings[k];
                    var anB = (an && an.build) ? an.build : an;
                    if (!anB || !anB.tile) continue;
                    var ad = Math.abs(cx - anB.tile.x) + Math.abs(cy - anB.tile.y);
                    if (ad < minAnchorDist) minAnchorDist = ad;
                }
                if (minAnchorDist < 99999) {
                    score += Math.max(0, 120 - minAnchorDist * 5);
                }
            }

            if (threat) {
                var dThreat = Math.sqrt(((cx - threat.x) * (cx - threat.x)) + ((cy - threat.y) * (cy - threat.y)));
                var centerThreat = Math.sqrt(((comp.centerX - threat.x) * (comp.centerX - threat.x)) + ((comp.centerY - threat.y) * (comp.centerY - threat.y)));
                var relBack = dThreat - centerThreat;
                if (zonePref === "backline") score += relBack * 4.5;
                else if (zonePref === "frontline") score -= relBack * 3.5;
            }

            score += Math.random() * 8.0;

            if (score > bestScore) {
                bestScore = score;
                bestSpot = { x: cx, y: cy };
            }
        }
    }

    return bestSpot;
}

function placeOrganSafe(block, team, spot) {
    if (!block || !team || !spot) return false;
    try {
        var tile = Vars.world.tile(spot.x, spot.y);
        if (!tile) return false;
        if (!colonyMod.setTileNet(tile, block, team)) return false;
        var pFx = colonyMod.getHatchEffect();
        if (pFx) {
            pFx.at(spot.x * Vars.tilesize, spot.y * Vars.tilesize);
        }
        return true;
    } catch (e) {
        return false;
    }
}

function tryScaleFactoriesAndStorage(colony) {
    var refs = colonyMod.refs;
    var team = colony.team;

    for (var c = 0; c < colony.components.length && c < 3; c++) {
        var comp = colony.components[c];
        if (comp.hearts.length === 0 || (comp.baseDrills.length === 0 && (!comp.bioPumps || comp.bioPumps.length === 0))) continue;

        // Effective oxide throughput: Hyper-Oxide Refinery counts as 3 standard Oxide Vats!
        var standardVats = Math.max(0, comp.oxideVats.length - comp.hyperOxides.length);
        var effectiveOxideCap = standardVats + comp.hyperOxides.length * 3;
        var neededOxideCap = Math.min(8, Math.max(1, Math.ceil(comp.oxideSpawners / 2) + (colony.stage >= 3 ? 1 : 0)));

        // 0. Priority (Stage 2+): Arkyic Bio-Digestor whenever connected Bio-Pumps extract Arkycite
        if (refs.arkyicDigestorBlock && colony.stage >= 2 && comp.pumpedLiquids && comp.pumpedLiquids.arkycite > 0) {
            var neededArkyDig = Math.min(2, comp.pumpedLiquids.arkycite);
            if (!comp.arkyicDigestors || comp.arkyicDigestors.length < neededArkyDig) {
                var aAnchors = comp.bioPumps.length > 0 ? comp.bioPumps : comp.hearts;
                var aSpot = findSmartPlacementSpot(refs.arkyicDigestorBlock, comp, team, "backline", aAnchors);
                if (aSpot && placeOrganSafe(refs.arkyicDigestorBlock, team, aSpot)) return true;
            }
        }

        // 1. Stage 3+: Hyper-Oxide Refinery (3x throughput) when oxide demand is heavy
        if (refs.hyperOxideBlock && colony.stage >= 3 && (comp.oxideSpawners >= 3 || colony.stage >= 4)) {
            var maxHyper = colony.stage >= 4 ? 2 : 1;
            if (comp.hyperOxides.length < maxHyper && effectiveOxideCap < neededOxideCap + 1) {
                var hSpot = findSmartPlacementSpot(refs.hyperOxideBlock, comp, team, "backline", comp.baseDrills);
                if (hSpot && placeOrganSafe(refs.hyperOxideBlock, team, hSpot)) return true;
            }
        }

        // 2. Standard Oxide Vats (1 initial early-game vat once base drills exist; scales freely in Stage 2+)
        if (refs.oxideBlock && (colony.stage >= 2 || comp.oxideSpawners > 0 || (comp.baseDrills.length >= 1 && effectiveOxideCap < 1))) {
            var targetOxideCap = (colony.stage < 2) ? 1 : neededOxideCap;
            if (effectiveOxideCap < targetOxideCap) {
                var vatSpot = findSmartPlacementSpot(refs.oxideBlock, comp, team, "backline", comp.baseDrills);
                if (vatSpot && placeOrganSafe(refs.oxideBlock, team, vatSpot)) return true;
            }
        }

        // 3. Stage 2+: Carbon Digestor (2x2 base -> graphite) when graphitic walls/drills are scarce
        if (refs.carbonDigestorBlock && colony.stage >= 2) {
            var neededDig = (comp.drillsByTier[1] === 0) ? 2 : ((comp.drillsByTier[1] < 2 || comp.heavySpawners > comp.drillsByTier[1] * 2) ? 1 : 0);
            if (comp.carbonDigestors.length < neededDig) {
                var digSpot = findSmartPlacementSpot(refs.carbonDigestorBlock, comp, team, "backline", comp.baseDrills);
                if (digSpot && placeOrganSafe(refs.carbonDigestorBlock, team, digSpot)) return true;
            }
        }

        // 4. Stage 3+: Tungsten Calcifier (3x3 graphite -> tungsten) when tungsten veins are scarce/contested
        var hasHeavySupply = (comp.drillsByTier[1] > 0 || comp.carbonDigestors.length > 0);
        if (refs.tungstenCalcifierBlock && colony.stage >= 3 && hasHeavySupply) {
            var neededCalc = (comp.drillsByTier[3] === 0) ? 2 : ((comp.drillsByTier[3] < 2 || comp.apexSpawners > comp.drillsByTier[3] * 2) ? 1 : 0);
            if (comp.tungstenCalcifiers.length < neededCalc) {
                var calcAnchors = comp.carbonDigestors.length > 0 ? comp.carbonDigestors : comp.heavyDrills;
                var calcSpot = findSmartPlacementSpot(refs.tungstenCalcifierBlock, comp, team, "backline", calcAnchors);
                if (calcSpot && placeOrganSafe(refs.tungstenCalcifierBlock, team, calcSpot)) return true;
            }
        }

        // 5. Stage 3+: Adrenal Fermenter (3x3 oxide -> Adrenal Surge + nearby spawner boost) near spawner hubs
        if (refs.adrenalFermenterBlock && colony.stage >= 3 && comp.oxideVats.length >= 1 && comp.spawnerBuilds.length >= 3) {
            var neededFerm = (colony.stage >= 4 && effectiveOxideCap >= 3) ? 2 : 1;
            if (comp.adrenalFermenters.length < neededFerm) {
                var fermAnchors = comp.spawnerBuilds.length > 0 ? comp.spawnerBuilds : comp.oxideVats;
                var fermSpot = findSmartPlacementSpot(refs.adrenalFermenterBlock, comp, team, "backline", fermAnchors);
                if (fermSpot && placeOrganSafe(refs.adrenalFermenterBlock, team, fermSpot)) return true;
            }
        }

        // 5b. Stage 3+: Spore Drop Sac (Orbital Drop-Pod Launcher) — mid/late game only so early game stays clean!
        if (refs.dropLauncherBlock && config.dropPodsEnabled() && colony.stage >= 3 && colony.hearts >= 2 && comp.oxideVats.length >= 2) {
            var maxDrop = (colony.stage >= 4 || evoMod.getTraitTier(team, "containment") >= 2) ? 2 : 1;
            if (!comp.dropLaunchers || comp.dropLaunchers.length < maxDrop) {
                var dropSpot = findSmartPlacementSpot(refs.dropLauncherBlock, comp, team, "backline", comp.oxideVats);
                if (dropSpot && placeOrganSafe(refs.dropLauncherBlock, team, dropSpot)) return true;
            }
        }

        // 6. Vascular Storage Sacs (40-capacity ore buffers) near Oxide Vats / spawner hubs
        if (refs.storageSacBlock && colony.stage >= 2 && comp.drills.length >= 2) {
            var neededSacs = Math.min(3, colony.stage >= 4 ? 2 : 1);
            if (comp.storageSacs.length < neededSacs) {
                var sacAnchors = comp.oxideVats.length > 0 ? comp.oxideVats : comp.baseDrills;
                var sacSpot = findSmartPlacementSpot(refs.storageSacBlock, comp, team, "backline", sacAnchors);
                if (sacSpot && placeOrganSafe(refs.storageSacBlock, team, sacSpot)) return true;
            }
        }
    }
    return false;
}

// =============================================================================
// 3. SMART SYNAPSE RELAYS & FRONTLINE DEFENSE WEAVING
// =============================================================================
function minDistToBuilds(x, y, list) {
    var best = 99999;
    for (var i = 0; i < list.length; i++) {
        var b = (list[i] && list[i].build) ? list[i].build : list[i];
        if (!b || !b.tile) continue;
        var d = Math.abs(x - b.tile.x) + Math.abs(y - b.tile.y);
        if (d < best) best = d;
    }
    return best;
}

function tryPlaceHighwaySynapse(colony) {
    var refs = colonyMod.refs;
    if (!refs.synapseBlock || colony.stage < 2) return false;
    var team = colony.team;
    var main = colony.components[0];
    if (!main || main.cords.length < 25) return false;

    var maxSynapses = Math.min(8, 1 + Math.floor(main.cords.length / 45));
    if (main.synapses.length >= maxSynapses) return false;

    // Look for a cord on a long ore highway far from existing Hearts & Synapses
    var stride = Math.max(1, Math.floor(main.cords.length / 35));
    for (var i = 0; i < main.cords.length; i += stride) {
        var c = main.cords[i];
        var dHeart = minDistToBuilds(c.x, c.y, main.hearts);
        if (dHeart < 11) continue;
        var dSyn = minDistToBuilds(c.x, c.y, main.synapses);
        if (dSyn < 15) continue;

        for (var d = 0; d < 4; d++) {
            var cx = c.x + DIRS4[d].dx;
            var cy = c.y + DIRS4[d].dy;
            if (!canPlaceOrganFootprint(2, team, cx, cy, true, true)) continue;
            if (countOpenPerimeterTiles(2, team, cx, cy) < 4) continue;
            if (placeOrganSafe(refs.synapseBlock, team, { x: cx, y: cy })) {
                return true;
            }
        }
    }
    return false;
}

function isTerrainBarrier(x, y) {
    if (!isInBounds(x, y, 1)) return true;
    var t = Vars.world.tile(x, y);
    if (!t) return true;
    try {
        if (t.solid() && t.build == null) return true;
        var fl = t.floor();
        if (fl) {
            if (fl.isDeep && fl.isDeep()) return true;
            if (typeof fl.damageTaken === "number" && fl.damageTaken > 0) return true;
            if (fl.liquidDrop && fl.liquidDrop.name && String(fl.liquidDrop.name) === "slag") return true;
        }
    } catch (e) {
        return true;
    }
    return false;
}

function measurePassageWidth(cx, cy, px, py, maxHalf) {
    var left = maxHalf + 1;
    var right = maxHalf + 1;
    for (var s = 1; s <= maxHalf; s++) {
        if (left > maxHalf && isTerrainBarrier(Math.round(cx + px * s), Math.round(cy + py * s))) {
            left = s;
        }
        if (right > maxHalf && isTerrainBarrier(Math.round(cx - px * s), Math.round(cy - py * s))) {
            right = s;
        }
        if (left <= maxHalf && right <= maxHalf) break;
    }
    return { left: left, right: right, width: left + right - 1, pinchedBoth: (left <= maxHalf && right <= maxHalf) };
}

function getOrFindTacticalChokepoint(colony) {
    var team = colony.team;
    var tid = String(team.id);
    var main = colony.components[0];
    if (!main || main.hearts.length === 0) return null;

    var cached = teamChokes[tid];
    if (cached && (Time.time - cached.stamp) < 2100) {
        return cached;
    }

    var threat = getEnemyThreatPoint(team, main.centerX, main.centerY);
    if (!threat) return null;

    var frontHeart = null;
    var bestHD = 999999999;
    for (var h = 0; h < main.hearts.length; h++) {
        var hb = main.hearts[h];
        if (!hb || hb.dead || !hb.tile) continue;
        var hd = ((hb.tile.x - threat.x) * (hb.tile.x - threat.x)) + ((hb.tile.y - threat.y) * (hb.tile.y - threat.y));
        if (hd < bestHD) {
            bestHD = hd;
            frontHeart = hb;
        }
    }
    if (!frontHeart || !frontHeart.tile) return null;

    var hx = frontHeart.tile.x;
    var hy = frontHeart.tile.y;
    var dx = threat.x - hx;
    var dy = threat.y - hy;
    var totalDist = Math.sqrt(dx * dx + dy * dy);
    if (totalDist < 12) return null;

    var ux = dx / totalDist;
    var uy = dy / totalDist;
    var px = -uy;
    var py = ux;

    var maxScanForward = Math.min(34, Math.floor(totalDist * 0.45));
    var bestChoke = null;
    var bestScore = -99999;

    for (var fwd = 9; fwd <= maxScanForward; fwd += 3) {
        for (var lat = -12; lat <= 12; lat += 4) {
            var cx = Math.round(hx + ux * fwd + px * lat);
            var cy = Math.round(hy + uy * fwd + py * lat);
            if (!isInBounds(cx, cy, 5)) continue;
            if (isTerrainBarrier(cx, cy)) continue;

            var pw = measurePassageWidth(cx, cy, px, py, 10);
            var score = 0;
            if (pw.pinchedBoth && pw.width >= 4 && pw.width <= 18) {
                score = 220 - Math.abs(pw.width - 9) * 14 - Math.abs(lat) * 3 - Math.abs(fwd - 18) * 1.8;
            } else if ((pw.left <= 9 || pw.right <= 9) && fwd >= 10 && fwd <= 22) {
                score = 95 - Math.abs(lat) * 4 - Math.abs(fwd - 14) * 2.0;
            } else {
                continue;
            }

            if (colonyMod.isDeathAvoidanceEnabled()) {
                var cThr = colonyMod.getGroundThreat(team, cx, cy);
                if (cThr >= 7.5) continue;
                var aheadX = Math.round(cx + ux * 5);
                var aheadY = Math.round(cy + uy * 5);
                var aheadThr = isInBounds(aheadX, aheadY, 2) ? colonyMod.getGroundThreat(team, aheadX, aheadY) : 0;
                if (aheadThr >= 1.5 && aheadThr <= 7.0) {
                    score += Math.min(75, aheadThr * 14);
                }
                score -= cThr * 12;
            }

            if (score > bestScore) {
                bestScore = score;
                bestChoke = {
                    x: cx,
                    y: cy,
                    ux: ux,
                    uy: uy,
                    px: px,
                    py: py,
                    width: pw.width,
                    natural: pw.pinchedBoth,
                    stamp: Time.time
                };
            }
        }
    }

    if (!bestChoke) {
        var fDist = Math.min(12, Math.max(7, Math.floor(totalDist * 0.25)));
        var fx = Math.round(hx + ux * fDist);
        var fy = Math.round(hy + uy * fDist);
        if (isInBounds(fx, fy, 5) && !isTerrainBarrier(fx, fy)) {
            bestChoke = {
                x: fx,
                y: fy,
                ux: ux,
                uy: uy,
                px: px,
                py: py,
                width: 12,
                natural: false,
                stamp: Time.time
            };
        }
    }

    if (bestChoke) {
        teamChokes[tid] = bestChoke;
    }
    return bestChoke;
}

function planChokepointHighway(colony) {
    var refs = colonyMod.refs;
    if (!refs.cordBlock || colony.hearts <= 0) return null;
    var main = colony.components[0];
    if (!main || main.cords.length < 4) return null;

    var choke = getOrFindTacticalChokepoint(colony);
    if (!choke) return null;

    var nearestCord = null;
    var bestD = 99999;
    var stride = Math.max(1, Math.floor(main.cords.length / 45));
    for (var i = 0; i < main.cords.length; i += stride) {
        var c = main.cords[i];
        var d = Math.abs(c.x - choke.x) + Math.abs(c.y - choke.y);
        if (d < bestD) {
            bestD = d;
            nearestCord = c;
        }
    }
    if (!nearestCord || bestD <= 4 || bestD > 36) return null;

    var path = computeCordPath(nearestCord.x, nearestCord.y, choke.x, choke.y, colony.team, 40, true);
    if (path && path.length > 0) {
        return { kind: "choke", path: path, choke: choke };
    }
    return null;
}

function tryPlaceAtChokeArc(block, team, choke, fwdMin, fwdMax, latList, minSpacingList, minSpacingDist, requireCordTouch) {
    if (!block || !choke) return false;
    var sz = block.size || 2;
    for (var fwd = fwdMin; fwd <= fwdMax; fwd++) {
        for (var li = 0; li < latList.length; li++) {
            var lat = latList[li];
            var cx = Math.round(choke.x + choke.ux * fwd + choke.px * lat);
            var cy = Math.round(choke.y + choke.uy * fwd + choke.py * lat);
            if (!canPlaceOrganFootprint(sz, team, cx, cy, true, requireCordTouch)) continue;
            if (sz >= 2 && countOpenPerimeterTiles(sz, team, cx, cy) < 3) continue;
            if (minSpacingList && minSpacingDist > 0 && minDistToBuilds(cx, cy, minSpacingList) < minSpacingDist) continue;
            if (placeOrganSafe(block, team, { x: cx, y: cy })) return true;
        }
    }
    return false;
}

function tryFortifyChokepoint(colony) {
    var refs = colonyMod.refs;
    var team = colony.team;
    var main = colony.components[0];
    if (!main || main.hearts.length === 0) return false;

    var choke = getOrFindTacticalChokepoint(colony);
    if (!choke) return false;

    var nearCordDist = 99999;
    var stride = Math.max(1, Math.floor(main.cords.length / 40));
    for (var i = 0; i < main.cords.length; i += stride) {
        var d = Math.abs(main.cords[i].x - choke.x) + Math.abs(main.cords[i].y - choke.y);
        if (d < nearCordDist) nearCordDist = d;
    }
    if (nearCordDist > 7) return false;

    var backX = Math.round(choke.x - choke.ux * 2);
    var backY = Math.round(choke.y - choke.uy * 2);
    if (isTileWalkableForCord(backX, backY, team) && !isOwnCordAt(backX, backY, team)) {
        for (var dd = 0; dd < 4; dd++) {
            if (isOwnOrganAt(backX + DIRS4[dd].dx, backY + DIRS4[dd].dy, team)) {
                try {
                    var bt = Vars.world.tile(backX, backY);
                    if (bt) colonyMod.setTileNet(bt, refs.cordBlock, team);
                } catch (eBack) {}
                break;
            }
        }
    }

    var stage = colony.stage;
    var hearts = colony.hearts;
    var fortT = evoMod.getTraitTier(team, "fortress");
    var cryoT = evoMod.getTraitTier(team, "cryo");
    var swT = evoMod.getTraitTier(team, "swarm");
    var aaT = evoMod.getTraitTier(team, "antiAir");
    var contT = evoMod.getTraitTier(team, "containment");
    var hasSlagOrArky = !!(main.pumpedLiquids && (main.pumpedLiquids.slag > 0 || main.pumpedLiquids.arkycite > 0));

    var bw = evoMod.getBuildWeights(team);
    var maxBastions = Math.min(8, Math.round(((fortT >= 2 ? 5 : 3) + Math.min(3, Math.floor(hearts / 2))) * bw.fortifyPriority));
    var maxCarapaces = Math.min(16, Math.round(((fortT >= 1 ? 9 : 6) + Math.min(6, hearts)) * bw.fortifyPriority));
    var maxSnares = Math.min(7, Math.round(((swT >= 1 ? 5 : 3) + Math.min(2, Math.floor(hearts / 2))) * bw.swarmDenialPriority));
    var maxAegis = Math.min(4, 1 + Math.floor(hearts / 2) + (fortT >= 2 ? 1 : 0));
    var maxLances = Math.min(6, Math.round(((cryoT >= 1 ? 2 : 1) + Math.floor(stage / 2) + Math.floor(hearts / 3)) * bw.artilleryPriority));
    var maxFlaks = Math.min(6, Math.round((((swT >= 2 || aaT >= 1) ? 3 : 1) + Math.floor(hearts / 2)) * bw.flakPriority));
    var maxHowitzers = Math.min(6, Math.round((((stage >= 3 || fortT >= 2 || contT >= 2 || cryoT >= 2) ? 2 : 0) + Math.floor(hearts / 3)) * bw.artilleryPriority));
    var maxSpitters = Math.min(4, 1 + Math.floor(hearts / 2) + (stage >= 3 ? 1 : 0));
    var maxVents = (swT >= 1 ? 5 : 3) + Math.min(3, Math.floor(hearts / 2));
    var maxMines = Math.min(10, 4 + stage * 2);

    // ADAPTIVE PRIORITY: Under heavy Anti-Air pressure, rush a Caustic Flak-Polyp early!
    if (bw.flakPriority >= 1.4 && refs.flakPolypBlock && main.flakPolyps && main.flakPolyps.length < 2) {
        if (tryPlaceAtChokeArc(refs.flakPolypBlock, team, choke, -5, -2, [4, -4, 0], main.flakPolyps, 9, true)) {
            return true;
        }
    }

    // LAYER 1: FRONT CHOKEPOINT WALL (Chitin Bastions on left/right shoulders leaving a 2-tile center sally gap!)
    if (refs.chitinBastionBlock && main.chitinBastions.length < maxBastions) {
        if (tryPlaceAtChokeArc(refs.chitinBastionBlock, team, choke, 0, 2, [3, -3, 6, -6], main.chitinBastions, 3, true)) {
            return true;
        }
    }

    // LAYER 2: TENDRIL SNARE (2x2 slow/web trap right behind the sally gap & bastion shoulders!)
    if (refs.tendrilSnareBlock && main.tendrilSnares.length < maxSnares) {
        if (tryPlaceAtChokeArc(refs.tendrilSnareBlock, team, choke, -3, -1, [0, 3, -3, 5, -5], main.tendrilSnares, 6, true)) {
            return true;
        }
    }

    // LAYER 3: BIO-AEGIS GLAND (Stage 3+ 3x3 pulsing shield dome + heal heart covering the chokepoint!)
    if (refs.aegisGlandBlock && stage >= 3 && main.aegisGlands.length < maxAegis) {
        if (tryPlaceAtChokeArc(refs.aegisGlandBlock, team, choke, -5, -3, [0, 3, -3], main.aegisGlands, 14, true)) {
            return true;
        }
    }

    // LAYER 4: MAGMA-BILE SPITTER (when Slag/Arkycite is pumped) OR BLIGHT VENT right behind the Bastions!
    if (refs.magmaSpitterBlock && hasSlagOrArky && main.magmaSpitters && main.magmaSpitters.length < maxSpitters) {
        if (tryPlaceAtChokeArc(refs.magmaSpitterBlock, team, choke, -4, -2, [2, -2, 5, -5, 0], main.magmaSpitters, 8, true)) {
            return true;
        }
    }
    if (refs.blightVentBlock && main.blightVents.length < maxVents) {
        if (tryPlaceAtChokeArc(refs.blightVentBlock, team, choke, -3, -1, [2, -2, 4, -4], main.blightVents, 6, true)) {
            return true;
        }
    }

    // LAYER 4b: CAUSTIC FLAK-POLYP (Dedicated Anti-Air Chokepoint Defense — prioritized against air pressure!)
    if (refs.flakPolypBlock && (stage >= 2 || swT >= 1 || aaT >= 1) && main.flakPolyps && main.flakPolyps.length < maxFlaks) {
        if (tryPlaceAtChokeArc(refs.flakPolypBlock, team, choke, -5, -2, [4, -4, 0, 7, -7], main.flakPolyps, 9, true)) {
            return true;
        }
    }

    // LAYER 5: SPINE LANCE TOWER (Stage 3+ long-range armor-piercing crystal sniper firing over the Bastion!)
    if (refs.spineLanceBlock && stage >= 3 && main.spineLances.length < maxLances) {
        if (tryPlaceAtChokeArc(refs.spineLanceBlock, team, choke, -7, -4, [3, -3, 0, 6, -6], main.spineLances, 8, true)) {
            return true;
        }
    }

    // LAYER 5a: SIPHON MAW (Stage 3+ vampiric leech turret beside chokepoint Bastions!)
    if (refs.siphonMawBlock && stage >= 3 && main.siphonMaws && main.siphonMaws.length < Math.min(3, 1 + Math.floor(hearts / 2))) {
        if (tryPlaceAtChokeArc(refs.siphonMawBlock, team, choke, -5, -2, [2, -2, 5, -5], main.siphonMaws, 9, true)) {
            return true;
        }
    }

    // LAYER 5a2: BURROW MAW (Stage 3+ subterranean rift organ tucked safely behind the choke!)
    if (refs.burrowMawBlock && stage >= 3 && main.burrowMaws && main.burrowMaws.length < (stage >= 4 ? 2 : 1)) {
        if (tryPlaceAtChokeArc(refs.burrowMawBlock, team, choke, -10, -7, [3, -3, 0], main.burrowMaws, 14, true)) {
            return true;
        }
    }

    // LAYER 5b: SPORE-HOWITZER SAC (Stage 3+ backline heavy siege artillery behind Bio-Aegis Glands!)
    if (refs.sporeHowitzerBlock && stage >= 3 && main.sporeHowitzers && main.sporeHowitzers.length < maxHowitzers) {
        if (tryPlaceAtChokeArc(refs.sporeHowitzerBlock, team, choke, -9, -6, [0, 4, -4], main.sporeHowitzers, 10, true)) {
            return true;
        }
    }

    // LAYER 6: CHITIN CARAPACE WING WALLS (2x2 extending the choke barrier cleanly to the canyon walls)
    if (refs.carapaceBlock && main.carapaces.length < maxCarapaces) {
        if (tryPlaceAtChokeArc(refs.carapaceBlock, team, choke, 0, 2, [5, -5, 7, -7, 2, -2], main.carapaces, 2, true)) {
            return true;
        }
    }

    // LAYER 7: CAUSTIC MINEFIELD seeded directly in front of the Bastion wall & sally gap!
    if (refs.mineBlock && main.mines.length < maxMines) {
        var mineLats = [0, 2, -2, 4, -4, 1, -1];
        for (var mf = 2; mf <= 4; mf++) {
            for (var ml = 0; ml < mineLats.length; ml++) {
                var mx = Math.round(choke.x + choke.ux * mf + choke.px * mineLats[ml]);
                var my = Math.round(choke.y + choke.uy * mf + choke.py * mineLats[ml]);
                if (!canPlaceOrganFootprint(1, team, mx, my, false, false)) continue;
                if (minDistToBuilds(mx, my, main.mines) < 3) continue;
                if (placeOrganSafe(refs.mineBlock, team, { x: mx, y: my })) return true;
            }
        }
    }

    return false;
}

function tryWeaveFrontlineDefense(colony) {
    if (!colony || colony.stage < 2) return false;
    if (tryFortifyChokepoint(colony)) return true;

    var refs = colonyMod.refs;
    var team = colony.team;
    var main = colony.components[0];
    var hasLiquidAmmo = !!(main && main.pumpedLiquids && (main.pumpedLiquids.slag > 0 || main.pumpedLiquids.arkycite > 0));
    if (!main || main.hearts.length === 0) return false;

    var threat = getEnemyThreatPoint(team, main.centerX, main.centerY);
    if (!threat) return false;

    var vipList = [];
    for (var lp = 0; lp < main.leviathanPods.length; lp++) {
        vipList.push({ build: main.leviathanPods[lp], priority: 2 });
    }
    for (var h = 0; h < main.hearts.length; h++) {
        vipList.push({ build: main.hearts[h], priority: 1 });
    }
    if (main.dropHusks) {
        for (var hk = 0; hk < main.dropHusks.length; hk++) {
            vipList.push({ build: main.dropHusks[hk], priority: 1 });
        }
    }
    if (main.payloadCatapults) {
        for (var pc = 0; pc < main.payloadCatapults.length; pc++) {
            if (main.payloadCatapults[pc].build) {
                vipList.push({ build: main.payloadCatapults[pc].build, priority: 1 });
            }
        }
    }
    if (main.payloadDrivers) {
        for (var pd = 0; pd < main.payloadDrivers.length; pd++) {
            if (main.payloadDrivers[pd].build) {
                vipList.push({ build: main.payloadDrivers[pd].build, priority: 0 });
            }
        }
    }
    if (vipList.length === 0) return false;

    vipList.sort(function(a, b) {
        if (b.priority !== a.priority) return b.priority - a.priority;
        var at = a.build.tile;
        var bt = b.build.tile;
        if (!at || !bt) return 0;
        var da = ((at.x - threat.x) * (at.x - threat.x)) + ((at.y - threat.y) * (at.y - threat.y));
        var db = ((bt.x - threat.x) * (bt.x - threat.x)) + ((bt.y - threat.y) * (bt.y - threat.y));
        return da - db;
    });

    var wFortT = evoMod.getTraitTier(team, "fortress");
    var wSwT = evoMod.getTraitTier(team, "swarm");
    var maxCarapace = (wFortT >= 2 ? 10 : 6) + Math.min(6, colony.hearts);
    var maxVents = (wSwT >= 1 ? 5 : 3) + Math.min(3, Math.floor(colony.hearts / 2));
    var maxSpitters = Math.min(4, 1 + Math.floor(colony.hearts / 2) + (colony.stage >= 3 ? 1 : 0));

    var wantSpitter = !!(refs.magmaSpitterBlock && hasLiquidAmmo && main.magmaSpitters && main.magmaSpitters.length < maxSpitters);
    var wantSnare = !!(refs.tendrilSnareBlock && main.tendrilSnares.length < (wSwT >= 1 ? 4 : 3));
    var wantBastion = !!(refs.chitinBastionBlock && main.chitinBastions.length < (wFortT >= 2 ? 5 : 3));
    var wantGullet = !!(refs.acidSprayerBlock && main.acidSprayers && main.acidSprayers.length < (wSwT >= 1 ? 4 : 2));
    var wantGate = !!(refs.carapaceGateBlock && main.carapaceGates && main.carapaceGates.length < (wFortT >= 1 ? 5 : 3));
    var wantBeacon = !!(refs.sporeBeaconBlock && colony.stage >= 3 && main.sporeBeacons && main.sporeBeacons.length < Math.min(3, 1 + Math.floor(colony.hearts / 2)));
    var wantVent = !!(refs.blightVentBlock && main.blightVents.length < maxVents && (wSwT >= 1 || main.carapaces.length >= 2));
    var wantCarapace = !!(refs.carapaceBlock && main.carapaces.length < maxCarapace);
    var wantTole = !!(refs.toleBlock && !wantVent && !wantCarapace);

    var defBlock = wantSpitter ? refs.magmaSpitterBlock : (wantBastion ? refs.chitinBastionBlock : (wantGate ? refs.carapaceGateBlock : (wantSnare ? refs.tendrilSnareBlock : (wantGullet ? refs.acidSprayerBlock : (wantBeacon ? refs.sporeBeaconBlock : (wantVent ? refs.blightVentBlock : (wantCarapace ? refs.carapaceBlock : (wantTole ? refs.toleBlock : null))))))));
    if (!defBlock) return false;

    for (var v = 0; v < Math.min(4, vipList.length); v++) {
        var vip = vipList[v].build;
        if (!vip || !vip.tile) continue;

        var vx = vip.tile.x;
        var vy = vip.tile.y;
        var dxT = threat.x - vx;
        var dyT = threat.y - vy;
        var len = Math.sqrt(dxT * dxT + dyT * dyT);
        if (len < 6) continue;
        var ux = dxT / len;
        var uy = dyT / len;
        var px = -uy;
        var py = ux;

        var lateralOffsets = [0, 3, -3, 5, -5];
        for (var dist = 4; dist <= 6; dist++) {
            for (var li = 0; li < lateralOffsets.length; li++) {
                var lat = lateralOffsets[li];
                var cx = Math.round(vx + ux * dist + px * lat);
                var cy = Math.round(vy + uy * dist + py * lat);
                if (!canPlaceOrganFootprint(defBlock.size, team, cx, cy, true, true)) continue;
                if (countOpenPerimeterTiles(defBlock.size, team, cx, cy) < 3) continue;
                if (defBlock === refs.blightVentBlock && minDistToBuilds(cx, cy, main.blightVents) < 7) continue;
                if (defBlock === refs.magmaSpitterBlock && main.magmaSpitters && minDistToBuilds(cx, cy, main.magmaSpitters) < 9) continue;

                if (placeOrganSafe(defBlock, team, { x: cx, y: cy })) {
                    return true;
                }
            }
        }
    }

    return false;
}

// =============================================================================
// MAIN PLANNER LOOP (Consumes na-colony.js snapshot — zero redundant scans!)
// =============================================================================
function updatePlanner() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;
    if ((Vars.net && Vars.net.client())) return;

    var doCords = config.smartCordsEnabled();
    var doFactories = config.smartFactoriesEnabled();
    var doDefenses = config.smartDefensesEnabled();
    if (!doCords && !doFactories && !doDefenses) return;

    var snap = colonyMod.getSnapshot();
    if (!snap || snap.teamList.length === 0) return;

    var dtSec = Time.delta / 60.0;
    var paceDiv = campaignMod.getCampaignPaceDivisor();
    var inCampGrace = campaignMod.isInCampaignGrace();
    stepAccum += dtSec;
    macroAccum += dtSec;

    // Step-by-step cord highway growth (1.4s normal; slowed ONLY in Campaign!)
    var stepCadence = 1.4 * paceDiv;
    if (stepAccum >= stepCadence) {
        stepAccum = 0;
        if (doCords && !inCampGrace) {
            for (var i = 0; i < snap.teamList.length; i++) {
                advanceActiveHighway(snap.teamList[i]);
            }
        }
    }

    // Macro planning adapts cadence on mega-colonies & respects Campaign-only spread pacing
    var macroCadence = (snap.totalOrgans >= 1200 ? 8.5 : 5.5) * paceDiv;
    if (macroAccum >= macroCadence) {
        macroAccum = 0;
        var teamCount = snap.teamList.length;
        if (teamCount > 0) {
            var j = pruneCursor % teamCount;
            var colony = snap.teamList[j];
            if (colony.hearts <= 0 || !colony.autoExpand) return;

            if (doCords && !inCampGrace) {
                pruneRedundantCordCarpets(colony);

                var tid = String(colony.team.id);
                if (colony.stage >= 2) {
                    tryPlaceShoreBioPump(colony);
                }

                if (!teamPlans[tid]) {
                    var linkPlan = planClusterLink(colony);
                    if (linkPlan) {
                        teamPlans[tid] = linkPlan;
                    } else if (colony.stage < 2) {
                        // Early game (Stage 1): focus strictly on cord highways to base ore veins + basic factories
                        var earlyOrePlan = planOreHighway(colony);
                        if (earlyOrePlan) teamPlans[tid] = earlyOrePlan;
                    } else {
                        var mainC = colony.components[0];
                        var hasBaseOre = !!(mainC && mainC.drillsByTier && mainC.drillsByTier[0] >= 1);
                        var needPump = !!(mainC && (!mainC.bioPumps || mainC.bioPumps.length < 2));
                        if (hasBaseOre && needPump) {
                            var liqPlanFirst = planLiquidHighway(colony);
                            if (liqPlanFirst) {
                                teamPlans[tid] = liqPlanFirst;
                            } else {
                                var orePlanFallback = planOreHighway(colony);
                                if (orePlanFallback) teamPlans[tid] = orePlanFallback;
                            }
                        } else {
                            var orePlan = planOreHighway(colony);
                            if (orePlan) {
                                teamPlans[tid] = orePlan;
                            } else {
                                var liqPlan = planLiquidHighway(colony);
                                if (liqPlan) {
                                    teamPlans[tid] = liqPlan;
                                } else if (doDefenses) {
                                    var chokePlan = planChokepointHighway(colony);
                                    if (chokePlan) teamPlans[tid] = chokePlan;
                                }
                            }
                        }
                    }
                }
            }

            if (doFactories) {
                tryScaleFactoriesAndStorage(colony);
            }

            if (doDefenses && colony.stage >= 2) {
                if (!tryWeaveFrontlineDefense(colony)) {
                    tryPlaceHighwaySynapse(colony);
                    var tidD = String(colony.team.id);
                    if (doCords && !teamPlans[tidD]) {
                        var cp2 = planChokepointHighway(colony);
                        if (cp2) teamPlans[tidD] = cp2;
                    }
                }
            }
        }
    }
}

function resetWorld() {
    teamPlans = {};
    teamChokes = {};
    stepAccum = 0;
    macroAccum = 0;
    pruneCursor = 0;
}

module.exports = {
    findSmartPlacementSpot: findSmartPlacementSpot,
    updatePlanner: updatePlanner,
    resetWorld: resetWorld
};
