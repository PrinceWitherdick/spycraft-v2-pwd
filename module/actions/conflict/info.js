import { t } from "../../i18n.js";
import { chaseClasses, chaseTops, sideVehicles } from "../../rules/chase-fleet.js";
import { fuelLine } from "../../rules/conflict-using.js";
import { chaseDistance, chaseSpeed, publicityLimit, sideOf } from "../../rules/conflicts.js";
import { chaseSideVehicles } from "./chases.js";
import { registerConflictKind } from "./kinds.js";

// ---------- The tracker's lines about each type's state of play (module/apps/ConflictTracker.js), a line or {text, hint} ----------

// Distance (p366), speed (Table 6.1), fuel and Smash in a chase, and the Attack and Defense won last round (p369).
registerConflictKind("chase", {
	infoLines(conflict) {
		const lines = [];
		const setup = conflict.setup;
		// Every vehicle in the chase sets the distance a Lead point is (p366; M158).
		const { classes, closing } = chaseClasses(conflict);
		const { feet, mismatched } = chaseDistance(classes, closing);
		lines.push(t("spycraft.conflict.info.distance", { feet: feet * Math.max(0, conflict.lead), per: feet }));
		if (mismatched) lines.push(t("spycraft.conflict.info.mismatched"));
		// A side of several vehicles, its leader first (p366; M158).
		for (const side of ["a", "b"]) {
			const vehicles = sideVehicles(conflict.sides[side]).map((uuid) => fromUuidSync(uuid)?.name).filter(Boolean);
			if (vehicles.length > 1) lines.push(t("spycraft.conflict.fleet.vehicles", { name: conflict.sides[side].label, vehicles: vehicles.join(", ") }));
		}
		const speed = chaseSpeed(setup.room, chaseTops(conflict));
		// A short note beside each type's own state, as a hint (M162 item 4).
		if (speed != null) lines.push({ text: t("spycraft.conflict.info.speed", { speed }), hint: t("spycraft.conflict.teach.room") });
		// Only vehicles burn fuel, and only those with any on record (p367).
		const fuel = fuelLine(conflict, chaseSideVehicles(conflict).some((vehicle) => Number.isFinite(vehicle.system.fuelHours)));
		if (fuel) lines.push(t(`spycraft.conflict.info.${fuel.key}`, { minutes: fuel.minutes }));
		if (setup.smash?.side) {
			lines.push({ text: t("spycraft.conflict.info.smash", { name: conflict.sides[setup.smash.side].label, points: setup.smash.points }), hint: t("spycraft.conflict.teach.smash") });
		}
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
		return [{ text: t("spycraft.conflict.info.publicity", { publicity: conflict.setup.publicity ?? 0, limit: limit ?? "∞" }), hint: t("spycraft.conflict.teach.publicity") }];
	}
});

// What earlier hacks left: a back door to start from and the defender's silhouettes (p371, p375).
registerConflictKind("hacking", {
	infoLines(conflict) {
		const setup = conflict.setup;
		const lines = [];
		if (setup.priorBackDoor != null) lines.push(t("spycraft.conflict.info.priorBackDoor", { lead: setup.priorBackDoor }));
		if (setup.silhouettes) {
			lines.push({
				text: t("spycraft.conflict.info.silhouettes", { count: setup.silhouettes, name: conflict.sides[sideOf(conflict, "predator")].label }),
				hint: t("spycraft.conflict.teach.silhouettes")
			});
		}
		if (setup.backDoor != null) lines.push(t("spycraft.conflict.info.backDoor", { lead: setup.backDoor }));
		return lines;
	}
});
