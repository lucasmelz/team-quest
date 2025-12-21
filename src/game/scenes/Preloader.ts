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
        this.load.spritesheet('bronze-helmet-walk', 'lpc/helmet/bronze/walk.png', lpcConfig);
        this.load.spritesheet('chainmail-helmet-walk', 'lpc/helmet/chainmail/walk.png', lpcConfig);
        this.load.spritesheet('gold-helmet-walk', 'lpc/helmet/gold/walk.png', lpcConfig);
        this.load.spritesheet('legion-helmet-walk', 'lpc/helmet/legion/walk.png', lpcConfig);
        this.load.spritesheet('morion-helmet-walk', 'lpc/helmet/morion/walk.png', lpcConfig);
        this.load.spritesheet('plate-helmet-walk', 'lpc/helmet/plate/walk.png', lpcConfig);
        this.load.spritesheet('chainmail-walk', 'lpc/armour/chainmail/walk.png', lpcConfig);
        this.load.spritesheet('plate-walk', 'lpc/armour/plate/walk.png', lpcConfig);
        this.load.spritesheet('bronze-walk', 'lpc/armour/bronze/walk.png', lpcConfig);
        this.load.spritesheet('legion-walk', 'lpc/armour/legion/walk.png', lpcConfig);
        this.load.spritesheet('gold-walk', 'lpc/armour/gold/walk.png', lpcConfig);
        this.load.spritesheet('rapier-walk', 'lpc/weapon/rapier/walk.png', lpcConfig);
        this.load.spritesheet('saber-walk', 'lpc/weapon/saber/walk.png', lpcConfig);
        this.load.spritesheet('mace-walk', 'lpc/weapon/mace/walk.png', lpcConfig);
        this.load.spritesheet('sword-walk', 'lpc/weapon/sword/walk.png', lpcConfig);
        this.load.spritesheet('crusader-shield-walk', 'lpc/shield/crusader/walk.png', lpcConfig);
        this.load.spritesheet('gold-shield-walk', 'lpc/shield/gold/walk.png', lpcConfig);
        this.load.spritesheet('spartan-shield-walk', 'lpc/shield/spartan/walk.png', lpcConfig);
        this.load.spritesheet('wooden-shield-walk', 'lpc/shield/wooden/walk.png', lpcConfig);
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
        this.load.spritesheet('bronze-helmet-idle', 'lpc/helmet/bronze/idle.png', lpcConfig);
        this.load.spritesheet('chainmail-helmet-idle', 'lpc/helmet/chainmail/idle.png', lpcConfig);
        this.load.spritesheet('gold-helmet-idle', 'lpc/helmet/gold/idle.png', lpcConfig);
        this.load.spritesheet('legion-helmet-idle', 'lpc/helmet/legion/idle.png', lpcConfig);
        this.load.spritesheet('morion-helmet-idle', 'lpc/helmet/morion/idle.png', lpcConfig);
        this.load.spritesheet('plate-helmet-idle', 'lpc/helmet/plate/idle.png', lpcConfig);
        this.load.spritesheet('chainmail-idle', 'lpc/armour/chainmail/walk.png', lpcConfig);
        this.load.spritesheet('plate-idle', 'lpc/armour/plate/walk.png', lpcConfig);
        this.load.spritesheet('bronze-idle', 'lpc/armour/bronze/walk.png', lpcConfig);
        this.load.spritesheet('legion-idle', 'lpc/armour/legion/walk.png', lpcConfig);
        this.load.spritesheet('gold-idle', 'lpc/armour/gold/walk.png', lpcConfig);
        this.load.spritesheet('rapier-idle', 'lpc/weapon/rapier/walk.png', lpcConfig);
        this.load.spritesheet('saber-idle', 'lpc/weapon/saber/walk.png', lpcConfig);
        this.load.spritesheet('mace-idle', 'lpc/weapon/mace/walk.png', lpcConfig);
        this.load.spritesheet('sword-idle', 'lpc/weapon/sword/walk.png', lpcConfig);
        // Shields don't need idle loading - they use walk spritesheet for idle animations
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
        this.load.spritesheet('bronze-helmet-slash', 'lpc/helmet/bronze/slash.png', lpcConfig);
        this.load.spritesheet('chainmail-helmet-slash', 'lpc/helmet/chainmail/slash.png', lpcConfig);
        this.load.spritesheet('gold-helmet-slash', 'lpc/helmet/gold/slash.png', lpcConfig);
        this.load.spritesheet('legion-helmet-slash', 'lpc/helmet/legion/slash.png', lpcConfig);
        this.load.spritesheet('morion-helmet-slash', 'lpc/helmet/morion/slash.png', lpcConfig);
        this.load.spritesheet('plate-helmet-slash', 'lpc/helmet/plate/slash.png', lpcConfig);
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
        this.load.spritesheet('saber-slash', 'lpc/weapon/saber/slash.png', {
            frameWidth: 192,
            frameHeight: 192
        });
        this.load.spritesheet('mace-slash', 'lpc/weapon/mace/slash.png', {
            frameWidth: 192,
            frameHeight: 192
        });
        this.load.spritesheet('sword-slash', 'lpc/weapon/sword/slash.png', {
            frameWidth: 128,
            frameHeight: 128
        });
        this.load.spritesheet('crusader-shield-slash', 'lpc/shield/crusader/slash.png', lpcConfig);
        this.load.spritesheet('gold-shield-slash', 'lpc/shield/gold/slash.png', lpcConfig);
        this.load.spritesheet('spartan-shield-slash', 'lpc/shield/spartan/slash.png', lpcConfig);
        this.load.spritesheet('wooden-shield-slash', 'lpc/shield/wooden/slash.png', lpcConfig);
        this.load.spritesheet('beard-slash', 'lpc/beard/slash.png', lpcConfig);

        // Shoot animation
        this.load.spritesheet('body-legs-shoot', 'lpc/body/legs/shoot.png', lpcConfig);
        this.load.spritesheet('body-torso-shoot', 'lpc/body/torso/shoot.png', lpcConfig);
        this.load.spritesheet('bronze-legs-shoot', 'lpc/legs/bronze/shoot.png', lpcConfig);
        this.load.spritesheet('gold-legs-shoot', 'lpc/legs/gold/shoot.png', lpcConfig);
        this.load.spritesheet('plate-legs-shoot', 'lpc/legs/plate/shoot.png', lpcConfig);
        this.load.spritesheet('shorts-legs-shoot', 'lpc/legs/shorts/shoot.png', lpcConfig);
        this.load.spritesheet('boot-feet-shoot', 'lpc/feet/boot/shoot.png', lpcConfig);
        this.load.spritesheet('bronze-feet-shoot', 'lpc/feet/bronze/shoot.png', lpcConfig);
        this.load.spritesheet('gold-feet-shoot', 'lpc/feet/gold/shoot.png', lpcConfig);
        this.load.spritesheet('gold-sandals-feet-shoot', 'lpc/feet/gold-sandals/shoot.png', lpcConfig);
        this.load.spritesheet('plate-feet-shoot', 'lpc/feet/plate/shoot.png', lpcConfig);
        this.load.spritesheet('chainmail-shoot', 'lpc/armour/chainmail/shoot.png', lpcConfig);
        this.load.spritesheet('plate-shoot', 'lpc/armour/plate/shoot.png', lpcConfig);
        this.load.spritesheet('bronze-shoot', 'lpc/armour/bronze/shoot.png', lpcConfig);
        this.load.spritesheet('legion-shoot', 'lpc/armour/legion/shoot.png', lpcConfig);
        this.load.spritesheet('gold-shoot', 'lpc/armour/gold/shoot.png', lpcConfig);

        // Bow sprites
        this.load.spritesheet('bow-idle', 'lpc/bow/walk.png', { frameWidth: 128, frameHeight: 128 });
        this.load.spritesheet('bow-walk', 'lpc/bow/walk.png', { frameWidth: 128, frameHeight: 128 });
        this.load.spritesheet('bow-shoot', 'lpc/bow/shoot.png', lpcConfig);

        // Arrow sprites
        this.load.spritesheet('arrow-shoot', 'lpc/arrow/shoot.png', lpcConfig);

        // Projectiles
        this.load.image('arrow-projectile', 'lpc/arrow/arrow-facing-right.png');
    }

    create() {
        //  When all the assets have loaded, it's often worth creating global objects here that the rest of the game can use.
        //  For example, you can define global animations here, so we can use them in other scenes.

        //  Move to the MainMenu. You could also swap this for a Scene Transition, such as a camera fade.
        this.scene.start('MainMenu');
    }
}
