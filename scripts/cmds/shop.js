/**
 * /shop — متجر بالصور مع ردّ متسلسل
 * مسار الملف: scripts/cmds/shop.js
 * بيانات: func/voiceshop.js — أصوات: func/voice.js
 */

const fs = require("fs-extra");
const path = require("path");
const axios = require("axios");
const { createCanvas, loadImage } = require("canvas");
const eco = require("../../func/economy.js");
const voice = require("../../func/voice.js");
const voiceShop = require("../../func/voiceshop.js");

module.exports.config = {
	name: "shop",
	aliases: ["متجر", "store", "shop2"],
	version: "5.0",
	author: "Acard",
	countDown: 3,
	role: 0,
	category: "economy",
	shortDescription: "المتجر بالصور: أصوات، حِزَم، كتم، درع",
	guide: {
		ar: "{pn} — افتح المتجر (بالردّ المتسلسل)\n" +
			"{pn} voice — صوتك الحالي\n" +
			"{pn} packs — الحِزَم الصوتية"
	}
};

const AVATAR_TOKEN = "6628568379%7Cc1e620fa708a1d5696fb991c1bde5662";
const DURATION_MS = 24 * 3600 * 1000;
const CACHE_DIR = path.join(__dirname, "cache");

const COLORS = { gold: "#f5c542", cyan: "#4fc3f7", green: "#7ee0a1", pink: "#ff7eb6", orange: "#ff8a65" };

/* ————————————————— أدوات الرسم ————————————————— */

function roundRect(ctx, x, y, w, h, r) {
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.lineTo(x + w - r, y);
	ctx.quadraticCurveTo(x + w, y, x + w, y + r);
	ctx.lineTo(x + w, y + h - r);
	ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
	ctx.lineTo(x + r, y + h);
	ctx.quadraticCurveTo(x, y + h, x, y + h - r);
	ctx.lineTo(x, y + r);
	ctx.quadraticCurveTo(x, y, x + r, y);
	ctx.closePath();
}

async function loadAvatar(userID) {
	try {
		const url = `https://graph.facebook.com/${userID}/picture?height=200&width=200&access_token=${AVATAR_TOKEN}`;
		const response = await axios.get(url, { responseType: "arraybuffer", timeout: 12000 });
		return await loadImage(Buffer.from(response.data));
	}
	catch (error) {
		return null;
	}
}

function drawBackground(ctx, width, height) {
	const gradient = ctx.createLinearGradient(0, 0, width, height);
	gradient.addColorStop(0, "#070b14");
	gradient.addColorStop(1, "#111d34");
	ctx.fillStyle = gradient;
	ctx.fillRect(0, 0, width, height);
	ctx.fillStyle = "rgba(245,197,66,0.08)";
	ctx.beginPath();
	ctx.arc(width - 70, 60, 170, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = "rgba(79,195,247,0.06)";
	ctx.beginPath();
	ctx.arc(50, height - 50, 150, 0, Math.PI * 2);
	ctx.fill();
}

function drawUserBar(ctx, width, { name, money, avatar }) {
	ctx.fillStyle = "rgba(255,255,255,0.05)";
	roundRect(ctx, 24, 20, width - 48, 66, 18);
	ctx.fill();

	const size = 44;
	const ax = 40;
	const ay = 31;
	ctx.save();
	ctx.beginPath();
	ctx.arc(ax + size / 2, ay + size / 2, size / 2, 0, Math.PI * 2);
	ctx.closePath();
	ctx.clip();
	if (avatar) ctx.drawImage(avatar, ax, ay, size, size);
	else {
		ctx.fillStyle = "#1b2a45";
		ctx.fillRect(ax, ay, size, size);
		ctx.fillStyle = "#ffffff";
		ctx.font = "bold 18px Arial";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText("U", ax + size / 2, ay + size / 2);
		ctx.textBaseline = "alphabetic";
	}
	ctx.restore();

	ctx.beginPath();
	ctx.arc(ax + size / 2, ay + size / 2, size / 2 + 1.5, 0, Math.PI * 2);
	ctx.strokeStyle = COLORS.gold;
	ctx.lineWidth = 2;
	ctx.stroke();

	ctx.textAlign = "left";
	ctx.fillStyle = "#ffffff";
	ctx.font = "bold 19px Arial";
	ctx.fillText(String(name || "User").slice(0, 16), ax + size + 14, 58);

	ctx.textAlign = "right";
	ctx.fillStyle = "rgba(255,255,255,0.45)";
	ctx.font = "bold 11px Arial";
	ctx.fillText("BALANCE", width - 42, 42);
	ctx.fillStyle = COLORS.gold;
	ctx.font = "bold 25px Arial";
	ctx.fillText("$" + eco.fmt(money), width - 42, 70);
}

function drawRow(ctx, x, y, w, h, item) {
	const active = item.active;
	const accent = item.accent || COLORS.cyan;

	ctx.fillStyle = active ? "rgba(126,224,161,0.10)" : "rgba(255,255,255,0.05)";
	roundRect(ctx, x, y, w, h, 14);
	ctx.fill();
	if (active) {
		ctx.strokeStyle = COLORS.green;
		ctx.lineWidth = 2;
		roundRect(ctx, x, y, w, h, 14);
		ctx.stroke();
	}

	ctx.fillStyle = accent;
	roundRect(ctx, x + 1, y + 8, 4, h - 16, 2);
	ctx.fill();

	ctx.fillStyle = "rgba(255,255,255,0.10)";
	roundRect(ctx, x + 18, y + (h - 32) / 2, 32, 32, 9);
	ctx.fill();
	ctx.textAlign = "center";
	ctx.fillStyle = accent;
	ctx.font = "bold 16px Arial";
	ctx.fillText(String(item.number), x + 34, y + h / 2 + 6);

	ctx.textAlign = "left";
	ctx.fillStyle = "#ffffff";
	ctx.font = "bold 18px Arial";
	ctx.fillText(String(item.title).slice(0, 22), x + 64, y + h / 2 - 2);

	ctx.fillStyle = "rgba(255,255,255,0.45)";
	ctx.font = "12px Arial";
	ctx.fillText(String(item.subtitle || "").slice(0, 34), x + 64, y + h / 2 + 18);

	ctx.textAlign = "right";
	if (item.tagText) {
		ctx.fillStyle = item.tagColor || COLORS.green;
		ctx.font = "bold 14px Arial";
		ctx.fillText(item.tagText, x + w - 20, y + h / 2 + 6);
	}
}

/**
 * يعكس نصاً عربياً للرسم على الcanvas (لأن canvas يرسم من اليسار لليمين)
 * - يقسم الكلام إلى كلمات ويعكس ترتيبها
 * - يعكس كل حرف ليظهر متصلاً صحيحاً
 * - يقلب التشكيل القصير
 */
function mirrorArabic(text) {
	const mirrored = "()[]{}<>";
	const value = String(text || "");
	let out = "";
	for (let i = value.length - 1; i >= 0; i--) {
		const ch = value[i];
		if (mirrored.includes(ch)) out += mirrored[mirrored.length - 1 - mirrored.indexOf(ch)];
		else out += ch;
	}
	return out;
}

function drawText(ctx, text, x, y) {
	ctx.fillText(mirrorArabic(text), x, y);
}
function makeBuffer(canvas) {
	return canvas.toBuffer("image/png");
}

async function renderMain({ name, money, userID }) {
	const width = 880;
	const items = voiceShop.SHOP_ITEMS;
	const height = 180 + items.length * 84 + 50;
	const canvas = createCanvas(width, height);
	const ctx = canvas.getContext("2d");
	drawBackground(ctx, width, height);
	drawUserBar(ctx, width, { name, money, avatar: await loadAvatar(userID) });

	ctx.textAlign = "center";
	ctx.fillStyle = "#ffffff";
	ctx.font = "bold 28px Arial";
	ctx.fillText("SHOP", width / 2, 128);
	ctx.fillStyle = "rgba(255,255,255,0.40)";
	ctx.font = "13px Arial";
	ctx.fillText("choose a number - reply to this image", width / 2, 152);

	const accents = [COLORS.cyan, COLORS.pink, COLORS.orange, COLORS.green];
	items.forEach((item, index) => {
		drawRow(ctx, 30, 172 + index * 84, width - 60, 72, {
			number: item.id,
			title: item.name, name: item.name, emoji: item.emoji,
			subtitle: item.desc,
			accent: accents[index % accents.length],
			active: false
		});
	});

	ctx.textAlign = "left";
	ctx.fillStyle = "rgba(255,255,255,0.28)";
	ctx.font = "12px Arial";
	ctx.fillText("all items last 24h", 30, height - 26);

	return makeBuffer(canvas);
}

async function renderVoices({ name, money, userID }) {
	const width = 880;
	const items = voiceShop.VOICE_ITEMS;
	const height = 180 + items.length * 76 + 50;
	const canvas = createCanvas(width, height);
	const ctx = canvas.getContext("2d");
	drawBackground(ctx, width, height);
	drawUserBar(ctx, width, { name, money, avatar: await loadAvatar(userID) });

	const current = voiceShop.activeVoice(userID);

	ctx.textAlign = "center";
	ctx.fillStyle = "#ffffff";
	ctx.font = "bold 27px Arial";
	ctx.fillText("VOICES", width / 2, 128);
	ctx.fillStyle = "rgba(255,255,255,0.40)";
	ctx.font = "13px Arial";
	ctx.fillText("choose a voice - every purchase lasts 24h", width / 2, 152);

	items.forEach((item, index) => {
		const isCurrent = item.voice === current;
		let tagText = "";
		let tagColor = COLORS.gold;
		if (item.price === 0) {
			tagText = isCurrent ? "✓ USING" : "FREE";
			tagColor = COLORS.cyan;
		}
		else if (isCurrent) {
			tagText = "✓ ACTIVE";
			tagColor = COLORS.green;
		}
		else {
			tagText = "$" + eco.fmt(item.price);
		}

		drawRow(ctx, 30, 172 + index * 76, width - 60, 66, {
			number: item.id,
			title: item.name, name: item.name, emoji: item.emoji,
			subtitle: item.desc,
			accent: isCurrent ? COLORS.green : COLORS.cyan,
			active: isCurrent,
			tagText,
			tagColor
		});
	});

	return makeBuffer(canvas);
}

async function renderPacks({ name, money, userID }) {
	const width = 880;
	const items = voiceShop.PACK_ITEMS;
	const height = 180 + items.length * 92 + 90;
	const canvas = createCanvas(width, height);
	const ctx = canvas.getContext("2d");
	drawBackground(ctx, width, height);
	drawUserBar(ctx, width, { name, money, avatar: await loadAvatar(userID) });

	ctx.textAlign = "center";
	ctx.fillStyle = "#ffffff";
	ctx.font = "bold 27px Arial";
	ctx.fillText("SOUND PACKS", width / 2, 128);
	ctx.fillStyle = COLORS.pink;
	ctx.font = "13px Arial";
	ctx.fillText("10 clips - 10s apart - your current voice", width / 2, 152);

	items.forEach((item, index) => {
		drawRow(ctx, 30, 172 + index * 92, width - 60, 80, {
			number: item.id,
			title: item.name, name: item.name, emoji: item.emoji,
			subtitle: item.desc,
			accent: COLORS.pink,
			active: false,
			tagText: "$" + eco.fmt(item.price),
			tagColor: COLORS.gold
		});
	});

	ctx.textAlign = "center";
	ctx.fillStyle = "rgba(255,255,255,0.32)";
	ctx.font = "12px Arial";
	ctx.fillText("send (stop) to abort anytime", width / 2, height - 34);

	return makeBuffer(canvas);
}

async function renderReceipt({ name, money, before, item, until, userID, isVoice }) {
	const width = 860;
	const height = 430;
	const canvas = createCanvas(width, height);
	const ctx = canvas.getContext("2d");
	drawBackground(ctx, width, height);
	drawUserBar(ctx, width, { name, money, avatar: await loadAvatar(userID) });

	ctx.textAlign = "center";
	ctx.fillStyle = COLORS.green;
	ctx.font = "bold 14px Arial";
	ctx.fillText("PURCHASE COMPLETE", width / 2, 132);

	ctx.fillStyle = "#ffffff";
	ctx.font = "bold 26px Arial";
	ctx.fillText(item.name, width / 2, 168);

	const rows = [
		["PRICE", "-$" + eco.fmt(item.price), COLORS.gold],
		["BEFORE", "$" + eco.fmt(before), "#ffffff"],
		["AFTER", "$" + eco.fmt(money), COLORS.green],
		[isVoice ? "VOICE" : "DURATION", isVoice ? voice.voiceInfo(item.voice).label : "24h", COLORS.cyan],
		["EXPIRES", new Date(until).toISOString().replace("T", " ").slice(0, 16) + " UTC", "rgba(255,255,255,0.7)"]
	];

	rows.forEach((row, index) => {
		const y = 196 + index * 36;
		ctx.fillStyle = "rgba(255,255,255,0.06)";
		roundRect(ctx, 60, y, width - 120, 30, 8);
		ctx.fill();

		ctx.textAlign = "left";
		ctx.fillStyle = "rgba(255,255,255,0.5)";
		ctx.font = "bold 12px Arial";
		ctx.fillText(row[0], 76, y + 20);

		ctx.textAlign = "right";
		ctx.fillStyle = row[2];
		ctx.font = "bold 15px Arial";
		ctx.fillText(row[1], width - 76, y + 20);
	});

	ctx.textAlign = "center";
	ctx.fillStyle = "rgba(255,255,255,0.28)";
	ctx.font = "12px Arial";
	ctx.fillText("Acard Bot • Shop", width / 2, height - 28);

	return makeBuffer(canvas);
}

/* ————————————————— الإرسال ————————————————— */

async function sendImage(api, threadID, buffer, caption) {
	await fs.ensureDir(CACHE_DIR);
	const filePath = path.join(CACHE_DIR, `shop_${Date.now()}_${Math.floor(Math.random() * 10000)}.png`);
	await fs.writeFile(filePath, buffer);

	return new Promise((resolve) => {
		api.sendMessage({ body: caption, attachment: fs.createReadStream(filePath) }, threadID, (err, info) => {
			setTimeout(() => { fs.remove(filePath).catch(() => {}); }, 20000);
			resolve(err ? null : info);
		});
	});
}

function listen(info, author, state, threadID) {
	global.GoatBot.onReply.set(info.messageID, {
		commandName: "shop",
		messageID: info.messageID,
		author,
		state,
		threadID
	});
}

async function getPlayer(usersData, userID) {
	const user = await usersData.get(userID);
	const data = (user && user.data) || {};
	return {
		name: (user && user.name) || "عضو",
		money: eco.toMoney(data.money)
	};
}

async function openMain(api, threadID, senderID, usersData) {
	const player = await getPlayer(usersData, senderID);
	const buffer = await renderMain({ ...player, userID: senderID });
	const info = await sendImage(api, threadID, buffer, "🛒 **SHOP**\n━━━━━━━━━━━━\n💰 رصيدك: **" + eco.fmt(player.money) + "$**\n📩 ردّ برقم المنتج");
	if (info) listen(info, senderID, "main", threadID);
}

async function openVoices(api, threadID, senderID, usersData) {
	const player = await getPlayer(usersData, senderID);
	const buffer = await renderVoices({ ...player, userID: senderID });
	const info = await sendImage(api, threadID, buffer, "🎙️ اختر رقم الصوت");
	if (info) listen(info, senderID, "voices", threadID);
}

async function openPacks(api, threadID, senderID, usersData) {
	const player = await getPlayer(usersData, senderID);
	const buffer = await renderPacks({ ...player, userID: senderID });
	const info = await sendImage(api, threadID, buffer, "🎧 اختر رقم الحزمة");
	if (info) listen(info, senderID, "packs", threadID);
}

/* ————————————————— الشراء ————————————————— */

async function charge(usersData, userID, price) {
	return eco.withWallet(usersData, userID, async (wallet) => {
		const before = wallet.money;
		if (before < price) return { error: "رصيدك غير كافٍ", balance: before };
		wallet.add(-price);
		wallet.stat("shopPurchases", price);
		return { before, after: wallet.money };
	});
}

async function buyVoice(api, threadID, senderID, usersData, item) {
	const paid = await charge(usersData, senderID, item.price);
	if (paid.error) return api.sendMessage(`❌ ${paid.error} — تحتاج **${eco.fmt(item.price)}$**`, threadID);

	const until = Date.now() + DURATION_MS;
	voiceShop.setVoice(senderID, item.voice, until);

	const player = await getPlayer(usersData, senderID);
	const buffer = await renderReceipt({ ...player, before: paid.before, item, until, userID: senderID, isVoice: true });

	await sendImage(api, threadID, buffer,
		`🎙️ الصوت: **${voice.voiceInfo(item.voice).label}**\n💡 جرّبه: **/say مرحبا**`
	);
}

async function buyPack(api, threadID, senderID, usersData, item) {
	const paid = await charge(usersData, senderID, item.price);
	if (paid.error) return api.sendMessage(`❌ ${paid.error} — تحتاج **${eco.fmt(item.price)}$**`, threadID);

	const until = Date.now() + DURATION_MS;
	voiceShop.grant(senderID, "pack", item.key, until);

	const player = await getPlayer(usersData, senderID);
	const buffer = await renderReceipt({ ...player, before: paid.before, item, until, userID: senderID, isVoice: false });
	await sendImage(api, threadID, buffer);

	return runSequence(api, threadID, senderID, item.key);
}

/* ————————————————— تنفيذ الحزمة الصوتية ————————————————— */

const sequences = new Map();

function stopSequence(threadID, senderID) {
	const key = `${threadID}:${senderID}`;
	const control = sequences.get(key);
	if (!control) return false;
	control.stopped = true;
	if (control.timer) clearTimeout(control.timer);
	sequences.delete(key);
	return true;
}

async function runSequence(api, threadID, senderID, packKey) {
	const sequence = voiceShop.packSequence(packKey);
	if (!sequence.length) return;

	const key = `${threadID}:${senderID}`;
	stopSequence(threadID, senderID);
	const control = { stopped: false, timer: null };
	sequences.set(key, control);

	const voiceKey = voiceShop.activeVoice(senderID);
	await fs.ensureDir(CACHE_DIR);

	api.sendMessage("💋 لا تكتب شيئاً… خليه يهدر 😏\nللإيقاف: **وقف**", threadID);

	for (let index = 0; index < sequence.length; index++) {
		if (control.stopped) break;
		const step = sequence[index];

		try {
			if (step.sfx) {
				const url = voiceShop.SFX[step.sfx];
				if (url) {
					const response = await axios.get(url, { responseType: "arraybuffer", timeout: 15000 });
					const filePath = path.join(CACHE_DIR, `sfx_${Date.now()}_${index}.mp3`);
					await fs.writeFile(filePath, Buffer.from(response.data));
					await api.sendMessage({ attachment: fs.createReadStream(filePath) }, threadID);
					voice.cleanup(filePath, 8000);
				}
			}
			else {
				const filePath = path.join(CACHE_DIR, `seq_${senderID}_${Date.now()}_${index}.mp3`);
				await voice.synthesize({ text: step.text, voiceKey, filePath, rate: step.rate });
				await api.sendMessage({ attachment: fs.createReadStream(filePath) }, threadID);
				voice.cleanup(filePath, 10000);
			}
		}
		catch (error) {
			console.log("[shop] مقطع فشل:", error.message);
		}

		if (index < sequence.length - 1) {
			await new Promise((resolve) => { control.timer = setTimeout(resolve, 10000); });
		}
	}

	sequences.delete(key);
}

/* ————————————————— الأوامر ————————————————— */

module.exports.onStart = async function ({ api, event, usersData }) {
	const { senderID, threadID } = event;
	const action = "";

	return openMain(api, threadID, senderID, usersData);
};

module.exports.onChat = async function ({ event }) {
	const body = String(event.body || "").trim().toLowerCase();
	if (!["وقف", "stop", "سكت"].includes(body)) return;

	const userID = String(event.senderID || event.userID || "");
	stopSequence(event.threadID, userID);
};

module.exports.onReply = async function ({ api, event, usersData, Reply }) {
	const { senderID, threadID, body } = event;
	const raw = String(body || "").trim();

	if (["وقف", "stop", "خروج", "اغلاق"].includes(raw.toLowerCase())) {
		global.GoatBot.onReply.delete(Reply.messageID);
		stopSequence(threadID, senderID);
		return api.sendMessage("✅ **CLOSED**", threadID);
	}

	const digits = voiceShop.toLatin(raw).replace(/[^0-9]/g, "");
	const choice = parseInt(digits, 10);
	if (!Number.isInteger(choice)) {
		return api.sendMessage("⚠️ ردّ برقم من الصورة فقط", threadID);
	}

	if (Reply.state === "main") {
		const item = voiceShop.SHOP_ITEMS.find(entry => entry.id === choice);
		if (!item) return api.sendMessage("⚠️ الرقم غير صحيح — اختر من الصورة", threadID);

		global.GoatBot.onReply.delete(Reply.messageID);

		if (item.key === "voices") return openVoices(api, threadID, senderID, usersData);
		if (item.key === "packs") return openPacks(api, threadID, senderID, usersData);
		return api.sendMessage(`ℹ️ «${item.name}» متوفر في المتجر القديم: **/shop2**`, threadID);
	}

	if (Reply.state === "voices") {
		const item = voiceShop.VOICE_ITEMS.find(entry => entry.id === choice);
		if (!item) return api.sendMessage("⚠️ الرقم غير صحيح — اختر من الصورة", threadID);
		global.GoatBot.onReply.delete(Reply.messageID);
		return buyVoice(api, threadID, senderID, usersData, item);
	}

	if (Reply.state === "packs") {
		const item = voiceShop.PACK_ITEMS.find(entry => entry.id === choice);
		if (!item) return api.sendMessage("⚠️ الرقم غير صحيح — اختر من الصورة", threadID);
		global.GoatBot.onReply.delete(Reply.messageID);
		return buyPack(api, threadID, senderID, usersData, item);
	}
};
