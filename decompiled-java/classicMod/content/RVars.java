/*
 * Decompiled with CFR 0.152.
 * 
 * Could not load the following classes:
 *  arc.struct.Seq
 *  mindustry.Vars
 *  mindustry.content.Items
 *  mindustry.type.Item
 */
package classicMod.content;

import arc.struct.Seq;
import classicMod.content.NeoplasmSettings;
import classicMod.library.ai.PathfinderCustom;
import mindustry.Vars;
import mindustry.content.Items;
import mindustry.type.Item;

public class RVars
extends Vars {
    public static PathfinderCustom pathfinderCustom;
    public static final Seq<Item> CordCanDrill;

    public static void loadOres() {
        Item[] erekirOres;
        CordCanDrill.clear();
        for (Item item : erekirOres = new Item[]{Items.beryllium, Items.graphite, Items.tungsten}) {
            if (item == null) continue;
            CordCanDrill.add((Object)item);
        }
        if (NeoplasmSettings.mineSerpuloOres) {
            Item[] serpuloOres;
            for (Item item : serpuloOres = new Item[]{Items.copper, Items.lead, Items.coal, Items.titanium, Items.thorium}) {
                if (item == null) continue;
                CordCanDrill.add((Object)item);
            }
        }
    }

    public static boolean canDrill(Item item) {
        if (item == null) {
            return false;
        }
        if (CordCanDrill.isEmpty() && Items.beryllium != null) {
            RVars.loadOres();
        }
        return CordCanDrill.contains((Object)item);
    }

    public void loadAsync() {
        super.loadAsync();
        RVars.init_RVars();
    }

    public static void init_RVars() {
        if (pathfinderCustom == null) {
            pathfinderCustom = new PathfinderCustom();
        }
    }

    static {
        CordCanDrill = new Seq();
    }
}

