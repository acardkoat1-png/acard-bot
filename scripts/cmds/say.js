/**
 * /say — البوت يتكلم بصوتك الحالي (Edge Neural)
 * مسار الملف: scripts/cmds/say.js
 */

const fs = require("fs-extra");
const path = require("path");
const eco = require("../../func/economy.js");
const voice = require("../../func/voice.js");
const voiceShop = require("../../func/voiceshop.js");

module.exports = {
	config: {
		name: "say",
		aliases: ["tts"],
		version: "3.0",
		author: "Acard",
		countDown: 4,
		role: 0,
		shortDescription: "يحول النص إلى رسالة صوتية بصوتك الحالي",
		longDescription: "محرّك Microsoft Edge Neural (جودة عالية) مع احتياطي Google.",
		category: "economy",
		guide: { ar: "{p}say <نص> — أو بالرد على رسالة\n{p}say voices — تغيير الصوت" }
	},

	onStart: async function ({ api, event, args, usersData }) {
		const { senderID, threadID, messageID } = event;
		const chat = args.join(" ").trim();

		if (["voices", "أصوات", "صوت"].includes(chat.toLowerCase())) {
			return api.sendMessage("🎙️ افتح المتجر: /shop ثم اختر «الأصوات»", threadID, messageID);
		}

		const text = chat || (event.messageReply && event.messageReply.body) || "";
		if (!text) return api.sendMessage("📌 اكتب النص: /say مرحبا", threadID, messageID);

		const voiceKey = voiceShop.activeVoice(senderID);
		const cacheDir = path.join(__dirname, "cache");
		await fs.ensureDir(cacheDir);
		const filePath = path.join(cacheDir, `say_${senderID}_${Date.now()}.mp3`);

		try {
			api.setMessageReaction && api.setMessageReaction("⏳", messageID, () => {}, true);
		}
		catch (error) { /* تجاهل */ }

		try {
			await voice.synthesize({ text, voiceKey, filePath });
			await api.sendMessage(
				{ body: `🔊 ${voice.voiceInfo(voiceKey).label}`, attachment: fs.createReadStream(filePath) },
				threadID,
				messageID
			);
			voice.cleanup(filePath, 12000);
			try {
				api.setMessageReaction && api.setMessageReaction("✅", messageID, () => {}, true);
			}
			catch (error) { /* تجاهل */ }
		}
		catch (error) {
			console.log("[say] خطأ:", error.message);
			try {
				api.setMessageReaction && api.setMessageReaction("❌", messageID, () => {}, true);
			}
			catch (e) { /* تجاهل */ }
			api.sendMessage("❌ تعذّر توليد الصوت، جرّب نصاً أقصر", threadID, messageID);
		}
	}
};
