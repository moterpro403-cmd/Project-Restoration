package classicMod.library.ui.menu;

import arc.graphics.Texture;
import arc.graphics.g2d.Draw;
import arc.graphics.g2d.TextureRegion;
import arc.struct.*;

import static arc.Core.*;

/**
 * Static menu image background.
 * Draws the source texture directly and tracks loaded file textures so
 * replaced images can be disposed cleanly on desktop and Android.
 */
public class StaticImageBackground extends MenuBackground {
    public ObjectMap<String, TextureRegion> imageData = new ObjectMap<>();
    public Seq<String> image = new Seq<>();
    public Seq<Texture> ownedTextures = new Seq<>();

    public void disposeImages() {
        for (Texture texture : ownedTextures) {
            if (texture != null) {
                texture.dispose();
            }
        }
        ownedTextures.clear();
    }

    @Override
    public void render() {
        if (image.isEmpty()) return;

        int selected = Math.max(0, Math.min(settings.getInt("staticimage"), image.size - 1));
        TextureRegion region = imageData.get(image.get(selected));
        if (region == null) return;

        Draw.color();
        Draw.rect(region, graphics.getWidth() / 2f, graphics.getHeight() / 2f,
                graphics.getWidth(), graphics.getHeight());
        Draw.color();
    }
}
