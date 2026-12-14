// Neoplasm: Living Infection + Apex - Full Multi-Factory Vascular Ore Routing (v1.6.1)
// Consumes na-colony.js shared snapshot and integrates ALL factory organs:
// - Oxide Vats & Hyper-Oxide Refineries (Tier 0 -> Tier 2 oxide)
// - Carbon Digestors (Tier 0 -> Tier 1 graphite)
// - Tungsten Calcifiers (Tier 1 -> Tier 3 tungsten)
// - Adrenal Fermenters (surplus Tier 2 oxide -> Adrenal Surge + nearby incubation boost)
// - Vascular Storage Sacs (40-capacity reserve buffer)

var colonyMod = require("na-colony");

var lastSnapVersion = -1;
var rrCursor = 0;

function getDemandMaskSafe(b) {
    try {
        if (b && b.getLocalDemandMask) {
            return b.getLocalDemandMask() | 0;
        }
    } catch (e) {
        // Ignore
    }
    return 0;
}

function deliverItemSafe(sourceBuild, destBuild, item) {
    if (!sourceBuild || !destBuild || !item || sourceBuild.dead || destBuild.dead) return false;
    if (!sourceBuild.items || sourceBuild.items.get(item) <= 0) return false;

    var accepted = false;
    try {
        accepted = !!destBuild.acceptItem(sourceBuild, item);
    } catch (eAcc) {
        accepted = false;
    }
    if (!accepted) return false;

    sourceBuild.items.remove(item, 1);
    if (sourceBuild.block === colonyMod.refs.cordBlock) {
        try {
            if (!sourceBuild.items.any()) {
                sourceBuild.current = null;
                sourceBuild.lastItemSource = null;
            }
        } catch (eClr) {
            // Ignore
        }
    }

    try {
        destBuild.handleItem(sourceBuild, item);
    } catch (eHdl) {
        if (destBuild.items) {
            destBuild.items.add(item, 1);
        }
    }
    return true;
}

function routeComponent(col, comp) {
    var refs = colonyMod.refs;
    var adj = col.adj;
    var isCord = col.isCord;
    var compLen = comp.indices.length;
    if (compLen < 2) return;

    var starvingByTier = [[], [], [], []];
    var hoardingSeedsByTier = [[], [], [], []];
    var surplusByTier = [[], [], [], []];

    var hungryOxideVats = [];
    var oxideOutputs = [];

    var hungryDigestors = [];
    var digestorOutputs = [];

    var hungryCalcifiers = [];
    var calcifierOutputs = [];

    var hungryFermenters = [];

    var storageSacs = [];
    var drills = [];
    var cordsByTier = [[], [], [], []];

    // 1. Cords holding items
    for (var ci = 0; ci < comp.cords.length; ci++) {
        var ce = comp.cords[ci];
        var cb = ce.build;
        if (!cb || cb.dead || !cb.items) continue;
        try {
            if (cb.items.any()) {
                var cItem = cb.current || cb.items.first();
                var cTier = colonyMod.getItemTier(cItem);
                if (cItem && cTier >= 0 && cTier < 4) {
                    cordsByTier[cTier].push({ idx: ce.idx, build: cb, item: cItem, used: false });
                }
            }
        } catch (eC) {
            // Ignore
        }
    }

    // 2. Drills & Storage Sacs
    for (var di = 0; di < comp.drills.length; di++) {
        if (!comp.drills[di].build.dead) drills.push(comp.drills[di]);
    }
    for (var si = 0; si < comp.storageSacs.length; si++) {
        if (!comp.storageSacs[si].build.dead) storageSacs.push(comp.storageSacs[si]);
    }
    // Receiver Bio-Payload Mass Drivers act as live frontline/production supply reservoirs!
    if (comp.payloadDrivers) {
        for (var pdi = 0; pdi < comp.payloadDrivers.length; pdi++) {
            var pde = comp.payloadDrivers[pdi];
            if (pde.build && !pde.build.dead && pde.build.link === -1 && pde.build.items && pde.build.items.any()) {
                storageSacs.push(pde);
            }
        }
    }
    // True 3x3 Bio-Payload Unloaders holding drained supplies also feed connected frontline/production organs!
    if (comp.payloadUnloaders) {
        for (var pui = 0; pui < comp.payloadUnloaders.length; pui++) {
            var pue = comp.payloadUnloaders[pui];
            if (pue.build && !pue.build.dead && pue.build.items && pue.build.items.any()) {
                storageSacs.push(pue);
            }
        }
    }

    // 3. Oxide Vats & Hyper-Oxide Refineries (Tier 0 -> Tier 2 oxide)
    for (var vi = 0; vi < comp.oxideVats.length; vi++) {
        var ve = comp.oxideVats[vi];
        var vb = ve.build;
        if (vb.dead) continue;
        var baseStored = colonyMod.countBuildingTier(vb, 0);
        var maxIn = ve.isHyper ? 12 : 8;
        if (baseStored < maxIn) {
            hungryOxideVats.push({ idx: ve.idx, build: vb, stored: baseStored, isHyper: !!ve.isHyper });
        }
        if (refs.oxideItem && vb.items && vb.items.get(refs.oxideItem) > 0) {
            oxideOutputs.push({ idx: ve.idx, build: vb });
        }
    }

    // 3b. Arkyic Bio-Digestors (Arkycite / Tier 0 -> Tier 2 oxide + Tier 1 graphite!)
    if (comp.arkyicDigestors) {
        for (var adi = 0; adi < comp.arkyicDigestors.length; adi++) {
            var ade = comp.arkyicDigestors[adi];
            var adb = ade.build;
            if (adb.dead) continue;
            var adBase = colonyMod.countBuildingTier(adb, 0);
            if (adBase < 6) {
                hungryOxideVats.push({ idx: ade.idx, build: adb, stored: adBase, isHyper: true });
            }
            if (refs.oxideItem && adb.items && adb.items.get(refs.oxideItem) > 0) {
                oxideOutputs.push({ idx: ade.idx, build: adb });
            }
            if (refs.graphiteItem && adb.items && adb.items.get(refs.graphiteItem) > 0) {
                digestorOutputs.push({ idx: ade.idx, build: adb });
            }
        }
    }

    // 4. Carbon Digestors (Tier 0 -> Tier 1 graphite)
    for (var cdi = 0; cdi < comp.carbonDigestors.length; cdi++) {
        var cde = comp.carbonDigestors[cdi];
        var cdb = cde.build;
        if (cdb.dead) continue;
        var cdBase = colonyMod.countBuildingTier(cdb, 0);
        if (cdBase < 8) {
            hungryDigestors.push({ idx: cde.idx, build: cdb, stored: cdBase });
        }
        if (refs.graphiteItem && cdb.items && cdb.items.get(refs.graphiteItem) > 0) {
            digestorOutputs.push({ idx: cde.idx, build: cdb });
        }
    }

    // 5. Tungsten Calcifiers (Tier 1 graphite -> Tier 3 tungsten)
    for (var tci = 0; tci < comp.tungstenCalcifiers.length; tci++) {
        var tce = comp.tungstenCalcifiers[tci];
        var tcb = tce.build;
        if (tcb.dead) continue;
        var tcHeavy = colonyMod.countBuildingTier(tcb, 1);
        if (tcHeavy < 8) {
            hungryCalcifiers.push({ idx: tce.idx, build: tcb, stored: tcHeavy });
        }
        if (refs.tungstenItem && tcb.items && tcb.items.get(refs.tungstenItem) > 0) {
            calcifierOutputs.push({ idx: tce.idx, build: tcb });
        }
    }

    // 5a. Assimilated Erekir Industry Producers (Infested Arc Furnace / Oxidation Chamber / Pyrolysis Gen)
    if (comp.infestedProducers) {
        for (var ipi = 0; ipi < comp.infestedProducers.length; ipi++) {
            var ipe = comp.infestedProducers[ipi];
            var ipb = ipe.build;
            if (!ipb || ipb.dead || !ipb.items) continue;
            if (refs.oxideItem && ipb.items.get(refs.oxideItem) > 0) {
                oxideOutputs.push({ idx: ipe.idx, build: ipb });
            }
            if (refs.graphiteItem && ipb.items.get(refs.graphiteItem) > 0) {
                digestorOutputs.push({ idx: ipe.idx, build: ipb });
            }
            if (refs.tungstenItem && ipb.items.get(refs.tungstenItem) > 0) {
                calcifierOutputs.push({ idx: ipe.idx, build: ipb });
            }
        }
    }

    // 5b. Spore Drop Sacs (surplus Tier 2 oxide -> Orbital Spore Drop Pods!)
    if (comp.dropLaunchers) {
        for (var dli = 0; dli < comp.dropLaunchers.length; dli++) {
            var dle = comp.dropLaunchers[dli];
            var dlb = dle.build;
            if (dlb.dead) continue;
            var dlOx = colonyMod.countBuildingTier(dlb, 2);
            if (dlOx < 6) {
                hungryFermenters.push({ idx: dle.idx, build: dlb, stored: dlOx });
            }
        }
    }

    // 6. Adrenal Fermenters (surplus Tier 2 oxide -> colony Adrenal + nearby spawner boost)
    for (var afi = 0; afi < comp.adrenalFermenters.length; afi++) {
        var afe = comp.adrenalFermenters[afi];
        var afb = afe.build;
        if (afb.dead) continue;
        var afOx = colonyMod.countBuildingTier(afb, 2);
        if (afOx < 6) {
            hungryFermenters.push({ idx: afe.idx, build: afb, stored: afOx });
        }
    }

    // 7. Spawner deficits & surpluses
    for (var sp = 0; sp < comp.spawnerBuilds.length; sp++) {
        var se = comp.spawnerBuilds[sp];
        var sb = se.build;
        if (sb.dead) continue;

        var req = colonyMod.getSpawnerReq(sb.block);
        var stored = [
            colonyMod.countBuildingTier(sb, 0),
            colonyMod.countBuildingTier(sb, 1),
            colonyMod.countBuildingTier(sb, 2),
            colonyMod.countBuildingTier(sb, 3)
        ];
        var totalMissing = 0;
        for (var mt = 0; mt < 4; mt++) {
            if (req[mt] > stored[mt]) totalMissing += (req[mt] - stored[mt]);
        }
        var maskFallback = getDemandMaskSafe(sb);

        for (var t = 0; t < 4; t++) {
            if (req[t] > 0) {
                if (stored[t] < req[t]) {
                    starvingByTier[t].push({
                        idx: se.idx,
                        build: sb,
                        req: req[t],
                        stored: stored[t],
                        deficit: req[t] - stored[t],
                        totalMissing: totalMissing
                    });
                } else if (stored[t] > req[t]) {
                    surplusByTier[t].push({
                        idx: se.idx,
                        build: sb,
                        req: req[t],
                        surplus: stored[t] - req[t]
                    });
                }
                if ((maskFallback & (1 << t)) !== 0) {
                    hoardingSeedsByTier[t].push(se.idx);
                }
            } else if ((maskFallback & (1 << t)) !== 0) {
                starvingByTier[t].push({
                    idx: se.idx,
                    build: sb,
                    req: 1,
                    stored: stored[t],
                    deficit: 1,
                    totalMissing: 1
                });
            }
        }
    }

    var anyApexStarving = starvingByTier[3].length > 0;
    var anyOxideStarving = starvingByTier[2].length > 0;
    var anyHeavyStarving = starvingByTier[1].length > 0 || (anyApexStarving && hungryCalcifiers.length > 0);

    // -------------------------------------------------------------------------
    // PART A: Deficit-First Cord-Only Shortest-Path Demand BFS
    // -------------------------------------------------------------------------
    var distMaps = [{}, {}, {}, {}];

    for (var tier = 0; tier < 4; tier++) {
        var seeds = [];
        var sList = starvingByTier[tier];
        for (var k = 0; k < sList.length; k++) seeds.push(sList[k].idx);

        if (tier === 0) {
            for (var ov = 0; ov < hungryOxideVats.length; ov++) {
                if (anyOxideStarving || hungryOxideVats[ov].stored < 3 || seeds.length === 0) {
                    seeds.push(hungryOxideVats[ov].idx);
                }
            }
            for (var hd = 0; hd < hungryDigestors.length; hd++) {
                if (anyHeavyStarving || hungryDigestors[hd].stored < 3 || seeds.length === 0) {
                    seeds.push(hungryDigestors[hd].idx);
                }
            }
        } else if (tier === 1) {
            for (var hc = 0; hc < hungryCalcifiers.length; hc++) {
                if (anyApexStarving || hungryCalcifiers[hc].stored < 3 || seeds.length === 0) {
                    seeds.push(hungryCalcifiers[hc].idx);
                }
            }
        } else if (tier === 2 && !anyOxideStarving && hungryFermenters.length > 0) {
            for (var hf = 0; hf < hungryFermenters.length; hf++) {
                seeds.push(hungryFermenters[hf].idx);
            }
        }

        if (seeds.length === 0) {
            var hSeeds = hoardingSeedsByTier[tier];
            for (var hi = 0; hi < hSeeds.length; hi++) seeds.push(hSeeds[hi]);
        }
        if (seeds.length === 0) continue;

        var dMap = distMaps[tier];
        var bfsQ = [];
        for (var s = 0; s < seeds.length; s++) {
            var sIdx = seeds[s];
            if (dMap[sIdx] === undefined) {
                dMap[sIdx] = 0;
                bfsQ.push(sIdx);
            }
        }

        var qh = 0;
        while (qh < bfsQ.length) {
            var u = bfsQ[qh++];
            var du = dMap[u];
            if (du >= 119) continue;
            if (du > 0 && !isCord[u]) continue;

            var nbs = adj[u];
            for (var e = 0; e < nbs.length; e++) {
                var w = nbs[e];
                if (!isCord[w]) continue;
                if (dMap[w] === undefined) {
                    dMap[w] = du + 1;
                    bfsQ.push(w);
                }
            }
        }
    }

    for (var c2 = 0; c2 < comp.cords.length; c2++) {
        var cEnt = comp.cords[c2];
        var cord = cEnt.build;
        try {
            if (cord.demandDist) {
                var downMask = 0;
                for (var dt = 0; dt < 4; dt++) {
                    var dv = distMaps[dt][cEnt.idx];
                    if (dv === undefined || dv >= 120) {
                        cord.demandDist[dt] = 120;
                    } else {
                        cord.demandDist[dt] = dv;
                        downMask |= (1 << dt);
                    }
                }
                cord.downstreamDemand = downMask;
            }
        } catch (eW) {
            // Ignore
        }
    }

    // -------------------------------------------------------------------------
    // PART B: Dedicated Per-Tier Delivery (Storage Sacs -> Factory Outputs -> Drills -> Cords -> Surplus)
    // -------------------------------------------------------------------------
    function pullAndDeliver(destBuild, targetTier, allowSurplus) {
        var tierList = refs.tierItems[targetTier];
        if (!tierList || tierList.length === 0) return false;

        // 1. Pull from Vascular Storage Sacs first
        for (var ss = 0; ss < storageSacs.length; ss++) {
            var sac = storageSacs[ss].build;
            if (sac === destBuild || sac.dead || !sac.items) continue;
            for (var sti = 0; sti < tierList.length; sti++) {
                var sacItem = tierList[sti];
                if (sac.items.get(sacItem) > 0) {
                    if (deliverItemSafe(sac, destBuild, sacItem)) return true;
                }
            }
        }

        // 2. Pull refined outputs from Factory Organs!
        if (targetTier === 3 && refs.tungstenItem) {
            for (var tc = 0; tc < calcifierOutputs.length; tc++) {
                var calc = calcifierOutputs[tc].build;
                if (calc === destBuild || calc.dead || !calc.items) continue;
                if (calc.items.get(refs.tungstenItem) > 0) {
                    if (deliverItemSafe(calc, destBuild, refs.tungstenItem)) return true;
                }
            }
        } else if (targetTier === 2 && refs.oxideItem) {
            for (var o = 0; o < oxideOutputs.length; o++) {
                var vat = oxideOutputs[o].build;
                if (vat === destBuild || vat.dead || !vat.items) continue;
                if (vat.items.get(refs.oxideItem) > 0) {
                    if (deliverItemSafe(vat, destBuild, refs.oxideItem)) return true;
                }
            }
        } else if (targetTier === 1 && refs.graphiteItem) {
            for (var dg = 0; dg < digestorOutputs.length; dg++) {
                var dig = digestorOutputs[dg].build;
                if (dig === destBuild || dig.dead || !dig.items) continue;
                if (dig.items.get(refs.graphiteItem) > 0) {
                    if (deliverItemSafe(dig, destBuild, refs.graphiteItem)) return true;
                }
            }
        }

        // 3. Pull raw ore from Caustic Drills (Tiers 0, 1, 3)
        if (targetTier !== 2) {
            for (var d = 0; d < drills.length; d++) {
                var drill = drills[d].build;
                if (drill.dead || !drill.items) continue;
                for (var ti = 0; ti < tierList.length; ti++) {
                    var dItem = tierList[ti];
                    if (drill.items.get(dItem) > 0) {
                        if (deliverItemSafe(drill, destBuild, dItem)) return true;
                    }
                }
            }
        }

        // 4. Pull from distant/clogged Cords carrying targetTier
        var tCords = cordsByTier[targetTier];
        for (var fc = 0; fc < tCords.length; fc++) {
            var ce = tCords[fc];
            if (ce.used) continue;
            var cordB = ce.build;
            if (cordB.dead || !cordB.items || !cordB.items.has(ce.item)) {
                ce.used = true;
                continue;
            }
            var cordDist = distMaps[targetTier][ce.idx];
            if (cordDist !== undefined && cordDist <= 1 && starvingByTier[targetTier].length > 0) {
                continue;
            }
            if (deliverItemSafe(cordB, destBuild, ce.item)) {
                ce.used = true;
                return true;
            }
        }

        // 5. Surplus rebalancing from over-stocked spawners (stored > req)
        if (allowSurplus) {
            var donors = surplusByTier[targetTier];
            for (var sd = 0; sd < donors.length; sd++) {
                var dn = donors[sd];
                if (dn.surplus <= 0 || dn.build === destBuild || dn.build.dead || !dn.build.items) continue;
                for (var si2 = 0; si2 < tierList.length; si2++) {
                    var sItem = tierList[si2];
                    if (dn.build.items.get(sItem) > 0) {
                        if (deliverItemSafe(dn.build, destBuild, sItem)) {
                            dn.surplus--;
                            return true;
                        }
                    }
                }
            }
        }

        return false;
    }

    var scaleBonus = Math.min(14, Math.floor(compLen / 180));
    var tierBudgets = [
        20 + scaleBonus, // Tier 0 (Base ore -> Oxide Vats, Hyper-Oxides, Carbon Digestors, Spawners)
        14 + scaleBonus, // Tier 1 (Graphite -> Tungsten Calcifiers, Spawners)
        16 + scaleBonus, // Tier 2 (Oxide -> Spawners, then Adrenal Fermenters)
        12 + scaleBonus  // Tier 3 (Tungsten -> Apex Spawners)
    ];
    var tierOrder = [3, 2, 1, 0];

    for (var to = 0; to < 4; to++) {
        var t = tierOrder[to];
        var budget = tierBudgets[t];
        var delivered = 0;

        // Tier 0 Factory Feed: Oxide Vats / Hyper-Oxides + Carbon Digestors
        if (t === 0) {
            if (hungryOxideVats.length > 0) {
                hungryOxideVats.sort(function(a, b) {
                    if (a.isHyper !== b.isHyper) return a.isHyper ? -1 : 1;
                    return a.stored - b.stored;
                });
                var vatShare = anyOxideStarving ? Math.ceil(budget * 0.50) : Math.ceil(budget * 0.28);
                for (var ov2 = 0; ov2 < hungryOxideVats.length && delivered < vatShare; ov2++) {
                    var ve2 = hungryOxideVats[ov2];
                    var vCap = ve2.isHyper ? (anyOxideStarving ? 10 : 6) : (anyOxideStarving ? 6 : 4);
                    if (ve2.stored < vCap) {
                        if (pullAndDeliver(ve2.build, 0, anyOxideStarving)) {
                            ve2.stored++;
                            delivered++;
                        }
                    }
                }
            }
            if (hungryDigestors.length > 0) {
                hungryDigestors.sort(function(a, b) { return a.stored - b.stored; });
                var digShare = delivered + (anyHeavyStarving ? Math.ceil(budget * 0.30) : Math.ceil(budget * 0.18));
                var dCap = anyHeavyStarving ? 6 : 4;
                for (var dg2 = 0; dg2 < hungryDigestors.length && delivered < digShare; dg2++) {
                    var de2 = hungryDigestors[dg2];
                    if (de2.stored < dCap) {
                        if (pullAndDeliver(de2.build, 0, anyHeavyStarving)) {
                            de2.stored++;
                            delivered++;
                        }
                    }
                }
            }
        }

        // Tier 1 Factory Feed: Tungsten Calcifiers (prioritized when Apex/Tungsten pods are starving)
        if (t === 1 && hungryCalcifiers.length > 0) {
            hungryCalcifiers.sort(function(a, b) { return a.stored - b.stored; });
            var calcShare = anyApexStarving ? Math.ceil(budget * 0.45) : Math.ceil(budget * 0.25);
            var cCap = anyApexStarving ? 6 : 4;
            for (var tc2 = 0; tc2 < hungryCalcifiers.length && delivered < calcShare; tc2++) {
                var ce2 = hungryCalcifiers[tc2];
                if (ce2.stored < cCap) {
                    if (pullAndDeliver(ce2.build, 1, anyApexStarving)) {
                        ce2.stored++;
                        delivered++;
                    }
                }
            }
        }

        // Feed starving spawners for this tier
        var targets = starvingByTier[t];
        if (targets.length > 0) {
            targets.sort(function(a, b) {
                if (a.totalMissing !== b.totalMissing) return a.totalMissing - b.totalMissing;
                return ((a.idx + rrCursor) % 97) - ((b.idx + rrCursor) % 97);
            });

            var madeProgress = true;
            var rounds = 0;
            while (delivered < budget && madeProgress && rounds < 4) {
                madeProgress = false;
                rounds++;
                for (var ti2 = 0; ti2 < targets.length && delivered < budget; ti2++) {
                    var tg = targets[ti2];
                    if (tg.deficit <= 0 || tg.build.dead) continue;
                    if (pullAndDeliver(tg.build, t, true)) {
                        tg.deficit--;
                        tg.stored++;
                        tg.totalMissing = Math.max(0, tg.totalMissing - 1);
                        delivered++;
                        madeProgress = true;
                    }
                }
            }
        }

        // Tier 2 Surplus Feed: Adrenal Fermenters receive Oxide AFTER starving Oxide spawners are served!
        if (t === 2 && hungryFermenters.length > 0 && delivered < budget) {
            var remainingOxideSpawners = 0;
            for (var chk = 0; chk < starvingByTier[2].length; chk++) {
                if (starvingByTier[2][chk].deficit > 0) remainingOxideSpawners++;
            }
            if (remainingOxideSpawners === 0) {
                hungryFermenters.sort(function(a, b) { return a.stored - b.stored; });
                for (var af2 = 0; af2 < hungryFermenters.length && delivered < budget; af2++) {
                    var fe2 = hungryFermenters[af2];
                    if (fe2.stored < 5) {
                        if (pullAndDeliver(fe2.build, 2, false)) {
                            fe2.stored++;
                            delivered++;
                        }
                    }
                }
            }
        }
    }

    // -------------------------------------------------------------------------
    // PART C: Buffer Surplus from Nearly-Full Factories & Drills into Storage Sacs
    // -------------------------------------------------------------------------
    if (storageSacs.length > 0) {
        var buffered = 0;
        var maxBuffer = 8;

        // Buffer finished Tungsten from Calcifiers (>= 5 stored)
        if (refs.tungstenItem) {
            for (var bt = 0; bt < calcifierOutputs.length && buffered < maxBuffer; bt++) {
                var bCalc = calcifierOutputs[bt].build;
                if (bCalc.dead || !bCalc.items || bCalc.items.get(refs.tungstenItem) < 5) continue;
                var dSacT = storageSacs[(rrCursor + bt) % storageSacs.length].build;
                if (!dSacT.dead && deliverItemSafe(bCalc, dSacT, refs.tungstenItem)) buffered++;
            }
        }

        // Buffer finished Oxide from Oxide Vats & Hyper-Oxide Refineries (>= 6 stored)
        if (refs.oxideItem) {
            for (var bo = 0; bo < oxideOutputs.length && buffered < maxBuffer; bo++) {
                var bVat = oxideOutputs[bo].build;
                if (bVat.dead || !bVat.items || bVat.items.get(refs.oxideItem) < 6) continue;
                var dSacO = storageSacs[(rrCursor + bo) % storageSacs.length].build;
                if (!dSacO.dead && deliverItemSafe(bVat, dSacO, refs.oxideItem)) buffered++;
            }
        }

        // Buffer finished Graphite from Carbon Digestors (>= 5 stored)
        if (refs.graphiteItem) {
            for (var bg = 0; bg < digestorOutputs.length && buffered < maxBuffer; bg++) {
                var bDig = digestorOutputs[bg].build;
                if (bDig.dead || !bDig.items || bDig.items.get(refs.graphiteItem) < 5) continue;
                var dSacG = storageSacs[(rrCursor + bg) % storageSacs.length].build;
                if (!dSacG.dead && deliverItemSafe(bDig, dSacG, refs.graphiteItem)) buffered++;
            }
        }

        // Buffer ores from Drills nearing capacity (>= 7 items)
        for (var bd = 0; bd < drills.length && buffered < maxBuffer; bd++) {
            var bDrill = drills[bd].build;
            if (bDrill.dead || !bDrill.items || bDrill.items.total() < 7) continue;
            var fItem = bDrill.items.first();
            if (!fItem) continue;
            var dSacD = storageSacs[(rrCursor + bd) % storageSacs.length].build;
            if (!dSacD.dead && deliverItemSafe(bDrill, dSacD, fItem)) buffered++;
        }
    }
}

function updateRouting() {
    if (!Vars.state.isPlaying() || Vars.state.isPaused() || Vars.state.isEditor()) return;
    if ((Vars.net && Vars.net.client())) return;

    var snap = colonyMod.getSnapshot();
    if (!snap || snap.version === lastSnapVersion) return;
    lastSnapVersion = snap.version;
    rrCursor = (rrCursor + 1) % 97;

    var list = snap.teamList;
    for (var i = 0; i < list.length; i++) {
        var col = list[i];
        for (var c = 0; c < col.components.length; c++) {
            routeComponent(col, col.components[c]);
        }
    }
}

function resetWorld() {
    lastSnapVersion = -1;
    rrCursor = 0;
}

module.exports = {
    updateRouting: updateRouting,
    resetWorld: resetWorld
};
