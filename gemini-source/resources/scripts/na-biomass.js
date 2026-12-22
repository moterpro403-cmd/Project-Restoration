// Neoplasm: Living Infection + Apex - Biomass Corpse Harvesting & Spore Scavengers (v1.13.0)
// Destroyed enemy units and buildings drop glowing Biomass Clusters for 20 seconds.
// Autonomous Spore Scavenger drones scoop those clusters and haul them back to nearby
// Cardius Hearts or Spawner Pods — converting enemy losses into:
//   1. Adrenal Surge Charge
//   2. Accelerated Evolution Pressure
//   3. Bonus Resource-Free Brood Hatches once 100 biomass is banked!

var config = require("na-config");
var colonyMod = require("na-colony");
var evoMod = require("na-evolution");

var MAX_CLUSTERS = 36;
var CLUSTER_LIFETIME_SEC = 20.0;
var HATCH_BIOMASS_COST = 180;

var eventsHooked = false;
var nextClusterId = 1;
var clusters = [];             // [{ id, x, y, value, life, maxLife, sourceKind, claimedBy }]
var carryByDroneId = {};       // droneUid -> { value, sourceKind }
var biomassBankByTeam = {};    // tid -> accumulated biomass (0..99+)
var deliveryRings = [];        // visual burst rings on biomass delivery & bonus hatch

var spawnAccum = 0;
var tmpVec = null;
var orbRegCache = null;

function ensureVec() {
    if (!tmpVec) tmpVec = new Vec2();
    return tmpVec;
}

function getOrbRegion() {
    if (orbRegCache) return orbRegCache;
    try {
        if (typeof Core !== "undefined" && Core.atlas) {
            var r = Core.atlas.find("restored-mind-neoplasm-biomass-orb");
            if (r && r.found && r.found()) {
                orbRegCache = r;
                return r;
            }
        }
    } catch (e) {}
    return null;
}

function showBiomassAlert(msg) {
    if (!config.alertsEnabled()) return;
    try {
        if (Vars.ui && Vars.ui.showInfoFade) {
            Vars.ui.showInfoFade(msg);
            return;
        }
    } catch (e1) {}
}

function isBioUnitName(nm) {
    return colonyMod.isNeoplasmBioUnitName(nm);
}

function hasColonyWithinRange(wx, wy, excludeTeam, snap, maxRangePx) {
    if (!snap || !snap.teamList || snap.teamList.length === 0) return false;
    var r2 = maxRangePx * maxRangePx;
    for (var i = 0; i < snap.teamList.length; i++) {
        var col = snap.teamList[i];
        if (!col || col.hearts <= 0 || col.team === excludeTeam) continue;
        var main = col.components[0];
        if (!main) continue;
        var cx = main.centerX * Vars.tilesize;
        var cy = main.centerY * Vars.tilesize;
        var dx = wx - cx;
        var dy = wy - cy;
        if (dx * dx + dy * dy <= r2) return true;
        // Also check any Drop-Brood Husk beachheads
        for (var c = 1; c < col.components.length; c++) {
            var sat = col.components[c];
            if (!sat) continue;
            var sdx = wx - sat.centerX * Vars.tilesize;
            var sdy = wy - sat.centerY * Vars.tilesize;
            if (sdx * sdx + sdy * sdy <= r2 * 0.65) return true;
        }
    }
    return false;
}

function spawnBiomassCluster(wx, wy, value, sourceKind) {
    if (value < 8) return;
    if (clusters.length >= MAX_CLUSTERS) {
        // Evict the oldest cluster so fresh frontline corpses always drop
        clusters.shift();
    }
    clusters.push({
        id: nextClusterId++,
        x: wx,
        y: wy,
        value: Math.round(value),
        life: CLUSTER_LIFETIME_SEC,
        maxLife: CLUSTER_LIFETIME_SEC,
        sourceKind: sourceKind,
        claimedBy: null
    });
}

function hookCorpseDropEvents() {
    if (eventsHooked) return;
    eventsHooked = true;

    // 1. Destroyed Enemy Units -> Drop Glowing Biomass Cluster for 20s!
    try {
        if (typeof UnitDestroyEvent !== "undefined") {
            Events.on(UnitDestroyEvent, function(e) {
                if (Vars.net && Vars.net.client()) return;
                if (!config.biomassEnabled()) return;
                if (!e || !e.unit || !e.unit.type || !e.unit.team) return;

                var u = e.unit;
                var nm = String(u.type.name || "");
                if (isBioUnitName(nm)) {
                    delete carryByDroneId[String(u.id)];
                    return;
                }

                var snap = colonyMod.getSnapshot();
                if (!snap || snap.teamList.length === 0) return;
                if (!hasColonyWithinRange(u.x, u.y, u.team, snap, 125 * Vars.tilesize)) return;

                var hp = Math.max(80, u.maxHealth || 160);
                var val = Math.min(68, Math.max(12, Math.round(8 + Math.sqrt(hp) * 0.85)));
                spawnBiomassCluster(u.x, u.y, val, "unit");
            });
        }
    } catch (eU) {
        Log.err("[NeoplasmBiomass] UnitDestroyEvent hook error: " + eU);
    }

    // 2. Destroyed Enemy Buildings -> Drop Glowing Biomass Cluster for 20s!
    try {
        if (typeof BlockDestroyEvent !== "undefined") {
            Events.on(BlockDestroyEvent, function(e) {
                if (Vars.net && Vars.net.client()) return;
                if (!config.biomassEnabled()) return;
                if (!e || !e.tile || !e.tile.build || !e.tile.build.block) return;

                var b = e.tile.build;
                if (colonyMod.isNeoplasmOrgan(b.block)) return;

                var snap = colonyMod.getSnapshot();
                if (!snap || snap.teamList.length === 0) return;
                if (!hasColonyWithinRange(b.x, b.y, b.team, snap, 115 * Vars.tilesize)) return;

                var sz = b.block.size || 1;
                if (sz < 2 && (b.maxHealth || 0) < 220) return; // skip tiny 1x1 conveyors
                var hp = Math.max(120, b.maxHealth || 240);
                var val = Math.min(58, Math.max(14, Math.round(10 + sz * 5 + Math.sqrt(hp) * 0.45)));
                spawnBiomassCluster(b.x, b.y, val, "building");
            });
        }
    } catch (eB) {
        Log.err("[NeoplasmBiomass] BlockDestroyEvent hook error: " + eB);
    }
}

// ==============================================================================
// 1. AUTONOMOUS SPORE SCAVENGER SPAWNING FROM HEARTS & DROP HUSKS
// ==============================================================================
function spawnStandbyScavengers(snap) {
    var refs = colonyMod.refs;
    var scavType = refs.scavengerUnit;
    if (!scavType) return;

    for (var i = 0; i < snap.teamList.length; i++) {
        var col = snap.teamList[i];
        if (!col || col.hearts <= 0 || col.stage < 2 || !col.autoExpand) continue;
        var main = col.components[0];
        if (!main || !main.hearts || main.hearts.length === 0) continue;

        var curCount = 0;
        try { curCount = col.team.data().countType(scavType); } catch (eC) {}
        var maxScav = Math.min(4, 1 + Math.floor(col.hearts / 2) + (col.stage >= 4 ? 1 : 0));
        if (curCount >= maxScav) continue;

        // Always keep >= 2 standby scavengers; scale up to maxScav when corpses are active!
        if (curCount >= 2 && clusters.length === 0) continue;

        var hub = main.hearts[curCount % main.hearts.length];
        if (!hub || hub.dead) continue;
        try {
            var ang = Math.random() * Math.PI * 2.0;
            var spawned = scavType.spawn(col.team, hub.x + Math.cos(ang) * 18, hub.y + Math.sin(ang) * 18);
            if (spawned) colonyMod.registerSpawnedBioUnit(spawned);
            var hFx = colonyMod.getHatchEffect();
            if (hFx) hFx.at(hub.x, hub.y);
        } catch (eSp) {}
    }
}

// ==============================================================================
// 2. BIOMASS DELIVERY REWARDS: ADRENAL SURGE + EVOLUTION + RESOURCE-FREE HATCH!
// ==============================================================================
function findDeliveryDropoff(u, col) {
    if (!col || !col.components || col.components.length === 0) return null;
    var best = null;
    var bestD2 = 999999999;

    function scan(list) {
        if (!list) return;
        for (var i = 0; i < list.length; i++) {
            var b = list[i].build || list[i];
            if (!b || b.dead) continue;
            var dx = b.x - u.x;
            var dy = b.y - u.y;
            var d2 = dx * dx + dy * dy;
            if (d2 < bestD2) {
                bestD2 = d2;
                best = b;
            }
        }
    }

    for (var ci = 0; ci < col.components.length; ci++) {
        var comp = col.components[ci];
        scan(comp.hearts);
        scan(comp.spawnerBuilds);
        scan(comp.dropHusks);
    }
    return best;
}

function triggerBonusBiomassHatch(team, col, dropoff) {
    var refs = colonyMod.refs;
    if (!dropoff || dropoff.dead || !team) return;
    if (!colonyMod.isTeamUnderGlobalBioCap(team, col)) return;

    var stage = col ? col.stage : 1;
    var wx = dropoff.x;
    var wy = dropoff.y;

    // Pick a bonus resource-free brood appropriate for colony stage & caps!
    var choices = [];
    if (stage >= 3 && refs.colossusUnit)  choices.push({ unit: refs.colossusUnit,  count: 1, cap: 2, label: "Plague Colossus" });
    if (stage >= 3 && refs.matriarchUnit) choices.push({ unit: refs.matriarchUnit, count: 1, cap: 2, label: "Spore Matriarch" });
    if (stage >= 2 && refs.ramUnit)       choices.push({ unit: refs.ramUnit,       count: 1, cap: 3, label: "Carrion Ram" });
    if (stage >= 2 && refs.waspUnit)      choices.push({ unit: refs.waspUnit,      count: 1, cap: 4, label: "Blight Wasp" });
    if (stage >= 2 && refs.viperUnit)     choices.push({ unit: refs.viperUnit,     count: 1, cap: 5, label: "Viper Siphon" });
    if (stage >= 2 && refs.infectorUnit)  choices.push({ unit: refs.infectorUnit,  count: 1, cap: 5, label: "Spore Infector" });
    if (refs.miteUnit)                    choices.push({ unit: refs.miteUnit,      count: 1, cap: 10, label: "Blight Mite" });

    for (var i = 0; i < choices.length; i++) {
        var pick = choices[(i + Math.floor(Math.random() * choices.length)) % choices.length];
        var cur = 0;
        try { cur = team.data().countType(pick.unit); } catch (eC) {}
        if (cur >= pick.cap) continue;

        for (var k = 0; k < pick.count && cur < pick.cap; k++) {
            try {
                var ang = Math.random() * Math.PI * 2.0;
                var sx = Math.max(16, Math.min(Vars.world.unitWidth() - 16, wx + Math.cos(ang) * 20));
                var sy = Math.max(16, Math.min(Vars.world.unitHeight() - 16, wy + Math.sin(ang) * 20));
                var spawned = pick.unit.spawn(team, sx, sy);
                if (spawned && refs.frenzyStatus && spawned.apply) {
                    spawned.apply(refs.frenzyStatus, 260);
                }
                cur++;
            } catch (eSp) {}
        }

        var hFx = colonyMod.getHatchEffect();
        if (hFx) hFx.at(wx, wy);
        if (deliveryRings.length < 16) {
            deliveryRings.push({ x: wx, y: wy, radius: 10, maxRadius: 72, alpha: 0.95, isBonusHatch: true });
        }
        showBiomassAlert("[#92dd7e]Biomass Surge: bonus " + pick.label + " hatched without resources![]");
        return;
    }
}

function deliverBiomassToHub(u, carry, dropoff, col) {
    var team = u.team;
    var val = carry.value || 15;

    // 1. Adrenal Surge Charge
    colonyMod.chargeAdrenal(team, Math.min(0.16, val * 0.0028));

    // 2. Faster Evolution Pressure (feeds dominant active threat axis, or swarm/fortress by corpse kind)
    var evoSt = evoMod.getEvolutionState(team);
    var axis = (evoSt && evoSt.dominant) ? evoSt.dominant : (carry.sourceKind === "building" ? "fortress" : "swarm");
    evoMod.recordPressure(team, axis, Math.min(14, val * 0.24));

    // Heal the receiving Heart/Spawner slightly from fresh biomass
    if (dropoff && !dropoff.dead && dropoff.health < dropoff.maxHealth) {
        dropoff.heal(Math.min(120, val * 2.5));
    }

    if (deliveryRings.length < 16) {
        deliveryRings.push({ x: dropoff.x, y: dropoff.y, radius: 8, maxRadius: 42, alpha: 0.85, isBonusHatch: false });
    }

    // 3. Bank Biomass toward Bonus Resource-Free Hatch!
    var tid = String(team.id);
    var bank = (biomassBankByTeam[tid] || 0) + val;
    if (bank >= HATCH_BIOMASS_COST) {
        bank -= HATCH_BIOMASS_COST;
        triggerBonusBiomassHatch(team, col, dropoff);
    }
    biomassBankByTeam[tid] = bank;
}

// ==============================================================================
// 3. PER-FRAME SPORE SCAVENGER FLIGHT & HARVESTING CONTROLLER
// ==============================================================================
var SCAV_RAYS = [0, 40, -40, 80, -80];

function isClusterSafeForScavenger(u, cl, snap) {
    if (!colonyMod.isDeathAvoidanceEnabled()) return true;
    var tx = Math.floor(cl.x / Vars.tilesize);
    var ty = Math.floor(cl.y / Vars.tilesize);
    if (colonyMod.getAirThreat(u.team, tx, ty) >= 3.0) return false;
    if (snap && snap.pylons && snap.pylons.length > 0) {
        var pyR2 = 136 * 136;
        for (var i = 0; i < snap.pylons.length; i++) {
            var py = snap.pylons[i];
            if (!py || !py.build || py.build.dead || py.team === u.team) continue;
            var dx = cl.x - py.x;
            var dy = cl.y - py.y;
            if (dx * dx + dy * dy <= pyR2) return false;
        }
    }
    return true;
}

var scavAngById = {};

function steerScavenger(u, tx, ty, speedMult) {
    var dx = tx - u.x;
    var dy = ty - u.y;
    var d2 = dx * dx + dy * dy;
    if (d2 < 9) return;
    var dist = Math.sqrt(d2);
    var baseAng = Math.atan2(dy, dx);
    var bestAng = baseAng;

    if (colonyMod.isDeathAvoidanceEnabled() && dist > 44) {
        var p1 = Math.min(48, dist * 0.50);
        var p2 = Math.min(104, dist * 0.85);
        var worldW = Vars.world.width();
        var worldH = Vars.world.height();
        var ts = Vars.tilesize;

        function scoreRay(rad) {
            var c = Math.cos(rad);
            var s = Math.sin(rad);
            var t1x = Math.max(0, Math.min(worldW - 1, Math.floor((u.x + c * p1) / ts)));
            var t1y = Math.max(0, Math.min(worldH - 1, Math.floor((u.y + s * p1) / ts)));
            var t2x = Math.max(0, Math.min(worldW - 1, Math.floor((u.x + c * p2) / ts)));
            var t2y = Math.max(0, Math.min(worldH - 1, Math.floor((u.y + s * p2) / ts)));
            return (colonyMod.getAirThreat(u.team, t1x, t1y) * 1.5 + colonyMod.getAirThreat(u.team, t2x, t2y)) * 10.0;
        }

        var directScore = scoreRay(baseAng);
        if (directScore >= 4.0) {
            var bestScore = directScore;
            for (var r = 1; r < SCAV_RAYS.length; r++) {
                var offDeg = SCAV_RAYS[r];
                var candRad = baseAng + (offDeg * Math.PI / 180.0);
                var sc = scoreRay(candRad) + Math.abs(offDeg) * 0.08;
                if (sc < bestScore) {
                    bestScore = sc;
                    bestAng = candRad;
                }
            }
        }
    }

    // Smooth angular heading filter so scavengers bank in natural curves instead of snapping rays
    var uid = String(u.id);
    var prevAng = scavAngById[uid];
    if (typeof prevAng === "number") {
        var diff = bestAng - prevAng;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        var maxStep = 0.11 * Math.max(0.5, Time.delta);
        if (diff > maxStep) diff = maxStep;
        else if (diff < -maxStep) diff = -maxStep;
        bestAng = prevAng + diff;
    }
    scavAngById[uid] = bestAng;

    var arriveScale = (dist < 36) ? Math.max(0.22, dist / 36.0) : 1.0;
    var spd = (u.type && u.type.speed) ? u.type.speed : 2.6;
    var v = ensureVec().set(Math.cos(bestAng), Math.sin(bestAng)).setLength(spd * speedMult * arriveScale);
    try {
        if (typeof u.movePref === "function") u.movePref(v);
        else if (typeof u.moveAt === "function") u.moveAt(v);
        if (typeof u.lookAt === "function") u.lookAt(u.x + v.x * 16, u.y + v.y * 16);
    } catch (e) {}
}

function tickScavengerDrones(snap) {
    var scavType = colonyMod.refs.scavengerUnit;
    if (!scavType || !snap || !snap.bioUnits || snap.bioUnits.length === 0) return;

    var seenDrones = {};
    var units = snap.bioUnits;

    for (var i = 0; i < units.length; i++) {
        var u = units[i];
        if (!u || u.dead || u.type !== scavType || !u.team) continue;
        if (!colonyMod.useColonyAI(u)) continue;

        var uid = String(u.id);
        seenDrones[uid] = true;
        var col = snap.teams[String(u.team.id)];
        if (!col || col.hearts <= 0) continue;

        var carry = carryByDroneId[uid];
        var hpFrac = (u.maxHealth > 0) ? (u.health / u.maxHealth) : 1.0;

        // MODE A: Carrying Biomass (or badly wounded) -> Haul back to closest Heart or Spawner!
        if (carry || hpFrac < 0.35) {
            var dropoff = findDeliveryDropoff(u, col);
            if (dropoff) {
                var ddx = dropoff.x - u.x;
                var ddy = dropoff.y - u.y;
                if (ddx * ddx + ddy * ddy <= 24 * 24) {
                    if (carry) {
                        deliverBiomassToHub(u, carry, dropoff, col);
                        delete carryByDroneId[uid];
                    } else if (u.health < u.maxHealth) {
                        u.heal(1.5);
                    }
                } else {
                    steerScavenger(u, dropoff.x, dropoff.y, carry ? 0.94 : 1.05);
                }
            }
            continue;
        }

        // MODE B: Seek nearest unclaimed (or self-claimed) safe Biomass Cluster within 540px!
        var bestCl = null;
        var bestIdx = -1;
        var bestD2 = 540 * 540;

        for (var c = 0; c < clusters.length; c++) {
            var cl = clusters[c];
            if (cl.claimedBy && cl.claimedBy !== uid) continue;
            var cdx = cl.x - u.x;
            var cdy = cl.y - u.y;
            var d2 = cdx * cdx + cdy * cdy;
            if (d2 < bestD2 && isClusterSafeForScavenger(u, cl, snap)) {
                bestD2 = d2;
                bestCl = cl;
                bestIdx = c;
            }
        }

        if (bestCl) {
            bestCl.claimedBy = uid;
            if (bestD2 <= 22 * 22) {
                carryByDroneId[uid] = { value: bestCl.value, sourceKind: bestCl.sourceKind };
                clusters.splice(bestIdx, 1);
            } else {
                steerScavenger(u, bestCl.x, bestCl.y, 1.0);
            }
            continue;
        }

        // MODE C: Standby Patrol -> Orbit primary Cardius Heart cleanly on safer AA side until fresh corpses drop!
        var home = (col.components[0] && col.components[0].hearts && col.components[0].hearts[0]) ? col.components[0].hearts[0] : null;
        if (home && !home.dead) {
            var orbAng = Time.time * 0.025 + (u.id % 7) * 0.9;
            var targetX = home.x + Math.cos(orbAng) * 68;
            var targetY = home.y + Math.sin(orbAng) * 68;
            if (colonyMod.isDeathAvoidanceEnabled()) {
                var tsOrbit = Vars.tilesize;
                var otx = Math.floor(targetX / tsOrbit);
                var oty = Math.floor(targetY / tsOrbit);
                if (colonyMod.getAirThreat(u.team, otx, oty) >= 1.5) {
                    var oppX = home.x - Math.cos(orbAng) * 56;
                    var oppY = home.y - Math.sin(orbAng) * 56;
                    if (colonyMod.getAirThreat(u.team, Math.floor(oppX / tsOrbit), Math.floor(oppY / tsOrbit)) < 1.5) {
                        targetX = oppX;
                        targetY = oppY;
                    } else {
                        targetX = home.x;
                        targetY = home.y;
                    }
                }
            }
            steerScavenger(u, targetX, targetY, 0.72);
        }
    }

    // Release claims held by dead scavengers
    for (var ci = 0; ci < clusters.length; ci++) {
        if (clusters[ci].claimedBy && !seenDrones[clusters[ci].claimedBy]) {
            clusters[ci].claimedBy = null;
        }
    }
    for (var dk in carryByDroneId) {
        if (!Object.prototype.hasOwnProperty.call(carryByDroneId, dk)) continue;
        if (!seenDrones[dk]) delete carryByDroneId[dk];
    }
}

var PKT_BIO_SYNC = "rm-bio-sync";
var bioNetHooked = false;
var bioSyncAccum = 0;
var hadBioSync = false;

function sendBioSync(emptyClear) {
    if (!(Vars.net && Vars.net.server())) return;
    var parts = [];
    var lim = Math.min(MAX_CLUSTERS, clusters.length);
    for (var i = 0; i < lim; i++) {
        var c = clusters[i];
        if (!c || c.life <= 0) continue;
        parts.push(
            Math.round(c.x) + "," +
            Math.round(c.y) + "," +
            Math.round(c.value) + "," +
            Math.max(1, Math.round(c.life * 10)) + "," +
            Math.max(1, Math.round(c.maxLife || CLUSTER_LIFETIME_SEC))
        );
    }
    var payload = emptyClear ? "" : parts.join(";");
    try {
        if (typeof Call !== "undefined" && typeof Call.clientPacketReliable === "function") {
            Call.clientPacketReliable(PKT_BIO_SYNC, payload);
        }
    } catch (eNet) {}
}

function applyBioNetPacket(payload) {
    if (!(Vars.net && Vars.net.client())) return;
    clusters = [];
    if (!payload || payload.length === 0) return;
    var items = String(payload).split(";");
    for (var i = 0; i < items.length && i < MAX_CLUSTERS; i++) {
        var f = items[i].split(",");
        if (f.length < 5) continue;
        var cx = parseFloat(f[0]);
        var cy = parseFloat(f[1]);
        var val = parseInt(f[2], 10);
        var lifeT = parseInt(f[3], 10);
        var maxL = parseFloat(f[4]);
        if (isNaN(cx) || isNaN(cy) || isNaN(val) || isNaN(lifeT)) continue;
        clusters.push({
            id: nextClusterId++,
            x: cx,
            y: cy,
            value: val,
            life: Math.max(0.1, lifeT / 10.0),
            maxLife: (maxL > 1) ? maxL : CLUSTER_LIFETIME_SEC,
            sourceKind: "net",
            claimedBy: null
        });
    }
}

function initBiomass() {
    hookCorpseDropEvents();
    if (bioNetHooked) return;
    bioNetHooked = true;
    try {
        if (typeof Vars !== "undefined" && Vars.netClient && typeof Vars.netClient.addPacketHandler === "function") {
            Vars.netClient.addPacketHandler(PKT_BIO_SYNC, cons(function(payload) {
                applyBioNetPacket(payload);
            }));
        }
    } catch (eNet) {}
}

function updateBiomass() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dt = Time.delta / 60.0;

    for (var i = deliveryRings.length - 1; i >= 0; i--) {
        var r = deliveryRings[i];
        r.radius += dt * 140;
        r.alpha = Math.max(0, 1.0 - (r.radius / r.maxRadius));
        if (r.radius >= r.maxRadius) deliveryRings.splice(i, 1);
    }

    // Tick 20s lifetime on ground Biomass Clusters on both client & host for smooth visual fadeout
    for (var c = clusters.length - 1; c >= 0; c--) {
        clusters[c].life -= dt;
        if (clusters[c].life <= 0) {
            clusters.splice(c, 1);
        }
    }

    if (Vars.net && Vars.net.client()) return;
    if (!config.biomassEnabled()) return;

    var snap = colonyMod.getSnapshot();
    if (!snap || snap.teamList.length === 0) return;

    tickScavengerDrones(snap);

    spawnAccum += dt;
    if (spawnAccum >= 11.0) {
        spawnAccum = 0;
        spawnStandbyScavengers(snap);
    }

    if (Vars.net && Vars.net.server()) {
        bioSyncAccum += dt;
        if (bioSyncAccum >= 1.1) {
            bioSyncAccum = 0;
            if (clusters.length > 0) {
                sendBioSync(false);
                hadBioSync = true;
            } else if (hadBioSync) {
                sendBioSync(true);
                hadBioSync = false;
            }
        }
    }
}

function drawBiomassEffects() {
    if (!Vars.state.isPlaying() || !config.biomassEnabled()) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var halfW = cam.width * 0.5 + 48;
        var halfH = cam.height * 0.5 + 48;
        var orbReg = getOrbRegion();
        var t = Time.time;

        // 1. Render glowing ground Biomass Clusters with 20s lifetime indicator rings!
        if (clusters.length > 0) {
            Draw.z(Layer.groundUnit - 0.5);
            for (var i = 0; i < clusters.length; i++) {
                var cl = clusters[i];
                if (Math.abs(cl.x - cam.position.x) > halfW || Math.abs(cl.y - cam.position.y) > halfH) continue;

                var frac = Math.max(0.05, cl.life / cl.maxLife);
                var fade = frac < 0.25 ? (frac / 0.25) : 1.0;
                var pulse = 1.0 + Math.sin(t * 0.14 + cl.id) * 0.12;
                var baseSz = Math.min(13.5, 7.5 + cl.value * 0.10) * pulse;

                Draw.color(Pal.heal);
                Draw.alpha(0.35 * fade);
                Lines.stroke(1.4);
                Lines.circle(cl.x, cl.y, baseSz * 0.78);

                if (orbReg) {
                    Draw.color();
                    Draw.alpha(0.95 * fade);
                    Draw.rect(orbReg, cl.x, cl.y, baseSz, baseSz, t * 0.8 + cl.id * 37);
                } else {
                    Draw.color(Pal.heal);
                    Draw.alpha(0.85 * fade);
                    Fill.circle(cl.x, cl.y, baseSz * 0.45);
                }
            }
        }

        // 2. Render carried Biomass Orbs beneath active Spore Scavenger drones!
        var snap = colonyMod.getSnapshot();
        var scavType = colonyMod.refs.scavengerUnit;
        if (scavType && snap && snap.bioUnits && snap.bioUnits.length > 0) {
            Draw.z(Layer.flyingUnitLow + 0.2);
            for (var uIdx = 0; uIdx < snap.bioUnits.length; uIdx++) {
                var u = snap.bioUnits[uIdx];
                if (!u || u.dead || u.type !== scavType) continue;
                var carry = carryByDroneId[String(u.id)];
                if (!carry) continue;
                if (Math.abs(u.x - cam.position.x) > halfW || Math.abs(u.y - cam.position.y) > halfH) continue;

                if (orbReg) {
                    Draw.color();
                    Draw.alpha(0.95);
                    Draw.rect(orbReg, u.x, u.y - 3, 9.5, 9.5, t * 2.0);
                } else {
                    Draw.color(Pal.heal);
                    Draw.alpha(0.90);
                    Fill.circle(u.x, u.y - 3, 4.2);
                }
            }
        }

        // 3. Delivery & Bonus-Hatch Burst Rings
        if (deliveryRings.length > 0) {
            Draw.z(Layer.effect + 0.4);
            for (var rIdx = 0; rIdx < deliveryRings.length; rIdx++) {
                var dr = deliveryRings[rIdx];
                Draw.color(dr.isBonusHatch ? Pal.neoplasm1 : Pal.heal);
                Draw.alpha(dr.alpha * 0.9);
                Lines.stroke(dr.isBonusHatch ? (3.0 * dr.alpha + 0.8) : (1.8 * dr.alpha + 0.5));
                Lines.circle(dr.x, dr.y, dr.radius);
            }
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (e) {}
}


function findNearestClusterForLarva(wx, wy, maxRangePx) {
    if (!clusters || clusters.length === 0) return null;
    var best = null;
    var bestD2 = maxRangePx * maxRangePx;
    for (var i = 0; i < clusters.length; i++) {
        var c = clusters[i];
        if (!c || c.value <= 0) continue;
        var dx = c.x - wx;
        var dy = c.y - wy;
        var d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
            bestD2 = d2;
            best = c;
        }
    }
    return best;
}

function consumeClusterForLarva(wx, wy, pickupRangePx) {
    if (!clusters || clusters.length === 0) return 0;
    var r2 = pickupRangePx * pickupRangePx;
    for (var i = clusters.length - 1; i >= 0; i--) {
        var c = clusters[i];
        if (!c || c.value <= 0) continue;
        var dx = c.x - wx;
        var dy = c.y - wy;
        if (dx * dx + dy * dy <= r2) {
            var val = c.value;
            clusters.splice(i, 1);
            return val;
        }
    }
    return 0;
}

function resetWorld() {
    clusters = [];
    carryByDroneId = {};
    scavAngById = {};
    biomassBankByTeam = {};
    deliveryRings = [];
    spawnAccum = 0;
    bioSyncAccum = 0;
    hadBioSync = false;
    nextClusterId = 1;
}

module.exports = {
    initBiomass: initBiomass,
    updateBiomass: updateBiomass,
    drawBiomassEffects: drawBiomassEffects,
    findNearestClusterForLarva: findNearestClusterForLarva,
    consumeClusterForLarva: consumeClusterForLarva,
    resetWorld: resetWorld
};
