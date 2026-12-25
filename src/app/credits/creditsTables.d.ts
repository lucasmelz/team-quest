/** Made by scripts/creditsPlugin.ts. */
declare module "virtual:credits-tables" {
	/** The text of every `CREDITS.csv`, by its path in the site. */
	const tables: Readonly<Record<string, string>>;
	export default tables;
}
