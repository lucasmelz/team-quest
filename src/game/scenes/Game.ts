import { Scene } from 'phaser';

export class Game extends Scene {
    camera: Phaser.Cameras.Scene2D.Camera;
    background: Phaser.GameObjects.Image;
    msg_text: Phaser.GameObjects.Text;
    character: Phaser.GameObjects.Container;
    bodyParts: { [key: string]: Phaser.GameObjects.Sprite };
    cursors: Phaser.Types.Input.Keyboard.CursorKeys;
    wasd: {
        W: Phaser.Input.Keyboard.Key;
        A: Phaser.Input.Keyboard.Key;
        S: Phaser.Input.Keyboard.Key;
        D: Phaser.Input.Keyboard.Key;
    };
    spaceKey: Phaser.Input.Keyboard.Key;
    isAttacking: boolean = false;
    lastDirection: string = 'down';

    constructor() {
        super('Game');
    }

    create() {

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
        const characterConfig = {
            'body-legs': 'body-legs',   // male body legs (split for independent animation)
            'body-torso': 'body-torso', // male body torso (split for independent animation)
            legs: 'plate',      // pants/leg armour (options: bronze, gold, plate, shorts)
            feet: 'plate',     // shoes/boots (options: boot, bronze, gold, gold-sandals, plate)
            head: 'head',      // human male head
            beard: 'beard',     // dark brown beard
            helmet: 'chainmail',    // helmet (options: bronze, chainmail, gold, legion, morion, plate)
            armour: 'chainmail',  // armour (options: chainmail, plate, bronze, legion, gold)
            weapon: 'mace',  // weapon
            shield: 'crusader',  // shield (options: crusader, gold, spartan, wooden)
        };

        // Character position on the map
        const characterX = 400;
        const characterY = 300;

        // Create a container to hold all character sprite layers
        this.character = this.add.container(characterX, characterY);

        // Create sprites for each body part in the correct z-order
        // The order matters: body parts drawn first appear behind parts drawn later
        // Body is split into legs and torso for independent animation
        this.bodyParts = {
            'body-legs': this.add.sprite(0, 0, `${characterConfig['body-legs']}-idle`),
            'body-torso': this.add.sprite(0, 0, `${characterConfig['body-torso']}-idle`),
            legs: this.add.sprite(0, 0, `${characterConfig.legs}-legs-idle`),
            feet: this.add.sprite(0, 0, `${characterConfig.feet}-feet-idle`),
            armour: this.add.sprite(0, 0, `${characterConfig.armour}-idle`),
            head: this.add.sprite(0, 0, `${characterConfig.head}-idle`),
            beard: this.add.sprite(0, 0, `${characterConfig.beard}-idle`),
            helmet: this.add.sprite(0, 0, `${characterConfig.helmet}-helmet-idle`),
            shield: this.add.sprite(0, 0, `${characterConfig.shield}-shield-walk`),
            weapon: this.add.sprite(0, 0, `${characterConfig.weapon}-idle`),
        };

        // Add all sprites to the container (order determines z-index)
        // Body legs first, then torso, then other parts
        this.character.add([
            this.bodyParts['body-legs'],
            this.bodyParts['body-torso'],
            this.bodyParts.legs,
            this.bodyParts.feet,
            this.bodyParts.armour,
            this.bodyParts.head,
            this.bodyParts.beard,
            this.bodyParts.helmet,
            this.bodyParts.shield,
            this.bodyParts.weapon,
        ]);

        // Enable physics on the character container
        this.physics.add.existing(this.character);
        const body = this.character.body as Phaser.Physics.Arcade.Body;

        // Set hitbox size (smaller than sprite for better feel)
        body.setSize(32, 32);
        body.setOffset(-16, 16); // Center the hitbox

        // Prevent character from walking off the map
        body.setCollideWorldBounds(true);

        // Create animations for  each body part
        // LPC walk sprites: 9 frames per row, 4 rows (up, left, down, right)
        // Row 0 (up): frames 0-8
        // Row 1 (left): frames 9-17
        // Row 2 (down): frames 18-26
        // Row 3 (right): frames 27-35

        // LPC idle sprites: 2 frames per row, 4 rows
        // Row 0 (up): frames 0-1
        // Row 1 (left): frames 2-3
        // Row 2 (down): frames 4-5
        // Row 3 (right): frames 6-7

        (Object.keys(characterConfig) as Array<keyof typeof characterConfig>).forEach(part => {
            const spriteName = characterConfig[part];
            // For legs, feet, shield, and helmet, append suffix to differentiate from other parts
            const spriteKey = part === 'legs' ? `${spriteName}-legs`
                : part === 'feet' ? `${spriteName}-feet`
                    : part === 'shield' ? `${spriteName}-shield`
                        : part === 'helmet' ? `${spriteName}-helmet`
                            : spriteName;

            // Walk animations for all 4 directions
            this.anims.create({
                key: `${part}-walk-down`,
                frames: this.anims.generateFrameNumbers(`${spriteKey}-walk`, { start: 18, end: 26 }),
                frameRate: 10,
                repeat: -1
            });

            this.anims.create({
                key: `${part}-walk-up`,
                frames: this.anims.generateFrameNumbers(`${spriteKey}-walk`, { start: 0, end: 8 }),
                frameRate: 10,
                repeat: -1
            });

            this.anims.create({
                key: `${part}-walk-left`,
                frames: this.anims.generateFrameNumbers(`${spriteKey}-walk`, { start: 9, end: 17 }),
                frameRate: 10,
                repeat: -1
            });

            this.anims.create({
                key: `${part}-walk-right`,
                frames: this.anims.generateFrameNumbers(`${spriteKey}-walk`, { start: 27, end: 35 }),
                frameRate: 10,
                repeat: -1
            });

            // Idle animations for all 4 directions
            // Special handling for weapon, shield, and armour to ensure consistent positioning
            // We use the first frame of each walk row as the idle frame
            let idleFrames;
            if (part === 'weapon' || part === 'shield' || part === 'armour') {
                idleFrames = {
                    up: { start: 0, end: 0 },
                    left: { start: 9, end: 9 },
                    down: { start: 18, end: 18 },
                    right: { start: 27, end: 27 }
                };
            } else {
                // Standard LPC idle sheet frames for body parts
                idleFrames = {
                    up: { start: 0, end: 1 },
                    left: { start: 2, end: 3 },
                    down: { start: 4, end: 5 },
                    right: { start: 6, end: 7 }
                };
            }

            // Note: For weapon, shield, and armour, we are using the 'walk' spritesheet for idle
            // But the loader loaded them as 'part-idle' (which might be the wrong file for shield)
            // We need to ensure 'shield-idle' refers to the walk sheet OR use 'shield-walk' for the animation

            // Actually, for weapon I copied walk.png to idle.png.
            // For shield, I haven't done that. 'shield-idle' is still the small file.
            // So if I use frame 18 on 'shield-idle' (small file), it will crash or show wrong frame.

            // I should change the texture key to use '-walk' for weapon, shield, and armour idle animations
            // IF I want to use the walk sheet.

            const textureKey = (part === 'weapon' || part === 'shield' || part === 'armour') ? `${spriteKey}-walk` : `${spriteKey}-idle`;

            this.anims.create({
                key: `${part}-idle-down`,
                frames: this.anims.generateFrameNumbers(textureKey, idleFrames.down),
                frameRate: 5,
                repeat: -1
            });

            this.anims.create({
                key: `${part}-idle-up`,
                frames: this.anims.generateFrameNumbers(textureKey, idleFrames.up),
                frameRate: 5,
                repeat: -1
            });

            this.anims.create({
                key: `${part}-idle-left`,
                frames: this.anims.generateFrameNumbers(textureKey, idleFrames.left),
                frameRate: 5,
                repeat: -1
            });

            this.anims.create({
                key: `${part}-idle-right`,
                frames: this.anims.generateFrameNumbers(textureKey, idleFrames.right),
                frameRate: 5,
                repeat: -1
            });
        });

        // Create slash animations (6 frames per row)
        // Slash sprites: 384x256 = 6 frames x 4 rows
        // Row 0 (up): frames 0-5
        // Row 1 (left): frames 6-11
        // Row 2 (down): frames 12-17
        // Row 3 (right): frames 18-23
        (Object.keys(characterConfig) as Array<keyof typeof characterConfig>).forEach(part => {
            const spriteName = characterConfig[part];
            // For legs, feet, shield, and helmet, append suffix to differentiate from other parts
            const spriteKey = part === 'legs' ? `${spriteName}-legs`
                : part === 'feet' ? `${spriteName}-feet`
                    : part === 'shield' ? `${spriteName}-shield`
                        : part === 'helmet' ? `${spriteName}-helmet`
                            : spriteName;

            this.anims.create({
                key: `${part}-slash-down`,
                frames: this.anims.generateFrameNumbers(`${spriteKey}-slash`, { start: 12, end: 17 }),
                frameRate: 15,
                repeat: 0  // Play once
            });

            this.anims.create({
                key: `${part}-slash-up`,
                frames: this.anims.generateFrameNumbers(`${spriteKey}-slash`, { start: 0, end: 5 }),
                frameRate: 15,
                repeat: 0
            });

            this.anims.create({
                key: `${part}-slash-left`,
                frames: this.anims.generateFrameNumbers(`${spriteKey}-slash`, { start: 6, end: 11 }),
                frameRate: 15,
                repeat: 0
            });

            this.anims.create({
                key: `${part}-slash-right`,
                frames: this.anims.generateFrameNumbers(`${spriteKey}-slash`, { start: 18, end: 23 }),
                frameRate: 15,
                repeat: 0
            });
        });

        // Play initial idle animation facing down for all parts
        Object.keys(this.bodyParts).forEach(part => {
            this.bodyParts[part].play(`${part}-idle-down`);
        });

        // Set up keyboard inputs
        if (this.input.keyboard) {
            this.cursors = this.input.keyboard.createCursorKeys();
            this.wasd = this.input.keyboard.addKeys('W,S,A,D') as any;
            this.spaceKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
        }

        // Set up mouse click for attack
        this.input.on('pointerdown', () => {
            this.triggerAttack();
        });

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
        if (!this.character || !this.cursors || !this.wasd) return;

        const body = this.character.body as Phaser.Physics.Arcade.Body;

        // Check for attack input
        if (Phaser.Input.Keyboard.JustDown(this.spaceKey) && !this.isAttacking) {
            this.triggerAttack();
        }


        // Stop movement by default
        body.setVelocity(0);

        const speed = 150;
        let moving = false;
        let direction = this.lastDirection; // Use last direction as default

        // Handle horizontal movement
        if (this.cursors.left.isDown || this.wasd.A.isDown) {
            body.setVelocityX(-speed);
            direction = 'left';
            moving = true;
        } else if (this.cursors.right.isDown || this.wasd.D.isDown) {
            body.setVelocityX(speed);
            direction = 'right';
            moving = true;
        }

        // Handle vertical movement
        if (this.cursors.up.isDown || this.wasd.W.isDown) {
            body.setVelocityY(-speed);
            direction = 'up';
            moving = true;
        } else if (this.cursors.down.isDown || this.wasd.S.isDown) {
            body.setVelocityY(speed);
            direction = 'down';
            moving = true;
        }

        // Update last direction if moving
        if (moving) {
            this.lastDirection = direction;
        }

        // Normalize velocity for diagonal movement
        body.velocity.normalize().scale(speed);

        // Play appropriate animation for all body parts
        // When attacking, handle legs and torso/arms independently
        if (this.isAttacking && moving) {
            // When attacking while moving: legs walk, torso/arms/weapon slash
            // Only update walk animation for legs and feet
            ['body-legs', 'legs', 'feet'].forEach(part => {
                const animKey = `${part}-walk-${direction}`;
                if (this.bodyParts[part].anims.currentAnim?.key !== animKey) {
                    this.bodyParts[part].play(animKey, true);
                }
            });
            // Torso, head, arms, weapon, shield, beard continue slashing (don't interrupt)
        } else if (!this.isAttacking) {
            // When not attacking: all parts animate together
            const animState = moving ? 'walk' : 'idle';
            Object.keys(this.bodyParts).forEach(part => {
                const animKey = `${part}-${animState}-${direction}`;
                if (this.bodyParts[part].anims.currentAnim?.key !== animKey) {
                    this.bodyParts[part].play(animKey, true);
                }
            });
        }
        // When attacking while idle: all parts stay in slash (handled by triggerAttack)
    }

    triggerAttack() {
        if (this.isAttacking) return;

        this.isAttacking = true;

        // Play slash animation for all body parts
        Object.keys(this.bodyParts).forEach(part => {
            const slashAnim = `${part}-slash-${this.lastDirection}`;
            this.bodyParts[part].play(slashAnim);
        });

        // Listen for animation complete on body-torso (as reference for all parts)
        this.bodyParts['body-torso'].once('animationcomplete', () => {
            this.isAttacking = false;

            // Don't force return to idle - let the update loop handle it
            // This allows smooth transition based on current movement state
        });
    }
}
