import { postNote } from "../../chat/cards.js";
import { t } from "../../i18n.js";
import { FIGHTS, fightOutcome, romanceDue, startLasting } from "../../rules/conflict-scenes.js";
import { ROLES, SIDES, holdLead, otherSide, sideOf } from "../../rules/conflicts.js";
import { SETTINGS, setSetting } from "../../settings.js";
import { chooseFighters, fightStanding, startFightCombat } from "../conflict-scenes.js";
import { intelEffects, removeIntel } from "../intel.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import { CHASE_RESERVE } from "./constants.js";
import { allConflicts, controlsSide, getConflict } from "./reading.js";
import { postConflictCard, save } from "./run.js";
import { applyChange, conflictBarred } from "./changes.js";
import { earmarkDice, finish, giveRounds, leadEnding, markEnded, postEnding } from "./endings.js";
import { buildConflict } from "./setup.js";
import { HANDLERS } from "./handlers.js";

// ---------- The actions: changes, endings, romances, fights and a manhunt's chase ----------

Object.assign(HANDLERS, {
	/** The GM applies a waiting change to its document, or sets it aside. */
	settleChange: {
		gm: true,
		async run(conflict, { change: changeId, apply = true }) {
			const entry = (conflict.changes ?? []).find((item) => item.id === changeId && !item.status);
			if (!entry) return null;
			if (apply && !(await applyChange(entry))) return null;
			const fresh = getConflict(conflict.id) ?? conflict;
			fresh.changes = (fresh.changes ?? []).map((item) => (item.id === changeId ? { ...item, status: apply ? "applied" : "dismissed" } : item));
			await save(fresh);
		}
	},

	/** A side gives in, and the other wins (p365). */
	concede: {
		async run(conflict, { side }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return { warning: "spycraft.conflict.notYourSide" };
			if (conflict.status !== "active") return null;
			return finish(conflict, otherSide(side), "spycraft.conflict.conceded");
		}
	},

	end: {
		gm: true,
		async run(conflict, { winner }) {
			if (![...SIDES, "none"].includes(winner)) return null;
			return finish(conflict, winner, "spycraft.conflict.gcEnds");
		}
	},

	delete: {
		gm: true,
		async run(conflict) {
			const conflicts = allConflicts();
			delete conflicts[conflict.id];
			await setSetting(SETTINGS.conflicts, conflicts);
		}
	},

	/**
	 * A Romance's round this mission (p60): the first starts the seduction of the Subplot's NPC by its agent, and
	 * each mission the Subplot is active after gives it one more.
	 */
	romance: {
		gm: true,
		create: true,
		async run(_conflict, { subplot, npc }) {
			const item = fromUuidSync(subplot);
			const agent = item?.parent;
			if (!agent || !actorOf(npc)) return { warning: "spycraft.conflictScenes.noRomanceNpc" };
			const missions = item.system.missionsActive;
			const running = Object.values(allConflicts()).find((entry) => entry.status === "active" && entry.lasting?.subplot === subplot);
			if (running) {
				if (!romanceDue(running.lasting, missions)) return { warning: "spycraft.conflictScenes.romanceDone" };
				running.lasting = { ...running.lasting, granted: missions };
				await giveRounds(running, 1);
				return { id: running.id };
			}
			const seduction = buildConflict({
				type: "seduction", name: t("spycraft.conflictScenes.romanceName", { name: item.name }), sides: { a: { actors: [agent.uuid] }, b: { actors: [npc] } }
			});
			if (conflictBarred(seduction)) return { warning: "spycraft.conflict.barred" };
			seduction.lasting = startLasting("romance", 1, { subplot, granted: missions });
			await save(seduction);
			await postConflictCard(seduction, {
				title: t("spycraft.conflict.begins"),
				lines: [{ text: t("spycraft.conflictScenes.romanceBegins", { name: agent.name, target: seduction.sides.b.label }) }, { text: t("spycraft.conflict.startingLead", { lead: seduction.lead }) }]
			});
			return { id: seduction.id };
		}
	},

	/** Set up a Showdown's or Confront's fight (p380, p387): the GC picks who fights, and a combat starts for it. */
	startFight: {
		gm: true,
		async run(conflict) {
			const fight = conflict.fight;
			if (conflict.status !== "active" || fight?.status !== "pending") return { warning: "spycraft.conflict.notNow" };
			const fighters = await chooseFighters(conflict, fight.kind);
			if (!fighters) return null;
			const combat = await startFightCombat(fight.kind, fighters);
			const fresh = getConflict(conflict.id) ?? conflict;
			fresh.fight = { ...fight, fighters, status: "running", combat: combat?.id ?? "" };
			await save(fresh);
			const names = (list) => list.map((uuid) => actorOf(uuid)?.name).filter(Boolean).join(", ");
			const lines = [{ text: t(`spycraft.conflictScenes.fightBegins.${fight.kind}`, { predator: names(fighters.predator), prey: names(fighters.prey) }) }];
			if (FIGHTS[fight.kind].ambush) lines.push({ text: t("spycraft.conflictScenes.confrontAmbush", { name: names(fighters.prey) }) });
			lines.push({ text: t(combat ? "spycraft.conflictScenes.fightCombat" : "spycraft.conflictScenes.fightByHand") });
			await postConflictCard(fresh, { title: t(`spycraft.conflict.advantages.${fight.kind}`), lines });
			return null;
		}
	},

	/**
	 * A fight's end decides the conflict (p380, p387): from its combat's end, or the GC's word. Whether each role's
	 * fighters are all out says who won it.
	 */
	settleFight: {
		gm: true,
		async run(conflict, { predatorOut = false, preyOut = false, read = false }) {
			const fight = conflict.fight;
			if (conflict.status !== "active" || !["pending", "running"].includes(fight?.status)) return null;
			// "As it stands" reads the fighters where they are now.
			const standing = read && fight.fighters ? fightStanding(fight.fighters, game.combats.get(fight.combat) ?? null) : { predatorOut: Boolean(predatorOut), preyOut: Boolean(preyOut) };
			const outcome = fightOutcome(fight.kind, standing);
			conflict.fight = { ...fight, status: "over", outcome };
			conflict.lead += outcome.lead;
			const ending = outcome.winner ? { winner: sideOf(conflict, outcome.winner), reason: "spycraft.conflictScenes.fightDecides" } : leadEnding(conflict);
			if (ending) markEnded(conflict, ending.winner);
			await save(conflict);
			const key = outcome.winner ? `${fight.kind}.${outcome.winner}` : `${fight.kind}.none`;
			const lines = [{ text: t(`spycraft.conflictScenes.fightOver.${key}`, { lead: conflict.lead }) }];
			await postConflictCard(conflict, { title: t(`spycraft.conflict.advantages.${fight.kind}`), lines });
			if (outcome.dice) await earmarkDice(conflict, "spycraft.conflictScenes.fromShowdown");
			if (ending) await postEnding(conflict, ending);
			return null;
		}
	},

	/**
	 * Settle a Free Time's late return (p379): a failed Bluff unmasks the infiltrator, so the Prey wins the
	 * infiltration and gains dice as many as its Lead for the Predator alone. Either way the Free Time is spent.
	 */
	lateReturn: {
		gm: true,
		create: true,
		async run(_conflict, { effect: effectId, failed }) {
			const effect = intelEffects().find((entry) => entry.id === effectId && entry.kind === "freeTime");
			if (!effect) return null;
			await removeIntel("effects", effect.id);
			const who = effect.labels?.by ?? "";
			if (!failed) {
				await postNote(null, t("spycraft.conflictScenes.backInTime", { name: who }), { mode: "public" });
				return null;
			}
			const conflict = effect.conflictId ? getConflict(effect.conflictId) : null;
			await postNote(null, t("spycraft.conflictScenes.lateUnmasked", { name: who, organization: effect.labels?.organization ?? "" }), { mode: "public" });
			// An infiltration already over can't be won again, and its final Lead gives the Prey nothing (p379).
			if (conflict?.status !== "active") return null;
			await finish(conflict, sideOf(conflict, "prey"), "spycraft.conflictScenes.unmasked");
			await earmarkDice(getConflict(conflict.id) ?? conflict, "spycraft.conflictScenes.fromFreeTime");
			return null;
		}
	},

	/**
	 * A manhunt's Chase Advantage (p387): a chase at the manhunt's Lead, with
	 * 2 bonus dice the Predator may spend only on the chase's checks. Whoever
	 * wins the chase wins the manhunt.
	 */
	startChase: {
		gm: true,
		async run(conflict) {
			const sides = Object.fromEntries(ROLES.map((role, index) => {
				const side = conflict.sides[sideOf(conflict, role)];
				return [SIDES[index], { actors: side.actors, roller: side.roller, label: side.label, bonus: side.bonus }];
			}));
			const chase = buildConflict({ type: "chase", name: t("spycraft.conflict.chaseFrom", { name: conflict.name }), sides });
			chase.lead = holdLead(conflict.lead);
			chase.sides.a.reserve = CHASE_RESERVE;
			chase.parent = { id: conflict.id, sides: { a: sideOf(conflict, "predator"), b: sideOf(conflict, "prey") } };
			await save(chase);
			await postConflictCard(chase, {
				title: t("spycraft.conflict.begins"),
				lines: [
					{ text: t("spycraft.conflict.chaseDice", { name: chase.sides.a.label, count: CHASE_RESERVE }) },
					{ text: t("spycraft.conflict.startingLead", { lead: chase.lead }) }
				]
			});
			return { id: chase.id };
		}
	}
});
