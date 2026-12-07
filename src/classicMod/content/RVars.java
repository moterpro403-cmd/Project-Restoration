package classicMod.content;

import arc.struct.Seq;
import classicMod.library.ai.PathfinderCustom;
import mindustry.Vars;
import mindustry.content.Items;
import mindustry.type.Item;

public class RVars extends Vars {
    public static PathfinderCustom pathfinderCustom;

    /** Raw deposits that Caustic Extractors can mine (floor & wall ores). */
    public static Seq<Item> CordCanDrill = new Seq<>(
            new Item[]{
                    Items.beryllium,
                    Items.graphite,
                    Items.tungsten,
            }
    );

    @Override
    public void loadAsync() {
        super.loadAsync();
        init_RVars();
    }

    public static void init_RVars() {
        pathfinderCustom = new PathfinderCustom();
    }
}
