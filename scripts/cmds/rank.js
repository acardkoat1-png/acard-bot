/**
 * /rank — نظام الرتب (owner / mod / member)
 * ---------------------------------------------------------------
 * الأونر هو المعرّف في adminBot (كل الصلاحيات)، وهو الوحيد الذي
 * يمنح/يسحب رتبة المشرف. الرتبة تأتي مع كنية خاصة مقفلة ورسالة شرح.
 *
 * مسار الملف: scripts/cmds/rank.js
 */
const ui = require("../../func/ui.js");
const ranks = require("../../func/ranks.js");

const SET = ["set", "assign", "تعيين", "عين", "رقي", "ارقي"];
const LIST = ["list", "قائمه", "المشرفين"];
const INFO = ["info", "معلومات", "رتبتي"];
const NICK = ["nick", "كنيه", "لقب", "sync", "مزامنه", "تزامن", "تحديث"];

function usage(prefix) {
	return [
		`🎖️ ${ui.bold("RANKS")}`,
		"━━━━━━━━━━━━",
		`👑 الأونر · 🛡️ مشرف · 🌟 عضو`,
		"━━━━━━━━━━━━",
		`➕ ${prefix}rank set mod — (بالرد على شخص) ترقيته لمشرف`,
		`➖ ${prefix}rank set member — (بالرد) إرجاعه عضوًا`,
		`📋 ${prefix}rank list — قائمة المشرفين`,
		`🔎 ${prefix}rank info [منشن] — رتبة شخص`,
		`🏷️ ${prefix}rank nick [منشن] — إعادة تطبيق كنية الرتبة في هذه المجموعة`
	].join("\n");
}

function perksText(badge, nick) {
	const lines = [
		`🎖️ | الرتبة: ${badge} مشرف (mod)`,
		"✨ | المزايا الممنوحة:",
		"• 🐢 التحكم في السلو مود",
		"• 🚫 إدارة البلاك ليست (لا يزيل ما أضافه الأونر)",
		"• 💰 بونص مالي و🍀 حظ أعلى في الألعاب",
		"• 🌟 5 نجوم لكل 10 رسائل",
		`• 🏷️ كنية خاصة مقفلة: ${nick}`
	];
	return lines.join("\n");
}

/** يطبّق كنية الرتبة في المجموعة الحالية ويقفلها */
async function applyNick(api, threadsData, threadID, uid, nick) {
	await api.changeNickname(nick, threadID, uid);
	const nicks = await threadsData.get(threadID, "data.rankNicks", {});
	nicks[uid] = nick;
	await threadsData.set(threadID, nicks, "data.rankNicks");
}

module.exports = {
	config: {
		name: "rank",
		aliases: ["رتبه", "رتب", "ranks"],
		version: "1.0",
		author: "Acard",
		countDown: 3,
		role: 2,
		category: "admin",
		shortDescription: { ar: "إدارة الرتب: owner / mod / member (للأونر فقط)" },
		description: { ar: "إدارة الرتب: owner / mod / member (للأونر فقط)" },
		guide: {
			ar: "{pn} set mod — ترقية (بالرد)\n{pn} set member — إرجاع عضوًا\n{pn} list / info / nick"
		}
	},

	onStart: async function ({ message, event, args, usersData, threadsData, api, prefix }) {
		const { threadID } = event;
		const sub = ui.norm(args[0] || "");
		const target = ui.getTarget(event);

		/* ————— قائمة المشرفين ————— */
		if (!sub || LIST.includes(sub)) {
			const mods = ranks.listMods();
			if (!mods.length) return message.reply(`📋 ${ui.bold("RANKS")}\nلا يوجد مشرفون بعد.\nلترقية شخص: ${prefix}rank set mod (بالرد عليه)`);
			const rows = [];
			for (const m of mods) rows.push(`🛡️ ${await ui.getName(usersData, m.id)}\n   🆔 ${m.id}`);
			return message.reply(`📋 ${ui.bold("MODERATORS")} — ${mods.length}\n━━━━━━━━━━━━\n${rows.join("\n")}`);
		}

		/* ————— معلومات رتبة ————— */
		if (INFO.includes(sub)) {
			const uid = target || event.senderID;
			const name = await ui.getName(usersData, uid);
			const meta = ranks.meta(uid);
			return message.reply(`👤 ${name}\n🎖️ الرتبة: ${meta.badge} ${meta.label}\n🆔 ${uid}`);
		}

		/* ————— تعيين رتبة ————— */
		if (SET.includes(sub)) {
			const rankArg = ui.norm(args[1] || "");
			if (!target) return message.reply(`⚠️ ردّ على رسالة الشخص أو منشنه.\nمثال: ${prefix}rank set mod`);
			if (ranks.isOwner(target)) return message.reply("👑 هذا الشخص أونر بالفعل — رتبته ثابتة ولا يمكن تغييرها.");
			const name = await ui.getName(usersData, target);

			if (rankArg === "mod" || rankArg === "مشرف" || rankArg === "مشريف") {
				ranks.setMod(target);
				let nickLine = "";
				try {
					await applyNick(api, threadsData, threadID, target, ranks.META.mod.nick);
					nickLine = `\n🏷️ | تم ضبط كنيته: ${ranks.META.mod.nick} (مقفلة 🔒)`;
				}
				catch (e) { nickLine = ""; }
				return message.reply({
					body: `🛡️ | تمت ترقية ${name}!\n━━━━━━━━━━━━\n${perksText("🛡️", ranks.META.mod.nick)}${nickLine}\n━━━━━━━━━━━━\n💡 | تُلغى رتبته بأمر: ${prefix}rank set member`,
					mentions: [{ id: target, tag: name }]
				});
			}

			if (rankArg === "member" || rankArg === "عضو" || rankArg === "عادي") {
				const removed = ranks.remove(target);
				let nickLine = "";
				try {
					await applyNick(api, threadsData, threadID, target, ranks.META.member.nick);
					nickLine = `\n🏷️ | تم ضبط كنيته: ${ranks.META.member.nick}`;
				}
				catch (e) { nickLine = ""; }
				return message.reply({
					body: `🌟 | ${name} ${removed ? "رجع عضوًا عاديًا." : "بالفعل عضو عادي."}\n━━━━━━━━━━━━\n🎖️ | الرتبة: 🌟 عضو${nickLine}\n💡 | لترقيته: ${prefix}rank set mod`,
					mentions: [{ id: target, tag: name }]
				});
			}

			return message.reply(`⚠️ رتبة غير معروفة.\nاختر: mod أو member.\nمثال: ${prefix}rank set mod`);
		}

		/* ————— إعادة تطبيق كنية الرتبة ————— */
		if (NICK.includes(sub)) {
			const uid = target || event.senderID;
			if (ranks.isOwner(uid)) return message.reply("👑 الأونر يحمل كنيته الخاصة.");
			const name = await ui.getName(usersData, uid);
			const nick = ranks.meta(uid).nick;
			try {
				await applyNick(api, threadsData, threadID, uid, nick);
				return message.reply(`🏷️ | تم تطبيق كنية الرتبة على ${name}: ${nick}\n🔒 | أصبحت مقفلة — أي محاولة تغيير ستُعاد تلقائيًا.`);
			}
			catch (e) {
				return message.reply("❌ تعذّر تغيير الكنية — تأكد أنني مشرف في المجموعة وأن العضو موجود.");
			}
		}

		return message.reply(usage(prefix));
	}
};
