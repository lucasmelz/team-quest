import * as Phaser from 'phaser';

export class Arrow extends Phaser.Physics.Arcade.Sprite {
    speed: number = 400;

    constructor(scene: Phaser.Scene, x: number, y: number) {
        super(scene, x, y, 'arrow-projectile');

        scene.add.existing(this);
        scene.physics.add.existing(this);

        // Adjust size/offset FIRST before physics calculations to be safe
        this.body!.setSize(32, 10);
        this.body!.setOffset(16, 27);
    }

    fire(targetX: number, targetY: number) {
        // Calculate angle to target
        const angle = Phaser.Math.Angle.Between(this.x, this.y, targetX, targetY);

        // precise rotation
        this.setRotation(angle);

        // Calculate velocity vector manually and set it
        const velocity = new Phaser.Math.Vector2();
        this.scene.physics.velocityFromRotation(angle, this.speed, velocity);

        this.setVelocity(velocity.x, velocity.y);
    }

    update(_time: number, _delta: number) {
        // Destroy if out of bounds (with some buffer)
        if (!this.scene.cameras.main.worldView.contains(this.x, this.y)) {
            // Add a small buffer so it doesn't disappear immediately at the edge
            const buffer = 100;
            const cam = this.scene.cameras.main;
            if (this.x < cam.scrollX - buffer ||
                this.x > cam.scrollX + cam.width + buffer ||
                this.y < cam.scrollY - buffer ||
                this.y > cam.scrollY + cam.height + buffer) {
                this.destroy();
            }
        }
    }
}
