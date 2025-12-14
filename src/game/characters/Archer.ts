import { Scene } from 'phaser';

export interface ArcherConfig {
    'body-legs': string;
    'body-torso': string;
    legs: string;
    feet: string;
    head: string;
    beard: string;
    helmet: string;
    armour: string;
    bow: string;
    arrow?: string; // Optional, defaults to 'arrow'
}

export class Archer extends Phaser.GameObjects.Container {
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
    config: ArcherConfig;

    constructor(scene: Scene, x: number, y: number, config: ArcherConfig) {
        super(scene, x, y);
        this.config = config;

        // Create sprites for each body part in the correct z-order
        this.bodyParts = {
            'body-legs': scene.add.sprite(0, 0, `${config['body-legs']}-idle`),
            'body-torso': scene.add.sprite(0, 0, `${config['body-torso']}-idle`),
            legs: scene.add.sprite(0, 0, `${config.legs}-legs-idle`),
            feet: scene.add.sprite(0, 0, `${config.feet}-feet-idle`),
            armour: scene.add.sprite(0, 0, `${config.armour}-idle`),
            head: scene.add.sprite(0, 0, `${config.head}-idle`),
            beard: scene.add.sprite(0, 0, `${config.beard}-idle`),
            helmet: scene.add.sprite(0, 0, `${config.helmet}-helmet-idle`),
            bow: scene.add.sprite(0, 0, `${config.bow}-idle`),
            arrow: scene.add.sprite(0, 0, 'arrow-shoot'), // Use shoot sprite as base (will be hidden)
        };

        this.bodyParts.arrow.setVisible(false);

        // Add all sprites to the container
        this.add([
            this.bodyParts.bow,
            this.bodyParts['body-legs'],
            this.bodyParts['body-torso'],
            this.bodyParts.legs,
            this.bodyParts.feet,
            this.bodyParts.armour,
            this.bodyParts.head,
            this.bodyParts.beard,
            this.bodyParts.helmet,
            this.bodyParts.arrow,
        ]);

        // Enable physics
        scene.physics.add.existing(this);
        const body = this.body as Phaser.Physics.Arcade.Body;
        body.setSize(32, 32);
        body.setOffset(-16, 16);
        body.setCollideWorldBounds(true);

        this.initAnimations();
        this.setupInput();

        // Play initial idle animation
        this.playAnimation('idle', 'down');

        scene.add.existing(this);
    }

    private setupInput() {
        if (this.scene.input.keyboard) {
            this.cursors = this.scene.input.keyboard.createCursorKeys();
            this.wasd = this.scene.input.keyboard.addKeys('W,S,A,D') as any;
            this.spaceKey = this.scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);

            this.scene.input.on('pointerdown', () => {
                this.triggerAttack();
            });
        }
    }

    private initAnimations() {
        const parts = Object.keys(this.bodyParts) as Array<keyof ArcherConfig>;

        parts.forEach(part => {
            // Handle optional arrow part which might not be in config
            const spriteName = this.config[part] || (part === 'arrow' ? 'arrow' : '');

            // Skip if no sprite name and not arrow (though arrow is handled above)
            if (!spriteName && part !== 'arrow') return;

            const spriteKey = part === 'legs' ? `${spriteName}-legs`
                : part === 'feet' ? `${spriteName}-feet`
                    : part === 'helmet' ? `${spriteName}-helmet`
                        : part === 'arrow' ? 'arrow' // Special case for arrow
                            : spriteName;

            // Walk animations
            if (part === 'bow') {
                // Bow walk sheet has 13 frames per row (stride 13)
                // Row 0 (up): 0-8
                // Row 1 (left): 13-21
                // Row 2 (down): 26-34
                // Row 3 (right): 39-47
                this.createAnim(`${part}-walk-down`, `${spriteKey}-walk`, { start: 26, end: 34 }, 10, -1);
                this.createAnim(`${part}-walk-up`, `${spriteKey}-walk`, { start: 0, end: 8 }, 10, -1);
                this.createAnim(`${part}-walk-left`, `${spriteKey}-walk`, { start: 13, end: 21 }, 10, -1);
                this.createAnim(`${part}-walk-right`, `${spriteKey}-walk`, { start: 39, end: 47 }, 10, -1);
            } else {
                // Standard 9-frame stride
                this.createAnim(`${part}-walk-down`, `${spriteKey}-walk`, { start: 18, end: 26 }, 10, -1);
                this.createAnim(`${part}-walk-up`, `${spriteKey}-walk`, { start: 0, end: 8 }, 10, -1);
                this.createAnim(`${part}-walk-left`, `${spriteKey}-walk`, { start: 9, end: 17 }, 10, -1);
                this.createAnim(`${part}-walk-right`, `${spriteKey}-walk`, { start: 27, end: 35 }, 10, -1);
            }

            // Idle animations
            let idleFrames;
            if (part === 'bow' || part === 'armour' || part === 'arrow') {
                if (part === 'bow') {
                    // Bow uses walk sheet (13-stride) for idle
                    idleFrames = {
                        up: { start: 0, end: 0 },
                        left: { start: 13, end: 13 },
                        down: { start: 26, end: 26 },
                        right: { start: 39, end: 39 }
                    };
                } else if (part === 'arrow') {
                    // Arrow doesn't really have idle, but we define it to avoid errors if triggered
                    // We'll use the shoot sheet as base since we don't have walk
                    idleFrames = {
                        up: { start: 0, end: 0 },
                        left: { start: 0, end: 0 }, // Just dummy frames
                        down: { start: 0, end: 0 },
                        right: { start: 0, end: 0 }
                    };
                } else {
                    // Armour/Weapon using walk sheet (9-stride)
                    idleFrames = {
                        up: { start: 0, end: 0 },
                        left: { start: 9, end: 9 },
                        down: { start: 18, end: 18 },
                        right: { start: 27, end: 27 }
                    };
                }
            } else {
                idleFrames = {
                    up: { start: 0, end: 1 },
                    left: { start: 2, end: 3 },
                    down: { start: 4, end: 5 },
                    right: { start: 6, end: 7 }
                };
            }

            const textureKey = (part === 'bow' || part === 'armour') ? `${spriteKey}-walk` : `${spriteKey}-idle`;

            this.createAnim(`${part}-idle-down`, textureKey, idleFrames.down, 5, -1);
            this.createAnim(`${part}-idle-up`, textureKey, idleFrames.up, 5, -1);
            this.createAnim(`${part}-idle-left`, textureKey, idleFrames.left, 5, -1);
            this.createAnim(`${part}-idle-right`, textureKey, idleFrames.right, 5, -1);

            // Stick to shoot animations for arrow, we can ignore slashes for it
            if (part === 'arrow') {
                const shootKey = 'arrow-shoot';
                this.createAnim(`${part}-shoot-up`, shootKey, { start: 0, end: 12 }, 15, 0);
                this.createAnim(`${part}-shoot-left`, shootKey, { start: 13, end: 25 }, 15, 0);
                this.createAnim(`${part}-shoot-down`, shootKey, { start: 26, end: 38 }, 15, 0);
                this.createAnim(`${part}-shoot-right`, shootKey, { start: 39, end: 51 }, 15, 0);
                return; // Skip other animations for arrow
            }

            // Slash animations (if needed, but mainly shoot for Archer)
            // Weapon slash uses larger frames
            const slashKey = `${spriteKey}-slash`;

            this.createAnim(`${part}-slash-down`, slashKey, { start: 12, end: 17 }, 15, 0);
            this.createAnim(`${part}-slash-up`, slashKey, { start: 0, end: 5 }, 15, 0);
            this.createAnim(`${part}-slash-left`, slashKey, { start: 6, end: 11 }, 15, 0);
            this.createAnim(`${part}-slash-right`, slashKey, { start: 18, end: 23 }, 15, 0);

            // Shoot animations (13 frames per row)
            // Row 0 (up): 0-12
            // Row 1 (left): 13-25
            // Row 2 (down): 26-38
            // Row 3 (right): 39-51
            const shootKey = `${spriteKey}-shoot`;

            this.createAnim(`${part}-shoot-up`, shootKey, { start: 0, end: 12 }, 15, 0);
            this.createAnim(`${part}-shoot-left`, shootKey, { start: 13, end: 25 }, 15, 0);
            this.createAnim(`${part}-shoot-down`, shootKey, { start: 26, end: 38 }, 15, 0);
            this.createAnim(`${part}-shoot-right`, shootKey, { start: 39, end: 51 }, 15, 0);
        });
    }

    private createAnim(key: string, texture: string, frames: { start: number, end: number }, frameRate: number, repeat: number) {
        if (!this.scene.anims.exists(key) && this.scene.textures.exists(texture)) {
            this.scene.anims.create({
                key,
                frames: this.scene.anims.generateFrameNumbers(texture, frames),
                frameRate,
                repeat
            });
            console.log(`Created animation: ${key} from ${texture}`);
        } else if (!this.scene.textures.exists(texture)) {
            console.warn(`Texture not found: ${texture} for anim ${key}`);
        }
    }

    playAnimation(type: string, direction: string, force: boolean = false) {
        Object.keys(this.bodyParts).forEach(part => {
            // For body parts that shouldn't slash when moving + attacking (not applicable in this current logic, 
            // but keeping the loop simple)
            const animKey = `${part}-${type}-${direction}`;
            if (this.bodyParts[part].anims.currentAnim?.key !== animKey || force) {
                this.bodyParts[part].play(animKey, true);
            }
        });
    }

    update() {
        if (!this.cursors || !this.wasd) return;

        const body = this.body as Phaser.Physics.Arcade.Body;

        if (Phaser.Input.Keyboard.JustDown(this.spaceKey) && !this.isAttacking) {
            this.triggerAttack();
        }

        body.setVelocity(0);

        const speed = 150;
        let moving = false;
        let direction = this.lastDirection;

        if (this.cursors.left.isDown || this.wasd.A.isDown) {
            body.setVelocityX(-speed);
            direction = 'left';
            moving = true;
        } else if (this.cursors.right.isDown || this.wasd.D.isDown) {
            body.setVelocityX(speed);
            direction = 'right';
            moving = true;
        }

        if (this.cursors.up.isDown || this.wasd.W.isDown) {
            body.setVelocityY(-speed);
            direction = 'up';
            moving = true;
        } else if (this.cursors.down.isDown || this.wasd.S.isDown) {
            body.setVelocityY(speed);
            direction = 'down';
            moving = true;
        }

        if (moving) {
            this.lastDirection = direction;
        }

        body.velocity.normalize().scale(speed);

        if (this.isAttacking && moving) {
            ['body-legs', 'legs', 'feet'].forEach(part => {
                const animKey = `${part}-walk-${direction}`;
                if (this.bodyParts[part].anims.currentAnim?.key !== animKey) {
                    this.bodyParts[part].play(animKey, true);
                }
            });
        } else if (!this.isAttacking) {
            const animState = moving ? 'walk' : 'idle';
            this.playAnimation(animState, direction);
        }
    }

    triggerAttack() {
        if (this.isAttacking) return;

        this.isAttacking = true;

        Object.keys(this.bodyParts).forEach(part => {
            const shootAnim = `${part}-shoot-${this.lastDirection}`;
            // Check if animation exists before playing
            if (this.scene.anims.exists(shootAnim)) {
                this.bodyParts[part].play(shootAnim);
                if (part === 'arrow') {
                    console.log('Showing arrow and playing anim:', shootAnim);
                    this.bodyParts[part].setVisible(true);
                }
            } else {
                // Fallback to idle for parts that don't have shoot animation (e.g. head, beard, helmet)
                // This prevents the "undefined duration" crash
                const idleAnim = `${part}-idle-${this.lastDirection}`;
                if (this.scene.anims.exists(idleAnim)) {
                    this.bodyParts[part].play(idleAnim);
                }
            }
        });

        this.bodyParts['body-torso'].once('animationcomplete', () => {
            this.isAttacking = false;
            console.log('Attack complete, hiding arrow');
            this.bodyParts.arrow.setVisible(false);
        });
    }
}
