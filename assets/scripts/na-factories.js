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
var liquidAccumById = {};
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

                if (fb.items.get(oxide) <= 0) continue;

                var slowMult = isOrganSlowedOrBurned(fb) ? 0.45 : 1.0;
                fermentAccumById[fid] = (fermentAccumById[fid] || 0) + dtSec * slowMult;

                if (fermentAccumById[fid] >= cycleSec) {
                    fermentAccumById[fid] = 0;
                    fb.items.remove(oxide, 1);

                    // Pulse native CausticCrafter animation
                    try {
                        fb.craftPulse = 1.0;
                    } catch (eP) {}

                    // Charge colony Adrenal Surge meter & boost nearby spawner incubation
                    chargeTeamAdrenal(col.team, 0.085);
                    boostNearbySpawners(fb, comp);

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

    updateAdrenalFermenters(snap, stepDt);
    updateCalcifierSerpuloFallback(snap, stepDt);
    updateLiquidSiphonNetwork(snap, stepDt);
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
    liquidAccumById = {};
    fermentRings = [];
    tickAccum = 0;
}

module.exports = {
    initFactories: initFactories,
    updateFactories: updateFactories,
    drawFactoryEffects: drawFactoryEffects,
    resetWorld: resetWorld
};
