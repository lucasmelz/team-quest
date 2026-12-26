import { type ReactNode, useEffect, useRef, useState } from "react";
import { PixelIcon } from "../icons";

type CoverProps = {
	/** What a screen reader calls it. */
	label: string;
	/** Without it, only what is in the panel closes it. */
	onClose?: () => void;
	/** For a question that needs an answer: `alertdialog`. */
	role?: "dialog" | "alertdialog";
	/** The id of the text that says more. */
	describedBy?: string;
	/** Only needed for another place or size. */
	className?: string;
	children: ReactNode;
};

/**
 * A panel over the screen. A tap next to it closes it, and so does Escape. The
 * focus goes into it, and back to where it was.
 */
export const Cover = ({
	label,
	onClose,
	role = "dialog",
	describedBy,
	className,
	children,
}: CoverProps) => {
	const panelRef = useRef<HTMLElement>(null);
	const [before] = useState(() => document.activeElement);

	useEffect(() => {
		const panel = panelRef.current;
		// A field in it may have the focus already.
		if (!panel?.contains(document.activeElement)) panel?.focus();
		return () => {
			if (before instanceof HTMLElement) before.focus({ preventScroll: true });
		};
	}, [before]);

	return (
		<div
			className={`phone-cover ${className ?? ""}`}
			onClick={({ target, currentTarget }) => {
				if (target === currentTarget) onClose?.();
			}}
			onKeyDown={({ key }) => {
				if (key === "Escape") onClose?.();
			}}
		>
			<section
				ref={panelRef}
				className="phone-panel framed"
				role={role}
				aria-modal
				aria-label={label}
				aria-describedby={describedBy}
				tabIndex={-1}
			>
				{children}
			</section>
		</div>
	);
};

type PanelProps = Pick<CoverProps, "className" | "children"> & {
	title: string;
	onClose: () => void;
};

/** A panel with a title, and a button that closes it. */
export const Panel = ({ title, children, ...cover }: PanelProps) => (
	<Cover label={title} {...cover}>
		<div className="phone-panel-top">
			<h2>{title}</h2>
			<button
				type="button"
				className="phone-button framed"
				onClick={cover.onClose}
			>
				<PixelIcon name="x" />
				Close
			</button>
		</div>
		{children}
	</Cover>
);
