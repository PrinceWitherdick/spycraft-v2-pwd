/**
 * Core's notification sound, for a nudge that something waits on this user: their turn (module/actions/turn.js) or a
 * conflict asking something of them (module/apps/ConflictTracker.js). Each caller checks its own setting first.
 */
export function playNotice() {
	foundry.audio.AudioHelper.play({ src: CONFIG.sounds.notification, volume: 0.6, autoplay: true, loop: false }, false);
}
