import * as Phaser from 'phaser';

export interface KnightConfig {
    'body-legs': string;
    'body-torso': string;
    legs: string;
    feet: string;
    head: string;
    beard: string;
    helmet: string;
    armour: string;
    weapon: string;
    shield: string;
}

export class Knight extends Phaser.GameObjects.Container {
    bodyParts: Record<keyof KnightConfig, Phaser.GameObjects.Sprite>;
    cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
    wasd!: {
        W: Phaser.Input.Keyboard.Key;
        A: Phaser.Input.Keyboard.Key;
        S: Phaser.Input.Keyboard.Key;
        D: Phaser.Input.Keyboard.Key;
    };
    spaceKey!: Phaser.Input.Keyboard.Key;
    isAttacking: boolean = false;
    lastDirection: string = 'down';
    config: KnightConfig;

    constructor(scene: Phaser.Scene, x: number, y: number, config: KnightConfig) {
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
            shield: scene.add.sprite(0, 0, `${config.shield}-shield-walk`),
            weapon: scene.add.sprite(0, 0, `${config.weapon}-idle`),
        };

        // Add all sprites to the container
        this.add([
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
        const parts = Object.keys(this.config) as Array<keyof KnightConfig>;

        parts.forEach(part => {
            const spriteName = this.config[part];
            const spriteKey = part === 'legs' ? `${spriteName}-legs`
                : part === 'feet' ? `${spriteName}-feet`
                    : part === 'shield' ? `${spriteName}-shield`
                        : part === 'helmet' ? `${spriteName}-helmet`
                            : spriteName;

            // Walk animations
            this.createAnim(`${part}-walk-down`, `${spriteKey}-walk`, { start: 18, end: 26 }, 10, -1);
            this.createAnim(`${part}-walk-up`, `${spriteKey}-walk`, { start: 0, end: 8 }, 10, -1);
            this.createAnim(`${part}-walk-left`, `${spriteKey}-walk`, { start: 9, end: 17 }, 10, -1);
            this.createAnim(`${part}-walk-right`, `${spriteKey}-walk`, { start: 27, end: 35 }, 10, -1);

            // Idle animations
            let idleFrames;
            if (part === 'weapon' || part === 'shield' || part === 'armour') {
                idleFrames = {
                    up: { start: 0, end: 0 },
                    left: { start: 9, end: 9 },
                    down: { start: 18, end: 18 },
                    right: { start: 27, end: 27 }
                };
            } else {
                idleFrames = {
                    up: { start: 0, end: 1 },
                    left: { start: 2, end: 3 },
                    down: { start: 4, end: 5 },
                    right: { start: 6, end: 7 }
                };
            }

            const textureKey = (part === 'weapon' || part === 'shield' || part === 'armour') ? `${spriteKey}-walk` : `${spriteKey}-idle`;

            this.createAnim(`${part}-idle-down`, textureKey, idleFrames.down, 5, -1);
            this.createAnim(`${part}-idle-up`, textureKey, idleFrames.up, 5, -1);
            this.createAnim(`${part}-idle-left`, textureKey, idleFrames.left, 5, -1);
            this.createAnim(`${part}-idle-right`, textureKey, idleFrames.right, 5, -1);

            // Slash animations
            // Weapon slash uses larger frames
            const slashKey = `${spriteKey}-slash`;

            this.createAnim(`${part}-slash-down`, slashKey, { start: 12, end: 17 }, 15, 0);
            this.createAnim(`${part}-slash-up`, slashKey, { start: 0, end: 5 }, 15, 0);
            this.createAnim(`${part}-slash-left`, slashKey, { start: 6, end: 11 }, 15, 0);
            this.createAnim(`${part}-slash-right`, slashKey, { start: 18, end: 23 }, 15, 0);
        });
    }

    private createAnim(key: string, texture: string, frames: { start: number, end: number }, frameRate: number, repeat: number) {
        if (!this.scene.anims.exists(key)) {
            this.scene.anims.create({
                key,
                frames: this.scene.anims.generateFrameNumbers(texture, frames),
                frameRate,
                repeat
            });
        }
    }

    playAnimation(type: string, direction: string, force: boolean = false) {
        (Object.keys(this.bodyParts) as Array<keyof KnightConfig>).forEach(part => {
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
            moving = true;
        } else if (this.cursors.right.isDown || this.wasd.D.isDown) {
            body.setVelocityX(speed);
            moving = true;
        }

        if (this.cursors.up.isDown || this.wasd.W.isDown) {
            body.setVelocityY(-speed);
            moving = true;
        } else if (this.cursors.down.isDown || this.wasd.S.isDown) {
            body.setVelocityY(speed);
            moving = true;
        }

        // Determine facing direction based on mouse position
        const pointer = this.scene.input.activePointer;
        // World coordinates of the pointer (accounting for camera)
        const worldPoint = this.scene.cameras.main.getWorldPoint(pointer.x, pointer.y);

        const dx = worldPoint.x - this.x;
        const dy = worldPoint.y - this.y;

        // Simple 4-way direction logic based on dominant axis
        if (Math.abs(dx) > Math.abs(dy)) {
            direction = dx > 0 ? 'right' : 'left';
        } else {
            direction = dy > 0 ? 'down' : 'up';
        }

        this.lastDirection = direction;

        body.velocity.normalize().scale(speed);

        if (this.isAttacking && moving) {
            (['body-legs', 'legs', 'feet'] as const).forEach(part => {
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

        (Object.keys(this.bodyParts) as Array<keyof KnightConfig>).forEach(part => {
            const slashAnim = `${part}-slash-${this.lastDirection}`;
            this.bodyParts[part].play(slashAnim);
        });

        this.bodyParts['body-torso'].once('animationcomplete', () => {
            this.isAttacking = false;
        });
    }
}
