import { t } from "../i18n.js";
import { REGIONS } from "../rules/talk.js";

/**
 * The Cultures regions as select options, by Table 2.27's row names, after a blank "not chosen" (p125; M126).
 * @returns {{value: string, label: string}[]}
 */
export const regionOptions = () => [
	{ value: "", label: t("spycraft.agent.homeRegionNone") },
	...REGIONS.map((key) => ({ value: key, label: t(`spycraft.dcTables.communication.groups.region.rows.${key}`) }))
];
