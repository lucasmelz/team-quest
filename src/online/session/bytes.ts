const TURN = Math.PI * 2;

/** Positions are sent in sixteenths of a pixel, up to 4,096 px. */
const PLACE_SCALE = 16;
/** Health is sent in eighths, up to 8,192. */
const HEALTH_SCALE = 8;

const limit = (value: number, most: number) =>
	Math.min(Math.max(Math.round(value), 0), most);

/** Writes numbers into bytes, one after the other. */
export const createWriter = (size: number) => {
	const view = new DataView(new ArrayBuffer(size));
	let at = 0;
	const uint8 = (value: number) => {
		view.setUint8(at, limit(value, 0xff));
		at += 1;
	};
	const uint16 = (value: number) => {
		view.setUint16(at, limit(value, 0xffff));
		at += 2;
	};
	return {
		uint8,
		uint16,
		uint32: (value: number) => {
			view.setUint32(at, limit(value, 0xffffffff));
			at += 4;
		},
		place: ({ x, y }: { x: number; y: number }) => {
			uint16(x * PLACE_SCALE);
			uint16(y * PLACE_SCALE);
		},
		/** Rounded up, so that only the dead have none. */
		health: (value: number) => uint16(Math.ceil(value * HEALTH_SCALE)),
		angle: (radians: number) => {
			view.setUint16(at, Math.round((radians / TURN) * 0x10000) & 0xffff);
			at += 2;
		},
		/** For drawing only: it is up to 0.7° off. */
		roughAngle: (radians: number) => {
			view.setUint8(at, Math.round((radians / TURN) * 0x100) & 0xff);
			at += 1;
		},
		/** Up to eight answers in one byte. */
		flags: (...flags: readonly boolean[]) =>
			uint8(flags.reduce((sum, flag, bit) => sum + (flag ? 2 ** bit : 0), 0)),
		/** One of a list, by its place there. */
		oneOf: <T>(options: readonly T[], value: T) => uint8(options.indexOf(value)),
		/** Everything written so far. */
		bytes: () => view.buffer.slice(0, at),
	};
};
export type Writer = ReturnType<typeof createWriter>;

/** Reads what a writer wrote. It throws a RangeError where the bytes end. */
export const createReader = (bytes: ArrayBuffer) => {
	const view = new DataView(bytes);
	let at = 0;
	const next = (size: number) => {
		at += size;
		return at - size;
	};
	const uint8 = () => view.getUint8(next(1));
	const uint16 = () => view.getUint16(next(2));
	/** From -π up to but not including π. */
	const turned = (part: number) => (part < 0.5 ? part : part - 1) * TURN;
	return {
		uint8,
		uint16,
		uint32: () => view.getUint32(next(4)),
		place: () => ({ x: uint16() / PLACE_SCALE, y: uint16() / PLACE_SCALE }),
		health: () => uint16() / HEALTH_SCALE,
		angle: () => turned(uint16() / 0x10000),
		roughAngle: () => turned(uint8() / 0x100),
		/** Whether each of the eight flags is set. */
		flags: () => {
			const byte = uint8();
			return (bit: number) => (byte & (2 ** bit)) !== 0;
		},
		oneOf: <T>(options: readonly T[]): T => {
			const index = uint8();
			if (index >= options.length) throw new RangeError("Not one of the options");
			return options[index] as T;
		},
	};
};
export type Reader = ReturnType<typeof createReader>;
