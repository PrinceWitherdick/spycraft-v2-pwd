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
		files: ["module/**/*.js"],
		ignores: ["module/dialogs.js"],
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
