/**
 * قفل كنيات الرتب — يعيد كنية الرتبة إن حاول صاحبها تغييرها
 * مسار الملف: scripts/events/acardNicknameLock.js
 * ملاحظة: الأونر يستطيع تغيير الكنية فتُحدَّث بدلًا من إعادتها.
 */
const ranks = require("../../func/ranks.js");

module.exports = {
	config: {
		name: "acardNicknameLock",
		version: "1.0",
		author: "Acard",
		category: "events"
	},

	onStart: async ({ api, event, threadsData }) => {
		if (event.logMessageType !== "log:user-nickname") return;

		const { threadID, logMessageData, author } = event;
		const uid = String((logMessageData && logMessageData.participant_id) || "");
		if (!uid) return;

		const nicks = await threadsData.get(threadID, "data.rankNicks", {});
		const locked = nicks[uid];
		if (!locked) return;

		const botID = String(api.getCurrentUserID());
		if (String(author) === botID) return; // البوت هو من غيّرها — تجاهل

		const newNick = String((logMessageData && logMessageData.nickname) || "");

		// الأونر يملك الصلاحية: نحدّث الكنية المقفلة بدل إعادتها
		if (ranks.isOwner(author)) {
			nicks[uid] = newNick || locked;
			await threadsData.set(threadID, nicks, "data.rankNicks");
			return;
		}

		if (newNick === locked) return;

		try {
			await api.changeNickname(locked, threadID, uid);
			await api.sendMessage(
				`🔒 | الكنية مقفلة!\n━━━━━━━━━━━━\n` +
				`🏷️ | كنية ${ranks.meta(uid).label} ثابتة: ${locked}\n` +
				`💡 | تغيير الكنية للأونر فقط.`,
				threadID
			);
		}
		catch (e) { /* تجاهل */ }
	}
};
