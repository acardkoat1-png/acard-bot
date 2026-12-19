/**
 * /party — غرف تنافسية منفصلة (مجموعة ماسنجر لكل غرفة) مع تصنيف LT5 → HT1 لكل مود
 * مسار الملف: scripts/cmds/party.js
 * المودات: أسئلة · تركيب · تكرار · ووردل · القنبلة
 */
const rooms = require("../../func/rooms.js");
const games = require("../../func/partyGames.js");
const ui = require("../../func/ui.js");

const matches = new Map();           // threadID -> match
const MODE_KEYS = Object.keys(games.MODES);
const MAX_PLAYERS = 6;
const CREATE_GAP = 45 * 1000;        // فاصل بين إنشاء مجموعتين (حماية الحساب)
let apiRef = null;
let lastCreateAt = 0;
let sweeping = false;
const warned = new Set();

/* ————————————————— أدوات ————————————————— */
function botID() {
	try { return String((global.GoatBot && global.GoatBot.botID) || (apiRef && apiRef.getCurrentUserID && apiRef.getCurrentUserID()) || ""); }
	catch (e) { return ""; }
}

function call(fn, ...args) {
	return new Promise((resolve, reject) => {
		let done = false;
		const timer = setTimeout(() => { if (!done) { done = true; reject(new Error("انتهت مهلة فيسبوك")); } }, 25000);
		try {
			const r = fn(...args, (err, res) => {
				if (done) return;
				done = true; clearTimeout(timer);
				if (err) reject(err); else resolve(res);
			});
			if (r && typeof r.then === "function") r.catch(() => { });
		}
		catch (e) { if (!done) { done = true; clearTimeout(timer); reject(e); } }
	});
}

function errText(e) {
	if (!e) return "خطأ غير معروف";
	if (typeof e === "string") return e;
	return e.errorSummary || e.errorDescription || e.error || e.message || JSON.stringify(e).slice(0, 120);
}

function mentionObjs(list) {
	return (list || []).map(p => ({ tag: `@${p.name}`, id: String(p.id) }));
}

async function say(api, tid, text, mentions) {
	try {
		const form = mentions && mentions.length ? { body: text, mentions: mentionObjs(mentions) } : text;
		return await call(api.sendMessage.bind(api), form, tid);
	}
	catch (e) { console.log("[party] تعذّر الإرسال:", errText(e)); return null; }
}

function makeIO(api, tid) {
	return {
		send: (text, mentions) => say(api, tid, text, mentions),
		edit: async (messageID, text) => {
			if (typeof api.editMessage !== "function") return false;
			try { await call(api.editMessage.bind(api), text, messageID); return true; }
			catch (e) { return false; }
		}
	};
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function modeLine() {
	return MODE_KEYS.map(k => `${games.MODES[k].emoji} ${games.MODES[k].label}`).join(" · ");
}

function tierLine(mode, uid) {
	const t = rooms.tierOf(mode, uid);
	return `${rooms.TIER_EMOJI[t.tier] || "⬜"} ${t.tier} (${t.rating})`;
}

/* ————————————————— إغلاق الغرفة ————————————————— */
async function closeRoom(api, party, reason) {
	if (!party || party.state === "closed") return;
	const m = party.threadID && matches.get(party.threadID);
	if (m) { m.stop(); matches.delete(party.threadID); }
	const tid = party.threadID;
	rooms.closeParty(party);
	warned.delete(party.id);

	if (tid) {
		await say(api, tid, `🔒 ${ui.bold("ROOM CLOSED")}\n${reason}\nشكرًا للجميع، وإلى لقاء قريب! 👋`);
		let ids = party.members.map(x => x.id);
		try {
			const info = await call(api.getThreadInfo.bind(api), tid);
			if (info && Array.isArray(info.participantIDs)) ids = [...new Set([...ids, ...info.participantIDs.map(String)])];
		}
		catch (e) { /* نكتفي بقائمتنا */ }
		const me = botID();
		for (const id of ids.filter(x => x && x !== me)) {
			try { await call(api.removeUserFromGroup.bind(api), id, tid); }
			catch (e) { console.log("[party] تعذّر طرد", id, errText(e)); }
			await sleep(900);
		}
		try { if (me) await call(api.removeUserFromGroup.bind(api), me, tid); } catch (e) { /* قد لا يسمح */ }
		try { await call(api.deleteThread.bind(api), tid); } catch (e) { /* تجاهل */ }
	}
	await say(api, rooms.mainThreadID(), `🔒 أُغلقت غرفة «${party.title}»\n📌 السبب: ${reason}`);
}

async function sweep() {
	if (sweeping || !apiRef) return;
	sweeping = true;
	try {
		const now = Date.now();
		for (const p of rooms.activeParties()) {
			const why = rooms.expiryReason(p, now);
			if (why) { await closeRoom(apiRef, p, `إغلاق تلقائي — ${why}`); continue; }
			// تنبيه قبل الإغلاق بالخمول بثلاث دقائق
			if (p.state === "open" && !warned.has(p.id) && now - p.lastActive > rooms.IDLE_TTL - 3 * 60 * 1000 && !matches.has(p.threadID)) {
				warned.add(p.id);
				await say(apiRef, p.threadID, "⚠️ ستُغلق الغرفة بعد 3 دقائق بسبب الخمول.\nاكتب أي رسالة لإبقائها مفتوحة.");
			}
		}
	}
	catch (e) { console.log("[party] sweep:", e.message); }
	finally { sweeping = false; }
}

/* ————————————————— نتائج المباراة ————————————————— */
async function handleFinish(api, party, mode, matchInfo, result) {
	matches.delete(party.threadID);
	rooms.touch(party);
	const M = games.MODES[mode];
	const sorted = result.placements.slice().sort((a, b) => b.score - a.score || (b.tie || 0) - (a.tie || 0));
	const medals = ["🥇", "🥈", "🥉"];

	let changes = [];
	if (sorted.length >= 2) {
		changes = rooms.applyMatch(mode, sorted.map(p => ({ id: p.id, score: p.score + (p.tie || 0) / 1000 })));
	}
	const byId = Object.fromEntries(changes.map(c => [c.id, c]));
	const unit = (result.extra && result.extra.unit) || "نقطة";

	const lines = sorted.map((p, i) => {
		const c = byId[p.id];
		const move = c ? `${c.delta >= 0 ? "+" : ""}${c.delta} ▸ ${c.before.tier === c.after.tier ? c.after.tier : `${c.before.tier} → ${c.after.tier}`}` : "";
		return `${medals[i] || `${i + 1}.`} ${p.name} — ${p.score} ${unit}${move ? `  (${move})` : ""}${p.note ? `\n     ${p.note}` : ""}`;
	});
	const winner = sorted[0];

	await say(api, party.threadID,
		`🏁 ${ui.bold("RESULTS")} · ${M.label}\n${ui.LINE}\n${lines.join("\n")}\n${ui.LINE}\n🏆 الفائز: ${winner.name}\n↩️ مباراة جديدة: ${(global.GoatBot.config.prefix || "/")}party start <المود> — أو ${(global.GoatBot.config.prefix || "/")}party close`);

	const short = sorted.slice(0, 3).map((p, i) => `${medals[i]} ${p.name} (${p.score})`).join("  ");
	await say(api, rooms.mainThreadID(), `🏁 ${ui.bold("MATCH")} · ${M.emoji} ${M.label} — ${party.title}\n${short}`);
}

/* ————————————————— الأمر ————————————————— */
function helpText(prefix) {
	return [
		`🎮 ${ui.bold("PARTY")} · الغرف التنافسية`,
		ui.LINE,
		`1️⃣ ${prefix}party create — أنشئ غرفتك`,
		`2️⃣ ${prefix}party invite — بالرد على شخص أو منشنه لدعوته`,
		`3️⃣ ${prefix}party accept — لقبول دعوة وصلتك`,
		`4️⃣ داخل الغرفة: ${prefix}party start <المود>`,
		`5️⃣ ${prefix}party close — لإغلاقها`,
		ui.LINE,
		`المودات: ${modeLine()}`,
		`📊 ${prefix}party rank <المود> · ${prefix}party tier`,
		`📋 ${prefix}party list · ${prefix}party status · ${prefix}party leave`
	].join("\n");
}

module.exports = {
	config: {
		name: "party",
		aliases: ["duels", "duel", "غرفة", "بارتي"],
		version: "1.0",
		author: "Acard",
		countDown: 3,
		role: { onStart: 0, onChat: 0 },
		category: "game",
		shortDescription: { ar: "غرف تنافسية منفصلة مع تصنيف LT5-HT1", en: "Private competitive rooms with tiers" },
		description: { ar: "غرف تنافسية منفصلة مع تصنيف LT5-HT1", en: "Private competitive rooms with tiers" },
		guide: { ar: "{pn} create · invite · accept · start <مود> · close · rank <مود> · tier", en: "{pn} create/invite/accept/start/close" },
		guideAdmin: "الأدمن يستطيع إغلاق أي غرفة: {pn} close (داخل الغرفة)"
	},

	onLoad: async function ({ api }) {
		apiRef = api;
		const t = setInterval(sweep, 30000);
		if (t.unref) t.unref();
		setTimeout(sweep, 20000);
	},

	onStart: async function ({ api, event, usersData, prefix }) {
		apiRef = api;
		const uid = String(event.senderID);
		const tid = String(event.threadID);
		const isAdmin = ui.isBotAdmin(uid);
		const tokens = ui.rawArgs(event);
		const sub = ui.norm(tokens[0] || "");
		const reply = (text, mentions) => say(api, tid, text, mentions);
		const main = rooms.mainThreadID();
		const myName = await ui.getName(usersData, uid);

		const SUB = (...w) => w.map(ui.norm).includes(sub);

		if (!sub || SUB("help", "مساعده", "مساعدة")) return reply(helpText(prefix));

		/* ——— إنشاء ——— */
		if (SUB("create", "new", "انشاء", "إنشاء", "انشئ")) {
			if (rooms.findByThread(tid)) return reply("ℹ️ أنت داخل غرفة بالفعل. أنشئ الغرف من المجموعة الرئيسية.");
			const existing = rooms.findByHost(uid) || rooms.findByMember(uid);
			if (existing) {
				return reply(`ℹ️ لديك غرفة قائمة: «${existing.title}» (${existing.state === "lobby" ? "بانتظار أول لاعب" : "مفتوحة"}).\nأغلقها بـ ${prefix}party close قبل إنشاء غرفة أخرى.`);
			}
			const p = rooms.createLobby(uid, myName);
			return reply(
				`🎮 ${ui.bold("ROOM CREATED")}\n${ui.LINE}\n📛 ${p.title}\n👑 المضيف: @${myName}\n${ui.LINE}\n` +
				`↩️ ادعُ لاعبًا بالرد على رسالته أو منشنه:\n${prefix}party invite\n` +
				`⏳ ستُنشأ مجموعة الغرفة فور قبول أول لاعب (يلزم لاعبان على الأقل). مهلة الانتظار 10 دقائق.`,
				[{ id: uid, name: myName }]
			);
		}

		/* ——— دعوة ——— */
		if (SUB("invite", "دعوه", "دعوة", "ادع")) {
			const party = rooms.findByHost(uid);
			if (!party) return reply(`⚠️ ليست لديك غرفة. أنشئ واحدة أولًا: ${prefix}party create`);
			const target = ui.getTarget(event);
			if (!target) return reply(`⚠️ حدّد اللاعب بالرد على رسالته أو بمنشنه.\nمثال: ردّ عليه واكتب ${prefix}party invite`);
			if (target === uid) return reply("😅 لا يمكنك دعوة نفسك.");
			if (target === botID()) return reply("🤖 لا يمكنك دعوة البوت.");
			if (party.members.some(m => m.id === target)) return reply("ℹ️ هذا اللاعب في غرفتك بالفعل.");
			if (party.members.length >= MAX_PLAYERS) return reply(`⚠️ الغرفة ممتلئة (${MAX_PLAYERS} لاعبين).`);
			const other = rooms.findByMember(target);
			if (other) return reply("⚠️ هذا اللاعب موجود في غرفة أخرى حاليًا.");
			const tName = await ui.getName(usersData, target);
			rooms.addInvite(party, target, uid);
			rooms.touch(party);
			return say(api, main,
				`📨 ${ui.bold("INVITE")}\n@${tName}، دعاك @${myName} إلى «${party.title}»\n${ui.LINE}\n✅ للقبول اكتب: ${prefix}party accept\n⏳ الدعوة صالحة 5 دقائق`,
				[{ id: target, name: tName }, { id: uid, name: myName }]);
		}

		/* ——— قبول ——— */
		if (SUB("accept", "قبول", "اقبل", "join")) {
			const found = rooms.findInviteFor(uid);
			if (!found) return reply(`ℹ️ لا توجد دعوة صالحة لك. اطلب من المضيف أن يدعوك بـ ${prefix}party invite`);
			const party = found.party;
			if (rooms.findByMember(uid)) return reply("ℹ️ أنت في غرفة بالفعل.");
			if (party.members.length >= MAX_PLAYERS) return reply("⚠️ الغرفة ممتلئة.");
			const link = `https://www.facebook.com/profile.php?id=${botID()}`;
			const failMsg = (why) => reply(
				`⚠️ تعذّرت إضافتك يا @${myName}.\n${ui.LINE}\n` +
				`1️⃣ أرسل طلب صداقة للبوت: ${link}\n(يقبله البوت تلقائيًا خلال ثوانٍ)\n` +
				`2️⃣ ثم اكتب ${prefix}party accept مجددًا — الدعوة ما زالت صالحة.\n` +
				`🔎 السبب التقني: ${why}`,
				[{ id: uid, name: myName }]);

			if (party.state === "lobby") {
				const wait = CREATE_GAP - (Date.now() - lastCreateAt);
				if (wait > 0) return reply(`⏳ انتظر ${ui.fmtDuration(wait)} ثم أعد المحاولة (حماية حساب البوت).`);
				lastCreateAt = Date.now();
				let threadID;
				try {
					threadID = await call(api.createNewGroup.bind(api), [party.hostID, uid], party.title);
				}
				catch (e) { return failMsg(errText(e)); }
				if (!threadID) return failMsg("لم يرجع فيسبوك معرّف المجموعة");
				party.threadID = String(threadID);
				party.state = "open";
				rooms.addMember(party, uid, myName);
				rooms.clearInvite(party, uid);
				rooms.touch(party);
				try { await call(api.setTitle.bind(api), party.title, party.threadID); } catch (e) { /* العنوان وُضع عند الإنشاء */ }
				await say(api, party.threadID,
					`🎮 ${ui.bold("WELCOME")} · ${party.title}\n${ui.LINE}\n👑 المضيف: @${party.hostName}\n👤 اللاعب: @${myName}\n${ui.LINE}\n` +
					`▶️ ${prefix}party start <المود>\nالمودات: ${modeLine()}\n🔒 للإغلاق: ${prefix}party close`,
					[{ id: party.hostID, name: party.hostName }, { id: uid, name: myName }]);
				return reply(`✅ أُنشئت الغرفة «${party.title}» وانضم @${myName}. افتح المجموعة الجديدة في قائمة محادثاتك.`, [{ id: uid, name: myName }]);
			}

			try { await call(api.addUserToGroup.bind(api), uid, party.threadID); }
			catch (e) { return failMsg(errText(e)); }
			rooms.addMember(party, uid, myName);
			rooms.clearInvite(party, uid);
			rooms.touch(party);
			await say(api, party.threadID, `👋 انضم @${myName} إلى الغرفة! (${party.members.length}/${MAX_PLAYERS})`, [{ id: uid, name: myName }]);
			return reply(`✅ أُضيف @${myName} إلى «${party.title}».`, [{ id: uid, name: myName }]);
		}

		/* ——— بدء مباراة ——— */
		if (SUB("start", "ابدأ", "ابدا", "بدء", "play")) {
			const party = rooms.findByThread(tid);
			if (!party) return reply("⚠️ هذا الأمر يعمل داخل غرفة فقط.");
			if (party.hostID !== uid && !isAdmin) return reply("⚠️ المضيف وحده يبدأ المباريات.");
			if (matches.has(tid)) return reply("⚠️ هناك مباراة جارية. أوقفها بـ " + prefix + "party stop");
			const mode = games.modeFrom(tokens[1]);
			if (!mode) {
				return reply(`⚠️ اختر مودًا صحيحًا:\n${MODE_KEYS.map(k => `• ${games.MODES[k].emoji} ${games.MODES[k].label} — ${prefix}party start ${games.MODES[k].aliases[0]}\n   ${games.MODES[k].desc}`).join("\n")}`);
			}
			if (party.members.length < 2) return reply(`⚠️ يلزم لاعبان على الأقل. ادعُ لاعبًا بـ ${prefix}party invite (من المجموعة الرئيسية).`);
			let rounds = parseInt(ui.toLatinDigits(tokens[2] || ""), 10);
			if (!Number.isInteger(rounds) || rounds < 1 || rounds > 20) rounds = undefined;

			const players = party.members.slice(0, MAX_PLAYERS);
			const io = makeIO(api, tid);
			const match = games.createMatch(mode, {
				io, players, rounds,
				onFinish: (res) => handleFinish(api, party, mode, match, res)
			});
			matches.set(tid, match);
			rooms.touch(party);
			const M = games.MODES[mode];
			await reply(`${ui.head(M.emoji, M.en, M.label)}\n👥 اللاعبون: ${players.map(p => p.name).join("، ")}\n🚀 تبدأ المباراة الآن…`);
			await sleep(1500);
			match.start();
			return;
		}

		if (SUB("stop", "ايقاف", "إيقاف", "وقف")) {
			const party = rooms.findByThread(tid);
			if (!party) return reply("⚠️ هذا الأمر يعمل داخل غرفة فقط.");
			if (party.hostID !== uid && !isAdmin) return reply("⚠️ المضيف وحده يوقف المباراة.");
			const m = matches.get(tid);
			if (!m) return reply("ℹ️ لا توجد مباراة جارية.");
			m.stop(); matches.delete(tid);
			return reply("🛑 أُوقفت المباراة (لا تُحتسب في التصنيف).");
		}

		/* ——— إغلاق ——— */
		if (SUB("close", "اغلاق", "إغلاق", "اغلق", "end")) {
			let party = rooms.findByThread(tid) || rooms.findByHost(uid);
			if (!party) return reply("ℹ️ لا توجد غرفة لتغلقها.");
			if (party.hostID !== uid && !isAdmin) return reply("⚠️ المضيف وحده يغلق الغرفة.");
			await reply("🔒 جارٍ إغلاق الغرفة…");
			await closeRoom(api, party, party.hostID === uid ? "أغلقها المضيف" : "أغلقها الأدمن");
			return;
		}

		/* ——— مغادرة / طرد ——— */
		if (SUB("leave", "مغادره", "مغادرة", "خروج")) {
			const party = rooms.findByThread(tid) || rooms.findByMember(uid);
			if (!party || !party.members.some(m => m.id === uid)) return reply("ℹ️ لست في غرفة.");
			if (party.hostID === uid) return reply(`👑 أنت المضيف. أغلق الغرفة بـ ${prefix}party close`);
			rooms.removeMember(party, uid);
			if (party.threadID) { try { await call(api.removeUserFromGroup.bind(api), uid, party.threadID); } catch (e) { /* تجاهل */ } }
			return say(api, rooms.mainThreadID(), `👋 غادر ${myName} غرفة «${party.title}»`);
		}

		if (SUB("kick", "طرد", "اطرد")) {
			const party = rooms.findByThread(tid);
			if (!party) return reply("⚠️ هذا الأمر يعمل داخل غرفة فقط.");
			if (party.hostID !== uid && !isAdmin) return reply("⚠️ المضيف وحده يطرد.");
			const target = ui.getTarget(event);
			if (!target || !party.members.some(m => m.id === target)) return reply("⚠️ حدّد لاعبًا من الغرفة بالرد أو بالمنشن.");
			if (target === party.hostID) return reply("😅 لا يمكن طرد المضيف.");
			rooms.removeMember(party, target);
			try { await call(api.removeUserFromGroup.bind(api), target, party.threadID); } catch (e) { return reply("⚠️ تعذّر الطرد: " + errText(e)); }
			return reply("👢 تم الطرد.");
		}

		/* ——— قوائم وتصنيف ——— */
		if (SUB("list", "قائمه", "قائمة")) {
			const list = rooms.activeParties();
			if (!list.length) return reply("📭 لا توجد غرف مفتوحة الآن.");
			return reply(`📋 ${ui.bold("ROOMS")}\n${ui.LINE}\n` + list.map(p => `• ${p.title} — ${p.members.length} لاعبين ${p.state === "lobby" ? "(بانتظار لاعب)" : matches.has(p.threadID) ? "(قيد اللعب)" : ""}`).join("\n"));
		}

		if (SUB("status", "حاله", "حالة")) {
			const party = rooms.findByThread(tid) || rooms.findByMember(uid);
			if (!party) return reply(`ℹ️ لست في غرفة. أنشئ واحدة: ${prefix}party create`);
			const left = Math.max(0, rooms.MAX_TTL - (Date.now() - party.createdAt));
			return reply(`📛 ${party.title}\n👑 المضيف: ${party.hostName}\n👥 اللاعبون: ${party.members.map(m => m.name).join("، ")}\n🎮 ${matches.has(party.threadID) ? "مباراة جارية" : "لا توجد مباراة"}\n⏳ ينتهي عمر الغرفة بعد ${ui.fmtDuration(left)}`);
		}

		if (SUB("rank", "ترتيب", "top")) {
			const mode = games.modeFrom(tokens[1]);
			if (!mode) {
				const lines = MODE_KEYS.map(k => {
					const top = rooms.leaderboard(k, 1)[0];
					return `${games.MODES[k].emoji} ${games.MODES[k].label}: ${top ? `${rooms.TIER_EMOJI[top.tier] || "🏅"} ${top.tier} (${top.rating})` : "—"}`;
				});
				return reply(`🏆 ${ui.bold("TIERS")}\n${ui.LINE}\n${lines.join("\n")}\n${ui.LINE}\nللتفاصيل: ${prefix}party rank <المود>`);
			}
			const board = rooms.leaderboard(mode, 10);
			if (!board.length) return reply("📭 لا توجد نتائج بعد في هذا المود.");
			const names = await Promise.all(board.map(b => ui.getName(usersData, b.uid)));
			return reply(`🏆 ${ui.bold("RANKS")} · ${games.MODES[mode].label}\n${ui.LINE}\n` +
				board.map((b, i) => `${i + 1}. ${rooms.TIER_EMOJI[b.tier]} ${b.tier} — ${names[i]} (${b.rating}) · ${b.w}/${b.g}`).join("\n"));
		}

		if (SUB("tier", "رتبه", "رتبة", "رتبتي")) {
			const target = ui.getTarget(event) || uid;
			const name = target === uid ? myName : await ui.getName(usersData, target);
			return reply(`📊 ${ui.bold("TIERS")} · ${name}\n${ui.LINE}\n` + MODE_KEYS.map(k => `${games.MODES[k].emoji} ${games.MODES[k].label}: ${tierLine(k, target)}`).join("\n"));
		}

		// تصحيح ذكي
		const subs = ["create", "invite", "accept", "start", "stop", "close", "leave", "kick", "list", "status", "rank", "tier"];
		const guess = ui.closest(tokens[0], subs);
		return reply(`⚠️ لم أفهم «${tokens[0]}».${guess ? `\nهل تقصد: ${prefix}party ${guess} ؟` : ""}\n${ui.LINE}\n${helpText(prefix)}`);
	},

	// توجيه رسائل الغرف إلى المباراة الجارية + تمديد عمر الغرفة
	onChat: async function ({ api, event }) {
		if (!event.body || !event.threadID) return;
		const tid = String(event.threadID);
		const party = rooms.findByThread(tid);
		if (!party) return;
		if (Date.now() - party.lastActive > 20000) rooms.touch(party);
		warned.delete(party.id);
		const m = matches.get(tid);
		if (m && !m.finished) await m.onMessage(event);
	},

	// للاختبار
	__internals: { matches, closeRoom, sweep, setApi: (a) => { apiRef = a; }, resetCreateGap: () => { lastCreateAt = 0; } }
};
