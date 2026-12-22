import * as Phaser from 'phaser';
import { Boot } from './scenes/Boot';
import { GameOver } from './scenes/GameOver';
import { Game as MainGame } from './scenes/Game';
import { MainMenu } from './scenes/MainMenu';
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

/** Starts the game inside `parent`. `destroy` stops it and removes all of it. */
export const openGame = (parent: HTMLElement) => {
    //  Find out more information about the Game Config at:
    //  https://docs.phaser.io/api-documentation/typedef/types-core#gameconfig
    const game = new DisposableGame({
        type: Phaser.AUTO,
        width: window.innerWidth,
        height: window.innerHeight,
        parent,
        backgroundColor: '#028af8',
        scene: [
            Boot,
            Preloader,
            MainMenu,
            MainGame,
            GameOver
        ],
        physics: {
            default: 'arcade',
            arcade: {
                gravity: { x: 0, y: 0 }, // Top down game, so no gravity
                // debug: true, // Set to false later when you are done testing
            },
        },
        scale: {
            mode: Phaser.Scale.RESIZE,
            autoCenter: Phaser.Scale.CENTER_BOTH,
        },
    });

    return { destroy: () => game.destroy(true) };
};
