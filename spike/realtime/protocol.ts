// The two binary messages. State is padded with noise up to the size under
// test; only its header means anything.

type State = {
	seq: number;
	recording: boolean;
	hostHidden: boolean;
	/** The last input the Host had from this Guest, 0 if none. */
	inputSeq: number;
	/** That input's `sentAt`, on the Guest's clock. */
	inputSentAt: number;
	/** How long the Host held it before this state went out, in ms. */
	heldFor: number;
};
type Input = { seq: number; sentAt: number };

const stateHeader = 25;
const inputSize = 24;

const encodeState = (state: State, size: number): ArrayBuffer => {
	const bytes = new Uint8Array(Math.max(size, stateHeader));
	crypto.getRandomValues(bytes.subarray(stateHeader));
	const view = new DataView(bytes.buffer);
	view.setUint8(0, (state.recording ? 1 : 0) | (state.hostHidden ? 2 : 0));
	view.setUint32(1, state.seq);
	view.setUint32(5, state.inputSeq);
	view.setFloat64(9, state.inputSentAt);
	view.setFloat64(17, state.heldFor);
	return bytes.buffer;
};

const decodeState = (buffer: ArrayBuffer): State => {
	const view = new DataView(buffer);
	const flags = view.getUint8(0);
	return {
		seq: view.getUint32(1),
		recording: (flags & 1) !== 0,
		hostHidden: (flags & 2) !== 0,
		inputSeq: view.getUint32(5),
		inputSentAt: view.getFloat64(9),
		heldFor: view.getFloat64(17),
	};
};

const encodeInput = ({ seq, sentAt }: Input): ArrayBuffer => {
	const view = new DataView(new ArrayBuffer(inputSize));
	view.setUint32(0, seq);
	view.setFloat64(4, sentAt);
	return view.buffer as ArrayBuffer;
};

const decodeInput = (buffer: ArrayBuffer): Input => {
	const view = new DataView(buffer);
	return { seq: view.getUint32(0), sentAt: view.getFloat64(4) };
};

export { decodeInput, decodeState, encodeInput, encodeState };
