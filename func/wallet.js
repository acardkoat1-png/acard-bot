/**
 * المحفظة — نقطة الوصول الوحيدة للرصيد من المتجر.
 * تستعمل func/economy.js (اقتصاد البوت الحالي) إن وُجدت دوالّه، وإلا تستعمل رصيد Goat العادي.
 * والأهم: لا يُسلَّم أي منتج إلا بعد التأكد أن الرصيد نقص فعلًا.
 * مسار الملف: func/wallet.js
 */
"use strict";

let eco = null;
try { eco = require("./economy.js"); }
catch (error) { eco = null; }

const hasEco = !!(eco && typeof eco.withWallet === "function" && typeof eco.toMoney === "function");

const busy = new Map();
async function lock(uid, fn) {
	const key = String(uid);
	const prev = busy.get(key) || Promise.resolve();
	let release;
	const next = new Promise(r => { release = r; });
	const chain = prev.then(() => next);
	busy.set(key, chain);
	await prev;
	try { return await fn(); }
	finally { release(); if (busy.get(key) === chain) busy.delete(key); }
}

function fmt(n) {
	n = Math.floor(Number(n) || 0);
	if (hasEco && typeof eco.fmt === "function") {
		try { return String(eco.fmt(n)); } catch (e) { /* تجاهل */ }
	}
	return n.toLocaleString("en-US");
}

async function balance(usersData, uid) {
	const u = await usersData.get(uid);
	if (hasEco) return Math.max(0, Math.floor(Number(eco.toMoney(((u && u.data) || {}).money)) || 0));
	return Math.max(0, Math.floor(Number(u && u.money) || 0));
}

/** يخصم price. يرجع { before, after } أو { error } */
async function charge(usersData, uid, price) {
	price = Math.floor(price);
	return lock(uid, async () => {
		const before = await balance(usersData, uid);
		if (price <= 0) return { before, after: before };
		if (before < price) return { error: "رصيدك غير كافٍ", balance: before };

		try {
			if (hasEco) {
				const res = await eco.withWallet(usersData, uid, async (wallet) => {
					if (wallet.money < price) return { error: "رصيدك غير كافٍ", balance: wallet.money };
					wallet.add(-price);
					try { if (typeof wallet.stat === "function") wallet.stat("shopPurchases", price); } catch (e) { /* تجاهل */ }
					return { ok: true };
				});
				if (res && res.error) return res;
			}
			else {
				const u = await usersData.get(uid);
				await usersData.set(uid, { money: Math.floor(Number(u.money) || 0) - price });
			}
		}
		catch (error) {
			console.log("[wallet] خطأ أثناء الخصم:", error.message);
			return { error: "تعذّر الخصم من رصيدك، لم يُسحب شيء" };
		}

		const after = await balance(usersData, uid);
		if (after > before - price) {
			console.log(`[wallet] الخصم لم يُطبَّق (قبل ${before} بعد ${after}) — أُلغي الشراء`);
			return { error: "تعذّر الخصم من رصيدك، لم يُسلَّم المنتج" };
		}
		return { before, after };
	});
}

module.exports = { balance, charge, fmt, hasEco };
