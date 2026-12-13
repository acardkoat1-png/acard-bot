/**
 * /tops — لوحات الصدارة على شكل صورة
 * مسار الملف: scripts/cmds/tops.js
 * اللوحات: النجوم 🌟 / الأموال 💰 / الرسائل 💬 / أفضل مقامر 🎲 / الأعضاء المضافون 👥 / الأكثر نشاطًا 🔥
 * يمكن الردّ على صورة القائمة باسم اللوحة لعرضها.
 */
const fs = require("fs-extra");
const path = require("path");
const axios = require("axios");
const { createCanvas, loadImage } = require("canvas");
const eco = require("../../func/economy.js");
const ui = require("../../func/ui.js");

const AVATAR_TOKEN = "6628568379%7Cc1e620fa708a1d5696fb991c1bde5662";
const TTL = 15 * 60 * 1000;
const WIDTH = 900;
const HEADER = 176;
const ROW_H = 70;
const FOOTER = 70;
const TOP_N = 10;

const C = { gold: "#f5c542", cyan: "#4fc3f7", green: "#7ee0a1", pink: "#ff7eb6", orange: "#ff8a65", violet: "#b39ddb" };

function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }

/* ————————————————— تعريف اللوحات ————————————————— */
const BOARDS = [
	{ key: "stars", names: ["stars", "نجوم", "نجمه", "النجوم", "star"], title: "STARS LEADERBOARD", emoji: "🌟", color: C.gold, get: u => num(u.data.stars), fmt: v => `${eco.fmt(v)} 🌟`, unit: "نجمة" },
	{ key: "money", names: ["money", "فلوس", "اموال", "الاموال", "رصيد", "المال"], title: "RICHEST MEMBERS", emoji: "💰", color: C.green, get: u => eco.toMoney(u.data.money), fmt: v => "$" + eco.short(v), unit: "دولار" },
	{ key: "messages", names: ["messages", "رسائل", "الرسائل", "msg", "الرسايل"], title: "MOST MESSAGES", emoji: "💬", color: C.cyan, get: u => num(u.data.msgCount), fmt: v => `${eco.fmt(v)} 💬`, unit: "رسالة" },
	{ key: "gambler", names: ["gambler", "قمار", "المقامر", "القمار", "مقامر"], title: "BEST GAMBLER", emoji: "🎲", color: C.pink, get: u => num(u.data.stats && u.data.stats.biggestWin), fmt: v => "$" + eco.short(v), unit: "دولار" },
	{ key: "invites", names: ["invites", "اعضاء", "الاعضاء", "دعوات", "اضاف", "اضافه"], title: "TOP INVITERS", emoji: "👥", color: C.violet, get: u => num(u.data.invites), fmt: v => `${eco.fmt(v)} 👥`, unit: "عضو" },
	{ key: "active", names: ["active", "نشاط", "انشط", "الاكثر نشاطا", "نشيط"], title: "MOST ACTIVE", emoji: "🔥", color: C.orange, get: u => num(u.data.msgCount) + num(u.data.gamesPlayed) * 5, fmt: v => `${eco.fmt(v)} ⚡`, unit: "نقطة" }
];

function findBoard(text) {
	const key = ui.norm(text);
	if (!key) return null;
	const exact = BOARDS.find(b => b.names.map(ui.norm).includes(key) || ui.norm(b.key) === key);
	if (exact) return exact;
	const allNames = BOARDS.flatMap(b => b.names.map(ui.norm));
	const near = ui.closest(key, allNames);
	if (!near) return null;
	return BOARDS.find(b => b.names.map(ui.norm).includes(near)) || null;
}

/* ————————————————— أدوات الرسم ————————————————— */
async function loadAvatar(uid) {
	try {
		const url = `https://graph.facebook.com/${uid}/picture?height=240&width=240&access_token=${AVATAR_TOKEN}`;
		const res = await axios.get(url, { responseType: "arraybuffer", timeout: 12000 });
		return await loadImage(Buffer.from(res.data));
	}
	catch (e) { return null; }
}

function drawAvatar(ctx, avatar, name, x, y, size, ring) {
	const r = size / 2;
	ctx.save();
	ctx.beginPath(); ctx.arc(x + r, y + r, r, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
	if (avatar) ctx.drawImage(avatar, x, y, size, size);
	else {
		const palette = ["#1565c0", "#6a1b9a", "#00695c", "#bf360c", "#4e342e", "#37474f"];
		const letter = String(name || "?").trim().charAt(0).toUpperCase();
		ctx.fillStyle = palette[(letter.charCodeAt(0) || 0) % palette.length];
		ctx.fillRect(x, y, size, size);
		ctx.fillStyle = "#fff"; ctx.font = `bold ${Math.floor(size * 0.42)}px ${ui.FONT}`;
		ctx.textAlign = "center"; ctx.textBaseline = "middle";
		ctx.fillText(letter, x + r, y + r + 2);
		ctx.textBaseline = "alphabetic";
	}
	ctx.restore();
	ctx.beginPath(); ctx.arc(x + r, y + r, r + 2, 0, Math.PI * 2);
	ctx.strokeStyle = ring; ctx.lineWidth = 3; ctx.stroke();
}

async function renderBoard(board, players) {
	const count = players.length;
	const H = HEADER + Math.max(1, count) * ROW_H + FOOTER;
	const canvas = createCanvas(WIDTH, H);
	const ctx = canvas.getContext("2d");

	const g = ctx.createLinearGradient(0, 0, WIDTH, H);
	g.addColorStop(0, "#080c17"); g.addColorStop(1, "#101b33");
	ctx.fillStyle = g; ctx.fillRect(0, 0, WIDTH, H);
	ctx.fillStyle = "rgba(245,197,66,0.06)";
	ctx.beginPath(); ctx.arc(120, 40, 180, 0, Math.PI * 2); ctx.fill();
	ctx.fillStyle = "rgba(79,195,247,0.06)";
	ctx.beginPath(); ctx.arc(WIDTH - 100, 120, 200, 0, Math.PI * 2); ctx.fill();

	// الترويسة
	ctx.textAlign = "center";
	ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.font = `bold 15px ${ui.FONT}`;
	ctx.fillText("A C A R D   •   LEADERBOARDS", WIDTH / 2, 46);
	ctx.fillStyle = "#fff"; ctx.font = `bold 46px ${ui.FONT}`;
	ctx.fillText(`${board.emoji}  ${board.title}`, WIDTH / 2, 104);
	ctx.fillStyle = board.color; ctx.font = `bold 17px ${ui.FONT}`;
	ctx.fillText(ui.rtl(`أفضل ${Math.max(1, count)} في «${board.names[1] || board.key}»`), WIDTH / 2, 140);
	ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 1;
	ctx.beginPath(); ctx.moveTo(40, 162); ctx.lineTo(WIDTH - 40, 162); ctx.stroke();

	if (!count) {
		ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.font = `20px ${ui.FONT}`;
		ctx.fillText("لا توجد بيانات بعد", WIDTH / 2, HEADER + ROW_H);
		return canvas.toBuffer("image/png");
	}

	// الصور بالتوازي
	const avatars = await Promise.all(players.map(p => loadAvatar(p.id)));
	const top = players[0].value || 1;

	players.forEach((p, i) => {
		const x = 40, y = HEADER + i * ROW_H, w = WIDTH - 80, h = ROW_H - 12;
		const medal = ["🥇", "🥈", "🥉"][i] || "";
		ctx.fillStyle = i < 3 ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.04)";
		ui.roundRect(ctx, x, y, w, h, 14); ctx.fill();
		if (i < 3) { ctx.strokeStyle = [C.gold, "#c9d1dc", "#d08b4a"][i]; ctx.lineWidth = 1.5; ui.roundRect(ctx, x, y, w, h, 14); ctx.stroke(); }

		ctx.textAlign = "center"; ctx.fillStyle = i < 3 ? board.color : "rgba(255,255,255,0.6)";
		ctx.font = `bold 20px ${ui.FONT}`;
		ctx.fillText(medal || String(i + 1), x + 34, y + h / 2 + 7);

		drawAvatar(ctx, avatars[i], p.name, x + 62, y + 8, 36, i < 3 ? board.color : "rgba(255,255,255,0.25)");

		ctx.textAlign = "left"; ctx.fillStyle = "#fff"; ctx.font = `bold 19px ${ui.FONT}`;
		ctx.fillText(ui.fit(ctx, p.name, 300), x + 112, y + h / 2 - 2);

		// شريط مقارنة
		const barX = x + 112, barY = y + h / 2 + 12, barW = 340, barH = 6;
		const ratio = top > 0 ? Math.min(1, p.value / top) : 0;
		ctx.fillStyle = "rgba(255,255,255,0.10)"; ui.roundRect(ctx, barX, barY, barW, barH, 3); ctx.fill();
		ctx.fillStyle = board.color; ui.roundRect(ctx, barX, barY, Math.max(4, barW * ratio), barH, 3); ctx.fill();

		ctx.textAlign = "right"; ctx.fillStyle = board.color; ctx.font = `bold 20px ${ui.FONT}`;
		ctx.fillText(board.fmt(p.value), x + w - 24, y + h / 2 + 7);
	});

	ctx.textAlign = "center"; ctx.fillStyle = "rgba(255,255,255,0.30)"; ctx.font = `14px ${ui.FONT}`;
	ctx.fillText("Acard Bot • /tops", WIDTH / 2, H - 24);
	return canvas.toBuffer("image/png");
}

/* ————————————————— العرض ————————————————— */
async function showBoard(api, message, event, usersData, board) {
	const threadID = event.threadID;
	try {
		const info = await api.getThreadInfo(threadID);
		const memberIDs = (info && info.participantIDs) || [];
		const all = (global.db && global.db.allUserData) || (await usersData.getAll()) || [];
		const players = all
			.filter(u => memberIDs.includes(u.userID))
			.map(u => ({ id: u.userID, name: u.name || "عضو", value: board.get(u) }))
			.filter(u => u.value > 0)
			.sort((a, b) => b.value - a.value)
			.slice(0, TOP_N);

		const buffer = await renderBoard(board, players);
		const tmp = path.join(__dirname, "cache", `tops_${board.key}_${Date.now()}.png`);
		await fs.ensureDir(path.dirname(tmp));
		await fs.writeFile(tmp, buffer);

		const medals = ["🥇", "🥈", "🥉"];
		const lines = players.slice(0, 3).map((p, i) => `${medals[i]} ${p.name} — ${board.fmt(p.value)}`).join("\n");
		const caption = `${board.emoji} ${ui.bold(board.title)}\n━━━━━━━━━━━━━━\n${lines || "لا توجد بيانات بعد"}\n━━━━━━━━━━━━━━\n↩️ الردّ باسم لوحة أخرى`;

		try {
			return await message.reply({ body: caption, attachment: fs.createReadStream(tmp) });
		}
		finally {
			setTimeout(() => fs.remove(tmp).catch(() => {}), 15000);
		}
	}
	catch (error) {
		console.log("[tops] خطأ:", error.message);
		return message.reply("❌ | تعذّر إنشاء اللوحة، حاول لاحقًا.");
	}
}

/* ————————————————— الأمر ————————————————— */
module.exports = {
	config: {
		name: "tops",
		aliases: ["طوب", "لوحات", "الصداره", "top"],
		version: "1.0",
		author: "Acard",
		countDown: 6,
		role: 0,
		category: "economy",
		shortDescription: { ar: "📊 لوحات الصدارة على شكل صورة (يمكن الردّ باسم اللوحة)" },
		guide: { ar: "{pn} — اعرض القائمة\n{pn} نجوم / فلوس / رسائل / قمار / اعضاء / نشاط" }
	},

	onStart: async function ({ api, event, usersData, message, args }) {
		const board = args[0] ? findBoard(args.join(" ")) : null;
		if (board) return showBoard(api, message, event, usersData, board);

		const boards = BOARDS.map((b, i) => `${i + 1}) ${b.emoji} ${b.names[1] || b.key}`).join("\n");
		const text = `📊 ${ui.bold("TOPS")} — لوحات الصدارة\n━━━━━━━━━━━━━━\n${boards}\n━━━━━━━━━━━━━━\n↩️ الردّ باسم اللوحة (مثال: نجوم)`;
		const info = await ui.replyInfo(message, text);
		if (info && info.messageID) {
			global.GoatBot.onReply.set(info.messageID, { commandName: "tops", messageID: info.messageID, author: String(event.senderID), expires: Date.now() + TTL, list: true });
		}
	},

	onReply: async function ({ api, event, usersData, message, Reply }) {
		if (String(event.senderID) !== String(Reply.author)) return;
		global.GoatBot.onReply.delete(Reply.messageID);
		const board = findBoard(event.body);
		if (!board) return message.reply("⚠️ لا توجد لوحة بهذا الاسم. جرّب: نجوم / فلوس / رسائل / قمار / اعضاء / نشاط");
		return showBoard(api, message, event, usersData, board);
	}
};
