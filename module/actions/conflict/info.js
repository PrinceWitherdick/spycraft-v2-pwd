import { t } from "../../i18n.js";
import { chaseDistance, chaseSpeed, closingIn, publicityLimit, sideOf } from "../../rules/conflicts.js";
import { registerConflictKind } from "./kinds.js";

// ---------- The tracker's lines about each type's state of play (module/apps/ConflictTracker.js) ----------

// Distance (p366), speed (Table 6.1), fuel and Smash in a chase, and the Attack and Defense won last round (p369).
registerConflictKind("chase", {
	infoLines(conflict) {
		const lines = [];
		const setup = conflict.setup;
		const { feet, mismatched } = chaseDistance(["a", "b"].map((side) => conflict.sides[side].stats.chaseClass), closingIn(conflict));
		lines.push(t("spycraft.conflict.info.distance", { feet: feet * Math.max(0, conflict.lead), per: feet }));
		if (mismatched) lines.push(t("spycraft.conflict.info.mismatched"));
		const speed = chaseSpeed(setup.room, ["a", "b"].map((side) => conflict.sides[side].stats.top));
		if (speed != null) lines.push(t("spycraft.conflict.info.speed", { speed }));
		lines.push(t("spycraft.conflict.info.fuel", { minutes: conflict.round - (conflict.step === "choose" ? 1 : 0) }));
		if (setup.smash?.side) lines.push(t("spycraft.conflict.info.smash", { name: conflict.sides[setup.smash.side].label, points: setup.smash.points }));
		// Attack and Defense won last round still count against the other participants (p369).
		for (const side of ["a", "b"]) {
			const edge = conflict.sides[side].edge;
			if (edge?.attack) lines.push(t("spycraft.conflict.info.attackEdge", { name: conflict.sides[side].label, bonus: edge.attack, threat: edge.threat }));
			if (edge?.defense) lines.push(t("spycraft.conflict.info.defenseEdge", { name: conflict.sides[side].label, bonus: edge.defense, error: edge.error }));
		}
		return lines;
	}
});

// A manhunt's publicity, against the most it can take (p384).
registerConflictKind("manhunt", {
	infoLines(conflict) {
		const limit = publicityLimit(conflict.setup.authority, conflict.setup.notoriety);
		return [t("spycraft.conflict.info.publicity", { publicity: conflict.setup.publicity ?? 0, limit: limit ?? "∞" })];
	}
});

// What earlier hacks left: a back door to start from and the defender's silhouettes (p371, p375).
registerConflictKind("hacking", {
	infoLines(conflict) {
		const setup = conflict.setup;
		const lines = [];
		if (setup.priorBackDoor != null) lines.push(t("spycraft.conflict.info.priorBackDoor", { lead: setup.priorBackDoor }));
		if (setup.silhouettes) lines.push(t("spycraft.conflict.info.silhouettes", { count: setup.silhouettes, name: conflict.sides[sideOf(conflict, "predator")].label }));
		if (setup.backDoor != null) lines.push(t("spycraft.conflict.info.backDoor", { lead: setup.backDoor }));
		return lines;
	}
});
