import * as Phaser from "phaser";
import type { MatchEvent, MatchState } from "../../sim/state";
import {
	type PlayingSound,
	type Sound,
	chooseSounds,
	soundsOf,
} from "./chooseSounds";
import { isMuted, onMuteChange } from "./mute";
import { createTurns, soundKey } from "./sounds";

/** How much higher or lower a sound can be, so that no two are quite the same. */
const PITCH_CHANGE = 0.06;

/** What is left of the volume after the limiter. */
const MASTER_VOLUME = 0.6;

/** Turns the peaks down when many sounds come together. */
const addLimiter = ({
	context,
	masterVolumeNode,
}: Phaser.Sound.WebAudioSoundManager) => {
	const limiter = context.createDynamicsCompressor();
	limiter.threshold.value = -12;
	limiter.knee.value = 6;
	limiter.ratio.value = 20;
	limiter.attack.value = 0.002;
	limiter.release.value = 0.15;
	const output = context.createGain();
	output.gain.value = MASTER_VOLUME;
	masterVolumeNode.disconnect();
	masterVolumeNode.connect(limiter).connect(output).connect(context.destination);
};

/** Plays the sounds of a match. `chooseSounds.ts` decides which. */
export class SoundPlayer {
	/** Null in a browser that can't play sounds this way. The match is silent then. */
	private readonly manager: Phaser.Sound.WebAudioSoundManager | null;
	private readonly loaded: Phaser.Cache.BaseCache;
	private readonly nextFile = createTurns();
	private playing: PlayingSound[] = [];
	private before: MatchState | null = null;

	constructor(scene: Phaser.Scene) {
		const { sound, cache, game } = scene;
		this.loaded = cache.audio;
		this.manager =
			sound instanceof Phaser.Sound.WebAudioSoundManager ? sound : null;
		if (!this.manager) return;
		addLimiter(this.manager);
		// Phaser would stop in the middle of a sound when the window loses the focus,
		// and play the rest when it is back. A hidden tab starts none anyway.
		sound.pauseOnBlur = false;
		sound.mute = isMuted();
		const stopListening = onMuteChange(() => {
			sound.mute = isMuted();
		});
		game.events.once(Phaser.Core.Events.DESTROY, stopListening);
	}

	/** Plays what happened up to `state`. It has to hear of every state shown. */
	play(events: readonly MatchEvent[], state: MatchState, playerId: number) {
		const { before, manager } = this;
		this.before = state;
		// Before the first click or key, the browser allows no sound. It would keep
		// them all and play them at once later.
		if (!manager || manager.context.state !== "running") return;
		const now = manager.context.currentTime;
		this.playing = this.playing.filter(({ end }) => end > now);
		const sounds = soundsOf(events, { before, state, playerId });
		for (const sound of chooseSounds(sounds, this.playing, now)) {
			this.start(manager, sound, now);
		}
	}

	private start(
		manager: Phaser.Sound.WebAudioSoundManager,
		{ name, volume, rank, delay }: Sound,
		now: number,
	) {
		const key = soundKey(this.nextFile(name));
		const buffer = this.loaded.get(key) as AudioBuffer | undefined;
		// It didn't load. The match goes on without it.
		if (!buffer) return;
		const rate = 1 + (Math.random() * 2 - 1) * PITCH_CHANGE;
		manager.play(key, { volume, rate, delay });
		const end = now + delay + buffer.duration / rate;
		this.playing.push({ name, rank, start: now, end });
	}
}
