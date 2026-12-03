import { clearPaper, paintedImages, placedDrawing, rgbaPixels } from "../rules/book-text.js";
import { opaqueBounds } from "../rules/book-art.js";

/**
 * Foundry's own copy of pdf.js, as mythic-bastionland-pwd/module/book-art/pdf.js
 * loads it. The user's PDF is read in their browser and never uploaded.
 */

/** How long to wait for pdf.js to hand over one decoded picture. */
const RESOLVE_TIMEOUT_MS = 30_000;

/** WebP quality for saved pictures. */
const WEBP_QUALITY = 0.9;

let pdfjsPromise = null;

/**
 * pdf.js, loaded the first time it's needed.
 * @returns {Promise<object>}
 */
function loadPdfjs() {
	pdfjsPromise ??= (async () => {
		const pdfjs = await import(foundry.utils.getRoute("/scripts/pdfjs/build/pdf.mjs"));
		pdfjs.GlobalWorkerOptions.workerSrc = foundry.utils.getRoute("/scripts/pdfjs/build/pdf.worker.mjs");
		return pdfjs;
	})().catch((error) => {
		pdfjsPromise = null;
		throw error;
	});
	return pdfjsPromise;
}

/**
 * Open a PDF the user picked.
 * @param {File} file
 * @returns {Promise<object>} The pdf.js document; call `destroy()` when done.
 */
export async function openPdf(file) {
	const pdfjs = await loadPdfjs();
	const task = pdfjs.getDocument({
		data: new Uint8Array(await file.arrayBuffer()),
		isEvalSupported: false,
		// Without OffscreenCanvas pdf.js hands back raw pixels instead of an ImageBitmap.
		isOffscreenCanvasSupported: false
	});
	try {
		return await task.promise;
	} catch (error) {
		await task.destroy();
		throw error;
	}
}

/**
 * One page's text items, freeing what pdf.js decoded for it.
 * @param {object} pdf
 * @param {number} number
 * @returns {Promise<object[]>}
 */
export async function pageItems(pdf, number) {
	const page = await pdf.getPage(number);
	try {
		return (await page.getTextContent()).items;
	} finally {
		page.cleanup();
	}
}

/**
 * The pictures a page paints, with where they land. Call `page.cleanup()`
 * when done with it.
 * @param {object} pdf
 * @param {number} number
 * @returns {Promise<{page: object, images: import("../rules/book-text.js").PaintedImage[]}>}
 */
export async function pagePictures(pdf, number) {
	const { OPS } = await loadPdfjs();
	const page = await pdf.getPage(number);
	const { fnArray, argsArray } = await page.getOperatorList();
	return { page, images: paintedImages(fnArray, argsArray, OPS) };
}

/**
 * A picture's decoded pixels. pdf.js keeps pictures shared between pages in
 * `commonObjs` under a `g_` id.
 * @param {object} page
 * @param {import("../rules/book-text.js").PaintedImage} image
 * @returns {Promise<object>}
 */
function resolveImage(page, image) {
	if (image.inline) return Promise.resolve(image.inline);
	const pool = image.key.startsWith("g_") ? page.commonObjs : page.objs;
	if (pool.has(image.key)) return Promise.resolve(pool.get(image.key));
	let timer;
	return Promise.race([
		new Promise((resolve) => pool.get(image.key, resolve)),
		new Promise((_resolve, reject) => {
			timer = setTimeout(() => reject(new Error(`Timed out waiting for image ${image.key}`)), RESOLVE_TIMEOUT_MS);
		})
	]).finally(() => clearTimeout(timer));
}

/**
 * A picture as a WebP file (PNG where the browser can't write WebP).
 * @param {object} page
 * @param {import("../rules/book-text.js").PaintedImage} image
 * @param {object} [options]
 * @param {boolean} [options.clear]  Turn the white paper around it transparent (clearPaper), for art with no soft mask.
 * @param {boolean} [options.trim]   Crop a cut-out's clear canvas away (opaqueBounds).
 * @returns {Promise<Blob|null>} Null when it can't be read.
 */
export async function pictureBlob(page, image, { clear = false, trim = true } = {}) {
	const decoded = await resolveImage(page, image);
	const stored = rgbaPixels(decoded ?? {});
	if (!stored) return null;
	if (clear) clearPaper(stored, decoded.width, decoded.height);
	const { pixels, width, height } = asPlaced(stored, decoded.width, decoded.height, placedDrawing({ ...image, width: decoded.width, height: decoded.height }));
	const bounds = trim ? opaqueBounds(pixels, width, height) : null;
	const [x, y, w, h] = bounds ?? [0, 0, width, height];
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	try {
		canvas.getContext("2d").putImageData(new ImageData(pixels, width, height), -x, -y);
		return await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", WEBP_QUALITY));
	} finally {
		canvas.width = 0;
		canvas.height = 0;
	}
}

/**
 * A picture's pixels as the page shows it (placedDrawing): mirrored, turned or stretched back, or as stored when it
 * needs none of that.
 * @param {Uint8ClampedArray} pixels RGBA, as stored.
 * @param {number} width
 * @param {number} height
 * @param {{width: number, height: number, transform: number[]}|null} placed
 * @returns {{pixels: Uint8ClampedArray, width: number, height: number}}
 */
function asPlaced(pixels, width, height, placed) {
	if (!placed) return { pixels, width, height };
	const source = document.createElement("canvas");
	const target = document.createElement("canvas");
	try {
		source.width = width;
		source.height = height;
		source.getContext("2d").putImageData(new ImageData(pixels, width, height), 0, 0);
		target.width = placed.width;
		target.height = placed.height;
		const context = target.getContext("2d", { willReadFrequently: true });
		context.imageSmoothingQuality = "high";
		context.setTransform(...placed.transform);
		context.drawImage(source, 0, 0);
		return { pixels: context.getImageData(0, 0, placed.width, placed.height).data, width: placed.width, height: placed.height };
	} finally {
		source.width = source.height = target.width = target.height = 0;
	}
}

/**
 * Draw part of a page, with the paper around the drawing cleared (clearPaper)
 * unless `clear` is false, as a WebP file (PNG where the browser can't write WebP).
 * @param {object} pdf
 * @param {number} number
 * @param {number[]} box    [left, top, width, height] in points from the top left.
 * @param {number} scale    Pixels per point.
 * @param {object} [options]
 * @param {boolean} [options.clear]
 * @returns {Promise<Blob|null>}
 */
export async function drawnBlob(pdf, number, [left, top, width, height], scale, { clear = true } = {}) {
	const page = await pdf.getPage(number);
	const canvas = document.createElement("canvas");
	canvas.width = Math.ceil(width * scale);
	canvas.height = Math.ceil(height * scale);
	try {
		const context = canvas.getContext("2d", { willReadFrequently: true });
		const viewport = page.getViewport({ scale, offsetX: -left * scale, offsetY: -top * scale });
		await page.render({ canvasContext: context, viewport }).promise;
		if (clear) {
			const image = context.getImageData(0, 0, canvas.width, canvas.height);
			clearPaper(image.data, image.width, image.height);
			context.putImageData(image, 0, 0);
		}
		return await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", WEBP_QUALITY));
	} finally {
		canvas.width = 0;
		canvas.height = 0;
		page.cleanup();
	}
}
