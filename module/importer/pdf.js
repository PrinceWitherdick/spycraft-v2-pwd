/**
 * Foundry's own copy of pdf.js, as mythic-bastionland-pwd/module/book-art/pdf.js
 * loads it. The user's PDF is read in their browser and never uploaded.
 */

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
	const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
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
