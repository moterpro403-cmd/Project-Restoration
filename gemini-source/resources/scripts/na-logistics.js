// Neoplasm: Living Infection + Apex - Bio-Payload Mass Drivers & Vascular Unloaders (v1.12.1)
// Autonomous cross-colony & frontline logistics:
// 1. Auto-builds 3x3 Bio-Payload Mass Drivers at Production hubs, Frontline Chokepoints,
//    Drop-Brood Husk beachheads, disconnected satellite Hearts, and mid-map Relays.
// 2. Auto-builds 1x1 Vascular Bio-Unloaders bridging Drivers, Storage Sacs, Factories & Spawners.
// 3. Dynamically links Sender Drivers -> Receiver Drivers (with multi-hop relay support!) and
//    loads whatever exact supply tiers (Beryllium, Graphite, Oxide, Tungsten, etc.) the receiving
//    Frontline or Production hub needs.
// 4. Dynamically tunes Bio-Unloader item filters & pumps supplies directly into adjacent organs.
// 5. Renders custom living Bio-Payload Pod sprites & violet trails over in-flight driver bolts!

var config = require("na-config");
var colonyMod = require("na-colony");
var campaignMod = require("na-campaign");

var DRIVER_RANGE_PX = 532;
var MIN_LINK_DIST_PX = 96; // >= 12 tiles apart before firing a mass driver / catapult

var buildAccum = 0;
var linkAccum = 0;
var siphonAccum = 0;
var payloadServiceAccum = 0;
var catapultAccum = 0;
var catBuildAccum = 0;
var spritesAudited = false;

var autoLinkById = {};
var driverLinkLockById = {};      // senderId -> Time.time lock so active shots never cancel mid-reload
var catAutoLinkById = {};
var catLinkLockById = {};         // senderCatId -> Time.time lock so active charges never reset
var catDispatchCdById = {};       // senderCatId -> next Time.time allowed to load a new payload
var catPayloadSinceById = {};     // catId -> Time.time payload first seen (prevents permanent stall)
var catShotParityById = {};       // senderCatId -> 0 (prefer unit) | 1 (prefer supply sac)
var unitScoopCdById = {};         // unitId -> Time.time until unit can be scooped again (anti-ping-pong)
var scoopTethers = [];            // [{ x1, y1, x2, y2, timer, dur }] visual tendril grab FX
var cachedUnitPayloadCls = null;
var cachedBuildPayloadCls = null;
var payloadClsChecked = false;
var scoopScanCtx = null;
var cachedUnitScoopCons = null;
var roleById = {};                // driverId -> "sender" | "receiver" | "relay"
var reinforceCdById = {};         // receiverId -> next Time.time allowed for bonus escort mite
var cachedPodReg = null;
var rrCursor = 0;

var DIRS4 = [
    { dx: 1, dy: 0 }, { dx: -1, dy: 0 },
    { dx: 0, dy: 1 }, { dx: 0, dy: -1 }
];

function getPayloadPodRegion() {
    if (cachedPodReg) return cachedPodReg;
    try {
        if (typeof Core !== "undefined" && Core.atlas) {
            var r = Core.atlas.find("restored-mind-neoplasm-payload-pod");
            if (r && r.found && r.found()) {
                cachedPodReg = r;
                return r;
            }
        }
    } catch (e) {}
    return null;
}

function isPlayerOwnedTeam(team) {
    try {
        if (Vars.player && Vars.player.team && Vars.player.team() === team) return true;
    } catch (e) {}
    return false;
}

function setDriverLinkSafe(sender, targetPos) {
    if (!sender || sender.dead) return;
    var posInt = targetPos | 0;
    if (sender.link === posInt) return;
    try {
        if (typeof sender.configure === "function") {
            sender.configure(java.lang.Integer.valueOf(posInt));
        }
    } catch (e1) {}
    try {
        if (sender.link !== posInt) sender.link = posInt;
    } catch (e2) {}
    if (posInt === -1) {
        delete autoLinkById[String(sender.id)];
    } else {
        autoLinkById[String(sender.id)] = posInt;
    }
}

function canAutoControlDriver(drv) {
    if (!drv || drv.dead) return false;
    var id = String(drv.id);
    if (isPlayerOwnedTeam(drv.team)) {
        // Respect any manual link the player configured themselves!
        if (typeof drv.link === "number" && drv.link !== -1 && autoLinkById[id] !== drv.link) {
            return false;
        }
    }
    return true;
}

function deliverItemSafe(src, dst, item) {
    if (!src || !dst || !item || src.dead || dst.dead || src === dst) return false;
    if (!src.items || src.items.get(item) <= 0) return false;
    var deliveryItem = item;
    var ok = false;
    var bypassDirect = false;
    try {
        ok = !!dst.acceptItem(src, item);
    } catch (eA) {
        ok = false;
    }
    if (!ok && dst.items && dst.block && dst.block.hasItems) {
        var cap = dst.block.itemCapacity || 10;
        var tier = colonyMod.getItemTier(item);
        if (tier >= 0 && tier < 4 && dst.items.total() < cap) {
            if (colonyMod.isSpawnerBuild(dst)) {
                var req = colonyMod.getSpawnerReq(dst.block);
                var wantAmt = req[tier] > 0 ? Math.max(req[tier] * 2, req[tier] + 2) : 0;
                if (wantAmt > 0 && colonyMod.countBuildingTier(dst, tier) < wantAmt) {
                    var canon = colonyMod.getCanonicalTierItem(tier);
                    if (canon) {
                        deliveryItem = canon;
                        try { ok = !!dst.acceptItem(src, deliveryItem); } catch (eA2) { ok = false; }
                        if (!ok && dst.items.get(deliveryItem) < cap) { ok = true; bypassDirect = true; }
                    }
                }
            } else if (colonyMod.isNeoplasmOrgan(dst.block) && dst.items.get(item) < cap) {
                ok = true;
                bypassDirect = true;
            }
        }
    }
    if (!ok) return false;
    src.items.remove(item, 1);
    if (src.block === colonyMod.refs.cordBlock) {
        try {
            if (!src.items.any()) {
                src.current = null;
                src.lastItemSource = null;
            }
        } catch (eClr) {}
    }
    if (bypassDirect) {
        try { dst.items.add(deliveryItem, 1); } catch (eAdd) {}
    } else {
        try {
            dst.handleItem(src, deliveryItem);
        } catch (eH) {
            if (dst.items) dst.items.add(deliveryItem, 1);
        }
    }
    return true;
}

// ==============================================================================
// 1. COMPONENT SUPPLY / DEMAND PROFILER (PRODUCTION + FRONTLINE NEEDS!)
// ==============================================================================
function profileComponentLogistics(comp) {
    var refs = colonyMod.refs;
    var demand = [0, 0, 0, 0];
    var supply = [0, 0, 0, 0];
    var spawnerDemand = [0, 0, 0, 0];
    var prodDemand = [0, 0, 0, 0];

    // [A] Production Demand (Oxide Vats, Hyper-Oxide, Carbon Digestors, Calcifiers, Fermenters, Drop Sacs)
    for (var vi = 0; vi < comp.oxideVats.length; vi++) {
        var vb = comp.oxideVats[vi].build;
        if (vb.dead) continue;
        var vHave = colonyMod.countBuildingTier(vb, 0);
        if (vHave < 6) { prodDemand[0] += (6 - vHave); demand[0] += (6 - vHave); }
        if (refs.oxideItem && vb.items) supply[2] += vb.items.get(refs.oxideItem);
    }
    if (comp.arkyicDigestors) {
        for (var ai = 0; ai < comp.arkyicDigestors.length; ai++) {
            var ab = comp.arkyicDigestors[ai].build;
            if (ab.dead || !ab.items) continue;
            var aHave = colonyMod.countBuildingTier(ab, 0);
            if (aHave < 6) { prodDemand[0] += (6 - aHave); demand[0] += (6 - aHave); }
            if (refs.oxideItem) supply[2] += ab.items.get(refs.oxideItem);
            if (refs.graphiteItem) supply[1] += ab.items.get(refs.graphiteItem);
        }
    }
    for (var ci = 0; ci < comp.carbonDigestors.length; ci++) {
        var cb = comp.carbonDigestors[ci].build;
        if (cb.dead) continue;
        var cHave = colonyMod.countBuildingTier(cb, 0);
        if (cHave < 6) { prodDemand[0] += (6 - cHave); demand[0] += (6 - cHave); }
        if (refs.graphiteItem && cb.items) supply[1] += cb.items.get(refs.graphiteItem);
    }
    for (var ti = 0; ti < comp.tungstenCalcifiers.length; ti++) {
        var tb = comp.tungstenCalcifiers[ti].build;
        if (tb.dead) continue;
        var tHave = colonyMod.countBuildingTier(tb, 1);
        if (tHave < 6) { prodDemand[1] += (6 - tHave); demand[1] += (6 - tHave); }
        if (refs.tungstenItem && tb.items) supply[3] += tb.items.get(refs.tungstenItem);
    }
    for (var fi = 0; fi < comp.adrenalFermenters.length; fi++) {
        var fb = comp.adrenalFermenters[fi].build;
        if (fb.dead) continue;
        var fHave = colonyMod.countBuildingTier(fb, 2);
        if (fHave < 4) { prodDemand[2] += (4 - fHave); demand[2] += (4 - fHave); }
    }
    if (comp.dropLaunchers) {
        for (var li = 0; li < comp.dropLaunchers.length; li++) {
            var lb = comp.dropLaunchers[li].build;
            if (lb.dead) continue;
            var lHave = colonyMod.countBuildingTier(lb, 2);
            if (lHave < 4) { prodDemand[2] += (4 - lHave); demand[2] += (4 - lHave); }
        }
    }

    // [B] Frontline & Hive Spawner Demand (all 4 tiers!)
    for (var si = 0; si < comp.spawnerBuilds.length; si++) {
        var sb = comp.spawnerBuilds[si].build;
        if (sb.dead) continue;
        var req = colonyMod.getSpawnerReq(sb.block);
        for (var t = 0; t < 4; t++) {
            if (req[t] <= 0) continue;
            var st = colonyMod.countBuildingTier(sb, t);
            var want = Math.max(req[t] * 2, req[t] + 2);
            if (st < want) {
                var miss = want - st;
                spawnerDemand[t] += miss;
                demand[t] += miss;
            }
        }
    }

    // [C] Local Supply Pools (Drills, Storage Sacs, Infested Producers)
    for (var di = 0; di < comp.drills.length; di++) {
        var dr = comp.drills[di];
        if (!dr.build || dr.build.dead || !dr.build.items) continue;
        if (dr.tier >= 0 && dr.tier < 4) {
            supply[dr.tier] += dr.build.items.total() + 4; // active drill counts as ongoing supply
        }
    }
    for (var bi = 0; bi < comp.storageSacs.length; bi++) {
        var sac = comp.storageSacs[bi].build;
        if (sac.dead || !sac.items) continue;
        for (var st2 = 0; st2 < 4; st2++) {
            supply[st2] += colonyMod.countBuildingTier(sac, st2);
        }
    }
    if (comp.infestedProducers) {
        for (var ipi = 0; ipi < comp.infestedProducers.length; ipi++) {
            var ipb = comp.infestedProducers[ipi].build;
            if (!ipb || ipb.dead || !ipb.items) continue;
            if (refs.graphiteItem) supply[1] += ipb.items.get(refs.graphiteItem);
            if (refs.oxideItem) supply[2] += ipb.items.get(refs.oxideItem);
            if (refs.tungstenItem) supply[3] += ipb.items.get(refs.tungstenItem);
        }
    }

    // Count items already sitting inside local Receiver Drivers so we don't over-flood one hub
    var driverList = comp.payloadDrivers || [];
    for (var pd = 0; pd < driverList.length; pd++) {
        var db = driverList[pd].build;
        if (!db || db.dead || !db.items) continue;
        if (db.link === -1) {
            for (var dt = 0; dt < 4; dt++) {
                var inDrv = colonyMod.countBuildingTier(db, dt);
                demand[dt] = Math.max(0, demand[dt] - inDrv);
            }
        }
    }

    var totalDemand = demand[0] + demand[1] + demand[2] + demand[3];
    var totalSupply = supply[0] + supply[1] + supply[2] + supply[3];
    return {
        demand: demand,
        supply: supply,
        spawnerDemand: spawnerDemand,
        prodDemand: prodDemand,
        totalDemand: totalDemand,
        totalSupply: totalSupply,
        hasDropHusk: !!(comp.dropHusks && comp.dropHusks.length > 0)
    };
}

function getLocalNeedNearPoint(comp, wx, wy, radiusPx) {
    var r2 = radiusPx * radiusPx;
    var need = [0, 0, 0, 0];
    var refs = colonyMod.refs;

    function addIfNear(b, tier, targetAmt) {
        if (!b || b.dead) return;
        var dx = b.x - wx;
        var dy = b.y - wy;
        if (dx * dx + dy * dy > r2) return;
        var have = colonyMod.countBuildingTier(b, tier);
        if (have < targetAmt) need[tier] += (targetAmt - have);
    }

    for (var si = 0; si < comp.spawnerBuilds.length; si++) {
        var sb = comp.spawnerBuilds[si].build;
        if (!sb || sb.dead) continue;
        var dx = sb.x - wx;
        var dy = sb.y - wy;
        if (dx * dx + dy * dy > r2) continue;
        var req = colonyMod.getSpawnerReq(sb.block);
        for (var t = 0; t < 4; t++) {
            if (req[t] > 0) {
                var have = colonyMod.countBuildingTier(sb, t);
                if (have < req[t] * 2) need[t] += (req[t] * 2 - have);
            }
        }
    }
    for (var vi = 0; vi < comp.oxideVats.length; vi++) addIfNear(comp.oxideVats[vi].build, 0, 6);
    if (comp.arkyicDigestors) { for (var ai2 = 0; ai2 < comp.arkyicDigestors.length; ai2++) addIfNear(comp.arkyicDigestors[ai2].build, 0, 6); }
    for (var ci = 0; ci < comp.carbonDigestors.length; ci++) addIfNear(comp.carbonDigestors[ci].build, 0, 6);
    for (var ti = 0; ti < comp.tungstenCalcifiers.length; ti++) addIfNear(comp.tungstenCalcifiers[ti].build, 1, 6);
    for (var fi = 0; fi < comp.adrenalFermenters.length; fi++) addIfNear(comp.adrenalFermenters[fi].build, 2, 4);
    if (comp.dropLaunchers) {
        for (var li = 0; li < comp.dropLaunchers.length; li++) addIfNear(comp.dropLaunchers[li].build, 2, 4);
    }
    return need;
}

function pullTierFromCompToDriver(comp, destDriver, tier, maxPull) {
    var refs = colonyMod.refs;
    var tierList = refs.tierItems ? refs.tierItems[tier] : null;
    if (!tierList || tierList.length === 0 || !destDriver || destDriver.dead) return 0;

    var pulled = 0;

    function pullFromList(list, minKeep) {
        if (!list) return;
        for (var i = 0; i < list.length && pulled < maxPull; i++) {
            var b = list[i].build || list[i];
            if (!b || b.dead || b === destDriver || !b.items) continue;
            for (var ti = 0; ti < tierList.length && pulled < maxPull; ti++) {
                var it = tierList[ti];
                while (pulled < maxPull && b.items.get(it) > minKeep) {
                    if (!deliverItemSafe(b, destDriver, it)) break;
                    pulled++;
                }
            }
        }
    }

    // 1. Pull from Vascular Storage Sacs (leave 0 behind for urgent launches)
    pullFromList(comp.storageSacs, 0);

    // 2. Pull refined outputs from Production Factories & Infested Producers
    if (tier === 3) {
        pullFromList(comp.tungstenCalcifiers, 1);
        pullFromList(comp.infestedProducers, 0);
    } else if (tier === 2) {
        pullFromList(comp.oxideVats, 1);
        pullFromList(comp.arkyicDigestors, 1);
        pullFromList(comp.infestedProducers, 0);
    } else if (tier === 1) {
        pullFromList(comp.carbonDigestors, 1);
        pullFromList(comp.arkyicDigestors, 1);
        pullFromList(comp.infestedProducers, 0);
    }

    // 3. Pull raw ores from Drills (all tiers)
    if (comp.drills && comp.drills.length > 0) {
        pullFromList(comp.drills, 1);
    }

    // 4. Pull from distant Caustic Cords holding this tier
    if (pulled < maxPull && comp.cords && comp.cords.length > 0) {
        var stride = Math.max(1, Math.floor(comp.cords.length / 40));
        for (var c = 0; c < comp.cords.length && pulled < maxPull; c += stride) {
            var cb = comp.cords[c].build;
            if (!cb || cb.dead || !cb.items || !cb.items.any()) continue;
            for (var ti2 = 0; ti2 < tierList.length && pulled < maxPull; ti2++) {
                var cit = tierList[ti2];
                if (cb.items.get(cit) > 0 && deliverItemSafe(cb, destDriver, cit)) {
                    pulled++;
                }
            }
        }
    }

    return pulled;
}

// ==============================================================================
// 2. AUTONOMOUS MASS DRIVER LINKING & SUPPLY DISPATCH (PRODUCTION + FRONTLINES!)
// ==============================================================================
function getEnemyCorePos(team) {
    try {
        if (Vars.teams && Vars.teams.closestEnemyCore) {
            var c = Vars.teams.closestEnemyCore(Vars.world.unitWidth() * 0.5, Vars.world.unitHeight() * 0.5, team);
            if (c && !c.dead) return { x: c.x, y: c.y };
        }
    } catch (e) {}
    return null;
}

function updateTeamDrivers(col) {
    var refs = colonyMod.refs;
    if (!refs.payloadDriverBlock) return;

    var allDrivers = [];
    var compProfiles = [];

    for (var ci = 0; ci < col.components.length; ci++) {
        var comp = col.components[ci];
        var prof = profileComponentLogistics(comp);
        compProfiles.push(prof);
        var list = comp.payloadDrivers || [];
        for (var di = 0; di < list.length; di++) {
            var db = list[di].build;
            if (!db || db.dead || !db.tile) continue;
            var localNeed = getLocalNeedNearPoint(comp, db.x, db.y, 144);
            var localNeedSum = localNeed[0] + localNeed[1] + localNeed[2] + localNeed[3];
            allDrivers.push({
                build: db,
                compIdx: ci,
                comp: comp,
                prof: prof,
                localNeed: localNeed,
                localNeedSum: localNeedSum,
                pos: db.tile.pos(),
                id: String(db.id)
            });
        }
    }

    if (allDrivers.length < 2) {
        if (allDrivers.length === 1 && canAutoControlDriver(allDrivers[0].build)) {
            setDriverLinkSafe(allDrivers[0].build, -1);
            roleById[allDrivers[0].id] = "receiver";
        }
        return;
    }

    var enemyCore = getEnemyCorePos(col.team);

    // Pair up Sender Drivers -> Highest-Need Receiver Drivers within DRIVER_RANGE_PX!
    var receiverReserved = {};
    var senderAssigned = {};
    var drvByPos = {};
    for (var pi0 = 0; pi0 < allDrivers.length; pi0++) {
        drvByPos[allDrivers[pi0].pos] = allDrivers[pi0];
    }
    var nowD = Time.time;

    for (var si = 0; si < allDrivers.length; si++) {
        var s = allDrivers[si];
        if (!canAutoControlDriver(s.build)) continue;

        var sHeld = s.build.items ? s.build.items.total() : 0;

        // LOCK PROTECTION: If this sender already has a valid live receiver with room AND either holds
        // a firing batch (>= 4 items) or is inside its 5s hysteresis lock, keep its link untouched so
        // Mindustry's MassDriver finishes rotating & firing without resetting reload!
        if (s.build.link !== -1) {
            var curRec = drvByPos[s.build.link];
            var curRecTotal = (curRec && curRec.build.items) ? curRec.build.items.total() : 999;
            if (curRec && curRec.build.link !== s.pos && curRecTotal < 92) {
                var lockActive = (driverLinkLockById[s.id] && driverLinkLockById[s.id] > nowD);
                if (sHeld >= 4 || lockActive) {
                    senderAssigned[s.id] = true;
                    receiverReserved[curRec.id] = true;
                    roleById[s.id] = receiverReserved[s.id] ? "relay" : "sender";
                    roleById[curRec.id] = "receiver";
                    // Top up sender up to firing batch while locked so it fires reliably!
                    if (sHeld < 16 && s.prof.totalSupply >= 4) {
                        var topBudget = Math.min(12, 100 - sHeld);
                        var diffC0 = (curRec.compIdx !== s.compIdx);
                        var tPrio0 = [3, 2, 1, 0];
                        for (var tp0 = 0; tp0 < 4 && topBudget > 0; tp0++) {
                            var tt0 = tPrio0[tp0];
                            var nd0 = diffC0 ? curRec.prof.demand[tt0] : curRec.localNeed[tt0];
                            if (nd0 <= 0 && curRec.build.link === -1) continue;
                            var got0 = pullTierFromCompToDriver(s.comp, s.build, tt0, Math.min(topBudget, Math.max(4, nd0 || 4)));
                            topBudget -= got0;
                        }
                    }
                    continue;
                }
            }
        }

        // A driver can send if its component has surplus supplies OR it is acting as a relay holding items!
        var hasOwnedItems = (sHeld >= 4);
        var canProduceSupply = (s.prof.totalSupply >= 4);
        if (!hasOwnedItems && !canProduceSupply) {
            if (s.build.link !== -1) {
                setDriverLinkSafe(s.build, -1);
                roleById[s.id] = "receiver";
            }
            continue;
        }

        var bestR = null;
        var bestScore = 0;
        var bestWantTiers = [0, 0, 0, 0];

        for (var ri = 0; ri < allDrivers.length; ri++) {
            if (ri === si) continue;
            var r = allDrivers[ri];
            // Never form a 2-node loop!
            if (r.build.link === s.pos) continue;

            var dx = r.build.x - s.build.x;
            var dy = r.build.y - s.build.y;
            var dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < MIN_LINK_DIST_PX || dist > DRIVER_RANGE_PX) continue;

            // Check receiver item room
            var rTotal = r.build.items ? r.build.items.total() : 0;
            if (rTotal >= 88) continue;

            var differentComp = (r.compIdx !== s.compIdx);
            var want = [0, 0, 0, 0];
            var matchScore = 0;

            for (var t = 0; t < 4; t++) {
                var targetNeed = differentComp ? r.prof.demand[t] : r.localNeed[t];
                if (targetNeed <= 0) continue;

                var sAvail = s.prof.supply[t] + (s.build.items ? colonyMod.countBuildingTier(s.build, t) : 0);
                if (!differentComp && s.localNeed[t] > targetNeed + 2) continue;
                if (sAvail < 2) continue;

                var tierWeight = (t === 3) ? 18 : ((t === 2) ? 14 : ((t === 1) ? 11 : 8));
                var sendAmt = Math.min(targetNeed, sAvail);
                want[t] = sendAmt;
                matchScore += sendAmt * tierWeight;
            }

            if (matchScore > 0) {
                if (differentComp) matchScore += 95;
                if (r.prof.hasDropHusk) matchScore += 45;
                if (enemyCore) {
                    var sDistE = Math.sqrt(((s.build.x - enemyCore.x) * (s.build.x - enemyCore.x)) + ((s.build.y - enemyCore.y) * (s.build.y - enemyCore.y)));
                    var rDistE = Math.sqrt(((r.build.x - enemyCore.x) * (r.build.x - enemyCore.x)) + ((r.build.y - enemyCore.y) * (r.build.y - enemyCore.y)));
                    if (rDistE < sDistE - 32) matchScore += 42;
                }
                matchScore -= rTotal * 0.4;
                if (receiverReserved[r.id]) matchScore *= 0.65;
            } else if (differentComp && r.build.link !== -1 && s.prof.totalSupply >= 8) {
                // Multi-Hop Relay Support
                matchScore = 35;
                for (var rt = 0; rt < 4; rt++) {
                    if (s.prof.supply[rt] >= 4) want[rt] = 4;
                }
            }

            if (matchScore > bestScore) {
                bestScore = matchScore;
                bestR = r;
                bestWantTiers = want;
            }
        }

        if (bestR && bestScore >= 12) {
            if (s.build.link !== bestR.pos) {
                setDriverLinkSafe(s.build, bestR.pos);
                driverLinkLockById[s.id] = nowD + 320; // 5.3s lock to complete aim + shot
            }
            senderAssigned[s.id] = true;
            receiverReserved[bestR.id] = true;
            roleById[s.id] = (s.build.link !== -1 && receiverReserved[s.id]) ? "relay" : "sender";
            roleById[bestR.id] = "receiver";

            // Load whatever exact supplies the receiving Frontline or Production hub needs into Sender Driver!
            var space = 100 - sHeld;
            if (space >= 4) {
                var loadBudget = Math.min(18, space);
                var tierPriority = [3, 2, 1, 0];
                for (var p = 0; p < 4 && loadBudget > 0; p++) {
                    var tt = tierPriority[p];
                    if (bestWantTiers[tt] <= 0) continue;
                    var take = Math.min(loadBudget, Math.max(4, bestWantTiers[tt]));
                    var got = pullTierFromCompToDriver(s.comp, s.build, tt, take);
                    loadBudget -= got;
                }
            }

            // Bonus Frontline Bio-Reinforcement Payload during Adrenal Surge
            if (col.adrenal && enemyCore && refs.miteUnit && bestR.build.items && bestR.build.items.total() >= 14) {
                var rDist = Math.sqrt(((bestR.build.x - enemyCore.x) * (bestR.build.x - enemyCore.x)) + ((bestR.build.y - enemyCore.y) * (bestR.build.y - enemyCore.y)));
                var sDist = Math.sqrt(((s.build.x - enemyCore.x) * (s.build.x - enemyCore.x)) + ((s.build.y - enemyCore.y) * (s.build.y - enemyCore.y)));
                if (rDist < sDist - 80 && (!reinforceCdById[bestR.id] || reinforceCdById[bestR.id] <= nowD)) {
                    reinforceCdById[bestR.id] = nowD + 1080;
                    try {
                        var curM = col.team.data().countType(refs.miteUnit);
                        if (curM < 22) {
                            var ang = Math.random() * Math.PI * 2;
                            var u = refs.miteUnit.spawn(col.team, bestR.build.x + Math.cos(ang) * 18, bestR.build.y + Math.sin(ang) * 18);
                            if (u && refs.frenzyStatus && u.apply) u.apply(refs.frenzyStatus, 240);
                        }
                    } catch (eSp) {}
                }
            }
        } else if (!senderAssigned[s.id] && s.build.link !== -1) {
            var keep = false;
            var curR2 = drvByPos[s.build.link];
            if (curR2 && curR2.build.link !== s.pos && sHeld >= 4) {
                keep = true;
            }
            if (!keep) {
                setDriverLinkSafe(s.build, -1);
                roleById[s.id] = "receiver";
            }
        }
    }
}

// ==============================================================================
// 3. VASCULAR BIO-UNLOADER DYNAMIC FILTER TUNING & SIPHON PUMP
// ==============================================================================
function isSupplySourceBlock(blk) {
    var refs = colonyMod.refs;
    if (!blk) return false;
    if (blk === refs.payloadDriverBlock || blk === refs.payloadUnloaderBlock ||
        blk === refs.storageSacBlock ||
        blk === refs.drillBlock || blk === refs.oxideBlock ||
        blk === refs.hyperOxideBlock || blk === refs.carbonDigestorBlock ||
        blk === refs.tungstenCalcifierBlock || blk === refs.arkyicDigestorBlock) {
        return true;
    }
    var n = String(blk.name || "");
    if (n === "restored-mind-infested-arc-furnace" ||
        n === "restored-mind-infested-oxidation-chamber" ||
        n === "restored-mind-infested-pyrolysis-generator") {
        return true;
    }
    return false;
}

function getConsumerWantedTiers(b) {
    var refs = colonyMod.refs;
    if (!b || b.dead || !b.block) return null;
    var blk = b.block;
    if (blk === refs.oxideBlock || blk === refs.hyperOxideBlock || blk === refs.carbonDigestorBlock || blk === refs.arkyicDigestorBlock) return [0];
    if (blk === refs.tungstenCalcifierBlock) return [1];
    if (blk === refs.adrenalFermenterBlock || blk === refs.dropLauncherBlock) return [2];
    if (blk === refs.payloadDriverBlock && typeof b.link === "number" && b.link !== -1) return [3, 2, 1, 0];
    if (blk === refs.payloadLoaderBlock) return [3, 2, 1, 0];
    if (colonyMod.isSpawnerBuild(b)) {
        var req = colonyMod.getSpawnerReq(blk);
        var out = [];
        for (var t = 3; t >= 0; t--) {
            if (req[t] > 0 && colonyMod.countBuildingTier(b, t) < req[t] * 2) out.push(t);
        }
        return out.length > 0 ? out : null;
    }
    return null;
}

function getLoaderTargetTiers(b) {
    var refs = colonyMod.refs;
    if (!b || b.dead || !b.block) return null;
    var blk = b.block;
    if (blk === refs.payloadDriverBlock) {
        return [3, 2, 1, 0];
    }
    if (blk === refs.storageSacBlock) return [3, 2, 1, 0];
    var cTiers = getConsumerWantedTiers(b);
    if (cTiers && cTiers.length > 0) return cTiers;
    if (blk.hasItems) return [3, 2, 1, 0];
    return null;
}

function getLoaderFilterItem(lb) {
    try {
        if (typeof lb.unloadItem !== "undefined" && lb.unloadItem) return lb.unloadItem;
        if (typeof lb.sortItem !== "undefined" && lb.sortItem) return lb.sortItem;
    } catch (e) {}
    return null;
}

function setLoaderFilterItem(lb, item) {
    try {
        if (typeof lb.unloadItem !== "undefined") {
            if (lb.unloadItem !== item) lb.unloadItem = item;
            return;
        }
        if (typeof lb.sortItem !== "undefined") {
            if (lb.sortItem !== item) lb.sortItem = item;
        }
    } catch (e) {}
}

function tryAddLoaderSource(sb, dst, lb, backB, refs, seenSrc, sources) {
    if (!sb || sb.dead || sb === dst || sb.team !== lb.team || !sb.items || !sb.items.any()) return;
    var sid = String(sb.id);
    if (seenSrc[sid]) return;
    if (sb.block === refs.payloadDriverBlock && typeof sb.link === "number" && sb.link !== -1) return;
    if (isSupplySourceBlock(sb.block) || sb.block === refs.cordBlock || sb.block === refs.payloadDriverBlock || sb === backB) {
        seenSrc[sid] = true;
        sources.push(sb);
    }
}

function updateBioLoaders(snap) {
    var refs = colonyMod.refs;
    if (!refs.bioLoaderBlock) return;

    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        if (!col) continue;
        var isPlayer = isPlayerOwnedTeam(col.team);

        for (var ci = 0; ci < col.components.length; ci++) {
            var comp = col.components[ci];
            var loaders = comp.bioLoaders || [];
            for (var li = 0; li < loaders.length; li++) {
                var lb = loaders[li];
                if (!lb || lb.dead || !lb.tile) continue;

                var frontB = null;
                var backB = null;
                try {
                    if (typeof lb.front === "function") frontB = lb.front();
                    if (typeof lb.back === "function") backB = lb.back();
                } catch (eDir) {}

                if (frontB && (frontB.dead || frontB.team !== lb.team)) frontB = null;
                if (backB && (backB.dead || backB.team !== lb.team)) backB = null;

                var dst = frontB;
                var dstTiers = dst ? getLoaderTargetTiers(dst) : null;

                if ((!dst || !dstTiers) && !isPlayer) {
                    for (var d0 = 0; d0 < 4; d0++) {
                        var nt0 = Vars.world.tile(lb.tile.x + DIRS4[d0].dx, lb.tile.y + DIRS4[d0].dy);
                        if (!nt0 || !nt0.build || nt0.build.dead || nt0.build.team !== lb.team) continue;
                        var candT = getConsumerWantedTiers(nt0.build);
                        if (candT && candT.length > 0) {
                            dst = nt0.build;
                            dstTiers = candT;
                            break;
                        }
                    }
                }
                if (!dst || !dstTiers) continue;

                var sources = [];
                var seenSrc = {};
                tryAddLoaderSource(backB, dst, lb, backB, refs, seenSrc, sources);
                for (var d = 0; d < 4; d++) {
                    var nt = Vars.world.tile(lb.tile.x + DIRS4[d].dx, lb.tile.y + DIRS4[d].dy);
                    if (nt && nt.build) tryAddLoaderSource(nt.build, dst, lb, backB, refs, seenSrc, sources);
                }
                if (sources.length === 0) continue;

                // DirectionalUnloader uses unloadItem (respects player's manual filter!)
                var lockedItem = isPlayer ? getLoaderFilterItem(lb) : null;
                var loadedItem = null;
                var movedCount = 0;

                for (var tIdx = 0; tIdx < dstTiers.length && movedCount < 2; tIdx++) {
                    var tierList = refs.tierItems ? refs.tierItems[dstTiers[tIdx]] : null;
                    if (!tierList) continue;
                    for (var sIdx = 0; sIdx < sources.length && movedCount < 2; sIdx++) {
                        var src = sources[sIdx];
                        for (var ii = 0; ii < tierList.length && movedCount < 2; ii++) {
                            var item = tierList[ii];
                            if (lockedItem && item !== lockedItem) continue;
                            while (movedCount < 2 && src.items.get(item) > 0) {
                                if (!deliverItemSafe(src, dst, item)) break;
                                loadedItem = item;
                                movedCount++;
                            }
                        }
                    }
                }

                if (loadedItem && !isPlayer) {
                    setLoaderFilterItem(lb, loadedItem);
                }
            }
        }
    }
}

function updateBioUnloaders(snap) {
    var refs = colonyMod.refs;
    if (!refs.bioUnloaderBlock) return;

    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        if (!col) continue;
        var isPlayer = isPlayerOwnedTeam(col.team);

        for (var ci = 0; ci < col.components.length; ci++) {
            var comp = col.components[ci];
            var unloaders = comp.bioUnloaders || [];
            for (var ui = 0; ui < unloaders.length; ui++) {
                var ub = unloaders[ui];
                if (!ub || ub.dead || !ub.tile) continue;

                // Collect adjacent friendly sources and hungry consumers around this 1x1 Vascular Bio-Unloader
                var sources = [];
                var consumers = [];
                var seenIds = {};

                for (var d = 0; d < 4; d++) {
                    var nt = Vars.world.tile(ub.tile.x + DIRS4[d].dx, ub.tile.y + DIRS4[d].dy);
                    if (!nt || !nt.build || nt.build.dead || nt.build.team !== ub.team) continue;
                    var nb = nt.build;
                    var nbid = String(nb.id);
                    if (seenIds[nbid]) continue;
                    seenIds[nbid] = true;

                    // Sender drivers take items IN; Receiver drivers give items OUT!
                    if (nb.block === refs.payloadDriverBlock) {
                        if (typeof nb.link === "number" && nb.link !== -1) {
                            consumers.push({ build: nb, tiers: [3, 2, 1, 0] });
                        } else if (nb.items && nb.items.any()) {
                            sources.push(nb);
                        }
                        continue;
                    }

                    var cTiers = getConsumerWantedTiers(nb);
                    if (cTiers && cTiers.length > 0) {
                        consumers.push({ build: nb, tiers: cTiers });
                    }
                    if (isSupplySourceBlock(nb.block) && nb.items && nb.items.any()) {
                        sources.push(nb);
                    }
                }

                if (sources.length === 0 || consumers.length === 0) continue;

                // Respect player's manual sortItem filter if player-controlled!
                var lockedItem = (isPlayer && ub.sortItem) ? ub.sortItem : null;
                var movedItem = null;

                for (var k = 0; k < consumers.length && !movedItem; k++) {
                    var consEnt = consumers[(k + rrCursor) % consumers.length];
                    var dst = consEnt.build;
                    var tiers = consEnt.tiers;

                    for (var tIdx = 0; tIdx < tiers.length && !movedItem; tIdx++) {
                        var tierList = refs.tierItems ? refs.tierItems[tiers[tIdx]] : null;
                        if (!tierList) continue;
                        for (var sIdx = 0; sIdx < sources.length && !movedItem; sIdx++) {
                            var src = sources[sIdx];
                            if (src === dst) continue;
                            for (var ii = 0; ii < tierList.length; ii++) {
                                var item = tierList[ii];
                                if (lockedItem && item !== lockedItem) continue;
                                if (src.items.get(item) > 0 && deliverItemSafe(src, dst, item)) {
                                    movedItem = item;
                                    break;
                                }
                            }
                        }
                    }
                }

                // Update unloader filter tint so players visually see what supply the valve is siphoning!
                if (movedItem && !isPlayer) {
                    try {
                        if (ub.sortItem !== movedItem) ub.sortItem = movedItem;
                    } catch (eSort) {}
                }
            }
        }
    }
}

// ==============================================================================
// 4. AUTONOMOUS LOGISTICS BUILDER (PLACES MASS DRIVERS & UNLOADERS SMARTLY!)
// ==============================================================================
function isTileOpenForLogistics(tx, ty, team) {
    if (tx < 4 || ty < 4 || tx >= Vars.world.width() - 4 || ty >= Vars.world.height() - 4) return false;
    if (colonyMod.isTileCauterized(tx, ty)) return false;
    var t = Vars.world.tile(tx, ty);
    if (!t || t.solid() || t.build != null) return false;
    try {
        var fl = t.floor();
        if (!fl) return false;
        if (fl.isDeep && fl.isDeep()) return false;
        if (typeof fl.damageTaken === "number" && fl.damageTaken > 0) return false;
        if (fl.name && String(fl.name).indexOf("-vent") >= 0) return false;
        if (fl.attributes && typeof Attribute !== "undefined" && Attribute.steam && fl.attributes.get(Attribute.steam) > 0) return false;
        if (colonyMod.getGroundThreat(team, tx, ty) >= 4.5) return false;
        return true;
    } catch (e) {
        return false;
    }
}

function canPlace3x3Driver(cx, cy, team) {
    var touchesColony = false;
    for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
            if (!isTileOpenForLogistics(cx + dx, cy + dy, team)) return false;
        }
    }
    // Verify it connects to at least 1 friendly Neoplasm organ on its 3x3 perimeter
    for (var d = -1; d <= 1; d++) {
        var checks = [[cx + d, cy - 2], [cx + d, cy + 2], [cx - 2, cy + d], [cx + 2, cy + d]];
        for (var k = 0; k < 4; k++) {
            var nt = Vars.world.tile(checks[k][0], checks[k][1]);
            if (nt && nt.build && !nt.build.dead && nt.build.team === team && colonyMod.isNeoplasmOrgan(nt.build.block)) {
                touchesColony = true;
                break;
            }
        }
        if (touchesColony) break;
    }
    return touchesColony;
}

function findDriverSpotNear(anchorX, anchorY, team, existingDrivers) {
    var best = null;
    var bestD2 = 999999999;

    for (var r = 2; r <= 7; r++) {
        for (var dx = -r; dx <= r; dx++) {
            for (var dy = -r; dy <= r; dy++) {
                if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
                var cx = anchorX + dx;
                var cy = anchorY + dy;
                if (!canPlace3x3Driver(cx, cy, team)) continue;

                // Keep Mass Drivers / Catapults at least 12 tiles apart from each other
                var tooClose = false;
                for (var i = 0; i < existingDrivers.length; i++) {
                    var ed = existingDrivers[i];
                    var edx = ed.tile.x - cx;
                    var edy = ed.tile.y - cy;
                    if (edx * edx + edy * edy < 12 * 12) { tooClose = true; break; }
                }
                if (tooClose) continue;

                var d2 = dx * dx + dy * dy;
                if (d2 < bestD2) {
                    bestD2 = d2;
                    best = { x: cx, y: cy };
                }
            }
        }
        if (best) return best;
    }
    return null;
}

function placeBuildingSafe(block, team, tx, ty, rot) {
    if (!block || !team) return null;
    var tile = Vars.world.tile(tx, ty);
    if (!tile) return null;
    try {
        if (typeof rot === "number") {
            colonyMod.setTileNet(tile, block, team, rot & 3);
        } else {
            colonyMod.setTileNet(tile, block, team, 0);
        }
        if (tile.build && typeof tile.build.onProximityUpdate === "function") {
            tile.build.onProximityUpdate();
        }
        var fx = colonyMod.getHatchEffect();
        if (fx) fx.at(tile.worldx(), tile.worldy());
        return tile.build;
    } catch (e) {
        return null;
    }
}

function tryPlaceBioLoader(comp, team) {
    var refs = colonyMod.refs;
    if (!refs.bioLoaderBlock) return false;

    var curLoaders = comp.bioLoaders ? comp.bioLoaders.length : 0;
    var maxLoaders = Math.min(10, 2 + (comp.payloadDrivers ? comp.payloadDrivers.length * 2 : 0) + comp.oxideVats.length);
    if (curLoaders >= maxLoaders) return false;

    // Prioritize loading INTO Sender Drivers, Production Factories, and Frontline Spawners
    var targets = [];
    if (comp.payloadDrivers) {
        for (var i = 0; i < comp.payloadDrivers.length; i++) {
            var db = comp.payloadDrivers[i].build;
            if (db && !db.dead && typeof db.link === "number" && db.link !== -1) targets.push(db);
        }
    }
    for (var o = 0; o < comp.oxideVats.length && targets.length < 10; o++) targets.push(comp.oxideVats[o].build);
    for (var c = 0; c < comp.carbonDigestors.length && targets.length < 12; c++) targets.push(comp.carbonDigestors[c].build);
    for (var tc = 0; tc < comp.tungstenCalcifiers.length && targets.length < 14; tc++) targets.push(comp.tungstenCalcifiers[tc].build);
    for (var af = 0; af < comp.adrenalFermenters.length && targets.length < 16; af++) targets.push(comp.adrenalFermenters[af].build);
    if (comp.dropLaunchers) {
        for (var dl = 0; dl < comp.dropLaunchers.length && targets.length < 18; dl++) targets.push(comp.dropLaunchers[dl].build);
    }
    for (var sp = 0; sp < comp.spawnerBuilds.length && targets.length < 22; sp++) targets.push(comp.spawnerBuilds[sp].build);

    for (var ti = 0; ti < targets.length; ti++) {
        var tb = targets[(ti + rrCursor) % targets.length];
        if (!tb || tb.dead || !tb.tile || !tb.block) continue;
        var sz = tb.block.size || 2;
        var off = -Math.floor((sz - 1) / 2);
        var minX = tb.tile.x + off;
        var maxX = minX + sz - 1;
        var minY = tb.tile.y + off;
        var maxY = minY + sz - 1;

        for (var tx = minX - 1; tx <= maxX + 1; tx++) {
            for (var ty = minY - 1; ty <= maxY + 1; ty++) {
                var onX = (tx >= minX && tx <= maxX);
                var onY = (ty >= minY && ty <= maxY);
                if (onX === onY) continue;
                if (!isTileOpenForLogistics(tx, ty, team)) continue;

                // Exact facing rotation pointing directly INTO target building tb
                var faceRot = 0;
                if (tx < minX) faceRot = 0;
                else if (tx > maxX) faceRot = 2;
                else if (ty < minY) faceRot = 1;
                else faceRot = 3;

                var hasSrc = false;
                var adjValve = false;
                for (var d = 0; d < 4; d++) {
                    var nt = Vars.world.tile(tx + DIRS4[d].dx, ty + DIRS4[d].dy);
                    if (!nt || !nt.build || nt.build.dead || nt.build.team !== team) continue;
                    var nb = nt.build;
                    if (nb === tb) continue;
                    if (nb.block === refs.bioLoaderBlock || nb.block === refs.bioUnloaderBlock) {
                        adjValve = true;
                        break;
                    }
                    if (isSupplySourceBlock(nb.block) || nb.block === refs.cordBlock) {
                        hasSrc = true;
                    }
                }
                if (adjValve || !hasSrc) continue;

                if (placeBuildingSafe(refs.bioLoaderBlock, team, tx, ty, faceRot)) {
                    return true;
                }
            }
        }
    }
    return false;
}

function tryPlaceBioUnloaderBridge(comp, team) {
    var refs = colonyMod.refs;
    if (!refs.bioUnloaderBlock) return false;

    var curUnloaders = comp.bioUnloaders ? comp.bioUnloaders.length : 0;
    var maxUnloaders = Math.min(10, 2 + (comp.payloadDrivers ? comp.payloadDrivers.length * 2 : 0) + comp.storageSacs.length);
    if (curUnloaders >= maxUnloaders) return false;

    // Anchor around Bio-Payload Mass Drivers, Storage Sacs, and Factories!
    var anchors = [];
    if (comp.payloadDrivers) {
        for (var i = 0; i < comp.payloadDrivers.length; i++) anchors.push(comp.payloadDrivers[i].build);
    }
    for (var s = 0; s < comp.storageSacs.length; s++) anchors.push(comp.storageSacs[s].build);
    for (var o = 0; o < comp.oxideVats.length && anchors.length < 14; o++) anchors.push(comp.oxideVats[o].build);
    for (var c = 0; c < comp.carbonDigestors.length && anchors.length < 16; c++) anchors.push(comp.carbonDigestors[c].build);
    for (var tc = 0; tc < comp.tungstenCalcifiers.length && anchors.length < 18; tc++) anchors.push(comp.tungstenCalcifiers[tc].build);

    for (var a = 0; a < anchors.length; a++) {
        var ab = anchors[(a + rrCursor) % anchors.length];
        if (!ab || ab.dead || !ab.tile || !ab.block) continue;
        var sz = ab.block.size || 2;
        var off = -Math.floor((sz - 1) / 2);
        var minX = ab.tile.x + off;
        var maxX = minX + sz - 1;
        var minY = ab.tile.y + off;
        var maxY = minY + sz - 1;

        for (var tx = minX - 1; tx <= maxX + 1; tx++) {
            for (var ty = minY - 1; ty <= maxY + 1; ty++) {
                // Only orthogonal 1-tile ring around anchor (no corners!)
                var onX = (tx >= minX && tx <= maxX);
                var onY = (ty >= minY && ty <= maxY);
                if (onX === onY) continue;
                if (!isTileOpenForLogistics(tx, ty, team)) continue;

                // Must bridge BOTH a supply source AND a consumer (or a Mass Driver + cord/spawner/factory!)
                var hasSrc = false;
                var hasDst = false;
                var adjUnloader = false;
                for (var d = 0; d < 4; d++) {
                    var nt = Vars.world.tile(tx + DIRS4[d].dx, ty + DIRS4[d].dy);
                    if (!nt || !nt.build || nt.build.dead || nt.build.team !== team) continue;
                    var nb = nt.build;
                    if (nb.block === refs.bioUnloaderBlock || nb.block === refs.bioLoaderBlock) { adjUnloader = true; break; }
                    if (isSupplySourceBlock(nb.block)) hasSrc = true;
                    if (getConsumerWantedTiers(nb) !== null || nb.block === refs.storageSacBlock) hasDst = true;
                }
                if (adjUnloader) continue;
                if (hasSrc && hasDst) {
                    if (placeBuildingSafe(refs.bioUnloaderBlock, team, tx, ty)) {
                        return true;
                    }
                }
            }
        }
    }
    return false;
}

function tryBuildTeamLogistics(col) {
    var refs = colonyMod.refs;
    if (!col || !col.autoExpand || col.hearts <= 0 || col.stage < 3) return false;
    if (!refs.payloadDriverBlock) return false;

    var team = col.team;
    var allDrivers = [];
    for (var ci = 0; ci < col.components.length; ci++) {
        var dl = col.components[ci].payloadDrivers || [];
        for (var i = 0; i < dl.length; i++) {
            if (dl[i].build && !dl[i].build.dead) allDrivers.push(dl[i].build);
        }
    }

    var maxDrivers = Math.min(8, 2 + col.hearts);
    var main = col.components[0];
    if (!main) return false;

    // 1. Ensure Main Production Hub has a Sender Bio-Payload Mass Driver!
    if (allDrivers.length < maxDrivers && (!main.payloadDrivers || main.payloadDrivers.length === 0)) {
        if (main.drills.length >= 2 || main.oxideVats.length >= 1) {
            var anchorB = (main.storageSacs.length > 0 ? main.storageSacs[0].build :
                          (main.oxideVats.length > 0 ? main.oxideVats[0].build :
                          (main.hearts.length > 0 ? main.hearts[0] : null)));
            if (anchorB && anchorB.tile) {
                var spot = findDriverSpotNear(anchorB.tile.x, anchorB.tile.y, team, allDrivers);
                if (spot && placeBuildingSafe(refs.payloadDriverBlock, team, spot.x, spot.y)) {
                    // Immediately try placing a companion Bio-Unloader beside it on next pass!
                    return true;
                }
            }
        }
    }

    // 2. Place Receiver Bio-Payload Mass Drivers at DISCONNECTED Satellite Hearts & Drop-Brood Beachheads!
    if (allDrivers.length >= 1 && allDrivers.length < maxDrivers) {
        for (var sc = 1; sc < col.components.length; sc++) {
            var sat = col.components[sc];
            if (sat.payloadDrivers && sat.payloadDrivers.length > 0) continue;
            if (sat.size < 4 && (!sat.dropHusks || sat.dropHusks.length === 0)) continue;

            var satAnchor = (sat.hearts.length > 0 ? sat.hearts[0] :
                            (sat.dropHusks && sat.dropHusks.length > 0 ? sat.dropHusks[0] :
                            (sat.spawnerBuilds.length > 0 ? sat.spawnerBuilds[0].build : null)));
            if (!satAnchor || !satAnchor.tile) continue;

            // Verify this satellite is within 64 tiles of at least one existing Driver!
            var inRange = false;
            for (var d = 0; d < allDrivers.length; d++) {
                var dx = allDrivers[d].x - satAnchor.x;
                var dy = allDrivers[d].y - satAnchor.y;
                var dist = Math.sqrt(dx * dx + dy * dy);
                if (dist >= MIN_LINK_DIST_PX && dist <= DRIVER_RANGE_PX - 16) {
                    inRange = true;
                    break;
                }
            }
            if (!inRange) continue;

            var satSpot = findDriverSpotNear(satAnchor.tile.x, satAnchor.tile.y, team, allDrivers);
            if (satSpot && placeBuildingSafe(refs.payloadDriverBlock, team, satSpot.x, satSpot.y)) {
                return true;
            }
        }
    }

    // 3. Place Frontline Spawner / Production Hub Driver inside the main mega-colony (when stretched >= 13 tiles!)
    if (allDrivers.length >= 1 && allDrivers.length < maxDrivers && main.spawnerBuilds.length >= 1) {
        var enemyCore = getEnemyCorePos(team);
        var bestFront = null;
        var bestScore = -999999;

        for (var sp = 0; sp < main.spawnerBuilds.length; sp++) {
            var sb = main.spawnerBuilds[sp].build;
            if (!sb || sb.dead || !sb.tile) continue;

            // Must be >= 13 tiles from ALL existing drivers, and <= 64 tiles from at least one driver!
            var minD = 999999;
            for (var di2 = 0; di2 < allDrivers.length; di2++) {
                var dist2 = Math.sqrt(((allDrivers[di2].x - sb.x) * (allDrivers[di2].x - sb.x)) + ((allDrivers[di2].y - sb.y) * (allDrivers[di2].y - sb.y)));
                if (dist2 < minD) minD = dist2;
            }
            if (minD < 104 || minD > DRIVER_RANGE_PX - 16) continue;

            var score = minD * 0.4;
            if (enemyCore) {
                var eDist = Math.sqrt(((enemyCore.x - sb.x) * (enemyCore.x - sb.x)) + ((enemyCore.y - sb.y) * (enemyCore.y - sb.y)));
                score += Math.max(0, 800 - eDist) * 0.5;
            }
            if (score > bestScore) {
                bestScore = score;
                bestFront = sb;
            }
        }

        if (bestFront) {
            var fSpot = findDriverSpotNear(bestFront.tile.x, bestFront.tile.y, team, allDrivers);
            if (fSpot && placeBuildingSafe(refs.payloadDriverBlock, team, fSpot.x, fSpot.y)) {
                return true;
            }
        }
    }

    // 4. Place 1x1 Vascular Bio-Loaders (feeding INTO Sender Drivers/Factories/Spawners) & Bio-Unloaders (siphoning OUT of Receivers/Storage)!
    for (var lc = 0; lc < col.components.length; lc++) {
        if (tryPlaceBioLoader(col.components[lc], team)) return true;
    }
    for (var uc = 0; uc < col.components.length; uc++) {
        if (tryPlaceBioUnloaderBridge(col.components[uc], team)) return true;
    }

    return false;
}

// ==============================================================================
// 5. UPDATE & IN-FLIGHT BIO-PAYLOAD POD VISUALS
// ==============================================================================
// ==============================================================================
// 4b. DEFENSIVE SPRITE AUDIT + TRUE 3x3 PAYLOAD CATAPULT, LOADER & UNLOADER ENGINE
// ==============================================================================
function isRegionValidSafe(reg) {
    if (!reg) return false;
    try {
        if (typeof reg.found === "function") return !!reg.found();
        return true;
    } catch (e) {
        return false;
    }
}

function findFallbackAtlas(names) {
    if (typeof Core === "undefined" || !Core.atlas) return null;
    for (var i = 0; i < names.length; i++) {
        try {
            var r = Core.atlas.find(names[i]);
            if (isRegionValidSafe(r)) return r;
        } catch (e) {}
    }
    return null;
}

function sanitizeBlockTextureRegions(blk, baseKey) {
    if (!blk || !baseKey) return;
    var mainReg = findFallbackAtlas([baseKey, baseKey + "-base", baseKey + "-top"]);
    if (!mainReg) return;
    var topReg  = findFallbackAtlas([baseKey + "-top", baseKey]);
    var baseReg = findFallbackAtlas([baseKey + "-base", baseKey]);
    var inReg   = findFallbackAtlas([baseKey + "-in", baseKey + "-top", baseKey]);
    var outReg  = findFallbackAtlas([baseKey + "-out", baseKey + "-top", baseKey]);
    var overReg = findFallbackAtlas([baseKey + "-over", baseKey + "-top", baseKey]);
    var edgeReg = findFallbackAtlas([baseKey + "-edge", baseKey + "-top", baseKey]);
    var capReg  = findFallbackAtlas([baseKey + "-cap", baseKey + "-top", baseKey]);
    var leftReg = findFallbackAtlas([baseKey + "-left", baseKey + "-top", baseKey]);
    var rightReg = findFallbackAtlas([baseKey + "-right", baseKey + "-top", baseKey]);

    try {
        var cls = blk.getClass();
        var depth = 0;
        while (cls && depth < 6) {
            var flds = cls.getDeclaredFields();
            for (var i = 0; i < flds.length; i++) {
                var f = flds[i];
                var ft = String(f.getType().getSimpleName());
                if (ft !== "TextureRegion") continue;
                try {
                    f.setAccessible(true);
                    var cur = f.get(blk);
                    if (isRegionValidSafe(cur)) continue;
                    var fn = String(f.getName()).toLowerCase();
                    var pick = mainReg;
                    if (fn.indexOf("base") >= 0) pick = baseReg;
                    else if (fn.indexOf("edge") >= 0) pick = edgeReg;
                    else if (fn.indexOf("over") >= 0) pick = overReg;
                    else if (fn.indexOf("out") >= 0) pick = outReg;
                    else if (fn.indexOf("in") >= 0) pick = inReg;
                    else if (fn.indexOf("cap") >= 0) pick = capReg;
                    else if (fn.indexOf("left") >= 0) pick = leftReg;
                    else if (fn.indexOf("right") >= 0) pick = rightReg;
                    else if (fn.indexOf("top") >= 0) pick = topReg;
                    if (pick) f.set(blk, pick);
                } catch (eFld) {}
            }
            var cname = String(cls.getSimpleName());
            if (cname === "Block") break;
            cls = cls.getSuperclass();
            depth++;
        }
        // Ensure UI icon & fullIcon are never 'oh no'
        if (!isRegionValidSafe(blk.uiIcon)) blk.uiIcon = mainReg;
        if (!isRegionValidSafe(blk.fullIcon)) blk.fullIcon = mainReg;
    } catch (eRef) {}
}

function stripPowerConsumersSafe(blk) {
    if (!blk) return;
    try {
        blk.hasPower = false;
        blk.consumesPower = false;
        blk.outputsPower = false;
        blk.consPower = null;
        if (typeof blk.maxPowerConsumption === "number") blk.maxPowerConsumption = 0;
        if (typeof blk.maxPowerUnload === "number") blk.maxPowerUnload = 0;
        if (typeof blk.loadPowerDynamic === "boolean") blk.loadPowerDynamic = false;

        // Clear any default Java ConsumePowerDynamic registered by PayloadLoader/PayloadUnloader constructor!
        if (blk.consumers && blk.consumers.getClass) {
            var compCls = blk.consumers.getClass().getComponentType();
            var emptyArr = java.lang.reflect.Array.newInstance(compCls, 0);
            blk.consumers = emptyArr;
            if (blk.nonOptionalConsumers) blk.nonOptionalConsumers = emptyArr;
            if (blk.optionalConsumers) blk.optionalConsumers = emptyArr;
            if (blk.updateConsumers) blk.updateConsumers = emptyArr;
            blk.hasConsumers = false;
        }
        if (blk.consumeBuilder && typeof blk.consumeBuilder.clear === "function") {
            blk.consumeBuilder.clear();
        }
    } catch (ePow) {
        Log.err("[NeoplasmLogistics] stripPowerConsumersSafe error: " + ePow);
    }
}

function initLogistics() {
    if (spritesAudited) return;
    spritesAudited = true;
    colonyMod.ensureRefs();
    var refs = colonyMod.refs;

    stripPowerConsumersSafe(refs.payloadLoaderBlock);
    stripPowerConsumersSafe(refs.payloadUnloaderBlock);
    stripPowerConsumersSafe(refs.payloadCatapultBlock);
    try {
        if (typeof Vars !== "undefined" && Vars.netClient && typeof Vars.netClient.addPacketHandler === "function") {
            Vars.netClient.addPacketHandler("rm-catapult-sync", cons(function(payload) {
                if (!Vars.net || !Vars.net.client() || !payload) return;
                var f = String(payload).split(",");
                if (f.length < 4) return;
                var x1 = Number(f[0]), y1 = Number(f[1]), x2 = Number(f[2]), y2 = Number(f[3]);
                if (isNaN(x1) || isNaN(y1) || isNaN(x2) || isNaN(y2)) return;
                if (scoopTethers.length < 16) {
                    scoopTethers.push({ x1: x1, y1: y1, x2: x2, y2: y2, timer: 0, dur: 0.55 });
                }
            }));
        }
    } catch (eNetCat) {}
    stripPowerConsumersSafe(refs.payloadDriverBlock);

    sanitizeBlockTextureRegions(refs.bioConveyorBlock,    "restored-mind-neoplasm-bio-conveyor");
    sanitizeBlockTextureRegions(refs.bioRouterBlock,      "restored-mind-neoplasm-bio-router");
    sanitizeBlockTextureRegions(refs.payloadLoaderBlock,  "restored-mind-neoplasm-payload-loader");
    sanitizeBlockTextureRegions(refs.payloadUnloaderBlock,"restored-mind-neoplasm-payload-unloader");
    sanitizeBlockTextureRegions(refs.payloadCatapultBlock,"restored-mind-neoplasm-payload-catapult");
}

function setCatapultLinkSafe(sender, targetPos) {
    if (!sender || sender.dead) return;
    var posInt = targetPos | 0;
    if (sender.link === posInt) return;
    try {
        if (typeof sender.configure === "function") {
            sender.configure(java.lang.Integer.valueOf(posInt));
        }
    } catch (e1) {}
    try {
        if (sender.link !== posInt) sender.link = posInt;
    } catch (e2) {}
    if (posInt === -1) {
        delete catAutoLinkById[String(sender.id)];
    } else {
        catAutoLinkById[String(sender.id)] = posInt;
    }
}

function canAutoControlCatapult(catB) {
    if (!catB || catB.dead) return false;
    var id = String(catB.id);
    if (isPlayerOwnedTeam(catB.team)) {
        if (typeof catB.link === "number" && catB.link !== -1 && catAutoLinkById[id] !== catB.link) {
            return false;
        }
    }
    return true;
}

function ensurePayloadClasses() {
    if (payloadClsChecked) return;
    payloadClsChecked = true;
    try {
        if (typeof UnitPayload !== "undefined") cachedUnitPayloadCls = UnitPayload;
        else if (typeof Packages !== "undefined" && Packages.mindustry && Packages.mindustry.world &&
            Packages.mindustry.world.blocks && Packages.mindustry.world.blocks.payloads) {
            cachedUnitPayloadCls = Packages.mindustry.world.blocks.payloads.UnitPayload;
        }
    } catch (e1) {}
    try {
        if (typeof BuildPayload !== "undefined") cachedBuildPayloadCls = BuildPayload;
        else if (typeof Packages !== "undefined" && Packages.mindustry && Packages.mindustry.world &&
            Packages.mindustry.world.blocks && Packages.mindustry.world.blocks.payloads) {
            cachedBuildPayloadCls = Packages.mindustry.world.blocks.payloads.BuildPayload;
        }
    } catch (e2) {}
}

function isUnitPayloadObj(pl) {
    if (!pl) return false;
    ensurePayloadClasses();
    try {
        if (cachedUnitPayloadCls && (pl instanceof cachedUnitPayloadCls)) return true;
        if (typeof pl.unit !== "undefined" && pl.unit != null) return true;
    } catch (e) {}
    return false;
}

function isBuildPayloadObj(pl) {
    if (!pl) return false;
    ensurePayloadClasses();
    try {
        if (cachedBuildPayloadCls && (pl instanceof cachedBuildPayloadCls)) return true;
        if (typeof pl.build !== "undefined" && pl.build != null) return true;
    } catch (e) {}
    return false;
}

function pushScoopTetherFx(cx, cy, ux, uy) {
    if (scoopTethers.length < 16) {
        scoopTethers.push({ x1: cx, y1: cy, x2: ux, y2: uy, timer: 0, dur: 0.55 });
    }
    try {
        var hFx = colonyMod.getHatchEffect();
        if (hFx) hFx.at(ux, uy);
        if (Vars.net && Vars.net.server()) {
            Call.clientPacketUnreliable("rm-catapult-sync", Math.round(cx) + "," + Math.round(cy) + "," + Math.round(ux) + "," + Math.round(uy));
        }
    } catch (eFx) {}
}

function createPackedSupplySacPayload(col, comp, wantTiers) {
    var refs = colonyMod.refs;
    ensurePayloadClasses();
    if (!refs.storageSacBlock || !cachedBuildPayloadCls) return null;

    var bp = null;
    try {
        bp = new cachedBuildPayloadCls(refs.storageSacBlock, col.team);
    } catch (eNew) {
        return null;
    }
    if (!bp || !bp.build || !bp.build.items) return null;

    var sacBuild = bp.build;
    var loaded = 0;
    var maxPack = 24;
    var tierOrder = [3, 2, 1, 0];

    for (var p = 0; p < 4 && loaded < maxPack; p++) {
        var t = tierOrder[p];
        if (wantTiers[t] <= 0) continue;
        var wantAmt = Math.min(maxPack - loaded, Math.max(4, wantTiers[t]));
        var got = pullTierFromCompToDriver(comp, sacBuild, t, wantAmt);
        loaded += got;
    }

    if (loaded < 4) return null;
    return bp;
}

function getUnitScoopCons() {
    if (cachedUnitScoopCons) return cachedUnitScoopCons;
    cachedUnitScoopCons = cons(function(u) {
        var ctx = scoopScanCtx;
        if (!ctx || !u || u.dead || u.team !== ctx.team || !u.type) return;
        if (u.type.flying) return;
        try {
            if (u.isPlayer && u.isPlayer()) return;
            if (typeof u.type.missile === "boolean" && u.type.missile) return;
            if (typeof u.type.internal === "boolean" && u.type.internal) return;
        } catch (ePl) {}

        // Must physically fit inside the 3x3 PayloadMassDriver (maxPayloadSize = 3 -> 24px)
        if (typeof u.hitSize === "number" && u.hitSize > 23.5) return;
        var nm = String(u.type.name || "");
        if (nm === "restored-mind-neoplasm-larva" || nm === "restored-mind-spore-scavenger") return;

        // Anti-ping-pong cooldown: skip units freshly deployed by a receiver catapult
        var uid = String(u.id);
        if (unitScoopCdById[uid] && unitScoopCdById[uid] > ctx.now) return;

        var dx = u.x - ctx.x;
        var dy = u.y - ctx.y;
        var d2 = dx * dx + dy * dy;
        if (d2 <= ctx.rad2 && d2 < ctx.bestD2) {
            ctx.bestD2 = d2;
            ctx.best = u;
        }
    });
    return cachedUnitScoopCons;
}

function findLaunchableUnitNear(catB, snap) {
    ensurePayloadClasses();
    if (!catB || !cachedUnitPayloadCls || !Groups || !Groups.unit) return null;
    var rad = 14.0 * Vars.tilesize; // 112px scoop reach around Catapult
    scoopScanCtx = {
        team: catB.team,
        x: catB.x,
        y: catB.y,
        rad2: rad * rad,
        now: Time.time,
        best: null,
        bestD2: rad * rad + 1
    };
    try {
        var uCons = getUnitScoopCons();
        if (typeof Groups.unit.intersect === "function") {
            Groups.unit.intersect(catB.x - rad, catB.y - rad, rad * 2, rad * 2, uCons);
        } else {
            Groups.unit.each(uCons);
        }
    } catch (eScan) {}
    var found = scoopScanCtx.best;
    scoopScanCtx = null;
    return found;
}

function tryScoopAndLoadUnit(catB, snap, now, cdTicks) {
    ensurePayloadClasses();
    if (!catB || catB.dead || catB.payload != null || !cachedUnitPayloadCls) return false;
    var liveUnit = findLaunchableUnitNear(catB, snap);
    if (!liveUnit) return false;
    var ux = liveUnit.x;
    var uy = liveUnit.y;
    var up = null;
    try {
        up = new cachedUnitPayloadCls(liveUnit);
        liveUnit.remove();
    } catch (eUp) {
        return false;
    }
    if (!up) return false;
    try {
        if (typeof catB.handlePayload === "function") {
            catB.handlePayload(catB, up);
            if (typeof catB.payVector !== "undefined" && catB.payVector) {
                catB.payVector.set(0, 0);
            }
            if (typeof catB.loaded === "boolean") catB.loaded = true;
            var cid = String(catB.id);
            catPayloadSinceById[cid] = now;
            catLinkLockById[cid] = now + 360;
            catDispatchCdById[cid] = now + (cdTicks || 200);
            pushScoopTetherFx(catB.x, catB.y, ux, uy);
            return true;
        }
    } catch (eLoad) {
        // Restore unit if handlePayload failed so units are never lost!
        try { liveUnit.add(); } catch (eRe) {}
    }
    return false;
}

function findAdjacentPayloadUnloader(catB) {
    var refs = colonyMod.refs;
    if (!catB || !catB.tile || !refs.payloadUnloaderBlock) return null;
    var cx = catB.tile.x;
    var cy = catB.tile.y;
    var offsets = [
        [3, 0], [0, 3], [-3, 0], [0, -3],
        [3, 1], [3, -1], [-3, 1], [-3, -1],
        [1, 3], [-1, 3], [1, -3], [-1, -3]
    ];
    for (var i = 0; i < offsets.length; i++) {
        var t = Vars.world.tile(cx + offsets[i][0], cy + offsets[i][1]);
        if (t && t.build && !t.build.dead && t.build.team === catB.team && t.build.block === refs.payloadUnloaderBlock) {
            return t.build;
        }
    }
    return null;
}

function findAdjacentPayloadLoader(catB) {
    var refs = colonyMod.refs;
    if (!catB || !catB.tile || !refs.payloadLoaderBlock) return null;
    var cx = catB.tile.x;
    var cy = catB.tile.y;
    var dirs3 = [[3, 0], [0, 3], [-3, 0], [0, -3]];

    // 1. Direct 3-tile adjacent Bio-Payload Loader
    for (var i = 0; i < 4; i++) {
        var t = Vars.world.tile(cx + dirs3[i][0], cy + dirs3[i][1]);
        if (t && t.build && !t.build.dead && t.build.team === catB.team && t.build.block === refs.payloadLoaderBlock) {
            return t.build;
        }
    }
    // 2. 6-tile offset Bio-Payload Loader ONLY if bridged by a 3x3 Bio-Payload Conveyor or Router!
    for (var j = 0; j < 4; j++) {
        var mid = Vars.world.tile(cx + dirs3[j][0], cy + dirs3[j][1]);
        if (!mid || !mid.build || mid.build.dead || mid.build.team !== catB.team) continue;
        if (mid.build.block !== refs.bioConveyorBlock && mid.build.block !== refs.bioRouterBlock) continue;
        var far = Vars.world.tile(cx + dirs3[j][0] * 2, cy + dirs3[j][1] * 2);
        if (far && far.build && !far.build.dead && far.build.team === catB.team && far.build.block === refs.payloadLoaderBlock) {
            return far.build;
        }
    }
    return null;
}

function transferLiquidSafe(src, dst, maxAmt) {
    if (!src || !dst || src === dst || src.dead || dst.dead) return 0;
    if (!src.liquids || !dst.liquids) return 0;
    try {
        var liq = src.liquids.current();
        if (!liq) return 0;
        var avail = src.liquids.get(liq);
        if (avail <= 0.25) return 0;
        if (typeof dst.acceptLiquid === "function" && !dst.acceptLiquid(src, liq)) return 0;
        var cap = (dst.block && typeof dst.block.liquidCapacity === "number") ? dst.block.liquidCapacity : 40;
        var room = cap - dst.liquids.get(liq);
        if (room <= 0.25) return 0;
        var amt = Math.min(maxAmt, avail, room);
        if (amt <= 0.1) return 0;
        src.liquids.remove(liq, amt);
        if (typeof dst.handleLiquid === "function") {
            dst.handleLiquid(src, liq, amt);
        } else {
            dst.liquids.add(liq, amt);
        }
        return amt;
    } catch (eLiq) {
        return 0;
    }
}

function drainLiquidPayloadIntoComp(bp, comp) {
    if (!bp || !bp.build || !bp.build.liquids || !comp) return 0;
    var pb = bp.build;
    var moved = 0;
    try {
        if (pb.liquids.currentAmount() <= 0.25) return 0;
    } catch (e0) { return 0; }

    // Feed liquid-hungry frontline organs first (Magma-Bile Spitters, Arkyic Digestors, Bio-Payload Loaders)
    var liqSinks = [];
    if (comp.magmaSpitters) {
        for (var ms = 0; ms < comp.magmaSpitters.length; ms++) liqSinks.push(comp.magmaSpitters[ms].build);
    }
    if (comp.arkyicDigestors) {
        for (var ad = 0; ad < comp.arkyicDigestors.length; ad++) liqSinks.push(comp.arkyicDigestors[ad].build);
    }
    if (comp.payloadLoaders) {
        for (var pl = 0; pl < comp.payloadLoaders.length; pl++) liqSinks.push(comp.payloadLoaders[pl].build);
    }

    for (var i = 0; i < liqSinks.length && moved < 24; i++) {
        var dst = liqSinks[i];
        if (!dst || dst.dead) continue;
        moved += transferLiquidSafe(pb, dst, 24 - moved);
    }
    return moved;
}

function hasAnyPayloadContents(pb) {
    if (!pb) return false;
    try {
        if (pb.items && pb.items.any()) return true;
    } catch (e1) {}
    try {
        if (pb.liquids && pb.liquids.currentAmount() > 0.5) return true;
    } catch (e2) {}
    return false;
}

function drainSupplySacPayloadIntoComp(bp, comp) {
    if (!bp || !bp.build || !bp.build.items || !comp) return 0;
    var refs = colonyMod.refs;
    var sacB = bp.build;
    var moved = 0;

    // 1. Feed starving spawners first, then factories, then local Storage Sacs
    var sinks = [];
    for (var s = 0; s < comp.spawnerBuilds.length; s++) sinks.push(comp.spawnerBuilds[s].build);
    for (var o = 0; o < comp.oxideVats.length; o++) sinks.push(comp.oxideVats[o].build);
    for (var c = 0; c < comp.carbonDigestors.length; c++) sinks.push(comp.carbonDigestors[c].build);
    for (var tc = 0; tc < comp.tungstenCalcifiers.length; tc++) sinks.push(comp.tungstenCalcifiers[tc].build);
    for (var af = 0; af < comp.adrenalFermenters.length; af++) sinks.push(comp.adrenalFermenters[af].build);
    if (comp.dropLaunchers) {
        for (var dl = 0; dl < comp.dropLaunchers.length; dl++) sinks.push(comp.dropLaunchers[dl].build);
    }
    for (var ss = 0; ss < comp.storageSacs.length; ss++) sinks.push(comp.storageSacs[ss].build);

    for (var t = 3; t >= 0; t--) {
        var list = refs.tierItems ? refs.tierItems[t] : null;
        if (!list) continue;
        for (var ii = 0; ii < list.length; ii++) {
            var it = list[ii];
            if (sacB.items.get(it) <= 0) continue;
            for (var k = 0; k < sinks.length && sacB.items.get(it) > 0; k++) {
                var dst = sinks[k];
                if (!dst || dst.dead) continue;
                while (sacB.items.get(it) > 0 && deliverItemSafe(sacB, dst, it)) {
                    moved++;
                }
            }
        }
    }
    return moved;
}

function serviceReceivedPayload(catB, comp, refs) {
    if (!catB || catB.dead || !catB.payload) return;
    var pl = catB.payload;

    // Case 1: Arrived live UnitPayload -> deploy onto the frontline with Adrenal Frenzy + anti-ping-pong cooldown!
    try {
        if (isUnitPayloadObj(pl)) {
            var u = pl.unit;
            var dumped = false;
            try {
                if (typeof catB.dumpPayload === "function") dumped = !!catB.dumpPayload(pl);
            } catch (eD1) {}
            if (!dumped) {
                try {
                    pl.set(catB.x + 20, catB.y, 0);
                    dumped = !!pl.dump();
                } catch (eD2) {}
            }
            if (dumped) {
                catB.payload = null;
                if (u) {
                    unitScoopCdById[String(u.id)] = Time.time + 720; // 12s immunity from re-scooping
                    if (refs.frenzyStatus && u.apply) {
                        try { u.apply(refs.frenzyStatus, 260); } catch (eF) {}
                    }
                }
                var hFx = colonyMod.getHatchEffect();
                if (hFx) hFx.at(catB.x, catB.y);
            }
            return;
        }
    } catch (eU) {}

    // Case 2: Arrived BuildPayload (packed Vascular Storage Sac) -> feed adjacent Bio-Payload Unloader or unpack directly!
    try {
        if (isBuildPayloadObj(pl)) {
            var adjUnl = findAdjacentPayloadUnloader(catB);
            if (adjUnl && !adjUnl.payload && typeof adjUnl.acceptPayload === "function" && adjUnl.acceptPayload(catB, pl)) {
                adjUnl.handlePayload(catB, pl);
                catB.payload = null;
                return;
            }
            // Direct unpack fallback if no adjacent Unloader is open
            if (comp) {
                drainSupplySacPayloadIntoComp(pl, comp);
                drainLiquidPayloadIntoComp(pl, comp);
            }
            if (!hasAnyPayloadContents(pl.build)) {
                catB.payload = null;
            }
        }
    } catch (eB) {}
}

function servicePayloadLoadersAndUnloaders(col) {
    var refs = colonyMod.refs;
    var isPlayer = isPlayerOwnedTeam(col.team);

    for (var ci = 0; ci < col.components.length; ci++) {
        var comp = col.components[ci];

        // 1. Assist 3x3 Bio-Payload Loaders: pack items AND liquids into carried BuildPayload cleanly!
        var lList = comp.payloadLoaders || [];
        for (var li = 0; li < lList.length; li++) {
            var lb = lList[li].build;
            if (!lb || lb.dead || !lb.payload) continue;
            try {
                if (isBuildPayloadObj(lb.payload)) {
                    var pbIn = lb.payload.build;
                    if (pbIn && pbIn.items && lb.items && lb.items.any()) {
                        var movedL = 0;
                        for (var tL = 3; tL >= 0 && movedL < 10; tL--) {
                            var tlL = refs.tierItems ? refs.tierItems[tL] : null;
                            if (!tlL) continue;
                            for (var iiL = 0; iiL < tlL.length && movedL < 10; iiL++) {
                                var itL = tlL[iiL];
                                while (movedL < 10 && lb.items.get(itL) > 0 && deliverItemSafe(lb, pbIn, itL)) {
                                    movedL++;
                                }
                            }
                        }
                    }
                    // Liquid payload assist: pump loader liquid buffer into carried liquid-capable block!
                    if (pbIn && pbIn.liquids && lb.liquids && lb.liquids.currentAmount() > 0.25) {
                        transferLiquidSafe(lb, pbIn, 20);
                    }
                    // On AI colonies, once carried Storage Sac is packed (>= 6 items or loader empty), eject cleanly into adjacent Catapult/Conveyor!
                    if (!isPlayer && pbIn && hasAnyPayloadContents(pbIn)) {
                        var frontOut = null;
                        try {
                            if (typeof lb.front === "function") frontOut = lb.front();
                        } catch (eFr) {}
                        var validFront = !!(frontOut && !frontOut.dead && frontOut.team === lb.team &&
                            (frontOut.block === refs.payloadCatapultBlock || frontOut.block === refs.bioConveyorBlock || frontOut.block === refs.bioRouterBlock));
                        if (!validFront && lb.tile) {
                            var dirs3E = [[3, 0], [0, 3], [-3, 0], [0, -3]];
                            for (var dE = 0; dE < 4; dE++) {
                                var ntE = Vars.world.tile(lb.tile.x + dirs3E[dE][0], lb.tile.y + dirs3E[dE][1]);
                                if (ntE && ntE.build && !ntE.build.dead && ntE.build.team === lb.team &&
                                    (ntE.build.block === refs.payloadCatapultBlock || ntE.build.block === refs.bioConveyorBlock || ntE.build.block === refs.bioRouterBlock)) {
                                    frontOut = ntE.build;
                                    try { lb.rotation = dE; } catch (eRt) {}
                                    validFront = true;
                                    break;
                                }
                            }
                        }
                        if (validFront && !frontOut.payload && typeof frontOut.acceptPayload === "function" &&
                            frontOut.acceptPayload(lb, lb.payload)) {
                            var itemTotal = pbIn.items ? pbIn.items.total() : 0;
                            if (itemTotal >= 6 || (!lb.items || !lb.items.any())) {
                                frontOut.handlePayload(lb, lb.payload);
                                if (typeof frontOut.payVector !== "undefined" && frontOut.payVector) {
                                    frontOut.payVector.set(0, 0);
                                }
                                if (typeof frontOut.loaded === "boolean") frontOut.loaded = true;
                                lb.payload = null;
                            }
                        }
                    }
                }
            } catch (eL) {}
        }

        // 2. Assist 3x3 Bio-Payload Unloaders: drain items AND liquids straight into nearby organs & unloader buffer!
        var uList = comp.payloadUnloaders || [];
        for (var i = 0; i < uList.length; i++) {
            var ub = uList[i].build;
            if (!ub || ub.dead || !ub.payload) continue;
            try {
                if (isBuildPayloadObj(ub.payload)) {
                    var pb = ub.payload.build;
                    if (pb && pb.items && pb.items.any()) {
                        drainSupplySacPayloadIntoComp(ub.payload, comp);
                        if (pb.items.any() && ub.items) {
                            var movedU = 0;
                            for (var tU = 3; tU >= 0 && movedU < 10; tU--) {
                                var tlU = refs.tierItems ? refs.tierItems[tU] : null;
                                if (!tlU) continue;
                                for (var iiU = 0; iiU < tlU.length && movedU < 10; iiU++) {
                                    var itU = tlU[iiU];
                                    while (movedU < 10 && pb.items.get(itU) > 0 && deliverItemSafe(pb, ub, itU)) {
                                        movedU++;
                                    }
                                }
                            }
                        }
                    }
                    // Liquid payload assist: drain carried liquids into nearby liquid consumers & unloader tank!
                    if (pb && pb.liquids && pb.liquids.currentAmount() > 0.25) {
                        drainLiquidPayloadIntoComp(ub.payload, comp);
                        if (ub.liquids) {
                            transferLiquidSafe(pb, ub, 20);
                        }
                    }
                    // Recycle empty container shell cleanly on AI colonies only once ALL items & liquids are drained!
                    if (!hasAnyPayloadContents(pb)) {
                        if (!isPlayer) {
                            ub.payload = null;
                        }
                    }
                }
            } catch (eU) {}
        }
    }
}

function findComponentForCatapult(col, catB) {
    if (!col || !col.components || !catB) return null;
    for (var ci = 0; ci < col.components.length; ci++) {
        var list = col.components[ci].payloadCatapults || [];
        for (var i = 0; i < list.length; i++) {
            if (list[i].build === catB) return col.components[ci];
        }
    }
    return col.components.length > 0 ? col.components[0] : null;
}

function serviceAllCatapultsLive(snap) {
    var refs = colonyMod.refs;
    if (!refs.payloadCatapultBlock || !snap) return;

    // 1. Service 3x3 Bio-Payload Loaders & Unloaders on all active colonies
    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var colL = snap.teamList[ti];
        if (colL) servicePayloadLoadersAndUnloaders(colL);
    }

    // 2. Service EVERY Bio-Payload Catapult on the map (AI colonies, Play-As-Neoplasm, AND Sandbox without a Heart!)
    var allCats = snap.allPayloadCatapults || [];
    if (allCats.length === 0) return;

    var now = Time.time;
    for (var i = 0; i < allCats.length; i++) {
        var cb = allCats[i];
        if (!cb || cb.dead || !cb.tile) continue;
        var cid = String(cb.id);
        var col = (snap.teams && cb.team) ? snap.teams[String(cb.team.id)] : null;
        var comp = findComponentForCatapult(col, cb);

        var hasLink = (typeof cb.link === "number" && cb.link !== -1);
        var targetB = null;
        if (hasLink) {
            try {
                var lt = Vars.world.tile(cb.link);
                if (lt && lt.build && !lt.build.dead && lt.build.team === cb.team &&
                    lt.build.block === refs.payloadCatapultBlock && lt.build.link !== cb.tile.pos()) {
                    targetB = lt.build;
                }
            } catch (eLk) {}
        }

        // Case A: Catapult currently holds a payload
        if (cb.payload != null) {
            if (!catPayloadSinceById[cid]) catPayloadSinceById[cid] = now;

            if (!hasLink || !targetB) {
                if (hasLink && !targetB && canAutoControlCatapult(cb)) {
                    setCatapultLinkSafe(cb, -1);
                }
                serviceReceivedPayload(cb, comp, refs);
                if (!cb.payload) delete catPayloadSinceById[cid];
            } else {
                // Linked sender/relay holding a payload: keep it centered/loaded so it fires promptly!
                try {
                    if (typeof cb.loaded === "boolean" && !cb.loaded && cb.payVector && cb.payVector.len2() < 4) {
                        cb.payVector.set(0, 0);
                        cb.loaded = true;
                    }
                } catch (eLd) {}
                if (now - catPayloadSinceById[cid] >= 540) { // 9s deadlock rescue
                    serviceReceivedPayload(cb, comp, refs);
                    if (!cb.payload) delete catPayloadSinceById[cid];
                    else catPayloadSinceById[cid] = now;
                }
            }
            continue;
        }

        delete catPayloadSinceById[cid];

        // Case B: Empty Catapult manually linked by a player (or Sandbox pair without a Heart) ->
        //         actively scoop any eligible nearby friendly ground unit and launch it to the receiver!
        var isManualOrNoHeart = (!canAutoControlCatapult(cb) || !col || col.hearts <= 0);
        if (isManualOrNoHeart && targetB && targetB.payload == null) {
            if (!catDispatchCdById[cid] || catDispatchCdById[cid] <= now) {
                tryScoopAndLoadUnit(cb, snap, now, 180);
            }
        }
    }
}

function updateTeamPayloadCatapults(col, snap) {
    var refs = colonyMod.refs;
    if (!refs.payloadCatapultBlock) return;

    var allCats = [];
    var catByPos = {};
    for (var ci = 0; ci < col.components.length; ci++) {
        var comp = col.components[ci];
        var prof = profileComponentLogistics(comp);
        var list = comp.payloadCatapults || [];
        for (var i = 0; i < list.length; i++) {
            var cb = list[i].build;
            if (!cb || cb.dead || !cb.tile) continue;
            var localNeed = getLocalNeedNearPoint(comp, cb.x, cb.y, 160);
            var ent = {
                build: cb,
                compIdx: ci,
                comp: comp,
                prof: prof,
                localNeed: localNeed,
                pos: cb.tile.pos(),
                id: String(cb.id)
            };
            allCats.push(ent);
            catByPos[ent.pos] = ent;
        }
    }

    if (allCats.length < 2) return;

    var enemyCore = getEnemyCorePos(col.team);
    var now = Time.time;

    for (var si = 0; si < allCats.length; si++) {
        var s = allCats[si];
        if (!canAutoControlCatapult(s.build)) continue;

        // LOCK PROTECTION: Never overwrite a Catapult's link while it is holding/charging a payload
        // OR inside its 6s hysteresis lock to a valid live receiver!
        if (s.build.link !== -1) {
            var curTarget = catByPos[s.build.link];
            if (curTarget && curTarget.build.link !== s.pos) {
                if (s.build.payload != null) {
                    continue; // Actively aiming/charging/firing!
                }
                if (catLinkLockById[s.id] && catLinkLockById[s.id] > now) {
                    // Keep link locked while eligible to dispatch another shot to this receiver
                    if (catDispatchCdById[s.id] && catDispatchCdById[s.id] > now) continue;
                }
            }
        }

        var bestR = null;
        var bestScore = 0;
        var bestWant = [0, 0, 0, 0];

        for (var ri = 0; ri < allCats.length; ri++) {
            if (ri === si) continue;
            var r = allCats[ri];
            if (r.build.link === s.pos) continue;

            var dx = r.build.x - s.build.x;
            var dy = r.build.y - s.build.y;
            var dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < MIN_LINK_DIST_PX || dist > 552) continue;

            var diffComp = (r.compIdx !== s.compIdx);
            var want = [0, 0, 0, 0];
            var score = 0;

            for (var t = 0; t < 4; t++) {
                var need = diffComp ? r.prof.demand[t] : r.localNeed[t];
                if (need <= 0) continue;
                var avail = s.prof.supply[t];
                if (!diffComp && s.localNeed[t] > need + 2) continue;
                if (avail < 2) continue;
                want[t] = Math.min(need, avail);
                score += want[t] * ((t === 3) ? 18 : ((t === 2) ? 14 : 10));
            }

            if (enemyCore) {
                var sE = Math.sqrt(((s.build.x - enemyCore.x) * (s.build.x - enemyCore.x)) + ((s.build.y - enemyCore.y) * (s.build.y - enemyCore.y)));
                var rE = Math.sqrt(((r.build.x - enemyCore.x) * (r.build.x - enemyCore.x)) + ((r.build.y - enemyCore.y) * (r.build.y - enemyCore.y)));
                if (rE < sE - 36) {
                    score += 65; // Strong rear -> frontline reinforcement & supply vector!
                }
            }
            if (diffComp && score > 0) score += 80;
            if (r.prof.hasDropHusk) score += 45;

            if (score > bestScore) {
                bestScore = score;
                bestR = r;
                bestWant = want;
            }
        }

        if (!bestR || bestScore < 14) continue;

        if (s.build.link !== bestR.pos) {
            setCatapultLinkSafe(s.build, bestR.pos);
            catLinkLockById[s.id] = now + 360; // 6s link lock so charge never resets
        }

        // If sender catapult is currently empty and off dispatch cooldown, pack & fire a real Payload!
        if (s.build.payload != null) continue;
        if (catDispatchCdById[s.id] && catDispatchCdById[s.id] > now) continue;
        // Wait if receiver is currently holding an unpacked payload so it doesn't stall mid-air
        if (bestR.build.payload != null) continue;

        var totalWant = bestWant[0] + bestWant[1] + bestWant[2] + bestWant[3];
        var parity = catShotParityById[s.id] || 0;
        var preferUnitFirst = (col.adrenal || totalWant < 4 || parity === 0);

        // Priority A: Scoop & Catapult a LIVE Neoplasm Ground Unit over walls/chokepoints onto the frontline!
        if (preferUnitFirst) {
            if (tryScoopAndLoadUnit(s.build, snap, now, col.adrenal ? 180 : 240)) {
                catShotParityById[s.id] = 1;
                continue;
            }
        }

        // Priority B: Pack a 2x2 Vascular Storage Sac through an adjacent 3x3 Bio-Payload Loader (or directly)!
        var payloadToFire = null;
        if (totalWant >= 4) {
            ensurePayloadClasses();
            var adjLoader = findAdjacentPayloadLoader(s.build);
            if (adjLoader && !adjLoader.payload && refs.storageSacBlock && cachedBuildPayloadCls) {
                var stagedBp = null;
                try { stagedBp = new cachedBuildPayloadCls(refs.storageSacBlock, col.team); } catch (eStg) {}
                if (stagedBp && stagedBp.build) {
                    var fedL = 0;
                    var tOrdL = [3, 2, 1, 0];
                    for (var pL = 0; pL < 4 && fedL < 20; pL++) {
                        var tlIdx = tOrdL[pL];
                        if (bestWant[tlIdx] <= 0) continue;
                        fedL += pullTierFromCompToDriver(s.comp, adjLoader, tlIdx, Math.min(20 - fedL, Math.max(4, bestWant[tlIdx])));
                    }
                    if (fedL >= 4 && typeof adjLoader.handlePayload === "function") {
                        try {
                            adjLoader.handlePayload(adjLoader, stagedBp);
                            catShotParityById[s.id] = 0;
                            catDispatchCdById[s.id] = now + 220;
                            continue;
                        } catch (eHpl) {}
                    }
                }
            }
            payloadToFire = createPackedSupplySacPayload(col, s.comp, bestWant);
        }

        // Fallback if supplies couldn't be packed: still scoop & launch a nearby live ground unit!
        if (!payloadToFire && !preferUnitFirst) {
            if (tryScoopAndLoadUnit(s.build, snap, now, col.adrenal ? 180 : 240)) {
                catShotParityById[s.id] = 1;
                continue;
            }
        }

        if (payloadToFire) {
            try {
                if (typeof s.build.handlePayload === "function") {
                    s.build.handlePayload(s.build, payloadToFire);
                    if (typeof s.build.payVector !== "undefined" && s.build.payVector) {
                        s.build.payVector.set(0, 0);
                    }
                    if (typeof s.build.loaded === "boolean") s.build.loaded = true;
                    catPayloadSinceById[s.id] = now;
                    catLinkLockById[s.id] = now + 360;
                    catShotParityById[s.id] = 0;
                    catDispatchCdById[s.id] = now + (col.adrenal ? 220 : 300);
                }
            } catch (eFire) {}
        }
    }
}

function tryBuildTeamPayloadNetwork(col) {
    var refs = colonyMod.refs;
    if (!col || !col.autoExpand || col.hearts <= 0 || col.stage < 3) return false;
    if (!refs.payloadCatapultBlock) return false;

    var team = col.team;
    var allCats = [];
    for (var ci = 0; ci < col.components.length; ci++) {
        var cl = col.components[ci].payloadCatapults || [];
        for (var i = 0; i < cl.length; i++) {
            if (cl[i].build && !cl[i].build.dead) allCats.push(cl[i].build);
        }
    }

    var maxCats = Math.min(6, Math.max(2, 2 + Math.floor(col.hearts / 2)));
    var main = col.components[0];
    if (!main) return false;

    // 1. Rear Hub Bio-Payload Catapult at Stage 3+ Production/Spawner hub
    if (allCats.length < maxCats && (!main.payloadCatapults || main.payloadCatapults.length === 0)) {
        var anchor = (main.storageSacs.length > 0 ? main.storageSacs[0].build :
                     (main.hearts.length > 0 ? main.hearts[0] : null));
        if (anchor && anchor.tile) {
            var sp = findDriverSpotNear(anchor.tile.x, anchor.tile.y, team, allCats);
            if (sp && placeBuildingSafe(refs.payloadCatapultBlock, team, sp.x, sp.y)) {
                return true;
            }
        }
    }

    // 2. Frontline / Disconnected Satellite Receiver Bio-Payload Catapult
    if (allCats.length >= 1 && allCats.length < maxCats) {
        for (var sc = 1; sc < col.components.length; sc++) {
            var sat = col.components[sc];
            if (sat.payloadCatapults && sat.payloadCatapults.length > 0) continue;
            var satA = (sat.hearts.length > 0 ? sat.hearts[0] :
                       (sat.dropHusks && sat.dropHusks.length > 0 ? sat.dropHusks[0] : null));
            if (!satA || !satA.tile) continue;

            var okRange = false;
            for (var d = 0; d < allCats.length; d++) {
                var dist = Math.sqrt(((allCats[d].x - satA.x) * (allCats[d].x - satA.x)) + ((allCats[d].y - satA.y) * (allCats[d].y - satA.y)));
                if (dist >= MIN_LINK_DIST_PX && dist <= 544) { okRange = true; break; }
            }
            if (!okRange) continue;

            var satSp = findDriverSpotNear(satA.tile.x, satA.tile.y, team, allCats);
            if (satSp && placeBuildingSafe(refs.payloadCatapultBlock, team, satSp.x, satSp.y)) {
                return true;
            }
        }

        // Or forward frontline cluster inside main mega-colony (works even on 1-Heart hives!)
        var enemyCore = getEnemyCorePos(team);
        if (enemyCore && main.spawnerBuilds.length >= 1) {
            var bestF = null;
            var bestD = 999999;
            for (var sp2 = 0; sp2 < main.spawnerBuilds.length; sp2++) {
                var sb = main.spawnerBuilds[sp2].build;
                if (!sb || sb.dead || !sb.tile) continue;
                var minC = 999999;
                for (var c2 = 0; c2 < allCats.length; c2++) {
                    var dc = Math.sqrt(((allCats[c2].x - sb.x) * (allCats[c2].x - sb.x)) + ((allCats[c2].y - sb.y) * (allCats[c2].y - sb.y)));
                    if (dc < minC) minC = dc;
                }
                if (minC < 104 || minC > 544) continue;
                var dE = Math.sqrt(((enemyCore.x - sb.x) * (enemyCore.x - sb.x)) + ((enemyCore.y - sb.y) * (enemyCore.y - sb.y)));
                if (dE < bestD) { bestD = dE; bestF = sb; }
            }
            if (bestF) {
                var fSp = findDriverSpotNear(bestF.tile.x, bestF.tile.y, team, allCats);
                if (fSp && placeBuildingSafe(refs.payloadCatapultBlock, team, fSp.x, fSp.y)) {
                    return true;
                }
            }
        }
    }

    // 3. Companion 3x3 Bio-Payload Unloader right beside a Receiver Catapult (and rotate Receiver to face it!)
    if (refs.payloadUnloaderBlock && allCats.length >= 2) {
        for (var ci2 = 0; ci2 < col.components.length; ci2++) {
            var cObj = col.components[ci2];
            if (cObj.payloadUnloaders && cObj.payloadUnloaders.length >= 1) continue;
            var cList = cObj.payloadCatapults || [];
            for (var k = 0; k < cList.length; k++) {
                var rCat = cList[k].build;
                if (!rCat || rCat.dead || !rCat.tile || rCat.link !== -1) continue;
                var dirs3 = [[3, 0], [0, 3], [-3, 0], [0, -3]];
                for (var d3 = 0; d3 < 4; d3++) {
                    var ux = rCat.tile.x + dirs3[d3][0];
                    var uy = rCat.tile.y + dirs3[d3][1];
                    if (canPlace3x3Driver(ux, uy, team)) {
                        if (placeBuildingSafe(refs.payloadUnloaderBlock, team, ux, uy, d3)) {
                            // Rotate Receiver Catapult to eject directly into its new Bio-Payload Unloader!
                            try {
                                rCat.rotation = d3;
                                if (typeof rCat.onProximityUpdate === "function") rCat.onProximityUpdate();
                            } catch (eRotR) {}
                            return true;
                        }
                    }
                }
            }
        }
    }

    // 4. Companion 3x3 Bio-Payload Loader feeding INTO a Sender Catapult (direct or via 3x3 Bio-Payload Conveyor!)
    if (refs.payloadLoaderBlock && allCats.length >= 2) {
        for (var ci3 = 0; ci3 < col.components.length; ci3++) {
            var sObj = col.components[ci3];
            if (sObj.payloadLoaders && sObj.payloadLoaders.length >= 1) continue;
            var sList = sObj.payloadCatapults || [];
            for (var ks = 0; ks < sList.length; ks++) {
                var sCat = sList[ks].build;
                if (!sCat || sCat.dead || !sCat.tile || sCat.link === -1) continue;
                var dirs3L = [[3, 0], [0, 3], [-3, 0], [0, -3]];
                // Try direct 3-tile adjacent placement pointing INTO sCat: rot = (d3 + 2) & 3
                for (var d3L = 0; d3L < 4; d3L++) {
                    var lx = sCat.tile.x + dirs3L[d3L][0];
                    var ly = sCat.tile.y + dirs3L[d3L][1];
                    var faceIn = (d3L + 2) & 3;
                    if (canPlace3x3Driver(lx, ly, team)) {
                        if (placeBuildingSafe(refs.payloadLoaderBlock, team, lx, ly, faceIn)) {
                            return true;
                        }
                    }
                }
                // Optional 2-block chain: 3x3 Bio-Payload Conveyor + 3x3 Bio-Payload Loader if space permits
                if (refs.bioConveyorBlock) {
                    for (var d3C = 0; d3C < 4; d3C++) {
                        var cx1 = sCat.tile.x + dirs3L[d3C][0];
                        var cy1 = sCat.tile.y + dirs3L[d3C][1];
                        var lx2 = sCat.tile.x + dirs3L[d3C][0] * 2;
                        var ly2 = sCat.tile.y + dirs3L[d3C][1] * 2;
                        var faceIn2 = (d3C + 2) & 3;
                        if (canPlace3x3Driver(cx1, cy1, team) && canPlace3x3Driver(lx2, ly2, team)) {
                            if (placeBuildingSafe(refs.bioConveyorBlock, team, cx1, cy1, faceIn2)) {
                                placeBuildingSafe(refs.payloadLoaderBlock, team, lx2, ly2, faceIn2);
                                return true;
                            }
                        }
                    }
                }
            }
        }
    }

    return false;
}

var pruneAccum = 0;

function pruneStaleLogisticsCaches(snap) {
    var liveIds = {};
    var drvs = (snap && snap.allPayloadDrivers) ? snap.allPayloadDrivers : [];
    for (var i = 0; i < drvs.length; i++) {
        if (drvs[i] && !drvs[i].dead) liveIds[String(drvs[i].id)] = true;
    }
    var cats = (snap && snap.allPayloadCatapults) ? snap.allPayloadCatapults : [];
    for (var j = 0; j < cats.length; j++) {
        if (cats[j] && !cats[j].dead) liveIds[String(cats[j].id)] = true;
    }
    var now = Time.time;
    for (var k1 in roleById) {
        if (Object.prototype.hasOwnProperty.call(roleById, k1) && !liveIds[k1]) {
            delete roleById[k1];
        }
    }
    for (var k2 in reinforceCdById) {
        if (Object.prototype.hasOwnProperty.call(reinforceCdById, k2) && (!liveIds[k2] || reinforceCdById[k2] <= now)) {
            delete reinforceCdById[k2];
        }
    }
    for (var k3 in catDispatchCdById) {
        if (Object.prototype.hasOwnProperty.call(catDispatchCdById, k3) && (!liveIds[k3] || catDispatchCdById[k3] <= now)) {
            delete catDispatchCdById[k3];
        }
    }
    for (var k4 in driverLinkLockById) {
        if (Object.prototype.hasOwnProperty.call(driverLinkLockById, k4) && (!liveIds[k4] || driverLinkLockById[k4] <= now)) {
            delete driverLinkLockById[k4];
        }
    }
    for (var k5 in catLinkLockById) {
        if (Object.prototype.hasOwnProperty.call(catLinkLockById, k5) && (!liveIds[k5] || catLinkLockById[k5] <= now)) {
            delete catLinkLockById[k5];
        }
    }
    for (var k6 in catPayloadSinceById) {
        if (Object.prototype.hasOwnProperty.call(catPayloadSinceById, k6) && !liveIds[k6]) {
            delete catPayloadSinceById[k6];
        }
    }
    for (var k7 in catShotParityById) {
        if (Object.prototype.hasOwnProperty.call(catShotParityById, k7) && !liveIds[k7]) {
            delete catShotParityById[k7];
        }
    }
    for (var k8 in unitScoopCdById) {
        if (Object.prototype.hasOwnProperty.call(unitScoopCdById, k8) && unitScoopCdById[k8] <= now) {
            delete unitScoopCdById[k8];
        }
    }
}

function updateLogistics() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dt = Time.delta / 60.0;
    for (var tiFx = scoopTethers.length - 1; tiFx >= 0; tiFx--) {
        scoopTethers[tiFx].timer += dt;
        if (scoopTethers[tiFx].timer >= scoopTethers[tiFx].dur) {
            scoopTethers.splice(tiFx, 1);
        }
    }

    if (Vars.net && Vars.net.client()) return;
    if (!config.logisticsEnabled()) return;

    var snap = colonyMod.getSnapshot();
    if (!snap) return;

    if (!spritesAudited) initLogistics();

    siphonAccum += dt;
    payloadServiceAccum += dt;
    linkAccum += dt;
    buildAccum += dt;
    catapultAccum += dt;
    catBuildAccum += dt;
    pruneAccum += dt;

    if (pruneAccum >= 8.0) {
        pruneAccum = 0;
        pruneStaleLogisticsCaches(snap);
    }

    if (payloadServiceAccum >= 0.45) {
        payloadServiceAccum = 0;
        serviceAllCatapultsLive(snap);
    }

    if (snap.teamList.length === 0) return;

    var hasStage3 = false;
    for (var stIdx = 0; stIdx < snap.teamList.length; stIdx++) {
        if (snap.teamList[stIdx] && snap.teamList[stIdx].stage >= 3) {
            hasStage3 = true;
            break;
        }
    }
    var hasDrivers = !!(snap.allPayloadDrivers && snap.allPayloadDrivers.length > 0);
    var hasCats = !!(snap.allPayloadCatapults && snap.allPayloadCatapults.length > 0);

    if (siphonAccum >= 0.55) {
        siphonAccum = 0;
        rrCursor = (rrCursor + 1) % 97;
        updateBioLoaders(snap);
        updateBioUnloaders(snap);
    }

    if (!hasStage3 && !hasDrivers && !hasCats) return;

    if (linkAccum >= 3.2) {
        linkAccum = 0;
        for (var i = 0; i < snap.teamList.length; i++) {
            var col = snap.teamList[i];
            if (col && col.hearts > 0) updateTeamDrivers(col);
        }
    }

    var logiPaceDiv = campaignMod.getCampaignPaceDivisor();
    if (buildAccum >= 9.0 * logiPaceDiv) {
        buildAccum = 0;
        for (var j = 0; j < snap.teamList.length; j++) {
            var col2 = snap.teamList[j];
            if (col2 && col2.hearts > 0 && col2.stage >= 3 && col2.autoExpand) {
                tryBuildTeamLogistics(col2);
            }
        }
    }

    if (catapultAccum >= 3.2) {
        catapultAccum = 0;
        for (var c1 = 0; c1 < snap.teamList.length; c1++) {
            var colC = snap.teamList[c1];
            if (colC && colC.hearts > 0) updateTeamPayloadCatapults(colC, snap);
        }
    }

    if (catBuildAccum >= 14.0 * logiPaceDiv) {
        catBuildAccum = 0;
        for (var c2 = 0; c2 < snap.teamList.length; c2++) {
            var colC2 = snap.teamList[c2];
            if (colC2 && colC2.hearts > 0 && colC2.stage >= 3 && colC2.autoExpand) {
                tryBuildTeamPayloadNetwork(colC2);
            }
        }
    }
}

var cachedBoltCls = null;
var boltClsChecked = false;
var drawSnapCtx = null;
var drawPodRegCtx = null;
var drawCamMinX = 0;
var drawCamMaxX = 0;
var drawCamMinY = 0;
var drawCamMaxY = 0;
var cachedDrawBulletCons = null;

function ensureBoltClassCache() {
    if (boltClsChecked) return;
    boltClsChecked = true;
    try {
        if (typeof Packages !== "undefined" && Packages.mindustry && Packages.mindustry.entities &&
            Packages.mindustry.entities.bullet && Packages.mindustry.entities.bullet.MassDriverBolt) {
            cachedBoltCls = Packages.mindustry.entities.bullet.MassDriverBolt;
        }
    } catch (eBc) {
        cachedBoltCls = null;
    }
}

function getDrawBulletCons() {
    if (cachedDrawBulletCons) return cachedDrawBulletCons;
    cachedDrawBulletCons = cons(function(bul) {
        if (!bul || !bul.type || !bul.team) return;
        if (bul.x < drawCamMinX || bul.x > drawCamMaxX || bul.y < drawCamMinY || bul.y > drawCamMaxY) return;
        if (!drawSnapCtx || !drawSnapCtx.teams[bul.team.id]) return;

        // Fast zero-allocation Java instanceof check (no per-bullet getSimpleName() reflection!)
        if (cachedBoltCls) {
            if (!(bul.type instanceof cachedBoltCls)) return;
        } else {
            var bCls = "";
            try { bCls = String(bul.type.getClass().getSimpleName()); } catch (eCls) {}
            if (bCls !== "MassDriverBolt") return;
        }

        var ang = bul.rotation ? bul.rotation() : 0;
        var rad = (ang * Math.PI) / 180.0;
        var cosA = Math.cos(rad);
        var sinA = Math.sin(rad);

        Draw.color(Pal.neoplasm2);
        Draw.alpha(0.55);
        Lines.stroke(5.0);
        Lines.line(bul.x, bul.y, bul.x - cosA * 14, bul.y - sinA * 14);

        Draw.color(Pal.neoplasm1);
        Draw.alpha(0.80);
        Lines.stroke(2.4);
        Lines.line(bul.x, bul.y, bul.x - cosA * 9, bul.y - sinA * 9);

        if (drawPodRegCtx) {
            Draw.color();
            Draw.alpha(1.0);
            Draw.rect(drawPodRegCtx, bul.x, bul.y, 16, 16, ang - 90);
        }
    });
    return cachedDrawBulletCons;
}

function drawLogisticsEffects() {
    if (!Vars.state.isPlaying()) return;
    var snap = colonyMod.getSnapshot();
    var hasDrv = !!(snap && snap.allPayloadDrivers && snap.allPayloadDrivers.length > 0);
    var hasCat = !!(snap && snap.allPayloadCatapults && snap.allPayloadCatapults.length > 0);
    if (!hasDrv && !hasCat && scoopTethers.length === 0) return;

    try {
        var cam = Core.camera;
        if (!cam) return;
        var halfW = cam.width * 0.5 + 48;
        var halfH = cam.height * 0.5 + 48;
        drawCamMinX = cam.position.x - halfW;
        drawCamMaxX = cam.position.x + halfW;
        drawCamMinY = cam.position.y - halfH;
        drawCamMaxY = cam.position.y + halfH;
        drawSnapCtx = snap;
        drawPodRegCtx = getPayloadPodRegion();
        ensureBoltClassCache();

        // 1. Camera-culled, zero-proxy Bio-Payload Pod overlay on Neoplasm MassDriverBolts in flight!
        if (Groups && Groups.bullet) {
            Draw.z(Layer.bullet + 0.5);
            var bCons = getDrawBulletCons();
            if (typeof Groups.bullet.intersect === "function") {
                Groups.bullet.intersect(drawCamMinX, drawCamMinY, halfW * 2, halfH * 2, bCons);
            } else {
                Groups.bullet.each(bCons);
            }
        }

        // 1b. Living Bio-Tendril scoop animation whenever a Bio-Payload Catapult snatches a unit!
        if (scoopTethers.length > 0) {
            Draw.z(Layer.effect + 0.6);
            for (var siFx = 0; siFx < scoopTethers.length; siFx++) {
                var st = scoopTethers[siFx];
                var prog = Math.min(1.0, st.timer / Math.max(0.05, st.dur));
                var alpha = 1.0 - prog;
                var pullX = st.x2 + (st.x1 - st.x2) * prog;
                var pullY = st.y2 + (st.y1 - st.y2) * prog;

                Draw.color(Pal.neoplasm2);
                Draw.alpha(alpha * 0.65);
                Lines.stroke(4.2 * alpha + 0.8);
                Lines.line(st.x1, st.y1, pullX, pullY);

                Draw.color(Pal.heal);
                Draw.alpha(alpha * 0.90);
                Lines.stroke(1.8 * alpha + 0.5);
                Lines.line(st.x1, st.y1, pullX, pullY);
                Lines.circle(pullX, pullY, 10.0 * alpha + 2.5);
                Lines.circle(st.x1, st.y1, 14.0 + prog * 14.0);
            }
        }

        // 2. When Tactical Heatmap overlay is toggled ON, draw camera-culled violet supply arcs!
        if (config.heatmapEnabled()) {
            Draw.z(Layer.effect + 0.2);
            var drivers = snap.allPayloadDrivers;
            for (var i = 0; i < drivers.length; i++) {
                var d = drivers[i];
                if (!d || d.dead || typeof d.link !== "number" || d.link === -1) continue;
                var targetTile = Vars.world.tile(d.link);
                if (!targetTile || !targetTile.build || targetTile.build.dead) continue;
                var dst = targetTile.build;
                if (Math.max(d.x, dst.x) < drawCamMinX || Math.min(d.x, dst.x) > drawCamMaxX ||
                    Math.max(d.y, dst.y) < drawCamMinY || Math.min(d.y, dst.y) > drawCamMaxY) continue;
                Draw.color(Pal.neoplasm1);
                Draw.alpha(0.55);
                Lines.stroke(1.8);
                if (typeof Lines.dashLine === "function") Lines.dashLine(d.x, d.y, dst.x, dst.y, 12);
                else Lines.line(d.x, d.y, dst.x, dst.y);
                Draw.color(Pal.heal);
                Draw.alpha(0.85);
                Fill.circle(dst.x, dst.y, 4.5);
            }
            var cats = snap.allPayloadCatapults || [];
            for (var ci3 = 0; ci3 < cats.length; ci3++) {
                var cd = cats[ci3];
                if (!cd || cd.dead || typeof cd.link !== "number" || cd.link === -1) continue;
                var ctTile = Vars.world.tile(cd.link);
                if (!ctTile || !ctTile.build || ctTile.build.dead) continue;
                var cdst = ctTile.build;
                if (Math.max(cd.x, cdst.x) < drawCamMinX || Math.min(cd.x, cdst.x) > drawCamMaxX ||
                    Math.max(cd.y, cdst.y) < drawCamMinY || Math.min(cd.y, cdst.y) > drawCamMaxY) continue;
                Draw.color(Pal.heal);
                Draw.alpha(0.65);
                Lines.stroke(2.2);
                if (typeof Lines.dashLine === "function") Lines.dashLine(cd.x, cd.y, cdst.x, cdst.y, 14);
                else Lines.line(cd.x, cd.y, cdst.x, cdst.y);
                Fill.circle(cdst.x, cdst.y, 5.5);
            }
        }

        Lines.stroke(1);
        Draw.reset();
    } catch (e) {}
}

function resetWorld() {
    buildAccum = 0;
    linkAccum = 0;
    siphonAccum = 0;
    payloadServiceAccum = 0;
    catapultAccum = 0;
    catBuildAccum = 0;
    autoLinkById = {};
    driverLinkLockById = {};
    catAutoLinkById = {};
    catLinkLockById = {};
    catDispatchCdById = {};
    catPayloadSinceById = {};
    catShotParityById = {};
    unitScoopCdById = {};
    scoopTethers = [];
    roleById = {};
    reinforceCdById = {};
    pruneAccum = 0;
    rrCursor = 0;
}

module.exports = {
    initLogistics: initLogistics,
    updateLogistics: updateLogistics,
    drawLogisticsEffects: drawLogisticsEffects,
    resetWorld: resetWorld
};
