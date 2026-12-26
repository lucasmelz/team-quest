import { useCallback, useEffect, useState } from "react";
import { GearOrders } from "../../game/input/GearOrders";
import { TapButton } from "../../game/input/TapButton";
import { gearIconOf } from "../../game/icons";
import { type GearOffer, gearNames, gearOffer } from "../../game/match/gearTexts";
import type { MatchFrame, PhoneLink } from "../../game/phoneLink";
import { isInBase } from "../../sim/combat";
import { GEAR_SLOTS } from "../../sim/gear";
import type { GearSlot, Tier } from "../../sim/state";
import type { Point } from "../../sim/tileGrid";
import { CoinIcon } from "../icons";
import "./gear.css";
import { useLetGo } from "./useLetGo";
import { useScreen } from "./useScreen";
import { useTouches } from "./useTouches";
import { useWatched } from "./useWatched";

/** A touch counts this far outside too, so that none falls between two. In px. */
const AROUND = 6;
/**
 * A button does nothing until it has been there for this long, in ms. The finger
 * was on its way to something else, such as the joystick or the tier before.
 */
export const SEEN_AFTER = 300;

const TIERS: readonly Tier[] = [1, 2, 3];

const baseOf = ({ hero, map }: MatchFrame) => map.teams[hero.team].base;

/** Something about the next tier. Each is a plain value, see `useWatched`. */
const useOffer = <Part,>(
	{ frame }: PhoneLink,
	slot: GearSlot,
	select: (offer: GearOffer) => Part,
) =>
	useWatched(
		frame,
		(shown) => shown && select(gearOffer(shown.hero, slot, baseOf(shown))),
	);

type GearButtonProps = {
	link: PhoneLink;
	slot: GearSlot;
	/** What the Hero has now. The button is another one for every tier. */
	tier: Tier;
	orders: GearOrders;
	isBlocked: boolean;
};

const GearButton = ({ link, slot, tier, orders, isBlocked }: GearButtonProps) => {
	const { frame, touch, gearProblem } = link;
	const [button] = useState(() => {
		const since = performance.now();
		let element: HTMLElement | null = null;
		const tap = new TapButton({
			contains: ({ x, y }: Point) => {
				if (!element) return false;
				const { left, right, top, bottom } = element.getBoundingClientRect();
				return (
					x >= left - AROUND &&
					x <= right + AROUND &&
					y >= top - AROUND &&
					y <= bottom + AROUND
				);
			},
			canPress: () => {
				const shown = frame.get();
				return (
					shown !== null &&
					performance.now() - since >= SEEN_AFTER &&
					!orders.isWaiting(shown.hero, slot)
				);
			},
			onTap: () => {
				const shown = frame.get();
				if (!shown || shown.hero.gear[slot] !== tier) return;
				const problem = orders.order(shown.hero, slot, baseOf(shown));
				if (problem) {
					gearProblem.show(problem);
				} else {
					gearProblem.clear();
					touch.buy(slot);
				}
			},
		});
		return {
			tap,
			keep: (kept: HTMLElement | null) => {
				element = kept;
			},
		};
	});
	const followTouches = useTouches(button.tap);
	const ref = useCallback(
		(element: HTMLElement | null) => {
			button.keep(element);
			return followTouches(element);
		},
		[button, followTouches],
	);
	useLetGo(button.tap.letGo, isBlocked);

	const isTouched = useWatched(button.tap.isPressed, (pressed) => pressed);
	const price = useOffer(link, slot, (offer) => offer.price);
	const missing = useOffer(link, slot, (offer) => offer.missing) ?? 0;
	const canBuy = useOffer(link, slot, (offer) => offer.canBuy) ?? false;
	const isWaiting = useWatched(
		frame,
		(shown) => shown !== null && orders.isWaiting(shown.hero, slot),
	);
	const icon = useWatched(
		frame,
		(shown) => shown && gearIconOf(shown.hero.heroClass, slot, shown.hero.gear),
	);

	const name = gearNames[slot];
	const item = name.toLowerCase();
	const label =
		price === null
			? `Best ${item}`
			: missing > 0
				? `Next ${item}, ${missing} gold short`
				: `Buy the next ${item} for ${price} gold`;
	const look = [canBuy && "can-buy", (isTouched || isWaiting) && "pressed"];
	return (
		<button
			ref={ref}
			type="button"
			aria-label={label}
			className={["gear-button framed", ...look].filter(Boolean).join(" ")}
		>
			<img src={`assets/${icon}.png`} alt="" width={32} height={32} />
			<span className="gear-texts">
				<span>{name}</span>
				{price === null ? (
					<span className="gear-best">Best</span>
				) : missing > 0 ? (
					<span className="gear-short">{missing} short</span>
				) : (
					<span className="gear-price">
						<CoinIcon />
						{price}
					</span>
				)}
				<span className="gear-tiers">
					{TIERS.map((each) => (
						<i key={each} className={each <= tier ? "has" : undefined} />
					))}
				</span>
			</span>
		</button>
	);
};

type SlotProps = Omit<GearButtonProps, "tier">;

/** A new button for each tier, so that no touch goes from one to the next. */
const Slot = (props: SlotProps) => {
	const tier = useWatched(
		props.link.frame,
		(shown) => shown?.hero.gear[props.slot] ?? 0,
	);
	return <GearButton key={tier} {...props} tier={tier} />;
};

const Shop = (props: Omit<SlotProps, "slot">) => {
	const { gearProblem } = props.link;
	const { small } = useScreen();
	// What was missing doesn't matter any more on the way out.
	useEffect(() => () => gearProblem.clear(), [gearProblem]);
	return (
		<div
			className={small ? "gear-buttons small" : "gear-buttons"}
			role="group"
			aria-label="Gear"
		>
			{GEAR_SLOTS.map((slot) => (
				<Slot key={slot} {...props} slot={slot} />
			))}
		</div>
	);
};

type GearButtonsProps = { link: PhoneLink; isBlocked: boolean };

/** Only while the player's Hero is in its base, where it can buy. */
export const GearButtons = ({ link, isBlocked }: GearButtonsProps) => {
	const [orders] = useState(() => new GearOrders());
	const canShop = useWatched(
		link.frame,
		(shown) =>
			shown !== null &&
			!shown.state.result &&
			!shown.hero.death &&
			isInBase(shown.hero, baseOf(shown)),
	);
	return canShop && <Shop link={link} orders={orders} isBlocked={isBlocked} />;
};
