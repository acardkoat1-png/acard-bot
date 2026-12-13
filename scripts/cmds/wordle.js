/**
 * /wordle — لعبة ووردل العربية (5 أحرف)
 * مسار الملف: scripts/cmds/wordle.js
 *
 * الأوامر:
 *   /wordle open    → جولة مفتوحة للمجموعة: نفس الكلمة للجميع، لكل لاعب 6 محاولات، وأول من يحلّها يفوز
 *   /wordle closed  → جولة خاصة: صاحبها فقط من يخمّن
 *   /wordle stop    → إيقاف الجولة (صاحبها فقط)
 *
 * الرموز: 🟩 الحرف في مكانه · 🟨 موجود في مكان آخر · ⬛ غير موجود
 */
"use strict";

const eco = require("../../func/economy.js");
const ui = require("../../func/ui.js");
const WORDS = require("../../func/wordleWords.js");

const MAX_TRIES = 6;
const WORD_LEN = 5;
const MIN_BALANCE = 500;
const WIN_PCT_TOP = 0.06;
const WIN_PCT_BOTTOM = 0.03;
const WIN_PCT_STEP = 0.006;
const LOSE_PCT = 0.02;
const TIMEOUT_MS = 15 * 60 * 1000;
const MAX_BOARD_PLAYERS = 6;

const EMOJI = { green: "🟩", yellow: "🟨", red: "⬛" };
const EMPTY_ROW = "⬛⬛⬛⬛⬛";
const SEP = "━━━━━━━━━━━━━━━";
const ACTIVE = global.acardWordleGames || (global.acardWordleGames = new Map());

const OPEN_ALIASES = ["open", "public", "group", "all", "عامة", "عامه", "مفتوح", "مفتوحة", "مفتوحه", "جماعية", "جماعيه", "للجميع"];
const CLOSED_ALIASES = ["closed", "private", "solo", "خاص", "خاصة", "خاصه", "مغلق", "مغلقة", "مغلقه", "لوحدي"];
const STOP_ALIASES = ["stop", "end", "cancel", "ايقاف", "انهاء", "الغاء", "توقف"];

/* ————— أدوات ————— */

/** يحذف التشكيل والتطويل ويُبقي الأحرف العربية فقط */
function cleanGuess(text) {
	return String(text || "")
		.replace(/[\u064B-\u0652\u0670\u0640]/g, "")
		.replace(/[^\u0621-\u063A\u0641-\u064A]/g, "");
}

/** توحيد الحروف للمقارنة: أ إ آ ← ا · ى ← ي · ة ← ه · ؤ ← و · ئ ← ي */
function norm(word) {
	return cleanGuess(word)
		.replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627")
		.replace(/\u0649/g, "\u064A")
		.replace(/\u0629/g, "\u0647")
		.replace(/\u0624/g, "\u0648")
		.replace(/\u0626/g, "\u064A");
}

/** نتيجة التخمين: green / yellow / red مع مراعاة تكرار الحروف */
function feedback(guess, answer) {
	const n = answer.length;
	const res = new Array(n).fill("red");
	const used = new Array(n).fill(false);
	for (let i = 0; i < n; i++) {
		if (guess[i] === answer[i]) {
			res[i] = "green";
			used[i] = true;
		}
	}
	const counts = {};
	for (let i = 0; i < n; i++) {
		if (!used[i]) counts[answer[i]] = (counts[answer[i]] || 0) + 1;
	}
	for (let i = 0; i < n; i++) {
		if (res[i] === "green") continue;
		const ch = guess[i];
		if (counts[ch] > 0) {
			res[i] = "yellow";
			counts[ch] -= 1;
		}
	}
	return res;
}

/** نسبة الجائزة حسب عدد المحاولات */
function pctFor(attempts) {
	const pct = WIN_PCT_TOP - (attempts - 1) * WIN_PCT_STEP;
	return Math.max(WIN_PCT_BOTTOM, Number(pct.toFixed(4)));
}

/** سطر الإيموجي معكوساً ليُقرأ من اليمين إلى اليسار */
function rowText(result) {
	return result.map(r => EMOJI[r]).reverse().join("");
}

/** شبكة اللاعب: 6 أسطر */
function playerGrid(player) {
	const out = [];
	for (let i = 0; i < MAX_TRIES; i++) {
		if (i < player.guesses.length) {
			const g = player.guesses[i];
			out.push((i + 1) + "\ufe0f\u20e3 " + rowText(g.result) + "  " + g.word);
		}
		else {
			out.push((i + 1) + "\ufe0f\u20e3 " + EMPTY_ROW);
		}
	}
	return out.join("\n");
}

function timeLeft(game) {
	const ms = Math.max(0, game.deadline - Date.now());
	const m = Math.floor(ms / 60000);
	const s = Math.floor((ms % 60000) / 1000);
	return m + ":" + String(s).padStart(2, "0");
}

function prefix() {
	const p = global.GoatBot && global.GoatBot.config && global.GoatBot.config.prefix;
	return typeof p === "string" && p ? p : "/";
}

function helpText() {
	return [
		"🎯 | ووردل العربية",
		SEP,
		"🌐 " + prefix() + "wordle open — جولة مفتوحة: كل المجموعة تتنافس على نفس الكلمة، وأول من يحلّها يفوز",
		"🔒 " + prefix() + "wordle closed — جولة خاصة: أنت وحدك من يخمّن",
		"🛑 " + prefix() + "wordle stop — إيقاف جولتك",
		SEP,
		"✍️ خمّن كلمة من " + WORD_LEN + " أحرف عربية في " + MAX_TRIES + " محاولات",
		"🟩 في مكانه · 🟨 موجود بمكان آخر · ⬛ غير موجود",
		"⏳ مدة الجولة: 15 دقيقة"
	].join("\n");
}

function boardText(game) {
	const out = [];
	out.push("🎯 | ووردل العربية — " + (game.mode === "open" ? "🌐 مفتوحة للجميع" : "🔒 خاصة بصاحبها"));
	out.push(SEP);
	if (game.mode === "closed") {
		const p = game.players.get(String(game.author));
		if (p) out.push(playerGrid(p));
	}
	else {
		out.push("👥 اللاعبون: " + game.players.size + " · لكل لاعب " + MAX_TRIES + " محاولات");
		const list = [...game.players.values()].slice(0, MAX_BOARD_PLAYERS);
		for (const p of list) {
			out.push("");
			out.push((p.solved ? "🏆" : "🟢") + " " + p.name + " — " + p.guesses.length + "/" + MAX_TRIES);
			for (const g of p.guesses) out.push(rowText(g.result));
		}
		if (game.players.size > MAX_BOARD_PLAYERS) out.push("… و " + (game.players.size - MAX_BOARD_PLAYERS) + " لاعبين آخرين");
	}
	out.push(SEP);
	out.push("✍️ ردّ على هذه الرسالة بتخمينك (" + WORD_LEN + " أحرف عربية)");
	out.push("🟩 في مكانه · 🟨 موجود بمكان آخر · ⬛ غير موجود");
	out.push("⏳ المتبقي: " + timeLeft(game));
	return out.join("\n");
}

function gameKey(mode, threadID, uid) {
	return mode === "open" ? threadID + ":open" : threadID + ":closed:" + uid;
}

function addPlayer(game, uid, name) {
	const p = { id: String(uid), name: name || "لاعب", guesses: [], solved: false, busy: false };
	game.players.set(String(uid), p);
	return p;
}

function registerReply(game, messageID, commandName) {
	if (!messageID) return;
	global.GoatBot.onReply.set(messageID, {
		commandName: commandName || "wordle",
		messageID,
		author: game.author,
		threadID: game.threadID,
		game
	});
}

function clearGame(game) {
	game.alive = false;
	if (game.timer) {
		clearTimeout(game.timer);
		game.timer = null;
	}
	try {
		if (game.boardID) global.GoatBot.onReply.delete(game.boardID);
	}
	catch (e) { /* تجاهل */ }
	if (ACTIVE.get(game.key) === game) ACTIVE.delete(game.key);
}

function sendThread(message, text) {
	try {
		if (typeof message.send === "function") return message.send(text);
	}
	catch (e) { /* تجاهل */ }
	return message.reply(text);
}

async function endGame(game, message, winner) {
	clearGame(game);
	const out = [];
	out.push("🎯 | ووردل العربية — انتهت الجولة");
	out.push(SEP);
	if (game.mode === "open") {
		if (winner) out.push("🏆 الفائز: " + winner.name + " — من المحاولة " + winner.guesses.length + "/" + MAX_TRIES);
		else out.push("⏰ انتهى الوقت بدون فائز");
		out.push("💡 الكلمة كانت: " + game.answerDisp);
		out.push(SEP);
		for (const p of game.players.values()) {
			out.push((p.solved ? "🏆" : "🟢") + " " + p.name + " — " + p.guesses.length + "/" + MAX_TRIES);
		}
	}
	else {
		const p = game.players.get(String(game.author));
		if (p) out.push(playerGrid(p));
		out.push(SEP);
		out.push("💡 الكلمة كانت: " + game.answerDisp);
	}
	return sendThread(message, out.join("\n"));
}

function parseAction(raw) {
	const t = String(raw || "").trim().toLowerCase();
	if (!t) return null;
	if (OPEN_ALIASES.includes(t)) return "open";
	if (CLOSED_ALIASES.includes(t)) return "closed";
	if (STOP_ALIASES.includes(t)) return "stop";
	const n = norm(t);
	if (OPEN_ALIASES.includes(n)) return "open";
	if (CLOSED_ALIASES.includes(n)) return "closed";
	if (STOP_ALIASES.includes(n)) return "stop";
	return null;
}

/* ————— الأمر ————— */

module.exports = {
	config: {
		name: "wordle",
		aliases: ["ووردل", "ورجل", "كلمة", "تخمين"],
		version: "2.0",
		author: "Acard",
		countDown: 5,
		role: 0,
		category: "game",
		shortDescription: { ar: "🎯 لعبة ووردل العربية — خمّن كلمة من 5 أحرف (جولة مفتوحة للمجموعة أو خاصة)" },
		guide: {
			ar: "{pn} open — جولة مفتوحة للمجموعة: نفس الكلمة للجميع وأول من يحلّها يفوز"
				+ "\n{pn} closed — جولة خاصة بصاحبها فقط"
				+ "\n{pn} stop — إيقاف الجولة"
		}
	},

	onStart: async function ({ message, event, args, usersData, commandName }) {
		const senderID = String(event.senderID);
		const threadID = String(event.threadID);
		const action = parseAction(args[0]);

		if (action === "stop") {
			const openGame = ACTIVE.get(gameKey("open", threadID, senderID));
			const ownGame = ACTIVE.get(gameKey("closed", threadID, senderID));
			const game = ownGame || (openGame && String(openGame.author) === senderID ? openGame : null);
			if (!game) return message.reply("⚠️ | لا توجد جولة نشطة بدأتها في هذه المجموعة");
			clearGame(game);
			return message.reply("🛑 | تم إيقاف الجولة\n💡 | الكلمة كانت: " + game.answerDisp);
		}

		if (!action) return message.reply(helpText());

		const key = gameKey(action, threadID, senderID);
		if (ACTIVE.has(key)) {
			return message.reply("⚠️ | لديك جولة " + (action === "open" ? "مفتوحة" : "خاصة") + " نشطة بالفعل هنا\n🛑 | أوقفها أولاً بكتابة " + prefix() + "wordle stop");
		}

		if (action === "closed") {
			const balance = await eco.withWallet(usersData, senderID, async w => w.money);
			if (balance < MIN_BALANCE) {
				return message.reply("❌ | تحتاج " + eco.fmt(MIN_BALANCE) + "$ على الأقل لبدء جولة خاصة\n💳 | رصيدك: " + eco.fmt(balance) + "$");
			}
		}

		const answerDisp = eco.pick(WORDS);
		const game = {
			key,
			mode: action,
			threadID,
			author: senderID,
			answer: norm(answerDisp),
			answerDisp,
			players: new Map(),
			startedAt: Date.now(),
			deadline: Date.now() + TIMEOUT_MS,
			boardID: null,
			alive: true,
			timer: null
		};
		addPlayer(game, senderID, await ui.getName(usersData, senderID));
		ACTIVE.set(key, game);

		const info = await ui.replyInfo(message, boardText(game));
		game.boardID = info && info.messageID;
		registerReply(game, game.boardID, commandName);

		game.timer = setTimeout(() => {
			if (!game.alive) return;
			endGame(game, message, null).catch(() => { /* تجاهل */ });
		}, TIMEOUT_MS);
	},

	onReply: async function ({ message, event, usersData, Reply, commandName }) {
		const game = Reply && Reply.game;
		if (!game || !game.alive || ACTIVE.get(game.key) !== game) return;

		const uid = String(event.senderID);
		if (game.mode === "closed" && uid !== String(game.author)) return;

		let player = game.players.get(uid);
		if (!player) player = addPlayer(game, uid, await ui.getName(usersData, uid));

		if (player.busy) return;
		if (player.solved) return message.reply("✅ | حللت هذه الكلمة بالفعل — بانتظار بقية اللاعبين");

		const raw = cleanGuess(event.body);
		if (raw.length !== WORD_LEN) {
			return message.reply("⚠️ | اكتب كلمة من " + WORD_LEN + " أحرف عربية بالضبط (كتبت " + raw.length + ")");
		}

		player.busy = true;
		try {
			const guess = norm(raw);
			const result = feedback(guess, game.answer);
			player.guesses.push({ word: raw, result });
			const attempts = player.guesses.length;

			if (guess === game.answer) {
				player.solved = true;
				const pct = pctFor(attempts);
				const payout = await eco.withWallet(usersData, uid, async w => {
					const before = w.money;
					w.add(Math.max(100, Math.floor(before * pct)));
					const credited = w.money - before;
					w.recordGame("wordle", true);
					w.best("biggestWin", credited);
					return { credited, balance: w.money };
				});
				const out = [];
				out.push(playerGrid(player));
				out.push(SEP);
				out.push("🎉 | أحسنت" + (game.mode === "open" ? " " + player.name : "") + "! حللتها من المحاولة " + attempts + "/" + MAX_TRIES);
				out.push("💰 | ربحت: +" + eco.fmt(payout.credited) + "$  (" + Math.round(pct * 100) + "%)");
				out.push("💳 | رصيدك: " + eco.fmt(payout.balance) + "$");
				const info = await ui.replyInfo(message, out.join("\n"));
				registerReply(game, info && info.messageID, commandName);
				if (game.mode === "open") await endGame(game, message, player);
				else clearGame(game);
				return;
			}

			if (attempts >= MAX_TRIES) {
				const out = [];
				out.push(playerGrid(player));
				out.push(SEP);
				out.push("❌ | انتهت محاولاتك! الكلمة كانت: " + game.answerDisp);
				if (game.mode === "closed") {
					const after = await eco.withWallet(usersData, uid, async w => {
						const before = w.money;
						w.add(-Math.max(50, Math.floor(before * LOSE_PCT)));
						w.recordGame("wordle", false);
						return { penalty: before - w.money, balance: w.money };
					});
					out.push("💸 | خسرت: -" + eco.fmt(after.penalty) + "$  (" + Math.round(LOSE_PCT * 100) + "%)");
					out.push("💳 | رصيدك: " + eco.fmt(after.balance) + "$");
				}
				const info = await ui.replyInfo(message, out.join("\n"));
				registerReply(game, info && info.messageID, commandName);
				if (game.mode === "closed") clearGame(game);
				return;
			}

			const out = [];
			out.push(playerGrid(player));
			out.push(SEP);
			out.push("⏳ | باقي لك " + (MAX_TRIES - attempts) + " من " + MAX_TRIES + " محاولات");
			out.push("✍️ | ردّ على هذه الرسالة بتخمين آخر · المتبقي: " + timeLeft(game));
			const info = await ui.replyInfo(message, out.join("\n"));
			registerReply(game, info && info.messageID, commandName);
		}
		finally {
			player.busy = false;
		}
	}
};
