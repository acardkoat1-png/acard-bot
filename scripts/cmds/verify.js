/**
 * /verify — توثيق مجموعة ليعمل فيها البوت (للأدمن فقط، خيار أخير)
 * مسار الملف: scripts/cmds/verify.js
 * البوت يعمل افتراضيًا في مجموعة casino وفي الغرف التي ينشئها فقط.
 */
const rooms = require("../../func/rooms.js");
const ui = require("../../func/ui.js");

module.exports = {
	config: {
		name: "verify",
		aliases: ["توثيق"],
		version: "1.0",
		author: "Acard",
		countDown: 2,
		role: 2,
		category: "admin",
		shortDescription: { ar: "توثيق مجموعة ليعمل فيها البوت", en: "Verify a group so the bot works in it" },
		description: { ar: "توثيق مجموعة ليعمل فيها البوت", en: "Verify a group so the bot works in it" },
		guide: { ar: "{pn} — توثيق هذه المجموعة\n{pn} off — إلغاء التوثيق\n{pn} list — المجموعات الموثّقة", en: "{pn} / off / list" }
	},

	onStart: async function ({ message, event, args, prefix }) {
		const tid = String(event.threadID);
		const sub = ui.norm(args[0] || "");

		if (sub === "list" || sub === "قائمه") {
			const list = rooms.listVerified();
			return message.reply(`🛡️ ${ui.bold("VERIFIED")}\n${ui.LINE}\n📌 الرئيسية: ${rooms.mainThreadID()}\n${list.length ? list.map(v => `• ${v.id}`).join("\n") : "لا توجد مجموعات موثّقة أخرى."}`);
		}
		if (sub === "off" || sub === "الغاء" || sub === "الغ") {
			if (rooms.isMain(tid)) return message.reply("⛔ لا يمكن إلغاء توثيق المجموعة الرئيسية.");
			const had = rooms.unverify(tid);
			return message.reply(had ? "🔕 أُلغي توثيق هذه المجموعة، لن يعمل البوت فيها بعد الآن." : "ℹ️ هذه المجموعة غير موثّقة أصلًا.");
		}
		if (rooms.isMain(tid)) return message.reply("✅ هذه هي المجموعة الرئيسية، يعمل فيها البوت دائمًا.");
		if (rooms.isVerified(tid)) return message.reply("✅ هذه المجموعة موثّقة بالفعل.");
		rooms.verify(tid, event.senderID);
		return message.reply(`✅ ${ui.bold("VERIFIED")}\nتم توثيق هذه المجموعة، يعمل البوت فيها الآن.\nلإلغاء ذلك: ${prefix}verify off`);
	}
};
