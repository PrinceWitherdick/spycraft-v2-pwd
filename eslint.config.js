import js from "@eslint/js";
import globals from "globals";

// Globals Foundry provides at runtime. Listed by hand so a misspelt global
// still fails lint instead of passing as an unknown browser global.
const foundryGlobals = {
	Actor: "readonly",
	canvas: "readonly",
	ChatMessage: "readonly",
	CONFIG: "readonly",
	CONST: "readonly",
	foundry: "readonly",
	fromUuid: "readonly",
	fromUuidSync: "readonly",
	game: "readonly",
	Handlebars: "readonly",
	Hooks: "readonly",
	Item: "readonly",
	PIXI: "readonly",
	Roll: "readonly",
	ui: "readonly"
};

const systemIdLiteral = {
	selector: "Literal[value='spycraft-v2-pwd']",
	message: "Import SYSTEM_ID from module/system-id.js instead of spelling out the id."
};

// A dialog in Foundry's own look: the system's go through module/dialogs.js.
const bareDialog = {
	selector: ":matches(CallExpression > MemberExpression.callee[property.name=/^(confirm|prompt|wait|input)$/], NewExpression > .callee)"
		+ ":matches([object.name='DialogV2'], [object.property.name='DialogV2'], [name='DialogV2'], [property.name='DialogV2'])",
	message: "Ask with spycraftDialog from module/dialogs.js, so the dialog has the system's look."
};

// A query to another client goes through queryUser (module/queries.js), which adds the sender's id for v13 (M211).
const bareQuery = {
	selector: "CallExpression > MemberExpression.callee[property.name='query']",
	message: "Send a query with queryUser from module/queries.js, so its handler is told who asked on Foundry 13."
};

// Anything Foundry 13 and 14 spell differently goes through module/foundry-compat.js (M211).
const compat = (fn) => `Use ${fn} from module/foundry-compat.js: Foundry 13 and 14 spell this differently.`;
const coreSpellings = [
	{ selector: "MemberExpression[property.name='operators']", message: compat("deletionUpdate/replacementUpdate") },
	{ selector: "MemberExpression[property.name=/^Forced(Deletion|Replacement)$/], ObjectPattern > Property[key.name=/^Forced(Deletion|Replacement)$/]", message: compat("deletionUpdate/replacementUpdate/isForcedDeletion") },
	{ selector: "MemberExpression[object.property.name='utils'][property.name=/^(equals|objectsEqual)$/]", message: compat("deepEquals") },
	{ selector: "MemberExpression[property.name=/^(getEffectStart|getInitialDuration)$/]", message: compat("effectTiming") },
	{ selector: "MemberExpression[property.name='registry']:matches([object.name='ActiveEffect'], [object.property.name='ActiveEffect'])", message: compat("effectRegistry") },
	{ selector: "MemberExpression[property.name='placeRegion']", message: compat("placeRegion") },
	{ selector: "MemberExpression[property.name=/^(applyMode|applyRollMode)$/]", message: compat("applyChatMode") },
	{ selector: "Literal[value=/^(messageMode|rollMode)$/]", message: compat("currentChatMode/rollMessageOptions") },
	{ selector: "Property > Literal.key[value=/^-=/], Literal[value=/(^|\\.)-=/], TemplateElement[value.raw=/-=/]", message: compat("deletionUpdate (or deletedIn to read one back)") },
	{ selector: "Property[key.name='type'][value.value='cone']", message: "Draw a cone as its squares (coneSquares, p345–347); core's cone shape isn't on Foundry 13." },
	{ selector: "Property[key.name='displayMeasurements']", message: compat("regionData") },
	{ selector: "MemberExpression[object.property.name='duration'][property.name=/^(value|units)$/]", message: compat("effectDuration") },
	{ selector: "MemberExpression[object.property.name='start'][property.name='round']", message: compat("effectStart") },
	{ selector: "MemberExpression[computed=true][object.property.name='statusEffects']", message: compat("statusConfig") }
];

export default [
	{ ignores: ["node_modules/**", "dist/**", "coverage/**", ".extract/**", ".smoke/**"] },
	js.configs.recommended,
	{
		files: ["**/*.js"],
		languageOptions: {
			ecmaVersion: "latest",
			sourceType: "module",
			globals: { ...globals.browser, ...foundryGlobals }
		},
		rules: {
			eqeqeq: ["error", "smart"],
			"no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
			"no-restricted-syntax": ["error", systemIdLiteral]
		}
	},
	{
		files: ["module/**/*.js", "spycraft.js"],
		ignores: ["module/dialogs.js", "module/queries.js", "module/foundry-compat.js", "module/rules/core-compat.js", "module/actions/effect-expiry.js"],
		rules: { "no-restricted-syntax": ["error", systemIdLiteral, bareDialog, bareQuery, ...coreSpellings] }
	},
	{
		files: ["module/queries.js"],
		rules: { "no-restricted-syntax": ["error", systemIdLiteral, bareDialog, ...coreSpellings] }
	},
	{
		files: ["module/dialogs.js"],
		rules: { "no-restricted-syntax": ["error", systemIdLiteral, bareQuery, ...coreSpellings] }
	},
	{
		files: ["module/foundry-compat.js", "module/rules/core-compat.js", "module/actions/effect-expiry.js"],
		rules: { "no-restricted-syntax": ["error", systemIdLiteral, bareDialog] }
	},
	{
		files: ["module/system-id.js"],
		rules: { "no-restricted-syntax": "off" }
	},
	{
		files: ["tests/**/*.js", "scripts/**/*.js", "*.config.js"],
		languageOptions: { globals: { ...globals.node } }
	}
];
