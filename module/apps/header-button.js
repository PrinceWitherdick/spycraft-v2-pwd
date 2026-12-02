/**
 * A button for a sidebar directory's header: the Actors directory's Game Control
 * and builds waiting for approval, and the Compendium tab's catalog.
 * @param {{icon: string, label: string, className?: string, onClick: () => unknown}} button
 * @returns {HTMLButtonElement}
 */
export function headerButton({ icon, label, className, onClick }) {
	const element = document.createElement("button");
	element.type = "button";
	if (className) element.className = className;
	element.innerHTML = `<i class="fa-solid ${icon}" inert></i> `;
	element.append(label);
	element.addEventListener("click", onClick);
	return element;
}
