import { Scene } from 'phaser';

export class Preloader extends Scene {
    constructor() {
        super('Preloader');
    }

    init() {
        //  We loaded this image in our Boot Scene, so we can display it here
        this.add.image(512, 384, 'background');

        //  A simple progress bar. This is the outline of the bar.
        this.add.rectangle(512, 384, 468, 32).setStrokeStyle(1, 0xffffff);

        //  This is the progress bar itself. It will increase in size from the left based on the % of progress.
        const bar = this.add.rectangle(512 - 230, 384, 4, 28, 0xffffff);

        //  Use the 'progress' event emitted by the LoaderPlugin to update the loading bar
        this.load.on('progress', (progress: number) => {

            //  Update the progress bar (our bar is 464px wide, so 100% = 464px)
            bar.width = 4 + (460 * progress);

        });
    }

    preload() {
        //  Load the assets for the game - Replace with your own assets
        this.load.setPath('assets');

        this.load.image('forest_tiles', 'LPC_forest/forest_tiles.png');

        this.load.image('grass', 'LPC Base Assets/tiles/grass.png');

        this.load.tilemapTiledJSON('map', 'map.json');

        // Load LPC character spritesheets
        // Each spritesheet has 64x64 frames arranged in rows (directions: up, left, down, right)
        // with 9 frames per animation
        const lpcConfig = {
            frameWidth: 64,
            frameHeight: 64
        };

        // Load body parts - walk animation
        // Body is split into legs and torso for independent animation
        this.load.spritesheet('body-legs-walk', 'lpc/body/legs/walk.png', lpcConfig);
        this.load.spritesheet('body-torso-walk', 'lpc/body/torso/walk.png', lpcConfig);
        this.load.spritesheet('bronze-legs-walk', 'lpc/legs/bronze/walk.png', lpcConfig);
        this.load.spritesheet('gold-legs-walk', 'lpc/legs/gold/walk.png', lpcConfig);
        this.load.spritesheet('plate-legs-walk', 'lpc/legs/plate/walk.png', lpcConfig);
        this.load.spritesheet('shorts-legs-walk', 'lpc/legs/shorts/walk.png', lpcConfig);
        this.load.spritesheet('boot-feet-walk', 'lpc/feet/boot/walk.png', lpcConfig);
        this.load.spritesheet('bronze-feet-walk', 'lpc/feet/bronze/walk.png', lpcConfig);
        this.load.spritesheet('gold-feet-walk', 'lpc/feet/gold/walk.png', lpcConfig);
        this.load.spritesheet('gold-sandals-feet-walk', 'lpc/feet/gold-sandals/walk.png', lpcConfig);
        this.load.spritesheet('plate-feet-walk', 'lpc/feet/plate/walk.png', lpcConfig);
        this.load.spritesheet('head-walk', 'lpc/head/walk.png', lpcConfig);
        this.load.spritesheet('chainmail-walk', 'lpc/armour/chainmail/walk.png', lpcConfig);
        this.load.spritesheet('plate-walk', 'lpc/armour/plate/walk.png', lpcConfig);
        this.load.spritesheet('bronze-walk', 'lpc/armour/bronze/walk.png', lpcConfig);
        this.load.spritesheet('legion-walk', 'lpc/armour/legion/walk.png', lpcConfig);
        this.load.spritesheet('gold-walk', 'lpc/armour/gold/walk.png', lpcConfig);
        this.load.spritesheet('rapier-walk', 'lpc/weapon/rapier/walk.png', lpcConfig);
        this.load.spritesheet('axe-walk', 'lpc/weapon/axe/walk.png', lpcConfig);
        this.load.spritesheet('mace-walk', 'lpc/weapon/mace/walk.png', lpcConfig);
        this.load.spritesheet('shield-walk', 'lpc/shield/walk.png', lpcConfig);
        this.load.spritesheet('beard-walk', 'lpc/beard/walk.png', lpcConfig);

        // Load body parts - idle animation
        this.load.spritesheet('body-legs-idle', 'lpc/body/legs/idle.png', lpcConfig);
        this.load.spritesheet('body-torso-idle', 'lpc/body/torso/idle.png', lpcConfig);
        this.load.spritesheet('bronze-legs-idle', 'lpc/legs/bronze/idle.png', lpcConfig);
        this.load.spritesheet('gold-legs-idle', 'lpc/legs/gold/idle.png', lpcConfig);
        this.load.spritesheet('plate-legs-idle', 'lpc/legs/plate/idle.png', lpcConfig);
        this.load.spritesheet('shorts-legs-idle', 'lpc/legs/shorts/idle.png', lpcConfig);
        this.load.spritesheet('boot-feet-idle', 'lpc/feet/boot/idle.png', lpcConfig);
        this.load.spritesheet('bronze-feet-idle', 'lpc/feet/bronze/idle.png', lpcConfig);
        this.load.spritesheet('gold-feet-idle', 'lpc/feet/gold/idle.png', lpcConfig);
        this.load.spritesheet('gold-sandals-feet-idle', 'lpc/feet/gold-sandals/idle.png', lpcConfig);
        this.load.spritesheet('plate-feet-idle', 'lpc/feet/plate/idle.png', lpcConfig);
        this.load.spritesheet('head-idle', 'lpc/head/idle.png', lpcConfig);
        this.load.spritesheet('chainmail-idle', 'lpc/armour/chainmail/walk.png', lpcConfig);
        this.load.spritesheet('plate-idle', 'lpc/armour/plate/walk.png', lpcConfig);
        this.load.spritesheet('bronze-idle', 'lpc/armour/bronze/walk.png', lpcConfig);
        this.load.spritesheet('legion-idle', 'lpc/armour/legion/walk.png', lpcConfig);
        this.load.spritesheet('gold-idle', 'lpc/armour/gold/walk.png', lpcConfig);
        this.load.spritesheet('rapier-idle', 'lpc/weapon/rapier/walk.png', lpcConfig);
        this.load.spritesheet('axe-idle', 'lpc/weapon/axe/idle.png', lpcConfig);
        this.load.spritesheet('mace-idle', 'lpc/weapon/mace/walk.png', lpcConfig);
        this.load.spritesheet('shield-idle', 'lpc/shield/idle.png', lpcConfig);
        this.load.spritesheet('beard-idle', 'lpc/beard/idle.png', lpcConfig);

        // Load body parts - slash animation
        this.load.spritesheet('body-legs-slash', 'lpc/body/legs/slash.png', lpcConfig);
        this.load.spritesheet('body-torso-slash', 'lpc/body/torso/slash.png', lpcConfig);
        this.load.spritesheet('bronze-legs-slash', 'lpc/legs/bronze/slash.png', lpcConfig);
        this.load.spritesheet('gold-legs-slash', 'lpc/legs/gold/slash.png', lpcConfig);
        this.load.spritesheet('plate-legs-slash', 'lpc/legs/plate/slash.png', lpcConfig);
        this.load.spritesheet('shorts-legs-slash', 'lpc/legs/shorts/slash.png', lpcConfig);
        this.load.spritesheet('boot-feet-slash', 'lpc/feet/boot/slash.png', lpcConfig);
        this.load.spritesheet('bronze-feet-slash', 'lpc/feet/bronze/slash.png', lpcConfig);
        this.load.spritesheet('gold-feet-slash', 'lpc/feet/gold/slash.png', lpcConfig);
        this.load.spritesheet('gold-sandals-feet-slash', 'lpc/feet/gold-sandals/slash.png', lpcConfig);
        this.load.spritesheet('plate-feet-slash', 'lpc/feet/plate/slash.png', lpcConfig);
        this.load.spritesheet('head-slash', 'lpc/head/slash.png', lpcConfig);
        this.load.spritesheet('chainmail-slash', 'lpc/armour/chainmail/slash.png', lpcConfig);
        this.load.spritesheet('plate-slash', 'lpc/armour/plate/slash.png', lpcConfig);
        this.load.spritesheet('bronze-slash', 'lpc/armour/bronze/slash.png', lpcConfig);
        this.load.spritesheet('legion-slash', 'lpc/armour/legion/slash.png', lpcConfig);
        this.load.spritesheet('gold-slash', 'lpc/armour/gold/slash.png', lpcConfig);
        // Weapon slash uses larger frames (192x192) because the sword extends beyond the body
        this.load.spritesheet('rapier-slash', 'lpc/weapon/rapier/slash.png', {
            frameWidth: 192,
            frameHeight: 192
        });
        this.load.spritesheet('axe-slash', 'lpc/weapon/axe/slash.png', {
            frameWidth: 192,
            frameHeight: 192
        });
        this.load.spritesheet('mace-slash', 'lpc/weapon/mace/slash.png', {
            frameWidth: 192,
            frameHeight: 192
        });
        this.load.spritesheet('shield-slash', 'lpc/shield/slash.png', lpcConfig);
        this.load.spritesheet('beard-slash', 'lpc/beard/slash.png', lpcConfig);
    }

    create() {
        //  When all the assets have loaded, it's often worth creating global objects here that the rest of the game can use.
        //  For example, you can define global animations here, so we can use them in other scenes.

        //  Move to the MainMenu. You could also swap this for a Scene Transition, such as a camera fade.
        this.scene.start('MainMenu');
    }
}
