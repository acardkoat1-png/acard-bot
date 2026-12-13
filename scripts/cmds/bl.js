/**
 * /bl — قائمة الحظر (منع مستخدم من استعمال البوت)
 * مسار الملف: scripts/cmds/bl.js
 */
const ui = require("../../func/ui.js");
const blacklist = require("../../func/blacklist.js");
const ranks = require("../../func/ranks.js");

const ADD = ["add", "ban", "اضافه"].map(ui.norm);
const REMOVE = ["remove", "rm", "del", "delete", "unban", "ازاله", "الغاء", "فك"].map(ui.norm);
const SHOW = ["show", "list", "عرض", "قائمه"].map(ui.norm);
const PAGE_SIZE = 6;

function usage(prefix) {
	return [
		`🚫 ${ui.bold("BLACKLIST")}`,
		"━━━━━━━━━━━━",
		`➕ ${prefix}bl add <المعرّف> <المدة> <السبب>`,
		"   (أو بالرد على رسالة الشخص)",
		`➖ ${prefix}bl remove  (بالرد أو المعرّف)`,
		`📋 ${prefix}bl show`,
		"━━━━━━━━━━━━",
		"⏳ المدد: 30s · 10m · 1h · 1d · 1w · 1month",
		"بدون مدة = حظر دائم",
		`مثال: ${prefix}bl add 1h إزعاج الأعضاء`
	].join("\n");
}

async function renderList(items, page, pages, total) {
	const { createCanvas } = require("canvas");
	const W = 900;
	const rowH = 118;
	const H = 170 + items.length * (rowH + 12) + 70;
	const canvas = createCanvas(W, H);
	const ctx = canvas.getContext("2d");

	const bg = ctx.createLinearGradient(0, 0, W, H);
	bg.addColorStop(0, "#12060a");
	bg.addColorStop(1, "#1d0f1f");
	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, W, H);
	ctx.fillStyle = "rgba(255,70,90,0.07)";
	ctx.beginPath(); ctx.arc(W - 80, 70, 190, 0, Math.PI * 2); ctx.fill();

	// العنوان
	ctx.textAlign = "left";
	ctx.fillStyle = "#ffffff";
	ctx.font = `bold 46px ${ui.FONT}`;
	ctx.fillText("BLACKLIST", 44, 82);
	ctx.fillStyle = "rgba(255,255,255,0.45)";
	ctx.font = `20px ${ui.FONT}`;
	ctx.fillText("قائمة المحظورين من استعمال البوت", 46, 120);

	ctx.fillStyle = "rgba(255,70,90,0.18)";
	ui.roundRect(ctx, W - 214, 50, 170, 56, 28);
	ctx.fill();
	ctx.textAlign = "center";
	ctx.fillStyle = "#ff5a6e";
	ctx.font = `bold 26px ${ui.FONT}`;
	ctx.fillText(`${total} BANNED`, W - 129, 88);

	const now = Date.now();
	items.forEach((it, i) => {
		const y = 150 + i * (rowH + 12);
		ctx.fillStyle = "rgba(255,255,255,0.06)";
		ui.roundRect(ctx, 30, y, W - 60, rowH, 20);
		ctx.fill();
		ctx.fillStyle = it.until ? "#ffb347" : "#ff5a6e";
		ui.roundRect(ctx, 30, y + 14, 6, rowH - 28, 3);
		ctx.fill();

		// دائرة الاسم
		ctx.fillStyle = "rgba(255,255,255,0.12)";
		ctx.beginPath(); ctx.arc(92, y + rowH / 2, 32, 0, Math.PI * 2); ctx.fill();
		ctx.fillStyle = "#ffffff";
		ctx.textAlign = "center";
		ctx.font = `bold 30px ${ui.FONT}`;
		const initial = Array.from(String(it.name || "?"))[0] || "?";
		ctx.fillText(initial.toUpperCase(), 92, y + rowH / 2 + 11);

		// الاسم + المعرّف + السبب
		ctx.textAlign = "left";
		ctx.fillStyle = "#ffffff";
		ctx.font = `bold 27px ${ui.FONT}`;
		ctx.fillText(ui.fit(ctx, it.name, 330), 148, y + 38);
		ctx.fillStyle = "rgba(255,255,255,0.40)";
		ctx.font = `16px ${ui.FONT}`;
		ctx.fillText(`ID ${it.id}`, 148, y + 62);
		ctx.fillStyle = "rgba(255,255,255,0.75)";
		ctx.font = `19px ${ui.FONT}`;
		ctx.fillText(ui.fit(ctx, `السبب: ${it.reason}`, 400), 148, y + 96);

		// المتبقي + المدة الأصلية
		ctx.textAlign = "right";
		ctx.fillStyle = "rgba(255,255,255,0.40)";
		ctx.font = `15px ${ui.FONT}`;
		ctx.fillText(it.until ? "REMAINING" : "STATUS", W - 56, y + 30);
		ctx.fillStyle = it.until ? "#ffb347" : "#ff5a6e";
		ctx.font = `bold 27px ${ui.FONT}`;
		ctx.fillText(it.until ? ui.rtl(ui.fmtDuration(it.until - now)) : "دائم", W - 56, y + 64);
		ctx.fillStyle = "rgba(255,255,255,0.50)";
		ctx.font = `16px ${ui.FONT}`;
		ctx.fillText(it.until ? `المدة الأصلية: ${ui.fmtDuration(it.duration)}` : "المدة الأصلية: دائمة", W - 56, y + 96);
	});

	ctx.textAlign = "center";
	ctx.fillStyle = "rgba(255,255,255,0.30)";
	ctx.font = `15px ${ui.FONT}`;
	ctx.fillText(`PAGE ${page}/${pages}  •  Acard Bot`, W / 2, H - 28);
	return canvas.toBuffer("image/png");
}

module.exports = {
	config: {
		name: "bl",
		aliases: ["حظر"],
		version: "2.0",
		author: "Acard",
		countDown: 2,
		role: 0,
		category: "admin",
		shortDescription: { ar: "منع مستخدم من استعمال البوت (دائم أو مؤقت)", en: "Blacklist users from the bot" },
		description: { ar: "منع مستخدم من استعمال البوت (دائم أو مؤقت)", en: "Blacklist users from the bot" },
		guide: {
			ar: "{pn} add <المعرّف> <المدة> <السبب>\n{pn} remove (بالرد)\n{pn} show",
			en: "{pn} add <id> <duration> <reason>\n{pn} remove\n{pn} show"
		},
		guideAdmin: "المدد: 30s · 10m · 1h · 1d · 1w · 1month — بدون مدة = دائم.\nيمكن الاختصار: {pn} <المعرّف> <المدة> <السبب>"
	},

	onStart: async function ({ message, event, usersData, prefix }) {
		if (!ranks.isMod(event.senderID)) {
			return message.reply(`⛔ ${ui.bold("BLACKLIST")}\nهذا الأمر للمشرفين والأونر فقط.\n💡 تريد رتبة مشرف؟ اطلبها من الأونر.`);
		}
		const tokens = ui.rawArgs(event);
		if (!tokens.length) return message.reply(usage(prefix));

		const sub = ui.norm(tokens[0]);
		if (REMOVE.includes(sub)) return doRemove(tokens.slice(1));
		if (SHOW.includes(sub)) return doShow(tokens[1]);
		if (ADD.includes(sub)) return doAdd(tokens.slice(1));
		return doAdd(tokens); // اختصار: /bl <المعرّف> <المدة> <السبب>

		function pickUid(rest) {
			let uid = ui.getTarget(event);
			if (!uid && rest.length && /^\d{8,}$/.test(ui.toLatinDigits(rest[0]))) uid = ui.toLatinDigits(rest.shift());
			else if (uid && rest.length && /^\d{8,}$/.test(ui.toLatinDigits(rest[0]))) rest.shift();
			return uid;
		}

		async function doAdd(rest) {
			rest = rest.slice();
			const uid = pickUid(rest);
			if (!uid) {
				return message.reply(`⚠️ لم أعرف من تريد حظره.\nردّ على رسالته أو اكتب معرّفه.\nمثال: ${prefix}bl add 1000123456789 1h إزعاج`);
			}
			if (ranks.isMod(uid)) return message.reply("⛔ لا يمكن حظر الأونر أو أحد المشرفين.");
			if (global.GoatBot && String(global.GoatBot.botID) === String(uid)) return message.reply("⛔ لا يمكن حظر البوت نفسه.");

			let durationMs = 0;
			if (rest.length) {
				const d = ui.parseDuration(rest[0]);
				if (d !== null) { durationMs = d; rest.shift(); }
				else if (/^\d+$/.test(ui.toLatinDigits(rest[0]))) {
					return message.reply(`⚠️ المدة تحتاج وحدة بعد الرقم.\nاكتب مثلًا: ${ui.toLatinDigits(rest[0])}m (دقائق) أو ${ui.toLatinDigits(rest[0])}h (ساعات) أو ${ui.toLatinDigits(rest[0])}d (أيام).`);
				}
			}
			const reason = rest.join(" ").trim().slice(0, 120) || "بدون سبب";
			const name = await ui.getName(usersData, uid);
			const existed = !!blacklist.get(uid);
			blacklist.add(uid, { name, reason, durationMs, by: event.senderID });

			return message.reply([
				`🚫 ${ui.bold(existed ? "BAN UPDATED" : "BANNED")}`,
				"━━━━━━━━━━━━",
				`👤 الاسم: ${name}`,
				`🆔 المعرّف: ${uid}`,
				`⏳ المدة: ${durationMs ? ui.fmtDuration(durationMs) : "دائم"}`,
				`📝 السبب: ${reason}`
			].join("\n"));
		}

		async function doRemove(rest) {
			rest = rest.slice();
			const uid = pickUid(rest);
			if (!uid) return message.reply(`⚠️ حدّد الشخص بالرد على رسالته أو بكتابة معرّفه.\nمثال: ${prefix}bl remove 1000123456789`);
			const rec = blacklist.get(uid);
			if (!rec) return message.reply("ℹ️ هذا الشخص ليس في قائمة الحظر.");
			if (rec.by && ranks.isOwner(rec.by) && !ranks.isOwner(event.senderID)) {
				return message.reply("⛔ هذا الحظر أضافه الأونر — لا يمكن للمشرف إزالته.");
			}
			blacklist.remove(uid);
			return message.reply(`✅ ${ui.bold("UNBANNED")}\n━━━━━━━━━━━━\n👤 ${rec.name}\n🆔 ${uid}`);
		}

		async function doShow(pageArg) {
			const all = blacklist.list();
			if (!all.length) return message.reply(`✅ ${ui.bold("BLACKLIST")}\nالقائمة فارغة، لا أحد محظور.`);
			const pages = Math.ceil(all.length / PAGE_SIZE);
			let page = parseInt(ui.toLatinDigits(pageArg || "1"), 10);
			if (!Number.isInteger(page) || page < 1) page = 1;
			if (page > pages) page = pages;
			const slice = all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
			const caption = pages > 1 ? `🚫 ${ui.bold("BLACKLIST")} — ${page}/${pages}\nللصفحة التالية: ${prefix}bl show ${Math.min(page + 1, pages)}` : `🚫 ${ui.bold("BLACKLIST")} — ${all.length}`;

			try {
				const buffer = await renderList(slice, page, pages, all.length);
				return await ui.sendImage(message, buffer, caption);
			}
			catch (error) {
				console.log("[bl] فشل رسم الصورة:", error.message);
				const now = Date.now();
				const lines = slice.map((it, i) => `${i + 1}) ${it.name} (${it.id})\n   ⏳ ${it.until ? `متبقي ${ui.fmtDuration(it.until - now)} من ${ui.fmtDuration(it.duration)}` : "دائم"}\n   📝 ${it.reason}`);
				return message.reply(`${caption}\n━━━━━━━━━━━━\n${lines.join("\n")}`);
			}
		}
	}
};
