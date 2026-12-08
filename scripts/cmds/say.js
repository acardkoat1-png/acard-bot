/**
 * /say — البوت يتكلم بصوتك الحالي (Edge Neural)
 * مسار الملف: scripts/cmds/say.js
 */
const fs = require("fs");
const path = require("path");
const ui = require("../../func/ui.js");
const voice = require("../../func/voice.js");
const voiceShop = require("../../func/voiceshop.js");

module.exports = {
	config: {
		name: "say",
		aliases: ["tts", "قل"],
		version: "4.0",
		author: "Acard",
		countDown: 5,
		role: 0,
		category: "fun",
		shortDescription: { ar: "البوت يقول كلامك بصوت مسموع", en: "Bot says your text as a voice message" },
		description: { ar: "البوت يقول كلامك بصوت مسموع (بصوتك الحالي من المتجر)", en: "Bot says your text as a voice message" },
		guide: { ar: "{pn} <النص>\nأو بالرد على رسالة: {pn}\nلتغيير الصوت: /shop", en: "{pn} <text> · reply to a message" }
	},

	onStart: async function ({ api, event, args, prefix }) {
		const { senderID, threadID, messageID } = event;
		const typed = args.join(" ").trim();
		const text = typed || (event.messageReply && event.messageReply.body) || "";

		// أوامر الأدمن لإدارة ElevenLabs
		if (ui.isBotAdmin(senderID) && ui.norm(args[0]) === "eleven") {
			const sub = ui.norm(args[1]);
			if (sub === "refresh") {
				const map = await voice.elevenRefresh();
				return api.sendMessage(`🔄 ${ui.bold("ELEVEN")}\nأُعيد اختيار الأصوات (${Object.keys(map).length} من ${voice.SLOT_ORDER.length}).\nللتفاصيل: ${prefix}say eleven`, threadID, messageID);
			}
			if (sub === "set") {
				const slot = String(args[2] || "").toLowerCase();
				const id = String(args[3] || "");
				if (!voice.SLOT_ORDER.includes(slot) || id.length < 10) {
					return api.sendMessage(`⚠️ الصيغة: ${prefix}say eleven set <الصوت> <voice_id>\nالأصوات: ${voice.SLOT_ORDER.join(" · ")}\nمثال: ${prefix}say eleven set alpha JBFqnCBsd6RMkjVDRZzb`, threadID, messageID);
				}
				voice.elevenSet(slot, id);
				return api.sendMessage(`✅ ${slot} ← ${id}`, threadID, messageID);
			}
			const st = voice.elevenStatus();
			const rows = voice.SLOT_ORDER.map(k => `• ${k} ← ${st.map[k] ? st.map[k].name : "لم يُختر بعد"}`);
			return api.sendMessage([
				`🎙️ ${ui.bold("ELEVENLABS")}`,
				"━━━━━━━━━━━━",
				`المفتاح: ${st.enabled ? "مفعّل ✅" : "غير مضاف ⛔"}${st.paused ? " (موقوف مؤقتًا بسبب خطأ)" : ""}`,
				`النموذج: ${st.model}`,
				`الاستهلاك هذا الشهر: ${st.used} من ${st.cap} حرف`,
				"━━━━━━━━━━━━",
				...rows,
				"━━━━━━━━━━━━",
				`${prefix}say eleven refresh — إعادة الاختيار`,
				`${prefix}say eleven set <الصوت> <voice_id> — تعيين يدوي`
			].join("\n"), threadID, messageID);
		}

		if (["voices", "voice", "اصوات", "صوت"].includes(ui.norm(typed))) {
			return api.sendMessage(`🎙️ لتغيير الصوت افتح المتجر: ${prefix}shop\nثم اختر VOICES.`, threadID, messageID);
		}

		if (!text.trim()) {
			return api.sendMessage(`⚠️ اكتب النص الذي تريد أن أقوله.\nمثال: ${prefix}say مرحبا بالجميع\nأو ردّ على رسالة بالأمر ${prefix}say`, threadID, messageID);
		}
		if (voice.sanitize(text).length < 1) {
			return api.sendMessage("⚠️ النص يحتوي رموزًا فقط. اكتب كلامًا عاديًا.", threadID, messageID);
		}

		const voiceKey = voiceShop.activeVoice(senderID);
		const cacheDir = path.join(__dirname, "cache");
		fs.mkdirSync(cacheDir, { recursive: true });
		const filePath = path.join(cacheDir, `say_${senderID}_${Date.now()}.mp3`);

		const react = (emoji) => {
			try { if (api.setMessageReaction) api.setMessageReaction(emoji, messageID, () => { }, true); }
			catch (error) { /* تجاهل */ }
		};

		react("⏳");
		try {
			await voice.synthesize({ text, voiceKey, filePath });
			await api.sendMessage(
				{ body: `🔊 ${ui.bold("VOICE")} · ${voice.voiceInfo(voiceKey).label}`, attachment: fs.createReadStream(filePath) },
				threadID,
				messageID
			);
			react("✅");
		}
		catch (error) {
			console.log("[say] خطأ:", error.message);
			react("❌");
			api.sendMessage("❌ تعذّر توليد الصوت الآن. جرّب نصًا أقصر أو أعد المحاولة بعد قليل.", threadID, messageID);
		}
		finally {
			voice.cleanup(filePath, 15000);
		}
	}
};
