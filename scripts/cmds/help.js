/**
 * /help — قائمة مساعدة مقسّمة بفئات، تفرّق بين الأدمن والعضو
 * مسار الملف: scripts/cmds/help.js
 */
const path = require("path");
const ui = require("../../func/ui.js");
const blacklist = require("../../func/blacklist.js");

const hiddenStore = ui.makeStore("helpHidden.json", { hidden: [] });
const PAGE_SIZE = 10;
const TTL = 15 * 60 * 1000;

const CATS = {
	games: ["🎮", "الألعاب"], game: ["🎮", "الألعاب"],
	economy: ["💰", "الاقتصاد"], money: ["💰", "الاقتصاد"],
	rank: ["🏆", "المستويات"],
	admin: ["🛡️", "الإدارة"], "box chat": ["💬", "المجموعة"], group: ["💬", "المجموعة"],
	system: ["⚙️", "النظام"], owner: ["👑", "المالك"],
	info: ["ℹ️", "المعلومات"], tools: ["🛠️", "الأدوات"], utility: ["🛠️", "الأدوات"],
	media: ["🎬", "الوسائط"], image: ["🖼️", "الصور"], music: ["🎵", "الموسيقى"],
	fun: ["🎉", "الترفيه"], ai: ["🤖", "الذكاء"], love: ["💕", "العلاقات"],
	contacts: ["📇", "التواصل"], wiki: ["📚", "المعرفة"], custom: ["✨", "مخصص"]
};

// دمج الفئات المتشابهة في فئة واحدة
const CAT_ALIAS = {
	game: "games", box: "box chat", group: "box chat", information: "info", utility: "tools", config: "system",
	"ai-image": "ai image", market: "economy", supportgc: "system", other: "tools", wiki: "info"
};
CATS["ai image"] = ["🎨", "صور الذكاء"];
CATS.minecraft = ["⛏️", "ماينكرافت"];
CATS.anime = ["🌸", "أنمي"];
CATS.software = ["💻", "البرامج"];
CATS.birthday = ["🎂", "المناسبات"];
CATS["اختبارات"] = ["📝", "اختبارات"];

function catInfo(key) {
	let k = String(key || "other").toLowerCase().trim();
	if (CAT_ALIAS[k]) k = CAT_ALIAS[k];
	if (CATS[k]) return { key: k, emoji: CATS[k][0], label: CATS[k][1] };
	return { key: k, emoji: "📦", label: k.charAt(0).toUpperCase() + k.slice(1) };
}

function cmdRole(cfg) {
	if (typeof cfg.role === "number") return cfg.role;
	if (cfg.role && typeof cfg.role === "object" && typeof cfg.role.onStart === "number") return cfg.role.onStart;
	return 0;
}

function roleLabel(r) {
	return r >= 2 ? "أدمن البوت فقط" : r === 1 ? "مشرفو المجموعة" : "للجميع";
}

function visibleCommands(role) {
	const hidden = hiddenStore.data.hidden;
	const list = [];
	for (const [name, cmd] of global.GoatBot.commands) {
		const cfg = cmd.config || {};
		if (cfg.hidden || hidden.includes(name) || String(cfg.category).toLowerCase() === "categoryname") continue;
		if (cmdRole(cfg) > role) continue;
		list.push(cmd);
	}
	return list.sort((a, b) => a.config.name.localeCompare(b.config.name));
}

function buildCategories(role) {
	const map = new Map();
	for (const cmd of visibleCommands(role)) {
		const c = catInfo(cmd.config.category);
		if (!map.has(c.key)) map.set(c.key, { ...c, cmds: [] });
		map.get(c.key).cmds.push(cmd);
	}
	return [...map.values()].sort((a, b) => a.label.localeCompare(b.label, "ar"));
}

function langValue(v) {
	if (!v) return "";
	if (typeof v === "string") return v;
	return v.ar || v.en || Object.values(v)[0] || "";
}

let langCache = null;
function langEntry(name) {
	try {
		if (!langCache) langCache = require(path.join(process.cwd(), "languages", "cmds", "ar.js"));
		return langCache[name] || {};
	}
	catch (e) { return {}; }
}

function describeOf(cmd) {
	const cfg = cmd.config;
	return langValue(cfg.description) || langValue(cfg.shortDescription) || langValue(langEntry(cfg.name).description) || "";
}

function guideOf(cmd, prefix) {
	const cfg = cmd.config;
	let g = langValue(cfg.guide) || langValue(langEntry(cfg.name).guide) || "{pn}";
	return String(g).replace(/\{pn\}/g, prefix + cfg.name).replace(/\{p\}/g, prefix).replace(/\{n\}/g, cfg.name).trim();
}

function findCommand(word) {
	const n = String(word || "").toLowerCase().trim().replace(/^\//, "");
	if (!n) return null;
	const direct = global.GoatBot.commands.get(n);
	if (direct) return direct;
	const real = global.GoatBot.aliases.get(n);
	return real ? global.GoatBot.commands.get(real) : null;
}

/* ————————————————— النصوص ————————————————— */
function categoriesText(cats, role, prefix) {
	const lines = cats.map((c, i) => `${i + 1}) ${c.emoji} ${c.label} (${c.cmds.length})`);
	return [
		`📖 ${ui.bold("HELP MENU")}${role >= 2 ? "  🛡️" : ""}`,
		"━━━━━━━━━━━━",
		...lines,
		"━━━━━━━━━━━━",
		"↩️ ردّ برقم الفئة",
		`🔎 أو اكتب ${prefix}help اسم_الأمر`
	].join("\n");
}

function categoryText(cat, page, prefix) {
	const pages = Math.max(1, Math.ceil(cat.cmds.length / PAGE_SIZE));
	const start = (page - 1) * PAGE_SIZE;
	const slice = cat.cmds.slice(start, start + PAGE_SIZE);
	const lines = slice.map((cmd, i) => {
		const d = describeOf(cmd);
		return `${start + i + 1}) ${prefix}${cmd.config.name}${d ? ` — ${d.length > 34 ? d.slice(0, 33) + "…" : d}` : ""}`;
	});
	const nav = [];
	if (page > 1) nav.push("السابق");
	if (page < pages) nav.push("التالي");
	return [
		`${cat.emoji} ${ui.bold(cat.key.toUpperCase())} — ${cat.label}`,
		pages > 1 ? `صفحة ${page}/${pages}` : "━━━━━━━━━━━━",
		...lines,
		"━━━━━━━━━━━━",
		"↩️ ردّ برقم الأمر لشرحه",
		`🔙 رجوع${nav.length ? " · " + nav.join(" · ") : ""}`
	].join("\n");
}

function detailText(cmd, role, prefix) {
	const cfg = cmd.config;
	const lines = [`📌 ${ui.bold(cfg.name.toUpperCase())}`, "━━━━━━━━━━━━"];
	const d = describeOf(cmd);
	if (d) lines.push(`📝 ${d}`);
	lines.push("🧭 الاستعمال:", guideOf(cmd, prefix));
	if (Array.isArray(cfg.aliases) && cfg.aliases.length) lines.push(`🏷️ أسماء أخرى: ${cfg.aliases.join("، ")}`);
	if (cfg.countDown) lines.push(`⏱️ التمهّل: ${ui.fmtDuration(cfg.countDown * 1000)}`);
	lines.push(`🔐 الصلاحية: ${roleLabel(cmdRole(cfg))}`);
	if (role >= 1 && cfg.guideAdmin) {
		lines.push("━━━━━━━━━━━━", "🛡️ للأدمن:", String(cfg.guideAdmin).replace(/\{pn\}/g, prefix + cfg.name).replace(/\{p\}/g, prefix));
	}
	return lines.join("\n");
}

function notFoundText(word, role, prefix) {
	const names = visibleCommands(role).map(c => c.config.name);
	const near = ui.closest(String(word).toLowerCase().replace(/^\//, ""), names);
	return `⚠️ لا يوجد أمر متاح لك باسم «${word}».${near ? `\nهل تقصد: ${prefix}help ${near} ؟` : ""}\n📖 للقائمة الكاملة اكتب ${prefix}help`;
}

/* ————————————————— الرد المتسلسل ————————————————— */
async function send(message, text, state) {
	const info = await ui.replyInfo(message, text);
	if (info && info.messageID) {
		global.GoatBot.onReply.set(info.messageID, { commandName: "help", messageID: info.messageID, expires: Date.now() + TTL, ...state });
	}
}

function hideCommands(names) {
	const list = hiddenStore.data.hidden;
	let n = 0;
	for (const name of names) if (!list.includes(name)) { list.push(name); n++; }
	hiddenStore.save();
	return n;
}

function unhideCommands(names) {
	const before = hiddenStore.data.hidden.length;
	hiddenStore.data.hidden = hiddenStore.data.hidden.filter(x => !names.includes(x));
	hiddenStore.save();
	return before - hiddenStore.data.hidden.length;
}

module.exports = {
	hideCommands,
	unhideCommands,
	config: {
		name: "help",
		aliases: ["اوامر", "مساعدة"],
		version: "4.0",
		author: "Acard",
		countDown: 3,
		role: 0,
		category: "system",
		shortDescription: { ar: "قائمة الأوامر بالفئات وشرح أي أمر", en: "Command list by category" },
		description: { ar: "قائمة الأوامر بالفئات وشرح أي أمر", en: "Command list by category" },
		guide: { ar: "{pn} — القائمة\n{pn} <اسم الأمر> — شرحه", en: "{pn} · {pn} <command>" },
		guideAdmin: "{pn} hide <أمر> — إخفاء أمر من القائمة\n{pn} unhide <أمر> — إظهاره"
	},

	onStart: async function ({ message, event, args, role, prefix }) {
		const author = String(event.senderID);
		const first = String(args[0] || "").toLowerCase();

		if ((first === "hide" || first === "unhide") && role >= 2) {
			const cmd = findCommand(args[1]);
			if (!cmd) return message.reply(`⚠️ اكتب اسم أمر موجود.\nمثال: ${prefix}help ${first} slot`);
			const name = cmd.config.name;
			const list = hiddenStore.data.hidden;
			if (first === "hide") { if (!list.includes(name)) list.push(name); }
			else hiddenStore.data.hidden = list.filter(x => x !== name);
			hiddenStore.save();
			return message.reply(first === "hide" ? `🙈 تم إخفاء ${prefix}${name} من القائمة.` : `👁️ تم إظهار ${prefix}${name} في القائمة.`);
		}

		if (first) {
			const cmd = findCommand(first);
			if (!cmd || cmdRole(cmd.config) > role) return message.reply(notFoundText(args[0], role, prefix));
			return message.reply(detailText(cmd, role, prefix));
		}

		const cats = buildCategories(role);
		if (!cats.length) return message.reply("ℹ️ لا توجد أوامر متاحة لك حاليًا.");
		return send(message, categoriesText(cats, role, prefix), { author, state: "cats", role });
	},

	onReply: async function ({ message, event, Reply, role, prefix }) {
		if (String(event.senderID) !== String(Reply.author)) return;
		if (blacklist.get(event.senderID) && !ui.isBotAdmin(event.senderID)) return;
		global.GoatBot.onReply.delete(Reply.messageID);
		if (Reply.expires && Reply.expires < Date.now()) return message.reply(`⌛ انتهت صلاحية القائمة. اكتب ${prefix}help من جديد.`);

		const input = ui.norm(ui.toLatinDigits(event.body));
		const author = Reply.author;
		const cats = buildCategories(role);
		const back = ["رجوع", "back", "0", "القائمه"].map(ui.norm).includes(input);

		const showCats = () => send(message, categoriesText(cats, role, prefix), { author, state: "cats", role });
		const showCat = (cat, page) => send(message, categoryText(cat, page, prefix), { author, state: "cmds", role, cat: cat.key, page });
		const showDetail = (cmd, cat, page) => send(message, detailText(cmd, role, prefix) + "\n━━━━━━━━━━━━\n🔙 ردّ بـ رجوع للعودة", { author, state: "detail", role, cat, page });
		const askAgain = (hint) => send(message, hint, { author, state: "cats", role });

		if (Reply.state === "cats") {
			if (/^\d+$/.test(input)) {
				const cat = cats[parseInt(input, 10) - 1];
				if (!cat) return askAgain(`⚠️ الرقم ${input} غير موجود. اختر من 1 إلى ${cats.length}.`);
				return showCat(cat, 1);
			}
			const byName = cats.find(c => ui.norm(c.label) === input || c.key === input);
			if (byName) return showCat(byName, 1);
			const cmd = findCommand(input);
			if (cmd && cmdRole(cmd.config) <= role) return showDetail(cmd, catInfo(cmd.config.category).key, 1);
			return askAgain(`⚠️ لم أفهم «${event.body}».\nردّ برقم الفئة من القائمة (1 إلى ${cats.length}).`);
		}

		const cat = cats.find(c => c.key === Reply.cat);
		if (!cat || back) {
			if (Reply.state === "detail" && cat && back) return showCat(cat, Reply.page || 1);
			return showCats();
		}

		if (Reply.state === "cmds") {
			const pages = Math.max(1, Math.ceil(cat.cmds.length / PAGE_SIZE));
			if (["التالي", "next", "+"].map(ui.norm).includes(input)) return showCat(cat, Math.min(pages, (Reply.page || 1) + 1));
			if (["السابق", "prev", "-"].map(ui.norm).includes(input)) return showCat(cat, Math.max(1, (Reply.page || 1) - 1));
			if (/^\d+$/.test(input)) {
				const cmd = cat.cmds[parseInt(input, 10) - 1];
				if (!cmd) return showCat(cat, Reply.page || 1);
				return showDetail(cmd, cat.key, Reply.page || 1);
			}
			const cmd = findCommand(input);
			if (cmd && cmdRole(cmd.config) <= role) return showDetail(cmd, cat.key, Reply.page || 1);
			return showCat(cat, Reply.page || 1);
		}

		if (Reply.state === "detail") return showCat(cat, Reply.page || 1);
	}
};
