/**
 * The campaign setup's menu entry: Foundry's settings window and Game Control's Settings page list it as "Campaign
 * setup", and it opens Game Control's Campaign page (templates/actor/gm-toolkit/campaign.hbs), where the setup is now
 * edited. It draws nothing of its own. Foundry's settings window builds the menu's class and renders it; the Settings
 * page calls `open`.
 */
export class CampaignPageMenu extends foundry.applications.api.ApplicationV2 {
	/** Open Game Control on its Campaign page. */
	static open() {
		return game.system.api.openGmToolkit("campaign");
	}

	/**
	 * Open the Campaign page in place of a window.
	 * @override
	 */
	async render() {
		await CampaignPageMenu.open();
		return this;
	}
}
