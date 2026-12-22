import * as Phaser from 'phaser';
import { Archer, ArcherConfig } from '../characters/Archer';

export class Game extends Phaser.Scene {
    camera!: Phaser.Cameras.Scene2D.Camera;
    background!: Phaser.GameObjects.Image;
    msg_text!: Phaser.GameObjects.Text;
    character!: Archer;
    projectiles!: Phaser.Physics.Arcade.Group;

    constructor() {
        super('Game');
    }

    create() {
        // Create projectiles group
        this.projectiles = this.physics.add.group({
            classType: Phaser.Physics.Arcade.Sprite,
            runChildUpdate: true
        });

        const map = this.make.tilemap({
            key: "map",
            tileWidth: 32,
            tileHeight: 32,
        });

        const tileset = map.addTilesetImage('grass', 'grass');
        if (!tileset) {
            throw new Error('Tileset not found');
        }

        map.createLayer('Floor', tileset);
        map.createLayer('Water', tileset);
        map.createLayer('Trees', tileset);


        this.camera = this.cameras.main;


        // Set the bounds of the Camera
        // This ensures the camera stops scrolling when it hits the edge of the map,
        // preventing the black background from showing.
        this.cameras.main.setBounds(0, 0, map.widthInPixels, map.heightInPixels);

        // Zoom the Camera
        // 1 is default. 2 is 2x zoom.
        // Since your tiles are small (32x32), a zoom of 2 or 3 usually looks best.
        this.cameras.main.setZoom(2);

        // === LPC Character System ===
        // Hardcoded character configuration
        // You can change these values to use different sprites
        const characterConfig: ArcherConfig = {
            'body-legs': 'body-legs',   // male body legs (split for independent animation)
            'body-torso': 'body-torso', // male body torso (split for independent animation)
            legs: 'plate',      // pants/leg armour (options: bronze, gold, plate, shorts)
            feet: 'gold-sandals',     // shoes/boots (options: boot, bronze, gold, gold-sandals, plate)
            head: 'head',      // human male head
            beard: 'beard',     // dark brown beard
            helmet: 'morion',    // helmet (options: bronze, chainmail, gold, legion, morion, plate)
            armour: 'chainmail',  // armour (options: chainmail, plate, bronze, legion, gold)
            bow: 'bow',       // bow (options: bow)
        };

        // Character position on the map
        const characterX = 400;
        const characterY = 300;

        // Create the Warrior instance
        this.character = new Archer(this, characterX, characterY, characterConfig);

        // Set up layer collisions
        const waterLayer = map.getLayer('Water');
        const treesLayer = map.getLayer('Trees');

        if (waterLayer && waterLayer.tilemapLayer) {
            waterLayer.tilemapLayer.setCollisionByExclusion([-1]);
            this.physics.add.collider(this.character, waterLayer.tilemapLayer);
        }

        if (treesLayer && treesLayer.tilemapLayer) {
            treesLayer.tilemapLayer.setCollisionByExclusion([-1]);
            this.physics.add.collider(this.character, treesLayer.tilemapLayer);
        }

        // Set physics world bounds
        this.physics.world.setBounds(0, 0, map.widthInPixels, map.heightInPixels);

        // Make camera follow the character
        this.cameras.main.startFollow(this.character, true);
    }

    update() {
        if (this.character) {
            this.character.update();
        }
    }
}

