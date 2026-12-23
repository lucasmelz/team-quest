import * as Phaser from 'phaser';
import type { Loadout } from './characters/gear';
import { Boot } from './scenes/Boot';
import { Hud } from './scenes/Hud';
import { Minimap } from './scenes/Minimap';
import { Practice } from './scenes/Practice';
import { Preloader } from './scenes/Preloader';

/**
 * Phaser's own Game leaves three handlers on the page when it is destroyed:
 * `visibilitychange` on the document, and `onblur` and `onfocus` on the window
 * (see its VisibilityHandler). They would pile up, each keeping a dead game in
 * memory, every time a player opens and leaves a game. This one removes them.
 */
class DisposableGame extends Phaser.Game {
    protected override start() {
        const visibilityListeners: EventListenerOrEventListenerObject[] = [];
        const addEventListener = document.addEventListener;
        document.addEventListener = (
            type: string,
            listener: EventListenerOrEventListenerObject,
            options?: boolean | AddEventListenerOptions
        ) => {
            if (type.endsWith('visibilitychange')) visibilityListeners.push(listener);
            addEventListener.call(document, type, listener, options);
        };
        try {
            super.start();
        } finally {
            // Uncovers the browser's own method again.
            delete (document as Partial<Document>).addEventListener;
        }

        const { onblur, onfocus } = window;
        this.events.once(Phaser.Core.Events.DESTROY, () => {
            for (const listener of visibilityListeners) {
                document.removeEventListener('visibilitychange', listener);
            }
            // A newer game may have put its own handlers here already.
            if (window.onblur === onblur) window.onblur = null;
            if (window.onfocus === onfocus) window.onfocus = null;
        });
    }
}

/**
 * Starts the game inside `parent`. `getLoadout` says what the player is, and may
 * change its answer at any time. `destroy` stops the game and removes all of it.
 */
export const openGame = (parent: HTMLElement, getLoadout: () => Loadout) => {
    //  Find out more information about the Game Config at:
    //  https://docs.phaser.io/api-documentation/typedef/types-core#gameconfig
    const game = new DisposableGame({
        type: Phaser.AUTO,
        //  How much of the world everyone sees, in map pixels, whatever their window.
        width: 960,
        height: 540,
        parent,
        backgroundColor: '#028af8',
        pixelArt: true,
        scene: [
            Boot,
            Preloader,
            new Practice(getLoadout),
            Minimap,
            Hud
        ],
        scale: {
            mode: Phaser.Scale.FIT,
            autoCenter: Phaser.Scale.CENTER_BOTH,
        },
    });

    // Phaser misses some changes of the window's size: when the screen turns, it
    // measures the new size only after it has used the old one.
    const resized = new ResizeObserver(() => {
        game.scale.getParentBounds();
        game.scale.refresh();
    });
    game.events.once(Phaser.Core.Events.READY, () => resized.observe(parent));
    game.events.once(Phaser.Core.Events.DESTROY, () => resized.disconnect());

    return { destroy: () => game.destroy(true) };
};
