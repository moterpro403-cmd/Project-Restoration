// Neoplasm: Living Infection + Apex - Bio-Factory Organ Controller (v1.6.1)
// 1. Adrenal Fermenter (3x3 CausticCrafter, from: oxide):
//    Consumes 1 Oxide every ~3.5s (faster during Adrenal Surge) to charge the colony's
//    Adrenal Surge meter and accelerate incubation on up to 6 nearby spawner pods (14-tile radius).
// 2. Tungsten Calcifier Serpulo Fallback:
//    CausticCrafter.matchesInput accepts coal/titanium for Tier 1, while findStoredInput checks graphite.
//    Converts stored coal/titanium -> tungsten cleanly on Serpulo maps so calcifiers never jam.

var colonyMod = require("na-colony");

var fermentAccumById = {};
var calcifyAccumById = {};
var oreMetabAccumById = {};
var drillAssistAccumById = {};
var liquidAccumById = {};
var spitterSynthAccum = 0;
var fermentRings = [];
var tickAccum = 0;

function initFactories() {
    colonyMod.ensureRefs();
    var refs = colonyMod.refs;
    var hatchFx = colonyMod.getHatchEffect();
    var adrFx = colonyMod.getAdrenalEffect();

    var craftBlocks = [refs.carbonDigestorBlock, refs.tungstenCalcifierBlock, refs.hyperOxideBlock, refs.arkyicDigestorBlock];
    for (var i = 0; i < craftBlocks.length; i++) {
        if (craftBlocks[i] && hatchFx) {
            try { craftBlocks[i].craftEffect = hatchFx; } catch (eFx) {}
        }
    }
    var dLaunch = refs.dropLauncherBlock;
    if (dLaunch) {
        try {
            if (dLaunch.to != null) dLaunch.to = null;
            if (adrFx) dLaunch.craftEffect = adrFx;
        } catch (eDl) {}
    }
    var ferm = refs.adrenalFermenterBlock;
    if (ferm) {
        try {
            if (ferm.to != null) ferm.to = null;
            if (adrFx) ferm.craftEffect = adrFx;
        } catch (e) {}
    }
    var magma = refs.magmaSpitterBlock;
    if (magma && magma.drawer && typeof Core !== "undefined" && Core.atlas) {
        try {
            if (!magma.drawer.base || !magma.drawer.base.found || !magma.drawer.base.found()) {
                var mb = Core.atlas.find("restored-mind-neoplasm-magma-spitter-base");
                if (mb && mb.found && mb.found()) magma.drawer.base = mb;
            }
        } catch (eMg) {}
    }
}

function isOrganSlowedOrBurned(b) {
    try {
        if (typeof b.elementalSlowTimer === "number" && b.elementalSlowTimer > 0) return true;
    } catch (e) {
        // Ignore
    }
    return false;
}

function chargeTeamAdrenal(team, amount) {
    colonyMod.chargeAdrenal(team, amount);
}

function boostNearbySpawners(fermBuild, comp) {
    if (!fermBuild || !comp || !comp.spawnerBuilds) return 0;
    var rangePx = 14 * Vars.tilesize;
    var range2 = rangePx * rangePx;
    var boosted = 0;

    for (var i = 0; i < comp.spawnerBuilds.length && boosted < 6; i++) {
        var sb = comp.spawnerBuilds[i].build;
        if (!sb || sb.dead || !sb.block) continue;

        var dx = sb.x - fermBuild.x;
        var dy = sb.y - fermBuild.y;
        if (dx * dx + dy * dy > range2) continue;

        try {
            var sTime = sb.block.spawnTime || 360;
            // Only boost active incubating spawners that have progress > 0 or efficiency > 0
            if ((sb.efficiency > 0 || sb.progress > 1) && sb.progress < sTime) {
                var bn = String(sb.block.name || "");
                var maxBoost = (bn.indexOf("mite-pod") >= 0 || bn.indexOf("viper-pod") >= 0 ||
                    bn.indexOf("matriarch-pod") >= 0 || bn.indexOf("leviathan-pod") >= 0 ||
                    bn.indexOf("infector-pod") >= 0 || bn.indexOf("ram-pod") >= 0 ||
                    bn.indexOf("wasp-pod") >= 0 || bn.indexOf("colossus-pod") >= 0)
                    ? (sTime * 0.92) : sTime;
                if (sb.progress < maxBoost) {
                    sb.progress = Math.min(maxBoost, sb.progress + 58);
                    boosted++;
                }
            }
        } catch (e) {
            // Ignore
        }
    }
    return boosted;
}

function updateAdrenalFermenters(snap, dtSec) {
    var refs = colonyMod.refs;
    var oxide = refs.oxideItem;
    if (!oxide) return;

    var seenIds = {};

    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        var cycleSec = col.adrenal ? 2.4 : 3.5;

        for (var ci = 0; ci < col.components.length; ci++) {
            var comp = col.components[ci];
            var ferms = comp.adrenalFermenters;
            if (!ferms || ferms.length === 0) continue;

            for (var fi = 0; fi < ferms.length; fi++) {
                var fb = ferms[fi].build;
                if (!fb || fb.dead || !fb.items) continue;

                var fid = String(fb.id);
                seenIds[fid] = true;

                var fuelItem = null;
                var isHighEnergy = false;
                if (refs.blastItem && fb.items.get(refs.blastItem) > 0) { fuelItem = refs.blastItem; isHighEnergy = true; }
                else if (refs.pyratiteItem && fb.items.get(refs.pyratiteItem) > 0) { fuelItem = refs.pyratiteItem; isHighEnergy = true; }
                else if (refs.dormantCystItem && fb.items.get(refs.dormantCystItem) > 0) { fuelItem = refs.dormantCystItem; isHighEnergy = true; }
                else if (oxide && fb.items.get(oxide) > 0) { fuelItem = oxide; }
                if (!fuelItem) continue;

                var slowMult = isOrganSlowedOrBurned(fb) ? 0.45 : 1.0;
                fermentAccumById[fid] = (fermentAccumById[fid] || 0) + dtSec * slowMult;

                if (fermentAccumById[fid] >= cycleSec) {
                    fermentAccumById[fid] = 0;
                    fb.items.remove(fuelItem, 1);

                    // Pulse native CausticCrafter animation
                    try {
                        fb.craftPulse = 1.0;
                    } catch (eP) {}

                    // Charge colony Adrenal Surge meter & boost nearby spawner incubation (1.6x with pyratite/blast/cyst!)
                    chargeTeamAdrenal(col.team, isHighEnergy ? 0.135 : 0.085);
                    boostNearbySpawners(fb, comp);
                    if (isHighEnergy) boostNearbySpawners(fb, comp);

                    try {
                        var adrEff = colonyMod.getAdrenalEffect();
                        if (adrEff) adrEff.at(fb.x, fb.y, Pal.neoplasm1);
                    } catch (eFx) {}

                    if (fermentRings.length < 16) {
                        fermentRings.push({
                            x: fb.x,
                            y: fb.y,
                            radius: 10,
                            maxRadius: 112,
                            alpha: 0.85
                        });
                    }
                }
            }
        }
    }

    // Prune timers for destroyed fermenters
    for (var k in fermentAccumById) {
        if (!Object.prototype.hasOwnProperty.call(fermentAccumById, k)) continue;
        if (!seenIds[k]) delete fermentAccumById[k];
    }
}

function updateCalcifierSerpuloFallback(snap, dtSec) {
    var refs = colonyMod.refs;
    var tungsten = refs.tungstenItem;
    var coal = refs.coalItem;
    var titanium = refs.titaniumItem;
    if (!tungsten || (!coal && !titanium)) return;

    var seenIds = {};

    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        var cycleSec = col.adrenal ? 2.8 : 4.2;

        for (var ci = 0; ci < col.components.length; ci++) {
            var calcs = col.components[ci].tungstenCalcifiers;
            if (!calcs || calcs.length === 0) continue;

            for (var i = 0; i < calcs.length; i++) {
                var cb = calcs[i].build;
                if (!cb || cb.dead || !cb.items) continue;

                var cid = String(cb.id);
                seenIds[cid] = true;

                // Only intervene if storing Serpulo Tier-1 ore (coal or titanium) and output has room
                var srcItem = null;
                if (titanium && cb.items.get(titanium) > 0) srcItem = titanium;
                else if (coal && cb.items.get(coal) > 0) srcItem = coal;
                if (!srcItem) continue;

                var cap = (cb.block && cb.block.itemCapacity) ? cb.block.itemCapacity : 12;
                if (cb.items.get(tungsten) >= cap) continue;

                var slowMult = isOrganSlowedOrBurned(cb) ? 0.45 : 1.0;
                calcifyAccumById[cid] = (calcifyAccumById[cid] || 0) + dtSec * slowMult;

                if (calcifyAccumById[cid] >= cycleSec) {
                    calcifyAccumById[cid] = 0;
                    cb.items.remove(srcItem, 1);
                    cb.items.add(tungsten, 1);
                    try {
                        cb.craftPulse = 1.0;
                    } catch (eP) {}
                }
            }
        }
    }

    for (var k in calcifyAccumById) {
        if (!Object.prototype.hasOwnProperty.call(calcifyAccumById, k)) continue;
        if (!seenIds[k]) delete calcifyAccumById[k];
    }
}

function healNearbyOrgans(originBuild, list, amount, maxCount, rangePx) {
    if (!originBuild || !list || list.length === 0) return 0;
    var r2 = rangePx * rangePx;
    var healed = 0;
    for (var i = 0; i < list.length && healed < maxCount; i++) {
        var b = list[i];
        if (!b || b.dead || b.health >= b.maxHealth) continue;
        var dx = b.x - originBuild.x;
        var dy = b.y - originBuild.y;
        if (dx * dx + dy * dy <= r2) {
            b.heal(amount);
            healed++;
        }
    }
    return healed;
}

function detectDrillTargetItem(drillBuild) {
    if (!drillBuild || !drillBuild.tile || !Vars.world) return null;
    var cx = drillBuild.tile.x;
    var cy = drillBuild.tile.y;
    var bestItem = null;
    var bestTier = -1;
    try {
        for (var dx = 0; dx <= 1; dx++) {
            for (var dy = 0; dy <= 1; dy++) {
                var t = Vars.world.tile(cx + dx, cy + dy);
                if (!t) continue;
                var d = t.drop();
                if (d) {
                    var dt = colonyMod.getItemTier(d);
                    if (dt > bestTier) { bestTier = dt; bestItem = d; }
                }
            }
        }
        if (bestItem) return bestItem;
        var perim = [
            [cx, cy - 1], [cx + 1, cy - 1], [cx, cy + 2], [cx + 1, cy + 2],
            [cx - 1, cy], [cx - 1, cy + 1], [cx + 2, cy], [cx + 2, cy + 1]
        ];
        for (var i = 0; i < perim.length; i++) {
            var wt = Vars.world.tile(perim[i][0], perim[i][1]);
            if (!wt || !wt.solid()) continue;
            var wd = wt.wallDrop();
            if (wd) {
                var wdt = colonyMod.getItemTier(wd);
                if (wdt > bestTier) { bestTier = wdt; bestItem = wd; }
            }
        }
    } catch (e) {}
    return bestItem;
}

// Ensures CausticDrills sitting on sand, scrap, or wall ores that Java's drill skipped still harvest cleanly!
function updateUniversalDrillHarvest(snap, dtSec) {
    var refs = colonyMod.refs;
    var seenIds = {};
    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        var cycleSec = col.adrenal ? 1.6 : 2.2;
        for (var ci = 0; ci < col.components.length; ci++) {
            var drills = col.components[ci].drills;
            if (!drills || drills.length === 0) continue;
            for (var di = 0; di < drills.length; di++) {
                var db = drills[di].build;
                if (!db || db.dead || !db.items) continue;
                var cap = (db.block && db.block.itemCapacity) ? db.block.itemCapacity : 10;
                if (db.items.total() >= cap) continue;

                // Only assist drills whose dominantItem is null OR sand/scrap (not handled natively by Java CausticDrill)
                var dom = null;
                try { dom = db.dominantItem; } catch (eD) {}
                var needAssist = (!dom || dom === refs.sandItem || dom === refs.scrapItem);
                if (!needAssist) continue;

                var targetIt = dom || detectDrillTargetItem(db);
                if (!targetIt) continue;

                var did = String(db.id);
                seenIds[did] = true;
                var slowMult = isOrganSlowedOrBurned(db) ? 0.45 : 1.0;
                drillAssistAccumById[did] = (drillAssistAccumById[did] || 0) + dtSec * slowMult;
                if (drillAssistAccumById[did] >= cycleSec) {
                    drillAssistAccumById[did] = 0;
                    db.items.add(targetIt, 1);
                    try {
                        if (!db.dominantItem) db.dominantItem = targetIt;
                    } catch (eSetD) {}
                }
            }
        }
    }
    for (var k in drillAssistAccumById) {
        if (!Object.prototype.hasOwnProperty.call(drillAssistAccumById, k)) continue;
        if (!seenIds[k]) delete drillAssistAccumById[k];
    }
}

// Universal Ore & Resource Metabolism: gives EVERY ore/item in Mindustry a real, active biological purpose!
function updateUniversalOreMetabolism(snap, dtSec) {
    var refs = colonyMod.refs;
    var oxide = refs.oxideItem;
    var graphite = refs.graphiteItem;
    var tungsten = refs.tungstenItem;
    var seenIds = {};

    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        var baseCycle = col.adrenal ? 2.4 : 3.5;

        for (var ci = 0; ci < col.components.length; ci++) {
            var comp = col.components[ci];

            // 1. Oxide Vats, Hyper-Oxides, Arkyic Digestors: process sand, scrap, metaglass -> oxide;
            //    and exotic Tier 3 alloys (carbide, surge-alloy, phase-fabric) -> oxide + tungsten!
            var oxList = (comp.oxideVats || []).concat(comp.arkyicDigestors || []);
            for (var vi = 0; vi < oxList.length; vi++) {
                var vb = oxList[vi].build;
                if (!vb || vb.dead || !vb.items || !oxide) continue;
                var vid = "ox_" + String(vb.id);
                seenIds[vid] = true;
                var vcap = (vb.block && vb.block.itemCapacity) ? vb.block.itemCapacity : 12;

                var extIn = null;
                var isExotic = false;
                if (refs.sandItem && vb.items.get(refs.sandItem) > 0) extIn = refs.sandItem;
                else if (refs.scrapItem && vb.items.get(refs.scrapItem) > 0) extIn = refs.scrapItem;
                else if (refs.metaglassItem && vb.items.get(refs.metaglassItem) > 0) extIn = refs.metaglassItem;
                else if (refs.carbideItem && vb.items.get(refs.carbideItem) > 0) { extIn = refs.carbideItem; isExotic = true; }
                else if (refs.surgeItem && vb.items.get(refs.surgeItem) > 0) { extIn = refs.surgeItem; isExotic = true; }
                else if (refs.phaseItem && vb.items.get(refs.phaseItem) > 0) { extIn = refs.phaseItem; isExotic = true; }
                if (!extIn) continue;
                if (vb.items.get(oxide) >= vcap && (!isExotic || !tungsten || vb.items.get(tungsten) >= vcap)) continue;

                var vSlow = isOrganSlowedOrBurned(vb) ? 0.45 : 1.0;
                oreMetabAccumById[vid] = (oreMetabAccumById[vid] || 0) + dtSec * vSlow;
                if (oreMetabAccumById[vid] >= baseCycle) {
                    oreMetabAccumById[vid] = 0;
                    vb.items.remove(extIn, 1);
                    if (vb.items.get(oxide) < vcap) vb.items.add(oxide, 1);
                    if (isExotic && tungsten && vb.items.get(tungsten) < vcap) {
                        vb.items.add(tungsten, 1);
                        chargeTeamAdrenal(col.team, 0.04);
                    }
                    try { vb.craftPulse = 1.0; } catch (eP1) {}
                }
            }

            // 2. Carbon Digestors: process sand (vitrifies + Silica Carapace Hardening!), scrap, metaglass -> graphite!
            var cdList = comp.carbonDigestors || [];
            for (var cdi = 0; cdi < cdList.length; cdi++) {
                var cdb = cdList[cdi].build;
                if (!cdb || cdb.dead || !cdb.items || !graphite) continue;
                var cid = "cd_" + String(cdb.id);
                seenIds[cid] = true;
                var ccap = (cdb.block && cdb.block.itemCapacity) ? cdb.block.itemCapacity : 10;
                if (cdb.items.get(graphite) >= ccap) continue;

                var cIn = null;
                var isSand = false;
                if (refs.sandItem && cdb.items.get(refs.sandItem) > 0) { cIn = refs.sandItem; isSand = true; }
                else if (refs.scrapItem && cdb.items.get(refs.scrapItem) > 0) cIn = refs.scrapItem;
                else if (refs.metaglassItem && cdb.items.get(refs.metaglassItem) > 0) cIn = refs.metaglassItem;
                if (!cIn) continue;

                var cSlow = isOrganSlowedOrBurned(cdb) ? 0.45 : 1.0;
                oreMetabAccumById[cid] = (oreMetabAccumById[cid] || 0) + dtSec * cSlow;
                if (oreMetabAccumById[cid] >= baseCycle) {
                    oreMetabAccumById[cid] = 0;
                    cdb.items.remove(cIn, 1);
                    cdb.items.add(graphite, 1);
                    if (isSand) {
                        // Silica Hardening: heals nearby Carapace walls, Bastions & Gates!
                        var wallList = (comp.carapaces || []).concat(comp.chitinBastions || []).concat(comp.carapaceGates || []);
                        healNearbyOrgans(cdb, wallList, 45, 3, 128);
                    }
                    try { cdb.craftPulse = 1.0; } catch (eP2) {}
                }
            }

            // 3. Tungsten Calcifiers: process scrap, silicon, plastanium, spore-pod -> tungsten (in addition to coal/titanium)!
            var tcList = comp.tungstenCalcifiers || [];
            for (var tci = 0; tci < tcList.length; tci++) {
                var tcb = tcList[tci].build;
                if (!tcb || tcb.dead || !tcb.items || !tungsten) continue;
                var tcid = "tc_" + String(tcb.id);
                seenIds[tcid] = true;
                var tcap = (tcb.block && tcb.block.itemCapacity) ? tcb.block.itemCapacity : 12;
                if (tcb.items.get(tungsten) >= tcap) continue;

                var tIn = null;
                var isSpore = false;
                var isFastTit = false;
                if (refs.sporePodItem && tcb.items.get(refs.sporePodItem) > 0) { tIn = refs.sporePodItem; isSpore = true; }
                else if (refs.siliconItem && tcb.items.get(refs.siliconItem) > 0) tIn = refs.siliconItem;
                else if (refs.plastaniumItem && tcb.items.get(refs.plastaniumItem) > 0) tIn = refs.plastaniumItem;
                else if (refs.scrapItem && tcb.items.get(refs.scrapItem) > 0) tIn = refs.scrapItem;
                else if (refs.titaniumItem && tcb.items.get(refs.titaniumItem) > 0) { tIn = refs.titaniumItem; isFastTit = true; }
                if (!tIn) continue;

                var tSlow = isOrganSlowedOrBurned(tcb) ? 0.45 : (isFastTit ? 1.5 : 1.0);
                oreMetabAccumById[tcid] = (oreMetabAccumById[tcid] || 0) + dtSec * tSlow;
                if (oreMetabAccumById[tcid] >= baseCycle + 0.5) {
                    oreMetabAccumById[tcid] = 0;
                    tcb.items.remove(tIn, 1);
                    tcb.items.add(tungsten, 1);
                    if (isSpore) {
                        chargeTeamAdrenal(col.team, 0.055);
                        boostNearbySpawners(tcb, comp);
                    } else if (isFastTit) {
                        healNearbyOrgans(tcb, comp.hearts || [], 55, 2, 140);
                    }
                    try { tcb.craftPulse = 1.0; } catch (eP3) {}
                }
            }

            // 4. Radioactive Mutagenic Overdrive: surplus thorium / fissile-matter in Storage Sacs, Hyper-Oxides, or Fermenters!
            var radHolders = (comp.storageSacs || []).concat(comp.hyperOxides || []).concat(comp.adrenalFermenters || []);
            for (var ri = 0; ri < radHolders.length; ri++) {
                var rb = radHolders[ri].build;
                if (!rb || rb.dead || !rb.items) continue;
                var radItem = null;
                var minKeep = (rb.block === refs.storageSacBlock) ? 6 : 1;
                if (refs.fissileItem && rb.items.get(refs.fissileItem) > minKeep) radItem = refs.fissileItem;
                else if (refs.thoriumItem && rb.items.get(refs.thoriumItem) > minKeep) radItem = refs.thoriumItem;
                if (!radItem) continue;

                var rid = "rad_" + String(rb.id);
                seenIds[rid] = true;
                oreMetabAccumById[rid] = (oreMetabAccumById[rid] || 0) + dtSec;
                if (oreMetabAccumById[rid] >= 5.0) {
                    oreMetabAccumById[rid] = 0;
                    rb.items.remove(radItem, 1);
                    chargeTeamAdrenal(col.team, 0.14);
                    boostNearbySpawners(rb, comp);
                    boostNearbySpawners(rb, comp);
                    if (oxide && rb.block && rb.items.get(oxide) < (rb.block.itemCapacity || 18)) {
                        rb.items.add(oxide, 1);
                    }
                    if (fermentRings.length < 16) {
                        fermentRings.push({ x: rb.x, y: rb.y, radius: 10, maxRadius: 118, alpha: 0.88, colorKind: "arky" });
                    }
                }
            }
        }
    }

    for (var k in oreMetabAccumById) {
        if (!Object.prototype.hasOwnProperty.call(oreMetabAccumById, k)) continue;
        if (!seenIds[k]) delete oreMetabAccumById[k];
    }
}

// Vascular Neoplasm Liquid Feed for Magma-Bile Spitters on dry maps (fixes starved liquid turrets!)
function updateDryMapSpitterFeed(snap, dtSec) {
    var refs = colonyMod.refs;
    var neoLiq = refs.neoplasmLiquid;
    if (!neoLiq) return;

    spitterSynthAccum += dtSec;
    if (spitterSynthAccum < 2.2) return;
    spitterSynthAccum = 0;

    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        if (!col || col.hearts <= 0) continue;
        for (var ci = 0; ci < col.components.length; ci++) {
            var comp = col.components[ci];
            var spitters = comp.magmaSpitters;
            if (!spitters || spitters.length === 0) continue;
            var hasOrganPulse = (comp.hearts && comp.hearts.length > 0) ||
                (comp.oxideVats && comp.oxideVats.length > 0) ||
                (comp.arkyicDigestors && comp.arkyicDigestors.length > 0);
            if (!hasOrganPulse) continue;

            for (var si = 0; si < spitters.length; si++) {
                var sb = spitters[si].build;
                if (!sb || sb.dead || !sb.liquids) continue;
                var curAmt = sb.liquids.currentAmount();
                var curLiq = sb.liquids.current();
                if (curAmt >= 2.0 && curLiq !== neoLiq) continue;
                var cap = (sb.block && sb.block.liquidCapacity) ? sb.block.liquidCapacity : 60;
                if (curAmt < cap * 0.65) {
                    sb.liquids.add(neoLiq, Math.min(14.0, cap - curAmt));
                }
            }
        }
    }
}

function feedSpittersFromPump(pumpBuild, liq, maxFeed, spitters) {
    if (!pumpBuild || !pumpBuild.liquids || !liq || !spitters || spitters.length === 0) return 0;
    var avail = pumpBuild.liquids.get(liq);
    if (avail < 3.0) return 0;
    var transferred = 0;

    for (var i = 0; i < spitters.length && avail >= 3.0 && transferred < maxFeed; i++) {
        var sb = spitters[i].build;
        if (!sb || sb.dead || !sb.liquids) continue;
        var cap = (sb.block && sb.block.liquidCapacity) ? sb.block.liquidCapacity : 60;
        var curLiq = sb.liquids.current();
        var curAmt = sb.liquids.currentAmount();
        if (curAmt > 0.5 && curLiq !== liq) continue;
        if (curAmt >= cap - 4.0) continue;

        var take = Math.min(avail, Math.min(cap - curAmt, maxFeed - transferred));
        if (take > 0.5) {
            pumpBuild.liquids.remove(liq, take);
            sb.liquids.add(liq, take);
            avail -= take;
            transferred += take;
        }
    }
    return transferred;
}

function updateLiquidSiphonNetwork(snap, dtSec) {
    var refs = colonyMod.refs;
    var arky = refs.arkyciteLiquid;
    var slag = refs.slagLiquid;
    var water = refs.waterLiquid;
    var oil = refs.oilLiquid;
    var oxide = refs.oxideItem;
    var graphite = refs.graphiteItem;
    var tungsten = refs.tungstenItem;

    var seenIds = {};

    for (var ti = 0; ti < snap.teamList.length; ti++) {
        var col = snap.teamList[ti];
        for (var ci = 0; ci < col.components.length; ci++) {
            var comp = col.components[ci];
            var pumps = comp.bioPumps;
            if (!pumps || pumps.length === 0) continue;

            for (var pi = 0; pi < pumps.length; pi++) {
                var pb = pumps[pi].build;
                if (!pb || pb.dead || !pb.liquids) continue;
                var pid = String(pb.id);
                seenIds[pid] = true;
                try {
                    if (pb.liquids.currentAmount() < 0.05 && typeof pb.onProximityUpdate === "function") {
                        pb.onProximityUpdate();
                    }
                } catch (eKick) {}

                // 1. Direct vascular liquid delivery to connected Magma-Bile Spitters (Slag preferred, then Arkycite/Oil)
                if (comp.magmaSpitters && comp.magmaSpitters.length > 0) {
                    if (slag && pb.liquids.get(slag) >= 3.0) {
                        feedSpittersFromPump(pb, slag, 14.0, comp.magmaSpitters);
                    } else if (arky && pb.liquids.get(arky) >= 3.0) {
                        feedSpittersFromPump(pb, arky, 14.0, comp.magmaSpitters);
                    } else if (oil && pb.liquids.get(oil) >= 3.0) {
                        feedSpittersFromPump(pb, oil, 14.0, comp.magmaSpitters);
                    }
                }

                // 2. Bio-synthesis cycles (every ~3.2s per Bio-Pump)
                liquidAccumById[pid] = (liquidAccumById[pid] || 0) + dtSec;
                var cycleSec = col.adrenal ? 2.4 : 3.2;
                if (liquidAccumById[pid] < cycleSec) continue;
                liquidAccumById[pid] = 0;

                // [A] ARKYCITE -> Feeds Arkyic Bio-Digestors (Oxide + Graphite + Adrenal) or base Vats
                if (arky && pb.liquids.get(arky) >= 5.0) {
                    var digestors = comp.arkyicDigestors;
                    var processedArky = false;

                    if (digestors && digestors.length > 0) {
                        for (var di = 0; di < digestors.length; di++) {
                            var db = digestors[di].build;
                            if (!db || db.dead || !db.items) continue;
                            var dcap = (db.block && db.block.itemCapacity) ? db.block.itemCapacity : 14;
                            var oxSpace = oxide && (db.items.get(oxide) < dcap);
                            var grSpace = graphite && (db.items.get(graphite) < dcap);
                            if (!oxSpace && !grSpace) continue;

                            pb.liquids.remove(arky, 5.0);
                            if (oxSpace) db.items.add(oxide, 1);
                            if (grSpace) db.items.add(graphite, 1);
                            try { db.craftPulse = 1.0; } catch (eP1) {}
                            chargeTeamAdrenal(col.team, 0.055);
                            processedArky = true;

                            if (fermentRings.length < 16) {
                                fermentRings.push({
                                    x: db.x,
                                    y: db.y,
                                    radius: 8,
                                    maxRadius: 88,
                                    alpha: 0.78,
                                    colorKind: "arky"
                                });
                            }
                            break;
                        }
                    }

                    // Fallback: even before an Arkyic Digestor grows, pumped Arkycite feeds Oxide Vats / Carbon Digestors!
                    if (!processedArky && comp.oxideVats && comp.oxideVats.length > 0 && oxide) {
                        for (var ov = 0; ov < comp.oxideVats.length; ov++) {
                            var vb = comp.oxideVats[ov].build;
                            if (!vb || vb.dead || !vb.items) continue;
                            var vcap = (vb.block && vb.block.itemCapacity) ? vb.block.itemCapacity : 10;
                            if (vb.items.get(oxide) < vcap) {
                                pb.liquids.remove(arky, 5.0);
                                vb.items.add(oxide, 1);
                                try { vb.craftPulse = 1.0; } catch (eP2) {}
                                chargeTeamAdrenal(col.team, 0.025);
                                processedArky = true;
                                break;
                            }
                        }
                    }
                    if (!processedArky && comp.carbonDigestors && comp.carbonDigestors.length > 0 && graphite) {
                        for (var cd = 0; cd < comp.carbonDigestors.length; cd++) {
                            var cb = comp.carbonDigestors[cd].build;
                            if (!cb || cb.dead || !cb.items) continue;
                            var ccap = (cb.block && cb.block.itemCapacity) ? cb.block.itemCapacity : 10;
                            if (cb.items.get(graphite) < ccap) {
                                pb.liquids.remove(arky, 5.0);
                                cb.items.add(graphite, 1);
                                try { cb.craftPulse = 1.0; } catch (eP3) {}
                                processedArky = true;
                                break;
                            }
                        }
                    }
                }

                // [B] SLAG -> Smelts Tungsten in Tungsten Calcifiers (or directly into Storage Sacs on molten maps!)
                if (slag && pb.liquids.get(slag) >= 5.0 && tungsten) {
                    var smelted = false;
                    var calcs = comp.tungstenCalcifiers;
                    if (calcs && calcs.length > 0) {
                        for (var tc = 0; tc < calcs.length; tc++) {
                            var tcb = calcs[tc].build;
                            if (!tcb || tcb.dead || !tcb.items) continue;
                            var tcap = (tcb.block && tcb.block.itemCapacity) ? tcb.block.itemCapacity : 12;
                            if (tcb.items.get(tungsten) < tcap) {
                                pb.liquids.remove(slag, 5.0);
                                tcb.items.add(tungsten, 1);
                                try { tcb.craftPulse = 1.0; } catch (eP4) {}
                                smelted = true;
                                if (fermentRings.length < 16) {
                                    fermentRings.push({
                                        x: tcb.x,
                                        y: tcb.y,
                                        radius: 8,
                                        maxRadius: 72,
                                        alpha: 0.72,
                                        colorKind: "slag"
                                    });
                                }
                                break;
                            }
                        }
                    }
                    if (!smelted && comp.storageSacs && comp.storageSacs.length > 0) {
                        for (var ss = 0; ss < comp.storageSacs.length; ss++) {
                            var sac = comp.storageSacs[ss].build;
                            if (!sac || sac.dead || !sac.items) continue;
                            var scap = (sac.block && sac.block.itemCapacity) ? sac.block.itemCapacity : 40;
                            if (sac.items.get(tungsten) < scap) {
                                pb.liquids.remove(slag, 6.0);
                                sac.items.add(tungsten, 1);
                                smelted = true;
                                break;
                            }
                        }
                    }
                }

                // [C] WATER -> Vascular hydration heals damaged organs & charges Adrenal Surge!
                if (water && pb.liquids.get(water) >= 6.0) {
                    pb.liquids.remove(water, 6.0);
                    chargeTeamAdrenal(col.team, 0.02);
                    var healed = 0;
                    for (var hi = 0; hi < comp.hearts.length && healed < 3; hi++) {
                        var hb = comp.hearts[hi];
                        if (hb && !hb.dead && hb.health < hb.maxHealth) {
                            hb.heal(45);
                            healed++;
                        }
                    }
                    for (var ci2 = 0; ci2 < comp.carapaces.length && healed < 5; ci2++) {
                        var cp = comp.carapaces[ci2];
                        if (cp && !cp.dead && cp.health < cp.maxHealth) {
                            cp.heal(60);
                            healed++;
                        }
                    }
                }
            }
        }
    }

    for (var k in liquidAccumById) {
        if (!Object.prototype.hasOwnProperty.call(liquidAccumById, k)) continue;
        if (!seenIds[k]) delete liquidAccumById[k];
    }
}

function updateFactories() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;

    var dtSec = Time.delta / 60.0;

    // Update visual rings on both client and host
    for (var i = fermentRings.length - 1; i >= 0; i--) {
        var r = fermentRings[i];
        r.radius += dtSec * 140;
        r.alpha = Math.max(0, 1.0 - (r.radius / r.maxRadius));
        if (r.radius >= r.maxRadius) fermentRings.splice(i, 1);
    }

    if ((Vars.net && Vars.net.client())) return;

    tickAccum += dtSec;
    if (tickAccum < 0.45) return;
    var stepDt = tickAccum;
    tickAccum = 0;

    var snap = colonyMod.getSnapshot();
    if (!snap || snap.teamList.length === 0) return;

    updateUniversalDrillHarvest(snap, stepDt);
    updateAdrenalFermenters(snap, stepDt);
    updateCalcifierSerpuloFallback(snap, stepDt);
    updateUniversalOreMetabolism(snap, stepDt);
    updateLiquidSiphonNetwork(snap, stepDt);
    updateDryMapSpitterFeed(snap, stepDt);
}

function drawFactoryEffects() {
    if (!Vars.state.isPlaying() || fermentRings.length === 0) return;
    try {
        var cam = Core.camera;
        if (!cam) return;
        var camX = cam.position.x;
        var camY = cam.position.y;
        var halfW = cam.width * 0.5 + 96;
        var halfH = cam.height * 0.5 + 96;
        Draw.z(Layer.effect);
        for (var i = 0; i < fermentRings.length; i++) {
            var r = fermentRings[i];
            if (Math.abs(r.x - camX) > halfW || Math.abs(r.y - camY) > halfH) continue;
            if (r.colorKind === "slag") Draw.color(Pal.lightFlame || Pal.neoplasm1);
            else if (r.colorKind === "arky") Draw.color(Pal.heal || Pal.neoplasm1);
            else Draw.color(Pal.neoplasm1);
            Draw.alpha(r.alpha * 0.65);
            Lines.stroke(2.2 * r.alpha + 0.5);
            Lines.circle(r.x, r.y, r.radius);
        }
        Lines.stroke(1);
        Draw.reset();
    } catch (e) {
        // Never crash render loop
    }
}

function resetWorld() {
    initFactories();
    fermentAccumById = {};
    calcifyAccumById = {};
    oreMetabAccumById = {};
    drillAssistAccumById = {};
    liquidAccumById = {};
    spitterSynthAccum = 0;
    fermentRings = [];
    tickAccum = 0;
}

module.exports = {
    initFactories: initFactories,
    updateFactories: updateFactories,
    drawFactoryEffects: drawFactoryEffects,
    resetWorld: resetWorld
};
