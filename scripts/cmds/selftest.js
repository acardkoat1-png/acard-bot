/**
 * /selftest — فحص الخدمات الخارجية التي تعتمد عليها الأوامر (للأدمن فقط)
 * مسار الملف: scripts/cmds/selftest.js
 * يختبر كل موقع على شبكة الاستضافة الحقيقية ويخبرك أي أوامر متأثرة، ويمكنه إخفاءها من /help.
 */
const http = require("http");
const https = require("https");
const ui = require("../../func/ui.js");

module.exports.config = {
	name: "selftest",
	aliases: ["فحص"],
	version: "1.0",
	author: "Acard",
	countDown: 30,
	role: 2,
	category: "admin",
	shortDescription: { ar: "فحص الخدمات الخارجية وكشف الأوامر المتوقفة", en: "Check external services" },
	description: { ar: "فحص الخدمات الخارجية وكشف الأوامر المتوقفة", en: "Check external services" },
	guide: { ar: "{pn} — يفحص كل الخدمات\n{pn} hide — يخفي الأوامر المتأثرة من /help\n{pn} show — يعيد إظهارها" }
};

// الموقع ← الأوامر التي تعتمد عليه (مستخرجة من كود الأوامر)
const HOSTS = {
 "raw.githubusercontent.com": [
  "4k",
  "edit",
  "event",
  "gcimg",
  "imgur",
  "kiss",
  "kiss2",
  "mp3",
  "poli",
  "prompt",
  "remini",
  "sing",
  "toilet",
  "video"
 ],
 "lyric-search-neon.vercel.app": [
  "all",
  "anisearch",
  "tiktok"
 ],
 "api.jikan.moe": [
  "aniinfo"
 ],
 "simsimi-api-tjb1.onrender.com": [
  "baby"
 ],
 "api.popcat.xyz": [
  "blur",
  "nokia"
 ],
 "catbox-api-d07o.onrender.com": [
  "catbox"
 ],
 "betadash-api-swordslush-production.up.railway.app": [
  "chat",
  "flux",
  "gpt",
  "pet",
  "pin"
 ],
 "api.simsimi.vn": [
  "chat"
 ],
 "smfahim.xyz": [
  "creart"
 ],
 "www.emojiall.com": [
  "emojimean"
 ],
 "web-api-delta.vercel.app": [
  "emojimix"
 ],
 "pastebin.com": [
  "event"
 ],
 "github.com": [
  "fbcover",
  "fork"
 ],
 "ff.mlbbai.com": [
  "ffinfo"
 ],
 "youtu.be": [
  "fork"
 ],
 "files.catbox.moe": [
  "gan",
  "text_voice"
 ],
 "i.ibb.co": [
  "gcimg",
  "pair"
 ],
 "goatstore.vercel.app": [
  "goatstore"
 ],
 "www.ai4chat.co": [
  "i"
 ],
 "renzweb.onrender.com": [
  "imagen3"
 ],
 "api.imgbb.com": [
  "imgbb"
 ],
 "www.arch2devs.ct.ws": [
  "imggen",
  "sdxl",
  "wgen"
 ],
 "liner-ai.vercel.app": [
  "liner"
 ],
 "graphql.anilist.co": [
  "manga"
 ],
 "www.16personalities.com": [
  "mbti"
 ],
 "api.mojang.com": [
  "mcplayer"
 ],
 "visage.surgeplay.com": [
  "mcplayer"
 ],
 "api.mcsrvstat.us": [
  "mcplayers",
  "mcstatus"
 ],
 "kaiz-apis.gleeze.com": [
  "nc",
  "rbg"
 ],
 "i.imgur.com": [
  "owner"
 ],
 "translate.googleapis.com": [
  "translate",
  "trash"
 ],
 "api.accuweather.com": [
  "weather"
 ],
 "vortex.accuweather.com": [
  "weather"
 ],
 "google.com": [
  "webinfo"
 ],
 "ipapi.co": [
  "webinfo"
 ],
 "s.wordpress.com": [
  "webss"
 ],
 "i.postimg.cc": [
  "wish"
 ]
};

const TIMEOUT = 15000;
let lastDead = [];

/** يجرّب الاتصال: أي ردّ HTTP (حتى 404) يعني أن الخادم حي. الانقطاع أو 5xx = عطل. */
function probe(url) {
	return new Promise((resolve) => {
		let done = false;
		const finish = (r) => { if (!done) { done = true; resolve(r); } };
		try {
			const lib = url.startsWith("https") ? https : http;
			const req = lib.get(url, { timeout: TIMEOUT, headers: { "User-Agent": "Mozilla/5.0 (selftest)" } }, (res) => {
				res.resume();
				if (res.statusCode >= 500) finish({ ok: false, why: `HTTP ${res.statusCode}` });
				else finish({ ok: true, status: res.statusCode });
			});
			req.on("timeout", () => { req.destroy(); finish({ ok: false, why: "انتهت المهلة" }); });
			req.on("error", (e) => finish({ ok: false, why: e.code || e.message }));
		}
		catch (e) { finish({ ok: false, why: e.message }); }
	});
}

async function runAll(hosts, limit = 6) {
	const names = Object.keys(hosts);
	const results = {};
	let i = 0;
	await Promise.all(Array.from({ length: Math.min(limit, names.length) }, async () => {
		while (i < names.length) {
			const host = names[i++];
			results[host] = await probe(`https://${host}/`);
		}
	}));
	return results;
}

module.exports.onStart = async function ({ message, args, prefix }) {
	const sub = ui.norm(args[0] || "");
	const helpCmd = global.GoatBot.commands.get("help");

	if (sub === "hide" || sub === "show") {
		if (!helpCmd || typeof helpCmd.hideCommands !== "function") return message.reply("⚠️ أمر المساعدة الجديد غير محمّل.");
		if (sub === "hide") {
			if (!lastDead.length) return message.reply(`ℹ️ شغّل ${prefix}selftest أولًا ليحدد الأوامر المتأثرة.`);
			const n = helpCmd.hideCommands(lastDead);
			return message.reply(`🙈 ${ui.bold("HIDDEN")}\nأُخفي ${n} أمرًا من قائمة ${prefix}help.\nلإظهارها: ${prefix}selftest show`);
		}
		const n = helpCmd.unhideCommands(lastDead);
		return message.reply(`👁️ أُعيد إظهار ${n} أمرًا.`);
	}

	await message.reply(`🩺 ${ui.bold("SELFTEST")}\nجارٍ فحص ${Object.keys(HOSTS).length} خدمة… قد يستغرق دقيقة.`);
	const results = await runAll(HOSTS);

	const dead = Object.entries(results).filter(([, r]) => !r.ok);
	const aliveCount = Object.keys(results).length - dead.length;
	const affected = new Set();
	dead.forEach(([h]) => HOSTS[h].forEach(c => affected.add(c)));
	lastDead = [...affected];

	const lines = dead.map(([h, r]) => `• ${h} (${r.why})\n   ↳ ${HOSTS[h].join("، ")}`);
	const text = [
		`🩺 ${ui.bold("SELFTEST")} · فحص الخدمات`,
		ui.LINE,
		`✅ تعمل: ${aliveCount} من ${Object.keys(results).length}`,
		dead.length ? `❌ متوقفة: ${dead.length}\n${lines.join("\n")}` : "🎉 كل الخدمات تعمل.",
		ui.LINE,
		dead.length ? `🙈 لإخفاء الأوامر المتأثرة (${lastDead.length}) من القائمة: ${prefix}selftest hide` : "",
		"ℹ️ خدمات Render وVercel المجانية قد تتأخر عند أول طلب، أعد الفحص مرتين قبل الحكم."
	].filter(Boolean).join("\n");
	return message.reply(text);
};

module.exports.__probe = probe;
module.exports.__HOSTS = HOSTS;
