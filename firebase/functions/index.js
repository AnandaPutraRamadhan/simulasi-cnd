'use strict';
// Bot WhatsApp grup marketing untuk Simulasi CND x Capital.
// Fonnte memanggil waWebhook setiap ada pesan. Hanya #SIMULASI dari grup yang diizinkan yang diproses.
const crypto = require('node:crypto');
const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const logger = require('firebase-functions/logger');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { prosesPesan } = require('./lib/proses');

initializeApp();
const FONNTE_TOKEN = defineSecret('FONNTE_TOKEN');
const WA_WEBHOOK_KEY = defineSecret('WA_WEBHOOK_KEY');

const hash = s => crypto.createHash('sha256').update(String(s)).digest();
const kunciCocok = (a, b) => !!b && crypto.timingSafeEqual(hash(a), hash(b));

async function kirimFonnte(target, message) {
  try {
    const res = await fetch('https://api.fonnte.com/send', {
      method: 'POST', headers: { Authorization: FONNTE_TOKEN.value().trim() },
      body: new URLSearchParams({ target, message }), signal: AbortSignal.timeout(15000),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.status !== true) logger.error('Balasan WhatsApp tidak terkirim', { http: res.status, alasan: j.reason || '' });
  } catch (e) { logger.error('Fonnte tidak bisa dihubungi', { galat: e.name }); }
}

exports.waWebhook = onRequest({ region: 'asia-southeast2', invoker: 'public', secrets: [FONNTE_TOKEN, WA_WEBHOOK_KEY], maxInstances: 3, timeoutSeconds: 60, memory: '256MiB' }, async (req, res) => {
  if (req.method !== 'POST') return void res.status(405).send('');
  if (!kunciCocok(req.query.k || '', WA_WEBHOOK_KEY.value().trim())) return void res.status(403).send('');
  try {
    const kode = await prosesPesan({ db: getFirestore(), body: req.body || {}, kirim: kirimFonnte, log: logger });
    if (kode !== 'chat-biasa' && kode !== 'bukan-grup') logger.info('Pesan #SIMULASI', { hasil: kode });
    res.status(200).send('ok');
  } catch (e) {
    logger.error('Webhook gagal', { galat: e.code || e.name });
    res.status(500).send('');
  }
});
