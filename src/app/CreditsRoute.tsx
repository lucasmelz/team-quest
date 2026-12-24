import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
	type CreditGroup,
	type CreditSection,
	LICENSE_TEXTS,
	linkOf,
} from "./credits/credits";

export type LoadCredits = () => Promise<readonly CreditSection[]>;

/** A link to another site, in a new tab that can't reach this one. */
const Outside = ({ href, children }: { href: string; children: string }) => (
	<a href={href} target="_blank" rel="noopener noreferrer">
		{children}
	</a>
);

const Group = ({ group }: { group: CreditGroup }) => {
	const { title, authors, licenses, urls, files, fileCount } = group;
	return (
		<article>
			<h3>{title}</h3>
			<dl>
				<dt>By</dt>
				<dd>{authors.join(", ")}</dd>
				<dt>{licenses.length === 1 ? "Licence" : "Licences"}</dt>
				<dd>
					<ul>
						{licenses.map((license) => {
							const text = LICENSE_TEXTS.get(license);
							return (
								<li key={license}>
									{text ? <Outside href={text}>{license}</Outside> : license}
								</li>
							);
						})}
					</ul>
				</dd>
				<dt>From</dt>
				<dd>
					<ul>
						{urls.map(linkOf).map(({ href, name }) => (
							<li key={href}>
								<Outside href={href}>{name}</Outside>
							</li>
						))}
					</ul>
				</dd>
			</dl>
			<details>
				<summary>
					{fileCount === 1 ? "1 file" : `${fileCount} files`}, and any changes
					<span className="visually-hidden"> to {title}</span>
				</summary>
				{[...files].map(([notes, paths]) => (
					<div key={notes}>
						{notes && <p>{notes}</p>}
						<ul>
							{paths.map((path) => (
								<li key={path}>{path}</li>
							))}
						</ul>
					</div>
				))}
			</details>
		</article>
	);
};

/** Who made the art and the sounds, at `#/credits`. */
export const CreditsRoute = ({ loadCredits }: { loadCredits: LoadCredits }) => {
	const [sections, setSections] = useState<readonly CreditSection[]>();
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		let left = false;
		loadCredits()
			.then((loaded) => {
				if (!left) setSections(loaded);
			})
			.catch((error: unknown) => {
				console.error(error);
				if (!left) setFailed(true);
			});
		return () => {
			left = true;
		};
	}, [loadCredits]);

	return (
		<main className="credits">
			<Link to="/">Back to the menu</Link>
			<h1>Credits</h1>
			<p>
				Team Quest is made with art that others share freely, most of it from the{" "}
				<Outside href="https://lpc.opengameart.org/">
					Liberated Pixel Cup
				</Outside>
				. Thank you! Here is every file in the game with its authors and licences.
				Links open in a new tab.
			</p>
			{failed && (
				<p role="alert">
					The credits could not load. Check your connection and reload the page.
				</p>
			)}
			{!sections && !failed && <p role="status">Loading…</p>}
			{sections?.map(({ title, groups }) => (
				<section key={title}>
					<h2>{title}</h2>
					{groups.map((group) => (
						<Group key={group.title} group={group} />
					))}
				</section>
			))}
			{sections && <Link to="/">Back to the menu</Link>}
		</main>
	);
};
