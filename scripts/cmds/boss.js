/**
 * /boss — حدث البوس / الريد الجماعي
 * مسار الملف: scripts/cmds/boss.js
 * زعيم يظهر في المجموعة، يهاجمه الأعضاء معاً حتى يُهزَم، ثم تُقسَّم الجوائز
 * على المقاتلين بحسب مساهمة كل واحد (نسبة من رصيده — تمنح الرتبة بونصها تلقائياً).
 *
 * أوامر:  /boss  (حالة/مساعدة) · /boss start [qhp]  (أدمن) · /boss stop (أدمن)
 * الهجوم: اكتب «هجوم» أو «اضرب» في المجموعة أثناء وجود الزعيم.
 */
const eco = require("../../func/economy.js");
const ui = require("../../func/ui.js");

const RAID_TTL = 30 * 60 * 1000;   // 30 دقيقة ثم يهرب الزعيم
const ATTACK_CD = 2500;            // زمن بين كل هجومين لنفس اللاعب
const BOSS_PCT = 0.15;             // أقصى ربح = 15% من الرصيد لأكبر مساهم
const MIN_REWARD = 200;            // حد أدنى لجائزة المقاتل
const DEFAULT_HP = 1500;

const BOSSES = [
	{ name: "التنين الأحمر", emoji: "🐉", hp: 1400 },
	{ name: "العملاق الحجري", emoji: "🗿", hp: 1600 },
	{ name: "ملك الشياطين", emoji: "👹", hp: 2000 },
	{ name: "التنين الذهبي", emoji: "🐲", hp: 1800 },
	{ name: "شيطان الظلام", emoji: "🦇", hp: 1200 }
];

const ATTACK_WORDS = ["هجوم", "هاجم", "هجم", "اضرب", "ضرب", "attack", "hit", "اهجم"].map(ui.norm);

const RAIDS = global.acardBoss || (global.acardBoss = new Map());

/* ————————————————— أدوات ————————————————— */

function bar(hp, maxHp, len = 12) {
	const ratio = Math.max(0, Math.min(1, hp / maxHp));
	const filled = Math.round(ratio * len);
	return "▰".repeat(filled) + "▱".repeat(Math.max(0, len - filled));
}

function topAttackers(raid, limit = 5) {
	return [...raid.damage.entries()]
		.sort((a, b) => b[1] - a[1])
		.slice(0, limit);
}

function bossText(raid, names) {
	const pct = Math.max(0, Math.ceil((raid.hp / raid.maxHp) * 100));
	const lines = [
		`${raid.emoji} | زعيم المجموعة: ${raid.name}`,
		"━━━━━━━━━━━━━━━━━━━",
		`${bar(raid.hp, raid.maxHp)} ${pct}%`,
		`❤️ | الصحة: ${eco.fmt(raid.hp)} / ${eco.fmt(raid.maxHp)}`,
		`👥 | المقاتلون: ${raid.damage.size}`,
		`⏳ | يهرب بعد: ${ui.fmtDuration(raid.expires - Date.now())}`
	];
	const top = topAttackers(raid, 5);
	if (top.length) {
		lines.push("━━━━━━━━━━━━━━━━━━━");
		lines.push("🏆 | الأبطال:");
		top.forEach(([uid, dmg], i) => {
			const medal = ["🥇", "🥈", "🥉", "🏅", "🎖️"][i] || `${i + 1}`;
			lines.push(`   ${medal} ${names.get(uid) || "محارب"} — ${eco.fmt(dmg)} ⚔️`);
		});
	}
	lines.push("━━━━━━━━━━━━━━━━━━━");
	lines.push("📌 | اكتب «هجوم» أو «اضرب» لمهاجمة الزعيم!");
	return lines.join("\n");
}

function closeRaid(raid) {
	if (raid.timer) clearTimeout(raid.timer);
	RAIDS.delete(String(raid.threadID));
}

async function resolveNames(raid, usersData) {
	const names = new Map();
	for (const [uid] of raid.damage) {
		try { names.set(uid, await ui.getName(usersData, uid)); }
		catch (e) { names.set(uid, "محارب"); }
	}
	return names;
}

/* ————————————————— الأمر ————————————————— */

module.exports = {
	config: {
		name: "boss",
		aliases: ["بوس", "ريد", "raid", "زعيم"],
		version: "1.0",
		author: "Acard",
		countDown: 5,
		role: 0,
		category: "game",
		shortDescription: { ar: "🐉 حدث الزعيم الجماعي — اهزموه وتعاقدوا الجوائز" },
		guide: {
			ar: "{pn} — حالة الزعيم الحالي\n{pn} start [صحة] — استدعاء زعيم (للأدمن)\n{pn} stop — إنهاء الحدث (للأدمن)\n💬 اكتب «هجوم» في المجموعة لمهاجمته"
		}
	},

	onStart: async function ({ message, event, args, usersData, role }) {
		const { senderID, threadID } = event;
		const action = ui.norm(ui.toLatinDigits(args[0] || ""));
		const raid = RAIDS.get(String(threadID));

		if (action === "start" || action === "بدء" || action === "ابدأ" || action === "استدعاء") {
			if (Number(role) < 2) return message.reply("⛔ | استدعاء الزعيم للأدمن فقط.");
			if (raid) return message.reply("⚠️ | يوجد زعيم نشط بالفعل!\n\n" + bossText(raid, await resolveNames(raid, usersData)));

			const template = eco.pick(BOSSES);
			const requested = eco.parseAmount(args[1]);
			const maxHp = Number.isFinite(requested) && requested > 0
				? Math.max(200, Math.min(100000, Math.floor(requested)))
				: (template.hp || DEFAULT_HP);

			const newRaid = {
				threadID: String(threadID),
				name: template.name,
				emoji: template.emoji,
				hp: maxHp,
				maxHp,
				damage: new Map(),
				cooldown: new Map(),
				startedAt: Date.now(),
				expires: Date.now() + RAID_TTL,
				timer: null
			};
			RAIDS.set(String(threadID), newRaid);

			newRaid.timer = setTimeout(() => {
				if (!RAIDS.has(String(threadID))) return;
				closeRaid(newRaid);
				message.send(
					`💨 | هرب ${newRaid.emoji} ${newRaid.name} قبل أن تهزموه!\n` +
					`❤️ | كان قد تبقّى من صحته: ${eco.fmt(newRaid.hp)}\n` +
					`💡 | جرّبوا استدعاءه مجدداً واقضوا عليه بسرعة.`
				);
			}, RAID_TTL);

			return message.reply(
				`⚔️ | ظهر الزعيم!\n━━━━━━━━━━━━━━━━━━━\n` +
				bossText(newRaid, new Map()) +
				"\n━━━━━━━━━━━━━━━━━━━\n" +
				`💰 | الجائزة تتوزّع على المقاتلين حسب مساهمتهم`
			);
		}

		if (action === "stop" || action === "ايقاف" || action === "إيقاف" || action === "انهاء") {
			if (Number(role) < 2) return message.reply("⛔ | إنهاء الحدث للأدمن فقط.");
			if (!raid) return message.reply("⚠️ | لا يوجد زعيم نشط حالياً.");
			closeRaid(raid);
			return message.reply(`🛑 | تم إنهاء حدث الزعيم ${raid.emoji} ${raid.name}.`);
		}

		if (raid) return message.reply(bossText(raid, await resolveNames(raid, usersData)));

		return message.reply(
			"🐉 | حدث الزعيم الجماعي\n━━━━━━━━━━━━━━━━━━━\n" +
			"📌 | استدعاء زعيم: /boss start [الصحة]\n" +
			"⚔️ | يهاجمه الجميع بكتابة «هجوم» أو «اضرب»\n" +
			"💰 | كل من يشارك يأخذ ربحاً حسب مساهمته (نسبة من رصيده)\n" +
			"⏳ | إن لم يُهزَم خلال ٣٠ دقيقة يهرب"
		);
	},

	onChat: async function ({ message, event, usersData }) {
		const body = ui.norm(event.body || "");
		if (!body) return;
		const threadID = String(event.threadID);
		const raid = RAIDS.get(threadID);
		if (!raid) return;

		const uid = String(event.senderID || "");
		if (!uid || (global.GoatBot && String(global.GoatBot.botID) === uid)) return;

		if (!ATTACK_WORDS.includes(body)) return;

		const now = Date.now();
		const last = raid.cooldown.get(uid) || 0;
		if (now - last < ATTACK_CD) return; // تجاهل صامت — لا نُزعج بالتنبيهات
		raid.cooldown.set(uid, now);

		const crit = Math.random() < 0.12;
		let dmg = eco.rint(8, 18);
		if (crit) dmg = Math.floor(dmg * 2.5);
		dmg = Math.min(dmg, raid.hp);

		raid.hp -= dmg;
		raid.damage.set(uid, (raid.damage.get(uid) || 0) + dmg);

		const name = await ui.getName(usersData, uid);

		/* ————— هزيمة الزعيم ————— */
		if (raid.hp <= 0) {
			const totalDamage = [...raid.damage.values()].reduce((a, b) => a + b, 0) || 1;
			const entries = [...raid.damage.entries()];
			const names = await resolveNames(raid, usersData);
			closeRaid(raid);

			const rewards = [];
			for (const [pid, dmgDone] of entries) {
				const share = dmgDone / totalDamage;
				const credited = await eco.withWallet(usersData, pid, async w => {
					const before = w.money;
					const gain = Math.max(MIN_REWARD, Math.floor(w.money * BOSS_PCT * share));
					w.add(gain);
					w.best("biggestWin", gain);
					return w.money - before;
				});
				rewards.push({ pid, gain: credited, dmg: dmgDone });
			}
			rewards.sort((a, b) => b.gain - a.gain);

			const lines = rewards.slice(0, 5).map((r, i) => {
				const medal = ["🥇", "🥈", "🥉", "🏅", "🎖️"][i] || `${i + 1}`;
				return `   ${medal} ${names.get(r.pid) || "محارب"} — ⚔️ ${eco.fmt(r.dmg)} → 💰 +${eco.fmt(r.gain)}$`;
			});

			return message.send(
				`🏆 | انتصرتم! هُزم ${raid.emoji} ${raid.name}\n━━━━━━━━━━━━━━━━━━━\n` +
				`${name} وجّه الضربة القاضية (${eco.fmt(dmg)} ⚔️)\n` +
				"━━━━━━━━━━━━━━━━━━━\n" +
				`🎁 | الجوائز (${rewards.length} مقاتل):\n${lines.join("\n")}`
			);
		}

		/* ————— ضربة عادية ————— */
		const pct = Math.max(0, Math.ceil((raid.hp / raid.maxHp) * 100));
		return message.reply(
			`${crit ? "💥 ضربة قاضية!" : "⚔️"} ${name} ضرب ${raid.emoji} ${raid.name} بـ ${eco.fmt(dmg)}${crit ? " (×2.5)" : ""}\n` +
			`${bar(raid.hp, raid.maxHp)} ${pct}%  (❤️ ${eco.fmt(raid.hp)})`
		);
	}
};
