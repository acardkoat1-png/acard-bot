/**
 * /shop — متجر بالصور مع ردّ متسلسل (أصوات + حِزم صوتية)
 * مسار الملف: scripts/cmds/shop.js
 * البيانات: func/voiceshop.js — الأصوات: func/voice.js — الرصيد: func/wallet.js
 */
const fs = require("fs");
const path = require("path");
const axios = require("axios");
const ui = require("../../func/ui.js");
const voice = require("../../func/voice.js");
const voiceShop = require("../../func/voiceshop.js");
const wallet = require("../../func/wallet.js");
const blacklist = require("../../func/blacklist.js");
const eco = require("../../func/economy.js");

// التسعير: إذا تجاوز الرصيد 100k يصبح السعر نسبة مئوية من الرصيد، وإلا السعر الأساسي
const RICH_THRESHOLD = 100000;
function priceFor(item, balance) {
	const base = Math.floor(item.price || 0);
	if (balance > RICH_THRESHOLD && item.pct) return Math.max(base, Math.floor(balance * item.pct));
	return base;
}

const AVATAR_TOKEN = "6628568379%7Cc1e620fa708a1d5696fb991c1bde5662";
const TTL = 15 * 60 * 1000;
const GAP_MS = Number(process.env.PACK_GAP_MS) || 10000;
const CACHE_DIR = path.join(__dirname, "cache");
const C = { gold: "#f5c542", cyan: "#4fc3f7", green: "#7ee0a1", pink: "#ff7eb6", orange: "#ff8a65", violet: "#b39ddb" };
const W = 880;

/* ————————————————— أدوات الرسم ————————————————— */
function canvasLib() { return require("canvas"); }

async function loadAvatar(uid) {
	try {
		const url = `https://graph.facebook.com/${uid}/picture?height=200&width=200&access_token=${AVATAR_TOKEN}`;
		const res = await axios.get(url, { responseType: "arraybuffer", timeout: 6000 });
		return await canvasLib().loadImage(Buffer.from(res.data));
	}
	catch (error) { return null; }
}

function fmtLocal(ts) {
	const parts = new Intl.DateTimeFormat("en-GB", {
		timeZone: "Africa/Casablanca", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
	}).formatToParts(new Date(ts));
	const g = (t) => (parts.find(p => p.type === t) || {}).value || "";
	return `${g("day")} ${g("month")}, ${g("hour")}:${g("minute")}`;
}

function drawBg(ctx, H) {
	const g = ctx.createLinearGradient(0, 0, W, H);
	g.addColorStop(0, "#070b14");
	g.addColorStop(1, "#13203a");
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, W, H);
	ctx.fillStyle = "rgba(245,197,66,0.07)";
	ctx.beginPath(); ctx.arc(W - 70, 70, 180, 0, Math.PI * 2); ctx.fill();
	ctx.fillStyle = "rgba(79,195,247,0.06)";
	ctx.beginPath(); ctx.arc(50, H - 60, 160, 0, Math.PI * 2); ctx.fill();
}

function drawUserBar(ctx, p) {
	ctx.fillStyle = "rgba(255,255,255,0.06)";
	ui.roundRect(ctx, 24, 20, W - 48, 78, 20); ctx.fill();

	const size = 54, ax = 40, ay = 32;
	ctx.save();
	ctx.beginPath(); ctx.arc(ax + size / 2, ay + size / 2, size / 2, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
	if (p.avatar) ctx.drawImage(p.avatar, ax, ay, size, size);
	else {
		ctx.fillStyle = "#1b2a45"; ctx.fillRect(ax, ay, size, size);
		ctx.fillStyle = "#fff"; ctx.font = `bold 24px ${ui.FONT}`; ctx.textAlign = "center";
		ctx.fillText(Array.from(String(p.name || "?"))[0].toUpperCase(), ax + size / 2, ay + size / 2 + 9);
	}
	ctx.restore();
	ctx.beginPath(); ctx.arc(ax + size / 2, ay + size / 2, size / 2 + 2, 0, Math.PI * 2);
	ctx.strokeStyle = C.gold; ctx.lineWidth = 2.5; ctx.stroke();

	ctx.textAlign = "left";
	ctx.fillStyle = "#fff"; ctx.font = `bold 22px ${ui.FONT}`;
	ctx.fillText(ui.fit(ctx, p.name || "User", 330), ax + size + 16, 54);
	ctx.fillStyle = "rgba(255,255,255,0.50)"; ctx.font = `15px ${ui.FONT}`;
	ctx.fillText(ui.fit(ctx, p.subtitle || "", 360), ax + size + 16, 80);

	ctx.textAlign = "right";
	ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.font = `bold 13px ${ui.FONT}`;
	ctx.fillText("BALANCE", W - 46, 46);
	ctx.fillStyle = C.gold; ctx.font = `bold 30px ${ui.FONT}`;
	ctx.fillText("$" + wallet.fmt(p.money), W - 46, 80);
}

function drawHeader(ctx, title, sub, y) {
	ctx.textAlign = "center";
	ctx.fillStyle = "#fff"; ctx.font = `bold 32px ${ui.FONT}`;
	ctx.fillText(title, W / 2, y);
	ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.font = `15px ${ui.FONT}`;
	ctx.fillText(sub, W / 2, y + 26);
}


/* ————————————————— أيقونات متجهية (لا تعتمد على خطوط الإيموجي) ————————————————— */
const ICONS = { default: "mic", shakir: "smile", alpha: "shield", laith: "flame", shy: "flower", salma: "sparkle", mouna: "moon", velvet: "crown", voices: "mic", packs: "headphones", laugh: "smile" };

function drawIcon(ctx, name, cx, cy, color) {
	ctx.save();
	ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.lineJoin = "round";
	const poly = (pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(cx + x, cy + y) : ctx.moveTo(cx + x, cy + y))); ctx.closePath(); ctx.fill(); };
	if (name === "mic") {
		ui.roundRect(ctx, cx - 7, cy - 17, 14, 22, 7); ctx.fill();
		ctx.beginPath(); ctx.arc(cx, cy + 1, 12, 0.05 * Math.PI, 0.95 * Math.PI); ctx.stroke();
		ctx.beginPath(); ctx.moveTo(cx, cy + 13); ctx.lineTo(cx, cy + 19); ctx.moveTo(cx - 7, cy + 19); ctx.lineTo(cx + 7, cy + 19); ctx.stroke();
	}
	else if (name === "smile") {
		ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.stroke();
		ctx.beginPath(); ctx.arc(cx - 6, cy - 4, 2.4, 0, Math.PI * 2); ctx.arc(cx + 6, cy - 4, 2.4, 0, Math.PI * 2); ctx.fill();
		ctx.beginPath(); ctx.arc(cx, cy + 1, 9, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
	}
	else if (name === "shield") {
		ctx.beginPath(); ctx.moveTo(cx, cy - 18); ctx.lineTo(cx + 15, cy - 11); ctx.lineTo(cx + 15, cy + 2);
		ctx.quadraticCurveTo(cx + 15, cy + 14, cx, cy + 20); ctx.quadraticCurveTo(cx - 15, cy + 14, cx - 15, cy + 2);
		ctx.lineTo(cx - 15, cy - 11); ctx.closePath(); ctx.fill();
		ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 3;
		ctx.beginPath(); ctx.moveTo(cx + 3, cy - 9); ctx.lineTo(cx - 5, cy + 2); ctx.lineTo(cx + 2, cy + 2); ctx.lineTo(cx - 3, cy + 12); ctx.stroke();
	}
	else if (name === "flame") {
		ctx.beginPath(); ctx.moveTo(cx, cy - 20);
		ctx.bezierCurveTo(cx + 4, cy - 10, cx + 16, cy - 4, cx + 14, cy + 8);
		ctx.bezierCurveTo(cx + 12, cy + 18, cx - 12, cy + 18, cx - 14, cy + 8);
		ctx.bezierCurveTo(cx - 15, cy, cx - 8, cy - 2, cx - 5, cy - 10);
		ctx.bezierCurveTo(cx - 3, cy - 14, cx - 2, cy - 17, cx, cy - 20); ctx.fill();
	}
	else if (name === "flower") {
		for (let i = 0; i < 5; i++) {
			const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
			ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10, 7, 0, Math.PI * 2); ctx.fill();
		}
		ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2); ctx.fill();
	}
	else if (name === "sparkle") {
		poly([[0, -19], [4, -4], [19, 0], [4, 4], [0, 19], [-4, 4], [-19, 0], [-4, -4]]);
	}
	else if (name === "moon") {
		ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.clip();
		ctx.beginPath(); ctx.rect(cx - 20, cy - 20, 40, 40); ctx.arc(cx + 8, cy - 3, 13, 0, Math.PI * 2); ctx.fill("evenodd");
	}
	else if (name === "crown") {
		poly([[-17, 12], [-17, -9], [-8, 1], [0, -15], [8, 1], [17, -9], [17, 12]]);
		ctx.fillStyle = "rgba(0,0,0,0.30)"; ctx.fillRect(cx - 17, cy + 6, 34, 3);
	}
	else if (name === "headphones") {
		ctx.lineWidth = 4;
		ctx.beginPath(); ctx.arc(cx, cy + 2, 14, Math.PI, 0); ctx.stroke();
		ui.roundRect(ctx, cx - 19, cy + 1, 9, 16, 3); ctx.fill();
		ui.roundRect(ctx, cx + 10, cy + 1, 9, 16, 3); ctx.fill();
	}
	ctx.restore();
}

function drawRow(ctx, y, h, r) {
	const x = 30, w = W - 60;
	ctx.fillStyle = r.active ? "rgba(126,224,161,0.10)" : "rgba(255,255,255,0.055)";
	ui.roundRect(ctx, x, y, w, h, 16); ctx.fill();
	if (r.active) { ctx.strokeStyle = C.green; ctx.lineWidth = 2; ui.roundRect(ctx, x, y, w, h, 16); ctx.stroke(); }
	ctx.fillStyle = r.accent;
	ui.roundRect(ctx, x + 1, y + 10, 5, h - 20, 2.5); ctx.fill();

	// رقم
	ctx.fillStyle = "rgba(255,255,255,0.10)";
	ui.roundRect(ctx, x + 20, y + (h - 36) / 2, 36, 36, 10); ctx.fill();
	ctx.textAlign = "center"; ctx.fillStyle = r.accent; ctx.font = `bold 19px ${ui.FONT}`;
	ctx.fillText(String(r.num), x + 38, y + h / 2 + 7);

	// أيقونة
	ctx.fillStyle = "rgba(255,255,255,0.07)";
	ctx.beginPath(); ctx.arc(x + 98, y + h / 2, 27, 0, Math.PI * 2); ctx.fill();
	drawIcon(ctx, r.icon, x + 98, y + h / 2, r.accent);

	// النص
	ctx.textAlign = "left";
	ctx.fillStyle = "#fff"; ctx.font = `bold 21px ${ui.FONT}`;
	ctx.fillText(ui.fit(ctx, r.title, 360), x + 144, y + h / 2 - 2);
	ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.font = `15px ${ui.FONT}`;
	ctx.fillText(ui.fit(ctx, r.subtitle || "", 400), x + 144, y + h / 2 + 22);

	// الوسم
	ctx.textAlign = "right";
	if (r.tag) {
		ctx.fillStyle = r.tagColor || C.gold; ctx.font = `bold 22px ${ui.FONT}`;
		ctx.fillText(r.tag, x + w - 24, y + h / 2 + (r.tagSub ? -2 : 8));
	}
	if (r.tagSub) {
		ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.font = `13px ${ui.FONT}`;
		ctx.fillText(r.tagSub, x + w - 24, y + h / 2 + 20);
	}
}

function drawFooter(ctx, H, text) {
	ctx.textAlign = "center";
	ctx.fillStyle = "rgba(255,255,255,0.30)"; ctx.font = `14px ${ui.FONT}`;
	ctx.fillText(text, W / 2, H - 24);
}

function newCanvas(H) {
	const canvas = canvasLib().createCanvas(W, H);
	const ctx = canvas.getContext("2d");
	drawBg(ctx, H);
	return { canvas, ctx };
}

function voiceStatus(uid) {
	const exp = voiceShop.voiceExpiry(uid);
	if (!exp) return "الصوت: الافتراضي";
	return `الصوت: ${voice.voiceInfo(voiceShop.activeVoice(uid)).label} · باقي ${ui.fmtDuration(exp - Date.now())}`;
}

/** شريط حالة واحد: الصوت + الدرع */
function statusLine(p) {
	const left = (p.shieldUntil || 0) - Date.now();
	const shield = left > 0 ? `🛡️ الدرع: ${ui.fmtDuration(left)}` : "🛡️ بلا درع";
	return `${voiceStatus(p.uid)}  ·  ${shield}`;
}

/* ————————————————— الشاشات ————————————————— */
async function renderMain(p) {
	const rows = voiceShop.SHOP_ITEMS;
	const H = 150 + rows.length * 96 + 205;
	const { canvas, ctx } = newCanvas(H);
	drawUserBar(ctx, { ...p, subtitle: statusLine(p) });
	drawHeader(ctx, "SHOP", "ردّ على هذه الصورة برقم القسم", 148);
	const accents = [C.cyan, C.pink];
	rows.forEach((it, i) => drawRow(ctx, 190 + i * 96, 84, { num: it.id, icon: ICONS[it.key], emoji: it.emoji, title: it.name, subtitle: it.desc, accent: accents[i % 2] }));

	const y = 190 + rows.length * 96 + 6;
	ctx.fillStyle = "rgba(255,255,255,0.05)"; ui.roundRect(ctx, 30, y, W - 60, 92, 16); ctx.fill();
	ctx.textAlign = "left"; ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.font = `bold 13px ${ui.FONT}`;
	ctx.fillText("YOUR STATUS", 54, y + 26);
	ctx.fillStyle = "#fff"; ctx.font = `17px ${ui.FONT}`;
	const exp = voiceShop.voiceExpiry(p.uid);
	const shieldLeft = (p.shieldUntil || 0) - Date.now();
	ctx.fillText(exp ? `صوتك الحالي: ${voice.voiceInfo(voiceShop.activeVoice(p.uid)).label}` : "صوتك الحالي: الافتراضي", 54, y + 54);
	ctx.textAlign = "right"; ctx.fillStyle = shieldLeft > 0 ? C.green : C.cyan; ctx.font = `bold 17px ${ui.FONT}`;
	ctx.fillText(shieldLeft > 0 ? "🛡️ محمي من السرقة" : "🛡️ بدون حماية", W - 54, y + 54);
	ctx.textAlign = "left"; ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.font = `14px ${ui.FONT}`;
	ctx.fillText(shieldLeft > 0 ? `درعك فعّال · باقي ${ui.fmtDuration(shieldLeft)}` : "اشترِ درعًا من القسم 3 لحماية رصيدك", 54, y + 79);
	drawFooter(ctx, H, "Acard Bot  •  للإغلاق ردّ بـ: خروج");
	return canvas.toBuffer("image/png");
}

async function renderVoices(p) {
	const rows = voiceShop.VOICE_ITEMS;
	const H = 190 + rows.length * 90 + 60;
	const { canvas, ctx } = newCanvas(H);
	drawUserBar(ctx, { ...p, subtitle: statusLine(p) });
	drawHeader(ctx, "VOICES", "ردّ برقم الصوت — الشراء لمدة 24 ساعة", 148);
	const current = voiceShop.activeVoice(p.uid);
	const hasPaid = !!voiceShop.voiceExpiry(p.uid);
	rows.forEach((it, i) => {
		const isCurrent = it.voice === current && (it.price > 0 ? hasPaid : !hasPaid);
		let tag = "$" + wallet.fmt(priceFor(it, p.money)), tagColor = C.gold, tagSub = "24h";
		if (it.price === 0) { tag = isCurrent ? "USING" : "FREE"; tagColor = C.cyan; tagSub = ""; }
		else if (isCurrent) { tag = "ACTIVE"; tagColor = C.green; tagSub = ui.rtl(`باقي ${ui.fmtDuration(voiceShop.voiceExpiry(p.uid) - Date.now())}`); }
		drawRow(ctx, 190 + i * 90, 80, {
			num: it.id, icon: ICONS[it.key], emoji: it.emoji, title: it.name, subtitle: it.desc,
			accent: isCurrent ? C.green : [C.cyan, C.pink, C.orange, C.violet][i % 4],
			active: isCurrent, tag, tagColor, tagSub
		});
	});
	drawFooter(ctx, H, "الصوت المجاني يرجعك للافتراضي  •  للإغلاق: خروج");
	return canvas.toBuffer("image/png");
}

async function renderPacks(p) {
	const rows = voiceShop.PACK_ITEMS;
	const H = 190 + rows.length * 96 + 130;
	const { canvas, ctx } = newCanvas(H);
	drawUserBar(ctx, { ...p, subtitle: statusLine(p) });
	drawHeader(ctx, "SOUND PACKS", "ردّ برقم الحزمة", 148);
	rows.forEach((it, i) => drawRow(ctx, 190 + i * 96, 84, { num: it.id, icon: ICONS[it.key], emoji: it.emoji, title: it.name, subtitle: it.desc, accent: C.pink, tag: "$" + wallet.fmt(priceFor(it, p.money)), tagColor: C.gold, tagSub: "24h" }));
	const y = 190 + rows.length * 96 + 4;
	ctx.fillStyle = "rgba(255,255,255,0.05)"; ui.roundRect(ctx, 30, y, W - 60, 86, 16); ctx.fill();
	ctx.textAlign = "right"; ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.font = `16px ${ui.FONT}`;
	ctx.fillText("يرسل البوت كل المقاطع بترتيب عشوائي", W - 54, y + 34);
	ctx.fillText(ui.rtl("بينها 10 ثوانٍ، وبصوتك الحالي"), W - 54, y + 60);
	drawFooter(ctx, H, "للإيقاف في أي وقت اكتب: وقف");
	return canvas.toBuffer("image/png");
}

async function renderShield(p) {
	const rows = voiceShop.SHIELD_ITEMS;
	const H = 190 + rows.length * 96 + 150;
	const { canvas, ctx } = newCanvas(H);
	drawUserBar(ctx, { ...p, subtitle: statusLine(p) });
	drawHeader(ctx, "SHIELD", "ردّ برقم الدرع — مدة محدودة تحميك من السرقة", 148);
	const left = (p.shieldUntil || 0) - Date.now();
	rows.forEach((it, i) => drawRow(ctx, 190 + i * 96, 84, {
		num: it.id, icon: "shield", emoji: it.emoji, title: it.name, subtitle: it.desc,
		accent: [C.cyan, C.green, C.violet][i % 3],
		tag: "$" + wallet.fmt(priceFor(it, p.money)), tagColor: C.gold,
		tagSub: ui.fmtDuration(it.minutes * 60000)
	}));
	const y = 190 + rows.length * 96 + 4;
	ctx.fillStyle = "rgba(255,255,255,0.05)"; ui.roundRect(ctx, 30, y, W - 60, 96, 16); ctx.fill();
	ctx.textAlign = "right"; ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.font = `16px ${ui.FONT}`;
	ctx.fillText("الدرع يمنع سرقة رصيدك خلال مدته", W - 54, y + 34);
	ctx.fillText(ui.rtl("ويمكن تجديده في أي وقت وتُضاف المدة المتبقية"), W - 54, y + 62);
	ctx.fillStyle = left > 0 ? C.green : C.cyan; ctx.font = `bold 15px ${ui.FONT}`;
	ctx.fillText(left > 0 ? ui.rtl(`درعك الحالي: باقي ${ui.fmtDuration(left)}`) : "لا يوجد درع فعّال حاليًا", W - 54, y + 86);
	drawFooter(ctx, H, "الإغلاق: خروج");
	return canvas.toBuffer("image/png");
}

async function renderBlacklist(p) {
	const rows = voiceShop.BLACKLIST_ITEMS;
	const H = 190 + rows.length * 96 + 150;
	const { canvas, ctx } = newCanvas(H);
	drawUserBar(ctx, { ...p, subtitle: statusLine(p) });
	drawHeader(ctx, "BLACKLIST", "ردّ برقم المدة ثم منشن الشخص", 148);
	rows.forEach((it, i) => drawRow(ctx, 190 + i * 96, 84, {
		num: it.id, icon: "smile", emoji: it.emoji, title: it.name, subtitle: it.desc,
		accent: [C.orange, C.pink, C.violet][i % 3],
		tag: "$" + wallet.fmt(priceFor(it, p.money)), tagColor: C.gold,
		tagSub: ui.fmtDuration(it.minutes * 60000)
	}));
	const y = 190 + rows.length * 96 + 4;
	ctx.fillStyle = "rgba(255,255,255,0.05)"; ui.roundRect(ctx, 30, y, W - 60, 96, 16); ctx.fill();
	ctx.textAlign = "right"; ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.font = `16px ${ui.FONT}`;
	ctx.fillText("العضو المكتوم لا يستطيع استخدام البوت خلال المدة", W - 54, y + 34);
	ctx.fillText("يمكنك كتم أي عضو بنفسك دون انتظار المشرف", W - 54, y + 62);
	ctx.fillStyle = C.pink; ctx.font = `bold 15px ${ui.FONT}`;
	ctx.fillText(ui.rtl("بعد اختيار الرقم سيرسل البوت: منشن الشخص"), W - 54, y + 86);
	drawFooter(ctx, H, "الإغلاق: خروج");
	return canvas.toBuffer("image/png");
}

async function renderReceipt(p) {
	const productLabel = p.productLabel || (p.kind === "voice" ? `Voice · ${voice.voiceInfo(p.item.voice).label}` : "Sound Pack");
	const rows = [
		["PRODUCT", productLabel, "#fff"],
		["PRICE", "-$" + wallet.fmt(p.item.price), C.gold],
		["BEFORE", "$" + wallet.fmt(p.before), "#fff"],
		["AFTER", "$" + wallet.fmt(p.after), C.green],
		["VALID FOR", p.validLabel || "24 hours", C.cyan],
		["EXPIRES", fmtLocal(p.until) + "  (Morocco)", "rgba(255,255,255,0.8)"],
		["SPENT IN SHOP", "$" + wallet.fmt(p.item.price), "rgba(255,255,255,0.8)"]
	];
	const top = 300;
	const H = top + rows.length * 42 + 70;
	const { canvas, ctx } = newCanvas(H);
	drawUserBar(ctx, { ...p, subtitle: statusLine(p) });

	ctx.fillStyle = "rgba(126,224,161,0.12)";
	ctx.beginPath(); ctx.arc(W / 2, 166, 40, 0, Math.PI * 2); ctx.fill();
	ctx.strokeStyle = C.green; ctx.lineWidth = 2.5; ctx.stroke();
	drawIcon(ctx, ICONS[p.item.key] || "sparkle", W / 2, 166, C.green);

	ctx.textAlign = "center"; ctx.fillStyle = C.green; ctx.font = `bold 15px ${ui.FONT}`;
	ctx.fillText("PURCHASE COMPLETE", W / 2, 232);
	ctx.fillStyle = "#fff"; ctx.font = `bold 34px ${ui.FONT}`;
	ctx.fillText(p.item.name, W / 2, 274);

	rows.forEach((r, i) => {
		const y = top + i * 42;
		ctx.fillStyle = "rgba(255,255,255,0.06)"; ui.roundRect(ctx, 60, y, W - 120, 34, 10); ctx.fill();
		ctx.textAlign = "left"; ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.font = `bold 14px ${ui.FONT}`;
		ctx.fillText(r[0], 80, y + 23);
		ctx.textAlign = "right"; ctx.fillStyle = r[2]; ctx.font = `bold 17px ${ui.FONT}`;
		ctx.fillText(r[1], W - 80, y + 23);
	});
	drawFooter(ctx, H, "Acard Bot  •  Shop");
	return canvas.toBuffer("image/png");
}

/* ————————————————— مساعدات ————————————————— */
async function getPlayer(usersData, uid) {
	const u = await usersData.get(uid);
	return {
		uid: String(uid),
		name: (u && u.name) || "عضو",
		money: await wallet.balance(usersData, uid),
		avatar: await loadAvatar(uid),
		shieldUntil: eco.num(u && u.data && u.data.shieldUntil, 0)
	};
}

function listen(info, author, state, extra) {
	if (!info || !info.messageID) return;
	global.GoatBot.onReply.set(info.messageID, { commandName: "shop", messageID: info.messageID, author: String(author), state, expires: Date.now() + TTL, ...(extra || {}) });
}

function sendAsync(api, form, threadID, replyTo) {
	return new Promise((resolve) => {
		try { api.sendMessage(form, threadID, (err, info) => resolve(err ? null : info), replyTo); }
		catch (error) { resolve(null); }
	});
}

async function showScreen(message, render, caption, author, state, usersData) {
	const player = await getPlayer(usersData, author);
	try {
		const info = await ui.sendImageInfo(message, await render(player), caption);
		listen(info, author, state);
	}
	catch (error) {
		console.log("[shop] فشل رسم الصورة:", error.message);
		const info = await ui.replyInfo(message, textFallback(state, player));
		listen(info, author, state);
	}
}

function textFallback(state, p) {
	const head = `🛒 ${ui.bold("SHOP")}\n💰 رصيدك: ${wallet.fmt(p.money)}$\n━━━━━━━━━━━━\n`;
	if (state === "voices") return head + voiceShop.VOICE_ITEMS.map(v => `${v.id}) ${v.emoji} ${v.name} — ${priceFor(v, p.money) ? wallet.fmt(priceFor(v, p.money)) + "$" : "مجاني"}\n   ${v.desc}`).join("\n") + "\n━━━━━━━━━━━━\n↩️ ردّ برقم الصوت";
	if (state === "packs") return head + voiceShop.PACK_ITEMS.map(v => `${v.id}) ${v.emoji} ${v.name} — ${wallet.fmt(priceFor(v, p.money))}$\n   ${v.desc}`).join("\n") + "\n━━━━━━━━━━━━\n↩️ ردّ برقم الحزمة";
	if (state === "shield") return head + voiceShop.SHIELD_ITEMS.map(v => `${v.id}) ${v.emoji} ${v.name} — ${wallet.fmt(priceFor(v, p.money))}$ (${ui.fmtDuration(v.minutes * 60000)})\n   ${v.desc}`).join("\n") + "\n━━━━━━━━━━━━\n↩️ ردّ برقم الدرع";
	if (state === "blacklist") return head + voiceShop.BLACKLIST_ITEMS.map(v => `${v.id}) ${v.emoji} ${v.name} — ${wallet.fmt(priceFor(v, p.money))}$ (${ui.fmtDuration(v.minutes * 60000)})\n   ${v.desc}`).join("\n") + "\n━━━━━━━━━━━━\n↩️ ردّ برقم المدة ثم منشن الشخص";
	return head + voiceShop.SHOP_ITEMS.map(v => `${v.id}) ${v.emoji} ${v.name} — ${v.desc}`).join("\n") + "\n━━━━━━━━━━━━\n↩️ ردّ برقم القسم";
}

/* ————————————————— الشراء ————————————————— */
const buying = new Set();

async function sendReceipt(message, args, caption) {
	try { return await ui.sendImageInfo(message, await renderReceipt(args), caption); }
	catch (error) {
		console.log("[shop] فشل رسم الإيصال:", error.message);
		return ui.replyInfo(message, `${caption}\n━━━━━━━━━━━━\nالسعر: -${wallet.fmt(args.item.price)}$\nقبل: ${wallet.fmt(args.before)}$\nبعد: ${wallet.fmt(args.after)}$\nينتهي: ${fmtLocal(args.until)}`);
	}
}

async function buyVoice(message, uid, usersData, item) {
	const current = voiceShop.activeVoice(uid);
	const exp = voiceShop.voiceExpiry(uid);

	if (item.price === 0) {
		voiceShop.setVoice(uid, "jamal", Date.now());
		return message.reply(`✅ ${ui.bold("DEFAULT VOICE")}\nرجعت إلى الصوت الافتراضي (مجاني).`);
	}
	if (exp && current === item.voice) {
		return message.reply(`ℹ️ ${voice.voiceInfo(item.voice).label} هو صوتك الحالي بالفعل.\nينتهي بعد ${ui.fmtDuration(exp - Date.now())}.`);
	}

	const price = priceFor(item, await wallet.balance(usersData, uid));
	const paid = await wallet.charge(usersData, uid, price);
	if (paid.error) {
		return message.reply(paid.balance !== undefined
			? `❌ ${paid.error}.\nتحتاج ${wallet.fmt(price)}$ ورصيدك ${wallet.fmt(paid.balance)}$.`
			: `❌ ${paid.error}`);
	}
	const until = Date.now() + voiceShop.DURATION_MS;
	voiceShop.setVoice(uid, item.voice, until);
	const player = await getPlayer(usersData, uid);
	await sendReceipt(message, { ...player, before: paid.before, after: paid.after, item: { ...item, price }, until, kind: "voice" },
		`🎙️ ${ui.bold("VOICE ACTIVATED")} · ${voice.voiceInfo(item.voice).label}\nجرّبه الآن: /say مرحبا`);
}

/* ————————————————— تشغيل الحزمة الصوتية ————————————————— */
const runs = new Map(); // "tid:uid" -> { stopped, timer, wake }

function stopRun(threadID, uid) {
	const run = runs.get(`${threadID}:${uid}`);
	if (!run) return false;
	run.stopped = true;
	if (run.timer) clearTimeout(run.timer);
	if (run.wake) run.wake();
	runs.delete(`${threadID}:${uid}`);
	return true;
}

function shuffled(list) {
	const a = list.slice();
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
}

async function runPack(api, threadID, uid, packKey, replyTo) {
	const lines = shuffled(voiceShop.packSequence(packKey));
	if (!lines.length) return;
	const key = `${threadID}:${uid}`;
	const run = { stopped: false, timer: null, wake: null };
	runs.set(key, run);
	const voiceKey = voiceShop.activeVoice(uid);
	fs.mkdirSync(CACHE_DIR, { recursive: true });

	await sendAsync(api, `🎧 ${ui.bold("PACK STARTED")}\n${lines.length} مقاطع قادمة، بينها ${ui.fmtDuration(GAP_MS)}.\nللإيقاف اكتب: وقف`, threadID, replyTo);

	for (let i = 0; i < lines.length; i++) {
		if (run.stopped) return;
		const file = path.join(CACHE_DIR, `pack_${uid}_${Date.now()}_${i}.mp3`);
		try {
			await voice.synthesize({ text: lines[i].text, voiceKey, filePath: file, rate: lines[i].rate, pitch: lines[i].pitch });
			if (run.stopped) { voice.cleanup(file, 1000); return; }
			await sendAsync(api, { attachment: fs.createReadStream(file) }, threadID, replyTo);
		}
		catch (error) {
			console.log("[shop] مقطع فشل:", error.message);
		}
		finally {
			voice.cleanup(file, 12000);
		}
		if (i < lines.length - 1 && !run.stopped) {
			await new Promise((resolve) => { run.wake = resolve; run.timer = setTimeout(resolve, GAP_MS); });
		}
	}
	if (runs.get(key) === run) {
		runs.delete(key);
		await sendAsync(api, "✅ انتهت الحزمة.", threadID, replyTo);
	}
}

async function buyPack(api, message, event, uid, usersData, item) {
	if (runs.has(`${event.threadID}:${uid}`)) {
		return message.reply("⏳ لديك حزمة تعمل الآن. اكتب «وقف» أولًا ثم اشترِ من جديد.");
	}
	const price = priceFor(item, await wallet.balance(usersData, uid));
	const paid = await wallet.charge(usersData, uid, price);
	if (paid.error) {
		return message.reply(paid.balance !== undefined
			? `❌ ${paid.error}.\nتحتاج ${wallet.fmt(price)}$ ورصيدك ${wallet.fmt(paid.balance)}$.`
			: `❌ ${paid.error}`);
	}
	const until = Date.now() + voiceShop.DURATION_MS;
	voiceShop.grant(uid, "pack", item.key, until);
	const player = await getPlayer(usersData, uid);
	const info = await sendReceipt(message, { ...player, before: paid.before, after: paid.after, item: { ...item, price }, until, kind: "pack" },
		`🎧 ${ui.bold("PACK PURCHASED")} · ${item.name}`);
	const replyTo = (info && info.messageID) || event.messageID;
	runPack(api, event.threadID, uid, item.key, replyTo).catch(e => console.log("[shop] خطأ الحزمة:", e.message));
}

/* ————————————————— الدرع والبلاك ليست ————————————————— */
async function buyShield(message, uid, usersData, item) {
	const price = priceFor(item, await wallet.balance(usersData, uid));
	const paid = await wallet.charge(usersData, uid, price);
	if (paid.error) {
		return message.reply(paid.balance !== undefined
			? `❌ ${paid.error}.\nتحتاج ${wallet.fmt(price)}$ ورصيدك ${wallet.fmt(paid.balance)}$.`
			: `❌ ${paid.error}`);
	}
	const until = await eco.withWallet(usersData, uid, async (w) => {
		const current = eco.num(w.get("shieldUntil", 0), 0);
		const base = current > Date.now() ? current : Date.now();
		const next = base + item.minutes * 60000;
		w.set("shieldUntil", next);
		w.stat("shieldsBought", 1);
		w.best("longestShieldMin", item.minutes);
		return next;
	});
	const dur = ui.fmtDuration(item.minutes * 60000);
	const player = await getPlayer(usersData, uid);
	await sendReceipt(message, {
		...player, before: paid.before, after: paid.after, item: { ...item, price }, until,
		validLabel: dur, productLabel: `Shield · ${dur}`
	}, `🛡️ ${ui.bold("SHIELD ACTIVATED")} · ${dur}\nرصيدك محمي من السرقة حتى انتهاء المدة.`);
}

async function applyBlacklist(message, uid, usersData, item, targetID) {
	if (String(targetID) === String(uid)) return message.reply("🤨 | لا يمكنك كتم نفسك.");
	if (ui.isBotAdmin(targetID)) return message.reply("👑 | لا يمكنك كتم الأونر.");
	const price = priceFor(item, await wallet.balance(usersData, uid));
	const paid = await wallet.charge(usersData, uid, price);
	if (paid.error) {
		return message.reply(paid.balance !== undefined
			? `❌ ${paid.error}.\nتحتاج ${wallet.fmt(price)}$ ورصيدك ${wallet.fmt(paid.balance)}$.`
			: `❌ ${paid.error}`);
	}
	const name = await ui.getName(usersData, targetID);
	const durationMs = item.minutes * 60000;
	blacklist.add(targetID, { name, reason: "متجر — كتم", durationMs, by: uid });
	const until = Date.now() + durationMs;
	const dur = ui.fmtDuration(durationMs);
	const player = await getPlayer(usersData, uid);
	await sendReceipt(message, {
		...player, before: paid.before, after: paid.after, item: { ...item, price }, until,
		validLabel: dur, productLabel: `Mute · ${dur}`
	}, `🚫 ${ui.bold("BLACKLIST")} · ${name}\nتم كتم العضو لمدة ${dur}.`);
}

/* ————————————————— الأمر ————————————————— */
module.exports = {
	config: {
		name: "shop",
		aliases: ["متجر", "store"],
		version: "6.0",
		author: "Acard",
		countDown: 3,
		role: 0,
		category: "economy",
		shortDescription: { ar: "المتجر بالصور: أصوات وحِزم صوتية", en: "Shop: voices and sound packs" },
		description: { ar: "المتجر بالصور: أصوات وحِزم صوتية", en: "Shop: voices and sound packs" },
		guide: { ar: "{pn} — افتح المتجر ثم ردّ على الصورة برقم", en: "{pn} — open the shop and reply with a number" }
	},

	onStart: async function ({ message, event, usersData }) {
		return showScreen(message, renderMain, `🛒 ${ui.bold("SHOP")}\nردّ على الصورة برقم القسم.`, event.senderID, "main", usersData);
	},

	onChat: async function ({ event, api }) {
		const body = ui.norm(event.body);
		if (!["وقف", "stop", "سكت"].map(ui.norm).includes(body)) return;
		const uid = String(event.senderID || "");
		if (stopRun(event.threadID, uid)) await sendAsync(api, "🛑 تم إيقاف الحزمة.", event.threadID, event.messageID);
	},

	onReply: async function ({ message, event, Reply, usersData, api }) {
		const uid = String(event.senderID);
		if (uid !== String(Reply.author)) return;
		if (blacklist.get(uid) && !ui.isBotAdmin(uid)) return;
		if (Reply.expires && Reply.expires < Date.now()) {
			global.GoatBot.onReply.delete(Reply.messageID);
			return message.reply("⌛ انتهت صلاحية هذه الصورة. اكتب /shop من جديد.");
		}

		const raw = ui.norm(ui.toLatinDigits(event.body));
		if (["خروج", "اغلاق", "exit", "close"].map(ui.norm).includes(raw)) {
			global.GoatBot.onReply.delete(Reply.messageID);
			return message.reply("✅ تم إغلاق المتجر.");
		}

		// خطوة منشن الهدف للبلاك ليست (لا تحتاج رقمًا)
		if (Reply.state === "bl_target") {
			global.GoatBot.onReply.delete(Reply.messageID);
			const target = ui.getTarget(event);
			if (!target) return message.reply("⚠️ لم أجد منشنًا. اكتب /shop ثم اختر القسم 4 من جديد.");
			if (buying.has(uid)) return;
			buying.add(uid);
			try { return await applyBlacklist(message, uid, usersData, Reply.pending, target); }
			finally { buying.delete(uid); }
		}

		if (!/^\d+$/.test(raw)) return message.reply("⚠️ ردّ برقم من الصورة فقط.\nمثال: 1");
		const choice = parseInt(raw, 10);

		if (buying.has(uid)) return;
		buying.add(uid);
		try {
			if (Reply.state === "main") {
				const item = voiceShop.SHOP_ITEMS.find(x => x.id === choice);
				if (!item) return message.reply(`⚠️ الرقم ${choice} غير موجود. اختر من الصورة.`);
				global.GoatBot.onReply.delete(Reply.messageID);
				if (item.key === "voices") return await showScreen(message, renderVoices, `🎙️ ${ui.bold("VOICES")}\nردّ برقم الصوت.`, uid, "voices", usersData);
				if (item.key === "packs") return await showScreen(message, renderPacks, `🎧 ${ui.bold("SOUND PACKS")}\nردّ برقم الحزمة.`, uid, "packs", usersData);
				if (item.key === "shield") return await showScreen(message, renderShield, `🛡️ ${ui.bold("SHIELD")}\nردّ برقم الدرع.`, uid, "shield", usersData);
				return await showScreen(message, renderBlacklist, `🚫 ${ui.bold("BLACKLIST")}\nردّ برقم المدة.`, uid, "blacklist", usersData);
			}
			if (Reply.state === "voices") {
				const item = voiceShop.VOICE_ITEMS.find(x => x.id === choice);
				if (!item) return message.reply(`⚠️ الرقم ${choice} غير موجود. اختر من 1 إلى ${voiceShop.VOICE_ITEMS.length}.`);
				global.GoatBot.onReply.delete(Reply.messageID);
				return await buyVoice(message, uid, usersData, item);
			}
			if (Reply.state === "packs") {
				const item = voiceShop.PACK_ITEMS.find(x => x.id === choice);
				if (!item) return message.reply(`⚠️ الرقم ${choice} غير موجود. اختر من 1 إلى ${voiceShop.PACK_ITEMS.length}.`);
				global.GoatBot.onReply.delete(Reply.messageID);
				return await buyPack(api, message, event, uid, usersData, item);
			}
			if (Reply.state === "shield") {
				const item = voiceShop.SHIELD_ITEMS.find(x => x.id === choice);
				if (!item) return message.reply(`⚠️ الرقم ${choice} غير موجود. اختر من 1 إلى ${voiceShop.SHIELD_ITEMS.length}.`);
				global.GoatBot.onReply.delete(Reply.messageID);
				return await buyShield(message, uid, usersData, item);
			}
			if (Reply.state === "blacklist") {
				const item = voiceShop.BLACKLIST_ITEMS.find(x => x.id === choice);
				if (!item) return message.reply(`⚠️ الرقم ${choice} غير موجود. اختر من 1 إلى ${voiceShop.BLACKLIST_ITEMS.length}.`);
				global.GoatBot.onReply.delete(Reply.messageID);
				const info = await ui.replyInfo(message, `🚫 ${ui.bold("BLACKLIST")} · ${ui.fmtDuration(item.minutes * 60000)}\nمنشن الشخص الذي تريد كتمه في ردّك على هذه الرسالة.`);
				listen(info, uid, "bl_target", { pending: item });
				return;
			}
		}
		finally {
			buying.delete(uid);
		}
	}
};
