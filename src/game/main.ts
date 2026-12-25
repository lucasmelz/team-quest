import * as Phaser from 'phaser';
import { Hud } from './scenes/Hud';
import type { LoadingOptions, MatchScene } from './scenes/MatchScene';
import { Minimap } from './scenes/Minimap';
import { Online, type OnlineOptions } from './scenes/Online';
import { Practice } from './scenes/Practice';
import type { PracticeOptions } from './scenes/practiceOptions';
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

/** Starts the game inside `parent`. The result stops it and removes all of it. */
const startGame = (
    parent: HTMLElement,
    match: MatchScene,
    { onProgress }: LoadingOptions
) => {
    //  Find out more information about the Game Config at:
    //  https://docs.phaser.io/api-documentation/typedef/types-core#gameconfig
    const game = new DisposableGame({
        type: Phaser.AUTO,
        //  How much of the world everyone sees, in map pixels, whatever their window.
        width: 960,
        height: 540,
        parent,
        backgroundColor: '#000000',
        pixelArt: true,
        scene: [
            new Preloader(onProgress),
            match,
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

    return () => game.destroy(true);
};

/** Opens a practice match. `restart` begins a new one, and `destroy` closes it. */
export const openGame = (parent: HTMLElement, options: PracticeOptions) => {
    const practice = new Practice(options);
    const destroy = startGame(parent, practice, options);
    return { restart: () => practice.restart(), destroy };
};

/** Opens a match in a Room. The result closes it. */
export const openOnlineGame = (parent: HTMLElement, options: OnlineOptions) =>
    startGame(parent, new Online(options), options);
